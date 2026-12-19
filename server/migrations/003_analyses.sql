CREATE TABLE lyzana_analyses (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES lyzana_users(id),
  client_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('skin', 'hair')),
  status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'completed')),
  source text NOT NULL DEFAULT 'prototype' CHECK (source = 'prototype'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  UNIQUE (user_id, client_id)
);
CREATE INDEX lyzana_analyses_user_created_idx ON lyzana_analyses(user_id, created_at DESC);
CREATE TABLE lyzana_analysis_photos (
  id uuid PRIMARY KEY,
  analysis_id uuid NOT NULL REFERENCES lyzana_analyses(id),
  area_id text NOT NULL CHECK (area_id IN ('front', 'left', 'right', 'forehead', 'hairline', 'part', 'crown')),
  file_key text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 6291456),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (analysis_id, area_id)
);
CREATE TABLE lyzana_reports (
  id uuid PRIMARY KEY,
  analysis_id uuid NOT NULL UNIQUE REFERENCES lyzana_analyses(id),
  report jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
