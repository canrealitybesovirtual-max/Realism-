import * as THREE from 'three';
import type { RatRuntime, RatView, Surroundings } from '../core/types';
import { ACTS } from './anim/acts';
import { Ctx, restPose } from './anim/ctx';
import { type Frame, Gait } from './anim/gait';
import { Life } from './anim/life';
import { Limb } from './anim/limb';
import { clamp, eulerQ, lerp, limitQ, spring, ss, TAU } from './anim/math';
import { C, F, N, PAW, paw, type Pose } from './anim/pose';
import { bone, BONES, Rig, type RigInfo, TAIL } from './anim/rig';
import { Tail, type TailPose } from './anim/tail';
export type { RigInfo } from './anim/rig';

/** Per channel, the most an action moves it within a frame (1/60 s) of its own accord: metres, radians or shares. */
const JUMP = new Float64Array(N).fill(Infinity);
JUMP.fill(0.009, C.hx, C.rx).fill(0.2, C.rx, C.jaw).fill(0.3, C.mouth, C.paw);
for (let i = 0; i < 4; i++) {
  const o = paw(i);
  JUMP.fill(0.024, o + F.x, o + F.pitch)
    .fill(0.5, o + F.pitch, o + F.sx)
    .fill(0.024, o + F.hx, o + F.body);
  JUMP[o + F.free] = JUMP[o + F.head] = JUMP[o + F.body] = 0.34;
  JUMP[o + F.sx] = JUMP[o + F.sz] = 0.02;
}

export interface AnimatorOut {
  /** Eyelids 0..1, chest fill 0..1; `lick` (tongue out, 0..1) is written too, for the morph of that name on the mouth mesh. */
  morphs: { blinkL: number; blinkR: number; breath: number; lick?: number };
  /** Placed in the world here: position, rotation and scale. */
  root: THREE.Object3D;
}

/** How far walls may push the trunk off its path (m). */
const ROOM = 0.028;
/** How far planted paws may draw the trunk (m). */
const REACH = 0.04;
const PELVIS = bone('pelvis'),
  S1 = bone('spine1'),
  S4 = bone('spine4'),
  NECK = bone('neck'),
  HEAD = bone('head'),
  JAW = bone('jaw'),
  NOSE = bone('nose');
const CHAIN = [PELVIS, S1, S1 + 1, S1 + 2, S4, NECK, HEAD];
const EAR = [bone('ear_l'), bone('ear_r')],
  EYE = [bone('eye_l'), bone('eye_r')],
  WHISK = [bone('whisk_l'), bone('whisk_r')],
  SCAP = [bone('scapula_l'), bone('scapula_r')],
  TAIL1 = bone('tail1');
/** Joints used to fold the head round to the body, with how willingly each gives and how far it may go. */
const FOLD = [
  { joint: HEAD, parent: NECK, ch: C.dx, gain: 0.7, x: 0.62, y: 0.72, z: 0.5 },
  { joint: NECK, parent: S4, ch: C.nx, gain: 0.7, x: 0.58, y: 0.6, z: 0.33 },
  { joint: S1 + 2, parent: S1 + 1, ch: C.ux, gain: 0.8, x: 0.5, y: 0.7, z: 0.5 },
  { joint: S1, parent: PELVIS, ch: C.lx, gain: 0.8, x: 0.55, y: 0.72, z: 0.44 },
] as const;
/** The trunk as balls (centre in the standing rat, radius with the fur pressed flat). */
const BALLS = [
  { joint: PELVIS, at: new THREE.Vector3(0, 0.052, -0.05), r: 0.03, fat: 0.003, belly: 0.002 },
  { joint: S1 + 1, at: new THREE.Vector3(0, 0.048, -0.012), r: 0.031, fat: 0.005, belly: 0.008 },
  { joint: S4, at: new THREE.Vector3(0, 0.042, 0.018), r: 0.023, fat: 0.003, belly: 0 },
];
/** What has to fit between walls: how far the body lies in beside something, fur pressed flat. */
const TRUNK = [
  { joint: S1 + 1, at: new THREE.Vector3(0, 0.004, 0), r: 0.026 },
  { joint: PELVIS, at: new THREE.Vector3(0, 0.004, -0.008), r: 0.026 },
  { joint: S4, at: new THREE.Vector3(), r: 0.021 },
  { joint: PELVIS, at: new THREE.Vector3(0, -0.004, -0.03), r: 0.015 },
] as const;
/** Radius of the running wheel (m), as built in world/kinds. */
const WHEEL = 0.14;
const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0);
const ball = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
  heart = new THREE.Vector3(),
  ballW = new THREE.Vector3(),
  fromW = new THREE.Vector3();
const v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  t = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  mat = new THREE.Matrix4();

/**
 * Drives the skeleton from what the mind says the body is doing.
 * Each frame: action -> pose channels -> eased -> steps and sway -> spine -> mouth on its target -> legs (IK) -> tail (chain) -> bones.
 * The animator owns root's transform (including `morph.scale`) and every bone's position, rotation and scale.
 */
export class Animator {
  private readonly rig: Rig;
  private readonly bone: THREE.Bone[];
  private readonly rest: Pose;
  private readonly want: Pose;
  private readonly out: Pose;
  /** Offsets that carry the old motion into the new one and die away (value, velocity). */
  private readonly off = new Float64Array(N * 2);
  private readonly wantLast: Pose;
  private ease = 0.2;
  private readonly ctx = new Ctx();
  private lastActT = 0;
  private runs = 0;
  /** How far walls keep the body from where it would stand; the paws come along. */
  private readonly coil = new Float64Array(2);
  private coilTo = 0;
  private coilIn = 0;
  private giveX = 0;
  private giveZ = 0;
  private givenX = 0;
  private givenZ = 0;
  private headScale = 1;
  private around: Surroundings | null = null;
  private grip = 0;
  private readonly gait: Gait;
  private readonly life: Life;
  private readonly tail: Tail;
  private readonly limbs: Limb[];
  private readonly frame: Frame = {
    pos: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    up: new THREE.Vector3(0, 1, 0),
    fwd: new THREE.Vector3(0, 0, 1),
    left: new THREE.Vector3(1, 0, 0),
    scale: 1,
  };
  /** The frame the paws are planted in: the body's own, except in the running wheel. */
  private readonly track: Frame = {
    pos: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    up: new THREE.Vector3(0, 1, 0),
    fwd: new THREE.Vector3(0, 0, 1),
    left: new THREE.Vector3(1, 0, 0),
    scale: 1,
  };
  private readonly run = new THREE.Vector3();
  private rim = 0;
  private readonly truePos = new THREE.Vector3();
  private readonly trueQ = new THREE.Quaternion();
  private readonly vel = new THREE.Vector3();
  private turn = 0;
  /** What is left of a sudden change of place or heading, in the world. */
  private readonly bent = new Float64Array(2);
  private readonly offPos = new THREE.Vector3();
  private readonly offQ = new THREE.Quaternion();
  private started = false;
  private placed = false;
  private loose = 0;
  /** Which paws are on the ground right now: fore left, fore right, hind left, hind right (for footstep sounds and dust). */
  readonly down: [boolean, boolean, boolean, boolean] = [true, true, true, true];
  private readonly P: THREE.Vector3[];
  private readonly Q: THREE.Quaternion[];
  private readonly L: THREE.Quaternion[];
  private readonly headLook = new Float64Array(4);
  private lookYaw = 0;
  private lookPitch = 0;
  private lookIn = 0;
  /** Trunk and head before reaching for a mark, and the reach on top. */
  private readonly free = new Float64Array(C.jaw);
  private readonly fix = new Float64Array(C.jaw * 2);
  private readonly fix2 = new Float64Array(C.jaw * 2);
  private readonly slope = new Float64Array(4);
  private readonly tailPose: TailPose = { up: 0, side: 0, curl: 0, curlX: 0, hold: 0 };
  private readonly pawP = new THREE.Vector3();
  private readonly pawQ = new THREE.Quaternion();
  private readonly inv = new THREE.Quaternion();

