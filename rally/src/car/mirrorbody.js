// What holds the mirrors' glasses, and the glasses' own shapes. The GLB has two door-mirror housings, each with a rim
// 2.5 mm thick and a flat black plate just behind it that stands for the glass (its few corners miss the rim by up to
// 2 mm, so the inside of the shell showed through the slits), and no rear-view mirror at all. Built here:
//  - doors: the plate goes; the glass lies 3 mm behind the rim's face and 2.5 mm away from it all round, its outline
//    taken from the rim's own, over a black tray that closes the housing; a rounded bead covers the rim's corners;
//  - rear-view: a panoramic glass in a slim shell, on a ball joint and an arm glued to the windscreen behind the sun strip.
//   mirrorParts(model, spec) -> [{ name, c, u, v, n, w, h, geo, body }], see below     garageGlass(model, spec) -> Mesh
// Model frame: metres, x = left, y = up (ground 0), z = forward. spec: CARS[id].mirrors in src/car/carModel.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), MM = .001;
const GAP = 2.5, SUNK = 1, FLOOR = 3.4;   // mm: between glass and rim; the glass and the tray's floor behind the end of the rim's inner wall (2.3 mm deep)
// linear colours: moulded black plastic returns ~3 % (black itself is a hole in the picture), a groove hardly any light.
// Glass: brighter than half, which is how the material below knows it
const C = { shell: [.03, .031, .033], groove: [.006, .006, .007], joint: [.05, .051, .054], glass: [.86, .87, .88] };

