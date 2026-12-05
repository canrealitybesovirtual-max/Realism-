// Combination matrix: one Quest-quality stage per biome x weather class (plus modifier extremes, one pre-stage run, one PC-quality run), in the real
// game page (headless Chromium + SwiftShader, ?auto&quality=quest&nocount&autopilot). Per run: no page /
// console errors, the run phase is reached, the mirror image is not black, trees are present when the tree
// density is above 0 (and none at trees 0), ground cover exists (outside the desert), the road material
// compiled with this surface's cross-section relief, RoadBits has stones, the desktop cameras cycle
// (cockpit / chase / bonnet) and move the camera, snow lies on trees in the snow biome. One screenshot per run.
// Usage (from rally/, static server on :8811): node tools/tests/matrix.cjs [--jobs 2] [--only 1,4] [--shots dir] [--wall 700]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:8811';
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const JOBS = +arg('--jobs', 2), WALL = +arg('--wall', 700) * 1000, SHOTS = arg('--shots', path.join(__dirname, 'matrix-shots')), ONLY = arg('--only', '');
const IGNORE = /favicon|Autoplay|AudioContext was not allowed|speechSynthesis|GPU stall due to ReadPixels|WebGL.*performance warning|ERR_CONNECTION_REFUSED|peerjs/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// biome x weather classes; modifier extremes ride along so each run covers more
const RUNS = [
  { biome: 'forest', weather: 'clear' },
  { biome: 'forest', weather: 'rain', mods: { trees: 2, jumps: 1, twist: 1 } },
  { biome: 'snow', weather: 'snow' },
  { biome: 'snow', weather: 'fog', mods: { trees: 0, sharpness: 1 } },
  { biome: 'mountain', weather: 'overcast', mods: { relief: 3, trend: 1 } },
  { biome: 'mountain', weather: 'clear', mods: { road: 'asphalt', trend: -1 } },
  { biome: 'desert', weather: 'clear' },
  { biome: 'desert', weather: 'fog', mods: { road: 'mixed' } },
  { biome: 'mud', weather: 'rain' },
  { biome: 'mud', weather: 'overcast', mods: { relief: 0, width: 1.4 } },
  { biome: 'tarmac', weather: 'rain' },
  { biome: 'tarmac', weather: 'snow', mods: { road: 'snow', width: 0.7 }, prestage: true },   // + the pre-stage walk-round, map board, get in
  { biome: 'mud', weather: 'fog', quality: 'pc' },                                          // PC profile: post chain, 3 cascades, full textures
];
async function waitFor(page, fn, ms) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn); if (v) return v; } catch { /* busy */ } await sleep(1000); } return null; }
async function one(browser, R, i) {
  const res = { i: i + 1, name: `${R.biome}/${R.weather}${R.mods ? ' ' + Object.entries(R.mods).map(([k, v]) => k + '=' + v).join(',') : ''}`, checks: [], errs: [] };
  const check = (c, m) => res.checks.push({ ok: !!c, m });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }), page = await ctx.newPage();
  page.on('pageerror', e => res.errs.push('pageerror: ' + e.message)); page.on('crash', () => res.errs.push('page crashed'));
  page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) res.errs.push('console: ' + m.text().slice(0, 200)); });
  const q = new URLSearchParams({ seed: '1977', biome: R.biome, weather: R.weather, km: '4', ...(R.mods || {}) });
  const url = `${BASE}/index.html?auto&quality=${R.quality || 'quest'}&nocount&nosw&autopilot&cam=chase${R.prestage ? '&prestage' : ''}&${q}`;
  const t0 = Date.now();
  try {
    await page.goto(url);
    if (R.prestage) {   // walk-round before the start: the map board stands in the scene, get in once the stage is ready
      const pre = await waitFor(page, () => window.__rally?.()?.st?.phase === 'prestage', WALL);
      check(pre, 'pre-stage phase reached');
      if (pre) { const rd = await waitFor(page, () => { const G = window.__rally(); return G.st.ready && { board: !!G.board?.group?.parent, cam: G.prestage.active }; }, WALL);
        check(rd && rd.board && rd.cam, `pre-stage: stage ready, map board in the scene, walk camera active (${JSON.stringify(rd)})`);
        await page.evaluate(() => window.__rally().prestage.getIn());
        // get-in animation (src/ui/entry.js): it must start and run; then skip it (as a click does: ~0.4 fps here)
        const en = await waitFor(page, () => { const G = window.__rally(); return G.st.phase === 'entry' && G.entry.t > 0.2 && G.entry.t; }, 120000);
        check(en, `get-in animation runs (entry t ${en})`);
        if (en) await page.evaluate(() => window.__rally().entry.skip()); }
    }
    const ph = await waitFor(page, () => window.__rally?.()?.st?.phase === 'run', WALL);
    res.load = ((Date.now() - t0) / 1000).toFixed(0);
    check(ph, `phase reaches run (${res.load} s)`);
    if (!ph) return res;
    await sleep(4000);
    const r = await page.evaluate(async () => {
      const G = window.__rally(), { KIND } = await import('./src/gen/chunk.js'), { PRF } = await import('./src/render/materials.js'), { VU } = await import('./src/render/veg.js'), { surfaceOf } = await import('./src/gen/world.js');
      const out = {};
      // mirrors: read the shared rear image
      const M = G.mirrors; out.mirror = null;
      if (M?.rt) { M.frame = 0; M.update(true); const THREE = await import('three'), w = M.rt.width, h = M.rt.height, half = M.rt.texture.type === THREE.HalfFloatType;   // PC: half-float, linear
        const px = half ? new Uint16Array(w * h * 4) : new Uint8Array(w * h * 4); G.renderer.readRenderTargetPixels(M.rt, 0, 0, w, h, px);
        const v = half ? k => Math.min(255, 255 * Math.pow(Math.max(0, THREE.DataUtils.fromHalfFloat(px[k])), 1 / 2.2)) : k => px[k];
        let s = 0, s2 = 0, n = 0; for (let k = 0; k < px.length; k += 4) { const l = (v(k) + v(k + 1) + v(k + 2)) / 3; s += l; s2 += l * l; n++; }
        const mean = s / n; out.mirror = { mean, sd: Math.sqrt(Math.max(0, s2 / n - mean * mean)), glass: M.glass.length, visible: M.glass.every(g => g.parent) }; }
      // vegetation per family
      const fam = {}; let trees = 0, cover = 0;
      for (const c of G.chunks.veg.chunks.values()) for (const e of c.per) { const k = KIND[e.ki] || '?', f = k.replace(/\d+$/, ''); fam[f] = (fam[f] || 0) + e.n;
        if (/^(fir|pine|snag|deadTree|lp|quiver)/.test(k)) trees += e.n; if (/^(grass|fern|weed|shrub|litter|scrub)/.test(k)) cover += e.n; }
      out.fam = fam; out.trees = trees; out.cover = cover; out.snowCov = VU.uSnowCov.value;
      // road relief: the compiled road program carries this surface's profile; LOD 0 ribbons have the relief attributes
      const surf = surfaceOf(G.world), want = PRF[surf] || PRF.gravel, pr = G.renderer.properties.get(G.mats.road), u = pr.uniforms?.uPrf?.value;
      let ribbons = 0, withRU = 0; G.scene.traverse(o => { if (o.isMesh && o.material === G.mats.road) { ribbons++; if (o.geometry.attributes.aRU) withRU++; } });
      out.relief = { surf, want, got: u ? [u.x, u.y, u.z, u.w] : null, prog: !!pr.currentProgram, ribbons, withRU };
      out.bits = G.fx?.bits?.mesh?.count ?? G.fx?.roadBits?.mesh?.count ?? null;
      out.info = { calls: G.renderer.info.render.calls, programs: G.renderer.info.programs.length };
      out.board = !!G.stage; out.notes = G.pace?.notes?.length ?? G.pace?.list?.length ?? null;
      out.weather = G.world.weather; out.cam = G.getCam();
      return out;
    });
    res.r = r;
    check(r.mirror && r.mirror.glass >= 2 && r.mirror.mean > 10 && r.mirror.sd > 3, `mirrors render (${r.mirror ? `${r.mirror.glass} glasses, mean ${r.mirror.mean.toFixed(0)}, sd ${r.mirror.sd.toFixed(0)}` : 'none'})`);
    const tm = R.mods?.trees ?? 1, expectTrees = tm > 0;
    check(expectTrees ? r.trees > 0 : r.trees === 0, `trees ${expectTrees ? 'present' : 'absent at trees 0'} (${r.trees}: ${Object.entries(r.fam).filter(([k]) => /^(fir|pine|snag|deadTree|lpFir|lpBirch|quiver)/.test(k)).map(([k, v]) => k + ' ' + v).join(', ')})`);
    if (R.biome !== 'desert') check(r.cover > 0, `ground cover present (${r.cover})`);
    if (R.biome === 'snow') check(r.snowCov > 0, `snow on branches (uSnowCov ${r.snowCov})`);
    const rl = r.relief, same = rl.got && rl.got.every((v, k) => Math.abs(v - rl.want[k]) < 1e-6);
    check(rl.prog && same && rl.withRU > 0, `road relief (${rl.surf}: uPrf ${rl.got?.map(v => +v.toFixed(3))} want ${rl.want}, ${rl.withRU}/${rl.ribbons} ribbons with aRU)`);
    check(r.bits === null || r.bits > 0, `RoadBits stones on the road (${r.bits})`);
    // the three desktop cameras: C cycles chase -> bonnet -> cockpit -> chase; each puts the camera somewhere else
    const pos = [];
    for (let k = 0; k < 3; k++) {
      const m0 = await page.evaluate(() => window.__rally().getCam());   // one press per frame: wait until the frame loop took it (SwiftShader: ~1 fps)
      await page.keyboard.press('KeyC'); await waitFor(page, `window.__rally().getCam() !== ${m0}`, 30000); await sleep(3000);
      pos.push(await page.evaluate(() => { const G = window.__rally(), p = G.camera.getWorldPosition(new G.camera.position.constructor()), c = G.car.root.worldToLocal(p.clone()); return { m: G.getCam(), c: [c.x, c.y, c.z], cock: G.car.cockpit.visible }; }));
    }
    const modes = pos.map(p => p.m).join(','), dif = (a, b) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1], a.c[2] - b.c[2]);
    check(modes === '2,0,1' && dif(pos[0], pos[1]) > 0.3 && dif(pos[1], pos[2]) > 1, `desktop cameras cycle (${modes}; cockpit shown only in cockpit: ${pos.map(p => p.cock).join(',')})`);
    check(pos[1].cock && !pos[2].cock, 'cockpit visibility follows the camera');
    fs.mkdirSync(SHOTS, { recursive: true });
    await sleep(2000);   // the third press is back on chase: screenshot
    await page.screenshot({ timeout: 120000, path: path.join(SHOTS, `${String(i + 1).padStart(2, '0')}-${R.biome}-${R.weather}.png`) });
  } catch (e) { res.errs.push('test: ' + e.message); }
  finally { res.secs = ((Date.now() - t0) / 1000).toFixed(0); await ctx.close().catch(() => {}); }
  return res;
}
(async () => {
  const pick = ONLY ? ONLY.split(',').map(Number) : RUNS.map((_, i) => i + 1);
  const queue = pick.map(n => [RUNS[n - 1], n - 1]), results = [];
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  await Promise.all(Array.from({ length: JOBS }, async () => { while (queue.length) { const [R, i] = queue.shift(); const r = await one(browser, R, i); results.push(r);
    const bad = r.checks.filter(c => !c.ok).length + r.errs.length; console.log(`${bad ? 'FAIL' : 'PASS'}  #${r.i} ${r.name}  (${r.secs} s)`); for (const c of r.checks) console.log(`   ${c.ok ? 'ok ' : 'BAD'} ${c.m}`); for (const e of r.errs.slice(0, 6)) console.log(`   ERR ${e}`); } }));
  await browser.close();
  results.sort((a, b) => a.i - b.i);
  const failed = results.filter(r => r.errs.length || r.checks.some(c => !c.ok));
  console.log(`\nmatrix: ${results.length - failed.length}/${results.length} runs pass${failed.length ? '  (failing: ' + failed.map(r => '#' + r.i).join(' ') + ')' : ''}`);
  process.exit(failed.length ? 1 : 0);
})();
