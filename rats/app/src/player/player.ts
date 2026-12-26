/**
 * You, in the room: where you stand and look, what your hands do, and what is offered to do next.
 * Order of a frame: input, mode, camera, aim, hands, prompts.
 */
import { Vector3 } from 'three';
import { zap } from '../core/channels';
import { makeRng } from '../core/rng';
import { LIVE_SPEED, type Speed } from '../core/types';
import type {
  Bus,
  Commands,
  GameState,
  LampId,
  Minds,
  PlacedItem,
  Player,
  PlayerMode,
  RatId,
  RatView,
  Stage,
  ToolId,
  TrickId,
  Ui,
  Where,
  World,
} from '../core/types';
import type { StickVisual } from '../ui/ui';
import type { WorldExtras } from '../world/world';
import { together } from '../sim/alerts';
import { CAGE, isMaze, ownsMaze } from '../world/kinds';
import { Aim } from './aim';
import { Carrying } from './carrying';
import { curtains, door, fill, lamp, leave, lid, sign, sweep } from './chores';
import { fromEye, say, sound, until, type Ctx, type Task } from './ctx';
import type { Limb } from './hand/limb';
import { Props, type PropId } from './hand/props';
import { Eyes } from './eyes';
import { Hands } from './hands';
import { Input } from './input';
import { Mazing } from './mazing';
import type { Placed } from '../world/layout';
import { moveTo, shift } from './shifting';
import { Placing, standsOn } from './placing';
import { Prompts, CUES } from './prompts';
import { CageSpace } from './reach';
import { Lean } from './lean';
import { Rig, SEATS, clamp, facing, type Seat } from './rig';
import { Touching, within } from './touching';
import { ScreenFrame } from './screen';
import { EYE, EYE_LOW, Walker, type Steps } from './walk';

export interface PlayerOptions {
  stage: Stage;
  world: World & WorldExtras;
  bus: Bus;
  commands: Commands;
  minds: () => Minds;
  views: () => ReadonlyMap<RatId, RatView>;
  ui: () => Ui & { setScreenRect?(x: number, y: number, w: number, h: number): void };
  dom: HTMLElement;
  /** `ui.stick`: draws the thumb stick where this module puts it. */ touch: StickVisual;
}
export interface FullPlayer extends Player {
  /** Hands and textures are there. Everything but the hands works before. */
  readonly ready: Promise<void>;
  /** Rats out of the cage right now, and the way to bring them all home. */
  readonly roaming: number;
  carryHome(why?: string): void;
  /** To the show and home again with these, behind closed eyes. */
  outing(ids: readonly RatId[]): void;
  /** Close the eyes for a moment; `what` happens meanwhile. */
  blink(what: () => void): void;
  /** Whom the close view follows. */
  readonly watched: RatId | null;
  dispose(): void;
}

const AIM_EVERY = 0.05,
  PROMPT_EVERY = 0.12;
/** Where you stand when leaning in, and what the laptop's chair leaves you at. */
const AT_CAGE = -1.72,
  v = new Vector3(),
  at = new Vector3();

export class Act {
  readonly c: Ctx;
  readonly touching: Touching;
  readonly carry: Carrying;
  readonly placing: Placing;
  readonly maze: Mazing;
  readonly eyes: Eyes;
  readonly prompts = new Prompts();
  private readonly hands: Hands;
  trick: TrickId = 'come';
  crouched = false;
  fading = 0;
  private sinceAim = 1;
  private sincePrompt = 1;
  private pick: PlacedItem | null = null;
  private pickFor = 0;
  /** The nest box one asked to look into. */
  private peering: PlacedItem | null = null;
  /** The thing the pointer was last moved onto, where the pointer was then, and when. */
  private under: PlacedItem | null = null;
  private overX = 9;
  private overY = 9;
  private overAt = 0;
  /** The rat the pointer was last moved onto. One that merely runs past a resting pointer changes nothing on screen. */
  private overRat: RatId | null = null;
  /** Where one goes as soon as the hands are done. */
  private leaving: PlayerMode | null = null;
  private opened = false;
  private readonly veil: HTMLDivElement;
  /** What happens once the eyes are closed. */
  private onDark: (() => void) | null = null;
  /** It happens now. */
  private unseen = false;
  private taken = false;
  private screen: ScreenFrame;
  private slack = 0;

