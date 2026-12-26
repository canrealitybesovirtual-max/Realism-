import { Vector3 } from 'three';
import { HOUR, type Bond } from '../core/types';
import type { Agent, GoOpts, Script } from './agent';
import { eatHeld, fidget } from './daily';
import { openSpot, openWay, roomFor } from './crowd';
import { popcorn } from './pastimes';
import { remember } from './memory';
import { playful } from './needs';
import { quietSpot, wander } from './places';
import { LIPS, mouth } from './training';
import { clamp, len } from './util';

const p = new Vector3(),
  q = new Vector3(),
  UP = new Vector3(0, 1, 0);

// ─────────────────────────────── what they are to each other
export function bondOf(a: Agent, b: Agent): Bond {
  // Strangers start out wary, a mother and her pups and the pups of one litter are family; `met` says since when they have known each other.
  const mum = a.rat.motherId;
  return (a.rat.bonds[b.id] ??= {
    affinity: mum === b.id || b.rat.motherId === a.id ? 0.8 : mum && mum === b.rat.motherId ? 0.7 : -0.15,
    dominance: 0,
    met: Math.round(a.hub.state.time.bio),
  });
}
export const likes = (a: Agent, b: Agent): number => a.rat.bonds[b.id]?.affinity ?? -0.15;
export function warm(a: Agent, b: Agent, by: number): void {
  const x = bondOf(a, b),
    y = bondOf(b, a);
  x.affinity = clamp(x.affinity + by * (by > 0 ? 1 - Math.max(0, x.affinity) : 1), -1, 1);
  y.affinity = clamp(y.affinity + by * (by > 0 ? 1 - Math.max(0, y.affinity) : 1), -1, 1);
}
/** Chance that a comes out on top: weight, nerve, age, and who won last time. */
export function edge(a: Agent, b: Agent): number {
  const size = (a.rat.weight - b.rat.weight) / (a.rat.weight + b.rat.weight),
    grown = (x: Agent): number => (x.stage === 'pup' ? -1.2 : x.stage === 'juvenile' ? -0.4 : x.stage === 'senior' ? -0.3 : 0);
  return (
    1 / (1 + Math.exp(-(5 * size + 1.4 * (a.rat.personality.bold - b.rat.personality.bold) + grown(a) - grown(b) + 2.2 * bondOf(a, b).dominance)))
  );
}
function outcome(winner: Agent, loser: Agent, weight: number): void {
  const w = bondOf(winner, loser),
    l = bondOf(loser, winner);
  w.dominance = clamp(w.dominance + weight * (1 - w.dominance), -1, 1);
  l.dominance = -w.dominance;
}
/** Rats that share a home slowly become friends; the social ones sooner. */
export function growTogether(a: Agent, bio: number): void {
  for (const b of a.hub.list)
    if (b !== a && b.zone === a.zone && b.id > a.id) {
      const x = bondOf(a, b),
        to = 0.35 + 0.5 * ((a.rat.personality.social + b.rat.personality.social) / 2);
      if (x.affinity < to) {
        const by = (bio / HOUR) * 0.004;
        x.affinity += by;
        bondOf(b, a).affinity = Math.min(1, bondOf(b, a).affinity + by);
      }
    }
}

/** Free to be drawn into something (and not only just turned to something else). */
export const open = (b: Agent, most = 1): boolean =>
  !b.duet &&
  b.mouthful <= 0 &&
  (b.idle || b.hub.clock - b.since > 1.5) &&
  !b.asleep &&
  b.goal !== 'sleep' &&
  b.hold <= most &&
  b.fear < 0.35 &&
  b.body.mode === 'ground' &&
  b.body.up.y > 0.93 &&
  b.hub.nav(b.zone) &&
  b.days > 14 &&
  b.mover.motion !== 'air' &&
  b.mover.motion !== 'aim';
const level = (a: Agent, b: Agent): boolean => a.zone === b.zone && Math.abs(a.body.pos.y - b.body.pos.y) < 0.05;

