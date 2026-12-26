/** Hand work round the cage and the room: its door, food and water, fresh bedding, lamps and curtains, and the small signs that go with a cue. */
import { Vector3 } from 'three';
import { D } from '../world/kinds';
import type { Placed } from '../world/layout';
import { lidEdge, lidStuck, lidSwing, nestDoor, onLid } from '../world/lid';
import type { LampId, NavHit, PlacedItem, TrickId } from '../core/types';
import { fromEye, level, nameOf, say, sound, until, wait, type Ctx, type Task } from './ctx';
import { holdsOn, type Hold } from './hand/holds';
import { POINT, type Limb } from './hand/limb';
import type { Side } from './hand/model';
import { FIST } from './hand/props';
import { HELPING, LIP, SLOPE } from './hand/scoop';
import { BEDDING_STOCK } from '../sim/catalog';
import { DOOR, FREE, LYING, WALL, doorZ, grip } from './reach';
import { clamp, smooth } from './rig';
import type { Shift } from './shifting';
import { corner } from './touching';

const UP = new Vector3(0, 1, 0),
  p = new Vector3(),
  f = new Vector3(),
  v = new Vector3(),
  n = new Vector3(),
  LEAF = DOOR.z1 - DOOR.z0;

// ─────────────────────────────── the door
/** Ends of index and middle finger, side by side: hooked, and laid flat; and their pads when they lie flat. */
const HOOKED = new Vector3(-0.042, -0.0496, -0.121),
  FLAT = new Vector3(-0.05, -0.035, -0.158),
  PADS = new Vector3(-0.048, -0.028, -0.146),
  /** Middle joint of a bent forefinger, to knock with. */ KNUCKLE = new Vector3(-0.041, -0.02, -0.125);
/** Latch to hinge along the leaf, and how far before the leaf a finger beside it lies. */
const LATCH = 0.2104,
  BEFORE = 0.0085;
/** The leaf springs this far open when its latch is pushed aside, and the fingers draw it on to here. Then it swings by itself. */
const AJAR = 0.32,
  LET_GO = 1.3;
/** A place on the leaf when it stands open by `a`: so far from the hinge, and so far out from it on the side of the room. Leaves the way the leaf faces in `n`. */
const onLeaf = (a: number, along: number, out: number, y: number, o: Vector3): Vector3 => {
  const s = Math.sin(a),
    k = Math.cos(a);
  n.set(k, 0, s);
  return o.set(DOOR.hingeX + s * along + k * out, y, DOOR.hingeZ - k * along + s * out);
};
/** From 0 to 1 with a soft start, still at `pace` when it gets there. */
const into = (t: number, pace: number): number => t * t * (3 - 2 * t + pace * (t - 1));

/** The rat that is just going in or out, or sits where the leaf would go. */
function inDoorway(c: Ctx): string | null {
  for (const [id, { rat, body }] of c.minds().runtimes) {
    const { x, y, z } = body.pos;
    if (rat.where === 'cage' && x > WALL - 0.06 && x < WALL + LEAF && y > DOOR.y0 - 0.03 && z > DOOR.z0 - 0.02 && z < DOOR.z1 + 0.02) return id;
  }
  return null;
}

