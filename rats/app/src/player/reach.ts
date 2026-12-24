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
/** How steeply the fingers point down into an open box. */
const OVER_WALLS = 1.4;
/** Sleeve and hand radii, and how far fingertips reach beyond the wrist. */
const SLEEVE = 0.041,
  HAND = 0.022,
  FINGER = 0.014,
  TIPS = 0.175;
/** Knuckles of the right hand, and the fingertips: laid flat, and folded down round something small, when they hang lower than what they hold. */
const KNUCKLES = new Vector3(-0.015, 0.004, -0.088),
  FLAT = new Vector3(-0.03, -0.018, -0.155),
  FOLDED = new Vector3(-0.018, -0.058, -0.094);
/** How deep a hand may press into things: not at all; where it lies on a back beside them, a little; with a rat on it, for that has to come out. */
export const FREE = 0,
  LYING = 0.012,
  LADEN = Infinity;
export const doorZ = (DOOR.z0 + DOOR.z1) / 2,
  doorY = (DOOR.y0 + DOOR.y1) / 2;

export interface Grip {
  /** wrist */ at: Vector3;
  turn: Quaternion;
  /** where the arm passes the door */ via: Vector3;
  /** 1 = the point asked for, less = as near as the arm gets */ share: number;
  /** top of the walls to go over on the way there and back, 0 = none */ over: number;
  /** where the way in was last searched for, and how many frames ago */ asked: Vector3;
  age: number;
}
export const grip = (): Grip => ({
  at: new Vector3(),
  turn: new Quaternion(),
  via: new Vector3(WALL, doorY, doorZ),
  share: 1,
  over: 0,
  asked: new Vector3(),
  age: 99,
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

export class CageSpace {
  /** Solid things in the cage as they stand now. */
  boxes: Box[] = [];
  placed: Placed[] = [];
  private seen = -1;
  private readonly rules = new Layout({} as Grounds);
  floor = CAGE.y + CAGE.bed;
  top = CAGE.y + CAGE.storey;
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
  ): boolean {
    // Into a nest box whose lid is up one reaches from above, over its walls.
    const nest = this.openNest(target);
    out.over = nest ? nest.y + D.nest.h : 0;
    if (nest) {
      skip = nest.item.id;
      slope = Math.max(slope, OVER_WALLS);
    }
    // The search is only made anew now and then; in between the same way in serves for a target that glides along.
    if (out.age++ < 7 && out.asked.distanceToSquared(target) < 4e-4) {
      v.set(WALL - 0.13, clamp(out.via.y, this.floor + 0.05, 1.05), out.via.z).lerp(target, out.share);
      this.pose(v, out.via.y, out.via.z, local, back, slope, side, out.at, out.turn);
      return out.share === 1;
    }
    out.age = 0;
    out.asked.copy(target);
    let best = -9,
      bestShare = 0;
    const old = out.via.y,
      oldZ = out.via.z;
    for (let s = 0; s < (give === LADEN ? 1 : 6) && best < 0; s++) {
      const share = 1 - s * 0.13;
      for (let i = 0; i < 5; i++)
        for (let j = -2; j <= 2; j++) {
          const y = 0.936 + i * 0.027,
            z = doorZ + j * 0.034;
          v.set(WALL - 0.13, clamp(y, this.floor + 0.05, 1.05), z).lerp(target, share);
          this.pose(v, y, z, local, back, slope, side, w, q);
          hand(KNUCKLES, side, f);
          hand(folded ? FOLDED : FLAT, side, tips);
          const c =
              give +
              Math.min(
                this.clear(w, e.set(WALL + 0.02, y, z), SLEEVE, skip),
                this.clear(w, f, HAND, skip) + 0.004,
                this.clear(f, tips, FINGER, skip) + 0.004,
                this.funnel(w, y, z),
                nest ? this.overWall(nest, w, e) : 1,
              ),
            score = Math.min(c, 0.012) - Math.abs(y - old) * 0.05 - Math.abs(z - oldZ) * 0.05 + (doorZ - z) * side * 0.3 - y * 0.12;
          if (c > 0 ? score + 1 > best : score > best) {
            best = c > 0 ? score + 1 : score;
            bestShare = share;
            out.at.copy(w);
            out.turn.copy(q);
            out.via.set(WALL, y, z);
          }
        }
      if (best > 0) break;
    }
    out.share = best > 0 ? bestShare : Math.min(bestShare, 0.99);
    return out.share === 1;
  }
  /** How far a sleeve from a wrist over an open nest box to the door stays above the wall that it crosses. */
  private overWall(o: Placed, a: Vector3, b: Vector3): number {
    const top = o.y + D.nest.h + SLEEVE;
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
    at: Vector3,
    turn: Quaternion,
  ): void {
    f.set(Math.min(target.x - WALL - 0.05, -0.16), 0, target.z - z);
    const d = f.length() || 1;
    f.multiplyScalar(1 / d);
    f.y = clamp((target.y - y) / d, -1.1, 0.5) * 0.45 - slope;
    handTurn(f, back, turn);
    at.copy(local);
    at.x *= side;
    at.applyQuaternion(turn).negate().add(target);
  }
  /** How far a wrist is from leaving the space from which the arm still fits through the door. */
  private funnel(at: Vector3, y: number, z: number): number {
    const d = WALL - at.x;
    return Math.min(this.half(d) - Math.abs(at.z - z), 0.05 + Math.max(0, d) * 1.5 - Math.abs(at.y - y));
  }
  private half(d: number): number {
    return d < 0 ? 0.045 : 0.045 + d * 0.3 + Math.max(0, d - 0.12) * 1.9;
  }

  /** Hard limit, applied to where a hand really is: whatever the springs do, neither hand nor sleeve crosses the wire. */
  confine(at: Vector3, via: Vector3): void {
    const d = WALL - at.x;
    if (d < -TIPS - 0.03) return;
    const hz = this.half(d),
      hy = 0.045 + Math.max(0, d) * 1.5;
    at.z = clamp(at.z, via.z - hz, via.z + hz);
    at.y = clamp(at.y, via.y - hy, via.y + hy);
    at.x = Math.max(at.x, CAGE.x0 + 0.04);
    if (d > 0.02) {
      at.z = clamp(at.z, CAGE.z0 + 0.04, CAGE.z1 - 0.04);
      at.y = clamp(at.y, this.floor + 0.012, this.top - 0.05);
    }
  }
}
const q = new Quaternion(),
  e = new Vector3(),
  tips = new Vector3();
/** A point of the right or the left hand as it lies in the search: wrist at `w`, turned by `q`. */
const hand = (local: Vector3, side: number, out: Vector3): Vector3 => ((out.copy(local).x *= side), out.applyQuaternion(q).add(w));

/** How far to move a point that is nearer than `near` to the cage or its table, or in it, by the shortest way out: over the front, an end or the top. */
export function wayOut(p: Vector3, near: number, top: number, out: Vector3): Vector3 {
  out.set(0, 0, 0);
  const front = WALL + near - p.x,
    up = top + near - p.y,
    left = p.z - CAGE.z0 + near,
    right = CAGE.z1 + near - p.z,
    least = Math.min(front, up, left, right);
  if (least <= 0) return out;
  if (least === front) out.x = front;
  else if (least === up) out.y = up;
  else out.z = least === left ? -left : right;
  return out;
}

/** Moves `b` so that the straight piece from `a` to `b` passes the door `inset` clear of its frame; `both` moves the piece as a whole. */
export function thread(a: Vector3, b: Vector3, inset: number, both: boolean): void {
  const da = a.x - WALL,
    db = b.x - WALL;
  if (da * db >= 0) return;
  const k = da / (da - db),
    y = a.y + (b.y - a.y) * k,
    z = a.z + (b.z - a.z) * k;
  const dy = clamp(y, DOOR.y0 + inset, DOOR.y1 - inset) - y,
    dz = clamp(z, DOOR.z0 + inset, DOOR.z1 - inset) - z;
  if (!dy && !dz) return;
  if (both) {
    a.y += dy;
    a.z += dz;
    b.y += dy;
    b.z += dz;
  } else {
    const f = 1 / Math.max(0.15, k);
    b.y += dy * f;
    b.z += dz * f;
  }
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
/** Where the upper arm heads from there: out through the door first, then to the shoulder. */
export function shoulderAt(elbow: Vector3, via: Vector3 | null, shoulder: Vector3, out: Vector3): Vector3 {
  if (!via) return out.copy(shoulder);
  const k = smooth(WALL + 0.05, WALL - 0.02, elbow.x);
  if (!k) return out.copy(shoulder);
  const d = elbow.distanceTo(shoulder);
  w.set(via.x + 0.05, via.y, via.z)
    .sub(elbow)
    .normalize()
    .multiplyScalar(d)
    .add(elbow);
  return out.copy(shoulder).lerp(w, k);
}
