import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { PATCHED, patchThree } from './src/render/patchThree.ts';

/** Kept in `public` for the asset tools and the lab pages; the game reads the compressed copies. */
const NOT_SHIPPED = ['detail.webp', 'normal.webp', 'orm.webp', 'masks.webp', 'flow.webp', 'flow.ktx2'].map(f => `assets/rat/${f}`);

/** Leaves out what the game never asks for: source pictures, and three's own copy of the transcoder (ours is in assets/room/basis). */
function trim(): Plugin {
  let out = '';
  return {
    name: 'trim',
    apply: 'build',
    configResolved(c) {
      out = resolve(c.root, c.build.outDir);
    },
    generateBundle(_o, bundle) {
      for (const f in bundle) if (/basis_transcoder/.test(f)) delete bundle[f];
    },
    closeBundle() {
      for (const f of NOT_SHIPPED) rmSync(resolve(out, f), { force: true });
    },
  };
}

/** Mends three on its way into the game: once here for the build, once for the copy the development server makes. */
const mend: Plugin = { name: 'mend-three', transform: (code, id) => (PATCHED.test(id) ? { code: patchThree(code), map: null } : null) };

// The built game is committed to rats/play (the site is served as plain files, no build step).
export default defineConfig({
  base: './',
  build: { outDir: '../play', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  worker: { format: 'es' },
  optimizeDeps: { rolldownOptions: { plugins: [mend] } },
  plugins: [mend, trim()],
});
