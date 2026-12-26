import { Vector3 } from 'three';
import { DAY, HOUR } from '../core/types';
import { canSire, inSeason } from '../sim/family';
import { called } from '../sim/nest';
import { TREAT, type Agent, type Hold, type Script } from './agent';
import * as daily from './daily';
import * as family from './family';
import { appeal } from './needs';
import * as fun from './pastimes';
import * as social from './social';
import { appetite, LIPS, mouth, paid } from './training';
import { aware } from './memory';
import { best, nearYou, NO, quietSpot } from './places';
import { SMELL } from './scent';
import { dares, handInReach, hide, lured, meetHand, mostTimid, smelt, squareUp, visitYou } from './trust';
import { clamp, ramp } from './util';

/** One thing a rat may decide to do: how much it wants to right now (0 = not at all, about 1 = strongly), and the story of doing it. */
interface Goal {
  id: string;
  hold: Hold;
  /** Worth getting up for. */
  rouses?: boolean;
  want(a: Agent): number;
  run(a: Agent): Script;
}

const has = (a: Agent, kind: 'wheel' | 'dig' | 'chew' | 'perch' | 'climb' | 'lever' | 'food' | 'water'): boolean => {
  for (const o of a.hub.world.affordances(a.zone)) if (o.kind === kind && a.can(o)) return true;
  return false;
};
const hasItem = (a: Agent, item: 'tunnel' | 'ball'): boolean => {
  for (const o of a.hub.world.affordances(a.zone)) if (o.kind === 'play' && a.can(o) && a.hub.item(o.itemId)?.kind === item) return true;
  return false;
};
const wild = (a: Agent): number => (0.35 + 0.65 * a.hub.lively) * (1 - 0.65 * a.low);
const nimble = (a: Agent): boolean => a.days >= 17 && a.rt.morph.coordination > 0.35 && a.rt.morph.belly < 0.75;
const grown = (a: Agent): boolean => a.days >= family.NESTLING;

/** What calls it to the nest now: it sets out this many seconds before, and in time to lie there however fast the days go by. */
const drawn = (a: Agent, lead: number): ReturnType<typeof called> => {
  const { bio, speed } = a.hub.state.time;
  return called(a.rat, bio, Math.max(lead, 60 * speed));
};

/** The most promising other rat for something, by a score; remembered until the goal runs. */
const chosen = new WeakMap<Agent, Record<string, Agent>>();
function partner(a: Agent, goal: string, score: (b: Agent, d: number) => number, most: Hold = 1): number {
  let top = 0,
    who: Agent | null = null;
  for (const b of a.hub.list) {
    if (b === a || b.zone !== a.zone || !social.open(b, most)) continue;
    const d = b.body.pos.distanceTo(a.body.pos);
    if (Math.abs(b.body.pos.y - a.body.pos.y) > 0.3) continue;
    const s = score(b, d) - 0.25 * d;
    if (s > top) {
      top = s;
      who = b;
    }
  }
  if (who) {
    let m = chosen.get(a);
    if (!m) chosen.set(a, (m = {}));
    m[goal] = who;
  }
  return top;
}
const other = (a: Agent, goal: string): Agent | null => {
  const b = chosen.get(a)?.[goal];
  return b && a.hub.agents.get(b.id) === b ? b : null;
};
const withOther = (goal: string, f: (a: Agent, b: Agent) => Script) =>
  function* (a: Agent): Script {
    const b = other(a, goal);
    if (b) yield* f(a, b);
  };

const treatNear = (a: Agent) =>
  best(a, 'treat', (o, d) => {
    const k = aware(a, o);
    return k < 0.15 ? NO : k - 0.5 * d;
  });
