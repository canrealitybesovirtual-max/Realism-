/** Where a hand takes hold of each thing in the cage, and how. */
import { Vector3 } from 'three';
import type { ItemKind } from '../../core/types';
import { hammockCloth } from '../../world/surfaces';
import { D } from '../../world/kinds';
import type { Placed } from '../../world/layout';
import { straightIn } from '../reach';
import { clamp, wrap } from '../rig';
import type { Side } from './model';
import type { PoseId } from './poses';

export interface Hold {
  pose: PoseId;
  /** The fingers before they close and when they have let go. */ loose: PoseId;
  /** The point of the hand (right one, hand space) that comes to lie at `on`. */ hand: Vector3;
  /** That point of the thing, in its own axes. */ on: Vector3;
  /** Ways the fingers may point for this, as turns about the upright in the thing's own axes (0 = its front, +Z); none = from any side. */
  ways: readonly number[];
  /** On something round: how far from its middle, always on the side of the arm. */ round?: number;
  /** Which way the back of the hand looks: up, down, or to the side with the thumb on top. */ back: 'up' | 'down' | 'side';
  /** The board slopes: its upper side leans this much toward the thing's back (radians). */ slope?: number;
  /** From where the hand comes: from above, or level, back along the fingers. */ from: 'above' | 'before';
}
const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const RIM = v3(-0.035, -0.0424, -0.1107),
  BOARD = v3(-0.0606, -0.03, -0.0981),
  BLOCK = v3(-0.076, -0.055, -0.072),
  ROUND = v3(-0.025, -0.049, -0.107),
  SPAN = v3(-0.03, -0.0235, -0.1061),
  ROPE = v3(-0.002, -0.034, -0.079),
  FLASK = v3(-0.03, -0.0461, -0.1083);
const { PI } = Math;

const over = (on: Vector3, ways: readonly number[], round?: number): Hold => ({
  pose: 'rim',
  loose: 'rimLoose',
  hand: RIM,
  on,
  ways,
  round,
  back: 'up',
  from: 'above',
});
const edge = (on: Vector3, way: number, slope?: number): Hold => ({
  pose: 'board',
  loose: 'boardLoose',
  hand: BOARD,
  on,
  ways: [way],
  slope,
  back: 'side',
  from: 'before',
});
const onTop = (pose: 'round' | 'wide' | 'block', hand: Vector3, on: Vector3, ways: readonly number[]): Hold => ({
  pose,
  loose: `${pose}Loose`,
  hand,
  on,
  ways,
  back: 'up',
  from: 'above',
});

