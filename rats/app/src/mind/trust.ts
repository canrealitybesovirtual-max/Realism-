import { Vector3 } from 'three';
import type { Agent, Script } from './agent';
import { swallow } from './daily';
import { remember } from './memory';
import { quietSpot, refuge } from './places';
import { clamp, len } from './util';

/** The ladder of trust, from watching out of the nest to riding on your shoulder. */
export const STEPS = ['hide', 'sniff', 'take', 'beside', 'climb', 'ride'] as const;
export type Step = (typeof STEPS)[number];
const FROM = [0, 0.17, 0.3, 0.44, 0.58, 0.74];
/** What a rat dares right now: trust, its nature, and the state of its nerves. */
export function nerve(a: Agent): number { return a.trust + 0.1 * (a.rat.personality.bold - 0.5) - 0.3 * Math.max(0, a.fear - 0.12); }
export function stepOf(a: Agent): Step { const t = nerve(a); let i = 0; while (i < 5 && t >= FROM[i + 1]!) i++; return STEPS[i]!; }
export const dares = (a: Agent, s: Step): boolean => nerve(a) >= FROM[STEPS.indexOf(s)]!;

/** Good moments add up slowly; many in a row count for less than a few now and again. */
export function gain(a: Agent, by: number): void { const t = a.rat.trust; a.rat.trust = clamp(t + by * a.fresh * Math.pow(1 - t, 0.8) * (0.75 + 0.3 * a.rat.personality.bold + 0.3 * a.rat.personality.social) * (1 - 0.5 * a.fear)); a.fresh = Math.max(0.12, a.fresh * (1 - Math.min(0.09, by * 4))); }
/** Frights go deep, deepest where little trust had grown yet. */
export function lose(a: Agent, by: number): void { a.rat.trust = clamp(a.rat.trust - by * (1.15 - 0.5 * a.rat.trust) * (1.2 - 0.4 * a.rat.personality.calm)); }
export function scare(a: Agent, by: number): void { a.rat.scares++; lose(a, by); remember(a, 'danger', a.body.pos, 0.25); }

// ─────────────────────────────── fright
/** Start, freeze, run for cover, sit still, peep out, and in the end go on as before. */
export function* flee(a: Agent): Script {
  const { hub } = a, r = hub.rng, f = a.fear, p = a.rat.personality, inside = a.cover > 0.85 && a.body.up.y > 0.8;
  yield* a.pose('startle', 0.28, { power: clamp(f + 0.2) }); if (f > 0.5) remember(a, 'danger', a.body.pos, 0.3 * f);
  if (f < 0.8 || r.chance(0.3)) yield* a.pose('freeze', r.range(0.4, 1 + 2 * (1 - p.bold)), { power: f });
  if (!inside && a.fear > 0.22 + 0.2 * p.bold) { const h = refuge(a); if (h) { h.users.add(a.id); a.packed = true; try { yield* a.go(h.pos.clone(), { gait: 'flee' }); yield* a.pose('freeze', r.range(1, 3), { power: a.fear }); yield* peekOut(a); } finally { a.packed = false; a.leave(); } return; } }
  yield* peekOut(a);
}
/** Nose out, listen, back a little, and out again when nothing stirs. */
export function* peekOut(a: Agent): Script {
  const { hub } = a, r = hub.rng; for (let i = 0; i < 8 && a.fear > 0.16; i++) { yield* a.pose(r.chance(0.7) ? 'peek' : 'freeze', r.range(1.5, 4), { look: hub.player.stir > 0.05 || a.wary > 0.2 ? hub.player.pos : null, power: 0.4 }); if (r.chance(0.35)) yield* a.sniff(r.range(0.8, 1.8)); }
}
/** Keeping out of sight while you are about: in the nest, nose at the hole. */
export function* hide(a: Agent): Script {
  const { hub } = a, r = hub.rng, h = refuge(a); a.packed = true;
  try {
    if (h && a.cover < 0.85) { h.users.add(a.id); if (!(yield* a.go(h.pos.clone(), { gait: a.wary > 0.5 ? 'run' : 'trot' }))) return; } else if (h && h.pos.distanceTo(a.body.pos) < 0.2) { h.users.add(a.id); }
    if (h && Math.abs(h.focus.x - a.body.pos.x) + Math.abs(h.focus.z - a.body.pos.z) > 0.03) yield* a.turn(h.focus);
    for (let i = 0, n = r.int(2, 5); i < n; i++) { const k = r(); if (k < 0.55) yield* a.pose('peek', r.range(2, 5), { look: hub.player.pos, power: 0.5 }); else if (k < 0.75) yield* a.sniff(r.range(1, 2.5), hub.player.pos); else if (k < 0.88) yield* a.pose('groomFace', r.range(2, 5), { power: 0.4 }); else yield* a.pose('rest', r.range(3, 7), { power: 0.2 }); }
  } finally { a.packed = false; a.leave(); }
}