/** The right hand flicks the latch aside, hooks its fingertips behind the leaf and draws it round; the left one pushes it to. (It hangs on the left.) `laden`: the main hand has a rat on it, and the other one does it. */
export function* door(c: Ctx, open: boolean, laden = false): Task {
  if (c.state.housing.doorOpen === open) return;
  if (!open && !laden) for (const i of c.state.items) if (i.lid) yield* lid(c, i, false);
  if (!open && inDoorway(c)) {
    yield* until(() => !inDoorway(c), 2.5);
    const who = inDoorway(c);
    if (who) return void say(c, `${nameOf(c, who)} is in the doorway.`);
  }
  c.hand(open !== laden ? 1 : -1);
  const m = laden ? c.off : c.main,
    { world } = c;
  c.work = new Vector3(WALL, 0.99, open ? doorZ : doorZ + 0.07);
  try {
    m.haste = 10;
    m.top = 1.5;
    if (open) {
      m.pose = 'pull';
      const hook = (): void => m.to(p, HOOKED, f.set(-0.97, -0.1, -0.22), v.set(0.2, 0.25, -0.95));
      onLeaf(0, LATCH + 0.0035, BEFORE, 0.996, p);
      hook();
      yield* until(() => m.gap < 0.014, 1.6);
      m.firm = true;
      const from = p.clone(),
        aside = from.clone();
      aside.z -= 0.042;
      aside.x += 0.004;
      for (let t = 0; t < 0.38; ) {
        const dt: number = yield;
        t += dt;
        if (t > 0.05) world.setDoor(true, c.state);
        const a = AJAR * smooth(0.05, 0.26, t);
        world.leadDoor(a, dt);
        behind(a, p).lerp(v.lerpVectors(from, aside, smooth(0, 0.16, t)), 1 - smooth(0.16, 0.38, t));
        hook();
      }
      for (let t = 0; t < 1; ) {
        const dt: number = yield;
        t = Math.min(1, t + dt / 0.56);
        const a = AJAR + (LET_GO - AJAR) * into(t, 1.2);
        world.leadDoor(a, dt);
        behind(a, p);
        hook();
      }
    } else {
      m.pose = 'press';
      const push = (a: number, off: number): void => {
        // It turns half as far as the leaf does: from lying along it to standing against it on the fingertips.
        const k = 1 - a / DOOR.swing,
          yaw = 0.35 - 0.95 * k;
        onLeaf(a, 0.185, 0.0011 + off, 0.985, p);
        w.lerpVectors(PADS, FLAT, k);
        m.to(p, w, f.set(-Math.cos(yaw), 0.02 + 0.3 * k, -Math.sin(yaw)), v.copy(n).setY(0.12));
      };
      // Beside it first, then onto it; it may still be swinging open.
      for (let t = 0, off = 0.05; t < 1.8 && (off || m.gap > 0.012); t += yield) {
        if (m.gap < 0.03) off = 0;
        push(world.doorAt, off);
      }
      const at = world.doorAt;
      world.setDoor(false, c.state);
      m.firm = true;
      for (let t = 0; t < 1; ) {
        const dt: number = yield;
        t = Math.min(1, t + dt / (0.35 + 0.3 * at));
        // (The last few millimetres it falls into its frame by itself.)
        const a = Math.max(0.02, at * (1 - into(t, 0.4)));
        world.leadDoor(a, dt);
        push(a, 0);
      }
      world.leadDoor(null);
      yield* wait(0.12);
    }
  } finally {
    world.leadDoor(null);
    c.work = null;
    m.rest();
  }
}
const w = new Vector3();
/** Where the hooked fingertips lie behind the leaf: flat against it at first, on their ends when it has turned toward them. */
const behind = (a: number, o: Vector3): Vector3 => onLeaf(a, 0.207, -0.0011 - 0.0075 * Math.cos(a), 0.996, o);

