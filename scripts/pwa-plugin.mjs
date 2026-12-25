// Vite plugin: after a build, write dist/sw.js with the file list and a version made from every file's contents.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEMPLATE = fileURLToPath(new URL('./sw.template.js', import.meta.url));
// Not needed offline: host config, the worker itself, the single-file copy, source maps.
const SKIP = /^(_headers|_redirects|sw\.js|index\.html|skyline-brawl\.html)$|\.map$|(^|\/)\./;

export function pwaPlugin() {
  let out = 'dist';
  let ok = true;
  return {
    name: 'skyline-pwa',
    apply: 'build',
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    buildEnd(err) { ok = !err; },
    closeBundle() {
      if (ok) writeWorker(out);
    },
  };
}

export function writeWorker(out) {
  const files = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(out, join(e.parentPath ?? e.path, e.name)).split(sep).join('/'))
    .filter((f) => !SKIP.test(f))
    .sort();
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  const entry = files.find((f) => f.startsWith('assets/') && f.endsWith('.js') && html.includes(f));
  if (!entry) throw new Error('pwa: no script from assets/ found in index.html');
  const template = readFileSync(TEMPLATE, 'utf8');
  const hash = createHash('sha256').update(template).update(html);
  for (const f of files) hash.update('\0' + f + '\0').update(readFileSync(join(out, f)));
  const values = { __VERSION__: hash.digest('hex').slice(0, 12), __ENTRY__: entry, __FILES__: JSON.stringify(files) };
  writeFileSync(join(out, 'sw.js'), template.replace(/__(VERSION|ENTRY|FILES)__/g, (k) => values[k]));
}
