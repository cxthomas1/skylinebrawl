import { defineConfig } from 'vite';
import { pwaPlugin } from './scripts/pwa-plugin.mjs';

export default defineConfig({
  base: './', // works from any folder, and from file:// in the single-file build
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
  plugins: [pwaPlugin()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 2000,
    modulePreload: { polyfill: false },
    // One script, so the single-file build needs no extra chunks and a deploy can't split versions.
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
