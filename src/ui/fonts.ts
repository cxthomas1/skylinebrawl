/** Bungee for shouts, Barlow Condensed for anything you have to read. Latin subsets only, to keep the single-file build small. */
import '@fontsource/bungee/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-600-italic.css';

/** Canvas text needs the faces loaded before the first draw. */
export async function loadFonts(): Promise<void> {
  if (!document.fonts) return;
  const wanted = ['40px Bungee', '500 20px "Barlow Condensed"', '600 20px "Barlow Condensed"', '700 20px "Barlow Condensed"'];
  await Promise.race([Promise.allSettled(wanted.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
}
