#!/usr/bin/env node
/* CQC performance profile: the same measurements every time, so a change can be compared before / after.
 *
 *   node cqc/tools/profile.js [--q full|lite|xbox] [--out file.json] [--frames 150] [--port 0] [--size 960x540]
 *
 * Serves the repo (python3 http.server), opens cqc/index.html?dev (+ the quality flags) in headless Chromium
 * (SwiftShader: a CPU renderer, so its frame times are not a GPU's; draw calls, triangles, programs, memory and
 * JS work are real). Measures:
 *   load     time to the title (game ready), to the first game frame, bytes and requests downloaded
 *   views    safe room (spawn, 4 headings) and the first combat room (middle, 4 headings, men alive):
 *            draw calls, triangles, meshes drawn vs in the scene, shader programs, geometries, textures,
 *            one real frame's time (renderer + SwiftShader), the post chain's passes
 *   cpu      game JS per frame with drawing stubbed, split by the game's own sections (PROF), and a CPU
 *            profile (top functions by self time)
 *   memory   JS heap, GPU memory estimate (textures with mips, geometry buffers), render targets
 *   gc       bytes allocated per frame (CDP allocation sampling, minor + major GC objects kept) and the top
 *            allocating functions
 * Writes the numbers as JSON (--out) and prints a summary. One browser at a time (shared memory).
 */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const net = require('net');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const Q = arg('q', 'full'), FRAMES = +arg('frames', 150), OUT = arg('out', ''), SIZE = String(arg('size', '960x540')).split('x').map(Number);
