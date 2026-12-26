import * as THREE from 'three';
import type { Morph, Surroundings } from '../../core/types';
import { type Frame, toWorld } from './gait';
import { clamp, hang } from './math';
import { C, type Pose } from './pose';
import { bone, type Rig } from './rig';

const PELVIS = bone('pelvis'),
  S1 = bone('spine1'),
  S2 = bone('spine2'),
  S3 = bone('spine3'),
  S4 = bone('spine4'),
  NECK = bone('neck'),
  HEAD = bone('head');

/** A part of the body as a ball. */
interface Ball {
  joint: number;
  /** Middle, as in the standing rat. */
  at: THREE.Vector3;
  /** Radius against walls, and against what it lies on (flesh and fur give there). */
  wall: number;
  floor: number;
  /** How much rounder it gets with fat, in a pregnant belly, and in a pup. */
  fat: number;
  belly: number;
  pup: number;
  /** The ball it hangs from; -1 = the middle of the rat, over the spot it stands on. */
  from: number;
}
const ball = (joint: number, y: number, z: number, wall: number, floor: number, from: number, fat = 0, belly = 0, pup = 0): Ball => ({
  joint,
  at: new THREE.Vector3(0, y, z),
  wall,
  floor,
  fat,
  belly,
  pup,
  from,
});
/** From the middle, which stands on the path, outward to nose and tail. */
const BALLS: readonly Ball[] = [
  ball(S2, 0.048, -0.012, 0.031, 0.031, -1, 0.005, 0.008, 0.0055),
  ball(PELVIS, 0.052, -0.05, 0.032, 0.03, 0, 0.003, 0.002, 0.0085),
  ball(PELVIS, 0.05, -0.076, 0.022, 0.0205, 1, 0.002, 0, 0.004),
  ball(PELVIS, 0.036, -0.084, 0.011, 0.0095, 2, 0.003),
  ball(S4, 0.042, 0.018, 0.026, 0.023, 0, 0.003, 0, 0.003),
  ball(HEAD, 0.052, 0.06, 0.02, 0.017, 4),
  ball(HEAD, 0.0374, 0.0716, 0.011, 0.011, 5, 0, 0, 0.006),
  ball(HEAD, 0.0305, 0.1035, 0.0055, 0.0055, 6, 0, 0, 0.004),
];
/** Bends of the trunk: channel of the nod, joints that share it, and how willingly they give (1 / stiffness; moving the whole body = 1). */
interface Bend {
  ch: number;
  joints: readonly number[];
  give: number;
}
const BENDS: readonly Bend[] = [
  { ch: C.lx, joints: [S1, S2], give: 130 },
  { ch: C.ux, joints: [S3, S4], give: 130 },
  { ch: C.nx, joints: [NECK], give: 260 },
  { ch: C.dx, joints: [HEAD], give: 260 },
];
const ROOT = 110;
/**
 * How far something may push the whole body off its path (m), and how fast (m/s): caught on the rim of a wall, whose other side is
 * the nearer way out a moment later, a rat steps across it instead of being thrown from one side to the other.
 */
const ROOM = 0.032,
  PACE = 0.6;

const c = new THREE.Vector3(),
  n = new THREE.Vector3(),
  from = new THREE.Vector3(),
  arm = new THREE.Vector3(),
  steep = new THREE.Vector3(),
  axis = new THREE.Vector3(),
  inv = new THREE.Quaternion();

/** How far a ball at p has to be lifted to lie on the ground, and on the ridges on either side of its middle when that is folded. */
function rise(around: Surroundings, p: THREE.Vector3, r: number): number {
  let y = around.height(p) + r;
  if (around.rough) {
    const { x, z } = p,
      a = SIDE * r,
      b = Math.sqrt(1 - SIDE * SIDE) * r;
    for (let i = 0; i < 4; i++) {
      p.x = i === 0 ? x + a : i === 1 ? x - a : x;
      p.z = i === 2 ? z + a : i === 3 ? z - a : z;
      y = Math.max(y, around.height(p) + b);
    }
    p.x = x;
    p.z = z;
  }
  return y - p.y;
}
const SIDE = 0.65;

/**
 * Keeps trunk and head out of what is solid and on top of what carries them.
 * Every ball that is in something asks to be moved by so much; the body answers with the bends and shifts that cost it least, a few rounds in all.
 */
export class Contact {
  /** How far the body as a whole was moved aside, left and forward: the paws come along. */
  giveX = 0;
  giveZ = 0;
  /** How deep something still is where it may not be (m): the place is too small for the posture. */
  left = 0;
  /** Per ball: its middle as seen from its joint in the standing rat, where it is now in the rat, and where in the world. */
  private readonly arm: readonly THREE.Vector3[];
  private readonly mid = BALLS.map(() => new THREE.Vector3());
  private readonly world = BALLS.map(() => new THREE.Vector3());
  private readonly gain = new Float64Array(2 + 2 * BENDS.length);
  /** Where that shift was in the last frame, and how far from there it may be now. */
  private wasX = 0;
  private wasZ = 0;
  private most = 0;
  constructor(
    private readonly rig: Rig,
    private readonly P: readonly THREE.Vector3[],
    private readonly Q: readonly THREE.Quaternion[],
    /** Works out joints from channels again. */
    private readonly spine: (p: Pose) => void,
  ) {
    this.arm = BALLS.map(b => b.at.clone().sub(rig.at[b.joint]!));
  }

