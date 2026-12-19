import { ApiError } from './api-error.js';

export type DeviceMetadata = {
  platform: 'ios' | 'android';
  appVersion: string | null; appBuild: string | null; brand: string | null;
  modelName: string | null; modelNumber: string | null;
};

const limits = { appVersion: 64, appBuild: 64, brand: 80, modelName: 120, modelNumber: 80 } as const;
const invalid = () => new ApiError(400, 'invalid_device', 'اطلاعات دستگاه معتبر نیست.');

/** Collect only descriptive native app metadata, never persistent hardware identifiers. */
export function parseDeviceMetadata(value: unknown): DeviceMetadata {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((key) => key !== 'platform' && !Object.hasOwn(limits, key))
    || (raw.platform !== 'ios' && raw.platform !== 'android')) throw invalid();
  const device: DeviceMetadata = { platform: raw.platform, appVersion: null, appBuild: null, brand: null, modelName: null, modelNumber: null };
  for (const [key, limit] of Object.entries(limits) as [keyof typeof limits, number][]) {
    const field = raw[key];
    if (field === undefined || field === null) continue;
    if (typeof field !== 'string' || field.length > limit || /[\u0000-\u001F\u007F]/.test(field)) throw invalid();
    device[key] = field.trim() || null;
  }
  return device;
}
