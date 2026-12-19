CREATE TABLE lyzana_admins (
  user_id uuid PRIMARY KEY REFERENCES lyzana_users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE lyzana_app_settings (
  auth_mode text PRIMARY KEY CHECK (auth_mode IN ('test', 'farazsms')),
  app_name text NOT NULL DEFAULT 'لیزانا' CHECK (char_length(app_name) BETWEEN 1 AND 80),
  support_phone text NOT NULL DEFAULT '' CHECK (support_phone = '' OR support_phone ~ '^\+989[0-9]{9}$'),
  new_analyses_enabled boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO lyzana_app_settings (auth_mode) VALUES ('test'), ('farazsms');

CREATE TABLE lyzana_admin_audit (
  id uuid PRIMARY KEY,
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  actor_user_id uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('admin.bootstrap', 'admin.created', 'admin.updated', 'settings.updated')),
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX lyzana_admin_audit_mode_time_idx ON lyzana_admin_audit(auth_mode, created_at DESC, id);
CREATE INDEX lyzana_users_mode_created_idx ON lyzana_users(auth_mode, created_at DESC, id);
