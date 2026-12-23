// Cockpit controls that move: the three floor-hinged pedals (clutch / brake / gas), the hydraulic
// handbrake and the sequential shift lever. The car GLBs bake them into the one 'interior' mesh, so at
// load they are found in it by connected component (each part = the components whose bounds lie in
// its box, see SPEC) and tagged per vertex (aCtl = part number); they stay in the interior's draw call and
// the interior material's vertex shader moves each part by its pivot's matrix (uCtl[part], 0 = at rest),
// so the five parts cost no extra draws. Each part has a pivot group at its hinge (grip points, VR).
//
//   const ctl = buildControls('fabia', interiorMesh, modelGroup);   // null if the car has no spec
//   ctl.update(dt, veh);                       // after the vehicle step: pedals from veh.in, lever from shifts
//   ctl.grip('handbrake', outWorld);           // the knob (levers) / pad centre (pedals) in world space
//   ctl.hold.handbrake = 0.6; ctl.hold.shifter = -0.4;   // VR: a hand drives the lever (null = released)
//
// Sequential box: pull back = upshift, push forward = downshift (the real rally pattern); shiftPrefs.pullUp
// = false swaps it (the 'Sequential gear lever' setting, Controls tab; the VR pause panel changes the same
// setting: src/ui/settings.js mirrors it into the VR options).
import * as THREE from 'three';
import { settings, onSettings } from '../ui/settings.js';

// Model frame (metres, ground at y = 0, x = left, z = forward). Boxes enclose each part's components;
// pedals keep only components that reach above minY (the hinge brackets under them stay in the floor).
// travel: rad about the car's x axis at full input (+ = top moves forward).
const SPEC = {
  fabia: {
    gas: { box: [0.215, 0.26, 0.775, 0.285, 0.47, 0.845], minY: 0.33, travel: 0.32 },
    brake: { box: [0.3, 0.26, 0.775, 0.4, 0.47, 0.845], minY: 0.33, travel: 0.16 },
    clutch: { box: [0.415, 0.26, 0.775, 0.48, 0.47, 0.845], minY: 0.33, travel: 0.34 },
    handbrake: { box: [-0.02, 0.33, 0.18, 0.012, 0.83, 0.262], travel: -0.42, lever: true },
    shifter: { box: [0.035, 0.33, 0.22, 0.08, 0.87, 0.3], travel: 0.17, lever: true },
  },
};
export const shiftPrefs = { pullUp: settings.seqPull !== false };
onSettings((k, v) => { if (k === 'seqPull') shiftPrefs.pullUp = v !== false; });

// connected components of an indexed mesh (by shared vertex index), each with its local-space bounds
const compCache = new WeakMap();
function components(geo) {
  if (compCache.has(geo)) return compCache.get(geo);
  const idx = geo.index.array, n = geo.attributes.position.count, par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]), b = find(idx[t + 1]), c = find(idx[t + 2]); par[b] = a; par[find(c)] = a; }
  const root = new Int32Array(n); for (let i = 0; i < n; i++) root[i] = find(i);
  compCache.set(geo, root); return root;
}