// ─────────────────────────────── your hand
/** Where to stand to reach the hand, on this level; false when it is out of reach from here. */
function handSpot(a: Agent, hand: Vector3, off: number, out: Vector3): boolean {
  const { hub } = a, h = hub.hit; if (!hub.nav(a.zone)) return false; out.subVectors(a.body.pos, hand).setY(0); if (out.lengthSq() < 1e-5) out.set(1, 0, 0);
  out.normalize().multiplyScalar(off).add(hand); out.y = Math.min(hand.y, a.body.pos.y + 0.3); if (!hub.world.project(out, a.zone, h, 0.26)) return false; if (hand.y - h.pos.y > 0.2 * a.size + 0.06 || hand.y < h.pos.y - 0.08) return false; if (len(h.pos.x - hand.x, h.pos.z - hand.z) > 0.2) return false; out.copy(h.pos); return true;
}
const t = new Vector3();
export const handInReach = (a: Agent): boolean => handSpot(a, a.hub.offer.pos, 0.1 * a.size, t);
/** Told by the player that the treat was let go. */
export const TREAT_WAIT = 1.4;

/** Meeting your hand, each rat as far as it dares. */
export function* meetHand(a: Agent): Script {
  const { hub } = a, r = hub.rng, o = hub.offer, at = new Vector3(), step = stepOf(a), there = (): boolean => !o.active || o.speed > 0.7; a.metAt = hub.clock;
  if (step === 'hide') {
    if (a.cover < 0.6) { yield* a.pose('freeze', r.range(0.6, 1.8), { look: o.pos, power: 0.6 }); a.startle(0.3); yield* hide(a); return; }
    yield* a.turn(o.pos); yield* a.pose('peek', r.range(2.5, 6), { look: o.pos, power: 0.5 }); if (o.active && o.speed < 0.12) gain(a, 0.005);
    // Nothing happens? It goes on listening, or gets on with things.
    if (r.chance(0.4)) yield* a.sniff(r.range(1, 2.6), o.pos); else if (r.chance(0.3)) yield* a.pose('groomFace', r.range(1.5, 4), { power: 0.4 }); a.bored = clamp(a.bored + 0.09); return;
  }
  if (!handSpot(a, o.pos, 0.112 * a.size, at)) { yield* a.turn(o.pos); a.gaze(o.pos, 3); yield* (dares(a, 'take') ? a.pose('beg', r.range(1.5, 3), { look: o.pos }) : a.pose('rearUp', r.range(1.2, 2.4), { look: o.pos })); a.bored = clamp(a.bored + 0.1); return; }
  // The shy ones come in stages: a few steps, stretch, sniff the air.
  if (!dares(a, 'beside')) { if (!(yield* a.go(at, { gait: step === 'sniff' ? 'creep' : 'amble', near: 0.12, until: there }))) return; if (!o.active) return; yield* a.pose('sniff', r.range(0.8, 2.2), { look: o.pos, power: 1 }); if (step === 'sniff' && r.chance(0.3)) { yield* a.pose('freeze', r.range(0.4, 1.1)); } }
  if (!(yield* a.go(at, { gait: dares(a, 'beside') ? 'trot' : 'creep', until: there })) || !o.active) return; yield* a.turn(o.pos, 5);
  yield* a.pose('sniff', r.range(0.7, step === 'sniff' ? 2.4 : 1.3), { look: o.pos, power: 1 }); if (!o.active) return; gain(a, 0.013); a.learner.habituate('hand', 0.1);
  const wants = o.what === 'treat' && (dares(a, 'take') || r.chance(0.2 + 0.4 * a.rat.personality.food));
  if (wants) {
    const asked = hub.clock; a.set('beg', { look: o.pos, power: 0.7 }); hub.bus.emit('reach', { id: a.id, what: 'treat' });
    yield () => !o.active || hub.clock - asked > TREAT_WAIT; if (a.goal === 'hand') { a.bored = clamp(a.bored + 0.15); if (step === 'sniff') yield* back(a); } return;
  }
  if (step === 'sniff' || step === 'take') { yield* back(a); return; }
  if (dares(a, 'climb') && o.what === 'hand' && o.active && r.chance(0.75)) { const asked = hub.clock; a.set('stand', { look: o.pos, power: 0.5 }); hub.bus.emit('reach', { id: a.id, what: 'hand' }); yield () => !o.active || hub.clock - asked > TREAT_WAIT; }
  if (o.active && dares(a, 'climb')) yield* a.pose('allogroom', r.range(2.5, 6), { look: o.pos, power: 0.5 }); else if (o.active) yield* a.pose('sniff', r.range(1.5, 3), { look: o.pos }); a.bored = clamp(a.bored + 0.22);
}
/** Quickly home again, to think about it. */
function* back(a: Agent): Script { const h = refuge(a); if (h && a.cover < 0.85) { h.users.add(a.id); a.packed = true; try { yield* a.go(h.pos.clone(), { gait: 'run' }); yield* a.pose('peek', a.hub.rng.range(2, 5), { look: a.hub.offer.active ? a.hub.offer.pos : a.hub.player.pos }); } finally { a.packed = false; a.leave(); } } a.bored = clamp(a.bored + 0.08); }

