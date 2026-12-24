// Screenshot / drive a page headless.
// node tools/shot.mjs <url> <out.png> [--w 1280 --h 720 --dpr 1 --wait "js expression that becomes true" --eval "js to run before the shot" --after ms --touch --timeout ms]
// Prints console errors, page errors, failed requests and the --eval result. Exit 1 when the page had errors.
import { createRequire } from 'node:module';
const pw = createRequire('/opt/node-tools/')('playwright');
const a = process.argv.slice(2),
  url = a[0],
  out = a[1];
const opt = (k, d) => {
  const i = a.indexOf('--' + k);
  return i < 0 ? d : a[i + 1];
};
const b = await pw.chromium.launch({
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const ctx = await b.newContext({
  viewport: { width: +opt('w', 1280), height: +opt('h', 720) },
  deviceScaleFactor: +opt('dpr', 1),
  hasTouch: a.includes('--touch'),
  isMobile: a.includes('--touch'),
});
const p = await ctx.newPage();
const errs = [];
p.on('console', m => {
  if (m.type() === 'error') errs.push('console: ' + m.text());
  else if (a.includes('--log')) console.log(m.text());
});
p.on('pageerror', e => errs.push('page: ' + (e.stack || e)));
p.on('response', r => {
  if (r.status() >= 400 && !/favicon/.test(r.url())) errs.push(r.status() + ' ' + r.url());
});
try {
  await p.goto(url, { waitUntil: 'load', timeout: 120000 });
  const w = opt('wait');
  if (w) await p.waitForFunction(w, null, { timeout: +opt('timeout', 120000), polling: 250 });
  const e = opt('eval');
  if (e) {
    const r = await p.evaluate(e);
    if (r !== undefined) console.log('eval:', typeof r === 'string' ? r : JSON.stringify(r));
  }
  await p.waitForTimeout(+opt('after', 500));
  await p.screenshot({ path: out, timeout: 120000 });
} catch (e) {
  errs.push('driver: ' + e.message);
}
await b.close();
if (errs.length) {
  console.log([...new Set(errs)].slice(0, 30).join('\n'));
  process.exit(1);
}
