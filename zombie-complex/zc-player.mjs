// Your body: the CQC soldier (../cqc/models/enemy-soldier.glb, its own Character Creator rig and weights), driven by the
// Mixamo Pro Rifle Pack locomotion (models/npc/panim.*, tools/bake_zanim.mjs player) through a world-space retarget:
//   source = the X Bot skeleton playing the clips; each mapped target bone gets the source bone's world rotation change since
//   bind, applied on top of the target's bind turned onto the X Bot's T-pose (its A-pose arms are swung up first), so the
//   gaits fit the soldier. Unmapped bones (twists, share bones, fingers) keep their bind relative to their parent.
// First person: the body stands under the camera (a little behind the eyes), turns with your view (shoulders lag a little),
// head / helmet / eyes hidden. Gait: 8-direction walk / run (Shift) / crouch walk blended by your real velocity in the body's
// frame, idle when still; arms reach to the held gun (two-bone IK) on a computer, to the controllers in a headset.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MAP = { Hips: 'Hip', Spine: 'Waist', Spine1: 'Spine01', Spine2: 'Spine02', Neck: 'NeckTwist01', Head: 'Head',
  LeftShoulder: 'L_Clavicle', LeftArm: 'L_Upperarm', LeftForeArm: 'L_Forearm', LeftHand: 'L_Hand',
  RightShoulder: 'R_Clavicle', RightArm: 'R_Upperarm', RightForeArm: 'R_Forearm', RightHand: 'R_Hand',
  LeftUpLeg: 'L_Thigh', LeftLeg: 'L_Calf', LeftFoot: 'L_Foot', LeftToeBase: 'L_ToeBase',
  RightUpLeg: 'R_Thigh', RightLeg: 'R_Calf', RightFoot: 'R_Foot', RightToeBase: 'R_ToeBase' };
const CHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head',
  LeftShoulder: 'LeftArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', LeftHand: 'LeftHandMiddle1',
  RightShoulder: 'RightArm', RightArm: 'RightForeArm', RightForeArm: 'RightHand', RightHand: 'RightHandMiddle1',
  LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToeBase', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToeBase' };
const TCHILD = { Hip: 'Waist', Waist: 'Spine01', Spine01: 'Spine02', Spine02: 'NeckTwist01', NeckTwist01: 'Head',
  L_Clavicle: 'L_Upperarm', L_Upperarm: 'L_Forearm', L_Forearm: 'L_Hand', L_Hand: 'L_Mid1', R_Clavicle: 'R_Upperarm', R_Upperarm: 'R_Forearm', R_Forearm: 'R_Hand', R_Hand: 'R_Mid1',
  L_Thigh: 'L_Calf', L_Calf: 'L_Foot', L_Foot: 'L_ToeBase', R_Thigh: 'R_Calf', R_Calf: 'R_Foot', R_Foot: 'R_ToeBase' };
const GAIT = { walk: 1.8, run: 4.8, cwalk: 1.1 };      // clip speeds (m/s, X Bot size; CQC 3.61 measured)
const HIDE_FP = /HeadMasked|Helmet1|SunGlusses|Eye/;   // not drawn in first person