/** Eating what you gave: off with it at first, in time right beside you. */
export function* enjoyTreat(a: Agent): Script {
  const { hub } = a, r = hub.rng, spot = new Vector3(); a.mouthful = 1;
  try {
    if (!dares(a, 'beside') && hub.nav(a.zone)) { const h = refuge(a); if (h && a.cover < 0.85) { h.users.add(a.id); yield* a.go(h.pos.clone(), { gait: 'run', as: 'carry', holding: 'treat' }); } else if (quietSpot(a, spot)) yield* a.go(spot, { gait: 'run', as: 'carry', holding: 'treat' }); } else gain(a, 0.006);
    const secs = r.range(4.5, 8); a.set('eat', { holding: 'treat', power: 0.8, dur: secs }); let beat = 0; yield (dt) => { if ((beat -= dt) <= 0) { beat = 0.34; hub.sound('chew', a.body.pos, 0.45, 1.15); } return a.act.t >= secs; }; swallow(a, 0.15);
    yield* a.pose('sniff', r.range(0.8, 1.6), { look: hub.offer.active ? hub.offer.pos : null }); if (r.chance(0.35)) yield* a.pose('groomFace', r.range(1.5, 3.5), { power: 0.5 });
  } finally { a.mouthful = 0; a.leave(); }
}

