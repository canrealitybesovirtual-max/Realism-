// Learning auto drive in the real page (headless Chromium + SwiftShader, ~1 fps): ?learn starts it, the learner
// drives the run (inputs not from the keyboard), the overlay shows, a forced DNF scores the run and restarts the
// stage, L hands the car back. Fails on page / console errors.
// Usage (from rally/, static server on :8811): node tools/tests/learndrive-page.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8811';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const IGNORE = /favicon|Autoplay|AudioContext was not allowed|speechSynthesis|GPU stall due to ReadPixels|WebGL.*performance warning/i;
let fails = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
async function waitFor(page, fn, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn); if (v) return v; } catch { /* busy */ } await sleep(1000); } throw new Error('timeout: ' + what); }
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  try {
    const page = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
    page.on('pageerror', e => errs.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errs.push('console: ' + m.text().slice(0, 240)); });
    await page.goto(`${BASE}/index.html?learn&quality=quest&nocount&km=2`);
    await page.evaluate(() => localStorage.removeItem('rally.learn.v1'));
    await waitFor(page, () => (globalThis.G = window.__rally?.()) && G.st.phase === "run" && G.LD.L?.run, 600000, 'the learner run');
    const a = await page.evaluate(() => ({ on: G.LD.on, key: G.LD.L.key, ep: G.LD.L.S.ep, s: G.veh.s }));
    await sleep(20000);
    const b = await page.evaluate(() => ({ s: G.veh.s, thr: G.veh.in.throttle, hud: !document.getElementById('learnHud').hidden, txt: document.getElementById('learnHud').textContent }));
    check(a.on && a.ep === 1, `?learn starts learning run 1 (${a.key})`);
    check(b.s > a.s + 0.2 && b.thr > 0.3, `the learner drives (throttle ${b.thr.toFixed(2)}, s ${a.s.toFixed(1)} -> ${b.s.toFixed(1)} m; the sim runs 0.1 s a frame)`);
    check(b.hud && /AUTO DRIVE/.test(b.txt) && /run 1/.test(b.txt), 'overlay shows the run');
    await page.evaluate(() => { G.LD.L.run.t = 1e6; });   // force the DNF rule
    await waitFor(page, () => G.LD.L.S.log.length === 1, 60000, 'the DNF score');
    const c = await page.evaluate(() => ({ rec: G.LD.L.S.log[0], phase: G.st.phase, saved: !!localStorage.getItem('rally.learn.v1') }));
    check(!c.rec.fin && c.saved, `DNF scored and saved (${c.rec.F} pts, ${JSON.stringify(c.rec.g)})`);
    await waitFor(page, () => G.st.phase === 'run' && G.LD.L.run?.ep === 2, 120000, 'run 2 after the restart');
    check(true, 'the stage restarts by itself into run 2');
    await page.keyboard.press('KeyL'); await sleep(3000);
    const d = await page.evaluate(() => ({ on: G.LD.on, run: G.LD.L.run, hud: document.getElementById('learnHud').hidden }));
    check(!d.on && !d.run && d.hud, 'L hands the car back (run dropped, overlay hidden)');
    await page.keyboard.press('Escape'); await sleep(1500);
    const m = await page.evaluate(() => document.getElementById('pauseLearn')?.textContent);
    check(/Auto drive \(learning\): off/.test(m || ''), `pause menu button (${m})`);
  } catch (e) { check(false, String(e.message || e)); }
  for (const e of errs) console.log('  ' + e);
  check(!errs.length, `no page errors (${errs.length})`);
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all pass'); process.exit(fails ? 1 : 0);
})();
