import { Vector3 } from 'three';
import { TREAT, type Agent, type GoOpts, type Script } from './agent';
import { munch, swallow } from './daily';
import { remember } from './memory';
import { claim, quietSpot, refuge } from './places';
import { SMELL } from './scent';
import { SIGHT } from '../sim/care';
import { DEED, deedsOf } from '../sim/diary';
import { clamp, len, wrap } from './util';

/** The ladder of trust, from watching out of the nest to riding on your shoulder. */
export const STEPS = ['hide', 'sniff', 'take', 'beside', 'climb', 'ride'] as const;
export type Step = (typeof STEPS)[number];
const FROM = [0, 0.17, 0.3, 0.44, 0.58, 0.74];
/** What a rat dares right now: trust, its nature, and the state of its nerves. */
export function nerve(a: Agent): number {
  return a.trust + 0.1 * (a.rat.personality.bold - 0.5) - 0.3 * Math.max(0, a.fear - 0.12);
}
export function stepOf(a: Agent): Step {
  const t = nerve(a);
  let i = 0;
  while (i < 5 && t >= FROM[i + 1]!) i++;
  return STEPS[i]!;
}
export const dares = (a: Agent, s: Step): boolean => nerve(a) >= FROM[STEPS.indexOf(s)]!;

/** Good moments add up slowly; many in a row count for less than a few now and again. `most`: no further than that by this alone. */
export function gain(a: Agent, by: number, most = 1): void {
  const t = a.rat.trust;
  if (t >= most) return;
  a.rat.trust = clamp(
    t + by * a.fresh * Math.pow(1 - t, 0.8) * (0.75 + 0.3 * a.rat.personality.bold + 0.3 * a.rat.personality.social) * (1 - 0.5 * a.fear),
    0,
    most,
  );
  a.fresh = Math.max(0.12, a.fresh * (1 - Math.min(0.09, by * 4)));
}
/** It did this with you, and will tell: for the diary, and for a judge who has to pick it up one day. */
export function did(a: Agent, what: keyof typeof DEED): void {
  const { marks } = a.hub.state,
    key = deedsOf(a.id);
  marks[key] = (marks[key] ?? 0) | DEED[what];
  a.rat.handled += what === 'smelt' ? 0.25 : what === 'held' ? 1 : 0.5;
}
/** Frights go deep, deepest where little trust had grown yet. */
export function lose(a: Agent, by: number): void {
  a.rat.trust = clamp(a.rat.trust - by * (1.15 - 0.5 * a.rat.trust) * (1.2 - 0.4 * a.rat.personality.calm));
}
export function scare(a: Agent, by: number): void {
  a.rat.scares++;
  lose(a, by);
  remember(a, 'danger', a.body.pos, 0.25);
}