// ─────────────────────────────── doing something together
/** Runs one story for two bodies. The partner stands by until it is over, and either may break it off. */
export function* together(a: Agent, b: Agent, goal: string, body: (d: { over: boolean }) => Script): Script {
  const d = { over: false, a, b };
  a.duet = d;
  b.begin(goal, 1, standBy(b, d));
  try {
    yield* body(d);
  } finally {
    d.over = true;
    a.duet = null;
  }
}
function* standBy(b: Agent, d: NonNullable<Agent['duet']>): Script {
  b.duet = d;
  b.leave();
  try {
    yield () => d.over;
  } finally {
    d.over = true;
    b.duet = null;
    b.mover.stop();
  }
}
const wait = function* (a: Agent, d: { over: boolean }, secs: number): Script {
  const from = a.hub.clock;
  yield () => d.over || a.hub.clock - from >= secs;
};

/** Is there floor under this spot, on this level? Leaves the spot in `p`-like out vector. */
function floor(a: Agent, at: Vector3, slack = 0.012): boolean {
  const h = a.hub.hit;
  if (!a.hub.world.project(at, a.zone, h, 0.05) || len(h.pos.x - at.x, h.pos.z - at.z) > slack) return false;
  at.copy(h.pos);
  return true;
}
/** Slide a body to a place and heading over a moment. */
function shift(a: Agent, to: Vector3, face: Vector3, secs: number): boolean {
  if (!floor(a, to)) return false;
  q.subVectors(face, to).setY(0);
  if (q.lengthSq() < 1e-6) q.copy(a.body.fwd);
  a.mover.settle(to, q.normalize(), UP, secs);
  return true;
}
/** Whether the whole of it has room there, facing that way: with its back to the wire and its nose on a mate, a rat needs the length of its body. */
function backFree(a: Agent, at: Vector3, face: Vector3): boolean {
  const x = face.x - at.x,
    z = face.z - at.z,
    n = len(x, z) || 1;
  return a.sticksOut(x / n, z / n, at) < 0.015;
}
/** Walk round to a place beside a mate `b` and face it; only the last bit is a shuffle. False when it did not get there. */
function* sideUp(a: Agent, b: Agent, d: { over: boolean }, to: Vector3, face: Vector3): Script<boolean> {
  if (!floor(a, to) || !openWay(b, to) || !backFree(a, to, face)) return false;
  const spot = to.clone(),
    at = face.clone();
  if (a.body.pos.distanceTo(spot) > 0.035 && !(yield* a.go(spot, { gait: 'amble', near: 0.025, until: () => d.over }))) return false;
  if (d.over) return false;
  yield* a.turn(at, 4);
  if (d.over || !shift(a, spot, at, 0.5)) return false;
  a.set('walk', { power: 0.2 });
  yield () => d.over || !a.mover.busy;
  return !d.over && a.body.pos.distanceTo(spot) < 0.04;
}
/** Walk up to another rat, following if it moves. */
export function* approach(a: Agent, b: Agent, dist: number, o: GoOpts = {}): Script<boolean> {
  for (let i = 0; i < 4; i++) {
    if (!level(a, b)) return false;
    const at = b.body.pos.clone(),
      d = dist * 0.5 * (a.size + b.size);
    if (a.body.pos.distanceTo(b.body.pos) > d || !openWay(a, b.body.pos)) {
      const ok = yield* a.go(at, { ...o, near: d, partner: b.id, until: () => b.body.pos.distanceTo(at) > 0.09 });
      if (!ok) return false;
    }
    if (a.body.pos.distanceTo(b.body.pos) < d + 0.03 && openWay(a, b.body.pos)) {
      yield* a.turn(b.body.pos, 6);
      return true;
    }
  }
  return false;
}

