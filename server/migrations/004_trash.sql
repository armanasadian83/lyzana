ALTER TABLE lyzana_users ADD COLUMN deleted_at timestamptz;
ALTER TABLE lyzana_admins ADD COLUMN deleted_at timestamptz;
ALTER TABLE lyzana_analyses ADD COLUMN deleted_at timestamptz;
ALTER TABLE lyzana_reports ADD COLUMN deleted_at timestamptz;
ALTER TABLE lyzana_analysis_photos ADD COLUMN deleted_at timestamptz;
ALTER TABLE lyzana_admin_audit ADD COLUMN deleted_at timestamptz;

-- Keep the consumed allowance even when its report or analysis is later removed.
ALTER TABLE lyzana_users ADD COLUMN free_analysis_used boolean NOT NULL DEFAULT false;
UPDATE lyzana_users u SET free_analysis_used = true
WHERE EXISTS (SELECT 1 FROM lyzana_analyses a WHERE a.user_id = u.id AND a.status = 'completed')
   OR EXISTS (SELECT 1 FROM lyzana_analyses a JOIN lyzana_reports r ON r.analysis_id = a.id WHERE a.user_id = u.id);

CREATE TABLE lyzana_trash (
  id uuid PRIMARY KEY,
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  entity_type text NOT NULL CHECK (entity_type IN ('user', 'admin', 'analysis', 'report', 'photo', 'audit')),
  entity_id uuid NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 160),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  UNIQUE (auth_mode, entity_type, entity_id)
);
CREATE INDEX lyzana_trash_mode_time_idx ON lyzana_trash(auth_mode, deleted_at DESC, id);

-- Purges commit these keys in the same transaction as the record deletion.
-- The worker unlinks only committed, constrained keys and retries after a restart.
CREATE TABLE lyzana_photo_cleanup (
  file_key text PRIMARY KEY CHECK (file_key ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE lyzana_admin_audit DROP CONSTRAINT lyzana_admin_audit_action_check;
ALTER TABLE lyzana_admin_audit ADD CONSTRAINT lyzana_admin_audit_action_check
  CHECK (action IN ('admin.bootstrap', 'admin.created', 'admin.updated', 'settings.updated',
    'trash.moved', 'trash.restored', 'trash.purged'));