  constructor(
    readonly o: PlayerOptions,
    state: GameState | null,
  ) {
    const { stage, world } = o,
      walker = new Walker(stage.map, o.bus),
      act = this;
    const input = new Input(
      o.dom,
      o.touch,
      {
        grab: t => this.grab(t),
        release: () => this.release(),
        tap: t => this.tap(t),
        key: k => this.key(k),
        answers: () => this.press(false),
        press: () => void this.press(true),
        captures: () => this.c.mode === 'walk' || this.c.mode === 'sit',
        busy: () => o.ui().modal || this.c.mode === 'intro' || this.c.mode === 'laptop' || this.fading > 0,
        walks: () => this.c.mode === 'walk',
      },
      () => this.c.state?.settings.leftHanded ?? false,
    );
    // The hands arrive a moment later; until then these stand-ins are simply never shown.
    this.c = {
      stage,
      world,
      bus: o.bus,
      commands: o.commands,
      rng: makeRng(4711),
      minds: o.minds,
      views: o.views,
      ui: o.ui,
      rig: new Rig(),
      walker,
      lean: new Lean(),
      input,
      aim: new Aim(stage, world, walker.plan),
      space: new CageSpace(),
      main: null as unknown as Limb,
      off: null as unknown as Limb,
      props: new Props(world.materials),
      state: state as GameState,
      mode: 'intro',
      tool: 'hand',
      selected: null,
      clock: 0,
      bend: 0,
      follow: null,
      cover: { right: 0, bottom: 0, keys: 0 },
      watch: new Vector3(),
      enter: m => this.enter(m),
      wake: () => this.wake(),
      start: t => this.start(t),
      get busy() {
        return act.hands.busy;
      },
      suit: (at, can) => this.hands.suit(at, can),
      hand: (side, has) => this.hands.take(side, has ?? null),
      work: null,
    };
    this.touching = new Touching(
      this.c,
      id => this.start(this.carry.lift(id, true)),
      id => this.carry.beyond(id),
    );
    this.carry = new Carrying(this.c);
    this.placing = new Placing(this.c);
    this.maze = new Mazing(this.c, what => {
      if (!this.fading) this.dark(what);
    });
    this.hands = new Hands(this.c, this.touching, this.carry, this.placing, () => (this.sincePrompt = 9));
    this.eyes = new Eyes(this.c);
    this.screen = new ScreenFrame(stage);
    this.veil = document.createElement('div');
    this.veil.style.cssText = 'position:fixed;inset:0;background:#140e0a;opacity:0;pointer-events:none;transition:opacity .42s ease;z-index:1';
    this.veil.setAttribute('aria-hidden', 'true');
    o.dom.parentElement?.insertBefore(this.veil, o.dom.nextSibling);
    this.steps = { x: 0, z: 0, hurry: false, low: false, laden: false, eye: 0, watch: this.c.watch };
  }

  get ready(): Promise<void> {
    return this.hands.ready;
  }
  dispose(): void {
    this.hands.dispose();
    this.c.input.dispose();
    this.touching.dispose();
    this.placing.dispose();
    this.maze.dispose();
    this.c.props.dispose();
    this.veil.remove();
  }

  /** While time stands still nothing answers a hand, so reaching for something lets it go on, at the pace it had. */
  private wake(): void {
    const { c } = this;
    if (c.state.time.speed) return;
    c.commands.setSpeed(this.pace);
    c.ui().toast('Time goes on.', 'info');
  }
  private pace: Speed = 1;
  /** Hand work round the rats. `then` follows when it is done. */
  private start(t: Task, then: (() => void) | null = null, has: PropId | null = null): boolean {
    if (this.hands.busy || !this.hands.there) return false;
    this.wake();
    this.leaving = null;
    return this.hands.start(t, then, has);
  }