// ---- outlines: closed lists of [a, b], mm along the glass's u and v, anticlockwise in those axes
function evenly(P, n) {   // n points at equal steps
  const L = P.map((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), step = L.reduce((a, b) => a + b) / n, out = [];
  for (let k = 0, i = 0, s = 0; k < n; k++) { while (i < P.length - 1 && k * step - s > L[i]) s += L[i++]; const f = (k * step - s) / L[i], p = P[i], q = P[(i + 1) % P.length]; out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
  return out;
}
const round = P => P.map((p, i) => { const a = P.at(i - 1), b = P[(i + 1) % P.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });   // corners become arcs, edges stay
const grow = (P, d) => P.map((p, i) => { const a = P.at(i - 1), b = P[(i + 1) % P.length], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return [p[0] + y / l * d, p[1] - x / l * d]; });
const scale = (P, x, y = x) => P.map(p => [p[0] * x, p[1] * y]);
// a slim panoramic glass: arcs at the corners, long edges bowed a little, so the ends are lower than the middle
function panorama(w, h, r, bow) {
  const P = [], x = w / 2 - r, y = h / 2 - r;
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= 7; i++) { const a = (a0 + i / 7) * Math.PI / 2; P.push([sx * x + Math.cos(a) * r, sy * y + Math.sin(a) * r]); }
    if (sx === sy) for (const k of [.5, 0, -.5]) P.push([k * sx * x, sy * h / 2]);
  }
  return P.map(([a, b]) => [a, b * (1 - bow * (a * 2 / w) ** 2)]);
}

// ---- geometry. F: a glass's frame { c, u, v, n }: u to the car's left, v up, n to the rear (seen from the seat: left, up, at the eye)
const frame = (c, n) => { n.normalize(); const u = V().crossVectors(n, UP).normalize(); return { c, n, u, v: V().crossVectors(u, n) }; };
const at = (F, a, b, h, o = V()) => o.copy(F.c).addScaledVector(F.u, a * MM).addScaledVector(F.v, b * MM).addScaledVector(F.n, h * MM);
const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
// a skin over rings of equally many points [outline, height (mm along n), colour], listed from the middle of the side that
// faces the rear, outward and round to the back; back: the last one is closed, facing forward. Its normals are smooth: an edge is two rings close together
function skin(F, rings, back = false) {
  const N = rings[0][0].length, P = [], K = [], I = [], p = V();
  for (const [O, h, c] of rings) for (const [a, b] of O) { P.push(...at(F, a, b, h, p)); K.push(...c); }
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N; I.push(a, b, a + N, b, b + N, a + N); }
  if (back) for (let i = 1, o = (rings.length - 1) * N; i + 1 < N; i++) I.push(o, o + i, o + i + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// the glass: a flat face, uv = metres along u and v from its centre
function face(F, O) {
  const P = [], N = [], T = [], I = [], p = V();
  for (const [a, b] of O) { P.push(...at(F, a, b, 0, p)); N.push(...F.n); T.push(a * MM, b * MM); }
  for (let i = 1; i + 1 < O.length; i++) I.push(0, i + 1, i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); return g;
}
// the frame moved to the middle of the outline's bounds, the outline with it, their size
function centred(F, O) {
  const [a, b] = [0, 1].map(k => O.map(p => p[k])).map(q => [Math.min(...q), Math.max(...q)]), x = (a[0] + a[1]) / 2, y = (b[0] + b[1]) / 2;
  return { F: { ...F, c: at(F, x, y, 0) }, O: O.map(p => [p[0] - x, p[1] - y]), w: (a[1] - a[0]) * MM, h: (b[1] - b[0]) * MM };
}

function doorMirror(m) {
  const R = frame(V(...m.c), V(...m.n)), rim = m.c[0] > 0 ? m.rim : m.rim.map(([a, b]) => [-a, b]).reverse();   // one outline, measured on the left; the right one is its mirror image
  const glass = grow(round(round(evenly(rim, 96))), -GAP);
  const tray = skin(R, [[scale(rim, .75), -FLOOR, C.groove], [rim, -FLOOR, C.groove], [rim, -.2, C.groove], [grow(rim, .5), -.05, C.groove]]);   // its lip lies inside the rim's thickness: no slit
  // the model's rim is a loop of 28 straight pieces, 2.3 mm high: a rounded bead over it, smooth like the glass and wide enough to hide its corners
  const edge = round(round(evenly(rim, 96))), bead = skin(R, [[-.45, -1.6], [-.45, 2], [.3, 2.7], [1.8, 2.9], [3.4, 2.5], [4.5, 1.2], [4.6, -3]].map(([d, h]) => [grow(edge, d), h, C.shell]));
  const lid = skin(R, [[rim, -FLOOR - .1, C.groove]], true);   // seen from the front, through the slits round the housing's lamp
  const { F, O, w, h } = centred({ ...R, c: at(R, 0, 0, -SUNK) }, glass);
  return { name: m.name, ...F, w, h, geo: face(F, O), body: mergeGeometries([tray, bead, lid]) };
}

// a road car's: its housing is in the model, only the glass is made (out: from the outline's middle along the normal, m)
function ownGlass(m) {
  const R = frame(V(...m.c), V(...m.n)), { F, O, w, h } = centred({ ...R, c: at(R, 0, 0, m.out / MM) }, m.glass);
  return { name: m.name, ...F, w, h, geo: face(F, O), body: skin({ ...F, c: at(F, 0, 0, -.6) }, [[O, 0, C.groove]], true) };
}

function rearView(m) {
  const F = frame(V(...m.c), V(...m.n)), G = panorama(m.w / MM, m.h / MM, 17, .1), s = C.shell, ring = (d, h, x = 1, y = x, c = s) => [scale(grow(G, d), x, y), h, c];
  const shell = skin(F, [
    ring(-1.5, -.9, 1, 1, C.groove), ring(.3, -.9, 1, 1, C.groove), ring(.4, .9), ring(1, 1.6), ring(2, 1.7), ring(3, 1.1), ring(3.6, 0),   // the groove round the glass, the rim: 3.3 mm, both its edges rounded
    ring(3.7, -1.2), ring(3.5, -6), ring(2.6, -8.6), ring(0, -11, .985, .96), ring(0, -14.2, .9, .8), ring(0, -16.4, .68, .55), ring(0, -17.4, .36, .27)], true);
  const turn = (g, d, p) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d)).translate(...p), back = F.n.clone().negate();
  const joint = at(F, 0, 0, -25), foot = V(...m.foot), off = V(...m.screen).normalize();   // off: out of the windscreen, into the cabin
  const arm = new THREE.CatmullRomCurve3([joint, joint.clone().add(V(0, .02, -.001)), foot.clone().addScaledVector(off, .013), foot.clone().addScaledVector(off, .003)]);
  const body = mergeGeometries([shell,
    tint(turn(new THREE.CylinderGeometry(.0085, .012, .006, 14), back, at(F, 0, 0, -19.5)), s),   // the socket
    tint(new THREE.SphereGeometry(.0078, 12, 8).translate(...joint), C.joint),
    tint(new THREE.TubeGeometry(arm, 8, .0042, 8), C.joint),
    tint(turn(new THREE.CylinderGeometry(.0105, .0135, .005, 18), off, foot.clone().addScaledVector(off, .0027)), s)]);
  return { name: m.name, ...F, w: m.w, h: m.h, geo: face(F, G), body };
}

