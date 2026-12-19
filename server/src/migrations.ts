import { readdir, readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { inTransaction } from './db.js';

const migrationDir = new URL('../migrations/', import.meta.url);

export async function migrate(pool: Pool) {
  const files = (await readdir(migrationDir)).filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)).sort();
  await inTransaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lyzana_server_migrations'))");
    await db.query(`
      CREATE TABLE IF NOT EXISTS lyzana_schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
      )
    `);
    const applied = await db.query<{ version: string }>('SELECT version FROM lyzana_schema_migrations');
    const versions = new Set(applied.rows.map((row) => row.version));
    for (const file of files) {
      if (versions.has(file)) continue;
      await db.query(await readFile(new URL(file, migrationDir), 'utf8'));
      await db.query('INSERT INTO lyzana_schema_migrations (version) VALUES ($1)', [file]);
    }
  });
}
