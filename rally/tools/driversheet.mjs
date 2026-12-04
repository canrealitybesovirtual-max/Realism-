// Headless driver verification sheet: node tools/driversheet.mjs out.jpg <list.json> (see driversheet.html)
// list.json: [{ "label": "x", "clip": "Wave", "t": 0.8 } | { "pose": "Drive", "steer": 0.6, "look": [x,y,z], "zoom": [x,y,z], "dir": [x,y,z] }, ...]
// Needs the static server on http://localhost:8811/ (serving rally/) and Playwright (NODE_PATH to a global install).
import { createRequire } from 'node:module';
const { chromium } = createRequire((process.env.PW_ROOT || '/opt/node22/lib/node_modules') + '/')('playwright');
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
const [out, listFile] = process.argv.slice(2), list = JSON.parse(readFileSync(listFile, 'utf8'));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage(); page.on('pageerror', e => console.error('pageerror', e.message));
await page.goto('http://localhost:8811/tools/driversheet.html'); await page.waitForFunction(() => window.ready);
const tiles = [];
for (const it of list) {
  try {
    const r = await page.evaluate(([u, o]) => window.shot(o), [null, it]);
    const label = it.label || '';
    const svg = Buffer.from(`<svg width="512" height="512"><rect x="0" y="482" width="512" height="30" fill="#000" fill-opacity="0.6"/><text x="6" y="502" font-family="sans-serif" font-size="14" fill="#fff">${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
    tiles.push(await sharp(Buffer.from(r.img.split(',')[1], 'base64')).composite([{ input: svg }]).jpeg().toBuffer());
  } catch (e) { console.error('FAIL', it.label, String(e).slice(0, 200)); }
}
await browser.close();
const cols = Math.min(5, tiles.length), nrows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: cols * 512, height: nrows * 512, channels: 3, background: '#333' } })
  .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * 512, top: Math.floor(i / cols) * 512 }))).jpeg({ quality: 82 }).toFile(out);