export function* fetchTreat(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    o = treatNear(a),
    at = new Vector3();
  if (!o) return;
  try {
    // (Up to it, not over it.)
    const near = o.pos.distanceTo(o.focus) < 0.03 ? LIPS * a.size : 0;
    if (!(yield* a.visit(o, { gait: dares(a, 'take') ? 'trot' : 'walk', near }))) return;
    yield* squareUp(a, o.focus, LIPS);
    yield* a.pose('sniff', r.range(0.25, 0.7), { look: o.focus, power: 1 });
    yield* mouth(
      a,
      o.focus,
      null,
      () => {
        const g = hub.world.use(o, a.id, 0.1, hub.state);
        if (g <= 0) return null;
        paid(a, appetite(a));
        a.take('treat', g, TREAT);
        return 'treat';
      },
      'treat',
    );
    if (!a.mouthful) return;
    if (!dares(a, 'take') || r.chance(0.4)) {
      a.leave();
      if (quietSpot(a, at)) yield* a.go(at, { gait: 'trot', as: 'carry' });
    }
    yield* daily.eatHeld(a);
    yield* a.sniff(r.range(0.8, 1.8));
  } finally {
    a.letGo();
    a.leave();
  }
}
/** Hungry or thirsty and nothing known: follow the nose, or search. */
function* search(a: Agent): Script {
  const dir = { x: 0, z: 0 },
    to = new Vector3(),
    { hub } = a;
  for (let i = 0; i < 4; i++) {
    const s = hub.scents.gradient(a.zone, SMELL.food, a.body.pos.x, a.body.pos.z, dir);
    if (s < 0.02 || a.needs.thirst > a.needs.hunger) break;
    to.copy(a.body.pos);
    to.x += dir.x * 0.16;
    to.z += dir.z * 0.16;
    if (!hub.world.project(to, a.zone, hub.hit, 0.12) || !(yield* a.go(hub.hit.pos, { gait: 'walk' }))) break;
    yield* a.sniff(hub.rng.range(0.5, 1.2));
    if (daily.foodPick(a)) return;
  }
  yield* daily.explore(a);
}