export async function initPlayer({ scene, renderer, base = 'models/npc/', soldier = '../cqc/models/enemy-soldier.glb' }) {
  const [J, bin, gltf] = await Promise.all([fetch(base + 'panim.json').then(r => r.json()), fetch(base + 'panim.bin').then(r => r.arrayBuffer()), new GLTFLoader().loadAsync(soldier)]);
  const Qa = new Int16Array(bin, 0, J.qn), Ha = new Float32Array(bin, J.qn * 2, J.hn);
  // ---- source: X Bot skeleton (not drawn)
  const src = new THREE.Group(), sb = J.bones.map(b => { const o = new THREE.Bone(); o.name = b.n; o.position.fromArray(b.t); o.quaternion.fromArray(b.q); return o; });
  J.bones.forEach((b, i) => (b.p >= 0 ? sb[b.p] : src).add(sb[i])); src.updateMatrixWorld(true);
  const S = n => sb[J.bones.findIndex(b => b.n === n)];
  const clips = {}; for (const c of J.clips) {
    const times = Float32Array.from({ length: c.N }, (_, f) => f / J.fps), tr = [];
    c.bones.forEach((bi, k) => { const v = new Float32Array(c.N * 4); for (let f = 0; f < c.N; f++) { const o = c.qo + (f * c.bones.length + k) * 4; for (let e = 0; e < 4; e++) v[f * 4 + e] = Qa[o + e] / 32767; } tr.push(new THREE.QuaternionKeyframeTrack(sb[bi].name + '.quaternion', times, v)); });
    tr.push(new THREE.VectorKeyframeTrack(sb[0].name + '.position', times, Ha.subarray(c.ho, c.ho + c.N * 3)));
    clips[c.n] = new THREE.AnimationClip(c.n, c.dur, tr); }
  const mixer = new THREE.AnimationMixer(src), act = {};
  for (const k in clips) { const a = mixer.clipAction(clips[k]); a.setLoop(THREE.LoopRepeat).play(); a.setEffectiveWeight(0); act[k] = a; }
  // ---- target: the soldier
  const root = new THREE.Group(), model = gltf.scene; root.add(model); scene.add(root);
  const tb = {}; model.traverse(o => { if (o.isBone) { const m = o.name.match(/^CC_Base_(.+?)_\d+$/); if (m) tb[m[1]] = o; }
    if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.userData.fpHide = HIDE_FP.test(o.material && o.material.name || ''); } });
  model.updateMatrixWorld(true);
  // fit: model to 1.72 m eye-to-floor-ish (soldier is ~1.82 m), feet on y 0
  const box = new THREE.Box3().setFromObject(model), H = box.max.y - box.min.y;
  const wq = o => o.getWorldQuaternion(new THREE.Quaternion()), wp = o => o.getWorldPosition(new THREE.Vector3());
  const pairs = [];
  for (const s in MAP) { const t = tb[MAP[s]]; if (!t) continue;
    const sp = S(s), sc = CHILD[s] && S(CHILD[s]), tc = TCHILD[MAP[s]] && tb[TCHILD[MAP[s]]];
    let align = new THREE.Quaternion();
    if (sc && tc) align.setFromUnitVectors(wp(tc).sub(wp(t)).normalize(), wp(sc).sub(wp(sp)).normalize());
    pairs.push({ s: sp, t, qS0: wq(sp), qT: align.multiply(wq(t)), name: s }); }
  // bones with no direction of their own (head, toes) take their parent's swing
  const hipS0 = S('Hips').position.clone(), hipT = tb.Hip, hipR0 = wp(tb.Hip), kH = hipR0.y / wp(S('Hips')).y;   // root is at the origin here: hipR0 is in root space
  const bones = {}; for (const k in tb) bones[k] = tb[k];
  // ---- state
  const st = { yaw: 0, bodyYaw: 0, phase: 0, w: {}, fp: true, ik: { R: null, L: null }, last: new THREE.Vector3(), vel: new THREE.Vector3(), init: false };
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();

  function setFirstPerson(fp) { st.fp = fp; model.traverse(o => { if (o.isMesh && o.userData.fpHide) o.visible = !fp; }); }
  setFirstPerson(true);

  // gait weights: 8 directions x walk / run / crouch walk, idle; one shared phase so the feet stay in step across blends
  function gait(dt, pos, yaw, crouch, run) {
    if (!st.init) { st.last.copy(pos); st.init = true; }
    const v = _v.copy(pos).sub(st.last).divideScalar(Math.max(dt, 1e-3)); v.y = 0; st.last.copy(pos);
    st.vel.lerp(v, Math.min(1, dt * 10)); const sp = Math.hypot(st.vel.x, st.vel.z);
    // body frame: forward = -z rotated by yaw
    const s = Math.sin(yaw), c = Math.cos(yaw), fw = -(st.vel.x * s + st.vel.z * c), rt = st.vel.x * c - st.vel.z * s;
    const ang = Math.atan2(rt, fw), di = ((ang / (Math.PI / 4)) % 8 + 8) % 8, d0 = Math.floor(di) % 8, d1 = (d0 + 1) % 8, f1 = di - Math.floor(di);
    const move = Math.min(1, sp / 0.35), kind = crouch > 0.5 ? 'cwalk' : run && sp > 2 ? 'run' : 'walk';
    const kRun = kind === 'run' ? Math.min(1, (sp - 1.6) / 1.4) : 0;
    const W = {}; for (const k in act) W[k] = 0;
    const idle = crouch > 0.5 ? 'crouch idle aim' : 'idle aim'; W[idle] = 1 - move;
    const put = (g, k) => { W[g + d0] += k * (1 - f1); W[g + d1] += k * f1; };
    if (kind === 'cwalk') put('cwalk', move); else { put('walk', move * (1 - kRun)); put('run', move * kRun); }
    // phase: one stride per clip cycle, advanced by real speed over the blended clip speed (clips are 1 s walk, 0.5 s run)
    const clipSp = (kind === 'cwalk' ? GAIT.cwalk : GAIT.walk * (1 - kRun) + GAIT.run * kRun) * kH, cyc = kind === 'run' ? 0.5 * kRun + 1 * (1 - kRun) : 1;
    st.phase = (st.phase + dt * (move > 0.02 ? sp / clipSp / cyc : 0)) % 1;
    for (const k in act) { const a = act[k], w = (st.w[k] = (st.w[k] || 0) + (W[k] - (st.w[k] || 0)) * Math.min(1, dt * 9)); a.setEffectiveWeight(w);
      a.time = /idle/.test(k) ? (a.time + dt) % clips[k].duration : st.phase * clips[k].duration; }
    mixer.update(0);
  }
  // retarget source pose onto the soldier
  function retarget() {
    src.updateMatrixWorld(true);
    for (const p of pairs) {
      _q.copy(root.quaternion).multiply(wq(p.s)).multiply(_q2.copy(p.qS0).invert()).multiply(p.qT);   // target world rotation (root turn x source change x bind)
      const pw = p.t.parent.getWorldQuaternion(_q2); p.t.quaternion.copy(pw.invert().multiply(_q)); p.t.updateMatrixWorld(true);
    }
    // hips height / sway in the hip's parent space
    _v.copy(S('Hips').position).sub(hipS0).multiplyScalar(kH).add(hipR0); root.localToWorld(_v);
    hipT.position.copy(hipT.parent.worldToLocal(_v)); hipT.updateMatrixWorld(true);
  }
  // two-bone IK (upper arm, forearm, hand) to a world target, elbow toward pole
  const ik = (up, lo, hand, target, pole) => {
    const a = wp(up), b = wp(lo), c = wp(hand), la = a.distanceTo(b), lb = b.distanceTo(c);
    const t = target.clone(), d = Math.min(t.distanceTo(a), la + lb - 1e-3), dir = t.sub(a).normalize();
    const cosA = (la * la + d * d - lb * lb) / (2 * la * d), A = Math.acos(Math.max(-1, Math.min(1, cosA)));
    const pn = pole.clone().sub(a); pn.sub(dir.clone().multiplyScalar(pn.dot(dir))).normalize();
    const elbow = a.clone().addScaledVector(dir, Math.cos(A) * la).addScaledVector(pn, Math.sin(A) * la);
    const rot = (bone, from, to) => { const q = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()); const wqb = wq(bone); const pw = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); bone.quaternion.copy(pw.multiply(q.multiply(wqb))); bone.updateMatrixWorld(true); };
    rot(up, wp(lo).sub(a), elbow.clone().sub(a));
    rot(lo, wp(hand).sub(wp(lo)), a.clone().addScaledVector(dir, d).sub(wp(lo)));
  };

  // per frame. pos: feet (P.pos), yaw: view yaw (camera convention: looks -z at 0), crouch 0..1, run: Shift,
  // hands: { R: Vector3|null, L: Vector3|null } world targets (gun grip / handguard or controllers)
  function tick(dt, pos, yaw, crouch, run, hands, eye) {
    // shoulders follow the view with a little lag; past 60 deg they catch up at once
    let dy = yaw - st.bodyYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    st.bodyYaw += Math.abs(dy) > 1.05 ? dy - Math.sign(dy) * 1.05 : dy * Math.min(1, dt * 6);
    gait(dt, pos, st.bodyYaw, crouch, run);
    // the body stands 12 cm behind the eyes (you see your chest and legs when you look down, not the inside of your neck)
    const bx = Math.sin(st.bodyYaw) * 0.12, bz = Math.cos(st.bodyYaw) * 0.12;
    root.position.set((eye ? eye.x : pos.x) + bx, pos.y, (eye ? eye.z : pos.z) + bz); root.rotation.y = st.bodyYaw + Math.PI;
    root.updateMatrixWorld(true);
    retarget();
    if (hands) {
      if (hands.R) ik(bones.R_Upperarm, bones.R_Forearm, bones.R_Hand, hands.R, wp(bones.R_Upperarm).add(_v.set(Math.cos(st.bodyYaw) * 0.4, -0.6, -Math.sin(st.bodyYaw) * 0.4)));
      if (hands.L) ik(bones.L_Upperarm, bones.L_Forearm, bones.L_Hand, hands.L, wp(bones.L_Upperarm).add(_v.set(-Math.cos(st.bodyYaw) * 0.4, -0.6, Math.sin(st.bodyYaw) * 0.4)));
    }
  }
  return { tick, root, setFirstPerson, st, bones };
}
