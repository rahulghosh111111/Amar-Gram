// scripts/dev.mjs — start everything for local development with ONE command:
//
//   npm run dev        (from the PoojaNew folder)
//
// 1. installs packages the first time
// 2. starts the private database (if this project uses .localdb)
// 3. starts the backend (PORT) and the website (WEB_PORT) side by side,
//    with their output labelled [api] and [web]
// Ports come from backend/.env (PORT, default 3000; WEB_PORT, default 5173).
// Ctrl+C stops the backend and website. The database keeps running (like a
// service); stop it with `npm run db:stop`.

import { spawn, spawnSync } from 'child_process';
import fs                   from 'fs';
import net                  from 'net';
import path                 from 'path';
import { fileURLToPath }    from 'url';
import { loadPorts }        from '../frontend/scripts/ports.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { apiPort, webPort } = loadPorts();
const sh   = cmd => spawnSync(cmd, { cwd: ROOT, stdio: 'inherit', shell: true }).status;

// 1. First run: install packages
for (const dir of ['backend', 'frontend']) {
  if (!fs.existsSync(path.join(ROOT, dir, 'node_modules'))) {
    console.log(`📦 Installing ${dir} packages (first run only)…`);
    if (sh(`npm --prefix ${dir} install`) !== 0) process.exit(1);
  }
}

// 2. Private database, if this project has one
if (fs.existsSync(path.join(ROOT, '.localdb', 'pgdata'))) {
  if (sh('npm --prefix backend run --silent db:start') !== 0) process.exit(1);
}

// 3. Don't start twice: if the ports are taken, it's already running elsewhere
const inUse = port => new Promise(resolve => {
  const s = net.createConnection({ port, host: '127.0.0.1' });
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('error',   () => resolve(false));
});
for (const [port, what] of [[apiPort, 'backend'], [webPort, 'website']]) {
  if (await inUse(port)) {
    console.error(`\n❌ Port ${port} is already in use: the ${what} is probably already running in another window.`);
    console.error(`   Open http://localhost:${webPort}, or press Ctrl+C in that other window first.`);
    console.error('   (Or choose other ports with PORT / WEB_PORT in backend/.env.)\n');
    process.exit(1);
  }
}

// 4. Start backend + website with labelled output
const children = [];
let stopping = false;

function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync(`taskkill /PID ${child.pid} /T /F`, { shell: true, stdio: 'ignore' });
    else child.kill('SIGINT');
  }
  process.exit(code);
}

function start(label, color, dir) {
  const child  = spawn(`npm --prefix ${dir} run dev`, { cwd: ROOT, shell: true, env: { ...process.env, FORCE_COLOR: '1' } });
  const prefix = `\x1b[${color}m[${label}]\x1b[0m `;
  const relay  = stream => {
    let buffer = '';
    stream.on('data', chunk => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) console.log(prefix + line);
    });
  };
  relay(child.stdout);
  relay(child.stderr);
  child.on('exit', code => {
    if (!stopping) { console.log(`${prefix}stopped (exit code ${code}). Stopping the rest.`); stopAll(code ?? 1); }
  });
  children.push(child);
}

process.on('SIGINT',  () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

console.log(`🌵 Starting CactusMart… backend on port ${apiPort}, website on http://localhost:${webPort}`);
console.log('   Open the website when [web] says Ready. Ctrl+C stops it. (Ports are set in backend/.env.)\n');
start('api', 32, 'backend');
start('web', 36, 'frontend');