/** Nose to nose, then along the side: hello, what have you eaten, how are you. */
export function* greet(a: Agent, b: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  if (!(yield* approach(a, b, 0.2, { gait: 'walk' }))) return;
  if (!open(b)) {
    yield* a.pose('sniff', r.range(0.8, 1.8), { look: b.body.pos, partner: b.id });
    return;
  }
  yield* together(a, b, 'greeted', function* (d) {
    b.mover.face(q.subVectors(a.body.pos, b.body.pos), 5);
    b.set('sniff', { partner: a.id, look: a.body.pos, power: 0.7 });
    a.set('sniff', { partner: b.id, look: b.body.pos, power: 0.7 });
    yield* wait(a, d, r.range(2, 3.6));
    if (d.over) return;
    // Breath tells where the food is (Galef: rats copy what they smell on each other).
    if (hub.state.time.bio - b.lastMeal < HOUR / 2)
      for (const m of b.rat.places) if (m.kind === 'food' && m.zone === a.zone) remember(a, 'food', p.set(m.x, m.y, m.z), 0.2 * m.value);
    if (r.chance(0.5)) {
      p.copy(b.body.pos).addScaledVector(b.body.fwd, -0.13 * b.size);
      b.set('idle', { power: 0.3 });
      if (yield* sideUp(a, b, d, p, b.body.pos)) {
        a.set('sniff', { partner: b.id, look: b.body.pos, power: 0.8 });
        yield* wait(a, d, r.range(2, 4));
      }
    }
  });
  const x = likes(a, b);
  warm(a, b, x < 0.2 ? 0.035 : 0.006);
  a.needs.company = clamp(a.needs.company - 0.12);
  b.needs.company = clamp(b.needs.company - 0.08);
}

const neck = new Vector3();
/** Where the groomer sits: at the shoulder, across the other's body, on whichever side has room (1 left, -1 right, 0 neither). Leaves it in `p`. */
function beside(g: Agent, t: Agent): number {
  const near = q.crossVectors(t.body.up, t.body.fwd).dot(p.subVectors(g.body.pos, t.body.pos)) > 0 ? 1 : -1;
  neck.copy(t.body.pos).addScaledVector(t.body.fwd, 0.045 * t.size);
  for (let k = 1; k >= -1; k -= 2) {
    q.crossVectors(t.body.up, t.body.fwd).multiplyScalar(near * k * 0.0575 * (g.size + t.size));
    p.copy(neck).add(q).addScaledVector(t.body.fwd, 0.012);
    if (floor(g, p) && openWay(t, p) && backFree(g, p, neck)) return near * k;
  }
  return 0;
}
export function* allogroom(a: Agent, b: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  // (Should it come to nothing it does not try again at once.)
  a.lately['allogroom'] = Math.max(0.7, a.lately['allogroom'] ?? 0);
  if (!(yield* approach(a, b, 0.21, { gait: 'walk' }))) return;
  if (!open(b) || !beside(a, b)) {
    // Not now, or no room to sit next to it: a sniff has to do.
    yield* a.pose('sniff', r.range(0.9, 2), { look: b.body.pos, partner: b.id });
    return;
  }
  a.lately['allogroom'] = b.lately['allogroom'] = 1;
  yield* together(a, b, 'groomed', function* (d) {
    let g = a,
      t = b;
    for (let turn = 0; turn < 2; turn++) {
      const side = beside(g, t);
      if (!side || !(yield* sideUp(g, t, d, p, neck))) return;
      const secs = r.range(10, 26);
      g.set('allogroom', { partner: t.id, power: r.range(0.5, 0.9), side, dur: secs });
      t.set('groomed', { partner: g.id, power: 0.4, side: -side, dur: secs });
      yield dt => {
        t.dirt = clamp(t.dirt - dt / 60);
        t.rt.mood.joy = clamp(t.rt.mood.joy + dt * 0.03);
        g.needs.company = clamp(g.needs.company - dt / 60);
        t.needs.company = clamp(t.needs.company - dt / 40);
        return d.over || g.act.t >= secs;
      };
      if (d.over) return;
      if (t.rt.mood.joy > 0.5 && r.chance(0.3)) hub.sound('brux', t.body.pos, 0.6, 1);
      if (!r.chance(0.45)) break;
      [g, t] = [t, g];
    }
  });
  warm(a, b, 0.03);
}

