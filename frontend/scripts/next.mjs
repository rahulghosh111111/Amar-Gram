// scripts/next.mjs — runs Next.js with the ports and backend address from backend/.env.
//
//   npm run dev     →  next dev   -p WEB_PORT
//   npm start       →  next start -p WEB_PORT
//   npm run build   →  next build              (BACKEND_URL is baked into the proxy rules)
//
// See scripts/ports.mjs for where each value comes from.

import { spawn }     from 'child_process';
import { loadPorts } from './ports.mjs';

const mode = ['dev', 'start', 'build'].includes(process.argv[2]) ? process.argv[2] : 'dev';
const { webPort, backendUrl } = loadPorts();

const command = mode === 'build' ? 'next build' : `next ${mode} -p ${webPort}`;
console.log(`🌐 Website ${mode === 'build' ? 'build' : `on http://localhost:${webPort}`} · forwards /api to ${backendUrl}`);

const child = spawn(command, {
  stdio: 'inherit',
  shell: true,
  env:   { ...process.env, BACKEND_URL: backendUrl },
});
child.on('exit', code => process.exit(code ?? 0));
