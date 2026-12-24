// Motion pass: what no still picture shows. Boots one stage and measures how it looks and runs while driving:
//   node tools/tests/motion.cjs <name> "<query>" [tests]        tests: comma list of pop, flicker, drive (all), same
// env: OUT (dir, ./motion), PORT (8811), QUALITY (quest | pc), POS (stage metres for pop / flicker, "420,1300"), SPEEDS (m/s for drive, "60,100"),
//      FROM, TO (stage metres of the drives), GENK (2: how much slower the headset's worker cores generate a chunk; a list: one for each of SPEEDS), W, H (1280 x 720), HZ (72),
//      each drive also leaves <name>-drive<n>.json, every frame's counts, so two runs can be compared metre by metre;
//      VIEWS (same: only these views, "seat,left"; two or three runs side by side share the work),
//      COMMIT (run src/ as it was in that commit: before and after with one tool), REF (same: the name of the run to compare with)
//  same     Is the picture still the same? Fixed views from the seat (ahead, to both sides, up, back), from the chase camera and beside the
//           car, everything standing still at a fixed time, kept as raw pixels in OUT/<name>-same-*.raw. Run it once with COMMIT on the old
//           code, then with REF=<that name> on the new: every view is compared pixel by pixel (the share of pixels that differ by
//           more than 2 of 255, the greatest difference) and a view that differs leaves a map of where. The same code twice: 0. Not part of "all".
//  pop      The picture camera, the wind and the light stand still; only the place the level of detail is chosen for drives on, 0.7 m a frame
//           (50 m/s) for 4 m, then a chunk's LOD ring, the far handover and the shadow cascades take their next step. What changes in the
//           picture from one frame to the next is what would jump on the screen (4 x 4 px means that differ by more than 8 of 255).
//           Score: area x contrast in px (1 px from black to white = 1), per kind of thing.
//  flicker  The camera steps on by 5 cm (and 4 mm sideways, a head). Each picture is compared with a supersampled one (5 x the samples) of
//           the same moment: where the difference to the true picture changes from step to step the pixel flickers (thin leaves, sparkle,
//           texture noise, shadow edges, layers that fight for the depth buffer); detail that only moves does not count.
//  drive    The car runs along the road on rails with a virtual clock (one frame = 1 / HZ s whatever the machine does), nothing is
//           rasterised, but every GL call is made: programs linked, bytes uploaded, draws and triangles, main-thread time per part,
//           garbage, and whether the chunks arrive in time (workers slowed by GENK). Times are this machine's: a headset takes ~3 x.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const [name = 'motion', query = '', want = 'pop,flicker,drive'] = process.argv.slice(2), tests = want.split(',');
const E = process.env, OUT = E.OUT || 'motion', nums = (s, d) => (s || d).split(',').map(Number); fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- in the page before the game: clock, frames, workers and GL calls under control ----------------------------------------
function harness(HZ, GENK) {
  let seed = 1; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };   // the same dust every time
  const real = performance.now.bind(performance), M = window.__M = { step: false, v: 0, r0: 0, live: false, draw: true, out: 0, late: [], n: 0, HZ, GENK, real,
    gl: { buf: 0, tex: 0, link: 0, draws: 0, tris: 0, big: [] } };
  performance.now = () => (M.step ? M.v + (M.live ? real() - M.r0 : 0) : real());
  const raf = window.requestAnimationFrame.bind(window); let q = [];
  window.requestAnimationFrame = f => { q.push(f); return q.length; };
  const pump = () => { const l = q; q = []; for (const f of l) f(performance.now()); };
  const free = () => { if (!M.step) pump(); raf(free); }; raf(free);
  const ch = new MessageChannel(); let wake = null; ch.port1.onmessage = () => wake(); const turn = () => new Promise(r => { wake = r; ch.port2.postMessage(0); });
  M.hold = () => { if (!M.step) { M.v = real(); M.step = true; } };
  // worker results: all of them have to be here before the next frame, then each is handed over when a headset core would have finished it
  M.settle = async () => { while (M.out > 0) await turn(); };
  M.deliver = all => { M.late.sort((a, b) => a.t - b.t); while (M.late.length && (all || M.late[0].t <= M.v)) M.late.shift().go(); };
  M.frame = async () => { await turn(); await M.settle(); M.v += 1000 / HZ; M.deliver(false); M.n++; M.live = !M.still; M.r0 = real(); pump(); M.live = false; };
  // what a chunk of this LOD costs a worker: the lower quartile of the times seen, so that a busy machine does not count
  const took = {}; M.cost = d => { const l = took[d.lod ?? d.type] = took[d.lod ?? d.type] || []; if (l.length < 60) { l.push(d.ms || 0); l.sort((a, b) => a - b); } return l[l.length >> 2]; }; M.costs = () => Object.fromEntries(Object.entries(took).map(([k, l]) => [k, +l[l.length >> 2].toFixed(1)]));
  const W = window.Worker;
  window.Worker = class { constructor(...a) { const w = this.w = new W(...a); this.sent = []; this.free = 0;
      w.onmessage = e => { const at = this.sent.shift(); if (at === undefined) { this.onmessage?.(e); return; } M.out--;
        const t = this.free = Math.max(at, this.free) + M.cost(e.data) * M.GENK; if (!M.step) this.onmessage?.(e); else M.late.push({ t, go: () => this.onmessage?.(e) }); }; w.onerror = e => this.onerror?.(e); }
    postMessage(m, t) { if (M.step && m.type !== 'init') { M.out++; this.sent.push(M.v); } this.w.postMessage(m, t); } terminate() { this.w.terminate(); } };
  const P = WebGL2RenderingContext.prototype, C = M.gl, wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { return f.call(this, o, a); }; };
  const big = b => { if (b > 200000) M.note.push(Math.round(b / 1024) + ' KB ' + (new Error().stack.split('\n').slice(3).map(l => l.trim().replace(/^at /, '').replace(/\(?https?:.*\/|\)$/g, ' ')).filter(l => !/three\.module/.test(l) || /renderBufferDirect|uploadTexture/.test(l)).slice(0, 3).join(' < ') || 'three')); }; M.note = [];
  const cnt = (o, a, tris) => { C.draws++; C.tris += tris; };
  wrap('drawElements', function (o, a) { cnt(o, a, a[1] / 3); if (M.draw) o.apply(this, a); }); wrap('drawArrays', function (o, a) { cnt(o, a, a[2] / 3); if (M.draw) o.apply(this, a); });
  wrap('drawElementsInstanced', function (o, a) { cnt(o, a, a[1] / 3 * a[4]); if (M.draw) o.apply(this, a); }); wrap('drawArraysInstanced', function (o, a) { cnt(o, a, a[2] / 3 * a[3]); if (M.draw) o.apply(this, a); });
  wrap('clear', function (o, a) { if (M.draw) o.apply(this, a); });
  wrap('bufferData', function (o, a) { const b = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength || 0; C.buf += b; if (b > 65536) C.big.push(b); big(b); o.apply(this, a); });
  wrap('bufferSubData', function (o, a) { const s = a[2], b = a[4] !== undefined ? a[4] * s.BYTES_PER_ELEMENT : s.byteLength; C.buf += b; if (b > 65536) C.big.push(b); big(b); o.apply(this, a); });
  for (const n of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexSubImage2D']) wrap(n, function (o, a) { const s = a[a.length - 1]; C.tex += s?.byteLength || (s?.width || 0) * (s?.height || 0) * 4; o.apply(this, a); });
  wrap('linkProgram', function (o, a) { C.link++; o.apply(this, a); });
}

