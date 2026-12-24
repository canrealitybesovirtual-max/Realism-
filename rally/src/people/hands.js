// Rigged glove hands for the driver: five articulated fingers (metacarpal + three phalanges each, thumb
// metacarpal + two phalanges) from the WebXR Input Profiles "generic-hand" models (MIT, Amazon; docs/ASSETS.md).
// The driver model's own gloves are mittens (index apart, three fingers fused): src/people/driver.js hides them
// (hand bone scaled to nothing) and puts one of these on each wrist.
//
//   const hands = await loadHands();                    // { Left: HandRig, Right: HandRig }
//   driverRoot.add(hands.Left.group);                   // matrixAutoUpdate off: place() writes its matrix
//   hands.Left.place(wristPosLocal, F, B, scale);       // wrist joint, finger direction and back-of-hand normal (parent frame)
//   hands.Left.pose({ mode: 'rim' }, dt);               // 'rim' (at a spoke) | 'ring' (bare rim) | 'lever' | 'open' | 'book' | 'point' | 'ctrl' { trigger, squeeze, touch } | 'track' { joints }
//
// The joints follow the WebXR XRHand convention (each joint: -Z toward the fingertip, +Y the back of the hand),
// so tracked hand joints (Quest hand tracking) drive the bones directly: 'track' takes each joint's rotation
// relative to the wrist, applied over this model's own bone lengths (the glove keeps its size). The procedural
// poses bend each joint about its own X axis (flexion), the thumb also swings across the palm (opposition).
// Glove look (gloveMaterial): light knitted back, dark suede palm and finger pads, printed knuckles, black cuff with a strap.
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
// Poses: per finger the flexion (rad) at the knuckle (proximal), middle (intermediate) and end (distal) joints, and its
// sideways swing at the knuckle (left out: SPLAY);
// thumb: [radial abduction of the metacarpal (+ out to the side, - across toward the fingers), its roll toward the
// fingers (opposition), flexion at the proximal and distal joints, sideways swing of the proximal joint, extension of
// the metacarpal]
const POSE = {
  open: { f: [0.12, 0.18, 0.1], thumb: [0.1, 0, 0.05, 0.05] },
  // round the rim: solved against the wheel's own mesh so that the skin of every phalanx touches the 29 mm tube and
  // nothing goes more than 1 mm into it (hand frame and palm offset: RIM_GRIP). At 9 and 3 a spoke fills the inside of
  // the rim: the fingers lie flat across its back ('rim'); elsewhere they close round the tube ('ring'). The thumb
  // hooks over the near face, above the spoke
  rim: { f: [1.19, 0.31, 0.1], fi: { index: [0.98, 0.72, 0.06, 0.06], ring: [1.16, 0.28, 0.05, -0.01], pinky: [1.01, 0.86, 0.47, 0.09] }, thumb: [-0.1, 0.58, 0.92, 0.91, 0.01, 0.39] },
  ring: { f: [1.16, 1.39, 0.75], fi: { index: [0.95, 1.37, 0.73, 0.01], ring: [1.13, 1.34, 0.72, 0], pinky: [0.99, 1.19, 0.65, -0.01] }, thumb: [-0.1, 0.58, 0.92, 0.91, 0.01, 0.39] },
  // a lever: a fist round the handle (solved the same way against a 27 mm stick), the thumb over the index finger
  lever: { f: [1.22, 1.42, 0.8], fi: { index: [1.16, 1.43, 0.76, 0.01], ring: [1.11, 1.39, 0.75, 0], pinky: [0.76, 1.48, 0.56, -0.02] }, thumb: [0.37, 1.44, -0.14, -0.02, 0.37, -0.35] },
  // the co-driver's pacenote book: fingers flat under the cover, the thumb across the page on top
  book: { f: [0.35, 0.3, 0.15], thumb: [0.55, 0.35, 0.25, 0.2], splay: 0.35 },
  // a call: the index lifts off the book and points (the rest keep holding it)
  point: { f: [0.35, 0.3, 0.15], fi: { index: [-0.15, 0.02, 0.02] }, thumb: [0.55, 0.35, 0.25, 0.2], splay: 0.6 },
};
// The grip the poses above are solved for. palm: the axis of the gripped tube from the wrist (m: along the fingers, off
// the palm). On the rim the fingers point away from the driver, turned `in` toward the hub and `up` along the rim
// toward 12 o'clock (rad): the wrist is straight but for ~16 deg sideways, as a driver's is with his elbows down.
export const GRIP = { palm: [0.072, 0.041], in: 0.15, up: 0.35 };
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
  constructor(scene, side) {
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
    this.grip = { value: 0 };   // 1 = the hand is closed round a rim or a lever
    mesh.material = gloveMaterial(mesh, W0i, side, this.rel0, this.grip);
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
    this.grip.value += ((spec.mode === 'rim' || spec.mode === 'ring' || spec.mode === 'lever' ? 1 : 0) - this.grip.value) * k;
    this.fk();
  }
  fingerTargets(name, [a, b, c, spread], splayK) {
    const i0 = FINGER0[name], T = this.tgt, L = this.loc0;
    T[i0].copy(L[i0].q);
    T[i0 + 1].copy(L[i0 + 1].q).multiply(_q.setFromEuler(_e.set(-a, this.side * (spread ?? SPLAY[name] * splayK), 0)));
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

// Racing glove. The mesh is coarse (1360 vertices), so what makes it a sewn glove is drawn per pixel from the place on
// the hand in the bind pose (it bends with the hand and never swims): a light knitted back, blue side gussets on the
// thumb side, black suede palm, finger sides and tips, each panel ending in a crisp piped seam with its stitches;
// rubber bars printed over the knuckles, three wrinkles over every finger joint, a black elastic cuff with a strap. The
// sides of the fingers face each other: they are darkened, which is what separates finger from finger in photos.
//   aGlove: place (m; x mirrored so + is the thumb side), w = 1 back .. 0 palm; aFold: mm along the finger from its nearest joint
function gloveMaterial(mesh, W0i, side, rel0, uGrip) {
  const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
  const M = new THREE.Matrix4().multiplyMatrices(W0i, mesh.matrixWorld), N = new THREE.Matrix3().getNormalMatrix(M);
  const glv = new Float32Array(n * 4), fold = new Float32Array(n), p = new THREE.Vector3(), nn = new THREE.Vector3(), d3 = new THREE.Vector3();
  const flex = [2, 3, 6, 7, 8, 11, 12, 13, 16, 17, 18, 21, 22, 23].map(i => ({ p: rel0[i].p, ax: new THREE.Vector3(0, 0, -1).applyQuaternion(rel0[i].q) }));
  const thumbUp = new THREE.Vector3(0, 1, 0).applyQuaternion(rel0[2].q);
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(M); nn.fromBufferAttribute(nor, i).applyMatrix3(N).normalize();
    // dorsal (+Y) vs palmar, the edge of the hand on the thumb's side counted to its back; the thumb has its own (its joint's +Y)
    const onThumb = side * p.x > 0.036 && p.z > -0.11, d = onThumb ? nn.dot(thumbUp) : 0.9 * nn.y + 0.45 * side * nn.x;
    glv.set([side * p.x, p.y, p.z, THREE.MathUtils.smoothstep(d, -0.4, 0.35)], i * 4);
    let best = 1e9; for (const j of flex) { const l = d3.subVectors(p, j.p).length(); if (l < best) { best = l; fold[i] = THREE.MathUtils.clamp(d3.dot(j.ax) * 1000, -16, 16); } }
  }
  g.setAttribute('aGlove', new THREE.BufferAttribute(glv, 4)); g.setAttribute('aFold', new THREE.BufferAttribute(fold, 1)); g.deleteAttribute('color'); g.deleteAttribute('uv');
  const m = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0, name: 'racing-glove' });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, GLOW, { uGrip });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGlove; attribute float aFold; varying vec4 vGlove; varying vec2 vFold; uniform float uGrip;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlove = aGlove; vFold = vec2(aFold, 1.);')
      // closed round a rim or a lever: little light gets in between. The tube lies where the grip poses put it (GRIP, in the
      // wrist's frame), bent toward the hub like the rim
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        { vec2 d = transformed.yz - vec2(-.0387 - transformed.x * transformed.x * 3.3, -.0755); vFold.y = 1. - uGrip * .72 * (1. - smoothstep(.013, .031, length(d))) * smoothstep(.075, .045, abs(transformed.x)); }`);
    sh.fragmentShader = matteIBL(sh.fragmentShader).replace('#include <common>', `#include <common>\nvarying vec4 vGlove; varying vec2 vFold; uniform mat4 uGlowInv; float glH, glAO;\n${GLOW_GLSL}
      float glHash(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 p = vGlove.xyz * 1000.; float px = length(fwidth(p)), near = 1. - smoothstep(.25, .9, px), e = fwidth(vGlove.w) * .7 + .004;   // mm; mm per pixel
          float finger = smoothstep(-86., -92., p.z), thumb = step(34., p.x) * step(-105., p.z), back = smoothstep(.5 - e, .5 + e, vGlove.w), cuff = smoothstep(-13. - px, -13. + px, p.z);
          float tip = max(smoothstep(-150. + px, -150. - px, p.z), smoothstep(-108. + px, -108. - px, p.z) * step(p.x, -40.));   // wrapped fingertips
          float joint = (1. - smoothstep(5.5, 5.5 + px, abs(vFold.x))) * max(finger, thumb);   // elastic knit where the glove has to bend
          float side = back * smoothstep(17. - px, 17. + px, p.x - .1 * p.z - 12.) * (1. - finger) * (1. - thumb);   // gusset toward the thumb
          float knit = back * (1. - tip) * (1. - cuff);
          vec3 light = vec3(.47, .485, .50), blue = vec3(.035, .115, .36), black = vec3(.034, .032, .031), suede = vec3(.082, .088, .105);
          // printed on the back: two chevrons pointing at the fingers, rubber bars over the knuckles
          float ch = p.z + abs(p.x + 6.) * .75, bars = step(abs(p.x + 12.), 40.) * smoothstep(-79. + px, -79. - px, p.z) * smoothstep(-100. - px, -100. + px, p.z);
          float chev = smoothstep(px, -px, abs(ch + 40.) - 3.2) + smoothstep(px, -px, abs(ch + 28.) - 3.2);
          float bar = bars * smoothstep(px * .4, -px * .4, abs(fract(p.x / 6.5) - .5) * 6.5 - 2.);
          vec3 c = mix(light, blue, max(side, clamp(chev, 0., 1.)));
          c = mix(c, blue * .8, joint * (1. - thumb)); c = mix(c, black * 1.6, bar);
          // the palm (what the driver sees of his own hands on the wheel): grey suede, a blue pad on the ball of the thumb, the
          // grip print: slanted silicone lines
          float ball = (1. - back) * smoothstep(30. + px, 30. - px, length(p.xz - vec2(26., -38.))) * (1. - finger), pr = abs(fract((p.x * .8 + p.z) / 7.5) - .5) * 7.5;
          vec3 palm = mix(mix(suede, blue * .75, ball), vec3(.17, .175, .185), smoothstep(px * .7, -px * .7, pr - .8) * (1. - .7 * ball) * near);
          c = mix(mix(palm, black, max(tip, finger * (1. - back) * .6)), c, knit); c = mix(c, blue * .55, cuff);
          float strap = smoothstep(px, -px, abs(p.z - 6.) - 5.5) * cuff; c = mix(c, mix(black, light, smoothstep(px, -px, abs(p.z - 6.) - 1.6)), strap);
          // seams: a dark piped edge where the back meets the palm, light stitches 1.2 mm beside it
          float s = abs(vGlove.w - .5) / max(fwidth(vGlove.w), 1e-4) * px;   // ~mm from the seam
          float pipe = (1. - smoothstep(.7, 1.3 + px, s)) * (1. - cuff), st = (1. - smoothstep(.25, .35 + px, abs(s - 2.))) * step(.42, fract((p.z + p.x * .6) / 3.)) * near * (1. - cuff);
          float seam2 = max((1. - smoothstep(.5, .9 + px, abs(p.x - .1 * p.z - 29.))) * back * (1. - thumb), (1. - smoothstep(.6, 1. + px, abs(length(p.xz - vec2(26., -38.)) - 30.))) * (1. - back)) * (1. - finger) * (1. - cuff);
          c = mix(c, black, max(pipe, seam2 * .7)); c = mix(c, vec3(.5, .52, .54), st * .8);
          float rib = .5 + .5 * sin(p.x * 5.2) * sin(p.z * 3.6), nap = glHash(floor(p * 2.2)), nap2 = glHash(floor(p * .9 + 7.));
          // folds: wrinkles across each finger joint, broad creases over the hand where it closes
          float wr = (.5 + .5 * cos(vFold.x * 1.9)) * exp(-vFold.x * vFold.x * .045) * max(finger, thumb);
          float crease = sin(p.z * .19 + sin(p.x * .13) * 1.3) * sin(p.z * .08 + p.x * .06 + 1.);
          c *= 1. + near * mix((nap - .5) * .9 + (nap2 - .5) * .5, (rib - .5) * .45 + (nap - .5) * .12, knit) + .1 * crease;
          float gap = smoothstep(.02, .62, vGlove.w);   // finger sides
          glAO = mix(1., mix(.3, 1., gap), finger * .9) * (1. - .5 * wr * mix(.5, 1., back)) * (1. - .45 * pipe) * (.9 + .1 * crease) * vFold.y;
          diffuseColor.rgb = c;
          glH = (crease * .55 - wr * .9 + near * mix(nap * .12, rib * .16, knit) - pipe * .7 + st * .25 + bar * .5) * .001; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(glH), dhy = dFdy(glH);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1); normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float nv = 1. - saturate(dot(normal, geometryViewDir)); reflectedLight.indirectDiffuse += iblIrradiance * RECIPROCAL_PI * .06 * nv * nv * nv;
          reflectedLight.indirectDiffuse *= glAO; reflectedLight.indirectSpecular *= glAO * glAO; reflectedLight.directDiffuse *= .5 + .5 * glAO;
          ${glowOn('diffuseColor.rgb * glAO')} }`);
  };
  m.customProgramCacheKey = () => 'racing-glove5';
  return m;
}

// Cloth, suede and leather (roughness ~.9): the sky they mirror is as blurred as the sky that lights them, so the env map
// is read once, for both: two fewer blurred lookups a pixel. Pays for the seams and folds on everything near the eye.
export const matteIBL = frag => frag.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )', 'iblIrradiance * RECIPROCAL_PI'));

// The light of the car's screens at night (and what the lamps' road sends back in through the windscreen), on whatever
// is near them: gloves, sleeves, steering wheel, dash. p, n in the car's model frame. uGlowI: 0 by day; set by src/car/carModel.js
export const GLOW = { uGlowI: { value: 0 }, uGlowInv: { value: new THREE.Matrix4() } };   // uGlowInv: world -> car frame (the gloves)
export const GLOW_GLSL = /* glsl */`#define HL_INDOORS 1.   // src/render/lamps.js: inside the cabin
uniform float uGlowI;
vec3 dashGlow(vec3 p, vec3 n) {
  if (uGlowI <= 0.) return vec3(0.);
  vec3 d = vec3(.3235, .8765, .515) - p; float q = dot(d, d);
  vec3 L = vec3(.72, .88, 1.) * (.3 + .7 * max(dot(n, d) * inversesqrt(q + 1e-4), 0.)) * smoothstep(.62, .53, p.z) * .036 / (.024 + q);
  return uGlowI * (L + vec3(1., .88, .7) * .055 * max(dot(n, vec3(0., .35, .94)), 0.));
}`;
// the same on a skinned mesh, which has no place in the car of its own: found again from the view (needs uniform mat4 uGlowInv)
export const glowOn = albedo => `if (uGlowI > 0.) reflectedLight.directDiffuse += ${albedo} * dashGlow((uGlowInv * vec4(cameraPosition - inverseTransformDirection(vViewPosition, viewMatrix) * length(vViewPosition), 1.)).xyz, mat3(uGlowInv) * inverseTransformDirection(normal, viewMatrix));`;