/** Fingers under the front edge of the roof of a nest box, palm up, and up with it; or hooked over that edge, and down with it again. */
export function* lid(c: Ctx, item: PlacedItem, open: boolean): Task {
  const { world } = c,
    at = c.space.placed.find(o => o.item.id === item.id);
  if (!at || !c.state.housing.doorOpen) return void say(c, world.setLid(item.id, open, c.state));
  try {
    c.work = lidEdge(at, 0, new Vector3());
    yield* roof(c, item, at, open);
  } finally {
    world.leadLid(item.id, null);
    // (Nor does it rise later by itself for a hand that has given up waiting for it to be free.)
    if (!item.lid) world.setLid(item.id, false, c.state);
    c.work = null;
    c.main.rest();
  }
}
/** Seconds a hand waits for somebody to climb down. */
const PATIENCE = 12;
function* roof(c: Ctx, item: PlacedItem, at: Placed, open: boolean): Task {
  const { world } = c,
    swing = lidSwing(at),
    sin = Math.sin(at.yaw),
    cos = Math.cos(at.yaw),
    /** (Beside the knob.) */ aside = 0.036 * ((WALL - at.x) * cos - (doorZ - at.z) * sin > 0 ? 1 : -1);
  /** A place on the roof when it stands open by `a`: this far in from its edge, and this far over its upper side. */
  const on = (a: number, inward: number, over: number): Vector3 => {
    const k = Math.cos(a) * inward + Math.sin(a) * over;
    lidEdge(at, a, p);
    return p.set(p.x + cos * aside - sin * k, p.y - Math.sin(a) * inward + Math.cos(a) * over, p.z - sin * aside - cos * k);
  };
  /** Where (p) which place of a hand (w) goes, its back this way (v), and the slope of the fingers. */
  const aim = (off: number): number => {
    const t = world.lidOf(item.id),
      a = swing * t * t * (3 - 2 * t);
    if (open) {
      // It stands out over the wall no farther than fingertips are deep; as it rises they get farther under it.
      const k = smooth(0.1, 0.9, a);
      on(a, 0.003 + 0.026 * k, 0.001 - 0.004 * k - D.nest.t - off);
      w.copy(FLAT);
      v.set(0.15 + 0.35 * k, -1, 0);
      return -0.08 - 0.45 * Math.sin(a);
    }
    // (Under the roof of the cage there is little room over a lid that stands up.)
    const up = Math.sin(a);
    on(a, 0.012 + 0.017 * up, 0.001 + off);
    w.copy(HOOKED);
    v.set(0.1, 1, 0);
    return 0.35 - 0.5 * up;
  };
  c.hand(suited(c, aim(0), item.id));
  const m = c.main,
    touch = (off = 0): void => {
      const slope = aim(off);
      m.into(c.space, p, w, v, slope, item.id);
    };
  m.haste = 11;
  /** Two knocks on the edge of the wood, for whoever sits on it; and the hand that knocked waits over it until it is free. */
  function* knocks(): Generator<void, boolean, number> {
    const knock = (up: number): void => void m.into(c.space, on(0, 0.004, 0.001 + up), KNUCKLE, v.set(0, 1, 0), 0.55, item.id);
    m.pose = 'knock';
    knock(0.03);
    yield* until(() => m.gap < 0.01, 1.8);
    m.firm = true;
    for (let t = 0, told = false; t < 0.42; t += yield) {
      knock(0.03 * Math.abs(Math.cos((t / 0.42) * 2 * Math.PI)));
      if (told || t < 0.1) continue;
      told = true;
      say(c, world.setLid(item.id, true, c.state));
    }
    m.firm = false;
    m.top = 0.3;
    for (let t = 0; t < PATIENCE; t += yield) {
      if (!onLid(at, c.state)) return true;
      knock(0.1);
    }
    c.ui().toast('Not now, it seems. You leave the lid shut.');
    return false;
  }
  // (From here on it moves with this hand, and not by itself.)
  if (open) world.leadLid(item.id, 0);
  do {
    if (open && onLid(at, c.state) && !(yield* knocks())) return;
    m.top = 0.9;
    m.pose = open ? 'press' : 'pull';
    for (let t = 0, off = 0.022; t < 1.8 && (off || m.gap > 0.006); t += yield) {
      if (m.gap < 0.03) off = 0;
      touch(off);
    }
    // (Somebody may have climbed up there meanwhile.)
  } while (open && onLid(at, c.state));
  if (!c.state.items.includes(item) || !say(c, world.setLid(item.id, open, c.state))) return;
  m.firm = true;
  let t = world.lidOf(item.id);
  world.leadLid(item.id, t);
  while (open ? t < 1 : t > 0.06) {
    const dt: number = yield;
    t = open ? Math.min(1, t + dt / 0.95) : Math.max(0.06, t - dt / 0.85);
    world.leadLid(item.id, t);
    touch();
  }
}

const WAY = grip();
/**
 * The hand that gets farther with that place of it (w, its back to v) to where it has to be (p); when both get there, the one whose arm leaves the
 * work in sight: for what is right of the door the left one, and the other way round.
 */
function suited(c: Ctx, slope: number, skip: string): Side | 0 {
  const far = (side: Side): number => {
      WAY.age = 99;
      c.space.reach(p, w, v, slope, side, WAY, skip);
      return WAY.share;
    },
    more = far(1) - far(-1);
  if (Math.abs(more) > 0.1) return more > 0 ? 1 : -1;
  const aside = level(c, 1, 0, 0, v).dot(w.set(WALL, 0, doorZ).sub(c.work!).negate());
  return Math.abs(aside) < 0.06 ? 0 : aside > 0 ? -1 : 1;
}
/** Food into the bowl, water into the bottle, paper into the nest. */
export function* fill(c: Ctx, item: PlacedItem): Task {
  // (When the cupboard or the bowl says no, nobody reaches in there for nothing.)
  if (!say(c, c.commands.refill(item.id, true))) return;
  if (item.kind === 'waterBottle') return yield* bottle(c, item);
  if (!c.state.housing.doorOpen) yield* door(c, true);
  yield* item.kind === 'nestBox' ? paper(c, item) : feed(c, item);
}

