/**
 * Getting a hand into the cage: only ever through the open door, around cups, perches and furniture, and never through the wire.
 * All points are world space. The door wall is the plane x = CAGE.x1; inside is toward -X.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { GameState } from '../core/types';
import { CAGE, D, cageFloor, cageTop } from '../world/kinds';
import { cageParts, Layout, type Grounds, type Placed } from '../world/layout';
import { dist3, type Box } from '../world/shapes';
import { FOREARM } from './hand/model';
import { clamp, smooth } from './rig';

export const WALL = CAGE.x1,
  DOOR = CAGE.door;
/** How far a wrist stays clear of the door frame. */
const FRAME = 0.026;
/** How steeply the fingers point down into an open box. */
const OVER_WALLS = 1.4;
/** Sleeve and hand radii, and how far fingertips reach beyond the wrist. */
const SLEEVE = 0.041,
  HAND = 0.022,
  FINGER = 0.014,
  TIPS = 0.175;
/** From the middle of the hand to the frame of the door: lying flat, and on edge. */
const OPEN = 0.04,
  CLOSED = 0.026,
  /** The same to its sill: the fingers of a hand that looks down hang down. */ SILL = 0.05,
  /** So far (m) it may be off that where the search has it: it is then moved over as it passes. */ SLIPS = 0.012;
export const inset = (level: boolean): number => (level ? CLOSED : OPEN);
/** How far a hand that looks so much down (-1..1) keeps from the sill. */
export const sill = (down: number): number => CLOSED + (SILL - CLOSED) * smooth(-0.3, 0.3, down);
/** Knuckles of the right hand, and the fingertips: laid flat, and folded down round something small, when they hang lower than what they hold. */
const KNUCKLES = new Vector3(-0.015, 0.004, -0.088),
  FLAT = new Vector3(-0.03, -0.018, -0.155),
  FOLDED = new Vector3(-0.018, -0.058, -0.094),
  /** End of a thumb that lies loosely beside the hand. */ THUMB = new Vector3(-0.058, -0.03, -0.09);
/** The far end of the fingers, for getting them through the door. */
export const ENDS = new Vector3(-0.02, -0.01, -0.17);
/** How deep a hand may press into things: not at all; where it lies on a back beside them, a little; with a rat on it, for that has to come out. */
export const FREE = 0,
  LYING = 0.012,
  LADEN = Infinity;
/** As far as a hand is turned aside from its arm (rad). */
export const WRISTY = 0.8;
export const doorZ = (DOOR.z0 + DOOR.z1) / 2,
  doorY = (DOOR.y0 + DOOR.y1) / 2;

export interface Grip {
  /** wrist */ at: Vector3;
  turn: Quaternion;
  /** where the arm passes the door */ via: Vector3;
  /** 1 = the point asked for, less = as near as the arm gets */ share: number;
  /** that will do */ there: boolean;
  /** top of the walls to go over on the way there and back, 0 = none */ over: number;
  /** how far the hand is turned aside from the way its arm comes (rad, to the left) */ aside: number;
  /** what holds something small between its fingertips turns only as far as there is room for it: so much of `aside`, and of the way it is rolled over */ turns: number;
  /** held level, for what wants to be taken so; right behind the wire beside the door the elbow then lies in the opening */ level: boolean;
  /** what it holds is as long as the door is wide: that goes through the middle of it, and aslant */ long: boolean;
  /** where the way in was last searched for, and how many frames ago */ asked: Vector3;
  age: number;
  /** which try it was that got there */ found: number;
  /** Only for the point itself is a way wanted, not for some way toward it. */ whole: boolean;
}
export const grip = (whole = false): Grip => ({
  whole,
  at: new Vector3(),
  turn: new Quaternion(),
  via: new Vector3(WALL, doorY, doorZ),
  share: 1,
  there: true,
  over: 0,
  aside: 0,
  turns: 1,
  level: false,
  long: false,
  asked: new Vector3(),
  age: 99,
  found: -9,
});

