// Bakes the user's Mixamo "Zombie Crawl 2" (FBX) into cqc/models/anim/mocap.json as `crawl` (CQC 3.87): wounded men
// down on the floor drag themselves with it. Same per-part format as the 3.62 death clips (pelvis place over hip height,
// then every ragdoll segment's driver frame in his frame), appended to ddata; the clip's root motion is taken out (a
// straight line from the first frame to the loop) and kept as `travel` (metres per cycle at hip height 1).
// Run from the folder bake_mocap.mjs uses (three@0.170 + the FBXLoader footer patch, fbx/X Bot.fbx, fbx/zombie crawl 2.fbx):
//   node bake_mocap_crawl.mjs <repo>/cqc/models/anim/mocap.json
import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
const L = new FBXLoader(), out = process.argv[2];
const load = (f) => { const b = fs.readFileSync(f); return L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const R = new THREE.Quaternion(0, 1, 0, 0);
const conv = (q) => q.clone().premultiply(R).multiply(R.clone().invert());
const cpos = (v) => new THREE.Vector3(-v.x, v.y, -v.z).multiplyScalar(0.01);
const wq = (o) => conv(o.getWorldQuaternion(new THREE.Quaternion()));
const wp = (o) => cpos(o.getWorldPosition(new THREE.Vector3()));
const J = JSON.parse(fs.readFileSync(out, 'utf8')), keys = J.dKeys, DF = J.dF;
const SEG = { pelvis: 'Hips', spine: 'Spine', neck: 'Neck', thighL: 'LeftUpLeg', thighR: 'RightUpLeg', shinL: 'LeftLeg', shinR: 'RightLeg',
  upperArmL: 'LeftArm', upperArmR: 'RightArm', foreArmL: 'LeftForeArm', foreArmR: 'RightForeArm' };
const CHILD = { thighL: 'LeftLeg', thighR: 'RightLeg', shinL: 'LeftFoot', shinR: 'RightFoot', upperArmL: 'LeftForeArm', upperArmR: 'RightForeArm', foreArmL: 'LeftHand', foreArmR: 'RightHand' };
const base = load('fbx/X Bot.fbx'); base.updateMatrixWorld(true);
const bone = (n) => base.getObjectByName('mixamorig' + n), fwd = new THREE.Vector3(0, 0, -1), Ob = {}, Bq = {}, Bf = {};
for (const k of keys) {
  Ob[k] = bone(SEG[k]); Bq[k] = wq(Ob[k]);
  if (CHILD[k]) { const d = wp(bone(CHILD[k])).sub(wp(Ob[k])).normalize(), X = new THREE.Vector3().crossVectors(d, fwd).normalize(), Y = d.clone().negate(), Z = new THREE.Vector3().crossVectors(X, Y);
    Bf[k] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); } else Bf[k] = new THREE.Quaternion();
}
const H2 = wp(Ob.pelvis).y;
const clip = load('fbx/zombie crawl 2.fbx').animations[0];
const mix = new THREE.AnimationMixer(base); mix.clipAction(clip).play();
const N = Math.max(2, Math.round(clip.duration * 30)), fr = [];
for (let i = 0; i < N; i++) {
  mix.setTime(clip.duration * i / N); base.updateMatrixWorld(true);
  fr.push({ hp: wp(Ob.pelvis), q: keys.map((k) => wq(Ob[k]).multiply(Bq[k].clone().invert()).multiply(Bf[k])) });
}
mix.setTime(clip.duration - 1e-4); base.updateMatrixWorld(true); const hEnd = wp(Ob.pelvis);
// root motion: the hips travel; the loop wraps back. Root(t) = hips(0) + T * i / N with T = the last frame's place
// minus the first, one ordinary step on (so the wrap is not counted)
const T = new THREE.Vector3(hEnd.x - fr[0].hp.x, 0, hEnd.z - fr[0].hp.z);
const travel = T.length(), yaw = Math.atan2(-T.x, -T.z), Ry = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);   // turn it so he crawls along -z (his front)
const arr = new Float32Array(N * DF);
let mx = 0, mz = 0; fr.forEach((f, i) => { mx += f.hp.x - (fr[0].hp.x + T.x * i / N); mz += f.hp.z - (fr[0].hp.z + T.z * i / N); }); mx /= N; mz /= N;
fr.forEach((f, i) => {
  const r = new THREE.Vector3(f.hp.x - (fr[0].hp.x + T.x * i / N) - mx, 0, f.hp.z - (fr[0].hp.z + T.z * i / N) - mz).applyQuaternion(Ry);
  arr.set([r.x / H2, f.hp.y / H2, r.z / H2], i * DF);
  f.q.forEach((q, j) => { q.premultiply(Ry); if (i) { const o = (i - 1) * DF + 3 + j * 4; if (q.x * arr[o] + q.y * arr[o + 1] + q.z * arr[o + 2] + q.w * arr[o + 3] < 0) q.set(-q.x, -q.y, -q.z, -q.w); } arr.set(q.toArray(), i * DF + 3 + j * 4); });
});
const b = Buffer.from(J.ddata, 'base64'), old = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
const keep = J.crawl ? J.crawl.off : old.length, all = new Float32Array(keep + arr.length); all.set(old.subarray(0, keep)); all.set(arr, keep);
J.crawl = { n: N, dur: clip.duration, off: keep, travel: +(travel / H2).toFixed(4), hipY: +(fr.reduce((s, f) => s + f.hp.y, 0) / N / H2).toFixed(4) };
J.ddata = Buffer.from(all.buffer).toString('base64');
fs.writeFileSync(out, JSON.stringify(J));
console.log('crawl', 'dur', clip.duration.toFixed(2), 'N', N, 'travel m', travel.toFixed(2), 'yaw deg', (yaw * 180 / Math.PI).toFixed(0), 'hips', (J.crawl.hipY * H2).toFixed(2), 'H2', H2.toFixed(2), 'bytes', fs.statSync(out).size);
