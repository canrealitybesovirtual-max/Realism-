import type { Vector3 } from 'three';
import type { Stimulus } from '../core/types';
import { CAGE, DIVIDER_Z } from '../world/kinds';
import { SIGHT } from '../sim/care';
import { sideOf } from '../sim/housing';
import type { Agent } from './agent';
import { fidget } from './daily';
import type { Hub } from './hub';
import { SMELL } from './scent';
import { nearYou } from './places';
import { dares, flee, gain, lose, scare, slipsAway, stepOf, visitor } from './trust';
import { clamp, ease, ramp } from './util';

export type What = Extract<Stimulus, { kind: 'sound' }>['what'];
/** How alarming each sound is by nature, before a rat gets used to it. */
const ALARM: Record<What, number> = { bang: 1, door: 0.42, step: 0.2, voice: 0.16, clicker: 0.24, squeak: 0.14, rustle: 0.08 };

/** Everything that gives off scent does so, a few times a second. */
export function emitScents(hub: Hub, dt: number): void {
  const { scents, state } = hub;
  for (const i of state.items) {
    if (i.kind === 'foodBowl') scents.add(i.zone, SMELL.food, i.x, i.z, 0.12 * dt * Math.min(1, i.amount / 40));
    else if (i.kind === 'treat') scents.add(i.zone, SMELL.food, i.x, i.z, 0.8 * dt);
    else if (i.kind === 'mazeGoal') scents.add('maze', SMELL.food, i.x, i.z, 0.5 * dt);
  }
  for (const a of hub.list) if (hub.nav(a.zone)) scents.add(a.zone, SMELL.rat, a.body.pos.x, a.body.pos.z, 0.05 * dt * a.size);
  if (hub.offer.active) {
    const o = hub.offer;
    for (const z of ['cage', 'bed', 'floor', 'desk'] as const) {
      if (!hub.list.some(a => a.zone === z)) continue;
      scents.add(z, SMELL.player, o.pos.x, o.pos.z, 0.9 * dt);
      if (o.what === 'treat') scents.add(z, SMELL.food, o.pos.x, o.pos.z, 1.1 * dt);
    }
  }
}

/** What it feels about you being there, how covered it is, and what looks new. Called a few times a second. */
export function sense(a: Agent, dt: number): void {
  const { hub } = a,
    B = a.body,
    p = hub.player,
    r = a.rat;
  if (a.coverAt.distanceToSquared(B.pos) > 1e-4 || a.coverOf !== hub.world.version || !hub.nav(a.zone)) {
    a.coverAt.copy(B.pos);
    a.coverOf = hub.world.version;
    a.cover = hub.nav(a.zone) ? hub.world.cover(B.pos, a.zone) : 0;
  }
  // Eyes are weak: a shape that moves within a couple of metres, and the ears tell the rest.
  const d = p.known ? p.pos.distanceTo(B.pos) : 9,
    near = 1 - ramp(d, 0.5, 1.9),
    shy = clamp((0.36 - r.trust - 0.12 * (r.personality.bold - 0.5)) * 3.4),
    used = a.learner.usedTo('you');
  notice(a, d, used);
  const want = a.days < 14 ? 0 : shy * near * (0.3 + 0.5 * p.stir) * (1 - 0.65 * used) * (a.asleep ? 0.3 : 1);
  a.wary = ease(a.wary, want, dt, want > a.wary ? 0.7 : 7);
  if (near > 0.3) {
    if (p.stir < 0.2) {
      a.learner.habituate('you', dt * 0.006);
      if (!a.asleep) gain(a, dt * 0.00035 * near, SIGHT);
    } else if (p.speed > 1.3) a.learner.sensitise('you', dt * 0.02);
  }
  const o = hub.offer;
  if (o.active && d < 9 && o.speed > 0.45 && r.trust < 0.8 && hub.clock - a.chasedAt > 1.5) {
    // A hand that comes fast is a hawk.
    const h = o.pos.distanceTo(B.pos);
    if (h < 0.32 && a.hold < 3 && a.days > 13) {
      a.chasedAt = hub.clock;
      const f = clamp((0.75 - 0.6 * r.trust) * (1.25 - h * 1.5) * (0.6 + o.speed));
      if (f > 0.25) {
        a.startle(f);
        scare(a, 0.008);
        panic(a);
      }
    }
  }
  if (o.active && !a.asleep && o.pos.distanceTo(B.pos) < 0.5 && !a.rt.gaze) a.gaze(o.pos, 0.8);
  if (!a.novel)
    for (const i of hub.state.items) {
      if (i.zone !== a.zone || i.kind === 'treat' || i.kind === 'nesting' || i.kind === 'ball' || i.kind === 'mazeWall') continue;
      const k = place(i),
        was = a.knownItems.get(i.id);
      if (was === k) continue;
      a.knownItems.set(i.id, k);
      if (was === undefined || Math.abs(was - k) > 40) {
        a.novel = i.id;
        a.novelty = was === undefined ? 1 : 0.65;
        break;
      }
    }
}
/** You come up, or go away again. */
function notice(a: Agent, d: number, used: number): void {
  if (a.attended ? d > 1.75 : d < 1.4) {
    a.attended = !a.attended;
    if (!a.attended || a.asleep || a.hold >= 2 || a.days < 21 || a.goal === 'sleep' || dares(a, 'take') || !a.hub.nav(a.zone)) return;
    if (a.body.mode === 'climb' || a.hub.rng.chance(0.7 * used)) return;
    a.begin(
      'visitor',
      2,
      visitor(a, slipsAway(a), out => nearYou(a, out)),
    );
    a.drive = 0.9;
  }
}
const place = (i: { x: number; z: number }): number => Math.round(i.x * 1000) * 7 + Math.round(i.z * 1000);
/** Everything here is an old acquaintance. */
export function settledIn(a: Agent): void {
  for (const i of a.hub.state.items) if (i.zone === a.zone) a.knownItems.set(i.id, place(i));
}