  // ─────────────────────────────── modes
  /**
   * Asked to go somewhere else: at the cage the hands finish what they are at first, or bring back what they carry; only a hand on its way to a rat
   * turns back. And nobody walks off from an arm that is still in there. True when it goes there.
   */
  go(m: PlayerMode): boolean {
    const { c, placing, carry, hands } = this;
    if (c.mode === 'lean' && m !== 'lean' && (m === 'walk' || !carry.holding)) {
      if (carry.after && !carry.holding) hands.cancel();
      if (hands.busy || hands.inside) {
        if (placing.coming) placing.coming.enough = true;
        this.wake();
        this.leaving = m;
        return true;
      }
    }
    return this.enter(m);
  }
  /** True when it goes there, now or behind the closing eyes. */
  enter(m: PlayerMode): boolean {
    const { c } = this,
      { rig, walker } = c,
      was = c.mode,
      S = c.state?.settings;
    if (m === was && m !== 'sit' && m !== 'intro') return true;
    if (m === 'laptop' && this.carry.holding) {
      c.ui().toast('Set your rat down first, then both hands are free for the laptop.');
      return false;
    }
    if (m === 'maze' && this.carry.holding) {
      c.ui().toast('Set your rat down first.');
      return false;
    }
    if (m === 'maze' && !ownsMaze(c.state)) {
      c.ui().toast('For that you need the maze kit. The shop on the laptop has one.');
      return false;
    }
    // Called away from what they were doing, the hands let go of it, and one on its way to a rat turns back: they do not work on in the cage while one
    // sits at the laptop.
    this.hands.cancel();
    // Behind closed eyes whoever is still on the board is carried home, and a board on which nothing stands is laid out and put away.
    // (While they close somebody may be about to be carried there.)
    if ((m === 'maze' || was === 'maze') && !this.unseen) {
      if (this.maze.occupied || this.onDark || !c.state.items.some(i => isMaze(i.kind))) {
        this.dark(() => {
          const carried = this.maze.occupied;
          this.enter(m);
          if (carried) c.ui().toast('Back home in the cage.', 'info');
        });
        return true;
      }
    }
    if (was === 'maze') this.maze.leave();
    if (was === 'lean' && !this.carry.holding) {
      this.placing.stop();
      if (this.hands.there) this.touching.stop();
    }
    if (was === 'lean') this.shutLids();
    if (was === 'laptop') this.opened = false;
    if (was === 'sit' && m === 'walk') {
      const s = SEATS[this.eyes.seat];
      walker.stand(s.outX, s.outZ);
      walker.yaw = rig.now.yaw;
      walker.pitch = rig.now.pitch;
    }
    c.mode = m;
    this.eyes.regard.begin(null);
    this.leaving = null;
    this.pick = this.under = this.overRat = null;
    this.overX = c.input.px;
    this.overY = c.input.py;
    this.crouched = false;
    this.sincePrompt = 9;
    this.sinceAim = 9;
    // (Or the feet would run on where they stopped when one gets up again.)
    if (was === 'walk') walker.stand(walker.pos.x, walker.pos.z);
    if (m === 'walk') {
      // (Back from the laptop one looks where one looked before.)
      if (was === 'maze') walker.pitch = -0.35;
      else if (was === 'lean') walker.pitch = clamp(rig.now.pitch, -0.5, 0.2);
      walker.height = EYE;
      // Stepping back one still looks at the cage. A narrow picture has room for the cage alone, so there one begins by facing it.
      if (was === 'lean' || (was === 'intro' && c.stage.camera.aspect < 1 && Math.hypot(CAGE.x - walker.pos.x, CAGE.z - walker.pos.z) < 2)) {
        facing(LOOK, walker.eye(v, true), at.set(CAGE.x + 0.05, CAGE.y + 0.22, CAGE.z));
        walker.yaw = LOOK.yaw;
        walker.pitch = LOOK.pitch;
      }
    } else if (m === 'lean') {
      this.eyes.enter(was === 'walk' ? walker.pos.z : CAGE.z);
      walker.stand(AT_CAGE, clamp(walker.pos.z, CAGE.z - 0.25, CAGE.z + 0.35));
    } else if (m === 'sit') {
      const s = SEATS[this.eyes.seat];
      v.set(s.x, s.y, s.z);
      // One sits down beside a rat to be with it; otherwise the cage is what one looks at.
      const id = this.eyes.regard.beside(c, v);
      facing(LOOK, v, id ? c.minds().runtimes.get(id)!.body.pos : at.set(s.lookX, s.lookY, s.lookZ));
      walker.yaw = LOOK.yaw;
      walker.pitch = LOOK.pitch;
      this.eyes.settle(id);
    } else if (m === 'maze') {
      this.maze.enter();
    }
    // Clothes rustle when one sits down, on the bed or before the laptop.
    if (m === 'sit' || (m === 'laptop' && was !== 'sit')) sound(c, 'rustle', c.stage.camera.position, 0.5, 'fabric');
    this.look(0);
    rig.begin(S?.reducedMotion ?? false);
    c.input.letGo();
    if (m === 'walk' || m === 'sit') {
      if (was !== 'intro') c.input.capture();
    } else c.input.free();
    return true;
  }
  /** Up and away; from the cage only when the roof of the nest box is shut again. */
  stepBack(): void {
    const { c } = this,
      up = c.mode === 'lean' && c.state.items.find(i => i.lid);
    if (up && this.start(lid(c, up, false))) this.leaving = 'walk';
    else this.go('walk');
  }
  /** Nobody leaves a nest standing open in the draught. */
  private shutLids(): void {
    const { c } = this;
    this.away = 0;
    this.peering = null;
    for (const i of c.state.items) if (i.lid) c.world.setLid(i.id, false, c.state);
  }
  /** Seconds since the last look at the lids, away from the cage: one may have waited for a rat to climb off it, and opened only then. */
  private away = 0;
  /** The view for this moment. It keeps back from the wire while hands are at work, shows the whole cage for work on the whole cage, and goes in to the place where a hand brushes it. */
  private look(dt: number): void {
    const { c, touching, carry, placing } = this,
      busy = this.hands.bound || touching.lying || c.tool !== 'hand';
    this.eyes.aim(
      dt,
      busy || !!placing.now,
      !!placing.now || !!carry.holding || (c.tool === 'broom' && !c.work),
      carry.after ?? touching.company,
      this.hands.bound && this.hands.there ? c.main.side : 0,
      touching.offering,
      this.nest(),
    );
    if (c.mode === 'maze') this.maze.frame(c.rig.want, c.stage.camera.aspect, dt);
  }
  /** The nest box whose lid is up and into which one looks, unless hands need the picture for something else. */
  private nest(): string | null {
    const { c, carry, placing } = this,
      i = this.peering;
    return i?.lid && c.mode === 'lean' && !placing.now && !carry.holding && !carry.after && c.tool !== 'broom' ? i.id : null;
  }
  sit(s: Seat): void {
    this.eyes.seat = s;
    this.enter('sit');
  }