/** A scoop of pellets, tipped over the bowl: it fills with what falls into it. */
function* feed(c: Ctx, item: PlacedItem): Task {
  const { world, props } = c,
    lip = LIP.clone().add(FIST),
    at = new Vector3(),
    back = new Vector3();
  try {
    c.work = new Vector3(item.x, item.y + 0.03, item.z);
    // The hand that comes to it from the side of the door, with the cup before its thumb.
    c.hand((item.z - doorZ) * c.main.side < 0 ? (-c.main.side as Side) : c.main.side, 'scoop');
    const m = c.main,
      // Thumb on top the cup is level; the forearm turns, and the lip comes down over the bowl.
      hold = (tip: number): void => {
        const a = SLOPE - 1.45 * tip;
        at.set(item.x, item.y + D.bowl.h + 0.08 - 0.05 * tip, item.z);
        m.into(c.space, at, lip, back.set(0, Math.cos(a), -Math.sin(a) * m.side), 0.1, item.id, LYING);
      };
    m.pose = 'grip';
    m.haste = 8;
    m.top = 0.7;
    hold(0);
    yield* until(() => (hold(0), m.gap < 0.02), 2.2);
    m.haste = 12;
    let n = 0,
      each = 0,
      gone = 0;
    for (let t = 0; t < 1.25; ) {
      const dt: number = yield;
      t += dt;
      hold(smooth(0, 0.45, t) - smooth(0.95, 1.25, t));
      // The upper ones go first, and more and more of them.
      const share = smooth(0.22, 0.95, t);
      if (share && !n) {
        const had = item.amount;
        if (!c.state.items.includes(item) || !say(c, c.commands.refill(item.id))) return;
        const grams = Math.max(0, item.amount - had);
        n = Math.round(10 + (HELPING - 10) * Math.min(1, grams / 110));
        each = grams / n;
        world.pour(item.id, grams);
      }
      for (const due = Math.floor(n * share); gone < due; ) {
        // (Now here, now there over the lip.)
        v.set(0, 0, 0.011 * Math.sin(gone * 2.4)).add(lip);
        world.spill(item.id, m.point(v, w), each);
        props.spill(++gone);
      }
    }
  } finally {
    world.pour(item.id, null);
    c.work = null;
    c.main.rest();
  }
}

/** From here paper falls out of a hand that opens. */
const FINGERS = new Vector3(-0.026, -0.052, -0.1);
/**
 * A bunch of paper, dropped into the nest over its walls; if the roof was shut, it is lifted for that and shut again. When it cannot be, and the
 * doorway looks this way, it is pushed in there.
 */
function* paper(c: Ctx, item: PlacedItem): Task {
  const at = c.space.placed.find(o => o.item.id === item.id)!,
    way = nestDoor(item),
    dx = WALL - way.x,
    dz = doorZ - way.z,
    faces = Math.sin(item.yaw) * dx + Math.cos(item.yaw) * dz > 0.5 * Math.hypot(dx, dz),
    side = !item.lid && faces && !!(onLid(at, c.state) ?? lidStuck(at, c.space.placed, c.state.housing)),
    shut = !item.lid && !side;
  if (shut) {
    yield* lid(c, item, true);
    if (!item.lid) return;
  }
  try {
    c.work = new Vector3(item.x, item.y + 0.03, item.z);
    const from = side ? POINT.pinch : FINGERS,
      slope = side ? 0.05 : 0.5,
      over = side ? new Vector3(way.x, way.y, way.z) : new Vector3(item.x, item.y + D.nest.h + 0.055, item.z);
    p.copy(over);
    w.copy(from);
    v.copy(UP);
    c.hand(suited(c, slope, item.id), 'paper');
    const m = c.main;
    m.haste = side ? 8 : 10;
    m.top = side ? 0.7 : 1;
    m.pose = side ? 'scoop' : 'handful';
    /** Over the nest, or `off` before the doorway. */
    const bring = (off = 0): void => {
      p.set(over.x + off * Math.sin(item.yaw), over.y, over.z + off * Math.cos(item.yaw));
      m.into(c.space, p, from, UP, slope, item.id);
    };
    if (side) yield* until(() => (bring(0.07), m.gap < 0.02), 2.4);
    bring();
    yield* until(() => m.gap < (side ? 0.006 : 0.012), side ? 0.8 : 2.4);
    m.pose = 'relaxed';
    yield* wait(0.1);
    // Tissue is light: it falls half as fast as a stone.
    if (!side) for (let t = 0, d = 0; d < D.nest.h - 0.01; t += yield) c.props.drop(m.arm, (d = 2.5 * t * t));
    c.props.show(m.arm, null);
    if (!c.state.items.includes(item) || !say(c, c.commands.refill(item.id))) return;
    c.bus.emit('sound', { id: 'rustle', pos: [item.x, item.y + 0.03, item.z], gain: 0.6, pitch: 1 });
    yield* wait(0.2);
    if (side) yield* until(() => (bring(0.08), m.gap < 0.03), 0.7);
  } finally {
    c.work = null;
    c.main.rest();
  }
  if (shut) yield* lid(c, item, false);
}

/** Has a rat its mouth at the spout there? */
function drinker(c: Ctx, spout: Vector3): string | null {
  for (const [id, view] of c.views()) if (c.state.rats[id]?.where === 'cage' && view.mouthPos(v).distanceTo(spout) < 0.025) return id;
  return null;
}
/** What the player sees of a thing on its way, and may still say (see `Shift`). */
type Way = Pick<Shift, 'enough' | 'left'>;
/** How far (m) a bottle is drawn off the bars before it goes anywhere else: its spout reaches in between them. */
const OFF = 0.08;
/**
 * The bottle hangs outside on the wire: a hand lifts it off and takes it down beside you, below the edge of the table. There it is filled, and hung back;
 * or it is hung at `goal`, or put away when that is null.
 */