// Split once per source geometry (all instances of the car share the result).
const splitCache = new WeakMap();
function split(mesh, spec) {
  const geo = mesh.geometry;
  if (splitCache.has(geo)) return splitCache.get(geo);
  let out = null;
  if (geo.index && !geo.groups.length) {
    const root = components(geo), pos = geo.attributes.position, n = pos.count, M = mesh.matrix, v = new THREE.Vector3();
    const P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
    const bb = new Map();   // component -> [minx, miny, minz, maxx, maxy, maxz]
    for (let i = 0; i < n; i++) {
      const r = root[i]; let b = bb.get(r); if (!b) bb.set(r, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
      for (let k = 0; k < 3; k++) { const x = P[i * 3 + k]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; }
    }
    const owner = new Map();   // component -> part name
    for (const [r, b] of bb) for (const [name, s] of Object.entries(spec)) {
      const B = s.box; if (b[0] >= B[0] && b[1] >= B[1] && b[2] >= B[2] && b[3] <= B[3] && b[4] <= B[4] && b[5] <= B[5] && (s.minY == null || b[4] > s.minY)) { owner.set(r, name); break; }
    }
    const idx = geo.index.array, keep = [], tris = Object.fromEntries(Object.keys(spec).map(k => [k, []]));
    for (let t = 0; t < idx.length; t += 3) { const o = owner.get(root[idx[t]]); (o ? tris[o] : keep).push(idx[t], idx[t + 1], idx[t + 2]); }
    if (Object.values(tris).every(a => a.length)) {
      // the whole interior, each vertex tagged with its part (0: static)
      const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
      const tag = new Uint8Array(n); Object.values(tris).forEach((list, j) => { for (const i of list) tag[i] = j + 1; });
      g.setAttribute('aCtl', new THREE.BufferAttribute(tag, 1)); g.setIndex(geo.index); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
      out = { interior: g, parts: {} };
      for (const [name, list] of Object.entries(tris)) {
        // hinge = the lowest vertices of the part, grip = its highest (lever knob / pedal pad top)
        let y0 = 1e9, y1 = -1e9; for (const i of list) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
        const lo = new THREE.Vector3(), hi = new THREE.Vector3(); let nl = 0, nh = 0;
        for (const i of new Set(list)) { const y = P[i * 3 + 1]; if (y < y0 + 0.02) { lo.x += P[i * 3]; lo.y += y; lo.z += P[i * 3 + 2]; nl++; } if (y > y1 - (spec[name].lever ? 0.04 : 0.09)) { hi.x += P[i * 3]; hi.y += y; hi.z += P[i * 3 + 2]; nh++; } }
        lo.divideScalar(nl); hi.divideScalar(nh);
        out.parts[name] = { pivot: lo, grip: hi };
      }
    } else console.warn('car controls: a part was not found in the interior mesh', Object.fromEntries(Object.entries(tris).map(([k, a]) => [k, a.length / 3])));
  }
  splitCache.set(geo, out); return out;
}

export function buildControls(id, interior, model) {
  const spec = SPEC[id]; if (!spec || !interior?.isMesh) return null;
  const s = split(interior, spec); if (!s) return null;
  interior.geometry = s.interior;
  // uCtl[k] (interior mesh frame) = Mi^-1 * pivot.matrix * T(-hinge) * Mi, Mi = the interior's own matrix
  const parts = {}, Mi = interior.matrix.clone(), Minv = Mi.clone().invert(), uCtl = [new THREE.Matrix4()], list = [];
  for (const [name, p] of Object.entries(s.parts)) {
    const pivot = new THREE.Group(); pivot.name = 'ctl-' + name; pivot.position.copy(p.pivot); model.add(pivot);
    const P = parts[name] = { pivot, grip: p.grip.clone().sub(p.pivot), travel: spec[name].travel, a: 0, toHinge: new THREE.Matrix4().makeTranslation(-p.pivot.x, -p.pivot.y, -p.pivot.z).multiply(Mi) };
    uCtl.push(new THREE.Matrix4()); list.push(P);
  }
  const mat = interior.material, prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.() || '';
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r); sh.uniforms.uCtl = { value: uCtl };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float aCtl; uniform mat4 uCtl[${uCtl.length}];`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat4 ctlM = uCtl[int(aCtl + 0.5)]; objectNormal = mat3(ctlM) * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (ctlM * vec4(transformed, 1.0)).xyz;');
  };
  mat.customProgramCacheKey = () => prevKey + 'ctl' + uCtl.length;
  const pose = () => list.forEach((P, j) => { P.pivot.updateMatrix(); uCtl[j + 1].copy(Minv).multiply(P.pivot.matrix).multiply(P.toHinge); });
  const hold = { handbrake: null, shifter: null };
  let prevGear = null, kick = 0, kickT = 0, handT = 0, parkT = 0;   // handT: the animated right hand stays on the lever a moment after a shift
  const pedal = (p, v, k) => { p.a += (v - p.a) * k; p.pivot.rotation.x = p.a * p.travel; };
  return {
    parts, hold, shiftPrefs,
    // world position of a part's grip point (lever knob / pedal pad), at the part's current angle
    grip(name, out = new THREE.Vector3()) { const p = parts[name]; p.pivot.updateWorldMatrix(true, false); return out.copy(p.grip).applyMatrix4(p.pivot.matrixWorld); },
    update(dt, veh) {
      const I = veh.in || {}, k = 1 - Math.exp(-dt * 22);
      // auto clutch (vehicle.js): the left foot holds the pedal down while the clutch is open (standstill, launch)
      const clutch = Math.max(1 - (veh.clutch ?? 1), 1 - (I.clutch ?? 1)) * (veh.gear === 1 ? 0 : 1);
      pedal(parts.gas, I.throttle || 0, k); pedal(parts.brake, I.brake || 0, k); pedal(parts.clutch, clutch, k);   // no per-frame arrays
      // standing still the brake pedal holds the car: a driver waiting for the start has pulled the handbrake, let go of the
      // lever and put his hand back on the wheel
      const hb = parts.handbrake; parkT = (I.handbrake || 0) > 0.05 && Math.abs(veh.speed || 0) < 0.5 ? parkT + dt : 0;
      const hv = hold.handbrake ?? (parkT > 0.6 ? 0 : I.handbrake || 0);
      hb.a += (hv - hb.a) * (hold.handbrake != null ? 1 : k); hb.pivot.rotation.x = hb.a * hb.travel;
      // shifter: a manual shift flicks it to the end of its travel and the spring brings it back
      const sh = parts.shifter;
      if (prevGear != null && veh.gear !== prevGear && !veh.auto && hold.shifter == null) { kick = (veh.gear > prevGear ? -1 : 1) * (shiftPrefs.pullUp ? 1 : -1); kickT = 0.11; handT = 0.5; }
      prevGear = veh.gear;
      let want = 0; handT = Math.max(0, handT - dt); if (kickT > 0) { kickT -= dt; want = kick; }
      if (hold.shifter != null) want = hold.shifter;
      sh.a += (want - sh.a) * (hold.shifter != null ? 1 : 1 - Math.exp(-dt * (kickT > 0 ? 40 : 14)));
      sh.pivot.rotation.x = sh.a * sh.travel;
      pose();
    },
    // where the right hand is wanted by the animation: 'shifter' during a shift, 'handbrake' while pulled
    get busy() { return handT > 0 || Math.abs(parts.shifter.a) > 0.25 ? 'shifter' : parts.handbrake.a > 0.08 ? 'handbrake' : null; },
  };
}

// ---- the driver's door (getting in, src/ui/entry.js): the GLBs have no door node, so the door is found in the
// paint / body / glass / interior meshes like the levers above: every connected component (a single triangle in
// the unwelded paint and glass) with all its vertices inside the door's side outline and outboard of `x` is
// tagged (aDoor = 1). The shader turns tagged vertices about the hinge by one world matrix (uDoorW: identity when
// shut), so the door costs no extra draw call and the Quest cockpit masks (triangle lists) still match.
// Model frame: x left, z forward, ground y = 0. poly: the door's side outline [z, y]; skip: boxes left out (the
// door mirror housing, which carries no door glass of its own); hinge: [x, z] of the front hinge line;
// open: rad at full opening (the rear edge swings outward); tumble: [y0, k] the side glass and its frame lean in
// above the waist (y0), so the outboard limit moves in by k per metre above it (the window frame and glass swing
// with the door).
const DOOR = {
  fabia: { side: 1, x: 0.655, poly: [[0.845, 0.24], [0.845, 0.9], [0.8, 0.93], [0.262, 1.315], [-0.235, 1.33], [-0.21, 0.24]],
    skip: [[0.75, 0.88, 0.45, 1.0, 1.03, 0.7]], hinge: [0.875, 0.835], open: 1.15, tumble: [1.0, 0.3], cut: ['body'] },
};
// cut: groups whose crossing components are split along the outline (tagDoor)
const inPoly = (P, z, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [zi, yi] = P[i], [zj, yj] = P[j]; if ((yi > y) !== (yj > y) && z < (zj - zi) * (y - yi) / (yj - yi) + zi) c = !c; } return c; };
const doorCache = new WeakMap();
// cut: the mesh's components that cross the outline are split along it (triangle by triangle, by the centroid):
// vertices shared by door and body triangles are duplicated (appended, every attribute copied) and the door's
// triangles re-pointed to the copies, so the opening leaves a clean gap instead of stretched triangles. Used for the
// exterior trim, where the window frame is one piece with the roof rail; the triangle count and order stay, so the
// Quest cockpit masks (per triangle) still match.
function tagDoor(geo, M, spec, cut = false) {
  if (doorCache.has(geo)) return doorCache.get(geo);
  const pos = geo.attributes.position, n = pos.count, v = new THREE.Vector3(), inside = new Uint8Array(n), P = new Float32Array(n * 3);
  const isIn = (x, y, z) => {
    let ok = spec.side * x > spec.x - (spec.tumble ? spec.tumble[1] * Math.max(0, y - spec.tumble[0]) : 0) && inPoly(spec.poly, z, y);
    for (const b of spec.skip) if (ok && spec.side * x > b[0] && y > b[1] && z > b[2] && spec.side * x < b[3] && y < b[4] && z < b[5]) ok = false;
    return ok;
  };
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; inside[i] = isIn(v.x, v.y, v.z) ? 1 : 0; }
  let tag = new Uint8Array(n);
  if (geo.index) {   // whole components only (a cage tube that runs past the door stays put)
    const root = components(geo), all = new Map(), any = new Map();
    for (let i = 0; i < n; i++) { const r = root[i]; all.set(r, (all.get(r) ?? 1) & inside[i]); any.set(r, (any.get(r) ?? 0) | inside[i]); }
    for (let i = 0; i < n; i++) tag[i] = all.get(root[i]);
    if (cut) {
      const idx = geo.index.array, tri = new Uint8Array(idx.length / 3), use = new Uint8Array(n);   // use: 1 body, 2 door
      for (let t = 0; t < tri.length; t++) {
        const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2], r = root[a];
        const d = all.get(r) ? 1 : any.get(r) ? (isIn((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3) ? 1 : 0) : 0;
        tri[t] = d; for (let k = 0; k < 3; k++) use[idx[t * 3 + k]] |= d ? 2 : 1;
      }
      const dup = new Int32Array(n).fill(-1); let m = n;
      for (let i = 0; i < n; i++) if (use[i] === 3) dup[i] = m++;
      if (m > n) {   // copy the shared vertices: the copies belong to the door
        for (const [k, at] of Object.entries(geo.attributes)) {
          // raw stored values (normalised ints stay ints), interleaved or not
          const w = at.itemSize, src = at.isInterleavedBufferAttribute ? at.data.array : at.array, st = at.isInterleavedBufferAttribute ? at.data.stride : w, o0 = at.offset || 0, arr = new src.constructor(m * w);
          for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) { const x = src[i * st + o0 + j]; arr[i * w + j] = x; if (dup[i] >= 0) arr[dup[i] * w + j] = x; }
          geo.setAttribute(k, new THREE.BufferAttribute(arr, w, at.normalized));
        }
        const I = m > 65535 ? new Uint32Array(idx.length) : new Uint16Array(idx.length); I.set(idx);
        for (let t = 0; t < tri.length; t++) if (tri[t]) for (let k = 0; k < 3; k++) { const o = dup[I[t * 3 + k]]; if (o >= 0) I[t * 3 + k] = o; }
        geo.setIndex(new THREE.BufferAttribute(I, 1));
      }
      const t2 = new Uint8Array(m);
      for (let i = 0; i < n; i++) t2[i] = use[i] === 2 ? 1 : 0;
      for (let i = 0; i < n; i++) if (dup[i] >= 0) t2[dup[i]] = 1;
      tag = t2;
    }
  } else for (let t = 0; t < n; t += 3) { const k = inside[t] & inside[t + 1] & inside[t + 2]; tag[t] = tag[t + 1] = tag[t + 2] = k; }
  let count = 0; for (let i = 0; i < tag.length; i++) count += tag[i];
  const attr = new THREE.BufferAttribute(tag, 1); doorCache.set(geo, { attr, count }); return { attr, count };
}
export function buildDoor(id, groups, model) {
  const spec = DOOR[id]; if (!spec) return null;
  const U = { uDoorW: { value: new THREE.Matrix4() } }, mats = new Set(), inv = new THREE.Matrix4(), M = new THREE.Matrix4();
  model.updateMatrixWorld(true); inv.copy(model.matrixWorld).invert();
  let tagged = 0;
  for (const g of groups) g?.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    M.multiplyMatrices(inv, o.matrixWorld);
    const t = tagDoor(o.geometry, M, spec, spec.cut?.includes(g.name)); o.geometry.setAttribute('aDoor', t.attr); tagged += t.count; mats.add(o.material);
  });
  if (!tagged) { console.warn('car door: no door vertices found'); return null; }
  for (const mat of mats) {
    const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.() || '';
    mat.onBeforeCompile = (sh, r) => {
      prev?.call(mat, sh, r); sh.uniforms.uDoorW = U.uDoorW;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDoor; uniform mat4 uDoorW;')
        .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nif (aDoor > 0.5) transformedNormal = mat3(viewMatrix) * (mat3(uDoorW) * (transpose(mat3(viewMatrix)) * transformedNormal));')
        .replace('#include <project_vertex>', '#include <project_vertex>\nif (aDoor > 0.5) { mvPosition = viewMatrix * (uDoorW * (modelMatrix * vec4(transformed, 1.0))); gl_Position = projectionMatrix * mvPosition; }');
    };
    mat.customProgramCacheKey = () => prevKey + 'door';
    mat.needsUpdate = true;
  }
  // the hinge line in the model frame; the door angle a (0 shut .. 1 open) -> the world matrix each frame
  const H = new THREE.Vector3(spec.hinge[0] * spec.side, 0, spec.hinge[1]), D = new THREE.Matrix4(), R = new THREE.Matrix4(), T = new THREE.Matrix4();
  const door = {
    a: 0, uniforms: U, hinge: H,
    // the hinge (world) and a point at the door's rear edge (world, at the current angle): the camera path
    point(zy, out = new THREE.Vector3()) { out.set(spec.side * 0.9, zy[1], zy[0]); return out.applyMatrix4(D).applyMatrix4(model.matrixWorld); },
    update() {
      if (door.a <= 0) { U.uDoorW.value.identity(); D.identity(); return; }
      R.makeRotationY(-spec.side * spec.open * door.a);
      D.makeTranslation(H.x, 0, H.z).multiply(R).multiply(T.makeTranslation(-H.x, 0, -H.z));
      model.updateWorldMatrix(true, false);
      U.uDoorW.value.copy(model.matrixWorld).multiply(D).multiply(inv.copy(model.matrixWorld).invert());
    },
  };
  return door;
}
