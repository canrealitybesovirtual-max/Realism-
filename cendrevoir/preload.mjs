// node preload.mjs: the list of the game's own files in index.html, kept up to date (standalone.mjs runs it, test.mjs checks it).
// The browser used to find them layer by layer (page, 150 modules, what those ask for, and so on: a trip to the server each); named
// up front they all come in one go.
import fs from 'node:fs'; import path from 'node:path';
const dir = new URL('.', import.meta.url).pathname, BARE = { three: '../cqc/vendor/three/build/three.module.js', '@dimforge/rapier3d-compat': '../cqc/vendor/rapier/rapier.es.js' };
export function list() {
  const seen = new Set(), Q = ['index.html']; for (const f of Q) { const s = fs.readFileSync(dir + f, 'utf8');
    for (const m of s.matchAll(/^\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|;\s*import\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/gm)) {
      const t = m[1] ?? m[2] ?? m[3], p = BARE[t] ?? (t.startsWith('three/addons/') ? t.replace('three/addons/', '../cqc/vendor/three/examples/jsm/') : t[0] === '.' ? path.normalize(path.join(path.dirname(f), t)) : null);
      if (p && !seen.has(p) && fs.existsSync(dir + p)) { seen.add(p); Q.push(p); } } }
  return [...seen].sort();
}
const MARK = /(<script id="files">[^`]*`)[^`]*(`)/;
export const listed = () => (fs.readFileSync(dir + 'index.html', 'utf8').match(MARK)?.[0].split('`')[1] ?? '').split(' ').filter(Boolean).map(f => f.startsWith('.') ? f : f + '.mjs');
if (process.argv[1] === new URL(import.meta.url).pathname || process.env.PRELOAD_WRITE) { const h = fs.readFileSync(dir + 'index.html', 'utf8'), L = list(); fs.writeFileSync(dir + 'index.html', h.replace(MARK, (_, a, b) => a + L.map(f => f.replace(/^(?!\.)(.*)\.mjs$/, '$1')).join(' ') + b)); console.log('preload', L.length); }