// ─────────────────────────────── fright
/** Start, freeze, run for cover, sit still, peep out, and in the end go on as before. */
export function* flee(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    f = a.fear,
    p = a.rat.personality,
    inside = a.cover > 0.85 && a.body.up.y > 0.8;
  yield* a.pose('startle', 0.28, { power: clamp(f + 0.2) });
  if (f > 0.5) remember(a, 'danger', a.body.pos, 0.3 * f);
  if (f < 0.8 || r.chance(0.3)) yield* a.pose('freeze', r.range(0.4, 1 + 2 * (1 - p.bold)), { power: f });
  if (!inside && a.fear > 0.22 + 0.2 * p.bold) {
    const h = refuge(a);
    if (h) {
      const at = claim(a, h);
      a.packed = true;
      try {
        yield* a.go(at, { gait: 'flee' });
        yield* a.pose('freeze', r.range(1, 3), { power: a.fear });
        yield* peekOut(a);
      } finally {
        a.packed = false;
        a.leave();
      }
      return;
    }
  }
  yield* peekOut(a);
}
/** Nose out, listen, back a little, and out again when nothing stirs. */
export function* peekOut(a: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  for (let i = 0; i < 8 && a.fear > 0.16; i++) {
    yield* a.pose(r.chance(0.7) ? 'peek' : 'freeze', r.range(1.5, 4), {
      look: hub.player.stir > 0.05 || a.wary > 0.2 ? hub.player.pos : null,
      power: 0.4,
    });
    if (r.chance(0.35)) yield* a.sniff(r.range(0.8, 1.8));
  }
}
/** Keeping out of sight while you are about: in the nest, nose at the hole. */
export function* hide(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    h = refuge(a);
  a.packed = true;
  try {
    if (h && a.cover < 0.85) {
      if (!(yield* a.go(claim(a, h), { gait: a.wary > 0.5 ? 'run' : 'trot' }))) return;
    } else if (h && h.pos.distanceTo(a.body.pos) < 0.2) claim(a, h);
    if (a.berth) yield* a.turnYaw(a.berth.yaw);
    else if (h && Math.abs(h.focus.x - a.body.pos.x) + Math.abs(h.focus.z - a.body.pos.z) > 0.03) yield* a.turn(h.focus);
    for (let i = 0, n = r.int(2, 5); i < n; i++) {
      const k = r();
      if (k < 0.55) yield* a.pose('peek', r.range(2, 5), { look: hub.player.pos, power: 0.5 });
      else if (k < 0.75) yield* a.sniff(r.range(1, 2.5), hub.player.pos);
      else if (k < 0.88) yield* a.pose('groomFace', r.range(2, 5), { power: 0.4 });
      else yield* a.pose('rest', r.range(3, 7), { power: 0.2 });
    }
  } finally {
    a.packed = false;
    a.leave();
  }
}

/** Of those awake here, is this the one with the least nerve? (By nature, not by the fright of the moment.) */
export function mostTimid(a: Agent): boolean {
  const own = a.trust + 0.1 * a.rat.personality.bold;
  for (const o of a.hub.list)
    if (o !== a && o.zone === a.zone && !o.asleep && o.days >= 21 && o.trust + 0.1 * o.rat.personality.bold < own) return false;
  return true;
}
/** Does this one slip away when somebody comes up to the cage? Of a group only the most timid, now and then, while the others look on. */
export const slipsAway = (a: Agent): boolean => mostTimid(a) && a.hub.rng.chance(0.6);
/**
 * Somebody they hardly know comes up to the cage. Everything stops for a moment; then one makes for the nest and watches from the hole,
 * and another cannot help it and comes to see, low and long, ready to turn back at any step.
 */
export function* visitor(a: Agent, away: boolean, near: (out: Vector3) => boolean): Script {
  const { hub } = a,
    r = hub.rng,
    you = hub.player.pos,
    at = new Vector3();
  yield () => !a.mover.busy;
  yield* a.pose('freeze', r.range(0.6, 1.5), { look: you, power: 0.4 });
  a.hold = 1;
  if (away) {
    a.startle(0.12);
    yield* hide(a);
    return;
  }
  yield* a.sniff(r.range(0.8, 1.8), you, 1);
  if (!near(at)) return;
  for (let i = 0; i < 3; i++) {
    // Closer in goes: a few creeping steps, stretch, listen.
    const left = at.distanceTo(a.body.pos);
    if (left > 0.05 && !(yield* a.go(at, { gait: i ? 'amble' : 'creep', near: i < 2 ? left * 0.45 : 0, look: you }))) return;
    yield* a.turn(t.copy(you).setY(a.body.pos.y));
    yield* r.chance(0.6) ? a.sniff(r.range(1, 2.4), you, 1) : a.pose('rearUp', r.range(1.4, 2.8), { look: you, power: 0.8 });
    if (hub.player.speed > 0.5) {
      a.startle(0.25);
      yield* hide(a);
      return;
    }
  }
  if (!a.asleep) gain(a, 0.004, SIGHT);
  a.needs.curiosity = clamp(a.needs.curiosity - 0.15);
}

