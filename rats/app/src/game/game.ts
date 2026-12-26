/**
 * The running game: owns the state and the order in which everything happens in a frame.
 * Player and camera first, then fixed simulation steps, then what is drawn, heard and written on screen.
 */
import { Matrix4 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createAudio } from '../audio/audio';
import { hash32, makeRng } from '../core/rng';
import {
  LIVE_SPEED,
  type Audio,
  type Bus,
  type Commands,
  type GameState,
  type Minds,
  type QualityLevel,
  type Rat,
  type RatFactory,
  type RatId,
  type RatView,
  type Stage,
  type World,
} from '../core/types';
import { createMinds } from '../mind/minds';
import { handFiles } from '../player/hand/model';
import { createPlayer, type FullPlayer } from '../player/player';
import { createStage } from '../render/stage';
import { holdTranscoder } from '../render/transcoder';
import { Around } from '../rig/anim/around';
import { ballOf } from '../rig/held';
import { loadRatFactory, ratFiles } from '../rig/model';
import { advance, timeAway, type Away } from '../sim/care';
import { createCommands } from '../sim/commands';
import { morphOf } from '../sim/lifecycle';
import { homesick } from '../sim/nest';
import { createUi, type GameUi } from '../ui/ui';
import { createWorld, worldFiles, type WorldExtras } from '../world/world';
import { Awake } from './awake';
import { Footsteps } from './footsteps';
import { Leaving } from './leaving';
import { Telly } from './telly';
import { showAll, withHeld } from './warm';

const STEP = 1 / 60,
  LONGEST = 0.1;
/** Behind the open laptop the room holds still for this long before it is drawn less often, and then this often. */
const SETTLED = 0.8,
  GLIMPSE = 0.2;
/** Out of sight for less than this is nothing to speak of (milliseconds). */
const AWHILE = 60_000;
/** A graphics context that has not come back by then will not. */
const GIVE_UP = 10_000,
  /** ... and one that has come back has the room in it again by then. */
  REBUILD = 90_000;

export interface GameOptions {
  canvas: HTMLCanvasElement;
  uiRoot: HTMLElement;
  bus: Bus;
  state: GameState;
  /** From a save: catch up on the time away first. */
  returning: boolean;
  onProgress(share: number, text?: string): void;
  onExport(): string;
  onImport(text: string): Promise<string | null>;
  onNewGame(): void;
  /** The browser took the graphics away and does not give them back. */
  onDark(): void;
}

export class Game {
  readonly views = new Map<RatId, RatView>();
  private readonly steps: Footsteps;
  private readonly around: Around;
  private readonly leaving: Leaving;
  private awake: Awake | null = null;
  private readonly rng;
  private audio: Audio | null = null;
  readonly telly = new Telly(`${import.meta.env.BASE_URL}assets/tv/`);
  private left = 0;
  private last = 0;
  private running = false;
  /** Which picture of the idle screen the laptop in the room shows. */
  private idle = -1;
  /** No graphics context, or its pictures are still on their way back. */
  private dark = false;
  /** How often the graphics were taken away and given back. */
  private turns = 0;
  private trouble = 0;
  private resized = false;
  private ratio = 0;
  /** Seconds the picture behind the laptop has not changed, and seconds since it was last drawn. */
  private quiet = 0;
  private undrawn = 0;
  private readonly stood = new Matrix4();

  private constructor(
    private readonly o: GameOptions,
    readonly stage: Stage,
    readonly world: World & WorldExtras,
    readonly factory: RatFactory,
    readonly minds: Minds,
    readonly commands: Commands,
    readonly ui: GameUi,
    readonly player: FullPlayer,
    /** What happened while the player was away. */ readonly news: Away | null,
  ) {
    const { bus, state } = o;
    this.steps = new Footsteps(bus);
    this.around = new Around(state, world);
    this.leaving = new Leaving({
      remove: v => {
        stage.scene.remove(v.root);
        v.dispose();
      },
      seen: () => !!this.awake && !ui.laptopOpen,
      blink: what => player.blink(what),
    });
    stage.watch(this.telly);
    this.rng = makeRng(hash32(`day ${state.seed} ${Math.floor(state.time.bio)}`));
  }
  get bus(): Bus {
    return this.o.bus;
  }
  get state(): GameState {
    return this.o.state;
  }

