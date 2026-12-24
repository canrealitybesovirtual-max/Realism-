// The mirrors against the truth: with everything standing still, what each glass shows is compared with a true planar
// reflection (the scene and the car drawn from the eye mirrored at the glass's optical plane), for both eyes of the
// headset, from the seat and with the head 10 cm to the left, to the right and up. Reported: how far the picture in the
// glass is shifted, in degrees as the eye sees it, for the car's own parts and for the world behind; then what the mirror
// passes cost over 24 frames, still and with the head moving, and whether a shader program was compiled on the way or
// while the car drives, the head turns to each glass and the camera changes. Heavy (SwiftShader): 5-10 minutes.
//   node tools/tests/mirror.cjs ["<query>"]
// env: BASE (http://localhost:8080), QUALITY (quest | pc), AT (stage metres, 400), OUT (dir: the pictures side by side, glass above truth)
// The convex glasses are measured flat (their truth has no single mirrored eye); the ray differs by the normal alone.
const SHIFT = 0.3;   // degrees: the aim for the median

// ---- in the page. Glass and truth are both read over the optical plane: a grid of points, seen by the eye through the
// glass, by the mirrored eye directly
async function measure() {
  const THREE = await import('three'), G = window.__rally(), M = G.mirrors, r = G.renderer, V = THREE.Vector3, eye0 = G.car.eye.clone().sub(G.car.model.position), res = [], pics = {};
  const K = M.list.map(m => m.k), dirt = G.car.look.uDirt.value, uK = M.mat.uniforms.uK.value; G.car.look.uDirt.value = 0;
  for (const [i, m] of M.list.entries()) { m.k = 0; uK[i].x = 0; } M.aimed.set(1e9, 0, 0);
  const half = M.rt.texture.type === THREE.HalfFloatType;
  const read = rt => { const n = rt.width * rt.height * 4, px = half ? new Uint16Array(n) : new Uint8Array(n); r.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, px); const f = new Float32Array(n); for (let k = 0; k < n; k++) f[k] = half ? THREE.DataUtils.fromHalfFloat(px[k]) : px[k] / 255; return f; };
  const look = (cam, at, w) => { cam.matrixWorldAutoUpdate = cam.matrixAutoUpdate = false; const to = at.clone().sub(cam.position), d = to.length(), z = to.clone().normalize().negate(), x = new V(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    const t = w / d; cam.near = Math.max(d * 0.6, 0.05); cam.projectionMatrix.makePerspective(-t * cam.near, t * cam.near, t * cam.near, -t * cam.near, cam.near, cam.far); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.matrixWorld.copy(G.car.model.matrixWorld).multiply(new THREE.Matrix4().makeBasis(x, y, z).setPosition(cam.position)); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); return d; };
  const sample = (img, S, cam, p, o) => { const q = p.clone().applyMatrix4(G.car.model.matrixWorld).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix), x = (q.x * .5 + .5) * S - .5, y = (q.y * .5 + .5) * S - .5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    for (let c = 0; c < 4; c++) { const at = (a, b) => img[(Math.min(S - 1, Math.max(0, b)) * S + Math.min(S - 1, Math.max(0, a))) * 4 + c]; o[c] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy; } return o; };
  const eyeCam = new THREE.PerspectiveCamera(10, 1, 0.1, 5), trueCam = new THREE.PerspectiveCamera(10, 1, 0.1, M.cam.far), trueCar = trueCam.clone(); trueCar.far = 8; eyeCam.layers.set(30); M.mesh.layers.enable(30);
  const real = M.findEyes.bind(M);
  for (const [head, off] of [['seat', [0, 0, 0]], ['left', [.1, 0, 0]], ['right', [-.1, 0, 0]], ['up', [0, .1, 0]]]) {
    const at = eye0.clone().add(new V(...off));
    M.findEyes = () => { real(); M.eyes = 2; M.eye[0].copy(at).x += .032; M.eye[1].copy(at).x -= .032; M.mid.copy(at); for (const m of M.list) { m.dist = m.c.distanceTo(at); m.seen = true; } };
    M.frame = 0; M.update(true);
    for (const [e, side] of [[-1, 'right eye'], [1, 'left eye']]) for (const m of M.list) {
      const E = at.clone(); E.x += e * .032; const d = E.distanceTo(m.c), wide = Math.hypot(m.w, m.h) * .6, S = Math.min(1024, Math.ceil(2 * wide / d * 57.3 * 40 / 8) * 8), rt = M.target(S, S), rc = M.target(S, S);
      eyeCam.position.copy(E); look(eyeCam, m.c, wide); eyeCam.near = .05; M.draw(rt, eyeCam); const A = read(rt);
      const E2 = E.clone().addScaledVector(m.N, -2 * (m.N.dot(E) - m.N.dot(m.c)));
      for (const c of [trueCam, trueCar]) { c.position.copy(E2); look(c, m.c, wide); }
      // (the near plane on the optical plane itself: what stands before the glass is not in it)
      for (const c of [trueCam, trueCar]) { const P = new THREE.Plane().setFromNormalAndCoplanarPoint(m.N, m.c.clone().addScaledVector(m.N, .012)).applyMatrix4(G.car.model.matrixWorld).applyMatrix4(c.matrixWorldInverse), pl = new THREE.Vector4(P.normal.x, P.normal.y, P.normal.z, P.constant), E4 = c.projectionMatrix.elements;
        const q = new THREE.Vector4((Math.sign(pl.x) + E4[8]) / E4[0], (Math.sign(pl.y) + E4[9]) / E4[5], -1, (1 + E4[10]) / E4[14]); pl.multiplyScalar(2 / pl.dot(q)); E4[2] = pl.x; E4[6] = pl.y; E4[10] = pl.z + 1; E4[14] = pl.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
      M.world(rt, trueCam); const B = read(rt); M.own(rc, trueCar, m); const C = read(rc); rt.dispose(); rc.dispose();
      const step = d / 57.3 / 40, w = Math.floor(m.w * .94 / step), h = Math.floor(m.h * .9 / step), a = new Float32Array(w * h), b = new Float32Array(w * h), al = new Float32Array(w * h), oa = [0, 0, 0, 0], ob = [0, 0, 0, 0], oc = [0, 0, 0, 0], p = new V();
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h * 2 + 4; const g = cv.getContext('2d'), im = g.createImageData(w, h * 2 + 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { p.copy(m.c).addScaledVector(m.u, -(x - w / 2) * step).addScaledVector(m.v, -(y - h / 2) * step);   // as the eye sees it: the car's left is on the left
        // the point of the plane the eye sees there: A at the glass's own place, on the same line of sight
        sample(A, S, eyeCam, p, oa); const t = m.N.dot(m.c.clone().sub(E)) / m.N.dot(p.clone().sub(E)), P = p.clone().sub(E).multiplyScalar(t).add(E); sample(B, S, trueCam, P, ob); sample(C, S, trueCar, P, oc);
        const k = y * w + x, f = half ? .8 : .904; a[k] = b[k] = 0; al[k] = oc[3];
        for (let c = 0; c < 3; c++) { const v = (oc[c] + ob[c] * (1 - oc[3])) * f, enc = z => half ? Math.sqrt(Math.max(0, z / (1 + z))) : z; a[k] += enc(oa[c]) / 3; b[k] += enc(v) / 3; im.data[k * 4 + c] = enc(oa[c]) * 255; im.data[(k + (h + 4) * w) * 4 + c] = enc(v) * 255; }
        im.data[k * 4 + 3] = im.data[(k + (h + 4) * w) * 4 + 3] = 255; }
      if (e > 0) { g.putImageData(im, 0, 0); pics[`${head}-${m.name}`] = cv.toDataURL('image/png'); }
      // windows of 0.7 degrees: the shift with the best correlation; of equally good ones the smallest (an edge alone does not say how far along itself it moved)
      const n = 28, R = 60, out = { car: [], world: [] };
      const corr = (x0, y0, dx, dy) => { let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, c = 0; for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) { const u = a[(y0 + y) * w + x0 + x], v = b[(y0 + y + dy) * w + x0 + x + dx]; sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v; c++; }
        const va = saa / c - (sa / c) ** 2, vb = sbb / c - (sb / c) ** 2; return va < 2e-5 || vb < 2e-5 ? -1 : (sab / c - sa * sb / c / c) / Math.sqrt(va * vb); };
      for (let y0 = 0; y0 + n <= h; y0 += n / 2) for (let x0 = 0; x0 + n <= w; x0 += n / 2) {
        let lo = 1, hi = 0; for (let y = 0; y < n; y += 3) for (let x = 0; x < n; x += 3) { const v = al[(y0 + y) * w + x0 + x]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
        const kind = hi < .02 || (hi - lo < .1 && hi < .6) ? 'world' : hi - lo > .35 ? 'car' : null; if (!kind) continue;
        let best = -1, bd = 0; const c = []; for (let dy = -Math.min(R, y0); dy <= Math.min(R, h - n - y0); dy += 1) for (let dx = -Math.min(R, x0); dx <= Math.min(R, w - n - x0); dx += 1) { if ((dx | dy) & 1 && Math.hypot(dx, dy) > 10) continue; const v = corr(x0, y0, dx, dy); c.push([v, Math.hypot(dx, dy)]); if (v > best) best = v; }
        if (best < .75) continue; bd = Math.min(...c.filter(q => q[0] > best - .012).map(q => q[1])); out[kind].push(bd / 40); }
      const st = l => { l.sort((x, y) => x - y); return l.length ? { n: l.length, median: +l[l.length >> 1].toFixed(3), p90: +l[Math.floor(l.length * .9)].toFixed(3) } : null; };
      res.push({ head, side, mirror: m.name, car: st(out.car), world: st(out.world) });
    }
  }
  M.findEyes = real; G.car.look.uDirt.value = dirt; for (const [i, m] of M.list.entries()) { m.k = K[i]; uK[i].x = K[i]; } M.aimed.set(1e9, 0, 0); M.frame = 0;
  return { res, pics };
}

// ---- in the page: draws and triangles of the mirror passes over 24 frames; head(i): where the head is in frame i
async function cost(moving) {
  const G = window.__rally(), R = G.renderer, N = 24, per = Array.from({ length: N }, () => [0, 0]), main = [0, 0], own = Object.prototype.hasOwnProperty.call(R, 'render'), draw = R.render, avg = k => per.reduce((a, p) => a + p[k], 0) / N;
  await window.__frames(9);   // (the first frames after measure() draw everything at once)
  let f = 0; R.render = function (s, c) { draw.call(R, s, c); if (s !== G.scene && !/^mirror/.test(c.name)) return; const I = R.info.render, to = c === G.camera ? main : /^mirror/.test(c.name) ? per[f] : null; if (to === main) { main[0] = Math.max(main[0], I.calls); main[1] = Math.max(main[1], I.triangles); } else if (to) { to[0] += I.calls; to[1] += I.triangles; } };
  for (; f < N; f++) { window.__head = moving ? [.12 * Math.sin(f * .5), .04 * Math.sin(f * .9), .05 * Math.cos(f * .4), 0] : null; await window.__frames(1); }
  if (own) R.render = draw; else delete R.render; window.__head = null;
  return { mean: [+avg(0).toFixed(1), Math.round(avg(1))], worst: [Math.max(...per.map(p => p[0])), Math.max(...per.map(p => p[1]))], main };
}

const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { BASE = 'http://localhost:8080', QUALITY = 'quest', AT = 400, OUT } = process.env, query = process.argv[2] || 'biome=forest&weather=clear&tod=afternoon';
let fails = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/favicon|AudioContext|Autoplay|speech|peerjs/i.test(m.text())) errs.push(m.text().slice(0, 300)); });
  // frames on demand: __hold stops the game's loop, __frames(n) runs n more
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); let next = null; window.requestAnimationFrame = cb => window.__hold ? (next = cb, 1) : raf(cb);
    window.__frames = n => new Promise(done => { window.__hold = true; const step = () => { if (!next) return setTimeout(step, 5); if (n-- <= 0) return done(); const cb = next; next = null; raf(t => { cb(t); step(); }); }; step(); }); });
  await page.goto(`${BASE}/index.html?auto&nocount&nosw&km=4&seed=1977&quality=${QUALITY}&at=${AT}&cam=cockpit&${query}`);
  await page.waitForFunction(() => { try { return window.__rally().st.phase === 'run'; } catch { return false; } }, null, { timeout: 1200000, polling: 1000 });
  await page.evaluate(async () => {
    const G = window.__rally(), read = G.input.read.bind(G.input), upd = G.view.update.bind(G.view);
    G.input.read = (...a) => Object.assign(read(...a), window.__go ? { throttle: .6, brake: 0, steer: 0, handbrake: 0 } : { throttle: 0, brake: 0, steer: 0, handbrake: 1 });
    G.view.update = (...a) => { upd(...a); const h = window.__head; if (h) { G.camera.translateX(h[0]); G.camera.translateY(h[1]); G.camera.translateZ(h[2]); G.camera.rotateY(h[3]); } };
    G.renderer.setSize(192, 108, false); await window.__frames(6); for (let k = 0; k < 60 && G.chunks.stats.queued > 0; k++) await window.__frames(2);
  });
  // (not the shadow maps' programs: the car seen from outside brings one of its own, with or without mirrors)
  const programs = () => page.evaluate(() => window.__rally().renderer.info.programs.filter(p => !p.cacheKey.startsWith('depth')).map(p => p.name + ' ' + p.id)), P0 = await programs();
  const { res, pics } = await page.evaluate(measure);
  for (const t of res) { const f = s => s ? `${s.median} (90 %: ${s.p90}, ${s.n} places)` : 'nothing to measure'; check([t.car, t.world].every(s => !s || s.n < 8 || s.median <= SHIFT), `${t.head}, ${t.side}, ${t.mirror}: shift in degrees: car ${f(t.car)}; world ${f(t.world)}`); }
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); for (const [n, d] of Object.entries(pics)) fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(d.split(',')[1], 'base64')); }
  for (const moving of [false, true]) { const c = await page.evaluate(cost, moving); console.log(`info  head ${moving ? 'moving' : 'still'}: mirrors ${c.mean[0]} draws, ${c.mean[1]} triangles a frame; the dearest frame ${c.worst.join(' draws, ')} triangles; main pass ${c.main.join(' draws, ')} triangles`); }
  const fresh = async what => { const now = await programs(), add = now.filter(p => !P0.includes(p)); check(!add.length, `no program compiled: ${what} (${now.length}) ${add.join(', ')}`); };
  await fresh('truth, head moving');
  await page.evaluate(async () => { for (const y of [.55, 0, -.35, -.95, -2, 2]) { window.__head = [0, 0, 0, y]; await window.__frames(7); } window.__head = null; }); await fresh('head turning to each glass and back');
  for (let k = 0; k < 4; k++) { await page.keyboard.press('KeyC'); await page.evaluate(() => window.__frames(10)); } await fresh('every camera');
  await page.evaluate(async () => { window.__go = true; await window.__frames(90); }); await fresh('driving');
  check(!errs.length, 'no errors ' + [...new Set(errs)].slice(0, 5).join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
