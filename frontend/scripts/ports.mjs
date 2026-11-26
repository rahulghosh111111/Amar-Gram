// scripts/ports.mjs — where the website and the backend run.
//
// The project keeps ALL its settings in ONE file: backend/.env.
//   PORT      the backend (Express API)   default 3000
//   WEB_PORT  this website (Next.js)       default 5173
// BACKEND_URL (where the website forwards /api/*) is worked out from PORT, unless
// you set it yourself, e.g. in your hosting dashboard when the backend is online.
//
// Real environment variables win over backend/.env (same rule as the backend's dotenv),
// so a hosting provider's settings are used when there is no backend/.env.

import fs                from 'fs';
import path              from 'path';
import { fileURLToPath } from 'url';

export const BACKEND_ENV_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend', '.env');

/** Minimal .env reader (KEY=value lines; quotes optional; # comments ignored). */
export function readEnvFile(file = BACKEND_ENV_FILE) {
  const values = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    values[m[1]] = v;
  }
  return values;
}

const asPort = (value, fallback) => {
  const n = Number.parseInt(String(value ?? ''), 10);
  return n > 0 && n < 65536 ? n : fallback;
};

export function loadPorts() {
  const fileEnv = readEnvFile();
  const get     = key => (process.env[key]?.trim() || fileEnv[key]?.trim() || '');
  const apiPort = asPort(get('PORT'), 3000);
  const webPort = asPort(get('WEB_PORT'), 5173);
  const backendUrl = (get('BACKEND_URL') || `http://localhost:${apiPort}`).replace(/\/$/, '');
  return { apiPort, webPort, backendUrl, envFileFound: fs.existsSync(BACKEND_ENV_FILE) };
}
