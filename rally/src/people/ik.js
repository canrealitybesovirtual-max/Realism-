// Small IK helpers for the rigged people (pure three.js maths, no DOM: tools/rig_driver.mjs uses them in Node
// to bake the seated poses, src/people/driver.js at runtime to keep the hands on the steering wheel rim).
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _bend = new THREE.Vector3();
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _wq = new THREE.Quaternion();
const _hm = new THREE.Matrix4();   // handQuat runs per hand per frame: no allocation

// world quaternion of a bone's parent (identity for a root)
function parentWorldQuat(bone, out) { return bone.parent ? bone.parent.getWorldQuaternion(out) : out.identity(); }

// rotate `bone` (in world space) so the point `from` (world, moving with the bone) points at `to`
export function aimBone(bone, from, to) {
  bone.updateWorldMatrix(true, false);
  bone.getWorldPosition(_a);
  _v1.subVectors(from, _a); _v2.subVectors(to, _a);
  if (_v1.lengthSq() < 1e-12 || _v2.lengthSq() < 1e-12) return;
  _q.setFromUnitVectors(_v1.normalize(), _v2.normalize());          // world delta
  parentWorldQuat(bone, _pq); bone.getWorldQuaternion(_wq);
  _wq.premultiply(_q);                                                // new world rotation
  bone.quaternion.copy(_pq.invert().multiply(_wq));
  bone.updateWorldMatrix(false, true);
}

// set a bone's world rotation
export function setWorldQuat(bone, q) {
  bone.updateWorldMatrix(true, false);
  parentWorldQuat(bone, _pq);
  bone.quaternion.copy(_pq.invert().multiply(q));
  bone.updateWorldMatrix(false, true);
}

// The same with no walk up. Object3D.getWorldPosition / getWorldQuaternion compose every ancestor again, up to the scene, at each
// call: 1700 times a frame for two people. Where a body is posed step by step (src/people/driver.js update), its matrices are
// brought up to date once; these read them as they are, and turn() keeps what hangs on the bone it turns up to date (below: false: not yet).
const _dp = new THREE.Vector3(), _ds = new THREE.Vector3();
export const worldPos = (o, out) => out.setFromMatrixPosition(o.matrixWorld);
export function worldQuat(o, out) { o.matrixWorld.decompose(_dp, out, _ds); return out; }
export function turn(bone, q, below = true) { bone.quaternion.copy(worldQuat(bone.parent, _pq).invert().multiply(q)); bone.updateWorldMatrix(false, below); }

