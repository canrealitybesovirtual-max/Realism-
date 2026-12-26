import { Vector3 } from 'three';
import type { Affordance } from '../core/types';
import { foodPerDay, waterPerDay } from '../sim/care';
import { bedOf, nestling } from '../sim/diary';
import type { Agent, Script } from './agent';
import { openSpot, roomFor } from './crowd';
import { isNursing, nursery, pupsOf } from './family';
import { aware, remember } from './memory';
import { HUNGER_RISE, THIRST_RISE } from './needs';
import { BALL, bedmate, besideOthers, claim, NO, best, quietSpot, wander } from './places';
import { clamp, ramp, toward } from './util';

/** Rates of `World.use`: grams and millilitres per second. */
const GRAMS = 0.018,
  ML = 0.032;
const q = new Vector3();

// ─────────────────────────────── little things in between
/** What a rat does while it does nothing: scan, sniff, scratch an itch, shift. Never twice the same for long. */
export function* fidget(a: Agent): Script {
  const r = a.hub.rng,
    k = r();
  if (k < 0.34) yield* a.pose('idle', r.range(2.2, 5.5), { power: 0.35 });
  else if (k < 0.72) yield* a.pose('sniff', r.range(2.2, 5.5), { power: r.range(0.4, 0.9) });
  else if (k < 0.8) yield* scratch(a);
  else if (k < 0.93 && a.body.up.y > 0.9) yield* a.pose('rearUp', r.range(2, 4.5), { power: r.range(0.4, 0.8) });
  else yield* a.turn(new Vector3(r.range(-1, 1), 0, r.range(-1, 1)).add(a.body.pos), 2.5);
}
export function* scratch(a: Agent): Script {
  const r = a.hub.rng;
  a.set('scratch', { power: r.range(0.6, 1), side: r.chance(0.5) ? 1 : -1, dur: r.range(1.8, 3.4) });
  let beat = 0;
  yield dt => {
    if ((beat -= dt) <= 0) {
      beat = 0.35;
      a.hub.sound('scratch', a.body.pos, 0.8, 1);
    }
    return a.act.t >= a.act.dur;
  };
}

// ─────────────────────────────── food and water
export const foodPick = (a: Agent): Affordance | null =>
  best(a, 'food', (o, d) => (o.value() <= 0.004 && a.body.pos.distanceTo(o.focus) < 0.25 ? NO : aware(a, o) < 0.15 ? NO : aware(a, o) - 0.35 * d));
export const waterPick = (a: Agent): Affordance | null =>
  best(a, 'water', (o, d) => (aware(a, o) < 0.15 ? NO : aware(a, o) - 0.35 * d - (o.value() <= 0.001 ? 0.5 : 0)));

/** Grams swallowed take hunger down so that a day's ration balances a day's appetite. */
export function swallow(a: Agent, grams: number): void {
  const day = Math.max(2, foodPerDay(a.hub.state, a.rat));
  a.needs.hunger = clamp(a.needs.hunger - (grams * (HUNGER_RISE + 0.21)) / day);
  a.lastMeal = a.hub.state.time.bio;
  a.ateAt = a.hub.clock;
}

