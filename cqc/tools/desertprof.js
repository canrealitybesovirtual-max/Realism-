#!/usr/bin/env node
/* Desert arena performance profile (the same measurements every time, to compare before / after).
 *
 *   node cqc/tools/desertprof.js [--q full|lite|xbox] [--out file.json] [--frames 120] [--size 960x540] [--x "&flag=..."]
 *
 * Opens cqc/index.html?dev&map=desert in headless Chromium (SwiftShader: a CPU rasterizer, so frame times are not a
 * GPU's; draw calls, triangles, programs, memory, JS work and the RELATIVE cost of each part are real), waits for the
 * map to be entered, then measures per view (spawn pad 4 headings, the middle of the arena, looking down):
 *   draw calls, triangles, one real game frame (post chain included), the scene drawn straight to the screen, and the
 *   same with each desert part hidden in turn (its share of the frame), and the game's own things without the map.
 * Then game JS per frame with drawing stubbed (sections + CPU profile top functions) and the GPU memory estimate.
 */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const net = require('net');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const Q = arg('q', 'full'), FRAMES = +arg('frames', 120), OUT = arg('out', ''), SIZE = String(arg('size', '960x540')).split('x').map(Number);
const ROOT = path.resolve(__dirname, '..', '..');
const QFLAGS = { full: '&lite=off', lite: '&lite=on&lowmem=on', xbox: '&xbox=on' }[Q] || '';
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pageSetup() {
  const D = window.__cqcDev, P = window.__cqcPerf, R = D.renderer;
  const H = window.__PF = { real: true, t: performance.now() };
  R.setAnimationLoop(null);
  const orig = R.render.bind(R);
  R.render = function (s, c) { if (H.real) return orig(s, c); };
  H.direct = orig;
  const gl = R.getContext(), px = new Uint8Array(4);
  H.finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  H.frame = (real) => { H.real = real; H.t += 16.7; const a = performance.now(); P.tickSafe(H.t, null); if (real) H.finish(); return performance.now() - a; };
  H.texMB = () => {
    const T = D.THREE, seen = new Set(); let b = 0;
    const tb = (t) => { const im = t.image; if (!im) return 0; const w = im.width || 0, h = im.height || w, dd = im.depth || 1;
      const bpp = t.type === T.HalfFloatType ? 8 : t.type === T.FloatType ? (t.format === T.RedFormat ? 4 : 16) : 4;
      return w * h * dd * bpp * (t.generateMipmaps !== false && t.minFilter !== T.LinearFilter && t.minFilter !== T.NearestFilter ? 1.333 : 1); };
    D.DESERT.D.group.traverse((o) => { const m = o.material; if (!m) return; const us = m.uniforms || {}; for (const k in us) { const v = us[k].value; if (v && v.isTexture && !seen.has(v)) { seen.add(v); b += tb(v); } } });
    return +(b / 1048576).toFixed(1);
  };
  return true;
}