export function panic(a: Agent): void {
  if (a.hold < 3 && a.goal !== 'flee' && a.days > 12) a.begin('flee', 2, flee(a));
  else if (a.hold < 3 && a.goal === 'flee' && (a.act.id === 'peek' || a.act.id === 'sniff')) a.begin('flee', 2, flee(a));
}

/** A noise reaches the ears. */
export function hear(a: Agent, what: What, loud: number, at: Vector3, byPlayer: boolean): void {
  if (a.days < 12) return;
  const d = Math.max(0.35, at.distanceTo(a.body.pos)),
    level = Math.min(1.6, loud / d);
  if (level < (a.asleep ? 0.22 : 0.035)) return;
  const p = a.rat.personality,
    L = a.learner,
    used = L.usedTo(what),
    alarm = ALARM[what] * Math.sqrt(level) * (1 - 0.93 * used) * (1.35 - 0.7 * p.calm) * (1.25 - 0.5 * p.bold) * (byPlayer ? 1 - 0.55 * a.trust : 1);
  if (what === 'bang') {
    if (byPlayer && level > 0.25) scare(a, 0.025 * Math.min(1, level) * (1 - 0.6 * used));
    L.habituate(what, 0.09);
  } else L.habituate(what, 0.16);
  if (alarm > 0.42) {
    a.startle(clamp(0.35 + 0.6 * alarm));
    panic(a);
    return;
  }
  if (alarm > 0.16) {
    a.startle(0.12 + 0.5 * alarm);
    a.gaze(at, 1.6);
    if (a.hold < 2 && !a.duet && a.body.mode === 'ground' && a.goal !== 'startled') a.begin('startled', 1, listen(a, at, alarm));
    return;
  }
  if (!a.asleep) a.gaze(at, 1.1);
  // A friendly voice, or the rustle of the treat bag, is worth getting up for.
  if (byPlayer && (what === 'voice' || what === 'rustle') && a.trust > 0.35) a.bored = clamp(a.bored - 0.35);
}
/** The roof over their heads is lifted: light and your smell come in. Those who know you look up, or sleep on; the others freeze. */
export function uncovered(a: Agent, at: Vector3): void {
  if (a.days < 14 || a.hold >= 2 || a.duet || !a.hub.nav(a.zone) || a.body.pos.distanceTo(at) > 0.2) return;
  const f = clamp(0.34 - 0.42 * a.trust - 0.1 * (a.rat.personality.bold - 0.5), 0.02, 0.4);
  if (a.asleep && a.hub.rng.chance(0.25 + 0.6 * a.trust)) return;
  a.startle(f);
  a.begin('startled', 1, listen(a, a.hub.player.known ? a.hub.player.pos : at, f));
}
/** Knuckles on the lid under its feet, from somebody who waits: it looks round and climbs down to where there is room. No harm in that. */
export function askedOff(a: Agent, to: Vector3): void {
  if (a.hold < 3 && a.goal !== 'getDown') a.begin('getDown', 2, getDown(a, to));
}
function* getDown(a: Agent, to: Vector3): ReturnType<typeof fidget> {
  const { hub } = a,
    r = hub.rng,
    you = hub.player.pos;
  a.asleep = false;
  yield* a.pose('sniff', r.range(0.6, 1.2), { look: you, power: 0.7 });
  if (!(yield* a.go(to, { gait: 'walk' }))) yield* a.go(to, { gait: 'trot', near: 0.12 });
  yield* a.sniff(r.range(0.8, 1.6), you);
}
/** What it was eating, drinking or running at has just been taken away: it stops, and looks where that went. */
export function robbed(a: Agent | undefined, from: Vector3): void {
  if (!a || a.hold > 2) return;
  a.drop();
  a.begin('gone', 1, miss(a, from));
}
function* miss(a: Agent, from: Vector3): ReturnType<typeof fidget> {
  const r = a.hub.rng;
  a.asleep = false;
  yield* a.pose('sniff', r.range(0.5, 1), { look: from, power: 0.7 });
  yield* a.sniff(r.range(0.8, 1.8), a.hub.player.pos);
}
function* listen(a: Agent, at: Vector3, f: number): ReturnType<typeof fidget> {
  const r = a.hub.rng,
    p = at.clone();
  a.asleep = false;
  yield* a.pose('freeze', r.range(0.4, 0.9) + f * 2, { look: p, power: f });
  yield* a.sniff(r.range(0.6, 1.5), p);
}