  constructor(
    bones: Record<string, THREE.Bone>,
    info: RigInfo,
    private readonly seed: number,
  ) {
    this.rig = new Rig(info);
    this.bone = BONES.map((n) => {
      const b = bones[n];
      if (!b) throw new Error(`animator: bone ${n} is missing`);
      return b;
    });
    this.rest = restPose(this.rig);
    this.want = this.rest.slice();
    this.out = this.rest.slice();
    this.wantLast = this.rest.slice();
    this.gait = new Gait(
      [0, 1, 2, 3].map((i) => this.rest[paw(i) + F.y]!),
      seed & 0xffff,
    );
    this.life = new Life(seed);
    this.tail = new Tail(this.rig);
    this.limbs = [
      new Limb(this.rig, true, true),
      new Limb(this.rig, true, false),
      new Limb(this.rig, false, true),
      new Limb(this.rig, false, false),
    ];
    this.P = BONES.map(() => new THREE.Vector3());
    this.Q = BONES.map(() => new THREE.Quaternion());
    this.L = BONES.map(() => new THREE.Quaternion());
  }

  update(rt: RatRuntime, alpha: number, dt: number, out: AnimatorOut, partner: RatView | null): void {
    dt = clamp(dt, 0, 0.1);
    const a = (this.around = rt.around ?? null),
      g = this.gait;
    a?.enter(rt);
    g.around = rt.body.mode === 'wheel' ? null : a;
    g.narrow = !!a?.onPole && rt.body.mode === 'ground';
    this.place(rt, alpha, dt);
    this.act(rt, dt, partner);
    this.blend(dt);
    this.solve(rt, dt, out);
  }

  /** Body frame in the world. Steady motion is followed exactly; a jump of place or heading is eased out. */
  private place(rt: RatRuntime, alpha: number, dt: number): void {
    const b = rt.body,
      f = this.frame;
    f.scale = rt.morph.scale;
    t.lerpVectors(b.prevPos, b.pos, alpha);
    v.lerpVectors(b.prevUp, b.up, alpha);
    if (v.lengthSq() < 0.05) v.copy(b.up);
    v.normalize();
    w.lerpVectors(b.prevFwd, b.fwd, alpha);
    if (w.lengthSq() < 0.05) w.copy(b.fwd);
    if (this.around && b.mode === 'ground') this.around.snug(t, w, f.fwd, f.scale);
    w.addScaledVector(v, -w.dot(v));
    if (w.lengthSq() < 1e-6) w.set(0, 0, 1).addScaledVector(v, -v.z);
    w.normalize();
    f.left.crossVectors(v, w);
    mat.makeBasis(f.left, v, w);
    q.setFromRotationMatrix(mat);
    const far = this.started ? t.distanceTo(this.truePos) : 9;
    if (far > 0.22 * Math.max(1, f.scale)) {
      this.truePos.copy(t);
      this.trueQ.copy(q);
      this.offPos.set(0, 0, 0);
      this.offQ.identity();
      this.vel.set(0, 0, 0);
      this.turn = 0;
      f.pos.copy(t);
      f.q.copy(q);
      f.up.copy(v);
      f.fwd.copy(w);
      this.track.pos.copy(f.pos);
      this.track.q.copy(f.q);
      this.track.up.copy(f.up);
      this.track.fwd.copy(f.fwd);
      this.track.left.set(1, 0, 0).applyQuaternion(f.q);
      this.track.scale = f.scale;
      this.run.set(0, 0, 0);
      this.gait.reset(this.track, this.rest);
      this.tail.reset();
      this.started = true;
    } else if (dt > 0) {
      const k = 1 - Math.exp(-dt * 30),
        step = far / dt;
      if (step > Math.max(1.6, this.vel.length() * 3 + 0.5) && far > 0.004)
        this.offPos.add(v.copy(this.truePos).sub(t)); // jumped
      else
        this.vel.lerp(
          v
            .copy(t)
            .sub(this.truePos)
            .multiplyScalar(1 / dt),
          k,
        );
      const ang = q.angleTo(this.trueQ);
      if (ang / dt > 16 && ang > 0.1) {
        this.offQ.multiply(this.trueQ).multiply(q2.copy(q).invert());
      } else {
        q2.copy(this.trueQ).invert().premultiply(q);
        const up = f.up,
          s = q2.w < 0 ? -2 : 2; // small turn: rotation vector ~ 2 * xyz
        this.turn += (((q2.x * up.x + q2.y * up.y + q2.z * up.z) * s) / dt - this.turn) * (1 - Math.exp(-dt * 18));
      }
      this.truePos.copy(t);
      this.trueQ.copy(q);
      this.offPos.multiplyScalar(Math.exp(-dt * 13));
      this.offQ.slerp(q2.identity(), 1 - Math.exp(-dt * 11));
    }
    f.pos.copy(this.truePos).add(this.offPos);
    f.q.copy(this.offQ).multiply(this.trueQ).normalize();
    f.up.copy(Y).applyQuaternion(f.q);
    f.fwd.set(0, 0, 1).applyQuaternion(f.q);
    f.left.copy(X).applyQuaternion(f.q);
  }

