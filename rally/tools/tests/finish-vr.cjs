// Finish in the headset (IWER WebXR emulator, Quest 3; heavy: SwiftShader, run it alone): the autopilot
// starts 120 m before the flying finish (?km=2&at=..&record). Checks: the clock stops at the line, the
// car stops at the stop control, the in-world results panel (src/xr/vrresults.js) appears in front of
// the driver's eye, the run is saved and paid, a laser + trigger on Restart restarts the stage, and
// after a second finish the controller's B button goes to the next stage (the session ends, the menu
// opens on the Drive step with the next seed).
// Usage (from rally/, static server on :8811): node tools/tests/finish-vr.cjs [--shot dir]
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8811';
const argv = process.argv.slice(2), SHOT = argv.includes('--shot') ? argv[argv.indexOf('--shot') + 1] : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
async function waitFor(page, fn, arg, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch { /* busy */ } await sleep(1000); } throw new Error('timeout: ' + what); }
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const errs = [], t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
  try {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
    page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/favicon|speechSynthesis|AudioContext/.test(m.text())) errs.push(m.text().slice(0, 200)); });
    await page.goto(`${BASE}/index.html?emulate&quality=quest&km=2&seed=1977&nocount&fb=0.3&autopilot&record&at=1600`);
    await waitFor(page, () => !!window.__iwer, null, 60000, 'emulator installed');
    await page.evaluate(() => { __iwer.stereoEnabled = false; });
    await page.focus('#vr'); await page.keyboard.press('Enter');   // the session is requested inside this user gesture
    await waitFor(page, () => { const G = window.__rally?.(); return G?.renderer?.xr?.isPresenting && G.st.phase === 'run'; }, null, 1500000, 'presenting, run');
    check(true, `in the headset, running (${T()})`);
    const d = await waitFor(page, () => { const G = __rally(); return G.st.phase === 'done' && { t: G.st.t, s: G.veh.s, fin: G.st.finish }; }, null, 1500000, 'finish');
    await sleep(3000);
    const t2 = await page.evaluate(() => __rally().st.t);
    check(t2 === d.t && d.s - d.fin < 10, `clock stopped at the line: ${d.t.toFixed(3)} s, frozen after it (${T()})`);
    const p = await waitFor(page, () => { const G = __rally(), v = G.vres; if (!v.open) return null; const m = v.mesh, eye = G.car.eye; return { vis: m.visible, d: m.position.distanceTo(eye), stopped: G.st.stopped, s: G.veh.s, L: G.road.L, txt: G.st.res && G.st.res.time }; }, null, 1500000, 'VR results panel');
    check(p.vis && p.d > 0.4 && p.d < 0.8 && p.s < p.L - 25, `in-world results panel ${p.d.toFixed(2)} m in front of the eye; the car at ${p.s.toFixed(0)} m, ${p.stopped ? 'stopped' : 'braking'} (road end ${p.L} m) (${T()})`);
    const saved = await page.evaluate(() => { const k = Object.keys(localStorage).find(k => k.startsWith('rally.times.v1|')); return { k, n: k ? JSON.parse(localStorage.getItem(k)).runs.length : 0, money: JSON.parse(localStorage.getItem('rally.garage.v1') || '{}').money }; });
    check(saved.n === 1 && saved.money > 3000, `run saved (${saved.k}) and paid: wallet $${saved.money}`);
    if (SHOT) { const url = await page.evaluate(() => __rally().vres.cv.toDataURL('image/png')); fs.writeFileSync(`${SHOT}/results-vr-panel.png`, Buffer.from(url.split(',')[1], 'base64')); await page.screenshot({ path: `${SHOT}/results-vr-view.png`, timeout: 240000 }).catch(e => console.log('      (screenshot: ' + e.message.split('\n')[0] + ')')); }
    // laser + trigger on Restart: aim the right controller's ray (car space) at the button's centre for a few frames
    await page.evaluate(() => {
      const G = __rally(), v = G.vres, m = v.mesh, up = v.update.bind(v);
      const px = 28 + ((1024 - 56 - 3 * 14) / 4) / 2, py = 612 + 33, x = (px / 1024 - 0.5) * 0.66, y = (0.5 - py / 720) * 0.464;
      v.update = paused => { const h = G.vrs.hands.right; if (h.ok) { const o = G.car.eye.clone(), tgt = m.position.clone().add(new m.position.constructor(1, 0, 0).applyQuaternion(m.quaternion).multiplyScalar(x)).add(new m.position.constructor(0, 1, 0).applyQuaternion(m.quaternion).multiplyScalar(y)); h.ray = { o, d: tgt.sub(o).normalize() }; } return up(paused); };
    });
    await sleep(3000); await page.evaluate(() => __iwer.controllers.right.updateButtonValue('trigger', 1));
    const r = await waitFor(page, () => { const G = __rally(); return G.st.phase !== 'done' && { ph: G.st.phase, s: G.veh.s, open: G.vres.open }; }, null, 600000, 'restart by laser');
    await page.evaluate(() => __iwer.controllers.right.updateButtonValue('trigger', 0));
    check(!r.open && r.s < 30, `laser + trigger on Restart: a new run from the start (${r.ph}, ${r.s.toFixed(0)} m) (${T()})`);
    // a second finish (from 120 m before the line again), then B: next stage
    await page.evaluate(() => { const G = __rally(); G.veh.resetTo(1600, 0); });
    await waitFor(page, () => __rally().vres.open, null, 1500000, 'second results panel');
    const n = await page.evaluate(() => { const k = Object.keys(localStorage).find(k => k.startsWith('rally.times.v1|')); return JSON.parse(localStorage.getItem(k)).runs.length; });
    check(n === 2, `second run saved (${n} runs)`);
    await page.evaluate(() => __iwer.controllers.right.updateButtonValue('b-button', 1));
    await page.waitForURL(u => /step=drive/.test(u.search) && !/seed=1977/.test(u.search), { timeout: 300000 });
    check(true, `B: next stage, back in the menu on the Drive step with the next seed (${page.url().split('?')[1]})`);
    check(errs.length === 0, `no page errors (${errs.length})${errs.length ? '\n  ' + errs.slice(0, 8).join('\n  ') : ''}`);
  } catch (e) { console.log('FAIL  ' + e.message); fails++; if (errs.length) console.log('  ' + errs.slice(0, 8).join('\n  ')); }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS', `(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(fails ? 1 : 0);
})();
