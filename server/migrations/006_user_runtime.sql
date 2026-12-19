CREATE TABLE lyzana_sign_ins (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES lyzana_users(id) ON DELETE CASCADE,
  signed_in_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  device jsonb CHECK (device IS NULL OR (jsonb_typeof(device) = 'object' AND device ? 'platform' AND device->>'platform' IN ('ios', 'android'))),
  source text NOT NULL DEFAULT 'otp' CHECK (source IN ('otp', 'retained_session', 'first_known'))
);
CREATE INDEX lyzana_sign_ins_user_date_idx ON lyzana_sign_ins(user_id, signed_in_at DESC, id);

CREATE TABLE lyzana_user_devices (
  user_id uuid PRIMARY KEY REFERENCES lyzana_users(id) ON DELETE CASCADE,
  device jsonb NOT NULL CHECK (jsonb_typeof(device) = 'object' AND device ? 'platform' AND device->>'platform' IN ('ios', 'android')),
  observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Historical sessions are evidence of successful sign-ins, not attempted logins.
-- A known first timestamp can precede its session insert by a few milliseconds.
-- Reconcile that first retained session conservatively to avoid duplicating one login.
INSERT INTO lyzana_sign_ins (id, user_id, signed_in_at, source)
SELECT gen_random_uuid(), s.user_id,
  CASE WHEN row_number() OVER (PARTITION BY s.user_id ORDER BY s.created_at, s.token_hash) = 1
      AND u.first_signed_in_at <= s.created_at
      AND u.first_signed_in_at >= s.created_at - interval '5 seconds'
    THEN u.first_signed_in_at ELSE s.created_at END,
  'retained_session'
FROM lyzana_sessions s JOIN lyzana_users u ON u.id = s.user_id;

-- Preserve a separately known earlier sign-in when no retained row represents it.
-- Unknown dates stay unknown; registration dates never generate login history.
INSERT INTO lyzana_sign_ins (id, user_id, signed_in_at, source)
SELECT gen_random_uuid(), u.id, u.first_signed_in_at, 'first_known'
FROM lyzana_users u WHERE u.first_signed_in_at IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM lyzana_sign_ins s WHERE s.user_id = u.id AND s.signed_in_at = u.first_signed_in_at
);
