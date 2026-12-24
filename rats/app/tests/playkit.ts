/** The whole player with the real world, minds and rules, in a page that is not there: what one presses goes in, where eyes and hands are comes out. */
import {
  BoxGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  type Raycaster,
} from 'three';
import { vi } from 'vitest';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import type { AlertKind, Bus, GameState, Minds, Prompt, RatId, RatView, SoundEvent, Stage, World } from '../src/core/types';
import { createMinds } from '../src/mind/minds';
import type { Arm } from '../src/player/hand/model';
import { createPlayer, type FullPlayer, type PlayerOptions } from '../src/player/player';
import { PARTS, partsOf } from '../src/player/sight';
import { touchGeometry } from '../src/render/floorLamp';
import lampShape from '../src/render/floorLamp.json';
import { advance } from '../src/sim/care';
import { createCommands } from '../src/sim/commands';
import { morphOf } from '../src/sim/lifecycle';
import { createWorld, type WorldExtras } from '../src/world/world';
import { map } from './worldkit';

export const STEP = 1 / 60;
/** What a hand looks like to the tests: a wrist, an elbow and a shoulder. */
export interface Bones extends Arm {
  at: Vector3;
  turn: Quaternion;
  elbow: Vector3;
  shoulder: Vector3;
}
vi.mock('../src/player/hand/model', async real => ({
  ...(await real<object>()),
  loadHand: async () => ({
    arm: (side: number) => {
      const a = {
        side,
        root: new Group(),
        palm: new Group(),
        at: new Vector3(),
        turn: new Quaternion(),
        elbow: new Vector3(),
        shoulder: new Vector3(),
        bend: () => undefined,
      };
      a.root.visible = false;
      a.root.userData.bones = a;
      return Object.assign(a, {
        place(w: Vector3, t: Quaternion, e: Vector3, s: Vector3) {
          a.at.copy(w);
          a.turn.copy(t);
          a.elbow.copy(e);
          a.shoulder.copy(s);
        },
      });
    },
    dispose: () => undefined,
  }),
}));

/** Views of rats that can be asked where head, back and mouth are, and hit by a ray like three balls. */
export function ghosts(minds: Minds): Map<RatId, RatView> {
  const out = new Map<RatId, RatView>();
  for (const id of minds.runtimes.keys()) {
    const parts = PARTS.map(() => new Vector3()),
      root = new Object3D(),
      where = (i: number) => (o: Vector3) => {
        const rt = minds.runtimes.get(id)!;
        partsOf(rt, undefined, parts);
        root.position.copy(rt.body.pos);
        return o.copy(parts[i]!);
      },
      v = new Vector3(),
      view = {
        id,
        root,
        headPos: where(0),
        mouthPos: where(1),
        backPos: where(3),
        paws: [true, true, true, true],
        touch: () => undefined,
        raycast(ray: Raycaster) {
          where(0)(v);
          let best: number | null = null;
          for (const i of [0, 3, 4]) {
            const { origin, direction } = ray.ray,
              along = v.copy(parts[i]!).sub(origin).dot(direction),
              r = i ? 0.026 : 0.016,
              q = v.lengthSq() - along * along;
            if (along > 0 && q < r * r) best = Math.min(best ?? 9, along - Math.sqrt(r * r - q));
          }
          return best;
        },
      };
    out.set(id, view as unknown as RatView);
  }
  return out;
}