// ─────────────────────────────── your hand
/** So far to either side of where thumb and forefinger open to a face gets between them (rad). */
const GAP = 0.6;
/** Where to stand to reach the hand, on this level; false when it is out of reach from here. */
function handSpot(a: Agent, hand: Vector3, off: number, out: Vector3, right = true): boolean {
  if (!a.hub.nav(a.zone)) return false;
  const { pos, open } = a.hub.offer,
    way = Math.atan2(a.body.pos.x - hand.x, a.body.pos.z - hand.z);
  if (right && hand === pos && open.lengthSq()) {
    // From where it can be had, as little round as that takes, or on to the other side of the gap when something stands there.
    const gap = Math.atan2(open.x, open.z),
      past = clamp(wrap(way - gap), -GAP, GAP);
    for (const k of [1, 0, -1]) if (stands(a, hand, gap + k * past, off, out) && len(out.x - hand.x, out.z - hand.z) > 0.88 * off) return true;
  }
  return stands(a, hand, way, off, out);
}
/** By how much (rad) it is on the wrong side of a treat that is held out: that is not to be had through the knuckles or from under the wrist. */
function wrong(a: Agent, hand: Vector3): number {
  const { pos, open } = a.hub.offer;
  if (hand !== pos || !open.lengthSq()) return 0;
  return Math.max(0, Math.abs(wrap(Math.atan2(a.body.pos.x - hand.x, a.body.pos.z - hand.z) - Math.atan2(open.x, open.z))) - GAP);
}
/** The place on one side of it. */
function stands(a: Agent, hand: Vector3, way: number, off: number, out: Vector3): boolean {
  const { hub } = a,
    h = hub.hit;
  out.set(Math.sin(way) * off, 0, Math.cos(way) * off).add(hand);
  out.y = Math.min(hand.y, a.body.pos.y + 0.3);
  if (!hub.world.project(out, a.zone, h, 0.26)) return false;
  if (hand.y - h.pos.y > 0.2 * a.size + 0.06 || hand.y < h.pos.y - 0.08) return false;
  if (len(h.pos.x - hand.x, h.pos.z - hand.z) > 0.2) return false;
  out.copy(h.pos);
  return true;
}
const t = new Vector3();
export const handInReach = (a: Agent): boolean => handSpot(a, a.hub.offer.pos, 0.1 * a.size, t);
/** Has it noticed the hand: by smell, or by eye from close up? */
export function smelt(a: Agent): boolean {
  const o = a.hub.offer,
    d = o.pos.distanceTo(a.body.pos);
  if (d > 1.3) return false;
  return d < 0.3 || a.hub.scents.smell(a.zone, SMELL.player, a.body.pos.x, a.body.pos.z) > 0.12 || (d < 0.9 && (o.speed > 0.08 || a.trust > 0.3));
}
/** How long it waits with its mouth at the treat for you to let go. */
export const TREAT_WAIT = 1.4;

/** Treats eaten lately (0..1) from which on it has had enough. */
export const STUFFED = 0.85;
/** What a rat puts down, or breaks off, for something better. */
const DROPS = new Set([
  'eat',
  'drink',
  'groom',
  'rest',
  'explore',
  'investigate',
  'search',
  'dig',
  'chew',
  'ball',
  'greet',
  'follow',
  'idle',
  'visitYou',
  '',
]);
/** A treat that hangs still within a few steps: one that is at ease with you leaves its pellet or its washing for that, as any rat does for something sweeter. */
export function lured(a: Agent): boolean {
  const o = a.hub.offer;
  return (
    o.active &&
    o.what === 'treat' &&
    o.speed < 0.15 &&
    DROPS.has(a.goal) &&
    !a.asleep &&
    a.hub.clock - o.since > 0.8 &&
    a.full < STUFFED &&
    a.bored < 0.3 &&
    a.fear < 0.2 &&
    dares(a, 'take') &&
    o.pos.distanceTo(a.body.pos) < 0.4 &&
    smelt(a) &&
    handInReach(a)
  );
}

