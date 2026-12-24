// Rally driver / co-driver character: the owner's "car racer driver, T pose" (Chenzoss, CC-BY 4.0), auto-rigged
// to the Mixamo skeleton by tools/rig_driver.mjs -> assets/characters/driver_rigged.glb (+ _1 far LOD).
//
//   const d = await loadDriver({ role: 'driver', proportions: { arm: 1.22, leg: 1.2 } });   // or 'codriver' (holds an open pacenote book)
//   seatGroup.add(d.root);                               // origin = seat cushion surface under the hips, faces +Z
//   d.setHands(leftWorld, rightWorld, { center, normal });   // keep the hands on the wheel rim (null = clip pose)
//   d.setHands(l, r, { free: { Right: { fingers, thumb, curl, pose, palm } } }); // a hand by world grip axes: palm centre, finger curl 0..1,
//                                                        // palm { x, y }: that centre from the wrist, along the fingers / off the palm (m)
//                                                        // pose: the glove fingers (src/people/hands.js pose spec: rim, lever, ctrl, track)
//   d.setFeet({ ankle, toe, up }, { ankle, toe, up });   // legs reach the pedals / floor (null = clip pose); up = sole normal (world)
//   d.setLean(eyeWorld);                                 // VR: the upper body follows the player's head
//   d.setClip(eyeWorld, 0.2);                            // camera inside this body: skip pixels near the eye
//   d.lookAt(worldPoint);                                // head turns toward a point (null = straight ahead)
//   d.update(dt);                                        // every frame, after the car / wheel moved
//
// The baked clips 'Drive' (hands at 9 and 3 on a 0.175 m wheel, right foot on the throttle) and 'CoDriver'
// (sitting, reading the book in both hands) are seated poses with a slow breath. Any clip of
// assets/characters/anim_library.glb plays on this rig too (same bone names): pass it through adaptClip().
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { handQuat, aimBone, limbIK, frameQuat, twistAngle, turn, worldPos, worldQuat } from './ik.js';
import { loadHands } from './hands.js';
import { LOOK } from '../render/look.js';
import { loadCloth, tailor, wearSuit } from './suit.js';   // the overalls: sewn cloth, new sleeves

const BASE = new URL('../../assets/characters/', import.meta.url).href;
// Defaults in the pose space (metres, origin on the seat, +Z forward); the GLB's asset.extras.poseRef overrides.
export const POSE_REF = {
  Drive: { wheelCenter: [0, 0.455, 0.306], wheelRadius: 0.175, wheelTilt: 0.42, hips: [0, 0.16, 0] },
  CoDriver: { bookCenter: [0, 0.396, 0.237], bookTilt: 0.85, bookSize: [0.3, 0.2, 0.012], hips: [0, 0.161, 0] },
};
const LIB_HIPS_Y = 0.961;   // anim_library.glb rest hips height

// joint flexion (hinge) axes in the bind pose (identity rotations; the length axes come from the rest positions)
const AX = { armL: { h: new THREE.Vector3(0, -1, 0) }, armR: { h: new THREE.Vector3(0, 1, 0) }, leg: { h: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0) } };
const TWIST_MAX = 1.9, WRIST_MAX = 1.25, CLAV_MAX = 0.3;   // rad: forearm roll range, wrist bend range, shoulder roll forward
const _hq = new THREE.Quaternion(), _fq = new THREE.Quaternion(), _wr = new THREE.Vector3(), _pl = new THREE.Vector3(), _S2 = new THREE.Vector3(), _C2 = new THREE.Vector3();
const _fv = new THREE.Vector3(), _tv = new THREE.Vector3(), _n0 = new THREE.Vector3(), _n1 = new THREE.Vector3(), _cq = new THREE.Quaternion();   // per-frame scratch (no allocations in update)
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

// a pacenote book: two pages open in a shallow V on a dark spiral-bound cover (built in code, 0.3 x 0.2 m)
function makeBook([w, h, t]) {
  const g = new THREE.Group(); g.name = 'pacenote-book';
  const cover = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.7 });
  const c = document.createElement?.('canvas');
  let pageMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.95 });
  if (c) {   // ruled lines and handwritten-looking strokes, so it reads as a notebook
    c.width = 256; c.height = 192; const x = c.getContext('2d');
    x.fillStyle = '#f3f0e7'; x.fillRect(0, 0, 256, 192); x.strokeStyle = '#9bb3c9'; x.lineWidth = 1;
    for (let y = 18; y < 192; y += 14) { x.beginPath(); x.moveTo(6, y); x.lineTo(250, y); x.stroke(); }
    x.strokeStyle = '#223'; x.lineWidth = 1.6;
    for (let y = 16; y < 186; y += 14) { let px = 10 + Math.random() * 6; const end = 40 + Math.random() * 200; x.beginPath(); x.moveTo(px, y); while (px < end) { px += 3 + Math.random() * 5; x.lineTo(px, y - 2 - Math.random() * 6); } x.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; pageMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  }
  // both halves' covers in one geometry and both pages in another (3 draws with the spine, not 5)
  const backs = [], pages = [], m = new THREE.Matrix4();
  for (const s of [-1, 1]) {
    const half = new THREE.Matrix4().makeRotationY(s * 0.08);   // pages slightly V around the spine
    backs.push(new THREE.BoxGeometry(w / 2, h, t * 0.3).applyMatrix4(m.makeTranslation(s * w / 4, 0, -t * 0.35).premultiply(half)));
    pages.push(new THREE.BoxGeometry(w / 2 - 0.006, h - 0.008, t * 0.6).applyMatrix4(m.makeTranslation(s * w / 4, 0, t * 0.1).premultiply(half)));
  }
  g.add(new THREE.Mesh(mergeGeometries(backs), cover), new THREE.Mesh(mergeGeometries(pages), pageMat));
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, h, 8), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.8, roughness: 0.35 }));
  g.add(spine);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// library clips: same bone names; scale the Hips translation to this body's proportions
