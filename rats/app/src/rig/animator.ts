import * as THREE from 'three';
import type { BehaviourId, RatRuntime, RatView, Surroundings } from '../core/types';
import { ACTS } from './anim/acts';
import { Apart } from './anim/apart';
import { Contact } from './anim/contact';
import { Ctx, restPose } from './anim/ctx';
import { type Frame, Gait, toWorld } from './anim/gait';
import { Life, sneeze } from './anim/life';
import { type Ask, Limb } from './anim/limb';
import { basisQ, clamp, eulerAt, eulerQ, hang, lerp, limitQ, spring, square, ss, TAU } from './anim/math';
import { C, F, N, PAW, paw, type Pose } from './anim/pose';
import { bone, BONES, Rig, type RigInfo, TAIL } from './anim/rig';
import { Tail, type TailPose } from './anim/tail';
import { Held, inTeeth } from './held';
import { D } from '../world/kinds';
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
  morphs: { blinkL: number; blinkR: number; breath: number; lick?: number; bunch?: number };
  /** Placed in the world here: position, rotation and scale. */
  root: THREE.Object3D;
}

/** How far planted paws may draw the trunk (m), and how fast (m/s): a paw that takes hold far off pulls the body after it, it does not throw it. */
const REACH = 0.04,
  HAUL = 0.35,
  /** Seconds after which a paw that has come down out of the air pulls the body after it, should the ground still be out of its reach. */
  LANDS = 0.5;
/** How much higher than on the ground a rat has its paws in your hands (m, before it is scaled). */
const LIFTED = 0.009;
/** How stiffly bending legs catch a landing (1/s), and the hardest fall they still give way to in full (m/s): they give by two centimetres at most. */
const GIVE = 28,
  FALL = 1.4,
  /** The fastest a rat comes about on the spot (rad/s): right round in three quarters of a second. */
  WHIP = 5;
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
const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  v2 = new THREE.Vector3(),
  w2 = new THREE.Vector3(),
  t = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  hip = new THREE.Vector3(),
  knee = new THREE.Vector3(),
  heel = new THREE.Vector3(),
  A = new Float64Array(3),
  ask: Ask = { lift: 0, curl: 0, out: 0, ground: 0, legs: 1 };