  /** Run the action and notice when it changes. */
  private act(rt: RatRuntime, dt: number, partner: RatView | null): void {
    const c = this.ctx,
      a = rt.act,
      f = this.frame,
      m = rt.morph,
      inv = this.inv.copy(f.q).invert(),
      k = 1 / f.scale;
    const fresh = a.id !== c.id || a.t < this.lastActT - 0.05 || !this.runs;
    this.lastActT = a.t;
    if (fresh) c.begin(a.id, this.seed + ++this.runs * 7919, a.side);
    else c.t += dt;
    if (a.side) c.side = Math.sign(a.side);
    c.dt = dt;
    c.dur = a.dur;
    c.power = a.power;
    c.holding = a.holding;
    c.mood = rt.mood;
    c.morph = m;
    c.speed = rt.body.mode === 'wheel' ? rt.body.speed * k : this.vel.dot(f.fwd) * k;
    c.turn = this.turn;
    c.air = rt.body.mode === 'air';
    c.vy = rt.body.vy * k;
    c.stiff = m.stage === 'senior' ? clamp(0.25 + 0.75 * m.grey) : 0;
    c.clumsy = clamp(1 - m.coordination * 1.25);
    c.down.set(0, -1, 0).applyQuaternion(inv);
    c.hasLook = !!a.look;
    if (a.look) this.toModel(a.look, inv, k, c.look);
    c.hasPartner = !!partner;
    if (partner) {
      this.toModel(partner.root.position, inv, k, c.pPos);
      c.pFwd.set(0, 0, 1).applyQuaternion(partner.root.quaternion).applyQuaternion(inv);
      this.toModel(partner.headPos(v), inv, k, c.pHead);
      this.toModel(partner.backPos(v), inv, k, c.pBack);
    }
    const p = this.want;
    this.wantLast.set(p);
    p.set(this.rest);
    const def = ACTS[a.id];
    def.pose(c, p);
    if (fresh) {
      for (let i = 0; i < N; i++) this.off[i * 2]! += this.wantLast[i]! - p[i]!;
      // However urgent, a body that has to tip over a long way needs the time to do it.
      this.ease = Math.max(def.ease * (1 + 0.4 * c.stiff), 0.2 * Math.hypot(this.off[C.rx * 2]!, this.off[C.rz * 2]!));
      // Waking is slow, unless there is a reason to run.
      if (def.ease >= 0.3) this.ease = Math.max(this.ease, 0.85 * clamp(this.wantLast[C.lid]! * (1 - this.wantLast[C.idle]!)));
    } else if (dt > 0) {
      // An action that changes its mind half way (a wall appears, the other rat turns round) is eased over as well.
      const slow = Math.max(1, dt * 60);
      for (let i = 0; i < N; i++) {
        // Where a planted paw would be if it were lifted is nobody's business yet.
        if (i >= C.paw && (i - C.paw) % PAW === F.x && this.wantLast[i - F.x]! < 0.05) {
          i += F.roll - F.x;
          continue;
        }
        const jump = this.wantLast[i]! - p[i]!;
        if (Math.abs(jump) > JUMP[i]! * slow) this.off[i * 2]! += jump;
      }
    }
  }
  private toModel(p: THREE.Vector3, inv: THREE.Quaternion, k: number, out: THREE.Vector3): void {
    out.copy(p).sub(this.frame.pos).applyQuaternion(inv).multiplyScalar(k);
  }

  /** Channels = action + what is left of the last one. The offset starts with the old value and its speed, so nothing jumps. */
  private blend(dt: number): void {
    const o = this.off,
      om = 4.2 / Math.max(this.ease, 0.03),
      e = Math.exp(-om * dt),
      out = this.out,
      p = this.want;
    for (let i = 0, j = 0; i < N; i++, j += 2) {
      const x = o[j]!,
        c = o[j + 1]! + om * x;
      if (x !== 0 || c !== 0) {
        o[j] = (x + c * dt) * e;
        o[j + 1] = (o[j + 1]! - om * c * dt) * e;
        if (Math.abs(o[j]!) < 1e-6 && Math.abs(o[j + 1]!) < 1e-5) o[j] = o[j + 1] = 0;
      }
      out[i] = p[i]! + o[j]!;
    }
  }