/** Eats up what is in its paws in one go. */
export function* munch(a: Agent, secs: number): Script {
  const all = a.mouthful;
  let beat = 0;
  a.set('eat', { power: 0.8, dur: secs });
  yield dt => {
    a.mouthful = Math.max(0, a.mouthful - (all / secs) * dt);
    if ((beat -= dt) <= 0) {
      beat = 0.34;
      a.hub.sound('chew', a.body.pos, 0.45, 1.15);
    }
    return a.act.t >= secs;
  };
  a.mouthful = 0;
}
/** Sit back on the haunches and eat what is in the paws, with pauses to look about. */
export function* eatHeld(a: Agent): Script {
  const r = a.hub.rng,
    all = a.mouthful;
  if (all <= 0) return;
  yield* a.faceIn();
  // Real chewing speed at real time; a quick but unhurried nibble when hours run by.
  const treat = a.food === 'treat',
    secs = treat ? r.range(5, 9) : Math.max(r.range(5, 8) * Math.max(0.6, a.hub.short), all / GRAMS / a.hub.pace);
  let left = secs,
    beat = 0;
  while (left > 0.2 && a.mouthful > 0) {
    const bite = Math.min(left, r.range(9, 22));
    a.set('eat', { power: r.range(0.5, 0.85), dur: bite });
    yield dt => {
      const g = Math.min(a.mouthful, (all / secs) * dt);
      a.mouthful -= g;
      swallow(a, treat ? g * 0.25 : g);
      if ((beat -= dt) <= 0) {
        beat = 0.36;
        a.hub.sound('chew', a.body.pos, 0.45, 1.1);
      }
      return a.act.t >= bite;
    };
    left -= bite;
    if (left > 2) yield* r.chance(0.6) ? a.pose('sniff', r.range(2, 3.6), { power: 0.4 }) : a.pose('idle', r.range(2, 3.2), { power: 0.3 });
  }
  a.mouthful = 0;
}
/** Nose in over the rim and down among the pellets, till one is between its teeth. */
function* rummage(a: Agent, bowl: Affordance): Script {
  const at = new Vector3().subVectors(a.body.pos, bowl.focus).setY(0).setLength(0.022).add(bowl.focus);
  // (The heap goes down as it is eaten.)
  at.y -= 0.02 * (1 - bowl.value());
  yield* a.pose('eat', a.hub.rng.range(0.7, 1.4), { look: at, power: 0.6 });
}
export function* eat(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    first = foodPick(a);
  if (!first) return;
  const n = a.needs,
    start = n.hunger,
    enough = Math.max(0.06, start - r.range(0.18, 0.32)),
    k = Math.max(0.5, hub.short);
  let got = 0;
  try {
    for (let bite = 0; bite < 4 && n.hunger > (bite ? enough : 0); bite++) {
      const bowl = bite ? foodPick(a) : first;
      if (!bowl || !(yield* a.visit(bowl, { gait: n.hunger > 0.6 ? 'trot' : 'walk' }))) break;
      yield* a.pose('sniff', r.range(0.4, 0.9), { look: bowl.focus, power: 0.7 });
      yield* rummage(a, bowl);
      const want = clamp(r.range(0.55, 1.15) * Math.cbrt(a.rat.weight / 0.3), 0.15, 1.6),
        has = hub.live ? hub.world.use(bowl, a.id, want / GRAMS, hub.state) : want;
      if (has < 0.05) {
        remember(a, 'food', bowl.focus, -0.12);
        a.shun(bowl);
        yield* a.pose('sniff', r.range(1.5, 3), { look: bowl.focus, power: 0.9 });
        break;
      }
      remember(a, 'food', bowl.focus, 0.25);
      a.take('pellet', has);
      got += has;
      // Pellets are often taken somewhere quieter, more so with others about.
      const others = hub.list.some(o => o !== a && o.zone === a.zone && o.body.pos.distanceTo(a.body.pos) < 0.3),
        spot = new Vector3();
      if (r.chance((0.35 + (others ? 0.3 : 0) + 0.25 * a.wary) * k) && quietSpot(a, spot)) {
        a.leave();
        yield* a.go(spot, { gait: 'trot', as: 'carry' });
        if (nestling(hub.state, a.rat.pos, a.zone) === 'nest box') hub.state.marks['stash'] = hub.state.time.bio;
      }
      yield* eatHeld(a);
      if (n.hunger > enough && r.chance(0.5 * k)) yield* a.pose('groomFace', r.range(1.6, 3.2), { power: 0.5 });
    }
    if (got > 0 && start - n.hunger > 0.02) {
      a.leave();
      yield* a.pose('groomFace', r.range(6, 14) * k, { power: 0.7 });
      a.dirt = Math.max(0, a.dirt - 0.12);
      if (r.chance(0.3 * k)) yield* a.pose('groomFlank', r.range(4, 8), { side: r.chance(0.5) ? 1 : -1 });
    }
  } finally {
    a.letGo();
    a.leave();
  }
}

