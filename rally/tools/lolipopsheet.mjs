// Contact sheet of the LOLIPOP tree library: node tools/lolipopsheet.mjs [out.jpg] [hi|lo]
// One row per tree: LOD0, LOD1, LOD2, far tier (octahedral impostor; small firs: the pack's billboard LOD3), drawn by
// tools/lolipopsheet.html with the game's vegetation materials. Needs the static server on http://localhost:8811/
// (serving rally/) and Playwright (global install, PW_ROOT).
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire((process.env.PW_ROOT || '/opt/node22/lib/node_modules') + '/')('playwright');
const H = dirname(fileURLToPath(import.meta.url)), out = process.argv[2] || join(H, '..', 'docs', 'sheets', 'lolipop_sheet.jpg'), qq = process.argv[3] || 'hi';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage(); page.on('pageerror', e => console.error('pageerror', e.message)); page.on('console', m => m.type() === 'error' && console.error('console', m.text()));
await page.goto(`http://localhost:8811/tools/lolipopsheet.html?q=${qq}`); await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
const keys = await page.evaluate(() => window.keys), tiles = [], W = 360, Ht = 480;
for (const k of keys) for (const tier of ['lod0', 'lod1', 'lod2', 'far']) {
  const small = /lpFir[789]/.test(k), t = small && tier === 'far' ? 'lod3' : tier;
  const r = await page.evaluate(([k, t]) => window.shot(k, t), [k, t]);
  const label = `${k} ${t === 'far' ? 'impostor' : t === 'lod3' ? 'LOD3 billboard' : t.toUpperCase()}  ${r.tris} tris  ${r.h} m`;
  const svg = Buffer.from(`<svg width="${W}" height="${Ht}"><rect x="0" y="${Ht - 26}" width="${W}" height="26" fill="#000" fill-opacity="0.6"/><text x="6" y="${Ht - 8}" font-family="sans-serif" font-size="14" fill="#fff">${label}</text></svg>`);
  tiles.push(await sharp(Buffer.from(r.img.split(',')[1], 'base64')).composite([{ input: svg }]).jpeg().toBuffer());
  console.log(label);
}
await browser.close();
const cols = 4, rows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: cols * W, height: rows * Ht, channels: 3, background: '#333' } })
  .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * W, top: Math.floor(i / cols) * Ht }))).jpeg({ quality: 84 }).toFile(out);
console.log('wrote', out);
