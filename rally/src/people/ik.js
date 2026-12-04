// Small IK helpers for the rigged people (pure three.js maths, no DOM: tools/rig_driver.mjs uses them in Node
// to bake the seated poses, src/people/driver.js at runtime to keep the hands on the steering wheel rim).
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _bend = new THREE.Vector3();
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _wq = new THREE.Quaternion();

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
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}

// curl the fingers (Mixamo names, sanitised by GLTFLoader: 'mixamorigLeftHandIndex1'). amount 0..1 per joint set.
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
export function curlFingers(bones, side, curl = [0.9, 1.0, 0.6], thumb = [0.2, 0.35, 0.3]) {
  const S = side > 0 ? 'Left' : 'Right', sg = side > 0 ? -1 : 1, z = new THREE.Vector3(0, 0, 1), x = new THREE.Vector3(1, 0, 0);
  for (const f of FINGERS) for (let j = 1; j <= 3; j++) { const b = bones.get('mixamorig' + S + 'Hand' + f + j); if (b) b.quaternion.setFromAxisAngle(z, sg * curl[j - 1]); }
  // thumb tucks under the palm to oppose the fingers (rotation about the hand's X axis, same sign both hands)
  for (let j = 1; j <= 3; j++) { const b = bones.get('mixamorig' + S + 'HandThumb' + j); if (b) b.quaternion.setFromAxisAngle(x, thumb[j - 1]); }
}
