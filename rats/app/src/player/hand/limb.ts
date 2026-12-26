/** One arm in motion: springs toward where it is wanted, bends its fingers one after the other, and finds its way through the cage door. */
import { Object3D, Quaternion, Vector3 } from 'three';
import { glide } from '../ease';
import {
  CageSpace,
  ENDS,
  FREE,
  WALL,
  beforeLeaf,
  elbowAt,
  grip,
  handTurn,
  inOpening,
  inSleeve,
  inset,
  lineUp,
  pastLeaf,
  roundCorner,
  shoulderAt,
  sill,
  turnAside,
  wayOut,
} from '../reach';
import { clamp, smooth } from '../rig';
import { CAGE } from '../../world/kinds';
import { bottom, close, type Lump } from './lie';
import type { Arm, Side } from './model';
import { POSE_SIZE, POSES, type PoseId } from './poses';

/** Points of the right hand, hand space. */
export const POINT = {
  /** hollow of the palm */ palm: new Vector3(-0.022, -0.026, -0.083),
  /** pads of index, middle and ring finger, laid flat */ pads: new Vector3(-0.036, -0.036, -0.152),
  /** between them where they rest on a back, and the outer two */ rests: new Vector3(-0.036, -0.043, -0.152),
  index: new Vector3(-0.064, -0.029, -0.153),
  ring: new Vector3(-0.013, -0.052, -0.149),
  /** between thumb and forefinger */ pinch: new Vector3(-0.0449, -0.0477, -0.0984),
  /** the free end of a treat held there */ seed: new Vector3(-0.0447, -0.0538, -0.0996),
  wrist: new Vector3(),
} as const;
const WHERE_X = WALL + 0.2;
const PALM = new Vector3(-0.02, -0.01, -0.085);
/** End of the thumb of a hand that hangs open. */
const THUMB = new Vector3(-0.081, -0.034, -0.097);
/** So far below the wrist closed fingers hang. */
const FIST = 0.095;
/** No finger reaches farther from the wrist. */
const LENGTH = 0.21;
/** How far something small is put through between two bars. */
const BETWEEN = 0.005;
/** A hand that has nothing to do in the cage stays before the wire: its wrist, the middle of its palm, and its fingertips, which may poke in a little. */
const OUTSIDE = [
  [new Vector3(), 0.03],
  [PALM, 0],
  [ENDS, -0.03],
] as const;
/** With something between thumb and forefinger that goes as far as its free end. */
const HELD_UP = [OUTSIDE[0], [POINT.seed, -BETWEEN]] as const;
/** A wrist turns no faster than this (rad/s). */
const TWIST = 5.5;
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
  /** Whatever it is wanted for, it goes down out of the picture first: there is something to put away or to fetch. */
  errand = false;
  /** How its fingers are while it goes down: closed on what they hold. */
  grip: PoseId | null = null;
  readonly vel = new Vector3();
  /** Goal lies in the cage. */
  inCage = false;
  /** Held before the one it belongs to, wherever that one goes; `to` and `into` begin with a place in the room. */
  carried = false;
  /** What it has hold of stays upright on the way down and up again: so does the hand round it. To be said after `rest`. */
  upright = false;
  /** What the fingers close on, from the pose `pose` toward `shut`; null: they take the pose as it is. */
  around: Lump | null = null;
  shut: PoseId = 'cup';
  /** How far a finger bends that meets nothing, 0..1. */ open = 0.3;
  private readonly met = new Float32Array(POSE_SIZE);
  private readonly fingers = new Float32Array(POSE_SIZE);
  /** How fast each joint bends, and the whole hand turns, radians a second. */
  private readonly bending = new Float32Array(POSE_SIZE);
  private spin = 0;
  private readonly shoulder = new Vector3();
  private readonly elbow = new Vector3();
  private readonly lead = new Vector3();
  private wantAway = true;
  private through = false;
  private wide = 0;
  /** Room it keeps to the frame of the door. */
  private frame = inset(false);
  /** The same for the end of its thumb, which only matters when it is drawn out empty and hangs open; until then: how much it has. */
  private thumb = 0;
  private readonly via = new Vector3(WALL, 0.99, 0.449);
  /**
   * It has hold of something that moves, or lies against it: whatever way that goes the hand goes too, exactly, and only what it was still off melts
   * away. Without this a hand trails behind all that it follows.
   */
  firm = false;
  /** How fast that moves (m/s); to be told where it is moving already when the hand begins to keep to it. */
  readonly flow = new Vector3();
  /** Where its goal was in the last frame, as long as it keeps to it. */
  private readonly heldAt = new Vector3();
  private readonly heldTurn = new Quaternion();
  private kept = false;
  /** Where the eyes were a frame ago, and how much of the body's own way it takes along, 0..1. */
  private readonly eyes = new Vector3();
  private along = 0;
  /** Where it was itself. */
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
    // (At once: what it takes hold of next, even in this same frame, is something else.)
    this.firm = false;
    this.part();
    this.around = null;
    this.upright = false;
    this.haste = 6;
    this.top = 1.4;
    this.nimble = 11;
  }
  get away(): boolean {
    return this.wantAway && !this.shown;
  }
  /** How deep it is in the bedding: no deeper than it was, or than where it goes. */
  private sunk = 0;
  /** Hand or sleeve is in the doorway of the cage or behind it. */
  get inside(): boolean {
    return this.shown && this.through;
  }
  get resting(): boolean {
    return this.wantAway;
  }
  /** How far the wrist still is from its goal. */
  get gap(): number {
    return this.shown && !this.errand ? this.at.distanceTo(this.goal.at) : 9;
  }

  /** How the fingers are bent just now. */
  get bent(): Float32Array {
    return this.fingers;
  }
  /** World position of a point of this hand. */
  point(p: Vector3, out: Vector3): Vector3 {
    out.copy(p);
    out.x *= this.side;
    return out.applyQuaternion(this.turn).add(this.at);
  }

  /** Free reach, outside the cage: bring `local` to `target` with the fingers along `fingers`. */
  to(target: Vector3, local: Vector3, fingers: Vector3, back: Vector3): void {
    this.wantAway = this.carried = false;
    this.inCage = false;
    const g = this.goal;
    g.age = 99;
    handTurn(fingers, back, g.turn);
    a.copy(local);
    a.x *= this.side;
    g.at.copy(target).sub(a.applyQuaternion(g.turn));
    g.share = 1;
  }
  /** Reach into the cage through its door, the hand turned `aside` from the way its arm comes, or held `level` (see `Grip`). False when something is in the way and the hand stops short. */
  into(
    space: CageSpace,
    target: Vector3,
    local: Vector3,
    back = UP,
    slope = 0.12,
    skip: string | null = null,
    give = FREE,
    aside = 0,
    level = false,
  ): boolean {
    this.wantAway = this.carried = false;
    this.inCage = true;
    this.goal.aside = aside;
    this.goal.level = level;
    return space.reach(target, local, back, slope, this.side, this.goal, skip, give, this.pose === 'pinch', this.firm);
  }

  /** No longer goes along with what it held, but still has the pace of that. */
  private part(): void {
    if (!this.kept) return;
    this.kept = false;
    this.vel.add(this.flow);
    this.flow.set(0, 0, 0);
  }
  /** Goes along with what it holds. */
  private keep(dt: number): void {
    const { at, turn } = this.goal,
      { heldAt, heldTurn, flow } = this;
    if (!this.firm || this.wantAway || this.errand) return this.part();
    if (!this.kept) {
      // From here on its own speed is what it has over that.
      this.kept = true;
      this.vel.sub(flow);
      heldAt.copy(at).addScaledVector(flow, -dt);
      heldTurn.copy(turn);
    }
    this.at.add(flow.subVectors(at, heldAt));
    flow.divideScalar(dt);
    this.turn.premultiply(q.copy(heldTurn).invert().premultiply(turn)).normalize();
    heldAt.copy(at);
    heldTurn.copy(turn);
  }
  /** Its turn at work in the cage. */
  private readonly laid = new Quaternion();

  /** Stays where it is, whatever its body does. */
  still(body: Object3D): void {
    this.eyes.copy(body.position);
  }

  /** The hand, with its wrist there, passes the door: see `lineUp`. */
  private passes(at: Vector3, long: boolean, move = true): number {
    this.point(long ? PALM : ENDS, c).add(a.subVectors(at, this.at));
    return lineUp(at, c, long ? 0.05 : this.frame, sill(a.set(0, 1, 0).applyQuaternion(this.turn).y), move);
  }

  /** Fingers that turn down toward the ground lift the hand: they come to stand on it, and do not go into it. (Round somebody who lies there they do.) */
  private stand(floor: number, down: boolean): void {
    const { at, turn, goal, side, fingers } = this;
    if (this.around || at.y > floor + LENGTH) return void (this.sunk = 0);
    const deep = floor - bottom(at, turn, side, fingers);
    if (deep > this.sunk) this.sunk = Math.max(this.sunk, down ? 0 : floor - bottom(goal.at, goal.turn, side, fingers));
    const up = deep - this.sunk;
    if (up > 0) {
      at.y += up;
      this.vel.y = Math.max(0, this.vel.y);
    } else this.sunk = Math.max(0, deep);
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
    if (body.position.x > WALL) beforeLeaf(this.shoulder, space.leaf, this.wide);
    const rest = low.copy(body.position).addScaledVector(R, 0.24 * this.side);
    rest.y -= 0.52;
    // The steeper one looks down, the farther back it hangs: never in the picture.
    const ahead = 0.06 - 0.37 * smooth(0.3, 1.05, -body.rotation.x) - 0.31 * smooth(1, 1.5, -body.rotation.x);
    rest.x += fx * ahead;
    rest.z += fz * ahead;
    // With one's nose at the wire there is no room for it in front: it hangs where it can really get to, or it would never be down.
    if (body.position.x > WALL) rest.x = Math.max(rest.x, WALL + 0.16);
    const down = this.wantAway || this.errand;
    if (!this.shown) {
      if (down) return;
      this.shown = true;
      this.fingers.set(POSES[this.pose]);
      this.bending.fill(0);
      this.at.copy(rest);
      this.eyes.copy(body.position);
      this.vel.set(0, 0, 0);
      this.spin = 0;
      if (this.upright) this.turn.copy(this.goal.turn);
      else handTurn(b.set(fx, 0.25, fz), UP, this.turn);
      this.through = false;
    }
    this.was.copy(this.at);
    // An arm that hangs down goes where its body goes, or it would fly through the room after somebody who hurries off. One that holds
    // something up does so too when that goes faster than one walks; at a walk it sways along.
    b.subVectors(body.position, this.eyes);
    // (Just out of the door behind somebody who is already on the way, it is drawn along, not torn along.)
    const goes = down ? 1 : this.carried ? smooth(1.3, 1.9, b.length() / Math.max(dt, 1e-3)) : 0;
    this.along = this.through ? 0 : this.along + (goes - this.along) * (1 - Math.exp(-dt * 12));
    if (this.along) this.at.addScaledVector(b, this.along);
    this.eyes.copy(body.position);
    if (dt > 0) this.keep(dt);
    const inside = this.at.x < WHERE_X && this.through,
      goal = down ? rest : this.goal.at;
    let turn = this.goal.turn;
    // It leaves the cage lying as it was at work: turned round in there, what it holds would sweep through everything beside it.
    if (this.inCage && !down) this.laid.copy(turn);
    else if (inside) turn = this.laid;
    else if (down && !this.upright) turn = handTurn(b.set(fx, 0.25, fz), UP, q);
    // The way in and out: line up in front of the opening, go through, then on to where it is needed.
    const lead = this.lead.copy(goal),
      via = this.via;
    let k = this.haste,
      straight = 0,
      top = this.top;
    // What is as long as the door is wide goes through it head first, and is only turned round behind it. (Its fist is then beside the wrist.)
    const { long } = this.goal,
      way = turnAside(STRAIGHT.set(-1, 0, 0), long ? -this.goal.aside : 0);
    if (this.inCage && !down) {
      if (!this.through) {
        via.copy(this.goal.via);
        // There where its fingertips pass, too. (One that is nearer already lines up from where it is, unless they would catch on the edge.)
        lead.set(WALL + 0.165, via.y, via.z + PALM.z * way.z);
        lead.x = Math.min(WHERE_X + 0.02, Math.max(this.passes(lead, long) > 0.008 ? 9 : this.at.x, WALL + 0.15));
        straight = 1;
        top = Math.max(top, 1.5);
        // (Not before the fingers point straight at the opening, or they would catch on its edge.)
        if (
          this.at.distanceTo(lead) < 0.05 &&
          Math.hypot(this.at.y - lead.y, this.at.z - lead.z) < 0.015 &&
          this.passes(this.at, long, false) < 0.004 &&
          b.set(0, 0, -1).applyQuaternion(this.turn).dot(way) > 0.985
        )
          this.through = true;
        k = Math.max(k, 9);
      } else via.lerp(this.goal.via, 1 - Math.exp(-dt * 7));
      if (this.through) {
        // Straight through first, and only behind the wire to where it is needed.
        straight = smooth(WALL - 0.03, WALL + 0.12, this.at.x);
        const on = straight * smooth(0, 0.08, this.at.x - goal.x);
        lead.y += (via.y - lead.y) * on;
        lead.z += (via.z + PALM.z * way.z - lead.z) * on;
        // (Then turned to where it goes.)
        straight *= smooth(0.02, 0.12, this.at.distanceTo(goal));
      }
      // (With somebody lying on it, it is gently lined up and led in.)
      if (this.around) {
        k = Math.min(k, 10);
        top = Math.min(top, 0.8);
      }
    } else if (inside) {
      // (High enough for closed fingers, which hang down below the wrist.)
      via.y = Math.max(via.y, CAGE.door.y0 + FIST);
      if (!this.grip && !this.goal.level) {
        // (And with room for its thumb, however it lies.)
        const { y, z } = b.set(0, 1, 0).applyQuaternion(this.laid),
          t = THUMB.y * z - THUMB.x * this.side * y,
          { z0, z1 } = CAGE.door;
        via.z += (clamp(via.z, z0 + 0.014 - Math.min(0, t), z1 - 0.014 - Math.max(0, t)) - via.z) * (1 - Math.exp(-dt * 8));
      }
      // (Near the door it waits where it is until it is level with the opening, or the sill would lift it with a jerk.)
      // One that was held level may be right behind the wire far beside it: that one lines up first.
      const wide = this.goal.level ? 0.07 : 0.13,
        line = this.at.x > WALL - 0.01 ? 1 : smooth(wide, 0.23 * wide, Math.hypot(this.at.y - via.y, this.at.z - via.z)),
        from = Math.max(WALL - 0.15, Math.min(WALL, this.at.x));
      lead.set(from + (WHERE_X + 0.06 - from) * line, via.y, via.z);
      straight = smooth(WALL - 0.1, WALL + 0.06, this.at.x);
      k = Math.max(k, 8);
      // (And drawn out no faster than it gets straight, or it would catch on the sill.)
      top = Math.min(top, 0.5 + smooth(0.6, 0.95, b.set(0, 0, -1).applyQuaternion(this.turn).dot(way)));
      if (this.at.x > WHERE_X - 0.004) this.through = false;
    } else {
      this.through = false;
      this.goal.long = this.goal.level = false;
    }
    // (On the way in, and down again: round the open door, never through it.)
    if (!this.through && (this.inCage || down)) pastLeaf(this.at, lead, space.leaf);
    // (Nobody waits for long while something is put away.)
    if (this.errand && !this.through) {
      k = Math.max(k, 13);
      top = Math.max(top, 2.4);
    }
    // Over the walls of an open nest box, down into it, and straight up again before it leaves.
    const { over } = this.goal;
    if (over && this.through && this.at.x < WALL - 0.2) {
      const stays = this.inCage && !down,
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
      handTurn(way, a.set(0, 1, 0).applyQuaternion(turn), Q2);
      turn = QT.copy(turn).slerp(Q2, straight);
    }
    // With a speed the rats can live with.
    glide(this.at, this.vel, lead, k, top, dt);
    // A wrist, too, begins to turn as gently as it ends, and turns no faster than a wrist does.
    const left = this.turn.angleTo(turn),
      w = 2 * Math.min(12, k * 1.1),
      x = Math.min(left, (2 * TWIST) / w),
      y = (w * x - this.spin) * dt,
      e = Math.exp(-w * dt);
    this.spin = (this.spin + w * y) * e;
    this.turn.rotateTowards(turn, x - (x + y) * e);
    if (this.through) {
      space.confine(this.at, via, this.goal.level);
      const w = 1 - Math.exp(-dt * 8);
      this.frame += (inset(this.goal.level) - this.frame) * w;
      this.passes(this.at, long);
      this.point(THUMB, c);
      if (down && !this.grip && !this.goal.level) {
        this.thumb += (0.014 - this.thumb) * w;
        this.at.sub(c);
        lineUp(c, b.copy(c), this.thumb, this.thumb);
        this.at.add(c);
      } else this.thumb = Math.min(0.014, inOpening(c));
      this.stand(space.floor, down);
    } else
      for (const [p, near] of ((down && this.grip) || this.pose) === 'pinch' ? HELD_UP : OUTSIDE) {
        this.point(p, c);
        // (Going down in the narrow alcove it hangs where the wall is, and has to get there.)
        if (down && c.x < CAGE.x0) continue;
        const n = wayOut(c, near, space.top, a, b.subVectors(this.at, this.was));
        if (!n.lengthSq()) continue;
        this.at.add(n);
        this.vel.addScaledVector(n, -Math.min(0, this.vel.dot(n)) / n.lengthSq());
      }
    if (down && this.at.distanceTo(rest) < (this.errand ? 0.12 : 0.05)) {
      this.shown = false;
      this.arm.root.visible = false;
      return;
    }
    const F = this.fingers;
    let P = POSES[(down && this.grip) || (this.errand ? 'relaxed' : this.pose)];
    if (this.around && !down) {
      close(this.at, this.turn, this.side, P, POSES[this.shut], this.around, this.open, this.met);
      P = this.met;
    }
    // Critically damped as well: no finger starts with a jerk.
    for (let i = 0, j = 0; i < LAG.length; i++) {
      const w = 1.7 * this.nimble * LAG[i]!,
        s = Math.exp(-dt * w);
      for (let m = 0; m < 3; m++, j++) {
        const x = F[j]! - P[j]!,
          y = (this.bending[j]! + w * x) * dt;
        this.bending[j] = (this.bending[j]! - w * y) * s;
        F[j] = P[j]! + (x + y) * s;
      }
    }
    this.arm.bend(F);
    const door = this.through ? via : null;
    elbowAt(this.at, door, this.shoulder, this.elbow);
    // An arm that hangs at one's side has its elbow behind and below the hand, not up before the eyes.
    this.elbow.lerp(b.set(-fx * 0.16, -0.2, -fz * 0.16).add(this.at), smooth(0.42, 0.12, this.at.distanceTo(rest)));
    if (door) {
      if (body.position.x > WALL) beforeLeaf(this.elbow, space.leaf, this.wide);
      inSleeve(this.at, this.elbow, space.leaf);
    } else {
      roundCorner(this.at, this.elbow, space.top, space.leaf);
      if (this.elbow.z > CAGE.z0 - 0.3 && this.elbow.z < CAGE.z1 + 0.3 && this.elbow.y < space.top) this.elbow.x = Math.max(before, this.elbow.x);
    }
    this.arm.place(this.at, this.turn, this.elbow, shoulderAt(this.elbow, door, this.shoulder, b, space.leaf));
    this.arm.root.visible = true;
  }
}
const low = new Vector3(),
  STRAIGHT = new Vector3(),
  Q2 = new Quaternion(),
  QT = new Quaternion();