  private solve(rt: RatRuntime, dt: number, out: AnimatorOut): void {
    const p = this.out,
      c = this.ctx,
      f = this.frame,
      g = this.gait,
      life = this.life,
      m = rt.morph,
      L = this.L,
      mode = rt.body.mode,
      legs = m.legs;
    this.headScale = m.head;
    const grounded = mode === 'ground' || mode === 'climb' || mode === 'wheel';
    // Leaving or meeting the ground takes a moment: the paws push off and settle instead of snapping between the two.
    this.loose = this.placed ? this.loose + clamp((grounded ? 0 : 1) - this.loose, -dt / 0.07, dt / 0.07) : grounded ? 0 : 1;
    for (let i = 0; i < 4; i++) g.feet[i]!.free = lerp(clamp(p[paw(i) + F.free]!), 1, this.loose);
    // In the wheel the rat stays and the ground runs: its steps are taken on a track that slides away under it.
    const track = this.track;
    track.scale = f.scale;
    track.q.copy(f.q);
    track.up.copy(f.up);
    track.fwd.copy(f.fwd);
    track.left.copy(f.left);
    // Standing hands stay under the shoulders when the trunk folds to a side.
    const under = 0.85 * (1 - g.amp);
    for (let i = 0; i < 2; i++) {
      v.copy(this.P[SCAP[i]!]!).sub(this.rig.at[SCAP[i]!]!);
      const r = Math.hypot(v.x, v.z),
        k = this.placed ? under * ss(r, 0.008, 0.022) : 0;
      p[paw(i) + F.sx]! += v.x * Math.max(k, this.placed ? 0.7 * g.amp : 0);
      p[paw(i) + F.sz]! += Math.min(0, v.z) * k;
    }
    const give = 1 - Math.exp(-dt * 16);
    this.givenX += (this.giveX - this.givenX) * give;
    this.givenZ += (this.giveZ - this.givenZ) * give;
    for (let i = 0; i < 4; i++) {
      p[paw(i) + F.sx]! += this.givenX;
      p[paw(i) + F.sz]! += this.givenZ;
    }
    const lean = this.placed ? Math.max(0, this.P[PELVIS]!.z - this.rig.at[PELVIS]!.z - 0.007) * clamp(p[C.mouth]!) : 0;
    for (let i = 2; i < 4; i++) p[paw(i) + F.sz]! += lean;
    const running = mode === 'wheel' && this.vel.lengthSq() < 0.25 * rt.body.speed * rt.body.speed;
    if (running) {
      v.copy(f.fwd).multiplyScalar(rt.body.speed);
      this.run.addScaledVector(v, dt);
    } else {
      v.copy(this.vel);
      // Back on firm ground the track is the world again.
      if (this.run.lengthSq() > 0) {
        g.shift(this.run);
        this.run.set(0, 0, 0);
      }
    }
    track.pos.copy(f.pos).add(this.run);
    this.rim = mode === 'wheel' ? WHEEL : 0;
    // A pup lies on its round belly and rows with its legs out to the sides.
    if (m.pup > 0) for (let i = 0; i < 4; i++) p[paw(i) + F.sx]! += (i & 1 ? -1 : 1) * (i < 2 ? 0.013 : 0.011) * m.pup;
    g.update(dt, track, p, v, this.turn, m.coordination, legs, mode === 'climb', c.stiff);
    const asleep = clamp(p[C.lid]! * (1 - p[C.idle]!));
    life.update(dt, p, rt.mood, m, g.amp, asleep);
    this.locomote(p, m, c, dt);
    this.lean(p, dt, legs);

    // Look: glances are springs, and a new target is taken up in a jump of attention rather than tracked.
    const idle = p[C.idle]! * (1 - g.amp * 0.7) * (1 - asleep);
    p[C.hx]! += 0.0022 * idle * life.drift(1, 0.33);
    p[C.hz]! += 0.0026 * idle * life.drift(2, 0.27);
    p[C.hy]! += 0.0011 * idle * life.drift(3, 0.4);
    p[C.rz]! += 0.022 * idle * life.drift(4, 0.31);
    p[C.uy]! += 0.05 * idle * life.drift(5, 0.23);
    p[C.ux]! -= 0.016 * life.breath;
    p[C.lx]! += 0.01 * life.breath;
    p[C.nx]! += 0.018 * life.sniff * life.sniffAmp + life.glance[2]! * 0.4;
    p[C.dx]! -= 0.012 * life.sniff * life.sniffAmp - life.glance[2]! * 0.6;
    p[C.ny]! += life.glance[0]! * 0.42;
    p[C.dy]! += life.glance[0]! * 0.5;
    p[C.uy]! += life.glance[0]! * 0.1;
    this.spine(p);
    this.gaze(rt, p, dt);
    this.spine(p);
    // What it takes to get the mouth on its mark, or the chin off the floor, follows with a small lag: a mark that jumps does not throw the head.
    for (let i = 0; i < C.jaw; i++) this.free[i] = p[i]!;
    if (p[C.mouth]! > 0.001 && c.hasLook) this.bite(p, c.look, p[C.mouth]!);
    if (p[C.fold]! > 0.001) this.fold(p, c, p[C.fold]!);
    // Going into a new posture the reach comes in over a tenth of a second or two, however far it is.
    this.settle(p, this.fix, dt, lerp(13, 40, ss(c.t, 0.15, 0.8)));
    if (this.loose < 1) {
      this.support(p, legs);
      if (!g.narrow) this.belly(p, m);
    }
    for (let i = 0; i < C.jaw; i++) this.free[i] = p[i]!;
    if (this.loose < 1 && !g.narrow) this.chin(p, m.pup);
    if (this.around && mode !== 'held' && mode !== 'ride' && mode !== 'wheel') this.fit(p, m.pup);
    else this.giveX = this.giveZ = 0;
    this.settle(p, this.fix2, dt, 40);
    this.legs(p, legs, dt);

    // Head parts.
    const P = this.P,
      Q = this.Q,
      s = life.sniff * life.sniffAmp,
      wh = life.whisk;
    eulerQ(clamp(p[C.jaw]!, 0, 0.6), 0, 0, L[JAW]!);
    eulerQ(clamp(p[C.nosex]! - 0.13 * s, -0.3, 0.3), clamp(0.05 * life.sniffAmp * life.drift(9, 3), -0.3, 0.3), 0, L[NOSE]!);
    for (let e = 0; e < 2; e++) {
      const k = e ? -1 : 1,
        lim = this.rig.lim[EAR[e]!]!,
        flat = p[C.earFlat]!,
        dumbo = rt.rat.coat.dumbo ? 1 : 0;
      eulerQ(
        clamp(-0.5 * flat - 0.05 * s, lim[0]!, lim[1]!),
        clamp(-k * ((e ? p[C.earR]! : p[C.earL]!) + life.ear[e * 2]! - 0.45 * flat), lim[2]!, lim[3]!),
        clamp(-k * (0.3 * flat + 0.36 * dumbo), lim[4]!, lim[5]!),
        L[EAR[e]!]!,
      );
      const wl = this.rig.lim[WHISK[e]!]!;
      eulerQ(
        clamp(-0.1 * wh, wl[0]!, wl[1]!),
        clamp(-k * (p[C.whisk]! + 0.42 * wh), wl[2]!, wl[3]!),
        clamp(k * 0.05 * wh, wl[4]!, wl[5]!),
        L[WHISK[e]!]!,
      );
      eulerQ(
        clamp(this.headLook[2]! * 0.12, -0.15, 0.15),
        clamp(this.headLook[0]! * 0.12 + life.glance[0]! * 0.1, -0.18, 0.18),
        0,
        L[EYE[e]!]!,
      );
    }

    // Tail: up and swaying against the turn when it moves, limp on the floor when it rests.
    const tp = this.tailPose,
      amp = g.amp;
    tp.hold = clamp(p[C.tailHold]! + 0.3 * amp + 0.25 * g.bound);
    tp.up = p[C.tailUp]! - 0.75 * p[C.rx]! + amp * (0.12 + 0.12 * g.bound);
    tp.side = p[C.tailSide]! - 0.6 * p[C.ry]! + clamp(this.turn * 0.1, -0.3, 0.3) * amp + 0.1 * amp * g.sway(0.3);
    tp.curl = p[C.tailCurl]! + 0.03 * amp * g.sway(0.05) + 0.02 * idle * life.drift(6, 0.2);
    tp.curlX = p[C.tailCurlX]! + 0.028 * amp;
    if (this.around && mode === 'ground') {
      const k = this.tailRoom(dt) * (1 - amp);
      tp.side -= 0.5 * k;
      tp.curl -= 0.28 * k;
      tp.hold = Math.max(tp.hold, 0.4 * Math.abs(k));
    }
    v.copy(this.rig.off[TAIL1]!).applyQuaternion(Q[PELVIS]!).add(P[PELVIS]!);
    this.tail.update(dt, f, v, Q[PELVIS]!, tp, m.tail, grounded || mode === 'ride', mode === 'ground' ? this.around : null);
    this.write(p, m, out, rt.rat.coat.dumbo);
    this.placed = true;
    out.morphs.blinkL = life.blinkL;
    out.morphs.blinkR = life.blinkR;
    out.morphs.breath = clamp(life.breath);
    out.morphs.lick = clamp(p[C.lick]!);
  }

