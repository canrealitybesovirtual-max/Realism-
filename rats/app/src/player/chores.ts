/** Hand work round the cage and the room: its door, food and water, fresh bedding, lamps and curtains, and the small signs that go with a cue. */
import { Vector3 } from 'three';
import { CAGE } from '../world/kinds';
import { lidEdge, lidSwing } from '../world/lid';
import type { LampId, PlacedItem, TrickId } from '../core/types';
import { fromEye, level, say, sound, until, wait, type Ctx, type Task } from './ctx';
import { POINT, type Limb } from './hand/limb';
import { DOOR, WALL } from './reach';
import { smooth } from './rig';
import { corner } from './touching';

const UP = new Vector3(0, 1, 0),
  p = new Vector3(),
  f = new Vector3(),
  v = new Vector3(),
  LEAF = DOOR.z1 - DOOR.z0;
/** Free edge of the door leaf at an angle from shut. */
const edge = (a: number, out: Vector3): Vector3 => out.set(DOOR.hingeX + Math.sin(a) * LEAF * 0.93, 0.99, DOOR.hingeZ - Math.cos(a) * LEAF * 0.93);

/** Fingers hook the door, pull it open or push it to, and let go. */
export function* door(c: Ctx, open: boolean): Task {
  const m = c.main,
    h = c.state.housing;
  if (h.doorOpen === open) return;
  c.props.show(m.arm, null);
  try {
    m.pose = 'hook';
    m.haste = 10;
    m.top = 1.6;
    const along = (a: number): void => {
      edge(a, p);
      p.x += 0.016;
      f.set(-1, -0.05, 0.25 * m.side);
      m.to(p, POINT.pads, f, v.set(0.1, 0.75, -0.6 * m.side));
    };
    along(open ? 0 : DOOR.swing);
    yield* until(() => m.gap < 0.03, 1.1);
    c.world.setDoor(open, c.state);
    // The leaf swings with a soft start and stop; the hand stays with it for the first half of the way.
    let a = open ? 0 : DOOR.swing,
      s = 0;
    const to = open ? DOOR.swing : 0;
    m.haste = 18;
    for (let t = 0; t < 0.55; ) {
      const dt: number = yield;
      t += dt;
      s += ((to - a) * 7 - s) * Math.min(1, dt * 9);
      a += s * dt;
      along(a);
    }
  } finally {
    m.rest();
  }
}

/** Fingers under the front edge of the roof of a nest box, up with it and away; or they tip it shut again. */
export function* lid(c: Ctx, item: PlacedItem, open: boolean): Task {
  const m = c.main,
    at = c.space.placed.find(o => o.item.id === item.id);
  if (!at || !c.state.housing.doorOpen) return void say(c, c.world.setLid(item.id, open, c.state));
  c.props.show(m.arm, null);
  const swing = lidSwing(at),
    along = (): void => {
      const t = c.world.lidOf(item.id);
      lidEdge(at, swing * t * t * (3 - 2 * t), p).y += 0.012;
      m.into(c.space, p, POINT.pads, v.set(-0.2, 1, 0), 0.1, item.id);
    };
  try {
    m.pose = 'hook';
    m.haste = 9;
    m.top = 0.8;
    along();
    yield* until(() => m.gap < 0.03, 1.8);
    if (!c.state.items.includes(item) || !say(c, c.world.setLid(item.id, open, c.state))) {
      // Two fingers on the wood, for whoever sits on it.
      m.pose = 'point';
      yield* wait(0.35);
      return;
    }
    m.haste = 16;
    for (let t = 0; t < 0.5; t += yield) along();
  } finally {
    m.rest();
  }
}

/** Food into the bowl, water into the bottle, paper into the nest. */
export function* fill(c: Ctx, item: PlacedItem): Task {
  const m = c.main;
  c.props.show(m.arm, null);
  const outside = item.kind === 'waterBottle';
  if (!outside && item.zone === 'cage' && !c.state.housing.doorOpen) yield* door(c, true);
  try {
    m.pose = 'scoop';
    m.haste = 8;
    m.top = 0.8;
    p.set(item.x, item.y + (outside ? 0.16 : 0.075), item.z);
    if (outside) {
      if (item.z > CAGE.z1 - 0.1 || item.z < CAGE.z0 + 0.1 || item.x > WALL - 0.02) {
        p.x = Math.max(p.x, WALL - 0.12);
        p.z += item.z > CAGE.z ? 0.05 : -0.05;
        f.set(-0.6, 0, item.z > CAGE.z ? -0.4 : 0.4);
        m.to(p, POINT.palm, f, UP);
        yield* until(() => m.gap < 0.05, 1.2);
      }
    } else {
      m.into(c.space, p, POINT.palm, UP, 0.4, item.id);
      yield* until(() => m.gap < 0.03, 1.8);
      m.pose = 'relaxed';
    }
    if (!say(c, c.commands.refill(item.id))) return;
    // (Pellets and water are heard in the rules, paper only here.)
    if (item.kind === 'nestBox') c.bus.emit('sound', { id: 'rustle', pos: [p.x, p.y, p.z], gain: 0.6, pitch: 1 });
    yield* wait(0.45);
  } finally {
    m.rest();
  }
}

