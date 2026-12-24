/** One arm in motion: springs toward where it is wanted, bends its fingers one after the other, and finds its way through the cage door. */
import { Object3D, Quaternion, Vector3 } from 'three';
import { CageSpace, FREE, WALL, elbowAt, grip, handTurn, shoulderAt, thread, wayOut } from '../reach';
import { smooth } from '../rig';
import { CAGE } from '../../world/kinds';
import type { Arm, Side } from './model';
import { POSE_SIZE, POSES, type PoseId } from './poses';

/** Points of the right hand, hand space. */
export const POINT = {
  /** hollow of the palm */ palm: new Vector3(-0.022, -0.026, -0.083),
  /** pads of index, middle and ring finger, laid flat */ pads: new Vector3(-0.036, -0.036, -0.152),
  /** between thumb and forefinger */ pinch: new Vector3(-0.0449, -0.0477, -0.0984),
  wrist: new Vector3(),
} as const;
/** The far end of the fingers, for getting them through the door. */
const TIPS = new Vector3(-0.02, -0.01, -0.17);
const WHERE_X = WALL + 0.2;
/** A hand that has nothing to do in the cage stays before the wire: its wrist, the middle of its palm, and its fingertips, which may poke in a little. */
const OUTSIDE = [
  [new Vector3(), 0.03],
  [new Vector3(-0.02, -0.01, -0.085), 0],
  [TIPS, -0.03],
] as const;
/** How soon each finger follows, index first. */
const LAG = [1, 1, 1, 0.86, 0.86, 0.86, 0.74, 0.74, 0.74, 0.74, 0.64, 0.64, 0.64, 0.64, 0.95, 0.95, 0.95];

const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3(),
  q = new Quaternion(),
  UP = new Vector3(0, 1, 0),
  side = new Vector3();

export class Limb {
  /** Wrist, where it is and where it should be. */
  readonly at = new Vector3();
  readonly turn = new Quaternion();
  readonly goal = grip();
  pose: PoseId = 'relaxed';
  /** 1/s: how eagerly it follows; m/s: how fast it may move. */
  haste = 9;
  top = 1.1;
  /** 1/s: how quickly the fingers bend */ nimble = 11;
  shown = false;
  readonly vel = new Vector3();
  /** Goal lies in the cage. */
  inCage = false;
  private readonly fingers = new Float32Array(POSE_SIZE);
  private readonly shoulder = new Vector3();
  private readonly elbow = new Vector3();
  private readonly lead = new Vector3();
  private wantAway = true;
  private through = false;
  private wide = 0;
  private readonly via = new Vector3(WALL, 0.99, 0.449);
  private readonly was = new Vector3();

  constructor(
    readonly arm: Arm,
    readonly side: Side,
  ) {
    this.fingers.set(POSES.relaxed);
    arm.bend(this.fingers);
  }

  /** Lower it out of sight. */
  rest(): void {
    this.wantAway = true;
    this.pose = 'relaxed';
    this.inCage = false;
    this.haste = 6;
    this.top = 1.4;
    this.nimble = 11;
  }
  get away(): boolean {
    return this.wantAway && !this.shown;
  }
  /** Hand or sleeve is in the doorway of the cage or behind it. */
  get inside(): boolean {
    return this.shown && this.through;
  }
  get resting(): boolean {
    return this.wantAway;
  }
  /** How far the wrist still is from its goal. */
  get gap(): number {
    return this.shown ? this.at.distanceTo(this.goal.at) : 9;
  }

  /** World position of a point of this hand. */
  point(p: Vector3, out: Vector3): Vector3 {
    out.copy(p);
    out.x *= this.side;
    return out.applyQuaternion(this.turn).add(this.at);
  }

  /** Free reach, outside the cage: bring `local` to `target` with the fingers along `fingers`. */
  to(target: Vector3, local: Vector3, fingers: Vector3, back: Vector3): void {
    this.wantAway = false;
    this.inCage = false;
    const g = this.goal;
    g.age = 99;
    handTurn(fingers, back, g.turn);
    a.copy(local);
    a.x *= this.side;
    g.at.copy(target).sub(a.applyQuaternion(g.turn));
    g.share = 1;
  }
  /** Reach into the cage through its door. False when something is in the way and the hand stops short. */
  into(space: CageSpace, target: Vector3, local: Vector3, back = UP, slope = 0.12, skip: string | null = null, give = FREE): boolean {
    this.wantAway = false;
    this.inCage = true;
    return space.reach(target, local, back, slope, this.side, this.goal, skip, give, this.pose === 'pinch');
  }

