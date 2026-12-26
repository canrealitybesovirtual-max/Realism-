/**
 * Somebody who presses anything at any moment, and somebody who looks on in every frame and says what cannot be so.
 * What was done is a plain list, so a course of events that went wrong can be played again, and made shorter until only the cause is left.
 */
import { Object3D, Vector3 } from 'three';
import type { GameState, PlacedItem, PlayerMode, RatId, Rng, ToolId } from '../src/core/types';
import type { Limb } from '../src/player/hand/limb';
import type { PropId } from '../src/player/hand/props';
import type { Arm } from '../src/player/hand/model';
import type { Act } from '../src/player/player';
import { Prompts } from '../src/player/prompts';
import { CAGE } from '../src/world/kinds';
import { play, STEP, type Play } from './playkit';

/** Frames to wait, what to do, and what with. */
export type Deed = [number, string, ...(string | number | boolean | null)[]];
export interface Course {
  seed: number;
  w: number;
  h: number;
  touch: boolean;
  trust: number;
  deeds: Deed[];
}
/** Parts of the player that nobody else has to know about. */
interface Hands {
  limbs: readonly [Limb, Limb];
  busy: boolean;
  bound: boolean;
  offUp: number;
  signing: unknown;
}
interface Inner {
  hands: Hands;
  leaving: boolean;
  onDark: unknown;
}
interface Touch {
  laid: Vector3 | null;
}
const acts = new WeakMap<Play, Act>();
let last: Act | null = null;
const build = Prompts.prototype.build;
Prompts.prototype.build = function (a: Act) {
  last = a;
  build.call(this, a);
};
export const actOf = (g: Play): Act => acts.get(g)!;
export const handsOf = (g: Play): Hands => (actOf(g) as unknown as Inner).hands;

const SIZES = [
  [1100, 700, false],
  [390, 844, true],
  [900, 560, false],
  [844, 390, true],
  [1600, 900, false],
  [768, 1024, true],
] as const;
export function course(seed: number): Course {
  const [w, h, touch] = SIZES[seed % SIZES.length]!;
  return { seed, w, h, touch, trust: [0.05, 0.5, 0.95, 0.75, 0.9][seed % 5]!, deeds: [] };
}
export async function open(o: Course, change?: (s: GameState) => void): Promise<Play> {
  last = null;
  const g = await play({
    seed: o.seed,
    w: o.w,
    h: o.h,
    change: s => {
      if (o.seed % 3 === 0) s.housing.cage = 'tall';
      s.economy.stock.treat = 30;
      Object.assign(s.economy.stock, { mazeWall: 20, nesting: 5, food: 5 });
      for (const r of Object.values(s.rats)) r.trust = o.trust;
      change?.(s);
    },
  });
  g.run(2.5);
  acts.set(g, last!);
  return g;
}

// ─────────────────────────────── doing
const v = new Vector3(),
  rel = new Vector3(),
  PALM = new Vector3(0, 0, -0.1);
