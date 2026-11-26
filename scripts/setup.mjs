// scripts/setup.mjs — first-time setup on a new computer:
//
//   npm run setup      (from the PoojaNew folder)
//
// 1. creates backend/.env from backend/.env.example if it doesn't exist yet,
//    and generates JWT_SECRET if it's empty
// 2. installs the backend and website packages
// 3. creates the private database (LOCAL_DB_PORT) — unless POSTGRES_URL in
//    backend/.env already points at a database of your own
// 4. loads all the tables (setup-db)
// Safe to run again: every step skips what's already done.

import { spawnSync }     from 'child_process';
import crypto            from 'crypto';
import fs                from 'fs';
import path              from 'path';
import { fileURLToPath } from 'url';

const ROOT     = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = path.join(ROOT, 'backend', '.env');
const EXAMPLE  = path.join(ROOT, 'backend', '.env.example');
const sh = cmd => {
  const status = spawnSync(cmd, { cwd: ROOT, stdio: 'inherit', shell: true }).status;
  if (status !== 0) { console.error(`\n❌ "${cmd}" failed. Fix the problem above and run npm run setup again.\n`); process.exit(1); }
};

// 1. Settings file
if (!fs.existsSync(ENV_FILE)) {
  fs.copyFileSync(EXAMPLE, ENV_FILE);
  console.log('📝 Created backend/.env from backend/.env.example (all settings live there).');
}
let env = fs.readFileSync(ENV_FILE, 'utf8');
if (/^JWT_SECRET=[ \t]*\r?$/m.test(env)) {
  env = env.replace(/^JWT_SECRET=[ \t]*(\r?)$/m, (_, cr) => `JWT_SECRET=${crypto.randomBytes(48).toString('hex')}${cr}`);
  fs.writeFileSync(ENV_FILE, env);
  console.log('🔑 Generated a new JWT_SECRET in backend/.env.');
}

// 2. Packages
console.log('\n📦 Installing packages…');
sh('npm --prefix backend install');
sh('npm --prefix frontend install');

// 3. Database server
const url         = (env.match(/^POSTGRES_URL=([^\r\n]*)/m)?.[1] ?? '').trim();
const placeholder = !url || /your_password|PUT_YOUR_POSTGRES_PASSWORD_HERE/.test(url);
const hasLocalDb  = fs.existsSync(path.join(ROOT, '.localdb', 'pgdata'));
if (placeholder || hasLocalDb) {
  console.log('\n🐘 Private database…');
  sh('npm --prefix backend run --silent db:init');
} else {
  console.log('\n🐘 POSTGRES_URL already points at your own database, so no private database is created.');
}

// 4. Tables
console.log('\n📋 Loading tables…');
sh('npm --prefix backend run --silent setup-db');

console.log('\n🎉 Setup complete. Start everything with:  npm run dev\n');
