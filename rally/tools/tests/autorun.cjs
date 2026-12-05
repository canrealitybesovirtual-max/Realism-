// Autorun stage test: the REAL game page (full renderer, headless Chromium + SwiftShader: slow,
// ~1 fps) with ?auto&quality=quest&nocount&autopilot, the autopilot (src/car/autopilot.js) driving.
// Fails on page errors / console errors, NaN in the car state, the car falling through the ground
// (body below the terrain under it), no progress along the stage, the pause menu not freezing the
// stage, restart not resetting. Also checks the menu pieces on a page without autostart: approved
// stage list loads a code into the controls, credits screen lists the CC-BY lines (NC flagged),
// settings are saved in localStorage and come back after a reload.
// Usage (from rally/, static server on :8811): node tools/tests/autorun.cjs [--secs 20] [--extra "&biome=snow"] [--wall 900] [--no-menu]
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8811';
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const SECS = +arg('--secs', 20), WALL = +arg('--wall', 900) * 1000, EXTRA = arg('--extra', ''), MENU = !argv.includes('--no-menu');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const IGNORE = /favicon|Autoplay|AudioContext was not allowed|speechSynthesis|GPU stall due to ReadPixels|WebGL.*performance warning/i;
async function waitFor(page, fn, arg, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch { /* page busy */ } await sleep(1000); } throw new Error('timeout: ' + what); }
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [], t0 = Date.now(), secs = () => ((Date.now() - t0) / 1000).toFixed(0);
  const watch = (page, tag) => { page.on('pageerror', e => errs.push(`${tag} pageerror: ${e.message}`)); page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errs.push(`${tag} console: ${m.text().slice(0, 240)}`); }); };
  try {
    // ---- 1. menu pieces (no renderer: fast)
    if (MENU) {
      const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } }), page = await ctx.newPage(); watch(page, 'menu');
      await page.goto(`${BASE}/index.html`); await page.click('#flStart'); await page.waitForSelector('#approvedBox .ui-stage');   // title -> stage step (src/ui/flow.js)
      const first = await page.evaluate(() => { const b = document.querySelector('#approvedBox .ui-stage'); return b.textContent; });
      await page.fill('#seed', 'zzz'); await page.click('.fl-biome[data-v=desert]'); await page.dispatchEvent('#seed', 'input');
      await page.click('#approvedBox .ui-stage');
      const ctl = await page.evaluate(() => ({ seed: seed.value, biome: biome.value, km: km.value, code: document.getElementById('code').textContent, on: document.querySelector('#approvedBox .ui-stage').classList.contains('on') }));
      const want = first.match(/\d[^\s]*rally-gen-\d+/)?.[0];
      check(!!want && ctl.code.endsWith(want) && ctl.on, `approved stage click loads its code into the controls (${ctl.code}; seed ${ctl.seed}, ${ctl.biome}, ${ctl.km} km)`);
      await page.click('#creditsBtn'); await waitFor(page, () => !document.querySelector('#uiCredits .ui-panel').textContent.includes('Loading'), null, 15000, 'credits');
      const cr = await page.evaluate(() => ({ items: document.querySelectorAll('#uiCredits li').length, nc: document.querySelectorAll('#uiCredits .ui-nc').length, txt: document.querySelector('#uiCredits').textContent }));
      check(cr.items >= 5 && /SentientMattress/.test(cr.txt) && /SPLEEN VISION/.test(cr.txt) && /SenturyUK/.test(cr.txt), `credits screen lists the CC-BY lines from docs/ASSETS.md (${cr.items} entries)`);
      check(cr.nc >= 1 && /development only/i.test(cr.txt), `credits flag non-commercial (NC) assets as development only (${cr.nc} flags)`);
      await page.keyboard.press('Escape'); check(await page.evaluate(() => document.getElementById('uiCredits').hidden), 'Esc closes the credits screen');
      const tab = t => page.click(`#uiSettings .ui-tabs button:text-is("${t}")`);   // one tab per settings group
      await page.click('#settingsBtn'); await tab('HUD'); await page.selectOption('#set_units', 'mph'); await tab('View'); await page.selectOption('#set_camera', 'cockpit'); await tab('Graphics'); await page.selectOption('#set_quality', 'quest');
      await tab('Audio'); await page.$eval('#set_volume', e => { e.value = 0.35; e.dispatchEvent(new Event('input')); }); await tab('Co-driver'); await page.uncheck('#set_voice');
      await page.reload(); await page.waitForSelector('#approvedBox', { state: 'attached' });
      const saved = await page.evaluate(() => ({ s: JSON.parse(localStorage.getItem('rally.settings.v1') || '{}'), q: document.getElementById('quality').value }));
      check(saved.s.units === 'mph' && saved.s.camera === 'cockpit' && saved.s.volume === 0.35 && saved.s.voice === false && saved.q === 'quest', `settings saved and restored after reload (${JSON.stringify(saved.s)}, menu quality ${saved.q})`);
      await page.evaluate(() => localStorage.removeItem('rally.settings.v1'));
      await ctx.close();
    }
    // ---- 2. autopilot stage run in the real game
    const page = await (await browser.newContext({ viewport: { width: 480, height: 270 } })).newPage(); watch(page, 'game');
    const url = `${BASE}/index.html?auto&quality=quest&nocount&autopilot${EXTRA}`;
    console.log(`loading ${url}`);
    await page.goto(url);
    const ph = await waitFor(page, () => { const G = window.__rally?.(); return G?.st?.phase === 'run' && G.st.phase; }, null, WALL, 'phase run');
    check(ph === 'run', `stage loaded and the run started after ${secs()} s`);
    await page.evaluate(async () => { window.__terr = await import('./src/gen/terrain.js'); });
    const sample = () => page.evaluate(() => {
      const G = window.__rally(), v = G.veh, h = window.__terr.height(G.world, G.road, v.p.x, v.p.z);
      const nums = [v.p.x, v.p.y, v.p.z, v.v.x, v.v.y, v.v.z, v.q.x, v.q.y, v.q.z, v.q.w, v.w.x, v.w.y, v.w.z, v.s, v.speed, G.st.t];
      return { ok: nums.every(Number.isFinite), clear: v.p.y - h, s: v.s, t: G.st.t, speed: v.speed, off: v.offRoad, phase: G.st.phase };
    });
    let s0 = await sample(), minClear = s0.clear, nan = !s0.ok, under = 0, maxV = 0, last = s0, n = 0;
    const runStart = Date.now();
    while (last.t - s0.t < SECS && Date.now() - runStart < WALL && last.phase === 'run') {
      await sleep(1500); const x = await sample(); n++;
      if (!x.ok) nan = true; minClear = Math.min(minClear, x.clear); if (x.clear < -0.3) under++; maxV = Math.max(maxV, x.speed); last = x;
    }
    const gt = last.t - s0.t;
    console.log(`      drove ${(last.s - s0.s).toFixed(0)} m in ${gt.toFixed(1)} s game time (${((Date.now() - runStart) / 1000).toFixed(0)} s wall, ${n} samples, max ${(maxV * 3.6).toFixed(0)} km/h)`);
    check(!nan, 'no NaN / Infinity in the car state or the stage clock');
    check(under === 0, `car never below the ground (lowest body clearance ${minClear.toFixed(2)} m over the terrain)`);
    check(last.s - s0.s > Math.max(15, gt * 4), `autopilot makes progress along the stage (${(last.s - s0.s).toFixed(0)} m in ${gt.toFixed(1)} s)`);
    // ---- 3. pause menu freezes the stage, restart resets it
    await page.keyboard.press('Escape');
    const p0 = await waitFor(page, () => { const G = window.__rally(); return G.pause.isOpen && { s: G.veh.s, t: G.st.t }; }, null, 60000, 'pause open');
    await sleep(6000);
    const p1 = await page.evaluate(() => { const G = window.__rally(); return { s: G.veh.s, t: G.st.t, open: G.pause.isOpen, vis: !document.getElementById('uiPause').hidden }; });
    check(p1.open && p1.vis && Math.abs(p1.s - p0.s) < 1e-6 && p1.t === p0.t, `Esc opens the pause menu and freezes the stage (s ${p0.s.toFixed(1)} -> ${p1.s.toFixed(1)}, clock ${p0.t.toFixed(2)} -> ${p1.t.toFixed(2)})`);
    await page.click('#pauseRestart');
    const r = await waitFor(page, () => { const G = window.__rally(); return !G.pause.isOpen && { s: G.veh.s, t: G.st.t, phase: G.st.phase }; }, null, 60000, 'restart');
    check(r.t < 1 && r.s < 30, `restart puts the car back at the start with a fresh clock (s ${r.s.toFixed(1)} m, t ${r.t.toFixed(2)} s, ${r.phase})`);
    const moved = await waitFor(page, () => { const G = window.__rally(); return G.st.phase === 'run' && G.veh.s > 30 && G.veh.s; }, null, 600000, 'drives again');
    check(moved > 30, `after the restart the autopilot drives again (s ${moved.toFixed(0)} m)`);
  } catch (e) { check(false, String(e.message || e)); }
  finally {
    check(errs.length === 0, `no page / console errors${errs.length ? ':\n   ' + errs.slice(0, 12).join('\n   ') : ''}`);
    await browser.close();
    console.log(`\n${fails ? 'FAILED' : 'OK'} (${fails} failed) in ${secs()} s`);
    process.exit(fails ? 1 : 0);
  }
})();