/** Where in the picture: a rat, a thing, 'door', or shares of it. */
function spot(g: Play, what: unknown, x: unknown, y: unknown): { x: number; y: number } {
  if (typeof what === 'string') {
    const i = g.s.items.find(o => o.id === what),
      view = g.views.get(what);
    if (view && g.minds.runtimes.has(what)) view.backPos(v);
    else if (i) v.set(i.x, i.y + 0.06, i.z);
    else v.set(9, 9, 9);
    const q = g.shows(v);
    if (q.z < 1 && q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1) return q;
  }
  return { x: Number(x), y: Number(y) };
}
export function doDeed(g: Play, [, what, ...a]: Deed, touch: boolean): void {
  const o = { touch },
    act = actOf(g),
    { c } = act,
    [k, x, y] = a;
  switch (what) {
    case 'key':
      g.key(k as string);
      break;
    case 'hold':
      g.key(k as string, false);
      break;
    case 'free':
      g.unkey(k as string);
      break;
    case 'press':
      g.press(k as string);
      break;
    case 'move':
    case 'down':
    case 'up': {
      const q = spot(g, k, x, y);
      if (what === 'down') g.pointer('move', q.x, q.y, o);
      g.pointer(what, q.x, q.y, o);
      break;
    }
    case 'drag':
      g.pointer('move', Number(k), Number(x), { ...o, dx: Number(y), dy: Number(a[3]) });
      break;
    case 'wheel':
      g.wheel(Number(k));
      break;
    case 'pinch': {
      // Two fingers, together or apart, all in one go.
      for (const [id, s] of [
        [1, -1],
        [2, 1],
      ])
        g.pointer('down', 0.5 + 0.12 * s!, 0.5, { touch: true, id });
      for (const [id, s] of [
        [1, -1],
        [2, 1],
      ])
        g.pointer('move', 0.5 + (0.12 + Number(k)) * s!, 0.5, { touch: true, id });
      for (const id of [1, 2]) g.pointer('up', 0.5, 0.5, { touch: true, id });
      break;
    }
    case 'tool':
      if (!g.dialog && c.mode !== 'laptop') g.player.setTool(k as ToolId);
      break;
    case 'choose':
      if (!g.dialog && (k === null || g.s.rats[k as string])) g.player.select(k as RatId | null);
      break;
    case 'cue':
      if (!g.dialog && c.selected) g.player.cue(k as 'come');
      break;
    case 'click':
      if (!g.dialog) g.player.click();
      break;
    // The laptop from the bar over the room, from a card or from a birth: one walks there.
    case 'visit':
      if (!g.dialog && c.mode !== 'laptop') g.player.enter('laptop');
      break;
    case 'shut':
      g.shut();
      if (c.mode === 'laptop') g.player.enter('walk');
      break;
    // "Watch it run" on the training page.
    case 'run':
      if (g.laptop && g.s.rats[k as string] && g.minds.startMaze(k as string, g.s)) {
        g.shut();
        g.player.enter('maze');
      }
      break;
    case 'speed':
      if (!g.dialog) g.commands.setSpeed(k as 1);
      break;
    case 'dialog':
      g.dialog = k as boolean;
      break;
    case 'size':
      g.resize(Number(k), Number(x));
      break;
    case 'hide':
      g.hide(Number(k));
      break;
    case 'lose': {
      const id = k as RatId;
      if (!g.s.rats[id] || Object.keys(g.s.rats).length < 2) break;
      delete g.s.rats[id];
      g.bus.emit('changed', { what: 'rats' });
      break;
    }
    case 'gain': {
      const r = { ...structuredClone(Object.values(g.s.rats)[0]!), id: `n${k}`, name: `Zuleika` };
      r.where = 'cage';
      g.s.rats[r.id] = r;
      g.bus.emit('changed', { what: 'rats' });
      break;
    }
    case 'store':
      g.commands.store(k as string);
      break;
    case 'home':
      g.player.carryHome();
      break;
    case 'set':
      (g.s.settings as unknown as Record<string, unknown>)[k as string] = x;
      g.bus.emit('changed', { what: 'settings' });
      break;
    case 'treats':
      g.s.economy.stock.treat = Number(k);
      break;
  }
}

