/** Moving a thing in the cage with the hand, or taking it out: reach for it, wait for whoever is in it, close, lift, carry, set down, let go. */
import { Vector3 } from 'three';
import type { PlacedItem, Rat, RatId } from '../core/types';
import type { Placed } from '../world/layout';
import { aboard, topOf } from '../world/aboard';
import { dist3 } from '../world/shapes';
import { bottle, door, lid } from './chores';
import { say, sound, until, wait, type Ctx, type Task } from './ctx';
import { POINT } from './hand/limb';
import { heldSo, hold, holdsOn, square, type Hold } from './hand/holds';
import type { Side } from './hand/model';
import { ITEM_NAME, standsOn } from './placing';
import { ENDS, FREE, LADEN, LYING, WALL, doorZ, grip } from './reach';
import { smooth } from './rig';
import { Route, Shape, type Spot } from './route';

/** What the player sees of it, and may still say. */
export interface Shift {
  /** Set to leave the thing where it is (or to bring it back there). */ enough: boolean;
  /** Waiting for a rat. */ waits: boolean;
  /** One hand does not do it. */ awkward: boolean;
  /** How far it still has to go (m). */ left: number;
}
export const shift = (): Shift => ({ enough: false, waits: false, awkward: false, left: 1 });

/** Highest speed (m/s) and how quickly it gets there; seconds between two taps, and of patience in all. */
const PACE = 0.26,
  GAIN = 0.55,
  /** How far before the cage a thing is brought (m). */ OUT = 0.3,
  /** How far from it the hand waits: about to close, and for a rat to come out (m). */ NEAR = 0.05,
  ASIDE = 0.12,
  /** How high it is lifted over the way for rats (m), and how fast. */ OVER = [0, 0.03, 0.06, 0.09, 0.12],
  RISES = 0.32,
  AGAIN = 5,
  PATIENCE = 24;
/** Behind the balls of a rat's flesh stand so many numbers that are none. */
const OWN = 6;
const so = heldSo(),
  TRY = { ...grip(), level: true },
  at = new Vector3(),
  p = new Vector3(),
  v = new Vector3(),
  UP = new Vector3(0, 1, 0);

/** World place of a hold on a thing that stands so. (On something round it does not depend on where in the door the arm is.) */
function gripAt(h: Hold, t: Spot, side: Side, out: Vector3): Vector3 {
  if (h.round) {
    hold(h, t.yaw, out.set(t.x, t.y, t.z), doorZ, side, so);
    return out.set(t.x - so.fingers.x * h.round, t.y + h.on.y, t.z - so.fingers.z * h.round);
  }
  return ofThing(h, t.yaw, out).add(v.set(t.x, t.y, t.z));
}
const ofThing = (h: Hold, yaw: number, out: Vector3): Vector3 => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return out.set(h.on.x * c + h.on.z * s, h.on.y, h.on.z * c - h.on.x * s);
};

/** The hold with which a hand gets at the thing where it stands and where it goes, and which hand that is; null when there is none. */
export function pick(c: Pick<Ctx, 'space'>, t: Placed, to: Spot, first: Side): { h: Hold; side: Side } | null {
  const gets = (h: Hold, s: Spot, side: Side, give: number): boolean => {
    hold(h, s.yaw, gripAt(h, s, side, at), doorZ, side, so);
    TRY.age = 99;
    TRY.aside = so.twist;
    return c.space.reach(at, h.hand, so.back, 0, side, TRY, t.item.id, give);
  };
  const fair: { h: Hold; off: number }[] = [];
  for (const h of holdsOn(t)) {
    let off = 0;
    for (const s of [t, to]) {
      hold(h, s.yaw, gripAt(h, s, first, at), doorZ, first, so);
      off = Math.max(off, square(so) ? so.off + 0.3 * Math.abs(so.twist) : 9);
    }
    if (off < 9) fair.push({ h, off });
  }
  fair.sort((a, b) => a.off - b.off);
  for (const give of [FREE, LYING])
    for (const side of [first, -first as Side]) for (const { h } of fair) if (gets(h, t, side, give) && gets(h, to, side, give)) return { h, side };
  return null;
}

