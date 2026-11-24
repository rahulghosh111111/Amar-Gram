// scripts/make-admin.js — give an existing account admin rights.
//
// Usage (from the backend folder):
//   npm run make-admin -- you@example.com
//   npm run make-admin -- you@example.com --revoke     (back to a normal user)
//
// The account must already exist: register it in the app first.

import dotenv   from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

const email  = process.argv[2]?.trim().toLowerCase();
const revoke = process.argv.includes('--revoke');

if (!email || email.startsWith('--')) {
  console.error('Usage: npm run make-admin -- <email> [--revoke]');
  process.exit(1);
}
if (!process.env.POSTGRES_URL) {
  console.error('POSTGRES_URL is not set. Check backend/.env');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.POSTGRES_URL,
  ssl: process.env.POSTGRES_URL.includes('localhost') ? false : { rejectUnauthorized: false },
});

try {
  const role = revoke ? 'user' : 'admin';
  const { rows } = await pool.query(
    'UPDATE users SET role=$1 WHERE email=$2 RETURNING username',
    [role, email],
  );
  if (!rows.length) {
    console.error(`No account with email ${email}. Register it in the app first.`);
    process.exitCode = 1;
  } else {
    console.log(`${rows[0].username} (${email}) is now: ${role}. Refresh the app to see the change.`);
  }
} catch (err) {
  console.error('Failed:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
