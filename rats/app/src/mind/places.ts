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

/** What a rat takes up lying in a ball or crouching (m, a grown one with its fur): width, length, and how far its middle lies ahead of the spot it stands on. */
export const BALL = { wide: 0.115, long: 0.14, ahead: -0.016 },
  LOAF = { wide: 0.088, long: 0.19, ahead: 0.006 };
type Shape = typeof BALL;
/** Where one lies in a place with walls: middle and half size in the room's own axes, where it stands for that, and which way it faces. */
export interface Berth {
  of: string | null;
  x: number;
  z: number;
  hx: number;
  hz: number;
  readonly pos: Vector3;
  yaw: number;
  /** The side it curls up to: the one with more room, where the tail goes round. */
  side: number;
}
/** Pups lie in heaps on and under each other, and their mother with them. */
const HEAPS = 26,
  /** Fur gives: so much two that lie side by side, or one and a wall, may share (m). */
  GIVES = 0.012;
/**
 * A place for its whole body in a room: balls lie side by side across it with their noses to the back wall, crouching ones along it.
 * The far end from the doorway fills first, and nobody lies on anybody. Returns how deep it would have to lie in others at best (m).
 */
export function berth(a: Agent, o: Affordance, s: Shape, out: Berth | null): number {
  const { x, z, yaw, hx, hz } = o.room!,
    c = Math.cos(yaw),
    n = Math.sin(yaw),
    across = s === BALL,
    w = ((across ? s.wide : s.long) * a.size) / 2,
    l = ((across ? s.long : s.wide) * a.size) / 2,
    X = Math.max(0, hx - w),
    Z = Math.max(0, hz - l);
  let top = 1e9,
    over = 0;
  for (let i = 0; i < 57; i++) {
    const px = -X + (X * (i % 19)) / 9,
      pz = -Z * (1 - ((i / 19) | 0));
    let deep = 0;
    for (const b of a.hub.list) {
      const t = b.berth;
      if (b === a || !t || t.of !== o.itemId || b.zone !== a.zone || b.days < HEAPS) continue;
      deep = Math.max(deep, Math.min(w + t.hx - Math.abs(px - t.x), l + t.hz - Math.abs(pz - t.z)));
    }
    const bad = 20 * Math.max(0, deep - GIVES * a.size) + 0.1 * (px + X) + 0.05 * Math.abs(pz);
    if (bad >= top) continue;
    top = bad;
    over = deep;
    if (!out) continue;
    out.of = o.itemId;
    out.x = px;
    out.z = pz;
    out.hx = w;
    out.hz = l;
    const u = across ? px : px - s.ahead * a.size,
      v = across ? pz + s.ahead * a.size : pz;
    out.pos.set(x + u * c + v * n, o.pos.y, z - u * n + v * c);
    out.yaw = yaw + (across ? Math.PI : Math.PI / 2);
    out.side = px < 0 ? -1 : 1;
  }
  return over;
}
/** Is there room for it in there beside those who have a place already? */
export const fits = (a: Agent, o: Affordance): boolean =>
  !o.room || a.days < HEAPS || berth(a, o, o.kind === 'sleep' ? BALL : LOAF, null) <= GIVES * a.size;
/** Where to go to lie at a bed or in a hiding place; in one with walls the rat keeps that place until it leaves. */
export function claim(a: Agent, o: Affordance, s: Shape = LOAF): Vector3 {
  o.users.add(a.id);
  if (!o.room || a.days < HEAPS) return o.pos.clone();
  a.berth ??= { of: null, x: 0, z: 0, hx: 0, hz: 0, pos: new Vector3(), yaw: 0, side: 1 };
  berth(a, o, s, a.berth);
  return a.berth.pos.clone();
}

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

/** So far beside the doorway a hand that comes in through it still gets (m). */
const BY_THE_DOOR = 0.07;
/** The spot nearest to you that a rat here can reach. */
export function nearYou(a: Agent, out: Vector3): boolean {
  const { hub } = a,
    p = hub.player.pos,
    h = hub.hit;
  out.copy(p);
  if (a.zone === 'cage') {
    out.x = clamp(p.x, CAGE.x0 + 0.08, CAGE.x1 - 0.085);
    out.z = clamp(p.z, CAGE.z0 + 0.09, CAGE.z1 - 0.09);
    // With the door open they come to it, as near you as that allows: not into a corner behind the wire, where no hand gets.
    if (hub.state.housing.doorOpen) out.z = clamp(out.z, CAGE.door.z0 - BY_THE_DOOR, CAGE.door.z1 + BY_THE_DOOR);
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