/** Brings the hold of the hand to where the thing is to be, or `off` short of it; false when something keeps the arm from there. */
function bring(c: Ctx, h: Hold, t: Spot, id: string, give: number, off = 0): boolean {
  const m = c.main,
    { via } = m.goal;
  gripAt(h, t, m.side, at);
  hold(h, t.yaw, at, via.z, m.side, so);
  if (off) {
    if (h.from === 'above') at.y += off;
    else at.addScaledVector(so.fingers, -off).y += Math.max(0, off - NEAR);
  }
  return m.into(c.space, at, h.hand, so.back, 0, id, give, so.twist, true);
}

/** Moves it to `goal`, or takes it out of the cage and away when that is null. What it came to is told by `job`. */
export function* moveTo(c: Ctx, item: PlacedItem, goal: Placed | null, job: Shift): Task {
  const { id } = item;
  if (item.kind === 'waterBottle') return void (yield* bottle(c, item, goal, job));
  if (!c.state.housing.doorOpen) yield* door(c, true);
  if (item.lid) {
    yield* lid(c, item, false);
    yield* until(() => !c.world.lidOf(id), 1.2);
  }
  const from = c.world.standing(id),
    shape = from && new Shape(c.space, from),
    to = goal ?? shape?.leaves(from!.yaw),
    best = from && to && pick(c, from, goal ?? from, c.main.side);
  const where = `is ${item.kind === 'nestBox' || item.kind === 'tunnel' ? 'in' : 'on'} the ${ITEM_NAME[item.kind]}`;
  if (!best) {
    try {
      job.awkward = !!from && (yield* clear(c, null, from, goal, job, where));
    } finally {
      c.world.letGo(c.state);
      c.main.rest();
    }
    return;
  }
  c.hand(best.side);
  const { h } = best,
    m = c.main,
    { x, z } = from!,
    /** (A ball may have been nudged away before the hand is there.) */
    rolled = (): boolean => {
      const now = c.world.standing(id);
      return !!now && Math.hypot(now.x - x, now.z - z) > 0.002;
    };
  const route = new Route(shape!, from, to, item.kind === 'hammock' ? 0.03 : 0),
    search = route.find();
  try {
    // While the hand goes there the way is found.
    let way = search.next();
    m.pose = h.loose;
    m.haste = 9;
    m.top = 0.8;
    for (let t = 0; (!way.done || m.gap > 0.02) && t < 4; t += yield) {
      bring(c, h, from, id, FREE, NEAR);
      if (!way.done) way = search.next();
    }
    if (!way.done || !way.value) {
      job.awkward = true;
      return;
    }
    if (!goal) route.on(new Vector3(WALL + OUT, to.y, to.z));
    let thing: Placed | null = null;
    for (let tries = 0; !thing; tries++) {
      if (tries === 4 || !(yield* clear(c, h, from, goal, job, where)) || !c.state.items.includes(item)) {
        if (tries === 4) c.ui().toast('Not now, it seems. You leave it where it is.');
        return;
      }
      if (rolled()) return void (yield* moveTo(c, item, goal, job));
      // On to it, and the fingers close.
      m.top = 0.35;
      m.haste = 11;
      for (let t = 0; m.gap > 0.004 && t < 1.2; t += yield) bring(c, h, from, id, FREE);
      m.pose = h.pose;
      m.nimble = 13;
      yield* wait(0.32);
      // (Somebody may have slipped in at the last moment.)
      if (!aboard(from, c.state).length && !rolled()) thing = c.world.take(id, c.state);
      else m.pose = h.loose;
    }
    sound(c, 'lift', p.set(from.x, from.y, from.z), 0.6, standsOn(c, item.kind, item.zone, p));
    yield* carry(c, h, thing, from, goal, route, job);
    if (!goal && !job.enough) return;
    m.pose = h.loose;
    m.nimble = 12;
    yield* wait(0.2);
    m.top = 0.6;
    const now = c.world.standing(id) ?? from;
    for (let t = 0; t < 0.35; t += yield) bring(c, h, now, id, LADEN, 0.06 * smooth(0, 0.3, t));
  } finally {
    c.follow = null;
    c.world.letGo(c.state);
    m.rest();
  }
}

