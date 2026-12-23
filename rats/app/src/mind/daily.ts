import { Vector3 } from 'three';
import type { Affordance } from '../core/types';
import { foodPerDay, waterPerDay } from '../sim/care';
import type { Agent, Script } from './agent';
import { aware, remember } from './memory';
import { HUNGER_RISE, THIRST_RISE } from './needs';
import { besideOthers, NO, best, quietSpot, wander } from './places';
import { clamp, toward } from './util';

/** Rates of `World.use`: grams and millilitres per second. */
const GRAMS = 0.018,
  ML = 0.032;

// ─────────────────────────────── little things in between
/** What a rat does while it does nothing: scan, sniff, scratch an itch, shift. Never twice the same for long. */
export function* fidget(a: Agent, holding: 'pellet' | null = null): Script {
  const r = a.hub.rng,
    k = r();
  if (k < 0.34) yield* a.pose('idle', r.range(0.7, 2), { power: 0.35, holding });
  else if (k < 0.72 || holding) {
    a.hub.sound('sniff', a.body.pos, 0.5, 1);
    yield* a.pose('sniff', r.range(0.9, 2.2), { power: r.range(0.4, 0.9), holding });
  } else if (k < 0.8) yield* scratch(a);
  else if (k < 0.93 && a.body.up.y > 0.9) yield* a.pose('rearUp', r.range(1.2, 2.6), { power: r.range(0.4, 0.8) });
  else yield* a.turn(new Vector3(r.range(-1, 1), 0, r.range(-1, 1)).add(a.body.pos), 2.5);
}
export function* scratch(a: Agent): Script {
  const r = a.hub.rng;
  a.set('scratch', { power: r.range(0.6, 1), side: r.chance(0.5) ? 1 : -1, dur: r.range(0.9, 2.2) });
  let beat = 0;
  yield (dt) => {
    if ((beat -= dt) <= 0) {
      beat = 0.35;
      a.hub.sound('scratch', a.body.pos, 0.8, 1);
    }
    return a.act.t >= a.act.dur;
  };
}

// ─────────────────────────────── food and water
export const foodPick = (a: Agent): Affordance | null =>
  best(a, 'food', (o, d) =>
    o.value() <= 0.004 && a.body.pos.distanceTo(o.focus) < 0.25 ? NO : aware(a, o) < 0.15 ? NO : aware(a, o) - 0.35 * d,
  );
export const waterPick = (a: Agent): Affordance | null =>
  best(a, 'water', (o, d) => (aware(a, o) < 0.15 ? NO : aware(a, o) - 0.35 * d - (o.value() <= 0.001 ? 0.5 : 0)));

/** Grams swallowed take hunger down so that a day's ration balances a day's appetite. */
export function swallow(a: Agent, grams: number): void {
  const day = Math.max(2, foodPerDay(a.hub.state, a.rat));
  a.needs.hunger = clamp(a.needs.hunger - (grams * (HUNGER_RISE + 0.21)) / day);
  a.lastMeal = a.hub.state.time.bio;
  a.ateAt = a.hub.clock;
}