  /** `body`: where the eyes of the one it belongs to are, and which way that one looks. */
  update(dt: number, body: Object3D, space: CageSpace): void {
    const R = side.setFromMatrixColumn(body.matrixWorld, 0);
    R.y = 0;
    R.normalize();
    const fx = R.z,
      fz = -R.x; // level forward = up x right
    // Reaching in, one stands a little to the side, so that the arm does not hide the hand.
    this.wide += ((this.through ? 1 : 0) - this.wide) * (1 - Math.exp(-dt * 4));
    this.shoulder.copy(body.position).addScaledVector(R, (0.2 + 0.34 * this.wide) * this.side);
    this.shoulder.y -= 0.3 + 0.16 * this.wide;
    this.shoulder.x -= fx * 0.02;
    this.shoulder.z -= fz * 0.02;
    // One who stands before the cage has the whole arm before it, not round its corner.
    const before = body.position.x > WALL ? WALL + 0.05 : -9;
    this.shoulder.x = Math.max(before, this.shoulder.x);
    const rest = low.copy(body.position).addScaledVector(R, 0.24 * this.side);
    rest.y -= 0.52;
    // The steeper one looks down, the farther back it hangs: never in the picture.
    const ahead = 0.06 - 0.24 * smooth(0.35, 1.1, -body.rotation.x);
    rest.x += fx * ahead;
    rest.z += fz * ahead;
    if (!this.shown) {
      if (this.wantAway) return;
      this.shown = true;
      this.at.copy(rest);
      this.vel.set(0, 0, 0);
      b.set(fx, 0.25, fz);
      handTurn(b, UP, this.turn);
      this.through = false;
    }
    this.was.copy(this.at);
    const inside = this.at.x < WHERE_X && this.through,
      goal = this.wantAway ? rest : this.goal.at;
    let turn = this.goal.turn;
    if (this.wantAway) {
      b.set(fx, 0.25, fz);
      turn = handTurn(b, UP, q);
    }
    // The way in and out: line up in front of the opening, go through, then on to where it is needed.
    const lead = this.lead.copy(goal),
      via = this.via;
    let k = this.haste,
      straight = 0,
      top = this.top;
    if (this.inCage && !this.wantAway) {
      if (!this.through) {
        via.copy(this.goal.via);
        lead.set(WHERE_X + 0.02, via.y, via.z);
        straight = 1;
        top = Math.max(top, 1.5);
        if (this.at.distanceTo(lead) < 0.05) this.through = true;
        k = Math.max(k, 9);
      } else via.lerp(this.goal.via, 1 - Math.exp(-dt * 7));
      if (this.through) straight = smooth(WALL - 0.03, WALL + 0.12, this.at.x);
    } else if (inside) {
      const line = this.at.x > WALL - 0.12 ? 1 : smooth(0.13, 0.03, Math.hypot(this.at.y - via.y, this.at.z - via.z));
      lead.set(WALL - 0.15 + (WHERE_X + 0.21 - WALL) * line, via.y, via.z);
      straight = smooth(WALL - 0.1, WALL + 0.06, this.at.x);
      k = Math.max(k, 8);
      if (this.at.x > WHERE_X - 0.004) this.through = false;
    } else this.through = false;
    // Over the walls of an open nest box, down into it, and straight up again before it leaves.
    const { over } = this.goal;
    if (over && this.through && this.at.x < WALL - 0.2) {
      const stays = this.inCage && !this.wantAway,
        off = Math.hypot(this.at.x - goal.x, this.at.z - goal.z);
      if (!stays && this.at.y < over + 0.08) lead.copy(this.at).y = over + 0.13;
      else if (!stays || off > 0.05) {
        const up = smooth(over + 0.01, over + 0.08, this.at.y);
        lead.set(this.at.x + (lead.x - this.at.x) * up, Math.max(lead.y, over + 0.13), this.at.z + (lead.z - this.at.z) * up);
        // Its fingers point down only once they are over the place.
        straight = Math.max(straight, smooth(0.05, 0.11, off));
      }
    }
    if (straight > 0 && turn) {
      b.set(-1, 0, 0);
      handTurn(b, a.set(0, 1, 0).applyQuaternion(turn), Q2);
      turn = QT.copy(turn).slerp(Q2, straight);
    }
    // Critically damped, with a speed the rats can live with.
    const x = a.subVectors(this.at, lead),
      n = x.length(),
      limit = (2 * top) / k;
    if (n > limit) x.multiplyScalar(limit / n);
    lead.copy(this.at).sub(x);
    const e = Math.exp(-k * dt);
    b.copy(this.vel).addScaledVector(x, k).multiplyScalar(dt);
    this.vel.addScaledVector(b, -k).multiplyScalar(e);
    this.at.copy(lead).add(x.add(b).multiplyScalar(e));
    this.turn.slerp(turn, 1 - Math.exp(-dt * Math.min(12, k * 1.1)));
    if (this.through) {
      space.confine(this.at, via);
      thread(this.at, this.point(TIPS, c), 0.026, true);
    } else
      for (const [p, near] of OUTSIDE) {
        const n = wayOut(this.point(p, c), near, space.top, a);
        if (!n.lengthSq()) continue;
        this.at.add(n);
        this.vel.addScaledVector(n, -Math.min(0, this.vel.dot(n)) / n.lengthSq());
      }
    if (this.wantAway && this.at.distanceTo(rest) < 0.05) {
      this.shown = false;
      this.arm.root.visible = false;
      return;
    }
    const F = this.fingers,
      P = POSES[this.pose];
    for (let i = 0, j = 0; i < LAG.length; i++) {
      const s = 1 - Math.exp(-dt * this.nimble * LAG[i]!);
      for (let m = 0; m < 3; m++, j++) F[j]! += (P[j]! - F[j]!) * s;
    }
    this.arm.bend(F);
    const door = this.through ? via : null;
    elbowAt(this.at, door, this.shoulder, this.elbow);
    if (door) thread(this.at, this.elbow, 0.036, false);
    else {
      this.elbow.add(wayOut(this.elbow, 0.04, space.top, a));
      if (this.elbow.z > CAGE.z0 - 0.3 && this.elbow.z < CAGE.z1 + 0.3 && this.elbow.y < space.top) this.elbow.x = Math.max(before, this.elbow.x);
    }
    this.arm.place(this.at, this.turn, this.elbow, shoulderAt(this.elbow, door, this.shoulder, b));
    this.arm.root.visible = true;
  }
}
const low = new Vector3(),
  Q2 = new Quaternion(),
  QT = new Quaternion();