  // ─────────────────────────────── input
  private grab(touch: boolean): boolean {
    const { c } = this;
    if (c.mode === 'maze') {
      this.maze.press();
      return true;
    }
    if (!this.hands.there) return false;
    this.cast();
    this.taken = false;
    const a = c.aim;
    if (this.placing.now) return touch || !c.input.locked;
    if (this.hands.busy || this.carry.holding) return false;
    if (c.tool === 'treat' && touch && c.mode === 'lean' && a.zone === 'cage') return true;
    if (c.tool === 'hand' && a.kind === 'rat' && a.rat) {
      const why = this.touching.canPet(a.rat);
      if (!why || why === 'home') {
        this.hands.hold(a.rat);
        return true;
      }
    }
    return false;
  }
  private release(): void {
    if (this.c.mode === 'maze') this.maze.lift();
    else if (this.hands.letGo()) this.taken = true;
  }

  /** A click with the pointer still free: the cage, the laptop or a lamp answers instead of the click only catching the mouse. `act`: it does. */
  private press(act: boolean): boolean {
    const { c } = this;
    if (this.carry.holding || this.hands.busy) return false;
    this.cast(true);
    const { kind, rat, lamp } = c.aim,
      cage = kind === 'cage' || kind === 'door' || (kind === 'rat' && c.state.rats[rat!]?.where === 'cage');
    if (!lamp && kind !== 'laptop' && !cage) return false;
    if (!act) return true;
    if (lamp) this.switchLamp(lamp);
    else this.enter(cage ? 'lean' : 'laptop');
    return true;
  }

  private tap(touch: boolean): void {
    const { c } = this;
    if (c.mode === 'maze') return;
    if (this.taken) {
      this.taken = false;
      return;
    }
    this.cast();
    const a = c.aim;
    if (this.placing.now) {
      if (!touch) this.placeHere();
      return;
    }
    // With the clicker in hand every press on the cage or on a rat is a click. The first one on a rat also says whom it is for.
    if (c.tool === 'clicker' && (c.mode === 'lean' || a.kind === 'rat')) {
      c.selected ??= a.rat;
      this.click();
      return;
    }
    // (A quick finger can be gone again before a frame has seen it.)
    if (touch && c.tool === 'treat' && c.mode === 'lean') this.touching.show();
    if (a.kind === 'rat' && a.rat) {
      const id = a.rat;
      // (With a treat in hand it says who may have it, again and again.)
      c.selected = c.selected === id && c.tool !== 'treat' ? null : id;
      return;
    }
    if (c.mode === 'lean') {
      if (this.carry.holding) return;
      if (a.kind === 'door') {
        this.toggleDoor();
        return;
      }
      if (a.kind === 'item' && a.item && a.item.kind !== 'treat' && a.item.kind !== 'nesting') {
        // A second press on a nest box looks inside.
        if (this.pick === a.item && a.item.kind === 'nestBox' && c.state.housing.doorOpen) {
          this.lid(a.item);
          return;
        }
        this.pick = a.item;
        this.pickFor = 6;
        this.sincePrompt = 9;
        return;
      }
      // (Hands at work are not laid down meanwhile: they may come out of it with a rat.)
      if (c.tool === 'hand' && a.zone === 'cage' && !this.hands.busy) {
        v.copy(a.spot);
        if (c.state.housing.doorOpen) this.touching.lay(v, true);
        else this.openAndLay(v.clone());
      }
      return;
    }
    if ((c.mode !== 'walk' && c.mode !== 'sit') || this.hands.busy) return;
    this.prompts.build(this);
    if (!this.carry.holding && c.tool === 'hand' && a.kind !== 'rat' && a.zone && a.zone !== 'cage' && within(c, a.spot) && this.carry.roaming()) {
      this.touching.lay(a.spot, false);
      return;
    }
    this.prompts.fire('E');
  }
  private openAndLay(p: Vector3): void {
    const { c } = this,
      open = function* (): Task {
        yield* door(c, true);
        yield* until(() => c.main.away, 0.25);
      };
    this.start(open(), () => this.touching.lay(p, true));
  }

