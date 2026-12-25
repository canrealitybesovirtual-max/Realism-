// Quick pictures of the interstate alone (hwview.html).   OUT=dir PORT=8811 node tools/tests/hwview.cjs '[["name", px, h, ahead, lx, lh, lahead, fov, s], ..]' [seed]
// px: metres to the driver's right of the stage's centre line, h above it, ahead of stage metre s; then the same for the point looked at
const { chromium } = require('playwright'), fs = require('fs'); const OUT = process.env.OUT || 'photo'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 1100, height: 620 }, serviceWorkers: 'block' })).newPage(); p.setDefaultTimeout(55000);
  p.on('pageerror', e => console.log('page error', e.message)); p.on('console', m => { if (/error|warn/.test(m.type())) console.log(m.text().slice(0, 600)); });
  await p.goto(`http://localhost:${process.env.PORT || 8811}/tools/tests/hwview.html?seed=${process.argv[3] || 1977}${process.env.KM ? '&km=' + process.env.KM : ''}${process.env.NIGHT ? '&night' : ''}`); await p.waitForFunction(() => window.__ready);
  console.log('faces the wrong way / all / NaN', JSON.stringify(await p.evaluate(() => window.__bad))); await p.waitForTimeout(1500);
  for (const [n, ...a] of JSON.parse(process.argv[2])) { if (n[0] === '!') { await p.evaluate(q => window[q[0]](...q.slice(1)), [n.slice(1), ...a]); continue; }   // ["!__row", s, lod] or ["!__run", s, seconds]: traffic
    console.log(n, JSON.stringify(await p.evaluate(a => window.__view(...a), a))); await p.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 88 }); }
  await b.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
