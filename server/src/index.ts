import { createApp } from './app.js';
import { readConfig } from './config.js';
import { createPool } from './db.js';
import { startPhotoCleanupWorker } from './trash.js';

function start() {
  const config = readConfig();
  const pool = createPool(config.databaseUrl);
  let stopPhotoCleanup = () => {};
  const server = createApp(pool, config).listen(config.port, config.host, () => {
    stopPhotoCleanup = startPhotoCleanupWorker(pool);
    console.log(`Lyzana API running on port ${config.port}. OTP mode: ${config.otp.mode}.`);
  });

  server.once('error', () => {
    stopPhotoCleanup();
    console.error('Lyzana API could not bind to its configured host and port.');
    process.exitCode = 1;
    void pool.end();
  });

  function stop() {
    stopPhotoCleanup();
    server.close(() => { void pool.end(); });
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

try {
  start();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Lyzana API configuration is invalid.');
  process.exitCode = 1;
}
