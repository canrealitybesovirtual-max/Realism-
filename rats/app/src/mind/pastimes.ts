import { Vector3 } from 'three';
import type { Affordance } from '../core/types';
import type { Agent, Script } from './agent';
import { fidget } from './daily';
import { remember, recall } from './memory';
import { NO, best, wander } from './places';
import { clamp, ease, len } from './util';

/** Favourite things: near, free, liked before. */
export const pick = (a: Agent, kind: Affordance['kind'], ok: (o: Affordance) => boolean = () => true): Affordance | null =>
  best(a, kind, (o, d) => (ok(o) ? 0.6 * o.value() + 0.5 * recall(a, 'fun', o.pos) - 0.5 * d + a.hub.rng.range(0, 0.35) : NO));
const enjoy = (a: Agent, o: Affordance, by = 0.1): void => {
  remember(a, 'fun', o.pos, by);
  a.rt.mood.joy = clamp(a.rt.mood.joy + 0.12);
};

export function* wheel(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = pick(a, 'wheel');
  if (!w || !w.itemId) return;
  const id = w.itemId,
    B = a.body,
    p = new Vector3(),
    f = new Vector3(),
    u = new Vector3(),
    out = w.pos.clone(),
    yaw = w.yaw;
  try {
    if (!(yield* a.visit(w, { gait: 'trot' }))) return;
    hub.world.wheelPose(id, p, f, u);
    if (p.distanceTo(B.pos) > 0.3) return;
    a.set('walk', { power: 0.3 });
    a.mover.settle(p, f, u, 0.65);
    yield () => !a.mover.busy;
    const bouts = r.int(1, Math.round(1 + 3 * hub.short));
    a.lately['wheel'] = 1;
    for (let i = 0; i < bouts && a.needs.play > 0.08; i++) {
      const secs = r.range(14, 42) * Math.max(0.7, hub.short),
        top = r.range(0.5, 1.05) * a.brisk,
        wob = r.range(0, 6);
      let v = 0,
        moved = false;
      a.set('wheel', { power: clamp(top), dur: secs });
      yield dt => {
        const t = a.act.t;
        v = ease(v, t < secs - 1.2 ? top * (1 + 0.16 * Math.sin(t * 0.9 + wob) + 0.07 * Math.sin(t * 2.3)) : 0.05, dt, 0.7);
        if (!hub.world.use(w, a.id, dt, hub.state)) {
          moved = true;
          return true;
        }
        hub.world.setWheelSpeed(id, v);
        hub.world.wheelPose(id, p, f, u);
        B.mode = 'wheel';
        B.surface = 'metal';
        B.pos.copy(p);
        B.fwd.copy(f);
        B.up.copy(u);
        B.speed = v;
        a.act.power = clamp(v);
        a.needs.play = clamp(a.needs.play - (dt * hub.tempo) / 260);
        return t >= secs;
      };
      if (moved) return;
      // The wheel is still rocking; it stands and gets its breath.
      a.set('sniff', { power: 0.6 });
      const rest = r.range(2, 5);
      yield () => {
        hub.world.wheelPose(id, p, f, u);
        B.pos.copy(p);
        B.fwd.copy(f);
        B.up.copy(u);
        B.speed = 0;
        return a.act.t > rest;
      };
    }
    enjoy(a, w, 0.2);
    a.warm(0.6);
  } finally {
    if (B.mode === 'wheel') {
      B.mode = 'ground';
      B.speed = 0;
      a.mover.settle(out, f.set(-Math.sin(yaw), 0, -Math.cos(yaw)), u.set(0, 1, 0), 0.6, true);
      if (a.act.id === 'wheel' || a.act.id === 'sniff') a.set('walk', { power: 0.3 });
    }
    a.leave();
  }
  yield () => !a.mover.busy;
}

