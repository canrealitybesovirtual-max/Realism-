// Cendrevoir: the mirrors indoors (the cafe and the brasserie over their banquettes, the barber's and the shops' wall
// mirrors, the gilt ones over the chimneypieces). No second render: per pixel the reflected ray is traced through the
// room itself, a box with its real wall, panelling, floor and ceiling colours, its lamps, its shopfront (the street's
// light outside, by the hour) and the larger furniture as plain solids. So a mirror moves as you walk past and shows
// the room it hangs in. Material i_mirror; mirrorOf() is pure (interior.mjs), makeMirrors() patches the room's clones.
const FLOORS = { i_floor: ['#a59a88', 0.2], i_mosaic: ['#c4beb0', 0], i_damier: ['#8f8c86', 0.33], i_boards: ['#6e4e32', 0], i_terra: ['#8a4a32', 0.15], i_flags: ['#837d70', 0.6] };
const NB = 18, NL = 8;
export function mirrorOf(I, F, R, C, lamps, open, y0) {
  const fl = FLOORS[I.floor ?? 'i_floor'] ?? FLOORS.i_floor, ft = I.floorTint ?? [1, 1, 1], B = [];
  const add = (s, d, hw, hd, ya, yb, c) => { if (B.length < NB) B.push([s - hw, ya, d - hd, s + hw, yb, d + hd, ...c]); };
  if (I.counter) { const k = I.counter; add((k.s[0] + k.s[1]) / 2, k.d, (k.s[1] - k.s[0]) / 2, k.deep / 2, 0, k.h, C('#6a4428')); }
  if (I.backbar) add((I.counter.s[0] + I.counter.s[1]) / 2, I.backbar.d, (I.counter.s[1] - I.counter.s[0]) / 2, 0.12, 1.4, 2.4, C('#3a2a1c'));
  for (const t of I.tables ?? []) add(t.s, t.d, 0.34, 0.34, t.cloth ? 0.5 : 0.71, 0.75, C(t.cloth ? '#ece8de' : '#d8d4c8'));
  const LOW = { rug: 0, frame: 0, station: 0, mantel: 0, partition: 0, extinguisher: 0, radiator: 0, mannequin: 0 };
  for (const f of [...(I.fit ?? [])].filter(f => f.w && f.dp && !(f.k in LOW)).sort((a, b) => b.w * b.h - a.w * a.h)) {
    const side = f.face === '+s' || f.face === '-s', hw = (side ? f.dp : f.w) / 2, hd = (side ? f.w : f.dp) / 2, table = f.k === 'dining' || f.k === 'wtable' || f.k === 'ctable';
    add(f.s, f.d, hw, hd, table ? (f.laid ? 0.45 : 0.68) : 0, f.h ?? 0.8, C(f.col ?? (f.laid ? '#ece8de' : f.k === 'rail' ? '#4a4a5a' : f.k === 'gondola' ? '#b0a890' : '#7a5636')));
  }
  const o = open.reduce((a, w) => [Math.min(a[0], w.s0), Math.min(a[1], w.y0), Math.max(a[2], w.s1), Math.max(a[3], w.y1)], [1e3, 1e3, -1e3, -1e3]);
  const dado = I.dado === 'none' ? C(I.wallCol ?? '#e9dcc0') : I.dado === 'tile' ? C(I.tileCol ?? '#f2ecdc') : C('#7a5030').map((v, i) => v * (I.panel ? I.panel[i] : 1));
  return { o: [F.o[0], y0, F.o[1]], r: F.r, n: F.n, lo: [R.sA, 0, R.dF], hi: [R.sB, R.yc, R.dB], wall: C(I.wallCol ?? '#e9dcc0'), ceil: C(I.ceilCol ?? '#e2d4b6'), dado, wn: I.dado === 'none' ? 0 : I.wainscot ?? 1.05,
    floor: C(fl[0]).map((v, i) => v * ft[i]), chk: fl[1], beam: I.beams ? I.beams.step ?? 0.8 : 0, win: o, lampK: I.lampK ?? 0.55, lamps: lamps.slice(0, NL), B };
}
export function makeMirrors(THREE, SHOPLIT, interiors, sky) {
  const byId = Object.fromEntries(interiors.filter(i => i.mirror).map(i => [i.id, i.mirror])); let n = 0;
  const PARS = `
    varying vec3 vMW; uniform vec3 mO, mR, mN, mLo, mHi, mWall, mCeil, mDado, mFloor, mSky, mL[${NL}], mA[${NB}], mZ[${NB}], mC[${NB}]; uniform vec4 mWin, mP; uniform int mNB, mNL;
    vec3 mirrorSee(vec3 p, vec3 r) {
      vec3 ir = 1.0 / (r + vec3(equal(r, vec3(0.0))) * 1e-5), tf = max((mLo - p) * ir, (mHi - p) * ir); float t = min(tf.x, min(tf.y, tf.z));
      vec3 q = p + r * t, c, nn; float dayL = clamp(dot(mSky, vec3(0.3, 0.55, 0.15)) * 1.4, 0.02, 1.0); bool outd = false;
      if (tf.y <= t + 1e-4) { nn = vec3(0.0, -sign(r.y), 0.0);
        if (r.y > 0.0) { c = mCeil; if (mP.z > 0.0 && abs(fract(q.z / mP.z) - 0.5) > 0.39) c = vec3(0.045, 0.03, 0.02); }
        else { c = mFloor; if (mP.y > 0.0) { vec2 k = floor(q.xz / mP.y); c *= mod(k.x + k.y, 2.0) < 0.5 ? 1.35 : 0.62; } } }
      else { nn = tf.x <= tf.z ? vec3(-sign(r.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(r.z)); c = q.y < mP.x ? mDado * (abs(fract((q.x + q.z) * 2.0) - 0.5) > 0.46 ? 0.7 : 1.0) : mWall; if (abs(q.y - mP.x) < 0.03 || q.y < 0.1) c = vec3(0.05, 0.035, 0.025);
        if (nn.z > 0.5 && q.x > mWin.x && q.x < mWin.z && q.y > mWin.y && q.y < mWin.w) { outd = true;   // the shopfront: stallriser and mullions dark against the street, the houses opposite, a strip of sky
          float m = abs(fract((q.x - mWin.x) / 0.92) - 0.5); vec3 h = q + r * 14.0; vec2 k = vec2(fract(h.x / 2.6), fract(h.y / 3.0));
          c = h.y < 0.0 ? vec3(0.2, 0.19, 0.18) : h.y < 9.0 ? (k.x > 0.36 && k.x < 0.66 && k.y > 0.3 && k.y < 0.8 ? vec3(0.07, 0.08, 0.09) : vec3(0.34, 0.27, 0.2)) : vec3(0.75, 0.8, 0.85);
          c *= dayL; if (m > 0.465 || q.y < mWin.y + 0.55) c = vec3(0.02, 0.03, 0.028); } }
      for (int i = 0; i < ${NB}; i++) { if (i >= mNB) break; vec3 a = (mA[i] - p) * ir, b = (mZ[i] - p) * ir, n0 = min(a, b), f0 = max(a, b); float tn = max(n0.x, max(n0.y, n0.z)), tx = min(f0.x, min(f0.y, f0.z));
        if (tn > 0.25 && tn < tx && tn < t) { t = tn; q = p + r * t; outd = false; c = mC[i]; nn = n0.x >= tn ? vec3(-sign(r.x), 0.0, 0.0) : n0.y >= tn ? vec3(0.0, -sign(r.y), 0.0) : vec3(0.0, 0.0, -sign(r.z)); } }
      if (!outd) { vec3 L = vec3(0.2, 0.185, 0.16) + vec3(0.8, 0.86, 0.95) * dayL * exp(-(q.z - mLo.z) / 2.2) * (nn.z > 0.5 ? 0.25 : 1.0);
        for (int i = 0; i < ${NL}; i++) { if (i >= mNL) break; vec3 v = mL[i] - q; float l2 = dot(v, v); L += vec3(1.0, 0.8, 0.56) * mP.w * max(dot(v, nn), 0.0) / sqrt(l2) / max(l2, 0.25); } c *= L; }
      for (int i = 0; i < ${NL}; i++) { if (i >= mNL) break; vec3 v = mL[i] - p; float al = dot(v, r); if (al > 0.0 && al < t && length(v - r * al) < 0.15) c = vec3(1.5, 1.3, 1.0); }
      return c; }`;
  const V = a => new THREE.Vector3(...a), fill = (a, k) => Array.from({ length: k }, (_, i) => a[i] ? V(a[i]) : new THREE.Vector3());
  for (const e of SHOPLIT) { const D = e.mat === 'i_mirror' && byId[e.id]; if (!D) continue; n++;
    const U = { mO: { value: V(D.o) }, mR: { value: new THREE.Vector3(D.r[0], 0, D.r[1]) }, mN: { value: new THREE.Vector3(-D.n[0], 0, -D.n[1]) }, mLo: { value: V(D.lo) }, mHi: { value: V(D.hi) }, mWall: { value: V(D.wall) }, mCeil: { value: V(D.ceil) }, mDado: { value: V(D.dado) }, mFloor: { value: V(D.floor) }, mSky: sky,
      mL: { value: fill(D.lamps, NL) }, mNL: { value: D.lamps.length }, mA: { value: fill(D.B.map(b => b.slice(0, 3)), NB) }, mZ: { value: fill(D.B.map(b => b.slice(3, 6)), NB) }, mC: { value: fill(D.B.map(b => b.slice(6, 9)), NB) }, mNB: { value: D.B.length },
      mWin: { value: new THREE.Vector4(...D.win) }, mP: { value: new THREE.Vector4(D.wn, D.chk, D.beam, D.lampK) } };
    e.m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMW;').replace('#include <project_vertex>', '#include <project_vertex>\nvMW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <opaque_fragment>', `{
        vec3 w = vMW - cameraPosition, g = normalize(cross(dFdx(vMW), dFdy(vMW))); vec3 rw = reflect(normalize(w), g), po = vMW - mO;   // the glass is flat: either face's normal reflects alike
        vec3 p = clamp(vec3(dot(po, mR), po.y, dot(po, mN)), mLo + 0.004, mHi - 0.004), r = vec3(dot(rw, mR), rw.y, dot(rw, mN));
        outgoingLight = mirrorSee(p, r) * vec3(0.8, 0.8, 0.75) * vColor.rgb * diffuse + vec3(0.006); }   // old silvering: a little dim, a little warm
        #include <opaque_fragment>`); };
    e.m.customProgramCacheKey = () => 'mirror1'; e.m.needsUpdate = true; }
  return { n };
}
