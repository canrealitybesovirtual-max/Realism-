/**
 * Writes down every step of the running game and keeps enough of it to draw any of them later, from anywhere.
 * Runs in the page, loaded by tools/frames.mjs from the same server as the game, so that it shares the game's own modules.
 */
import * as THREE from 'three';
import { Truth } from '../../tests/truth';
import type { RatId, RatRuntime, RatView } from '../../src/core/types';
import type { Game } from '../../src/game/game';
import { Act } from '../../src/player/player';
import { Limb, POINT } from '../../src/player/hand/limb';
import type { Arm } from '../../src/player/hand/model';
import { FINGER_JOINTS } from '../../src/player/hand/poses';
import type { RatBody } from '../../src/rig/model';
import { Around } from '../../src/rig/anim/around';
import { CAGE, cageTop, D } from '../../src/world/kinds';
import type { WorldModel } from '../../src/world/model';
import { BOWL_Y, goalOf } from '../../src/world/look/things';
import { dist3 } from '../../src/world/shapes';
import { cross, Flesh, Hits, touch, type Hit, type Touch } from './flesh';

type P3 = [number, number, number];
type Q4 = [number, number, number, number];
export interface HandNow {
  w: P3;
  q: Q4;
  /** Finger joints as in FINGER_JOINTS, and the five tips. */
  j: number[];
  tips: number[];
  elbow: P3;
  pose: string;
  main: boolean;
  inCage: boolean;
  through: boolean;
  resting: boolean;
  /** Share of its skin that is in the picture. */
  seen: number;
  prop: string | null;
  propAt: P3 | null;
  /** How far thumb and the nearest other finger are from what is held. */
  pinch: [number, number] | null;
  hits: Hit[];
  /** Rats near it. */
  on: Record<RatId, Touch>;
}
export interface RatNow {
  where: string;
  act: string;
  mode: string;
  carries: string | null;
  carriesAt: P3 | null;
  p: P3;
  q: Q4;
  /** What its mind says, where the body is drawn: apart, metres. */
  off: number;
  j: number[];
  paws: boolean[];
  /** Sole of each paw over what is under it, and the lowest point of all its skin. */
  soles: (number | null)[];
  low: number | null;
  speed: number;
  seen: boolean;
  hits: Hit[];
}
export interface FrameNow {
  n: number;
  t: number;
  mode: string;
  busy: boolean;
  bound: boolean;
  signs: boolean;
  offUp: boolean;
  tool: string;
  hold: string;
  holding: RatId | null;
  shoulder: RatId | null;
  after: RatId | null;
  petting: RatId | null;
  laid: P3 | null;
  offering: boolean;
  placing: string | null;
  arrived: number;
  dark: boolean;
  modal: boolean;
  cam: number[];
  focus: number | null;
  hands: [HandNow | null, HandNow | null];
  rats: Record<RatId, RatNow>;
  door: number;
  doorOpen: boolean;
  /** Per item: roof, wheel, hammock load, lever, ball. */
  move: Record<string, number[]>;
  ghost: number[] | null;
  /** The treat in the bowl of the maze. */ prize: P3 | null;
  stock: number;
  items?: [string, string, string, number, number, number, number, number][];
  prompts?: string[];
  ev?: [string, ...unknown[]][];
}

/** Private parts of the game that are looked at here. */
interface Inner {
  hands: { limbs: [Limb, Limb] | null; busy: boolean; bound: boolean; signing: unknown; offUp: number };
}
interface LimbIn {
  through: boolean;
}
interface WorldIn {
  m: WorldModel;
  view: { doorAngle: number };
}
interface ViewIn extends RatView {
  body: RatBody;
  all: { begin(v: unknown, c: THREE.Camera): void };
  detail(ppm: number, dt: number): void;
  ppm: number;
}

/** The meshes a rat's body is drawn with, from the finest to the coarsest. */
const meshes = (b: RatBody): { levels: { body: THREE.BufferGeometry }[]; morphs: Record<string, number> } =>
  (b as unknown as { assets: ReturnType<typeof meshes> }).assets;

const round = (x: number, k = 1e5): number => Math.round(x * k) / k,
  p3 = (v: THREE.Vector3): P3 => [round(v.x), round(v.y), round(v.z)],
  q4 = (q: THREE.Quaternion): Q4 => [round(q.x), round(q.y), round(q.z), round(q.w)];
