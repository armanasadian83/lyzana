import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { ServerConfig } from './config.js';
import { inTransaction } from './db.js';
import { sendFarazSms } from './sms.js';
import type { DeviceMetadata } from './device.js';

export type Account = { id: string; phone: string; displayName: string | null };

type OtpWindow = { resendAt: Date; expiresAt: Date };
type Challenge = {
  challenge_id: string;
  code_hash: Buffer;
  expires_at: Date;
  delivered: boolean;
  failed_attempts: number;
  consumed_at: Date | null;
};
type Session = { account: Account; token: string; expiresAt: Date };
type OtpError = 'otp_request_required' | 'otp_expired' | 'otp_invalid' | 'otp_attempts_exhausted' | 'account_unavailable';

const fixtureOtp = 123456;
const maxAttempts = 5;

function newSmsOtp() {
  const code = randomInt(999_999);
  return String(code < fixtureOtp ? code : code + 1).padStart(6, '0');
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest();
}

/** Also covers the interval before a phone's user row has been created. */
export async function lockUserIdentity(db: PoolClient, mode: string, phone: string) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`lyzana.identity:${mode}:${phone}`]);
}

export class AuthService {
  constructor(private readonly pool: Pool, private readonly config: ServerConfig) {}

  private hashCode(phone: string, challengeId: string, code: string) {
    return createHmac('sha256', this.config.otpHmacSecret)
      .update(`${this.config.otp.mode}:${phone}:${challengeId}:${code}`)
      .digest();
  }

  async requestOtp(phone: string): Promise<OtpWindow | 'otp_resend_limited' | 'sms_unavailable' | 'account_unavailable'> {
    const config = this.config.otp;
    const testMode = config.mode === 'test';
    const challengeId = randomUUID();
    const code = testMode ? String(fixtureOtp) : newSmsOtp();
    const stored = await inTransaction(this.pool, async (db) => {
      await lockUserIdentity(db, config.mode, phone);
      const user = await db.query('SELECT deleted_at FROM lyzana_users WHERE auth_mode = $1 AND phone = $2 FOR UPDATE', [config.mode, phone]);
      if (user.rows[0]?.deleted_at) return null;
      return db.query<OtpWindow>(`
      INSERT INTO lyzana_otp_challenges (
        auth_mode, phone, challenge_id, code_hash, delivered, expires_at, resend_at
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp() + interval '5 minutes', clock_timestamp() + interval '1 minute')
      ON CONFLICT (auth_mode, phone) DO UPDATE SET
        challenge_id = EXCLUDED.challenge_id, code_hash = EXCLUDED.code_hash,
        delivered = EXCLUDED.delivered, failed_attempts = 0, consumed_at = NULL,
        expires_at = clock_timestamp() + interval '5 minutes',
        resend_at = clock_timestamp() + interval '1 minute'
      WHERE lyzana_otp_challenges.resend_at <= clock_timestamp()
      RETURNING resend_at AS "resendAt", expires_at AS "expiresAt"
      `, [config.mode, phone, challengeId, this.hashCode(phone, challengeId, code), testMode]);
    });

    if (!stored) return 'account_unavailable';
    const challenge = stored.rows[0];
    if (!challenge) return 'otp_resend_limited';
    if (config.mode === 'farazsms') {
      try {
        await sendFarazSms(config.farazsms, phone, code, challengeId);
      } catch {
        return 'sms_unavailable';
      }
      const delivery = await this.pool.query(`
        UPDATE lyzana_otp_challenges SET delivered = true
        WHERE auth_mode = $1 AND phone = $2 AND challenge_id = $3 AND expires_at > clock_timestamp()
      `, [config.mode, phone, challengeId]);
      if (delivery.rowCount !== 1) return 'sms_unavailable';
    }
    return challenge;
  }

