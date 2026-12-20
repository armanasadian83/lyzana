import { Platform } from 'react-native';
import { formatDate, isReportContentValid, type AnalysisKind, type Report } from './data';
import type { NativeDeviceMetadata } from './device-metadata';

export type ApiAccount = {
  id: string;
  phone: string;
  displayName: string | null;
};

const development = typeof __DEV__ !== 'undefined' && __DEV__;
const defaultHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const usesNextProxy = Platform.OS === 'web' && process.env.NEXT_PUBLIC_LYZANA_WEB === '1';

export const apiUrl = usesNextProxy ? '/api' : resolveApiUrl(configuredUrl || (development ? `http://${defaultHost}:4000` : undefined));

const requestTimeoutMs = 8000;
const e164Phone = /^\+[1-9]\d{1,14}$/;
const unavailable = 'آدرس سرویس ورود هنوز پیکربندی نشده است.';
const connectionFailed = 'ارتباط با سرویس ورود برقرار نشد. کمی بعد دوباره تلاش کنید.';
const unexpectedResponse = 'پاسخ سرویس ورود معتبر نبود. دوباره تلاش کنید.';

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

function resolveApiUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && !(development && url.protocol === 'http:')) return null;
    if (url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function readAccount(raw: unknown): ApiAccount {
  const account = object(raw);
  if (!account || typeof account.id !== 'string' || !account.id.trim()
    || typeof account.phone !== 'string' || !e164Phone.test(account.phone)
    || (account.displayName !== null && typeof account.displayName !== 'string')) {
    throw invalidResponse();
  }
  return { id: account.id, phone: account.phone, displayName: account.displayName };
}

function readDate(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw invalidResponse();
  return value;
}

function invalidResponse() {
  return new ApiError(0, 'invalid_response', unexpectedResponse);
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH';
  token?: string;
  body?: Record<string, unknown>;
  signal?: AbortSignal;
};

function timedSignal(timeoutMs: number, parent?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = setTimeout(abort, timeoutMs);
  if (parent?.aborted) abort();
  else parent?.addEventListener('abort', abort, { once: true });
  return {
    signal: controller.signal,
    release() {
      clearTimeout(timeout);
      parent?.removeEventListener('abort', abort);
    },
  };
}

async function request(path: string, { method = 'GET', token, body, signal }: RequestOptions = {}) {
  if (!apiUrl) throw new ApiError(0, 'unconfigured', unavailable);
  const timing = timedSignal(requestTimeoutMs, signal);

  try {
    const response = await fetch(apiUrl + path, {
      method,
      signal: timing.signal,
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let payload: unknown = null;
    if (response.status !== 204) {
      payload = await response.json().catch(() => null);
    }
    if (!response.ok) {
      const error = object(object(payload)?.error);
      const code = typeof error?.code === 'string' ? error.code : 'request_failed';
      const message = typeof error?.message === 'string' && error.message.trim()
        ? error.message
        : response.status === 429
          ? 'تعداد تلاش‌ها زیاد است. کمی صبر کنید و دوباره تلاش کنید.'
          : 'عملیات ورود انجام نشد. دوباره تلاش کنید.';
      throw new ApiError(response.status, code, message);
    }
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, 'connection_failed', connectionFailed);
  } finally {
    timing.release();
  }
}

function nativeDevicePayload(device?: NativeDeviceMetadata) {
  if (!device || (Platform.OS !== 'ios' && Platform.OS !== 'android') || device.platform !== Platform.OS) return undefined;
  const { platform, appVersion, appBuild, brand, modelName, modelNumber } = device;
  return { platform, appVersion, appBuild, brand, modelName, modelNumber };
}

export const authApi = {
  async health() {
    const payload = object(await request('/health'));
    if (payload?.status !== 'ok' || typeof payload.testMode !== 'boolean') throw invalidResponse();
    return { testMode: payload.testMode };
  },

  async requestOtp(phone: string) {
    const payload = object(await request('/v1/auth/otp/request', { method: 'POST', body: { phone } }));
    if (!payload || typeof payload.testMode !== 'boolean') throw invalidResponse();
    return { testMode: payload.testMode, resendAt: readDate(payload.resendAt), expiresAt: readDate(payload.expiresAt) };
  },

  async verifyOtp(phone: string, code: string, device?: NativeDeviceMetadata) {
    const metadata = nativeDevicePayload(device);
    const payload = object(await request('/v1/auth/otp/verify', {
      method: 'POST',
      body: { phone, code, ...(metadata ? { device: metadata } : {}) },
    }));
    if (!payload || typeof payload.token !== 'string' || !payload.token || /\s/.test(payload.token)) throw invalidResponse();
    return { token: payload.token, expiresAt: readDate(payload.expiresAt), account: readAccount(payload.account) };
  },

  async me(token: string) {
    const payload = object(await request('/v1/me', { token }));
    return readAccount(payload?.account);
  },

  async updateDevice(token: string, device: NativeDeviceMetadata) {
    const body = nativeDevicePayload(device);
    if (body) await request('/v1/me/device', { method: 'POST', token, body });
  },

  async setDisplayName(token: string, displayName: string) {
    const payload = object(await request('/v1/me', { method: 'PATCH', token, body: { displayName } }));
    return readAccount(payload?.account);
  },

  async logout(token: string) {
    await request('/v1/auth/logout', { method: 'POST', token });
  },
};

export type SavedReport = Omit<Report, 'photos' | 'date'> & { photos: { id: string; areaId: string; contentUrl: string }[] };

function readReport(raw: unknown): SavedReport {
  const report = object(raw);
  if (!report || typeof report.id !== 'string' || (report.kind !== 'skin' && report.kind !== 'hair')
    || typeof report.createdAt !== 'number' || !Number.isFinite(report.createdAt)
    || !isReportContentValid(report, report.kind) || !Array.isArray(report.photos)) throw invalidResponse();
  return report as unknown as SavedReport;
}

async function photoData(token: string, path: string, signal?: AbortSignal): Promise<string> {
  if (!apiUrl || !/^\/v1\/analyses\/[0-9a-f-]+\/photos\/[0-9a-f-]+\/content$/.test(path)) throw invalidResponse();
  const timing = timedSignal(20_000, signal);
  try {
    const response = await fetch(apiUrl + path, { headers: { Authorization: 'Bearer ' + token }, credentials: 'omit', cache: 'no-store', signal: timing.signal });
    if (!response.ok) throw new ApiError(response.status, 'photo_unavailable', 'بارگذاری عکس انجام نشد.');
    const blob = await response.blob();
    if (timing.signal.aborted) throw invalidResponse();
    const reader = new FileReader();
    const cancelRead = () => reader.abort();
    timing.signal.addEventListener('abort', cancelRead, { once: true });
    try {
      return await new Promise<string>((resolve, reject) => {
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(invalidResponse());
        reader.onerror = reader.onabort = () => reject(invalidResponse());
        reader.readAsDataURL(blob);
      });
    } finally { timing.signal.removeEventListener('abort', cancelRead); }
  } finally { timing.release(); }
}

const photosPerBatch = 4;

async function displayReport(token: string, saved: SavedReport, signal?: AbortSignal): Promise<Report> {
  const photos: NonNullable<Report['photos']> = {};
  for (let offset = 0; offset < saved.photos.length && !signal?.aborted; offset += photosPerBatch) {
    await Promise.all(saved.photos.slice(offset, offset + photosPerBatch).map(async (photo) => {
      // Photos remain private. Bearer tokens are sent in headers, never in image URLs.
      try { photos[photo.areaId] = await photoData(token, photo.contentUrl, signal); }
      catch { /* The text report remains available if a photo cannot be fetched. */ }
    }));
  }
  return { ...saved, date: formatDate(saved.createdAt), photos };
}

export const analysesApi = {
  async list(token: string, signal?: AbortSignal) {
    const payload = object(await request('/v1/analyses', { token, signal }));
    if (!payload || !Array.isArray(payload.reports) || typeof payload.freeAnalysisUsed !== 'boolean') throw invalidResponse();
    const photoSources = payload.reports.map(readReport);
    const reports: Report[] = photoSources.map((report) => ({ ...report, date: formatDate(report.createdAt), photos: undefined }));
    return { reports, photoSources, freeAnalysisUsed: payload.freeAnalysisUsed };
  },
  hydratePhotos: displayReport,
  async create(token: string, clientId: string, kind: AnalysisKind) {
    const payload = object(await request('/v1/analyses', { method: 'POST', token, body: { clientId, kind } }));
    if (!payload || typeof payload.id !== 'string' || (payload.status !== 'uploading' && payload.status !== 'completed')) throw invalidResponse();
    return { id: payload.id, status: payload.status };
  },
  async upload(token: string, analysisId: string, areaId: string, uri: string) {
    if (!apiUrl) throw new ApiError(0, 'unconfigured', unavailable);
    let blob: Blob;
    try { blob = await (await fetch(uri)).blob(); }
    catch { throw new ApiError(0, 'photo_unavailable', 'باز کردن عکس برای بارگذاری انجام نشد. دوباره عکس را انتخاب کنید.'); }
    if (blob.size > 6 * 1024 * 1024) throw new ApiError(413, 'photo_too_large', 'حجم هر عکس باید کمتر از ۶ مگابایت باشد.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const response = await fetch(`${apiUrl}/v1/analyses/${encodeURIComponent(analysisId)}/photos/${encodeURIComponent(areaId)}`, {
        method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': blob.type || 'application/octet-stream' },
        credentials: 'omit', signal: controller.signal, body: blob,
      });
      if (!response.ok) {
        const payload = object(await response.json().catch(() => null));
        const error = object(payload?.error);
        throw new ApiError(response.status, typeof error?.code === 'string' ? error.code : 'photo_failed', typeof error?.message === 'string' ? error.message : 'بارگذاری عکس انجام نشد. دوباره تلاش کنید.');
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(0, 'connection_failed', 'ارتباط هنگام بارگذاری عکس قطع شد. دوباره تلاش کنید.');
    } finally { clearTimeout(timeout); }
  },
  async complete(token: string, analysisId: string, report: Report, uploadedPhotos?: NonNullable<Report['photos']>) {
    const payload = object(await request(`/v1/analyses/${encodeURIComponent(analysisId)}/complete`, {
      method: 'POST', token,
      body: { report: {
        summary: report.summary, observations: report.observations,
        ...(report.schemaVersion === 2 ? { schemaVersion: 2, issues: report.issues } : {}),
      } },
    }));
    const saved = readReport(payload?.report);
    return uploadedPhotos
      ? { ...saved, date: formatDate(saved.createdAt), photos: uploadedPhotos }
      : displayReport(token, saved);
  },
};