const GOALS: readonly Goal[] = [
  {
    id: 'eat',
    hold: 2,
    want: a =>
      a.days < 16
        ? 0
        : a.needs.hunger < 0.2 || !daily.foodPick(a)
          ? 0
          : Math.pow(clamp((a.needs.hunger - 0.2) / 0.27, 0, 1.6), 1.3) * (0.85 + 0.3 * a.rat.personality.food),
    run: daily.eat,
  },
  {
    id: 'drink',
    hold: 2,
    want: a => (a.days < 16 ? 0 : a.needs.thirst < 0.2 || !daily.waterPick(a) ? 0 : Math.pow(clamp((a.needs.thirst - 0.2) / 0.34, 0, 1.6), 1.4)),
    run: daily.drink,
  },
  {
    id: 'search',
    hold: 1,
    want: a =>
      a.days < 20
        ? 0
        : Math.max(
            a.needs.hunger > 0.4 && !daily.foodPick(a) ? a.needs.hunger : 0,
            a.needs.thirst > 0.4 && !daily.waterPick(a) ? a.needs.thirst : 0,
          ) *
          0.9 *
          appeal(a, 'search'),
    run: search,
  },
  {
    id: 'sleep',
    hold: 0,
    want: a =>
      (1.15 * ramp(a.needs.sleep, 0.45 + 0.18 * a.hub.lively, 0.68 + 0.18 * a.hub.lively) + 0.7 * ramp(a.needs.sleep, 0.8, 0.96)) *
      // Nobody drops off with the blood still up: it takes a wash and a rest first.
      (1 - ramp(a.heat, 0.22, 0.4) * (1 - ramp(a.needs.sleep, 0.85, 0.95))) *
      (a.bored < 0.3 && a.trust > 0.4 && a.hub.player.stir > 0.3 && a.hub.player.pos.distanceTo(a.body.pos) < 1.2 ? 0.6 : 1),
    run: daily.sleep,
  },
  {
    id: 'groom',
    hold: 0,
    want: a => (0.8 * ramp(a.dirt, 0.4, 0.95) + 0.3 * settling(a) * ramp(a.dirt, 0.1, 0.4)) * (1 - 0.5 * a.low),
    run: daily.groom,
  },
  {
    id: 'rest',
    hold: 0,
    want: a => (0.17 + 0.28 * (1 - a.hub.lively) + 0.35 * a.low + 0.35 * settling(a) + (a.stage === 'senior' ? 0.12 : 0)) * appeal(a, 'rest'),
    run: daily.rest,
  },
  {
    id: 'explore',
    hold: 0,
    want: a => (nimble(a) ? (0.12 + 0.72 * ramp(a.needs.curiosity, 0.15, 0.95)) * wild(a) * (1 - 0.55 * (a.lately['explore'] ?? 0)) : 0),
    run: daily.explore,
  },
  {
    id: 'investigate',
    hold: 0,
    want: a => (a.novel && nimble(a) ? (0.35 + 0.5 * a.rat.personality.curious) * a.novelty * (1 - 0.6 * a.low) : 0),
    run: daily.investigate,
  },
  {
    id: 'wheel',
    hold: 1,
    want: a =>
      a.days > 24 && a.rt.morph.belly < 0.35 && a.needs.play > 0.2 && has(a, 'wheel')
        ? (0.2 + 0.68 * a.needs.play) * wild(a) * appeal(a, 'wheel') * (a.stage === 'senior' ? 0.4 : 1) * (0.55 + 0.9 * wheelTaste(a))
        : 0,
    run: fun.wheel,
  },
  {
    id: 'dig',
    hold: 0,
    want: a => (nimble(a) && has(a, 'dig') ? (0.16 + 0.4 * a.needs.play) * wild(a) * appeal(a, 'dig') : 0),
    run: fun.dig,
  },
  {
    id: 'chew',
    hold: 0,
    want: a => (a.days > 24 && a.gnaw > 0.25 && has(a, 'chew') ? 0.62 * ramp(a.gnaw, 0.2, 1) * appeal(a, 'chew') : 0),
    run: fun.chew,
  },
  {
    id: 'perch',
    hold: 0,
    want: a => (nimble(a) && a.leapLimit > 0.1 && has(a, 'perch') ? 0.34 * wild(a) * appeal(a, 'perch') * (0.7 + 0.6 * a.rat.personality.bold) : 0),
    run: fun.perch,
  },
  {
    id: 'climb',
    hold: 0,
    want: a => (a.canClimb && a.stage !== 'senior' && has(a, 'climb') ? (0.12 + 0.4 * a.needs.play) * wild(a) * appeal(a, 'climb') : 0),
    run: fun.clamber,
  },
  {
    id: 'tunnel',
    hold: 0,
    want: a => (nimble(a) && hasItem(a, 'tunnel') ? (0.12 + 0.45 * a.needs.play) * wild(a) * appeal(a, 'tunnel') : 0),
    run: fun.tunnel,
  },
  {
    id: 'ball',
    hold: 0,
    want: a => (nimble(a) && hasItem(a, 'ball') ? (0.1 + 0.4 * a.needs.play) * wild(a) * appeal(a, 'ball') : 0),
    run: fun.ball,
  },
  {
    id: 'lever',
    hold: 0,
    want: a => (nimble(a) && has(a, 'lever') ? (0.1 + 0.2 * a.needs.curiosity + 0.6 * a.learner.mem.q.free[5]!) * wild(a) * appeal(a, 'lever') : 0),
    run: fun.lever,
  },
  {
    id: 'nest',
    hold: 1,
    want: a => {
      if (a.days < 35) return 0;
      const due = a.rat.pregnancy ? a.rat.pregnancy.due - a.hub.state.time.bio : Infinity,
        soon = due < 4 * DAY;
      const w =
        (0.12 + 0.35 * a.needs.warmth + (soon ? 0.4 - 0.2 * ramp(due, DAY, 3 * DAY) : 0) + (family.isNursing(a) ? 0.2 : 0)) * appeal(a, 'nest');
      return w > 0.15 && (soon || fun.nestJob(a)) ? w : 0;
    },
    run: a => (a.rat.pregnancy ? fun.readyNest(a) : fun.buildNest(a, 3)),
  },
  {
    id: 'popcorn',
    hold: 0,
    want: a =>
      a.days > 20 && a.days < 260 && a.rt.mood.joy > 0.45 && a.body.up.y > 0.97 && a.cover < 0.6
        ? 0.4 * a.rt.mood.joy * a.needs.play * appeal(a, 'popcorn')
        : 0,
    run: fun.popcorn,
  },
  // ── other rats
  {
    id: 'greet',
    hold: 1,
    want: a =>
      grown(a)
        ? partner(a, 'greet', b => (social.likes(a, b) < 0.2 ? 0 : (0.56 + 0.4 * a.needs.company) * (0.7 + 0.6 * a.rat.personality.social)), 0) *
          appeal(a, 'greet')
        : 0,
    run: withOther('greet', social.greet),
  },
  {
    id: 'meet',
    hold: 1,
    want: a =>
      a.days > 28
        ? partner(a, 'meet', b => (b.days < 28 || social.likes(a, b) >= 0.2 ? 0 : 0.8 + 0.35 * a.rat.personality.bold)) *
          (1 - 0.55 * (a.lately['meet'] ?? 0))
        : 0,
    run: withOther('meet', social.meet),
  },
  {
    id: 'court',
    hold: 1,
    want: a => {
      const s = a.hub.state,
        hour = (s.time.bio / HOUR) % 24;
      if ((hour < 19 && hour > 8) || !canSire(a.rat, s.time.bio)) return 0;
      return partner(a, 'court', b => (inSeason(s, b.rat) ? 1.4 : 0)) * (1 - 0.6 * (a.lately['court'] ?? 0));
    },
    run: withOther('court', social.court),
  },
  {
    id: 'playFight',
    hold: 1,
    want: a =>
      a.days > 18 && a.rt.morph.belly < 0.3 && a.romp > 0.3
        ? partner(a, 'playFight', b =>
            social.likes(a, b) < 0.2 || b.days < 18 || b.rt.morph.belly > 0.3
              ? 0
              : (0.15 + 0.85 * a.romp) * (0.55 + 0.6 * b.romp) * (0.7 + 0.5 * a.rat.personality.social),
          ) *
          (0.4 + 0.6 * wild(a)) *
          (a.days < 75 ? 1.35 : 1) *
          (1 - 0.4 * (a.lately['playFight'] ?? 0))
        : 0,
    run: withOther('playFight', social.playFight),
  },
  {
    id: 'allogroom',
    hold: 1,
    want: a =>
      a.days > 28
        ? partner(
            a,
            'allogroom',
            b => (social.likes(a, b) < 0.3 ? 0 : (0.7 + 0.35 * a.needs.company) * (0.66 + 0.4 * social.likes(a, b)) + 0.1 * b.dirt),
            // (Indoors that is for the sleepy hours; of an evening there is a cage to see to.)
          ) *
          appeal(a, 'allogroom') *
          (a.cover > 0.8 ? 1 - 0.7 * a.hub.lively : 1)
        : 0,
    run: withOther('allogroom', social.allogroom),
  },
  {
    id: 'follow',
    hold: 0,
    want: a =>
      nimble(a)
        ? partner(
            a,
            'follow',
            b =>
              b.body.speed < 0.06 || social.likes(a, b) < 0.25
                ? 0
                : 0.16 + 0.35 * a.needs.company + (b.id === a.rat.motherId ? 0.35 : 0) + (a.days < 45 ? 0.1 : 0),
            2,
          ) * appeal(a, 'follow')
        : 0,
    run: withOther('follow', social.follow),
  },
  {
    id: 'steal',
    hold: 1,
    want: a =>
      a.days > 22 && a.needs.hunger > 0.2
        ? partner(a, 'steal', (b, d) => (b.mouthful > 0.15 && d < 0.5 ? (0.25 + 0.5 * a.rat.personality.food) * (0.5 + social.edge(a, b)) : 0), 2) *
          appeal(a, 'steal')
        : 0,
    run: withOther('steal', social.steal),
  },
  {
    // Mites: on its rounds or at rest, every half minute or so it has to stop and scratch.
    id: 'itch',
    hold: 0,
    want: a => {
      const ill = a.rat.illness;
      if (ill?.kind !== 'mites' || a.hold || a.act.holding || a.body.up.y < 0.9 || (a.mover.busy && a.mover.motion !== 'walk')) return 0;
      return a.hub.rng.chance(ill.severity * 0.08) ? 2 : 0;
    },
    run: daily.scratch,
  },
  // ── mothers and pups
  { id: 'nurse', hold: 1, rouses: true, want: a => (family.isNursing(a) ? 1.25 * family.callOfPups(a) : 0), run: family.nurse },
  {
    id: 'retrieve',
    hold: 2,
    rouses: true,
    want: a => {
      if (!family.isNursing(a)) return 0;
      const p = family.stray(a);
      if (!p) return 0;
      let m = chosen.get(a);
      if (!m) chosen.set(a, (m = {}));
      m['retrieve'] = p;
      return 2.4; // before her own supper
    },
    run: withOther('retrieve', family.retrieve),
  },
  {
    id: 'confinement',
    hold: 1,
    want: a => (a.zone === 'cage' && a.rat.pregnancy && a.rat.pregnancy.due - a.hub.state.time.bio < 0.2 * DAY ? 0.85 : 0),
    run: family.confinement,
  },
  { id: 'delivery', hold: 2, rouses: true, want: a => (a.zone === 'cage' && drawn(a, 0.75 * HOUR) === 'pups' ? 4 : 0), run: family.delivery },
  {
    id: 'lastSleep',
    hold: 2,
    want: a => (drawn(a, 3 * HOUR) === 'rest' ? 4 : 0),
    run: a => daily.lastSleep(a, () => drawn(a, 3.5 * HOUR) !== 'rest'),
  },
  { id: 'nestling', hold: 0, want: a => (a.days < family.NESTLING ? 2 : a.days < 21 ? 0.25 : 0), run: family.nestling },
  {
    id: 'suckle',
    hold: 1,
    want: a => (grown(a) && a.days < 25 && family.motherOf(a)?.act.id === 'nurse' ? 0.5 + a.needs.hunger : 0),
    run: family.suckle,
  },
  // ── you
  {
    id: 'treat',
    hold: 2,
    rouses: true,
    want: a => (nimble(a) && treatNear(a) ? (0.75 + 0.5 * a.rat.personality.food) * (0.35 + 0.65 * appetite(a)) * (1 - 0.7 * a.wary) : 0),
    run: fetchTreat,
  },
  {
    id: 'hand',
    hold: 2,
    rouses: true,
    want: a => {
      const o = a.hub.offer;
      if (!o.active || !grown(a) || a.hub.clock - o.since < 0.35 || !smelt(a)) return 0;
      const reach = handInReach(a);
      if (!reach && !dares(a, 'take')) return dares(a, 'sniff') ? 0 : a.cover < 0.6 ? 0.6 : 0;
      return (o.what === 'treat' ? 0.55 + 0.8 * appetite(a) : 0.6 + 0.6 * a.trust) * (1 - 0.55 * a.bored) * (reach ? 1 : 0.7);
    },
    run: meetHand,
  },
  {
    id: 'hide',
    hold: 1,
    want: a =>
      grown(a)
        ? Math.max(1.05 * ramp(a.wary, 0.25, 0.65) * (mostTimid(a) ? 1 : 0.5), 0.9 * ramp(a.needs.safety, 0.72, 0.95)) *
          (1 - 0.5 * (a.lately['hide'] ?? 0))
        : 0,
    run: hide,
  },
  {
    id: 'visitYou',
    hold: 1,
    want: a => {
      const p = a.hub.player;
      if (!nimble(a) || !p.known || !dares(a, 'take')) return 0;
      const d = p.pos.distanceTo(a.body.pos);
      return d > 1.7
        ? 0
        : (0.95 * a.trust * (0.6 + 0.5 * a.rat.personality.social) + 0.3 * a.learner.mem.q.free[6]!) * (1 - a.bored) * (1 - ramp(d, 1.1, 1.7));
    },
    run: a => visitYou(a, out => nearYou(a, out)),
  },
];
/** Excited, and tired of it: time to calm down. */
const settling = (a: Agent): number => ramp(a.heat, 0.2, 0.5) * (1 - ramp(a.needs.play, 0.5, 0.8));
/** Restless rats run most. */
const wheelTaste = (a: Agent): number => clamp(0.5 + 0.5 * (0.5 - a.rat.personality.calm) + 0.3 * (a.rat.personality.bold - 0.5));
/** Seconds of sleep that nothing small breaks into. */
const NAP = 150;
const score = new Float64Array(GOALS.length);
/**
 * Decide. A running activity keeps a bonus that wears off, so nobody dithers, and something else has to be clearly better to break in.
 * Among wants of nearly the same strength chance decides, so no two evenings are alike.
 */