const ROOT = path.resolve(__dirname, '..', '..');
const QFLAGS = { full: '&lite=off', lite: '&lite=on&lowmem=on', xbox: '&xbox=on' }[Q] || '';
function freePort() { return new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); }); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- in-page helpers
function pageSetup() {
  const D = window.__cqcDev, P = window.__cqcPerf, T = D.THREE, R = D.renderer;
  const H = window.__PF = { real: true, frames: 0, ms: 0, t: performance.now(), f: 0 };
  R.setAnimationLoop(null);                                   // the profiler drives frames itself
  const orig = R.render.bind(R);
  R.render = function (s, c) { if (H.real) return orig(s, c); };
  H.frame = (real) => {                                       // one game frame; returns its ms
    H.real = real; H.t += 16.7; H.f++;
    const a = performance.now();
    P.tickSafe(H.t, null);
    if (real) { const gl = R.getContext(); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return performance.now() - a;
  };
  H.stats = () => {                                           // what the last frame drew, what lives on the GPU
    const I = R.info, sc = D.scene, cam = D.camera;
    const tops = []; let meshes = 0, drawn = 0, inst = 0, skinned = 0, batched = 0, sceneTris = 0;
    const fr = new T.Frustum(), m = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(m);
    const seenTex = new Set(), seenGeo = new Set(); let texB = 0, geoB = 0;
    const texBytes = (t) => {
      const im = t.image; if (!im) return 0;
      const w = im.width || (im.data && Math.sqrt(im.data.length / 4)) || 0, h = im.height || w || 0;
      const bpp = t.type === T.HalfFloatType ? 8 : t.type === T.FloatType ? 16 : 4;
      return w * h * bpp * (t.generateMipmaps !== false && t.minFilter !== T.LinearFilter && t.minFilter !== T.NearestFilter ? 1.333 : 1) * (t.isCubeTexture ? 6 : 1);
    };
    sc.traverse((o) => {
      if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
      meshes++;
      if (o.isInstancedMesh) inst++; if (o.isSkinnedMesh) skinned++; if (o.isBatchedMesh) batched++;
      const g = o.geometry;
      if (g && !seenGeo.has(g)) { seenGeo.add(g); for (const k in g.attributes) geoB += g.attributes[k].array ? g.attributes[k].array.byteLength : 0; if (g.index) geoB += g.index.array.byteLength; }
      if (g) sceneTris += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3 * (o.isInstancedMesh ? o.count : 1);
      let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) { vis = false; break; }
      if (vis && o.layers.test(cam.layers)) {
        let inF = !o.frustumCulled || !g;
        if (!inF) { if (!g.boundingSphere) g.computeBoundingSphere(); inF = !!(g.boundingSphere && fr.intersectsObject(o)); }
        if (inF) { drawn++; const tr = g ? (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3 * (o.isInstancedMesh ? o.count : 1) : 0;
          let nm = o.name || ''; for (let p = o.parent; p && !nm; p = p.parent) nm = p.name || ''; const ud = (o.userData && (o.userData.kind || o.userData.part)) || '';
          tops.push([Math.round(tr), (o.isSkinnedMesh ? 'skin ' : o.isInstancedMesh ? 'inst ' : o.isBatchedMesh ? 'batch ' : '') + (nm || '?') + (ud ? ' ' + ud : '') + ' / ' + (o.material && o.material.name || o.material && o.material.type || '')]); }
      }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mt of mats) if (mt) for (const k in mt) { const v = mt[k]; if (v && v.isTexture && !seenTex.has(v)) { seenTex.add(v); texB += texBytes(v); } }
    });
    if (sc.environment && !seenTex.has(sc.environment)) { seenTex.add(sc.environment); texB += texBytes(sc.environment); }
    return { calls: I.render.calls, tris: I.render.triangles, points: I.render.points, lines: I.render.lines,
      programs: I.programs ? I.programs.length : 0, geometries: I.memory.geometries, textures: I.memory.textures,
      meshes, inFrustum: drawn, instanced: inst, skinned, batched, sceneTrisM: +(sceneTris / 1e6).toFixed(3),
      texMB: +(texB / 1048576).toFixed(1), geoMB: +(geoB / 1048576).toFixed(1), pixelRatio: R.getPixelRatio(),
      top: tops.sort((a, b) => b[0] - a[0]).slice(0, 12) };
  };
  H.prof = () => { const S = P.PROF.sum, o = {}; for (const k of P.PROF.order) o[k] = S[k] || 0; return o; };
  H.profReset = () => { for (const k in P.PROF.sum) P.PROF.sum[k] = 0; };
  // views: put the head at a room-local point, facing yaw
  H.place = (room, lx, lz, yaw) => {
    const W = new T.Vector3(); const f = room.f || 1;
    const wx = room.origin.x + f * lx, wz = room.origin.z + f * lz;
    D.headWorld(W);
    D.rig.position.x += wx - W.x; D.rig.position.z += wz - W.z;
    D.look.yaw = yaw; D.look.pitch = 0; D.applyLook();
  };
  return true;
}