export interface Play {
  s: GameState;
  bus: Bus;
  world: World & WorldExtras;
  minds: Minds;
  views: Map<RatId, RatView>;
  player: FullPlayer;
  camera: PerspectiveCamera;
  arms: Bones[];
  /** What is offered now, what was said, what was heard, and the focus. */
  prompts: readonly Prompt[];
  said: string[];
  /** Of that, what was taken back since. */ hushed: string[];
  heard: SoundEvent[];
  focus: number | null;
  run(seconds: number, each?: (t: number) => void): void;
  key(code: string, up?: boolean): void;
  /** Runs the button that says so; false when there is none. */
  press(text: string | RegExp): boolean;
  /** Pointer in the picture, 0..1 from the left and from the top. */
  pointer(what: 'down' | 'move' | 'up', x: number, y: number, o?: { touch?: boolean; id?: number; dx?: number; dy?: number }): void;
  wheel(steps: number): void;
  /** Where a point is in the picture, 0..1 from the left and from the top; z > 1 behind. */
  shows(p: Vector3): Vector3;
  resize(w: number, h: number): void;
  /** Shuts the laptop, as its own cross does. */
  shut(): void;
  /** What the open card covers, in pixels; null when none is open. */
  card: { left: number; top: number; right: number; bottom: number } | null;
  /** Where the buttons for what can be done stand, in pixels. */
  keys: Play['card'][];
}
class Page extends EventTarget {
  hidden = false;
  activeElement = null;
  pointerLockElement = null;
  exitPointerLock = (): void => undefined;
  card: Play['card'] = null;
  querySelector = (q: string): unknown =>
    q === '.ratpanel' && this.card ? { getBoundingClientRect: () => ({ ...this.card!, width: this.card!.right - this.card!.left }) } : null;
  keys: Play['card'][] = [];
  querySelectorAll = (q: string): unknown[] => (q === '.prompts button' ? this.keys.map(k => ({ getBoundingClientRect: () => k })) : []);
  createElement = (): unknown => ({ style: {}, setAttribute: () => undefined, remove: () => undefined });
}

