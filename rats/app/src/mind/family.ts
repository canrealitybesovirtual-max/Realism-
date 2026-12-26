import { Vector3 } from 'three';
import { MIN, type Affordance } from '../core/types';
import { WEANED_DAY } from '../sim/lifecycle';
import type { Agent, Script } from './agent';
import { groom, settleIn } from './daily';
import { best, besideOthers, claim } from './places';
import { clamp, ramp, toward } from './util';

/** Days until pups can be trusted out of the nest, and until they are up to a normal day of their own. */
export const NESTLING = 15.5,
  CRAWLS = 11;
export const motherOf = (a: Agent): Agent | null => (a.rat.motherId ? (a.hub.agents.get(a.rat.motherId) ?? null) : null);
export const pupsOf = (a: Agent, out: Agent[] = []): Agent[] => {
  out.length = 0;
  for (const o of a.hub.list) if (o.rat.motherId === a.id && o.days < WEANED_DAY && o.zone === a.zone) out.push(o);
  return out;
};
const UP = new Vector3(0, 1, 0),
  list: Agent[] = [],
  nestAt = new Vector3(),
  gap = new Vector3();
/** Pups of hers that still take milk, wherever they were born. */
export const isNursing = (a: Agent): boolean => a.rat.sex === 'f' && pupsOf(a, list).length > 0;

/** Where the litter lives: the covered bed nearest to the pups when she first looked. She sticks to it for as long as it stands. */
export function nursery(m: Agent, pups: readonly Agent[]): Affordance | null {
  let pick: Affordance | null = null,
    top = -1e9;
  const c = nestAt.set(0, 0, 0);
  for (const p of pups) c.add(p.body.pos);
  if (pups.length) c.divideScalar(pups.length);
  else c.copy(m.body.pos);
  for (const o of m.hub.world.affordances(m.zone)) {
    if (o.kind !== 'sleep') continue;
    if (o.id === m.litterBed) return o;
    const s = 1.4 * m.hub.coverOf(o) - o.pos.distanceTo(c);
    if (s > top) {
      top = s;
      pick = o;
    }
  }
  m.litterBed = pick?.id ?? null;
  return pick;
}
/**
 * 0..1 how much the pups need her now. They are fed about once an hour, less often as they grow; and in the first week or two she
 * spends most of her day on the nest anyway, whether they are hungry or not.
 */
export function callOfPups(m: Agent): number {
  const pups = pupsOf(m, list);
  if (!pups.length) return 0;
  let h = 0,
    w = 0;
  for (const p of pups) {
    h += p.needs.hunger;
    if (p.days < 12) w = Math.max(w, p.needs.warmth);
  }
  const small = 1 - ramp(pups[0]!.days, 9, 23),
    brood = 0.62 * small * (1 - 0.8 * (m.lately['nurse'] ?? 0));
  return clamp(ramp(h / pups.length, 0.18, 0.5) + 0.25 * ramp(w, 0.4, 0.8) + brood) * (pups[0]!.days > 20 ? 0.6 : 1);
}