const X = new Vector3(),
  Y = new Vector3(),
  Z = new Vector3(),
  v = new Vector3(),
  w = new Vector3(),
  f = new Vector3(),
  t = new Vector3(),
  M = new Matrix4();
/** Hand frame from the way the fingers point and which way the back of the hand looks. */
export function handTurn(fingers: Vector3, back: Vector3, out: Quaternion): Quaternion {
  Z.copy(fingers).negate().normalize();
  Y.copy(back).addScaledVector(Z, -back.dot(Z));
  if (Y.lengthSq() < 1e-6) Y.set(0, 1, 0.01).addScaledVector(Z, -Z.y);
  Y.normalize();
  X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}

/** Over the floor of a nest box, whatever the height. */
function within(o: Placed, p: Vector3): boolean {
  const c = Math.cos(o.yaw),
    s = Math.sin(o.yaw),
    x = p.x - o.x,
    z = p.z - o.z;
  return Math.abs(x * c - z * s) < D.nest.x / 2 && Math.abs(x * s + z * c) < D.nest.z / 2;
}

/** What holds something small between its fingertips is turned less, or stops a little short, rather than come at a face with its knuckles: steps short, and how much it `turns`. */
const TURNED = [
    [0, 1],
    [0, 0.7],
    [0, 0.4],
    [1, 1],
    [1, 0.6],
  ] as const,
  STRAIGHT = [0, 0] as const;

export class CageSpace {
  /** Solid things in the cage as they stand now. */
  boxes: Box[] = [];
  placed: Placed[] = [];
  private seen = -1;
  private readonly rules = new Layout({} as Grounds);
  floor = CAGE.y + CAGE.bed;
  top = CAGE.y + CAGE.storey;
  /** How far the door leaf stands open just now. */ leaf = 0;
  sync(version: number, state: GameState): void {
    if (version === this.seen) return;
    this.seen = version;
    const h = state.housing;
    this.placed = this.rules.all(
      state.items.filter(i => i.zone === 'cage').map(i => ({ ...i })),
      h,
    );
    this.boxes = [...cageParts(h), ...this.placed.flatMap(p => p.boxes)];
    this.floor = cageFloor(h);
    this.top = cageTop(h);
  }
  /** Room round a small thing between fingertips, and for the knuckles above it. */
  room(p: Vector3): number {
    let least = 1;
    for (const o of this.boxes) least = Math.min(least, dist3(o, p.x, p.y - 0.012, p.z) - FINGER, dist3(o, p.x, p.y + 0.05, p.z) - HAND);
    return least;
  }
  /** Room round a ball there. */
  spare(p: Vector3, r: number): number {
    let least = 1;
    for (const o of this.boxes) least = Math.min(least, dist3(o, p.x, p.y, p.z) - r);
    return least;
  }
  inside(p: Vector3, m = 0): boolean {
    return p.x > CAGE.x0 + m && p.x < CAGE.x1 - m && p.z > CAGE.z0 + m && p.z < CAGE.z1 - m && p.y > CAGE.y - 0.01 && p.y < this.top;
  }

  /** Free space round a straight piece of arm; the part outside the cage does not count. */
  private clear(a: Vector3, b: Vector3, r: number, skip: string | null): number {
    let least = 1;
    const n = Math.max(2, Math.ceil(a.distanceTo(b) / 0.028));
    for (let i = 0; i <= n; i++) {
      t.lerpVectors(a, b, i / n);
      if (t.x > WALL - 0.005) continue;
      for (const o of this.boxes) {
        if (skip && o.id === skip) continue;
        const d = dist3(o, t.x, t.y, t.z) - r;
        if (d < least) least = d;
      }
    }
    return least;
  }

