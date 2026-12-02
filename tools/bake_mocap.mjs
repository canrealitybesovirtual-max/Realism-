// Bakes the Mixamo Pro Rifle Pack (FBX, without skin, 30 fps) into cqc/models/anim/mocap.json (CQC 3.61 MOCAP).
// Run from a folder with three@0.170 installed and fbx/ holding the FBX files. three r170 FBXLoader needs one patch for the
// current Mixamo files: in BinaryParser.endOfContent, return true when the next 25 bytes are all zero (their footer).
import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
const L = new FBXLoader();
const load = (f) => { const b = fs.readFileSync(f); return L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const base = load('fbx/X Bot.fbx');
const bone = (n) => base.getObjectByName('mixamorig' + n);
const J = { hips: 'Hips', spine: 'Spine', chest: 'Spine2', thL: 'LeftUpLeg', knL: 'LeftLeg', anL: 'LeftFoot', thR: 'RightUpLeg', knR: 'RightLeg', anR: 'RightFoot' };
const O = {}; for (const k in J) O[k] = bone(J[k]);
base.updateMatrixWorld(true);
const R = new THREE.Quaternion(0, 1, 0, 0);        // 180 deg about Y: Mixamo faces +Z, the game's driver faces -Z
const conv = (q) => q.clone().premultiply(R).multiply(R.clone().invert());
const cpos = (v) => new THREE.Vector3(-v.x, v.y, -v.z).multiplyScalar(0.01);
const wq = (o) => conv(o.getWorldQuaternion(new THREE.Quaternion()));
const wp = (o) => cpos(o.getWorldPosition(new THREE.Vector3()));
const bindQ = {}; for (const k in O) bindQ[k] = wq(O[k]);
const H = wp(O.hips).y, ankB = (wp(O.anL).y + wp(O.anR).y) / 2;
console.log('H', H.toFixed(3), 'ankle', ankB.toFixed(3));
const D = (k) => wq(O[k]).multiply(bindQ[k].clone().invert());   // driver frame: delta from the T-pose bind
const mixer = new THREE.AnimationMixer(base);
const CL = [
  ['idle', 'idle'], ['idleA', 'idle aiming'], ['cidle', 'idle crouching'], ['cidleA', 'idle crouching aiming'],
  ...['forward', 'forward right', 'right', 'backward right', 'backward', 'backward left', 'left', 'forward left'].flatMap((d, i) => [
    ['walk' + i, 'walk ' + d], ['run' + i, 'run ' + d], ['sprint' + i, 'sprint ' + d], ['cwalk' + i, 'walk crouching ' + d]]),
  ['turnL', 'turn 90 left'], ['turnR', 'turn 90 right'], ['cturnL', 'crouching turn 90 left'], ['cturnR', 'crouching turn 90 right']
];
const F = 35, out = { v: 1, H, fps: 30, F, clips: {} }, all = [];
const v = new THREE.Vector3();
for (const [key, file] of CL) {
  const clip = load('fbx/' + file + '.fbx').animations[0];
  mixer.stopAllAction(); mixer.uncacheRoot(base); const a = mixer.clipAction(clip); a.play();
  const N = Math.max(2, Math.round(clip.duration * 30));
  const fr = [];
  for (let i = 0; i < N; i++) {
    mixer.setTime(clip.duration * i / N); base.updateMatrixWorld(true);
    const P = {}; for (const k in O) P[k] = wp(O[k]);
    const Dp = D('hips'), Ds = D('spine'), Dc = D('chest');
    fr.push({ P, Dp, Ds, Dc, fL: D('anL'), fR: D('anR') });
  }
  // 3.63 turn clips: taken out of the turn (the game turns his root): every frame de-rotated by how far his hips have turned
  let turnTot = 0;
  if (/turn/.test(key)) {
    const yawOf = (q) => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q); return Math.atan2(-f.x, -f.z); };
    let px = 0, pz = 0; for (const f of fr) { px += f.P.hips.x; pz += f.P.hips.z; } px /= N; pz /= N;
    let prev = yawOf(fr[0].Dp), acc = 0; const y0 = prev;
    fr.forEach((f) => {
      const y = yawOf(f.Dp); let d = y - prev; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; acc += d; prev = y;
      const Rt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -acc);
      for (const k in f.P) { const v = f.P[k]; const r = new THREE.Vector3(v.x - px, 0, v.z - pz).applyQuaternion(Rt); v.x = r.x + px; v.z = r.z + pz; }
      for (const k of ['Dp', 'Ds', 'Dc', 'fL', 'fR']) f[k].premultiply(Rt);
      f.acc = acc;
    });
    turnTot = acc;
    console.log('   turn', (acc * 180 / Math.PI).toFixed(0), 'deg');
  }
  // travel direction: the stance foot's backward slide; speed: median slide speed while the foot is on the ground
  let sx = 0, sz = 0;
  for (let i = 0; i < N; i++) { const A = fr[i], B = fr[(i + 1) % N]; for (const s of ['L', 'R']) { const o = s === 'L' ? 'R' : 'L'; if (A.P['an' + s].y < A.P['an' + o].y) { sx -= B.P['an' + s].x - A.P['an' + s].x; sz -= B.P['an' + s].z - A.P['an' + s].z; } } }
  const tdx = Math.sin(Math.atan2(sx, -sz)), tdz = -Math.cos(Math.atan2(sx, -sz)); const vs = [];
  for (const s of ['L', 'R']) { let my = 1e9; for (const f of fr) my = Math.min(my, f.P['an' + s].y); for (let i = 0; i < N; i++) { const A = fr[i], B = fr[(i + 1) % N]; if (A.P['an' + s].y < my + 0.03 && B.P['an' + s].y < my + 0.03) vs.push(-((B.P['an' + s].x - B.P.hips.x - A.P['an' + s].x + A.P.hips.x) * tdx + (B.P['an' + s].z - B.P.hips.z - A.P['an' + s].z + A.P.hips.z) * tdz) * N / clip.duration); } }
  vs.sort((x, y) => x - y); const n = vs.length;
  const moving = !/idle|turn/.test(key);
  const spd = moving && n ? vs[n >> 1] : 0, dir = moving ? Math.atan2(sx, -sz) : 0;   // dir: 0 forward (-Z), + to his right (+X)
  // chest yaw: its clip mean removed (the rifle clips turn the chest; the game aims it)
  let cx = 0, cz = 0; for (const f of fr) { const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(f.Dc); cx += fw.x; cz += fw.z; }
  const m = Math.atan2(-cx, -cz), Rm = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -m);
  // root under him: some clips carry root motion (the hips travel and wrap at the loop), some are in place.
  // Root(t) = hips(0) + travel * t / dur, the travel = the sum of frame steps minus the wrap jump.
  let tx = 0, tz = 0;
  for (let i = 0; i + 1 < N; i++) { tx += fr[i + 1].P.hips.x - fr[i].P.hips.x; tz += fr[i + 1].P.hips.z - fr[i].P.hips.z; }
  const lastX = fr[N - 1].P.hips.x - fr[N - 2].P.hips.x, lastZ = fr[N - 1].P.hips.z - fr[N - 2].P.hips.z;
  tx += lastX; tz += lastZ;                                          // one more ordinary step for the frame before the wrap
  if (!moving) { tx = 0; tz = 0; }
  const roots = fr.map((f, i) => ({ x: fr[0].P.hips.x + tx * i / N, z: fr[0].P.hips.z + tz * i / N }));
  let hx = 0, hz = 0; fr.forEach((f, i) => { hx += f.P.hips.x - roots[i].x; hz += f.P.hips.z - roots[i].z; }); hx /= N; hz /= N;
  roots.forEach((r) => { r.x += hx; r.z += hz; });
  if (moving) console.log('   travel', Math.hypot(tx, tz).toFixed(2));
  // idles: the bladed rifle stance turned 45 % back toward his front (it read as twisted)
  let Ra = new THREE.Quaternion();
  if (!moving) { let px = 0, pz = 0; for (const f of fr) { const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(f.Dp); px += fw.x; pz += fw.z; } Ra.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.45 * Math.atan2(-px, -pz)); }
  // phase 0: left ankle furthest along the travel direction
  let i0 = 0;
  if (moving) { let best = -1e9; const ttx = Math.sin(dir), ttz = -Math.cos(dir); fr.forEach((f, i) => { const d = (f.P.anL.x - roots[i].x) * ttx + (f.P.anL.z - roots[i].z) * ttz; if (d > best) { best = d; i0 = i; } }); }
  const arr = new Float32Array(N * F);
  const ql = (a, b) => a.clone().invert().multiply(b);
  for (let j = 0; j < N; j++) {
    const jj = (j + i0) % N, f = fr[jj], o = j * F, rt = roots[jj];
    const Dc = f.Dc.clone().premultiply(Rm), Dp = f.Dp.clone().premultiply(Ra), Ds = f.Ds.clone().premultiply(Ra);
    const rel = (P) => new THREE.Vector3(P.x - rt.x, P.y, P.z - rt.z).applyQuaternion(Ra);
    const put = (k, vals) => vals.forEach((x, i) => { arr[o + k + i] = x; });
    { const hp = rel(f.P.hips); put(0, [hp.x / H, hp.y / H, hp.z / H]); }
    put(3, Dp.toArray()); put(7, ql(Dp, Ds).toArray()); put(11, ql(Ds, Dc).toArray());
    let k = 15;
    for (const s of ['L', 'R']) {
      const an = rel(f.P['an' + s]), kn = rel(f.P['kn' + s]), th = rel(f.P['th' + s]);
      put(k, [an.x / H, (an.y - ankB) / H, an.z / H]); k += 3;
      const mid = th.clone().add(an).multiplyScalar(0.5), pole = kn.clone().sub(mid); const ax = an.clone().sub(th).normalize(); pole.addScaledVector(ax, -pole.dot(ax)).normalize();
      put(k, pole.toArray()); k += 3;
      put(k, f['f' + s].clone().premultiply(Ra).toArray()); k += 4;
    }
  }
  // canonical quaternion sign continuity
  for (const q0 of [3, 7, 11, 21, 31]) for (let j = 1; j < N; j++) { const a = (j - 1) * F + q0, b = j * F + q0; let d = 0; for (let t = 0; t < 4; t++) d += arr[a + t] * arr[b + t]; if (d < 0) for (let t = 0; t < 4; t++) arr[b + t] *= -1; }
  out.clips[key] = { n: N, dur: clip.duration, spd: +spd.toFixed(4), dir: +dir.toFixed(4), off: all.length, turn: +turnTot.toFixed(4), ty: turnTot ? fr.map((f) => +f.acc.toFixed(4)) : undefined };
  all.push(...arr);
  console.log(key.padEnd(8), file.padEnd(28), 'N', N, 'spd', spd.toFixed(2), 'dir', (dir * 180 / Math.PI).toFixed(0), 'hipY', (fr[0].P.hips.y).toFixed(2));
}
out.data = Buffer.from(new Float32Array(all).buffer).toString('base64');
fs.writeFileSync('mocap.json', JSON.stringify(out));
console.log('bytes', fs.statSync('mocap.json').size);