/** She washes a pup that lies where her tongue gets to it, for as long as it stays there. */
function* wash(m: Agent, pups: readonly Agent[], seconds: number, power: number): Script {
  const { pos, fwd } = m.body,
    near = (p: Agent, far: number): boolean => {
      gap.subVectors(p.body.pos, pos);
      return p.zone === m.zone && gap.length() < far * m.size && gap.dot(fwd) > -0.03 * m.size;
    },
    here = pups.filter(p => near(p, 0.13)),
    pup = here[Math.floor(m.hub.rng() * here.length)];
  if (!pup) return;
  m.set('allogroom', { partner: pup.id, look: pup.body.pos, power, dur: seconds });
  yield () => m.act.t >= seconds || !near(pup, 0.16);
}
/** Lying down to them she stays, and dozes while they drink. Only one that calls from outside the nest gets her up before. */
function* lieOver(m: Agent, pups: readonly Agent[]): Script {
  const { hub } = m,
    r = hub.rng;
  let heard = hub.clock,
    lost = false;
  m.hold = 2;
  const total = Math.max((r.range(9, 18) * MIN) / hub.pace, r.range(35, 60));
  let left = total;
  while (left > 0) {
    const bout = Math.min(left, r.range(35, 90));
    m.set('nurse', { power: 0.3, partner: pups[0]!.id, dur: bout });
    yield (dt, bio) => {
      for (const p of pups)
        if (p.zone === m.zone && p.body.pos.distanceTo(m.body.pos) < 0.17) {
          p.needs.hunger = clamp(p.needs.hunger - (dt / total) * 0.45);
          p.needs.thirst = clamp(p.needs.thirst - (dt / total) * 0.42);
          p.needs.warmth = clamp(p.needs.warmth - bio / 900);
        }
      m.needs.sleep = clamp(m.needs.sleep - dt / 260);
      m.needs.company = clamp(m.needs.company - bio / 900);
      if (hub.clock - heard > 2) {
        heard = hub.clock;
        lost = stray(m) !== null;
      }
      return m.act.t >= bout || lost;
    };
    if (lost) return;
    left -= bout;
    if (left > 6) yield* wash(m, pups, r.range(3, 8), 0.4);
  }
}
export function* nurse(m: Agent): Script {
  const { hub } = m,
    r = hub.rng,
    pups = pupsOf(m),
    nest = nursery(m, pups);
  if (!pups.length) return;
  try {
    m.leave();
    // (Without any bed in the cage the nest is where they lie.)
    const at = nest ? claim(m, nest) : pups[0]!.body.pos.clone();
    if (nest) m.home = nest.id;
    // (The litter itself lies in the way: close is close enough.)
    if (!(yield* m.go(at, { gait: 'walk' })) && m.body.pos.distanceTo(at) > 0.1) return;
    m.packed = true;
    yield* settleIn(m);
    yield* m.pose('sniff', r.range(1, 2), { look: pups[0]!.body.pos });
    yield* wash(m, pups, r.range(3, 7), 0.5);
    yield* lieOver(m, pups);
    yield* m.pose('stretch', r.range(1.5, 2.2));
  } finally {
    m.packed = false;
    m.leave();
  }
}

/** A pup that is too young to walk and lies too far out. */
export function stray(m: Agent): Agent | null {
  const pups = pupsOf(m, list);
  if (!pups.length || pups[0]!.days > 14) return null;
  const nest = nursery(m, pups);
  if (!nest) return null;
  for (const p of pups) if (p.days < 14 && p.hold < 3 && p.body.pos.distanceTo(nest.pos) > 0.19) return p;
  return null;
}
/** Picking up and laying down take this long (s). */
const LIFT = 0.8;
/** The loose skin she takes it by is this far above the ground it lies on (m, for a grown rat). */
const NAPE = 0.066;
/** Pick it up by the loose skin and carry it home. */
export function* retrieve(m: Agent, pup: Agent): Script {
  const nest = nursery(
      m,
      pupsOf(m).filter(p => p !== pup),
    ),
    P = pup.body.pos,
    { world, hit } = m.hub;
  if (!nest) return;
  const home = nest.pos.clone(),
    grip = { low: P.clone(), down: false, off: false },
    nape = new Vector3(),
    has = (): boolean => pup.goal === 'carried';
  if (!(yield* m.go(P.clone(), { gait: 'trot', near: 0.1 }))) return;
  yield* m.turn(P);
  nape.copy(P).y += NAPE * pup.size;
  yield* m.pose('sniff', m.hub.rng.range(0.5, 1.2), { look: nape, partner: pup.id, power: 1 });
  if (pup.hold === 3 || pup.zone !== m.zone || P.distanceTo(m.body.pos) > 0.13) return;
  try {
    grip.low.copy(P);
    pup.begin('carried', 3, inMouth(pup, m, grip));
    yield* m.pose('sniff', LIFT, { look: nape, partner: pup.id, power: 1 });
    yield* m.go(home, { gait: 'trot', as: 'carry', partner: pup.id, until: () => !has() });
    if (!has()) return;
    besideOthers(pup, m.body.pos.distanceTo(home) < 0.12 ? home : P, nape);
    // (Down where it hangs, or as near to the others as her neck reaches.)
    const far = nape.distanceTo(P);
    if (far > 0.025) nape.lerp(P, 1 - 0.025 / far);
    grip.low.copy(world.project(nape, pup.zone, hit, 0.2) ? hit.pos : P);
    nape.copy(grip.low).y += NAPE * pup.size;
    grip.down = true;
    m.set('sniff', { look: nape, partner: pup.id, power: 1 });
    yield () => !has();
  } finally {
    grip.off = true;
  }
}
/** Hanging limp across her mouth: up from where it lay, along with her, and down among the others. Let go of on the way it drops the finger's breadth to the ground. */
function* inMouth(p: Agent, m: Agent, grip: { low: Vector3; down: boolean; off: boolean }): Script {
  const { hub, body: P } = p,
    B = m.body,
    faced = P.fwd.clone(),
    across = new Vector3(),
    mouth = new Vector3();
  let k = 0;
  p.set('huddle', { partner: m.id, power: 0 });
  P.mode = 'held';
  try {
    yield dt => {
      k = toward(k, grip.down ? 0 : 1, dt / LIFT);
      const s = (p.rt.teeth = k * k * (3 - 2 * k));
      mouth
        .copy(B.pos)
        .addScaledVector(B.fwd, 0.095 * m.size)
        .addScaledVector(B.up, 0.018);
      across.crossVectors(B.up, B.fwd);
      if (across.dot(P.fwd) < 0) across.negate();
      if (grip.down) faced.copy(across);
      P.pos.lerpVectors(grip.low, mouth, s);
      P.fwd.lerpVectors(faced, across, s).normalize();
      P.up.lerpVectors(UP, B.up, s).normalize();
      return grip.off || (grip.down && k <= 0);
    };
  } finally {
    P.mode = 'ground';
    p.rt.teeth = 0;
    if (hub.world.project(P.pos, p.zone, hub.hit, 0.2)) p.mover.settle(hub.hit.pos, P.fwd, hub.hit.normal, 0.12 + 4 * P.pos.distanceTo(hub.hit.pos));
  }
}

