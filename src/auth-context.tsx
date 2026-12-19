import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { apiUrl, ApiError, authApi, type ApiAccount } from './api';
import { authStorage } from './auth-storage';
import { getNativeDeviceMetadata } from './device-metadata';

type Session = { token: string; expiresAt: string };
type DeviceReading = { session: Session; fingerprint: string };
type AuthContextValue = {
  ready: boolean;
  configured: boolean;
  testMode: boolean;
  account: ApiAccount | null;
  getAccessToken: () => string | null;
  requestOtp: (e164: string) => Promise<string | null>;
  verifyOtp: (e164: string, token: string) => Promise<string | null>;
  setDisplayName: (displayName: string) => Promise<string | null>;
  signOut: () => Promise<string | null>;
};

type ActiveCheck = () => boolean;

const AuthContext = createContext<AuthContextValue | null>(null);
const configured = apiUrl !== null;
const storageKey = 'lyzana.api-session.v1';
const internationalPhone = /^\+[1-9]\d{1,14}$/;
const unavailable = 'ورود با شمارهٔ موبایل هنوز پیکربندی نشده است.';
const busy = 'لطفاً کمی صبر کنید و دوباره تلاش کنید.';
const invalidPhone = 'شمارهٔ موبایل را با کد کشور وارد کنید.';
const sessionExpired = 'نشست ورود منقضی شده است. دوباره وارد شوید.';
const securelySaveFailed = 'ذخیرهٔ امن نشست روی این دستگاه انجام نشد. دوباره وارد شوید.';
const securelyDeleteFailed = 'نشست سرور بسته شد. پاک‌کردن دادهٔ ورود روی این دستگاه انجام نشد.';

const sessionStorage = Platform.OS === 'web' ? {
  async getItem(key: string) { return window.sessionStorage.getItem(key); },
  async setItem(key: string, value: string) { window.sessionStorage.setItem(key, value); },
  async removeItem(key: string) { window.sessionStorage.removeItem(key); },
} : authStorage;

function isExpired(expiresAt: string) {
  const expiry = Date.parse(expiresAt);
  return !Number.isFinite(expiry) || expiry <= Date.now();
}

function readStoredSession(raw: string): Session | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('token' in value) || !('expiresAt' in value)
      || typeof value.token !== 'string' || !value.token || /\s/.test(value.token)
      || typeof value.expiresAt !== 'string' || isExpired(value.expiresAt)) return null;
    return { token: value.token, expiresAt: value.expiresAt };
  } catch {
    return null;
  }
}

function unauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(!configured);
  const [testMode, setTestMode] = useState(false);
  const [account, setAccount] = useState<ApiAccount | null>(null);
  const currentSession = useRef<Session | null>(null);
  const activeMount = useRef<symbol | null>(null);
  const activeOperation = useRef<symbol | null>(null);
  const updatedDevice = useRef<DeviceReading | null>(null);
  const updatingDevice = useRef<DeviceReading | null>(null);

  const updateDevice = useCallback((session: Session) => {
    const mount = activeMount.current;
    if (!mount || currentSession.current !== session || isExpired(session.expiresAt)) return;
    if (updatingDevice.current?.session === session) return;

    const device = getNativeDeviceMetadata();
    if (!device) return;
    const fingerprint = JSON.stringify(device);
    if (updatedDevice.current?.session === session && updatedDevice.current.fingerprint === fingerprint) return;

    const reading = { session, fingerprint };
    updatingDevice.current = reading;
    void authApi.updateDevice(session.token, device).then(() => {
      if (activeMount.current === mount && currentSession.current === session) updatedDevice.current = reading;
    }).catch(() => {
      // Device metadata can retry on a subsequent foreground entry.
    }).finally(() => {
      if (updatingDevice.current === reading) updatingDevice.current = null;
    });
  }, []);

  useEffect(() => {
    const mount = Symbol();
    activeMount.current = mount;
    const isActive = () => activeMount.current === mount;

    async function restoreSession() {
      const raw = await sessionStorage.getItem(storageKey);
      if (!isActive() || raw === null) return;
      const saved = readStoredSession(raw);
      if (!saved) {
        await sessionStorage.removeItem(storageKey);
        return;
      }

      currentSession.current = saved;
      try {
        const restored = await authApi.me(saved.token);
        if (isActive() && currentSession.current === saved) {
          setAccount(restored);
          updateDevice(saved);
        }
      } catch (error) {
        if (isActive() && currentSession.current === saved && unauthorized(error)) {
          currentSession.current = null;
          await sessionStorage.removeItem(storageKey);
        }
      }
    }

    if (configured) {
      const health = authApi.health().then((server) => {
        if (isActive()) setTestMode(server.testMode);
      });
      // A transport failure leaves the stored session available for another launch.
      void Promise.allSettled([restoreSession(), health]).then(() => {
        if (isActive()) setReady(true);
      });
    }

    return () => {
      activeMount.current = null;
      activeOperation.current = null;
      updatedDevice.current = null;
      updatingDevice.current = null;
    };
  }, [updateDevice]);

  const signedIn = account !== null;
  useEffect(() => {
    if (!signedIn || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (state) => {
      const resumed = state === 'active' && previousState !== 'active';
      previousState = state;
      const session = currentSession.current;
      if (resumed && session) updateDevice(session);
    });
    return () => subscription.remove();
  }, [signedIn, updateDevice]);

  const runOperation = useCallback(async (operation: (isActive: ActiveCheck) => Promise<string | null>, fallback: string) => {
    if (!configured) return unavailable;
    if (!ready || !activeMount.current || activeOperation.current) return busy;
    const request = Symbol();
    activeOperation.current = request;
    const isActive = () => activeOperation.current === request;
    try {
      const result = await operation(isActive);
      return isActive() ? result : busy;
    } catch (error) {
      return error instanceof ApiError ? error.message : fallback;
    } finally {
      if (isActive()) activeOperation.current = null;
    }
  }, [ready]);

  const forgetSession = useCallback(async (session: Session, isActive: ActiveCheck) => {
    if (!isActive() || currentSession.current !== session) return false;
    currentSession.current = null;
    if (updatedDevice.current?.session === session) updatedDevice.current = null;
    if (updatingDevice.current?.session === session) updatingDevice.current = null;
    setAccount(null);
    try {
      await sessionStorage.removeItem(storageKey);
      return true;
    } catch {
      return false;
    }
  }, []);

  const requestOtp = useCallback(async (e164: string) => {
    if (!internationalPhone.test(e164)) return invalidPhone;
    return runOperation(async (isActive) => {
      const requested = await authApi.requestOtp(e164);
      if (isActive()) setTestMode(requested.testMode);
      return null;
    }, 'ارسال کد تأیید انجام نشد. دوباره تلاش کنید.');
  }, [runOperation]);

  const verifyOtp = useCallback(async (e164: string, code: string) => {
    if (!internationalPhone.test(e164)) return invalidPhone;
    if (!/^\d{6}$/.test(code)) return 'کد تأیید ۶ رقمی را وارد کنید.';

    const invalidSession = 'نشست ورود معتبر نبود. دوباره کد بگیرید.';
    return runOperation(async (isActive) => {
      const device = getNativeDeviceMetadata();
      const verified = device
        ? await authApi.verifyOtp(e164, code, device)
        : await authApi.verifyOtp(e164, code);
      if (!isActive()) return busy;
      if (verified.account.phone !== e164 || isExpired(verified.expiresAt)) return invalidSession;
      const session = { token: verified.token, expiresAt: verified.expiresAt };
      try {
        await sessionStorage.setItem(storageKey, JSON.stringify(session));
      } catch {
        void authApi.logout(session.token).catch(() => undefined);
        return securelySaveFailed;
      }
      if (!isActive()) return busy;
      currentSession.current = session;
      if (device) updatedDevice.current = { session, fingerprint: JSON.stringify(device) };
      setAccount(verified.account);
      return null;
    }, 'تأیید کد انجام نشد. دوباره تلاش کنید.');
  }, [runOperation]);

  const setDisplayName = useCallback(async (displayName: string) => runOperation(async (isActive) => {
    const session = currentSession.current;
    if (!session) return 'برای ویرایش نام ابتدا وارد حساب شوید.';
    if (isExpired(session.expiresAt)) {
      await forgetSession(session, isActive);
      return sessionExpired;
    }
    try {
      const updated = await authApi.setDisplayName(session.token, displayName.trim().replace(/\s+/g, ' '));
      if (isActive() && currentSession.current === session) setAccount(updated);
      return null;
    } catch (error) {
      if (!unauthorized(error)) throw error;
      await forgetSession(session, isActive);
      return sessionExpired;
    }
  }, 'ذخیرهٔ نام انجام نشد. دوباره تلاش کنید.'), [forgetSession, runOperation]);

  const signOut = useCallback(async () => runOperation(async (isActive) => {
    const session = currentSession.current;
    if (!session) return null;
    try {
      await authApi.logout(session.token);
    } catch (error) {
      if (!unauthorized(error)) throw error;
    }
    return await forgetSession(session, isActive) ? null : securelyDeleteFailed;
  }, 'خروج از حساب انجام نشد. دوباره تلاش کنید.'), [forgetSession, runOperation]);

  const getAccessToken = useCallback(() => {
    const session = currentSession.current;
    return session && !isExpired(session.expiresAt) ? session.token : null;
  }, []);

  const value = useMemo(() => ({
    ready, configured, testMode, account, getAccessToken, requestOtp, verifyOtp, setDisplayName, signOut,
  }), [ready, testMode, account, getAccessToken, requestOtp, verifyOtp, setDisplayName, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required.');
  return value;
}
