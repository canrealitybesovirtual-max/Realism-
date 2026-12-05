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
// = false swaps it (saved with the VR options, src/xr/vr.js).
import * as THREE from 'three';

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
const KEY = 'rally.vr';
function readPullUp() { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}').seqPull !== false; } catch { return true; } }
export const shiftPrefs = { pullUp: readPullUp() };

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
  let prevGear = null, kick = 0, kickT = 0, handT = 0;   // handT: the animated right hand stays on the lever a moment after a shift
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
      const hb = parts.handbrake, hv = hold.handbrake ?? (I.handbrake || 0);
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