export function adaptClip(clip, hipsRestY) {
  const c = clip.clone(), k = hipsRestY / LIB_HIPS_Y;
  for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= k;
  return c;
}

// ---- limb proportions: the model's arms (shoulder -> wrist 0.48 m) and legs are short for its 1.80 m body.
// Lengthen them in the bind pose: vertices beyond the shoulder / hip move out along the limb by (k - 1) x
// their distance from the joint (the hand / foot move as a block), and the elbow / wrist / knee / ankle
// joints move with them. Unlike scaling the bones (which the earlier code did each frame) the limbs keep
// their thickness and the hands / feet their size.
const _m4 = new THREE.Matrix4(), _m5 = new THREE.Matrix4();
function bindMatrix(skel, bone) { return new THREE.Matrix4().copy(skel.boneInverses[skel.bones.indexOf(bone)]).invert(); }
// The GLB stores the skin quantised (normalised int16 positions, the scale / offset folded into the inverse
// bind matrices). Bring it to float metres in the model frame first: the stretch moves vertices outside the
// quantisation box (int16 would clamp them) and its midline test needs metres.
function dequantize(mesh, hips) {
  const skel = mesh.skeleton, pos = mesh.geometry.attributes.position;
  if (!pos.normalized && pos.array instanceof Float32Array) return;
  const hi = skel.bones.indexOf(hips); hips.updateWorldMatrix(true, false);
  const Q = new THREE.Matrix4().multiplyMatrices(hips.matrixWorld, skel.boneInverses[hi]), Qi = Q.clone().invert();   // geometry -> model (bind pose)
  const out = new Float32Array(pos.count * 3), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(Q); out[i * 3] = p.x; out[i * 3 + 1] = p.y; out[i * 3 + 2] = p.z; }
  mesh.geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  for (const m of skel.boneInverses) m.multiply(Qi);
}
function stretchLimbs(mesh, B, { arm = 1, leg = 1 } = {}) {
  const skel = mesh.skeleton, pos = mesh.geometry.attributes.position, bind0 = skel.bones.map(b => bindMatrix(skel, b));
  const P = b => new THREE.Vector3().setFromMatrixPosition(bind0[skel.bones.indexOf(b)]);
  const limbs = [];
  for (const [S, side] of [['Left', 1], ['Right', -1]]) {
    if (arm !== 1) limbs.push({ side, k: arm, root: B[S].arm, a: P(B[S].arm), b: P(B[S].hand) });
    if (leg !== 1) limbs.push({ side, k: leg, root: B[S].up, a: P(B[S].up), b: P(B[S].foot) });
  }
  if (!limbs.length) return;
  for (const L of limbs) { L.axis = L.b.clone().sub(L.a); L.len = L.axis.length(); L.axis.divideScalar(L.len); }
  const disp = (L, p, out) => out.copy(L.axis).multiplyScalar((L.k - 1) * THREE.MathUtils.clamp(_v.subVectors(p, L.a).dot(L.axis), 0, L.len));
  // skin: vertices on the limb's side of the body's midline (smooth over 4 cm at the crotch)
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); let dx = 0, dy = 0, dz = 0;
    for (const L of limbs) { const g = THREE.MathUtils.smoothstep(L.side * p.x, -0.02, 0.02); if (!g) continue; disp(L, p, d); dx += d.x * g; dy += d.y * g; dz += d.z * g; }
    if (dx || dy || dz) pos.setXYZ(i, p.x + dx, p.y + dy, p.z + dz);
  }
  pos.needsUpdate = true; mesh.geometry.computeBoundingSphere();
  // joints: each bone under the limb root moves by the displacement of its bind position
  const bind1 = bind0.map(m => m.clone());
  for (const L of limbs) L.root.traverse(b => { if (!b.isBone) return; const i = skel.bones.indexOf(b); if (i < 0) return; disp(L, P(b), d); bind1[i].premultiply(_m4.makeTranslation(d.x, d.y, d.z)); skel.boneInverses[i].copy(bind1[i]).invert(); });
  for (const L of limbs) L.root.traverse(b => { if (!b.isBone || b === L.root) return; const i = skel.bones.indexOf(b), pi = skel.bones.indexOf(b.parent); if (i < 0 || pi < 0) return;
    b.position.setFromMatrixPosition(_m5.copy(bind1[pi]).invert().multiply(bind1[i])); });
}
// shoes: the model's boots are clown-sized for a rally boot (bind pose: 30 cm long, 14 cm wide, a bulbous
// heel); the owner saw them as huge from the seat. Scale the skin weighted to the foot / toe bones about the
// ankle in the foot's own frame (length along the ankle -> ball line, width, height), blended by that weight
// so the shin joins smoothly, and move the toe joints with it (the pedal IK targets the ball joint).
const FOOT = { len: 0.93, width: 0.78, height: 0.88 };   // -> ~28 cm long, ~11 cm wide
function shrinkFeet(mesh, B, k = FOOT) {
  const skel = mesh.skeleton, pos = mesh.geometry.attributes.position, si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
  const bind0 = skel.bones.map(b => bindMatrix(skel, b)), P = i => new THREE.Vector3().setFromMatrixPosition(bind0[i]);
  const p = new THREE.Vector3(), r = new THREE.Vector3();
  for (const S of ['Left', 'Right']) {
    const fi = skel.bones.indexOf(B[S].foot), ti = skel.bones.indexOf(B[S].toe); if (fi < 0 || ti < 0) continue;
    const set = new Set(); B[S].foot.traverse(b => { const i = skel.bones.indexOf(b); if (i >= 0) set.add(i); });
    const O = P(fi), f = P(ti).sub(O); f.y = 0; f.normalize(); const up = new THREE.Vector3(0, 1, 0), sd = new THREE.Vector3().crossVectors(up, f);
    const scaled = (q, out) => { r.subVectors(q, O); return out.copy(O).addScaledVector(f, r.dot(f) * k.len).addScaledVector(sd, r.dot(sd) * k.width).addScaledVector(up, r.dot(up) * k.height); };
    const n = new THREE.Vector3();
    for (let v = 0; v < pos.count; v++) {
      let w = 0; for (let j = 0; j < 4; j++) if (set.has(si.getComponent(v, j))) w += sw.getComponent(v, j);
      if (w <= 0) continue;
      p.fromBufferAttribute(pos, v); scaled(p, n); pos.setXYZ(v, p.x + (n.x - p.x) * w, p.y + (n.y - p.y) * w, p.z + (n.z - p.z) * w);
    }
    // the toe joints below the ankle follow (bind matrices and local positions)
    const bind1 = bind0.map(m => m.clone());
    for (const i of set) { if (i === fi) continue; const d = scaled(P(i), n).sub(P(i)); bind1[i].premultiply(_m4.makeTranslation(d.x, d.y, d.z)); skel.boneInverses[i].copy(bind1[i]).invert(); }
    for (const i of set) { if (i === fi) continue; const b = skel.bones[i], pi = skel.bones.indexOf(b.parent); if (pi >= 0) b.position.setFromMatrixPosition(_m5.copy(bind1[pi]).invert().multiply(bind1[i])); }
  }
  pos.needsUpdate = true; mesh.geometry.computeBoundingSphere();
}
// forearm twist: two helper bones on the forearm (middle, wrist) share the forearm's skin weights by the
// vertex's place along it, so turning the hand rolls the whole forearm (elbow 15 %, middle 55 %, wrist 100 %)
// instead of wringing the wrist (candy-wrapper)
const TWIST = [[0.5, 0.55], [1, 1]], TWIST_FORE = 0.15;
function addTwistBones(mesh, B) {
  const skel = mesh.skeleton, bones = skel.bones.slice(), inv = skel.boneInverses.map(m => m.clone());
  const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, pos = mesh.geometry.attributes.position;
  for (const S of ['Left', 'Right']) {
    const fore = B[S].fore, hand = B[S].hand, fi = bones.indexOf(fore); if (fi < 0) continue;
    const mf = bindMatrix(skel, fore), e = new THREE.Vector3().setFromMatrixPosition(mf), w = new THREE.Vector3().setFromMatrixPosition(bindMatrix(skel, hand));
    const axis = w.clone().sub(e), len = axis.length(); axis.divideScalar(len);
    const tw = TWIST.map(([t], k) => { const b = new THREE.Bone(); b.name = 'mixamorig' + S + 'ForeArmTwist' + (k + 1); b.position.copy(hand.position).multiplyScalar(t); fore.add(b);
      bones.push(b); inv.push(mf.clone().multiply(_m4.makeTranslation(b.position.x, b.position.y, b.position.z)).invert()); return bones.length - 1; });
    B[S].twist = tw.map(i => bones[i]);
    const ctrl = [[fi, 0], ...TWIST.map(([t], k) => [tw[k], t])];   // [bone index, place along the forearm]
    const p = new THREE.Vector3();
    for (let v = 0; v < si.count; v++) {
      let slot = -1; for (let j = 0; j < 4; j++) if (si.getComponent(v, j) === fi && sw.getComponent(v, j) > 0) slot = j;
      if (slot < 0) continue;
      p.fromBufferAttribute(pos, v); const t = THREE.MathUtils.clamp(p.sub(e).dot(axis) / len, 0, 1);
      let c = 0; while (c < ctrl.length - 2 && t > ctrl[c + 1][1]) c++;
      const [i0, t0] = ctrl[c], [i1, t1] = ctrl[c + 1], f = (t - t0) / (t1 - t0), wf = sw.getComponent(v, slot);
      // the forearm's slot takes the near control bone, a free (or the lightest other) slot the far one
      let free = -1, low = Infinity; for (let j = 0; j < 4; j++) { if (j === slot) continue; const x = sw.getComponent(v, j); if (x === 0) { free = j; break; } if (x < low) { low = x; free = j; } }
      let w0 = wf * (1 - f), w1 = wf * f;
      if (sw.getComponent(v, free) > 0) w0 += sw.getComponent(v, free);   // its weight folds into the forearm chain
      si.setComponent(v, slot, i0); sw.setComponent(v, slot, w0); si.setComponent(v, free, i1); sw.setComponent(v, free, w1);
    }
  }
  si.needsUpdate = sw.needsUpdate = true;
  mesh.bind(new THREE.Skeleton(bones, inv), mesh.bindMatrix);
}

