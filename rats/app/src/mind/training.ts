import { Quaternion, Vector3 } from 'three';
import type { Act, Lesson, TrickId, Where } from '../core/types';
import type { Agent, Script } from './agent';
import { CUE_TRICKS, FULL, IN_TIME, isTrick, type ActionId, type CueTrick } from './learning';
import { pressLever } from './pastimes';
import { best, wander } from './places';
import { dares, meetHand, smelt } from './trust';
import { D } from '../world/kinds';
import { clamp, len } from './util';

const p = new Vector3(),
  q = new Vector3();
/** Seconds it goes on trying things for a treat, and how long a click keeps it waiting for one. */
const GIVE_UP = 6,
  TRUST_CLICK = 9;
export const isCue = (t: TrickId): t is CueTrick => t !== 'maze';

const ballOf = (a: Agent) => best(a, 'play', (o, d) => (a.hub.item(o.itemId)?.kind === 'ball' ? -d : -1e9));
const leverOf = (a: Agent) => best(a, 'lever', (_o, d) => -d);
const gapOf = (a: Agent) => best(a, 'perch', (o, d) => (a.hub.item(o.itemId)?.kind === 'gap' ? -d : -1e9));

/** What a treat is worth to this rat now, 0..1: hunger and greed raise it, a full belly takes it away. */
export const appetite = (a: Agent): number => clamp((0.42 + 0.38 * a.rat.personality.food + 0.4 * a.needs.hunger) * (1 - 0.8 * a.full * a.full));

/** Bring the records page up to date from what has really been learned. */
export function record(a: Agent, only?: CueTrick): void {
  for (const t of CUE_TRICKS) {
    if (only && t !== only) continue;
    const n = a.learner.mem.trials[t];
    if (!n) continue;
    const s = (a.rat.skills[t] ??= { level: 0, trials: 0, lastBio: 0 });
    s.level = Math.round(a.learner.level(t) * 1000) / 1000;
    s.trials = n;
    if (only) s.lastBio = Math.round(a.hub.state.time.bio);
  }
}

/** What each trick looks like when it is carried so far. */
const LOOKS: Record<CueTrick, readonly (readonly [number, string])[]> = {
  come: [
    [0.05, 'Looked at you and stayed where it was'],
    [0.3, 'A step or two toward you'],
    [0.6, 'Half way to you'],
    [FULL, 'Most of the way to you'],
    [2, 'Came right up to you'],
  ],
  spin: [
    [0.35, 'A step to the side'],
    [0.62, 'Half a turn'],
    [FULL, 'Most of a turn'],
    [2, 'A full turn'],
  ],
  stand: [
    [0.35, 'Front paws off the ground'],
    [0.62, 'Half way up'],
    [FULL, 'Nearly upright'],
    [2, 'Stood right up'],
  ],
  fetch: [
    [0.15, 'Went to see the ball'],
    [0.35, 'Sniffed at the ball'],
    [0.55, 'Nudged the ball'],
    [FULL, 'Picked the ball up and dropped it'],
    [2, 'Brought the ball'],
  ],
  jump: [
    [0.35, 'Went toward the gap'],
    [0.6, 'Looked across the gap'],
    [FULL, 'Measured the jump and thought better of it'],
    [2, 'Jumped the gap'],
  ],
  lever: [
    [0.3, 'Went toward the lever'],
    [0.55, 'Sniffed at the lever'],
    [FULL, 'Paws on the lever'],
    [2, 'Pressed the lever'],
  ],
};
const OTHER: Record<Exclude<ActionId, CueTrick>, string> = {
  beg: 'Begged instead',
  sniff: 'Sniffed about instead',
  groom: 'Washed instead',
  wander: 'Wandered off',
  watch: 'Watched you and waited',
};
/** What it made of a signal, as you would put it. */
export function told(trick: CueTrick, act: ActionId, got: number): string {
  if (!isTrick(act)) return OTHER[act];
  const [, words] = LOOKS[act].find(([to]) => got < to)!;
  return act === trick ? words : `Not that: ${words[0]!.toLowerCase()}${words.slice(1)}`;
}
/** A click or a treat arrives: did it come while the rat still knew what for? */
export function timed(a: Agent, what: 'click' | 'treat'): void {
  const t = a.attempt;
  if (!t || (t[what] && t[what] !== 'early')) return;
  const gap = a.hub.clock - a.attemptAt;
  if (gap > 12) return;
  const bridged = what === 'treat' && t.click === 'inTime' && a.learner.mem.click > 0.25;
  t[what] = gap <= IN_TIME || bridged ? 'inTime' : 'late';
}
/** Seconds for which a try is worth talking about. */
const NEWS = 25;
function timing(a: Agent): string | null {
  const now = a.hub.clock,
    t = now - a.attemptAt < NEWS ? a.attempt : null;
  if (!t) {
    // No cue, only click and treat: that is how the click gets its meaning.
    if (now - a.clickAt > NEWS || a.paidAt < a.clickAt) return null;
    return a.paidAt - a.clickAt < 3 ? 'The treat came right after the click' : 'The treat came long after the click';
  }
  if (!t.asked) return t.click || t.treat ? 'That paid for something else: save it for a step the right way' : null;
  if (t.click === 'late') return 'The click came too late';
  if (t.click === 'early') return 'The click came too early';
  if (t.treat === 'late') return 'The treat came too late to mean that';
  if (t.treat) return t.click ? 'Click and treat in time' : 'The treat came in time';
  return t.click ? 'The click came in time, now the treat' : null;
}
const card: Lesson = { click: 0, did: null, timing: null, keen: 1, busy: false, last: null };
/** How training goes, for the interface. */
export function lesson(a: Agent): Lesson | null {
  if (a.days < 21) return null;
  card.click = a.learner.mem.click;
  card.did = a.attempt && a.hub.clock - a.attemptAt < NEWS ? a.attempt.did : null;
  card.timing = timing(a);
  card.keen = Math.min(a.learner.keen, 1.4 * appetite(a), 1);
  card.busy = a.goal === 'cue';
  card.last = a.attempt;
  return card;
}

