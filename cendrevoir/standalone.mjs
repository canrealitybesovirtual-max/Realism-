// Rebuild cendrevoir-standalone.html: index.html with its module bundled (three, Rapier, the town) into one inline script.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const dir = new URL('.', import.meta.url).pathname; execFileSync('node', [dir + 'preload.mjs']); const src = fs.readFileSync(dir + 'index.html', 'utf8');
const m = src.match(/<script type="importmap">[\s\S]*?<\/script>\s*<script id="files">[\s\S]*?<\/script>\s*<script type="module">([\s\S]*?)<\/script>/);
fs.writeFileSync(dir + '.entry.mjs', m[1]);
const out = execFileSync('npx', ['-y', 'esbuild@0.24.0', dir + '.entry.mjs', '--bundle', '--format=esm', '--minify', '--target=es2022',
  '--alias:three=' + dir + '../cqc/vendor/three/build/three.module.js', '--alias:@dimforge/rapier3d-compat=' + dir + '../cqc/vendor/rapier/rapier.es.js',
  '--alias:three/addons=' + dir + '../cqc/vendor/three/examples/jsm'], { maxBuffer: 1 << 28 }).toString();
fs.unlinkSync(dir + '.entry.mjs');
fs.writeFileSync(dir + 'cendrevoir-standalone.html', src.replace(m[0], () => '<script type="module">' + out.replace(/<\/script/g, '<\\/script') + '</script>'));
console.log('cendrevoir-standalone.html', fs.statSync(dir + 'cendrevoir-standalone.html').size);