  async verifyOtp(phone: string, code: string, device: DeviceMetadata | null = null): Promise<Session | OtpError> {
    const mode = this.config.otp.mode;
    return inTransaction(this.pool, async (db) => {
      await lockUserIdentity(db, mode, phone);
      // Match the trash lifecycle's lock order. A deleted account can only return through restore.
      const existing = await db.query('SELECT id, deleted_at FROM lyzana_users WHERE auth_mode = $1 AND phone = $2 FOR UPDATE', [mode, phone]);
      if (existing.rows[0]?.deleted_at) return 'account_unavailable';
      const result = await db.query<Challenge>(`
        SELECT challenge_id, code_hash, expires_at, delivered, failed_attempts, consumed_at
        FROM lyzana_otp_challenges WHERE auth_mode = $1 AND phone = $2 FOR UPDATE
      `, [mode, phone]);
      const challenge = result.rows[0];
      if (!challenge || !challenge.delivered || challenge.consumed_at) return 'otp_request_required';

      const checkedAt = await db.query<{ now: Date }>('SELECT clock_timestamp() AS now');
      if (challenge.expires_at <= checkedAt.rows[0].now) return 'otp_expired';
      if (challenge.failed_attempts >= maxAttempts) return 'otp_attempts_exhausted';

      const submitted = this.hashCode(phone, challenge.challenge_id, code);
      if (!timingSafeEqual(challenge.code_hash, submitted)) {
        await db.query(`
          UPDATE lyzana_otp_challenges SET failed_attempts = failed_attempts + 1
          WHERE auth_mode = $1 AND phone = $2
        `, [mode, phone]);
        return 'otp_invalid';
      }

      await db.query(`
        UPDATE lyzana_otp_challenges SET consumed_at = clock_timestamp()
        WHERE auth_mode = $1 AND phone = $2
      `, [mode, phone]);
      const user = await db.query<Account>(`
        INSERT INTO lyzana_users (id, auth_mode, phone, first_signed_in_at) VALUES ($1, $2, $3, clock_timestamp())
        ON CONFLICT (auth_mode, phone) DO UPDATE SET
          phone = EXCLUDED.phone,
          first_signed_in_at = COALESCE(lyzana_users.first_signed_in_at, EXCLUDED.first_signed_in_at)
        WHERE lyzana_users.deleted_at IS NULL
        RETURNING id, phone, display_name AS "displayName"
      `, [randomUUID(), mode, phone]);
      const account = user.rows[0];
      if (!account) return 'account_unavailable';
      const token = randomBytes(32).toString('base64url');
      const session = await db.query<{ expiresAt: Date }>(`
        INSERT INTO lyzana_sessions (token_hash, user_id, expires_at)
        VALUES ($1, $2, clock_timestamp() + interval '30 days') RETURNING expires_at AS "expiresAt"
      `, [tokenHash(token), account.id]);
      const signedIn = await db.query<{ signedInAt: Date }>(`INSERT INTO lyzana_sign_ins (id, user_id, device)
        VALUES ($1, $2, $3) RETURNING signed_in_at AS "signedInAt"`, [randomUUID(), account.id, device ? JSON.stringify(device) : null]);
      if (device) await db.query(`INSERT INTO lyzana_user_devices (user_id, device, observed_at) VALUES ($1, $2, $3)
        ON CONFLICT (user_id) DO UPDATE SET device = EXCLUDED.device, observed_at = EXCLUDED.observed_at`,
      [account.id, JSON.stringify(device), signedIn.rows[0].signedInAt]);
      return { account, token, expiresAt: session.rows[0].expiresAt };
    });
  }

  async getAccount(token: string) {
    const result = await this.pool.query<Account>(`
      SELECT u.id, u.phone, u.display_name AS "displayName"
      FROM lyzana_users u JOIN lyzana_sessions s ON s.user_id = u.id
      WHERE s.token_hash = $1 AND u.auth_mode = $2 AND u.deleted_at IS NULL AND s.expires_at > clock_timestamp()
    `, [tokenHash(token), this.config.otp.mode]);
    return result.rows[0] ?? null;
  }

  async updateAccount(token: string, displayName: string | null) {
    const result = await this.pool.query<Account>(`
      UPDATE lyzana_users u SET display_name = $3 FROM lyzana_sessions s
      WHERE s.user_id = u.id AND s.token_hash = $1 AND u.auth_mode = $2 AND u.deleted_at IS NULL AND s.expires_at > clock_timestamp()
      RETURNING u.id, u.phone, u.display_name AS "displayName"
    `, [tokenHash(token), this.config.otp.mode, displayName]);
    return result.rows[0] ?? null;
  }

  async logout(token: string) {
    await this.pool.query(`
      DELETE FROM lyzana_sessions s USING lyzana_users u
      WHERE s.user_id = u.id AND s.token_hash = $1 AND u.auth_mode = $2
    `, [tokenHash(token), this.config.otp.mode]);
  }

  async updateDevice(token: string, device: DeviceMetadata) {
    return inTransaction(this.pool, async (db) => {
      const account = await db.query<{ id: string }>(`SELECT u.id FROM lyzana_users u
        JOIN lyzana_sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND u.auth_mode = $2
        AND u.deleted_at IS NULL AND s.expires_at > clock_timestamp() FOR UPDATE OF u`, [tokenHash(token), this.config.otp.mode]);
      if (!account.rows[0]) return false;
      await db.query(`INSERT INTO lyzana_user_devices (user_id, device) VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET device = EXCLUDED.device, observed_at = clock_timestamp()`,
      [account.rows[0].id, JSON.stringify(device)]);
      return true;
    });
  }
}