/** Is the treat there for the taking? */
const served = (a: Agent): boolean => {
  const o = a.hub.offer;
  return o.active && o.what === 'treat' && a.hub.nav(a.zone) && dares(a, 'sniff') && smelt(a);
};
/** Looking up at you after doing its bit, until the treat comes, a click says it will, or it gives up. */
function* lookUp(a: Agent, pos: Vector3, secs: number, since: number, act: ActionId): Script {
  // (With the ball laid before its nose only the eyes go up.)
  if (act !== 'fetch') yield* a.turn(pos, 5);
  a.set('idle', { look: pos, power: 0.6, dur: secs });
  yield () => a.act.t >= secs || served(a) || a.clickedAt > since;
  if (a.clickedAt <= since || served(a)) return;
  // It knows that sound: up on its haunches, and all eyes on the hand.
  const until = a.clickedAt + TRUST_CLICK * a.learner.mem.click;
  while (a.hub.clock < until && !served(a) && a.paidAt < since) {
    a.set('beg', { look: pos, power: 0.7, dur: 1.6 });
    yield () => a.act.t >= 1.6 || served(a);
  }
}

/**
 * A signal was given: look up, make up its mind, do something, and see what comes of it.
 * `meant` is false for a rat that overheard what was said to another.
 */
export function* answer(a: Agent, trick: CueTrick, from: Vector3, meant = true): Script {
  const { hub } = a,
    r = hub.rng,
    L = a.learner,
    pos = from.clone(),
    o = hub.offer;
  L.forget(hub.state.time.bio);
  a.metAt = hub.clock;
  a.attempt = null;
  const sure = L.sure(trick),
    bias: Partial<Record<ActionId, number>> = {
      watch: 0.35 * a.fear + 0.3 * a.full * a.full + 0.12 * a.wary,
      groom: 0.1 * a.dirt,
      wander: 0.15 * a.needs.curiosity + 0.15 * a.full,
      come: 0.22 * (a.trust - 0.5),
    };
  if (!ballOf(a)) bias.fetch = -9;
  if (!gapOf(a)) bias.jump = -9;
  if (!leverOf(a)) bias.lever = -9;
  if (!hub.nav(a.zone)) {
    bias.come = bias.wander = -9;
  }
  // A treat held near the nose leads it a good part of the way.
  if (o.active && o.what === 'treat' && o.pos.distanceTo(a.body.pos) < 0.5 && (trick === 'spin' || trick === 'stand' || trick === 'come'))
    bias[trick] = (bias[trick] ?? 0) + 0.3;
  let others = 0;
  for (const b of hub.list) if (b !== a && b.zone === a.zone && b.body.speed > 0.1 && b.body.pos.distanceTo(a.body.pos) < 0.4) others++;
  const noise = 1 + 1.3 * a.fear + 0.35 * Math.min(2, others) + 0.5 * a.rt.mood.sleepiness;
  a.gaze(pos, 3);
  yield* a.pose('idle', r.range(0.18, 0.4) + (1 - sure) * r.range(0.3, 1.5), { look: pos, power: 0.5 });
  const act = L.choose(trick, bias, noise, r),
    x = isTrick(act) ? L.reach(act, r) : 0.5,
    k = L.begin(trick, act, hub.clock),
    began = hub.clock;
  let got = 0;
  try {
    got = isTrick(act) ? yield* perform(a, act, x, pos, k) : (yield* dither(a, act, pos), 0.5);
  } finally {
    L.finish(k, got, hub.clock);
    if (act !== trick) L.mem.trials[trick]++;
  }
  const good = act === trick && got >= FULL;
  record(a, trick);
  const did = told(trick, act, got),
    bio = Math.round(hub.state.time.bio);
  // (A click may have come while it was still at it: a little before the end is just right, half way there it meant something else.)
  const heard = a.clickAt > began ? (L.heardAt < 0.75 * got ? 'early' : 'inTime') : null;
  a.attempt = { trick, did, asked: act === trick, reach: got, click: heard, treat: null, bio };
  a.attemptAt = hub.clock;
  hub.bus.emit('skill', { id: a.id, trick, success: good, did });
  if (!meant) L.excuse(k);
  // It has done its part and looks up to see whether that was it; what it does next is something else.
  const done = hub.clock;
  yield* lookUp(a, pos, r.range(1, 1.5), began, act);
  const rest: Partial<Record<ActionId, number>> = {
    come: -9,
    spin: -9,
    fetch: -9,
    jump: -9,
    lever: -9,
    watch: -0.25,
    stand: act === 'stand' ? -9 : 0,
  };
  while (hub.clock - done < GIVE_UP && a.paidAt < done && !served(a)) {
    const b = L.choose(trick, rest, noise, r),
      h = L.begin(trick, b, hub.clock);
    try {
      if (b === 'stand') yield* a.pose('stand', r.range(0.9, 1.6), { look: pos, power: FULL });
      else yield* dither(a, b, pos);
    } finally {
      L.finish(h, 0.5, hub.clock);
    }
    if (b === 'wander') break;
  }
  if (a.paidAt < done && served(a)) {
    a.goal = 'hand';
    yield* meetHand(a);
  }
}