export function* bottle(c: Ctx, item: PlacedItem, goal?: Placed | null, job: Way = { enough: false, left: 1 }): Task {
  const from = c.world.standing(item.id);
  if (!from) return;
  const spout = new Vector3(from.x + Math.sin(from.yaw) * D.bottle.tip, from.y + D.bottle.tipY, from.z + Math.cos(from.yaw) * D.bottle.tip);
  yield* until(() => !drinker(c, spout), 3);
  const who = drinker(c, spout);
  if (who) return void say(c, `${nameOf(c, who)} is drinking.`);
  const [{ hand, on, pose, loose }] = holdsOn(from) as [Hold],
    fingers = new Vector3(),
    back = new Vector3(),
    before = new Vector3(),
    slip = new Vector3();
  let m = c.main,
    at: Pick<Placed, 'x' | 'y' | 'z' | 'yaw'> = from,
    thing: Placed | null = null,
    // Away from the wire.
    ox = 0,
    oz = 0,
    /** 1 = as it hung when the hand closed, 0 = as it lies in the hand; 1 = exactly on its place. */ fresh = 1,
    down = 0;
  const turnTo = (place: typeof at): void => {
      at = place;
      ox = -Math.sin(at.yaw);
      oz = -Math.cos(at.yaw);
      // At the ends of the cage the palm is on the outer side of the bottle; in front of it either hand will do.
      c.hand(oz * c.main.side > 0.5 ? (-c.main.side as Side) : c.main.side);
      m = c.main;
      const front = ox > 0.5;
      fingers.set(front ? -0.8 : -1, 0, front ? -0.6 * m.side : 0);
      back.crossVectors(fingers, UP).multiplyScalar(m.side);
      before.set(WALL + 0.26, at.y + on.y, at.z + oz * 0.09);
      c.work = new Vector3(at.x, at.y + on.y, at.z);
    },
    /** Brings the hold to where the middle of the bottle is when that hangs `up` higher and `off` from its place. */
    bring = (up: number, off: number): void => m.to(p.set(at.x + ox * (off - on.z), at.y + on.y + up, at.z + oz * (off - on.z)), hand, fingers, back),
    /** Where the bottle is in the hand. */
    has = (): Vector3 => m.point(hand, v).sub(w.set(-ox * on.z, on.y, -oz * on.z));
  try {
    turnTo(from);
    m.pose = loose;
    m.haste = 8;
    m.top = 0.8;
    bring(0, 0.06);
    yield* until(() => m.gap < 0.02, 2);
    m.top = 0.35;
    bring(0, 0);
    yield* until(() => m.gap < 0.004, 0.8);
    m.pose = pose;
    m.nimble = 13;
    yield* wait(0.3);
    if (job.enough || !c.state.items.includes(item) || !(thing = c.world.take(item.id, c.state))) return;
    slip.copy(from).sub(has());
    c.follow = () => {
      if (!m.shown) return;
      has()
        .addScaledVector(slip, fresh)
        .lerp(w.set(at.x, at.y, at.z), down);
      thing!.x = v.x;
      thing!.y = v.y;
      thing!.z = v.z;
      thing!.yaw = at.yaw;
      if (goal) job.left = Math.hypot(goal.x - v.x, goal.z - v.z);
    };
    sound(c, 'lift', p.set(at.x, at.y, at.z), 0.6, 'wire');
    m.haste = 10;
    m.top = 0.4;
    bring(0.012, 0);
    yield* until(() => m.gap < 0.004, 0.7);
    bring(0.012, OFF);
    yield* until(() => m.gap < 0.01, 0.9);
    while (true) {
      // Round the corner of the cage, and down.
      m.top = 0.8;
      m.to(before, hand, fingers, back);
      yield* until(() => m.gap < 0.05, 1.5);
      m.rest();
      m.upright = true;
      m.pose = pose;
      m.top = 0.9;
      yield* until(() => !m.shown, 1.6);
      if (goal === undefined) {
        if (!say(c, c.commands.refill(item.id))) return;
        yield* wait(1.5);
      } else if (!goal && !job.enough) {
        c.follow = null;
        say(c, c.commands.store(item.id));
        return;
      }
      fresh = 0;
      turnTo(goal && !job.enough ? goal : from);
      m.pose = pose;
      m.haste = 8;
      m.top = 0.8;
      m.to(before, hand, fingers, back);
      const off = (): boolean => job.enough && at !== from;
      yield* until(() => m.gap < 0.05 || off(), 2);
      bring(0.012, OFF);
      yield* until(() => m.gap < 0.01 || off(), 1.8);
      if (!off()) break;
    }
    m.top = 0.3;
    bring(0.012, 0);
    yield* until(() => m.gap < 0.004, 0.9);
    bring(0, 0);
    yield* until(() => m.gap < 0.002, 0.9);
    for (; down < 1; yield) down = Math.min(1, down + 0.12);
    c.follow = null;
    if (at !== from) say(c, c.commands.move(item.id, at.x, at.y, at.z, at.yaw));
    c.world.letGo(c.state);
    sound(c, 'place', p.set(at.x, at.y, at.z), 0.5, 'wire');
    m.pose = loose;
    m.nimble = 12;
    yield* wait(0.2);
    bring(0, 0.07);
    yield* until(() => m.gap < 0.02, 0.6);
  } finally {
    c.follow = null;
    c.work = null;
    c.world.letGo(c.state);
    m.rest();
  }
}