/** One runs, the other after it. The chaser stays a length behind. It ends at `to`, if there is somewhere to lead it. */
function* chase(a: Agent, b: Agent, d: { over: boolean }, secs: number, hard: boolean, to: Vector3 | null = null): Script {
  const { hub } = a,
    away = new Vector3(),
    until = hub.clock + secs;
  let legs = 0;
  while (hub.clock < until && !d.over && legs++ < (to ? 1 : 6)) {
    if (to) away.copy(to);
    else if (!wander(b, away, 0.8)) return;
    const run = b.go(away, { gait: hard ? 'flee' : 'run' }),
      hunt = a.go(away, {
        gait: 'run',
        as: 'chase',
        partner: b.id,
        until: () => a.body.pos.distanceTo(b.body.pos) < 0.1 && b.body.speed < 0.05,
      });
    yield* both(a, d, run, hunt, until + 1);
  }
}
/** Two walks side by side, the second a beat behind; until the clock says so at the latest. */
function* both(a: Agent, d: { over: boolean }, run: Script<boolean>, hunt: Script<boolean>, until: number): Script {
  const { hub } = a,
    from = hub.clock;
  let rt = run.next(),
    ht: ReturnType<typeof hunt.next> | null = null;
  yield (dt, bio) => {
    if (!rt.done && rt.value(dt, bio)) rt = run.next();
    if (!ht && hub.clock - from > 0.22) ht = hunt.next();
    if (ht && !ht.done && ht.value(dt, bio)) ht = hunt.next();
    if (d.over || hub.clock > until || (rt.done && (ht?.done || hub.clock - from > 3))) {
      run.return(false);
      hunt.return(false);
      return true;
    }
    return false;
  };
}

/** Somewhere to dart off to that is not past him. */
function flight(a: Agent, b: Agent, out: Vector3): boolean {
  const from = new Vector3().subVectors(b.body.pos, a.body.pos),
    to = new Vector3();
  for (let i = 0; i < 6; i++) if (wander(b, out, 0.35, 0.22) && to.subVectors(out, b.body.pos).dot(from) > 0) return true;
  return false;
}
/**
 * A doe in season and a buck: he follows with his nose at her flank, she darts off a little way, stops and lets him catch up, again and
 * again; then they wash each other. More than that is not to be seen.
 */
export function* court(a: Agent, b: Agent): Script {
  const r = a.hub.rng,
    spot = new Vector3();
  if (!(yield* approach(a, b, 0.2, { gait: 'trot' }))) return;
  if (open(b))
    yield* together(a, b, 'courted', function* (d) {
      for (let n = r.int(3, 5); n > 0 && !d.over; n--) {
        a.set('sniff', { partner: b.id, look: b.body.pos, power: 1 });
        b.set(r.chance(0.5) ? 'idle' : 'sniff', { power: 0.4 });
        yield* wait(a, d, r.range(1.4, 3));
        if (!d.over && flight(a, b, spot)) yield* both(a, d, b.go(spot, { gait: 'run' }), approach(a, b, 0.2, { gait: 'run' }), a.hub.clock + 4);
      }
    });
  warm(a, b, 0.03);
  if (open(b)) yield* allogroom(a, b);
}

/** Free floor two grown rats need to roll about in, or to stand up to each other (m). */
const SCUFFLE = 0.12;
/**
 * Play fighting: go for the nape, wrestle, one ends on its back, swap, chase. Friends play it out often and even let the smaller one
 * win at times; the same scuffles settle who gives way to whom.
 */