// Under the gloves the model has no hands left (tailor() ends the suit at the cuffs): the bones of its fingers move no vertex.
// Out of the skin, the graph and the clips with them: some 20 bones a hand less to pose, multiply out and upload every frame
function dropFingers(mesh, B, clips) {
  const { bones, boneInverses: inv } = mesh.skeleton, { skinIndex: si, skinWeight: sw } = mesh.geometry.attributes, gone = new Set();
  for (const S of ['Left', 'Right']) for (const f of B[S].hand.children) f.traverse(o => gone.add(o));
  for (let i = 0; i < si.array.length; i++) if (sw.array[i] > 0 && gone.has(bones[si.array[i]])) return;   // (one that does: all stay)
  const keep = bones.map((b, i) => i).filter(i => !gone.has(bones[i]));
  si.array.forEach((b, i) => { si.array[i] = Math.max(0, keep.indexOf(b)); });
  mesh.bind(new THREE.Skeleton(keep.map(i => bones[i]), keep.map(i => inv[i])), mesh.bindMatrix);
  const names = new Set([...gone].map(o => o.name)); for (const c of clips) c.tracks = c.tracks.filter(t => !names.has(t.name.slice(0, t.name.lastIndexOf('.'))));
  for (const S of ['Left', 'Right']) { B[S].hand.clear(); B[S].fingers = []; }
}
// How far from each bone its skin can get in any pose: [bone, metres] for the bones that lead a vertex. A bone carries a point
// at the distance it had from it in the bind pose, and another bone's joint is never further off than the way along the bones to it
function reachOf(mesh) {
  const { bones } = mesh.skeleton, { position: pos, skinIndex: si, skinWeight: sw } = mesh.geometry.attributes, at = bones.map(b => new THREE.Vector3().setFromMatrixPosition(bindMatrix(mesh.skeleton, b))), R = new Map(), way = new Map(), p = new THREE.Vector3();
  const up = i => { const l = new Map(); let d = 0; for (let b = bones[i]; b; b = b.parent) { l.set(b, d); d += b.position.length(); } return l; }, ups = bones.map((b, i) => up(i));
  const along = (i, j) => { const k = i * 256 + j; if (!way.has(k)) { let d = 1e9; for (const [b, x] of ups[i]) if (ups[j].has(b)) { d = x + ups[j].get(b); break; } way.set(k, d); } return way.get(k); };
  for (let v = 0; v < pos.count; v++) {
    let m = 0; for (let j = 1; j < 4; j++) if (sw.getComponent(v, j) > sw.getComponent(v, m)) m = j;
    const lead = si.getComponent(v, m); let r = 0; p.fromBufferAttribute(pos, v);
    for (let j = 0; j < 4; j++) { const w = sw.getComponent(v, j), i = si.getComponent(v, j); if (w > 0) r += w * (p.distanceTo(at[i]) + (i === lead ? 0 : along(i, lead))); }
    if (r > (R.get(bones[lead]) || 0)) R.set(bones[lead], r);
  }
  return [...R].map(([b, r]) => [b, r + 0.02]);   // (a triangle spans two of them)
}

