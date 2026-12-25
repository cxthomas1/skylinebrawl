// The one command: npm start. Installs what is missing, starts the game, opens the browser.
// Options: --no-open (don't open a browser), --port 5173
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const fail = (msg) => { console.error('\n  ' + msg + '\n'); process.exit(1); };

const [major, minor] = process.versions.node.split('.').map(Number);
if (!(major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19))) {
  fail(`Skyline Brawl needs Node 22.12 or newer (20.19 also works). You have ${process.versions.node}.\n  Get it from https://nodejs.org, then run npm start again.`);
}

process.chdir(root);
installIfNeeded();

const { createServer } = await import('vite');
const portArg = args.indexOf('--port');
const port = portArg >= 0 ? Number(args[portArg + 1]) : 5173;
if (!Number.isInteger(port) || port < 1 || port > 65535) fail('--port needs a number, for example: npm start -- --port 5180');

let server;
let closing = false;
const stop = async () => {
  if (closing) process.exit(0); // second Ctrl+C: leave now
  closing = true;
  setTimeout(() => process.exit(0), 1500).unref();
  await server?.close().catch(() => {});
  process.exit(0);
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, stop);

try {
  server = await createServer({ root, logLevel: 'warn', server: { port, host: true, open: !args.includes('--no-open') && hasDesktop() } });
  await server.listen();
} catch (err) {
  fail('The game could not start: ' + (err?.message ?? err));
}

const local = server.resolvedUrls?.local[0] ?? `http://localhost:${port}/`;
const lan = bestLan(server.resolvedUrls?.network ?? []);
console.log(`\n  SKYLINE BRAWL is running\n\n  This computer:  ${local}`);
for (const url of lan) console.log(`  Your phone:     ${url}  (open this on your phone, same Wi-Fi)`);
if (!lan.length) console.log('  Your phone:     no network found. Join a Wi-Fi network and run npm start again.');
console.log('\n  Press Ctrl+C to stop.\n');

function installIfNeeded() {
  const lock = join(root, 'package-lock.json');
  const stamp = join(root, 'node_modules', '.package-lock.json'); // npm writes this after every install
  const missing = !existsSync(stamp) || !existsSync(join(root, 'node_modules', 'vite'));
  if (!missing && !(existsSync(lock) && statSync(lock).mtimeMs > statSync(stamp).mtimeMs + 1000)) return;
  console.log(missing ? '\n  First run: installing dependencies. This takes about a minute.\n' : '\n  Dependencies changed: updating them.\n');
  const cmd = [existsSync(lock) ? 'ci' : 'install', '--no-audit', '--no-fund'];
  // Under npm start, npm tells us where it lives. Otherwise use the one on the PATH (a .cmd file on Windows, so it needs a shell).
  const cli = process.env.npm_execpath;
  const res = cli && /npm-cli\.c?js$/.test(cli)
    ? spawnSync(process.execPath, [cli, ...cmd], { stdio: 'inherit' })
    : spawnSync(['npm', ...cmd].join(' '), { stdio: 'inherit', shell: true });
  if (res.status !== 0) fail('Installing dependencies failed. Check your internet connection, then run npm start again.\n  If it keeps failing, delete the node_modules folder and try once more.');
}

/** Opening a browser only makes sense where there is a screen. */
function hasDesktop() {
  if (process.env.CI || process.env.SSH_CONNECTION) return false;
  return process.platform === 'win32' || process.platform === 'darwin' || !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
}

/** Home routers use 192.168.x or 10.x; 172.x is usually Docker or WSL. */
function bestLan(urls) {
  const rank = (u) => (u.includes('//192.168.') ? 0 : u.includes('//10.') ? 1 : 2);
  const sorted = [...urls].sort((a, b) => rank(a) - rank(b));
  return sorted.filter((u) => rank(u) === rank(sorted[0])).slice(0, 2);
}