/** Being stroked, and liking it. */
export function* stroked(a: Agent, still: () => boolean): Script {
  const r = a.hub.rng; let joy = 0; a.set('rest', { power: 0.2 }); yield () => a.act.t > 0.8 || still();
  while (!still()) { joy = a.rt.mood.joy; const id = joy > 0.62 && dares(a, 'climb') ? (r.chance(0.6) ? 'brux' : 'flop') : 'rest', secs = r.range(2.5, 5); a.set(id, { power: joy, dur: secs }); let beat = 0; yield (dt) => { if (id === 'brux' && (beat -= dt) <= 0) { beat = 0.4; a.hub.sound('brux', a.body.pos, 0.8, 1); } return still() || a.act.t >= secs; }; }
  yield* a.pose('sniff', r.range(0.8, 1.6), { look: a.hub.player.pos });
}
/** Leaning in from the bars toward somebody it is glad to see. */
export function* visitYou(a: Agent, near: (out: Vector3) => boolean): Script {
  const { hub } = a, r = hub.rng, at = new Vector3(); if (!near(at) || !(yield* a.go(at, { gait: r.chance(0.6) ? 'trot' : 'walk' }))) return; yield* a.turn(t.copy(hub.player.pos).setY(a.body.pos.y)); a.metAt = hub.clock; a.gaze(hub.player.pos, 4);
  for (let i = 0, n = r.int(1, 3); i < n; i++) { const up = r.chance(0.6), k = a.learner.begin('free', up ? 'stand' : 'beg', hub.clock); try { yield* a.pose(up ? 'rearUp' : 'beg', r.range(1.4, 3.4), { look: hub.player.pos, power: 0.7 }); } finally { a.learner.finish(k, 0.6, hub.clock); } yield* a.sniff(r.range(0.8, 1.8), hub.player.pos); if (a.zone === 'maze') break; }
  a.bored = clamp(a.bored + 0.34); a.needs.curiosity = clamp(a.needs.curiosity - 0.1); a.needs.company = clamp(a.needs.company - 0.08 * a.trust);
}

// ─────────────────────────────── in your hands
export function* inHand(a: Agent): Script {
  const { hub } = a, r = hub.rng;
  for (;;) {
    if (a.fear > 0.45) { if (r.chance(0.35)) hub.sound('squeak', a.body.pos, 0.7 * a.fear + 0.2, 1.1); yield* a.pose('held', r.range(0.8, 1.8), { power: a.fear }); continue; }
    const k = r(), kind = dares(a, 'climb'); if (kind && a.rt.mood.joy > 0.55 && k < 0.3) { a.set('brux', { power: 0.6 }); let beat = 0; const s = r.range(2.5, 5); yield (dt) => { if ((beat -= dt) <= 0) { beat = 0.4; hub.sound('brux', a.body.pos, 0.8, 1); } return a.act.t > s; }; } else if (dares(a, 'beside') && k < 0.45) yield* a.pose('groomFace', r.range(2, 4.5), { power: 0.5 }); else if (kind && k < 0.58) yield* a.pose('allogroom', r.range(2, 4), { power: 0.4 }); else yield* a.pose('held', r.range(2, 5), { power: 0.25 });
  }
}
export function* onShoulder(a: Agent): Script {
  const { hub } = a, r = hub.rng;
  for (;;) { const k = r(); if (k < 0.5) yield* a.pose('ride', r.range(3, 7), { power: 0.3 }); else if (k < 0.72) yield* a.sniff(r.range(1.2, 3)); else if (k < 0.86) yield* a.pose('groomFace', r.range(2, 5), { power: 0.5 }); else if (a.rt.mood.joy > 0.45) { a.set('brux', { power: 0.6 }); const s = r.range(3, 6); let beat = 0; yield (dt) => { if ((beat -= dt) <= 0) { beat = 0.4; hub.sound('brux', a.body.pos, 0.8, 1); } return a.act.t > s; }; } else yield* a.pose('allogroom', r.range(1.5, 3), { power: 0.3 }); }
}
/** Down again: get the bearings, shake the hand off the fur, look for the others. */
export function* setDown(a: Agent): Script {
  const r = a.hub.rng; yield () => !a.mover.busy; if (a.fear > 0.35) { yield* flee(a); return; } yield* a.sniff(r.range(0.8, 1.8)); a.dirt = clamp(a.dirt + 0.25 * (1.1 - a.trust)); if (r.chance(0.5)) yield* a.pose('groomFlank', r.range(2.5, 6), { side: r.chance(0.5) ? 1 : -1 });
}
