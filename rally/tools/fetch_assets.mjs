// Downloads the CC0 sources listed in assets.json into rally/assets-src (git-ignored).
// node tools/fetch_assets.mjs [--res 2k]   (uses curl so the system proxy is honoured)
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', 'assets-src');
const res = process.argv.includes('--res') ? process.argv[process.argv.indexOf('--res') + 1] : '2k';
const man = JSON.parse(readFileSync(join(here, 'assets.json'), 'utf8'));
const get = (url, out) => { if (existsSync(out)) return; mkdirSync(dirname(out), { recursive: true }); execFileSync('curl', ['-sfL', '-o', out, url]); };
const files = id => JSON.parse(execFileSync('curl', ['-sfL', `https://api.polyhaven.com/files/${id}`]).toString());
const info = id => JSON.parse(execFileSync('curl', ['-sfL', `https://api.polyhaven.com/info/${id}`]).toString());
const inv = [];
for (const id of Object.keys(man.textures)) {
  const f = files(id), maps = { diff: 'Diffuse', nor: 'nor_gl', arm: 'arm', disp: 'Displacement' };   // disp: height for the ground arrays (build_textures.py --ground)
  for (const [k, key] of Object.entries(maps)) {
    const e = f[key]?.[res]?.jpg || f[key]?.['1k']?.jpg; if (!e) continue;
    get(e.url, join(root, 'tex', `${id}_${k}.jpg`));
  }
  const i = info(id); inv.push({ id, kind: 'texture', use: man.textures[id].use, authors: Object.keys(i.authors || {}).join(', '), res, metres: i.dimensions ? i.dimensions.map(d => d / 1000) : null });
}
for (const id of Object.keys(man.models)) {
  if (man.models[id].rejected) continue;
  const g = files(id).gltf?.['1k']?.gltf; if (!g) continue;
  const dir = join(root, 'models', id);
  get(g.url, join(dir, `${id}.gltf`));
  for (const [p, e] of Object.entries(g.include || {})) get(e.url, join(dir, p));
  const al = files(id).Alpha?.['1k']?.jpg; if (al) get(al.url, join(dir, 'alpha.jpg'));   // cutout mask lives in its own map
  const i = info(id); inv.push({ id, kind: 'model', use: man.models[id].use, authors: Object.keys(i.authors || {}).join(', '), tris: i.polycount });
}
for (const id of Object.keys(man.hdris)) {
  const e = files(id).hdri?.['1k']?.hdr; if (!e) continue;
  get(e.url, join(root, 'hdri', `${id}.hdr`));
  const i = info(id); inv.push({ id, kind: 'hdri', use: man.hdris[id].use, authors: Object.keys(i.authors || {}).join(', ') });
}
writeFileSync(join(root, 'inventory.json'), JSON.stringify(inv, null, 1));
console.log('fetched', inv.length, 'assets into', root);
