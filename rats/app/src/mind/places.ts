import { Vector3 } from 'three';
import type { Affordance } from '../core/types';
import type { Agent } from './agent';
import { dread } from './memory';
import { CAGE } from '../world/kinds';
import { clamp, len } from './util';

const p = new Vector3();
type Kind = Affordance['kind'];

/** The best thing of a kind by a score (higher is better); null when none is free, known and reachable. */
export function best(a: Agent, kind: Kind, score: (o: Affordance, d: number) => number): Affordance | null {
  let top = -1e9,
    pick: Affordance | null = null;
  for (const o of a.hub.world.affordances(a.zone)) {
    if (o.kind !== kind || !a.can(o)) continue;
    const s = score(o, a.body.pos.distanceTo(o.pos));
    if (s > top) {
      top = s;
      pick = o;
    }
  }
  return top > -1e8 ? pick : null;
}
export const NO = -1e9;

/** Somewhere to stop on a walk: near walls and things, not where it has just been, further afield for bold rats; `least` metres off or more. */
export function wander(a: Agent, out: Vector3, reach = 1, least = 0.09): boolean {
  const { hub } = a,
    r = hub.rng,
    h = hub.hit,
    bold = a.rat.personality.bold;
  let top = -1e9;
  for (let i = 0; i < 6; i++) {
    if (!hub.world.randomPoint(a.zone, r, h)) continue;
    const d = h.pos.distanceTo(a.body.pos);
    if (d < 0.09) continue;
    let s =
      Math.min(0, d - least) * 4 +
      hub.world.cover(h.pos, a.zone) * (0.95 - 0.7 * bold) +
      r() * 0.55 -
      0.9 * a.stale(h.pos) -
      0.9 * dread(a, h.pos) -
      Math.max(0, d - reach) * 1.2 -
      // Rather on than back the way it came.
      0.3 * (1 - a.body.fwd.dot(p.subVectors(h.pos, a.body.pos)) / d);
    for (const o of hub.list) if (o !== a && o.zone === a.zone && o.body.pos.distanceTo(h.pos) < 0.11) s -= 0.5;
    if (s > top) {
      top = s;
      out.copy(h.pos);
    }
  }
  return top > -1e8;
}
/** A quiet corner to eat in: covered, close, and away from thieves. */
export function quietSpot(a: Agent, out: Vector3): boolean {
  const { hub } = a,
    r = hub.rng,
    h = hub.hit;
  let top = -1e9;
  for (let i = 0; i < 7; i++) {
    if (!hub.world.randomPoint(a.zone, r, h) || h.pos.y > a.body.pos.y + 0.1) continue;
    const d = h.pos.distanceTo(a.body.pos);
    if (d < 0.12) continue;
    let near = 9;
    for (const o of hub.list) if (o !== a && o.zone === a.zone) near = Math.min(near, o.body.pos.distanceTo(h.pos));
    const s = hub.world.cover(h.pos, a.zone) - 0.9 * d + r() * 0.25 - (near < 0.18 ? 0.8 : 0) - dread(a, h.pos);
    if (s > top) {
      top = s;
      out.copy(h.pos);
    }
  }
  return top > -1e8;
}
/** Best place to disappear to: enclosed first, then near. */
export const refuge = (a: Agent): Affordance | null =>
  best(
    a,
    'hide',
    (o, d) =>
      (dread(a, o.pos) > 0.6 ? 0.3 : 1) * (1.2 * a.hub.coverOf(o) + 0.25 * o.value()) - 0.7 * d - (o.users.size ? 0.05 * o.users.size : 0),
  ) ?? best(a, 'sleep', (o, d) => a.hub.coverOf(o) - 0.7 * d);

/** How far apart the middles of two rats are that lie fur on fur. */
const touching = (a: Agent, b: Agent): number => 0.052 * (a.size + b.size);
/** The friend that lies nearest in the same bed. */
export function bedmate(a: Agent, from = a.body.pos): Agent | null {
  let near = 0.26,
    mate: Agent | null = null;
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || !o.packed || Math.abs(o.body.pos.y - from.y) > 0.05 || (a.rat.bonds[o.id]?.affinity ?? -1) < 0.1) continue;
    const d = o.body.pos.distanceTo(from);
    if (d < near && Math.abs(o.cover - a.hub.world.cover(from, a.zone)) < 0.25) {
      near = d;
      mate = o;
    }
  }
  return mate;
}
/** Room to lie next to the others: the spot around `c` with the least overlap, against a friend if one is there. */
export function besideOthers(a: Agent, c: Vector3, out: Vector3): void {
  const { hub } = a,
    h = hub.hit,
    mate = bedmate(a, c);
  let top = 1e9;
  out.copy(c);
  for (let i = 0; i < (mate ? 21 : 13); i++) {
    if (i < 13) {
      const ring = i === 0 ? 0 : (i < 7 ? 0.055 : 0.1) * a.size,
        ang = i * 1.047 + (i > 6 ? 0.5 : 0);
      p.set(c.x + Math.cos(ang) * ring, c.y, c.z + Math.sin(ang) * ring);
    } else {
      const m = mate!.body.pos,
        ang = i * 0.785,
        r = touching(a, mate!);
      p.set(m.x + Math.cos(ang) * r, m.y, m.z + Math.sin(ang) * r);
    }
    if (!hub.world.project(p, a.zone, h, 0.05) || len(h.pos.x - p.x, h.pos.z - p.z) > 0.012 || Math.abs(h.pos.y - c.y) > 0.03) continue;
    let bad = (0.6 * len(h.pos.x - c.x, h.pos.z - c.z)) / a.size;
    if (mate) bad += 1.5 * Math.max(0, mate.body.pos.distanceTo(h.pos) - touching(a, mate));
    for (const o of hub.list)
      if (o !== a && o.zone === a.zone) {
        const want = touching(a, o),
          goal = o.packed && o.mover.busy ? o.mover.goal : o.body.pos,
          d = goal.distanceTo(h.pos);
        if (d < want) bad += 3 * (want - d);
      }
    if (bad < top) {
      top = bad;
      out.copy(h.pos);
    }
  }
}

/** The spot nearest to you that a rat here can reach. */
export function nearYou(a: Agent, out: Vector3): boolean {
  const { hub } = a,
    p = hub.player.pos,
    h = hub.hit;
  out.copy(p);
  if (a.zone === 'cage') {
    out.x = clamp(p.x, CAGE.x0 + 0.08, CAGE.x1 - 0.085);
    out.z = clamp(p.z, CAGE.z0 + 0.09, CAGE.z1 - 0.09);
  } else {
    out.subVectors(p, a.body.pos).setY(0);
    const d = out.length();
    out.multiplyScalar(Math.max(0, d - 0.35) / Math.max(d, 1e-3)).add(a.body.pos);
  }
  out.y = a.zone === 'cage' ? CAGE.y + 0.02 : a.body.pos.y;
  if (!hub.world.project(out, a.zone, h, 0.6)) return false;
  out.copy(h.pos);
  return true;
}