/** How you picked it up decides how it takes it. */
export function grabbed(a: Agent, gentle: boolean): void {
  const s = stepOf(a),
    easy = s === 'climb' || s === 'ride';
  a.fresh = Math.max(a.fresh, 0.3);
  if (gentle) {
    a.startle(easy ? 0.05 : clamp(0.62 - 0.7 * a.trust));
    if (!easy) lose(a, a.trust < 0.3 ? 0.022 : 0.006);
  } else {
    a.startle(clamp(0.95 - 0.35 * a.trust));
    scare(a, 0.07);
    a.learner.sensitise('hand', 0.4);
  }
}

/** The divider went in, or something was set down on top of it: put the rat where it belongs. */
/** Whatever pushed it there: a rat of the cage that finds itself beyond the wire is back on the nearest floor at once. */
export function bringIn(a: Agent): void {
  const { hub } = a,
    { pos: P, mode } = a.body,
    h = hub.hit;
  if (a.zone !== 'cage' || a.hold === 3 || (mode !== 'ground' && mode !== 'climb')) return;
  if (Math.max(CAGE.x0 - P.x, P.x - CAGE.x1, CAGE.z0 - P.z, P.z - CAGE.z1) < 0.01) return;
  if (!hub.world.project(P, a.zone, h)) return;
  a.drop();
  a.place(h.pos, h.normal);
}
export function unstick(a: Agent): void {
  const { hub } = a,
    B = a.body,
    h = hub.hit;
  if (!hub.nav(a.zone) || a.mover.phase === 'air' || a.hold === 3 || B.mode === 'held' || B.mode === 'ride' || B.mode === 'wheel') return;
  if (a.zone === 'cage' && hub.state.housing.divider) {
    // The big half with the door is home for the females and the young, the small one for grown males.
    const small = sideOf(hub.state, a.rat) === 1;
    if (small !== B.pos.z < DIVIDER_Z) {
      B.pos.z = small ? DIVIDER_Z - 0.18 : DIVIDER_Z + 0.2;
      if (hub.world.project(B.pos, a.zone, h, 0.5)) {
        a.drop();
        a.place(h.pos, h.normal);
      }
      return;
    }
  }
  if (B.up.y < 0.6 || a.mover.busy) return;
  if (!hub.world.project(B.pos, a.zone, h)) return;
  const d = h.pos.distanceTo(B.pos);
  if (d > 0.35) {
    a.drop();
    a.place(h.pos, h.normal);
  } else if (d > 0.012) {
    a.drop();
    a.mover.settle(h.pos, B.fwd, h.normal, 0.15 + d * 2, d > 0.04);
    a.set('walk', { power: 0.4 });
  }
}