  /**
   * floor: how much of the ground counts (0 in the air, and in the wheel, whose rim is wall and ground in one).
   * Without surroundings the ground is the plane it stands on. dt: time since the last frame; 0 = go on from the last call in this one.
   */
  solve(p: Pose, f: Frame, m: Morph, around: Surroundings | null, floor: number, rounds: number, dt: number): void {
    inv.copy(f.q).invert();
    if (dt > 0) {
      this.wasX = this.giveX;
      this.wasZ = this.giveZ;
      this.most = PACE * dt;
      this.giveX -= clamp(this.giveX, -this.most, this.most);
      this.giveZ -= clamp(this.giveZ, -this.most, this.most);
      if (this.giveX || this.giveZ) {
        p[C.hx]! += this.giveX;
        p[C.hz]! += this.giveZ;
        this.spine(p);
      }
    }
    for (let round = 0; round < rounds; round++) {
      this.left = 0;
      let any = false;
      for (let i = 0; i < BALLS.length; i++) {
        if (!this.ask(i, f, m, around, floor)) continue;
        any = true;
        this.answer(p, i);
      }
      if (!any) return;
    }
  }

  /** Is ball i in something? n = the way out in the body's own axes, as long as it is deep. */
  private ask(i: number, f: Frame, m: Morph, around: Surroundings | null, floor: number): boolean {
    const b = BALLS[i]!,
      at = this.mid[i]!.copy(this.arm[i]!),
      s = f.scale,
      big = b.joint === HEAD ? m.head : 1;
    hang(at.multiplyScalar(big), this.Q[b.joint]!, this.P[b.joint]!);
    const round = b.fat * Math.max(0, m.fat) + b.belly * m.belly + b.pup * m.pup,
      low = (b.floor * big + round) * s;
    if (!around) {
      const over = low / s - at.y;
      if (over <= 0.0002 || floor <= 0) return false;
      n.set(0, over * floor, 0);
      return true;
    }
    const w = toWorld(f, at, this.world[i]!);
    c.copy(w);
    if (b.from < 0)
      from
        .copy(f.up)
        .multiplyScalar(0.04 * s)
        .add(f.pos);
    around.push(c, b.from < 0 ? from : this.world[b.from]!, (b.wall * big + 0.6 * round) * s);
    if (floor > 0) {
      const y = rise(around, c, low);
      if (y > 0.003) {
        // Against something steep (the side of a pillow) the way out is back, not up.
        around.ground(c, steep);
        c.addScaledVector(steep, y * floor * steep.y);
      } else if (y > 0) c.y += y * floor;
    }
    n.subVectors(c, w)
      .applyQuaternion(inv)
      .multiplyScalar(1 / s);
    return n.lengthSq() > 4e-8;
  }

  /** Give way along n: least work over the shifts and bends that move ball i. */
  private answer(p: Pose, i: number): void {
    const b = BALLS[i]!,
      at = this.mid[i]!,
      { P, Q, gain: g } = this,
      deep = n.length();
    this.left = Math.max(this.left, deep);
    n.multiplyScalar(1 / deep);
    // Shoving the body along its own path or down into the ground helps nobody much.
    let all = n.x * n.x + n.y * n.y + 0.5 * n.z * n.z;
    const root = P[PELVIS]!;
    g[0] = this.lever(axis.set(1, 0, 0), root, at);
    g[1] = this.lever(axis.set(0, 1, 0), root, at);
    all += ROOT * (g[0]! ** 2 + g[1]! ** 2);
    for (let k = 0; k < BENDS.length; k++) {
      const e = BENDS[k]!;
      let x = 0,
        y = 0;
      for (const j of e.joints) {
        if (j > b.joint) break;
        // (Trunk and head are one chain: each joint hangs from the one before it.)
        const up = Q[j - 1]!;
        x += this.lever(axis.set(1, 0, 0).applyQuaternion(up), P[j]!, at) / e.joints.length;
        y += this.lever(axis.set(0, 1, 0).applyQuaternion(up), P[j]!, at) / e.joints.length;
      }
      g[2 + 2 * k] = x;
      g[3 + 2 * k] = y;
      all += e.give * (x * x + y * y);
    }
    const l = deep / Math.max(all, 1e-3);
    const { wasX, wasZ, most } = this,
      x = clamp(this.giveX + n.x * l, Math.max(-ROOM, wasX - most), Math.min(ROOM, wasX + most)),
      z = clamp(this.giveZ + 0.5 * n.z * l, Math.max(-ROOM, wasZ - most), Math.min(ROOM, wasZ + most));
    p[C.hx]! += x - this.giveX;
    p[C.hy]! += Math.max(n.y * l, -0.02);
    p[C.hz]! += z - this.giveZ;
    this.giveX = x;
    this.giveZ = z;
    p[C.rx]! += clamp(ROOT * g[0]! * l, -0.3, 0.3);
    p[C.ry]! += clamp(ROOT * g[1]! * l, -0.3, 0.3);
    for (let k = 0; k < BENDS.length; k++) {
      const e = BENDS[k]!,
        lim = this.rig.lim[e.joints[0]!]!,
        share = e.joints.length;
      p[e.ch] = clamp(p[e.ch]! + clamp(e.give * g[2 + 2 * k]! * l, -0.4, 0.4), share * lim[0]!, share * lim[1]!);
      p[e.ch + 1] = clamp(p[e.ch + 1]! + clamp(e.give * g[3 + 2 * k]! * l, -0.4, 0.4), share * lim[2]!, share * lim[3]!);
    }
    this.spine(p);
  }
  /** How far a point moves along n when it is turned about an axis through `o`, per radian. */
  private lever(a: THREE.Vector3, o: THREE.Vector3, at: THREE.Vector3): number {
    arm.subVectors(at, o).cross(n);
    return a.x * arm.x + a.y * arm.y + a.z * arm.z;
  }
}
