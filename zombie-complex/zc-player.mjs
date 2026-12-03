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

export async function initPlayer({ scene, renderer, base = 'models/npc/', soldier = '../cqc/models/enemy-soldier.glb', vmHands = '../cqc/models/vm/vm-ak.glb' }) {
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
  // hand frames at bind: fingers (wrist -> middle knuckle) and palm normal (toward the body's middle), in the hand bone's own frame
  const HF = {}; for (const sd of ['L', 'R']) { const h = tb[sd + '_Hand'], m = tb[sd + '_Mid1'], th = tb[sd + '_Thumb1']; if (!h || !m || !th) continue;
    const hp = wp(h), F = wp(m).sub(hp).normalize(); let N = new THREE.Vector3().crossVectors(F, wp(th).sub(hp)).normalize();
    if (N.dot(new THREE.Vector3(-hp.x, 0, 0)) < 0) N.negate();
    const inv = wq(h).invert(); HF[sd] = { f: F.applyQuaternion(inv), n: N.applyQuaternion(inv) };
    HF[sd].fingers = ['Index', 'Mid', 'Ring', 'Pinky'].map(f => [1, 2, 3].map(j => tb[sd + '_' + f + j]).filter(Boolean));
    HF[sd].thumb = [1, 2, 3].map(j => tb[sd + '_Thumb' + j]).filter(Boolean); }
  const pouchL = new THREE.Vector3(0.16, hipR0.y - 0.03, 0.07);   // magazine pouch on your left hip (root frame: left = +x)
  // ---- state
  const st = { yaw: 0, bodyYaw: 0, phase: 0, w: {}, fp: true, ik: { R: null, L: null }, last: new THREE.Vector3(), vel: new THREE.Vector3(), init: false };
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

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

  // turn a hand so its fingers point along F and its palm faces N (world), then curl the fingers (rad per joint)
  const _bF = new THREE.Matrix4(), _bL = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  function orient(sd, F, N) { const h = bones[sd + '_Hand'], H = HF[sd]; if (!H) return;
    _x.copy(F).normalize(); _y.copy(N).addScaledVector(_x, -N.dot(_x)).normalize(); _z.crossVectors(_x, _y); _bF.makeBasis(_x, _y, _z);
    _x.copy(H.f); _y.copy(H.n).addScaledVector(_x, -H.n.dot(_x)).normalize(); _z.crossVectors(_x, _y); _bL.makeBasis(_x, _y, _z).invert();
    _q.setFromRotationMatrix(_bF.multiply(_bL)); h.quaternion.copy(h.parent.getWorldQuaternion(_q2).invert().multiply(_q)); h.updateMatrixWorld(true); }
  function curl(sd, ks, thumbK) { const H = HF[sd]; if (!H) return; const h = bones[sd + '_Hand'], hq = wq(h);
    const F = H.f.clone().applyQuaternion(hq), N = H.n.clone().applyQuaternion(hq), A = new THREE.Vector3().crossVectors(F, N).normalize();
    H.fingers.forEach((ch, i) => ch.forEach((b, j) => { const k = ks[i][j]; if (!k) return; _q.setFromAxisAngle(A, k).multiply(wq(b)); b.quaternion.copy(b.parent.getWorldQuaternion(_q2).invert().multiply(_q)); b.updateMatrixWorld(true); }));
    H.thumb.forEach((b, j) => { _q.setFromAxisAngle(F, (sd === 'R' ? -1 : 1) * thumbK * (j ? 0.5 : 0.3)).multiply(wq(b)); b.quaternion.copy(b.parent.getWorldQuaternion(_q2).invert().multiply(_q)); b.updateMatrixWorld(true); }); }
  const gx = new THREE.Vector3(), gy = new THREE.Vector3(), gz = new THREE.Vector3(), _F = new THREE.Vector3(), _N = new THREE.Vector3(), _W = new THREE.Vector3();
  const CURL_GRIP = (t) => [[0.25 + 0.35 * t, 0.45 + 0.35 * t, 0.35], [1.15, 1.25, 0.9], [1.2, 1.25, 0.9], [1.2, 1.2, 0.9]];   // index on the trigger
  const CURL_WRAP = [[1.0, 1.1, 0.8], [1.1, 1.2, 0.85], [1.15, 1.2, 0.85], [1.15, 1.15, 0.85]], CURL_LOOSE = [[0.35, 0.4, 0.3], [0.4, 0.45, 0.3], [0.45, 0.45, 0.3], [0.5, 0.45, 0.3]];
  const pouchW = (out) => root.localToWorld(out.copy(pouchL));
  // where each gun rides when it is not in your hands (body frame: +x your left, +z forward; the gun's grip point is placed,
  // its bore along d, its top along u): Glock muzzle down in a right-hip holster, AKM slung across the chest muzzle down-left,
  // AWM across the back muzzle up over the right shoulder
  const CARRY = { g17: { p: [-0.21, hipR0.y - 0.12, 0.03], d: [0, -1, 0.06], u: [-1, 0, 0] },
    akmn: { p: [-0.17, hipR0.y + 0.1, 0.19], d: [0.42, -0.9, 0.08], u: [-0.3, 0, 1] },
    awp: { p: [0.14, hipR0.y + 0.12, -0.19], d: [-0.38, 0.92, 0], u: [0, 0, -1] } };
  const CQ = {}; for (const k in CARRY) { const c = CARRY[k], z = new THREE.Vector3().fromArray(c.d).normalize().negate(), y = new THREE.Vector3().fromArray(c.u), x = new THREE.Vector3();
    y.addScaledVector(z, -y.dot(z)).normalize(); x.crossVectors(y, z); CQ[k] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
  function carry(type, outP, outQ) { const c = CARRY[type]; if (!c) return; root.updateMatrixWorld(); outP.fromArray(c.p); root.localToWorld(outP); outQ.copy(root.quaternion).multiply(CQ[type]); }

  // per frame. pos: feet (P.pos), yaw: view yaw (camera convention: looks -z at 0), crouch 0..1, run: Shift,
  // hands: { R: Vector3|null, L: Vector3|null } world targets (gun grip / handguard or controllers)
  function tick(dt, pos, yaw, crouch, run, hands, eye, recoil = 0) {
    // shoulders follow the view with a little lag; past 60 deg they catch up at once
    let dy = yaw - st.bodyYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    st.bodyYaw += Math.abs(dy) > 1.05 ? dy - Math.sign(dy) * 1.05 : dy * Math.min(1, dt * 6);
    gait(dt, pos, st.bodyYaw, crouch, run);
    // the body stands 12 cm behind the eyes (you see your chest and legs when you look down, not the inside of your neck)
    const bx = Math.sin(st.bodyYaw) * 0.12, bz = Math.cos(st.bodyYaw) * 0.12;
    root.position.set((eye ? eye.x : pos.x) + bx, pos.y, (eye ? eye.z : pos.z) + bz); root.rotation.y = st.bodyYaw + Math.PI;
    root.updateMatrixWorld(true);
    retarget();
    if (recoil > 0.001 && bones.Spine02) { _q.setFromAxisAngle(_v.set(Math.cos(st.bodyYaw), 0, -Math.sin(st.bodyYaw)), -0.07 * recoil).multiply(wq(bones.Spine02));   // the shot pushes your chest and shoulders back
      bones.Spine02.quaternion.copy(bones.Spine02.parent.getWorldQuaternion(_q2).invert().multiply(_q)); bones.Spine02.updateMatrixWorld(true); }
    if (hands) {
      const poleR = wp(bones.R_Upperarm).add(_v.set(Math.cos(st.bodyYaw) * 0.4, -0.6, -Math.sin(st.bodyYaw) * 0.4)), poleL = wp(bones.L_Upperarm).add(_v2.set(-Math.cos(st.bodyYaw) * 0.4, -0.6, Math.sin(st.bodyYaw) * 0.4));
      if (hands.q) { gx.set(1, 0, 0).applyQuaternion(hands.q); gy.set(0, 1, 0).applyQuaternion(hands.q); gz.set(0, 0, -1).applyQuaternion(hands.q); }   // gun right, up, forward
      if (hands.R) {
        if (hands.q) {   // firing hand fitted to the grip: palm on the grip's right side, knuckles forward, wrist behind
          _F.copy(gz).multiplyScalar(0.92).addScaledVector(gy, 0.25).normalize(); _N.copy(gx).negate();
          _W.copy(hands.R).addScaledVector(gx, 0.022).addScaledVector(_F, -0.07).addScaledVector(_N, -0.012);
          ik(bones.R_Upperarm, bones.R_Forearm, bones.R_Hand, _W, poleR); orient('R', _F, _N); curl('R', CURL_GRIP(hands.trig || 0), 0.9);
        } else ik(bones.R_Upperarm, bones.R_Forearm, bones.R_Hand, hands.R, poleR);
      }
      if (hands.L) {
        if (hands.q && hands.Lfit) {   // support hand: under the handguard (rifle) or cupping the firing hand (pistol)
          if (hands.kind === 'pistol') { _N.copy(gx).multiplyScalar(0.9).addScaledVector(gy, 0.3).normalize(); _F.copy(gz).multiplyScalar(0.6).addScaledVector(gy, -0.5).addScaledVector(gx, 0.4).normalize(); }
          else { _N.copy(gy).multiplyScalar(0.75).addScaledVector(gx, 0.65).normalize(); _F.copy(gz).multiplyScalar(0.85).addScaledVector(gx, 0.45).normalize(); }
          _W.copy(hands.L).addScaledVector(_N, -0.03).addScaledVector(_F, -0.065);
          ik(bones.L_Upperarm, bones.L_Forearm, bones.L_Hand, _W, poleL); orient('L', _F, _N); curl('L', CURL_WRAP, 0.8);
        } else {
          ik(bones.L_Upperarm, bones.L_Forearm, bones.L_Hand, hands.L, poleL);
          if (hands.Lq) { _F.set(0, -0.6, -0.8).applyQuaternion(hands.Lq); _N.set(1, 0, 0).applyQuaternion(hands.Lq); orient('L', _F, _N); }   // your left controller's pose
          curl('L', hands.Lmag ? CURL_WRAP : CURL_LOOSE, 0.5);
        }
      }
    }
    handsVM();
  }
  // ---- your CQC glove hands (the viewmodel pack's gloved hands, cqc/models/vm/vm-ak.glb, cut at the wrist like CQC step 104):
  // each pack hand is fitted onto the soldier's hand (wrist frame and length), its bones hang under the soldier's hand bone
  // and each finger joint takes the turn the soldier's matching finger joint made since bind (so the grip / curl poses drive
  // it). The soldier's own glove mesh is hidden. Opt-in (?cqchands=on), untested: on hold while the complex moves into CQC as a map.
  const PACK = { wrist: 'Hand', thumb1: 'Thumb1', thumb2: 'Thumb2', thumb3: 'Thumb3', point1: 'Index1', point2: 'Index2', point3: 'Index3',
    middle1: 'Mid1', middle2: 'Mid2', middle3: 'Mid3', ring1: 'Ring1', ring2: 'Ring2', ring3: 'Ring3', pink1: 'Pinky1', pink2: 'Pinky2', pink3: 'Pinky3' };
  const VMH = { sides: [] };
  if (/[?&]cqchands=on/.test(location.search)) new GLTFLoader().loadAsync(vmHands).then(gl => {
    let arms = null; gl.scene.traverse(o => { if (o.isSkinnedMesh && !arms) arms = o; }); if (!arms) return;
    gl.scene.updateMatrixWorld(true); root.updateMatrixWorld(true);
    // fit at the soldier's bind: put the root back at the origin and the hands' bones at bind while measuring
    const rp = root.position.clone(), rq = root.quaternion.clone(); root.position.set(0, 0, 0); root.quaternion.identity();
    model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.pose(); }); root.updateMatrixWorld(true);   // soldier at bind (open hands) for the fit
    const sk = arms.skeleton, nm = b => b.name.replace(/_\d+$/, ''), V3 = THREE.Vector3;
    const mat = [].concat(arms.material)[0].clone(); if (arms.geometry.attributes.tangent && mat.normalScale) mat.normalScale.y *= -1; mat.side = THREE.DoubleSide;
    for (const sd of ['L', 'R']) {
      const wr = sk.bones.find(b => nm(b) === sd + '_wrist'); if (!wr || !bones[sd + '_Hand']) continue;
      const list = []; wr.traverse(b => { if (b.isBone) list.push(b); });
      const I = new THREE.Matrix4(), bind = list.map(b => { const i = sk.bones.indexOf(b); return i >= 0 && !sk.boneInverses[i].equals(I) ? sk.boneInverses[i].clone().invert() : null; });
      list.forEach((b, k) => { if (!bind[k]) bind[k] = bind[list.indexOf(b.parent)].clone().multiply(new THREE.Matrix4().makeTranslation(b.position.x, b.position.y, b.position.z)); });
      const at = n => list.findIndex(b => nm(b) === sd + '_' + n), P = k => new V3().setFromMatrixPosition(bind[k]);
      const frame = (w, m, a, b) => { const x = m.clone().sub(w).normalize(), n = new V3().crossVectors(a.clone().sub(w), b.clone().sub(w)); const y = n.addScaledVector(x, -n.dot(x)).normalize(), z = new V3().crossVectors(x, y); return new THREE.Matrix4().makeBasis(x, y, z).setPosition(w); };
      const B = n => bones[sd + '_' + n], Wc = wp(B('Hand')), Mc = wp(B('Mid1')), Ic = wp(B('Index1')), Kc = wp(B('Pinky1'));
      const Fp = frame(P(0), P(at('middle1')), P(at('point1')), P(at('pink1'))), Fc = frame(Wc, Mc, Ic, Kc);
      const k = Wc.distanceTo(Mc) / P(0).distanceTo(P(at('middle1')));
      const X = Fc.clone().multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(Fp.clone().invert());   // pack bind space -> world (soldier at bind)
      const BW = bind.map(m => X.clone().multiply(m));                                                    // pack bones' bind (world)
      // geometry: vertices with half or more of their weight on this wrist's bones, into world at bind
      const g = arms.geometry, Pa = g.attributes.position, Na = g.attributes.normal, UVa = g.attributes.uv, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, Ix = g.index;
      const kOf = new Int16Array(sk.bones.length).fill(-1); list.forEach((b, j) => { const i = sk.bones.indexOf(b); if (i >= 0) kOf[i] = j; });
      const M = X.clone().multiply(arms.bindMatrix), Nm = new THREE.Matrix3().getNormalMatrix(M), map = new Int32Array(Pa.count).fill(-1), pos = [], nrm = [], uv = [], si = [], sw = [], idx = [], v = new V3();
      for (let i = 0; i < Pa.count; i++) { let w = 0; for (let c = 0; c < 4; c++) if (kOf[SI.getComponent(i, c)] >= 0) w += SW.getComponent(i, c); if (w < 0.5) continue;
        map[i] = pos.length / 3; v.fromBufferAttribute(Pa, i).applyMatrix4(M); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(Na, i).applyMatrix3(Nm).normalize(); nrm.push(v.x, v.y, v.z); uv.push(UVa.getX(i), UVa.getY(i));
        let tw = 0; const ws = []; for (let c = 0; c < 4; c++) { const kk = kOf[SI.getComponent(i, c)]; ws.push([kk < 0 ? 0 : kk, SW.getComponent(i, c)]); } ws.forEach(([kk, ww]) => { si.push(kk); sw.push(ww); }); }
      const cnt = Ix ? Ix.count : Pa.count; for (let t = 0; t + 2 < cnt; t += 3) { const a = map[Ix ? Ix.getX(t) : t], b = map[Ix ? Ix.getX(t + 1) : t + 1], c = map[Ix ? Ix.getX(t + 2) : t + 2]; if (a >= 0 && b >= 0 && c >= 0) idx.push(a, b, c); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); geo.setIndex(idx);
      // bones: the wrist hangs under the soldier's hand bone, the rest under their pack parents (bind locals)
      const nb = list.map(() => new THREE.Bone()), hb = B('Hand'), hbInv = hb.matrixWorld.clone().invert();
      list.forEach((b, j) => { const pj = list.indexOf(b.parent), L = pj < 0 ? hbInv.clone().multiply(BW[j]) : BW[pj].clone().invert().multiply(BW[j]); L.decompose(nb[j].position, nb[j].quaternion, nb[j].scale); (pj < 0 ? hb : nb[pj]).add(nb[j]); });
      const mesh = new THREE.SkinnedMesh(geo, mat); mesh.frustumCulled = false; mesh.castShadow = true; scene.add(mesh); mesh.bindMode = 'detached';
      mesh.bind(new THREE.Skeleton(nb, BW.map(m => m.clone().invert())), new THREE.Matrix4());
      // finger drivers: soldier finger bind world turn, pack bone bind world turn
      const drv = list.map((b, j) => { const c = PACK[nm(b).slice(2)]; if (!c || c === 'Hand' || !B(c)) return null; return { j, cc: B(c), c0: wq(B(c)), p0: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(BW[j])) }; }).filter(Boolean);
      VMH.sides.push({ sd, nb, drv, mesh });
    }
    root.position.copy(rp); root.quaternion.copy(rq); root.updateMatrixWorld(true);
    if (VMH.sides.length) model.traverse(o => { if (o.isMesh && /Gloves/.test(o.material && o.material.name || '')) o.visible = false; });   // the soldier's own gloves
  }).catch(e => console.warn('cqc hands', e));
  const _hq = new THREE.Quaternion();
  function handsVM() { for (const S of VMH.sides) for (const d of S.drv) {   // pack finger joint world = soldier joint's turn since bind x pack bind
    _q.copy(wq(d.cc)).multiply(_hq.copy(d.c0).invert()).multiply(d.p0); const b = S.nb[d.j]; b.quaternion.copy(b.parent.getWorldQuaternion(_q2).invert().multiply(_q)); b.updateMatrixWorld(true); } }

  return { tick, root, setFirstPerson, st, bones, pouchW, carry };
}