/** Its own place at her belly: they lie in two rows, noses in under her flanks. Returns which way it faces there. */
function teat(p: Agent, m: Agent, at: Vector3, fwd: Vector3): void {
  const row = pupsOf(m, list),
    i = row.indexOf(p),
    side = i % 2 ? 1 : -1,
    along = (0.025 - (0.065 * ((i >> 1) + 0.5)) / Math.ceil(row.length / 2)) * m.size,
    { pos, fwd: f } = m.body;
  fwd.set(-side * f.z, 0, side * f.x).normalize();
  at.copy(pos)
    .addScaledVector(f, along)
    .addScaledVector(fwd, -(0.012 * m.size + 0.09 * p.size));
}

/** Before the eyes open: sleep in a heap, wriggle toward warmth, search for a teat. Later: crawl about and look out of the hole. */
export function* nestling(p: Agent): Script {
  const { hub } = p,
    r = hub.rng,
    m = motherOf(p),
    at = new Vector3(),
    fwd = new Vector3(),
    nest = best(p, 'sleep', (o, d) => hub.coverOf(o) - 2 * d);
  p.packed = true;
  try {
    if (nest && p.body.pos.distanceTo(nest.pos) > 0.085 && r.chance(0.7)) {
      besideOthers(p, nest.pos, at);
      if (at.distanceTo(p.body.pos) < 0.3) yield* p.go(at, { gait: 'amble' });
    }
    const milk = m && m.act.id === 'nurse' && !m.rat.pregnancy && m.body.pos.distanceTo(p.body.pos) < 0.2;
    if (milk && p.days < CRAWLS) {
      // Blind as it is, it wriggles along to a teat.
      teat(p, m, at, fwd);
      const far = at.distanceTo(p.body.pos);
      if ((far > 0.008 || fwd.angleTo(p.body.fwd) > 0.3) && hub.world.project(at, p.zone, hub.hit, 0.05)) {
        p.set('huddle', { partner: m.id, power: 0.6 });
        p.mover.settle(hub.hit.pos, fwd, hub.hit.normal, 1.5 + far * r.range(70, 120));
        yield () => !p.mover.busy;
      }
    }
    p.asleep = !milk && (p.needs.sleep > 0.2 || r.chance(0.5));
    if (p.days > CRAWLS && !p.asleep && !milk) {
      const k = r();
      if (k < 0.35) yield* p.sniff(r.range(1, 2.5));
      else if (k < 0.55) yield* p.pose('groomFace', r.range(1.2, 3), { power: 0.4 });
      else if (k < 0.75 && nest) {
        besideOthers(p, nest.pos, at);
        yield* p.go(at.set(at.x + r.range(-0.05, 0.05), at.y, at.z + r.range(-0.04, 0.04)), { gait: 'walk' });
      } else yield* p.pose('peek', r.range(2, 4));
      return;
    }
    p.set(milk || p.days < 8 ? 'huddle' : 'sleepPile', { partner: milk ? m!.id : null, power: milk ? 0.6 : 0.2 });
    const secs = r.range(9, 30);
    yield () => p.act.t > secs || (!milk && m?.act.id === 'nurse' && p.act.t > 2 && m.act.t < 1);
    if (r.chance(0.06)) hub.sound('chirp', p.body.pos, 0.25, 1.6);
  } finally {
    p.asleep = p.packed = false;
  }
}
/** An older pup joins its mother when she lies down to nurse. */
export function* suckle(p: Agent): Script {
  const m = motherOf(p),
    at = new Vector3();
  if (!m) return;
  try {
    besideOthers(p, m.body.pos, at);
    p.packed = true;
    if (!(yield* p.go(at, { gait: 'trot' }))) return;
    p.set('huddle', { partner: m.id, power: 0.6 });
    yield () => m.act.id !== 'nurse' && m.act.id !== 'allogroom';
  } finally {
    p.packed = false;
  }
}
/** The last hours before a birth: settled in the nest, tidying, washing, resting. */
export function* confinement(m: Agent): Script {
  const r = m.hub.rng,
    nest = best(m, 'sleep', (o, d) => m.hub.coverOf(o) - 0.2 * d);
  if (!nest) return;
  try {
    m.leave();
    const at = claim(m, nest);
    m.home = nest.id;
    if (!(yield* m.go(at, { gait: 'amble' }))) return;
    m.packed = true;
    yield* settleIn(m);
    yield* m.pose('nest', r.range(3, 7), { power: 0.5 });
    yield* groom(m);
    yield* m.pose('rest', r.range(15, 40), { power: 0.2 });
  } finally {
    m.packed = false;
    m.leave();
  }
}
/**
 * The pups are coming: hunched up in the nest she waits, licks her belly, shifts and strains, and stays until they are there. Then she
 * licks them dry, one after the other, and lies down over them.
 */