// ---- 3.62 death clips: every ragdoll part's driver frame (world, his frame) per frame; the ragdoll's muscles follow it ----
{
  const SEG = { pelvis: 'Hips', spine: 'Spine', neck: 'Neck', thighL: 'LeftUpLeg', thighR: 'RightUpLeg', shinL: 'LeftLeg', shinR: 'RightLeg',
    upperArmL: 'LeftArm', upperArmR: 'RightArm', foreArmL: 'LeftForeArm', foreArmR: 'RightForeArm' };
  const CHILD = { thighL: 'LeftLeg', thighR: 'RightLeg', shinL: 'LeftFoot', shinR: 'RightFoot', upperArmL: 'LeftForeArm', upperArmR: 'RightForeArm', foreArmL: 'LeftHand', foreArmR: 'RightHand' };
  const keys = Object.keys(SEG), Ob = {}, Bq = {}, Bf = {};
  mixer.stopAllAction(); mixer.uncacheRoot(base);
  for (const k in base.children) { /* reset */ }
  // the bind (T-pose) is restored by loading a fresh base
  const base2 = load('fbx/X Bot.fbx'); base2.updateMatrixWorld(true);
  const bone2 = (n) => base2.getObjectByName('mixamorig' + n);
  const fwd = new THREE.Vector3(0, 0, -1);
  for (const k of keys) {
    Ob[k] = bone2(SEG[k]); Bq[k] = wq(Ob[k]);
    if (CHILD[k]) {                                                  // limbs: the driver frame of the bone as it lies in the T-pose (Y = -bone, X = bone x forward: the hinge)
      const d = wp(bone2(CHILD[k])).sub(wp(Ob[k])).normalize(), X = new THREE.Vector3().crossVectors(d, fwd).normalize(), Y = d.clone().negate(), Z = new THREE.Vector3().crossVectors(X, Y);
      Bf[k] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    } else Bf[k] = new THREE.Quaternion();
  }
  const mix2 = new THREE.AnimationMixer(base2), DF = 3 + keys.length * 4, dl = [], dclips = {};
  const H2 = wp(Ob.pelvis).y;
  for (const [key, file] of [['front', 'death from the front'], ['back', 'death from the back'], ['right', 'death from right'], ['headF', 'death from front headshot'],
    ['headB', 'death from back headshot'], ['headC', 'death crouching headshot front'], ['walk', 'walkdie']]) {
    const clip = load('fbx/' + file + '.fbx').animations[0];
    mix2.stopAllAction(); mix2.uncacheRoot(base2); mix2.clipAction(clip).play();
    const N = Math.max(2, Math.round(clip.duration * 30)), arr = new Float32Array(N * DF);
    let p0 = null, landT = clip.duration;
    for (let i = 0; i < N; i++) {
      mix2.setTime(Math.min(clip.duration * i / (N - 1), clip.duration - 1e-4)); base2.updateMatrixWorld(true);
      const hp = wp(Ob.pelvis); if (!p0) p0 = hp.clone();
      if (hp.y < 0.35 * H2 && landT === clip.duration) landT = clip.duration * i / (N - 1);
      arr.set([(hp.x - p0.x) / H2, hp.y / H2, (hp.z - p0.z) / H2], i * DF);
      keys.forEach((k, j) => { const q = wq(Ob[k]).multiply(Bq[k].clone().invert()).multiply(Bf[k]); if (i) { const o = (i - 1) * DF + 3 + j * 4; if (q.x * arr[o] + q.y * arr[o + 1] + q.z * arr[o + 2] + q.w * arr[o + 3] < 0) q.set(-q.x, -q.y, -q.z, -q.w); } arr.set(q.toArray(), i * DF + 3 + j * 4); });
    }
    dclips[key] = { n: N, dur: clip.duration, land: +landT.toFixed(3), off: dl.length };
    dl.push(...arr);
    console.log('death', key.padEnd(6), file.padEnd(32), 'dur', clip.duration.toFixed(2), 'hips on the floor at', landT.toFixed(2));
  }
  out.dF = DF; out.dKeys = keys; out.deaths = dclips; out.ddata = Buffer.from(new Float32Array(dl).buffer).toString('base64');
  fs.writeFileSync('mocap.json', JSON.stringify(out));
  console.log('bytes', fs.statSync('mocap.json').size);
}