/** Somebody is in it or on it: two knocks, and the hand waits a little aside until she is out of its way. False when that took too long or was called off. */
function* clear(c: Ctx, h: Hold | null, t: Placed, goes: Placed | null, job: Shift, where: string): Generator<void, boolean, number> {
  const m = c.main,
    { id } = t.item,
    top = topOf(t),
    // A thing that one hand does not move is still one it can knock on.
    to = (off: number): boolean => (h ? bring(c, h, t, id, FREE, off) : m.into(c.space, at.set(t.x, top + off, t.z), POINT.pads, UP, 0.5, id, LYING));
  let since = AGAIN,
    told = false;
  if (h) {
    to(0);
    for (const [i, o] of [h.hand, POINT.palm, ENDS].entries()) {
      closes[i]!.copy(o).x *= m.side;
      closes[i]!.applyQuaternion(m.goal.turn).add(m.goal.at);
    }
  }
  for (let s = 0; s < PATIENCE && !job.enough; ) {
    const who = aboard(t, c.state)[0],
      by = who ?? (h && beside(c));
    if (!by && since > 0.6) {
      job.waits = false;
      if (told) yield* wait(0.2);
      return !job.enough;
    }
    job.waits = !!by;
    // One who is on her way is not knocked at again.
    if (since >= AGAIN && told && by && was.distanceTo(v.fromArray(by.pos)) > 0.02) {
      was.copy(v);
      since = AGAIN - 1;
    }
    if (since >= AGAIN && by) {
      was.fromArray(by.pos);
      since = who ? 0 : AGAIN - 1.5;
      if (who) {
        // The fingers are at the wood before it is heard.
        if (!h) m.pose = 'point';
        for (let n = 0; n < (h ? 0.3 : 1.8) && (n < 0.1 || m.gap > 0.008); n += yield) to(0.004);
      }
      if (who || told) c.world.ask(t, c.state, { ...(goes ? { goes } : {}), ...(who ? {} : { who: by.id }) });
      if (!told)
        c.ui().toast(
          who
            ? `${who.name} ${where}. You tap it and wait for ${who.sex === 'f' ? 'her' : 'him'} to make room.`
            : `${by.name} is just there. You wait a moment.`,
        );
      told = true;
    }
    m.top = since < 0.24 ? 0.8 : 0.3;
    to(since < 0.12 ? 0.03 : since < 0.24 ? 0.004 : ASIDE);
    const dt: number = yield;
    s += dt;
    since += dt;
  }
  job.waits = false;
  if (!job.enough) c.ui().toast('Not now, it seems. You leave it where it is.');
  return false;
}
/** Where the rat was when she was last looked at; where the hand is when it closes: its hold, its palm, its fingertips. */
const was = new Vector3(),
  closes = [new Vector3(), new Vector3(), new Vector3()];
/** A rat in the place of the hand. */
function beside(c: Ctx): Rat | null {
  for (const { rat, flesh } of c.minds().runtimes.values()) {
    if (rat.where !== 'cage' || !flesh) continue;
    for (let i = 0; i < flesh.length - OWN; i += 4)
      for (const o of closes) if (o.distanceTo(v.fromArray(flesh, i)) < flesh[i + 3]! + 0.022) return rat;
  }
  return null;
}

