CREATE TABLE lyzana_bom_entries (
  id uuid PRIMARY KEY,
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  entry_group text NOT NULL CHECK (entry_group IN ('server', 'maintenance', 'google', 'domain', 'revenue', 'funding')),
  category text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  amount numeric(28, 8) NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (currency IN ('USD', 'IRT', 'IRR', 'EUR', 'GBP', 'AED')),
  entry_date date NOT NULL,
  billing_period text CHECK (billing_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  counterparty text CHECK (char_length(counterparty) <= 160),
  reference text CHECK (char_length(reference) <= 160),
  notes text CHECK (char_length(notes) <= 4000),
  created_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  voided_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  voided_at timestamptz,
  CHECK (
    (entry_group = 'server' AND category IN ('vps', 'backup', 'storage', 'bandwidth', 'other')) OR
    (entry_group = 'maintenance' AND category IN ('chatgpt', 'ai_tools', 'salary', 'other')) OR
    (entry_group = 'google' AND category IN ('registration', 'publishing', 'other')) OR
    (entry_group = 'domain' AND category IN ('registration', 'renewal', 'dns', 'privacy', 'ssl', 'other')) OR
    (entry_group = 'revenue' AND category IN ('subscription', 'service', 'other')) OR
    (entry_group = 'funding' AND category IN ('founder', 'investment', 'other'))
  )
);
CREATE INDEX lyzana_bom_entries_mode_date_idx ON lyzana_bom_entries(auth_mode, entry_date DESC, id);
CREATE INDEX lyzana_bom_entries_mode_group_currency_idx ON lyzana_bom_entries(auth_mode, entry_group, currency, entry_date);

CREATE TABLE lyzana_bom_google (
  auth_mode text PRIMARY KEY CHECK (auth_mode IN ('test', 'farazsms')),
  developer_name text NOT NULL DEFAULT '' CHECK (char_length(developer_name) <= 160),
  account_type text NOT NULL DEFAULT '' CHECK (account_type IN ('', 'personal', 'organization')),
  registration_status text NOT NULL DEFAULT '' CHECK (registration_status IN ('', 'pending', 'registered')),
  package_name text NOT NULL DEFAULT '' CHECK (package_name = '' OR package_name ~ '^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$'),
  release_track text NOT NULL DEFAULT '' CHECK (release_track IN ('', 'internal', 'closed', 'open', 'production')),
  store_url text NOT NULL DEFAULT '' CHECK (store_url = '' OR store_url ~ '^https://play[.]google[.]com/store/apps/details[?]id='),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  updated_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  updated_at timestamptz
);
INSERT INTO lyzana_bom_google (auth_mode) VALUES ('test'), ('farazsms');

ALTER TABLE lyzana_admin_audit DROP CONSTRAINT lyzana_admin_audit_action_check;
ALTER TABLE lyzana_admin_audit ADD CONSTRAINT lyzana_admin_audit_action_check CHECK (action IN (
  'admin.bootstrap', 'admin.created', 'admin.updated', 'settings.updated',
  'trash.moved', 'trash.restored', 'trash.purged', 'bom.api_imported',
  'bom.entry_created', 'bom.entry_updated', 'bom.entry_voided', 'bom.entry_restored', 'bom.google_updated'
));