/** Thinks of the next thing to do, whatever is going on. */
export function next(g: Play, R: Rng, touch: boolean): Deed {
  const wait = R() < 0.35 ? R.int(0, 6) : R() < 0.6 ? R.int(4, 40) : R.int(30, 170),
    ids = Object.keys(g.s.rats),
    act = actOf(g),
    any = (): string => {
      const k = R();
      return k < 0.5 || !g.s.items.length ? R.pick(ids) : k < 0.9 ? R.pick(g.s.items).id : '-';
    },
    at = [R(), R()] as const;
  if (g.laptop && R() < 0.5) return [wait, 'shut'];
  if (g.dialog && R() < 0.6) return [wait, 'dialog', false];
  const deeds: [number, () => Deed][] = [
    [
      16,
      () => {
        const l = g.prompts.filter(q => q.key !== 'X' || R() < 0.4);
        return l.length ? [wait, 'press', R.pick(l).text] : [wait, 'key', 'KeyE'];
      },
    ],
    [5, () => [wait, 'down', any(), ...at]],
    [act.c.input.pressed ? 12 : 3, () => [wait, 'up', any(), ...at]],
    [2, () => [wait, 'move', any(), ...at]],
    [2, () => [wait, 'drag', ...at, R.int(-60, 60), R.int(-40, 40)]],
    [2, () => [wait, 'wheel', R.int(-3, 3)]],
    [touch ? 2 : 0, () => [wait, 'pinch', R.range(-0.1, 0.12)]],
    [4, () => [wait, 'tool', R.pick(['hand', 'hand', 'hand', 'treat', 'clicker', 'broom'] as const)]],
    [2, () => [wait, 'choose', R() < 0.4 ? null : R.pick(ids)]],
    [5, () => [wait, 'key', R.pick(['KeyE', 'KeyE', 'KeyF', 'KeyR', 'KeyC', 'KeyX', 'KeyX', 'KeyQ', 'KeyH', 'Escape'])]],
    [3, () => [wait, 'hold', R.pick(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ArrowUp', 'ArrowDown'])]],
    [3, () => [wait, 'free', R.pick(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ArrowUp', 'ArrowDown'])]],
    [1, () => [wait, 'cue', R.pick(['come', 'spin', 'stand'])]],
    [1, () => [wait, 'click']],
    [2, () => [wait, 'visit']],
    [g.laptop ? 2 : 0, () => [wait, 'run', R.pick(ids)]],
    [3, () => [wait, 'speed', R.pick([0, 0, 1, 1, 10, 60, 600] as const)]],
    [0.6, () => [wait, 'dialog', true]],
    [0.8, () => [wait, 'size', ...R.pick(SIZES).slice(0, 2)] as unknown as Deed],
    [0.8, () => [wait, 'hide', R.pick([5, 90, 1000])]],
    [0.5, () => [wait, 'lose', R.pick(ids)]],
    [ids.length < 4 ? 0.4 : 0, () => [wait, 'gain', R.int(1, 999)]],
    [g.laptop ? 1 : 0, () => [wait, 'store', R.pick(g.s.items).id]],
    [0.5, () => [wait, 'home']],
    [0.5, () => [wait, 'set', R.pick(['leftHanded', 'reducedMotion', 'invertY']), R() < 0.5]],
    [0.2, () => [wait, 'treats', R.int(0, 2)]],
  ];
  let k = R() * deeds.reduce((n, d) => n + d[0], 0);
  return deeds.find(d => (k -= d[0]) < 0)![1]();
}

// ─────────────────────────────── looking on
/** How far in from its nearest rim (m) the straight line between two points goes through the wide open door; below 0 it does not. */
function throughLeaf(a: Vector3, b: Vector3): number {
  const D = CAGE.door,
    x = Math.sin(D.swing),
    z = -Math.cos(D.swing),
    out = (p: Vector3): number => (D.hingeX - p.x) * z - (D.hingeZ - p.z) * x,
    along = (p: Vector3): number => (p.x - D.hingeX) * x + (p.z - D.hingeZ) * z,
    t = out(a) / (out(a) - out(b));
  if (!(t > 0 && t < 1)) return -1;
  const s = along(a) + (along(b) - along(a)) * t,
    y = a.y + (b.y - a.y) * t;
  return Math.min(s, D.z1 - D.z0 - s, y - D.y0, D.y1 - y);
}
const shownProp = (g: Play, arm: Arm): PropId | null => {
  const held = (actOf(g).c.props as unknown as { held: Map<Arm, { things: Record<PropId, Object3D> }> }).held.get(arm)!.things;
  for (const k in held) if (held[k as PropId].visible) return k as PropId;
  return null;
};
export interface Wrong {
  what: string;
  at: number;
  more: string;
}
export class Witness {
  readonly wrong: Wrong[] = [];
  /** Kinds of things that are not to be looked at. */
  constructor(
    private readonly g: Play,
    private readonly skip: RegExp | null = null,
  ) {}
  frame = 0;
  /** How long something has been going on, in frames. */
  private readonly since = new Map<string, number>();
  private readonly eye = new Vector3();
  private readonly eyeV = new Vector3();
  private seen = false;
  private turnV = [0, 0, 0];
  private was = [0, 0, 0];
  private readonly rats = new Map<RatId, { at: Vector3; where: string }>();
  private readonly arms = [new Vector3(), new Vector3()];
  /** How fast each went, in the room and as seen by who it belongs to. */
  private readonly armV = [new Vector3(), new Vector3()];
  private readonly seenV = [new Vector3(), new Vector3()];
  private readonly up = [0, 0];
  /** The view is being turned by hand, or has just been. */
  dragged = 0;
  /** A new window, a new game's rats: the picture may change at once. */
  cut = 4;
  private live = true;
  /** How far the eyes were closed in the frame before. */
  private veil = 0;

  private say(what: string, more: string | number = ''): void {
    if (this.skip?.test(what) || this.wrong.some(w => w.what === what)) return;
    this.wrong.push({ what, at: this.frame, more: typeof more === 'number' ? more.toFixed(3) : more });
  }
  /** Wrong once it has been so for longer than `most` seconds. */
  private long(what: string, so: boolean, most: number, more: string | number = ''): void {
    const n = so ? (this.since.get(what) ?? 0) + 1 : 0;
    this.since.set(what, n);
    if (n > most / STEP) this.say(what, more);
  }

  look(): void {
    const { g } = this,
      act = actOf(g),
      hands = handsOf(g),
      { c, carry, touching, placing } = act,
      inner = act as unknown as Inner,
      { s } = g,
      { mode } = c,
      hold = carry.holds.kind,
      laid = (touching as unknown as Touch).laid,
      dark = act.fading > 0.55 && act.fading < 0.9,
      cam = g.camera;
    this.frame++;
    this.dragged = Math.max(0, this.dragged - 1);
    this.cut = Math.max(0, this.cut - 1);
    const live = s.time.speed > 0;
    // (Paused, hands stop where they are, and go on from there as they were going.)
    const stops = live !== this.live;
    this.live = live;

    // ── eyes
    const now = [cam.rotation.y, cam.rotation.x, cam.fov];
    if (!Number.isFinite(cam.position.x + cam.position.y + cam.position.z + now[0]! + now[1]! + now[2]!)) this.say('the eye is nowhere');
    v.subVectors(cam.position, this.eye).divideScalar(STEP);
    const d = now.map((x, i) => (i ? x - this.was[i]! : Math.atan2(Math.sin(x - this.was[i]!), Math.cos(x - this.was[i]!))));
    // (With less motion wished for one is there at once.)
    if (this.seen && !dark && !this.cut && !s.settings.reducedMotion) {
      if (v.length() > 4.8 && !this.dragged) this.say('the eye flies', `${v.length().toFixed(1)} m/s in ${mode}`);
      if (v.distanceTo(this.eyeV) > 1.35) this.say('the eye jolts', `${v.distanceTo(this.eyeV).toFixed(2)} m/s in ${mode}`);
      if (!this.dragged) {
        for (const i of [0, 1]) {
          if (Math.abs(d[i]!) > 0.087) this.say('the view swings', `${((d[i]! * 180) / Math.PI).toFixed(1)} degrees a frame in ${mode}`);
          if (Math.abs(d[i]! - this.turnV[i]!) > 0.028)
            this.say('the view jerks', `${(((d[i]! - this.turnV[i]!) * 180) / Math.PI).toFixed(1)} degrees a frame in ${mode}`);
        }
      }
      // (Before the cage one steps back and closes in at once: the picture hardly changes.)
      // (Swept round to the front of the cage by a finger, one also steps back from its corner.)
      if (Math.abs(d[2]!) > (mode === 'lean' ? (this.dragged ? 4 : 2.4) : 1.45)) this.say('the lens jumps', `${d[2]!.toFixed(1)} degrees in ${mode}`);
    }
    this.turnV = d;
    this.eyeV.copy(v);
    this.eye.copy(cam.position);
    this.was = now;
    this.seen = true;

    // ── who is where
    for (const id in s.rats) {
      const r = s.rats[id]!,
        rt = g.minds.runtimes.get(id);
      if (!rt) {
        this.say('a rat without a body', id);
        continue;
      }
      const B = rt.body;
      if ((r.where === 'hand') !== (carry.holding === id)) this.say(`in the hand or not`, `${id} is in "${r.where}", hands hold ${carry.holding}`);
      if ((r.where === 'shoulder') !== (carry.shoulder === id))
        this.say('on the shoulder or not', `${id} is in "${r.where}", shoulder ${carry.shoulder}`);
      if ((B.mode === 'held') !== (r.where === 'hand')) this.say('held or not', `${id} is ${B.mode} in "${r.where}"`);
      if ((B.mode === 'ride') !== (r.where === 'shoulder')) this.say('riding or not', `${id} is ${B.mode} in "${r.where}"`);
      this.long(`left in the maze`, r.where === 'maze' && mode !== 'maze' && !act.fading, 0.5, mode);
      this.long('out while days fly by', s.time.speed > 60 && r.where !== 'cage', 2, r.where);
      const o = this.rats.get(id);
      if (o) {
        const d = o.at.distanceTo(B.pos);
        const board = o.where === 'maze' || r.where === 'maze';
        if (d > 0.085 && !dark && !board && !this.cut && !(B.mode === 'ride' && s.settings.reducedMotion))
          this.say('a rat jumps', `${id} ${(d * 100).toFixed(0)} cm from ${o.where} to ${r.where}, ${B.mode}`);
        o.at.copy(B.pos);
        o.where = r.where;
      } else this.rats.set(id, { at: B.pos.clone(), where: r.where });
    }
    for (const k of ['holding', 'shoulder', 'after'] as const)
      if (carry[k] && !s.rats[carry[k]!]) this.long(`${k} nobody`, live, 0.05);
      else this.long(`${k} nobody`, false, 0.05);
    if (c.selected && !s.rats[c.selected]) this.long('chosen nobody', true, 0.05);
    else this.long('chosen nobody', false, 0.05);

    // ── the hands
    const id = carry.holding;
    if (id && s.rats[id]) {
      const B = g.minds.runtimes.get(id)!.body,
        d = B.pos.distanceTo(carry.holds.pos);
      this.long('held somewhere else than in the hands', d > 0.12, 0.2, `${(d * 100).toFixed(0)} cm`);
      // (One that sits on the ground has nobody under it while the hand is drawn out.)
      const alone = !hands.limbs.some(l => l.shown && !l.resting && l.at.distanceTo(B.pos) < 0.24);
      this.long('held by no hand', alone && live, carry.holds.pinned ? 1.2 : 0.6, `${hold} in ${mode}`);
      this.long('held with "none"', hold === 'none', 0.05);
      if (placing.now) this.say('a rat in the hand and a thing to move');
      if (laid) this.say('a rat in the hand and an open hand laid down');
      if (touching.petting && touching.petting === id) this.say('stroking the one in the hands');
    }
    // (To brush out the cage takes a quarter of a minute, and a hand waits longer than that for a rat to get off what it wants to move.)
    this.long('hands busy for ever', hands.busy && live, 34);
    this.long('leaving, but not going', inner.leaving && !hands.busy && !hands.limbs.some(l => l.inside), 0.05);
    // (Whoever changes their mind behind it may close the eyes once more: that is another one.)
    if (act.fading > this.veil) this.long('a veil that never falls', false, 1.4);
    this.veil = act.fading;
    this.long('a veil that never falls', act.fading > 0, 1.4);
    this.long('eyes closed again and again', act.fading > 0, 2.8);
    const free = !hands.busy && !hands.bound && c.tool === 'hand' && !laid && !touching.petting && !placing.now;
    hands.limbs.forEach((l, i) => {
      const shows =
        l.shown &&
        [l.at, l.point(PALM, v)].some(x => {
          const q = g.shows(x);
          return q.z < 1 && q.x > -0.05 && q.x < 1.05 && q.y > -0.05 && q.y < 1.05;
        });
      this.long(`hand ${i} up with nothing to do`, free && shows, 2.5, `${l.pose} in ${mode}`);
      this.long(`hand ${i} farther off than an arm is long`, shows && l.at.distanceTo(cam.position) > 1.8 && !dark, 0.1, `${l.pose} in ${mode}`);
      // (The door is wanted shut from the moment one says so; its leaf waits for a hand that is still on its way out.)
      this.long(`hand ${i} in a shut cage`, l.shown && l.inside && g.world.doorAt < 0.5, 0.1, mode);
      this.long(`hand ${i} in the cage from afar`, l.shown && l.inside && mode !== 'lean', 1.2, mode);
      const { at, elbow, shoulder } = g.arms[i]!,
        deep = l.shown && g.world.doorAt > 1.85 ? Math.max(throughLeaf(at, elbow), throughLeaf(elbow, shoulder)) : -1;
      this.long(`arm ${i} through the open door`, deep > 0, 0.5, `${(deep * 100).toFixed(1)} cm, ${l.pose} in ${mode}`);
      const w = this.arms[i]!,
        V = this.armV[i]!;
      if (l.shown) {
        // (One that hangs down, or holds something up, goes with its body. One that jolts does so in the room and to the eye.)
        v.subVectors(l.at, w).divideScalar(STEP);
        const jolt = Math.min(v.distanceTo(V), rel.subVectors(v, this.eyeV).distanceTo(this.seenV[i]!));
        V.copy(v);
        this.seenV[i]!.copy(rel);
        if ((l.resting || l.carried) && !l.inside) v.copy(rel);
        if (this.up[i]! > 0 && shows && !dark && !this.cut && !s.settings.reducedMotion) {
          if (v.length() > 4.2) this.say(`hand ${i} flies`, `${v.length().toFixed(1)} m/s, ${l.pose} in ${mode}`);
          // (Round the end of the cage a hand may brush against it, and that stops it.)
          else if (
            this.up[i]! > 1 &&
            !stops &&
            jolt > 2 &&
            Math.hypot(l.at.x - CAGE.x1, Math.min(Math.abs(l.at.z - CAGE.z0), Math.abs(l.at.z - CAGE.z1))) > 0.09
          )
            this.say(`hand ${i} jolts`, `${jolt.toFixed(1)} m/s, ${l.pose} in ${mode}`);
        } else if (!this.up[i] && shows && !dark) this.say(`hand ${i} appears in the picture`, `${l.pose} in ${mode}`);
        w.copy(l.at);
        this.up[i]!++;
      } else this.up[i] = 0;
    });
    const props = hands.limbs.map(l => (l.shown ? shownProp(g, l.arm) : null));
    if (props[0] === 'treat' && props[1] === 'treat') this.say('two hands with a treat');
    // (Put away out of the picture, and first drawn out of the cage.)
    const none = !((s.economy.stock.treat ?? 0) >= 1);
    this.long('a treat in the hand and none in the house', props.includes('treat') && none && !hands.busy, 1.7);
    this.long('bent down for nothing', c.bend > 0 && !hands.busy && !laid && !touching.petting && c.tool !== 'treat', 0.3, mode);
    this.long('bent down, but not on foot', c.bend > 0 && mode !== 'walk' && !hands.busy, 0.3, mode);
    if (placing.now && (mode !== 'lean' || (hands.busy && !placing.coming))) this.long('moving a thing from elsewhere', true, 0.05, mode);
    else this.long('moving a thing from elsewhere', false, 0.05);
    this.long('moving a thing that is gone', !!placing.now && !s.items.includes(placing.now), 0.05);
    this.long('at the laptop with a rat in the hands', mode === 'laptop' && !!id, 0.05);
    this.long('at the laptop with hands at work', mode === 'laptop' && hands.busy, 0.3);
    this.long('a lid left open', mode !== 'lean' && s.items.some((i: PlacedItem) => i.lid) && live, 6);
    if ((s.economy.stock.treat ?? 0) < 0) this.say('less than no treats');
    this.long('the page of the laptop open elsewhere', g.laptop && mode !== 'laptop', 0.05, mode);
    this.long('the way to the laptop never ends', mode === 'laptop' && !g.laptop, 4);

    // ── the words
    this.words(s, act, hands, laid, mode);
  }

  private words(s: GameState, act: Act, hands: Hands, laid: Vector3 | null, mode: PlayerMode): void {
    const { g } = this,
      { carry, c, placing } = act,
      open = s.housing.doorOpen,
      texts = g.prompts.map(q => q.text),
      quiet = hands.busy || act.fading > 0 || c.ui().modal || mode === 'laptop' || mode === 'intro',
      lie = (t: string): boolean => {
        const name = /^(?:Pick up|Hold|Take|Set|Put|Let) ([A-Z][a-z]+)/.exec(t)?.[1];
        if (name && !/^Put the/.test(t))
          // (Two may have the same name; one of them is meant.)
          return Object.values(s.rats).every(({ name: n, id: r, where }) => {
            if (n !== name) return true;
            if (/^Pick up|^Hold/.test(t)) return !!carry.holding || where === 'hand' || where === 'shoulder' || (where === 'cage' && !open);
            if (/sit on your shoulder$/.test(t)) return carry.holding !== r || !!carry.shoulder;
            if (/in your hands$/.test(t)) return carry.shoulder !== r || !!carry.holding;
            return / (down|back)/.test(t) && carry.holding !== r;
          });
        switch (t) {
          case 'Open the door':
            return open || mode !== 'lean';
          case 'Close the door':
            return !open || mode !== 'lean';
          case 'Step back':
            return mode !== 'lean';
          case 'Take your hand back':
            return !laid;
          case 'Leave it where it was':
          case 'Turn it':
          case 'Take it out':
            return !placing.now;
          case 'Stand up':
            return mode !== 'sit' && mode !== 'maze' && !act.crouched;
          case 'Leave the treat here':
            return c.tool !== 'treat' || !open;
          case 'Turn the TV on':
            return s.room.tv.on;
          case 'Turn the TV off':
            return !s.room.tv.on;
          case 'Stop the run':
            return !g.minds.mazeRat;
          case 'Lean in to the cage':
            return mode === 'lean';
          case 'Click':
            return c.tool !== 'clicker' && c.tool !== 'treat';
          default:
            return false;
        }
      };
    this.long('a button for what cannot be', !quiet && texts.some(lie), 0.2, texts.find(lie) ?? '');
    this.long('buttons while nothing can be pressed', quiet && !placing.now && texts.length > 0, 0.2, texts.join(' | '));
    this.long('no way back', !quiet && mode !== 'walk' && !placing.now && !texts.some(t => /^(Step back|Stand up)$/.test(t)), 0.3, mode);
    if (new Set(g.prompts.map(q => q.key)).size < g.prompts.length) this.say('two buttons for one key', texts.join(' | '));
  }
}

/** Plays a course (what is not there any more is passed over) and then goes home; gives back what was wrong. */
export async function follow(o: Course, think: ((g: Play) => Deed) | null = null, frames = 0, skip: RegExp | null = null): Promise<Wrong[]> {
  const g = await open(o),
    eyes = new Witness(g, skip),
    look = (): void => eyes.look(),
    take = (d: Deed): void => {
      if (d[0]) g.run(d[0] * STEP, look);
      if (/^(drag|move|down|up|pinch)$/.test(d[1])) eyes.dragged = 30;
      if (/^(size|hide|lose|gain)$/.test(d[1])) eyes.cut = Math.max(eyes.cut, d[1] === 'size' ? 40 : 2);
      doDeed(g, d, o.touch);
    };
  try {
    if (think)
      while (eyes.frame < frames && !eyes.wrong.length) {
        const d = think(g);
        o.deeds.push(d);
        take(d);
      }
    else for (const d of o.deeds) take(d);
    g.run(0.5, look);
    if (!eyes.wrong.length) home(g, eyes, look);
  } catch (e) {
    eyes.wrong.push({ what: 'it throws', at: eyes.frame, more: String((e as Error).stack ?? e).slice(0, 900) });
  }
  return eyes.wrong;
}
/** From wherever one is, by the buttons that are offered, to empty hands on one's own feet. */
export function home(g: Play, eyes: Witness, look: () => void): void {
  const act = actOf(g),
    hands = handsOf(g),
    { c, carry } = act;
  eyes.dragged = 30;
  g.pointer('up', 0.5, 0.5, { touch: false });
  for (const id of [1, 2]) g.pointer('up', 0.5, 0.5, { touch: true, id });
  g.blur();
  g.dialog = false;
  if (g.laptop || c.mode === 'laptop') doDeed(g, [0, 'shut'], false);
  g.commands.setSpeed(1);
  g.player.setTool('hand');
  g.player.select(null);
  g.run(3, look);
  for (let i = 0; i < 14; i++) {
    if (c.mode === 'laptop') doDeed(g, [0, 'shut'], false);
    if (c.mode === 'walk' && !hands.busy && !carry.holding && !act.fading) break;
    if (carry.holding && c.mode === 'walk') g.player.enter('lean');
    else if (!g.press(/^(Set .* down|Put .* back|Take your hand back|Leave it where it was|Stop the run|Step back|Stand up)/)) g.run(1, look);
    g.run(2.5, look);
  }
  if (c.mode !== 'walk' || hands.busy || carry.holding)
    eyes.wrong.push({
      what: 'one does not get home',
      at: eyes.frame,
      more: `${c.mode}, busy ${hands.busy}, holds ${carry.holding}, offered ${g.prompts.map(q => q.text).join(' | ')}`,
    });
  // (Busy hands had no ear for that before.)
  g.player.setTool('hand');
  g.run(3, look);
  if (hands.limbs.some(l => l.shown))
    eyes.wrong.push({ what: 'a hand stays up at the end', at: eyes.frame, more: hands.limbs.map(l => `${l.shown} ${l.pose}`).join() });
}

/** Leaves out whatever is not needed for the same thing to go wrong. */
export async function shorten(o: Course, what: string, skip: RegExp | null = null): Promise<Course> {
  const bad = async (deeds: Deed[]): Promise<boolean> => (await follow({ ...o, deeds }, null, 0, skip)).some(w => w.what === what);
  let best = o.deeds;
  if (!(await bad(best))) return o;
  for (let n = Math.max(1, best.length >> 1); n >= 1; n = n > 1 ? n >> 1 : 0)
    for (let i = 0; i < best.length; ) {
      // (The time a deed waited for is kept, or everything after it would happen earlier.)
      const cut = best.slice(i, i + n),
        rest = [...best.slice(0, i), ...best.slice(i + n)];
      if (i + n < best.length) rest[i] = [rest[i]![0] + cut.reduce((k, d) => k + d[0], 0), ...(rest[i]!.slice(1) as [string])] as Deed;
      if (await bad(rest)) best = rest;
      else i += n;
    }
  return { ...o, deeds: best };
}
