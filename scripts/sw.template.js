// Filled in at build time by scripts/pwa-plugin.mjs. Do not edit dist/sw.js.
const VERSION = '__VERSION__';
const ENTRY = '__ENTRY__';
const FILES = __FILES__;

// Scope is in the name so two copies on one domain (sub-paths) never share a cache.
const PREFIX = `skyline-brawl|${self.registration.scope}|`;
const CACHE = PREFIX + VERSION;
const HOME = self.registration.scope;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      const page = await fetch(HOME, { cache: 'reload' });
      // Mid-deploy the page and this worker can come from different versions. Fail now, the browser tries again later.
      if (!page.ok || !(await page.clone().text()).includes(ENTRY)) throw new Error('page and worker versions differ');
      await cache.put(HOME, page);
      await cache.addAll(FILES.map((f) => new Request(new URL(f, HOME), { cache: 'reload' })));
    } catch (err) {
      await caches.delete(CACHE);
      throw err;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(HOME)) return;
  if (req.mode === 'navigate') event.respondWith(page(req));
  else if (url.href.startsWith(HOME + 'assets/')) event.respondWith(asset(req));
  else event.respondWith(fresh(req));
});

// Pages: always the network, so a deploy shows on the next load. The saved copy is for offline only.
async function page(req) {
  const saved = async () => (await caches.open(CACHE)).match(HOME);
  try {
    const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' });
    return res.status >= 500 ? (await saved()) || res : res;
  } catch (err) {
    const hit = await saved();
    if (hit) return hit;
    throw err;
  }
}

// Files with a hash in the name never change, so the cache is always right.
async function asset(req) {
  return (await (await caches.open(CACHE)).match(req.url, { ignoreVary: true })) || fetch(req);
}

// Icons and the manifest: network first, no hash in the name.
async function fresh(req) {
  try {
    return await fetch(req);
  } catch (err) {
    const hit = await (await caches.open(CACHE)).match(req.url, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}