/** All the holds one hand has on a thing. None on what takes two. */
export function holdsOn(p: Placed): Hold[] {
  const kind: ItemKind = p.kind;
  switch (kind) {
    case 'foodBowl':
      return [over(v3(0, D.bowl.h, 0), [], (D.bowl.r + D.bowl.inner) / 2)];
    case 'digBox': {
      const { x, z, h, t } = D.dig,
        u = (x - t) / 2,
        w = (z - t) / 2;
      return [over(v3(0, h, -w), [0]), over(v3(0, h, w), [PI]), over(v3(-u, h, 0), [PI / 2]), over(v3(u, h, 0), [-PI / 2])];
    }
    case 'nestBox':
      // Fingers through its doorway, palm up, as one lifts a crate by its handle.
      return [{ ...over(v3(D.nest.holeX, 0.012 + D.nest.holeH, (D.nest.z - D.nest.t) / 2), [PI]), back: 'down', from: 'before' }];
    case 'shelf': {
      const { x, z, t } = D.shelf;
      return [
        ...[0, -0.08, 0.08].map(u => edge(v3(u, -t / 2, z), PI)),
        ...[0.12, 0.06].flatMap(w => [edge(v3(-x / 2, -t / 2, w), PI / 2), edge(v3(x / 2, -t / 2, w), -PI / 2)]),
      ];
    }
    case 'ramp': {
      const { w, run, t } = D.ramp,
        a = Math.atan2(p.rise, run);
      return [0.05, 0.1, 0].flatMap(at => {
        const y = p.rise * (0.5 + at / run) - t / 2 + 0.001;
        return [edge(v3(-w / 2, y, at), PI / 2, a), edge(v3(w / 2, y, at), -PI / 2, a)];
      });
    }
    case 'tunnel': {
      const { r, inner, len } = D.tunnel;
      return [edge(v3(0, r + inner + (r - inner) / 2, len / 2), PI), edge(v3(0, r + inner + (r - inner) / 2, -len / 2), 0)];
    }
    case 'wheel':
      return [edge(v3(0, D.wheel.hub + D.wheel.r + 0.002, D.wheel.w / 2), PI)];
    case 'hammock': {
      const u = D.hammock.x / 2 - 0.009,
        w = D.hammock.z / 2 - 0.008,
        hem = (x: number, z: number): Vector3 => v3(x, hammockCloth(p.item.id, x, z, 0) - 0.0025, z);
      return [edge(hem(0, w), PI), edge(hem(0, -w), 0), edge(hem(u, 0), -PI / 2), edge(hem(-u, 0), PI / 2)];
    }
    case 'chewBlock':
      return [
        onTop('round', ROUND, v3(0, D.chew.y / 2, 0), [0, PI]),
        ...[-1, 1].map(s => onTop('block', BLOCK, v3((s * D.chew.x) / 2, D.chew.y / 2, 0), [(-s * PI) / 2])),
      ];
    case 'ball':
      return [onTop('round', ROUND, v3(0, D.ball.r, 0), [])];
    case 'lever':
      return [onTop('wide', SPAN, v3(0, D.lever.h, 0), [0, PI])];
    case 'rope':
      return [{ pose: 'grip', loose: 'cup', hand: ROPE, on: v3(0, 0.15, 0), ways: [], back: 'side', from: 'before' }];
    case 'waterBottle':
      return [
        {
          pose: 'flask',
          loose: 'flaskLoose',
          hand: FLASK,
          on: v3(0, 0.185, -D.bottle.r - 0.008),
          ways: [PI / 2, -PI / 2],
          back: 'side',
          from: 'before',
        },
      ];
    default:
      return [];
  }
}

/** So far a wrist turns aside from the way the arm comes in, and so much aslant a hold may still be. */
const WRIST = 0.55,
  ASLANT = 0.6;
const f = new Vector3(),
  up = new Vector3(),
  UP = new Vector3(0, 1, 0);

/** How a hand has to be held for it, with the thing turned by `yaw` and that point of it at `at`. */
export interface Held {
  /** Turn of the hand from the straight way in. */ twist: number;
  /** Way of the fingers and of the back of the hand. */ fingers: Vector3;
  back: Vector3;
  /** How far the hold is from lying square (radians). */ off: number;
}
export const heldSo = (): Held => ({ twist: 0, fingers: new Vector3(), back: new Vector3(), off: 0 });
export function hold(h: Hold, yaw: number, at: Vector3, via: number, side: Side, out: Held): Held {
  straightIn(at, via, f);
  let off = Infinity;
  if (!h.ways.length) off = 0;
  else {
    const own = Math.atan2(f.x, f.z);
    for (const w of h.ways) {
      const d = wrap(yaw + w - own);
      if (Math.abs(d) < Math.abs(off)) off = d;
    }
  }
  out.twist = clamp(off, -WRIST, WRIST);
  out.off = Math.abs(off - out.twist);
  out.fingers.copy(f).applyAxisAngle(UP, out.twist);
  if (h.back === 'side') {
    // Thumb on the upper side of the board.
    up.copy(UP);
    if (h.slope) up.set(-Math.sin(yaw) * Math.sin(h.slope), Math.cos(h.slope), -Math.cos(yaw) * Math.sin(h.slope));
    out.back.crossVectors(out.fingers, up).multiplyScalar(side);
  } else out.back.set(0, h.back === 'up' ? 1 : -1, 0);
  return out;
}
export const square = (s: Held): boolean => s.off < ASLANT;