  /** What the steps do to the trunk: hips and shoulders swing with the legs, the back flexes in the bound, the body leans into turns. */
  private locomote(p: Pose, m: RatRuntime['morph'], c: Ctx, dt: number): void {
    const g = this.gait,
      a = g.amp * clamp(g.speed * 6, 0.35, 1),
      b = g.bound,
      w1 = 1 - b,
      wob = c.clumsy;
    p[C.hy]! += -0.05 * (1 - m.legs) - 0.006 * c.stiff - a * 0.003 * w1;
    p[C.hx]! += a * w1 * 0.0032 * (1 + wob) * g.sway(0.37);
    const hipYaw = -a * w1 * 0.1 * g.sway(0),
      chestYaw = -a * w1 * 0.075 * g.sway(g.lag);
    p[C.ry]! += hipYaw;
    p[C.ly]! += (chestYaw - hipYaw) * 0.55;
    p[C.uy]! += (chestYaw - hipYaw) * 0.45;
    p[C.ny]! -= chestYaw * 0.6;
    p[C.dy]! -= chestYaw * 0.4;
    p[C.rz]! += a * w1 * (0.05 + 0.09 * wob + 0.05 * c.stiff) * g.sway(0.37);
    p[C.uz]! -= a * w1 * 0.05 * g.sway(0.37);
    p[C.hy]! += a * w1 * 0.0014 * Math.cos(2 * TAU * (g.phase - 0.12));
    p[C.nx]! += a * w1 * 0.02 * Math.cos(2 * TAU * (g.phase - 0.3));
    // Bound: gathered when the hind feet land in front of the hands, stretched when the hands land.
    const flex = b * g.amp * clamp(g.speed * 1.1, 0.4, 1),
      gather = g.sway(0.02);
    p[C.lx]! += flex * (0.1 + 0.42 * gather);
    p[C.ux]! += flex * (0.02 + 0.2 * gather);
    p[C.rx]! -= flex * (0.06 + 0.32 * gather);
    p[C.nx]! -= flex * 0.12 * gather;
    p[C.dx]! -= flex * 0.14 * gather;
    p[C.hy]! += flex * 0.009 * Math.cos(TAU * (g.phase - 0.82));
    p[C.hz]! += flex * 0.008 * gather;
    // Curve the back along the path; the head leads.
    const fast = Math.abs(c.speed),
      wind = c.turn * ((0.075 / Math.max(0.12, fast)) * Math.min(1, fast * 14) + 0.09);
    // A back takes a moment to swing from one curve into the other, however suddenly the way turns.
    const bend = spring(this.bent, 0, clamp(wind, -1, 1), 17, dt) * g.amp;
    p[C.ly]! += bend * 0.42;
    p[C.uy]! += bend * 0.38;
    p[C.ry]! -= bend * 0.3;
    p[C.ny]! += bend * 0.3;
    p[C.dy]! += bend * 0.18;
    p[C.rz]! -= clamp(c.turn * c.speed * 0.12, -0.18, 0.18);
    if (wob > 0.02) {
      const l = this.life,
        k = wob * (0.35 + 0.65 * g.amp);
      p[C.rz]! += 0.16 * k * l.drift(11, 1.7);
      p[C.uy]! += 0.2 * k * l.drift(12, 1.3);
      p[C.nx]! += 0.22 * k * (0.4 + l.drift(13, 1.5));
      p[C.ny]! += 0.25 * k * l.drift(14, 1.1);
    }
  }

  /** Set the trunk over the ground its paws stand on: uphill, across a sill, half on a wall. */
  private lean(p: Pose, dt: number, legs: number): void {
    const f = this.track,
      g = this.gait;
    let hf = 0,
      hh = 0,
      nf = 0,
      nh = 0,
      side = 0,
      along = 0,
      n = 0;
    for (let i = 0; i < 4; i++) {
      const s = g.feet[i]!,
        k = 1 - s.free;
      if (k <= 0) continue;
      const y = v.subVectors(s.swing ? s.to : s.at, f.pos).dot(f.up) / f.scale;
      if (i < 2) {
        hf += y * k;
        nf += k;
      } else {
        hh += y * k;
        nh += k;
      }
      if (!s.swing) {
        side += (v.dot(f.left) / f.scale - p[paw(i) + F.sx]!) * k;
        along += (v.dot(f.fwd) / f.scale - p[paw(i) + F.sz]!) * k;
        n += k;
      }
    }
    hf = nf > 0 ? hf / nf : 0;
    hh = nh > 0 ? hh / nh : 0;
    if (nf <= 0) hf = hh;
    if (nh <= 0) hh = hf;
    const r = 1 - Math.exp(-dt * 12),
      s = this.slope;
    s[0]! += (clamp(hh, -0.045, 0.045) - s[0]!) * r;
    s[1]! += (Math.atan2(clamp(hf - hh, -0.09, 0.09), 0.095) - s[1]!) * r;
    // Stand over the paws that carry the weight.
    const stand = n > 0 ? 1 - g.amp : 0;
    s[2]! += (clamp(n ? side / n : 0, -0.012, 0.012) * 0.6 * stand - s[2]!) * r * 0.5;
    s[3]! += (clamp(n ? along / n : 0, -0.016, 0.016) * 0.6 * stand - s[3]!) * r * 0.5;
    p[C.hy]! += s[0]!;
    p[C.rx]! -= s[1]!;
    p[C.nx]! += s[1]! * 0.35;
    p[C.hx]! += s[2]!;
    p[C.hz]! += s[3]! * legs;
  }

  /** Forward kinematics of the trunk and head from the channels, inside the joint limits. */
  private spine(p: Pose): void {
    const P = this.P,
      Q = this.Q,
      L = this.L,
      lim = this.rig.lim,
      off = this.rig.off;
    eulerQ(p[C.rx]!, p[C.ry]!, p[C.rz]!, Q[0]!);
    const at = P[PELVIS]!.copy(off[PELVIS]!);
    at.x += p[C.hx]!;
    at.y += p[C.hy]!;
    at.z += p[C.hz]!;
    P[0]!.copy(off[PELVIS]!).applyQuaternion(Q[0]!).negate().add(at);
    let prev = 0;
    for (let k = 0; k < CHAIN.length; k++) {
      const i = CHAIN[k]!,
        l = lim[i]!,
        b = k === 0 ? -1 : k < 3 ? C.lx : k < 5 ? C.ux : k === 5 ? C.nx : C.dx,
        h = k > 0 && k < 5 ? 0.5 : 1;
      if (b < 0) L[i]!.identity();
      else eulerQ(clamp(p[b]! * h, l[0]!, l[1]!), clamp(p[b + 1]! * h, l[2]!, l[3]!), clamp(p[b + 2]! * h, l[4]!, l[5]!), L[i]!);
      Q[i]!.copy(Q[prev]!).multiply(L[i]!);
      if (k > 0) P[i]!.copy(off[i]!).applyQuaternion(Q[prev]!).add(P[prev]!);
      prev = i;
    }
  }

