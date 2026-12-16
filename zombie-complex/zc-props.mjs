// Furniture from levels' props (zc-build furnishing): CQC's crates, air handler and wall grilles (models/kit.*, exported
// from the CQC kit), openable steel lockers built here with CQC's locker finish, and Poly Haven photoscanned props
// (models/ph.*: racks, drums, desks, beds, boxes...). One InstancedMesh per part and
// detail level; an instance is drawn only while its cell is drawn, at full detail within LOD_D, simplified beyond.
// Crate lids and locker doors are separate parts posed per instance: use() opens / closes the one you look at.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { GFXOPT } from './zc-look.mjs';

const OPT = { lod: 1 }, LOD_D0 = 8.0, KIND = { crateA: 'crateA', crateC: 'crateC', crateD: 'crateD', vent: 'vent', ahu: 'plant' };
const LK = { w: 0.9, d: 0.45, h: 1.86, t: 0.012, plinth: 0.08 };   // locker: 2 compartments, front +z, origin floor centre

// ---- locker geometry (metres, box-mapped UVs at 1 m, darker inside)
function boxInto(B, x0, y0, z0, x1, y1, z1, shade = 1, skip = '') {
  const F = [['X', [1, 0, 0]], ['x', [-1, 0, 0]], ['t', [0, 1, 0]], ['b', [0, -1, 0]], ['Z', [0, 0, 1]], ['z', [0, 0, -1]]];
  for (const [k, n] of F) {
    if (skip.includes(k)) continue;
    const ax = n[0] ? 0 : n[1] ? 1 : 2, s = n[ax] > 0, c = s ? [x1, y1, z1][ax] : [x0, y0, z0][ax];
    const ua = ax === 0 ? 2 : 0, va = ax === 1 ? 2 : 1, lo = [x0, y0, z0], hi = [x1, y1, z1];
    const corners = [[lo[ua], lo[va]], [hi[ua], lo[va]], [hi[ua], hi[va]], [lo[ua], hi[va]]].map(([u, v]) => { const p = [0, 0, 0]; p[ax] = c; p[ua] = u; p[va] = v; return p; });
    const e1 = corners[1].map((v, i) => v - corners[0][i]), e2 = corners[2].map((v, i) => v - corners[0][i]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0, ord = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of ord) { const p = corners[i]; B.p.push(...p); B.n.push(...n); B.uv.push(p[ua], p[va]); B.c.push(shade, shade, shade); }
  }
}
function geoOf(B) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
  return g;
}
function lockerGeos() {
  const { w, d, h, t, plinth } = LK, hw = w / 2, z0 = -d / 2, z1 = d / 2, body = { p: [], n: [], uv: [], c: [] }, dark = { p: [], n: [], uv: [], c: [] };
  boxInto(body, -hw, plinth, z0, -hw + t, h, z1);                    // sides
  boxInto(body, hw - t, plinth, z0, hw, h, z1);
  boxInto(body, -hw, h - t, z0, hw, h, z1);                          // top
  boxInto(body, -hw + t, plinth, z0, hw - t, plinth + t, z1 - 0.01, 0.55);   // floor of the compartments
  boxInto(body, -hw + t, plinth, z0, hw - t, h - t, z0 + t, 0.5);    // back (inside face darker)
  boxInto(body, -t / 2, plinth, z0, t / 2, h - t, z1 - 0.02, 0.6);   // divider
  boxInto(body, -hw + 0.03, 0, z0 + 0.03, hw - 0.03, plinth, z1 - 0.05, 0.35);   // recessed plinth
  for (const s of [-1, 1]) {                                         // hat shelf, hanging rail, hooks
    const a = s < 0 ? -hw + t : t / 2, b = s < 0 ? -t / 2 : hw - t;
    boxInto(body, a, 1.52, z0 + t, b, 1.532, z1 - 0.04, 0.6);
    boxInto(body, a, 1.44, -0.012, b, 1.455, 0.003, 0.8);
    for (const x of [a + 0.06, b - 0.06]) boxInto(body, x - 0.006, 1.3, z0 + t, x + 0.006, 1.32, z0 + 0.07, 0.8);
  }
  const doors = [];
  for (const s of [-1, 1]) {                                         // door leaf in its hinge frame: hinge at origin, leaf toward the middle
    const B = { p: [], n: [], uv: [], c: [] }, D = { p: [], n: [], uv: [], c: [] }, lw = hw - 0.004, x0 = s < 0 ? 0 : -lw, x1 = s < 0 ? lw : 0;
    boxInto(B, x0, plinth + 0.004, 0, x1, h - t - 0.004, 0.018);
    const xi = s < 0 ? lw - 0.05 : -lw + 0.05;                       // latch side
    boxInto(B, xi - 0.012 * (s < 0 ? 1 : -1) - 0.006, 1.0, 0.018, xi - 0.012 * (s < 0 ? 1 : -1) + 0.006, 1.14, 0.035, 0.85);   // pull handle
    boxInto(B, xi - 0.022, 1.18, 0.018, xi + 0.022, 1.22, 0.024, 0.8);                     // hasp / lock plate
    const cx = (x0 + x1) / 2;
    for (const y0 of [h - 0.32, plinth + 0.12]) for (let i = 0; i < 6; i++) boxInto(D, cx - 0.12, y0 + i * 0.026, 0.0185, cx + 0.12, y0 + i * 0.026 + 0.007, 0.0195, 1);   // louvres
    boxInto(B, cx - 0.04, h - 0.42, 0.018, cx + 0.04, h - 0.39, 0.021, 1.25);               // number plate
    doors.push({ x: s * hw, body: geoOf(B), slots: geoOf(D) });
  }
  return { body: geoOf(body), doors };
}