export function* dig(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = pick(a, 'dig');
  if (!w) return;
  try {
    if (!(yield* a.visit(w))) return;
    const n = r.int(2, 4);
    for (let i = 0; i < n; i++) {
      const secs = r.range(6, 15);
      a.set('dig', { look: w.focus, power: r.range(0.6, 1), dur: secs });
      yield dt => {
        hub.world.use(w, a.id, dt, hub.state);
        a.needs.play = clamp(a.needs.play - (dt * hub.tempo) / 320);
        a.needs.curiosity = clamp(a.needs.curiosity - (dt * hub.tempo) / 420);
        return a.act.t >= secs;
      };
      yield* a.pose('sniff', r.range(2, 4.5), { look: w.focus, power: 1 });
      if (r.chance(0.4)) yield* a.turnYaw(w.yaw + r.range(-0.5, 0.5), 2.5);
    }
    enjoy(a, w);
  } finally {
    a.leave();
  }
}
export function* chew(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = pick(a, 'chew');
  if (!w) return;
  try {
    if (!(yield* a.visit(w))) return;
    const n = r.int(2, 4);
    for (let i = 0; i < n; i++) {
      const secs = r.range(9, 22);
      a.set('chew', { look: w.focus, power: r.range(0.5, 0.9), dur: secs });
      let worn = false;
      yield dt => {
        worn = !hub.world.use(w, a.id, dt * hub.pace, hub.state);
        a.gnaw = clamp(a.gnaw - dt / 24);
        return worn || a.act.t >= secs;
      };
      if (worn) {
        a.shun(w);
        break;
      }
      if (i < n - 1) yield* fidget(a);
    }
    enjoy(a, w, 0.05);
  } finally {
    a.leave();
  }
}
/** Up somewhere with a view: look down, wash, doze a little. */
export function* perch(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = pick(a, 'perch', o => o.pos.y > a.body.pos.y - 0.02);
  if (!w) return;
  try {
    if (!(yield* a.visit(w))) return;
    const n = r.int(2, 4);
    for (let i = 0; i < n; i++) {
      const k = r();
      if (k < 0.4) yield* a.pose('rest', r.range(8, 20), { power: 0.2 });
      else if (k < 0.65) yield* a.sniff(r.range(3, 6), hub.player.stir > 0.2 ? hub.player.pos : null);
      else if (k < 0.88) yield* a.pose('groomFace', r.range(5, 13), { power: 0.6 });
      else yield* fidget(a);
    }
    a.needs.curiosity = clamp(a.needs.curiosity - 0.12);
    enjoy(a, w, 0.06);
  } finally {
    a.leave();
  }
}
export function* clamber(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = pick(a, 'climb');
  if (!w || !a.canClimb) return;
  const down = new Vector3();
  try {
    if (!(yield* a.visit(w, { climb: true }))) return;
    a.leave();
    for (let i = 0, n = r.int(1, 3); i < n; i++) {
      a.gaze(r.chance(0.5) ? hub.player.pos : w.focus, 2);
      yield* a.pose('climb', r.range(3, 7), { power: 0.1, look: w.focus });
    }
    a.needs.play = clamp(a.needs.play - 0.12);
    a.needs.curiosity = clamp(a.needs.curiosity - 0.12);
    enjoy(a, w);
  } finally {
    a.leave();
  }
  if (wander(a, down, 0.4)) yield* a.go(down, { climb: true });
}
/** Through the tunnel at a run, and often straight back again. */
export function* tunnel(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = pick(a, 'play', o => hub.item(o.itemId)?.kind === 'tunnel');
  if (!w) return;
  if (!(yield* a.visit(w, { gait: 'trot' }))) return;
  a.leave();
  const inside = w.focus.clone(),
    far = inside.clone().multiplyScalar(2).sub(w.pos).setY(w.pos.y);
  for (let i = 0, n = r.int(1, 3); i < n; i++) {
    const to = i % 2 ? w.pos : far;
    if (!hub.world.project(to, a.zone, hub.hit, 0.12)) break;
    const end = hub.hit.pos.clone();
    if (end.distanceTo(a.body.pos) < 0.06) continue;
    if (r.chance(0.3)) {
      const hide = hub.world.affordances(a.zone).find(o => o.itemId === w.itemId && o.kind === 'hide');
      if (hide && (yield* a.go(hide.pos, { gait: 'trot' }))) yield* a.pose('sniff', r.range(3, 7), { power: 0.5 });
    }
    if (!(yield* a.go(end, { gait: 'run' }))) break;
    a.needs.play = clamp(a.needs.play - 0.1);
    yield* a.sniff(r.range(2, 4));
  }
  a.warm(0.3);
  enjoy(a, w);
  if (r.chance(0.35)) yield* popcorn(a);
}
/** Straight-legged little jumps with a twist: too much joy for the body. */
export function* popcorn(a: Agent): Script {
  const r = a.hub.rng,
    h = a.hub.hit,
    n = r.int(1, 4),
    t = new Vector3();
  if (a.stage === 'senior' || a.rt.morph.belly > 0.4) return;
  for (let i = 0; i < n; i++) {
    const ahead = r.range(0.005, 0.03);
    t.copy(a.body.pos).addScaledVector(a.body.fwd, ahead);
    const ok = a.body.up.y > 0.97 && a.hub.world.project(t, a.zone, h, 0.03) && len(h.pos.x - t.x, h.pos.z - t.z) < 0.004;
    a.set('popcorn', { power: r.range(0.6, 1), side: r.chance(0.5) ? 1 : -1, dur: 0.4 });
    a.mover.hop(r.range(0.025, 0.07) * a.size, ok ? ahead : 0);
    yield () => !a.mover.busy;
    a.mover.spin(r.range(-1.6, 1.6), 9);
    yield () => !a.mover.busy;
  }
  a.warm(0.4);
  a.rt.mood.joy = clamp(a.rt.mood.joy + 0.25);
  a.needs.play = clamp(a.needs.play - 0.08);
}
export function* ball(a: Agent): Script {
  const { hub } = a,
    r = hub.rng;
  let w = pick(a, 'play', o => hub.item(o.itemId)?.kind === 'ball');
  if (!w) return;
  const id = w.id;
  try {
    for (let i = 0, n = r.int(2, 5); i < n; i++) {
      w = hub.world.affordances(a.zone).find(o => o.id === id) ?? null;
      if (!w) return;
      const at = w.focus.clone();
      if (!(yield* a.go(at, { gait: i ? 'trot' : 'walk', near: 0.095 * a.size }))) return;
      yield* a.turn(at, 6);
      yield* a.pose('sniff', r.range(0.3, 0.9), { look: at, power: 1 });
      const now = hub.world.affordances(a.zone).find(o => o.id === id);
      if (!now) return;
      if (now.focus.distanceTo(a.body.pos) < 0.14) hub.world.use(now, a.id, 0.1, hub.state);
      a.needs.play = clamp(a.needs.play - 0.1);
      yield* a.pose('idle', r.range(0.4, 1), { look: now.focus, power: 0.6 });
    }
    a.rt.mood.joy = clamp(a.rt.mood.joy + 0.15);
  } finally {
    a.leave();
  }
}

