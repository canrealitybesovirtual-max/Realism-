// Rigged glove hands for the driver: five articulated fingers (metacarpal + three phalanges each, thumb
// metacarpal + two phalanges) from the WebXR Input Profiles "generic-hand" models (MIT, Amazon; docs/ASSETS.md).
// The driver model's own gloves are mittens (index apart, three fingers fused): src/people/driver.js hides them
// (hand bone scaled to nothing) and puts one of these on each wrist.
//
//   const hands = await loadHands();                    // { Left: HandRig, Right: HandRig }
//   driverRoot.add(hands.Left.group);                   // matrixAutoUpdate off: place() writes its matrix
//   hands.Left.place(wristPosLocal, F, B, scale);       // wrist joint, finger direction and back-of-hand normal (parent frame)
//   hands.Left.pose({ mode: 'rim' }, dt);               // 'rim' | 'lever' | 'open' | 'book' | 'point' | 'ctrl' { trigger, squeeze, touch } | 'track' { joints }
//
// The joints follow the WebXR XRHand convention (each joint: -Z toward the fingertip, +Y the back of the hand),
// so tracked hand joints (Quest hand tracking) drive the bones directly: 'track' takes each joint's rotation
// relative to the wrist, applied over this model's own bone lengths (the glove keeps its size). The procedural
// poses bend each joint about its own X axis (flexion), the thumb also swings across the palm (opposition).
// Glove look by vertex colour: coloured back, dark suede palm and finger pads, black cuff with a strap.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const BASE = new URL('../../assets/characters/hands/', import.meta.url).href;
export const JOINTS = ['wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  ...['index', 'middle', 'ring', 'pinky'].flatMap(f => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(j => `${f}-finger-${j}`))];
// parent joint along each chain (the metacarpals hang off the wrist)
const PARENT = JOINTS.map((n, i) => (i === 0 ? -1 : /metacarpal/.test(n) ? 0 : i - 1));
const FINGER0 = { index: 5, middle: 10, ring: 15, pinky: 20 };   // metacarpal joint index per finger
// Poses: per finger the flexion (rad) at the knuckle (proximal), middle (intermediate) and end (distal) joints;
// thumb: [radial abduction of the metacarpal (+ out to the side, - across toward the fingers), its roll toward the
// fingers (opposition), flexion at the proximal and distal joints, sideways swing of the proximal joint, extension of
// the metacarpal]
const POSE = {
  open: { f: [0.12, 0.18, 0.1], thumb: [0.1, 0, 0.05, 0.05] },
  // round the rim at 9 / 3: each finger closed until its joints lie on the ~28 mm grip tube (solved against the wheel's
  // geometry: 20-24 mm from the tube's centre line), the thumb hooked over the rim toward the spoke
  rim: { f: [0.38, 1.9, 0.78], fi: { index: [0.26, 1.89, 0.6], ring: [0.13, 1.76, 0.78], pinky: [-0.13, 0.94, 1.14] }, thumb: [-0.07, 1.2, 0.3, 0.6, -0.31, -0.4] },
  // a lever knob / handbrake grip: a fist round the handle, the thumb over the fingers
  lever: { f: [1.15, 1.35, 0.85], thumb: [-0.3, 0.6, 0.7, 0.5] },
  // the co-driver's pacenote book: fingers flat under the cover, the thumb across the page on top
  book: { f: [0.35, 0.3, 0.15], thumb: [0.55, 0.35, 0.25, 0.2], splay: 0.35 },
  // a call: the index lifts off the book and points (the rest keep holding it)
  point: { f: [0.35, 0.3, 0.15], fi: { index: [-0.15, 0.02, 0.02] }, thumb: [0.55, 0.35, 0.25, 0.2], splay: 0.6 },
};
const CTRL = {   // on a Touch controller: index on the trigger, three fingers round the grip, thumb on the face
  rest: [0.5, 0.7, 0.35], index: [0.95, 1.15, 0.6], grip: [1.2, 1.45, 0.85], idle: [0.4, 0.5, 0.28],
  thumbUp: [0.05, 0.2, 0.05, 0.05], thumbOn: [-0.15, 0.5, 0.35, 0.3],
};
const SPLAY = { index: 0.06, middle: 0, ring: -0.05, pinky: -0.11 };   // fingers fan out a little when open
const TAU_FINGER = 0.07;   // s: finger time constant (trigger / grip feel immediate, a pose change still eases)

let cache = null;
export function loadHands(opts = {}) {
  if (!cache) cache = Promise.all(['left', 'right'].map(s => new GLTFLoader().loadAsync(BASE + s + '.glb')));
  return cache.then(([l, r]) => ({ Left: new HandRig(cloneSkinned(l.scene), 1, opts), Right: new HandRig(cloneSkinned(r.scene), -1, opts) }));
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _m = new THREE.Matrix4();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();

class HandRig {
  constructor(scene, side, { back = 0x1c3f73, palm = 0x2c2826, cuff = 0x17181a } = {}) {
    this.side = side;
    this.group = new THREE.Group(); this.group.name = side > 0 ? 'glove-left' : 'glove-right'; this.group.matrixAutoUpdate = false;
    scene.updateMatrixWorld(true);
    let mesh = null; scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
    const bones = JOINTS.map(n => scene.getObjectByName(n));
    if (!mesh || bones.some(b => !b)) throw new Error('hands: joints missing in the hand model');
    // bind poses relative to the wrist joint (the group's frame), and each joint relative to its chain parent
    const W0i = bones[0].matrixWorld.clone().invert();
    this.rel0 = bones.map(b => { const m = new THREE.Matrix4().multiplyMatrices(W0i, b.matrixWorld), p = new THREE.Vector3(), q = new THREE.Quaternion(); m.decompose(p, q, _v); return { p, q }; });
    this.loc0 = this.rel0.map((r, i) => {
      if (i === 0) return { p: new THREE.Vector3(), q: new THREE.Quaternion() };
      const pr = this.rel0[PARENT[i]], qi = pr.q.clone().invert();
      return { p: r.p.clone().sub(pr.p).applyQuaternion(qi), q: qi.multiply(r.q) };
    });
    // bones become flat children of the group (the skin reads their world matrices); the mesh stays bound
    // as loaded (bind matrix = the model's frame), in attached mode it follows wherever the bones are
    for (const b of bones) { b.parent?.remove(b); this.group.add(b); }
    mesh.parent?.remove(mesh); this.group.add(mesh);
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    this.mesh = mesh; this.bones = bones;
    mesh.material = gloveMaterial(mesh, bones[0], W0i, side, back, palm, cuff);
    // current / target local rotation per joint, world (group) pose per joint
    this.cur = this.loc0.map(l => l.q.clone()); this.tgt = this.loc0.map(l => l.q.clone());
    this.P = this.rel0.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() }));
    this.first = true;
    this.pose({ mode: 'open' }, 0);
  }
  // wrist joint at `pos`, fingers along F, back of the hand along B (all in the parent's frame), uniform scale
  place(pos, F, B, scale = 1) {
    _z.copy(F).negate().normalize(); _y.copy(B).addScaledVector(_z, -B.dot(_z)).normalize(); _x.crossVectors(_y, _z);
    this.group.matrix.makeBasis(_x, _y, _z).scale(_v.setScalar(scale)).setPosition(pos);
    this.group.matrixWorldNeedsUpdate = true;
  }
  // set the finger targets for a pose, ease toward them, write the bones
  pose(spec, dt) {
    const T = this.tgt;
    if (spec.mode === 'track' && spec.joints) this.trackTargets(spec.joints);
    else {
      let f, thumb, splayK = 1;
      if (spec.mode === 'ctrl') {
        const tr = clamp01(spec.trigger ?? 0), sq = clamp01(spec.squeeze ?? 0);
        const idx = mix3(CTRL.rest, CTRL.index, tr), oth = mix3(CTRL.idle, CTRL.grip, sq);
        thumb = spec.touch ? CTRL.thumbOn : CTRL.thumbUp; splayK = 0.4;
        this.fingerTargets('index', idx, splayK); for (const n of ['middle', 'ring', 'pinky']) this.fingerTargets(n, oth, splayK);
      } else {
        const P = POSE[spec.mode] || POSE.open; f = P.f; thumb = P.thumb; splayK = P.splay ?? (spec.mode === 'open' ? 1 : 0.15);
        for (const n of ['index', 'middle', 'ring', 'pinky']) this.fingerTargets(n, P.fi?.[n] || f, splayK);
      }
      // thumb: the metacarpal swings out / across the palm (about its own Y) and rolls toward the fingers, then flexion
      if (spec.thumbEuler) { for (let j = 0; j < 3; j++) T[1 + j].copy(this.loc0[1 + j].q).multiply(_q.setFromEuler(_e.fromArray(spec.thumbEuler[j]))); thumb = null; }
      if (thumb) {
      const [abd, roll, f1, f2, swing = 0, ext = 0] = thumb;
      T[1].copy(this.loc0[1].q).multiply(_q.setFromEuler(_e.set(ext, this.side * -abd, this.side * roll)));
      T[2].copy(this.loc0[2].q).multiply(_q.setFromEuler(_e.set(-f1, this.side * swing, 0)));
      T[3].copy(this.loc0[3].q).multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), -f2));
      }
    }
    const k = this.first || dt <= 0 ? 1 : 1 - Math.exp(-dt / TAU_FINGER); this.first = false;
    for (let i = 1; i < this.cur.length; i++) this.cur[i].slerp(T[i], k);
    this.fk();
  }
  fingerTargets(name, [a, b, c], splayK) {
    const i0 = FINGER0[name], T = this.tgt, L = this.loc0;
    T[i0].copy(L[i0].q);
    T[i0 + 1].copy(L[i0 + 1].q).multiply(_q.setFromEuler(_e.set(-a, this.side * SPLAY[name] * splayK, 0)));
    T[i0 + 2].copy(L[i0 + 2].q).multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), -b));
    T[i0 + 3].copy(L[i0 + 3].q).multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), -c));
    T[i0 + 4].copy(L[i0 + 4].q);
  }
  // tracked joints: array of 25 quaternions (any common frame); each joint's rotation relative to its parent
  trackTargets(J) {
    for (let i = 1; i < JOINTS.length; i++) { const q = J[i], pq = J[PARENT[i]]; if (!q || !pq) continue; this.tgt[i].copy(pq).invert().multiply(q); }
  }
  fk() {
    const P = this.P, L = this.loc0, B = this.bones;
    P[0].p.set(0, 0, 0); P[0].q.identity();
    for (let i = 1; i < P.length; i++) {
      const pr = P[PARENT[i]];
      P[i].p.copy(L[i].p).applyQuaternion(pr.q).add(pr.p); P[i].q.copy(pr.q).multiply(this.cur[i]);
    }
    for (let i = 0; i < P.length; i++) { B[i].position.copy(P[i].p); B[i].quaternion.copy(P[i].q); }
  }
}
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Racing glove by vertex colour (bind pose, wrist frame): the back of the hand and fingers coloured, palm and
// finger pads dark suede, fingertips dark (wrapped pads), a black cuff with a lighter strap edge. The shader makes it
// cloth: a knitted back (1 mm mesh), suede nap, soft creases across the joints, a sewn seam where the two meet, and
// the fuzz of the fibres that lightens toward grazing angles, all fixed to the bind pose, so it bends with the hand
function gloveMaterial(mesh, wrist, W0i, side, back, palm, cuff) {
  const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
  const M = new THREE.Matrix4().multiplyMatrices(W0i, mesh.matrixWorld), N = new THREE.Matrix3().getNormalMatrix(M);
  const cB = new THREE.Color(back), cP = new THREE.Color(palm), cC = new THREE.Color(cuff), cS = new THREE.Color(0x3a3d40), c = new THREE.Color();
  const col = new Float32Array(n * 3), glv = new Float32Array(n * 4), p = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(M); nn.fromBufferAttribute(nor, i).applyMatrix3(N).normalize();
    // dorsal (+Y) vs palmar; the thumb's back faces sideways (toward the thumb side, +X for the left hand)
    const thumbSide = side * p.x > 0.03 && p.z > -0.11, d = thumbSide ? 0.6 * nn.y + 0.8 * side * nn.x : nn.y;
    const k = THREE.MathUtils.smoothstep(d, -0.25, 0.2);
    c.copy(cP).lerp(cB, k);
    if (p.z < -0.155 || (p.z < -0.135 && Math.abs(p.x) > 0.02)) c.lerp(cP, 0.85);   // fingertips
    if (p.z > -0.012) c.copy(cC);                                             // cuff
    if (p.z > 0.012 && p.z < 0.02) c.copy(cS);                                // strap edge
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    glv[i * 4] = p.x; glv[i * 4 + 1] = p.y; glv[i * 4 + 2] = p.z; glv[i * 4 + 3] = k;   // place on the hand (m), knit back 1 .. suede palm 0
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aGlove', new THREE.BufferAttribute(glv, 4));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, name: 'racing-glove' });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGlove; varying vec4 vGlove;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlove = aGlove;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vGlove; float glH;
      float glHash(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 p = vGlove.xyz * 1000.; float px = length(fwidth(p)), near = 1. - smoothstep(.2, .7, px), knit = smoothstep(.55, .8, vGlove.w);   // mm; mm per pixel
          float rib = .5 + .5 * sin(p.x * 6.) * sin(p.z * 4.), nap = glHash(floor(p * 2.5));
          float seam = smoothstep(.12, .0, abs(vGlove.w - .5)), stitch = step(.45, fract(p.z / 3.2)) * seam * near;
          float crease = sin(p.z * .16 + sin(p.x * .11) * .9) * sin(p.z * .07 + p.x * .05 + 1.);   // soft folds, 2-4 cm apart
          diffuseColor.rgb *= 1. + near * mix((nap - .5) * .5, (rib - .5) * .4, knit) - .35 * seam + .07 * crease;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24), stitch * .5);
          glH = (crease * .5 + near * mix(nap * .08, rib * .14, knit) - seam * .5) * .001; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(glH), dhy = dFdy(glH);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1); normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float nv = 1. - saturate(dot(normal, geometryViewDir)); reflectedLight.indirectDiffuse += iblIrradiance * RECIPROCAL_PI * .09 * nv * nv * nv; }`);
  };
  m.customProgramCacheKey = () => 'racing-glove2';
  return m;
}