export function* drink(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = waterPick(a);
  if (!w) return;
  const n = a.needs;
  try {
    if (!(yield* a.visit(w, { gait: n.thirst > 0.6 ? 'trot' : 'walk' }))) return;
    yield* a.pose('sniff', r.range(0.4, 0.9), { look: w.focus, power: 0.6 });
    const day = waterPerDay(Math.max(3, foodPerDay(hub.state, a.rat))),
      per = (THIRST_RISE + 0.34) / day,
      ml = Math.max(0, n.thirst - r.range(0.05, 0.12)) / per,
      secs = clamp(ml / ML / hub.pace, 7 * Math.max(0.6, hub.short), 75);
    let left = secs,
      dry = false;
    while (left > 0.3 && !dry) {
      const bout = Math.min(left, r.range(7, 16));
      a.set('drink', { look: w.focus, power: 0.7, dur: bout });
      yield dt => {
        const want = (ml / secs) * dt,
          got = hub.live ? hub.world.use(w, a.id, want / ML, hub.state) : want;
        if (got < want * 0.2) dry = true;
        n.thirst = clamp(n.thirst - got * per);
        return dry || a.act.t >= bout;
      };
      left -= bout;
      if (left > 1.5 && !dry)
        yield* r.chance(0.5) ? a.pose('idle', r.range(1.6, 2.8), { power: 0.3 }) : a.pose('sniff', r.range(1.6, 2.8), { power: 0.5 });
    }
    remember(a, 'water', w.focus, dry ? -0.12 : 0.3);
    if (dry) {
      a.shun(w);
      yield* a.pose('sniff', r.range(1, 2), { look: w.focus, power: 0.9 });
    } else if (r.chance(0.6)) {
      // (Off the spout first: somebody else may be waiting.)
      a.leave();
      yield* a.pose('groomFace', r.range(3, 6), { power: 0.5 });
    }
  } finally {
    a.leave();
  }
}

// ─────────────────────────────── sleep
/** Warm, covered, familiar, and best of all already full of friends. A rat that trusts you lies down where you can see it, too. */
export function bedPick(a: Agent): Affordance | null {
  // A mother sleeps where her pups are.
  if (isNursing(a)) return nursery(a, pupsOf(a));
  const hot = a.needs.warmth < 0.12 ? 0.12 : 0,
    shelter = 0.5 - 0.6 * ramp(a.trust, 0.25, 0.7);
  return best(a, 'sleep', (o, d) => {
    let s = 0.55 * o.value() + shelter * Math.min(1, 1.35 * a.hub.coverOf(o)) - 0.22 * d + (a.home === o.id ? 0.18 : 0) + a.hub.rng.range(0, 0.22);
    for (const f of a.hub.list)
      if (f !== a && f.zone === a.zone && (o.users.has(f.id) || (f.asleep && f.body.pos.distanceTo(o.pos) < 0.16))) {
        const like = a.rat.bonds[f.id]?.affinity ?? -0.15;
        s += like < 0.1 ? 1.3 * (like - 0.4) : (like + 0.15) * (0.3 + 0.4 * a.rat.personality.social) - hot;
      }
    return a.wary > 0.4 && a.hub.coverOf(o) < 0.8 ? s - 0.6 : s;
  });
}
/** Rats sleep in a heap: one whose friend lies at the other end of the bed moves up to it. */
function* nestle(a: Agent): Script {
  const mate = bedmate(a),
    to = new Vector3();
  // (Between the walls of a box everyone keeps to its place: they lie side by side as it is.)
  if (a.berth || !mate || mate.mover.busy || mate.body.pos.distanceTo(a.body.pos) < 0.125 * a.size) return;
  besideOthers(a, mate.body.pos, to);
  if (to.distanceTo(mate.body.pos) < 0.13 * a.size) yield* a.go(to, { gait: 'creep' });
}
/** Who lies against it. */
const bedfellow = (a: Agent): Agent | undefined =>
  a.hub.list.find(o => o !== a && o.zone === a.zone && o.packed && o.body.pos.distanceTo(a.body.pos) < 0.13 * a.size);
