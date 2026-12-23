// dev.mjs — the app with its interface served by Vite (changes show without a rebuild): `npm run dev`.
import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electron from 'electron';
import { sandboxArgs } from './linux-sandbox.mjs';

const server = await createServer({ configFile: new URL('../vite.config.mjs', import.meta.url).pathname });
await server.listen();
const url = server.resolvedUrls.local[0];

const app = spawn(String(electron), [...sandboxArgs(), '.'], {
  stdio: 'inherit',
  env: { ...process.env, ORKOSI_DESKTOP_DEV_URL: url },
});
app.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
