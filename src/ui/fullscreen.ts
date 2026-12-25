/** Full screen, where the browser allows it. iPhones do not; there the page has to be added to the home screen. */
export const canFullscreen = (): boolean => typeof document !== 'undefined' && !!document.fullscreenEnabled;
export const isFullscreen = (): boolean => !!document.fullscreenElement;

/** Must run inside a tap, click or key press. Resolves false when refused. */
export async function toggleFullscreen(): Promise<boolean> {
  try {
    if (document.fullscreenElement) { await document.exitFullscreen(); return true; }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch { return false; }
  // Android only, and only while full screen. Everything else says no, which is fine.
  try { await (screen.orientation as unknown as { lock(o: string): Promise<void> }).lock('landscape'); } catch { /* unsupported */ }
  return true;
}
