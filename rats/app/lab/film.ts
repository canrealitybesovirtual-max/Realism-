/**
 * The film camera (tools/film.mjs opens it beside the running game). It stages a shot, moves the game on by exactly one picture at a time, draws
 * it, and writes down what is heard and from where. The game itself does everything: rats, hands and light are the ones one plays with.
 *
 * Nothing here looks at the clock on the wall, so a shot is the same from run to run, and one that was broken off goes on where it stopped: up to
 * there it is lived through again without being drawn.
 */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type {
  Affordance,
  BehaviourId,
  GameState,
  Genotype,
  ItemKind,
  LampId,
  PlacedItem,
  Prompt,
  Rat,
  RatRuntime,
  RatView,
  Sex,
  SoundEvent,
} from '../src/core/types';
import { makeRng } from '../src/core/rng';
import type { Footsteps } from '../src/game/footsteps';
import type { Game } from '../src/game/game';
import type { ActOpts, Agent, Script } from '../src/mind/agent';
import type { Hub } from '../src/mind/hub';
import { founderGenome } from '../src/sim/genetics';
import { ACTIONS, type CueTrick } from '../src/mind/learning';
import { bond, createRat, newId } from '../src/sim/rats';
import { CAGE } from '../src/world/kinds';
import { along, soften } from './path';

export const FPS = 24;
/** Steps of the game in one picture: eyes, hands and bodies move on 120 times a second. */
const SUB = 5,
  DT = 1 / (FPS * SUB);
type Zone = 'cage' | 'bed' | 'floor' | 'maze';
const DAY = 86400,
  HOUR = 3600;

type V3 = [number, number, number];
/** A place the camera passes: `t` seconds into the shot. With `on` both points are measured from where that rat is, on a smoothed way. */
export interface CamKey {
  t: number;
  eye: V3;
  at: V3;
  fov?: number;
  /** Metres to what is sharp; without it that is the point looked at. 0: everything is. */
  focus?: number;
}
export interface Cam {
  keys: CamKey[];
  /** Rat (by name) that the camera goes along with, and how much of its way in x, y and z. `soft`: seconds its way is smoothed over. */
  on?: { rat: string; share?: V3; look?: V3; soft?: number };
  /** How much of what is looked at the lamp reaches, for the eye that opens (as `Stage.setFocus` takes it). */
  lit?: number;
  /** 0: straight cuts in and out of the move; 1: it begins and ends at rest. */
  ease?: number;
}
export interface Shot {
  id: string;
  /** First picture of the film, and the one after the last. */
  from: number;
  to: number;
  hour: number;
  lamps?: LampId[];
  curtains?: number;
  tv?: number | null;
  seed?: number;
  /** Seed of the weather, which is only heard. */
  weather?: number;
  /** The player's own eyes instead of a camera. */
  eyes?: boolean;
  cam?: Cam;
  /** Pictures simulated and thrown away before the first one is taken, after the stage says it is ready. */
  lead?: number;
}
export interface NewOne {
  name: string;
  sex?: Sex;
  days?: number;
  coat?: Partial<Genotype>;
  trust?: number;
  at?: [number, number];
  yaw?: number;
  weight?: number;
  needs?: Partial<Rat['needs']>;
  is?: Partial<Rat['personality']>;
}
/** What a shot does: before (undrawn), when to begin, and at every step of its own time (s; below 0 while it is still getting going). */
export interface Play {
  before?(f: Film): void | Promise<void>;
  /** Undrawn time goes on until this is true, at most `wait` seconds. */
  ready?(f: Film): boolean;
  wait?: number;
  /** Things that happen at a moment of the shot (s; below 0 in its lead). */
  cues?: [number, (f: Film) => void][];
  each?(f: Film, t: number): void;
}
/** One thing a rat does for so many seconds. */
export type Doing = [id: BehaviourId, seconds: number, how?: ActOpts];

const v = new Vector3(),
  q = new Quaternion(),
  ONE = new Uint8Array(4);