// The vault's steel hatch (bunkerdoor) is the vault door: its model is split into the frame (drawn as the prop) and the
// leaf (everything in front of the frame, model z > -0.08), which is posed about its hinge by the door it belongs to
// (zc-world: the vault door's leaf is this hatch; KIT.hatch(angle)). HATCH: the hinge in model metres, the leaf's length
// across the opening, and the turn that brings the modelled leaf (swung ~40 deg) shut (lying along model -x).
export const HATCH = { hx: 0.58, hz: -0.10, w: 0.92, shut: 50 * Math.PI / 180, cut: -0.08, pz: [0.068, 0.075] };
function hatchSplit(part, pos, nrm, uv, ixs) {     // -> [[frameNear, frameFar], [leafNear, leafFar]]
  const P = pos.array, n = P.length / 3, isL = i => P[3 * i + 2] > HATCH.cut;
  const LP = new Float32Array(P), LN = new Float32Array(nrm.array), c = Math.cos(HATCH.shut), s = Math.sin(HATCH.shut);
  for (let i = 0; i < n; i++) {                    // leaf-local: hinge at the origin, shut (three rotY(-shut): x' = x c - z s, z' = x s + z c)
    const x = LP[3 * i] - HATCH.hx, z = LP[3 * i + 2] - HATCH.hz; LP[3 * i] = x * c - z * s; LP[3 * i + 2] = x * s + z * c;
    const nx = LN[3 * i], nz = LN[3 * i + 2]; LN[3 * i] = nx * c - nz * s; LN[3 * i + 2] = nx * s + nz * c; }
  // the model's leaf is an outer shell (from the safe room you looked into its hollow back and through its gaps): a solid
  // steel plate behind the skin, a rounded rectangle the leaf's outline inset 10 %
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) if (isL(i)) for (let a = 0; a < 3; a++) { const v = LP[3 * i + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  let lpos = new THREE.BufferAttribute(LP, 3), lnrm = new THREE.BufferAttribute(LN, 3), luv = uv; const PL = [], MV = new Int32Array(n).fill(-1); let nAdd = 0;
  if (mn[0] < mx[0]) {
    const w = mx[0] - mn[0], h = mx[1] - mn[1], d = mx[2] - mn[2], cx = (mn[0] + mx[0]) / 2, cy = (mn[1] + mx[1]) / 2, cz = (mn[2] + mx[2]) / 2;
    const hw = w * 0.45, hh = h * 0.45, r = Math.min(hw, hh) * 0.6, ring = [];
    for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, 1.5 * Math.PI]]) for (let k = 0; k <= 5; k++) { const a = a0 + k / 5 * Math.PI / 2; ring.push([cx + sx * (hw - r) + Math.cos(a) * r, cy + sy * (hh - r) + Math.sin(a) * r]); }
    // the shell is open on the safe-room side (+z, shut, leaf-local): the plate closes it there (z 0.068..0.075, measured from the views), coloured from the skin's middle texel
    let bi = 0, bd = 1e9; for (let i = 0; i < n; i++) if (isL(i) && LN[3 * i + 2] > 0.7) { const dd = (LP[3 * i] - cx) ** 2 + (LP[3 * i + 1] - cy) ** 2; if (dd < bd) { bd = dd; bi = i; } }
    const m = ring.length, z0 = HATCH.pz[0], z1 = HATCH.pz[1], u0 = uv.array[2 * bi], v0 = uv.array[2 * bi + 1];
    const AP = [], AN = [], AU = [];
    const vtx = (x, y, z, nx, ny, nz) => { AP.push(x, y, z); AN.push(nx, ny, nz); AU.push(u0, v0); return n + AP.length / 3 - 1; };
    const c0 = vtx(cx, cy, z0, 0, 0, -1), c1 = vtx(cx, cy, z1, 0, 0, 1), f0 = [], f1 = [];
    for (const [x, y] of ring) { f0.push(vtx(x, y, z0, 0, 0, -1)); f1.push(vtx(x, y, z1, 0, 0, 1)); }
    for (let k = 0; k < m; k++) { const j = (k + 1) % m; PL.push(c0, f0[j], f0[k], c1, f1[k], f1[j]);
      const [ax, ay] = ring[k], [bx, by] = ring[j], ex = by - ay, ey = -(bx - ax), el = Math.hypot(ex, ey) || 1;
      const s0 = vtx(ax, ay, z0, ex / el, ey / el, 0), s1 = vtx(bx, by, z0, ex / el, ey / el, 0), s2 = vtx(bx, by, z1, ex / el, ey / el, 0), s3 = vtx(ax, ay, z1, ex / el, ey / el, 0); PL.push(s0, s1, s2, s0, s2, s3); }
    // the open side gets the front's detail too (bunker hatches have a wheel both sides): every leaf vertex in front of the
    // plate mirrored through it at half depth, same texture, winding reversed in the index pass below
    const UV = uv.array;
    for (let i = 0; i < n; i++) { if (!isL(i) || LP[3 * i + 2] >= z0) continue;
      const nz2 = -2 * LN[3 * i + 2], nl = Math.hypot(LN[3 * i], LN[3 * i + 1], nz2) || 1;
      MV[i] = n + AP.length / 3; AP.push(LP[3 * i], LP[3 * i + 1], z1 + (z0 - LP[3 * i + 2]) * 0.5); AN.push(LN[3 * i] / nl, LN[3 * i + 1] / nl, nz2 / nl); AU.push(UV[2 * i], UV[2 * i + 1]); }
    const cat = (A, B, k) => { const o = new Float32Array(A.length + B.length); o.set(A); o.set(B, A.length); return new THREE.BufferAttribute(o, k); };
    lpos = cat(LP, AP, 3); lnrm = cat(LN, AN, 3); luv = cat(uv.array, AU, 2); nAdd = AP.length / 3;
  }
  const out = [[], []], big = n + nAdd > 65535;
  for (const I of ixs) {
    const F = [], L = [];
    for (let t = 0; t < I.length; t += 3) { const k = (isL(I[t]) ? 1 : 0) + (isL(I[t + 1]) ? 1 : 0) + (isL(I[t + 2]) ? 1 : 0); if (k === 3) { L.push(I[t], I[t + 1], I[t + 2]); const a = MV[I[t]], b = MV[I[t + 1]], c = MV[I[t + 2]]; if (a >= 0 && b >= 0 && c >= 0) L.push(a, c, b); } else if (k === 0) F.push(I[t], I[t + 1], I[t + 2]); }   // the few that join leaf and frame (hinge webs) are left out: they would stretch as it swings
    L.push(...PL);
    const mk = (idx, p, nn, uu) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', p); g.setAttribute('normal', nn); g.setAttribute('uv', uu); g.setIndex(new THREE.BufferAttribute(big || n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); return g; };
    out[0].push(mk(F, pos, nrm, uv)); out[1].push(mk(L, lpos, lnrm, luv));
  }
  return out;
}
export async function initProps({ base = 'models/', scene, levels, cellMesh, propHook, leafHook, renderer = null, inArea = g => !!cellMesh[g], shadows = true, hold = false }) {
  const [man, bin, ph, phb] = await Promise.all([fetch(base + 'kit.json').then(r => r.json()), fetch(base + 'kit.bin').then(r => r.arrayBuffer()),
    fetch(base + 'ph.json').then(r => r.json()), fetch(base + 'ph.bin').then(r => r.arrayBuffer())]);
  const tl = new THREE.TextureLoader(), texCache = {};
  const tex = async t => { if (!t) return null; if (!texCache[t.file]) texCache[t.file] = tl.loadAsync(base + t.file).then(x => { x.colorSpace = t.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; x.anisotropy = GFXOPT.aniso; x.wrapS = x.wrapT = THREE.RepeatWrapping; return x; }); return texCache[t.file]; };
  const matOf = async m => {
    if (leafHook && m.metalMap && m.mean && m.mean < 0.15) {   // painted steel: the complex's own worn finish (box-mapped, 1 m) in CQC's colour
      const M = new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.55, metalness: 0.2, vertexColors: !!m.vc }); leafHook(M, 5); return M;
    }
    const M = new THREE.MeshStandardMaterial({ color: m.color, roughness: m.rough, metalness: m.metal, vertexColors: !!m.vc, transparent: !!m.transparent, opacity: m.opacity ?? 1,
      map: await tex(m.map), normalMap: await tex(m.normalMap), roughnessMap: await tex(m.roughMap), metalnessMap: await tex(m.metalMap) });
    if (m.ns && M.normalMap) M.normalScale.set(m.ns[0], m.ns[1]);
    if (M.metalnessMap) M.metalness = 0.45;              // no reflection probes here: full metal reads black
    if (m.metalMap && m.mean && m.mean < 0.15) {          // painted-steel scans are stored dark (CQC tints them under brighter light):
      const c = M.color, l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, k = 0.26 / Math.max(1e-3, l * m.mean);   // bring the albedo to ~0.26
      c.multiplyScalar(Math.min(k, 12));
    }
    if (m.transparent) M.depthWrite = false;
    propHook(M); return M;
  };
  const partGeo = (part, o, n) => {
    const g = new THREE.BufferGeometry(), f = new Float32Array(bin, o, n * (6 + (part.uv ? 2 : 0) + (part.col ? 3 : 0)));
    g.setAttribute('position', new THREE.BufferAttribute(f.subarray(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(f.subarray(n * 3, n * 6), 3));
    if (part.uv) g.setAttribute('uv', new THREE.BufferAttribute(f.subarray(n * 6, n * 8), 2));
    if (part.col) g.setAttribute('color', new THREE.BufferAttribute(f.subarray(n * (part.uv ? 8 : 6), n * (part.uv ? 11 : 9)), 3));
    return g;
  };

  // Poly Haven props (tools/import_polyhaven.mjs): indexed, near + far index lists over one vertex set, ARM texture
  // (R occlusion, G roughness, B metal) shared by the three maps that read it; glTF textures are not flipped
  // ---- texture streaming. Materials start on 1-px placeholders (same shader as the real maps, so swapping never
  // recompiles); a kind's textures load at half size (ph/q/) once one of its rooms is in the area (inArea: the room
  // you are in, the rooms one door away, or a room drawn; so they are there before you see it), go to full size (ph/) while one of its instances is seen within HI_D, and are
  // freed again when you are gone (FREE_T s with no room of it built). Finished loads are applied one kind per frame
  // with the GPU upload done there (renderer.initTexture), so a room never brings a burst of uploads into one frame.
  // ?tex=half: never full size; ?tex=full: full size from the start, no streaming down.
  const TQ = new URLSearchParams(location.search).get('tex'), HI_D = 3.5, FREE_T = 12, NEAR_HOLD = 5;
  const px = (r, g, b, srgb) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const PLH = { map: px(150, 150, 150, true), normalMap: px(128, 128, 255), arm: px(255, 255, 0), emissiveMap: px(0, 0, 0, true) };
  const store = new Map();                              // file -> { p: Promise<Texture>, n: refs, t }
  // KTX2 (Basis ETC1S, tools/ktx2_props.mjs): transcoded to the GPU's own compressed format (ASTC / ETC2 on Quest,
  // BC on PC), so a texture stays compressed in GPU memory: about 4-6x less than a decoded JPEG. A file that fails
  // (or ?ktx2=off, or no renderer) falls back to the JPEG / PNG.
  const KQ = new URLSearchParams(location.search).get('ktx2');
  let kl = null;
  if (renderer && KQ !== 'off') try { kl = new KTX2Loader().setTranscoderPath(new URL('../cqc/vendor/three/examples/jsm/libs/basis/', import.meta.url).href).detectSupport(renderer); } catch (e) { console.warn('ktx2', e); }
  const finishTex = (x, srgb) => { x.flipY = false; x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; x.anisotropy = GFXOPT.aniso; x.wrapS = x.wrapT = THREE.RepeatWrapping; x.needsUpdate = true; return x; };
  // itch.io build (tools/itch/build.mjs): ph/ and ph/q/ KTX2 files packed one file per prop kind (itch allows 1000 files):
  // PHPACK names the index (file -> [pack, offset, length]); a pack is fetched once and dropped a few seconds after.
  const PHPACK = null;
  let packIx = null; const packBuf = new Map();
  const packUrl = async (f) => {
    if (!packIx) packIx = fetch(base + PHPACK).then(r => r.json());
    const e = (await packIx)[f]; if (!e) throw new Error('not packed: ' + f);
    let p = packBuf.get(e[0]); if (!p) { p = fetch(base + e[0]).then(r => r.arrayBuffer()); packBuf.set(e[0], p); setTimeout(() => packBuf.delete(e[0]), 8000); }
    return URL.createObjectURL(new Blob([new Uint8Array(await p, e[1], e[2])]));
  };
  const loadPacked = (f, srgb) => packUrl(f.replace(/\.(jpg|png)$/, '.ktx2')).then(u => kl.loadAsync(u).then(x => { URL.revokeObjectURL(u); return finishTex(x, srgb); }, e => { URL.revokeObjectURL(u); throw e; }));
  const loadTex = (f, srgb) => PHPACK && kl ? loadPacked(f, srgb) : kl ? kl.loadAsync(base + f.replace(/\.(jpg|png)$/, '.ktx2')).then(x => finishTex(x, srgb), () => tl.loadAsync(base + f).then(x => finishTex(x, srgb)))
    : tl.loadAsync(base + f).then(x => finishTex(x, srgb));
  const texGet = (f, srgb) => { let e = store.get(f); if (!e) { e = { n: 0, t: null }; e.p = loadTex(f, srgb).then(x => { e.t = x; return x; }, err => { if (store.get(f) === e) store.delete(f); throw err; }); store.set(f, e); } e.n++; return e.p; };   // a failed fetch is not kept: the next ask loads it again
  const texDrop = f => { const e = store.get(f); if (!e || --e.n > 0) return; store.delete(f); e.p.then(x => x.dispose(), () => {}); };
  const fileAt = (f, lvl) => lvl === 2 ? f : f.replace(/^ph\//, 'ph/q/');
  const phMat = m => {
    let M;
    if (m.glass) M = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false });
    else {
      M = new THREE.MeshStandardMaterial({ color: new THREE.Color(m.color[0], m.color[1], m.color[2]), map: m.map ? PLH.map : null, normalMap: m.normalMap ? PLH.normalMap : null,
        roughnessMap: m.arm ? PLH.arm : null, metalnessMap: m.arm ? PLH.arm : null, aoMap: m.arm ? PLH.arm : null, roughness: m.rough, metalness: m.metal, alphaTest: m.cut ? 0.5 : 0, side: m.cut ? THREE.DoubleSide : THREE.FrontSide });
      if (m.emissive) { M.emissiveMap = PLH.emissiveMap; M.emissive.setRGB(1, 1, 1); M.emissiveIntensity = 4; }
      M.userData.slots = [['map', m.map, true], ['normalMap', m.normalMap, false], ['arm', m.arm, false], ['emissiveMap', m.emissive, true]].filter(x => x[1]);
    }
    propHook(M); return M;
  };
  const assign = (M, slot, t) => { if (slot === 'arm') M.roughnessMap = M.metalnessMap = M.aoMap = t; else M[slot] = t; };
  const applyQ = []; let lvl0Changed = false; const lvl0Kinds = [];                                    // { G, lvl, tex: [[M, slot, file, texture]] } ready to go on
  function texLevel(G, lvl) {                           // ask for a level; loads run in the background
    if (G.wantLvl === lvl || (G.failT && performance.now() < G.failT)) return; G.wantLvl = lvl;
    if (lvl === 0) { applyQ.push({ G, lvl: 0, tex: [] }); return; }
    if (lvl === 2 && G.lvl === 0 && !G.half) load(G, 1);  // nothing shown yet: the half size comes first (small, quick), so a kind is never missing while its full size loads
    load(G, lvl);
  }
  const keep = (G, lvl) => G.wantLvl === lvl || (lvl === 1 && G.lvl === 0 && G.wantLvl === 2);
  function load(G, lvl) {
    if (lvl === 1) G.half = true;
    const jobs = [];
    for (const M of G.mats) for (const [slot, f, srgb] of M.userData.slots) { const ff = fileAt(f, lvl); jobs.push(texGet(ff, srgb).then(t => [M, slot, ff, t])); }
    Promise.allSettled(jobs).then(rs => {
      if (lvl === 1) G.half = false;
      if (rs.every(r => r.status === 'fulfilled')) { const tex = rs.map(r => r.value); if (keep(G, lvl)) applyQ.push({ G, lvl, tex }); else for (const [, , ff] of tex) texDrop(ff); return; }
      for (const r of rs) if (r.status === 'fulfilled') texDrop(r.value[2]);   // a network blip: let go of what did load, ask again in a few seconds
      console.warn('prop textures', G.kind, (rs.find(r => r.status === 'rejected') || {}).reason);
      G.fails = (G.fails || 0) + 1; G.failT = performance.now() + Math.min(30000, 2000 * G.fails); if (G.wantLvl === lvl) G.wantLvl = G.lvl;
    });
  }
  function applyOne() {                                 // kinds not shown yet first, then upgrades; up to ~3 ms of uploads a frame
    const t0 = performance.now();
    for (let k = 0; k < (hold ? 2 : 6) && applyQ.length && performance.now() - t0 < 3; k++) applyNext();
  }
  function applyNext() {
    let i = 0; for (let j = 0; j < applyQ.length; j++) if (applyQ[j].G.lvl === 0 && applyQ[j].lvl > 0) { i = j; break; }
    const a = applyQ.splice(i, 1)[0];
    const { G, lvl, tex } = a;
    if (!keep(G, lvl) || (lvl === 1 && G.lvl === 2)) { for (const [, , ff] of tex) texDrop(ff); return; }
    for (const [M, slot, , t] of tex) { if (renderer) renderer.initTexture(t); assign(M, slot, t); }
    if (lvl === 0) for (const M of G.mats) for (const [slot] of M.userData.slots) assign(M, slot, PLH[slot]);
    for (const ff of G.files) texDrop(ff);
    if ((G.lvl === 0) !== (lvl === 0)) { lvl0Changed = true; lvl0Kinds.push(G); }   // things held by this kind repack too
    G.files = tex.map(x => x[2]); G.lvl = lvl; G.dirty = true;
  }
  const phGeos = part => {
    const pos = new THREE.BufferAttribute(new Float32Array(phb, part.pos, part.nv * 3), 3), nrm = new THREE.BufferAttribute(new Float32Array(phb, part.nrm, part.nv * 3), 3), uv = new THREE.BufferAttribute(new Float32Array(phb, part.uv, part.nv * 2), 2);
    if (part.mat && part.mat.name === 'Bunker_Door') { const ix = [part.near, part.far].map(l => part.i16 ? new Uint16Array(phb, l.o, l.n) : new Uint32Array(phb, l.o, l.n)); const [fr, lf] = hatchSplit(part, pos, nrm, uv, ix); part._leaf = lf; return fr; }
    return [part.near, part.far].map(l => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', nrm); g.setAttribute('uv', uv);
      g.setIndex(new THREE.BufferAttribute(part.i16 ? new Uint16Array(phb, l.o, l.n) : new Uint32Array(phb, l.o, l.n), 1)); return g; });
  };

  // instances per kind, in level order
  const inst = {};
  for (const lv of levels) (lv.props || []).forEach((pr, i) => {
    if (pr.k === 'ext' || pr.npc) return;   // animated characters are drawn by zc-npc.mjs
    const L = lv.baked && lv.propLight && lv.propLight[i] ? lv.propLight[i] : [0.6, 0.15];
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(pr.n[0], pr.n[1]) + (pr.rot || 0)).setPosition(pr.p[0], pr.p[1], pr.p[2]);
    const q = { pr, g: lv.base + pr.ci, L, m, a: 0, tgt: 0, on: false, far: false, pos: new THREE.Vector3(pr.p[0], pr.p[1], pr.p[2]) };
    (inst[pr.k] ||= []).push(q); (lv.propQ ||= [])[i] = q;
  });
  for (const lv of levels) if (lv.propQ) lv.propQ.forEach(q => { if (q && q.pr.par !== undefined) q.pq = lv.propQ[q.pr.par] || null; });   // things on a shelf / desk / bed: drawn only once their holder is
  const groups = [];                                     // { kind, list, meshes: [{ near, far, pose }] }
  const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  // Each mesh draws only its visible instances, packed at the front (count = how many): hidden ones cost nothing.
  const mkMesh = (geo, mat, list, far = false) => { const pl = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 2), 2); pl.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aPL', pl); geo.setAttribute('aLeaf', pl);
    const im = new THREE.InstancedMesh(geo, mat, list.length); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = !far && shadows; im.receiveShadow = !far && shadows; im.userData.pl = pl; im.matrixAutoUpdate = false; scene.add(im); return im; };   // 4.14: at identity, never moves
  for (const [k, list] of Object.entries(inst)) {
    const G = { kind: k, list, meshes: [] };
    if (k === 'locker') {
      const src = man.protos.locker.parts.find(p => p.mat.map), mat = await matOf(Object.assign({}, src.mat, { vc: true }));
      const geos = lockerGeos();
      G.meshes.push({ near: mkMesh(geos.body, mat, list), pose: null });
      const dmat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.9 }); propHook(dmat);
      geos.doors.forEach((dg, di) => {
        const pose = (q, out) => out.multiplyMatrices(q.m, _t.makeTranslation(dg.x, 0, LK.d / 2)).multiply(_r.makeRotationY((di ? -1 : 1) * -q.a * 1.75));
        G.meshes.push({ near: mkMesh(dg.body, mat, list), pose }, { near: mkMesh(dg.slots, dmat, list), pose });
      });
    } else if (ph.protos[k]) {
      for (const part of ph.protos[k].parts) { const mat = phMat(part.mat), [gn, gf] = phGeos(part); if (part._leaf) mat.side = THREE.DoubleSide;   // the vault hatch: both faces
        G.meshes.push({ near: mkMesh(gn, mat, list), far: mkMesh(gf, mat, list, true), pose: null });
        if (part._leaf) { const pose = (q, out) => out.multiplyMatrices(q.m, _t.makeTranslation(HATCH.hx, 0, HATCH.hz)).multiply(_r.makeRotationY(q.ha || 0));   // the vault hatch's leaf about its hinge
          G.meshes.push({ near: mkMesh(part._leaf[0], mat, list), far: mkMesh(part._leaf[1], mat, list, true), pose }); } }
      G.mats = [...new Set(G.meshes.map(x => x.near.material))].filter(M => M.userData.slots && M.userData.slots.length);
    } else {
      const P = man.protos[KIND[k]]; if (!P) continue;
      for (const part of P.parts) {
        const mat = await matOf(part.mat), near = mkMesh(partGeo(part, part.o, part.n), mat, list);
        const far = part.lod ? (part.lod.n ? mkMesh(partGeo(part, part.lod.o, part.lod.n), mat, list, true) : 'none') : null;
        const hz = P.min[2], hy = P.max[1];
        const pose = part.lid ? (q, out) => out.multiplyMatrices(q.m, _t.makeTranslation(0, hy, hz)).multiply(_r.makeRotationX(-q.a * 1.85)).multiply(_m.makeTranslation(0, -hy, -hz)) : null;
        G.meshes.push({ near, far, pose });
      }
    }
    G.mats ||= []; G.lvl = G.mats.length ? 0 : 2; G.wantLvl = G.lvl; G.files = []; G.tSeen = -1e9; G.tNear = -1e9;
    for (const q of list) q.G = G;
    groups.push(G);
  }
  const _o = new THREE.Matrix4();
  function pack(G) {                                    // rewrite every mesh of the group: visible instances first
    for (const M of G.meshes) for (const [im, want] of [[M.near, 0], [M.far, 1]]) {
      if (!im || im === 'none') continue;
      let n = 0; const pl = im.userData.pl;
      for (let i = 0; i < G.list.length; i++) {
        const q = G.list[i]; if (!q.on || !q.vis || G.lvl === 0 || (q.pq && q.pq.G && q.pq.G.lvl === 0)) continue;   // textures (its own or its holder's) not in yet: not drawn
        const lvl = M.far ? (q.far ? 1 : 0) : 0; if (lvl !== want) continue;
        im.setMatrixAt(n, M.pose ? M.pose(q, _o) : q.m); pl.setXY(n, q.L[0], q.L[1]); n++;
      }
      im.count = n; im.visible = n > 0;
      if (n) { const A = im.instanceMatrix; A.clearUpdateRanges(); A.addUpdateRange(0, n * 16); A.needsUpdate = true; pl.clearUpdateRanges(); pl.addUpdateRange(0, n * 2); pl.needsUpdate = true; }   // 4.14: only the packed part goes up
    }
  }
  let acc = 0;
  // bounding sphere per instance (kind's size, centre half way up), for frustum and distance culling
  for (const G of groups) {
    const P = ph.protos[G.kind], K = man.protos[KIND[G.kind]], sz = P ? P.size : K ? [K.max[0] - K.min[0], K.max[1] - K.min[1], K.max[2] - K.min[2]] : [LK.w, LK.h, LK.d];
    const r = 0.5 * Math.hypot(sz[0], sz[1], sz[2]), cy = (K ? (K.max[1] + K.min[1]) / 2 : sz[1] / 2), cz = P && P.wall ? sz[2] / 2 : 0;
    G.cull = r < 0.3 ? 22 : 1e9;                          // small things are not drawn past 22 m
    for (const q of G.list) { q.sph = new THREE.Sphere(new THREE.Vector3(0, cy, cz).applyMatrix4(q.m), r + 0.05); q.r = r; q.vis = false; }
  }
  for (const G of groups) for (const q of G.list) if (q.pq && q.pq.G && q.pq.G !== G) (q.pq.G.dep ||= new Set()).add(G);   // groups drawn only once a holder kind is in
  const FR = new THREE.Frustum(), _pm = new THREE.Matrix4();
  // open / close animation; every 0.2 s which cells are drawn, the detail level and screen size (under ~0.4 % of the
  // distance across, about 4 px in the headset: not drawn); every frame what is seen: vis(cell, sphere) = the portal
  // rect test (index.html), else the view frustum. Instances not seen are not packed, so they cost nothing.
  let T = 0;
  function tick(dt, cam, camera, vis) {
    acc += dt; T = performance.now() / 1000; const full = acc > 0.2; if (full) acc = 0;   // T: real seconds (frame time stalls when frames are slow)
    applyOne(); if (lvl0Changed) { lvl0Changed = false; for (const K of lvl0Kinds) { K.dirty = true; if (K.dep) for (const G of K.dep) G.dirty = true; } lvl0Kinds.length = 0; }   // 4.14: only the kind and what it holds (was every group)
    if (camera && !vis) FR.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const G of groups) {
      let ch = false;
      for (let i = 0; i < G.list.length; i++) {
        const q = G.list[i];
        if (q.a !== q.tgt) { const s = Math.sign(q.tgt - q.a) * dt * 1.6; q.a = Math.abs(q.tgt - q.a) <= Math.abs(s) ? q.tgt : q.a + s; ch = true; }
        if (full) { const d = q.pos.distanceTo(cam), on = !!(cellMesh[q.g] && cellMesh[q.g].visible) && d < G.cull && q.r > d * 0.0025, far = d > LOD_D0 * OPT.lod && q.a === 0 && q.tgt === 0; if (on !== q.on || far !== q.far) { q.on = on; q.far = far; ch = true; } }
        if (q.on) { const v = vis ? vis(q.g, q.sph) : !camera || FR.intersectsSphere(q.sph); if (v !== q.vis) { q.vis = v; ch = true; } }
      }
      if (full && G.mats.length) {                        // texture level for this kind
        let built = false, near = false;
        for (const q of G.list) { if (!built && inArea(q.g)) built = true; if (q.on && q.vis && q.pos.distanceTo(cam) < HI_D + q.r) { near = true; break; } }
        if (built || near) G.tSeen = T; if (near) G.tNear = T;
        const lvl = TQ === 'full' ? (T - G.tSeen < FREE_T ? 2 : 0) : T - G.tNear < NEAR_HOLD && TQ !== 'half' ? 2 : T - G.tSeen < FREE_T ? 1 : 0;
        texLevel(G, hold ? Math.max(lvl, G.wantLvl || 0) : lvl);   // hold (CQC): a level once loaded stays (no freeing, no full-to-half swaps: they re-uploaded all the time)
      }
      if (G.dirty) { G.dirty = false; ch = true; }
      if (ch) pack(G);
    }
  }
  // E / trigger: open or close the nearest openable in front of you (crate lid, locker doors)
  const _v = new THREE.Vector3();
  function use(pos, fwd) {
    let best = null, bd = 1e9;
    for (const G of groups) for (const q of G.list) {
      if (!q.pr.open || !q.on) continue;
      const top = G.kind === 'locker' ? 1.1 : (G.kind === 'crateA' ? 0.6 : 0.45);
      _v.set(q.pr.p[0], q.pr.p[1] + top * 0.7, q.pr.p[2]).sub(pos); const d = _v.length(); if (d > 1.9) continue;
      const c = _v.dot(fwd) / d; if (c < 0.75) continue;
      const s = d * (2 - c); if (s < bd) { bd = s; best = q; }
    }
    if (!best) return false;
    best.tgt = best.tgt > 0.5 ? 0 : 1; return true;
  }
  // a Poly Haven / imported prototype for drawing elsewhere (index.html: the stair-door leaves): near + far geometry and material per part
  const proto = async k => { const P = ph.protos[k]; if (!P) return null; const parts = [];
    const mats = [];
    for (const part of P.parts) { const [geo, far] = phGeos(part), mat = phMat(part.mat); parts.push({ geo, far, mat }); if (mat.userData.slots) mats.push(mat); }
    const lvl = TQ === 'half' || (!kl && /OculusBrowser|Quest|Pico|Android/i.test(navigator.userAgent)) ? 1 : 2;   // kept loaded (stair doors are everywhere); half on a headset without KTX2
    await Promise.all(mats.flatMap(M => M.userData.slots.map(([slot, f, srgb]) => texGet(fileAt(f, lvl), srgb).then(t => assign(M, slot, t)))));
    return { parts, size: P.size }; };
  const texDebug = k => { const G = groups.find(G => G.kind === k); return G && { lvl: G.lvl, want: G.wantLvl, T, tSeen: G.tSeen, tNear: G.tNear, inArea: G.list.filter(q => inArea(q.g)).map(q => q.g).slice(0, 5) }; };
  const texStats = () => ({ files: store.size, levels: Object.fromEntries(groups.filter(G => G.mats.length).map(G => [G.kind, G.lvl])) });
  const hatch = (ang) => { for (const G of groups) if (G.kind === 'bunkerdoor') for (const q of G.list) if (q.ha !== ang) { q.ha = ang; G.dirty = true; } };   // the vault door's angle (rad, + = open)
  const warm = (lvl = 1) => { for (const G of groups) if (G.mats.length) texLevel(G, Math.max(lvl, G.wantLvl || 0)); };   // every kind loaded ahead (CQC: in the safe room)
  const pending = () => applyQ.length;
  const opens = []; for (const G of groups) for (const q of G.list) if (q.pr.open) opens.push(q);   // openables in a fixed order (multiplayer sync)
  return { opens, tick, use, proto, texStats, texDebug, warm, pending, hatch, setLod: k => { OPT.lod = k; }, count: Object.fromEntries(Object.entries(inst).map(([k, v]) => [k, v.length])) };
}