/** The middle of the edge of its hair that touches the floor, and the two ends of the head of the brush. */
const HAIR = new Vector3(-0.134, -0.044, -0.109),
  HEAD = [new Vector3(-0.07, -0.04, -0.082), new Vector3(-0.2, -0.05, -0.072)] as const,
  /** It is as long as the door is wide: so it goes in, and lies on the floor, aslant. */ ASLANT = 0.65,
  STEEP = 0.65,
  /** Farthest and nearest that it goes in from the door, and the steps in which one looks for room. */ FAR = 0.42,
  NEAR = 0.12,
  STEP = 0.03;
/** A stroke along the floor toward the door. */
interface Stroke {
  z: number;
  from: number;
  to: number;
}
const TRIAL = { ...grip(true), long: true };

/** Looks for free floor that a hand gets to with the brush, a little in every frame: the longest strokes that lie apart, from the side of the other hand on. */
function* strokes({ space }: Ctx, side: Side): Generator<undefined, Stroke[], number> {
  const found: Stroke[] = [];
  TRIAL.aside = ASLANT * side;
  let n = 0;
  for (let j = -4; j <= 4; j++) {
    const z = doorZ + j * 0.035;
    let run: Stroke | null = null,
      best: Stroke | null = null;
    for (let d = FAR; d > NEAR - 0.001; d -= STEP) {
      p.set(WALL - d, space.floor + 0.004, z);
      TRIAL.age = 99;
      let free = space.reach(p, HAIR, UP, STEEP, side, TRIAL);
      for (const e of HEAD) {
        w.copy(e).x *= side;
        free &&= space.spare(w.applyQuaternion(TRIAL.turn).add(TRIAL.at), 0.016) > 0;
      }
      if (free) {
        run ??= { z, from: p.x, to: p.x };
        run.to = p.x;
        if (!best || run.to - run.from > best.to - best.from) best = run;
      } else run = null;
      if (++n % 8 === 0) yield;
    }
    if (best && best.to - best.from > 0.05) found.push(best);
  }
  found.sort((a, b) => b.to - b.from - (a.to - a.from));
  return found
    .filter((s, i) => found.slice(0, i).every(o => Math.abs(o.z - s.z) > 0.03))
    .slice(0, 4)
    .sort((a, b) => (b.z - a.z) * side);
}
/** Hand and brush, seen from the wrist. */
const BRISTLING = [new Vector3(), new Vector3(-0.015, 0, -0.08), ...HEAD, HAIR];
/** The rat that is where hand and brush are about to go. */
function inTheWay(c: Ctx, { goal, side }: Limb): string | null {
  for (const [id, { rat, body }] of c.minds().runtimes) {
    if (rat.where !== 'cage') continue;
    for (const o of BRISTLING) {
      v.copy(o).x *= side;
      v.applyQuaternion(goal.turn).add(goal.at).sub(body.pos);
      // (To the nearest place along its back.)
      const along = clamp(v.dot(body.fwd), -0.08, 0.1);
      if (
        v
          .addScaledVector(body.fwd, -along)
          .setY(Math.max(0, Math.abs(v.y - 0.03) - 0.03))
          .length() < 0.05
      )
        return id;
    }
  }
  return null;
}

