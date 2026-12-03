// Furniture from levels' props (zc-build furnishing): CQC's crates, air handler and wall grilles (models/kit.*, exported
// from the CQC kit), and openable steel lockers built here with CQC's locker finish. One InstancedMesh per part and
// detail level; an instance is drawn only while its cell is drawn, at full detail within LOD_D, simplified beyond.
// Crate lids and locker doors are separate parts posed per instance: use() opens / closes the one you look at.
import * as THREE from 'three';

const LOD_D = 5.0, KIND = { crateA: 'crateA', crateC: 'crateC', crateD: 'crateD', vent: 'vent', ahu: 'plant' };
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

export async function initProps({ base = 'models/', scene, levels, cellMesh, propHook, leafHook }) {
  const man = await (await fetch(base + 'kit.json')).json(), bin = await (await fetch(base + 'kit.bin')).arrayBuffer();
  const tl = new THREE.TextureLoader(), texCache = {};
  const tex = async t => { if (!t) return null; if (!texCache[t.file]) texCache[t.file] = tl.loadAsync(base + t.file).then(x => { x.colorSpace = t.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; x.anisotropy = 8; x.wrapS = x.wrapT = THREE.RepeatWrapping; return x; }); return texCache[t.file]; };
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

  // instances per kind, in level order
  const inst = {};
  for (const lv of levels) (lv.props || []).forEach((pr, i) => {
    if (pr.k === 'ext') return;
    const L = lv.baked && lv.propLight && lv.propLight[i] ? lv.propLight[i] : [0.6, 0.15];
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(pr.n[0], pr.n[1])).setPosition(pr.p[0], pr.p[1], pr.p[2]);
    (inst[pr.k] ||= []).push({ pr, g: lv.base + pr.ci, L, m, a: 0, tgt: 0, on: false, far: false, pos: new THREE.Vector3(pr.p[0], pr.p[1], pr.p[2]) });
  });
  const groups = [];                                     // { kind, list, meshes: [{ near, far, pose }] }
  const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  // Each mesh draws only its visible instances, packed at the front (count = how many): hidden ones cost nothing.
  const mkMesh = (geo, mat, list) => { const pl = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 2), 2); pl.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aPL', pl); geo.setAttribute('aLeaf', pl);
    const im = new THREE.InstancedMesh(geo, mat, list.length); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.frustumCulled = false; im.castShadow = true; im.userData.pl = pl; scene.add(im); return im; };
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
    } else {
      const P = man.protos[KIND[k]]; if (!P) continue;
      for (const part of P.parts) {
        const mat = await matOf(part.mat), near = mkMesh(partGeo(part, part.o, part.n), mat, list);
        const far = part.lod ? (part.lod.n ? mkMesh(partGeo(part, part.lod.o, part.lod.n), mat, list) : 'none') : null;
        const hz = P.min[2], hy = P.max[1];
        const pose = part.lid ? (q, out) => out.multiplyMatrices(q.m, _t.makeTranslation(0, hy, hz)).multiply(_r.makeRotationX(-q.a * 1.85)).multiply(_m.makeTranslation(0, -hy, -hz)) : null;
        G.meshes.push({ near, far, pose });
      }
    }
    groups.push(G);
  }
  const _o = new THREE.Matrix4();
  function pack(G) {                                    // rewrite every mesh of the group: visible instances first
    for (const M of G.meshes) for (const [im, want] of [[M.near, 0], [M.far, 1]]) {
      if (!im || im === 'none') continue;
      let n = 0; const pl = im.userData.pl;
      for (let i = 0; i < G.list.length; i++) {
        const q = G.list[i]; if (!q.on) continue;
        const lvl = M.far ? (q.far ? 1 : 0) : 0; if (lvl !== want) continue;
        im.setMatrixAt(n, M.pose ? M.pose(q, _o) : q.m); pl.setXY(n, q.L[0], q.L[1]); n++;
      }
      im.count = n; im.instanceMatrix.needsUpdate = true; pl.needsUpdate = true;
    }
  }
  let acc = 0;
  function tick(dt, cam) {
    acc += dt; const full = acc > 0.2; if (full) acc = 0;
    for (const G of groups) {
      let ch = false;
      for (let i = 0; i < G.list.length; i++) {
        const q = G.list[i];
        if (q.a !== q.tgt) { const s = Math.sign(q.tgt - q.a) * dt * 1.6; q.a = Math.abs(q.tgt - q.a) <= Math.abs(s) ? q.tgt : q.a + s; ch = true; }
        if (full) { const on = !!(cellMesh[q.g] && cellMesh[q.g].visible), far = q.pos.distanceTo(cam) > LOD_D && q.a === 0 && q.tgt === 0; if (on !== q.on || far !== q.far) { q.on = on; q.far = far; ch = true; } }
      }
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
  return { tick, use, count: Object.fromEntries(Object.entries(inst).map(([k, v]) => [k, v.length])) };
}