/** What a rat does with its paws in the ground, and how deep they go there (m); all other paws stay on top. */
const INTO: Partial<Record<BehaviourId, number>> = { dig: 0.012 };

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
  private givenX = 0;
  private givenZ = 0;
  private headScale = 1;
  /** What the legs may not go through (null: nothing, it is in someone's hands), and how deep the paws may sink in. */
  private solid: Surroundings | null = null;
  private into = 0;
  private around: Surroundings | null = null;
  private grip = 0;
  /** How far a joint of a leg may turn in this frame (rad). */
  private pace = 9;
  /** How far each knee and elbow is swung out of the way of a wall (rad). */
  private readonly swivel = new Float64Array(4);
  private readonly gait: Gait;
  private readonly life: Life;
  private readonly tail: Tail;
  private readonly contact: Contact;
  private readonly apart: Apart;
  private held: Held | null = null;
  private readonly palm = [new THREE.Vector3(), new THREE.Vector3()] as const;
  /** How far between the last two steps of the simulation this picture is. */
  private alpha = 1;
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
  /** Radius of the wheel under it (body units, 0 = plain ground), and how far its back has taken that round. */
  private rim = 0;
  private bow = 0;
  private readonly truePos = new THREE.Vector3();
  private readonly trueQ = new THREE.Quaternion();
  private readonly vel = new THREE.Vector3();
  private turn = 0;
  /** What is left of a sudden change of place or heading, in the world. */
  private readonly bent = new Float64Array(4);
  private readonly offPos = new THREE.Vector3();
  private readonly offQ = new THREE.Quaternion();
  /** How fast it is coming round to where it means to lie (rad/s about its up). */
  private whirl = 0;
  private started = false;
  private placed = false;
  private loose = 0;
  /** Speed at which it comes down (m/s; down and ahead) and how high it still is (m), and how far that carries the trunk on into bending legs (place and speed of each). */
  private readonly fall = new Float64Array(3);
  private readonly sink = new Float64Array(4);
  /** How much of its posture it leaves out under a low roof (0..1). */
  private ducked = 0;
  /** How far the planted paws have the trunk drawn to them (m). */
  private readonly haul = new THREE.Vector3();
  /** How firmly each paw stands, 0 while it is in the air. */
  private readonly stands = [1, 1, 1, 1];
  /** Which paws are on the ground right now: fore left, fore right, hind left, hind right (for footstep sounds and dust). */
  readonly down: [boolean, boolean, boolean, boolean] = [true, true, true, true];
  private readonly P: THREE.Vector3[];
  private readonly Q: THREE.Quaternion[];
  private readonly L: THREE.Quaternion[];
  private readonly headLook = new Float64Array(4);
  private lookYaw = 0;
  private lookPitch = 0;
  private lookIn = 0;
  /** The channels `spine` last worked from. */
  private readonly laid = new Float64Array(C.jaw).fill(NaN);
  private bunch = 0;
  /** Trunk and head before reaching for a mark, and the reach on top. */
  private readonly free = new Float64Array(C.jaw);
  private readonly fix = new Float64Array(C.jaw * 2);
  private readonly fix2 = new Float64Array(C.jaw * 2);
  private readonly slope = new Float64Array(4);
  private readonly tailPose: TailPose = { up: 0, side: 0, curl: 0, curlX: 0, hold: 0 };
  private readonly toeAt: readonly number[];
  /** Where the steps have the paws in this frame. */
  private readonly pawP = [0, 1, 2, 3].map(() => new THREE.Vector3());
  private readonly pawQ = [0, 1, 2, 3].map(() => new THREE.Quaternion());
  private readonly inv = new THREE.Quaternion();

  constructor(
    bones: Record<string, THREE.Bone>,
    info: RigInfo,
    private readonly seed: number,
  ) {
    this.rig = new Rig(info);
    this.bone = BONES.map(n => {
      const b = bones[n];
      if (!b) throw new Error(`animator: bone ${n} is missing`);
      return b;
    });
    this.rest = restPose(this.rig);
    this.want = this.rest.slice();
    this.out = this.rest.slice();
    this.wantLast = this.rest.slice();
    this.toeAt = [0, 1, 2, 3].map(i => this.rest[paw(i) + F.y]!);
    this.gait = new Gait(this.toeAt, seed & 0xffff);
    this.life = new Life(seed);
    this.tail = new Tail(this.rig);
    this.limbs = [new Limb(this.rig, true, true), new Limb(this.rig, true, false), new Limb(this.rig, false, true), new Limb(this.rig, false, false)];
    this.P = BONES.map(() => new THREE.Vector3());
    this.Q = BONES.map(() => new THREE.Quaternion());
    this.L = BONES.map(() => new THREE.Quaternion());
    this.contact = new Contact(this.rig, this.P, this.Q, p => this.spine(p));
    this.apart = new Apart(this.P, this.Q, p => this.spine(p));
  }

  update(rt: RatRuntime, alpha: number, dt: number, out: AnimatorOut, partner: RatView | null): void {
    dt = clamp(dt, 0, 0.1);
    const a = (this.around = rt.around ?? null),
      g = this.gait;
    a?.enter(rt);
    this.alpha = alpha;
    g.around = rt.body.mode === 'wheel' ? null : a;
    g.narrow = !!a?.onPole && rt.body.mode === 'ground';
    this.place(rt, alpha, dt, partner);
    this.act(rt, dt, partner);
    this.blend(dt);
    this.solve(rt, dt, out);
  }

  /** Body frame in the world. Steady motion is followed exactly; a jump of place or heading is eased out. */
  private place(rt: RatRuntime, alpha: number, dt: number, partner: RatView | null): void {
    const b = rt.body,
      f = this.frame;
    f.scale = rt.morph.scale;
    t.lerpVectors(b.prevPos, b.pos, alpha);
    v.lerpVectors(b.prevUp, b.up, alpha);
    if (v.lengthSq() < 0.05) v.copy(b.up);
    v.normalize();
    w.lerpVectors(b.prevFwd, b.fwd, alpha);
    if (w.lengthSq() < 0.05) w.copy(b.fwd);
    // Up over the back of a mate.
    if (rt.mount) {
      t.addScaledVector(v, rt.mount.lift);
      v.addScaledVector(w, -Math.tan(rt.mount.slope)).normalize();
    }
    if (rt.teeth && partner) this.hang(partner, rt.teeth, f.scale);
    if (this.around && b.mode === 'ground') this.around.snug(t, w, f.fwd, f.scale);
    square(w, v);
    if (w.lengthSq() < 1e-6) w.set(0, 0, 1).addScaledVector(v, -v.z);
    w.normalize();
    f.left.crossVectors(v, w);
    basisQ(f.left, v, w, q);
    const far = this.started ? t.distanceTo(this.truePos) : 9;
    if (far > 0.22 * Math.max(1, f.scale)) {
      this.truePos.copy(t);
      this.trueQ.copy(q);
      this.offPos.set(0, 0, 0);
      this.offQ.identity();
      this.whirl = 0;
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
      if (b.mode !== 'air' && step > Math.max(1.6, this.vel.length() * 3 + 0.5) && far > 0.004)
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
        this.turn += (((q2.x * up.x + q2.y * up.y + q2.z * up.z) * s) / dt + this.whirl - this.turn) * (1 - Math.exp(-dt * 18));
      }
      this.truePos.copy(t);
      this.trueQ.copy(q);
      this.offPos.multiplyScalar(Math.exp(-dt * 13));
      this.whip(dt);
    }
    f.pos.copy(this.truePos).add(this.offPos);
    f.q.copy(this.offQ).multiply(this.trueQ).normalize();
    f.up.copy(Y).applyQuaternion(f.q);
    f.fwd.set(0, 0, 1).applyQuaternion(f.q);
    f.left.copy(X).applyQuaternion(f.q);
  }

  /** Come round to where it means to lie: small jumps of heading go in a tenth of a second, about-turns as fast as a body can whip round. */
  private whip(dt: number): void {
    const o = this.offQ,
      far = 2 * Math.acos(Math.min(1, Math.abs(o.w)));
    if (far < 1e-4) {
      o.identity();
      this.whirl = 0;
      return;
    }
    const pace = Math.min(Math.abs(this.whirl) + WHIP * 7 * dt, WHIP, 11 * far),
      up = this.frame.up;
    this.whirl = (o.x * up.x + o.y * up.y + o.z * up.z) * o.w > 0 ? -pace : pace;
    o.slerp(q2.identity(), Math.min(1, (pace * dt) / far));
  }
  /** A pup in its mother's teeth hangs across them by the loose skin of its back, wherever she turns her head; held low, its belly drags. */
  private hang(m: RatView, s: number, scale: number): void {
    m.mouthPos(w2).addScaledVector(v, -0.066 * scale);
    w2.addScaledVector(v, Math.max(0, v.dot(v2.subVectors(m.root.position, w2))));
    t.lerp(w2, s);
    v2.subVectors(m.mouthPos(v2), m.headPos(w2)).cross(v).normalize();
    w.lerp(v2.multiplyScalar(w.dot(v2) < 0 ? -1 : 1), s);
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
    if (a.id === 'fetch') inTeeth(a.side < 0 ? 'treat' : 'ball', k, c.bitten);
    else c.bitten.set(0, 0, 0);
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
      legs = m.legs,
      carried = mode === 'held' || mode === 'ride';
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
    // In the hands they lie beside the belly, on what comes up round it there.
    if (mode === 'held')
      for (let i = 0; i < 4; i++) if (!p[paw(i) + F.head]) p[paw(i) + F.y] = Math.max(p[paw(i) + F.y]!, this.rest[paw(i) + F.y]! + LIFTED);
    this.apart.stance(p);
    const give = 1 - Math.exp(-dt * 16);
    this.givenX += (this.contact.giveX - this.givenX) * give;
    this.givenZ += (this.contact.giveZ - this.givenZ) * give;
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
    this.rim = mode === 'wheel' ? (D.wheel.r - 0.003) / f.scale : 0;
    // A pup lies on its round belly and rows with its legs out to the sides.
    if (m.pup > 0) for (let i = 0; i < 4; i++) p[paw(i) + F.sx]! += (i & 1 ? -1 : 1) * (i < 2 ? 0.013 : 0.011) * m.pup;
    g.update(dt, track, p, v, this.turn, m.coordination, legs, mode === 'climb', c.stiff);
    const asleep = clamp(p[C.lid]! * (1 - p[C.idle]!));
    life.update(dt, p, rt.mood, m, g.amp, asleep);
    this.locomote(p, m, c, dt);
    this.lean(p, dt, legs);
    this.arch(p, dt);
    p[C.hy]! += spring(this.sink, 0, 0, GIVE, dt);
    p[C.hz]! += spring(this.sink, 2, 0, GIVE, dt);
    if (c.air) {
      this.fall[0] = c.vy;
      this.fall[1] = rt.body.speed / f.scale;
      this.fall[2] = f.pos.y;
    } else if (this.fall[0]) {
      // The paws stop at the ground, the weight on them does not: neither in what is left of the frame in which they touch it nor after.
      const on = clamp(this.fall[0]! * dt + (this.fall[2]! - f.pos.y) / f.scale, -0.014, 0);
      p[C.hy]! += on;
      this.sink[0]! += on;
      this.sink[1]! += clamp(this.fall[0]!, -FALL, 0);
      this.sink[3]! += Math.min(this.fall[1]!, FALL);
      this.fall.fill(0);
    }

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
    if (rt.sneeze! < 0.6) {
      const s = sneeze(rt.sneeze!) * (1 - 0.5 * asleep);
      p[C.nx]! += 0.16 * s;
      p[C.dx]! += 0.2 * s;
      p[C.earFlat]! = Math.max(p[C.earFlat]!, 0.6 * s);
      life.blinkL = Math.max(life.blinkL, s);
      life.blinkR = Math.max(life.blinkR, s);
    }
    this.spine(p);
    this.gaze(rt, p, dt);
    this.spine(p);
    if (!carried && mode !== 'wheel' && this.around) this.stoop(p, this.around, dt);
    else this.ducked = 0;
    // What it takes to get the mouth on its mark, or the chin off the floor, follows with a small lag: a mark that jumps does not throw the head.
    for (let i = 0; i < C.jaw; i++) this.free[i] = p[i]!;
    if (p[C.mouth]! > 0.001 && c.hasLook) this.bite(p, c.look, p[C.mouth]!, 0.05);
    if (p[C.fold]! > 0.001) this.fold(p, c, p[C.fold]!);
    // Going into a new posture the reach comes in over a tenth of a second or two, however far it is.
    this.settle(p, this.fix, dt, lerp(13, 40, ss(c.t, 0.15, 0.8)));
    for (let i = 0; i < 4; i++) g.pose(i, track, this.pawP[i]!, this.pawQ[i]!, this.inv, this.rim);
    if (this.loose < 1) this.support(p, legs, dt);
    else this.haul.set(0, 0, 0);
    // Mates give way to each other; what is solid gives way to nobody.
    this.apart.step(rt, f, p, this.headScale, dt, this.alpha);
    for (let i = 0; i < C.jaw; i++) this.free[i] = p[i]!;
    // What is solid has the last word on the trunk, then the paws are planted and the tail is laid.
    const solid = carried ? null : this.around,
      floor = rt.teeth ? 1 : carried || mode === 'wheel' || g.narrow ? 0 : 1 - this.loose;
    this.contact.solve(p, f, m, solid, floor, 4, this.placed ? dt : 1);
    if (p[C.mouth]! > 0.001 && c.hasLook) {
      // Lifted off the floor or out of a wall, it bends its neck to keep its teeth where they were, as far as there is room.
      this.bite(p, c.look, p[C.mouth]!, 0);
      this.contact.solve(p, f, m, solid, floor, 3, 0);
    }
    this.settle(p, this.fix2, dt, 60);
    this.apart.record(rt, f, this.headScale);
    this.solid = mode === 'wheel' ? null : solid;
    this.into = INTO[c.id] ?? 0;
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
      eulerQ(clamp(this.headLook[2]! * 0.12, -0.15, 0.15), clamp(this.headLook[0]! * 0.12 + life.glance[0]! * 0.1, -0.18, 0.18), 0, L[EYE[e]!]!);
    }

    // Tail: up and swaying against the turn when it moves, limp on the floor when it rests.
    const tp = this.tailPose,
      amp = g.amp;
    tp.hold = clamp(p[C.tailHold]! + 0.3 * amp + 0.25 * g.bound);
    tp.up = p[C.tailUp]! - 0.75 * p[C.rx]! + amp * (0.12 + 0.12 * g.bound);
    tp.side = p[C.tailSide]! - 0.6 * p[C.ry]! + clamp(this.turn * 0.1, -0.3, 0.3) * amp + 0.1 * amp * g.sway(0.3);
    tp.curl = p[C.tailCurl]! + 0.03 * amp * g.sway(0.05) + 0.02 * idle * life.drift(6, 0.2);
    // Carried in a bow, now to this side and now to that; dropped, it lies in one. A ruler of a tail is a dead rat's.
    tp.curl += 0.14 * (1 - p[C.tailHold]!) * Math.sin(4 * life.drift(7, 0.04));
    tp.curlX = p[C.tailCurlX]! + 0.028 * amp;
    if (this.around && mode === 'ground') {
      const k = this.tailRoom(dt) * (1 - amp);
      tp.side -= 0.5 * k;
      tp.curl -= 0.28 * k;
      // (Laid there on purpose, and then let go.)
      tp.hold = Math.max(tp.hold, 0.4 * Math.abs(k), 0.8 * ss(Math.abs(this.coil[1]!), 0.05, 0.4) * (1 - amp));
    }
    hang(v.copy(this.rig.off[TAIL1]!), Q[PELVIS]!, P[PELVIS]!);
    this.tail.update(dt, f, v, Q[PELVIS]!, tp, m.tail, grounded || mode === 'ride', carried && !rt.teeth ? null : this.around, rt.near);
    this.write(p, m, out, rt.rat.coat.dumbo);
    if (rt.act.holding || this.held) this.hold(rt, p, dt, out);
    this.placed = true;
    out.morphs.blinkL = life.blinkL;
    out.morphs.blinkR = life.blinkR;
    out.morphs.breath = clamp(life.breath);
    out.morphs.lick = clamp(p[C.lick]!);
    out.morphs.bunch = this.bunch;
  }

  /** What it takes next lies there now. */
  given(o: THREE.Object3D, root: THREE.Object3D): void {
    (this.held ??= new Held(root)).given(o);
  }
  /** What it carries goes where its teeth and palms have come to. */
  private hold(rt: RatRuntime, p: Pose, dt: number, out: AnimatorOut): void {
    this.held ??= new Held(out.root);
    const { P, Q, L, palm } = this;
    for (let i = 0; i < 2; i++) {
      const l = this.limbs[i]!,
        top = SCAP[i]!;
      v.copy(this.rig.off[l.iu]!)
        .multiplyScalar(lerp(1, rt.morph.legs, 0.5))
        .applyQuaternion(Q[top]!)
        .add(P[top]!);
      l.palm(v, Q[top]!, L, rt.morph.legs, palm[i]!);
    }
    const up = Math.min(p[paw(0) + F.free]!, p[paw(1) + F.free]!);
    this.held.update(rt.act, dt, this.around, this.frame.scale, this.teeth(w), Q[HEAD]!, palm[0], palm[1], up);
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
    // Right about in a tight place: nose to flank, chin in, and the rest comes after.
    const curl = spring(this.bent, 2, this.whirl / WHIP, 14, dt),
      tight = Math.abs(curl);
    if (tight > 1e-3) {
      p[C.ly]! += 0.4 * curl;
      p[C.uy]! += 0.4 * curl;
      p[C.ny]! += 0.6 * curl;
      p[C.dy]! += 0.3 * curl;
      p[C.lx]! += 0.3 * tight;
      p[C.ux]! += 0.25 * tight;
      p[C.nx]! += 0.4 * tight;
    }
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

  /** In the wheel the ground curves up before and behind: hips ride up its back, the spine hollows to its round, the head comes up in front. */
  private arch(p: Pose, dt: number): void {
    const k = (this.bow += clamp((this.rim ? 1 : 0) - this.bow, -dt / 0.3, dt / 0.3));
    if (k <= 0) return;
    const r = (D.wheel.r - 0.003) / this.frame.scale,
      hip = this.rig.at[PELVIS]!.z,
      chest = this.rig.at[S4]!.z + 0.02,
      a = Math.asin(hip / r),
      b = Math.asin(chest / r);
    p[C.hy]! += k * r * (1 - Math.cos(a));
    p[C.rx]! -= 0.85 * k * a;
    p[C.lx]! -= 0.42 * k * (b - a);
    p[C.ux]! -= 0.42 * k * (b - a);
    p[C.nx]! -= 0.12 * k;
  }

  /** Forward kinematics of the trunk and head from the channels, inside the joint limits. Asked for after every change: joints that have not turned since stay as they are. */
  private spine(p: Pose): void {
    const { P, Q, L, laid } = this,
      { lim, off } = this.rig;
    let moved = p[C.bunch] !== laid[C.bunch];
    for (let c: number = C.hx; c <= C.rz; c++) if (p[c] !== laid[c]) moved = true;
    if (moved) {
      eulerAt(p, C.rx, Q[0]!);
      const at = P[PELVIS]!.copy(off[PELVIS]!);
      at.x += p[C.hx]!;
      at.y += p[C.hy]!;
      at.z += p[C.hz]!;
      P[0]!.copy(off[PELVIS]!).applyQuaternion(Q[0]!).negate().add(at);
      Q[PELVIS]!.copy(Q[0]!);
      this.bunch = clamp(p[C.bunch]!);
    }
    for (let k = 1; k < CHAIN.length; k++) {
      const i = CHAIN[k]!,
        prev = CHAIN[k - 1]!,
        b = k < 3 ? C.lx : k < 5 ? C.ux : k === 5 ? C.nx : C.dx;
      if (p[b] !== laid[b] || p[b + 1] !== laid[b + 1] || p[b + 2] !== laid[b + 2]) {
        const l = lim[i]!,
          h = k < 5 ? 0.5 : 1;
        for (let c = 0; c < 3; c++) A[c] = clamp(p[b + c]! * h, l[2 * c]!, l[2 * c + 1]!);
        eulerAt(A, 0, L[i]!);
        moved = true;
      }
      if (!moved) continue;
      Q[i]!.copy(Q[prev]!).multiply(L[i]!);
      hang(P[i]!.copy(off[i]!).multiplyScalar(this.link(i)), Q[prev]!, P[prev]!);
    }
    for (let c = 0; c < C.jaw; c++) laid[c] = p[c]!;
  }

  /** Share of its full length a joint of the trunk keeps from the one before it. A rat's neck stands upright in the loose skin of its shoulders. */
  private link(i: number): number {
    return i === NECK || i === HEAD ? 1 - 0.38 * this.bunch : i > PELVIS && i <= S4 ? 1 - 0.1 * this.bunch : 1;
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

  /** Bring the incisors onto a point: lean, then neck and head, then the last millimetres with the body, which may move by `most` in all. */
  private bite(p: Pose, to: THREE.Vector3, k: number, most: number): void {
    const P = this.P,
      Q = this.Q;
    this.shift(p, to, k, 0.6 * most);
    for (let n = 0; n < 2; n++) {
      this.teeth(w, this.ctx.bitten);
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
    this.shift(p, to, k, 0.4 * most);
  }
  /** Tips of the incisors, or a point so far from them (head axes). */
  private teeth(out: THREE.Vector3, off?: THREE.Vector3): THREE.Vector3 {
    out.subVectors(this.rig.bite, this.rig.at[HEAD]!).multiplyScalar(this.headScale);
    if (off) out.add(off);
    return hang(out, this.Q[HEAD]!, this.P[HEAD]!);
  }
  /** Move the whole trunk so that the teeth come nearer to `to`, by `most` metres at the utmost. */
  private shift(p: Pose, to: THREE.Vector3, k: number, most: number): void {
    if (most <= 0) return;
    t.copy(to).sub(this.teeth(w, this.ctx.bitten));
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

  /** Under a low roof a rat does not sit up straight: as much of the posture is left out as sticks out above. It ducks fast and straightens up slowly. */
  private stoop(p: Pose, a: Surroundings, dt: number): void {
    const s = this.frame.scale,
      up =
        t
          .set(0, 0.013 * this.headScale, 0.012)
          .applyQuaternion(this.Q[HEAD]!)
          .add(this.P[HEAD]!).y -
        (this.rig.at[HEAD]!.y + 0.013);
    let to = 0;
    if (up > 0) {
      toWorld(this.frame, t, v);
      toWorld(this.frame, w.set(0, 0.03, 0), w);
      const top = v.y;
      // (With its head hardly up there is nothing to leave out, whatever it brushes against.)
      if (a.push(v, w, 0.027 * this.headScale * s)) to = clamp((top - v.y) / s / up) * ss(up, 0, 0.012);
    }
    const k = (this.ducked += (to - this.ducked) * (1 - Math.exp(-dt * (to > this.ducked ? 24 : 6))));
    if (k < 1e-3) return;
    for (let i = 0; i < C.jaw; i++) p[i] = lerp(p[i]!, this.rest[i]!, k);
    this.spine(p);
  }

  /** Never stand further from a planted paw than the leg can reach: the trunk gives way instead of the paw. */
  private support(p: Pose, legs: number, dt: number): void {
    const x = p[C.hx]!,
      y = p[C.hy]!,
      z = p[C.hz]!,
      far = this.haul;
    for (let i = 0; i < 4; i++) this.stands[i] = this.gait.feet[i]!.free > 0.5 ? 0 : Math.min(1, this.stands[i]! + dt / LANDS);
    this.pull(p, legs);
    v.set(p[C.hx]! - x, p[C.hy]! - y, p[C.hz]! - z).sub(far);
    const go = v.length();
    if (go <= HAUL * dt) {
      far.add(v);
      return;
    }
    far.addScaledVector(v, (HAUL * dt) / go);
    p[C.hx] = x + far.x;
    p[C.hy] = y + far.y;
    p[C.hz] = z + far.z;
    this.spine(p);
  }
  private pull(p: Pose, legs: number): void {
    const P = this.P,
      Q = this.Q,
      off = this.rig.off,
      g = this.gait;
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
        const j = fore ? S4 : PELVIS;
        w.copy(off[limb.iu]!);
        if (fore) w.multiplyScalar(lerp(1, legs, 0.5)).add(off[SCAP[i]!]!);
        hang(w, Q[j]!, P[j]!);
        const short = limb.short(w, this.pawP[i]!, this.pawQ[i]!, legs, fore ? 0.55 : 0.6, v) - (fore ? 0.004 : 0);
        // Out of the air it comes down with the body, and stands as soon as it reaches the ground.
        if (short <= 0) this.stands[i] = 1;
        const over = short * hold * this.stands[i]!;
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
  /** With a wall close behind it, a rat lays its tail round its own flank. -1 right .. 1 left, 0 = there is room to stretch it out. */
  private tailRoom(dt: number): number {
    this.coilIn -= dt;
    if (this.coilIn < 0) {
      this.coilIn = 0.3;
      const l = this.room(0.07),
        r = this.room(-0.07),
        was = this.coilTo;
      this.coilTo = this.gap(0, -0.17) < 0.008 ? 0 : Math.abs(l - r) < 0.01 && was ? was : l <= r ? 1 : -1;
    }
    if (!this.placed) this.coil[0] = this.coilTo;
    return spring(this.coil, 0, this.coilTo, 3.5, dt);
  }

  /** What is in the way on one side: behind the hips, and more so beside them, where a tail would be laid. */
  private room(x: number): number {
    return this.gap(x, -0.12) + 2 * this.gap(0.65 * x, -0.075) + this.gap(1.1 * x, -0.06);
  }
  /** How far a point on the floor behind the hips lies beyond a wall. */
  private gap(x: number, z: number): number {
    toWorld(this.frame, t.set(x, 0.012, z), v);
    t.copy(v);
    toWorld(this.frame, w.set(0, 0.02, -0.05), w);
    return this.around!.push(v, w, 0.004 * this.frame.scale) ? v.distanceTo(t) / this.frame.scale : 0;
  }

  private legs(p: Pose, legs: number, dt: number): void {
    const P = this.P,
      Q = this.Q,
      L = this.L,
      off = this.rig.off,
      g = this.gait;
    this.grip += clamp((g.narrow ? 1 : 0) - this.grip, -dt / 0.12, dt / 0.12);
    ask.legs = legs;
    for (let i = 0; i < 4; i++) {
      const fore = i < 2,
        o = paw(i),
        foot = g.feet[i]!,
        free = ss(foot.free, 0, 1),
        limb = this.limbs[i]!,
        pos = this.pawP[i]!,
        rot = this.pawQ[i]!;
      if (free > 0) {
        t.set(p[o + F.x]!, p[o + F.y]!, p[o + F.z]!);
        eulerQ(p[o + F.pitch]!, p[o + F.yaw]!, p[o + F.roll]!, q);
        const h = p[o + F.head]!,
          along = p[o + F.body]!;
        if (along > 0) {
          const j = fore ? S4 : PELVIS;
          hang(v.subVectors(t, this.rig.at[j]!), Q[j]!, P[j]!);
          t.lerp(v, along);
          q.slerp(q2.copy(Q[j]!).multiply(q), along);
        }
        if (h > 0) {
          hang(v.set(p[o + F.hx]!, p[o + F.hy]!, p[o + F.hz]!).multiplyScalar(this.headScale), Q[HEAD]!, P[HEAD]!);
          t.lerp(v, h);
          q.slerp(q2.copy(Q[HEAD]!).multiply(q), h);
        }
        pos.lerp(t, free);
        rot.slerp(q, free);
      }
      if (this.solid) this.keep(pos, P[fore ? S4 : PELVIS]!, 0.0055, !this.gait.narrow, this.toeAt[i]!);
      let top = PELVIS;
      const up = fore ? SCAP[i]! : PELVIS;
      if (fore) {
        // The shoulder blade glides over the ribs with the paw.
        const k = i ? -1 : 1,
          s = Q[S4]!;
        top = SCAP[i]!;
        hang(P[top]!.copy(off[top]!), s, P[S4]!);
        v.subVectors(pos, P[top]!).applyQuaternion(q.copy(s).invert());
        const glide = clamp((v.z - 0.022) / 0.055, -1, 1) * 0.3,
          l = this.rig.lim[top]!;
        eulerQ(clamp(-glide, l[0]!, l[1]!), 0, clamp(k * ss(v.x * k, 0.012, 0.05) * 0.14, l[4]!, l[5]!), q);
        this.pace = this.placed ? 14 * dt : 9;
        this.turnTo(top, q);
        Q[top]!.copy(s).multiply(L[top]!);
      }
      v.copy(off[limb.iu]!);
      if (fore) v.multiplyScalar(lerp(1, legs, 0.5));
      hip.copy(hang(v, Q[up]!, P[top]!));
      ask.lift = lerp(foot.lift, 0, free);
      ask.ground = (foot.swing ? Math.max(1 - ss(foot.u, 0, 0.35), ss(foot.u, 0.65, 1)) : 1) * (1 - free);
      ask.curl = p[o + F.curl]! + 0.7 * this.grip * (1 - free);
      ask.out = p[o + F.out]!;
      limb.solve(hip, Q[up]!, pos, rot, ask);
      if (this.solid && this.tuckIn(i, limb, hip, Q[up]!, legs, dt)) {
        ask.out += this.swivel[i]!;
        limb.solve(hip, Q[up]!, pos, rot, ask);
      }
      // A paw in the air that its leg cannot bring so far under the body or across goes round outside of that. Else the whole leg would hang lower by
      // what is missing, and the paw go through the floor: in a turn on the spot up to two centimetres.
      if (foot.swing && limb.err.y < -0.0005) {
        const k = clamp(-limb.err.y / 0.004);
        pos.x += limb.err.x * k;
        pos.z += limb.err.z * k;
        limb.solve(hip, Q[up]!, pos, rot, ask);
      }
      this.down[i] = !foot.swing && free === 0;
      foot.used = limb.lift;
      foot.miss = limb.miss;
      // A posture that leaves a standing paw out of reach takes the paw along once; it does not drag it back and forth.
      if (this.down[i] && limb.miss > 0.0005 && g.amp < 0.15) g.drag(i, this.track, limb.err, dt);
      // Muscle has a top speed; a paw that is given a wholly new job swings over instead of flipping.
      this.pace = this.placed ? 40 * dt : 9;
      this.turnTo(limb.iu, limb.qu);
      this.turnTo(limb.il, limb.ql);
      this.pace *= 1.28;
      this.turnTo(limb.ifoot, limb.qf);
      this.turnTo(limb.itoe, limb.qt);
    }
  }

  /**
   * Keep a point of a leg (model space) on this side of what stands between it and `from`, and `rise` over the floor.
   */
  private keep(p: THREE.Vector3, from: THREE.Vector3, r: number, floor: boolean, rise: number): boolean {
    const s = this.frame.scale,
      a = this.solid!;
    toWorld(this.frame, p, v);
    toWorld(this.frame, from, w);
    let hit = a.push(v, w, r * s);
    let over = 0;
    if (floor) {
      const { y } = v;
      v.y = y + 0.03 * s;
      over = a.height(v) + (rise - this.into) * s - y;
      v.y = y;
    }
    if (over > 0) {
      if (over > 0.004) {
        a.ground(v, w);
        v.addScaledVector(w, over * w.y);
      } else v.y += over;
      hit = true;
    }
    if (hit)
      p.copy(v)
        .sub(this.frame.pos)
        .applyQuaternion(this.inv)
        .multiplyScalar(1 / s);
    return hit;
  }
  /** Knees and elbows fold in or up where a wall is in their way. Says whether the leg has to be solved with `swivel`. */
  private tuckIn(i: number, l: Limb, top: THREE.Vector3, qTop: THREE.Quaternion, legs: number, dt: number): boolean {
    l.bend(top, qTop, legs, knee, heel);
    t.copy(knee);
    const to = this.keep(t, this.P[i < 2 ? S4 : PELVIS]!, 0.0085, true, 0.007) ? clamp(l.swivel(top, t, knee, heel), -1.5, 1.5) : 0,
      was = this.swivel[i]!;
    this.swivel[i] = was + (to - was) * (1 - Math.exp(-dt * 30));
    return Math.abs(this.swivel[i]!) > 0.01;
  }

  private turnTo(i: number, to: THREE.Quaternion): void {
    const l = this.L[i]!,
      a = l.angleTo(to);
    if (a > this.pace) {
      l.slerp(to, this.pace / a);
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
      B[i]!.position.copy(off[i]!).multiplyScalar(this.link(i));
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