  static async load(o: GameOptions): Promise<Game> {
    const { bus, state } = o;
    // Commands first: they write down the alerts that catching up on time away may raise.
    const commands = createCommands(
      () => state,
      bus,
      makeRng(hash32(`shop ${state.seed} ${state.next}`)),
      () => Date.now(),
    );
    const news = o.returning ? timeAway(state, Date.now(), makeRng(hash32(`away ${state.seed} ${state.time.bio}`)), bus) : null;
    let things: WorldExtras | null = null;
    const unpacked = holdTranscoder();
    const stage = await createStage(o.canvas, {
      quality: state.settings.quality,
      hour: (state.time.bio / 3600) % 24,
      samples: () => things && withHeld(things.samples()),
      dress: q => things!.materials.setFine(q !== 'low'),
      ahead: q => things!.prepare(q),
      onProgress: p => o.onProgress(0.6 * p, 'Opening the curtains'),
      others: q => [...worldFiles(state.housing.bedding), ...ratFiles(q), ...handFiles()],
    });
    stage.resize(innerWidth, innerHeight, devicePixelRatio);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

    o.onProgress(0.62, 'Filling the water bottle');
    // The rats are asked for at the same time: their textures are unpacked beside the main thread, which builds the cage meanwhile.
    const rats = loadRatFactory({
      renderer: stage.renderer,
      envMap: () => stage.scene.environment,
      quality: stage.quality,
      onProgress: p => o.onProgress(0.72 + 0.18 * p),
    });
    const [world, factory] = await Promise.all([
      createWorld({
        map: stage.map,
        bus,
        rng: makeRng(hash32(`world ${state.seed}`)),
        bedding: state.housing.bedding,
        loadModel: async url => (await loader.loadAsync(url)).scene,
      }),
      rats,
    ]);
    o.onProgress(0.9, 'Waking the rats');
    things = world;
    world.setQuality(stage.quality);
    world.sync(state);
    ballOf(world.materials.wood);
    stage.scene.add(world.root);

    const rng = makeRng(hash32(`mind ${state.seed} ${Math.floor(state.time.bio)}`));
    const minds = createMinds({ world, bus, rng, morphOf, playerPos: v => v.copy(stage.camera.position) });
    const portrait = (r: RatId | Rat, size: number): Promise<string> => {
      const rat = typeof r === 'string' ? state.rats[r] : r;
      return rat ? factory.portrait(rat, morphOf(rat, state.time.bio), size) : Promise.reject(new Error('That rat has left.'));
    };
    // The interface and the player need each other; both only look the other up once running.
    let player: FullPlayer | null = null;
    const ui = createUi({
      root: o.uiRoot,
      bus,
      commands,
      getState: () => state,
      portrait,
      player: () => player!,
      minds: () => minds,
      onExport: o.onExport,
      onImport: o.onImport,
      onNewGame: o.onNewGame,
    });
    const game: { views: ReadonlyMap<RatId, RatView> } = { views: new Map() };
    player = createPlayer({
      stage,
      world,
      bus,
      commands,
      minds: () => minds,
      views: () => game.views,
      ui: () => ui,
      dom: stage.renderer.domElement,
      touch: ui.stick,
    });

    o.onProgress(0.92, 'Washing hands');
    await player.ready;
    const g = new Game(o, stage, world, factory, minds, commands, ui, player, news);
    game.views = g.views;
    g.listen();
    await g.warm();
    // Sound comes last: it is not needed before the first tap, and here it no longer competes with what is.
    g.audio = createAudio(bus);
    unpacked();
    o.onProgress(1);
    return g;
  }