/** Brush out the cage in slow strokes toward the door, and there is fresh bedding when they are done. */
export function* sweep(c: Ctx): Task {
  const { bedding } = c.state.housing;
  if (bedding !== 'none' && !(c.state.economy.stock[BEDDING_STOCK[bedding]]! >= 1)) return void say(c, c.commands.cleanCage());
  if (!c.state.housing.doorOpen) yield* door(c, true);
  const { world } = c;
  let done = 0;
  try {
    c.work = new Vector3(WALL - 0.28, c.space.floor + 0.03, doorZ);
    // With the hand that gets farther round in there.
    const right = yield* strokes(c, 1),
      left = yield* strokes(c, -1),
      far = (all: Stroke[]): number => all.reduce((sum, o) => sum + o.to - o.from, 0),
      ways = far(right) > far(left) ? right : left;
    c.hand(ways === right ? 1 : -1, 'brush');
    const m = c.main,
      // (Where nothing is free one gets no farther than behind the door.)
      first = ways[0] ?? { z: doorZ, from: WALL - 0.16, to: WALL - 0.1 };
    if (!ways.length) ways.push(first);
    let { to: x, z } = first,
      who: string | null = null;
    /** The brush over a place on the floor, this high. */
    const over = (x: number, z: number, up: number): void => {
      m.goal.long = true;
      m.into(c.space, p.set(x, c.space.floor + 0.004 + up, z), HAIR, UP, STEEP, null, FREE, ASLANT * m.side);
    };
    /** Seconds that a rat has been there. */ let waited = 0;
    /** On to another place. It waits for a rat that crosses; when that one stays there: false. */
    function* go(toX: number, toZ: number, seconds: number, up: number, each?: (k: number) => void): Generator<undefined, boolean, number> {
      const fromX = x,
        fromZ = z;
      for (let t = 0; t < 1; ) {
        const dt: number = yield,
          next = Math.min(1, t + dt / seconds),
          k = smooth(0, 1, next),
          nowX = fromX + (toX - fromX) * k,
          nowZ = fromZ + (toZ - fromZ) * k;
        over(nowX, nowZ, up * Math.sin(k * Math.PI));
        who = inTheWay(c, m);
        if (who) {
          over(x, z, up * Math.sin(smooth(0, 1, t) * Math.PI));
          if ((waited += dt) > 2) return false;
          continue;
        }
        waited = 0;
        t = next;
        x = nowX;
        z = nowZ;
        each?.(k);
      }
      return true;
    }
    for (let t = 0; t < 3; t += yield) {
      over(x, z, 0);
      who = inTheWay(c, m);
      if (!who) break;
      m.rest();
    }
    if (!who) {
      m.pose = 'grip';
      m.haste = 9;
      m.top = 0.9;
      // In at the near end of the first one, and out from there: along that it is free.
      yield* until(() => m.gap < 0.004, 2.5);
      m.firm = true;
      for (const [i, s] of ways.entries()) {
        if (!(yield* go(s.from, s.z, 0.7, 0.018))) continue;
        sound(c, 'rustle', p, 0.6);
        yield* go(s.to, s.z, 0.95, 0, k => world.brush(p, (done = (i + k) / ways.length)));
      }
      if (done) yield* go(first.to, first.z, 0.7, 0.018);
    }
    if (!done) return void (who && say(c, `${nameOf(c, who)} is in the way.`));
    done = 1;
  } finally {
    // (Broken off early, it was not done.)
    if (done > 0.4 && say(c, c.commands.cleanCage())) c.ui().toast('Clean and dry again.', 'care');
    world.brush(null);
    c.work = null;
    c.main.rest();
  }
}

/** Down to the bedding with the treat between the fingers, and there they open: it lies where they let go of it, for whoever comes by. */
export function* leave(c: Ctx, spot: Vector3): Task {
  const m = c.main,
    at = spot.clone(),
    { stock } = c.state.economy;
  at.y += 0.004;
  try {
    m.pose = 'pinch';
    m.haste = 7;
    m.top = 0.6;
    m.into(c.space, at, POINT.seed, UP, 0.24);
    yield* until(() => m.gap < 0.006, 2);
    // (Where the hand does not get, it falls the last bit.)
    m.point(POINT.seed, p);
    if (!((stock.treat ?? 0) >= 1) || !c.world.project(p, 'cage', DROP, 0.3)) return;
    stock.treat = stock.treat! - 1;
    c.props.show(m.arm, null);
    c.world.spawn('treat', 'cage', DROP.pos, c.state, 0, 1, p);
    c.bus.emit('changed', { what: 'economy' });
    m.pose = 'relaxed';
    yield* wait(0.2);
  } finally {
    m.rest();
  }
}
const DROP: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'bedding' };

const LAMP_NAME: Record<LampId, string> = { pendant: 'warm lamps', ceiling: 'ceiling lights', vanity: 'desk lamp' };
export const lampText = (c: Ctx, id: LampId): string => `Turn the ${LAMP_NAME[id]} ${c.state.room.lamps[id] ? 'off' : 'on'}`;

