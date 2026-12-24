import { globSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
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

/** Hosts compress scripts and text on the way, but send shapes and sounds just as they are: these are packed here, and core/net.ts unpacks them. */
function pack(): Plugin {
  let out = '';
  return {
    name: 'pack',
    apply: 'build',
    configResolved(c) {
      out = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      for (const f of globSync('assets/**/*.{glb,bin,mp3}', { cwd: out })) {
        const path = resolve(out, f),
          plain = readFileSync(path),
          packed = gzipSync(plain, { level: 9, memLevel: 9 });
        // A saving of less than three per cent is not worth the unpacking.
        if (packed.length < 0.97 * plain.length) writeFileSync(path, packed);
      }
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
  plugins: [mend, trim(), pack()],
});
