CREATE TABLE lyzana_bom_api_calls (
  id uuid PRIMARY KEY,
  auth_mode text NOT NULL CHECK (auth_mode IN ('test', 'farazsms')),
  generation_id text CHECK (generation_id ~ '^gen-[A-Za-z0-9][A-Za-z0-9_-]{0,199}$'),
  occurred_at timestamptz NOT NULL,
  model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 200),
  provider text CHECK (char_length(provider) BETWEEN 1 AND 160),
  status text NOT NULL CHECK (status IN ('completed', 'failed', 'unknown')),
  input_tokens bigint CHECK (input_tokens BETWEEN 0 AND 9007199254740991),
  output_tokens bigint CHECK (output_tokens BETWEEN 0 AND 9007199254740991),
  cost_usd numeric CHECK (cost_usd >= 0 AND cost_usd NOT IN ('NaN'::numeric, 'Infinity'::numeric)),
  record_source text NOT NULL CHECK (record_source IN ('response', 'generation')),
  cost_source text CHECK (cost_source IN ('response', 'generation')),
  http_status smallint CHECK (http_status BETWEEN 100 AND 599),
  failure_kind text CHECK (failure_kind IN ('http_error', 'provider_error', 'network_error', 'aborted', 'invalid_response')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (auth_mode, generation_id)
);
CREATE INDEX lyzana_bom_api_mode_time_idx ON lyzana_bom_api_calls(auth_mode, occurred_at DESC, id);
CREATE INDEX lyzana_bom_api_mode_day_idx ON lyzana_bom_api_calls(auth_mode, ((occurred_at AT TIME ZONE 'Asia/Tehran')::date));

ALTER TABLE lyzana_admin_audit DROP CONSTRAINT lyzana_admin_audit_action_check;
ALTER TABLE lyzana_admin_audit ADD CONSTRAINT lyzana_admin_audit_action_check
  CHECK (action IN ('admin.bootstrap', 'admin.created', 'admin.updated', 'settings.updated',
    'trash.moved', 'trash.restored', 'trash.purged', 'bom.api_imported'));