  /**
   * Bring the point `local` of the hand to `target`, back of the hand turned to `back`. `slope` tips the fingers down. Tries a few ways through the door,
   * then settles for less far when furniture is in the way by more than it may `give`. `folded`: something small is held between the fingertips.
   * `steady`: it goes along with something, by the way in that it has.
   */
  reach(
    target: Vector3,
    local: Vector3,
    back: Vector3,
    slope: number,
    side: number,
    out: Grip,
    skip: string | null = null,
    give = FREE,
    folded = false,
    steady = false,
  ): boolean {
    if (steady) {
      out.age = 0;
      out.asked.copy(target);
    }
    // Into a nest box whose lid is up one reaches from above, over its walls.
    const nest = steady ? null : this.openNest(target);
    out.over = nest ? nest.y + D.nest.h : 0;
    if (nest) {
      skip = nest.item.id;
      slope = Math.max(slope, OVER_WALLS);
    }
    // The search is only made anew now and then; in between the same way in serves for a target that glides along.
    const same = out.asked.distanceToSquared(target) < 4e-4;
    if (out.age++ < 7 && same) {
      v.set(WALL - 0.13, clamp(out.via.y, this.floor + 0.05, 1.05), out.via.z).lerp(target, out.share);
      this.pose(v, out.via.y, out.via.z, local, back, slope, side, out, out.at, out.turn);
      return out.there;
    }
    out.age = 0;
    out.asked.copy(target);
    let best = -9,
      bestShare = 0;
    const old = out.via.y,
      oldZ = out.via.z,
      // (After that straight as the arm comes, all of the way or as much of it as can be.)
      straight = folded && out.aside ? TURNED.length : 0;
    let turns = (out.turns = 1);
    // (For the same place it begins at the try before the one that did last time: all of them together take longer than a frame may.)
    for (let s = straight && same ? Math.max(-straight, out.found - 1) : -straight; s < (give === LADEN || out.whole ? 1 : 6) && best < 0; s++) {
      out.found = s;
      const [short, some] = TURNED[s + straight] ?? STRAIGHT,
        share = 1 - (s < 0 ? short : s) * 0.13;
      if (straight) out.turns = some;
      for (let i = 0; i < 5; i++)
        for (let j = out.long ? 0 : -2; j <= (out.long ? 0 : 2); j++) {
          // Low over the sill only for what cannot be got at from higher up.
          const y = 0.936 + i * 0.027,
            z = doorZ + j * 0.034;
          v.set(WALL - 0.13, clamp(y, this.floor + 0.05, 1.05), z).lerp(target, share);
          this.pose(v, y, z, local, back, slope, side, out, w, q);
          hand(KNUCKLES, side, f);
          hand(folded ? FOLDED : FLAT, side, tips);
          hand(THUMB, side, thumb);
          const free = Math.min(
              this.clear(w, e.set(WALL + 0.02, y, z), SLEEVE, skip),
              this.clear(w, f, HAND, skip) + 0.004,
              this.clear(f, tips, FINGER, skip) + 0.004,
              folded || out.level ? 1 : this.clear(f, thumb, FINGER, skip) + 0.004,
              nest ? this.overWall(nest, w, e) : 1,
            ),
            // (By a finger's breadth it may be moved over as it goes through the door.)
            door = Math.min(this.funnel(w, y, z, out.level), SLIPS - lineUp(w, hand(ENDS, side, ends), inset(out.level), sill(Y.y), false)),
            // Things may give way to it, but not the door frame: a hand under a rat beside the door comes in by the side from which it gets there.
            c = Math.min(give + free, door),
            // (With something in it, it goes through what is in the way only when there is no other.)
            score =
              Math.min(free, door, 0.012) -
              Math.abs(y - old) * 0.05 -
              Math.abs(z - oldZ) * 0.05 +
              (doorZ - z) * side * 0.3 -
              y * 0.12 -
              (i ? 0 : 0.03);
          if (c > 0 ? score + 1 > best : score > best) {
            best = c > 0 ? score + 1 : score;
            bestShare = share;
            out.at.copy(w);
            out.turn.copy(q);
            out.via.set(WALL, y, z);
            turns = out.turns;
          }
        }
      if (best > 0) break;
    }
    out.turns = turns;
    out.share = best > 0 || give === LADEN ? bestShare : Math.min(bestShare, 0.99);
    return (out.there = out.share === 1 || (best > 0 && turns > 0 && straight > 0 && out.share > 0.8));
  }
  /** How far a sleeve from a wrist over an open nest box to the door stays above the wall that it crosses. */
  private overWall(o: Placed, a: Vector3, b: Vector3): number {
    // (That is where the cuff is, right behind the hand.)
    const top = o.y + D.nest.h + SLEEVE - 0.01;
    for (let k = 0; k < 12; k++) {
      t.lerpVectors(a, b, k / 12);
      if (!within(o, t)) return t.y - top;
    }
    return 0;
  }
  /** The nest box with its lid up that a point is in, or null. */
  openNest(p: Vector3): Placed | null {
    for (const o of this.placed) {
      if (o.kind !== 'nestBox' || !o.item.lid || p.y > o.y + D.nest.h) continue;
      if (within(o, p)) return o;
    }
    return null;
  }
  private pose(
    target: Vector3,
    y: number,
    z: number,
    local: Vector3,
    back: Vector3,
    slope: number,
    side: number,
    { aside, turns, level }: Grip,
    at: Vector3,
    turn: Quaternion,
  ): void {
    const d = straightIn(target, z, f);
    turnAside(f, aside * turns);
    if (turns < 1) back = rolled.set(back.x * turns, back.y, back.z * turns);
    if (!level) f.y = clamp((target.y - y) / d, -1.1, 0.5) * 0.45 - slope;
    this.wrist(target, local, back, side, at, turn);
    if (!level) return;
    // Over the sill of the door the wrist has to come up a little, while the fingers stay where they are.
    const low = DOOR.y0 + Math.max(limits(at, true).z, sill(Y.y) - Math.max(0, WALL - at.x)) + 0.002 - at.y;
    if (low <= 0) return;
    f.y = -Math.min(low / Math.max(0.05, Math.hypot(local.x, local.z) - Math.max(0, at.x - WALL)), 0.45);
    this.wrist(target, local, back, side, at, turn);
  }
  /** Where it is, and how the hand is turned, when that lies there with the fingers along `f`. */
  private wrist(target: Vector3, local: Vector3, back: Vector3, side: number, at: Vector3, turn: Quaternion): void {
    handTurn(f, back, turn);
    at.copy(local);
    at.x *= side;
    at.applyQuaternion(turn).negate().add(target);
  }
  /** How far a wrist is from leaving the space from which the arm still fits through the door. */
  private funnel(at: Vector3, y: number, z: number, level: boolean): number {
    const { x: hz, y: hy, z: m } = limits(at, level);
    return Math.min(hz - Math.abs(at.z - z), hy - Math.abs(at.y - y), Math.min(at.z - DOOR.z0, DOOR.z1 - at.z, at.y - DOOR.y0, DOOR.y1 - at.y) - m);
  }