/** Sit back on the haunches and eat what is in the paws, with pauses to look about. */
export function* eatHeld(a: Agent, holding: 'pellet' | 'treat' = 'pellet'): Script {
  const r = a.hub.rng,
    all = a.mouthful;
  if (all <= 0) return;
  yield* a.faceIn();
  // Real chewing speed at real time; a quick but unhurried nibble when hours run by.
  const secs = holding === 'treat' ? r.range(5, 9) : Math.max(r.range(5, 8) * Math.max(0.6, a.hub.short), all / GRAMS / a.hub.pace);
  let left = secs,
    beat = 0;
  while (left > 0.2 && a.mouthful > 0) {
    const bite = Math.min(left, r.range(6, 14));
    a.set('eat', { holding, power: r.range(0.5, 0.85), dur: bite });
    yield (dt) => {
      const g = Math.min(a.mouthful, (all / secs) * dt);
      a.mouthful -= g;
      swallow(a, holding === 'treat' ? g * 0.25 : g);
      if ((beat -= dt) <= 0) {
        beat = 0.36;
        a.hub.sound('chew', a.body.pos, 0.45, 1.1);
      }
      return a.act.t >= bite;
    };
    left -= bite;
    if (left > 2)
      yield* r.chance(0.6)
        ? a.pose('sniff', r.range(0.8, 1.8), { holding, power: 0.4 })
        : a.pose('idle', r.range(0.6, 1.4), { holding, power: 0.3 });
  }
  a.mouthful = 0;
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
      yield* a.pose('sniff', r.range(0.6, 1.3), { look: bowl.focus, power: 0.7 });
      const want = clamp(r.range(0.55, 1.15) * Math.cbrt(a.rat.weight / 0.3), 0.15, 1.6),
        has = hub.live ? hub.world.use(bowl, a.id, want / GRAMS, hub.state) : want;
      if (has < 0.05) {
        remember(a, 'food', bowl.focus, -0.12);
        a.cant.add(bowl.id);
        yield* a.pose('sniff', r.range(1.5, 3), { look: bowl.focus, power: 0.9 });
        break;
      }
      remember(a, 'food', bowl.focus, 0.25);
      a.mouthful = has;
      got += has;
      // Pellets are often taken somewhere quieter, more so with others about.
      const others = hub.list.some((o) => o !== a && o.zone === a.zone && o.body.pos.distanceTo(a.body.pos) < 0.3),
        spot = new Vector3();
      if (r.chance((0.35 + (others ? 0.3 : 0) + 0.25 * a.wary) * k) && quietSpot(a, spot)) {
        a.leave();
        yield* a.go(spot, { gait: 'trot', as: 'carry', holding: 'pellet' });
      }
      yield* eatHeld(a);
      if (n.hunger > enough && r.chance(0.5 * k)) yield* a.pose('groomFace', r.range(1.6, 3.2), { power: 0.5 });
    }
    if (got > 0 && start - n.hunger > 0.02) {
      a.leave();
      yield* a.pause(r.range(0.4, 1.1));
      yield* a.pose('groomFace', r.range(4, 9) * k, { power: 0.7 });
      a.dirt = Math.max(0, a.dirt - 0.12);
      if (r.chance(0.3 * k)) yield* a.pose('groomFlank', r.range(4, 8), { side: r.chance(0.5) ? 1 : -1 });
    }
  } finally {
    a.mouthful = 0;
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
      const bout = Math.min(left, r.range(4, 11));
      a.set('drink', { look: w.focus, power: 0.7, dur: bout });
      yield (dt) => {
        const want = (ml / secs) * dt,
          got = hub.live ? hub.world.use(w, a.id, want / ML, hub.state) : want;
        if (got < want * 0.2) dry = true;
        n.thirst = clamp(n.thirst - got * per);
        return dry || a.act.t >= bout;
      };
      left -= bout;
      if (left > 1.5 && !dry)
        yield* r.chance(0.5) ? a.pose('idle', r.range(0.6, 1.5), { power: 0.3 }) : a.pose('sniff', r.range(0.7, 1.4), { power: 0.5 });
    }
    remember(a, 'water', w.focus, dry ? -0.12 : 0.3);
    if (dry) {
      a.cant.add(w.id);
      yield* a.pose('sniff', r.range(1, 2), { look: w.focus, power: 0.9 });
    } else if (r.chance(0.6)) yield* a.pose('groomFace', r.range(2, 4), { power: 0.5 });
  } finally {
    a.leave();
  }
}

