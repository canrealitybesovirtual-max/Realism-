import { defineConfig } from 'vite';

// The built game is committed to rats/play (the site is served as plain files, no build step).
export default defineConfig({
  base: './',
  build: { outDir: '../play', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  worker: { format: 'es' },
});
