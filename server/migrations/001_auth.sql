CREATE TABLE lyzana_users (
  id uuid PRIMARY KEY,
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  phone text NOT NULL CHECK (phone ~ '^\+989[0-9]{9}$'),
  display_name text CHECK (char_length(display_name) <= 80),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (auth_mode, phone)
);

CREATE TABLE lyzana_otp_challenges (
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  phone text NOT NULL CHECK (phone ~ '^\+989[0-9]{9}$'),
  challenge_id uuid NOT NULL,
  code_hash bytea NOT NULL CHECK (octet_length(code_hash) = 32),
  failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
  delivered boolean NOT NULL,
  expires_at timestamptz NOT NULL,
  resend_at timestamptz NOT NULL,
  consumed_at timestamptz,
  PRIMARY KEY (auth_mode, phone)
);

CREATE TABLE lyzana_sessions (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  user_id uuid NOT NULL REFERENCES lyzana_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX lyzana_sessions_user_id_idx ON lyzana_sessions(user_id);
CREATE INDEX lyzana_sessions_expiration_idx ON lyzana_sessions(expires_at);