/** Meeting your hand, each rat as far as it dares. */
export function* meetHand(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    o = hub.offer,
    at = new Vector3(),
    // A treat that hangs there quite still for a while is more than most noses can resist: for once it dares a step more than usual.
    tempted =
      o.what === 'treat' &&
      o.speed < 0.1 &&
      hub.clock - o.since > 5 &&
      a.fear < 0.25 &&
      a.trust > 0.08 &&
      stepOf(a) === 'hide' &&
      r.chance(0.25 + 0.5 * a.rat.personality.food),
    step = tempted ? 'sniff' : stepOf(a),
    there = (): boolean => !o.active || o.speed > 0.7;
  a.metAt = hub.clock;
  if (step === 'hide') {
    if (a.cover < 0.6 && a.bored < 0.3) {
      yield* a.pose('freeze', r.range(0.6, 1.8), { look: o.pos, power: 0.6 });
      a.startle(0.3);
      yield* hide(a);
      return;
    }
    yield* a.turn(o.pos);
    yield* a.pose('peek', r.range(2.5, 6), { look: o.pos, power: 0.5 });
    if (o.active && o.speed < 0.12) gain(a, 0.005);
    // Nothing happens? It goes on listening, or gets on with things.
    if (r.chance(0.4)) yield* a.sniff(r.range(1, 2.6), o.pos);
    else if (r.chance(0.3)) yield* a.pose('groomFace', r.range(1.5, 4), { power: 0.4 });
    a.bored = clamp(a.bored + 0.09);
    return;
  }
  if (!handSpot(a, o.pos, 0.112 * a.size, at)) {
    yield* a.turn(o.pos);
    a.gaze(o.pos, 3);
    yield* dares(a, 'take') ? a.pose('beg', r.range(1.5, 3), { look: o.pos }) : a.pose('rearUp', r.range(1.2, 2.4), { look: o.pos });
    a.bored = clamp(a.bored + 0.1);
    return;
  }
  // The shy ones come in stages: a few steps, stretch, sniff the air.
  if (!dares(a, 'beside')) {
    if (!(yield* a.go(at, { gait: step === 'sniff' ? 'creep' : 'amble', near: 0.12, until: there }))) return;
    if (!o.active) return;
    yield* a.pose('sniff', r.range(0.8, 2.2), { look: o.pos, power: 1 });
    if (step === 'sniff' && r.chance(0.3)) {
      yield* a.pose('freeze', r.range(0.4, 1.1));
    }
  }
  const how = { gait: dares(a, 'beside') ? 'trot' : 'creep', until: there } as const;
  // (Where there is no way round to it, it comes as near as it can.)
  if (!(yield* stepTo(a, at, o.pos, how)) && !(handSpot(a, o.pos, 0.112 * a.size, at, false) && (yield* stepTo(a, at, o.pos, how)))) return;
  if (!o.active) return;
  yield* a.turn(o.pos, 5);
  // A rat that knows you takes the treat almost in passing.
  const keen = o.what === 'treat' && dares(a, 'beside');
  yield* a.pose('sniff', keen ? r.range(0.12, 0.4) : r.range(0.7, step === 'sniff' ? 2.4 : 1.3), { look: o.pos, power: 1 });
  if (!o.active) return;
  gain(a, 0.013);
  did(a, 'smelt');
  a.learner.habituate('hand', 0.1);
  // One that has had its fill sniffs at it and lets it be.
  const wants = o.what === 'treat' && (a.full < STUFFED || r.chance(0.2)) && (dares(a, 'take') || r.chance(0.2 + 0.4 * a.rat.personality.food));
  if (wants) {
    yield* squareUp(a, o.pos, 0.114);
    if (!o.active) return;
    const asked = hub.clock;
    a.set('take', { look: o.pos, power: 0.7 });
    hub.bus.emit('reach', { id: a.id, what: 'treat' });
    yield () => (a.look.copy(o.pos), !o.active || hub.clock - asked > TREAT_WAIT);
    if (a.goal === 'hand') {
      a.bored = clamp(a.bored + 0.15);
      if (step === 'sniff') yield* back(a);
    }
    return;
  }
  if (step === 'sniff' || step === 'take') {
    yield* back(a);
    return;
  }
  if (dares(a, 'climb') && o.what === 'hand' && o.active && r.chance(0.75)) {
    const asked = hub.clock;
    a.set('stand', { look: o.pos, power: 0.8 });
    hub.bus.emit('reach', { id: a.id, what: 'hand' });
    yield () => !o.active || hub.clock - asked > TREAT_WAIT;
  }
  if (o.active && dares(a, 'climb')) yield* a.pose('allogroom', r.range(2.5, 6), { look: o.pos, power: 0.5 });
  else if (o.active) yield* a.pose('sniff', r.range(1.5, 3), { look: o.pos });
  a.bored = clamp(a.bored + (o.what === 'treat' ? 0.4 : 0.22));
}
/**
 * To a place before the hand (or whatever lies at `face`). Right beside it a rat shuffles there, sideways or back, its face to the hand all the
 * while: on a way as short as that it would walk past, and turn its head through the fingers.
 */