/** The bed a good friend lies in, if there is one. */
const friendsBed = (a: Agent): Affordance | null =>
  isNursing(a)
    ? null
    : best(a, 'sleep', o => {
        let s = NO;
        for (const f of a.hub.list) if (f !== a && f.asleep && o.users.has(f.id)) s = Math.max(s, a.rat.bonds[f.id]?.affinity ?? NO);
        return s > 0.4 ? s : NO;
      });
/** The last of the way in a bed with walls: into just that place, and round as it is going to lie. */
export function* settleIn(a: Agent): Script {
  const b = a.berth,
    B = a.body,
    h = a.hub.hit;
  if (!b || B.mode !== 'ground' || B.pos.distanceTo(b.pos) > 0.16 || !a.hub.world.project(b.pos, a.zone, h, 0.05)) return;
  const fwd = new Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
  if (B.pos.distanceTo(h.pos) < 0.006 && fwd.angleTo(B.fwd) < 0.06) return;
  const long = 0.3 + 9 * B.pos.distanceTo(h.pos) + 0.45 * fwd.angleTo(B.fwd);
  a.mover.settle(h.pos, fwd, h.normal, long);
  a.set('walk', { power: 0.3 });
  yield () => !a.mover.busy;
}
function* goToBed(a: Agent, bed: Affordance, at: Vector3): Script<boolean> {
  a.leave();
  if (bed.room) at.copy(claim(a, bed, BALL));
  else {
    bed.users.add(a.id);
    besideOthers(a, bed.pos, at);
  }
  a.packed = true;
  if (!(yield* a.go(at, { gait: 'amble' })) && a.body.pos.distanceTo(bed.pos) > 0.12) {
    a.shun(bed);
    return false;
  }
  yield* settleIn(a);
  a.home = bed.id;
  remember(a, 'nest', bed.pos, 0.2);
  return true;
}
export function* sleep(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    at = new Vector3(),
    n = a.needs;
  let bed = bedPick(a);
  try {
    if (bed && !(yield* goToBed(a, bed, at))) return;
    a.packed = true;
    // (In bed nobody is asked to step aside.)
    a.hold = 1;
    // Turn round once or twice, tuck the bedding in, wash, and only then lie down.
    const drowsy = n.sleep > 0.75,
      k = hub.short;
    // (In a box one cannot stretch out or whirl round: it washes, folded up, and curls up where it is.)
    const boxed = a.berth !== null;
    if (!boxed && r.chance(0.7)) {
      a.mover.spin(r.range(2, 6) * (r.chance(0.5) ? 1 : -1), 2.6 * a.brisk + 0.5);
      a.set('walk', { power: 0.3 });
      yield () => !a.mover.busy;
    }
    if (!boxed && !drowsy && r.chance(0.35) && a.days > 30) yield* a.pose('nest', r.range(1.8, 4), { power: 0.5 });
    if (!drowsy && r.chance(0.6)) {
      yield* a.pose('groomFlank', r.range(3, 8) * k, { side: r.chance(0.5) ? 1 : -1, power: 0.5 });
      a.dirt = Math.max(0, a.dirt - 0.12);
    }
    if (!boxed) yield* a.pose('rest', r.range(4, 9) * k, { power: 0.2 });
    // A contented rat grinds its teeth softly as it drifts off.
    if (!boxed && a.rt.mood.joy > 0.2 && a.fear < 0.1 && r.chance(0.4)) yield* brux(a, r.range(2.5, 6) * k);
    yield* nestle(a);
    // (Somebody may have shoved it aside on the way to his own place.)
    yield* settleIn(a);
    a.asleep = true;
    a.sleptAt = hub.clock;
    hub.state.marks[bedOf(a.id)] = hub.state.time.bio;
    // At dusk they get up although they could sleep on; at noon they sleep themselves out.
    const early = r.range(0.06, 0.14),
      rested = (): boolean => n.sleep <= early + 0.2 * hub.lively;
    while (!rested()) {
      const mate = bedfellow(a);
      a.set(a.berth ? 'sleepCurl' : mate ? 'sleepPile' : n.warmth > 0.3 || r.chance(0.6) ? 'sleepCurl' : 'sleepFlat', {
        partner: a.berth ? null : (mate?.id ?? null),
        power: 0.1,
        side: a.berth?.side ?? (r.chance(0.5) ? 1 : -1),
      });
      const until = r.range(85, 190) / Math.pow(hub.pace, 0.1);
      // (Asked to shuffle over, it lies down anew.)
      yield () => a.act.t > until || rested() || (a.act.id === 'rest' && !a.mover.busy);
      if (rested() || a.act.t <= until) continue;
      // Whoever wakes up alone while a friend sleeps elsewhere goes and lies down with it.
      const other = !mate && r.chance(0.6) ? friendsBed(a) : null;
      a.asleep = false;
      if (other && other !== bed && (yield* goToBed(a, other, at))) bed = other;
      if (!(yield* stir(a, bed ? at : a.body.pos.clone()))) break;
      bed?.users.add(a.id);
    }
    a.asleep = false;
    yield* wakeUp(a);
  } finally {
    a.asleep = a.packed = false;
    delete hub.state.marks[bedOf(a.id)];
    a.leave();
  }
}
/** Very old, or worn out: it goes slowly to bed, curls up and sleeps on, for as long as nothing changes for the better. */
export function* lastSleep(a: Agent, better: () => boolean): Script {
  const { hub } = a,
    r = hub.rng,
    // (Out of the light, and not far.)
    bed = best(a, 'sleep', (o, d) => hub.coverOf(o) - 0.3 * d - 0.5 * Math.max(0, o.pos.y - a.body.pos.y));
  try {
    if (bed && !(yield* goToBed(a, bed, new Vector3()))) return;
    a.packed = true;
    yield* a.pose('rest', r.range(4, 7), { power: 0.2 });
    yield* settleIn(a);
    a.asleep = true;
    a.sleptAt = hub.clock;
    hub.state.marks[bedOf(a.id)] = hub.state.time.bio;
    a.set('sleepCurl', { power: 0.1, side: a.berth?.side ?? (r.chance(0.5) ? 1 : -1) });
    yield better;
  } finally {
    a.asleep = a.packed = false;
    delete hub.state.marks[bedOf(a.id)];
    a.leave();
  }
}
/**
 * Rats sleep in short bouts. Every so often one surfaces, lifts its head, sees to some small thing and drops off again: it turns over,
 * scratches, washes, climbs over to the other side of its friend, or goes for a sip and comes back to bed. (False when it cannot get back.)
 */
