import { Vector3 } from 'three';
import { MIN, type Affordance } from '../core/types';
import { WEANED_DAY } from '../sim/lifecycle';
import type { Agent, Script } from './agent';
import { groom, settleIn } from './daily';
import { best, besideOthers, claim } from './places';
import { clamp, ramp } from './util';

/** Days until pups can be trusted out of the nest, and until they are up to a normal day of their own. */
export const NESTLING = 15.5,
  CRAWLS = 11;
export const motherOf = (a: Agent): Agent | null => (a.rat.motherId ? (a.hub.agents.get(a.rat.motherId) ?? null) : null);
export const pupsOf = (a: Agent, out: Agent[] = []): Agent[] => {
  out.length = 0;
  for (const o of a.hub.list) if (o.rat.motherId === a.id && o.days < WEANED_DAY && o.zone === a.zone) out.push(o);
  return out;
};
const list: Agent[] = [],
  nestAt = new Vector3();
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

export function* nurse(m: Agent): Script {
  const { hub } = m,
    r = hub.rng,
    pups = pupsOf(m),
    nest = nursery(m, pups);
  if (!pups.length || !nest) return;
  try {
    m.leave();
    const at = claim(m, nest);
    m.home = nest.id;
    // (The litter itself lies in the way: close is close enough.)
    if (!(yield* m.go(at, { gait: 'walk' })) && m.body.pos.distanceTo(at) > 0.1) return;
    m.packed = true;
    yield* settleIn(m);
    yield* m.pose('sniff', r.range(1, 2), { look: pups[0]!.body.pos });
    const lick = pups[Math.floor(r() * pups.length)]!;
    yield* m.pose('allogroom', r.range(3, 7), { partner: lick.id, look: lick.body.pos, power: 0.5 });
    // Lying down to them she stays, and dozes while they drink.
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
        return m.act.t >= bout;
      };
      left -= bout;
      if (left > 6) {
        const p = pups[Math.floor(r() * pups.length)]!;
        if (p.zone === m.zone) yield* m.pose('allogroom', r.range(3, 8), { partner: p.id, look: p.body.pos, power: 0.4 });
      }
    }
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
/** Pick it up by the loose skin and carry it home. */
export function* retrieve(m: Agent, pup: Agent): Script {
  const nest = nursery(
    m,
    pupsOf(m).filter((p) => p !== pup),
  );
  if (!nest) return;
  const home = nest.pos.clone(),
    r = m.hub.rng,
    d = { over: false },
    spot = new Vector3();
  if (!(yield* m.go(pup.body.pos.clone(), { gait: 'trot', near: 0.1 }))) return;
  yield* m.turn(pup.body.pos);
  yield* m.pose('sniff', r.range(0.5, 1.2), { look: pup.body.pos, partner: pup.id, power: 1 });
  try {
    pup.begin(
      'carried',
      3,
      (function* (): Script {
        try {
          pup.set('held', { partner: m.id, power: 0 });
          pup.body.mode = 'held';
          yield () => {
            const B = m.body;
            pup.body.pos
              .copy(B.pos)
              .addScaledVector(B.fwd, 0.095 * m.size)
              .addScaledVector(B.up, 0.018);
            pup.body.fwd.copy(B.fwd);
            pup.body.up.copy(B.up);
            return d.over;
          };
        } finally {
          pup.body.mode = 'ground';
        }
      })(),
    );
    yield* m.go(home, { gait: 'trot', as: 'carry', partner: pup.id });
  } finally {
    d.over = true;
    besideOthers(pup, m.body.pos.distanceTo(home) < 0.12 ? home : pup.body.pos, spot);
    if (m.hub.world.project(spot, pup.zone, m.hub.hit, 0.2)) pup.place(m.hub.hit.pos, m.hub.hit.normal);
  }
}

/** Before the eyes open: sleep in a heap, wriggle toward warmth, search for a teat. Later: crawl about and look out of the hole. */
export function* nestling(p: Agent): Script {
  const { hub } = p,
    r = hub.rng,
    m = motherOf(p),
    at = new Vector3(),
    nest = best(p, 'sleep', (o, d) => hub.coverOf(o) - 2 * d);
  p.packed = true;
  try {
    if (nest && p.body.pos.distanceTo(nest.pos) > 0.085 && r.chance(0.7)) {
      besideOthers(p, nest.pos, at);
      if (at.distanceTo(p.body.pos) < 0.3) yield* p.go(at, { gait: 'amble' });
    }
    const milk = m && m.act.id === 'nurse' && m.body.pos.distanceTo(p.body.pos) < 0.2;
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
