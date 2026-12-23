import type { Vector3 } from 'three';
import { DAY, type Affordance, type PlaceMemory } from '../core/types';
import type { Agent } from './agent';
import { SMELL } from './scent';
import { clamp, len } from './util';

type Kind = PlaceMemory['kind'];
/** Places a rat keeps in mind, and how close two of them must be to be the same one. */
const MOST = 28,
  SAME = 0.13;
/** Days until half a memory is gone: danger lasts, a bit of fun does not. */
const HALF: Record<Kind, number> = { food: 14, water: 14, nest: 21, danger: 9, fun: 4 };

const strength = (m: PlaceMemory, bio: number): number => m.value * Math.pow(0.5, Math.max(0, bio - m.bio) / (HALF[m.kind] * DAY));

export function recall(a: Agent, kind: Kind, p: Vector3, within = SAME): number {
  let s = 0;
  const bio = a.hub.state.time.bio;
  for (const m of a.rat.places)
    if (m.kind === kind && m.zone === a.zone && len(m.x - p.x, m.y - p.y, m.z - p.z) < within) s = Math.max(s, strength(m, bio));
  return s;
}
/** Learn (or unlearn, with a negative gain) that a place is good for something. */
export function remember(a: Agent, kind: Kind, p: Vector3, gain: number): void {
  const list = a.rat.places,
    bio = Math.round(a.hub.state.time.bio);
  for (const m of list)
    if (m.kind === kind && m.zone === a.zone && len(m.x - p.x, m.y - p.y, m.z - p.z) < SAME) {
      const s = strength(m, bio);
      m.value = clamp(gain > 0 ? s + gain * (1 - s) : s + gain);
      m.bio = bio;
      return;
    }
  if (gain <= 0) return;
  if (list.length >= MOST) {
    let w = 0;
    for (let i = 1; i < list.length; i++) if (strength(list[i]!, bio) < strength(list[w]!, bio)) w = i;
    list.splice(w, 1);
  }
  list.push({ x: round(p.x), y: round(p.y), z: round(p.z), zone: a.zone, kind, value: clamp(gain), bio });
}
const round = (x: number): number => Math.round(x * 1000) / 1000;
/** How dangerous it feels around here. */
export const dread = (a: Agent, p: Vector3): number => recall(a, 'danger', p, 0.2);

/** Does the rat know of this, from memory, by smell, or because it is under its nose? */
export function aware(a: Agent, o: Affordance): number {
  const d = a.body.pos.distanceTo(o.pos);
  if (d < 0.22) return 1;
  const m = o.kind === 'food' || o.kind === 'water' ? recall(a, o.kind, o.focus) : 0;
  // Treats and pellets smell; a dish is seen from half a metre, water only from close by.
  const s =
      o.kind === 'food' || o.kind === 'treat'
        ? a.hub.scents.smell(a.zone, SMELL.food, a.body.pos.x, a.body.pos.z) * (o.kind === 'treat' ? 1 : 0.8)
        : 0,
    seen = d < (o.kind === 'water' ? 0.35 : 0.5) ? 0.6 : 0;
  return Math.max(m, s > 0.12 ? 0.3 + 0.7 * s : 0, seen);
}
/** A rat that has lived here a while knows its way about; one that has just come knows nothing. */
export function knowHome(a: Agent): void {
  if (a.rat.places.length || a.zone !== 'cage' || a.hub.state.time.bio - a.rat.acquired < 3 * 3600 || a.days < 18) return;
  for (const o of a.hub.world.affordances('cage')) if (o.kind === 'food' || o.kind === 'water') remember(a, o.kind, o.focus, 0.8);
}