(async () => {
  const port = await freePort();
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => { try { srv.kill(); } catch (e) { /* gone */ } });
  await sleep(800);
  const url = `http://127.0.0.1:${port}/cqc/index.html?dev&map=desert${QFLAGS}${arg('x', '') || ''}`;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--enable-precise-memory-info'] });
  const ctx = await browser.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e && e.message || e).slice(0, 200))); page.on('crash', () => errs.push('PAGE CRASHED'));
  const cdp = await ctx.newCDPSession(page);
  const res = { q: Q, url, size: SIZE, when: new Date().toISOString() };
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__cqcDev && window.__cqcDev.isReady && window.__cqcDev.isReady(), null, { timeout: 900000, polling: 250 });
  const tReady = Date.now() - t0;
  await page.waitForFunction(() => window.__cqcDev.DESERT.ready, null, { timeout: 600000, polling: 250 });
  const tDesert = Date.now() - t0;
  await page.click('#playPC'); await sleep(400);
  const solo = await page.$('[data-play="solo"]'); if (solo && await solo.isVisible()) await solo.click();
  await page.waitForFunction(() => window.__cqcDev.isStarted() && window.__cqcDev.DESERT.active, null, { timeout: 300000, polling: 250 });
  res.load = { readyS: +(tReady / 1000).toFixed(1), desertReadyS: +(tDesert / 1000).toFixed(1), inS: +((Date.now() - t0) / 1000).toFixed(1) };
  await sleep(6000);
  await page.evaluate(pageSetup);
  // the same conditions for every build: no class picker over the game, quality held where auto put it (a level change
  // reallocates every render target: a multi-second frame and gigabytes in SwiftShader)
  res.fixed = await page.evaluate((LV) => { const D = window.__cqcDev; try { if (D.CL && D.CL.open && D.clClose) D.clClose(); } catch (e) { /* none */ }
    try { if (D.perf) { const L = Math.min(LV, D.perf.levels.length - 1); D.perf.mode = L; D.applyLevel(L); } } catch (e) { /* none */ } return { level: D.perf && D.perf.level, pr: D.renderer.getPixelRatio() }; }, +arg('level', 1));
  console.log('[dprof] load', JSON.stringify(res.load), 'fixed', JSON.stringify(res.fixed));

  if (arg('views', false)) { /* views only */ } else {
  // GL work per frame (compiles, uploads) while still, turning and walking: anything that should only happen once
  res.gl = await page.evaluate(() => {
    const D = window.__cqcDev, H = window.__PF, R = D.renderer, gl = R.getContext(), C = { comp: 0, link: 0, tex: 0, texB: 0, sub: 0, subB: 0, buf: 0, bufB: 0, bsub: 0, bsubB: 0, mip: 0 };
    const wrap = (n, f) => { const o = gl[n].bind(gl); gl[n] = function (...a) { f(a); return o(...a); }; };
    const sz = (v) => (v && v.byteLength) || 0;
    wrap('compileShader', () => C.comp++); wrap('linkProgram', () => C.link++); wrap('generateMipmap', () => C.mip++);
    wrap('texImage2D', (a) => { C.tex++; C.texB += a.length >= 9 ? sz(a[8]) : 0; }); wrap('texImage3D', (a) => { C.tex++; C.texB += sz(a[9]); });
    wrap('texSubImage2D', (a) => { C.sub++; C.subB += a.length >= 9 ? sz(a[8]) : 0; }); wrap('texSubImage3D', (a) => { C.sub++; C.subB += sz(a[10]); });
    wrap('bufferData', (a) => { C.buf++; C.bufB += typeof a[1] === 'number' ? a[1] : sz(a[1]); }); wrap('bufferSubData', (a) => { C.bsub++; C.bsubB += a.length > 4 ? (a[4] || 0) * ((a[2] && a[2].BYTES_PER_ELEMENT) || 1) : sz(a[2]); });
    const run = (n, step) => { for (const k in C) C[k] = 0; const p0 = R.info.programs.length; let ms = 0; for (let i = 0; i < n; i++) { step(i); ms += H.frame(true); } const o = Object.assign({}, C); o.newPrograms = R.info.programs.length - p0; o.avgMs = Math.round(ms / n); o.perFrameKB = +((C.texB + C.subB + C.bufB + C.bsubB) / n / 1024).toFixed(1); return o; };
    const out = {};
    out.still = run(8, () => {});
    out.turning = run(8, () => { D.look.yaw += 0.12; D.applyLook(); });
    out.walking = run(8, () => { D.rig.position.x += 0.5; D.rig.updateMatrixWorld(true); });
    return out;
  });
  console.log('[dprof] gl per frame', JSON.stringify(res.gl));
  // per frame: time, calls, and draw calls by owner (desert parts by name, guns, table, hands, the rest)
  res.frames = await page.evaluate(() => {
    const D = window.__cqcDev, H = window.__PF, R = D.renderer, out = [];
    const own = new Map(); const orig = R.renderBufferDirect.bind(R);
    const ownerOf = (o) => { let n = o, last = o; while (n && n.parent) { if (n.name && n.name.startsWith('desert')) return n.name; if (n.userData && (n.userData.prop || n.userData.item)) return 'item:' + ((n.userData.item && n.userData.item.type) || n.name || '?'); last = n; n = n.parent; } return 'other:' + (last.name || last.type); };
    R.renderBufferDirect = function (cam, sc, g, m, o, gr) { const k = ownerOf(o); own.set(k, (own.get(k) || 0) + 1); return orig(cam, sc, g, m, o, gr); };
    for (let i = 0; i < 12; i++) { own.clear(); R.info.reset(); const ms = H.frame(true); out.push({ ms: Math.round(ms), calls: R.info.render.calls, tris: R.info.render.triangles, own: i === 11 ? [...own.entries()].sort((x, y) => y[1] - x[1]).slice(0, 30) : undefined }); }
    R.renderBufferDirect = orig;
    const t0 = performance.now(); for (let i = 0; i < 20; i++) H.frame(false); out.push({ cpuOnlyMs: +((performance.now() - t0) / 20).toFixed(2) });
    return out;
  });
  console.log('[dprof] frames', JSON.stringify(res.frames));
  if (arg('glonly', false)) { res.errors = errs; console.log('[dprof] errors', JSON.stringify(errs.slice(0, 6))); await browser.close().catch(() => {}); if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); process.exit(0); }

  }
  const VIEWS = [['pad A -> B', 'A', 0, 0.0], ['pad A side', 'A', Math.PI / 2, 0.0], ['pad A back', 'A', Math.PI, 0.0], ['pad A down', 'A', 0, -0.7],
    ['middle -> B', 'M', 0, 0.0], ['middle far', 'M', Math.PI / 2, 0.05], ['pad A scope', 'A', 0, 0.0, 10]];
  res.views = [];
  for (const [label, at, dyaw, pitch, zoom] of VIEWS) {
    const v = await page.evaluate(([at, dyaw, pitch, zoom, NOPARTS]) => {
      const D = window.__cqcDev, H = window.__PF, DS = D.DESERT, R = D.renderer, cam = D.camera, T = D.THREE;
      D.desertSpawn();
      const A = DS.D.pads[0], B = DS.D.pads[1], yaw0 = Math.atan2(-(B.x - A.x), -(B.z - A.z));
      if (at === 'M') { const hw = D.headWorld(new T.Vector3()); const mx = DS.pos.x, mz = DS.pos.z; D.rig.position.x += mx - hw.x; D.rig.position.z += mz - hw.z; }
      D.look.yaw = yaw0 + dyaw; D.look.pitch = pitch; D.applyLook();
      const fov0 = cam.fov; if (zoom) { cam.fov = 72 / zoom; cam.updateProjectionMatrix(); }
      for (let i = 0; i < 4; i++) H.frame(false);
      H.frame(true); H.frame(true);
      const ms = []; for (let i = 0; i < 3; i++) ms.push(H.frame(true)); ms.sort((a, b) => a - b);
      R.info.reset(); H.frame(true); const calls = R.info.render.calls, tris = R.info.render.triangles;
      if (NOPARTS) { const G = DS.D.group; G.visible = false; H.frame(true); const t = []; for (let i = 0; i < 3; i++) t.push(H.frame(true)); t.sort((a, b) => a - b); G.visible = true; H.frame(true);
        const st = DS.D.stats(); if (zoom) { cam.fov = fov0; cam.updateProjectionMatrix(); }
        return { frameMs: Math.round(ms[1]), calls, tris, withoutMapMs: Math.round(t[1]), nodes: st.nodes, inst: st.inst, dec: st.dec, pr: R.getPixelRatio() }; }
      // the scene straight to the screen (no post chain), then with each part hidden
      const prevRT = R.getRenderTarget(); R.setRenderTarget(null);
      const time = () => { const t = []; for (let i = 0; i < 3; i++) { const a = performance.now(); H.direct(D.scene, cam); H.finish(); t.push(performance.now() - a); } t.sort((a, b) => a - b); return t[1]; };
      H.direct(D.scene, cam); H.finish();
      R.info.reset(); const direct = time(); const dCalls = R.info.render.calls / 3, dTris = R.info.render.triangles / 3;
      const parts = {}, G = DS.D.group;
      for (const o of G.children) { const v0 = o.visible; o.visible = false; parts[o.name || o.type] = Math.round(direct - time()); o.visible = v0; }
      G.visible = false; const noMap = time(); G.visible = true;
      R.setRenderTarget(prevRT);
      const st = DS.D.stats();
      if (zoom) { cam.fov = fov0; cam.updateProjectionMatrix(); }
      return { frameMs: Math.round(ms[1]), calls, tris, directMs: Math.round(direct), dCalls, dTris, withoutMapMs: Math.round(noMap), partMs: parts, nodes: st.nodes, inst: st.inst, dec: st.dec, pr: R.getPixelRatio() };
    }, [at, dyaw, pitch, zoom || 0, !!arg('noparts', false)]);
    v.label = label; res.views.push(v);
    console.log(`[dprof] ${label}: frame ${v.frameMs} ms (direct ${v.directMs}, no map ${v.withoutMapMs}) calls ${v.calls} tris ${(v.tris / 1e3).toFixed(0)}k nodes ${v.nodes} parts ${JSON.stringify(v.partMs)} inst ${JSON.stringify(v.inst)}`);
  }
  // game JS per frame, drawing stubbed
  await page.evaluate(() => { const D = window.__cqcDev, H = window.__PF; D.desertSpawn(); for (let i = 0; i < 20; i++) H.frame(false); });
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
  res.cpu = await page.evaluate((N) => {
    const D = window.__cqcDev, H = window.__PF, P = window.__cqcPerf, ms = [];
    for (const k in P.PROF.sum) P.PROF.sum[k] = 0;
    for (let i = 0; i < N; i++) { D.look.yaw += 0.01; D.applyLook(); ms.push(H.frame(false)); }
    ms.sort((a, b) => a - b); const sum = ms.reduce((a, b) => a + b, 0);
    const pr = {}; for (const k of P.PROF.order) pr[k] = +((P.PROF.sum[k] || 0) / N).toFixed(2);
    return { frames: N, avgMs: +(sum / N).toFixed(2), p95: +ms[Math.floor(N * 0.95)].toFixed(2), max: +ms[N - 1].toFixed(2), sections: pr };
  }, FRAMES);
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map(), total = profile.samples.length, byId = new Map(profile.nodes.map((n) => [n.id, n])), counts = new Map();
  for (const s of profile.samples) counts.set(s, (counts.get(s) || 0) + 1);
  for (const [id, c] of counts) { const f = byId.get(id).callFrame; const key = (f.functionName || '(anon)') + (f.url ? ' [' + path.basename(f.url) + ':' + (f.lineNumber + 1) + ']' : ''); self.set(key, (self.get(key) || 0) + c); }
  res.cpu.top = [...self.entries()].filter(([k]) => !/^\((idle|program)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, c]) => [k, +(100 * c / total).toFixed(1)]);
  console.log(`[dprof] cpu: avg ${res.cpu.avgMs} ms p95 ${res.cpu.p95} max ${res.cpu.max} sections ${JSON.stringify(res.cpu.sections)}`);
  console.log('[dprof] top:\n  ' + res.cpu.top.slice(0, 14).map(([k, v]) => `${v}% ${k}`).join('\n  '));
  res.memory = await page.evaluate(() => { const D = window.__cqcDev, R = D.renderer, H = window.__PF; let col = 0; try { col = D.getWorld().colliders.len(); } catch (e) { /* n/a */ } return { programs: R.info.programs.length, geometries: R.info.memory.geometries, textures: R.info.memory.textures, desertTexMB: H.texMB(), colliders: col }; });
  const heap = await cdp.send('Runtime.getHeapUsage'); res.memory.heapMB = +(heap.usedSize / 1048576).toFixed(1);
  console.log('[dprof] memory', JSON.stringify(res.memory));
  res.errors = errs; console.log('[dprof] errors', JSON.stringify(errs.slice(0, 6)));
  await browser.close().catch(() => {});
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
