// scripts/setup-db.js — create the Amar Gram database and load all tables.
//
// Usage (from the project folder):
//   npm --prefix backend run setup-db
//
// Reads POSTGRES_URL from backend/.env (or the environment), so you never type
// the database password on the command line. Safe to run again: each migration
// file is applied once and recorded in the schema_migrations table, so later
// runs only apply new migration files.

import dotenv        from 'dotenv';
import fs            from 'fs/promises';
import path          from 'path';
import { fileURLToPath } from 'url';
import pg            from 'pg';

dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env') });

// Run in this order. Add new migration files to the END of this list.
const MIGRATIONS = [
  'cactusmart-db.sql',
  'cart-migration.sql',
  'orders-migration.sql',
  'rating-migration.sql',
  'auth-migration.sql',
  'payment-migration.sql',
  'razorpay-migration.sql',
  'pushpayan-catalog-migration.sql',
  'delivery-features-migration.sql',
  'amargram-catalog-migration.sql',
  'sellers-migration.sql',
  'ads-migration.sql',
];

const DB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'database');
const raw    = (process.env.POSTGRES_URL ?? '').trim();

function fail(msg) { console.error(`\n❌ ${msg}\n`); process.exit(1); }

if (!raw) fail('POSTGRES_URL is empty. Put your database address in backend/.env first.');
if (raw.includes('PUT_YOUR_POSTGRES_PASSWORD_HERE'))
  fail('Replace PUT_YOUR_POSTGRES_PASSWORD_HERE in backend/.env with your PostgreSQL password.');

let target;
try { target = new URL(raw); } catch {
  fail('POSTGRES_URL is not a valid address. If your password contains @ : / # ? % or spaces, ' +
       'those characters must be written in URL form (e.g. @ → %40). Ask for help if unsure.');
}
const dbName = decodeURIComponent(target.pathname.replace(/^\//, '')) || 'cactusmart';
if (!/^[a-z_][a-z0-9_]*$/i.test(dbName)) fail(`Unusual database name "${dbName}". Use letters, digits and _ only.`);

const ssl = ['localhost', '127.0.0.1', '::1'].includes(target.hostname) ? false : { rejectUnauthorized: false };
const urlFor = name => { const u = new URL(raw); u.pathname = `/${name}`; return u.toString(); };

async function connect(name) {
  const client = new pg.Client({ connectionString: urlFor(name), ssl });
  try { await client.connect(); return client; }
  catch (err) {
    if (err.code === '28P01') fail('PostgreSQL rejected the password in POSTGRES_URL. Check it in backend/.env.');
    if (err.code === 'ECONNREFUSED') fail(`Nothing is listening on ${target.hostname}:${target.port || 5432}. Is PostgreSQL running?`);
    throw err;
  }
}

// 1. Create the database if it doesn't exist (connect to the built-in "postgres" DB for that)
const admin = await connect('postgres');
const { rows: [server] } = await admin.query("SELECT current_setting('server_version') AS v");
console.log(`🐘 Connected to PostgreSQL ${server.v} at ${target.hostname}:${target.port || 5432} as ${decodeURIComponent(target.username)}`);
const { rowCount: exists } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
if (!exists) {
  await admin.query(`CREATE DATABASE "${dbName}" ENCODING 'UTF8' TEMPLATE template0`);
  console.log(`✅ Created database "${dbName}" (UTF-8)`);
} else {
  console.log(`ℹ️  Database "${dbName}" already exists`);
}
await admin.end();

// 2. Apply migrations that haven't been applied yet
const db = await connect(dbName);
await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
  filename   TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`);
const { rows: done } = await db.query('SELECT filename FROM schema_migrations');
const applied = new Set(done.map(r => r.filename));

if (applied.size === 0) {
  // A database that already has Amar Gram tables but no record of migrations
  // was set up by hand. Re-running the base schema would duplicate the sample data.
  const { rowCount: hasTables } = await db.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'cactus'");
  if (hasTables) {
    await db.end();
    fail(`"${dbName}" already has Amar Gram tables that were loaded by hand, so they weren't touched.\n` +
         '   Apply any new migration files manually with psql (see README), or use a new database name.');
  }
}

let count = 0;
for (const file of MIGRATIONS) {
  if (applied.has(file)) continue;
  const sql = await fs.readFile(path.join(DB_DIR, file), 'utf8');
  try {
    await db.query('BEGIN');
    await db.query(sql);
    await db.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
    await db.query('COMMIT');
    console.log(`✅ Applied ${file}`);
    count++;
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    await db.end();
    fail(`${file} failed: ${err.message}`);
  }
}

const { rows: [stats] } = await db.query(
  'SELECT (SELECT count(*) FROM cactus)::int AS products, (SELECT count(*) FROM categories)::int AS categories, (SELECT count(*) FROM auction)::int AS auctions');
await db.end();
console.log(count ? `\n🎉 Done: ${count} migration(s) applied.` : '\n✅ Already up to date. Nothing to apply.');
console.log(`   ${stats.products} products, ${stats.categories} categories, ${stats.auctions} auctions in "${dbName}".`);
