/** Vite config for the scene bench: `npx vite --config tools/scene.config.ts --port 5182 --strictPort`, open /tools/scene.html. */
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = realpathSync(resolve(import.meta.dirname, '..'));
const stub = resolve(root, 'tools/scene.stub.ts');
export default defineConfig({
  root,
  cacheDir: 'node_modules/.vite-scene',
  server: { port: 5182, hmr: false },
  plugins: [{
    // The bench runs before the figure art exists: missing modules fall back to a mannequin.
    name: 'stub-figures', enforce: 'pre',
    resolveId(id) {
      if (id.endsWith('./portrait') && !existsSync(resolve(root, 'src/render/portrait.ts'))) return stub;
      if (id.endsWith('./fighter-view') && (!existsSync(resolve(root, 'src/render/fighter-view.ts')) || !existsSync(resolve(root, 'src/render/fighters/index.ts')))) return stub;
      return null;
    },
  }],
});