  private listen(): void {
    const { bus, state, world, stage, factory, ui } = this;
    this.syncRats();
    bus.on('changed', e => {
      if (e.what === 'rats') this.syncRats();
      if (e.what === 'items' || e.what === 'housing') world.sync(state);
    });
    // While days fly past an afternoon at the village hall is over in no time; otherwise you were there.
    bus.on('show', e => {
      if (state.time.speed <= LIVE_SPEED && !ui.laptopOpen) this.player.outing(e.ids);
    });
    bus.on('goodbye', e => this.leaving.goodbye(e.id));
    bus.on('born', () => bus.emit('sound', { id: 'birth', pos: null, gain: 0.6, pitch: 1 }));
    stage.on('quality', (q: QualityLevel) => {
      factory.setQuality(q);
      world.setQuality(q);
    });
    stage.setLaptopImage(ui.idleScreen);
    // While a window edge is dragged this comes many times a frame, and every new size means new pictures to draw into.
    addEventListener('resize', () => {
      this.resized = true;
    });
    this.keepContext();
    this.keepTime();
  }

  /** A page out of sight stands still. The rats do not: what they missed is caught up with when it comes back. */
  private keepTime(): void {
    let left = document.hidden ? Date.now() : 0;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        left = Date.now();
        return;
      }
      if (!left || Date.now() - left < AWHILE) return;
      const { state, bus, ui, minds } = this;
      state.time.savedAt = left;
      left = 0;
      const away = timeAway(state, Date.now(), this.rng, bus);
      if (away.moved) {
        // Bodies begin again where the rats are now, not where they were an hour ago.
        minds.sync({ ...state, rats: {} });
        this.syncRats();
      }
      this.quiet = 0;
      bus.emit('changed', { what: 'time' });
      ui.away(away.lines, away.ratId);
    });
  }

  /** Phones take the graphics away from pages in the background, and drivers restart: the room is then built up again where it was. */
  private keepContext(): void {
    const { renderer } = this.stage,
      canvas = renderer.domElement;
    let timer: ReturnType<typeof setTimeout> | undefined,
      limit = GIVE_UP;
    /** Nobody looks at a black picture for longer than this. A page out of sight may stay as it is: its time begins when it is seen again. */
    const within = (ms: number): void => {
      limit = ms;
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => this.o.onDark(), ms);
    };
    document.addEventListener('visibilitychange', () => this.dark && within(limit));
    const lost = (): void => {
      this.dark = true;
      this.turns++;
      within(GIVE_UP);
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', () => {
      this.dark = true; // it may have been lost before anybody listened
      const now = ++this.turns;
      within(REBUILD); // what the room is made of may take a while over a slow line
      this.stage.revive().then(
        () => {
          if (now !== this.turns) return; // lost once more meanwhile
          clearTimeout(timer);
          this.dark = false;
          this.quiet = 0;
          this.stage.setLaptopImage(this.ui.idleScreen);
        },
        () => now === this.turns && this.o.onDark(),
      );
    });
    if (renderer.getContext().isContextLost()) lost();
  }

  private syncRats(): void {
    const { state, minds, views, stage, factory } = this;
    minds.sync(state);
    for (const [id, v] of views)
      if (!state.rats[id]) {
        views.delete(id);
        this.leaving.gone(id, v, state.gone[id]?.how === 'died');
      }
    for (const rt of minds.runtimes.values()) rt.around ??= this.around;
    for (const [id, rt] of minds.runtimes)
      if (!views.has(id)) {
        const v = factory.create(rt.rat, rt.morph);
        stage.scene.add(v.root);
        views.set(id, v);
      }
  }

  /** The first frames; from the beginning once more when the graphics were taken away under them. */
  private async warm(): Promise<void> {
    const pause = (): Promise<unknown> => new Promise(f => setTimeout(f, 50));
    for (;;) {
      while (this.dark) await pause();
      const turns = this.turns;
      try {
        await this.rehearse();
        if (turns === this.turns) return;
      } catch (e) {
        await pause(); // the page hears of a loss a moment after it has happened
        if (turns === this.turns) throw e;
      }
    }
  }
  /** Draws behind the loading screen, so that shaders, shadow maps and portraits are ready before anyone looks. */
  private async rehearse(): Promise<void> {
    const first = this.minds.runtimes.values().next().value,
      // Its shaders are made beside those of the room.
      portrait = first && this.factory.portrait(first.rat, first.morph, 320).catch(() => undefined);
    await this.stage.ready(share => this.o.onProgress(0.92 + 0.06 * share));
    this.simulate(STEP);
    this.draw(0.2);
    showAll(this.stage, withHeld(this.world.samples()), () => this.draw(0.2));
    await portrait;
    for (let i = 0; i < 2; i++) {
      this.simulate(STEP);
      this.draw(0.2);
    }
  }

  /** The way in is open: hand over control. */
  begin(): void {
    // Browsers that have no sound, or refuse it here, still have rats.
    try {
      this.audio!.unlock();
      this.audio!.hearTv(this.telly.video);
      this.heard = true;
    } catch (e) {
      this.audio = null;
      console.warn('No sound:', e);
    }
    this.awake = new Awake();
    this.ui.begin();
    this.player.enter('walk');
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.stage.renderer.setAnimationLoop(now => {
      // One bad moment must not end the evening: three stops asking for frames when one throws.
      try {
        this.frame(now);
      } catch (e) {
        if (this.trouble++ < 3) console.error(e);
      }
    });
  }
  stop(): void {
    this.running = false;
    this.stage.renderer.setAnimationLoop(null);
  }

  private frame(now: number): void {
    const ms = now - this.last;
    this.last = now;
    if (this.resized || devicePixelRatio !== this.ratio) {
      this.resized = false;
      this.ratio = devicePixelRatio;
      this.quiet = 0;
      this.stage.resize(innerWidth, innerHeight, this.ratio);
    }
    const dt = Math.min(LONGEST, Math.max(0, ms / 1000));
    this.simulate(dt);
    this.awake?.update(dt, this.state.time.speed > 0);
    const drawn = this.draw(dt);
    // Frames without a picture say nothing about how fast this device draws.
    if (!this.dark) this.stage.frame(drawn && this.quiet < SETTLED ? ms : Infinity, this.state);
  }

  simulate(dt: number): void {
    const { state, minds, world, views, player, ui, stage } = this,
      { time } = state;
    player.update(dt, state);
    if (time.speed > 0) {
      this.left += dt;
      while (this.left >= STEP) {
        this.left -= STEP;
        const bio = STEP * time.speed;
        advance(state, bio, this.rng, this.bus, time.speed <= LIVE_SPEED);
        if (Math.floor(time.bio / 3600) !== this.hour) this.onHour();
        world.update(STEP, state);
        minds.step(STEP, bio, state);
      }
    }
    // Paused means paused: the rats hold still, and you can look at them from every side.
    const live = time.speed > 0 ? dt : 0,
      alpha = this.left / STEP;
    for (const [id, rt] of minds.runtimes) views.get(id)?.update(rt, alpha, live, stage.camera, this.other);
    if (live) this.steps.update(dt, stage.camera, minds.runtimes, views);
    ui.update(dt, state);
    // Nothing is on before anybody is there to watch.
    if (this.heard) this.telly.update(dt, state);
    this.audio?.update(dt, stage.camera, state);
  }
  private hour = 0;
  private heard = false;
  /** Nobody is left out on the bed to go hungry, or to have her pups there, whatever you are busy with. */
  private onHour(): void {
    const { state, player } = this;
    this.hour = Math.floor(state.time.bio / 3600);
    for (const id in state.rats) {
      const why = homesick(state.rats[id]!, state.time.bio);
      if (!why) continue;
      player.carryHome(why);
      return;
    }
  }
  private readonly other = (id: RatId): RatView | null => this.views.get(id) ?? null;

  /** Returns whether there is a new picture. */
  draw(dt: number): boolean {
    const { stage, ui, state } = this;
    this.undrawn += dt;
    if (this.dark || this.unseen(dt)) return false;
    if (this.idle !== ui.idleDrawn) {
      this.idle = ui.idleDrawn;
      stage.setLaptopImage(ui.idleScreen);
    }
    stage.update(this.undrawn, state);
    stage.render();
    this.undrawn = 0;
    return true;
  }

  /** Reading the laptop: only a rim of still room is left round it, or, on small screens, nothing. */
  private unseen(dt: number): boolean {
    const { ui, stage } = this;
    const still = ui.laptopOpen && stage.camera.matrixWorld.equals(this.stood);
    this.stood.copy(stage.camera.matrixWorld);
    this.quiet = still ? this.quiet + dt : 0;
    return this.quiet > SETTLED && (ui.covers || this.undrawn < GLIMPSE);
  }
}