/** As far (m) as fingertips get from the shoulder. */
const ARM = 0.62;
const gets = (c: Ctx, h: Limb, at: Vector3): boolean => at.distanceTo(fromEye(c, 0.2 * h.side, -0.3, 0.05, v)) < ARM;
/** A hand goes to the switch when it is near enough to touch. */
export function* lamp(c: Ctx, id: LampId, at: Vector3): Task {
  const m = c.main,
    spot = at.clone(),
    on = !c.state.room.lamps[id];
  if (gets(c, m, spot)) {
    m.pose = 'point';
    m.haste = 10;
    m.top = 2;
    f.subVectors(spot, c.stage.camera.position);
    f.y *= 0.4;
    m.to(spot, INDEX, f, UP);
    // (The light comes from the touch, not from a finger on its way there. Nobody touches it who has gone off meanwhile.)
    yield* until(() => m.gap < 0.002 || spot.distanceTo(c.stage.camera.position) > 1.25, 1.3);
  }
  try {
    c.commands.setLamp(id, on);
    if (m.shown) yield* wait(0.16);
  } finally {
    m.rest();
  }
}
const INDEX = new Vector3(-0.0724, -0.0107, -0.1635);

/** Both halves run on their rail at once, each drawn along at its edge by the hand on that side as far as that arm gets; from there on, and for one who stands farther off, by themselves. */
export function* curtains(c: Ctx, free: boolean): Task {
  const from = c.state.room.curtains,
    to = from > 0.5 ? 0 : 1,
    T = 1.5,
    eye = c.stage.camera.position,
    y = clamp(eye.y - 0.24, 0.8, 1.45),
    near = (h: Limb): boolean => gets(c, h, c.stage.curtainEdge(h.side, y, p)),
    /** The edge in the fist, the thumb up. */ hold = (h: Limb): void => {
      c.stage.curtainEdge(h.side, y, p).z += 0.02 * h.side;
      h.to(p, FINGERS, f.set(0.95, 0.12, 0), v.set(0, 0.3, h.side));
    };
  let hands = free ? [c.main, c.off].filter(near) : [];
  try {
    for (const h of hands) {
      h.pose = 'relaxed';
      h.haste = 9;
      h.top = 1.6;
      hold(h);
    }
    yield* until(() => hands.every(h => h.gap < 0.03), 1.2);
    for (const h of hands) h.pose = 'handful';
    if (hands.length) yield* wait(0.12);
    c.bus.emit('sound', { id: 'curtain', pos: [1.5, 1.4, 0.1], gain: 0.7, pitch: 1 });
    for (let t = 0; t < T + 0.4; ) {
      t += yield;
      c.commands.setCurtains(from + (to - from) * smooth(0, 1, t / T));
      for (const h of hands) {
        h.firm = true;
        if (near(h)) hold(h);
        else h.rest();
      }
      hands = hands.filter(h => !h.resting);
    }
  } finally {
    for (const h of hands) h.rest();
  }
}

const SIGN: Record<TrickId, 'point' | 'beckon' | 'offer'> = {
  come: 'beckon',
  spin: 'point',
  stand: 'point',
  fetch: 'point',
  jump: 'point',
  lever: 'point',
  maze: 'point',
};
/** The hand sign that goes with a spoken cue: beckoning, a circle in the air, a finger going up. */
export function* sign(c: Ctx, t: TrickId, hand: Limb): Task {
  const come = t === 'come',
    secs = come ? 1.7 : 1.35;
  hand.haste = 11;
  hand.top = 2;
  hand.nimble = come ? 8 : 14;
  try {
    for (let s = 0; s < secs; s += yield) {
      const k = smooth(0.25, 1.1, s),
        a = k * Math.PI * 2;
      let x = 0,
        y = 0,
        tilt = 0.5,
        // The palm is turned up to beckon, by way of the thumb, and down again before the hand goes.
        over = 0;
      if (t === 'spin') {
        x += 0.035 * Math.cos(a);
        y += 0.035 * Math.sin(a);
      } else if (t === 'stand' || t === 'jump') y += 0.09 * Math.sin((k * Math.PI) / (t === 'jump' ? 1 : 1.6));
      else if (come) over = Math.PI * smooth(0, 0.35, s) * (1 - smooth(1.2, 1.65, s));
      else tilt = 0.05;
      hand.pose = SIGN[t];
      if (come && Math.sin(s * 9.5) > 0) hand.pose = 'offer';
      corner(c, 0.45, 0.36, p, hand.side).addScaledVector(level(c, 1, 0, 0, v), x * hand.side);
      p.y += y;
      hand.to(p, POINT.palm, level(c, -0.25 * hand.side, tilt, 1, f), level(c, hand.side * Math.sin(over), Math.cos(over), 0, v));
    }
  } finally {
    hand.rest();
  }
}