(async () => {
  const port = +arg('port', 0) || await freePort();
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch (e) { /* gone */ } };
  process.on('exit', cleanup);
  await sleep(800);
  const url = `http://127.0.0.1:${port}/cqc/${arg('page', 'index.html')}?dev&legal=skip&device=pc${QFLAGS}${arg('x', '') || ''}`;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--enable-precise-memory-info'] });
  const ctx = await browser.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, deviceScaleFactor: 1, serviceWorkers: 'block' });   // every byte from the server (a cached run would hide the download)
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e && e.message || e).slice(0, 200)));
  page.on('crash', () => errs.push('PAGE CRASHED'));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  const netw = { bytes: 0, req: 0, byType: {} };
  const reqType = new Map();
  cdp.on('Network.responseReceived', (e) => reqType.set(e.requestId, (e.response.url.match(/\.([a-z0-9]+)(?:\?|$)/i) || [, 'other'])[1].toLowerCase()));
  cdp.on('Network.loadingFinished', (e) => { netw.bytes += e.encodedDataLength; netw.req++; const t = reqType.get(e.requestId) || 'other'; netw.byType[t] = (netw.byType[t] || 0) + e.encodedDataLength; });
  const res = { q: Q, url, size: SIZE, when: new Date().toISOString() };
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__cqcDev && window.__cqcDev.isReady && window.__cqcDev.isReady(), null, { timeout: 900000, polling: 250 });
  const tReady = Date.now() - t0;
  await page.waitForFunction(() => { const b = document.getElementById('boot0'); return !b || b.hidden || getComputedStyle(b).display === 'none'; }, null, { timeout: 300000, polling: 100 }).catch(() => {});   // the start-up screen (title preload) covers the buttons
  const tTitle = Date.now() - t0;
  const press = (sel) => page.evaluate((q) => { const b = document.querySelector(q); if (b && b.offsetParent) b.click(); }, sel);   // a scripted click: the start may hold the page for a while
  await press('#playPC'); await sleep(400);
  await press('[data-play="solo"]');
  await page.waitForFunction(() => window.__cqcDev.isStarted(), null, { timeout: 300000, polling: 250 });
  const tStart = Date.now() - t0;
  await sleep(12000);                                           // background warm-ups, room 1 build
  res.load = { readyS: +(tReady / 1000).toFixed(1), titleS: +(tTitle / 1000).toFixed(1), startedS: +(tStart / 1000).toFixed(1), MB: +(netw.bytes / 1048576).toFixed(1), requests: netw.req,
    byTypeMB: Object.fromEntries(Object.entries(netw.byType).map(([k, v]) => [k, +(v / 1048576).toFixed(2)]).sort((a, b) => b[1] - a[1])) };
  console.log('[profile] load', JSON.stringify(res.load));
  await page.evaluate(pageSetup);

  // ---------------------------------------------------------------- views (real frames)
  const viewSet = async (label, slot, lx, lz) => {
    const out = [];
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const r = await page.evaluate(([slot, lx, lz, yaw]) => {
        const D = window.__cqcDev, H = window.__PF, room = D.stream.rooms.get(slot);
        if (!room) return { err: 'no room ' + slot };
        H.place(room, lx, lz, yaw);
        for (let i = 0; i < 3; i++) H.frame(false);            // let streaming / visibility follow
        H.frame(true);                                          // warm (uploads, compiles)
        const ms = H.frame(true);
        return Object.assign({ yaw: +yaw.toFixed(2), realMs: Math.round(ms), room: D.stream.current && D.stream.current.slot }, H.stats());
      }, [slot, lx, lz, yaw]);
      out.push(r);
    }
    console.log(`[profile] ${label}: ` + out.map((v) => v.err || `calls ${v.calls} tris ${(v.tris / 1e3).toFixed(0)}k inFrustum ${v.inFrustum}/${v.meshes} ${v.realMs} ms`).join(' | '));
    return out;
  };
  const rooms = await page.evaluate(() => { const D = window.__cqcDev; return [...D.stream.rooms.values()].map((r) => ({ slot: r.slot, kind: r.kind, type: r.type && r.type.name || r.plan && r.plan.type, active: !!r.active, w: r.L ? r.L.w : r.w, d: r.L ? r.L.d : r.d })); });
  res.rooms = rooms;
  const safe = rooms.find((r) => r.kind === 'safe'), combat = rooms.find((r) => r.kind === 'normal' && r.slot > (safe ? safe.slot : 0));
  res.views = {};
  if (safe) res.views.safe = await viewSet('safe room', safe.slot, 0, 0.8);
  if (combat) {
    // walk into the combat room: put the head in its middle (it activates when you stand in it)
    res.views.combat = await viewSet('combat room ' + combat.slot, combat.slot, 0, 0);
    res.men = await page.evaluate((slot) => { const D = window.__cqcDev; return D.ENEMY.list.filter((e) => e.room && e.room.slot === slot && !e.dead).length; }, combat.slot);
  }
  // ---------------------------------------------------------------- loop timing of the real game loop (all real frames, door shut, safe room spawn)
  if (safe) await page.evaluate((slot) => { const D = window.__cqcDev, H = window.__PF; H.place(D.stream.rooms.get(slot), 0, 0.8, 0); }, safe.slot);
  res.realLoop = await page.evaluate(() => { const H = window.__PF, ms = []; for (let i = 0; i < 12; i++) ms.push(H.frame(true)); ms.sort((a, b) => a - b); return { frames: ms.length, median: Math.round(ms[ms.length >> 1]), max: Math.round(ms[ms.length - 1]) }; });
  // ---------------------------------------------------------------- portal views: the safe room's exit door open, looked through from both sides
  // Each view is drawn twice in the same frame (no game tick between): portal culling on, then off; pixels compared.
  if (safe && combat) {
    await page.evaluate(async (slot) => {
      const D = window.__cqcDev, H = window.__PF, r = D.stream.rooms.get(slot);
      H.place(r, r.exitX || 0, -r.d / 2 + 1.6, 0); for (let i = 0; i < 3; i++) H.frame(false);
      const door = r.door; D.operateDoor(door);
      const t0 = performance.now(); while (performance.now() - t0 < 7000) { H.frame(false); await new Promise((q) => setTimeout(q, 0)); }
    }, safe.slot);
    const pv = [];
    const spots = [[safe.slot, 0, 1.2, 'face'], [safe.slot, -2.5, 0.5, 'face'], [safe.slot, 2.8, 1.5, 'face'], [safe.slot, 0, 0, 0.6], [combat.slot, 0, 0, 'back'], [combat.slot, 2.5, 1.5, 'back'], [combat.slot, -2.5, -1.5, 'back'], [combat.slot, 0, 2, 'back']];
    for (const [slot, lx, lz, yw] of spots) {
      pv.push(await page.evaluate(([slot, lx, lz, yw, safeSlot]) => {
        const D = window.__cqcDev, P = window.__cqcPerf, H = window.__PF, R = D.renderer, T = D.THREE, r = D.stream.rooms.get(slot), sr = D.stream.rooms.get(safeSlot);
        if (!r || !sr || !sr.door) return { err: 'no room' };
        // aim at the doorway
        const E = { x: sr.exitX || 0, z: -sr.d / 2 - 0.1 }, f = sr.f || 1;
        const dx = sr.origin.x + f * E.x, dz = sr.origin.z + f * E.z;
        H.place(r, lx, lz, 0);
        const hw = D.headWorld(new T.Vector3());
        const yaw = typeof yw === 'number' ? yw : Math.atan2(-(dx - hw.x), -(dz - hw.z));
        H.place(r, lx, lz, yaw);
        for (let i = 0; i < 3; i++) H.frame(false);
        H.real = true; const cam = D.camera, gl = R.getContext(), W = gl.drawingBufferWidth, Hh = gl.drawingBufferHeight;
        const read = () => { const b = new Uint8Array(W * Hh * 4); gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
        const real = H.frame(true), rc = R.info.render.calls, rt = R.info.render.triangles;   // the game's own frame here (both builds)
        if (!P.portalCullBegin) return { slot, lx, lz, realMs: Math.round(real), calls: rc, tris: rt };
        R.info.reset(); P.portalCullBegin(cam); const hid = P.PCULL.nh; R.render(D.scene, cam); const a = read(), ca = R.info.render.calls, ta = R.info.render.triangles; P.portalCullEnd();
        R.info.reset(); R.render(D.scene, cam); const b = read(), cb = R.info.render.calls, tb = R.info.render.triangles;
        let diff = 0, maxd = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 2) diff++; if (d > maxd) maxd = d; }
        const culprits = [];
        if (diff > 0) {
          P.portalCullBegin(cam); const L = P.PCULL.hid.slice(0, P.PCULL.nh); P.portalCullEnd();
          for (const o of L) { o.visible = false; R.render(D.scene, cam); const c2 = read(); o.visible = true; let dd = 0; for (let i = 0; i < c2.length; i += 4) if (Math.max(Math.abs(c2[i] - b[i]), Math.abs(c2[i + 1] - b[i + 1]), Math.abs(c2[i + 2] - b[i + 2])) > 2) dd++;
            if (dd) { const w = new T.Vector3(); o.getWorldPosition(w); let nm = o.name || o.type; o.traverse((q) => { if (!nm && q.name) nm = q.name; }); culprits.push({ nm, dd, mat: o.material && (o.material.name || o.material.type), pos: [w.x.toFixed(2), w.y.toFixed(2), w.z.toFixed(2)], prop: !!(o.userData && o.userData.prop) }); } }
        }
        return { realMs: Math.round(real), calls: rc, tris: rt, culprits, slot, lx, lz, doorOpen: Math.abs(sr.door.angle).toFixed(2), visible: [...D.stream.rooms.values()].filter((q) => q.visible).map((q) => q.slot), hidden: hid, callsOn: ca, callsOff: cb, trisOn: ta, trisOff: tb, diffPx: diff, maxDiff: maxd };
      }, [slot, lx, lz, yw, safe.slot]));
    }
    res.portal = pv;
    for (const v of pv) console.log('[profile] portal', JSON.stringify(v));
  }
  // ---------------------------------------------------------------- prop LODs: the same frame drawn with and without them
  if (safe && await page.evaluate(() => !!window.__cqcPerf.propLodBegin)) {
    if (process.env.LODIMG) await page.evaluate(() => { window.__LODIMG = true; });
    await page.evaluate(async () => { const H = window.__PF; const t0 = performance.now(); while (performance.now() - t0 < 25000) { H.frame(false); await new Promise((q) => setTimeout(q, 20)); } });   // LODs are made in idle time
    const lv = [];
    for (const [lx, lz, yw] of [[0, 0.8, 0], [0, 0.8, Math.PI / 2], [0, 0.8, Math.PI], [0, 0.8, -Math.PI / 2], [-2.5, 0, -Math.PI / 2], [1.5, -1, -1.2]]) {
      lv.push(await page.evaluate(([slot, lx, lz, yw]) => {
        const D = window.__cqcDev, P = window.__cqcPerf, H = window.__PF, R = D.renderer, r = D.stream.rooms.get(slot);
        H.place(r, lx, lz, yw); for (let i = 0; i < 3; i++) H.frame(false);
        H.real = true; const cam = D.camera, gl = R.getContext(), W = gl.drawingBufferWidth, Hh = gl.drawingBufferHeight;
        const read = () => { const b = new Uint8Array(W * Hh * 4); gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
        R.info.reset(); P.propLodBegin(cam); const sw = P.PLOD.n; R.render(D.scene, cam); const a = read(), ta = R.info.render.triangles; P.propLodEnd();
        R.info.reset(); R.render(D.scene, cam); const b = read(), tb = R.info.render.triangles;
        let diff = 0, maxd = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 2) diff++; if (d > maxd) maxd = d; }
        return { lx, lz, yaw: +yw.toFixed(2), swapped: sw, trisOn: ta, trisOff: tb, diffPx: diff, maxDiff: maxd, px: W * Hh, img: window.__LODIMG ? { W, H: Hh, a: Array.from(a), b: Array.from(b) } : undefined };
      }, [safe.slot, lx, lz, yw]));
    }
    res.lod = lv;
    if (process.env.LODIMG) fs.writeFileSync(process.env.LODIMG, JSON.stringify(lv.map((v) => v.img)));
    for (const v of lv) { delete v.img; console.log('[profile] lod', JSON.stringify(v)); }
  }
  // ---------------------------------------------------------------- CPU (drawing stubbed), in the combat room with men
  const cpuRun = async (label) => {
    await page.evaluate(() => { const H = window.__PF; for (let i = 0; i < 20; i++) H.frame(false); H.profReset(); });
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
    const r = await page.evaluate((N) => {
      const H = window.__PF, ms = [];
      for (let i = 0; i < N; i++) ms.push(H.frame(false));
      ms.sort((a, b) => a - b);
      const sum = ms.reduce((a, b) => a + b, 0);
      const pr = H.prof(); for (const k in pr) pr[k] = +(pr[k] / N).toFixed(2);
      return { frames: N, avgMs: +(sum / N).toFixed(2), p50: +ms[N >> 1].toFixed(2), p95: +ms[Math.floor(N * 0.95)].toFixed(2), max: +ms[N - 1].toFixed(2), sections: pr };
    }, FRAMES);
    const { profile } = await cdp.send('Profiler.stop');
    // self time per function
    const self = new Map(), total = profile.samples.length, byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const counts = new Map(); for (const s of profile.samples) counts.set(s, (counts.get(s) || 0) + 1);
    for (const [id, c] of counts) { const n = byId.get(id); const f = n.callFrame; const key = (f.functionName || '(anon)') + (f.url && f.url.includes('index.html') ? ':' + (f.lineNumber + 1) : f.url ? ' [' + path.basename(f.url) + ']' : ''); self.set(key, (self.get(key) || 0) + c); }
    r.top = [...self.entries()].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k) || k.startsWith('(garbage')).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, c]) => [k, +(100 * c / total).toFixed(1)]);
    r.gcPct = +(100 * ([...self.entries()].filter(([k]) => k.startsWith('(garbage')).reduce((a, [, c]) => a + c, 0)) / total).toFixed(1);
    console.log(`[profile] cpu ${label}: avg ${r.avgMs} ms p95 ${r.p95} max ${r.max} gc ${r.gcPct}% sections ${JSON.stringify(r.sections)}`);
    return r;
  };
  res.cpu = await cpuRun('combat room');
  // ---------------------------------------------------------------- allocations per frame
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const AF = 120;
  await page.evaluate((N) => { const H = window.__PF; for (let i = 0; i < N; i++) H.frame(false); }, AF);
  const { profile: hp } = await cdp.send('HeapProfiler.stopSampling');
  const allocBy = new Map(); let allocTotal = 0;
  const walk = (n) => { const f = n.callFrame; const sz = n.selfSize || 0; if (sz) { allocTotal += sz; const key = (f.functionName || '(anon)') + (f.url && f.url.includes('index.html') ? ':' + (f.lineNumber + 1) : f.url ? ' [' + path.basename(f.url) + ']' : ''); allocBy.set(key, (allocBy.get(key) || 0) + sz); } for (const c of n.children || []) walk(c); };
  walk(hp.head);
  res.alloc = { frames: AF, kbPerFrame: +(allocTotal / AF / 1024).toFixed(1), top: [...allocBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, v]) => [k, +(v / AF / 1024).toFixed(2)]) };
  console.log(`[profile] alloc ${res.alloc.kbPerFrame} KB / frame`);
  // ---------------------------------------------------------------- memory
  const heap = await cdp.send('Runtime.getHeapUsage');
  res.memory = await page.evaluate(() => { const D = window.__cqcDev, R = D.renderer; return { geometries: R.info.memory.geometries, textures: R.info.memory.textures, programs: R.info.programs.length }; });
  res.memory.heapMB = +(heap.usedSize / 1048576).toFixed(1);
  res.errors = errs;
  await browser.close().catch(() => {}); cleanup();
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
  console.log('\n===== summary =====');
  console.log(JSON.stringify({ load: res.load, cpu: { avg: res.cpu.avgMs, p95: res.cpu.p95, gc: res.cpu.gcPct, sections: res.cpu.sections }, alloc: res.alloc.kbPerFrame, memory: res.memory, realLoop: res.realLoop, errors: errs.length }, null, 1));
  console.log('top self time:', res.cpu.top.slice(0, 15).map(([k, v]) => `${v}% ${k}`).join('\n  '));
  console.log('top allocations (KB/frame):', res.alloc.top.slice(0, 12).map(([k, v]) => `${v} ${k}`).join('\n  '));
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