  private gaze(rt: RatRuntime, p: Pose, dt: number): void {
    const c = this.ctx,
      to = rt.gaze ?? (c.hasLook ? rt.act.look : null);
    let yaw = 0,
      pitch = 0;
    if (to) {
      this.toModel(to, this.inv, 1 / this.frame.scale, t);
      t.sub(this.P[HEAD]!);
      const d = t.length();
      t.applyQuaternion(q.copy(this.Q[HEAD]!).invert());
      const near = ss(d, 0.02, 0.07),
        behind = t.z < -0.3 * d ? 0.55 : 1;
      yaw = clamp(Math.atan2(t.x, Math.max(t.z, 0.02 * d)), -1.25, 1.25) * near * behind;
      pitch = clamp(-Math.atan2(t.y, Math.hypot(t.x, t.z)) * 0.8 - 0.12, -1, 0.75) * near;
    }
    this.lookIn -= dt;
    if (Math.abs(yaw - this.lookYaw) > 0.16 || Math.abs(pitch - this.lookPitch) > 0.14 || this.lookIn < 0) {
      this.lookYaw = yaw;
      this.lookPitch = pitch;
      this.lookIn = 0.5;
    }
    const h = this.headLook,
      k = p[C.look]!,
      om = 15 - 5 * c.stiff;
    spring(h, 0, this.lookYaw * k, om, dt);
    spring(h, 2, this.lookPitch * k, om, dt);
    p[C.uy]! += h[0]! * 0.16;
    p[C.ny]! += h[0]! * 0.42;
    p[C.dy]! += h[0]! * 0.42;
    p[C.ux]! += h[2]! * 0.12;
    p[C.nx]! += h[2]! * 0.42;
    p[C.dx]! += h[2]! * 0.46;
    p[C.dz]! -= h[0]! * h[2]! * 0.25;
  }

