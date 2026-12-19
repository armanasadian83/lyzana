import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { ApiError, request } from "./api";
import type { Admin } from "./types";

const key = "lyzana.admin.session.v1";
type Session = { token: string; expiresAt: string };
type Auth = {
  ready: boolean;
  admin: Admin | null;
  token: string;
  error: string;
  completeLogin: (phone: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  invalidate: () => void;
};
const Context = createContext<Auth | null>(null);

export function AdminAuth({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
    sessionStorage.removeItem(key);
    setAdmin(null);
    setToken("");
  }, []);
  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const saved = JSON.parse(
          sessionStorage.getItem(key) || "null",
        ) as Session | null;
        if (!saved) return;
        if (
          !/^[\w-]{43}$/.test(saved.token) ||
          !Number.isFinite(Date.parse(saved.expiresAt)) ||
          Date.parse(saved.expiresAt) <= Date.now()
        ) {
          sessionStorage.removeItem(key);
          return;
        }
        const data = await request<{ admin: Admin }>("/v1/admin/me", {
          token: saved.token,
        });
        if (active) {
          setAdmin(data.admin);
          setToken(saved.token);
        }
      } catch (e) {
        if (e instanceof ApiError && [401, 403].includes(e.status))
          sessionStorage.removeItem(key);
        if (active)
          setError(e instanceof Error ? e.message : "ورود دوباره لازم است.");
      } finally {
        if (active) setReady(true);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, []);
  const completeLogin = useCallback(async (phone: string, code: string) => {
    const stamp = ++generation.current;
    const session = await request<Session>("/v1/auth/otp/verify", {
      method: "POST",
      body: { phone, code },
    });
    try {
      const data = await request<{ admin: Admin }>("/v1/admin/me", {
        token: session.token,
      });
      if (generation.current !== stamp) {
        await request("/v1/auth/logout", {
          token: session.token,
          method: "POST",
        }).catch(() => {});
        return;
      }
      sessionStorage.setItem(
        key,
        JSON.stringify({ token: session.token, expiresAt: session.expiresAt }),
      );
      setAdmin(data.admin);
      setToken(session.token);
      setError("");
    } catch (e) {
      await request("/v1/auth/logout", {
        token: session.token,
        method: "POST",
      }).catch(() => {});
      throw e;
    }
  }, []);
  const logout = useCallback(async () => {
    if (token) await request("/v1/auth/logout", { token, method: "POST" });
    invalidate();
  }, [token, invalidate]);
  return (
    <Context.Provider
      value={{ ready, admin, token, error, completeLogin, logout, invalidate }}
    >
      {children}
    </Context.Provider>
  );
}

export function useAuth() {
  const auth = useContext(Context);
  if (!auth) throw new Error("AdminAuth is required");
  return auth;
}
