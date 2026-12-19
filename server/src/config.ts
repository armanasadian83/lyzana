import type { FarazSmsConfig } from './sms.js';

type OtpConfig = { mode: 'test' } | { mode: 'farazsms'; farazsms: FarazSmsConfig };

export type ServerConfig = {
  databaseUrl: string;
  host: string;
  port: number;
  corsOrigins: Set<string>;
  otpHmacSecret: string;
  otp: OtpConfig;
};

export function readDatabaseUrl(env: NodeJS.ProcessEnv = process.env) {
  const value = env.DATABASE_URL?.trim();
  try {
    const url = new URL(value ?? '');
    if (value && url.hostname && (url.protocol === 'postgres:' || url.protocol === 'postgresql:')) {
      return value;
    }
  } catch {
    // Report the variable name without printing a URL that may include a password.
  }
  throw new Error('Set DATABASE_URL to a PostgreSQL connection URL.');
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const otpHmacSecret = env.OTP_HMAC_SECRET?.trim();
  if (!otpHmacSecret || Buffer.byteLength(otpHmacSecret) < 32 || otpHmacSecret.startsWith('REPLACE_')) {
    throw new Error('Set OTP_HMAC_SECRET to at least 32 random bytes.');
  }

  const production = env.NODE_ENV === 'production';
  const mode = env.OTP_MODE;
  if (mode !== 'test' && mode !== 'farazsms') throw new Error('Set OTP_MODE to test or farazsms.');
  if (mode === 'test' && production) throw new Error('OTP_MODE=test is disabled in production.');

  const port = Number(env.PORT ?? '4000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set PORT to a valid port.');

  const rawOrigins = env.CORS_ORIGINS ?? 'http://localhost:8082,http://127.0.0.1:8082';
  const corsOrigins = new Set(rawOrigins.split(',').map((origin) => origin.trim()).filter(Boolean));
  for (const origin of corsOrigins) {
    if (!/^https?:\/\/[^/*\s]+$/.test(origin)) throw new Error('CORS_ORIGINS must contain HTTP origins.');
    const url = new URL(origin);
    if (url.origin !== origin || url.username || url.password) throw new Error('CORS_ORIGINS must contain HTTP origins.');
  }

  const databaseUrl = readDatabaseUrl(env);
  const host = env.HOST?.trim() || (production ? '127.0.0.1' : '0.0.0.0');
  const baseConfig = { databaseUrl, host, port, corsOrigins, otpHmacSecret };
  if (mode === 'test') return { ...baseConfig, otp: { mode } };

  const apiKey = env.FARAZSMS_API_KEY?.trim();
  const templateId = env.FARAZSMS_TEMPLATE_ID?.trim();
  const originator = env.FARAZSMS_ORIGINATOR?.trim();
  const otpVariable = env.FARAZSMS_OTP_VARIABLE?.trim() || 'code';
  if (!apiKey || !templateId || !originator || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(otpVariable)) {
    throw new Error('Set the FarazSMS API key, template ID, originator, and OTP variable.');
  }
  return { ...baseConfig, otp: { mode, farazsms: { apiKey, templateId, originator, otpVariable } } };
}