  /** Hard limit, applied to where a hand really is: whatever the springs do, neither hand nor sleeve crosses the wire. */
  confine(at: Vector3, via: Vector3, level: boolean): void {
    const d = WALL - at.x;
    if (d < -TIPS - 0.03) return;
    const { x: hz, y: hy, z: m } = limits(at, level);
    at.z = clamp(clamp(at.z, via.z - hz, via.z + hz), DOOR.z0 + m, DOOR.z1 - m);
    at.y = clamp(clamp(at.y, via.y - hy, via.y + hy), DOOR.y0 + m, DOOR.y1 - m);
    at.x = Math.max(at.x, CAGE.x0 + 0.04);
    if (d > 0.02) {
      at.z = clamp(at.z, CAGE.z0 + 0.04, CAGE.z1 - 0.04);
      at.y = clamp(at.y, this.floor + 0.012, this.top - 0.05);
    }
  }
}
const lim = new Vector3(),
  rolled = new Vector3();
/**
 * How far a wrist there may be beside (x) and over or under (y) its way in, and how far it keeps clear of the door frame (z): already on its way to that,
 * or it would be pushed aside in the moment in which it passes. One that is held `level` gets round the edge of the door sooner.
 */
function limits(at: Vector3, level: boolean): Vector3 {
  const d = Math.max(0, WALL - at.x);
  return level
    ? lim.set(0.045 + Math.max(0, d - 0.045) * 3.2, 0.045 + d * 1.5, FRAME - d * 2.5)
    : lim.set(0.045 + d * 0.3 + Math.max(0, d - 0.12) * 1.9, 0.045 + d * 1.5, FRAME - d * 1.5);
}
const q = new Quaternion(),
  ends = new Vector3(),
  e = new Vector3(),
  tips = new Vector3(),
  thumb = new Vector3();