  private key(code: string): void {
    const { c } = this;
    if (!c.state) return;
    if (code === 'Escape' || code === 'KeyX') {
      if (code === 'Escape' && c.ui().modal) return;
      if (this.placing.coming) this.placing.coming.enough = true;
      else if (this.placing.now) this.placing.stop();
      else if (this.touching.lying && code === 'Escape') this.touching.takeBack();
      else if (this.hands.busy) {
        this.wake();
        this.leaving = c.mode !== 'walk' ? 'walk' : null;
      } else if (code === 'KeyX' && this.prompts.fire('X')) return;
      else if (c.mode !== 'walk') this.stepBack();
      return;
    }
    if (code === 'KeyQ') {
      this.click();
      return;
    }
    if (code === 'KeyC' && c.mode === 'walk') {
      this.crouch(!this.crouched);
      return;
    }
    const m = /^Key([ERFCH])$/.exec(code);
    if (m) {
      this.cast();
      this.prompts.build(this);
      this.prompts.fire(m[1]!);
    }
  }
  /** The rat one would crouch down to: the one looked at, else one at one's feet. */
  below(): RatId | null {
    const { rat } = this.c.aim;
    return rat && this.c.state.rats[rat]?.where === 'floor' ? rat : this.atYourFeet();
  }
  crouch(on: boolean): void {
    const { c } = this,
      id = on ? this.below() : null;
    this.eyes.regard.begin(id);
    if (id) c.watch.copy(c.minds().runtimes.get(id)!.body.pos);
    else if (c.aim.kind && c.aim.distance < 3) c.watch.copy(c.aim.point);
    else fromEye(c, 0, -0.3, 4, c.watch);
    this.crouched = on;
    this.sincePrompt = 9;
  }
  setTool(t: ToolId): void {
    const { c } = this;
    if (c.tool === t || this.placing.coming) return;
    this.touching.endStroke();
    this.touching.takeBack();
    c.tool = t;
    this.placing.stop();
    this.sincePrompt = 9;
  }

  // ─────────────────────────────── things to do
  toggleDoor(): void {
    const { c } = this,
      open = !c.state.housing.doorOpen;
    if (this.carry.holding) return void this.start(this.carry.oneHanded(open ? 1 : -1, door(c, open, true)));
    // (Never shut on an arm that is still at work in there.)
    if (!this.start(door(c, open)) && !this.hands.busy) c.world.setDoor(open, c.state);
  }
  refill(i: PlacedItem): void {
    this.start(fill(this.c, i));
  }
  sweep(): void {
    this.start(sweep(this.c), null, this.c.tool === 'broom' && this.c.state.housing.doorOpen ? 'brush' : null);
  }
  switchLamp(id: LampId): void {
    const { c } = this;
    if (this.hands.there && !this.carry.holding) this.hands.start(lamp(c, id, c.aim.point));
    else c.commands.setLamp(id, !c.state.room.lamps[id]);
  }
  /** With the remote: on, `by` channels further, or off. */
  tv(by: number | null): void {
    const { commands, state } = this.c;
    commands.setTv(by !== null, by ? zap(state.room.tv.channel, by) : undefined);
  }
  drapes(): void {
    const { c } = this;
    this.hands.start(curtains(c, !this.carry.holding));
  }
  moveItem(i: PlacedItem): void {
    if (this.hands.busy) return;
    this.pick = this.under = null;
    this.touching.stop();
    this.placing.begin(i);
    this.sincePrompt = 9;
  }
  placeHere(): void {
    const { c, placing } = this,
      { now, goal } = placing;
    if (!now || placing.coming || this.hands.busy) return;
    if (typeof goal === 'string') {
      say(c, goal);
      return;
    }
    this.shiftIt(now, goal, () => placing.confirm());
  }
  /** The hand does it when one hand can. What takes two, or room that is not there, is done behind closed eyes. */
  private shiftIt(i: PlacedItem, to: Placed | null, atOnce: () => string | null): void {
    const { c, placing } = this,
      job = shift(),
      then = (): void => {
        if (!job.awkward) placing.stop();
        else
          this.dark(() => {
            say(c, atOnce());
            placing.stop();
          });
      };
    this.pick = this.under = null;
    if (!to) placing.leave();
    c.suit(v.set(i.x, i.y + 0.05, i.z));
    if (this.start(moveTo(c, i, to, job), then)) placing.coming = job;
    else {
      say(c, atOnce());
      placing.stop();
    }
    this.sincePrompt = 9;
  }
  putAway(id: string): void {
    const { c } = this,
      i = c.state.items.find(o => o.id === id);
    if (!i || this.placing.coming || this.hands.busy || !say(c, c.commands.check(id, null))) return;
    this.shiftIt(i, null, () => {
      sound(c, 'lift', v.set(i.x, i.y, i.z), 0.6, standsOn(c, i.kind, i.zone, v));
      return c.commands.store(id);
    });
  }
  leaveTreat(): void {
    if (!this.hands.busy) this.start(leave(this.c, this.touching.leaves(v)), null, 'treat');
  }
  /** Lift the roof of a nest box, or close it again. */
  lid(i: PlacedItem): void {
    const { c } = this,
      open = !i.lid;
    this.wake();
    // (Pressed once more while a hand is at it: that hand brings it to its end.)
    if (this.hands.busy) return;
    this.pick = i;
    this.pickFor = 6;
    // One who has a lid lifted wants to see what is under it.
    this.peering = open ? i : null;
    if (!this.start(lid(c, i, open))) say(c, c.world.setLid(i.id, open, c.state));
    this.sincePrompt = 9;
  }
  chosen(): PlacedItem | null {
    // Looking into a nest box, that is what the buttons are about until something else is picked.
    return this.c.tool === 'hand' ? (this.pick ?? this.under ?? (this.nest() ? this.peering : null)) : null;
  }
  /** The view follows the rats, so things drift past under a pointer that rests: only one it was moved onto counts, and only for a while. */
  private hover(): void {
    const { aim, input, clock, state, mode } = this.c,
      { item } = aim;
    if (Math.hypot(input.px - this.overX, input.py - this.overY) > 0.006) {
      this.overX = input.px;
      this.overY = input.py;
      this.overAt = clock;
      this.under = !input.touch && aim.kind === 'item' && item && item.kind !== 'treat' && item.kind !== 'nesting' ? item : null;
      this.overRat = aim.rat;
    }
    if (this.overRat && (mode !== 'lean' || clock - this.overAt > 9)) this.overRat = null;
    if (this.under && (mode !== 'lean' || clock - this.overAt > 9 || !state.items.includes(this.under))) this.under = null;
  }
  /** The rat in the cage that the buttons are about: the chosen one, else the one pointed at. */
  about(): RatId | null {
    const { selected, state } = this.c;
    for (const id of [selected, this.overRat]) if (id && state.rats[id]?.where === 'cage') return id;
    return null;
  }
  /** The closed nest box that a rat is in, or null. */
  den(id: RatId): PlacedItem | null {
    const rt = this.c.minds().runtimes.get(id),
      at = rt && this.touching.home(rt.body.pos);
    return (at?.kind === 'nestBox' && this.c.state.items.find(i => i.id === at.item.id && !i.lid)) || null;
  }
  /** Within a few steps of the cage and turned to it, more or less. */
  beforeCage(): boolean {
    const { pos, yaw } = this.c.walker,
      x = CAGE.x - pos.x,
      z = CAGE.z - pos.z,
      d = Math.hypot(x, z);
    return d < 1.9 && -x * Math.sin(yaw) - z * Math.cos(yaw) > d * 0.82;
  }
  /** The nearest rat on the floor close by that one would see from down there: standing upright it is a long way down to it. */
  atYourFeet(): RatId | null {
    const { walker, aim, minds } = this.c,
      { x, y, z } = walker.pos;
    let who: RatId | null = null,
      least = 1.7;
    v.set(x, y + EYE_LOW, z);
    for (const [id, { rat, body }] of minds().runtimes) {
      const d = Math.hypot(body.pos.x - x, body.pos.z - z);
      if (rat.where !== 'floor' || d >= least || !aim.open(v, at.copy(body.pos).setY(body.pos.y + 0.04))) continue;
      who = id;
      least = d;
    }
    return who;
  }
  nearCage(): boolean {
    const p = this.c.walker.pos;
    return Math.hypot(p.x + 1.75, p.z - CAGE.z) < 0.55 && Math.cos(this.c.walker.yaw - Math.PI / 2) > 0.7;
  }