function* stepTo(a: Agent, to: Vector3, face: Vector3, how: GoOpts): Script<boolean> {
  const { body, mover } = a,
    far = to.distanceTo(body.pos);
  if (far > 0.08) return yield* a.go(to, how);
  if (far > 0.01) {
    toward.subVectors(face, to);
    toward.addScaledVector(body.up, -toward.dot(body.up)).normalize();
    mover.settle(to, toward, body.up, 0.3 + 10 * far);
    yield () => !mover.shifting;
  }
  return true;
}
const toward = new Vector3();
/**
 * A step up or back and round to it, until `to` lies or hangs before its mouth, `off` body sizes ahead of its middle: what is under its chest or
 * beside its cheek no rat takes hold of.
 */
export function* squareUp(a: Agent, to: Vector3, off: number): Script {
  const { body, size } = a;
  for (let k = 0; k < 2; k++) {
    const dx = to.x - body.pos.x,
      dz = to.z - body.pos.z,
      ahead = (dx * body.fwd.x + dz * body.fwd.z) / size,
      side = Math.abs(dx * body.fwd.z - dz * body.fwd.x) / size;
    if (ahead > off - 0.019 && ahead < off + 0.036 && side < 0.025 && wrong(a, to) < 0.3) return;
    if (!handSpot(a, to, off * size, t)) return;
    yield* stepTo(a, t, to, { gait: 'creep' });
    yield* a.turn(to, 5);
  }
}
/** Quickly home again, to think about it. */
function* back(a: Agent): Script {
  const h = refuge(a);
  if (h && a.cover < 0.85) {
    const at = claim(a, h);
    a.packed = true;
    try {
      yield* a.go(at, { gait: 'run' });
      yield* a.pose('peek', a.hub.rng.range(2, 5), { look: a.hub.offer.active ? a.hub.offer.pos : a.hub.player.pos });
    } finally {
      a.packed = false;
      a.leave();
    }
  }
  a.bored = clamp(a.bored + 0.08);
}

/** Eating what you gave: off with it at first, in time right beside you. */
export function* enjoyTreat(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    spot = new Vector3();
  a.take('treat', TREAT);
  try {
    if (!dares(a, 'beside') && hub.nav(a.zone)) {
      const h = refuge(a);
      if (h && a.cover < 0.85) {
        yield* a.go(claim(a, h), { gait: 'run', as: 'carry' });
      } else if (quietSpot(a, spot)) yield* a.go(spot, { gait: 'run', as: 'carry' });
    } else {
      gain(a, 0.006);
      if (hub.nav(a.zone)) did(a, 'beside');
    }
    yield* munch(a, r.range(3.5, 6));
    swallow(a, 0.15);
    if (a.asked) return;
    yield* a.pose('sniff', r.range(0.8, 1.6), { look: hub.offer.active ? hub.offer.pos : null });
    if (r.chance(0.35)) yield* a.pose('groomFace', r.range(1.5, 3.5), { power: 0.5 });
  } finally {
    a.letGo();
    a.leave();
  }
}