/** Brush out the cage in slow strokes and lay fresh bedding. */
export function* sweep(c: Ctx): Task {
  if (!c.state.housing.doorOpen) yield* door(c, true);
  const m = c.main;
  c.props.show(m.arm, 'brush');
  let done = false;
  try {
    m.pose = 'grip';
    m.haste = 9;
    m.top = 0.9;
    const x0 = -2.44,
      xs = [x0, -2.5, -2.56, -2.62],
      bristle = v.set(-0.1, -0.034, -0.112).clone(),
      back = new Vector3();
    for (let i = 0; i < 4; i++)
      for (let t = 0; t < 0.85; ) {
        const k = smooth(0, 1, t / 0.85),
          z = CAGE.z + (i % 2 ? 0.21 - 0.4 * k : 0.4 * k - 0.19);
        p.set(xs[i]!, c.space.floor + 0.012, z);
        m.into(c.space, p, bristle, back.set(0.45 * m.side, 0.85, 0.1), 0.85);
        if (i || m.gap < 0.09) t += yield;
        else (yield* until(() => m.gap < 0.09, 1.6), (t += 0.01));
        if (i === 2 && !done) {
          if (!say(c, c.commands.cleanCage())) return;
          done = true;
          c.world.rake();
          c.ui().toast('Clean and dry again.', 'care');
        }
        if (t < 0.03) sound(c, 'rustle', p, 0.6);
      }
  } finally {
    m.rest();
  }
}

const LAMP_NAME: Record<LampId, string> = { pendant: 'warm lamps', ceiling: 'ceiling lights', vanity: 'desk lamp' };
export const lampText = (c: Ctx, id: LampId): string => `Turn the ${LAMP_NAME[id]} ${c.state.room.lamps[id] ? 'off' : 'on'}`;

/** A hand goes to the switch when it is near enough to touch. */
export function* lamp(c: Ctx, id: LampId, at: Vector3): Task {
  const m = c.main,
    spot = at.clone(),
    on = !c.state.room.lamps[id];
  if (spot.distanceTo(c.stage.camera.position) < 1.25) {
    c.props.show(m.arm, null);
    m.pose = 'point';
    m.haste = 10;
    m.top = 2;
    f.subVectors(spot, c.stage.camera.position);
    f.y *= 0.4;
    m.to(spot, INDEX, f, UP);
    yield* until(() => m.gap < 0.03, 0.9);
  }
  try {
    c.commands.setLamp(id, on);
    if (m.shown) yield* wait(0.16);
  } finally {
    m.rest();
  }
}
const INDEX = new Vector3(-0.0724, -0.0107, -0.1635);

/** Curtains run on their rail over a second and a half. */
export function* curtains(c: Ctx, near: boolean): Task {
  const from = c.state.room.curtains,
    to = from > 0.5 ? 0 : 1,
    m = c.main,
    T = 1.5;
  c.bus.emit('sound', { id: 'curtain', pos: [1.5, 1.4, 0.1], gain: 0.7, pitch: 1 });
  try {
    for (let t = 0; t < T; ) {
      t += yield;
      const k = smooth(0, 1, t / T);
      c.commands.setCurtains(from + (to - from) * k);
      if (near) {
        c.props.show(m.arm, null);
        m.pose = 'hook';
        m.haste = 9;
        m.top = 1.6;
        fromEye(c, (to ? 0.05 + 0.34 * k : 0.38 - 0.34 * k) * m.side, -0.08, 0.5, p);
        m.to(p, POINT.palm, level(c, -0.2 * m.side, 0.35, 1, f), UP);
      }
    }
  } finally {
    m.rest();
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
  hand.haste = 11;
  hand.top = 2;
  hand.nimble = 14;
  try {
    for (let s = 0; s < 1.35; s += yield) {
      const k = smooth(0.25, 1.1, s),
        a = k * Math.PI * 2;
      let x = 0,
        y = 0,
        tilt = 0.5;
      if (t === 'spin') {
        x += 0.035 * Math.cos(a);
        y += 0.035 * Math.sin(a);
      } else if (t === 'stand' || t === 'jump') y += 0.09 * Math.sin((k * Math.PI) / (t === 'jump' ? 1 : 1.6));
      else if (t !== 'come') tilt = 0.05;
      hand.pose = SIGN[t];
      if (t === 'come' && Math.sin(s * 11) > 0) hand.pose = 'offer';
      corner(c, 0.45, 0.36, p, hand.side).addScaledVector(level(c, 1, 0, 0, v), x * hand.side);
      p.y += y;
      hand.to(p, POINT.palm, level(c, -0.25 * hand.side, tilt, 1, f), t === 'come' ? v.set(0, -1, 0) : UP);
    }
  } finally {
    hand.rest();
  }
}
