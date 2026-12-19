import { bootstrapOwner } from './admin.js';
import { readConfig } from './config.js';
import { createPool } from './db.js';
import { migrate } from './migrations.js';

const args = process.argv.slice(2);
function argument(name: string) {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
}
const phone = argument('--phone');
if (!phone || !/^\+989[0-9]{9}$/.test(phone) || args.some((arg, index) => index % 2 === 0 && !['--phone', '--name'].includes(arg))) {
  console.error('Usage: npm run admin:bootstrap -- --phone +989XXXXXXXXX --name "نام مدیر"');
  process.exitCode = 1;
} else {
  let pool: ReturnType<typeof createPool> | undefined;
  try {
    const config = readConfig();
    pool = createPool(config.databaseUrl);
    await migrate(pool);
    const owner = await bootstrapOwner(pool, config.otp.mode, phone, argument('--name'));
    console.log(owner.created ? 'The first administrator is ready. Sign in with the configured OTP provider.' : 'This owner account is already configured.');
    if (config.otp.mode === 'test') console.log('Development OTP: 123456. Test OTP is disabled in production.');
  } catch (error) {
    // Configuration and bootstrap errors contain no database credentials or OTP secrets.
    console.error(error instanceof Error && (error.message.startsWith('An active owner') || error.message.startsWith('Set ') || error.message.includes('disabled in production'))
      ? error.message : 'Administrator setup failed. Check PostgreSQL and the server configuration.');
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}
