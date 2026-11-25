// scripts/localdb.js — a private PostgreSQL server just for CactusMart.
//
// Uses the PostgreSQL programs you already have installed, but keeps its own
// data in PoojaNew/.localdb (ignored by git) and runs on port 5433. That means:
//   • no administrator rights needed
//   • no need to know the password of the system-wide PostgreSQL service
//   • it doesn't touch any other PostgreSQL on the computer
//
// Usage (from the project folder):
//   npm --prefix backend run db:init     first time: create it, save the password in backend/.env, start it
//   npm --prefix backend run db:start    start it (needed again after restarting the computer)
//   npm --prefix backend run db:stop     stop it
//   npm --prefix backend run db:status   is it running?
//
// It is a normal program, not a Windows service, so it doesn't start by itself
// after a reboot. Run db:start before starting the backend.

import { spawnSync }     from 'child_process';
import crypto            from 'crypto';
import fs                from 'fs';
import path              from 'path';
import { fileURLToPath } from 'url';

const ROOT     = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR      = path.join(ROOT, '.localdb');
const DATA     = path.join(DIR, 'pgdata');
const LOG      = path.join(DIR, 'postgres.log');
const ENV_FILE = path.join(ROOT, 'backend', '.env');
const PORT     = 5433;
const IS_WIN   = process.platform === 'win32';

function fail(msg) { console.error(`\n❌ ${msg}\n`); process.exit(1); }

/** Find a PostgreSQL program on PATH or in the default Windows install folder. */
function findBin(name) {
  const exe = IS_WIN ? `${name}.exe` : name;
  const found = spawnSync(IS_WIN ? 'where' : 'which', [exe], { encoding: 'utf8' });
  if (found.status === 0 && found.stdout.trim()) return found.stdout.split(/\r?\n/)[0].trim();
  const base = 'C:\\Program Files\\PostgreSQL';
  if (IS_WIN && fs.existsSync(base)) {
    const versions = fs.readdirSync(base).filter(v => /^\d+$/.test(v)).sort((a, b) => Number(b) - Number(a));
    for (const v of versions) {
      const p = path.join(base, v, 'bin', exe);
      if (fs.existsSync(p)) return p;
    }
  }
  fail(`Could not find ${exe}. Install PostgreSQL first (https://www.postgresql.org/download/).`);
}

const isInitialised = () => fs.existsSync(path.join(DATA, 'PG_VERSION'));
const isRunning     = () => spawnSync(findBin('pg_ctl'), ['-D', DATA, 'status'], { stdio: 'ignore' }).status === 0;

function init() {
  if (isInitialised()) {
    console.log(`ℹ️  The CactusMart database server already exists in ${DATA}`);
    return start();
  }
  fs.mkdirSync(DIR, { recursive: true });

  // Strong random password (letters and digits only, so it's safe inside a URL)
  const password = crypto.randomBytes(32).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
  const pwfile   = path.join(DIR, '.initdb-password');
  fs.writeFileSync(pwfile, `${password}\n`, { mode: 0o600 });
  try {
    const r = spawnSync(findBin('initdb'), [
      '-D', DATA, '-U', 'postgres', `--pwfile=${pwfile}`,
      '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C',
    ], { encoding: 'utf8' });
    if (r.status !== 0) fail(`initdb failed:\n${r.stderr || r.stdout}`);
  } finally {
    fs.rmSync(pwfile, { force: true });   // never leave the password lying around
  }

  fs.appendFileSync(path.join(DATA, 'postgresql.conf'),
    `\n# ── CactusMart local database ──\nport = ${PORT}\nlisten_addresses = 'localhost'\n`);

  // Save the connection address (with the password) in backend/.env
  const line = `POSTGRES_URL=postgresql://postgres:${password}@localhost:${PORT}/cactusmart`;
  let env = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
  env = /^POSTGRES_URL=/m.test(env)
    ? env.replace(/^POSTGRES_URL=[^\r\n]*/m, line)
    : `${env.trimEnd()}\n${line}\n`;
  fs.writeFileSync(ENV_FILE, env);

  console.log(`✅ Created a private PostgreSQL server for CactusMart in ${DATA}`);
  console.log('🔑 Its password was generated and saved in backend/.env (POSTGRES_URL). It is not shown here.');
  start();
}

function start() {
  if (!isInitialised()) fail('The CactusMart database server does not exist yet. Run: npm --prefix backend run db:init');
  if (isRunning()) return console.log(`✅ CactusMart database is already running on port ${PORT}`);
  // stdio 'ignore' so the server never holds on to this terminal's output
  const r = spawnSync(findBin('pg_ctl'), ['-D', DATA, '-l', LOG, '-w', '-t', '30', 'start'], { stdio: 'ignore' });
  if (r.status !== 0 || !isRunning()) fail(`The database did not start. Details are in ${LOG}`);
  console.log(`✅ CactusMart database is running on port ${PORT}`);
}

function stop() {
  if (!isInitialised() || !isRunning()) return console.log('ℹ️  CactusMart database is not running');
  const r = spawnSync(findBin('pg_ctl'), ['-D', DATA, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore' });
  if (r.status !== 0) fail(`Could not stop the database. Details are in ${LOG}`);
  console.log('🛑 CactusMart database stopped');
}

function status() {
  if (!isInitialised()) return console.log('❌ Not created yet. Run: npm --prefix backend run db:init');
  console.log(isRunning() ? `✅ Running on port ${PORT} (data in ${DATA})` : '🛑 Stopped. Start it with: npm --prefix backend run db:start');
}

const commands = { init, start, stop, status };
const cmd = process.argv[2];
if (!commands[cmd]) fail('Usage: node scripts/localdb.js <init|start|stop|status>');
commands[cmd]();