export function* playFight(a: Agent, b: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  if (!(yield* approach(a, b, 0.24, { gait: 'trot' }))) return;
  if (!open(b)) {
    yield* a.pose('sniff', r.range(0.7, 1.4), { look: b.body.pos, partner: b.id });
    return;
  }
  const keen = 0.25 + 0.9 * b.romp + 0.4 * likes(a, b) + (b.stage === 'juvenile' || b.stage === 'adolescent' ? 0.25 : 0) - 0.6 * b.low;
  if (!r.chance(clamp(keen, 0.05, 0.97))) {
    yield* together(a, b, 'refused', function* (d) {
      b.mover.face(q.subVectors(b.body.pos, a.body.pos), 6);
      b.set('walk', { power: 0.4 });
      if (r.chance(0.4)) hub.sound('squeak', b.body.pos, 0.5, pitch(b));
      yield* wait(a, d, 0.7);
    });
    a.romp = clamp(a.romp - 0.2);
    return;
  }
  if (r.chance(0.35)) yield* popcorn(a);
  if (!open(b) || a.body.pos.distanceTo(b.body.pos) > 0.4) return;
  yield* together(a, b, 'play', function* (d) {
    const rounds = r.int(1, 4),
      c = new Vector3(),
      spot = new Vector3(),
      arm = new Vector3();
    for (let n = 0; n < rounds && !d.over; n++) {
      c.addVectors(a.body.pos, b.body.pos).multiplyScalar(0.5);
      if (!openSpot(hub, a.zone, c, SCUFFLE * 0.5 * (a.size + b.size), spot, 0.5, [a, b])) {
        // Nowhere to roll about: then it is a race.
        yield* chase(a, b, d, r.range(1.5, 3), false);
        continue;
      }
      if (spot.distanceTo(c) > 0.05) {
        yield* chase(a, b, d, 3, false, spot);
        if (d.over || Math.max(a.body.pos.distanceTo(spot), b.body.pos.distanceTo(spot)) > 0.2) return;
      }
      c.copy(spot);
      let ang = Math.atan2(a.body.pos.x - c.x, a.body.pos.z - c.z),
        ok = false;
      const R = 0.068 * 0.5 * (a.size + b.size);
      const set = (secs: number): boolean => {
        arm.set(Math.sin(ang) * R, 0, Math.cos(ang) * R);
        p.copy(c).add(arm);
        if (!shift(a, p, c, secs)) return false;
        p.copy(c).sub(arm);
        return shift(b, p, c, secs);
      };
      for (let k = 0; k < 8 && !ok; k++) {
        ok = set(0.35);
        if (!ok) ang += 0.8;
      }
      if (!ok) return;
      const turnRate = r.range(0.8, 2.6) * (r.chance(0.5) ? 1 : -1),
        secs = r.range(2.4, 6);
      let next = 0.35,
        cry = r.range(0.4, 1.6);
      a.set('wrestle', { partner: b.id, power: r.range(0.6, 1), side: 1, dur: secs });
      b.set('wrestle', { partner: a.id, power: r.range(0.6, 1), side: -1, dur: secs });
      yield dt => {
        if ((next -= dt) <= 0) {
          next = 0.3;
          ang += turnRate * 0.3;
          if (!set(0.32)) ang -= turnRate * 0.6;
        }
        if ((cry -= dt) <= 0) {
          cry = r.range(1.2, 4);
          hub.sound(r.chance(0.35) ? 'squeak' : 'chirp', b.body.pos, r.range(0.3, 0.7), pitch(r.chance(0.5) ? a : b));
        }
        return d.over || a.act.t >= secs;
      };
      if (d.over) return;
      // Bigger friends hold back in play.
      const chance = 0.5 + (edge(a, b) - 0.5) * (likes(a, b) > 0.4 ? 0.8 : 1),
        top = r() < chance ? a : b,
        under = top === a ? b : a,
        hold = r.range(1.8, 4);
      p.subVectors(top.body.pos, under.body.pos)
        .setY(0)
        .normalize()
        .multiplyScalar(0.062 * under.size)
        .add(under.body.pos);
      shift(top, p, under.body.pos, 0.3);
      top.set('pin', { partner: under.id, power: r.range(0.5, 0.9), dur: hold });
      under.set('pinned', { partner: top.id, power: r.range(0.4, 1), dur: hold });
      outcome(top, under, likes(a, b) > 0.4 ? 0.035 : 0.08);
      if (r.chance(0.5)) hub.sound('squeak', under.body.pos, r.range(0.4, 0.8), pitch(under));
      yield* wait(a, d, hold);
      if (d.over) return;
      for (const x of [a, b]) {
        x.warm(0.5);
        x.needs.play = clamp(x.needs.play - 0.1);
        x.romp = clamp(x.romp - 0.33 / Math.max(1.1, playful(x)));
        x.needs.company = clamp(x.needs.company - 0.08);
        x.rt.mood.joy = clamp(x.rt.mood.joy + 0.18);
        x.set('idle', { power: 0.6 });
      }
      yield* wait(a, d, r.range(0.3, 0.9));
      if (d.over) return;
      if (r.chance(0.45)) yield* r.chance(0.5) ? chase(a, b, d, r.range(1.2, 3), false) : chase(b, a, d, r.range(1.2, 3), false);
      if (d.over || !level(a, b)) return;
      if (a.romp < 0.15 && b.romp < 0.15) break;
      if (a.body.pos.distanceTo(b.body.pos) > 0.22) {
        c.copy(b.body.pos);
        const g = a.go(c, { gait: 'run', near: 0.15, partner: b.id });
        let s = g.next();
        yield (dt, bio) => {
          if (d.over) {
            g.return(false);
            return true;
          }
          if (!s.done && s.value(dt, bio)) s = g.next();
          return !!s.done;
        };
        if (d.over || a.body.pos.distanceTo(b.body.pos) > 0.3) return;
      }
    }
  });
  warm(a, b, 0.012);
  a.dirt = clamp(a.dirt + 0.08);
  yield* fidget(a);
}
const pitch = (a: Agent): number => 1 + 0.5 * clamp((1 - a.size) * 1.6);

