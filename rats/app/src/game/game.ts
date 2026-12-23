/**
 * The running game: owns the state and the order in which everything happens in a frame.
 * Player and camera first, then fixed simulation steps, then what is drawn, heard and written on screen.
 */
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createAudio } from '../audio/audio';
import { hash32, makeRng } from '../core/rng';
import { LIVE_SPEED, type Audio, type Bus, type Commands, type GameState, type Minds, type QualityLevel, type Rat, type RatFactory, type RatId, type RatView, type Stage, type World } from '../core/types';
import { createMinds } from '../mind/minds';
import { createPlayer, type FullPlayer } from '../player/player';
import { createStage } from '../render/stage';
import { loadRatFactory } from '../rig/model';
import { advance, timeAway } from '../sim/care';
import { createCommands } from '../sim/commands';
import { morphOf } from '../sim/lifecycle';
import { createUi, type GameUi } from '../ui/ui';
import { createWorld, type WorldExtras } from '../world/world';
import { Footsteps } from './footsteps';

const STEP = 1 / 60, LONGEST = 0.1;

export interface GameOptions {
  canvas: HTMLCanvasElement; uiRoot: HTMLElement; bus: Bus; state: GameState; /** From a save: catch up on the time away first. */ returning: boolean;
  onProgress(share: number, text?: string): void;
  onExport(): string; onImport(text: string): Promise<string | null>; onNewGame(): void;
}

export class Game {
  readonly views = new Map<RatId, RatView>();
  private readonly steps: Footsteps;
  private readonly rng;
  private left = 0; private last = 0; private running = false; private idle = 0;

  private constructor(
    readonly bus: Bus, readonly state: GameState, readonly stage: Stage, readonly world: World & WorldExtras, readonly factory: RatFactory,
    readonly minds: Minds, readonly commands: Commands, readonly ui: GameUi, readonly player: FullPlayer, readonly audio: Audio,
    /** What happened while the player was away, in a few sentences. */ readonly news: readonly string[],
  ) {
    this.steps = new Footsteps(bus);
    this.rng = makeRng(hash32(`day ${state.seed} ${Math.floor(state.time.bio)}`));
  }

  static async load(o: GameOptions): Promise<Game> {
    const { bus, state } = o, audio = createAudio(bus);
    // Commands first: they write down the alerts that catching up on time away may raise.
    const commands = createCommands(() => state, bus, makeRng(hash32(`shop ${state.seed} ${state.next}`)), () => Date.now());
    const news = o.returning ? timeAway(state, Date.now(), makeRng(hash32(`away ${state.seed} ${state.time.bio}`)), bus).lines : [];
    const stage = await createStage(o.canvas, { quality: state.settings.quality, onProgress: p => o.onProgress(0.6 * p, 'Opening the curtains') });
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const fit = (): void => stage.resize(innerWidth, innerHeight, devicePixelRatio);
    fit(); addEventListener('resize', fit);

    o.onProgress(0.62, 'Filling the water bottle');
    const world = await createWorld({
      map: stage.map, bus, rng: makeRng(hash32(`world ${state.seed}`)), bedding: state.housing.bedding,
      loadModel: async url => (await loader.loadAsync(url)).scene,
    });
    world.setQuality(stage.quality); world.sync(state); stage.scene.add(world.root);

    o.onProgress(0.72, 'Waking the rats');
    const factory = await loadRatFactory({ renderer: stage.renderer, envMap: () => stage.scene.environment, quality: stage.quality, onProgress: p => o.onProgress(0.72 + 0.18 * p) });
    const rng = makeRng(hash32(`mind ${state.seed} ${Math.floor(state.time.bio)}`));
    const minds = createMinds({ world, bus, rng, morphOf, playerPos: v => v.copy(stage.camera.position) });
    const portrait = (r: RatId | Rat, size: number): Promise<string> => {
      const rat = typeof r === 'string' ? state.rats[r] : r;
      return rat ? factory.portrait(rat, morphOf(rat, state.time.bio), size) : Promise.reject(new Error('That rat has left.'));
    };
    // The interface and the player need each other; both only look the other up once running.
    let player: FullPlayer | null = null;
    const ui = createUi({ root: o.uiRoot, bus, commands, getState: () => state, portrait, player: () => player!, minds: () => minds, onExport: o.onExport, onImport: o.onImport, onNewGame: o.onNewGame });
    const game: { views: ReadonlyMap<RatId, RatView> } = { views: new Map() };
    player = createPlayer({ stage, world, bus, commands, minds: () => minds, views: () => game.views, ui: () => ui, dom: stage.renderer.domElement, touch: ui.stick });

    const g = new Game(bus, state, stage, world, factory, minds, commands, ui, player, audio, news);
    game.views = g.views;
    g.listen();
    o.onProgress(0.92, 'Washing hands');
    await player.ready;
    g.warm();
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
    bus.on('born', () => bus.emit('sound', { id: 'birth', pos: null, gain: 0.6, pitch: 1 }));
    stage.on('quality', (q: QualityLevel) => { factory.setQuality(q); world.setQuality(q); });
    stage.setLaptopImage(ui.idleScreen);
  }

  private syncRats(): void {
    const { state, minds, views, stage, factory } = this;
    minds.sync(state);
    for (const [id, v] of views) if (!state.rats[id]) { stage.scene.remove(v.root); v.dispose(); views.delete(id); }
    for (const [id, rt] of minds.runtimes) if (!views.has(id)) { const v = factory.create(rt.rat, rt.morph); stage.scene.add(v.root); views.set(id, v); }
  }

  /** Draws a few frames behind the loading screen, so shaders and shadow maps are ready before anyone looks. */
  private warm(): void { for (let i = 0; i < 4; i++) { this.simulate(STEP); this.draw(0.2); } }

  /** The way in is open: hand over control. */
  begin(): void { this.audio.unlock(); this.ui.begin(); this.player.enter('walk'); }

  start(): void {
    if (this.running) return;
    this.running = true; this.last = performance.now();
    this.stage.renderer.setAnimationLoop(now => this.frame(now));
  }
  stop(): void { this.running = false; this.stage.renderer.setAnimationLoop(null); }

  private frame(now: number): void {
    const ms = now - this.last; this.last = now;
    const dt = Math.min(LONGEST, Math.max(0, ms / 1000));
    this.simulate(dt); this.draw(dt); this.stage.frame(ms, this.state);
  }

  simulate(dt: number): void {
    const { state, minds, world, views, player, ui, stage } = this, { time } = state;
    player.update(dt, state);
    if (time.speed > 0) {
      this.left += dt;
      while (this.left >= STEP) {
        this.left -= STEP;
        const bio = STEP * time.speed;
        advance(state, bio, this.rng, this.bus, time.speed <= LIVE_SPEED);
        world.update(STEP, state);
        minds.step(STEP, bio, state);
      }
    }
    // Paused means paused: the rats hold still, and you can look at them from every side.
    const live = time.speed > 0 ? dt : 0, alpha = this.left / STEP;
    for (const [id, rt] of minds.runtimes) views.get(id)?.update(rt, alpha, live, stage.camera, this.other);
    if (live) this.steps.update(dt, stage.camera, minds.runtimes, views);
    ui.update(dt, state);
    this.audio.update(dt, stage.camera, state);
  }
  private readonly other = (id: RatId): RatView | null => this.views.get(id) ?? null;

  draw(dt: number): void {
    const { stage, ui, state } = this;
    if ((this.idle -= dt) <= 0) { this.idle = 2; stage.setLaptopImage(ui.idleScreen); }
    stage.update(dt, state);
    stage.render();
  }
}