/** Being stroked, and liking it. */
export function* stroked(a: Agent, still: () => boolean): Script {
  const r = a.hub.rng;
  let joy = 0;
  a.set('rest', { power: 0.2 });
  yield () => a.act.t > 0.8 || still();
  while (!still()) {
    joy = a.rt.mood.joy;
    const id = joy > 0.62 && dares(a, 'climb') ? (r.chance(0.6) ? 'brux' : 'flop') : 'rest',
      secs = r.range(2.5, 5);
    a.set(id, { power: joy, dur: secs });
    let beat = 0;
    yield dt => {
      if (id === 'brux' && (beat -= dt) <= 0) {
        beat = 0.4;
        a.hub.sound('brux', a.body.pos, 0.8, 1);
      }
      return still() || a.act.t >= secs;
    };
  }
  yield* a.pose('sniff', r.range(0.8, 1.6), { look: a.hub.player.pos });
}
/** Leaning in from the bars toward somebody it is glad to see. */
export function* visitYou(a: Agent, near: (out: Vector3) => boolean): Script {
  const { hub } = a,
    r = hub.rng,
    at = new Vector3();
  if (!near(at) || !(yield* a.go(at, { gait: r.chance(0.6) ? 'trot' : 'walk' }))) return;
  yield* a.turn(t.copy(hub.player.pos).setY(a.body.pos.y));
  a.metAt = hub.clock;
  a.gaze(hub.player.pos, 4);
  for (let i = 0, n = r.int(1, 3); i < n; i++) {
    const up = r.chance(0.6),
      k = a.learner.begin('free', up ? 'stand' : 'beg', hub.clock);
    try {
      yield* a.pose(up ? 'rearUp' : 'beg', r.range(1.4, 3.4), { look: hub.player.pos, power: 0.7 });
    } finally {
      a.learner.finish(k, 0.6, hub.clock);
    }
    yield* a.sniff(r.range(0.8, 1.8), hub.player.pos);
    if (a.zone === 'maze') break;
  }
  a.bored = clamp(a.bored + 0.34);
  a.needs.curiosity = clamp(a.needs.curiosity - 0.1);
  a.needs.company = clamp(a.needs.company - 0.08 * a.trust);
}

// ─────────────────────────────── in your hands
export function* inHand(a: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  for (;;) {
    if (a.fear > 0.45) {
      if (r.chance(0.35)) hub.sound('squeak', a.body.pos, 0.7 * a.fear + 0.2, 1.1);
      yield* a.pose('held', r.range(0.8, 1.8), { power: a.fear });
      continue;
    }
    const k = r(),
      kind = dares(a, 'climb');
    if (kind && a.rt.mood.joy > 0.55 && k < 0.3) {
      a.set('brux', { power: 0.6 });
      let beat = 0;
      const s = r.range(2.5, 5);
      yield dt => {
        if ((beat -= dt) <= 0) {
          beat = 0.4;
          hub.sound('brux', a.body.pos, 0.8, 1);
        }
        return a.act.t > s;
      };
    } else if (dares(a, 'beside') && k < 0.45) yield* a.pose('groomFace', r.range(2, 4.5), { power: 0.5 });
    else if (kind && k < 0.58) yield* a.pose('allogroom', r.range(2, 4), { power: 0.4 });
    else yield* a.pose('held', r.range(2, 5), { power: 0.25 });
  }
}
export function* onShoulder(a: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  for (;;) {
    const k = r();
    if (k < 0.5) yield* a.pose('ride', r.range(3, 7), { power: 0.3 });
    else if (k < 0.72) yield* a.sniff(r.range(1.2, 3));
    else if (k < 0.86) yield* a.pose('groomFace', r.range(2, 5), { power: 0.5 });
    else if (a.rt.mood.joy > 0.45) {
      a.set('brux', { power: 0.6 });
      const s = r.range(3, 6);
      let beat = 0;
      yield dt => {
        if ((beat -= dt) <= 0) {
          beat = 0.4;
          hub.sound('brux', a.body.pos, 0.8, 1);
        }
        return a.act.t > s;
      };
    } else yield* a.pose('allogroom', r.range(1.5, 3), { power: 0.3 });
  }
}
/** Down again: get the bearings, shake the hand off the fur, look for the others. */
export function* setDown(a: Agent): Script {
  const r = a.hub.rng;
  yield () => !a.mover.busy;
  if (a.fear > 0.35) {
    yield* flee(a);
    return;
  }
  yield* a.sniff(r.range(0.8, 1.8));
  a.dirt = clamp(a.dirt + 0.25 * (1.1 - a.trust));
  if (r.chance(0.5)) yield* a.pose('groomFlank', r.range(2.5, 6), { side: r.chance(0.5) ? 1 : -1 });
}
