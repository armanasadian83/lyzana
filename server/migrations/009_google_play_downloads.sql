CREATE TABLE lyzana_bom_google_downloads (
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  package_name text NOT NULL CHECK (package_name ~ '^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$'),
  install_date date NOT NULL CHECK (install_date >= DATE '0001-01-01' AND install_date <= DATE '9999-12-31'),
  installs bigint NOT NULL CHECK (installs BETWEEN 0 AND 9007199254740991),
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  imported_by uuid REFERENCES lyzana_users(id) ON DELETE SET NULL,
  PRIMARY KEY (auth_mode, package_name, install_date)
);

ALTER TABLE lyzana_admin_audit DROP CONSTRAINT lyzana_admin_audit_action_check;
ALTER TABLE lyzana_admin_audit ADD CONSTRAINT lyzana_admin_audit_action_check CHECK (action IN (
  'admin.bootstrap', 'admin.created', 'admin.updated', 'settings.updated',
  'trash.moved', 'trash.restored', 'trash.purged', 'bom.api_imported',
  'bom.entry_created', 'bom.entry_updated', 'bom.entry_voided', 'bom.entry_restored', 'bom.google_updated',
  'bom.google_downloads_imported'
));