/** Two that do not know each other: stiff circling, a raised paw, sometimes a chase, and each quiet meeting makes the next one easier. */
export function* meet(a: Agent, b: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    tense = clamp(
      0.55 - 1.6 * likes(a, b) + (a.rat.sex === 'm' && !a.rat.neutered && b.rat.sex === 'm' ? 0.2 : 0) - 0.4 * (a.rat.personality.calm - 0.5),
      0.05,
      0.95,
    );
  if (!(yield* approach(a, b, 0.27, { gait: 'amble' })) || !open(b)) return;
  yield* together(a, b, 'met', function* (d) {
    b.mover.face(q.subVectors(a.body.pos, b.body.pos), 4);
    a.set('sniff', { partner: b.id, look: b.body.pos, power: 1 });
    b.set(b.rat.personality.bold < 0.4 ? 'freeze' : 'sniff', { partner: a.id, look: a.body.pos, power: 0.8 });
    yield* wait(a, d, r.range(1, 2.6));
    if (d.over) return;
    if (r.chance(tense)) {
      // Up on the hind legs, sparring, until one gives way.
      p.addVectors(a.body.pos, b.body.pos).multiplyScalar(0.5);
      const act = roomFor(hub, a.zone, p, SCUFFLE) ? 'stand' : 'freeze';
      a.set(act, { partner: b.id, look: b.body.pos, power: 0.8 });
      b.set(act, { partner: a.id, look: a.body.pos, power: 0.8 });
      a.rt.mood.arousal = b.rt.mood.arousal = 1;
      if (r.chance(0.6)) hub.sound('squeak', b.body.pos, 0.8, pitch(b));
      yield* wait(a, d, r.range(0.8, 2));
      if (d.over) return;
      const win = r() < edge(a, b),
        top = win ? a : b,
        low = win ? b : a;
      outcome(top, low, 0.12);
      low.startle(0.3);
      yield* chase(top, low, d, r.range(1.4, 3.2), true);
      warm(a, b, -0.004);
    } else {
      p.copy(b.body.pos).addScaledVector(b.body.fwd, -0.13 * b.size);
      if (yield* sideUp(a, b, d, p, b.body.pos)) {
        a.set('sniff', { partner: b.id, look: b.body.pos, power: 0.9 });
        yield* wait(a, d, r.range(1, 2.4));
      }
      warm(a, b, 0.04);
    }
  });
  warm(a, b, 0.022);
  a.needs.company = clamp(a.needs.company - 0.05);
}

export function* follow(a: Agent, b: Agent): Script {
  const until = a.hub.clock + a.hub.rng.range(5, 11);
  while (a.hub.clock < until && level(a, b) && !b.asleep) {
    const at = b.body.pos.clone();
    if (a.body.pos.distanceTo(at) > 0.2) {
      if (!(yield* a.go(at, { gait: 'trot', near: 0.16, partner: b.id, until: () => b.body.pos.distanceTo(at) > 0.12 }))) return;
    } else yield* a.pose('sniff', a.hub.rng.range(1.6, 3.4), { look: b.body.pos, partner: b.id });
  }
  a.needs.company = clamp(a.needs.company - 0.1);
  a.needs.curiosity = clamp(a.needs.curiosity - 0.06);
}