const v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0),
  Z = new THREE.Vector3(0, 0, 1);
interface HandFlesh {
  skin: Flesh;
  sleeve: Flesh;
  /** Corners at the very ends of the fingers. */ tips: number[];
  skins: THREE.SkinnedMesh[];
  wrist: THREE.Object3D;
}
const TIP_OF = ['index_3', 'middle_3', 'ring_3', 'pinky_3', 'thumb_3'];
/** Loose or hollow, or known better by tests/truth.ts than by the box round them. */
const SHAPED = new Set(['nestBox', 'digBox', 'tunnel', 'wheel', 'hammock', 'shelf', 'treat', 'nesting', 'ball']);

/** What an object looked like in one step. */
interface Kept {
  list: THREE.Object3D[];
  parents: (THREE.Object3D | null)[];
  m: Float32Array;
  vis: Uint8Array;
  geo: (THREE.BufferGeometry | null)[];
  /** Food in the bowl, treats lying about, a sagging hammock. */
  runs: Map<THREE.BufferGeometry, number>;
  many: Map<THREE.InstancedMesh, [number, Float32Array]>;
  forms: Map<THREE.Mesh, number[]>;
  cam: { p: THREE.Vector3; q: THREE.Quaternion; fov: number };
}

export class Recorder {
  readonly frames: FrameNow[] = [];
  private readonly kept: Kept[] = [];
  private act!: Act;
  private readonly hands = new Map<Limb, HandFlesh>();
  private readonly rats = new Map<RatId, Flesh>();
  private readonly truth: Truth;
  private readonly around: Around;
  private readonly m: WorldModel;
  private ev: [string, ...unknown[]][] = [];
  private said = '';
  private things = '';
  private focus: number | null = null;
  now: readonly { key: string; text: string; act: () => void }[] = [];
  on = true;
  private readonly arms = new Set<THREE.Object3D>();

  constructor(private readonly g: Game) {
    this.m = (g.world as unknown as WorldIn).m;
    this.truth = new Truth(this.m, g.state, (x, z) => g.world.floorAt('bed', x, z));
    this.around = new Around(g.state, g.world);
    const me = this,
      update = Act.prototype.update;
    Act.prototype.update = function (dt, s) {
      me.act = this;
      update.call(this, dt, s);
    };
    const { ui, bus } = g,
      say = ui.toast.bind(ui),
      hush = ui.hush.bind(ui),
      offer = ui.prompts.bind(ui);
    ui.toast = (t, k) => (this.ev.push(['toast', t]), say(t, k));
    ui.hush = t => (this.ev.push(['hush', t]), hush(t));
    ui.prompts = l => ((this.now = l), offer(l));
    const focus = g.stage.setFocus.bind(g.stage);
    g.stage.setFocus = (metres, lit) => ((this.focus = metres), focus(metres, lit));
    bus.on('sound', e => this.ev.push(['sound', e.id, e.pos && e.pos.map(x => round(x)), round(e.gain, 100), e.surface ?? null]));
    bus.on('alert', e => this.ev.push(['alert', e.text]));
    bus.on('reach', e => this.ev.push(['reach', e.id, e.what]));
    bus.on('skill', e => this.ev.push(['skill', e.id, e.trick, e.success]));
    bus.on('disturb', e => this.ev.push(['disturb', e.itemId, e.open]));
  }
  note(kind: string, ...x: unknown[]): void {
    this.ev.push([kind, ...x]);
  }
  get busy(): boolean {
    return (this.act as unknown as Inner).hands.busy;
  }
  /** Where something is now: a rat, an item (by id or kind), a hand, 'door' (its free edge), or a place as three numbers. */
  place(what: string | P3): P3 {
    if (what === 'door') {
      const { hingeX, hingeZ, z0, z1 } = CAGE.door,
        a = (this.g.world as unknown as WorldIn).view.doorAngle;
      return [hingeX + Math.sin(a) * (z1 - z0) * 0.8, 0.99, hingeZ - Math.cos(a) * (z1 - z0) * 0.8];
    }
    if (typeof what === 'string' && this.g.views.has(what)) return p3(this.g.views.get(what)!.backPos(v));
    return p3(this.target(this.frames.length - 1, what, new THREE.Vector3()));
  }
  /** The same as a place in the picture, 0..1 from the left and from the top. */
  shows(what: string | P3): [number, number] {
    this.g.stage.camera.updateMatrixWorld();
    const n = v.fromArray(this.place(what)).project(this.g.stage.camera);
    return [(n.x + 1) / 2, (1 - n.y) / 2];
  }