const standing = (m: Mesh, at: number[]): Mesh => (m.position.fromArray(at), m.updateMatrixWorld(), m);
export async function play(o: { seed?: number; change?: (s: GameState) => void; w?: number; h?: number } = {}): Promise<Play> {
  const seed = o.seed ?? 1,
    s = newGame(seed),
    bus = makeBus();
  o.change?.(s);
  // (Without a page the world makes do with blank textures.)
  delete (globalThis as unknown as Record<string, unknown>).document;
  const world = await createWorld({
    map,
    bus,
    rng: makeRng(seed + 40),
    bedding: s.housing.bedding,
    loadModel: async () => {
      const g = new Group();
      for (const n of ['tray', 'handle', 'clips']) {
        const m = new Mesh(new BoxGeometry(0.02, 0.02, 0.02));
        m.name = n;
        g.add(m);
      }
      return g;
    },
  });
  world.sync(s);
  const page = new Page(),
    size = { w: o.w ?? 1100, h: o.h ?? 700 },
    dom = Object.assign(new EventTarget(), {
      style: { setProperty: () => undefined },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: size.w, bottom: size.h, width: size.w, height: size.h }),
      get clientHeight() {
        return size.h;
      },
      get clientWidth() {
        return size.w;
      },
      setPointerCapture: () => undefined,
      // As in a page that may not take the mouse: pressing and dragging do everything.
      requestPointerLock: () => Promise.reject(new Error('no')),
      parentElement: { insertBefore: () => undefined },
      nextSibling: null,
    }),
    all = new EventTarget(),
    G = globalThis as unknown as Record<string, unknown>;
  G.document = page;
  G.addEventListener = all.addEventListener.bind(all);
  const camera = new PerspectiveCamera(62, size.w / size.h, 0.02, 30),
    scene = new Scene(),
    lost = (): Object3D => new Object3D(),
    lamp = standing(new Mesh(touchGeometry(), new MeshBasicMaterial({ side: DoubleSide })), lampShape.at),
    arms: Bones[] = [],
    minds = createMinds({ world, bus, rng: makeRng(seed + 90), morphOf, playerPos: v => v.copy(camera.position) }),
    commands = createCommands(
      () => s,
      bus,
      makeRng(seed + 3),
      () => 0,
    );
  minds.sync(s);
  const views = ghosts(minds),
    out = { prompts: [] as readonly Prompt[], said: [] as string[], hushed: [] as string[], heard: [] as SoundEvent[], focus: null as number | null };
  let laptop = false;
  const ui = {
      update: () => undefined,
      prompts: (l: readonly Prompt[]) => (out.prompts = l),
      toast: (t: string, _k?: AlertKind) => void out.said.push(t),
      hush: (t: string) => void out.hushed.push(t),
      get laptopOpen() {
        return laptop;
      },
      openLaptop: () => (laptop = true),
      closeLaptop: () => (laptop = false),
      get modal() {
        return laptop;
      },
    },
    stage = {
      renderer: { domElement: dom },
      scene,
      camera,
      quality: 'high',
      light: { keyDir: new Vector3(0.1, 0.5, -0.86) },
      map,
      fixtures: {
        lamps: { pendant: [lamp], ceiling: [], vanity: [] },
        curtains: [],
        laptop: lost(),
        screen: new Mesh(),
        door: null,
        stool: lost(),
        bed: [],
      },
      laptopPose: (_a: number, p: Vector3, t: Vector3) => (p.set(-2.2, 1.02, -1.3), t.set(-2.2, 0.86, -1.62), 34),
      setFocus: (m: number | null) => (out.focus = m),
    } as unknown as Stage,
    player = createPlayer({
      stage,
      world,
      bus,
      commands,
      minds: () => minds,
      views: () => views,
      ui: () => ui as unknown as ReturnType<PlayerOptions['ui']>,
      dom: dom as unknown as HTMLElement,
      touch: { show: () => undefined, hide: () => undefined, knob: () => undefined, radius: 56 },
    });
  await player.ready;
  scene.traverse(x => x.userData.bones && arms.push(x.userData.bones as Bones));
  bus.on('sound', e => out.heard.push({ ...e, pos: e.pos && [...e.pos] }));
  bus.on('changed', e => {
    if (e.what === 'rats') {
      minds.sync(s);
      for (const [id, v] of ghosts(minds)) if (!views.has(id)) views.set(id, v);
      for (const id of [...views.keys()]) if (!s.rats[id]) views.delete(id);
    }
    if (e.what === 'items' || e.what === 'housing') world.sync(s);
  });
  const care = makeRng(seed + 5),
    v = new Vector3();
  let now = 0,
    left = 0;
  const fire = (to: EventTarget, type: string, more: object): void => {
    const e = new Event(type, { cancelable: true });
    for (const [k, x] of Object.entries(more)) Object.defineProperty(e, k, { value: x });
    Object.defineProperty(e, 'timeStamp', { value: now * 1000 });
    to.dispatchEvent(e);
  };
  const me: Play = Object.assign(out, {
    s,
    bus,
    world,
    minds,
    views,
    player,
    camera,
    arms,
    card: null,
    keys: [],
    run(seconds: number, each?: (t: number) => void) {
      for (let i = 0, n = Math.round(seconds / STEP); i < n; i++) {
        now += STEP;
        page.card = me.card;
        page.keys = me.keys;
        player.update(STEP, s);
        if (s.time.speed > 0) {
          left += STEP;
          while (left >= STEP) {
            left -= STEP;
            advance(s, STEP * s.time.speed, care, bus, s.time.speed <= 60);
            world.update(STEP, s);
            minds.step(STEP, STEP * s.time.speed, s);
          }
        }
        each?.(i * STEP);
      }
    },
    key(code: string, up = true) {
      fire(all, 'keydown', { code, target: null, repeat: false });
      if (up) fire(all, 'keyup', { code });
    },
    press(text: string | RegExp) {
      const p = out.prompts.find(q => (typeof text === 'string' ? q.text === text : text.test(q.text)));
      p?.act();
      return !!p;
    },
    pointer(what: 'down' | 'move' | 'up', x: number, y: number, p: { touch?: boolean; id?: number; dx?: number; dy?: number } = {}) {
      fire(dom, `pointer${what}`, {
        pointerId: p.id ?? 1,
        pointerType: p.touch ? 'touch' : 'mouse',
        button: 0,
        clientX: x * size.w,
        clientY: y * size.h,
        movementX: p.dx ?? 0,
        movementY: p.dy ?? 0,
      });
    },
    wheel(steps: number) {
      fire(dom, 'wheel', { deltaY: -100 * steps, deltaMode: 0 });
    },
    shows(p: Vector3) {
      v.copy(p).project(camera);
      return new Vector3((v.x + 1) / 2, (1 - v.y) / 2, v.z);
    },
    shut: () => void (laptop = false),
    resize(w: number, h: number) {
      size.w = w;
      size.h = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
  });
  me.run(STEP);
  player.enter('walk');
  return me;
}