  setDown(zone: Where): void {
    const { c } = this;
    if (!this.carry.holding) return;
    const spot =
      zone === 'cage'
        ? c.mode === 'lean' && c.aim.zone === 'cage'
          ? c.aim.spot.clone()
          : new Vector3(CAGE.x1 - 0.17, c.space.floor, CAGE.z)
        : c.aim.spot.clone();
    if (zone === 'cage' && c.mode !== 'lean') this.enter('lean');
    this.start(this.putDown(zone, spot));
  }
  private *putDown(zone: Where, spot: Vector3): Task {
    const { c } = this;
    if (zone === 'cage') {
      yield* until(() => c.rig.arrived > 0.7, 1.5);
      if (!c.state.housing.doorOpen) return yield* this.carry.oneHanded(1, door(c, true, true), this.carry.down(zone, spot));
    }
    yield* this.carry.down(zone, spot);
  }

  click(): void {
    const { c } = this;
    if (!c.state || c.mode === 'intro' || c.mode === 'laptop') return;
    this.wake();
    if (!this.hands.click(v)) fromEye(c, 0.15, -0.2, 0.35, v);
    c.minds().stimulus({ kind: 'click', pos: v });
    c.bus.emit('sound', { id: 'clicker', pos: [v.x, v.y, v.z], gain: 0.8, pitch: 1 });
  }
  cue(t: TrickId): void {
    const { c } = this;
    if (!c.state || c.mode === 'laptop' || c.mode === 'intro') return;
    this.wake();
    // The one asked for last is the one the button repeats.
    this.trick = t;
    this.sincePrompt = 9;
    const to = c.selected ?? c.aim.rat ?? this.carry.shoulder ?? this.carry.holding;
    fromEye(c, 0, -0.15, 0.3, v);
    c.minds().stimulus({ kind: 'sound', what: 'voice', pos: v, loud: 0.35, byPlayer: true });
    c.minds().stimulus(to ? { kind: 'cue', trick: t, pos: v, to } : { kind: 'cue', trick: t, pos: v });
    this.hands.sign(hand => sign(c, t, hand));
  }
  nextTrick(): void {
    this.trick = CUES[(CUES.indexOf(this.trick) + 1) % CUES.length]!;
    this.sincePrompt = 9;
  }
  /** A short closing of the eyes while everyone is carried back. */
  home(said?: string): void {
    const { carry, maze } = this;
    if (this.fading || (!carry.roaming() && !carry.holding && !carry.shoulder && !maze.occupied)) return;
    this.dark(() => {
      // (Not before one's eyes, and whoever a hand is just lifting goes home first: it would drop out of it.)
      const n = carry.bringHome();
      this.hands.cancel();
      if (n) this.c.ui().toast(said ?? (n > 1 ? 'Everyone is back in the cage.' : 'Back home in the cage.'), 'info');
    });
  }
  /** When days fly past nobody looks after a rat that sits on the bed or in the maze: everyone goes home first. */
  private keepHome(speed: Speed): void {
    if (speed > LIVE_SPEED && !this.fading) this.home('At this pace everyone is better off in the cage.');
  }
  /** From the laptop straight to the board, where somebody is let run. */
  runMaze(id: RatId): void {
    this.dark(() => {
      this.enter('maze');
      this.maze.begin(id);
    });
  }
  outing(ids: readonly RatId[]): void {
    const who = together(ids.map(id => this.c.state.rats[id]?.name ?? ''));
    this.dark(() => {
      // (Hands that just had one of them are done with it: else they would wait for it for ever.)
      const had = ids.some(id => /hand|shoulder/.test(this.c.state.rats[id]?.where ?? ''));
      for (const id of ids) this.carry.sendHome(id);
      if (had) this.hands.cancel();
      this.c.ui().toast(`You took ${who} to the show in the village hall, and home again.`, 'info');
    });
  }
  /** Closes the eyes for a moment; `what` happens meanwhile. */
  dark(what: () => void): void {
    const first = this.onDark;
    if (first) {
      // They close already: one after the other, then.
      this.onDark = () => {
        first();
        what();
      };
      return;
    }
    this.fading = 1.25;
    this.onDark = what;
    this.veil.style.opacity = '1';
    this.c.input.letGo();
  }