/** Coats that go well together, by the genes that make them. */
export const COAT = {
  agouti: { A: ['A', 'a'], B: ['B', 'B'], D: ['D', 'D'], P: ['P', 'P'], C: ['C', 'C'], H: ['H', 'h'], Re: ['re', 're'], Du: ['Du', 'Du'] },
  blackHooded: { A: ['a', 'a'], B: ['B', 'B'], D: ['D', 'D'], P: ['P', 'P'], C: ['C', 'C'], H: ['h', 'h'], Re: ['re', 're'], Du: ['Du', 'Du'] },
  fawnHooded: { A: ['A', 'a'], B: ['B', 'B'], D: ['D', 'D'], P: ['p', 'p'], C: ['C', 'C'], H: ['h', 'h'], Re: ['re', 're'], Du: ['du', 'du'] },
  fawn: { A: ['A', 'A'], B: ['B', 'B'], D: ['D', 'D'], P: ['p', 'p'], C: ['C', 'C'], H: ['H', 'H'], Re: ['re', 're'], Du: ['du', 'du'] },
  blueBerkshire: { A: ['a', 'a'], B: ['B', 'B'], D: ['d', 'd'], P: ['P', 'P'], C: ['C', 'C'], H: ['H', 'h'], Re: ['re', 're'], Du: ['du', 'du'] },
  siamese: { A: ['a', 'a'], B: ['B', 'B'], D: ['D', 'D'], P: ['P', 'P'], C: ['ch', 'ch'], H: ['H', 'H'], Re: ['re', 're'], Du: ['Du', 'Du'] },
  chocolateHooded: { A: ['a', 'a'], B: ['b', 'b'], D: ['D', 'D'], P: ['P', 'P'], C: ['C', 'C'], H: ['h', 'h'], Re: ['re', 're'], Du: ['du', 'du'] },
  champagne: { A: ['a', 'a'], B: ['B', 'B'], D: ['D', 'D'], P: ['p', 'p'], C: ['C', 'C'], H: ['H', 'H'], Re: ['re', 're'], Du: ['du', 'du'] },
} satisfies Record<string, Partial<Genotype>>;

export class Film {
  readonly s: GameState;
  readonly rng;
  readonly hub: Hub;
  /** Seconds into the shot; below 0 before its first picture. */
  t = -1e3;
  prompts: readonly Prompt[] = [];
  private shot!: Shot;
  private play: Play = {};
  private readonly lens = new PerspectiveCamera();
  private n = 0;
  private cues: NonNullable<Play['cues']> = [];
  private cue = 0;
  private readonly heard: unknown[][] = [];
  private readonly ears: number[][] = [];
  private readonly ways = new Map<string, number[]>();
  private way: Float64Array | null = null;
  private clock = 0;