// The black plates in the housings (12 and 9 flat triangles) lie where the trays go: folded into one point each, never
// rasterized. (The geometry is shared between cars: once.)
function foldPlates(model, doors) {
  const M = new THREE.Matrix4(), p = V(), q = V(), R = doors.map(m => { const F = frame(V(...m.c), V(...m.n)), most = k => (Math.max(...m.rim.map(r => Math.abs(r[k]))) + 1) * MM; return { toRim: new THREE.Matrix4().makeBasis(F.u, F.v, F.n).setPosition(F.c).invert(), x: most(0), y: most(1) }; });
  model.updateWorldMatrix(true, true);
  model.getObjectByName('body')?.traverse(o => {
    const a = o.geometry?.attributes.position; if (!a || o.geometry.userData.noPlates) return;
    o.geometry.userData.noPlates = true; M.copy(model.matrixWorld).invert().multiply(o.matrixWorld);
    const first = R.map(() => -1);
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      const k = R.findIndex(r => { q.copy(p).applyMatrix4(r.toRim); return Math.abs(q.z) < .0006 && Math.abs(q.x) < r.x && Math.abs(q.y) < r.y; });
      if (k < 0) continue; if (first[k] < 0) first[k] = i;
      a.setXYZ(i, a.getX(first[k]), a.getY(first[k]), a.getZ(first[k]));
    }
    a.needsUpdate = true;
  });
}

// Per mirror: c: centre of the glass; u, v, n: unit vectors along its width (to the car's left), up along it, and its normal
// (to the rear); w, h: its bounds along u and v (m); geo: the glass (position, normal, uv = metres along u and v from c);
// body: the parts to add round it (position, normal, colour)
export function mirrorParts(model, spec) {
  if (!spec?.length) return [];
  foldPlates(model, spec.filter(m => m.rim));
  return spec.map(m => m.rim ? doorMirror(m) : m.glass ? ownGlass(m) : rearView(m));
}

// A glass that shows only the scene's environment: its normals bulge (3.5 / m) and look 5 degrees up (the eye is above them),
// so the small pane holds sky, horizon and ground and not one flat tone, which looks like paint
function polished(p) {
  const g = p.geo.clone(), T = g.attributes.uv, N = g.attributes.normal, n = V();
  for (let i = 0; i < N.count; i++) N.setXYZ(i, ...n.copy(p.n).addScaledVector(p.u, T.getX(i) * 3.5).addScaledVector(p.v, T.getY(i) * 3.5 + .09).normalize());
  return tint(g, C.glass);
}

// All the bodies as one mesh; glasses: the polished ones with them. One material for both, so a car that joins later
// brings no new shader: a colour brighter than half is glass.
export function mirrorBody(parts, glasses = false) {
  const g = mergeGeometries(parts.flatMap(p => glasses ? [p.body, polished(p)] : [p.body])), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0, name: 'mirrors' });   // grained: at .62 the low sun drew a white line along the top
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vColor.r > .5) { roughnessFactor = .04; metalnessFactor = 1.; }'); };
  m.customProgramCacheKey = () => 'mirrorBody';
  const mesh = new THREE.Mesh(g, m); mesh.name = 'mirror-bodies'; mesh.receiveShadow = true; return mesh;
}

// The garage and other players' cars: no mirror images there (src/render/mirrors.js draws the player's)
export function garageGlass(model, spec) {
  const parts = mirrorParts(model, spec); if (!parts.length) return null;
  const mesh = mirrorBody(parts, true); model.add(mesh); return mesh;
}