  // ─────────────────────────────── every frame
  private cast(pointer = false): void {
    const { c } = this,
      i = c.input;
    this.sinceAim = 0;
    const free = pointer || c.mode === 'lean' || c.mode === 'maze' || i.touch || (!i.locked && i.pressed);
    c.aim.cast(
      free ? i.px : 0,
      free ? i.py : 0,
      c.state,
      c.minds(),
      c.views(),
      c.mode === 'lean',
      this.slack,
      this.carry.holding,
      this.carry.shoulder,
      c.tool === 'hand',
    );
    this.hover();
  }

  update(dt: number, state: GameState): void {
    const { c } = this,
      { input, walker, rig } = c,
      first = c.state !== state;
    c.state = state;
    c.clock += dt;
    if (state.time.speed) this.pace = state.time.speed <= LIVE_SPEED ? state.time.speed : LIVE_SPEED;
    this.keepHome(state.time.speed);
    const S = state.settings;
    if (first) {
      walker.stand(state.player.pos[0], state.player.pos[2]);
      walker.yaw = state.player.yaw;
      walker.pitch = state.player.pitch;
    }
    this.hands.choose();
    c.space.sync(c.world.version, state);
    if (this.fading > 0) {
      const was = this.fading;
      this.fading -= dt;
      if (was > 0.7 && this.fading <= 0.7) {
        const what = this.onDark;
        this.onDark = null;
        this.unseen = true;
        what?.();
        this.unseen = false;
        this.veil.style.opacity = '0';
      }
      if (this.fading <= 0) this.fading = 0;
    }
    // Turning the view; backing away from the cage or the maze board stands one up again.
    let zoom = input.zoom + (input.z ? input.z * dt * 0.7 : 0);
    if (this.placing.now && input.zoom) {
      this.placing.turn(Math.sign(input.zoom));
      zoom -= input.zoom;
    }
    const back = this.eyes.turn(dt, S, zoom);
    if (back && !this.hands.busy) this.leaning += Math.abs(zoom);
    else if (c.mode === 'maze' && input.z < 0 && !this.placing.now && !c.minds().mazeRat) this.leaning += dt;
    else if ((zoom > 0 && c.mode === 'lean') || c.mode === 'walk' || (c.mode === 'maze' && !input.z)) this.leaning = 0;
    if (this.leaning > 0.35 && c.mode !== 'sit') {
      this.leaning = 0;
      this.go('walk');
    }
    if (c.mode === 'walk') {
      // (Getting up from the laptop the eyes are still on their way to where the feet stand: these wait for them.)
      const go = !this.hands.far && !this.fading && !c.ui().modal && !(this.hands.busy && (c.bend || !state.time.speed)) && !this.carry.still;
      const g = this.steps;
      g.x = go ? input.x : 0;
      g.z = go ? input.z : 0;
      g.hurry = input.hurry;
      g.low = this.crouched || c.bend > 0;
      g.eye = this.crouched ? Math.min(c.bend, EYE_LOW) : c.bend;
      g.laden = !!this.carry.holding;
      walker.move(dt, g, c.minds());
      state.player.pos[0] = walker.pos.x;
      state.player.pos[1] = walker.pos.y;
      state.player.pos[2] = walker.pos.z;
      state.player.yaw = walker.yaw;
      state.player.pitch = walker.pitch;
    } else if (c.mode === 'sit' && (input.z < -0.5 || input.z > 0.5) && !this.hands.busy) {
      if ((this.leaning += dt) > 0.25) {
        this.leaning = 0;
        this.enter('walk');
      }
    }
    input.take();
    this.look(dt);
    rig.update(dt, c.stage.camera, state.housing, c.mode === 'lean');
    // Laptop: the page opens as soon as the screen fills the view, and closing it by any way stands you up again.
    const ui = this.o.ui();
    if (c.mode === 'laptop') {
      if (!this.opened && rig.arrived > 0.82) {
        this.opened = true;
        // A finger on the trackpad wakes the screen.
        c.bus.emit('sound', { id: 'key', pos: null, gain: 1, pitch: 1 });
        ui.openLaptop();
      } else if (this.opened && !ui.laptopOpen) this.enter('walk');
      if (rig.arrived > 0.5) this.screen.send(ui);
    } else if (ui.laptopOpen && c.mode !== 'intro' && !this.fading) {
      if (this.carry.holding) this.dropGently();
      this.enter('laptop');
      this.opened = true;
    }
    this.slack = input.touch ? 0.05 : c.mode === 'lean' ? 0.02 : 0.03;
    // (Whoever one looked at may have died or moved out since.)
    const gone = !!c.aim.rat && !state.rats[c.aim.rat];
    if (((this.sinceAim += dt) > AIM_EVERY || gone) && c.mode !== 'laptop' && c.mode !== 'intro') this.cast();
    if (c.mode !== 'lean' && (this.away += dt) > 1) this.shutLids();
    this.pickFor = Math.max(0, this.pickFor - dt);
    if (this.pick && (!this.pickFor || !state.items.includes(this.pick))) this.pick = null;
    if (this.peering && !state.items.includes(this.peering)) this.peering = null;
    if (c.selected && !state.rats[c.selected]) c.selected = null;
    const { busy } = this.hands;
    this.hands.update(dt, !!this.leaving);
    if (c.mode === 'maze') this.maze.update(dt);
    if (this.leaving && !busy && !this.hands.inside) {
      // (Once: with a rat in the hands the laptop has to wait, and that is said one time.)
      const to = this.leaving;
      this.leaving = null;
      this.enter(to);
    }
    this.eyes.depth(dt, this.carry.holding);
    if ((this.sincePrompt += dt) > PROMPT_EVERY) {
      this.sincePrompt = 0;
      this.prompts.build(this);
    }
  }
  private leaning = 0;
  private readonly steps: Steps;
  private dropGently(): void {
    const { c } = this,
      id = this.carry.holding!;
    this.hands.cancel();
    if (this.carry.shoulder || c.state.rats[id]!.trust < 0.66) this.carry.bringHome();
    else {
      this.carry.mount();
    }
  }
}
const LOOK = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 };

export function createPlayer(o: PlayerOptions): FullPlayer {
  const a = new Act(o, null),
    { c } = a;
  return {
    get mode() {
      return c.mode;
    },
    get tool() {
      return c.tool;
    },
    get holding() {
      return a.carry.holding;
    },
    get shoulder() {
      return a.carry.shoulder;
    },
    get selected() {
      return c.selected;
    },
    get trick() {
      return a.trick;
    },
    get roaming() {
      return c.state ? a.carry.roaming() : 0;
    },
    ready: a.ready,
    setTool: t => a.setTool(t),
    select: id => {
      c.selected = id;
    },
    enter: m => a.go(m),
    cue: t => a.cue(t),
    click: () => a.click(),
    update: (dt, s) => a.update(dt, s),
    get runsShown() {
      return a.maze.showing;
    },
    showRuns: runs => a.maze.showRuns(runs),
    runMaze: id => a.runMaze(id),
    carryHome: why => a.home(why),
    outing: ids => a.outing(ids),
    blink: what => a.dark(what),
    get watched() {
      return c.mode === 'lean' ? a.eyes.watching.who : null;
    },
    dispose: () => a.dispose(),
  };
}