// two-bone IK: upper -> mid -> end reaches `target` (world), bending toward `pole` (world point).
// Returns the reach used (clamped to 99.9 % of the chain length, so it never snaps straight).
export function twoBoneIK(upper, mid, end, target, pole) {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(_a); mid.getWorldPosition(_b); end.getWorldPosition(_c);
  const la = _a.distanceTo(_b), lb = _b.distanceTo(_c);
  _d.subVectors(target, _a); let dist = _d.length();
  if (dist < 1e-6) return 0;
  const dir = _d.divideScalar(dist);
  dist = Math.min(dist, (la + lb) * 0.999); dist = Math.max(dist, Math.abs(la - lb) + 1e-4);
  _bend.subVectors(pole, _a); _bend.addScaledVector(dir, -_bend.dot(dir));
  if (_bend.lengthSq() < 1e-10) _bend.set(0, -1, 0).addScaledVector(dir, -dir.y);
  _bend.normalize();
  const cosA = THREE.MathUtils.clamp((la * la + dist * dist - lb * lb) / (2 * la * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const midTo = _v1.copy(_a).addScaledVector(dir, la * cosA).addScaledVector(_bend, la * sinA).clone();
  const endTo = _v2.copy(_a).addScaledVector(dir, dist).clone();
  aimBone(upper, _b.clone(), midTo);
  mid.updateWorldMatrix(true, true); end.getWorldPosition(_c);
  aimBone(mid, _c.clone(), endTo);
  return dist;
}

// Hand frame for gripping something: fingers along `fingers`, thumb side toward `thumb` (both world).
// Mixamo rest: left hand fingers +X, thumb +Z, back of the hand +Y; the right hand points its fingers along -X.
export function handQuat(side, fingers, thumb, out = new THREE.Quaternion()) {
  const X = _v1.copy(fingers).normalize(); if (side < 0) X.negate();
  const Z = _v2.copy(thumb).addScaledVector(X, -thumb.dot(X)).normalize();
  const Y = _d.crossVectors(Z, X).normalize();
  return out.setFromRotationMatrix(_hm.makeBasis(X, Y, Z));
}

// curl the fingers (Mixamo names, sanitised by GLTFLoader: 'mixamorigLeftHandIndex1'). amount 0..1 per joint set.
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
export function curlFingers(bones, side, curl = [0.9, 1.0, 0.6], thumb = [0.2, 0.35, 0.3]) {
  const S = side > 0 ? 'Left' : 'Right', sg = side > 0 ? -1 : 1, z = new THREE.Vector3(0, 0, 1), x = new THREE.Vector3(1, 0, 0);
  for (const f of FINGERS) for (let j = 1; j <= 3; j++) { const b = bones.get('mixamorig' + S + 'Hand' + f + j); if (b) b.quaternion.setFromAxisAngle(z, sg * curl[j - 1]); }
  // thumb tucks under the palm to oppose the fingers (rotation about the hand's X axis, same sign both hands)
  for (let j = 1; j <= 3; j++) { const b = bones.get('mixamorig' + S + 'HandThumb' + j); if (b) b.quaternion.setFromAxisAngle(x, thumb[j - 1]); }
}

// ---- runtime limb IK for skinned limbs (bind pose = identity bone rotations, as this rig and Mixamo T-poses)
// A limb is a hinge: the bend happens about one fixed axis of the joint (elbow, knee). twoBoneIK above aims
// each bone with the shortest rotation from wherever the clip left it, so the upper bone's roll (and with it
// the hinge axis) drifts with the target: elbows and knees twist sideways and the skin at the joint wraps.
// limbIK builds each bone's whole world frame instead: the bone's length axis along the limb, its hinge axis
// on the bend plane's normal (set by the pole), so the joint only ever bends about its own hinge.
//   each bone's length axis in its own frame is the direction to its child joint in the bind pose (the rest
//   positions: a Mixamo leg is not exactly along -Y, the knee sits 4 cm out and 3.5 cm back)
//   hLocal: the joint's flexion axis in the bone frame (a positive rotation about it bends the limb), e.g. -Y
//   for a left arm, +Y right, +X legs; made square to the length axis here
// The limb's world matrices are up to date before and after. Returns { reach, hinge } (hinge: world flexion axis, for the twist / wrist code).
const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _T = new THREE.Vector3(), _dir = new THREE.Vector3(), _hw = new THREE.Vector3();
const _bw = new THREE.Vector3(), _cw = new THREE.Vector3(), _bl = new THREE.Vector3(), _cl = new THREE.Vector3();
const _Mw = new THREE.Matrix4(), _Ml = new THREE.Matrix4(), _fq = new THREE.Quaternion();
// world rotation taking the local pair (a, h) onto the world pair (A, H) (both orthonormalised here)
export function frameQuat(aL, hL, aW, hW, out = new THREE.Quaternion()) {
  _bl.copy(hL).addScaledVector(aL, -hL.dot(aL)).normalize(); _cl.crossVectors(aL, _bl);
  _bw.copy(hW).addScaledVector(aW, -hW.dot(aW)).normalize(); _cw.crossVectors(aW, _bw);
  _Ml.makeBasis(aL, _bl, _cl); _Mw.makeBasis(aW, _bw, _cw);
  return out.setFromRotationMatrix(_Mw.multiply(_Ml.transpose()));
}
const _aU = new THREE.Vector3(), _aM = new THREE.Vector3();
export function limbIK(upper, mid, end, target, pole, hLocal, { minBend = 0.12 } = {}) {
  _aU.copy(mid.position).normalize(); _aM.copy(end.position).normalize();
  worldPos(upper, _S); worldPos(mid, _E); worldPos(end, _T);
  const la = _S.distanceTo(_E), lb = _E.distanceTo(_T);
  _dir.subVectors(target, _S); let dist = _dir.length(); if (dist < 1e-6) return { reach: 0, hinge: _hw };
  _dir.divideScalar(dist);
  // joint limit: the hinge never locks straight (minBend rad of flexion) nor folds past ~160 deg
  const maxD = Math.sqrt(la * la + lb * lb + 2 * la * lb * Math.cos(minBend)), minD = Math.sqrt(la * la + lb * lb - 2 * la * lb * Math.cos(0.35));
  dist = Math.min(Math.max(dist, minD), maxD);
  _bend.subVectors(pole, _S); _bend.addScaledVector(_dir, -_bend.dot(_dir));
  if (_bend.lengthSq() < 1e-10) _bend.set(0, -1, 0).addScaledVector(_dir, -_dir.y);
  _bend.normalize();
  const cosA = THREE.MathUtils.clamp((la * la + dist * dist - lb * lb) / (2 * la * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  _E.copy(_S).addScaledVector(_dir, la * cosA).addScaledVector(_bend, la * sinA);   // elbow / knee
  _T.copy(_S).addScaledVector(_dir, dist);                                          // reachable end point
  _hw.crossVectors(_bend, _dir).normalize();                                          // flexion axis (world)
  _v1.subVectors(_E, _S).normalize(); turn(upper, frameQuat(_aU, hLocal, _v1, _hw, _fq), false);
  _v2.subVectors(_T, _E).normalize(); turn(mid, frameQuat(_aM, hLocal, _v2, _hw, _fq));
  return { reach: dist, hinge: _hw };
}
// twist of q about the unit axis (both in the same frame): signed angle in (-pi, pi]
export function twistAngle(q, axis) {
  const d = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  let a = 2 * Math.atan2(d, q.w); if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
