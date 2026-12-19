import { readDatabaseUrl } from './config.js';
import { createPool } from './db.js';
import { migrate } from './migrations.js';

async function main() {
  const pool = createPool(readDatabaseUrl());
  try {
    await migrate(pool);
    console.log('PostgreSQL migrations applied.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
  const detail = typeof code === 'string' && /^[A-Z0-9_]+$/.test(code) ? ` (${code})` : '';
  console.error(`PostgreSQL migration failed${detail}. Check DATABASE_URL and database availability.`);
  process.exitCode = 1;
});
