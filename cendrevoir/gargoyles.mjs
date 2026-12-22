// Cendrevoir: gargoyles on Saint-Val. On a Gothic church the gutters behind the parapets drain through carved stone
// spouts thrown out from the buttresses, so the water falls clear of the walls: a long trough-backed beast, the
// channel cut along its spine, leaning out of the stone with its forelegs clawing the buttress and its jaws open where
// the water leaves. One on every aisle buttress (under the pinnacle), on the choir buttresses, and one out of each
// corner of the tower gallery 40 m up. Same sandstone as the church (M.sandstone, the church's UVs), the channel green
// with algae, the undersides darker. When it rains, water spouts from every mouth in an arc to the ground and splashes;
// as the town dries after a shower it slows to a drip. Drawn outside the town mesh's triangle budget.
import { CHURCH as C, churchDims } from './plan.mjs';

export function makeGargoyles(THREE, scene, M, uvOf, TILE, groundAt) {
  const D = churchDims(C), { T, nb, bay, XNe, Za, cw2, AV, apseA, towerTop } = D, ah = C.aisle.h, ch = C.choir.h, bd = C.buttress.d;
  const th2 = T / 2;
  // ---------------------------------------------------------------- the beast, in its own frame: x out of the wall, y up, z across
  const tris = [];                                         // [a, b, c, col]
  const tri = (a, b, c, col, inside) => {                  // wound to face away from `inside`
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = [(a[0] + b[0] + c[0]) / 3 - inside[0], (a[1] + b[1] + c[1]) / 3 - inside[1], (a[2] + b[2] + c[2]) / 3 - inside[2]];
    tris.push(n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [a, c, b, col] : [a, b, c, col]);
  };
  const STONE = [1.12, 1.07, 1.0], DARK = [0.22, 0.19, 0.17], ALGAE = [0.52, 0.56, 0.42];
  const sq = (c, e = 0.55) => Math.sign(c) * Math.pow(Math.abs(c), e);
  // a carved oval-ish ring (superellipse: square-shouldered stone)
  const oval = (x, w, h, yc, K = 12, zc = 0) => Array.from({ length: K }, (_, k) => { const t = k / K * 6.2832; return [x, yc + h / 2 * sq(Math.sin(t)), zc + w / 2 * sq(Math.cos(t))]; });
  // loft rings (same point count) with caps; colour by a function of the face (normal y, position)
  function loft(rings, colOf, capA = true, capB = true) {
    const K = rings[0].length;
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1], cen = [(A[0][0] + B[0][0]) / 2, 0, 0];
      cen[1] = (A.reduce((s, p) => s + p[1], 0) + B.reduce((s, p) => s + p[1], 0)) / (2 * K); cen[2] = (A.reduce((s, p) => s + p[2], 0) + B.reduce((s, p) => s + p[2], 0)) / (2 * K);
      for (let k = 0; k < K; k++) { const a = A[k], b = A[(k + 1) % K], c = B[(k + 1) % K], d = B[k]; const col = colOf(a, b, c, i, k); tri(a, b, c, col, cen); tri(a, c, d, col, cen); }
    }
    const cap = (R, out) => { const c = R.reduce((s, p) => [s[0] + p[0] / K, s[1] + p[1] / K, s[2] + p[2] / K], [0, 0, 0]), ins = [c[0] - out, c[1], c[2]]; for (let k = 0; k < K; k++) tri(c, R[k], R[(k + 1) % K], STONE, ins); };
    if (capA) cap(rings[0], -1); if (capB) cap(rings[rings.length - 1], 1);
  }
  const shade = (a, b, c) => {                               // undersides darker (no rain wash, grime), a touch of moss on top
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ny = u[2] * v[0] - u[0] * v[2], l = Math.hypot(u[1] * v[2] - u[2] * v[1], ny, u[0] * v[1] - u[1] * v[0]) || 1, y = ny / l;
    const k = y < -0.3 ? 0.62 : y < 0.2 ? 0.86 : 1;
    return [STONE[0] * k, STONE[1] * k, STONE[2] * k];
  };
  // the body: a trough, a U section with the water channel along the top, tapering out to the neck
  {
    const secs = [[-0.12, 0.36, 0.4], [0.1, 0.36, 0.4], [0.32, 0.34, 0.38], [0.5, 0.31, 0.34], [0.66, 0.27, 0.3]];
    const rings = secs.map(([x, w, h]) => {
      const top = h / 2, cw = 0.15 * (w / 0.36), cd = 0.11, pts = [];
      pts.push([x, top, -w / 2]);
      for (let k = 1; k <= 4; k++) { const t = k / 5 * Math.PI; pts.push([x, top - h * 0.5 - h * 0.5 * Math.sin(t) * 0.95, -w / 2 * Math.cos(t) * (k === 4 ? 1 : 1)]); }
      pts.push([x, top, w / 2], [x, top, cw / 2], [x, top - cd, cw / 2], [x, top - cd, -cw / 2], [x, top, -cw / 2]);
      return pts;
    });
    loft(rings, (a, b, c, i, k) => k >= 6 && k <= 8 ? ALGAE : shade(a, b, c), false, false);
    // close the inner end (it is in the wall anyway) and leave the outer end to the neck
  }
  // the head: neck, a heavy skull with a brow, an upper jaw and a dropped lower jaw, the mouth dark inside
  loft([oval(0.6, 0.27, 0.27, -0.01), oval(0.78, 0.3, 0.3, 0.02), oval(0.92, 0.29, 0.27, 0.03), oval(1.0, 0.24, 0.2, 0.05)], shade);
  loft([oval(0.96, 0.2, 0.13, 0.07, 10), oval(1.1, 0.18, 0.1, 0.06, 10), oval(1.2, 0.13, 0.08, 0.045, 10)], shade);       // upper jaw, the snout
  loft([oval(0.94, 0.18, 0.08, -0.08, 10), oval(1.06, 0.15, 0.07, -0.12, 10), oval(1.15, 0.11, 0.06, -0.16, 10)], shade);  // lower jaw, open
  { // the mouth's gullet between the jaws, dark (the water comes out here)
    const a = [1.0, 0.03, -0.07], b = [1.0, 0.03, 0.07], c = [1.0, -0.07, 0.065], d = [1.0, -0.07, -0.065], e = [1.14, 0.02, 0], f = [1.1, -0.12, 0];
    tri(a, b, e, DARK, [0.9, 0, 0]); tri(d, c, f, DARK, [0.9, 0, 0]); tri(a, d, f, DARK, [0.9, 0, 0.2]); tri(a, f, e, DARK, [0.9, 0, 0.2]); tri(b, c, f, DARK, [0.9, 0, -0.2]); tri(b, f, e, DARK, [0.9, 0, -0.2]);
  }
  for (const s of [-1, 1]) {
    // teeth: two fangs down from the upper jaw, one up from the lower
    const fang = (x, y, z, len) => { const base = [[x - 0.012, y, z - 0.012], [x + 0.012, y, z - 0.012], [x + 0.012, y, z + 0.012], [x - 0.012, y, z + 0.012]], tip = [x, y + len, z]; for (let k = 0; k < 4; k++) tri(base[k], base[(k + 1) % 4], tip, [0.97, 0.94, 0.88], [x, y - len, z]); };
    fang(1.12, 0.02, s * 0.055, -0.05); fang(1.08, -0.1, s * 0.05, 0.04);
    // eye sockets under a heavy brow, the eye a dark knot
    loft([oval(0.9, 0.06, 0.05, 0.1, 8, s * 0.12), oval(0.96, 0.05, 0.04, 0.1, 8, s * 0.125)], () => DARK);
    loft([oval(0.86, 0.09, 0.05, 0.155, 8, s * 0.1), oval(0.97, 0.08, 0.04, 0.15, 8, s * 0.1)], shade);   // the brow
    // horns swept back from the skull, curling down at the tips
    const hr = [[0.86, 0.13, 0.1, 0.05], [0.78, 0.22, 0.14, 0.04], [0.66, 0.27, 0.17, 0.03], [0.56, 0.24, 0.19, 0.018], [0.5, 0.17, 0.19, 0.008]];
    loft(hr.map(([x, y, z, r]) => oval(x, r * 2, r * 2, y, 8, s * z)), shade, false, true);
    // pointed ears behind the horns
    { const e0 = [0.74, 0.12, s * 0.13], e1 = [0.7, 0.12, s * 0.17], e2 = [0.66, 0.26, s * 0.2], e3 = [0.72, 0.1, s * 0.15]; tri(e0, e1, e2, STONE, [0.7, 0.1, 0]); tri(e1, e3, e2, STONE, [0.7, 0.18, s * 0.3]); }
    // a forelimb from the shoulder down to the buttress, the claws spread on the stone
    const lg = [[0.5, -0.12, 0.16, 0.06], [0.42, -0.3, 0.19, 0.05], [0.24, -0.4, 0.2, 0.045], [0.04, -0.44, 0.2, 0.04], [-0.06, -0.45, 0.2, 0.036]];   // into the buttress
    loft(lg.map(([x, y, z, r]) => oval(x, r * 2, r * 2.1, y, 8, s * z)), shade);
    for (let f = -1; f <= 1; f++) { const z = s * (0.2 + f * 0.04), b0 = [0.02, -0.43, z - 0.014], b1 = [0.02, -0.43, z + 0.014], b2 = [0.02, -0.48, z], tip = [-0.015, -0.53 - Math.abs(f) * 0.025, z + f * 0.012]; tri(b0, b1, tip, STONE, [0.1, -0.44, z]); tri(b1, b2, tip, STONE, [0.1, -0.44, z]); tri(b2, b0, tip, STONE, [0.1, -0.44, z]); }
    // folded wings against the flanks: two scalloped plates
    for (let w = 0; w < 2; w++) {
      const x0 = 0.12 + w * 0.17, p0 = [x0, 0.12, s * 0.185], p1 = [x0 + 0.26, 0.1, s * 0.175], p2 = [x0 + 0.2, -0.06, s * 0.19], p3 = [x0 + 0.04, -0.12, s * 0.195];
      tri(p0, p1, p2, shade([0, 0, 0], [0, 0, 1], [1, 0, 0]), [x0 + 0.1, 0, 0]); tri(p0, p2, p3, shade([0, 0, 0], [0, 0, 1], [1, 0, 0]), [x0 + 0.1, 0, 0]);
    }
    // scales along the spine edge: small ridges on the trough's rims
    for (let k = 0; k < 4; k++) { const x = 0.06 + k * 0.15, z = s * (0.16 - k * 0.012), y = 0.2 - k * 0.012; tri([x, y, z - s * 0.03], [x + 0.08, y, z - s * 0.03], [x + 0.03, y + 0.05, z], STONE, [x + 0.04, y - 0.05, 0]); }
  }
  // the gargoyle's mouth (where the water leaves), in its frame
  const MOUTH = [1.16, -0.04, 0];
  // ---------------------------------------------------------------- where they go (church local -> world)
  const W = (X, Y, Z) => [C.x0 + X, Y, C.zc + Z], spots = [];          // { p: root (world), d: outward unit (x, z), s: scale, pitch }
  for (const sd of [-1, 1]) for (let i = 0; i <= nb; i++) spots.push({ p: W(T + i * bay, ah + 0.35, sd * (Za + bd * 0.6)), d: [0, sd], s: 1, pitch: 0.12 });
  for (const sd of [-1, 1]) for (let i = 1; i < C.choir.bays; i++) spots.push({ p: W(XNe + i * bay, ch - 1.75, sd * (cw2 + 1.5)), d: [0, sd], s: 1.05, pitch: 0.12 });
  for (let k = 0; k < 4; k++) { const a = apseA[k], dx = Math.cos(a), dz = Math.sin(a); spots.push({ p: W(AV[k][0] + dx * 1.5, ch - 1.75, AV[k][1] + dz * 1.5), d: [dx, dz], s: 1.05, pitch: 0.12 }); }
  for (const [cx, cz] of [[0, -th2], [0, th2], [T, -th2], [T, th2]]) {   // tower gallery corners, diagonal out
    const dx = cx === 0 ? -1 : 1, dz = cz < 0 ? -1 : 1, l = Math.SQRT2;
    spots.push({ p: W(cx + dx * 0.24, towerTop - 0.25, cz + dz * 0.24), d: [dx / l, dz / l], s: 1.35, pitch: 0.2 });
  }
  // ---------------------------------------------------------------- one merged mesh (UVs kept inside one block of the ashlar texture: stone grain, no joints across the carving)
  const pos = [], nor = [], col = [], uv = [], m = new THREE.Matrix4(), e = new THREE.Euler(), v = new THREE.Vector3(), mouths = [];
  for (const g of spots) {
    const yaw = Math.atan2(-g.d[1], g.d[0]);
    e.set(0, yaw, g.pitch, 'YZX'); m.makeRotationFromEuler(e).scale(new THREE.Vector3(g.s, g.s, g.s)).setPosition(...g.p);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (const [a, b, c, cc] of tris) {
      const P = [a, b, c].map(q => v.set(...q).applyMatrix4(m).toArray());
      const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], w = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      const n = new THREE.Vector3(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]).normalize();
      for (const q of P) { pos.push(...q); nor.push(n.x, n.y, n.z); col.push(...cc); const [s, t] = uvOf(q, n.x, n.y, n.z); uv.push(s / (TILE.sandstone || 4) * 0.07 + 0.3, t / (TILE.sandstone || 4) * 0.07 + 0.14); }
    }
    void nm;
    const mo = v.set(...MOUTH).applyMatrix4(m).toArray(), out = [g.d[0], g.d[1]];
    mouths.push({ p: mo, d: out, g: groundAt ? groundAt(mo[0] + out[0] * 2.2, mo[2] + out[1] * 2.2) : 0 });
  }
  // where each arc really ends: the stone or tiles it meets first (the tower's east corners throw over the aisle roofs), for
  // four strengths of the flow (LV, m/s out of the mouth), as heights: aLand
  const LV = [1.4, 1.9, 2.4, 2.9];
  { const near = mouths.map(() => []), A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), ray = new THREE.Ray(), hit = new THREE.Vector3(), box = new THREE.Box3();
    scene.updateMatrixWorld(); scene.traverse(q => { if (!q.isMesh || !q.userData.town || (q.material !== M.sandstone && q.material !== M.glaze && q.material !== M.roof && q.material !== M.stone)) return;
      const ga = q.geometry; ga.boundingBox ?? ga.computeBoundingBox(); box.copy(ga.boundingBox).applyMatrix4(q.matrixWorld); const pa = ga.attributes.position, ix = ga.index, n = ix ? ix.count : pa.count;
      const mine = mouths.map((mo, i) => i).filter(i => { const mo = mouths[i]; return box.min.x < mo.p[0] + 8 && box.max.x > mo.p[0] - 8 && box.min.z < mo.p[2] + 8 && box.max.z > mo.p[2] - 8; }); if (!mine.length) return;
      for (let t = 0; t < n; t += 3) { const v3 = [A, B, Cc].map((w, k) => w.fromBufferAttribute(pa, ix ? ix.getX(t + k) : t + k).applyMatrix4(q.matrixWorld)), x0 = Math.min(A.x, B.x, Cc.x), x1 = Math.max(A.x, B.x, Cc.x), z0 = Math.min(A.z, B.z, Cc.z), z1 = Math.max(A.z, B.z, Cc.z);
        for (const i of mine) { const mo = mouths[i], ex = mo.p[0] + mo.d[0] * 8, ez = mo.p[2] + mo.d[1] * 8; if (x1 < Math.min(mo.p[0], ex) - 0.1 || x0 > Math.max(mo.p[0], ex) + 0.1 || z1 < Math.min(mo.p[2], ez) - 0.1 || z0 > Math.max(mo.p[2], ez) + 0.1 || Math.min(A.y, B.y, Cc.y) > mo.p[1]) continue; near[i].push(v3.map(w => w.clone())); } } });
    mouths.forEach((mo, i) => { mo.land = LV.map(v0 => { for (let t = 0.06; ; t += 0.06) { const at = s => [mo.p[0] + mo.d[0] * v0 * s, mo.p[1] - 4.905 * s * s, mo.p[2] + mo.d[1] * v0 * s], a = at(t), b = at(t + 0.06); if (a[1] < mo.g) return mo.g;
      ray.origin.set(...a); ray.direction.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const l = ray.direction.length(); ray.direction.multiplyScalar(1 / l); let y = -1e9;
      for (const [p, q, r] of near[i]) if (ray.intersectTriangle(p, q, r, false, hit) && hit.distanceTo(ray.origin) <= l) y = Math.max(y, hit.y); if (y > mo.g + 0.05) return y; } }); }); }
  const LAND = `attribute vec4 aLand; float landY(float v0) { return v0 < 1.65 ? aLand.x : v0 < 2.15 ? aLand.y : v0 < 2.65 ? aLand.z : aLand.w; }`;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, M.sandstone); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
  // ---------------------------------------------------------------- the water: drops in an arc from each mouth (GPU), splashes where they land
  const N = 40, dp = [], dd = [], dl = [], di = [];
  mouths.forEach((mo, j) => { for (let i = 0; i < N; i++) { dp.push(...mo.p); dd.push(mo.d[0], mo.d[1], mo.p[1] - mo.g); dl.push(...mo.land); di.push(j * 7.31 + i * 0.6180339 % 1, i / N); } });
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); wg.setAttribute('aDir', new THREE.Float32BufferAttribute(dd, 3)); wg.setAttribute('aLand', new THREE.Float32BufferAttribute(dl, 4)); wg.setAttribute('aSeed', new THREE.Float32BufferAttribute(di, 2));
  const U = { uTime: { value: 0 }, uFlow: { value: 0 }, uHalfH: { value: 450 }, uLight: { value: 1 } };
  const wmat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aDir; attribute vec2 aSeed; ${LAND} uniform float uTime, uFlow, uHalfH; varying float vA, vS;
      void main() {
        float spread = (fract(aSeed.x * 29.3 + aSeed.y * 3.1) - 0.5), v0 = 1.5 + 0.9 * uFlow + spread * 0.5;                // out of the mouth
        float h = position.y - landY(v0), T = sqrt(2.0 * h / 9.81), rate = 1.7 + fract(aSeed.x * 3.7) * 0.6;
        float t = fract(uTime * rate / T * 0.5 + aSeed.y) * (T + 0.25);               // the last 0.25 s: the splash
        float on = step(fract(aSeed.x * 13.1 + aSeed.y * 7.7), uFlow);                    // fewer drops as the flow drops to a drip
        vec3 p = position; vS = 0.0;
        if (t < T) {
          p.x += aDir.x * v0 * t + aDir.y * spread * 0.06 * t; p.z += aDir.y * v0 * t - aDir.x * spread * 0.06 * t; p.y -= 4.905 * t * t;
          vA = 0.75;
        } else {                                                                          // a splash ring rising and falling where it lands
          float s = (t - T) / 0.25, a = fract(aSeed.x * 51.0 + aSeed.y * 9.0) * 6.2832, r = 0.15 + 0.35 * s;
          p.x += aDir.x * v0 * T + cos(a) * r; p.z += aDir.y * v0 * T + sin(a) * r; p.y = position.y - h + 0.02 + 0.6 * s * (1.0 - s);
          vA = 0.6 * (1.0 - s); vS = 1.0;
        }
        vA *= on;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = on * clamp(uHalfH * 0.028 / -mv.z, 1.0, 3.5) * (vS > 0.5 ? 0.7 : 1.0);
      }`,
    fragmentShader: `uniform float uLight; varying float vA, vS;
      void main() { if (vA < 0.01) discard; vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;
        gl_FragColor = vec4(vec3(0.72, 0.77, 0.8) * uLight, vA); }`,
  });
  const water = new THREE.Points(wg, wmat); water.frustumCulled = false; water.visible = false; scene.add(water);
  // the stream itself: a camera-facing ribbon along the same arc, thick at the mouth, breaking up as it falls
  const SEG = 28, sp = [], sa = [], sb = [], sl = [], idx = [];
  mouths.forEach((mo, j) => {
    const base = sp.length / 3;
    for (let k = 0; k <= SEG; k++) for (const side of [-1, 1]) { sp.push(...mo.p); sa.push(mo.d[0], mo.d[1], mo.p[1] - mo.g); sb.push(k / SEG, side, j * 0.37); sl.push(...mo.land); }
    for (let k = 0; k < SEG; k++) { const a = base + k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aDir', new THREE.Float32BufferAttribute(sa, 3)); sg.setAttribute('aS', new THREE.Float32BufferAttribute(sb, 3)); sg.setAttribute('aLand', new THREE.Float32BufferAttribute(sl, 4)); sg.setIndex(idx);
  const smat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aDir; attribute vec3 aS; ${LAND} uniform float uFlow; varying float vT, vU, vSeed;
      void main() {
        float v0 = 1.5 + 0.9 * uFlow, h = position.y - landY(v0), T = sqrt(2.0 * h / 9.81), t = aS.x * T;
        vec3 p = position + vec3(aDir.x * v0 * t, -4.905 * t * t, aDir.y * v0 * t);
        vec3 tg = vec3(aDir.x * v0, -9.81 * t, aDir.y * v0);
        vec4 pv = modelViewMatrix * vec4(p, 1.0); vec3 tv = normalize((modelViewMatrix * vec4(tg, 0.0)).xyz);
        vec2 sd = normalize(vec2(-tv.y, tv.x) + 1e-5);
        float w = mix(0.06, 0.028, aS.x) * (0.4 + 0.6 * uFlow);
        pv.xy += sd * w * aS.y;
        gl_Position = projectionMatrix * pv; vT = aS.x; vU = aS.y; vSeed = aS.z;
      }`,
    fragmentShader: `uniform float uTime, uFlow, uLight; varying float vT, vU, vSeed;
      float hsh(float x) { return fract(sin(x * 127.1) * 43758.5); }
      float n1(float x) { float i = floor(x), f = fract(x); return mix(hsh(i), hsh(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        float along = vT * 22.0 - uTime * 9.0 + vSeed * 40.0;
        float pulse = n1(along) * 0.6 + n1(along * 2.7 + vU * 1.3) * 0.4;      // ropes and beads running down the stream
        float brk = smoothstep(0.15, 0.9, vT) * 0.75;                           // it breaks into drops as it falls
        float a = smoothstep(brk, brk + 0.25, pulse) * (1.0 - abs(vU) * 0.55) * smoothstep(0.0, 0.03, vT) * (1.0 - smoothstep(0.92, 1.0, vT));
        a *= 0.78 * smoothstep(0.25, 0.6, uFlow);
        if (a < 0.02) discard;
        vec3 c = vec3(0.66, 0.72, 0.76) + vec3(0.25) * (1.0 - abs(vU));            // a bright core where the light catches it
        gl_FragColor = vec4(c * uLight, a);
      }`,
  });
  const stream = new THREE.Mesh(sg, smat); stream.frustumCulled = false; stream.visible = false; stream.renderOrder = 2; scene.add(stream);
  let flow = 0;
  function update(dt, rain, wet, light = 1, halfH = 450) {
    const want = rain > 0 ? Math.min(1.35, 0.3 + 1.6 * rain) : Math.min(0.35, wet * 0.6);   // rain: how hard (a drizzle only dribbles off the lips; steady rain throws an arc)
                   // after a shower the gutters run on, slowing to a drip
    flow += (want - flow) * Math.min(1, dt / (rain ? 6 : 40));
    U.uFlow.value = flow; U.uTime.value += dt; U.uLight.value = light; U.uHalfH.value = halfH; water.visible = flow > 0.01; stream.visible = flow > 0.25;
  }
  return { mesh, water, stream, mouths, spots, update, U, get flow() { return flow; }, tris: tris.length * spots.length };
}