  // ─────────────────────────────── one step
  step(): void {
    if (!this.on || !this.act) return;
    const { g, act, m } = this,
      { c, carry, touching, placing } = act,
      { state, stage } = g,
      hands = (act as unknown as Inner).hands,
      cam = stage.camera,
      held = touching as unknown as { laid: THREE.Vector3 | null };
    cam.updateMatrixWorld();
    for (const id of [...this.rats.keys()]) if (!g.views.has(id)) this.rats.delete(id);
    for (const [id, view] of g.views) {
      if (!this.rats.has(id)) {
        const b = (view as ViewIn).body,
          assets = meshes(b);
        this.rats.set(id, new Flesh(b.skin, { weights: b.weights, names: assets.morphs }, assets.levels[2]!.body));
      }
      this.rats.get(id)!.pose();
    }
    const f: FrameNow = {
      n: this.frames.length,
      t: round(this.frames.length / 60, 1e4),
      mode: c.mode,
      busy: hands.busy,
      bound: hands.bound,
      signs: !!hands.signing,
      offUp: hands.offUp > 0,
      tool: c.tool,
      hold: (carry as unknown as { hold: string }).hold,
      holding: carry.holding,
      shoulder: carry.shoulder,
      after: carry.after,
      petting: touching.petting,
      laid: held.laid && p3(held.laid),
      offering: touching.offering,
      placing: placing.now?.id ?? null,
      arrived: round(c.rig.arrived, 1e3),
      // (The veil takes 0.42 s to close; at 0.7 it begins to open again.)
      dark: act.fading > 0.6 && act.fading < 0.86,
      modal: g.ui.modal,
      cam: [...p3(cam.position), ...q4(cam.quaternion), round(cam.fov, 1e3)],
      focus: this.focus,
      hands: [null, null],
      rats: {},
      door: round((g.world as unknown as WorldIn).view.doorAngle, 1e4),
      doorOpen: state.housing.doorOpen,
      move: {},
      ghost: null,
      prize: null,
      stock: state.economy.stock.treat ?? 0,
    };
    hands.limbs?.forEach((l, i) => (f.hands[i as 0 | 1] = l.shown ? this.hand(l, l === c.main) : null));
    for (const [id, rt] of g.minds.runtimes) if (g.views.has(id)) f.rats[id] = this.rat(rt, g.views.get(id)! as ViewIn);
    for (const [id, k] of m.motion) f.move[id] = [k.lid, k.angle, k.load, k.press, k.up, ...(k.turn ?? [])].map(x => round(x, 1e4));
    const ghost = stage.scene.getObjectByName('ghost');
    if (ghost?.visible) f.ghost = [...p3(ghost.position), round(ghost.rotation.y)];
    if (m.prize) {
      const { x, z } = goalOf(m.placed);
      f.prize = [round(x), round(BOWL_Y), round(z)];
    }
    // (What a hand has taken is where the hand has it, not where the save still has it.)
    const items = state.items.map(i => {
        const { x, y, z, yaw } = m.held?.item === i ? m.held : i;
        return [i.id, i.kind, i.zone, round(x), round(y), round(z), round(yaw), round(i.amount, 100)] as const;
      }),
      key = JSON.stringify(items);
    if (key !== this.things) {
      this.things = key;
      f.items = items.map(i => [...i]);
    }
    const said = this.now.map(q => `${q.key}: ${q.text}`),
      text = said.join('|');
    if (text !== this.said) {
      this.said = text;
      f.prompts = said;
    }
    if (this.ev.length) f.ev = this.ev;
    this.ev = [];
    this.frames.push(f);
    this.kept.push(this.keep());
  }

  /** In the picture that the player sees now? */
  private seen(x: number, y: number, z: number): boolean {
    const n = v.set(x, y, z).project(this.g.stage.camera);
    return n.z < 1 && Math.abs(n.x) < 1 && Math.abs(n.y) < 1;
  }