// ─────────────────────────────── sleep
/** Warm, covered, familiar, and best of all already full of friends. */
export function bedPick(a: Agent): Affordance | null {
  const hot = a.needs.warmth < 0.12 ? 0.12 : 0;
  return best(a, 'sleep', (o, d) => {
    let s = 0.55 * o.value() + 0.5 * a.hub.coverOf(o) - 0.22 * d + (a.home === o.id ? 0.18 : 0) + a.hub.rng.range(0, 0.22);
    for (const f of a.hub.list)
      if (f !== a && f.zone === a.zone && f.asleep && f.body.pos.distanceTo(o.pos) < 0.16) {
        const like = a.rat.bonds[f.id]?.affinity ?? -0.15;
        s += like < 0.1 ? 1.3 * (like - 0.4) : (like + 0.15) * (0.3 + 0.4 * a.rat.personality.social) - hot;
      }
    return a.wary > 0.4 && a.hub.coverOf(o) < 0.8 ? s - 0.6 : s;
  });
}
export function* sleep(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    bed = bedPick(a),
    at = new Vector3(),
    n = a.needs;
  try {
    if (bed) {
      a.leave();
      bed.users.add(a.id);
      besideOthers(a, bed.pos, at);
      a.packed = true;
      if (!(yield* a.go(at, { gait: 'amble' })) && a.body.pos.distanceTo(bed.pos) > 0.12) {
        a.cant.add(bed.id);
        return;
      }
      a.home = bed.id;
      remember(a, 'nest', bed.pos, 0.2);
    }
    a.packed = true;
    // Turn round once or twice, tuck the bedding in, wash, and only then lie down.
    const drowsy = n.sleep > 0.75,
      k = hub.short;
    if (r.chance(0.7)) {
      a.mover.spin(r.range(2, 6) * (r.chance(0.5) ? 1 : -1), 2.6 * a.brisk + 0.5);
      a.set('walk', { power: 0.3 });
      yield () => !a.mover.busy;
    }
    if (!drowsy && r.chance(0.35) && a.days > 30) yield* a.pose('nest', r.range(1.8, 4), { power: 0.5 });
    if (!drowsy && r.chance(0.6)) {
      yield* a.pose('groomFlank', r.range(3, 8) * k, { side: r.chance(0.5) ? 1 : -1, power: 0.5 });
      a.dirt = Math.max(0, a.dirt - 0.12);
    }
    yield* a.pose('rest', r.range(1.5, 4) * k, { power: 0.2 });
    // A contented rat grinds its teeth softly as it drifts off.
    if (a.rt.mood.joy > 0.2 && a.fear < 0.1 && r.chance(0.4)) yield* brux(a, r.range(2.5, 6) * k);
    a.asleep = true;
    const wake = r.range(0.12, 0.22);
    while (n.sleep > wake) {
      const mate = a.hub.list.find((o) => o !== a && o.zone === a.zone && o.packed && o.body.pos.distanceTo(a.body.pos) < 0.13 * a.size);
      a.set(mate ? 'sleepPile' : n.warmth > 0.3 || r.chance(0.6) ? 'sleepCurl' : 'sleepFlat', {
        partner: mate?.id ?? null,
        power: 0.1,
        side: r.chance(0.5) ? 1 : -1,
      });
      const until = r.range(70, 260) / Math.sqrt(hub.pace);
      yield () => n.sleep <= wake || a.act.t > until;
      if (n.sleep > wake && r.chance(0.5)) {
        a.mover.spin(r.range(-0.9, 0.9), 1);
        yield () => !a.mover.busy;
      } // shifts in its sleep
    }
    a.asleep = false;
    yield* wakeUp(a);
  } finally {
    a.asleep = a.packed = false;
    a.leave();
  }
}
/** Yawn, stretch, wash, and then the day can begin. */
export function* wakeUp(a: Agent): Script {
  const r = a.hub.rng;
  a.asleep = false;
  a.awakeSince = a.hub.clock;
  yield* a.pose('rest', r.range(0.8, 2.2), { power: 0.2 });
  yield* a.pose('yawn', r.range(1.3, 1.9));
  if (r.chance(0.85)) yield* a.pose('stretch', r.range(1.5, 2.4), { power: 0.8 });
  if (r.chance(0.8)) {
    yield* a.pose('groomFace', r.range(3, 8), { power: 0.6 });
    a.dirt = Math.max(0, a.dirt - 0.1);
  }
  yield* a.sniff(r.range(0.8, 1.8));
}