  constructor(readonly g: Game) {
    this.s = g.state;
    this.hub = (g.minds as unknown as { hub: Hub }).hub;
    this.rng = makeRng(20261225);
    g.stop();
    // Nothing is on the page any more: pictures are read from the canvas, and a browser that has to show every drawing while
    // the page never pauses piles up frames until its memory is gone. The game may still ask how large its canvas is.
    const canvas = g.stage.renderer.domElement;
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, innerWidth, innerHeight);
    Object.defineProperties(canvas, { clientWidth: { get: () => innerWidth }, clientHeight: { get: () => innerHeight } });
    document.body.replaceChildren();
    // From here on time only passes in the film.
    const began = performance.now();
    performance.now = () => began + this.clock * 1000;
    Date.now = () => 1.77e12 + this.clock * 1000;
    const show = g.ui.prompts.bind(g.ui);
    g.ui.prompts = l => {
      this.prompts = l;
      show(l);
    };
    g.bus.on('sound', e => this.hear(e));
    // Rats are posed and combed for the camera that takes the picture, wherever the player stands.
    const make = g.factory.create.bind(g.factory);
    g.factory.create = (r, m) => this.pose(make(r, m));
    for (const x of g.views.values()) this.pose(x);
    // Small sounds are heard where the camera is.
    const { steps } = g as unknown as { steps: Footsteps },
      walk = steps.update.bind(steps);
    steps.update = (dt, camera, ...rats) => walk(dt, this.free ? this.lens : camera, ...rats);
  }
  private pose(x: RatView): RatView {
    const update = x.update.bind(x);
    x.update = (rt, alpha, dt, camera, others) => update(rt, alpha, dt, this.free ? this.lens : camera, others);
    return x;
  }
  private get free(): boolean {
    return !this.shot?.eyes && !!this.shot?.cam;
  }

  // ─────────────────────────────── the stage
  /** Everybody out. */
  empty(): void {
    for (const id in this.s.rats) delete this.s.rats[id];
    this.g.bus.emit('changed', { what: 'rats' });
  }
  add(o: NewOne): Rat {
    const { s, rng } = this,
      id = newId(s, 'r'),
      sex = o.sex ?? 'f',
      r = createRat(
        {
          id,
          name: o.name,
          sex,
          genome: founderGenome(rng, o.coat),
          born: s.time.bio - (o.days ?? 150) * DAY,
          source: 'rescue',
          trust: o.trust ?? 0.85,
          health: 1,
          pos: [o.at?.[0] ?? CAGE.x, CAGE.y + CAGE.bed, o.at?.[1] ?? CAGE.z],
        },
        s.time.bio,
        rng,
      );
    r.acquired = s.time.bio - 40 * DAY;
    r.handled = 20;
    if (o.weight) r.weight = r.adultWeight = o.weight;
    if (o.yaw !== undefined) r.yaw = o.yaw;
    Object.assign(r.needs, o.needs);
    Object.assign(r.personality, o.is);
    s.rats[id] = r;
    this.g.bus.emit('changed', { what: 'rats' });
    return r;
  }
  /** They have all known each other for long. */
  friends(affinity = 0.9): void {
    const all = Object.values(this.s.rats);
    for (const a of all) for (const b of all) if (a.id < b.id) bond(a, b, affinity, this.s.time.bio - 30 * DAY);
  }
  who(name: string): Agent {
    for (const a of this.hub.list) if (a.rat.name === name) return a;
    throw new Error(`nobody is called ${name}`);
  }
  rt(name: string): RatRuntime {
    return this.who(name).rt;
  }
  view(name: string): RatView {
    return this.g.views.get(this.who(name).id)!;
  }
  /** Has it do something now, and think of nothing else before that is done. */
  tell(name: string, goal: string, story: (a: Agent) => Script): void {
    const a = this.who(name);
    a.begin(goal, 2, story(a));
    a.drive = 1;
  }
  /**
   * Puts it down in one place, turned that way (0: toward the television, a quarter turn: toward the window), where it does one thing after the
   * other and then rests; nothing calls it away.
   */
  seat(name: string, x: number, z: number, yaw: number, acts: Doing[], o: { y?: number; zone?: Zone } = {}): void {
    const { hub } = this,
      a = this.who(name),
      h = hub.hit;
    if (o.zone) a.rat.where = o.zone;
    const at = new Vector3(x, o.y ?? { cage: CAGE.y + 0.02, bed: 0.5, floor: 0.02, maze: 0.05 }[a.zone as Zone], z),
      up = new Vector3(0, 1, 0);
    if (hub.world.project(at, a.zone, h, 0.3)) {
      at.copy(h.pos);
      up.copy(h.normal);
    }
    a.begin('film', 2, sit());
    a.run(0, 0);
    function* sit(): Script {
      a.body.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
      a.place(at, up);
      a.rat.yaw = yaw;
      let beat = 0;
      for (const [id, dur, { holding, ...how } = {}] of acts) {
        // (A piece it has hardly begun; it lasts longer than any shot.)
        if (holding === 'pellet' || holding === 'treat') a.take(holding, 0.95, 1);
        a.set(id, { ...how, dur });
        if (holding && !a.mouthful) a.holds(holding);
        yield dt => {
          // (As `eatHeld` in src/mind/daily.ts.)
          if (id === 'eat' && a.mouthful) a.mouthful = Math.max(0.3, a.mouthful - dt / 45);
          if (id === 'eat' && (beat -= dt) <= 0) {
            beat = 0.36;
            hub.sound('chew', a.body.pos, 0.45, 1.1);
          }
          return a.act.t >= dur;
        };
      }
      a.set('rest', { power: 0.2 });
      yield () => false;
    }
  }
  /** Lets it do as it likes again. */
  letGo(name: string): void {
    this.who(name).drop();
  }
  /** Knows this trick by heart, and what a click means. */
  taught(name: string, trick: CueTrick): void {
    const { mem } = this.who(name).learner,
      bio = this.s.time.bio;
    mem.q[trick][ACTIONS.indexOf(trick)] = 1;
    mem.form[trick] = mem.click = 1;
    mem.usual[trick] = 0.9;
    mem.trials[trick] = 60;
    mem.drill = 0;
    mem.bio = bio;
  }
  head(name: string): Vector3 {
    return this.view(name).headPos(new Vector3());
  }
  back(name: string): Vector3 {
    return this.view(name).backPos(new Vector3());
  }
  item(kind: ItemKind): PlacedItem {
    return this.s.items.find(i => i.kind === kind)!;
  }
  put(kind: ItemKind, x: number, z: number, yaw = 0, more: Partial<PlacedItem> = {}): PlacedItem {
    const it: PlacedItem = { id: newId(this.s, 'i'), kind, zone: 'cage', x, y: CAGE.y + CAGE.bed, z, yaw, wear: 0, amount: 0, variant: 0, ...more };
    this.s.items.push(it);
    this.g.bus.emit('changed', { what: 'items' });
    return it;
  }
  remove(kind: ItemKind): void {
    this.s.items = this.s.items.filter(i => i.kind !== kind);
    this.g.bus.emit('changed', { what: 'items' });
  }
  place(kind: Affordance['kind'], zone: Rat['where'] = 'cage'): Affordance {
    return this.g.world.affordances(zone).find(a => a.kind === kind)!;
  }

  // ─────────────────────────────── the player's fingers
  private fire(type: string, more: PointerEventInit & { dx?: number; dy?: number }): void {
    const e = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', ...more });
    for (const [k, x] of [
      ['timeStamp', this.clock * 1000],
      ['movementX', more.dx ?? 0],
      ['movementY', more.dy ?? 0],
    ] as const)
      Object.defineProperty(e, k, { value: x });
    this.g.stage.renderer.domElement.dispatchEvent(e);
  }
  /** Where a point of the room is in the player's picture, in pixels. */
  shows(p: Vector3): [number, number] {
    v.copy(p).project(this.g.stage.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }
  pointer(what: 'down' | 'move' | 'up', p: Vector3 | [number, number]): void {
    const [x, y] = Array.isArray(p) ? [p[0] * innerWidth, p[1] * innerHeight] : this.shows(p);
    this.fire(`pointer${what}`, { clientX: x, clientY: y, button: 0 });
  }
  tap(p: Vector3 | [number, number]): void {
    this.pointer('move', p);
    this.pointer('down', p);
    this.pointer('up', p);
  }
  /** Presses the button that says so. */
  press(text: string | RegExp): boolean {
    const b = this.prompts.find(o => (typeof text === 'string' ? o.text === text : text.test(o.text)));
    b?.act();
    return !!b;
  }
  key(code: string, down = true): void {
    dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  }

  // ─────────────────────────────── time
  /** Time that nobody films. Stops early when `until` says so; false when it never did. */
  run(seconds: number, until?: () => boolean): boolean {
    for (let i = 0, n = Math.round(seconds * 60); i < n; i++) {
      this.clock += 1 / 60;
      this.g.simulate(1 / 60);
      if (until?.()) return true;
    }
    return !until;
  }
  step(): void {
    for (let k = 0; k < SUB; k++) {
      this.t = (this.n * SUB + k) * DT;
      for (; this.cue < this.cues.length && this.cues[this.cue]![0] <= this.t + 1e-6; this.cue++) this.cues[this.cue]![1](this);
      this.play.each?.(this, this.t);
      this.clock += DT;
      this.g.simulate(DT);
    }
    this.n++;
    this.t = this.n / FPS;
  }

  /** Sets the stage; `n` counts from the lead, so that picture 0 is the first of the shot. */
  async open(shot: Shot, play: Play): Promise<void> {
    const { s } = this;
    this.shot = shot;
    this.play = play;
    this.cues = [...(play.cues ?? [])].sort((a, b) => a[0] - b[0]);
    this.cue = 0;
    s.settings.fov = 62;
    s.time.speed = 1;
    s.time.bio = Math.floor(s.time.bio / DAY) * DAY + shot.hour * HOUR;
    for (const l of ['pendant', 'ceiling', 'vanity'] as const) s.room.lamps[l] = shot.lamps?.includes(l) ?? false;
    s.room.curtains = shot.curtains ?? 1;
    s.room.tv = { on: shot.tv != null, channel: shot.tv ?? 9 };
    s.settings.hints = false;
    this.aim(0);
    await play.before?.(this);
    if (play.ready && !this.run(play.wait ?? 240, () => play.ready!(this))) throw new Error(`${shot.id}: what it waits for never came`);
    s.time.bio = Math.floor(s.time.bio / DAY) * DAY + shot.hour * HOUR;
    this.n = -this.lead;
    this.t = this.n / FPS;
  }
  /**
   * Light, reflections and the opening of the eye come to rest on what the first picture shows. None of them asks how large the picture is, so
   * it is a tiny one meanwhile. (Reflections are taken one side at a time, fourteen pictures long, and mirror those taken before.)
   */
  async settle(rounds = 45): Promise<void> {
    const { stage } = this.g,
      tick = (ms: number): Promise<unknown> => new Promise(f => setTimeout(f, ms));
    stage.resize(96, 54, 1);
    // What is still on its way (an hour of sunlight, a shader) comes in while nothing moves.
    for (let i = 0; i < 12; i++) {
      this.draw(0);
      await tick(80);
    }
    for (let i = 0; i < rounds; i++) this.draw(0.15);
    stage.resize(innerWidth, innerHeight, 1);
  }

  /** One picture of the shot. `see`: draw it; `light`: only keep light and curtains going (a shot that is taken up again). */
  async next(see: boolean, light = see): Promise<number> {
    const at = this.n;
    this.aim(at);
    this.film();
    if (light) await this.telly();
    if (see) this.draw(1 / FPS);
    else if (light) this.draw(1 / FPS, false);
    this.step();
    return at;
  }
  /** What a second of light and curtains would have done, in a few steps: for a single picture out of the middle of a shot. */
  catchUp(): void {
    this.aim(this.n);
    for (let i = 0; i < 7; i++) this.draw(0.15, false);
  }
  /** Pictures lived through before the first: springs swing in, and what was begun a moment ago is heard. */
  get lead(): number {
    return this.shot.lead ?? 12;
  }
  get left(): number {
    return this.shot.to - this.shot.from - this.n;
  }

  private draw(dt: number, render = true): void {
    const { stage } = this.g,
      { camera } = stage;
    v.copy(camera.position);
    q.copy(camera.quaternion);
    const { fov } = camera,
      was = v.clone();
    if (this.free) {
      camera.position.copy(this.lens.position);
      camera.quaternion.copy(this.lens.quaternion);
      camera.fov = this.lens.fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      stage.setFocus(this.focus || null, this.shot.cam!.lit ?? 1);
    }
    if (render) this.g.draw(dt);
    else stage.update(dt, this.s);
    // Wait until it is drawn: a slow processor would else have hundreds of pictures' worth of work lined up in memory.
    const gl = stage.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, ONE);
    if (camera.userData.lens) this.lens.userData.lens = camera.userData.lens;
    if (this.free) {
      camera.position.copy(was);
      camera.quaternion.copy(q);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    }
  }
  /** The film on the television stands where it is at this moment of the shot. */
  private async telly(): Promise<void> {
    const { video, on, ready } = this.g.telly;
    if (!on || !ready) return;
    video.pause();
    const to = (20 + this.n / FPS) % video.duration;
    if (Math.abs(video.currentTime - to) < 1e-3) return;
    await new Promise<void>(done => {
      video.addEventListener('seeked', () => done(), { once: true });
      video.currentTime = to;
    });
  }

  // ─────────────────────────────── the camera
  private focus = 0;
  private aim(n: number): void {
    const { cam } = this.shot,
      { lens } = this;
    if (!this.free || !cam) return;
    const t = Math.max(-0.5, n / FPS),
      { keys } = cam,
      last = keys.at(-1)!.t || 1,
      e = cam.ease ?? 0;
    let u = Math.min(1, Math.max(keys.length > 1 ? -0.1 : 0, t / last));
    if (e) u += (u * u * (3 - 2 * u) - u) * e;
    const eye = along(
        keys.map(k => k.eye),
        keys,
        u * last,
      ),
      at = along(
        keys.map(k => k.at),
        keys,
        u * last,
      ),
      fov = along(
        keys.map(k => [Math.log(k.fov ?? keys[0]!.fov ?? 40), k.focus ?? -1, 0]),
        keys,
        u * last,
      );
    if (cam.on && this.way) {
      const i = Math.min(this.way.length / 3 - 1, Math.max(0, n + this.lead)) * 3,
        s = cam.on.share ?? [1, 0, 1],
        l = cam.on.look ?? s;
      eye.x += this.way[i]! * s[0];
      eye.y += this.way[i + 1]! * s[1];
      eye.z += this.way[i + 2]! * s[2];
      at.x += this.way[i]! * l[0];
      at.y += this.way[i + 1]! * l[1];
      at.z += this.way[i + 2]! * l[2];
    }
    lens.position.copy(eye);
    lens.up.set(0, 1, 0);
    lens.fov = Math.exp(fov.x);
    lens.aspect = innerWidth / innerHeight;
    lens.lookAt(at);
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    this.focus = fov.y < 0 ? eye.distanceTo(at) : fov.y;
  }
  /** Where everybody goes, for a camera that goes with them: known from a rehearsal, so it can be smooth and never late. */
  follow(ways: Record<string, number[]>): void {
    const on = this.shot.cam?.on;
    if (!on) return;
    const w = ways[on.rat];
    if (!w) throw new Error(`no way of ${on.rat} was written down`);
    this.way = soften(w, (on.soft ?? 0.6) * FPS);
  }

  // ─────────────────────────────── what is heard, and where everybody was
  private hear(e: SoundEvent): void {
    this.heard.push([+this.t.toFixed(4), e.id, e.pos && e.pos.map(x => +x.toFixed(3)), +e.gain.toFixed(3), +e.pitch.toFixed(3), e.surface ?? null]);
  }
  private film(): void {
    const c = this.free ? this.lens : this.g.stage.camera,
      m = c.matrixWorld.elements;
    this.ears.push([this.n / FPS, m[12]!, m[13]!, m[14]!, -m[8]!, -m[9]!, -m[10]!, m[4]!, m[5]!, m[6]!].map(x => +x.toFixed(4)));
    for (const a of this.hub.list) {
      let w = this.ways.get(a.rat.name);
      if (!w) this.ways.set(a.rat.name, (w = []));
      // At the shoulders. (From the body and not from what is drawn of it: a rehearsal draws nothing.)
      const { pos, fwd } = a.body;
      w.push(+(pos.x + 0.04 * fwd.x).toFixed(4), +(pos.y + 0.04 * fwd.y).toFixed(4), +(pos.z + 0.04 * fwd.z).toFixed(4));
    }
  }
  /** Everything tools/cut.mjs needs to hear the shot again (see `Trace` in lab/audio.ts), and the ways of all rats. */
  record(): object {
    const { s, shot } = this,
      lead = this.lead / FPS;
    return {
      shot: shot.id,
      lead,
      pictures: shot.to - shot.from,
      ways: Object.fromEntries(this.ways),
      trace: {
        seconds: lead + (shot.to - shot.from) / FPS,
        seed: shot.weather ?? s.seed,
        bio0: s.time.bio,
        speed: 1,
        curtains: s.room.curtains,
        items: s.items.map(i => ({ ...i })),
        ev: this.heard.filter(e => (e[0] as number) >= -lead).map(e => [+((e[0] as number) + lead).toFixed(4), ...e.slice(1)]),
        cam: this.ears.map(c => [c[0]! + lead, ...c.slice(1)]),
      },
    };
  }
  /** The picture as it stands on the canvas, taken in the breath it was drawn in. */
  picture(type = 'image/png', quality?: number): Promise<string> {
    return new Promise((done, no) =>
      this.g.stage.renderer.domElement.toBlob(
        b => {
          if (!b) return no(new Error('the canvas gave no picture'));
          const r = new FileReader();
          r.onload = () => done((r.result as string).split(',')[1]!);
          r.readAsDataURL(b);
        },
        type,
        quality,
      ),
    );
  }
}
