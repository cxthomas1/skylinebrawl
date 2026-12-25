/**
 * Service worker registration: makes the game installable and playable offline.
 * Does nothing in dev, in the single-file build, or where workers are not allowed.
 * `idle` says when a reload is harmless (no match running). With it, an app left open across a deploy
 * reloads itself the next time it comes to the front.
 */
export function registerPwa(idle?: () => boolean): void {
  if (!import.meta.env.PROD || document.documentElement.hasAttribute('data-single-file')) return;
  if (!window.isSecureContext || !/^https?:$/.test(location.protocol)) return;
  let sw: ServiceWorkerContainer | undefined;
  try { sw = navigator.serviceWorker; } catch { return; } // sandboxed frames throw here
  if (!sw) return;
  const workers = sw;

  let hadWorker = !!workers.controller;
  let stale = false;
  const refresh = (): void => { if (stale && idle?.()) location.reload(); };
  workers.addEventListener('controllerchange', () => {
    // The very first worker is not an update.
    if (hadWorker) stale = true;
    hadWorker = true;
    if (document.visibilityState === 'hidden') refresh();
  });

  const start = async (): Promise<void> => {
    try {
      const reg = await workers.register('./sw.js', { updateViaCache: 'none' });
      document.addEventListener('visibilitychange', () => {
        refresh();
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    } catch { /* offline support is a bonus, never an error */ }
  };
  if (document.readyState === 'complete') void start();
  else window.addEventListener('load', () => void start(), { once: true });
}