/** Along the way with it, gently off and gently down; back a little for a rat that walks into it. */
function* carry(c: Ctx, h: Hold, thing: Placed, from: Spot, to: Placed | null, route: Route, job: Shift): Task {
  const m = c.main,
    id = thing.item.id,
    now: Spot = { x: from.x, y: from.y, z: from.z, yaw: from.yaw },
    slip = new Vector3(),
    shape = new Shape(c.space, thing);
  let s = 0,
    speed = 0,
    /** 1 = as it was when the hand closed, 0 = hangs from the hand. */ fresh = 1,
    /** 1 = exactly where it is to stand. */ down = 0,
    goal: Spot = from;
  /** After the hand has moved: the thing where the hand has it. */
  const follow = (): void => {
    m.point(h.hand, p);
    if (h.round) p.addScaledVector(hold(h, now.yaw, v.set(now.x, now.y, now.z), doorZ, m.side, so).fingers, h.round).setY(p.y - h.on.y);
    else p.sub(ofThing(h, now.yaw, v));
    if (fresh === 1) slip.set(from.x, from.y, from.z).sub(p);
    p.addScaledVector(slip, fresh);
    if (down) p.lerp(v.set(goal.x, goal.y, goal.z), down);
    thing.x = p.x;
    thing.y = p.y;
    thing.z = p.z;
    thing.yaw = now.yaw;
  };
  follow();
  c.follow = follow;
  m.haste = 15;
  m.top = 0.6;
  yield* wait(0.12);
  let back = false,
    held = 0,
    /** Seconds it has been kept from going on, this way. */ vain = 0,
    /** Lifted so much over the way, for the rats. */ over = 0,
    high = 0,
    since = 0;
  while (true) {
    const dt: number = yield;
    fresh = Math.max(0, fresh - dt * 3);
    if (vain > PATIENCE / 3) {
      if (back) {
        job.awkward = true;
        return;
      }
      job.enough = true;
      c.ui().toast('They are all over the place. You put it back for now.');
    }
    if (job.enough && !back) {
      back = true;
      vain = 0;
    }
    const end = back ? 0 : route.length,
      left = (job.left = Math.abs(end - s));
    if (left < 1e-4 && speed < 0.02 && over < 1e-3) {
      job.waits = false;
      break;
    }
    // Over the back of a rat that is in the way; where it is to stand there is no over.
    const dir = Math.sign(end - s),
      ahead = s + dir * 0.03,
      last = left < 0.05,
      free = last
        ? blocked(c, shape, route, end, Math.max(0, over - 0.02))
          ? -1
          : 0
        : OVER.findIndex(o => passes(c, shape, route, ahead, o) && !blocked(c, shape, route, s, o)),
      need = free < 0 ? (last ? 0.05 : high) : OVER[free]!;
    since = need < high ? since + dt : 0;
    if (need > high || since > 0.4 || last) high = need;
    over += Math.min(Math.max(high - over, -RISES * dt), RISES * dt);
    // As fast as lets it stop in time, no faster than the hand comes along, and not at all into a rat.
    const stuck = free < 0 || over < need - 0.012,
      top = stuck ? 0 : Math.min(PACE, Math.sqrt(2 * GAIN * left) + 0.012) * (1 - 0.75 * smooth(0.006, 0.03, m.gap));
    speed = Math.max(0, speed + Math.min(Math.max(top - speed, (stuck ? -4 : -3) * GAIN * dt), GAIN * dt));
    s = left < speed * dt ? end : s + dir * speed * dt;
    now.yaw = route.at(s, p);
    now.x = p.x;
    now.y = p.y + over;
    now.z = p.z;
    bring(c, h, now, id, LADEN);
    job.waits = free < 0;
    if (free >= 0) {
      held = 0;
      continue;
    }
    vain += dt;
    held += dt;
    // One that sits where it is to stand is asked, too.
    if (held > 1.2) {
      held = 1.2 - AGAIN;
      const who = blocked(c, shape, route, last ? end : ahead, 0);
      if (who) {
        c.world.ask(back || !to ? thing : to, c.state, { who });
        c.ui().toast(`${c.state.rats[who]!.name} is just there. You wait a moment.`);
      }
    }
  }
  if (!to && !back) {
    // Out of the door and down beside you, out of sight, before it is gone.
    m.rest();
    m.upright = true;
    m.pose = h.pose;
    yield* until(() => !m.shown, 1.6);
    c.follow = null;
    say(c, c.commands.store(id));
    c.world.letGo(c.state);
    return;
  }
  goal = back ? from : to!;
  for (let t = 0; m.gap > 0.004 && t < 0.7; t += yield) bring(c, h, now, id, LADEN);
  for (; down < 1; yield) down = Math.min(1, down + 0.12);
  c.follow = null;
  const under = standsOn(c, thing.kind, thing.item.zone, p.set(goal.x, goal.y, goal.z)),
    ok = back || say(c, c.commands.move(id, goal.x, goal.y, goal.z, goal.yaw));
  c.world.letGo(c.state);
  if (ok) sound(c, 'place', p.set(goal.x, goal.y, goal.z), 0.6, under);
}
const q = new Vector3();
/** The rat it would touch there, held `over` the way. */
function blocked(c: Ctx, shape: Shape, route: Route, s: number, over: number): RatId | null {
  const yaw = route.at(s, q),
    parts = shape.at(q.x, q.y + over, q.z, yaw);
  for (const { rat, flesh } of c.minds().runtimes.values()) {
    if (rat.where !== 'cage' || !flesh) continue;
    for (let i = 0; i < flesh.length - OWN; i += 4)
      for (const { box } of parts) if (dist3(box, flesh[i]!, flesh[i + 1]!, flesh[i + 2]!) < flesh[i + 3]! + 0.004) return rat.id;
  }
  return null;
}
/** No rat there, and room for it so high. */
function passes(c: Ctx, shape: Shape, route: Route, s: number, over: number): boolean {
  if (blocked(c, shape, route, s, over)) return false;
  return !over || shape.fits(q.x, q.y + over, q.z, route.at(s, q), 0);
}
