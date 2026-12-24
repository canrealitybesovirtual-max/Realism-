// Cendrevoir: using what you buy. The bag (B, BAG on a phone, X in the headset) is a panel with every thing you own, the
// shop it came from and its price, and its model turning beside the list: eat or drink it, hold it, put it down, look
// closer (or read it). What you hold is at the lower right (at the right controller in the headset; no hands): a click
// takes a bite or a sip, G shows where it would stand (table, bench, wall, floor, sill, shelf) and a click or E puts it
// there, C looks closer, Q puts it back in the bag. Things put down stay (saved) and are picked up with E. Flowers go into
// a vase or jug you own, bread and cheese onto a bread board. Napkins, cores and wrappings go in the litter bins,
// empty bottles and jars in the bell bank on Place du Marche; empties left in a cafe are cleared once you are gone,
// rubbish left in the street is swept up in the night. Models: goods.mjs / goodskit.mjs, print: goodsart.mjs, where a
// thing can stand: surfaces.mjs. No sounds, no hands.
import { specOf, buildItem, title, shopName, lies, finished, isRubbish, isGlass, restName, BOARD } from './goods.mjs';
import { VASE_RIM } from './goodskit.mjs';
import { makeArt, read, FOOT } from './goodsart.mjs';
import { makeSurfaces } from './surfaces.mjs';