// ─────────────────────────────── washing, resting
export function* groom(a: Agent): Script {
  const r = a.hub.rng,
    spot = new Vector3();
  if (a.cover < 0.3 && r.chance(0.45) && quietSpot(a, spot)) yield* a.go(spot, { gait: 'walk' });
  // Always from the nose backwards: paws, face, behind the ears, flanks, belly, tail.
  const clean = function* (id: 'groomFace' | 'groomFlank', secs: number, side = 0): Script {
    yield* a.faceIn();
    a.set(id, { side, power: r.range(0.55, 0.9), dur: secs });
    yield (dt) => {
      a.dirt = Math.max(0, a.dirt - (dt * a.hub.tempo) / 45);
      return a.act.t >= secs;
    };
  };
  for (let round = 0; round < 3 && (round === 0 || a.dirt > 0.18); round++) {
    const k = Math.max(0.6, a.hub.short);
    yield* clean('groomFace', r.range(3.5, 9) * k);
    const side = r.chance(0.5) ? 1 : -1;
    yield* clean('groomFlank', r.range(4, 11) * k, side);
    if (r.chance(0.6)) yield* clean('groomFlank', r.range(3, 9) * k, -side);
    if (r.chance(0.35)) yield* scratch(a);
    yield* fidget(a);
  }
}
/** Lying about awake, on a shelf, in the hammock, or against a friend. */
export function* rest(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    spot = best(a, r.chance(0.5) ? 'perch' : 'sleep', (o, d) => 0.5 * o.value() + 0.4 * hub.coverOf(o) - 0.5 * d + r.range(0, 0.4)),
    at = new Vector3();
  try {
    if (spot && a.low < 0.7 && r.chance(0.75)) {
      spot.users.add(a.id);
      besideOthers(a, spot.pos, at);
      yield* a.go(at, { gait: 'amble' });
    }
    a.packed = !!spot && spot.kind === 'sleep';
    for (let i = 0, k = r.int(2, 4); i < k; i++) {
      yield* a.pose(r.chance(0.25) && a.fear < 0.1 ? 'flop' : 'rest', r.range(6, 16), { power: 0.2 });
      const c = r();
      // Often when life is good, now and then whenever nothing is wrong.
      if (c < (a.rt.mood.joy > 0.42 ? 0.4 : a.rt.mood.joy > 0.2 && a.fear < 0.1 ? 0.2 : 0)) yield* brux(a, r.range(3, 7));
      else if (c < 0.55) yield* a.pose('yawn', r.range(1.2, 1.8));
      else if (c < 0.8) yield* a.pose('groomFace', r.range(2, 6), { power: 0.4 });
      else yield* fidget(a);
    }
    if (r.chance(0.5)) yield* a.pose('stretch', r.range(1.4, 2.2));
  } finally {
    a.packed = false;
    a.leave();
  }
}
/** Grinding the teeth softly, eyes bulging in time with the jaw: a contented rat. */
export function* brux(a: Agent, secs: number): Script {
  a.set('brux', { power: clamp(a.rt.mood.joy), dur: secs });
  let beat = 0;
  yield (dt) => {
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
    stops = r.int(3, 7);
  let was = a.zone;
  for (let i = 0; i < stops; i++) {
    if (!wander(a, to, 0.35 + 0.18 * i)) return;
    const ok = yield* a.go(to, {
      gait: r.chance(0.2 + 0.25 * a.rat.personality.bold) ? 'trot' : r.chance(0.65) ? 'walk' : 'amble',
      climb: a.canClimb && r.chance(0.12),
    });
    if (!ok) {
      a.mark(to);
      if (r.chance(0.5)) continue;
      return;
    }
    a.mark(a.body.pos);
    n.curiosity = clamp(n.curiosity - 0.075);
    const k = r();
    if (k < 0.36) yield* a.sniff(r.range(1, 3), null, r.range(0.5, 1));
    else if (k < 0.64) yield* a.pose('rearUp', r.range(1.4, 3.4), { power: r.range(0.5, 1), look: r.chance(0.4) ? hub.player.pos : null });
    else if (k < 0.78) yield* a.pause(r.range(0.8, 2.4));
    else yield* fidget(a);
    if (a.zone !== was) return;
    was = a.zone;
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