// gloves: the model's own gloves are mittens (three fingers fused): replace them with rigged five-finger glove hands
// (src/people/hands.js) on the wrists, and the sleeves by ones that close round them (src/people/suit.js)
const GLOVE = { scale: 1.06, along: -0.008 };   // glove size; wrist joint shift along the fingers (m, + toward them)
const BOOK_HOLD = { roll: 1.25 };   // co-driver: glove roll about the fingers on the book (rad)
export async function loadDriver({ role = 'driver', lod = 0, url, proportions, gloves = false } = {}) {
  const [gltf, glove, cloth] = await Promise.all([new GLTFLoader().loadAsync(url || BASE + (lod ? 'driver_rigged_1.glb' : 'driver_rigged.glb')),
    gloves ? loadHands().catch(e => { console.warn('gloves', e); return null; }) : null, gloves ? loadCloth() : null]);
  const ref = { ...POSE_REF, ...(gltf.asset?.extras?.poseRef || {}) };
  const model = gltf.scene, root = new THREE.Group(); root.name = 'driver-' + role; root.add(model);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  const bone = n => model.getObjectByName('mixamorig' + n);
  const B = { hips: bone('Hips'), spine: bone('Spine'), neck: bone('Neck'), head: bone('Head') };
  for (const S of ['Left', 'Right']) B[S] = { arm: bone(S + 'Arm'), fore: bone(S + 'ForeArm'), hand: bone(S + 'Hand'), up: bone(S + 'UpLeg'), leg: bone(S + 'Leg'), foot: bone(S + 'Foot'), toe: bone(S + 'ToeBase'), clav: bone(S + 'Shoulder'),
    fingers: ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].flatMap(f => [1, 2, 3].map(j => bone(S + 'Hand' + f + j))).filter(Boolean) };
  const skinned = []; model.traverse(o => { if (o.isSkinnedMesh) skinned.push(o); });
  model.updateMatrixWorld(true);
  for (const m of skinned) { dequantize(m, B.hips); if (proportions) { stretchLimbs(m, B, proportions); shrinkFeet(m, B, proportions.foot || FOOT); } addTwistBones(m, B); if (glove) tailor(m, B); }
  for (const S of ['Left', 'Right']) { if (B[S].toe) B[S].toeDir = B[S].toe.position.clone().normalize();   // foot -> ball of the foot (foot frame)
    B[S].foreAxis = B[S].hand.position.clone().normalize(); }   // the forearm's length (roll) axis, elbow -> wrist
  // view clip: the camera sits in this body (cockpit view, VR); fragments within uClipR of the eye are
  // not drawn, so leaning back or looking down never shows the inside of the neck / torso / helmet
  const clipU = { uClipC: { value: new THREE.Vector3() }, uClipR: { value: 0 } };
  const mats = []; let clipR = 0;
  model.traverse(o => { if (!o.isMesh) return; const m = o.material; if (m.userData.clip) return; m.userData.clip = true;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, clipU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vClipW;').replace('#include <project_vertex>', '#include <project_vertex>\nvClipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uClipC; uniform float uClipR; varying vec3 vClipW;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uClipR > 0.0 && distance(vClipW, uClipC) < uClipR) discard;');
      if (glove) wearSuit(sh, cloth);
    };
    m.customProgramCacheKey = () => glove ? 'drvsuit' : 'drvclip';
    m.userData.side0 = m.side; mats.push(m);
  });
  if (glove) for (const m of skinned) dropFingers(m, B, gltf.animations);
  const hipsRestY = B.hips.position.y;
  const mixer = new THREE.AnimationMixer(model), clips = Object.fromEntries(gltf.animations.map(a => [a.name, a]));
  let action = null, pose = null;
  const setPose = name => {
    const clip = clips[name]; if (!clip) throw new Error('driver: no clip ' + name);
    const next = mixer.clipAction(clip); next.reset().play();
    if (action && action !== next) action.crossFadeTo(next, 0.4, false);
    action = next; pose = name; book.visible = name === 'CoDriver';
  };
  // pacenote book, fixed in the pose space where the CoDriver clip holds it
  const book = makeBook(ref.CoDriver.bookSize);
  book.position.fromArray(ref.CoDriver.bookCenter); book.rotation.x = -(Math.PI / 2 + ref.CoDriver.bookTilt);   // pages (local +Z) toward the eyes book.visible = false;
  root.add(book);

  if (glove) for (const S of ['Left', 'Right']) root.add(glove[S].group);
  const hands = { Left: null, Right: null }, free = { Left: null, Right: null }, wheel = { center: new THREE.Vector3(), normal: new THREE.Vector3(), has: false };
  // arm chain length at rest (shoulder -> elbow -> wrist), before any scale
  const armLen = {}; for (const S of ['Left', 'Right']) { const b = B[S]; armLen[S] = b.fore.position.length() + b.hand.position.length(); }
  const _v2r = new THREE.Vector3(), toRoot = new THREE.Matrix4();   // toRoot: world -> root frame, as of this update()
  const relBones = [B.spine, B.neck, B.head, B.Left.clav, B.Right.clav].filter(Boolean), relQ = relBones.map(b => b.quaternion.clone());
  const feet = { Left: null, Right: null }, lean = { on: false, eye: new THREE.Vector3(), d: new THREE.Vector3() };
  let look = null, lookW = 0;
  const yaw = { v: 0, p: 0 };
  const api = {
    root, model, mixer, clips, book, poseRef: ref, hipsRestY, bones: B,
    eyeRest: null,   // the character's eye in the root frame (set by the seat code); setLean() moves the body from it
    recline: new THREE.Vector3(),
    get pose() { return pose; },
    setPose,
    // play any library clip (e.g. from anim_library.glb) on this rig
    playClip(clip, { loop = true, fade = 0.4 } = {}) {
      const a = mixer.clipAction(adaptClip(clip, hipsRestY)); a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop; a.play();
      if (action && action !== a) action.crossFadeTo(a, fade, false); action = a; pose = clip.name; book.visible = false; return a;
    },
    // world targets on the rim (Vector3 or null); opts.center / opts.normal (wheel axis, away from the driver) orient the grip
    setHands(left, right, opts = {}) {
      hands.Left = left ? (hands.Left || new THREE.Vector3()).copy(left) : null;
      hands.Right = right ? (hands.Right || new THREE.Vector3()).copy(right) : null;
      for (const S of ['Left', 'Right']) free[S] = opts.free?.[S] || null;
      wheel.has = !!(opts.center && opts.normal);
      if (wheel.has) { wheel.center.copy(opts.center); wheel.normal.copy(opts.normal).normalize(); }
    },
    // the default rim point at a clock angle (rad, 0 = 12 o'clock, +pi/2 = 9 o'clock on the driver's left) in world space
    rimPoint(angle, steer = 0, out = new THREE.Vector3()) {
      const d = ref.Drive, t = d.wheelTilt, a = angle + steer;
      out.set(Math.sin(a) * d.wheelRadius, Math.cos(a) * d.wheelRadius * Math.cos(t), -Math.cos(a) * d.wheelRadius * Math.sin(t)).add(_v.fromArray(d.wheelCenter));
      return root.localToWorld(out);
    },
    wheelFrame() {   // default wheel centre + axis in world space (for setHands opts)
      const d = ref.Drive, t = d.wheelTilt;
      return { center: root.localToWorld(new THREE.Vector3().fromArray(d.wheelCenter)), normal: new THREE.Vector3(0, Math.sin(t), Math.cos(t)).applyQuaternion(root.getWorldQuaternion(_q)) };
    },
    lookAt(p) { look = p ? (look || new THREE.Vector3()).copy(p) : null; },
    // legs: each { ankle, toe } in world space (the ankle by two-bone IK, then the foot turns so the ball sits on toe)
    setFeet(left, right) { feet.Left = left; feet.Right = right; },
    // VR: the eye (world) the player's head is at; the spine bends so the neck stays under it (null = clip pose)
    setLean(eye) { lean.on = !!eye && !!api.eyeRest; if (lean.on) lean.eye.copy(eye); },
    // the camera's own body: front faces only (the suit is double-sided: from inside it showed its inner
    // walls) and no pixels within r of the eye
    setClip(center, r = 0.2) { clipR = center ? r : 0; clipU.uClipR.value = clipR; if (center) clipU.uClipC.value.copy(center); for (const m of mats) m.side = center ? THREE.FrontSide : m.userData.side0; },
    update(dt) {
      // the lean / head turn below are relative to the current bones: start from the clip pose every frame
      // (bones the clip does not animate would otherwise keep last frame's result and drift)
      for (let i = 0; i < relBones.length; i++) relBones[i].quaternion.copy(relQ[i]);
      mixer.update(dt);
      for (let i = 0; i < relBones.length; i++) relQ[i].copy(relBones[i].quaternion);
      for (const S of ['Left', 'Right']) if (B[S].twist) for (const t of B[S].twist) t.quaternion.identity();   // not animated: clip pose = no extra roll
      root.updateWorldMatrix(true, false); model.updateWorldMatrix(false, true);   // from here on every bone's world matrix is kept up to date
      const rq = worldQuat(root, _rq); toRoot.copy(root.matrixWorld).invert();
      // lean: move the neck by the head's offset from the calibrated eye (clamped: the seat back stops a
      // lean back, the harness a big lean forward / sideways), eased so tracking noise does not shake it
      const want = lean.on ? _w.copy(lean.eye).applyMatrix4(toRoot).sub(api.eyeRest) : _w.set(0, 0, 0);
      // reach: a hand target beyond the stretched arm brings the shoulders toward it (top of the rim, a lever)
      for (const S of ['Left', 'Right']) {
        const t = hands[S], b = B[S]; if (!t) continue;
        // the shoulder before this frame's lean; the lean / recline below carry it about 3/4 of the neck's offset
        const sh = worldPos(b.arm, _v).applyMatrix4(toRoot).addScaledVector(_v2r.copy(lean.d).add(api.recline), 0.75);
        const tl = _v2r.copy(t).applyMatrix4(toRoot), chain = armLen[S], d = sh.distanceTo(tl) - 0.1 - chain * 0.97;
        if (d > 0) want.add(tl.sub(sh).setLength(Math.min(0.1, d)));
      }
      // a lean back follows the head 14 cm (the torso sinks into the seat-back padding: unseen from the eye,
      // while a body left behind would put the eye inside the neck and shoulders)
      const wx = want.x, wy = want.y, wz = want.z;
      want.set(THREE.MathUtils.clamp(wx, -0.16, 0.16), THREE.MathUtils.clamp(wy, -0.12, 0.04), THREE.MathUtils.clamp(wz, -0.14, 0.22));
      // the head beyond that (leant far back / sideways): the view clip grows by the distance, so the eye never
      // looks at the inside of the body it left
      clipU.uClipR.value = clipR ? clipR + (lean.on ? Math.hypot(wx - want.x, wy - want.y, wz - want.z) : 0) : 0;
      lean.d.lerp(want, Math.min(1, dt * 12));
      if ((lean.d.lengthSq() > 1e-6 || api.recline.lengthSq() > 0) && B.spine) {
        const n0 = worldPos(B.neck, _n0), n1 = _n1.copy(n0).applyMatrix4(toRoot).add(lean.d).add(api.recline).applyMatrix4(root.matrixWorld);
        const nq = worldQuat(B.neck, _q2);
        aimBone(B.spine, n0, n1);
        turn(B.neck, nq);   // the head keeps its direction (a reclined driver still looks ahead)
      }
      // the pacenote book stays in the co-driver's hands when the torso leans
      if (book.visible && mid0) { const m = handMid(_v); book.position.copy(bookPos0).add(m).sub(mid0); }
      for (const S of ['Left', 'Right']) {
        const tgt = hands[S]; if (!tgt) continue;
        const side = S === 'Left' ? 1 : -1, b = B[S];
        // grip frame: fingers forward around the rim and in, thumb along the rim toward 12 o'clock
        let fingers, thumb;
        if (free[S]) { fingers = free[S].fingers; thumb = free[S].thumb; }
        else if (wheel.has) {
          const radial = _v.subVectors(tgt, wheel.center); radial.addScaledVector(wheel.normal, -radial.dot(wheel.normal)).normalize();
          fingers = _fv.copy(wheel.normal).multiplyScalar(0.92).addScaledVector(radial, -0.4).normalize();
          thumb = _tv.crossVectors(wheel.normal, radial).multiplyScalar(side);
        } else {
          fingers = _fv.set(-side * 0.4, 0.35, 0.85).normalize().applyQuaternion(rq);
          thumb = _tv.set(0, 1, 0).applyQuaternion(rq);
        }
        const hq = handQuat(side, fingers, thumb, _hq);
        const palm = free[S]?.palm, off = _w.set(side * (palm ? palm.x : 0.095), palm ? -palm.y : -0.028, 0).applyQuaternion(hq);   // palm centre (a grip: the axis of what it holds) relative to the wrist
        const wrist = _wr.copy(tgt).sub(off);
        // elbow down and out, a little back (behind the hand, under the shoulder): the pole of the arm's hinge
        const pole = worldPos(b.arm, _pl).add(_v.set(side * 0.3, -0.6, -0.15).applyQuaternion(rq));
        // a far target rolls the shoulder (clavicle) forward first, as a driver reaching for the rim does
        if (b.clav) {
          const sp = worldPos(b.arm, _S2), f = THREE.MathUtils.clamp((sp.distanceTo(wrist) - 0.78 * armLen[S]) / (0.2 * armLen[S]), 0, 1);
          if (f > 0) {
            const c = worldPos(b.clav, _C2), v1 = sp.sub(c).normalize(), v2 = _v.subVectors(wrist, c).normalize(), ang = Math.acos(THREE.MathUtils.clamp(v1.dot(v2), -1, 1));
            if (ang > 1e-4) { _q.setFromUnitVectors(v1, v2); _q2.identity().slerp(_q, Math.min(1, CLAV_MAX * f / ang)); turn(b.clav, _q2.multiply(worldQuat(b.clav, _fq))); }
          }
        }
        const ax = side > 0 ? AX.armL : AX.armR;
        limbIK(b.arm, b.fore, b.hand, wrist, pole, ax.h);
        // the hand's roll about the forearm goes along the forearm (forearm bone + twist bones), not into
        // the wrist; the rest (bend / sideways) is the wrist, held inside its range
        worldQuat(b.fore, _fq);
        const fa = b.foreAxis; let tau = twistAngle(_q.copy(_fq).invert().multiply(hq), fa);
        tau = THREE.MathUtils.clamp(tau, -TWIST_MAX, TWIST_MAX);
        turn(b.fore, _q.copy(_fq).multiply(_q2.setFromAxisAngle(fa, tau * TWIST_FORE)));
        if (b.twist) for (let k = 0; k < b.twist.length; k++) { b.twist[k].quaternion.setFromAxisAngle(fa, tau * (TWIST[k][1] - TWIST_FORE)); }
        _fq.multiply(_q2.setFromAxisAngle(fa, tau));   // the forearm frame fully rolled to the hand
        const swing = _q.copy(_fq).invert().multiply(hq), ang = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
        if (ang > WRIST_MAX) { if (swing.w < 0) { swing.x = -swing.x; swing.y = -swing.y; swing.z = -swing.z; swing.w = -swing.w; } hq.copy(_fq).multiply(_q2.identity().slerp(swing, WRIST_MAX / ang)); }
        turn(b.hand, hq);
        // fingers: the clip holds them round the rim; a free hand opens them as the grip button is let go
        const curl = free[S]?.curl;
        if (curl != null && !glove) { const k = 0.3 + 0.7 * THREE.MathUtils.clamp(curl, 0, 1); for (const fb of b.fingers) fb.quaternion.slerp(_q.identity(), 1 - k); b.hand.updateMatrixWorld(true); }
      }
      // legs: ankle by IK (knee up toward the dash and a little out), then the foot turns so the ball of the
      // foot is on the target and the sole lies on the pedal face (or the floor)
      for (const S of ['Left', 'Right']) {
        const f = feet[S], b = B[S]; if (!f || !b.up || !b.toe) continue;
        const side = S === 'Left' ? 1 : -1;
        const pole = worldPos(b.up, _pl).add(_v.set(side * 0.15, 0.55, 0.6).applyQuaternion(rq));
        limbIK(b.up, b.leg, b.foot, f.ankle, pole, AX.leg.h, { minBend: 0.25 });
        const ank = worldPos(b.foot, _wr), up = f.up ? _w.copy(f.up) : _w.set(0, 1, 0).applyQuaternion(rq);
        turn(b.foot, frameQuat(b.toeDir, AX.leg.y, _v.subVectors(f.toe, ank).normalize(), up, _q));
      }
      // head look: yaw / pitch toward the target in the character's frame, clamped, eased
      lookW += ((look ? 1 : 0) - lookW) * Math.min(1, dt * 6);
      if (look) {
        const hp = worldPos(B.head, _w), d = _v.subVectors(look, hp).applyQuaternion(_q.copy(rq).invert());
        yaw.v += (THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -1.2, 1.2) - yaw.v) * Math.min(1, dt * 8);
        yaw.p += (THREE.MathUtils.clamp(Math.atan2(-d.y, Math.hypot(d.x, d.z)), -0.6, 0.7) - yaw.p) * Math.min(1, dt * 8);
      }
      if (glove) placeGloves(dt);
      if (lookW > 0.001) {
        for (const [bn, k] of [[B.neck, 0.35], [B.head, 1]]) {
          const target = _q.copy(rq).multiply(_q2.setFromEuler(_e.set(yaw.p * k, yaw.v * k, 0)));
          turn(bn, worldQuat(bn, _cq).slerp(target, lookW));
        }
      }
    },
  };
  // gloves on the wrists: the glove's wrist joint at the hand bone, fingers along its +-X, back of the hand +Y
  // (src/people/ik.js handQuat), in the root frame; fingers posed by the hand's spec (rim when on the wheel)
  const gPos = new THREE.Vector3(), gF = new THREE.Vector3(), gB = new THREE.Vector3(), gQ = new THREE.Quaternion(), gRi = new THREE.Quaternion(), RIM = { mode: 'rim' }, OPEN = { mode: 'open' }, BOOK = { mode: 'book' }, POINT = { mode: 'point' };
  // co-driver: a call lifts the index of one hand off the book for a moment (api.gesture)
  const gest = { Left: 0, Right: 0 };
  function placeGloves(dt) {
    const ri = worldQuat(root, gRi).invert();
    for (const S of ['Left', 'Right']) {
      const b = B[S], side = S === 'Left' ? 1 : -1, g = glove[S];
      b.hand.matrixWorld.decompose(gPos, gQ, _v); gQ.premultiply(ri);
      gPos.applyMatrix4(toRoot); gF.set(side, 0, 0).applyQuaternion(gQ); gB.set(0, 1, 0).applyQuaternion(gQ);
      gPos.addScaledVector(gF, GLOVE.along);
      // the clip holds the book palms down on the pages: roll the glove about its fingers so the thumb side comes
      // up (thumb over the page) and the fingers curl in under the cover
      const onBook = !free[S] && !hands[S] && book.visible;
      if (onBook) gB.applyQuaternion(_q.setFromAxisAngle(gF, side * BOOK_HOLD.roll));
      g.place(gPos, gF, gB, GLOVE.scale);
      gest[S] = Math.max(0, gest[S] - dt);
      g.pose(free[S]?.pose || (hands[S] ? RIM : book.visible ? (gest[S] > 0 ? POINT : BOOK) : OPEN), dt);
    }
  }
  api.gloves = glove;
  // Before a pass (main.js): what of this person the camera sees nothing of stays out of it (the suit alone is 20 000 skinned
  // triangles, for each eye). His shadow falls on the cabin all the same: out of view he is drawn into the shadow map only (LOOK.shadowOnly)
  const parts = skinned.map(m => ({ meshes: [m], at: reachOf(m) })), ball = new THREE.Sphere();
  parts.push({ meshes: book.children, at: [[book, Math.hypot(...ref.CoDriver.bookSize) / 2 + 0.01]] });
  if (glove) for (const S of ['Left', 'Right']) parts.push({ meshes: [glove[S].mesh], at: [[glove[S].group, 0.27]] });   // wrist to fingertips 0.21 m, cuff 0.08 m
  api.cull = frustum => {
    for (const { meshes, at } of parts) {
      let on = false; for (let i = 0; i < at.length && !on; i++) { worldPos(at[i][0], ball.center); ball.radius = at[i][1]; on = frustum.intersectsSphere(ball); }
      for (const m of meshes) { m.visible = on; if (m.castShadow) { if (on) LOOK.shadowOnly.delete(m); else LOOK.shadowOnly.add(m); } }
    }
  };
  // the co-driver's hand points at the call for `dur` seconds (index lifted off the book); default the hand nearer the driver
  api.gesture = (S, dur = 0.7) => { gest[S || (Math.random() < 0.7 ? 'Left' : 'Right')] = dur; };
  setPose(role === 'codriver' ? 'CoDriver' : 'Drive');
  mixer.update(0); root.updateMatrixWorld(true); toRoot.copy(root.matrixWorld).invert();
  // hands' midpoint (root frame) in the clip pose: the book is placed relative to it
  const handMid = out => out.addVectors(worldPos(B.Left.hand, _w), worldPos(B.Right.hand, out)).multiplyScalar(0.5).applyMatrix4(toRoot);
  const bookPos0 = book.position.clone(), mid0 = handMid(new THREE.Vector3());
  return api;
}