const MAXPUT = 80, MAXBAG = 160, REACH = 2.15;
export function makeItems(THREE, o) {
  const { scene, camera, renderer, P, T, SHOP, PL, XR, say } = o, xrOn = () => renderer.xr.isPresenting, euro = SHOP.euro, bag = () => SHOP.S.bag;
  const S = { mode: null, sel: 0, act: 0, held: null, placing: false, yaw: 0, put: [], uid: 1, page: 0, sheet: null, look: null, day: 0 };   // mode: null | 'bag' | 'look' | 'read'
  const ART = makeArt(THREE, () => { stock.clear(); parts = new WeakMap(); for (const G of groups.values()) { G.dirty = true; G.now = true; } for (const h of [hand, fly, ghost, view]) h.key = ''; dirtyHeld = true; });
  // ------------------------------------------------ materials: the town's light outside; indoors (rooms are unlit) a soft
  // light from above as bright as the room itself; glass thickens toward its edge
  // (aL: 0 is the glass itself, more is the drink in it: its own colour, as dense as aL; uFloor keeps the ghost readable in the dark)
  const patch = (m, u, glass) => { m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    if (glass) s.vertexShader = 'attribute float aL; varying float vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = aL;');
    s.fragmentShader = 'uniform float uIn, uFloor; uniform vec3 uRoom;\n' + (glass ? 'varying float vL;\n' : '') + s.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 wn = inverseTransformDirection(normal, viewMatrix); float sh = 0.4 + 0.2 * wn.y + 0.42 * max(dot(wn, vec3(0.42, 0.78, 0.46)), 0.0);
      ${glass ? `{ float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0), lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)), clear = smoothstep(0.15, 0.6, lum), lit = max(max(outgoingLight.r, outgoingLight.g) / max(max(diffuseColor.r, diffuseColor.g), 0.02), 0.0); vec3 amb = mix(vec3(lit), uRoom * 0.8, uIn);
        if (vL > 0.01) { outgoingLight = diffuseColor.rgb * amb * (0.78 + 0.26 * (1.0 - fr)); diffuseColor.a = opacity * mix(vL, min(1.0, vL + 0.18), fr); }
        else { outgoingLight = mix(diffuseColor.rgb * mix(1.0, sh, uIn), vec3(0.6, 0.66, 0.66), clear) * amb + vec3(0.1) * pow(fr, 3.0) * amb; diffuseColor.a = opacity * mix(mix(0.72, 0.9, fr), mix(0.035, 0.5, fr), clear); } }` : 'outgoingLight = mix(outgoingLight, diffuseColor.rgb * sh * uRoom * vec3(1.05, 1.0, 0.92), uIn);'}
      outgoingLight = max(outgoingLight, diffuseColor.rgb * uFloor);
      #include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'goods' + (glass ? 'g' : 's') + '2'; m.userData.u = u; return m; };
  const pair = (inn = 0, room = 1, extra = {}) => { const u = { uIn: { value: inn }, uFloor: { value: 0 }, uRoom: { value: new THREE.Color(room, room, room) } }; return { u, s: patch(new THREE.MeshLambertMaterial({ map: ART.tex, vertexColors: true, side: THREE.DoubleSide, ...extra }), u, false), g: patch(new THREE.MeshLambertMaterial({ map: ART.tex, vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, ...extra }), u, true) }; };
  const outM = pair(), heldM = pair(), viewM = pair(1, 1, { transparent: true, fog: false }), ghostM = pair(0, 1, { transparent: true }); viewM.s.depthWrite = ghostM.s.depthWrite = true; ghostM.u.uFloor.value = 0.07; for (const m of [heldM.s, heldM.g, viewM.s, viewM.g]) m.defines = { SN_OFF: 1 };      // no snow on what is in your hand or turns on a panel
  const F32 = a => a instanceof Float32Array ? a : new Float32Array(a), U32 = a => a instanceof Uint32Array ? a : new Uint32Array(a), typed = B => ({ p: F32(B.p), n: F32(B.n), u: F32(B.u), c: F32(B.c), i: U32(B.i), ...(B.l ? { l: F32(B.l) } : {}) });
  const geo = B => { const g = new THREE.BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(F32(a), k)); at('position', B.p, 3); at('normal', B.n, 3); at('uv', B.u, 2); at('color', B.c, 3); if (B.l) at('aL', B.l, 1); g.setIndex(new THREE.BufferAttribute(U32(B.i), 1)); return g; };
  // the models made last are kept (they take a few ms each): the one in your hand, its ghost, its flight and where it stands are the same one.
  // mode: '' standing, 'l' lying on its side, 'v' bare stems in a vase
  const stock = new Map(), nameKey = (it, mode) => (it.k ?? '') + it.n + '|' + (it.from ?? '') + '|' + (it.b ?? 0) + '|' + (it.i ?? 7) % 97 + '|' + mode;
  function made(it, mode = '') { const k = nameKey(it, mode); let B = stock.get(k); if (B) { stock.delete(k); stock.set(k, B); return B; } B = buildItem(THREE, ART, it, { vase: mode === 'v', lie: mode === 'l' }); B = { s: typed(B.s), g: typed(B.g), box: B.box, tip: B.tip && new THREE.Matrix4().makeRotationZ(-B.tip[1]).multiply(new THREE.Matrix4().makeRotationY(B.tip[0])).setPosition(0, B.tip[2], 0).invert() }; stock.set(k, B); if (stock.size > 32) stock.delete(stock.keys().next().value); return B; }
  const modeOf = w => w.fl ? '' : w.in ? 'v' : w.it && lies(w.it) ? 'l' : '';
  const near = (m, k = 0.03) => { m.onBeforeRender = r => { if (!r.xr.isPresenting) r.getContext().depthRange(0, k); }; m.onAfterRender = r => { if (!r.xr.isPresenting) r.getContext().depthRange(0, 1); }; return m; };   // what you hold never sinks into a wall you stand against
  // a model in your hand, on the panel or as a ghost: two meshes in a group, rebuilt when its item changes
  function holder(M, order = 0, front = true) { const g = new THREE.Group(), inner = new THREE.Group(), s = new THREE.Mesh(new THREE.BufferGeometry(), M.s), q = new THREE.Mesh(new THREE.BufferGeometry(), M.g); g.add(inner); inner.add(s, q); for (const m of [s, q]) { m.frustumCulled = false; if (front) near(m); m.receiveShadow = M === heldM; m.userData.goods = 1; } s.renderOrder = order; q.renderOrder = order + 1; g.visible = false; g.userData.goods = 1;
    return { g, inner, s, q, box: null, key: '', set(it, mode = '') { const k = nameKey(it, mode); if (k === this.key) return; this.key = k; const B = made(it, mode); s.geometry.dispose(); q.geometry.dispose(); s.geometry = geo(B.s); q.geometry = geo(B.g); q.visible = B.g.p.length > 0; const b = this.box = B.box; this.size = Math.max(b[3] - b[0], b[4], b[5] - b[2]); inner.position.set(-(b[0] + b[3]) / 2, -(b[1] + b[4]) / 2, -(b[2] + b[5]) / 2); } }; }
  const hand = holder(heldM), fly = holder(heldM, 0, false), ghost = holder(ghostM, 5, false), view = holder(viewM, 1001); camera.add(hand.g, view.g); scene.add(fly.g, ghost.g);
  const back = near(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x343a36, transparent: true, opacity: 0.93, fog: false, depthTest: false, depthWrite: false }))); back.renderOrder = 1000; back.visible = false; back.userData.goods = 1; camera.add(back);
  // where it would stand: a thin line round its foot, gold, or red where it cannot
  const ringM = new THREE.MeshBasicMaterial({ color: 0xe8c45a, transparent: true, opacity: 0.85, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), ring = new THREE.Mesh(new THREE.BufferGeometry(), ringM); { const N = 28, ix = []; for (let i = 0; i < N; i++) { const j = (i + 1) % N; ix.push(i, N + i, N + j, i, N + j, j); } ring.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); ring.geometry.setIndex(ix); ring.frustumCulled = false; ring.renderOrder = 4; ring.visible = false; ring.userData.goods = 1; ring.userData.N = N; scene.add(ring); }
  function drawRing(b) { const p = ring.geometry.attributes.position, N = ring.userData.N, hx = (b[3] - b[0]) / 2, hz = (b[5] - b[2]) / 2, cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2; for (const [k, e] of [[0, 0.008], [1, 0.02]]) for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, q = Math.pow(Math.pow(Math.abs(Math.sin(a)), 4) + Math.pow(Math.abs(Math.cos(a)), 4), -0.25); p.setXYZ(k * N + i, cx + Math.sin(a) * q * (hx + e), 0.002, cz + Math.cos(a) * q * (hz + e)); } p.needsUpdate = true; }
  let dirtyHeld = false; const pv = { t: 0, yaw: 0, pitch: 0.35, zoom: 1 };

  // ------------------------------------------------ things put down: merged per room (or 20 m of street), two draws each and
  // a soft contact shadow
  const groups = new Map(), roomOf = (x, y, z) => o.upAt?.(x, y, z) ?? T.interiors.find(I => x > I.rect[0] && x < I.rect[2] && z > I.rect[1] && z < I.rect[3] && Math.abs(y - (I.floor ?? 0)) < 3) ?? null;
  const LIT = new Map(o.SHOPLIT.map(l => [l.id, l])), shadeM = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false, toneMapped: false, vertexColors: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true });
  const boxes = new WeakMap(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler(), _v = new THREE.Vector3();
  const poseOf = (w, m) => m.compose(_p.fromArray(w.at), _q.setFromEuler(_e.set(w.rx ?? 0, w.yaw ?? 0, w.rz ?? 0, 'YXZ')), _s);
  const keyOf = w => { const I = roomOf(...w.at); return I ? I.up || I.cellar ? I.chunk : 'in:' + I.id : 'o:' + Math.floor(w.at[0] / 20) + ',' + Math.floor(w.at[2] / 20); };
  function groupOf(w) { const k = keyOf(w); let G = groups.get(k); if (!G) { const I = roomOf(...w.at), M = I ? pair(I.church ? 1 : 1, 1) : outM; G = { k, I, M, L: [], dirty: true, lit: I ? LIT.get(String(I.chunk ?? 'in:' + I.id).replace(/^in:/, '')) : null, s: null, g: null, d: null, c: new THREE.Vector3() }; for (const q of ['s', 'g', 'd']) { const m = G[q] = new THREE.Mesh(new THREE.BufferGeometry(), q === 'd' ? shadeM : M[q]); m.matrixAutoUpdate = false; m.userData.goods = 1; if (q !== 'd') m.receiveShadow = !I; scene.add(m); } G.d.renderOrder = -0.2; groups.set(k, G); } return G; }
  const drop = (G, w) => { const i = G.L.indexOf(w); if (i >= 0) G.L.splice(i, 1); G.dirty = true; };
  // one thing's own share of its group, in world coordinates, kept: taking one away or adding one only joins the shares again
  let parts = new WeakMap(); const SH12 = [...Array(12)].map((_, i) => { const a = i / 12 * Math.PI * 2, q = Math.pow(Math.pow(Math.abs(Math.sin(a)), 5) + Math.pow(Math.abs(Math.cos(a)), 5), -0.2); return [Math.sin(a) * q, Math.cos(a) * q]; });
  // the shadow under a thing lying as it fell: under its lowest side, as wide as it is seen from above
  function flatShade(x, e, D) { let y = 1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < 8; i++) { const a = x[i & 1 ? 3 : 0], b = x[i & 2 ? 4 : 1], c = x[i & 4 ? 5 : 2], X = e[0] * a + e[4] * b + e[8] * c + e[12], Z = e[2] * a + e[6] * b + e[10] * c + e[14]; y = Math.min(y, e[1] * a + e[5] * b + e[9] * c + e[13]); x0 = Math.min(x0, X); x1 = Math.max(x1, X); z0 = Math.min(z0, Z); z1 = Math.max(z1, Z); }
    const hx = (x1 - x0) / 2 * 0.86, hz = (z1 - z0) / 2 * 0.86, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ex = Math.min(0.04, 0.01 + 0.12 * Math.min(hx, hz)), dot = (X, Z, v) => { D.p.push(X, y + 0.0022, Z); D.n.push(0, 1, 0); D.u.push(0, 0); D.c.push(v, v, v); }; for (const [q, v] of [[0.6, 0.5], [1, 1]]) for (const [sx, sz] of SH12) dot(cx + sx * (hx + ex) * q, cz + sz * (hz + ex) * q, v); dot(cx, cz, 0.5); for (let i = 0; i < 12; i++) { const j = (i + 1) % 12; D.i.push(24, i, j, i, 12 + i, 12 + j, i, 12 + j, j); } }
  function share(w) {
    const b = made(w.it, modeOf(w)); boxes.set(w, b.box); poseOf(w, _m); const e = _m.elements, put = X => { const p = new Float32Array(X.p.length), n = new Float32Array(X.p.length); for (let i = 0; i < p.length; i += 3) { const x = X.p[i], y = X.p[i + 1], z = X.p[i + 2], a = X.n[i], c = X.n[i + 1], d = X.n[i + 2]; p[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; n[i] = e[0] * a + e[4] * c + e[8] * d; n[i + 1] = e[1] * a + e[5] * c + e[9] * d; n[i + 2] = e[2] * a + e[6] * c + e[10] * d; } return { ...X, p, n }; };
    const D = { p: [], n: [], u: [], c: [], i: [] }; if (w.fl) { if (!/^~shards/.test(w.it.k ?? '')) flatShade(b.box, e, D); } else if (!w.in) { const x = b.box, hx = (x[3] - x[0]) / 2, hz = (x[5] - x[2]) / 2, ex = Math.min(0.05, 0.012 + 0.12 * Math.min(hx, hz)), cx = (x[0] + x[3]) / 2, cz = (x[2] + x[5]) / 2, K = w.on ? 0.72 : 0.42, dot = (X, Z, v) => { D.p.push(e[0] * X + e[8] * Z + e[12], e[13] + 0.0016, e[2] * X + e[10] * Z + e[14]); D.n.push(0, 1, 0); D.u.push(0, 0); D.c.push(v, v, v); };      // the contact shadow: dark under it, gone a finger's width out
      for (const [q, v] of [[0.72, K], [1, 1]]) for (const [sx, sz] of SH12) dot(cx + sx * (hx + ex) * q, cz + sz * (hz + ex) * q, v); dot(cx, cz, K); for (let i = 0; i < 12; i++) { const j = (i + 1) % 12; D.i.push(24, i, j, i, 12 + i, 12 + j, i, 12 + j, j); } }
    const S1 = { s: put(b.s), g: put(b.g), d: typed(D) }; parts.set(w, S1); return S1;
  }
  let until = 0;                                            // how long this frame may still go on making things (update sets it): one at least, the rest next frame
  function rebuild(G) {
    for (const w of G.L) if (!parts.has(w)) { if (!G.now && performance.now() > until) return; share(w); if (until === Infinity) until = performance.now() + 2.5; }
    G.dirty = G.now = false;
    for (const q of ['s', 'g', 'd']) { let nv = 0, ni = 0; for (const w of G.L) { const X = parts.get(w)[q]; nv += X.p.length / 3; ni += X.i.length; } const A = { p: new Float32Array(nv * 3), n: new Float32Array(nv * 3), u: new Float32Array(nv * 2), c: new Float32Array(nv * 3), i: new Uint32Array(ni), ...(q === 'g' ? { l: new Float32Array(nv) } : {}) }; let v = 0, k = 0;
      for (const w of G.L) { const X = parts.get(w)[q]; A.p.set(X.p, v * 3); A.n.set(X.n, v * 3); A.u.set(X.u, v * 2); A.c.set(X.c, v * 3); if (A.l) A.l.set(X.l, v); for (let i = 0; i < X.i.length; i++) A.i[k++] = v + X.i[i]; v += X.p.length / 3; }
      G[q].geometry.dispose(); G[q].geometry = geo(A); if (nv) G[q].geometry.computeBoundingSphere(); G[q].userData.n = nv; }
  }
  const boxOf = w => { let b = boxes.get(w); if (!b) { b = made(w.it, modeOf(w)).box; boxes.set(w, b); } return b; };

  // ------------------------------------------------ where a thing may stand
  const SURF = makeSurfaces(THREE, scene, { more: o.upMesh, block: [o.M.glazing].filter(Boolean), wet: [o.M.water, o.M.farmWater].filter(Boolean), leaves: () => o.LEAVES, moving: o.moving, skip: q => q === camera || q === o.rig || q.userData.goods || o.skip.has(q) });
  const rect2 = (ax, az, ahx, ahz, ay, bx, bz, bhx, bhz, by) => { for (const [yaw, sx] of [[ay, 0], [by, 1]]) for (const k of [0, Math.PI / 2]) { const c = Math.cos(yaw + k), s = -Math.sin(yaw + k), pr = (hx, hz, y) => Math.abs(c * Math.cos(y) - s * Math.sin(y)) * hx + Math.abs(c * Math.sin(y) + s * Math.cos(y)) * hz, d = Math.abs((bx - ax) * c + (bz - az) * s); if (d > pr(ahx, ahz, ay) + pr(bhx, bhz, by)) return false; } return true; };
  const _cw = [0, 0];
  const centre = w => { const b = boxOf(w), cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2, c = Math.cos(w.yaw ?? 0), s = Math.sin(w.yaw ?? 0); _cw[0] = w.at[0] + cx * c + cz * s; _cw[1] = w.at[2] - cx * s + cz * c; return _cw; };
  // clear of the other things you put down, of door swings and of the counters' till spots
  function free(x, y, z, hx, hz, h, yaw) {
    for (const w of S.put) { if (Math.abs(w.at[0] - x) > 1 || Math.abs(w.at[2] - z) > 1) continue; const b = boxOf(w); if (w.at[1] > y + h || w.at[1] + b[4] < y - 0.001) continue; const [cx, cz] = centre(w); if (rect2(x, z, hx, hz, yaw, cx, cz, (b[3] - b[0]) / 2, (b[5] - b[2]) / 2, w.yaw ?? 0)) return false; }
    for (const D of o.LEAVES) { if (Math.abs(y - D.y) > 1.95) continue; if (Math.hypot(x - D.L.hinge[0], z - D.L.hinge[2]) < D.w + Math.max(hx, hz) + 0.04 && !((x - D.L.hinge[0]) * D.L.inward[0] + (z - D.L.hinge[2]) * D.L.inward[1] < -0.06 - Math.min(hx, hz))) { free.door = true; return false; } }
    return true;
  }
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _hq = new THREE.Quaternion();
  const right = () => XR.ctrl.find(c => c.userData.hand === 'right');
  function pointer() { const c = xrOn() ? right() : null, m = c ?? camera; m.updateWorldMatrix(true, false); _o.setFromMatrixPosition(m.matrixWorld); _d.set(0, 0, -1).applyQuaternion(_hq.setFromRotationMatrix(m.matrixWorld)).normalize(); }
  // the headset's controller can be pushed through a shut door or a wall: then it points at nothing
  const through = () => { if (!xrOn()) return false; camera.getWorldPosition(_v); SURF.scan(PL.pos); return !SURF.sees(_v.x, _v.y, _v.z, _o.x, _o.y, _o.z, 0.02); };
  // the thing on a surface the ray meets first (nothing solid in between); what is not made yet is not there to see
  function aimed(reach = REACH, need = null, passing = false) {
    pointer(); let best = null, bt = reach; for (const w of S.put) { if (need && !need(w)) continue; if (Math.hypot(w.at[0] - _o.x, w.at[1] - _o.y, w.at[2] - _o.z) > reach + 0.4) continue; const b = boxes.get(w); if (!b) continue; const pad = Math.max(0.012, 0.045 - 0.25 * Math.min(b[3] - b[0], b[5] - b[2], 0.18)); poseOf(w, _m).invert(); const a = _v.copy(_o).applyMatrix4(_m), ax = a.x, ay = a.y, az = a.z, d = _v.copy(_d).transformDirection(_m); let t0 = 0, t1 = bt; const O = [ax, ay, az], D = [d.x, d.y, d.z]; let ok = true; for (let i = 0; i < 3; i++) { const lo = b[i] - pad, hi = b[i + 3] + pad; if (Math.abs(D[i]) < 1e-6) { if (O[i] < lo || O[i] > hi) { ok = false; break; } continue; } let p = (lo - O[i]) / D[i], q = (hi - O[i]) / D[i]; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) { ok = false; break; } } if (ok && t0 < bt) { bt = t0; best = w; } }
    if (best) { if (passing && !SURF.fresh(PL.pos)) return null; if (through()) return null; SURF.scan(PL.pos); const x = _o.x, y = _o.y, z = _o.z, h = SURF.ray(x, y, z, _d.x, _d.y, _d.z, bt); if (h && h.t < bt - 0.06) return null; } return best;
  }
  const kids = w => S.put.filter(q => q.in === w.it.i || q.on === w.it.i);

  // ------------------------------------------------ holding
  const FLATS = new Set(['sheet', 'papers', 'book', 'mapfold', 'slip', 'coin', 'strap', 'battery']), WIDE = new Set(['poisson', 'canne', 'dish', 'pizza', 'galette', 'tart', 'wedge', 'scones', 'fishy', 'macarons', 'crepe', 'ham', 'cheese', 'roundcheese', 'parcel', 'croissant', 'painchoc', 'bretzel', 'eclair', 'watchbox', 'marbles', 'key', 'specs', 'wreath', 'sausage', 'brush', 'folded', 'board', 'ulock']);
  function pose(sp, h, q) { if (FLATS.has(sp.f)) return q.setFromEuler(_e.set(1.02, -0.16, 0.05, 'YXZ')); if (sp.f === 'loaf') return q.setFromEuler(_e.set(0.2, -0.45, 1.02, 'YXZ')); if (sp.f === 'roll') return q.setFromEuler(_e.set(0.2, -0.4, 1.1, 'YXZ')); if (WIDE.has(sp.f)) return q.setFromEuler(_e.set(0.62, -0.35, 0, 'YXZ')); return q.setFromEuler(_e.set(0.2, -0.42, 0.06, 'YXZ')); }
  const hold = (it, quiet) => { S.held = it; S.placing = false; dirtyHeld = true; eat.t = 0; if (it && !quiet) say(hint(it)); drawHint(); };
  const useWord = sp => sp.use === 'eat' ? 'eat' : sp.use === 'drink' ? 'drink' : sp.use === 'read' ? 'read' : null;
  const hint = it => title(it) + ' in hand';                 // what you can do with it stands in the corner (drawHint)
  function stow() { if (!S.held) return; const t = title(S.held); hold(null); say(t + ' back in the bag'); }
  const left = it => { const sp = specOf(it); return sp.n && (sp.use === 'eat' || sp.use === 'drink') ? finished(it) ? 'empty' : `${sp.n - (it.b ?? 0)} of ${sp.n} ${sp.use === 'eat' ? sp.f === 'jar' ? 'spoonfuls' : 'bites' : 'sips'} left` : ''; };

  // ------------------------------------------------ eating and drinking: to the mouth, a bite, crumbs, back
  const eat = { t: 0, done: false }, CR = [], crumbM = new THREE.MeshLambertMaterial({ color: 0xffffff }), crumbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.003, 0.0035), crumbM, 40); crumbs.frustumCulled = false; crumbs.count = 0; crumbs.userData.goods = 1; crumbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(crumbs); const _col = new THREE.Color();
  const CRUMBY = new Set(['loaf', 'boule', 'croissant', 'painchoc', 'bretzel', 'bundt', 'tart', 'wedge', 'scones', 'eclair', 'macarons', 'cone', 'pizza', 'popcorn', 'crepe']);
  function bite() {
    const it = S.held; if (!it || S.mode || eat.t > 0) return false; const sp = specOf(it); if (sp.use === 'read') { openLook(it); return true; }
    if (sp.use !== 'eat' && sp.use !== 'drink') { say(sp.snap === 'flower' ? 'Put it in a vase (G)' : isRubbish(it) ? 'Rubbish: E at a litter bin' : title(it) + ' · G: put it down'); return true; }
    if (finished(it)) { say(isGlass(it) ? 'Empty: the bell bank on Place du Marché takes glass' : 'Empty: put it down (G)'); return true; } eat.t = 0.62; eat.done = false; return true;
  }
  function gone() {                                          // half way through the movement: the bite is out
    const it = S.held; if (!it) return; const sp = specOf(it); it.b = (it.b ?? 0) + 1; if (sp.use === 'eat' && CRUMBY.has(sp.f)) spill(sp);
    if (it.b >= sp.n && sp.left !== 'self') {
      const B = bag(), i = B.indexOf(it); if (!sp.left) { if (i >= 0) B.splice(i, 1); hold(null, true); say('All gone'); return; }
      const w = { n: it.n, from: it.from, p: 0, i: it.i, d: it.d, k: '~' + sp.left }; if (i >= 0) B[i] = w; S.held = w; dirtyHeld = true; say(specOf(w).crock ? 'Finished · put the plate down (G)' : `Finished · ${restName(sp.left).toLowerCase()}: E at a litter bin`); drawHint(); return;
    }
    dirtyHeld = true; if (it.b >= sp.n) say(sp.rec === 'glass' ? 'Empty · the bell bank on Place du Marché takes glass' : sp.r ? 'Empty · E at a litter bin' : 'Empty · put it down (G)'); drawHint();
  }
  function spill(sp) { hand.g.updateWorldMatrix(true, false); const c = sp.f === 'wedge' ? '#c9a06a' : sp.f === 'popcorn' ? '#f0e3c0' : '#d9ac62'; for (let i = 0; i < 9; i++) { if (CR.length > 38) CR.shift(); _v.set((Math.random() - 0.5) * 0.05, 0, (Math.random() - 0.5) * 0.04).applyMatrix4(hand.g.matrixWorld); CR.push({ x: _v.x, y: _v.y, z: _v.z, vx: (Math.random() - 0.5) * 0.35, vy: Math.random() * 0.35, vz: (Math.random() - 0.5) * 0.35, s: 0.5 + Math.random() * 1.1, a: Math.random() * 6, f: floorY(), t: 0, c }); } }
  const floorY = () => PL.pos.y + 0.002;

  // ------------------------------------------------ putting down and picking up
  const PLACE = { mode: '', ok: false, at: [0, 0, 0], yaw: 0, why: '', snap: null, rx: 0, rz: 0 }; let placeT = 0;
  const faceYaw = () => { pointer(); return Math.atan2(-_d.x, -_d.z); };
  function togglePlacing() { if (!S.held || S.mode) return; S.placing = !S.placing; S.yaw = 0; placeT = 0; if (S.placing) { SURF.scan(PL.pos, true); say(lies(S.held) ? 'Look where it should lie' : 'Look where it should stand'); } drawHint(); }
  const nStems = w => S.put.filter(q => q.in === w.it.i).length;
  function findPlace() {
    const it = S.held, sp = specOf(it), b = made(it, PLACE.mode = lies(it) ? 'l' : '').box; PLACE.snap = PLACE.toss = null; PLACE.in = false; PLACE.rx = PLACE.rz = 0;
    pointer(); if (through()) { PLACE.ok = false; PLACE.at = null; PLACE.why = 'Something is in the way'; return; }
    if (sp.snap) {                                             // a vase for flowers, a board for bread and cheese
      const want = w => { const q = specOf(w.it); return sp.snap === 'flower' ? !!q.vase && !(q.use === 'drink' && !finished(w.it)) : !!q.board; }, near = () => { let q = null, qd = 0.32; const h = SURF.scan(PL.pos) ?? SURF.ray(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z, REACH); if (!h) return null; const x = _o.x + _d.x * h.t, y = _o.y + _d.y * h.t, z = _o.z + _d.z * h.t; for (const v of S.put) if (want(v) && Math.abs(v.at[1] - y) < 0.3) { const d = Math.hypot(v.at[0] - x, v.at[2] - z); if (d < qd && SURF.sees(_o.x, _o.y, _o.z, v.at[0], v.at[1] + boxOf(v)[4] / 2, v.at[2], 0.08)) { qd = d; q = v; } } return q; }, w = aimed(REACH, want) ?? near();
      if (w) { const q = specOf(w.it), n = nStems(w), cy = Math.cos(w.yaw ?? 0), sy = Math.sin(w.yaw ?? 0);
        if (sp.snap === 'flower') { const big = sp.f === 'bouquet', has = S.put.filter(x => x.in === w.it.i), full = big ? n > 0 : n >= 7 || has.some(x => specOf(x.it).f === 'bouquet'); PLACE.why = full ? 'The vase is full' : ''; PLACE.ok = !full; PLACE.snap = { in: w.it.i }; PLACE.mode = 'v'; const a = n * 2.4 + 0.5, k = big ? 0 : 0.13 + 0.05 * (n % 3); PLACE.at = [w.at[0] + Math.sin(a) * 0.008 * (n ? 1 : 0), w.at[1] + 0.03, w.at[2] + Math.cos(a) * 0.008 * (n ? 1 : 0)]; PLACE.rx = Math.cos(a) * k * (n ? 1 : 0.4); PLACE.rz = -Math.sin(a) * k * (n ? 1 : 0.4); PLACE.yaw = 0; return; }
        const taken = S.put.some(x => x.on === w.it.i); PLACE.ok = !taken; PLACE.why = taken ? 'There is something on the board' : ''; PLACE.snap = { on: w.it.i }; PLACE.yaw = w.yaw ?? 0; const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2; PLACE.at = [w.at[0] - cx * cy - cz * sy, w.at[1] + boxOf(w)[4] + 0.0004, w.at[2] + cx * sy - cz * cy]; return; } }
    SURF.lay.soft = S.held?.n === 'FOIN'; let yaw = faceYaw() + S.yaw; const hx = (b[3] - b[0]) / 2, hz = (b[5] - b[2]) / 2, aimAt = q => SURF.aim(PL.pos, _o.x, _o.y, _o.z, _d.x, _d.y, _d.z, REACH, hx, hz, b[4], q, free); let r = aimAt(yaw);
    if (!r.ok && r.why === 'No room for it there' && Math.max(hx, hz) > 1.6 * Math.min(hx, hz)) { r = aimAt(yaw + Math.PI / 2); if (r.ok) yaw += Math.PI / 2; else r = aimAt(yaw); }   // a loaf across a narrow door step
    const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2, c = Math.cos(yaw), s = Math.sin(yaw);
    PLACE.ok = r.ok; PLACE.why = r.why; PLACE.yaw = yaw; if (r.show) PLACE.at = [r.x - cx * c - cz * s, r.y + 0.0004, r.z + cx * s - cz * c]; else PLACE.at = null;
    if (!r.ok && o.canal) { const w = o.canal(_o, _d, SURF.ray(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z, 3.2)); if (w) { const no = o.refuses(it); PLACE.ok = !no; PLACE.why = no; PLACE.toss = no ? null : { x: w.x, y: w.y, z: w.z }; PLACE.at = [w.x - cx * c - cz * s, w.y - b[4] * 0.4, w.z + cx * s - cz * c]; } }       // the canal: it can be thrown in (afloat.mjs)
    if (!r.ok && !PLACE.toss && r.why === 'Not in the water') { const w = o.trough?.(_o, _d, it, hx, hz); if (w) { const c2 = Math.cos(w.yaw), s2 = Math.sin(w.yaw); PLACE.yaw = w.yaw; PLACE.at = [w.x - cx * c2 - cz * s2, w.y - b[4] * 0.4, w.z + cx * s2 - cz * c2]; PLACE.ok = !S.put.some(q => Math.hypot(q.at[0] - PLACE.at[0], q.at[2] - PLACE.at[2]) < 0.3 && Math.abs(q.at[1] - w.y) < 0.3); PLACE.why = PLACE.ok ? '' : 'There is food there already'; PLACE.in = PLACE.ok; } }      // food for the farm's animals floats in their trough
  }
  function putDown() {
    const it = S.held; if (!it || !S.placing) return false; findPlace(); if (!PLACE.ok) { say(PLACE.why || 'Not there'); return true; }
    if (PLACE.toss) { const B = bag(), i = B.indexOf(it); if (i >= 0) B.splice(i, 1); o.toss(it, hand.g, PLACE.toss); S.placing = false; hold(null, true); say(title(it) + ' in the canal'); return true; }
    if (S.put.length >= MAXPUT) { say(`You have left ${MAXPUT} things about the town: pick some up first`); return true; }
    const w = { it, at: PLACE.at.map(v => +v.toFixed(4)), yaw: +PLACE.yaw.toFixed(3), ...(PLACE.rx || PLACE.rz ? { rx: +PLACE.rx.toFixed(3), rz: +PLACE.rz.toFixed(3) } : {}), ...(PLACE.snap ?? {}), t: o.now() };
    const B = bag(), i = B.indexOf(it); if (i >= 0) B.splice(i, 1); S.put.push(w); launch(it, hand.g, w, () => { const G = groupOf(w); G.L.push(w); G.dirty = true; });
    S.placing = false; hold(null, true); say(title(it) + (w.in ? ' in the vase' : w.on ? ' on the board' : PLACE.in ? ' in the trough' : ' put down') + (o.touch || xrOn() ? '' : ' · E: pick it up')); return true;
  }
  function pickUp(w) {
    const k = kids(w); if (k.length) w = k[k.length - 1]; const i = S.put.indexOf(w); if (i < 0) return; S.put.splice(i, 1); delete w.it.tb; const G = groups.get(keyOf(w)); if (G) drop(G, w); bag().push(w.it); const prev = S.held; hold(w.it, true); hideHand = 0.24; launch(w.it, w, null, () => { }); say((prev ? title(prev) + ' in the bag · ' : '') + hint(w.it));
  }
  // at a cafe table (tableservice.mjs): a thing comes up for a sip or a bite and goes back to its place; what stands on
  // its own once it has landed; one taken away
  const stood = w => { const G = groupOf(w); G.L.push(w); G.dirty = true; }, lift = w => { const i = S.put.indexOf(w); if (i < 0) return; S.put.splice(i, 1); const G = groups.get(keyOf(w)); if (G) drop(G, w); };
  const take = w => { lift(w); bag().push(w.it); S.quiet = true; hold(w.it, true); hideHand = 0.24; launch(w.it, w, null, () => { }); };
  function giveBack(w) { const B = bag(), i = B.indexOf(S.held); if (i >= 0) B.splice(i, 1); S.put.push(w); launch(w.it, hand.g, w, () => stood(w)); hold(null, true); }
  // out of your hand (throw.mjs): gone from the bag; and lying where it came to rest, as it fell
  function letGo() { const it = S.held, B = bag(), i = B.indexOf(it); if (i >= 0) B.splice(i, 1); S.placing = false; hold(null, true); return it; }
  function landed(it, at, e) { const w = { it, at: at.map(v => +v.toFixed(4)), yaw: +e.y.toFixed(3), rx: +e.x.toFixed(3), rz: +e.z.toFixed(3), fl: 1, t: o.now() }; S.put.push(w); stood(w); return w; }
  // a short flight between hand and place
  const FL = { t: 0, len: 0.24, a: new THREE.Matrix4(), b: new THREE.Matrix4(), end: null, toHand: false, tip: null }, qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), pa = new THREE.Vector3(), pb = new THREE.Vector3(); let hideHand = 0;
  function launch(it, from, to, end) { if (FL.t > 0) { FL.end?.(); FL.t = 0; } const f = from.isObject3D, md = modeOf(f ? to : from); fly.set(it, md); fly.inner.position.set(0, 0, 0); FL.tip = made(it, md).tip; if (f) { from.updateWorldMatrix(true, false); FL.a.copy(from.matrixWorld).multiply(_m.makeTranslation(hand.inner.position.x, hand.inner.position.y, hand.inner.position.z)); if (FL.tip) FL.a.multiply(FL.tip); } else poseOf(from, FL.a); if (to) poseOf(to, FL.b); FL.toHand = !to; FL.end = end; FL.t = FL.len; fly.g.visible = true; }

  // ------------------------------------------------ bins
  const BANK = (P.FEATURES ?? []).find(f => f.kind === 'recycle');
  const nearBin = () => { let b = null, bd = 1.5; for (const q of P.BINS) { const d = Math.hypot(q.p[0] - PL.pos.x, q.p[1] - PL.pos.z); if (d < bd && Math.abs(PL.pos.y - P.terrainY(q.p[0], q.p[1])) < 1.2) { bd = d; b = q; } } return b; };
  const nearBank = () => BANK && Math.hypot(Math.max(0, Math.abs(PL.pos.x - BANK.x) - BANK.w / 2), Math.max(0, Math.abs(PL.pos.z - BANK.z) - BANK.d / 2)) < 1.5;
  const canBin = it => isRubbish(it) && nearBin() ? nearBin() : isGlass(it) && nearBank() ? { p: [Math.max(BANK.x - 1.2, Math.min(BANK.x + 1.2, PL.pos.x)), BANK.z], h: 1.35 } : null;
  function binIt(it) { const q = canBin(it); if (!q) return false; const B = bag(), i = B.indexOf(it), fromHand = S.held === it; if (i >= 0) B.splice(i, 1); if (fromHand) { const y = P.terrainY(q.p[0], q.p[1]); launch(it, hand.g, { at: [q.p[0], y + (q.h ?? 0.78), q.p[1]], yaw: 0 }, () => { }); hold(null, true); } say(isGlass(it) ? 'Glass in the bell bank. Merci !' : title(it) + ' in the bin'); return true; }

  // ------------------------------------------------ the panel, the caption and the pages: one canvas each, shown as a page
  // element on a computer and phone and as a sheet in front of you in the headset
  const mk = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.style.cssText = 'position:fixed;display:none;z-index:6;touch-action:none;border-radius:8px'; document.body.appendChild(cv); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; const pl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); pl.renderOrder = 999; pl.visible = false; pl.userData.goods = 1; camera.add(pl); return { cv, g: cv.getContext('2d'), tex, pl, w, h }; };
  const BAR = 50, BP = mk(720, 520), RP = mk(720, BAR + 960 + FOOT), HOLE = [402, 66, 302, 262]; let regs = [], LW = 374, NV = 8, AC = 2, cap2 = 45, act0 = 58;
  // the bag's page in three shapes: wide (computer, headset), and with bigger print on a phone held upright or sideways
  function shape() { const up = innerHeight > innerWidth, q = !o.touch || xrOn() ? [720, 520, 402, 66, 302, 262, 374, 8, 2, 45, 58] : up ? [440, 490, 268, 62, 156, 150, 240, 8, 1, 38, 48] : [500, 350, 290, 56, 194, 118, 262, 6, 2, 36, 44]; [HOLE[0], HOLE[1], HOLE[2], HOLE[3], LW, NV, AC, cap2, act0] = q.slice(2); if (BP.w !== q[0] || BP.h !== q[1]) { BP.w = BP.cv.width = q[0]; BP.h = BP.cv.height = q[1]; BP.tex.dispose(); } }
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:14px;bottom:14px;padding:6px 11px;background:rgba(20,24,28,.6);border-radius:6px;font:12.5px/1.35 system-ui,sans-serif;color:#ece8df;pointer-events:none;display:none;z-index:1'; document.body.appendChild(el);
  function drawHint() { const it = S.held; if (!it || xrOn() || S.mode || S.quiet) { el.style.display = 'none'; return; } const sp = specOf(it), u = finished(it) ? null : useWord(sp), l = left(it); el.style.display = ''; if (o.touch) Object.assign(el.style, { bottom: 'auto', left: '10px', top: innerHeight > innerWidth ? '78px' : '10px' });
    const no = S.placing && !PLACE.ok ? PLACE.why : ''; el.innerHTML = ''; const a = document.createElement('div'); a.style.fontWeight = '700'; a.textContent = title(it) + (l && l !== 'empty' ? ' · ' + l : ''); el.appendChild(a); if (!o.touch || no) { const b = document.createElement('div'); b.style.color = no ? '#e0917f' : '#c4bda9'; b.textContent = o.touch ? no : S.placing ? (no || (PLACE.toss ? 'click / E throw it in' : 'click / E put here')) + ' · wheel turn · G keep it' : `${o.tip?.(it) ?? ''}${u ? 'click ' + u + ' · ' : ''}G put down · hold: throw · C look closer · Q bag`; el.appendChild(b); } }
  // the bag's rows: the same thing in the same state counted together, newest first
  function rows() { const R = [], M = new Map(); const B = bag(); for (let i = B.length - 1; i >= 0; i--) { const it = B[i], k = (it.k ?? '') + it.n + '|' + it.from + '|' + (it.b ?? 0) + '|' + (specOf(it).read === 'news' ? it.d : ''), r = M.get(k); if (r) r.c++; else { const q = { it, c: 1 }; M.set(k, q); R.push(q); } } return R; }
  function acts(it) { const sp = specOf(it), A = []; if (!finished(it) && (sp.use === 'eat' || sp.use === 'drink')) A.push([sp.use === 'eat' ? 'Eat' : 'Drink', () => { hold(it, true); close(); bite(); }]); if (sp.use === 'read') A.push(['Read', () => openLook(it)]); if (canBin(it)) A.push(['Throw away', () => { close(); binIt(it); }]); A.push(['Hold', () => { close(); hold(it); }], ['Put down', () => { close(); hold(it, true); togglePlacing(); }]); if (sp.use !== 'read') A.push(['Look closer', () => openLook(it)]); A.unshift(...(o.acts?.(it) ?? [])); return A; }
  const clip = (g, t, w) => { if (g.measureText(t).width <= w) return t; while (t.length > 3 && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
  function draw() {
    shape(); const g = BP.g, small = BP.w < 700, R = rows(), W = BP.w, HH = BP.h; S.sel = Math.max(0, Math.min(R.length - 1, S.sel)); regs = []; g.clearRect(0, 0, W, HH); g.fillStyle = 'rgba(28,30,28,0.94)'; g.fillRect(0, 0, W, HH); g.strokeStyle = '#c9a24a'; g.lineWidth = 4; g.strokeRect(6, 6, W - 12, HH - 12); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#f2ecd8'; g.font = 'bold 26px serif'; g.fillText('Your bag', 24, 44); g.font = '16px sans-serif'; g.fillStyle = '#b9b09a'; g.fillText(`${bag().length} thing${bag().length === 1 ? '' : 's'}`, 148, 43); g.textAlign = 'right'; g.fillStyle = '#e8c45a'; g.font = 'bold 18px sans-serif'; g.fillText((small ? '' : 'Wallet ') + euro(SHOP.S.wallet), W - (small ? 70 : 24), 43); g.textAlign = 'left';
    const XX = W - 58, XY = small ? 18 : HH - 46; regs.push([XX - 4, XY - 4, 50, 40, () => close()]);
    if (!R.length) { g.fillStyle = '#c4bda9'; g.font = '19px sans-serif'; g.fillText('Nothing yet. Step up to a shop counter or a', 24, 110); g.fillText(`market stall and buy something (${o.touch ? 'USE' : xrOn() ? 'trigger' : 'E'}).`, 24, 138); }
    const V = NV, rh = 46, top = Math.max(0, Math.min(R.length - V, S.sel - 3)); R.slice(top, top + V).forEach((r, k) => { const i = top + k, y = 66 + k * rh, sp = specOf(r.it); if (i === S.sel) { g.fillStyle = '#4a5a3a'; g.fillRect(16, y, LW, rh - 4); } if (r.it === S.held) { g.fillStyle = '#c9a24a'; g.fillRect(16, y, 4, rh - 4); } g.fillStyle = '#f2ecd8'; g.font = 'bold 18px sans-serif'; g.fillText(clip(g, title(r.it), r.c > 1 ? LW - 74 : LW - 34), 28, y + 19); if (r.c > 1) { g.textAlign = 'right'; g.fillStyle = '#e8c45a'; g.fillText('× ' + r.c, LW + 6, y + 19); g.textAlign = 'left'; } g.fillStyle = '#b9b09a'; g.font = '13.5px sans-serif'; g.fillText(clip(g, `${shopName(r.it.from)}${r.it.k ? '' : ' · ' + euro(r.it.p ?? 0)}${r.it === S.held ? ' · in hand' : ''}`, LW - 24), 28, y + 36); regs.push([16, y, LW, rh - 4, () => { S.sel = i; S.act = 0; draw(); }]); });
    if (R.length > V) { g.fillStyle = 'rgba(201,162,74,0.25)'; g.fillRect(LW + 19, 66, 4, V * rh - 4); g.fillStyle = '#c9a24a'; g.fillRect(LW + 19, 66 + (V * rh - 4) * top / R.length, 4, (V * rh - 4) * V / R.length); }
    const [hx, hy, hw, hh] = HOLE, it = R[S.sel]?.it; if (it) { g.clearRect(hx, hy, hw, hh); g.strokeStyle = 'rgba(201,162,74,0.55)'; g.lineWidth = 2; g.strokeRect(hx, hy, hw, hh); g.fillStyle = '#e6dfcc'; g.font = '16px sans-serif'; const sp = specOf(it), gl = sp.g.charAt(0).toUpperCase() + sp.g.slice(1); g.fillText(clip(g, gl, hw), hx, hy + hh + (small ? 20 : 24)); g.fillStyle = '#b9b09a'; g.font = '14px sans-serif'; const l = left(it); g.fillText(clip(g, l ? l.charAt(0).toUpperCase() + l.slice(1) : isRubbish(it) ? 'Rubbish: a litter bin takes it' : isGlass(it) ? 'Glass: for the bell bank' : sp.snap === 'flower' ? 'Goes in a vase' : sp.snap === 'bread' ? 'Goes on a bread board' : '', hw), hx, hy + hh + cap2);
      const A = acts(it); S.act = Math.max(0, Math.min(A.length - 1, S.act)); const bw = AC === 2 ? (hw - 8) / 2 : hw; A.forEach(([t, f], k) => { const x = hx + (k % AC) * (bw + 8), y = hy + hh + act0 + Math.floor(k / AC) * 36; g.fillStyle = k === S.act ? '#d9a441' : '#39424b'; g.fillRect(x, y, bw, 31); g.fillStyle = k === S.act ? '#141414' : '#eee'; g.font = `bold ${small && AC === 2 ? 14 : 15}px sans-serif`; g.textAlign = 'center'; g.fillText(t, x + bw / 2, y + 21); g.textAlign = 'left'; regs.push([x, y, bw, 31, () => { S.act = k; f(); }]); }); }
    g.fillStyle = '#b9b09a'; g.font = '14px sans-serif'; if (xrOn()) g.fillText('In your hand: A or to the mouth: eat, drink, read · grip: put it down', 24, HH - 44); if (!small) g.fillText(xrOn() ? 'stick up / down: choose · left / right: what to do · trigger: do it · grip: close' : 'W S / wheel choose · A D what to do · E do it · B close', 24, HH - 24); g.textAlign = 'center'; g.fillStyle = '#39424b'; g.fillRect(XX - 4, XY, 44, 32); g.fillStyle = '#eee'; g.font = 'bold 17px sans-serif'; g.fillText('✕', XX + 18, XY + 22); g.textAlign = 'left'; BP.tex.needsUpdate = true;
  }
  const show = (B, on) => { B.cv.style.display = on && !xrOn() ? 'block' : 'none'; B.pl.visible = on && xrOn(); };
  function layout() {                                        // where the page elements go: clear of the phone's buttons
    const W = innerWidth, HH = innerHeight, up = HH > W, fitIn = (B, x, y, w, h) => { const k = Math.min(w / B.w, h / B.h), bw = B.w * k, bh = B.h * k; Object.assign(B.cv.style, { width: bw + 'px', height: bh + 'px', left: x + (w - bw) / 2 + 'px', top: y + (h - bh) / 2 + 'px' }); };
    if (o.touch && up) fitIn(BP, 8, 74, W - 16, HH - 74 - Math.min(W, HH) * 0.9); else if (o.touch) fitIn(BP, Math.min(W, HH) * 0.36, 40, W - Math.min(W, HH) * 0.8, HH - 48); else fitIn(BP, W * 0.08, HH * 0.09, W * 0.84, HH * 0.8);
    fitIn(RP, W * 0.02, o.touch ? 4 : HH * 0.02, W * (o.touch && !up ? 0.7 : 0.96), o.touch && up ? HH - 8 - W * 0.65 : HH * 0.96);
  }
  addEventListener('resize', () => { if (S.mode === 'bag') draw(); if (S.mode) layout(); if (S.mode === 'read') page(); });
  const started = () => { const e = document.getElementById('start'); return !e || e.style.display === 'none'; };
  function open() { if (!started()) return; if (SHOP.S.open) SHOP.close(); S.placing = false; S.mode = 'bag'; S.act = 0; const R = rows(), i = S.held ? R.findIndex(r => r.it === S.held) : -1; S.sel = Math.max(0, i); draw(); layout(); show(BP, true); drawHint(); }
  function close() { S.mode = null; S.look = null; show(BP, false); show(RP, false); view.g.visible = back.visible = false; drawHint(); }
  const toggle = () => { if (S.mode) close(); else open(); };
  // the line over the page keeps the size of the other hints on the screen, however small the page is shown
  function page() {
    const g = RP.g; g.clearRect(0, 0, RP.w, RP.h); g.save(); g.translate(0, BAR); S.pages = read(specOf(S.look).read, { ...S.look, from: shopName(S.look.from), n: title(S.look).replace('Ticket · ', '').toUpperCase() }, g, RP.w, 960, S.page); g.restore();
    const many = S.pages > 1, t = (many ? `${S.page + 1} / ${S.pages} · ` : '') + (xrOn() ? (many ? 'stick: turn · ' : '') + 'trigger: put away' : o.touch ? (many ? 'tap a side: turn · middle: put away' : 'tap: put it away') : (many ? 'A D turn the page · ' : '') + 'E or Q put it away'); let k = Math.max(24, Math.min(34, 14 * RP.w / (parseFloat(RP.cv.style.width) || RP.w)));
    g.save(); g.fillStyle = 'rgba(20,24,28,0.95)'; g.fillRect(0, 0, RP.w, BAR); g.fillStyle = '#f2ecd8'; g.textAlign = 'center'; g.textBaseline = 'middle'; const font = () => { g.font = `600 ${k}px system-ui, sans-serif`; }; font(); while (k > 16 && g.measureText(t).width > RP.w - 24) { k--; font(); } g.fillText(t, RP.w / 2, BAR / 2 + 1); g.restore(); RP.tex.needsUpdate = true;
  }
  function openLook(it) {
    const sp = specOf(it); S.look = it; if (sp.read === 'plan') { close(); o.map(); return; }
    show(BP, false); back.visible = false; S.placing = false; if (sp.read) { S.mode = 'read'; S.page = 0; view.g.visible = false; layout(); page(); show(RP, true); } else { S.mode = 'look'; pv.yaw = -0.4; pv.pitch = 0.3; pv.zoom = 1; caption(); } drawHint();
  }
  function caption() { shape(); const mx = BP.w < 700 ? 8 : 60, it = S.look, sp = specOf(it), g = BP.g; g.clearRect(0, 0, BP.w, BP.h); const y = BP.h - 92; g.fillStyle = 'rgba(28,30,28,0.9)'; g.fillRect(mx, y, BP.w - mx * 2, 84); g.strokeStyle = '#c9a24a'; g.lineWidth = 2; g.strokeRect(mx + 1, y + 1, BP.w - mx * 2 - 2, 82); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#f2ecd8'; g.font = 'bold 22px serif'; g.fillText(title(it), BP.w / 2, y + 27); g.font = '15px sans-serif'; g.fillStyle = '#d9d1bc'; g.fillText(clip(g, [sp.g, shopName(it.from), it.k ? '' : euro(it.p ?? 0), left(it)].filter(Boolean).join(' · '), BP.w - mx * 2 - 16), BP.w / 2, y + 49); g.fillStyle = '#a8a08c'; g.font = '13px sans-serif'; g.fillText(xrOn() ? 'trigger: put it away' : o.touch ? 'drag to turn · CLOSE' : 'mouse: turn it · wheel: nearer · E or Q put it away', BP.w / 2, y + 70); g.textAlign = 'left'; regs = [[0, 0, BP.w, BP.h, null]]; BP.tex.needsUpdate = true; layout(); show(BP, true); BP.cv.style.pointerEvents = 'none'; }
  const tap = (B, e, f) => { const r = B.cv.getBoundingClientRect(); f((e.clientX - r.left) / r.width * B.w, (e.clientY - r.top) / r.height * B.h); };
  BP.cv.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (S.mode === 'bag') tap(BP, e, (x, y) => { const q = regs.find(r => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]); q?.[4]?.(); }); });
  RP.cv.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (S.mode === 'read') tap(RP, e, x => { if (S.pages > 1 && x < RP.w * 0.3) turn(-1); else if (S.pages > 1 && x > RP.w * 0.7) turn(1); else close(); }); });
  const turn = d => { if (S.pages < 2) return; S.page = (S.page + d + S.pages) % S.pages; page(); };
  // the panel's controls, whatever moves them: up / down, left / right, do it
  function move(d) { if (S.mode === 'bag') { const n = rows().length; if (n) { S.sel = (S.sel + d + n) % n; S.act = 0; draw(); } } else if (S.mode === 'read') turn(d); else if (S.mode === 'look') pv.zoom = Math.max(0.6, Math.min(2.2, pv.zoom * (d < 0 ? 1.12 : 0.9))); }
  function side(d) { if (S.mode === 'bag') { const it = rows()[S.sel]?.it; if (it) { const n = acts(it).length; S.act = (S.act + d + n) % n; draw(); } } else if (S.mode === 'read') turn(d); }
  function enter() { if (S.mode === 'bag') { const it = rows()[S.sel]?.it; if (it) acts(it)[S.act]?.[1](); } else if (S.mode) close(); }
  // keys while one of them is open; returns true when the key was used
  function key(c) {
    if (S.mode) { if (c === 'KeyW' || c === 'ArrowUp') move(-1); else if (c === 'KeyS' || c === 'ArrowDown') move(1); else if (c === 'KeyA' || c === 'ArrowLeft') side(-1); else if (c === 'KeyD' || c === 'ArrowRight') side(1); else if (c === 'KeyE' || c === 'Enter' || c === 'Space') enter(); else if (c === 'KeyB' || c === 'KeyQ' || c === 'Escape' || c === 'KeyC') close(); return true; }
    if (c === 'KeyB') { open(); return true; } if (!S.held) return false;
    if (c === 'KeyG') { togglePlacing(); return true; } if (c === 'KeyC') { openLook(S.held); return true; } if (c === 'KeyQ') { if (S.placing) togglePlacing(); else stow(); return true; } return false;
  }
  // E, the trigger, USE: put down, throw away, pick up; false = nothing of ours, the town's own things have it
  function use() { if (S.mode) { enter(); return true; } if (S.placing) return putDown(); if (S.held && binIt(S.held)) return true; const w = aimed(); if (w) { if (!o.mine?.(w)) pickUp(w); return true; } return false; }
  const click = () => S.mode ? (enter(), true) : S.placing ? putDown() : S.held ? o.rod?.() || bite() : o.tap?.() ?? false;
  addEventListener('mousedown', e => { if (!document.pointerLockElement || xrOn() || SHOP.S.open) return; if (e.button === 0) { if (S.mode || S.placing || !o.throwing?.down()) click(); } else if (e.button === 2 && S.held && !S.mode && !S.out) togglePlacing(); });
  addEventListener('contextmenu', e => { if (document.pointerLockElement) e.preventDefault(); });
  addEventListener('wheel', e => { const d = Math.sign(e.deltaY); if (!d || xrOn()) return; if (S.mode) move(d); else if (S.placing) { S.yaw += d * Math.PI / 12; placeT = 0; } else if (SHOP.S.open) SHOP.move(d); }, { passive: true });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !o.touch && S.mode) close(); });
  const look = (dx, dy) => { if (S.mode !== 'look') return !!S.mode; pv.yaw += dx * 0.008; pv.pitch = Math.max(-1.3, Math.min(1.5, pv.pitch + dy * 0.008)); return true; };   // the mouse or a finger turns what you look at

  // the headset's right controller: A bites, sips or reads; the grip shows where to put it; also straight to the mouth
  const vr = { a: false, g: false, st: 0, mouth: 0 };
  function vrButtons(gp, ay, ax) {
    const a = !!gp.buttons[4]?.pressed, g = !!gp.buttons[1]?.pressed; if (S.mode) { const v = Math.abs(ay) > 0.6 ? Math.sign(ay) : Math.abs(ax) > 0.6 ? Math.sign(ax) * 2 : 0; if (v && v !== vr.st) { if (Math.abs(v) === 1) move(v); else side(v / 2); } vr.st = v; if (g && !vr.g) close(); } else if (!SHOP.S.open) { if (a && !vr.a) S.held ? bite() : o.tap?.(); if (g && !vr.g && S.held) togglePlacing(); if (!g && vr.g && S.held) o.throwing?.flick(); } vr.a = a; vr.g = g;
  }

  // ------------------------------------------------ every frame
  const _w = new THREE.Vector3(), _w2 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(); let bob = 0, near0 = null, nearT = 0, bagN = -1, wasShop = null, clearT = 0, bagLen = 0; const lastP = new THREE.Vector3();
  // as bright as the room it is in: its lamps by opening hours (index.html SHOPLIT) and the hour (daytime.mjs dims M.i_*)
  const roomLight = (c, I) => { const l = I && LIT.get(String(I.chunk ?? 'in:' + I.id).replace(/^in:/, '')); return c.copy(o.M.i_plain.color).multiplyScalar(0.78 * (l ? l.k : I?.cellar ? 0.5 : I?.church ? 0.35 + 0.5 * (1 - o.night()) : 1)); };
  // how big a model may be so that it stays inside a frame w x h (at distance fd) all the way round: its corners at each turn, in perspective
  const fitK = [], _f = [0, 0, 0, 0, 0, 0, 0];
  function fitTurn(x, y, d, w, h, fd, flat) {
    _f[0] = x; _f[1] = y; _f[2] = d; _f[3] = w; _f[4] = h; _f[5] = fd; _f[6] = view.key; let same = fitK.length > 0; for (let i = 0; i < 7; i++) if (fitK[i] !== _f[i]) { same = false; fitK[i] = _f[i]; } if (same) return fitK[7];
    const b = view.box, bx = (b[3] - b[0]) / 2, by = (b[4] - b[1]) / 2, bz = (b[5] - b[2]) / 2, p = flat ? 0.95 : 0.42, cp = Math.cos(p), sp = Math.sin(p), W = w * 0.47, HH = h * 0.47; let s = 0.05 / Math.max(bx, by, bz);
    for (let n = 0; n < 6; n++) { let over = 0; for (let i = 0; i < 24; i++) { const a = flat ? (i / 23 - 0.5) * 0.7 : i / 24 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); for (let c = 0; c < 8; c++) { const X = (c & 1 ? bx : -bx) * s, Y = (c & 2 ? by : -by) * s, Z = (c & 4 ? bz : -bz) * s, x1 = X * ca + Z * sa, z1 = Z * ca - X * sa, y2 = Y * cp - z1 * sp, z2 = Y * sp + z1 * cp, k = fd / Math.max(0.05, d - z2); over = Math.max(over, Math.abs((x * d / fd + x1) * k - x) / W, Math.abs((y * d / fd + y2) * k - y) / HH); } } s /= over; }
    return fitK[7] = s;
  }
  function setView(it, x, y, d, size, spin, dt, fw = 0, fh = 0, fd = d) {               // the model on the panel, centred at (x, y) at distance d; fw, fh, fd: its frame
    view.set(it); let s = size / view.size; if (fw) s = Math.min(s, fitTurn(x, y, d, fw, fh, fd, FLATS.has(specOf(it).f))); view.g.scale.setScalar(s); view.g.position.set(x * d / fd, y * d / fd, -d); if (spin) { pv.t += dt; const sp = specOf(it); view.g.rotation.set(FLATS.has(sp.f) ? 0.95 : 0.42, FLATS.has(sp.f) ? Math.sin(pv.t * 0.7) * 0.35 : pv.t * 0.7, 0, 'XYZ'); } else view.g.rotation.set(pv.pitch + (FLATS.has(specOf(it).f) ? 0.7 : 0), pv.yaw, 0, 'XYZ'); view.g.visible = true;
  }
  function update(dt) {
    const xr = xrOn(), B = bag(), I = o.inside(); if (!SURF.list) SURF.prime();
    // new things: a number of their own and the day they were bought
    if (B.length !== bagN) { for (const it of B) if (!it.i) { it.i = S.uid++; it.d ??= o.day(); } if (B.length > MAXBAG) { const r = B.findIndex(it => isRubbish(it) && it !== S.held); if (r >= 0) B.splice(r, 1); } bagN = B.length; if (S.mode === 'bag') { draw(); } }
    if (S.held && !B.includes(S.held)) hold(null, true);
    // the shop panel: the thing you are choosing turns beside the list; what you bought last is in your hand when you leave the counter
    if (SHOP.S.open !== wasShop) { if (SHOP.S.open) { bagLen = B.length; S.mode && close(); S.placing = false; } else { view.g.visible = back.visible = false; if (B.length > bagLen && !S.held) hold(B[B.length - 1]); } wasShop = SHOP.S.open; }
    const asp = camera.aspect, tan = Math.tan(camera.fov * Math.PI / 360);
    if (SHOP.S.open) { const r = SHOP.row(); if (r) { const wide = xr || tan * asp * 0.85 > 0.6, x = wide ? 0.475 : 0, y = wide ? -0.05 : 0.33, z = 0.86; back.position.set(x, y, -z); back.scale.set(0.27, 0.27, 1); back.visible = true; setView(r, x, y, z - 0.04, specOf(r).f === 'loaf' ? 0.24 : 0.18, true, dt, 0.27, 0.27, z); } else view.g.visible = back.visible = false; }
    else if (S.mode === 'bag') { const it = rows()[S.sel]?.it; if (xr) { BP.pl.scale.set(0.74, 0.74 * BP.h / BP.w, 1); BP.pl.position.set(0, -0.04, -0.9); } if (!it) view.g.visible = back.visible = false; else { let x, y, w; const d = xr ? 0.88 : 0.6; if (xr) { const s = 0.74 / BP.w; x = (HOLE[0] + HOLE[2] / 2 - BP.w / 2) * s; y = -0.04 - (HOLE[1] + HOLE[3] / 2 - BP.h / 2) * s; w = HOLE[2] * s; } else { const r = BP.cv.getBoundingClientRect(), k = r.width / BP.w, px = r.left + (HOLE[0] + HOLE[2] / 2) * k, py = r.top + (HOLE[1] + HOLE[3] / 2) * k; x = (px / innerWidth * 2 - 1) * tan * asp * d; y = (1 - py / innerHeight * 2) * tan * d; w = HOLE[2] * k / innerHeight * 2 * tan * d; } back.position.set(x, y, -d); back.scale.set(w, w * HOLE[3] / HOLE[2], 1); back.visible = true; setView(it, x, y, d - 0.03, w * Math.min(1, HOLE[3] / HOLE[2] * 1.12) * 0.78, true, dt, w, w * HOLE[3] / HOLE[2], d); } }
    else if (S.mode === 'look') { const d = 0.55; setView(S.look, 0, xr ? 0 : asp < 1 ? 0.1 : 0.035, d, Math.min(0.42, 0.34 * Math.min(1, asp * 1.2)) * pv.zoom, false, dt); if (xr) { BP.pl.scale.set(0.6, 0.6 * BP.h / BP.w, 1); BP.pl.position.set(0, -0.12, -0.8); pv.yaw += dt * 0.5; } }
    else if (S.mode === 'read') { if (xr) { RP.pl.scale.set(0.5, 0.5 * RP.h / RP.w, 1); RP.pl.position.set(0, -0.06, -0.72); } }
    // the hand
    const it = S.held; hideHand = Math.max(0, hideHand - dt); if (it && dirtyHeld) { hand.set(it); dirtyHeld = false; }
    hand.g.visible = !!it && !S.mode && !SHOP.S.open && hideHand <= 0 && !S.out && !o.busy();   // S.out: the rod is out (fishing.mjs draws it)
    if (hand.g.visible) {
      const sp = specOf(it), par = xr ? right() ?? camera : camera; if (hand.g.parent !== par) par.add(hand.g); heldM.u.uIn.value = I ? 1 : 0; roomLight(heldM.u.uRoom.value, I); pose(sp, hand, q0); const sz = hand.size; let e = 0; if (eat.t > 0) { eat.t = Math.max(0, eat.t - dt); const k = 1 - eat.t / 0.62; e = Math.sin(Math.min(1, k * 1.0) * Math.PI); if (k >= 0.5 && !eat.done) { eat.done = true; gone(); if (!S.held) { hand.g.visible = false; return tail(dt, I); } } }
      if (par !== camera) { hand.g.position.set(0, 0.01 + e * 0.02, -0.05 - sz * 0.22); hand.g.quaternion.copy(q0); vr.mouth = Math.max(0, vr.mouth - dt); par.updateWorldMatrix(true, false); _w.setFromMatrixPosition(par.matrixWorld); camera.getWorldPosition(_w2); _w2.y -= 0.1; if (!S.placing && vr.mouth <= 0 && (sp.use === 'eat' || sp.use === 'drink') && !finished(it) && _w.distanceTo(_w2) < 0.17) { vr.mouth = 0.95; bite(); } }
      else { const d = (o.touch && asp < 1 ? 1.75 : 1) * (0.44 + 0.62 * Math.max(0, sz - 0.12) + (FLATS.has(sp.f) ? 0.02 : 0)), hw = tan * asp * d, hh = tan * d, spd = Math.min(1.4, lastP.distanceTo(PL.pos) / Math.max(dt, 1e-3) / 2.8); bob += dt * (1.2 + 7.5 * spd); const bx = Math.sin(bob * 0.5) * 0.007 * spd, by = -Math.abs(Math.sin(bob * 0.5 + 0.8)) * 0.009 * spd + Math.sin(bob * 0.21) * 0.0016, X = o.touch ? hw * (asp > 1 ? 0.2 : -0.5) : Math.min(hw * (asp > 1 ? 0.6 : 0.42), 0.24 + sz * 0.42), Y = -hh * (asp > 1 ? 0.56 : 0.36);
        const drink = sp.use === 'drink'; hand.g.position.set(X * (1 - 0.86 * e) + bx, Y + (0.17 * hh / 0.31 + (drink ? 0.02 : 0)) * e + by, -d * (1 - 0.2 * e)); hand.g.quaternion.copy(q0); if (e > 0) { q1.setFromEuler(_e.set(drink ? 0.95 * e : 0.12 * e, drink ? 0 : 1.2 * e, 0, 'YXZ')); hand.g.quaternion.premultiply(q1); } if (S.placing) hand.g.position.y -= 0.05; }
    }
    tail(dt, I);
  }
  let ringK = '', whyK = '', pace = 0;                                             // walking past: the triangles are only gathered (25 ms) once you slow down
  function tail(dt, I) {
    pace = lastP.distanceTo(PL.pos) / Math.max(dt, 1e-3); lastP.copy(PL.pos);
    // where it would stand
    ghost.g.visible = ring.visible = false; if (S.placing && S.held && !S.mode) { if ((placeT -= dt) <= 0) { placeT = 0.07; findPlace(); const y = PLACE.ok ? PLACE.toss ? '~' : '' : PLACE.why; if (y !== whyK) { whyK = y; drawHint(); } } if (PLACE.at) { poseOf(PLACE, _m); _m.decompose(ghost.g.position, ghost.g.quaternion, ghost.g.scale); ghost.set(S.held, PLACE.mode); ghost.inner.position.set(0, 0, 0); ghost.g.visible = true; const u = ghostM.u; u.uIn.value = I ? 1 : 0; roomLight(u.uRoom.value, I); for (const m of [ghostM.s, ghostM.g]) { m.color.set(PLACE.ok ? 0xffffff : 0xff4a3a); m.opacity = PLACE.ok ? 0.72 : 0.36; } if (ring.visible = PLACE.mode !== 'v') { if (ringK !== ghost.key) { ringK = ghost.key; drawRing(ghost.box); } ring.position.copy(ghost.g.position); ring.rotation.y = PLACE.yaw; ringM.color.set(PLACE.ok ? 0xe8c45a : 0xd8452f); } } }
    // the short flight
    if (FL.t > 0) { FL.t = Math.max(0, FL.t - dt); const k = 1 - FL.t / FL.len, s = k * k * (3 - 2 * k); if (FL.toHand) { hand.g.updateWorldMatrix(true, false); (hand.g.visible ? hand.g : camera).updateWorldMatrix(true, false); FL.b.copy(hand.g.visible ? hand.g.matrixWorld : camera.matrixWorld); if (!hand.g.visible) FL.b.multiply(_m.makeTranslation(0.24, -0.2, -0.45)); if (FL.tip) FL.b.multiply(FL.tip); } FL.a.decompose(pa, qa, _w); FL.b.decompose(pb, qb, _w); fly.g.position.lerpVectors(pa, pb, s); fly.g.position.y += Math.sin(s * Math.PI) * 0.05; fly.g.quaternion.slerpQuaternions(qa, qb, s); if (FL.t === 0) { fly.g.visible = false; const f = FL.end; FL.end = null; f?.(); } }
    // crumbs
    if (CR.length) { let n = 0; for (let i = CR.length - 1; i >= 0; i--) { const c = CR[i]; c.t += dt; if (c.y > c.f) { c.vy -= 9.81 * dt; c.x += c.vx * dt; c.y = Math.max(c.f, c.y + c.vy * dt); c.z += c.vz * dt; } if (c.t > 14) CR.splice(i, 1); } for (const c of CR) { _s.setScalar(c.s * Math.min(1, (14 - c.t) / 2)); crumbs.setMatrixAt(n, _m.compose(_p.set(c.x, c.y, c.z), _q.setFromEuler(_e.set(c.a, c.a * 2, 0)), _s)); crumbs.setColorAt(n++, _col.set(c.c)); } _s.setScalar(1); crumbs.count = n; crumbs.instanceMatrix.needsUpdate = true; if (crumbs.instanceColor) crumbs.instanceColor.needsUpdate = true; crumbM.emissive.setScalar(I ? 0.2 * heldM.u.uRoom.value.g : 0); } else crumbs.count = 0;
    // the groups near you
    camera.getWorldPosition(_w); until = Infinity; for (const G of groups.values()) { const d = G.L.length ? Math.hypot(G.L[0].at[0] - _w.x, G.L[0].at[2] - _w.z) : 1e9, on = G.L.length > 0 && d < (G.I ? 26 : 46) && (!G.I || G.I.church || o.roomOn(G.I)); if (on && G.dirty) rebuild(G); for (const q of ['s', 'g', 'd']) G[q].visible = on && G[q].userData.n > 0; if (on && G.I) roomLight(G.M.u.uRoom.value, G.I); }
    // a word when you look at something of yours
    if ((nearT -= dt) <= 0) { nearT = 0.2; const w = S.mode || SHOP.S.open || S.placing || !S.put.length ? null : aimed(REACH, null, pace > 0.6); if (w !== near0) { near0 = w; if (w) say(o.word?.(w) ?? `${title(kids(w)[0]?.it ?? w.it)} (${xrOn() ? 'trigger' : o.touch ? 'USE' : 'E'}: pick it up)`); } }
    // the cafes clear their tables once you have gone; the street is swept in the night
    if ((clearT -= dt) <= 0) { clearT = 2; const now = o.now(), day = o.day(); for (let i = S.put.length - 1; i >= 0; i--) { const w = S.put[i], sp = specOf(w.it), R = roomOf(...w.at); if (o.gone?.(...w.at)) { const G = groups.get(keyOf(w)); S.put.splice(i, 1); if (G) drop(G, w); bag().push(w.it); bagN = bag().length; continue; }     // left on a market table that has been packed up: back in the bag
      const empty = isRubbish(w.it) || sp.crock && (w.it.k || finished(w.it)); if (!empty || R && R.id === 'home') continue; const shop = R && SHOP.shopOf(R.id); if (shop ? I !== R && now - w.t > 20 : !R && day > S.day && Math.hypot(w.at[0] - PL.pos.x, w.at[2] - PL.pos.z) > 12) { const G = groups.get(keyOf(w)); S.put.splice(i, 1); if (G) drop(G, w); } } S.day = day; }
  }
  // ------------------------------------------------ saving
  const save = () => ({ v: 1, uid: S.uid, held: bag().indexOf(S.held), put: S.put.slice(-MAXPUT) });
  function load(s) {
    for (const it of bag()) { it.b = Math.max(0, it.b | 0) || undefined; if (it.k && typeof it.k !== 'string') delete it.k; }
    if (s && s.v === 1) { S.uid = Math.max(1, s.uid | 0); if (Array.isArray(s.put)) for (const w of s.put.slice(0, MAXPUT)) if (w?.it && typeof w.it.n === 'string' && Array.isArray(w.at) && w.at.length === 3 && w.at.every(Number.isFinite) && Number.isFinite(w.yaw)) { if (w.it.tb) { if (!finished(w.it) && !w.it.k) bag().push(w.it); continue; }   /* left on a cafe table: what is not finished comes with you */ S.put.push(w); const G = groupOf(w); G.L.push(w); G.dirty = true; } const h = bag()[s.held]; if (h) hold(h, true); }
    else start();
    for (const it of [...bag(), ...S.put.map(w => w.it)]) if (it.i >= S.uid) S.uid = it.i + 1; S.day = o.day();
  }
  function start() { const w = { it: { n: 'Planche à pain', k: '~board', t: 'Bread board', from: 'Your flat', p: 0, i: S.uid++, d: 0 }, at: [...BOARD.at], yaw: BOARD.yaw, t: 0 }; S.put.push(w); const G = groupOf(w); G.L.push(w); G.dirty = true; }
  // three small buttons on a phone while you hold something
  const touch = () => S.mode || SHOP.S.open || !S.held ? null : S.placing ? [['HERE', putDown], ['TURN', () => { S.yaw += Math.PI / 6; }], ['KEEP', togglePlacing]] : [[finished(S.held) || !useWord(specOf(S.held)) ? '' : useWord(specOf(S.held)).toUpperCase(), bite], ['PUT', togglePlacing], ['LOOK', () => openLook(S.held)], ['THROW', () => o.throwing?.down(true), () => o.throwing?.up()]];
  return { S, bag, letGo, landed, hand, MAXPUT, geo, made, holder, update, use, key, click, look, move, side, enter, close, open, toggle, vrButtons, save, load, hold, stow, bite, togglePlacing, findPlace, putDown, pickUp, aimed, openLook, take, giveBack, stood, lift, launch, boxOf, rect2, eat, drawHint, SURF, ART, groups, PLACE, mats: { viewM, outM, heldM }, touch, rows, acts, busy: () => !!S.mode, pad: () => S.mode === 'bag' ? 'dvhx' : S.mode === 'look' ? 'vx' : S.pages > 1 ? 'hx' : 'x' };
}