function* stir(a: Agent, bed: Vector3): Script<boolean> {
  const { hub } = a,
    r = hub.rng,
    k = r();
  a.asleep = false;
  if (a.berth) return yield* stirBoxed(a, k);
  yield* a.pose('rest', r.range(2, 5) * hub.short, { power: 0.3 });
  if (k < 0.16) yield* scratch(a);
  else if (k < 0.34) yield* a.pose(r.chance(0.5) ? 'groomFace' : 'groomFlank', r.range(3, 7), { side: r.chance(0.5) ? 1 : -1, power: 0.5 });
  else if (k < 0.42) yield* a.pose('yawn', 1.8);
  else if (k < 0.62) {
    const mate = bedfellow(a),
      w = r.range(0, 6.28),
      to = mate
        ? mate.body.pos.clone().multiplyScalar(2).sub(a.body.pos)
        : new Vector3(bed.x + Math.sin(w) * 0.05 * a.size, bed.y, bed.z + Math.cos(w) * 0.05 * a.size);
    // (Only to another place in the same bed.)
    if (
      hub.world.project(to, a.zone, hub.hit, 0.03) &&
      Math.abs(hub.hit.pos.y - a.body.pos.y) < 0.02 &&
      hub.world.cover(hub.hit.pos, a.zone) > a.cover - 0.2
    ) {
      // Round its friend or over it, not through: a sleeper is not to be ploughed along.
      a.packed = false;
      yield* a.go(hub.hit.pos, { gait: 'creep' });
      a.packed = true;
    }
  } else if (k < 0.74 && a.needs.thirst > 0.22) {
    a.packed = false;
    yield* drink(a);
    if (!(yield* a.go(bed, { gait: 'amble' }))) return false;
    a.packed = true;
  }
  yield* nestle(a);
  yield* a.turn(q.set(r.range(-1, 1), 0, r.range(-1, 1)).add(a.body.pos), 1.6);
  yield* a.pose('rest', r.range(2, 5) * hub.short, { power: 0.2 });
  return (a.asleep = true);
}
/** The same between walls: a wash, folded up as it lies, or out for a sip and back to its place. */
function* stirBoxed(a: Agent, k: number): Script<boolean> {
  const r = a.hub.rng,
    bed = a.hub.world.affordances(a.zone).find(o => o.kind === 'sleep' && o.room && o.itemId === a.berth?.of);
  if (k < 0.74 || a.needs.thirst < 0.22 || !bed)
    yield* a.pose(r.chance(0.5) ? 'groomFace' : 'groomFlank', r.range(3, 7), { side: r.chance(0.5) ? 1 : -1, power: 0.5 });
  else {
    a.packed = false;
    yield* drink(a);
    if (!a.can(bed) || !(yield* goToBed(a, bed, new Vector3()))) return false;
  }
  yield* settleIn(a);
  return (a.asleep = true);
}
/** Yawn, stretch, wash, and then the day can begin. */
export function* wakeUp(a: Agent): Script {
  const r = a.hub.rng;
  a.asleep = false;
  a.awakeSince = a.hub.clock;
  const room = a.berth && a.hub.world.affordances(a.zone).find(o => o.room && o.itemId === a.berth?.of && o.kind === 'hide');
  if (room) {
    // There is no room to stretch in there: it washes its face and does the rest out in front of the door.
    yield* a.pose('groomFace', r.range(3, 7), { power: 0.4 });
    const out = room.focus
      .clone()
      .multiplyScalar(2)
      .sub(q.set(room.room!.x, room.focus.y, room.room!.z))
      .setY(a.body.pos.y);
    if (!a.hub.world.project(out, a.zone, a.hub.hit, 0.06) || a.hub.world.cover(a.hub.hit.pos, a.zone) > 0.9) return;
    if (!(yield* a.go(a.hub.hit.pos.clone(), { gait: 'creep' }))) return;
    a.packed = false;
    a.leave();
  }
  yield* a.pose('rest', r.range(2, 5), { power: 0.2 });
  yield* a.pose('yawn', r.range(1.5, 2.1));
  if (r.chance(0.85)) yield* a.pose('stretch', r.range(2, 3), { power: 0.8 });
  if (r.chance(0.8)) {
    yield* a.pose('groomFace', r.range(5, 12), { power: 0.6 });
    a.dirt = Math.max(0, a.dirt - 0.1);
  }
  yield* a.sniff(r.range(2, 4));
}