/** The things a rat tries when it is not sure, or not in the mood. */
function* dither(a: Agent, act: ActionId, pos: Vector3): Script {
  const r = a.hub.rng;
  switch (act) {
    case 'beg':
      yield* a.pose('beg', r.range(1, 2), { look: pos, power: 0.7 });
      break;
    case 'sniff':
      yield* a.sniff(r.range(0.9, 1.8), r.chance(0.5) ? pos : null);
      break;
    case 'groom':
      yield* a.pose('groomFace', r.range(1.2, 2.6), { power: 0.6 });
      break;
    case 'wander': {
      const to = new Vector3();
      if (a.hub.nav(a.zone) && wander(a, to, 0.3)) {
        const from = a.hub.clock;
        yield* a.go(to, { gait: 'walk', until: () => a.hub.clock - from > 1.8 });
      } else yield* a.sniff(1.2);
      break;
    }
    default:
      yield* a.pose('idle', r.range(1, 2), { look: pos, power: 0.4 });
  }
}

/**
 * Carry a trick as far as `x` (1 = all of it). Returns how far it got; `k` keeps the learner up to date on the way, so a click lands on
 * what was happening.
 */
function* perform(a: Agent, t: CueTrick, x: number, pos: Vector3, k: number): Script<number> {
  const { hub } = a,
    r = hub.rng,
    L = a.learner,
    zest = 0.7 + 0.3 * L.sure(t);
  switch (t) {
    case 'spin': {
      const all = 2 * Math.PI * (x >= FULL ? 1 : x),
        side = r.chance(0.5) ? 1 : -1;
      a.mover.spin(all * side, (3.2 + 2.6 * zest) * (0.4 + 0.6 * a.brisk));
      a.set('spin', { side, power: zest });
      try {
        yield () => {
          L.carry(k, x * (1 - Math.abs(a.mover.spinLeft) / all));
          return !a.mover.busy;
        };
      } finally {
        a.mover.stop();
      }
      return x;
    }
    case 'stand': {
      const secs = 0.6 + 1.5 * x;
      a.set('stand', { look: p.copy(pos), power: x, dur: secs });
      yield () => {
        L.carry(k, x * clamp(a.act.t / 0.5));
        return a.act.t >= secs;
      };
      return x;
    }
    case 'come': {
      const to = new Vector3();
      if (!goal(a, pos, to)) return 0;
      const d0 = Math.max(0.02, a.body.pos.distanceTo(to)),
        want = x >= FULL ? 0 : d0 * (1 - x);
      yield* a.go(to, {
        gait: L.sure(t) > 0.6 ? 'trot' : 'walk',
        near: want,
        look: pos,
        until: () => {
          L.carry(k, clamp(1 - a.body.pos.distanceTo(to) / d0) * x);
          return false;
        },
      });
      // It got as far as it got: there may be no way, or somebody in it.
      const left = a.body.pos.distanceTo(to);
      if (x < FULL || left > 0.06) return Math.min(x, clamp(1 - left / d0));
      yield* a.pose('sniff', r.range(0.4, 0.8), { look: pos, power: 1 });
      return x;
    }
    case 'lever': {
      const w = leverOf(a);
      if (!w) return 0;
      try {
        if (x < 0.3) {
          yield* a.go(w.pos.clone(), { near: 0.12 });
          return x;
        }
        if (!(yield* a.visit(w, { gait: 'trot' }))) return 0.2;
        L.carry(k, 0.35);
        yield* a.pose('sniff', r.range(0.3, 0.8), { look: w.focus, power: 1 });
        L.carry(k, 0.5);
        if (x < 0.55) return x;
        yield* pressLever(a, w, x < FULL ? 0.4 : 0.9, () => L.carry(k, x));
        return x;
      } finally {
        a.leave();
      }
    }
    case 'jump': {
      const w = gapOf(a),
        it = w && hub.item(w.itemId);
      if (!w || !it) return 0;
      const far = hub.world.affordances(a.zone).find(o => o.itemId === w.itemId && o !== w);
      if (!far) return 0;
      const land = far.pos.clone();
      try {
        if (x < 0.3) {
          yield* a.go(w.pos.clone(), { near: 0.12 });
          return x;
        }
        if (!(yield* a.visit(w, { gait: 'trot' }))) return 0.25;
        L.carry(k, 0.4);
        yield* a.turn(land, 4);
        if (x < 0.6) {
          yield* a.pose('sniff', r.range(0.6, 1.2), { look: land, power: 0.8 });
          return x;
        }
        // Measuring the gap: head up, head down, weight back.
        yield* a.pose('peek', (1.5 - zest) * r.range(0.4, 1.4), { look: land, power: 0.7 });
        if (x < FULL) return x;
        a.leave();
        // (Too far for it: it knows the way round by the floor, but that is not what was asked.)
        return (yield* a.go(land, { gait: 'walk', way: () => a.mover.lowest > land.y - 0.04 })) ? x : 0.6;
      } finally {
        a.leave();
      }
    }
    case 'fetch': {
      const w = ballOf(a),
        it = w && hub.item(w.itemId),
        at = new Vector3();
      if (!w || !it) return 0;
      // (It may roll off again, nudged by itself or by somebody else, or be taken up by a hand.)
      const there = (): boolean => hub.item(it.id) === it && !it.held && at.distanceTo(q.set(it.x, it.y + D.ball.r, it.z)) < 0.006;
      let near = false;
      for (let n = 0; n < 3 && !near; n++) {
        if (hub.item(it.id) !== it || it.held) return 0.1;
        at.set(it.x, it.y + D.ball.r, it.z);
        if (!(yield* a.go(at, { gait: 'trot', near: lips(a) }))) return 0.1;
        yield* a.turn(at, 6);
        near = there();
      }
      L.carry(k, 0.2);
      yield* a.pose('sniff', r.range(0.3, 0.8), { look: at, power: 1 });
      L.carry(k, 0.3);
      if (x < 0.35 || !there()) return Math.min(x, 0.3);
      if (x < 0.55) {
        hub.world.use(w, a.id, 0.1, hub.state);
        yield* a.pause(0.4);
        return x;
      }
      // Down to it with open jaws; once the teeth are on it, it travels with the rat.
      const variant = it.variant;
      let has = false;
      try {
        yield* mouth(a, at, null, () => {
          if (!there()) return null;
          (a.act.turn ??= new Quaternion()).copy(hub.world.turnOf(it.id)!);
          hub.world.remove(it.id, hub.state);
          has = true;
          return 'ball';
        });
        if (!has) return 0.3;
        L.carry(k, 0.6);
        const to = new Vector3();
        let ok = x >= 0.7 && goal(a, pos, to);
        if (ok) {
          const d0 = Math.max(0.02, a.body.pos.distanceTo(to));
          ok = yield* a.go(to, {
            gait: 'trot',
            as: 'fetch',
            holding: 'ball',
            // (Room for the ball between its nose and the wire.)
            near: x >= FULL ? lips(a) : d0 * 0.4,
            until: () => {
              L.carry(k, 0.6 + (x - 0.6) * clamp(1 - a.body.pos.distanceTo(to) / d0));
              return false;
            },
          });
        }
        if (yield* before(a, pos, at)) {
          yield* mouth(a, at, 'ball', () => {
            has = false;
            ballDown(a, a.zone, q.copy(at).setY(at.y - D.ball.r), variant);
            return null;
          });
        }
        return ok ? x : Math.min(x, 0.65);
      } finally {
        // Startled, or with no room to lay it down: it lets go, and the ball falls from its mouth.
        if (has)
          ballDown(
            a,
            hub.nav(a.zone) ? a.zone : 'floor',
            q
              .copy(a.body.pos)
              .addScaledVector(a.body.fwd, lips(a))
              .addScaledVector(a.body.up, 0.03 * a.size),
            variant,
          );
      }
    }
  }
}
/** From the middle of a rat to the middle of a ball at its lips, so that its chest does not push it off (m). */
const lips = (a: Agent): number => 0.026 + 0.09 * a.size;
/** How far before its middle a grown rat has its mouth, bent down to something small (m). */
export const LIPS = 0.092;
/** Down with the mouth to `at`, where the teeth close on something or let go of it (`then` says what they hold after that), and up again. */
export function* mouth(a: Agent, at: Vector3, holding: Act['holding'], then: () => Act['holding'], what: 'ball' | 'treat' = 'ball'): Script {
  const secs = 0.9 / (0.6 + 0.4 * Math.min(1, a.brisk));
  let done = false;
  a.set('fetch', { look: at, holding, dur: secs, side: what === 'treat' ? -1 : 1 });
  yield () => {
    if (!done && a.act.t >= 0.46 * secs) {
      done = true;
      a.holds(then());
    }
    return a.act.t >= secs;
  };
}
/** The ball out of its teeth, lying there as it was held. */
function ballDown(a: Agent, zone: Where, at: Vector3, variant: number): void {
  const { world, state } = a.hub;
  world.turnOf(world.spawn('ball', zone, at, state, variant).id)?.copy(a.act.turn!);
}
/** Turn as far toward `to` as there is open ground for the ball in front of the nose; `out` is the middle of the ball lying there. */
function* before(a: Agent, to: Vector3, out: Vector3): Script<boolean> {
  const { body, hub } = a,
    h = hub.hit,
    want = Math.atan2(to.x - body.pos.x, to.z - body.pos.z);
  for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
    out.set(body.pos.x + Math.sin(want + off) * lips(a), body.pos.y, body.pos.z + Math.cos(want + off) * lips(a));
    if (!hub.world.project(out, a.zone, h, 0.03) || len(h.pos.x - out.x, h.pos.z - out.z) > 0.004) continue;
    out.y = h.pos.y + D.ball.r;
    a.mover.face(p.set(out.x - body.pos.x, 0, out.z - body.pos.z), 4);
    a.set('fetch', { holding: 'ball' });
    yield () => !a.mover.busy || a.act.t > 2.5;
    a.mover.stop();
    return true;
  }
  return false;
}
/** The nearest a rat can come to the one who called. */
function goal(a: Agent, pos: Vector3, out: Vector3): boolean {
  const { hub } = a,
    h = hub.hit;
  out.copy(pos);
  out.y = Math.min(pos.y, a.body.pos.y + 0.05);
  for (const m of [0.4, 1.2, 4])
    if (hub.world.project(out, a.zone, h, m)) {
      out.copy(h.pos);
      return true;
    }
  return false;
}

/** A treat from your hand: pays the learner, and whoever watched learns a little too (Heyes and Dawson 1990). */
export function paid(a: Agent, value: number): void {
  const { hub } = a,
    shown = a.learner.latest(hub.clock);
  timed(a, 'treat');
  a.learner.reward(value, hub.clock);
  a.paidAt = hub.clock;
  a.full = clamp(a.full + 1 / 24);
  a.rt.mood.joy = clamp(a.rt.mood.joy + 0.2);
  if (!shown) {
    record(a);
    return;
  }
  for (const o of hub.list) {
    if (o === a || o.asleep || o.zone !== a.zone || o.days < 17 || o.fear > 0.4) continue;
    const d = o.body.pos.distanceTo(a.body.pos);
    if (d > 0.7) continue;
    const kin = a.id === o.rat.motherId ? 1.7 : 1,
      like = 0.7 + 0.5 * Math.max(0, o.rat.bonds[a.id]?.affinity ?? 0),
      young = o.days < 60 ? 1.4 : 1;
    o.learner.observe(shown.ctx, shown.a, shown.x, value * 0.8, 0.5 * kin * like * young * (1 - d / 1.2));
    o.gaze(a.body.pos, 1.2);
    record(o);
  }
  record(a);
}