/** From how far round to its side a thief gets at what a rat holds before its chest (rad). */
const BESIDE = 1.1;
/** Why fetch a pellet when somebody is holding one? The owner swings its back round (Whishaw's robbing and dodging). */
export function* steal(a: Agent, b: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  if (!(yield* approach(a, b, 0.17, { gait: 'trot' })) || b.mouthful <= 0.05 || b.duet) return;
  a.set('sniff', { look: b.body.pos, partner: b.id, power: 1 });
  yield () => a.act.t > 0.35;
  if (b.mouthful <= 0.05) return;
  if (r() > 0.25 + 0.5 * edge(a, b)) {
    q.crossVectors(b.body.up, p.subVectors(b.body.pos, a.body.pos));
    b.mover.spin((q.dot(b.body.fwd) > 0 ? 1 : -1) * r.range(1.4, 2.4), 9);
    if (r.chance(0.3)) hub.sound('squeak', b.body.pos, 0.5, pitch(b));
    yield* a.pose('sniff', r.range(0.6, 1.4), { look: b.body.pos, partner: b.id });
    return;
  }
  const spot = new Vector3();
  try {
    if (!(yield* snatch(a, b))) return;
    if (r.chance(0.6)) hub.sound('squeak', b.body.pos, 0.7, pitch(b));
    if (quietSpot(a, spot)) yield* a.go(spot, { gait: 'run', as: 'carry' });
    yield* eatHeld(a);
  } finally {
    a.letGo();
  }
  outcome(a, b, 0.03);
}
/** Where one that eats has the piece in its paws. */
const piece = (b: Agent, out: Vector3): Vector3 =>
  out
    .copy(b.body.pos)
    .addScaledVector(b.body.fwd, 0.047 * b.size)
    .addScaledVector(b.body.up, 0.018 * b.size);
/** Round to where its teeth get at what b is eating, and out of b's paws with it. */
function* snatch(a: Agent, b: Agent): Script<boolean> {
  const at = piece(b, new Vector3()),
    from = q.subVectors(a.body.pos, at).setY(0).normalize(),
    face = Math.atan2(b.body.fwd.x, b.body.fwd.z),
    off = Math.atan2(Math.sin(Math.atan2(from.x, from.z) - face), Math.cos(Math.atan2(from.x, from.z) - face)),
    side = face + clamp(off, -BESIDE, BESIDE),
    { hit, world } = a.hub,
    far = LIPS * a.size;
  p.set(at.x + Math.sin(side) * far, a.body.pos.y, at.z + Math.cos(side) * far);
  if (!world.project(p, a.zone, hit, 0.04) || !(yield* a.go(hit.pos.clone(), { gait: 'trot', partner: b.id }))) return false;
  yield* a.turn(at, 7);
  yield* mouth(
    a,
    at,
    null,
    () => {
      // (It may have been quick enough, or have eaten up.)
      if (b.mouthful <= 0.05 || piece(b, p).distanceTo(at) > 0.02) return null;
      a.take(b.food, b.mouthful, b.morsel);
      b.mouthful = 0;
      b.begin('robbed', 0, protest(b, a));
      return a.food;
    },
    'treat',
  );
  return a.mouthful > 0;
}
function* protest(b: Agent, thief: Agent): Script {
  const r = b.hub.rng;
  yield* b.turn(thief.body.pos, 7);
  yield* b.pose('sniff', r.range(0.8, 1.8), { look: thief.body.pos, power: 0.9 });
  if (r.chance(0.35) && level(b, thief)) yield* b.go(thief.body.pos, { gait: 'trot', near: 0.2 });
}

/** Give way to a higher ranking rat that walks straight at you. */
export function* makeWay(a: Agent, b: Agent): Script {
  const { hub } = a,
    to = new Vector3(),
    side = q.crossVectors(b.body.up, b.body.fwd).dot(p.subVectors(a.body.pos, b.body.pos)) > 0 ? 1 : -1;
  for (const s of [side, -side]) {
    to.copy(a.body.pos).addScaledVector(q.crossVectors(b.body.up, b.body.fwd), s * 0.11);
    if (hub.world.project(to, a.zone, hub.hit, 0.04) && Math.abs(hub.hit.pos.y - a.body.pos.y) < 0.03) {
      yield* a.go(hub.hit.pos, { gait: 'walk' });
      break;
    }
  }
  yield* a.pause(hub.rng.range(0.3, 0.9));
}
