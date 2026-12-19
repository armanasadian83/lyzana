import { Pool, type PoolClient } from 'pg';

export function createPool(connectionString: string) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000, statement_timeout: 6000, max: 10 });
  pool.on('error', () => { console.error('An idle PostgreSQL connection closed unexpectedly.'); });
  return pool;
}

export async function inTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let brokenConnection = false;
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      brokenConnection = true;
    }
    throw error;
  } finally {
    client.release(brokenConnection);
  }
}
