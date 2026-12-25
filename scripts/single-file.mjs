// Turns dist/ into one file, dist/skyline-brawl.html, that needs no server and makes no requests.
// Usage: node scripts/single-file.mjs [folder]   (run a build first)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const page = join(dist, 'index.html');
const die = (m) => { console.error('single-file: ' + m); process.exit(1); };
if (!existsSync(page)) die(`${page} not found. Run npm run build first.`);

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']?([^"'\\s>]+)`, 'i'))?.[1];
const file = (url, from = '.') => join(dist, from, url.split(/[?#]/)[0]);

/** Text inside <script>: only these two sequences can confuse the HTML parser. Both rewrites mean the same thing in JS strings and regexes. */
const safeJs = (s) => s.replace(/<\/(script)/gi, (_, w) => '<\\/' + w).replace(/<!--/g, () => '\\x3C!--');
const safeCss = (s) => s.replace(/<\/(style)/gi, (_, w) => '<\\/' + w);

function inlineCss(path, from) {
  return readFileSync(path, 'utf8').replace(/url\(\s*(["']?)(?!data:|#)([^"')]+)\1\s*\)/g, (_, q, url) => {
    if (/^(https?:)?\/\//.test(url)) die(`${path} loads ${url} from the internet.`);
    const mime = MIME[extname(url.split(/[?#]/)[0])];
    if (!mime) die(`don't know how to inline ${url}.`);
    return `url(data:${mime};base64,${readFileSync(file(url, from)).toString('base64')})`;
  });
}

let html = readFileSync(page, 'utf8');
// Replacement values always come from functions: "$&" and friends in minified code would be expanded otherwise.
html = html.replace(/<link\b[^>]*>/gi, (tag) => {
  const rel = (attr(tag, 'rel') ?? '').toLowerCase();
  const href = attr(tag, 'href') ?? '';
  if (rel === 'stylesheet') return `<style>${safeCss(inlineCss(file(href), 'assets'))}</style>`;
  // Icons that are already data URIs can stay. The rest (manifest, touch icon, preloads) needs a server.
  return /\shref\s*=\s*["']data:/i.test(tag) ? tag : '';
});
let scripts = 0;
html = html.replace(/<script\b([^>]*)>\s*<\/script>/gi, (tag) => {
  const src = attr(tag, 'src');
  if (!src) return tag;
  scripts++;
  const js = readFileSync(file(src), 'utf8').replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '');
  if (/\bimport\s*\(\s*["'`]\.{0,2}\//.test(js) || /(^|[;}\n])\s*import\s*(["']|[\w{*][^;'"]*from\s*["'])/.test(js)) die(`${src} loads another script file. The build must be one chunk.`);
  return `<script type="module">${safeJs(js)}</script>`;
});
if (!scripts) die('no script found in index.html.');
// src/pwa.ts looks for this and stays quiet.
html = html.replace(/<html\b/i, () => '<html data-single-file');

const out = join(dist, 'skyline-brawl.html');
writeFileSync(out, html);
console.log(`single-file: ${out} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`);