// ─────────────────────────────── washing, resting
export function* groom(a: Agent): Script {
  const r = a.hub.rng,
    spot = new Vector3();
  if (a.cover < 0.3 && r.chance(0.45) && quietSpot(a, spot)) yield* a.go(spot, { gait: 'walk' });
  yield* flatter(a);
  // Always from the nose backwards: paws, face, behind the ears, flanks, belly, tail.
  const clean = function* (id: 'groomFace' | 'groomFlank', secs: number, side = 0): Script {
    yield* a.faceIn();
    a.set(id, { side, power: r.range(0.55, 0.9), dur: secs });
    yield dt => {
      a.dirt = Math.max(0, a.dirt - (dt * a.hub.tempo) / 75);
      return a.act.t >= secs;
    };
  };
  for (let round = 0; round < 3 && (round === 0 || a.dirt > 0.18); round++) {
    const k = Math.max(0.6, a.hub.short);
    yield* clean('groomFace', r.range(6, 15) * k);
    const side = r.chance(0.5) ? 1 : -1;
    yield* clean('groomFlank', r.range(8, 20) * k, side);
    if (r.chance(0.6)) yield* clean('groomFlank', r.range(6, 16) * k, -side);
    if (r.chance(0.35)) yield* scratch(a);
    if (r.chance(0.5)) yield* fidget(a);
  }
}
/** Free floor one needs round it to sit or lie down for a while (m). */
const SEAT = 0.06;
/** Off a rod or the rim of the hammock, on to something it can sit down on, if there is any close by. */
function* flatter(a: Agent): Script {
  const { hub, body, zone } = a,
    to = new Vector3();
  // (In the nest there is always room to sit.)
  if (body.mode !== 'ground' || !hub.nav(zone) || (a.cover > 0.8 && body.surface === 'bedding') || roomFor(hub, zone, body.pos, SEAT)) return;
  if (!openSpot(hub, zone, body.pos, SEAT, to, 0.18)) {
    const bed = best(a, 'sleep', (_o, d) => (d < 0.3 ? -d : NO));
    if (!bed) return;
    besideOthers(a, bed.pos, to);
  }
  yield* a.go(to, { gait: 'walk' });
}
/** Lying about awake, on a shelf, in the hammock, on the bedding, or against a friend: the better it knows you, the more in view. */
export function* rest(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    shy = 0.5 - ramp(a.trust, 0.15, 0.6),
    // (A rod is no place to lie down on.)
    spot = best(a, r.chance(0.5) ? 'perch' : 'sleep', (o, d) =>
      o.kind === 'perch' && !roomFor(hub, a.zone, o.pos, SEAT) ? NO : 0.5 * o.value() + 0.8 * shy * hub.coverOf(o) - 0.4 * d + r.range(0, 0.5),
    ),
    at = new Vector3();
  try {
    if (spot && a.low < 0.7 && r.chance(0.75)) {
      if (spot.room) at.copy(claim(a, spot));
      else {
        spot.users.add(a.id);
        besideOthers(a, spot.pos, at);
      }
      yield* a.go(at, { gait: 'amble' });
      yield* settleIn(a);
    }
    a.packed = spot?.kind === 'sleep' && a.body.pos.distanceTo(spot.pos) < 0.12;
    if (!a.packed) yield* flatter(a);
    for (let i = 0, k = r.int(2, 4); i < k; i++) {
      yield* a.pose(!a.berth && r.chance(0.3) && a.fear < 0.1 ? 'flop' : 'rest', r.range(9, 24), { power: 0.2 });
      const c = r();
      // Often when life is good, now and then whenever nothing is wrong.
      if (c < (a.rt.mood.joy > 0.42 ? 0.4 : a.rt.mood.joy > 0.2 && a.fear < 0.1 ? 0.2 : 0)) yield* brux(a, r.range(4, 9));
      else if (c < 0.5) yield* a.pose('yawn', r.range(1.5, 2.1));
      else if (c < 0.8) yield* a.pose('groomFace', r.range(4, 10), { power: 0.4 });
    }
    if (!a.berth && r.chance(0.5)) yield* a.pose('stretch', r.range(2, 3));
  } finally {
    a.packed = false;
    a.leave();
  }
}
/** Grinding the teeth softly, eyes bulging in time with the jaw: a contented rat. */
export function* brux(a: Agent, secs: number): Script {
  a.set('brux', { power: clamp(a.rt.mood.joy), dur: secs });
  let beat = 0;
  yield dt => {
    if ((beat -= dt) <= 0) {
      beat = 0.4;
      a.hub.sound('brux', a.body.pos, 0.5 + 0.5 * a.rt.mood.joy, 1);
    }
    a.gnaw = toward(a.gnaw, 0, dt / 60);
    return a.act.t >= secs;
  };
}