  private found(hits: Hits): Hit[] {
    return hits.list().map(h => ({ ...h, deep: round(h.deep), at: h.at.map(x => round(x)) as P3, seen: this.seen(...h.at) }));
  }

  // ─────────────────────────────── a hand
  private flesh(l: Limb): HandFlesh {
    let f = this.hands.get(l);
    if (f) return f;
    const get = (n: string): THREE.SkinnedMesh => l.arm.root.getObjectByName(n) as THREE.SkinnedMesh,
      skins = [get('skin'), get('sleeve')],
      skin = new Flesh(skins[0]!),
      far = TIP_OF.map(n => {
        // The corner of its last bone that lies farthest from where that bone begins, laid flat.
        const b = skin.names.indexOf(n);
        let best = 0,
          d = -1;
        skin.pose();
        skin.joints(b, w);
        for (let i = 0; i < skin.count; i++) {
          if (skin.bone[i] !== b) continue;
          const e = Math.hypot(skin.at[i * 3]! - w.x, skin.at[i * 3 + 1]! - w.y, skin.at[i * 3 + 2]! - w.z);
          if (e > d) [d, best] = [e, i];
        }
        return best;
      });
    this.hands.set(l, (f = { skin, sleeve: new Flesh(skins[1]!), tips: far, skins, wrist: l.arm.root.getObjectByName('hand')! }));
    return f;
  }
  private hand(l: Limb, main: boolean): HandNow {
    const { skin, sleeve, tips, wrist } = (l.arm.root.updateMatrixWorld(true), this.flesh(l)),
      hits = new Hits();
    skin.pose();
    sleeve.pose();
    const j: number[] = [];
    for (const n of FINGER_JOINTS) j.push(...p3(skin.joints(skin.names.indexOf(n), v)));
    let inside = 0,
      all = 0;
    for (let i = 0; i < skin.count; i += 40, all++) if (this.seen(skin.at[i * 3]!, skin.at[i * 3 + 1]!, skin.at[i * 3 + 2]!)) inside++;
    for (const f of [skin, sleeve]) {
      this.bars(f, hits, true);
      this.solid(f, f === skin ? 2 : 6, hits);
    }
    const on: Record<RatId, Touch> = {};
    for (const [id, r] of this.rats) {
      const t = touch(skin, r, this.g.minds.runtimes.get(id)!.body.pos.y + 0.03 * this.g.views.get(id)!.root.scale.x);
      if (t) on[id] = { ...t, gap: round(t.gap), deep: round(t.deep) };
    }
    const prop = this.prop(l.arm),
      at = prop?.o.getWorldPosition(new THREE.Vector3()) ?? null,
      elbow = p3(sleeve.joints(sleeve.names.indexOf('forearm'), v));
    // Where the hand is drawn, not where it is meant to be.
    wrist.matrixWorld.decompose(v, q, w);
    return {
      w: p3(v),
      q: q4(q),
      j,
      tips: tips.flatMap(i => [0, 1, 2].map(k => round(skin.at[i * 3 + k]!))),
      elbow,
      pose: l.pose,
      main,
      inCage: l.inCage,
      through: (l as unknown as LimbIn).through,
      resting: l.resting,
      seen: round(inside / all, 100),
      prop: prop?.id ?? null,
      propAt: at && p3(at),
      pinch: prop?.id === 'treat' ? this.pinch(skin, prop.o) : null,
      hits: this.found(hits),
      on,
    };
  }
  private prop(arm: Arm): { id: string; o: THREE.Object3D } | null {
    for (const [i, o] of arm.palm.children.entries()) if (o.visible) return { id: ['treat', 'clicker', 'brush'][i]!, o };
    return null;
  }
  /** From the skin of the thumb, and of the nearest finger, to the surface of what they hold. */
  private pinch(f: Flesh, o: THREE.Object3D): [number, number] {
    const m = o.children[0] as THREE.Mesh,
      P = m.geometry.attributes.position!,
      best: [number, number] = [9, 9];
    m.updateWorldMatrix(true, false);
    w.setFromMatrixPosition(m.matrixWorld);
    const near: [number, 0 | 1][] = [];
    for (let i = 0; i < f.count; i++) {
      const n = f.names[f.bone[i]!]!,
        s = n.startsWith('thumb') ? 0 : /^(index|middle|ring)_[23]/.test(n) ? 1 : -1;
      if (s !== -1 && Math.hypot(f.at[i * 3]! - w.x, f.at[i * 3 + 1]! - w.y, f.at[i * 3 + 2]! - w.z) < 0.03) near.push([i * 3, s]);
    }
    for (let k = 0; k < P.count; k += 2) {
      v.fromBufferAttribute(P, k).applyMatrix4(m.matrixWorld);
      for (const [i, s] of near) best[s] = Math.min(best[s], Math.hypot(f.at[i]! - v.x, f.at[i + 1]! - v.y, f.at[i + 2]! - v.z));
    }
    return [round(best[0]), round(best[1])];
  }

