// Builds a Cendrevoir-only site for Render (no CQC pages).
// Render static site settings:
//   Branch: claude/game-design-chat-8ccq5p
//   Build command: node cendrevoir/tools/render-build.mjs
//   Publish directory: dist-cendrevoir
// Output: dist-cendrevoir/index.html is the game; three and Rapier are copied
// to dist-cendrevoir/vendor and the import paths point there.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const game = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(game, '..');
const out = join(root, 'dist-cendrevoir');
const fix = (s) => s.split('../cqc/vendor/').join('./vendor/');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// The game page and the modules it imports (follows './x.mjs' imports).
const files = [];
const add = (f) => {
  if (files.includes(f)) return;
  files.push(f);
  const src = readFileSync(join(game, f), 'utf8');
  writeFileSync(join(out, f), fix(src));
  for (const m of src.matchAll(/from\s*'\.\/([\w-]+\.mjs)'/g)) add(m[1]);
};
add('index.html');

// Only the libraries the game loads.
cpSync(join(root, 'cqc/vendor/three'), join(out, 'vendor/three'), { recursive: true });
cpSync(join(root, 'cqc/vendor/rapier'), join(out, 'vendor/rapier'), { recursive: true });

const left = files.filter((f) => readFileSync(join(out, f), 'utf8').includes('cqc/'));
if (left.length) { console.error('still pointing at cqc/: ' + left.join(', ')); process.exit(1); }
console.log('dist-cendrevoir ready: ' + files.length + ' game files + vendor/three, vendor/rapier');