/** Level direction in which fingers point that come through the door at `z` and want to be at `target`; returns how far that is. */
export function straightIn(target: Vector3, z: number, out: Vector3): number {
  out.set(Math.min(target.x - WALL - 0.05, -0.16), 0, target.z - z);
  const d = out.length();
  out.multiplyScalar(1 / d);
  return d;
}
/** A point of the right or the left hand as it lies in the search: wrist at `w`, turned by `q`. */
const hand = (local: Vector3, side: number, out: Vector3): Vector3 => ((out.copy(local).x *= side), out.applyQuaternion(q).add(w));

/** Turns a level direction by so much, to the left when it is more than 0. */
export function turnAside(v: Vector3, by: number): Vector3 {
  const s = Math.sin(by),
    c = Math.cos(by);
  return v.set(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
}
const STILL = new Vector3();
/** The face of the wall behind the cage, and how far that goes on past the ends of the cage. */
const BEHIND = -2.87,
  CORNER = 0.17;
/** A side one was already behind before moving `by` is a longer way than any other. */
const past = (d: number, by: number): number => (d + by > 1e-4 ? d + 9 : d);
/**
 * How far to move a point that is nearer than `near` to the cage or its table, or in it: over the front, an end or the top, by the shortest way out.
 * One that has `moved` in this frame goes back over the side it came from, or what slides along the front in a hurry would pop up over it.
 */
export function wayOut(p: Vector3, near: number, top: number, out: Vector3, moved = STILL): Vector3 {
  out.set(0, 0, 0);
  // Round the corner of the wall one goes in a curve, not in one step.
  const wide = near + Math.max(0, Math.min(CORNER, BEHIND + CORNER - p.x)),
    front = WALL + near - p.x,
    up = top + near - p.y,
    left = p.z - CAGE.z0 + wide,
    right = CAGE.z1 + wide - p.z,
    // (Over the cage there is still the wall behind it.)
    fore = up > 0 ? front : BEHIND + near - p.x;
  if (Math.min(fore, left, right) <= 0) return out;
  const f = past(fore, moved.x),
    u = up > 0 ? past(up, moved.y) : 99,
    l = past(left, -moved.z),
    r = past(right, moved.z),
    least = Math.min(f, u, l, r);
  if (least === f) out.x = fore;
  // (Over the wall there is no way.)
  else if (least === u && p.x > BEHIND) out.y = up;
  else out.z = least === l ? -left : right;
  return out;
}

/** The middle of a sleeve keeps this far from the frame of the door, and from the wire. */
const ROOM = 0.056;
/** By how much the place between `a` and `b` that is in the doorway, `k` of the way, misses it when it is to be `inset` clear of the frame, `below` over its sill (in `t`). */
function misses(a: Vector3, b: Vector3, k: number, inset: number, below = inset): boolean {
  t.lerpVectors(a, b, k);
  t.set(0, clamp(t.y, DOOR.y0 + below, DOOR.y1 - inset) - t.y, clamp(t.z, DOOR.z0 + inset, DOOR.z1 - inset) - t.z);
  return t.y !== 0 || t.z !== 0;
}
/** How far a place lies within the opening of the door, seen from before it; less than 0 beside it. */
export const inOpening = (o: Vector3): number => Math.min(o.z - DOOR.z0, DOOR.z1 - o.z, o.y - DOOR.y0, DOOR.y1 - o.y);
/** Moves `b` so that the straight piece from `a` to `b` passes the door. Behind it `b` gets no farther aside than it is deep in, so that nothing jumps when it comes out. */
export function thread(a: Vector3, b: Vector3, inset: number): void {
  const da = a.x - WALL,
    db = b.x - WALL;
  if (da * db >= 0) {
    if (db < 0) {
      b.y = clamp(b.y, DOOR.y0 + inset + db, DOOR.y1 - inset - db);
      b.z = clamp(b.z, DOOR.z0 + inset + db, DOOR.z1 - inset - db);
    }
    return;
  }
  const k = da / (da - db);
  if (misses(a, b, k, inset)) b.addScaledVector(t, 1 / Math.max(0.15, k));
}
/**
 * Moves a hand, from `a` to `b`, as a whole so that it passes the door. Whichever end comes to it first lines up on its last centimetres before that, on
 * either side. It keeps `below` from the sill, and `inset` from the rest. Gives back how far that is; it is only measured when it is not to `move`.
 */
export function lineUp(a: Vector3, b: Vector3, inset: number, below: number, move = true): number {
  const da = a.x - WALL,
    db = b.x - WALL,
    off = Math.max(Math.min(da, db), -Math.max(da, db));
  if (off > 0.05) return 0;
  const k = off < 0 ? da / (da - db) : Math.abs(da) < Math.abs(db) ? 0 : 1;
  if (!misses(a, b, k, inset, below)) return 0;
  t.multiplyScalar(Math.min(1, 1 - off / 0.05));
  if (move) {
    a.add(t);
    b.add(t);
  }
  return t.length();
}
/** The elbow, given the wrist: inside the cage the forearm points back at the door, outside it hangs toward the shoulder. */
export function elbowAt(wrist: Vector3, via: Vector3 | null, shoulder: Vector3, out: Vector3): Vector3 {
  f.subVectors(shoulder, wrist);
  f.y -= 0.1;
  f.normalize();
  if (via) {
    const k = smooth(WALL + 0.16, WALL - 0.03, wrist.x);
    if (k > 0) {
      w.set(via.x + 0.06, via.y, via.z)
        .sub(wrist)
        .normalize();
      f.lerp(w, k).normalize();
    }
  }
  return out.copy(wrist).addScaledVector(f, FOREARM);
}
/** Moves the elbow so that the forearm, which keeps its length, passes the door, and goes round it where it stands open by `leaf`. */
export function inSleeve(wrist: Vector3, elbow: Vector3, leaf = 0): void {
  for (let i = 0; i < 2; i++) {
    thread(wrist, elbow, ROOM);
    roundLeaf(wrist, elbow, leaf);
    elbow.sub(wrist).setLength(FOREARM).add(wrist);
  }
}
/** Moves `b`, before the cage, so that the straight piece to it from `a`, at an end of the cage, goes round the corner between. */
function round(a: Vector3, b: Vector3): void {
  const way = a.z > CAGE.z1 ? 1 : a.z < CAGE.z0 ? -1 : 0;
  if (!way || a.x > WALL || b.x < WALL) return;
  const k = (WALL - a.x) / (b.x - a.x),
    out = way * (a.z + (b.z - a.z) * k) - (way > 0 ? CAGE.z1 : -CAGE.z0);
  // (Gently, as the hand comes round.)
  b.z += (way * Math.max(0, ROOM - out) * smooth(WALL, WALL - 0.08, a.x)) / Math.max(0.15, k);
}
/** Moves the elbow of an arm outside the cage so that the sleeve goes round it, and round its door that stands open by `leaf`. */
export function roundCorner(wrist: Vector3, elbow: Vector3, top: number, leaf = 0): void {
  for (let i = 0; i < 2; i++) {
    elbow.add(wayOut(elbow, ROOM, top, t));
    round(wrist, elbow);
    roundLeaf(wrist, elbow, leaf);
    elbow.sub(wrist).setLength(FOREARM).add(wrist);
  }
}
/** Where the upper arm heads from there: to the shoulder, but out through the door or round the corner, and round the open door. */
export function shoulderAt(elbow: Vector3, via: Vector3 | null, shoulder: Vector3, out: Vector3, leaf = 0): Vector3 {
  out.copy(shoulder);
  if (via) thread(elbow, out, ROOM);
  else round(elbow, out);
  roundLeaf(elbow, out, leaf);
  return out;
}

/** Out of the open door leaf's plane by this much, on the side of its hinge (above 0) or on that of the doorway; leaves how far along the leaf in `t.x` and the way it faces in `n`. */
const n = new Vector3();
function beyond(p: Vector3, angle: number): number {
  n.set(Math.cos(angle), 0, Math.sin(angle));
  const x = p.x - DOOR.hingeX,
    z = p.z - DOOR.hingeZ;
  t.x = n.z * x - n.x * z;
  return n.x * x + n.z * z;
}
const LEAF = DOOR.z1 - DOOR.z0;
/** 1 = as high as the leaf, 0 = over it or under it. */
const asHigh = (y: number): number => smooth(-ROOM, 0, Math.min(y - DOOR.y0, DOOR.y1 - y));
/** Moves `b`, before the cage, so that the straight piece to it from `a`, on the other side of the leaf that stands open by `angle`, goes round its free edge. */
function roundLeaf(a: Vector3, b: Vector3, angle: number): void {
  if (angle < 1 || a.x < WALL) return;
  const da = beyond(a, angle),
    from = t.x,
    way = da < 0 ? 1 : -1,
    db = beyond(b, angle) * way,
    // (Gently, as it comes round.)
    k = db > 0 ? Math.abs(da) / (Math.abs(da) + db) : 1,
    short = LEAF + ROOM - from - (t.x - from) * k;
  if (short > 0 && from > 0) {
    const by = (short * smooth(-0.08, 0, db) * smooth(1, 1.6, angle) * asHigh(a.y + (b.y - a.y) * k)) / Math.max(0.15, k);
    b.x += n.z * by;
    b.z -= n.x * by;
  }
}
/** Leads a hand at `p` to `to` round the free edge of the leaf that stands open by `angle`: far enough before the cage until it is past it. */
export function pastLeaf(p: Vector3, to: Vector3, angle: number): void {
  const way = beyond(to, angle) < 0 ? 1 : -1,
    share = smooth(-0.1, -0.05, beyond(p, angle) * way) * smooth(1, 1.6, angle) * asHigh(p.y);
  to.x += Math.max(0, DOOR.hingeX + Math.sin(angle) * LEAF + TIPS + 0.03 - to.x) * share;
}
/**
 * What a hand holds ready keeps this far from the door leaf that stands open by `angle`, on that side of it where the eyes are; when its `arm` comes from
 * the other side, nearer to them than the free edge of it.
 */
const CLEAR = 0.12;
export function offLeaf(p: Vector3, angle: number, eye: Vector3, arm: Vector3): void {
  const side = beyond(eye, angle) < 0 ? -1 : 1,
    here = t.x,
    round = smooth(0.1, 0, beyond(arm, angle) * side) * smooth(0.1, 0.5, angle) * asHigh(p.y);
  beyond(p, angle);
  const edge = LEAF + ROOM;
  if (round > 0 && t.x < edge && here > edge) p.lerp(eye, ((edge - t.x) / (here - t.x)) * round);
  const out = beyond(p, angle),
    near = Math.min(t.x, LEAF - t.x, p.y - DOOR.y0, DOOR.y1 - p.y) + CLEAR;
  p.addScaledVector(n, Math.max(0, CLEAR - side * out) * smooth(0, CLEAR, near) * smooth(0.1, 0.5, angle) * side);
}
/** An arm that goes in through the doorway does so from before the open leaf, never from behind it. */
export function beforeLeaf(p: Vector3, angle: number, share: number): void {
  p.addScaledVector(n, -Math.max(0, beyond(p, angle) + 0.08) * smooth(0.3, 1, angle) * share);
}