  // ─────────────────────────────── what is solid
  /** The wire walls and the door leaf. */
  private bars(f: Flesh, hits: Hits, leaf: boolean): void {
    const h = this.g.state.housing,
      top = cageTop(h),
      dr = CAGE.door,
      angle = (this.g.world as unknown as WorldIn).view.doorAngle,
      /** How far that is from the nearest edge of a rectangle, inside it. */
      within = (u: number, v: number, u0: number, u1: number, v0: number, v1: number): number => Math.min(u - u0, u1 - u, v - v0, v1 - v),
      front = (z: number, y: number): number => Math.min(within(z, y, CAGE.z0, CAGE.z1, CAGE.y, top), -within(z, y, dr.z0, dr.z1, dr.y0, dr.y1)),
      side = (x: number, y: number): number => within(x, y, CAGE.x0, CAGE.x1, CAGE.y, top);
    const at = (x: number, y: number, z: number): THREE.Vector3 => w.set(x, y, z);
    cross(f, at(CAGE.x1, 0, 0), Z, Y, X, front, 'wire', hits);
    cross(f, at(CAGE.x0, 0, 0), Z, Y, X, (z, y) => within(z, y, CAGE.z0, CAGE.z1, CAGE.y, top), 'wire', hits);
    cross(f, at(0, 0, CAGE.z0), X, Y, Z, side, 'wire', hits);
    cross(f, at(0, 0, CAGE.z1), X, Y, Z, side, 'wire', hits);
    cross(f, at(0, top, 0), X, Z, Y, (x, z) => within(x, z, CAGE.x0, CAGE.x1, CAGE.z0, CAGE.z1), 'wire roof', hits);
    if (!leaf) return;
    const along = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
    cross(
      f,
      at(dr.hingeX, 0, dr.hingeZ),
      along,
      Y,
      new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)),
      (u, y) => within(u, y, 0.004, dr.z1 - dr.z0, dr.y0, dr.y1),
      'door leaf',
      hits,
    );
  }
  /** Things in the cage, the table, the bed, the floor and the furniture. */
  private solid(f: Flesh, every: number, hits: Hits): void {
    const { m, truth, act } = this,
      { stage, world, state } = this.g,
      T = CAGE.table,
      B = new THREE.Vector3(),
      V = new THREE.Vector3(),
      base = f.names.map((_, i) => f.joints(i, new THREE.Vector3())),
      cage = f.lo.x < CAGE.x1 && f.hi.x > CAGE.x0 && f.lo.z < CAGE.z1 && f.hi.z > CAGE.z0 && f.lo.y < cageTop(state.housing),
      open = new Set(state.items.filter(i => i.lid || world.lidOf(i.id) > 0).map(i => i.id)),
      kind = new Map(state.items.map(i => [i.id, i])),
      boxes = act.c.space.boxes.filter(b => !b.id || !SHAPED.has(kind.get(b.id)?.kind ?? ''));
    const point = (truth as unknown as { point(b: THREE.Vector3, v: THREE.Vector3, z: string, p: string, n: string, pre: string, f: unknown): void })
        .point,
      walls = stage.map.boxes.filter(b => b.solid && !/bed|floor|rug/i.test(b.name));
    for (let i = 0; i < f.count; i += every) {
      V.fromArray(f.at, i * 3);
      const n = f.names[f.bone[i]!]!;
      if (cage && V.x < CAGE.x1 && V.x > CAGE.x0 && V.z > CAGE.z0 && V.z < CAGE.z1 && V.y < cageTop(state.housing) && V.y > CAGE.y - 0.01) {
        B.copy(base[f.bone[i]!]!);
        point.call(truth, B, V, 'cage', 'body', n, '', (what: string, _p: string, deep: number) => {
          if (what === 'wire' || (what === 'nest roof' && open.size)) return;
          hits.add(what, deep, n, V.x, V.y, V.z);
        });
        for (const b of boxes) {
          const d = -dist3(b, V.x, V.y, V.z);
          if (d <= 0) continue;
          const it = b.id ? kind.get(b.id) : null;
          if (it?.kind === 'foodBowl') {
            // Round, and hollow above the food.
            const r = Math.hypot(V.x - it.x, V.z - it.z),
              up = V.y - it.y;
            if (r > D.bowl.r || (r < D.bowl.inner && up > D.bowl.h - D.bowl.depth)) continue;
          }
          hits.add(it?.kind ?? 'perch or cup', d, n, V.x, V.y, V.z);
        }
        continue;
      }
      if (V.x > T.x0 && V.x < T.x1 && V.z > T.z0 && V.z < T.z1 && V.y < CAGE.y && V.y > CAGE.y - 0.03)
        hits.add('table', Math.min(CAGE.y - V.y, T.x1 - V.x), n, V.x, V.y, V.z);
      const bed = world.floorAt('bed', V.x, V.z);
      if (bed === bed && V.y < bed && V.y > bed - 0.12) hits.add('bed', bed - V.y, n, V.x, V.y, V.z);
      if (V.y < stage.map.floorY) hits.add('floor', stage.map.floorY - V.y, n, V.x, V.y, V.z);
      for (const b of walls) {
        const d = Math.min(V.x - b.min[0], b.max[0] - V.x, V.y - b.min[1], b.max[1] - V.y, V.z - b.min[2], b.max[2] - V.z);
        if (d > 0) hits.add(b.name, d, n, V.x, V.y, V.z);
      }
      for (const o of m.placed) {
        if (o.item.zone === 'cage') continue;
        for (const b of o.boxes) hits.add(o.kind, -dist3(b, V.x, V.y, V.z), n, V.x, V.y, V.z);
      }
    }
  }

  // ─────────────────────────────── a rat
  private rat(rt: RatRuntime, view: ViewIn): RatNow {
    const f = this.rats.get(rt.rat.id)!,
      { body, act } = rt,
      where = rt.rat.where,
      hits = new Hits(),
      j: number[] = [];
    for (let i = 0; i < f.names.length; i++) j.push(...p3(f.joints(i, v)));
    const mine = body.mode === 'held' || body.mode === 'ride',
      soles: (number | null)[] = [null, null, null, null];
    let low: number | null = null;
    this.around.enter(rt);
    const under = (i: number): number => {
      v.fromArray(f.at, i * 3);
      // (Perches and ropes are not among what that knows as ground.)
      const bar = Math.min(...this.act.c.space.boxes.map(b => dist3(b, v.x, v.y, v.z)));
      v.y += 0.012;
      const gap = f.at[i * 3 + 1]! - this.around.height(v);
      return Math.abs(bar) < Math.abs(gap) ? bar : gap;
    };
    if (body.mode === 'ground' && body.up.y > 0.9) {
      const lowest: number[] = [-1, -1, -1, -1];
      let all = -1;
      for (let i = 0; i < f.count; i++) {
        const n = f.names[f.bone[i]!]!,
          y = f.at[i * 3 + 1]!,
          k = /^(hand|fingers)_l/.test(n) ? 0 : /^(hand|fingers)_r/.test(n) ? 1 : /^(foot|toes)_l/.test(n) ? 2 : /^(foot|toes)_r/.test(n) ? 3 : -1;
        if (k >= 0 && (lowest[k]! < 0 || y < f.at[lowest[k]! * 3 + 1]!)) lowest[k] = i;
        if (!/^(tail|whisk)/.test(n) && (all < 0 || y < f.at[all * 3 + 1]!)) all = i;
      }
      for (let k = 0; k < 4; k++) soles[k] = round(under(lowest[k]!));
      // (On an edge some of it hangs over: it floats only when no part of it touches.)
      low = Math.min(round(under(all)), ...(soles as number[]));
    }
    if (mine) this.bars(f, hits, true);
    else if (where !== 'maze')
      for (let i = 0; i < f.count; i += 3) {
        const n = f.names[f.bone[i]!]!;
        if (/^whisk/.test(n)) continue;
        f.joints(f.bone[i]!, w);
        v.fromArray(f.at, i * 3);
        (this.truth as unknown as { point(...a: unknown[]): void }).point(w, v, where, 'body', n, '', (what: string, _p: string, deep: number) =>
          hits.add(what, deep, n, v.x, v.y, v.z),
        );
      }
    const held = view.root.getObjectByName('held');
    return {
      where,
      act: act.id,
      mode: body.mode,
      carries: act.holding,
      carriesAt: held?.visible ? p3(held.getWorldPosition(v)) : null,
      p: p3(view.root.position),
      q: q4(view.root.quaternion),
      off: round(view.root.position.distanceTo(body.pos)),
      j,
      paws: [...view.paws],
      soles,
      low,
      speed: round(body.speed, 1e3),
      seen: this.seen(body.pos.x, body.pos.y + 0.03, body.pos.z),
      hits: this.found(hits),
    };
  }

  // ─────────────────────────────── drawing a step again
  private roots(): THREE.Object3D[] {
    const { scene } = this.g.stage;
    if (!this.arms.size) for (const o of scene.children) if (/arm$|^ghost$/.test(o.name)) this.arms.add(o);
    return [...this.arms, this.g.world.root, ...[...this.g.views.values()].map(x => x.root)];
  }
  private keep(): Kept {
    const last = this.kept.at(-1),
      list: THREE.Object3D[] = [];
    for (const r of this.roots()) r.traverse(o => list.push(o));
    const m = new Float32Array(list.length * 16),
      vis = new Uint8Array(list.length),
      runs = new Map<THREE.BufferGeometry, number>(),
      many = new Map<THREE.InstancedMesh, [number, Float32Array]>(),
      forms = new Map<THREE.Mesh, number[]>(),
      cam = this.g.stage.camera;
    const geo = list.map((o, i) => {
      const { geometry: G, morphTargetInfluences: F } = o as THREE.Mesh;
      if (o.matrixAutoUpdate) o.updateMatrix();
      o.matrix.toArray(m, i * 16);
      vis[i] = o.visible ? 1 : 0;
      if (F) forms.set(o as THREE.Mesh, [...F]);
      if ((o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).instanceMatrix.count <= 64) {
        const t = o as THREE.InstancedMesh;
        many.set(t, [t.count, (t.instanceMatrix.array as Float32Array).slice(0, t.count * 16)]);
      } else if (G && G.drawRange.count < Infinity && !(o as THREE.SkinnedMesh).isSkinnedMesh) runs.set(G, G.drawRange.count);
      return G ?? null;
    });
    const same = last?.list.length === list.length && last.list.every((o, i) => o === list[i]);
    return {
      list: same ? last.list : list,
      parents: same ? last.parents : list.map(o => o.parent),
      m,
      vis,
      geo: same && last.geo.every((x, i) => x === geo[i]) ? last.geo : geo,
      runs,
      many,
      forms,
      cam: { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov },
    };
  }
  private lay(k: Kept): void {
    const here = new Set(k.list);
    for (const r of this.roots()) r.traverse(o => !here.has(o) && (o.visible = false));
    k.list.forEach((o, i) => {
      const up = k.parents[i];
      if (up && o.parent !== up) up.add(o);
      o.matrix.fromArray(k.m, i * 16);
      if (o.matrixAutoUpdate) o.matrix.decompose(o.position, o.quaternion, o.scale);
      o.matrixWorldNeedsUpdate = true;
      o.visible = !!k.vis[i];
      if (k.geo[i] && (o as THREE.Mesh).geometry !== k.geo[i]) (o as THREE.Mesh).geometry = k.geo[i]!;
    });
    for (const [G, n] of k.runs) G.setDrawRange(G.drawRange.start, n);
    for (const [t, [n, a]] of k.many) {
      t.count = n;
      (t.instanceMatrix.array as Float32Array).set(a);
      t.instanceMatrix.needsUpdate = true;
    }
    for (const [o, x] of k.forms) x.forEach((y, i) => (o.morphTargetInfluences![i] = y));
    for (const x of this.g.views.values()) {
      const { body } = x as ViewIn,
        level = meshes(body).levels.findIndex(l => l.body === body.skin.geometry);
      // (The body has to know which of its meshes this is: it picks the run of triangles to draw by that.)
      body.setLevel(Math.max(0, level));
      body.place();
    }
    for (const a of this.arms) a.updateMatrixWorld(true);
    this.g.world.root.updateMatrixWorld(true);
  }

  /** What a free camera looks at in a step: a hand, a rat, a thing, a place. */
  private target(n: number, what: string | P3, out: THREE.Vector3): THREE.Vector3 {
    if (typeof what !== 'string') return out.fromArray(what);
    const palm = (h: HandNow, i: number): THREE.Vector3 => {
      out.copy(POINT.palm).x *= i ? -1 : 1;
      return out.applyQuaternion(q.fromArray(h.q)).add(v.fromArray(h.w));
    };
    for (let k = n; k >= 0; k--) {
      const f = this.frames[k]!;
      if (/^(hand|right|left|off)$/.test(what)) {
        const i = what === 'right' ? 0 : what === 'left' ? 1 : f.hands.findIndex(h => h && h.main === (what === 'hand'));
        if (f.hands[i]) return palm(f.hands[i]!, i);
        continue;
      }
      const rat = f.rats[what === 'rat' ? (f.holding ?? f.shoulder ?? f.after ?? Object.keys(f.rats)[0]!) : what];
      if (rat) return out.fromArray(rat.p).setY(rat.p[1] + 0.03);
      const it = f.items?.find(i => i[0] === what || i[1] === what);
      if (it) return out.set(it[3], it[4] + 0.03, it[5]);
    }
    throw new Error(`strip: nothing called ${what} up to frame ${n}`);
  }

  /** Draws steps again, one after the other, and gives back pictures. The game goes on afterwards where it was. */
  draw(
    list: number[],
    o: { view?: string | P3; az?: number; el?: number; dist?: number; fov?: number; wire?: boolean; w: number; h: number; still?: boolean },
  ): string[] {
    const { g } = this,
      { stage } = g,
      cam = stage.camera,
      now = this.keep(),
      size = new THREE.Vector2(),
      eyes = !o.view || o.view === 'eyes',
      wire = g.world.materials.wire,
      out: string[] = [],
      at = new THREE.Vector3(),
      first = new THREE.Vector3();
    stage.renderer.getSize(size);
    const dpr = stage.renderer.getPixelRatio(),
      look = (n: number): void => {
        const k = this.kept[n]!;
        this.lay(k);
        if (eyes) {
          cam.position.copy(k.cam.p);
          cam.quaternion.copy(k.cam.q);
          cam.fov = k.cam.fov;
        } else {
          this.target(n, o.view!, at);
          if (o.still) at.copy(out.length ? first : first.copy(at));
          const az = ((o.az ?? 20) * Math.PI) / 180,
            el = ((o.el ?? 20) * Math.PI) / 180,
            d = o.dist ?? 0.35;
          cam.position.set(at.x + Math.cos(az) * Math.cos(el) * d, at.y + Math.sin(el) * d, at.z + Math.sin(az) * Math.cos(el) * d);
          cam.fov = o.fov ?? 35;
          cam.lookAt(at);
        }
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld(true);
        stage.setFocus(eyes ? this.frames[n]!.focus : null);
        for (const x of g.views.values()) {
          const r = x as ViewIn;
          r.body.eye = cam;
          r.all.begin(r, cam);
        }
        for (const x of g.views.values()) (x as ViewIn).detail((x as ViewIn).ppm, 1);
      };
    stage.resize(o.w, o.h, 1);
    if (o.wire === false) wire.visible = false;
    try {
      look(list[0]!);
      for (let i = 0; i < 24; i++) stage.update(0.15, g.state);
      for (const n of list) {
        look(n);
        stage.update(1 / 60, g.state);
        stage.render();
        out.push(stage.renderer.domElement.toDataURL('image/jpeg', 0.92));
      }
    } finally {
      wire.visible = true;
      stage.resize(size.x, size.y, dpr);
      this.lay(now);
      cam.position.copy(now.cam.p);
      cam.quaternion.copy(now.cam.q);
      cam.fov = now.cam.fov;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
    }
    return out;
  }
}