export function think(a: Agent): void {
  const { hub } = a,
    idle = a.idle;
  if (lured(a)) {
    a.begin('hand', 2, meetHand(a));
    a.drive = 1;
    return;
  }
  if (a.hold >= 2) return;
  const r = hub.rng,
    // (Stirring in its sleep it is as good as asleep.)
    abed = a.asleep || (a.goal === 'sleep' && a.sleptAt > a.since),
    dozed = abed ? hub.clock - a.sleptAt : 0;
  let top = 0;
  for (let i = 0; i < GOALS.length; i++) {
    const g = GOALS[i]!;
    if (!idle && g.id === a.goal) {
      score[i] = 0;
      continue;
    }
    let s = g.want(a);
    if (s > 0) s = Math.max(0, s * r.range(0.88, 1.12));
    if (s > 0.35 && g.rouses && abed) s += 1.6;
    score[i] = s;
    if (s > top) top = s;
  }
  if (!idle) {
    const cur = GOALS.find(g => g.id === a.goal),
      t = hub.clock - a.since,
      now = Math.max(cur ? cur.want(a) : 0, a.drive * Math.exp(-t / 25)),
      // Once at something it stays with it; once asleep, only an empty belly gets it up in the first minutes.
      bar = Math.max(now, 0.3) + 0.24 + 0.35 * Math.exp(-t / 18) + (a.hold === 1 ? 0.2 : 0) + (abed ? (dozed < NAP ? 0.9 : 0.45) : 0);
    if (top < bar) return;
  } else if (top < 0.08) {
    a.begin('idle', 0, daily.fidget(a));
    return;
  }
  let sum = 0;
  const T = 0.05;
  for (let i = 0; i < GOALS.length; i++) {
    const s = score[i]!;
    score[i] = s > 0 && s > top - 0.3 ? Math.exp((s - top) / T) : 0;
    sum += score[i]!;
  }
  let k = r() * sum,
    pick = 0;
  for (let i = 0; i < GOALS.length; i++)
    if (score[i]! > 0) {
      pick = i;
      if ((k -= score[i]!) <= 0) break;
    }
  const g = GOALS[pick]!,
    waking = a.asleep;
  a.begin(g.id, g.hold, waking ? roused(a, g.run) : idle && r.chance(0.3) ? paused(a, g.run) : g.run(a));
  a.drive = top;
}
/** You have only just sat down to watch: the last one in view turns back at the nest, and goes on with its rounds. */
export function stayInView(a: Agent): void {
  const { hub } = a;
  if (a.hold >= 2 || a.fear > 0.3 || a.rat.needs.sleep > 0.6) return;
  if (hub.world.cover(a.mover.busy ? a.mover.goal : a.body.pos, a.zone) < 0.8) return;
  for (const o of hub.list) if (o !== a && o.zone === a.zone && o.cover < 0.8 && o.goal !== 'hide') return;
  a.begin('explore', 1, daily.explore(a));
  a.drive = 0.6;
}
function* roused(a: Agent, run: (a: Agent) => Script): Script {
  a.awakeSince = a.hub.clock;
  yield* a.pose('rest', a.hub.rng.range(1.2, 2.6), { power: 0.3 });
  if (a.hub.rng.chance(0.5)) yield* a.pose('stretch', a.hub.rng.range(1.8, 2.6));
  yield* run(a);
}
/** A breath between one thing and the next. */
function* paused(a: Agent, run: (a: Agent) => Script): Script {
  yield* a.pose(a.hub.rng.chance(0.55) ? 'idle' : 'sniff', a.hub.rng.range(1.8, 4), { power: 0.5 });
  yield* run(a);
}