  /** Bring the incisors onto a point: lean, then neck and head, then the last millimetres with the body. */
  private bite(p: Pose, to: THREE.Vector3, k: number): void {
    const P = this.P,
      Q = this.Q;
    this.shift(p, to, k, 0.03);
    for (let n = 0; n < 2; n++) {
      this.teeth(w);
      const j = P[NECK]!;
      v.copy(w).sub(j).applyQuaternion(q.copy(Q[S4]!).invert());
      t.copy(to).sub(j).applyQuaternion(q);
      // A mark behind the shoulders is given up smoothly.
      const g = k * ss(t.z / t.length(), -0.1, 0.35) * ss(v.z / v.length(), -0.1, 0.35),
        dy = clamp(Math.atan2(t.x, t.z) - Math.atan2(v.x, v.z), -0.5, 0.5) * g,
        dx = clamp(Math.atan2(v.y, v.z) - Math.atan2(t.y, t.z), -0.5, 0.5) * g;
      p[C.ny]! += dy * 0.6;
      p[C.nx]! += dx * 0.6;
      p[C.dy]! += dy * 0.4;
      p[C.dx]! += dx * 0.4;
      this.spine(p);
    }
    this.shift(p, to, k, 0.02);
  }
  private teeth(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.rig.bite).sub(this.rig.at[HEAD]!).multiplyScalar(this.headScale).applyQuaternion(this.Q[HEAD]!).add(this.P[HEAD]!);
  }
  /** Move the whole trunk so that the teeth come nearer to `to`, by `most` metres at the utmost. */
  private shift(p: Pose, to: THREE.Vector3, k: number, most: number): void {
    t.copy(to).sub(this.teeth(w));
    if (t.length() > most) t.setLength(most);
    p[C.hx]! += t.x * k;
    p[C.hy]! += t.y * k;
    p[C.hz]! += t.z * k;
    this.spine(p);
  }
  /** Curl the spine, neck and head until ctx.tip touches ctx.mark on the rat's own body: cyclic descent over the joints, from the head down. */
  private fold(p: Pose, c: Ctx, k: number): void {
    const P = this.P,
      Q = this.Q;
    for (let n = 0; n < 4; n++) {
      for (let a = 0; a < FOLD.length; a++) {
        const f = FOLD[a]!,
          j = P[f.joint]!;
        v.copy(c.tip).multiplyScalar(this.headScale).applyQuaternion(Q[HEAD]!).add(P[HEAD]!).sub(j);
        t.copy(c.mark).sub(this.rig.at[PELVIS]!).applyQuaternion(Q[PELVIS]!).add(P[PELVIS]!).sub(j);
        const m = 1 / (v.length() * t.length());
        q.copy(Q[f.parent]!).invert();
        w.crossVectors(v, t).multiplyScalar(m).applyQuaternion(q);
        const g = f.gain * k;
        p[f.ch] = clamp(p[f.ch]! + clamp(w.x, -0.4, 0.4) * g, -f.x, f.x);
        p[f.ch + 1] = clamp(p[f.ch + 1]! + clamp(w.y, -0.5, 0.5) * g, -f.y, f.y);
        p[f.ch + 2] = clamp(p[f.ch + 2]! + clamp(w.z, -0.4, 0.4) * g * 0.6, -f.z, f.z);
        this.spine(p);
      }
    }
  }

  /** Never stand further from a planted paw than the leg can reach: the trunk gives way instead of the paw. */
  private support(p: Pose, legs: number): void {
    const P = this.P,
      Q = this.Q,
      off = this.rig.off,
      g = this.gait,
      inv = q2.copy(this.frame.q).invert();
    let left = REACH;
    for (let n = 0; n < 5; n++) {
      let most = 0;
      t.set(0, 0, 0);
      for (let i = 0; i < 4; i++) {
        const foot = g.feet[i]!,
          fore = i < 2,
          limb = this.limbs[i]!;
        // A paw takes hold of the body and lets go of it gradually.
        const hold = (1 - ss(foot.free, 0.05, 0.5)) * (foot.swing ? Math.max(1 - ss(foot.u, 0, 0.3), ss(foot.u, 0.7, 1)) : 1);
        if (hold <= 0) continue;
        g.pose(i, this.track, this.pawP, this.pawQ, inv, this.rim);
        const j = fore ? S4 : PELVIS;
        w.copy(off[limb.iu]!);
        if (fore) w.multiplyScalar(lerp(1, legs, 0.5)).add(off[SCAP[i]!]!);
        w.applyQuaternion(Q[j]!).add(P[j]!);
        const over = (limb.short(w, this.pawP, this.pawQ, legs, fore ? 0.55 : 0.6, v) - (fore ? 0.004 : 0)) * hold;
        if (over > most) {
          most = over;
          t.copy(v);
        }
      }
      if (most <= 0) return;
      // Legs carry a body, they do not haul it back: a paw left further behind than this has to step.
      most = Math.min(most, left) * (1 - this.loose);
      left -= most;
      if (most <= 0) return;
      p[C.hx]! += t.x * most;
      p[C.hy]! += t.y * most;
      p[C.hz]! += t.z * most;
      this.spine(p);
    }
  }

  /** Whatever was added to the trunk channels since `free` was taken goes through a stiff spring. */
  private settle(p: Pose, v: Float64Array, dt: number, om: number): void {
    for (let i = 0; i < C.jaw; i++) p[i] = this.free[i]! + spring(v, i * 2, p[i]! - this.free[i]!, om, dt);
    this.spine(p);
  }
  /** The floor carries the trunk: rump, belly and chest are balls that may flatten a few millimetres and no more. */
  private belly(p: Pose, m: RatRuntime['morph']): void {
    for (let n = 0; n < 2; n++) {
      let low = 0,
        chest = 0;
      for (const b of BALLS) {
        const y =
          v.copy(b.at).sub(this.rig.at[b.joint]!).applyQuaternion(this.Q[b.joint]!).add(this.P[b.joint]!).y -
          b.r -
          0.0085 * m.pup -
          b.fat * Math.max(0, m.fat) -
          b.belly * m.belly;
        if (b.joint === S4) chest = -y;
        else low = Math.max(low, -y);
      }
      if (low <= 0 && chest <= 0) return;
      const k = 1 - this.loose;
      p[C.hy]! += low * k;
      if (chest > low) p[C.rx]! -= Math.min(0.5, (chest - low) / 0.072) * k;
      this.spine(p);
    }
  }
  /** The floor stops the muzzle and the cheeks: head and neck come up by what would sink in. */
  private chin(p: Pose, pup: number): void {
    const P = this.P,
      Q = this.Q,
      h = this.headScale;
    for (let n = 0; n < 3; n++) {
      const muzzle =
          v.copy(this.rig.nose).sub(this.rig.at[HEAD]!).multiplyScalar(h).applyQuaternion(Q[HEAD]!).add(P[HEAD]!).y -
          (0.006 + 0.004 * pup) * h,
        jaw =
          v
            .copy(this.rig.bite)
            .sub(this.rig.at[HEAD]!)
            .multiplyScalar(h * 0.5)
            .applyQuaternion(Q[HEAD]!)
            .add(P[HEAD]!).y -
          (0.011 + 0.006 * pup) * h;
      const up = -Math.min(muzzle / (0.055 * h), jaw / (0.03 * h));
      if (up <= 0.002) return;
      const a = Math.min(up, 0.6) * (1 - this.loose);
      p[C.dx] = Math.min(p[C.dx]!, Math.max(-0.55, p[C.dx]! - a * 0.55));
      p[C.nx]! -= a * 0.45;
      if (n) p[C.hy]! += a * 0.01;
      this.spine(p);
    }
  }

  /** A point of the body in the world. */
  private toWorld(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(p).multiplyScalar(this.frame.scale).applyQuaternion(this.frame.q).add(this.frame.pos);
  }
  /** How a ball at `at` (model space) has to move to stay on `from`'s side of walls and things; false when it may stay. `at` ends where it fits. */
  private freed(at: THREE.Vector3, from: THREE.Vector3, r: number, out: THREE.Vector3): boolean {
    const s = this.frame.scale;
    this.toWorld(at, ballW);
    this.toWorld(from, fromW);
    out.copy(ballW);
    if (!this.around!.push(ballW, fromW, r * s)) return false;
    out
      .subVectors(ballW, out)
      .applyQuaternion(this.inv)
      .multiplyScalar(1 / s);
    at.add(out);
    return true;
  }
  /** Walls, roofs and furniture stop the body: the trunk shifts and swings aside, the head turns along the wall. */
  private fit(p: Pose, pup: number): void {
    const P = this.P,
      Q = this.Q,
      h = this.headScale,
      slim = 1 + 0.15 * pup;
    this.giveX = this.giveZ = 0;
    this.inv.copy(this.frame.q).invert();
    for (let n = 0; n < 3; n++) {
      // From the middle, which stands on the path, outward to the ends.
      let any = false,
        x0 = 0,
        x1 = 0,
        y = 0,
        z = 0;
      const from = heart.set(0, 0.04, 0);
      for (let i = 0; i < TRUNK.length; i++) {
        const b = TRUNK[i]!,
          at = ball[i]!.copy(b.at).applyQuaternion(Q[b.joint]!).add(P[b.joint]!);
        if (this.freed(at, i === 3 ? ball[1]! : i ? ball[0]! : from, b.r * slim, t)) {
          any = true;
          if (i !== 2) x0 += t.x * (i ? 1 : 0.5);
          if (i !== 1) x1 += t.x * (i ? 1 : 0.5);
          y = Math.min(y, t.y);
          if (Math.abs(t.z) > Math.abs(z)) z = t.z;
        }
      }
      if (any) {
        // There is only so much a body gives: a place too small for it is not worth a dance.
        x1 = clamp(x1, -0.03, 0.03);
        const x = clamp(this.giveX + x0, -ROOM, ROOM);
        x0 = x - this.giveX;
        this.giveX = x;
        const far = clamp(this.giveZ + z, -ROOM, ROOM);
        z = far - this.giveZ;
        this.giveZ = far;
        p[C.hx]! += x0;
        p[C.hy]! += Math.max(y, -0.02);
        p[C.hz]! += z;
        const a = clamp((x1 - x0) / 0.075, -0.5, 0.5);
        p[C.ry]! += a * 0.45;
        p[C.ly]! += a * 0.35;
        p[C.uy]! += a * 0.2;
        this.spine(p);
      }
      const skull = ball[2]!.set(0, 0.006, 0.024).multiplyScalar(h).applyQuaternion(Q[HEAD]!).add(P[HEAD]!),
        chest = heart.copy(P[S4]!);
      if (this.freed(skull, chest, 0.0145 * h * slim, t)) {
        any = true;
        this.nod(p, t, 0.05);
      }
      const tip = ball[2]!.copy(this.rig.nose).sub(this.rig.at[HEAD]!).multiplyScalar(h).applyQuaternion(Q[HEAD]!).add(P[HEAD]!);
      heart.set(0, 0.004, 0.01).applyQuaternion(Q[HEAD]!).add(P[HEAD]!);
      if (this.freed(tip, heart, 0.004 * h, t)) {
        any = true;
        this.nod(p, t, 0.075);
      }
      if (!any) return;
    }
  }
  /** Turn neck and head so that a point `arm` metres ahead of the neck moves by d; what turning cannot do the body gives back. */
  private nod(p: Pose, d: THREE.Vector3, arm: number): void {
    const yaw = clamp(d.x / arm, -0.4, 0.4),
      pitch = clamp(-d.y / arm, -0.4, 0.4);
    // Under a low roof it does not only duck, it comes down.
    if (d.y < 0) {
      p[C.rx]! += clamp(-d.y / 0.14, 0, 0.2);
      p[C.hy]! += 0.2 * d.y;
    }
    p[C.ny]! += yaw * 0.5;
    p[C.dy]! += yaw * 0.5;
    p[C.nx]! += pitch * 0.5;
    p[C.dx]! += pitch * 0.5;
    p[C.hz]! += clamp(d.z, -0.02, 0.02);
    this.spine(p);
  }

  /** With a wall close behind it, a rat lays its tail round its own flank. -1 right .. 1 left, 0 = there is room to stretch it out. */
  private tailRoom(dt: number): number {
    this.coilIn -= dt;
    if (this.coilIn < 0) {
      this.coilIn = 0.3;
      const l = this.gap(0.07, -0.12),
        r = this.gap(-0.07, -0.12),
        was = this.coilTo;
      this.coilTo = this.gap(0, -0.17) < 0.008 ? 0 : Math.abs(l - r) < 0.01 && was ? was : l <= r ? 1 : -1;
    }
    return spring(this.coil, 0, this.coilTo, 3.5, dt);
  }

  /** How far a point on the floor behind the hips lies beyond a wall. */
  private gap(x: number, z: number): number {
    return this.freed(ball[3]!.set(x, 0.012, z), heart.set(0, 0.02, -0.05), 0.004, t) ? t.length() : 0;
  }

  private legs(p: Pose, legs: number, dt: number): void {
    const P = this.P,
      Q = this.Q,
      L = this.L,
      off = this.rig.off,
      f = this.track,
      g = this.gait,
      pos = this.pawP,
      rot = this.pawQ;
    this.inv.copy(f.q).invert();
    this.grip += clamp((g.narrow ? 1 : 0) - this.grip, -dt / 0.12, dt / 0.12);
    for (let i = 0; i < 4; i++) {
      const fore = i < 2,
        o = paw(i),
        foot = g.feet[i]!,
        free = ss(foot.free, 0, 1),
        limb = this.limbs[i]!;
      g.pose(i, f, pos, rot, this.inv, this.rim);
      if (free > 0) {
        t.set(p[o + F.x]!, p[o + F.y]!, p[o + F.z]!);
        eulerQ(p[o + F.pitch]!, p[o + F.yaw]!, p[o + F.roll]!, q);
        const h = p[o + F.head]!,
          along = p[o + F.body]!;
        if (along > 0) {
          const j = fore ? S4 : PELVIS;
          v.copy(t).sub(this.rig.at[j]!).applyQuaternion(Q[j]!).add(P[j]!);
          t.lerp(v, along);
          q.slerp(q2.copy(Q[j]!).multiply(q), along);
        }
        if (h > 0) {
          v.set(p[o + F.hx]!, p[o + F.hy]!, p[o + F.hz]!)
            .multiplyScalar(this.headScale)
            .applyQuaternion(Q[HEAD]!)
            .add(P[HEAD]!);
          t.lerp(v, h);
          q.slerp(q2.copy(Q[HEAD]!).multiply(q), h);
        }
        pos.lerp(t, free);
        rot.slerp(q, free);
      }
      let top = PELVIS;
      const up = fore ? SCAP[i]! : PELVIS;
      if (fore) {
        // The shoulder blade glides over the ribs with the paw.
        const k = i ? -1 : 1,
          s = Q[S4]!;
        top = SCAP[i]!;
        P[top]!.copy(off[top]!).applyQuaternion(s).add(P[S4]!);
        v.copy(pos).sub(P[top]!).applyQuaternion(q.copy(s).invert());
        const glide = clamp((v.z - 0.022) / 0.055, -1, 1) * 0.3,
          l = this.rig.lim[top]!;
        eulerQ(clamp(-glide, l[0]!, l[1]!), 0, clamp(k * ss(v.x * k, 0.012, 0.05) * 0.14, l[4]!, l[5]!), q);
        this.turnTo(top, q, this.placed ? 14 * dt : 9);
        Q[top]!.copy(s).multiply(L[top]!);
      }
      v.copy(off[limb.iu]!);
      if (fore) v.multiplyScalar(lerp(1, legs, 0.5));
      v.applyQuaternion(Q[up]!).add(P[top]!);
      const lift = lerp(foot.lift, 0, free);
      const down = foot.swing ? Math.max(1 - ss(foot.u, 0, 0.35), ss(foot.u, 0.65, 1)) : 1;
      limb.solve(v, Q[up]!, pos, rot, lift, down * (1 - free), p[o + F.curl]! + 0.7 * this.grip * (1 - free), legs, free * p[o + F.out]!);
      this.down[i] = !foot.swing && free === 0;
      foot.used = limb.lift;
      foot.miss = limb.miss;
      // A posture that leaves a standing paw out of reach takes the paw along once; it does not drag it back and forth.
      if (this.down[i] && limb.miss > 0.0005 && g.amp < 0.15) g.drag(i, this.track, limb.err, dt);
      // Muscle has a top speed; a paw that is given a wholly new job swings over instead of flipping.
      const most = this.placed ? 40 * dt : 9;
      this.turnTo(limb.iu, limb.qu, most);
      this.turnTo(limb.il, limb.ql, most);
      this.turnTo(limb.ifoot, limb.qf, most * 1.3);
      this.turnTo(limb.itoe, limb.qt, most * 1.3);
    }
  }

  private turnTo(i: number, to: THREE.Quaternion, most: number): void {
    const l = this.L[i]!,
      a = l.angleTo(to);
    if (a > most) {
      l.slerp(to, most / a);
      limitQ(l, this.rig.lim[i]!);
    } else l.copy(to);
  }

  private write(p: Pose, m: RatRuntime['morph'], out: AnimatorOut, dumbo: boolean): void {
    const B = this.bone,
      off = this.rig.off,
      L = this.L,
      legs = m.legs;
    out.root.position.copy(this.frame.pos);
    out.root.quaternion.copy(this.frame.q);
    out.root.scale.setScalar(this.frame.scale);
    B[0]!.position.copy(this.P[0]!);
    B[0]!.quaternion.copy(this.Q[0]!);
    for (let i = 1; i < TAIL1; i++) {
      B[i]!.position.copy(off[i]!);
      B[i]!.quaternion.copy(L[i]!);
    }
    B[HEAD]!.scale.setScalar(m.head);
    const ears = (m.ears / Math.sqrt(m.head)) * (dumbo ? 1.22 : 1);
    for (let e = 0; e < 2; e++) {
      const b = B[EAR[e]!]!,
        k = e ? -1 : 1;
      b.scale.setScalar(ears);
      if (dumbo) {
        b.position.x += k * 0.0032;
        b.position.y -= 0.0068;
        b.position.z -= 0.001;
      }
      v.copy(this.rig.eyeAxis[e]!).multiplyScalar(0.0011 * clamp(p[C.bulge]!, 0, 1.2));
      B[EYE[e]!]!.position.add(v);
    }
    for (const l of this.limbs) {
      B[l.il]!.position.multiplyScalar(legs);
      B[l.ifoot]!.position.multiplyScalar(legs);
    }
    for (let i = 0; i < 2; i++) B[this.limbs[i]!.iu]!.position.multiplyScalar(lerp(1, legs, 0.5));
    for (let i = 0; i < TAIL; i++) {
      const b = B[TAIL1 + i]!;
      b.position.copy(off[TAIL1 + i]!);
      if (i) b.position.multiplyScalar(m.tail);
      b.quaternion.copy(this.tail.out[i]!);
    }
  }
}
