ALTER TABLE lyzana_bom_entries DROP CONSTRAINT lyzana_bom_entries_entry_group_check;
ALTER TABLE lyzana_bom_entries ADD CONSTRAINT lyzana_bom_entries_entry_group_check
  CHECK (entry_group IN ('server', 'maintenance', 'google', 'apple', 'domain', 'revenue', 'funding'));
ALTER TABLE lyzana_bom_entries DROP CONSTRAINT lyzana_bom_entries_check;
ALTER TABLE lyzana_bom_entries ADD CONSTRAINT lyzana_bom_entries_category_check CHECK (
  (entry_group = 'server' AND category IN ('vps', 'backup', 'storage', 'bandwidth', 'other')) OR
  (entry_group = 'maintenance' AND category IN ('chatgpt', 'ai_tools', 'salary', 'other')) OR
  (entry_group IN ('google', 'apple') AND category IN ('registration', 'publishing', 'other')) OR
  (entry_group = 'domain' AND category IN ('registration', 'renewal', 'dns', 'privacy', 'ssl', 'other')) OR
  (entry_group = 'revenue' AND category IN ('subscription', 'service', 'other')) OR
  (entry_group = 'funding' AND category IN ('founder', 'investment', 'other'))
);

CREATE TABLE lyzana_bom_apple (
  auth_mode text PRIMARY KEY CHECK (auth_mode IN ('test', 'farazsms')),
  developer_name text NOT NULL DEFAULT '' CHECK (char_length(developer_name) <= 160),
  account_type text NOT NULL DEFAULT '' CHECK (account_type IN ('', 'personal', 'organization')),
  registration_status text NOT NULL DEFAULT '' CHECK (registration_status IN ('', 'pending', 'registered')),
  apple_id text NOT NULL DEFAULT '' CHECK (apple_id = '' OR apple_id ~ '^[1-9][0-9]{0,19}$'),
  bundle_id text NOT NULL DEFAULT '' CHECK (char_length(bundle_id) <= 255 AND (bundle_id = '' OR bundle_id ~ '^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$')),
  release_track text NOT NULL DEFAULT '' CHECK (release_track IN ('', 'internal', 'external', 'production')),
  store_url text NOT NULL DEFAULT '' CHECK (char_length(store_url) <= 2048 AND (store_url = '' OR store_url ~ '^https://apps[.]apple[.]com/')),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  updated_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  updated_at timestamptz,
  CHECK (apple_id = '' OR store_url = '' OR store_url ~ ('/id' || apple_id || '/?([?].*)?$'))
);
INSERT INTO lyzana_bom_apple (auth_mode) VALUES ('test'), ('farazsms');

-- Empty until a future, explicitly configured App Store connection supplies real data.
-- App IDs remain text so large identifiers are never rounded by JavaScript.
CREATE TABLE lyzana_bom_apple_downloads (
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  apple_id text NOT NULL CHECK (apple_id ~ '^[1-9][0-9]{0,19}$'),
  install_date date NOT NULL CHECK (install_date >= DATE '0001-01-01' AND install_date <= DATE '9999-12-31'),
  downloads bigint NOT NULL CHECK (downloads BETWEEN 0 AND 9007199254740991),
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (auth_mode, apple_id, install_date)
);

ALTER TABLE lyzana_admin_audit DROP CONSTRAINT lyzana_admin_audit_action_check;
ALTER TABLE lyzana_admin_audit ADD CONSTRAINT lyzana_admin_audit_action_check CHECK (action IN (
  'admin.bootstrap', 'admin.created', 'admin.updated', 'settings.updated',
  'trash.moved', 'trash.restored', 'trash.purged', 'bom.api_imported',
  'bom.entry_created', 'bom.entry_updated', 'bom.entry_voided', 'bom.entry_restored', 'bom.google_updated',
  'bom.google_downloads_imported', 'bom.apple_updated'
));
