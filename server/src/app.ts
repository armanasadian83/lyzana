import cors from 'cors';
import express, { type ErrorRequestHandler, type Request } from 'express';
import type { Pool } from 'pg';
import { AuthService } from './auth.js';
import type { ServerConfig } from './config.js';
import { ApiError } from './api-error.js';
import { createAdminRouter } from './admin.js';
import { createAnalysisRouter } from './analyses.js';
import { parseDeviceMetadata } from './device.js';

const phonePattern = /^\+989[0-9]{9}$/;
const otpPattern = /^[0-9]{6}$/;
const displayNameLimit = 80;

const unauthorized = new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
const otpErrors = {
  account_unavailable: new ApiError(403, 'account_unavailable', 'ورود به این حساب در حال حاضر امکان‌پذیر نیست.'),
  otp_request_required: new ApiError(400, 'otp_request_required', 'ابتدا برای این شماره کد تأیید بگیرید.'),
  otp_expired: new ApiError(400, 'otp_expired', 'کد تأیید منقضی شده است. دوباره کد بگیرید.'),
  otp_invalid: new ApiError(400, 'otp_invalid', 'کد تأیید درست نیست.'),
  otp_attempts_exhausted: new ApiError(429, 'otp_attempts_exhausted', 'فرصت وارد کردن این کد تمام شده است. دوباره کد بگیرید.'),
  otp_resend_limited: new ApiError(429, 'otp_resend_limited', 'برای دریافت دوبارهٔ کد ۶۰ ثانیه صبر کنید.'),
  sms_unavailable: new ApiError(503, 'sms_unavailable', 'ارسال پیامک فعلاً در دسترس نیست. کمی بعد دوباره تلاش کنید.'),
};

function parsePhone(value: unknown) {
  if (typeof value !== 'string' || !phonePattern.test(value)) {
    throw new ApiError(400, 'invalid_phone', 'شمارهٔ موبایل ایران را با کد ‎+۹۸ وارد کنید.');
  }
  return value;
}

function parseCode(value: unknown) {
  if (typeof value !== 'string' || !otpPattern.test(value)) {
    throw new ApiError(400, 'invalid_code', 'کد تأیید ۶ رقمی را وارد کنید.');
  }
  return value;
}

function parseDisplayName(value: unknown) {
  if (value === null) return null;
  if (typeof value === 'string') {
    const name = value.trim().replace(/\s+/g, ' ');
    if (name.length <= displayNameLimit && !/[\u0000-\u001F\u007F]/.test(name)) return name || null;
  }
  throw new ApiError(400, 'invalid_display_name', 'نام باید حداکثر ۸۰ نویسه باشد.');
}

function parseToken(req: Request) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.get('Authorization') ?? '')?.[1];
  if (!token) throw unauthorized;
  return token;
}

function createSendRateLimit() {
  const maxPerMinute = 20;
  const maxEntries = 4096;
  const windowMs = 60_000;
  const entries = new Map<string, { count: number; resetAt: number }>();

  return (ip: string) => {
    const now = Date.now();
    const current = entries.get(ip);
    if (current && current.resetAt > now) {
      if (current.count >= maxPerMinute) return false;
      current.count += 1;
      return true;
    }

    if (entries.size >= maxEntries) {
      for (const [key, entry] of entries) if (entry.resetAt <= now) entries.delete(key);
      if (entries.size >= maxEntries) return false;
    }
    entries.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  };
}

export function createApp(pool: Pool, config: ServerConfig) {
  const app = express();
  const auth = new AuthService(pool, config);
  const testMode = config.otp.mode === 'test';
  const allowSend = createSendRateLimit();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.use(cors({ origin: [...config.corsOrigins], methods: ['GET', 'POST', 'PUT', 'PATCH'], allowedHeaders: ['Content-Type', 'Authorization'] }));
  app.use('/v1/admin/bom/google/downloads/import', express.json({ limit: '1.5mb' }));
  app.use('/v1/admin/bom', express.json({ limit: '32kb' }));
  app.use(express.json({ limit: '8kb' }));

  app.get('/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', testMode });
  });

  app.post('/v1/auth/otp/request', async (req, res) => {
    const phone = parsePhone(req.body?.phone);
    if (!allowSend(req.ip ?? req.socket.remoteAddress ?? 'unknown')) {
      res.set('Retry-After', '60');
      throw new ApiError(429, 'otp_rate_limited', 'تعداد درخواست‌ها زیاد است. یک دقیقه صبر کنید.');
    }
    const challenge = await auth.requestOtp(phone);
    if (typeof challenge === 'string') {
      if (challenge === 'otp_resend_limited') res.set('Retry-After', '60');
      throw otpErrors[challenge];
    }
    res.json({ ...challenge, testMode });
  });

  app.post('/v1/auth/otp/verify', async (req, res) => {
    const device = req.body?.device === undefined || req.body.device === null ? null : parseDeviceMetadata(req.body.device);
    const session = await auth.verifyOtp(parsePhone(req.body?.phone), parseCode(req.body?.code), device);
    if (typeof session === 'string') throw otpErrors[session];
    res.json(session);
  });

  app.get('/v1/me', async (req, res) => {
    const account = await auth.getAccount(parseToken(req));
    if (!account) throw unauthorized;
    res.json({ account });
  });

  app.patch('/v1/me', async (req, res) => {
    const account = await auth.updateAccount(parseToken(req), parseDisplayName(req.body?.displayName));
    if (!account) throw unauthorized;
    res.json({ account });
  });

  app.post('/v1/me/device', async (req, res) => {
    const updated = await auth.updateDevice(parseToken(req), parseDeviceMetadata(req.body));
    if (!updated) throw unauthorized;
    res.status(204).end();
  });

  app.post('/v1/auth/logout', async (req, res) => {
    await auth.logout(parseToken(req));
    res.status(204).end();
  });

  app.use('/v1/admin', createAdminRouter(pool, config));
  app.use('/v1/analyses', createAnalysisRouter(pool, config));

  app.use((_req, _res, next) => {
    next(new ApiError(404, 'not_found', 'مسیر درخواستی پیدا نشد.'));
  });

  const handleError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }
    if (error && typeof error === 'object' && 'type' in error) {
      if (error.type === 'entity.parse.failed') {
        res.status(400).json({ error: { code: 'invalid_json', message: 'درخواست معتبر نیست.' } });
        return;
      }
      if (error.type === 'entity.too.large') {
        res.status(413).json({ error: { code: 'body_too_large', message: 'درخواست بیش از حد بزرگ است.' } });
        return;
      }
    }
    res.status(503).json({ error: { code: 'unavailable', message: 'سرویس فعلاً در دسترس نیست. دوباره تلاش کنید.' } });
  };
  app.use(handleError);
  return app;
}