export function* delivery(m: Agent): Script {
  const r = m.hub.rng,
    nest = best(m, 'sleep', (o, d) => m.hub.coverOf(o) - 0.2 * d),
    strain = function* (id: 'nurse' | 'rest' | 'groomFlank', secs: number, side = 0): Script {
      m.set(id, { power: 0.3, side, dur: secs });
      // (She stays down over them until they have wriggled out from under her.)
      let born = 0;
      yield dt => (m.rat.pregnancy ? m.act.t >= secs : (born += dt) > 2.5);
    };
  try {
    m.leave();
    // (Without any bed she has them where she is.)
    if (nest) {
      const at = claim(m, nest);
      m.home = nest.id;
      if (!(yield* m.go(at, { gait: 'amble' })) && m.body.pos.distanceTo(at) > 0.1) return;
    }
    m.packed = true;
    yield* settleIn(m);
    while (m.rat.pregnancy) {
      yield* strain('nurse', r.range(8, 16));
      if (m.rat.pregnancy) yield* strain('groomFlank', r.range(4, 9), r.chance(0.5) ? 1 : -1);
      if (m.rat.pregnancy && r.chance(0.4)) yield* strain('rest', r.range(5, 9));
    }
    const pups = pupsOf(m);
    if (!pups.length) return;
    yield* m.pose('sniff', r.range(1, 1.8), { look: pups[0]!.body.pos });
    for (const p of pups.slice(0, 4)) yield* m.pose('allogroom', r.range(3, 6), { partner: p.id, look: p.body.pos, power: 0.5 });
    yield* lieOver(m, pups);
  } finally {
    m.packed = false;
    m.leave();
  }
}