// ---- in the page once the stage runs: the car on rails, pictures, comparisons -----------------------------------------------
async function install() {
  const M = window.__M, G = window.__rally(), L = window.__look, C = G.chunks, V = C.veg, cam = G.camera, gl = G.renderer.getContext(), DS = 2, veh = G.veh;
  M.hold();
  const real = veh.update.bind(veh), h0 = veh.p.y - veh.gc.height(veh.p.x, veh.p.z), fwd = veh.v.clone(), look = veh.v.clone(), M4 = cam.matrixWorld.constructor, m4 = new M4();
  M.rail = null;   // { s, v }: the car follows the road's middle at v m/s; null: its own physics
  const at = s => { const r = G.road, k = Math.min(r.N - 2, s / DS), n = Math.floor(k), t = k - n, x = r.x[n] + (r.x[n + 1] - r.x[n]) * t, z = r.z[n] + (r.z[n + 1] - r.z[n]) * t; return [x, veh.gc.height(x, z) + h0, z]; };
  veh.update = dt => { const R = M.rail; if (!R) return real(dt); R.s += R.v * dt; const a = at(R.s), b = at(R.s + 1.5);
    veh.p.set(...a); fwd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); veh.q.setFromRotationMatrix(m4.lookAt(fwd, look.set(0, 0, 0), new fwd.constructor(0, 1, 0)));
    veh.v.copy(fwd).multiplyScalar(R.v); veh.speed = R.v; veh.s = R.s; veh.d = 0; veh.roadHint = Math.floor(R.s / DS); veh.offRoad = false; for (const w of veh.wheels) { w.contact = true; w.onRoad = true; w.cp?.copy?.(veh.p); if (w.cp) w.cp.y -= h0; w.slipV = 0; } };
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, BW = W >> 2, BH = H >> 2;
  // one picture from the game's camera: the finished pixels, and the brightness of its 4 x 4 blocks
  M.shoot = () => { M.draw = true; G.renderer.setRenderTarget(null); if (L.composer) L.composer.render(); else G.renderer.render(G.scene, cam); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); M.draw = false;
    const y = new Float32Array(W * H); for (let i = 0; i < W * H; i++) y[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]; return { px, y }; };
  const blocks = y => { const b = new Float32Array(BW * BH); for (let j = 0; j < BH * 4; j++) for (let i = 0; i < BW * 4; i++) b[(j >> 2) * BW + (i >> 2)] += y[j * W + i] / 16; return b; };
  M.jpg = (S, heat, k = 1) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), I = x.createImageData(W, H), bl = heat && heat.length === BW * BH;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = ((H - 1 - j) * W + i), o = (j * W + i) * 4, h = heat ? Math.min(1, (bl ? heat[Math.min(BH - 1, (H - 1 - j) >> 2) * BW + Math.min(BW - 1, i >> 2)] : heat[a]) * k) : 0, d = heat ? 0.45 : 1;
        I.data[o] = S.px[a * 4] * d * (1 - h) + 255 * h; I.data[o + 1] = S.px[a * 4 + 1] * d * (1 - h) + 40 * h; I.data[o + 2] = S.px[a * 4 + 2] * d * (1 - h); I.data[o + 3] = 255; }
    x.putImageData(I, 0, 0); return c.toDataURL('image/jpeg', 0.9); };
  M.diff = (A, B) => { const a = blocks(A.y), b = blocks(B.y), h = new Float32Array(BW * BH); let area = 0, score = 0; for (let i = 0; i < h.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > 8) { area++; score += d / 255 * 16; h[i] = d / 64; } } return { area: +(100 * area / h.length).toFixed(2), score: Math.round(score), heat: h }; };
  const kind = k => (k === 'impostors' ? 'far trees' : /^(lpFir[1-6]|lpBirch|fir|pine|snag|cactus)/.test(k) ? 'trees' : /^(lpFir|sap|deadTree|shrub|brush|scrub|desertBush)/.test(k) ? 'brush, saplings' : /^(rock|moss|boulder|stump|log|roots|roadStone|branches|twigs)/.test(k) ? 'stones, logs' : k === 'cover' ? 'sward' : 'ferns, tufts');
  M.groups = () => { const g = {}; const add = (n, o) => (g[n] = g[n] || []).push(o); for (const K of V.kinds) for (const b of K.bands) for (const m of b.meshes) add(kind(K.k), m);
    for (const c of C.live.values()) if (c.group) c.group.children.forEach(m => add(m.material === G.mats.road ? 'road' : 'ground', m)); for (const B of C.blocks.values()) add('ground', B.mesh); for (const o of [C.far, C.farFr]) if (o) add('horizon', o); add('car', G.car.root); add('sky', G.scene.children.find(o => /sky/i.test(o.name)) || {}); return g; };
  const wait = s => { M.v += s * 1000; };
  // a camera that only the level of detail sees: d m ahead of the real one, everything around it in view
  const eye = new (await import('three')).OrthographicCamera(-400, 400, 400, -400, -400, 400), fw = new fwd.constructor();
  const moved = d => { fw.setFromMatrixColumn(cam.matrixWorld, 2).setY(0).normalize(); eye.position.setFromMatrixPosition(cam.matrixWorld).addScaledVector(fw, -d); eye.quaternion.setFromRotationMatrix(cam.matrixWorld); eye.updateMatrixWorld(true); return eye; };
  const lod = async (d, frames, dt = 1000 / 72) => { for (let k = 0; k < frames; k++) { M.v += dt; V.update(moved(d)); } };
  const shadowEye = cam.clone(), back = d => { shadowEye.copy(cam, false); cam.matrixWorld.decompose(shadowEye.position, shadowEye.quaternion, shadowEye.scale); fw.setFromMatrixColumn(cam.matrixWorld, 2).setY(0).normalize(); shadowEye.position.addScaledVector(fw, -d); shadowEye.updateMatrixWorld(true); return shadowEye; };   // the picture camera d m on, for the cascades
  const shadows = c => { for (let k = 0; k < 6; k++) { L.shadows?.update(c); if (L.shadows && !L.shadows.dark) L.near?.update(L.shadows); } };
  M.eye = fov => { cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); };
  // drive up to s and stand there until everything is streamed
  M.goto = async s => { M.rail = { s: s - 40, v: 50 }; while (M.rail.s < s) await M.frame(); M.rail.s = s; M.rail.v = 1e-3; for (let k = 0; k < 600; k++) { await M.frame(); if (k > 260 && (!M.still || k % 100 === 0) && !C.pending.size && !C.stageQ.length) break; }   // 260: the car's own dust has settled
    cam.updateMatrixWorld(true); M.eye(52); };   // 52 deg over 720 lines: the headset's pixels per degree
  // which group owns a pixel: what changes when the group is hidden
  M.owner = base => { const own = new Array(W * H).fill('other'); for (const [n, l] of Object.entries(M.groups())) { const vis = l.map(o => o.visible); l.forEach(o => { o.visible = false; }); const S = M.shoot(); l.forEach((o, i) => { o.visible = vis[i]; }); for (let i = 0; i < W * H; i++) if (Math.abs(S.y[i] - base.y[i]) > 6 && (own[i] === 'other' || n !== 'ground')) own[i] = n; } return own; };
  M.pop = async () => {
    const out = {}, pics = {}, full = new Float32Array(BW * BH), rec = (n, A, B) => { const d = M.diff(A, B); out[n] = [d.area, d.score]; if (d.area > 0.02) pics[n] = M.jpg(B, d.heat); return d; };
    await lod(0, 90); shadows(back(-3)); const S0 = M.shoot(); shadows(back(-0.7)); const S1 = M.shoot(); shadows(cam); let A = M.shoot(); pics.before = M.jpg(A); rec('shadow maps, a frame (0.7 m)', S1, A); rec('shadow maps, 3 m', S0, A);
    const own = M.owner(A), base = A, by = {}; let worst = 0, sum = 0, n = 0;
    for (let k = 1; k <= 6; k++) { await lod(k * 0.7, 1); const B = M.shoot(), d = M.diff(A, B), g = {}; A = B; worst = Math.max(worst, d.score); sum += d.score; n++;
      for (let i = 0; i < full.length; i++) if (d.heat[i]) { full[i] = Math.max(full[i], d.heat[i]); const o = own[Math.min(H - 1, (Math.floor(i / BW) * 4 + 2)) * W + (i % BW) * 4 + 2]; g[o] = (g[o] || 0) + d.heat[i] * 64 / 255 * 16; } for (const o in g) by[o] = Math.max(by[o] || 0, g[o]); }
    out['plants, worst frame of 6'] = [+(100 * full.reduce((a, x) => a + (x > 0), 0) / full.length).toFixed(2), worst]; out['plants, mean frame'] = [0, Math.round(sum / n)]; pics.plants = M.jpg(A, full); for (const o in by) out['   worst frame, ' + o] = [0, Math.round(by[o])];
    await lod(0, 90); A = M.shoot(); rec('(nothing moved: the measure itself)', base, A);
    // chunks: the rings where a chunk ahead gets its next LOD (streamed about the car). The car drives to 3 m before it, then only its place moves on by 6 m
    const U = V.cone, R = (await import('./src/world/viewcone.js')).VIEWU.uViewR.value, P = veh.p.clone(), f2 = new fwd.constructor(); let r0 = R.slice(); const s0 = M.rail.s;
    const hold = async () => { R.set(r0); U.rs.set(r0); await lod(0, 60); };
    const next = (l, x, z) => { let best = 1e9; f2.copy(veh.v).setY(0).normalize(); for (const [k, c] of C.live) if (c.lod === l) { const [cx, cz] = k.split(',').map(Number); if (((cx + 0.5) * 128 - x) * f2.x + ((cz + 0.5) * 128 - z) * f2.z < 0) continue;
      for (let d = 1; d < Math.min(best, 160); d++) { const dx = (cx + 0.5) * 128 - x - f2.x * d, dz = (cz + 0.5) * 128 - z - f2.z * d; if (C.lodAt(Math.max(0, Math.sqrt(dx * dx + dz * dz) - 89.6) * U.lodK(dx, dz), l) < l) best = d; } } return best; };
    for (const l of [1, 2]) { let d = 1e9; for (let t = 0; t < 4 && (d = next(l, veh.p.x, veh.p.z)) > 4 && d < 1e9; t++) await M.goto(M.rail.s + d - 3); if (d > 1e8) continue; r0 = R.slice();
      const was = new Map([...C.live].map(([k, c]) => [k, c.lod])); await hold(); shadows(cam); A = M.shoot(); P.copy(veh.p).addScaledVector(f2, 6);
      for (let k = 0; k < 400; k++) { M.v += 14; C.update(P, veh.v, 1e9); C.uplSeen = true; await M.settle(); M.deliver(true); if (k > 40 && !C.pending.size && !C.inbox.length && !C.stageQ.length) break; }
      const ch = [...C.live].filter(([k, c]) => was.has(k) && c.lod !== was.get(k)).map(([k, c]) => was.get(k) + '>' + c.lod); await hold(); const D = M.shoot(); rec(`chunk LOD ${l}>${l - 1} at ${Math.round(M.rail.s)} m (${ch.join(' ')})`, A, D); }
    if (M.rail.s !== s0) await M.goto(s0); r0 = R.slice();
    await hold(); A = M.shoot(); for (let i = 0; i < R.length; i++) R[i] = Math.max(80, R[i] - 14); rec('far handover, 14 m of radius', A, M.shoot()); R.set(r0);
    return { out, pics };
  };
  M.flicker = () => {
    shadows(cam);   // the maps' last drawing was one of the frames nothing is rasterised in
    const g = M.shoot(), own = M.owner(g), out = {}, pics = {}, S = {}, N = {}, p0 = cam.position.clone(), rx = new fwd.constructor().setFromMatrixColumn(cam.matrixWorld, 0), fz = new fwd.constructor().setFromMatrixColumn(cam.matrixWorld, 2), E = [];
    for (let k = 0; k < 3; k++) { cam.position.copy(p0).addScaledVector(rx, 0.004 * k).addScaledVector(fz, -0.05 * k); cam.updateMatrixWorld(true); const raw = M.shoot().y, ref = raw.slice();
      for (const [x, y] of [[0.31, 0.12], [-0.12, 0.31], [-0.31, -0.12], [0.12, -0.31]]) { cam.setViewOffset(W, H, x, y, W, H); const j = M.shoot().y; for (let i = 0; i < ref.length; i++) ref[i] += j[i]; } cam.clearViewOffset(); for (let i = 0; i < ref.length; i++) ref[i] = raw[i] - ref[i] / 5; E.push(ref); }
    cam.position.copy(p0); cam.updateMatrixWorld(true); const h = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) { const o = own[i], e = Math.max(Math.abs(E[1][i] - E[0][i]), Math.abs(E[2][i] - E[1][i])); N[o] = (N[o] || 0) + 1; if (e > 14) { h[i] = e / 60; const s = S[o] = S[o] || [0, 0]; s[0]++; s[1] += e / 255; } }
    for (const [k, v] of Object.entries(S).sort((a, b) => b[1][1] - a[1][1])) out[k] = `${v[0]} px (${(100 * v[0] / N[k]).toFixed(1)} % of it), score ${v[1].toFixed(0)}`; pics.map = M.jpg(g, h); pics.picture = M.jpg(g); return { out, pics };
  };
  // the views of the test "same": [name, camera of the game (0 seat, 1 chase), yaw, pitch (degrees)] or a place in the car's frame (x left, y up, z ahead) and where it looks
  M.same = async (s, only) => {
    const { U } = await import('./src/render/materials.js'), RAD = Math.PI / 180, upd = G.view.update, out = {}, UP = new fwd.constructor(0, 1, 0); let S = null;
    G.view.update = function (dt, v, mode) { upd.call(this, dt, v, mode); if (!S) return; if (!S[2].length) { cam.rotateY(S[2] * RAD); cam.rotateX(S[3] * RAD); return; }
      const f = veh.forward, l = new fwd.constructor(f.z, 0, -f.x), pt = a => veh.p.clone().addScaledVector(l, a[0]).addScaledVector(f, a[2]).setY(veh.p.y - h0 + a[1]); cam.position.copy(pt(S[2])); cam.up.copy(UP); cam.lookAt(pt(S[3])); cam.fov = 50; cam.updateProjectionMatrix(); };
    M.still = true;   // the clock stands within a frame: what is done for so many milliseconds a frame is done to its end, on a busy machine too
    await M.goto(s); M.rail.v = 0;
    // how long the car stood and rolled before the rails took it is the machine's affair: no tracks of that, the wheels at the same angle
    { const F = G.fx; F.ta.fill(0); F.taA.clearUpdateRanges(); F.taA.addUpdateRange(0, F.ta.length); F.taA.needsUpdate = true; F.tcur = 0; for (const K of F.trk) { K.on = false; K.x = K.z = 1e9; K.seg = K.live = -1; } for (const w of veh.wheels) w.spin = 0; }
    const t0 = U.uTime.value, hold = Object.getOwnPropertyDescriptor(U.uTime, 'value');
    for (const V of [['seat', 0, 0, 0], ['left', 0, 48, -6], ['right', 0, -48, -4], ['up', 0, -15, 24], ['back', 0, 165, -4], ['chase', 1, 0, 0], ['side', 1, [4.2, 1.3, 2.6], [0, 0.7, 0]], ['ground', 1, [2.2, 0.7, 7], [3.4, 0, 12]]]) { if (only.length && !only.includes(V[0])) continue;
      S = V; while (G.getCam() !== V[1]) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC', key: 'c' })); await M.frame(); await M.frame(); }
      M.rail.s = s; for (let k = 0; k < 160 || (k < 640 && (k % 160 || C.pending.size || C.stageQ.length || C.inbox.length)); k++) await M.frame();
      G.mirrors.frame = 0; if (L.shadows) L.shadows.frame = 0;   // whose turn it is starts the same in every run
      Object.defineProperty(U.uTime, 'value', { get: () => 100, set() {}, configurable: true });   // the wind stands still
      G.renderer.setSize(64, 36, false); M.draw = true; for (let k = 0; k < 9; k++) await M.frame();   // every shadow map and mirror drawn again (they were drawn while nothing was rasterised), the picture itself small
      G.renderer.setSize(innerWidth, innerHeight, false); out[V[0]] = M.shoot(); Object.defineProperty(U.uTime, 'value', { ...hold, value: t0 });
    }
    S = null; G.view.update = upd; M.pics = out; M.still = false; return Object.keys(out);
  };
  M.b64 = px => { let t = ''; for (let i = 0; i < px.length; i += 32768) t += String.fromCharCode(...px.subarray(i, i + 32768)); return btoa(t); };
  M.versus = (n, ref) => { const A = M.pics[n], r = Uint8Array.from(atob(ref), c => c.charCodeAt(0)), h = new Float32Array(W * H); let k = 0, worst = 0, sum = 0; for (let i = 0; i < W * H; i++) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(A.px[i * 4 + c] - r[i * 4 + c])); sum += d; worst = Math.max(worst, d); if (d > 2) { k++; h[i] = d / 40; } } return { share: 100 * k / (W * H), worst, mean: sum / (W * H), map: k ? M.jpg(A, h) : null }; };
  // main-thread time per part (this machine's ms), exclusive of nothing: chunks includes build, vegetation includes classify
  const T = M.T = {}, tick = (o, n, l) => { const f = o[n]; o[n] = function (...a) { const t = M.real(); try { return f.apply(this, a); } finally { T[l] = (T[l] || 0) + M.real() - t; } }; };
  tick(C, 'update', 'chunks'); tick(C, 'build', '  build'); tick(C, 'stageStep', '  stage'); tick(C, 'farStep', '  horizon'); tick(V.cone, 'measure', '  measure'); tick(C, 'vegUpdate', 'vegetation'); for (const [n, l] of [['classify', '  classify'], ['begin', '  pass'], ['step', '  pass'], ['gather', '  ground cover'], ['set', '  arrival']]) if (V[n]) tick(V, n, l); tick(V, 'sweep', '  sweep'); if (L.near) tick(L.near, 'update', 'shadow casters'); if (L.shadows) tick(L.shadows, 'update', 'cascades');
  // whose triangles the picture's own pass draws, this frame
  const own = M.own = {}, of = new WeakMap(), owner = o => { let k = of.get(o); if (k) return k;
    const lod = new Map([...C.live.values()].map(c => [c.group, c.lod])); for (const [g, l] of Object.entries(M.groups())) for (const m of l) if (!of.has(m)) of.set(m, /ground|road/.test(g) ? `${g} LOD ${lod.get(m.parent) ?? 'far'}` : g);
    for (let r = o; r && !k; r = r.parent) k = of.get(r); of.set(o, k = k || o.name || 'other'); return k; };
  { const R = G.renderer, f = R.renderBufferDirect; R.renderBufferDirect = function (cam, sc, geo, mat, o, grp) { const t = R.info.render.triangles; f.call(R, cam, sc, geo, mat, o, grp); if (cam.isPerspectiveCamera) { const k = owner(o); own[k] = (own[k] || 0) + R.info.render.triangles - t; } }; }
  tick(G.fx, 'update', 'fx'); tick(G.weather, 'update', 'weather'); tick(G.stage, 'update', 'stage props'); tick(G.audio, 'update', 'audio'); tick(veh, 'update', 'car'); tick(G.renderer, 'render', 'render (three + GL calls)');
  M.drive = async (v, from, to, rec) => {
    M.rail = { s: from, v }; M.note.length = 0; const rows = [], prog0 = new Set(G.renderer.info.programs.map(p => p.cacheKey)), newP = [], per = {}, holes = { near: 0, n: 0, worst: 1e9 }, again = {};
    G.scene.traverse(o => { for (const m of [o.material].flat()) if (m && !m.userData.counted) { m.userData.counted = true; const f = m.customProgramCacheKey; m.customProgramCacheKey = function () { const k = `${m.type} ${m.name || f.call(m).slice(0, 24)} on ${o.name || o.type}`; again[k] = (again[k] || 0) + 1; return f.call(m); }; } });   // three looks a material's program up again (slow: a long key) whenever the kind of object it is drawn on alternates
    for (let n = 0; M.rail.s < to; n++) {
      for (const k in T) T[k] = 0; for (const k in M.own) M.own[k] = 0; const c = M.gl; c.buf = c.tex = c.link = c.draws = c.tris = 0; c.big.length = 0; const h = performance.memory?.usedJSHeapSize || 0, t = M.real(); await M.frame(); const ms = M.real() - t;
      if (n < 30) continue;   // the first frames after a jump along the stage
      const i = G.renderer.info; for (const p of i.programs) if (!prog0.has(p.cacheKey)) { prog0.add(p.cacheKey); newP.push(`${Math.round(M.rail.s)} m ${p.name} ${p.type || ''} ${p.cacheKey.slice(-60).replace(/\s+/g, ' ')}`); }
      const cpu = Object.entries(T).reduce((a, [k, x]) => a + (k[0] === ' ' ? 0 : x), 0); for (const k in T) (per[k] = per[k] || []).push(T[k]); (per['sum of the parts'] = per['sum of the parts'] || []).push(cpu);
      rows.push({ s: M.rail.s, buf: c.buf, tex: c.tex, link: c.link, draws: c.draws, tris: c.tris, md: i.render.calls, mt: i.render.triangles, own: { ...M.own }, big: c.big.length ? Math.max(...c.big) : 0, heap: Math.max(0, (performance.memory?.usedJSHeapSize || 0) - h), queued: C.pending.size + C.stageQ.length });
      // is the ground there? the road 20 .. 400 m ahead: the LOD of what is drawn under it
      if (n % 4 === 0) { let first = 1e9, coarse = 1e9; for (let d = 0; d < 420; d += 12) { const p = at(M.rail.s + d), ch = C.live.get(C.key(Math.floor(p[0] / 128), Math.floor(p[2] / 128))); if (!ch || !(ch.group || ch.slot)) first = Math.min(first, d); else if (ch.lod > 0) coarse = Math.min(coarse, d); }
        holes.n++; holes.worst = Math.min(holes.worst, first); if (first < 420) holes.near++; (holes.fine = holes.fine || []).push(coarse); }
    }
    const P = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))] || 0; }, col = k => rows.map(r => r[k]);
    const who = [...new Set(rows.flatMap(r => Object.keys(r.own)))], top = rows.reduce((a, r) => (r.mt > a.mt ? r : a)), trisOf = Object.fromEntries(who.map(k => [k, [P(rows.map(r => r.own[k] || 0), 0.5), top.own[k] || 0]]).sort((a, b) => b[1][1] - a[1][1]));
    return { rows, trisOf, frames: rows.length, chunkMs: M.costs(), bigUploads: [...new Set(M.note)].sort((a, b) => parseInt(b) - parseInt(a)).slice(0, 12), newPrograms: newP, links: col('link').reduce((a, b) => a + b, 0), cpu: Object.fromEntries(Object.entries(per).map(([k, a]) => [k, [P(a, 0.5), P(a, 0.95), P(a, 0.995)].map(x => +x.toFixed(2))])),
      uploadKB: [P(col('buf'), 0.5), P(col('buf'), 0.95), Math.max(...col('buf'))].map(x => Math.round(x / 1024)), biggestKB: Math.round(Math.max(...col('big')) / 1024), texKB: Math.round(col('tex').reduce((a, b) => a + b, 0) / 1024), heapKB: [P(col('heap'), 0.5), P(col('heap'), 0.95)].map(x => Math.round(x / 1024)),
      draws: { median: P(col('md'), 0.5), worst: rows.reduce((a, r) => (r.md > a.md ? r : a)), withShadows: P(col('draws'), 0.5) }, tris: { median: P(col('mt'), 0.5), worst: { s: top.s, mt: top.mt, md: top.md }, withShadows: [P(col('tris'), 0.5), Math.max(...col('tris'))] },
      stream: { framesWithHoleAhead: holes.near, of: holes.n, nearestHole: holes.worst, fineRoadReach: [P(holes.fine, 0), P(holes.fine, 0.05), P(holes.fine, 0.5)] }, queued: P(col('queued'), 0.95), programLookupsAFrame: Object.fromEntries(Object.entries(again).map(([k, x]) => [k, +(x / rows.length).toFixed(2)]).filter(x => x[1] > 0.05).sort((a, b) => b[1] - a[1]).slice(0, 14)) };
  };
}
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'] });
  const ctx = await b.newContext({ viewport: { width: +(E.W || 1280), height: +(E.H || 720) } }), page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => { if (!errs.includes(e.message)) console.log('page error:', e.message); errs.push(e.message); });
  page.on('console', m => { if (m.type() === 'error' && !/favicon|AudioContext|Autoplay|speech|peerjs/i.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await page.addInitScript(`(${harness})(${+(E.HZ || 72)}, ${nums(E.GENK, '2')[0]})`);
  if (E.COMMIT) { const git = (...a) => require('child_process').execFileSync('git', a, { cwd: __dirname, encoding: 'utf8', maxBuffer: 1e8 }), top = git('rev-parse', '--show-toplevel').trim();
    for (const f of git('diff', '--name-only', '--diff-filter=MD', E.COMMIT, '--', path.join(__dirname, '../../src')).split('\n').filter(Boolean)) { const body = git('show', `${E.COMMIT}:${f}`); await ctx.route(new RegExp(f.slice(f.lastIndexOf('src/')).replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ body, contentType: 'text/javascript' })); console.log('from', E.COMMIT, path.join(top, f)); } }
  const pos = nums(E.POS, '420,1300'), t0 = Date.now(), sec = () => Math.round((Date.now() - t0) / 1000);
  await page.goto(`http://localhost:${E.PORT || 8811}/index.html?auto&nocount&nosw&km=4&seed=1977&quality=${E.QUALITY || 'quest'}&at=${pos[0]}&cam=chase&${query}`);
  for (;;) { await sleep(1000); const ph = await page.evaluate(() => { try { return __rally().st.phase; } catch { return ''; } }).catch(() => ''); if (ph === 'run') { await page.evaluate(() => { __M.draw = false; }); break; } if (sec() > 1200) { console.log('TIMEOUT', errs.join('\n')); process.exit(1); } }
  for (let k = 0; k < 200 && await page.evaluate(() => __rally().chunks.stats.queued + (__rally().chunks.veg.warmFrames > 0)) > 0; k++) await sleep(500);
  await page.evaluate(`(${install})()`); console.log(`${name}: started after ${sec()} s`);
  const save = (n, p) => { for (const [k, d] of Object.entries(p)) fs.writeFileSync(path.join(OUT, `${name}-${n}-${k.replace(/[^a-z0-9]+/gi, '_').slice(0, 24)}.jpg`), Buffer.from(d.split(',')[1], 'base64')); };
  const settle = s => page.evaluate(s => __M.goto(s), s);
  for (const s of pos) for (const t of ['pop', 'flicker']) if (tests.includes(t)) {
    await settle(s); const r = await page.evaluate(([t]) => __M[t](), [t]); save(`${t}${s}`, r.pics);
    console.log(`\n${t} at ${s} m (${sec()} s)`); if (t === 'pop') for (const [k, v] of Object.entries(r.out)) console.log(`  ${k.padEnd(44)} ${String(v[0]).padStart(6)} % changed   score ${v[1]}`); else for (const [g, x] of Object.entries(r.out)) console.log(`    ${g.padEnd(18)} ${x}`);
  }
  if (tests.includes('same')) for (const s of pos) for (const n of await page.evaluate(s => __M.same(...s), [s, (E.VIEWS || '').split(',').filter(Boolean)])) {
    const f = m => path.join(OUT, `${m}-same-${s}-${n}.raw`); fs.writeFileSync(f(name), Buffer.from(await page.evaluate(n => __M.b64(__M.pics[n].px), n), 'base64')); save(`same${s}`, { [n]: await page.evaluate(n => __M.jpg(__M.pics[n]), n) });
    if (E.REF) { const r = await page.evaluate(([n, ref]) => __M.versus(n, ref), [n, fs.readFileSync(f(E.REF), 'base64')]); if (r.map) save(`same${s}`, { [n + '_map']: r.map }); console.log(`  ${s} m ${n.padEnd(7)} ${r.share ? r.share.toFixed(3) + ' % of the pixels differ' : 'the same'}, greatest ${r.worst}, mean ${r.mean.toFixed(4)} of 255`); } }
  if (tests.includes('drive')) for (const [vi, v] of nums(E.SPEEDS, '60,100').entries()) { const gk = nums(E.GENK, '2'); await page.evaluate(k => { __M.GENK = k; }, gk[vi] ?? gk[0]);
    const cdp = await ctx.newCDPSession(page); await cdp.send('HeapProfiler.enable'); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await settle(+(E.FROM || 60)); await cdp.send('Profiler.start'); await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMinorGC: true, includeObjectsCollectedByMajorGC: true }); const f0 = await page.evaluate(() => __M.n);
    const r = await page.evaluate(async ([v, a, b]) => __M.drive(v, a, Math.min(b, __rally().st.finish - 60)), [v, +(E.FROM || 60), +(E.TO || 1e9)]), { profile } = await cdp.send('HeapProfiler.stopSampling'), cp = (await cdp.send('Profiler.stop')).profile, n = await page.evaluate(() => __M.n) - f0, by = {}, self = {}, incl = {};
    { const N = new Map(cp.nodes.map(x => [x.id, x.callFrame])), at = new Map(), nk = f => `${f.functionName || '?'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`, nodes = new Map(cp.nodes.map(x => [x.id, x])); cp.samples.forEach((id, i) => at.set(id, (at.get(id) || 0) + cp.timeDeltas[i] / 1000));
      const sum = (x, path) => { const k = nk(x.callFrame), own = !path.has(k); if (own) path.add(k); let t = at.get(x.id) || 0; for (const c of x.children || []) t += sum(nodes.get(c), path); if (own) { path.delete(k); incl[k] = (incl[k] || 0) + t; } return t; }; sum(cp.nodes[0], new Set()); cp.samples.forEach((id, i) => { const c = N.get(id), k = `${c.functionName || '?'} ${c.url.split('/').pop()}:${c.lineNumber + 1}`; self[k] = (self[k] || 0) + cp.timeDeltas[i] / 1000; }); }
    const walk = x => { const k = `${x.callFrame.functionName || '?'} ${x.callFrame.url.split('/').pop()}:${x.callFrame.lineNumber + 1}`; by[k] = (by[k] || 0) + x.selfSize; x.children.forEach(walk); }; walk(profile.head); await cdp.detach();
    console.log(`\ndrive at ${v} m/s, workers ${gk[vi] ?? gk[0]} x slower (${sec()} s)`); const { cpu, rows, ...o } = r; fs.writeFileSync(path.join(OUT, `${name}-drive${vi}.json`), JSON.stringify(rows)); for (const [k, x] of Object.entries(o)) console.log(`  ${k}: ${JSON.stringify(x)}`);
    console.log('  main thread, ms a frame: median, 95 %, 99.5 %'); for (const [k, x] of Object.entries(cpu)) console.log(`    ${k.padEnd(28)} ${x.map(y => String(y).padStart(7)).join('')}`);
    console.log('  time with callees (ours), ms a frame'); for (const [k, x] of Object.entries(incl).filter(([k]) => !/three\.module|\(root|\(idle|\(prog| :\d*$|UtilityScript|:\d+:/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`    ${(x / n).toFixed(3).padStart(7)}  ${k}`);
    console.log('  time by function, ms a frame'); for (const [k, x] of Object.entries(self).filter(([k]) => !/^\((idle|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 26)) console.log(`    ${(x / n).toFixed(3).padStart(7)}  ${k}`);
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]); console.log(`  garbage: ${(top.reduce((a, x) => a + x[1], 0) / n / 1024).toFixed(1)} KB a frame; most from`); for (const [k, x] of top.slice(0, 14)) console.log(`    ${(x / n / 1024).toFixed(2).padStart(7)} KB  ${k}`);
  }
  console.log(`\n${sec()} s; errors: ${errs.length ? [...new Set(errs)].slice(0, 8).join('\n') : 'none'}`); await b.close();
})();