// ─────────────────────────────── getting about
/**
 * A round trip from its base: a few unhurried legs with stops to sniff, rear and listen, and then straight home at a trot
 * (Eilam and Golani 1989: out slowly with many stops, back fast; no more than about ten stops a trip).
 */
export function* explore(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    n = a.needs,
    to = new Vector3(),
    base = a.body.pos.clone(),
    was = a.zone,
    stops = r.int(3, 6);
  for (let i = 0; i < stops && a.zone === was; i++) {
    if (!wander(a, to, 0.45 + 0.18 * i, 0.24)) return;
    const ok = yield* a.go(to, {
      gait: r.chance(0.1 + 0.2 * a.rat.personality.bold) ? 'trot' : r.chance(0.6) ? 'walk' : 'amble',
      climb: a.canClimb && r.chance(0.12),
    });
    if (!ok) {
      a.mark(to);
      if (r.chance(0.5)) continue;
      return;
    }
    a.mark(a.body.pos);
    n.curiosity = clamp(n.curiosity - 0.075);
    // Often it only slows and goes on; where it stops, it stops for good reason.
    const k = r();
    if (k < 0.42) yield* a.sniff(r.range(2.4, 6), null, r.range(0.5, 1));
    else if (k < 0.66) yield* a.pose('rearUp', r.range(2.2, 5), { power: r.range(0.5, 1), look: r.chance(0.4) ? hub.player.pos : null });
    else if (k < 0.8) yield* fidget(a);
    if (n.curiosity < 0.12 && i > 1) break;
  }
  if (r.chance(0.35 + 0.4 * (1 - a.rat.personality.bold))) yield* a.go(base, { gait: 'trot' });
}
/** Look into something new or moved: stretch toward it, draw back, come closer. */
export function* investigate(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    id = a.novel,
    it = hub.item(id);
  a.novel = null;
  if (!id || !it) return;
  const at = new Vector3(it.x, it.y, it.z);
  let near: Affordance | null = null;
  for (const o of hub.world.affordances(a.zone))
    if (o.itemId === id && a.can(o) && (!near || o.pos.distanceTo(a.body.pos) < near.pos.distanceTo(a.body.pos))) near = o;
  if (!near && !hub.world.project(at, a.zone, hub.hit, 0.3)) return;
  const spot = near ? near.pos.clone() : hub.hit.pos.clone(),
    shy = (1 - a.rat.personality.bold) * a.novelty;
  yield* a.go(spot, { gait: shy > 0.4 ? 'amble' : 'walk', near: 0.14 + 0.1 * shy });
  yield* a.turn(at);
  yield* a.pose('sniff', r.range(1.2, 2.6), { look: at, power: 0.9 });
  if (shy > 0.45) {
    a.startle(0.2);
    yield* a.pose('freeze', r.range(0.5, 1.2));
  }
  if (!(yield* a.go(spot, { gait: 'creep' }))) return;
  for (let i = 0; i < 2; i++) {
    yield* a.pose('sniff', r.range(1.5, 3.2), { look: near?.focus ?? at, power: 1 });
    if (r.chance(0.4)) yield* a.pose('rearUp', r.range(1, 2), { look: at });
  }
  a.needs.curiosity = clamp(a.needs.curiosity - 0.2);
  a.novelty = 0;
}
