// Headless contact sheet: node tools/assetsheet.mjs out.jpg <list.json>
// list.json: [{ "url": "assets/props/x.glb", "label": "x", "clip": "Idle", "t": 0.5 }, ...]  (urls relative to rally/)
// Needs the static server on http://localhost:8811/ (serving rally/) and Playwright (NODE_PATH to a global install).
import { createRequire } from 'node:module';
const { chromium } = createRequire((process.env.PW_ROOT || '/opt/node22/lib/node_modules') + '/')('playwright');
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
const [out, listFile] = process.argv.slice(2), list = JSON.parse(readFileSync(listFile, 'utf8'));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage(); page.on('pageerror', e => console.error('pageerror', e.message));
await page.goto('http://localhost:8811/tools/assetsheet.html'); await page.waitForFunction(() => window.ready);
const tiles = [], rows = [];
for (const it of list) {
  try {
    const r = await page.evaluate(([u, o]) => window.shot(u, o), ['../' + it.url, it]);
    const label = `${it.label || it.url.split('/').pop()}  ${r.tris} tris  ${r.size.join('x')} m${r.clip ? '  [' + r.clip + ']' : ''}`;
    const svg = Buffer.from(`<svg width="512" height="512"><rect x="0" y="482" width="512" height="30" fill="#000" fill-opacity="0.6"/><text x="6" y="502" font-family="sans-serif" font-size="14" fill="#fff">${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
    tiles.push(await sharp(Buffer.from(r.img.split(',')[1], 'base64')).composite([{ input: svg }]).jpeg().toBuffer());
    rows.push({ url: it.url, tris: r.tris, size: r.size, clips: r.clips.length });
  } catch (e) { console.error('FAIL', it.url, String(e).slice(0, 200)); }
}
await browser.close();
const cols = Math.min(5, tiles.length), nrows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: cols * 512, height: nrows * 512, channels: 3, background: '#333' } })
  .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * 512, top: Math.floor(i / cols) * 512 }))).jpeg({ quality: 82 }).toFile(out);
console.table(rows);