const nestOf = (a: Agent): Affordance | null => best(a, 'sleep', o => a.hub.coverOf(o) + (a.home === o.id ? 0.3 : 0));
/** Papers lying about that are not in the nest yet. */
export function nestJob(a: Agent): { paper: Affordance; nest: Affordance } | null {
  const nest = nestOf(a);
  if (!nest) return null;
  const paper = best(a, 'nesting', (o, d) => (o.value() > 0.02 && o.pos.distanceTo(nest.pos) > 0.16 ? o.value() - d : NO));
  return paper && { paper, nest };
}
/** A place in the paper bedding, not far from the nest, to pull a mouthful out of. */
function tuft(a: Agent, nest: Vector3, out: Vector3): boolean {
  const { hub } = a;
  if (hub.state.housing.bedding !== 'paper') return false;
  for (let i = 0; i < 12; i++) {
    if (!hub.world.randomPoint(a.zone, hub.rng, hub.hit) || hub.hit.surface !== 'bedding') continue;
    const d = hub.hit.pos.distanceTo(nest);
    if (d < 0.2 || d > 0.6 || hub.world.cover(hub.hit.pos, a.zone) > 0.8) continue;
    out.copy(hub.hit.pos);
    return true;
  }
  return false;
}
/** With her pups two days away she does not wait for paper to lie about: she pulls it out of the bedding. */
export function* readyNest(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    from = new Vector3();
  if (nestJob(a)) {
    yield* buildNest(a, 3);
    return;
  }
  const nest = nestOf(a)?.pos.clone();
  if (!nest) return;
  for (let i = r.int(1, 3); i > 0 && tuft(a, nest, from); i--) {
    if (!(yield* a.go(from, { gait: 'walk' }))) break;
    yield* a.pose('dig', r.range(1.2, 2.2), { power: 0.4 });
    hub.sound('rustle', a.body.pos, 0.6, 1);
    if (!(yield* bring(a, nest))) return;
    yield* a.pose('nest', r.range(3, 6), { power: 0.7 });
  }
  if (!(yield* a.go(nest, { gait: 'walk' }))) return;
  yield* a.pose('nest', r.range(5, 10), { power: 0.6 });
  // It is heavy work for one so round.
  yield* a.pose('rest', r.range(12, 30), { power: 0.2 });
}
/** Paper between its teeth to the nest. Called away, or with no way through, it stays where it dropped it. */
function* bring(a: Agent, nest: Vector3): Script<boolean> {
  const { hub } = a;
  let there = false;
  try {
    return (there = yield* a.go(nest, { gait: 'trot', as: 'carry', holding: 'paper' }));
  } finally {
    hub.world.spawn('nesting', a.zone, there ? nest : a.body.pos, hub.state);
  }
}
export function* buildNest(a: Agent, trips = 3): Script {
  const { hub } = a,
    r = hub.rng;
  try {
    for (let i = 0; i < trips; i++) {
      const job = nestJob(a);
      if (!job) break;
      const nest = job.nest.pos.clone();
      if (!(yield* a.visit(job.paper))) break;
      yield* a.pose('sniff', r.range(0.5, 1.2), { look: job.paper.focus });
      if (!hub.world.use(job.paper, a.id, 1, hub.state)) break;
      a.leave();
      if (!(yield* bring(a, nest))) break;
      yield* a.pose('nest', r.range(3, 7), { power: 0.7 });
      a.needs.warmth = clamp(a.needs.warmth - 0.12);
    }
    const bed = nestJob(a)?.nest ?? best(a, 'sleep', o => hub.coverOf(o));
    if (bed && (yield* a.go(bed.pos, { gait: 'walk' }))) {
      yield* a.pose('nest', r.range(4, 9), { power: 0.6 });
      a.needs.warmth = clamp(a.needs.warmth - 0.1);
    }
  } finally {
    a.leave();
  }
}
/**
 * Both hands up on the paddle and down with it, off again when it has clicked. `hard` is how much heart is in it: under a half they only
 * rest there. The paddle goes when the weight comes on it, four tenths of the way through (see the act).
 */
export function* pressLever(a: Agent, w: Affordance, hard: number, pressed?: () => void): Script {
  const secs = 1.15 / (0.6 + 0.4 * Math.min(1, a.brisk));
  let done = hard < 0.5;
  a.set('pressLever', { look: w.focus, power: hard, dur: secs });
  yield () => {
    if (!done && a.act.t >= 0.42 * secs) {
      done = true;
      a.hub.world.use(w, a.id, 0.1, a.hub.state);
      pressed?.();
    }
    return a.act.t >= secs;
  };
}
/** Pressing the lever because it once paid, or just to see. */
export function* lever(a: Agent): Script {
  const { hub } = a,
    r = hub.rng,
    w = pick(a, 'lever');
  if (!w) return;
  try {
    if (!(yield* a.visit(w))) return;
    const k = a.learner.begin('free', 'lever', hub.clock);
    yield* a.pose('sniff', r.range(0.6, 1.6), { look: w.focus });
    let x = 0.5;
    if (r.chance(0.5 + a.learner.mem.q.free[5]!)) {
      yield* pressLever(a, w, 0.8);
      x = 1;
    }
    a.learner.finish(k, x, hub.clock);
    yield* a.pause(r.range(0.8, 2));
  } finally {
    a.leave();
  }
}
