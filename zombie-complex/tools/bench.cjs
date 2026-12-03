// Graphics benchmark (GRAPHICS_PLAN.md phase 1). Headless Chromium + SwiftShader: frame times are CPU-emulated GPU, so
// they track fragment / vertex cost (a proxy, not Quest numbers); draws, triangles, programs, textures and memory are real.
// Usage: node zombie-complex/tools/bench.cjs <out.json> [--quest] [--q "&extra=query"]   (server on 127.0.0.1:8765 at the repo root)
const { chromium } = require('playwright');
const out = process.argv[2], quest = process.argv.includes('--quest'), qi = process.argv.indexOf('--q'), extra = qi > 0 ? process.argv[qi + 1] : '';
const SPOTS = [[12.2, 0, 11.3, 3.14, 'stair hall 100'], [30, 0, 21, 1.2, 'sprinkled storage'], [25.3, 0, 30, 0, 'corridor 100'], [6, 0, 28, 1.6, 'machine room'],
  [20, -3.75, 20, 0.6, 'basement'], [24, -3.75, 43, 2.2, 'flooded store'], [29, 3.75, 12, 0, '200 level'], [20, 7.5, 20, 0, '300 level']];
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, userAgent: quest ? 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/38.0 Chrome/132.0 Safari/537.36' : undefined });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let bytes = 0; p.on('response', async r => { try { const l = +r.headers()['content-length']; if (l) bytes += l; } catch (e) {} });
  const t0 = Date.now();
  await p.goto('http://127.0.0.1:8765/zombie-complex/index.html?nolabels' + extra, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__zc, null, { timeout: 240000 });
  const load = (Date.now() - t0) / 1000;
  await p.click('#go').catch(() => {}); await p.waitForTimeout(1500);
  const res = { quest, extra, load, mb: +(bytes / 1048576).toFixed(1), spots: [], errors: errs };
  for (const [x, y, z, yaw, name] of SPOTS) {
    await p.evaluate(([x, y, z, yaw]) => { window.__zc.teleport(x, y, z, yaw); window.__zc.setPose(yaw, 0); }, [x, y, z, yaw]);
    await p.waitForTimeout(6000);
    res.spots.push(await p.evaluate(name => {   // time 6 renders of the frame, synced by a 1-pixel read
      const z = window.__zc, r = z.renderer, gl = r.getContext(), px = new Uint8Array(4), ar = r.info.autoReset; r.info.autoReset = false;
      r.render(z.scene, z.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const ts = []; let calls = 0, tris = 0;
      for (let i = 0; i < 6; i++) { r.info.reset(); const t = performance.now(); r.render(z.scene, z.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - t); calls = r.info.render.calls; tris = r.info.render.triangles; }
      r.info.autoReset = ar; ts.sort((a, b) => a - b);
      const m = performance.memory;
      return { name, ms: +ts[2].toFixed(1), calls, tris, programs: r.info.programs.length, tex: r.info.memory.textures, geo: r.info.memory.geometries, heapMB: m ? +(m.usedJSHeapSize / 1048576).toFixed(0) : null };
    }, name));
  }
  require('fs').writeFileSync(out, JSON.stringify(res, null, 1));
  console.log(`load ${load.toFixed(1)} s, ${res.mb} MB, errors ${errs.length}`);
  for (const s of res.spots) console.log(s.name.padEnd(18), String(s.ms).padStart(6), 'ms', String(s.calls).padStart(4), 'draws', String(Math.round(s.tris / 1000)).padStart(4), 'k tris', s.programs, 'prog', s.tex, 'tex', s.heapMB, 'MB');
  await b.close();
})();
