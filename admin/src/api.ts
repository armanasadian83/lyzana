import type { TrashEntityType, TrashItem } from "./types";

const apiBase = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
export const adminDataChangedEvent = "lyzana-admin-data-changed";
export function notifyAdminDataChanged() {
  window.dispatchEvent(new Event(adminDataChangedEvent));
}
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code = "",
  ) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  options: {
    token?: string;
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (options.token) headers.set("Authorization", "Bearer " + options.token);
  if (options.body !== undefined)
    headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(apiBase + path, {
      method: options.method || "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(12_000)])
        : AbortSignal.timeout(12_000),
      credentials: "omit",
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.", 0);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(
      data?.error?.message || "درخواست انجام نشد. دوباره تلاش کنید.",
      response.status,
      data?.error?.code,
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export async function photoUrl(
  path: string,
  token: string,
  signal: AbortSignal,
) {
  // Only serve the protected endpoint for this API, never a URL supplied by content.
  if (!/^\/v1\/admin\/photos\/[a-f0-9-]+\/content$/.test(path))
    throw new Error("آدرس عکس معتبر نیست.");
  const response = await fetch(apiBase + path, {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    credentials: "omit",
    cache: "no-store",
  });
  if (!response.ok)
    throw new ApiError("دریافت عکس انجام نشد.", response.status);
  const blob = await response.blob();
  if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type))
    throw new Error("فرمت عکس معتبر نیست.");
  return URL.createObjectURL(blob);
}

export const trashApi = {
  move(token: string, type: TrashEntityType, id: string) {
    return request<{ item: TrashItem }>(`/v1/admin/trash/${type}/${encodeURIComponent(id)}`, { token, method: "POST" });
  },
  restore(token: string, id: string) {
    return request<void>(`/v1/admin/trash/${encodeURIComponent(id)}/restore`, { token, method: "POST" });
  },
  purge(token: string, id: string) {
    return request<void>(`/v1/admin/trash/${encodeURIComponent(id)}/purge`, { token, method: "POST", body: { confirm: true } });
  },
};
