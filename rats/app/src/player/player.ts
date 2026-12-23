/**
 * You, in the room: where you stand and look, what your hands do, and what is offered to do next.
 * Order of a frame: input, mode, camera, aim, hands, prompts.
 */
import { Vector3 } from 'three';
import { makeRng } from '../core/rng';
import type { Bus, Commands, GameState, ItemKind, LampId, Minds, PlacedItem, Player, PlayerMode, RatId, RatView, Stage, ToolId, TrickId, Ui, Where, World } from '../core/types';
import type { StickVisual } from '../ui/ui';
import type { WorldExtras } from '../world/world';
import { CAGE } from '../world/kinds';
import { Aim } from './aim';
import { Carrying } from './carrying';
import { curtains, door, fill, lamp, sign, sweep } from './chores';
import { fromEye, level, say, until, wait, type Ctx, type Task } from './ctx';
import { Limb, POINT } from './hand/limb';
import { loadHand } from './hand/model';
import { Props } from './hand/props';
import { Input } from './input';
import { Mazing } from './mazing';
import { ITEM_NAME, Placing } from './placing';
import { Prompts, CUES } from './prompts';
import { CageSpace } from './reach';
import { Lean, Rig, SEATS, clamp, facing, fovFor, introView, mazeView, smooth, type Seat } from './rig';
import { Touching, corner, within } from './touching';
import { ScreenFrame } from './screen';
import { EYE, EYE_LOW, Walker, type Steps } from './walk';

export interface PlayerOptions {
  stage: Stage; world: World & WorldExtras; bus: Bus; commands: Commands; minds: () => Minds; views: () => ReadonlyMap<RatId, RatView>; ui: () => Ui & { setScreenRect?(x: number, y: number, w: number, h: number): void };
  dom: HTMLElement; /** `ui.stick`: draws the thumb stick where this module puts it. */ touch: StickVisual;
}
export interface FullPlayer extends Player {
  /** Hands and textures are there. Everything but the hands works before. */
  readonly ready: Promise<void>;
  /** Start setting something from the cupboard down in the cage or on the maze board, with a ghost to aim. */
  placeItem(kind: ItemKind, variant?: number): void;
  /** Rats out of the cage right now, and the way to bring them all home. */
  readonly roaming: number; carryHome(): void;
  dispose(): void;
}

const SENSE = 0.0021, AIM_EVERY = 0.05, PROMPT_EVERY = 0.12;
/** Where you stand when leaning in, and what the laptop's chair leaves you at. */
const AT_CAGE = -1.72, v = new Vector3(), at = new Vector3();

export class Act {
  readonly c: Ctx; readonly touching: Touching; readonly carry: Carrying; readonly placing: Placing; readonly maze: Mazing; readonly prompts = new Prompts(); readonly ready: Promise<void>;
  trick: TrickId = 'come'; crouched = false; fading = 0; private seat: Seat = 'bed'; private task: Task | null = null; private sinceAim = 1; private sincePrompt = 1; private pick: PlacedItem | null = null; private pickFor = 0; private opened = false; private readonly veil: HTMLDivElement; private onDark: (() => void) | null = null; private focus = 0; private offUp = 0; private pressed = 0; private taken = false; private screen: ScreenFrame; private dead = false; private hands: { dispose(): void } | null = null; private slack = 0;

  constructor(readonly o: PlayerOptions, state: GameState | null) {
    const { stage, world } = o, walker = new Walker(stage.map, o.bus), act = this;
    const input = new Input(o.dom, o.touch, { grab: t => this.grab(t), release: () => this.release(), tap: t => this.tap(t), key: k => this.key(k), captures: () => this.c.mode === 'walk' || this.c.mode === 'sit', busy: () => o.ui().modal || this.c.mode === 'intro' || this.c.mode === 'laptop' || this.fading > 0, walks: () => this.c.mode === 'walk' }, () => this.c.state?.settings.leftHanded ?? false);
    // The hands arrive a moment later; until then these stand-ins are simply never shown.
    this.c = {
      stage, world, bus: o.bus, commands: o.commands, rng: makeRng(4711), minds: o.minds, views: o.views, ui: o.ui, rig: new Rig(), walker, lean: new Lean(), input, aim: new Aim(stage, world, walker.plan), space: new CageSpace(),
      main: null as unknown as Limb, off: null as unknown as Limb, props: new Props(world.materials), state: state as GameState, mode: 'intro', tool: 'hand', selected: null, clock: 0, bend: 0, watch: new Vector3(),
      enter: m => this.enter(m), start: t => this.start(t), get busy() { return act.task !== null; },
    };
    this.touching = new Touching(this.c, id => this.start(this.carry.lift(id, true))); this.carry = new Carrying(this.c); this.placing = new Placing(this.c); this.maze = new Mazing(this.c); this.screen = new ScreenFrame(stage);
    this.veil = document.createElement('div'); this.veil.style.cssText = 'position:fixed;inset:0;background:#140e0a;opacity:0;pointer-events:none;transition:opacity .42s ease;z-index:1'; this.veil.setAttribute('aria-hidden', 'true'); o.dom.parentElement?.insertBefore(this.veil, o.dom.nextSibling);
    this.steps = { x: 0, z: 0, hurry: false, low: false, laden: false, eye: 0, watch: this.c.watch }; this.ready = this.load();
  }

  private async load(): Promise<void> {
    const { c, o } = this, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8, hands = await loadHand(o.stage.quality === 'low' || memory < 4); if (this.dead) { hands.dispose(); return; }
    const arms = [new Limb(hands.arm(1), 1), new Limb(hands.arm(-1), -1)] as const; for (const l of arms) { c.props.equip(l.arm); o.stage.scene.add(l.arm.root); } this.hands = hands; this.limbs = arms; this.sides();
  }
  private limbs: readonly [Limb, Limb] | null = null;
  /** The writing hand is the right one, or the left. */
  private sides(): void { if (!this.limbs) return; const left = this.c.state?.settings.leftHanded ? 1 : 0, m = this.limbs[left]!, w = this.c as { main: Limb; off: Limb }; if (w.main === m) return; if (w.main) { this.touching.stop(); this.cancel(); w.main.rest(); w.off.rest(); } w.main = m; w.off = this.limbs[1 - left]!; }
  dispose(): void { this.dead = true; this.cancel(); this.c.input.dispose(); this.touching.dispose(); this.placing.dispose(); this.c.props.dispose(); this.veil.remove(); for (const l of this.limbs ?? []) l.arm.root.removeFromParent(); this.hands?.dispose(); }

  // ─────────────────────────────── tasks
  start(t: Task): boolean { if (this.task || !this.limbs) return false; this.touching.stop(); this.task = t; this.sincePrompt = 9; return true; }
  private cancel(): void { const t = this.task; this.task = null; t?.return(); }

  // ─────────────────────────────── modes
  enter(m: PlayerMode): void {
    const { c } = this, { rig, walker } = c, was = c.mode, S = c.state?.settings; if (m === was && m !== 'sit' && m !== 'intro') return;
    if (m === 'laptop' && this.carry.holding) { c.ui().toast('Set your rat down first, then both hands are free for the laptop.'); return; } if (m === 'maze' && this.carry.holding) { c.ui().toast('Set your rat down first.'); return; }
    if (was === 'maze') this.maze.leave(); if (was === 'lean' && !this.carry.holding) { this.placing.stop(); if (this.limbs) this.touching.stop(); } if (was === 'laptop') this.opened = false; if (was === 'sit' && m === 'walk') { const s = SEATS[this.seat]; walker.stand(s.outX, s.outZ); walker.yaw = rig.now.yaw; walker.pitch = rig.now.pitch; }
    c.mode = m; this.pick = null; this.crouched = false; this.sincePrompt = 9; this.sinceAim = 9;
    if (m === 'walk') { if (was !== 'sit' && was !== 'intro') { walker.yaw = was === 'lean' ? rig.now.yaw : was === 'laptop' ? rig.now.yaw : walker.yaw; walker.pitch = was === 'maze' ? -0.35 : clamp(rig.now.pitch, -0.5, 0.2); } walker.height = EYE; }
    else if (m === 'lean') { c.lean.enter(was === 'walk' ? walker.pos.z : CAGE.z); walker.stand(AT_CAGE, clamp(walker.pos.z, CAGE.z - 0.25, CAGE.z + 0.35)); } else if (m === 'sit') { const s = SEATS[this.seat]; v.set(s.x, s.y, s.z); facing(LOOK, v, at.set(s.lookX, s.lookY, s.lookZ)); walker.yaw = LOOK.yaw; walker.pitch = LOOK.pitch; } else if (m === 'maze') { this.maze.enter(); }
    this.aimView(0); rig.begin(S?.reducedMotion ?? false); c.input.letGo(); if (m === 'walk' || m === 'sit') { if (was !== 'intro') c.input.capture(); } else c.input.free();
  }
  sit(s: Seat): void { this.seat = s; this.enter('sit'); }

  /** What the mode wants the camera to show. */
  private aimView(dt: number): void {
    const { c } = this, { rig, walker, lean } = c, w = rig.want, a = c.stage.camera.aspect, S = c.state?.settings, still = S?.reducedMotion ?? false, fov = S?.fov ?? 62;
    switch (c.mode) {
      case 'walk': walker.eye(v, still); w.x = v.x; w.y = v.y; w.z = v.z; w.yaw = walker.yaw; w.pitch = walker.pitch; w.fov = fovFor(fov, a, 0.8, 92); break;
      case 'sit': { const s = SEATS[this.seat]; w.x = s.x; w.y = s.y + (still ? 0 : Math.sin(c.clock * 1.4) * 0.0015); w.z = s.z; w.yaw = walker.yaw; w.pitch = walker.pitch; w.fov = fovFor(fov, a, 0.8, 92); break; }
      case 'lean': { const id = c.selected, r = id ? c.state.rats[id] : null; lean.update(dt, c.state.housing, r?.where === 'cage' && !this.placing.now && !this.carry.holding ? c.minds().runtimes.get(id!)?.body.pos ?? null : null, still, !!this.carry.holding); lean.view(w, a); break; }
      case 'laptop': { const f = c.stage.laptopPose(a, v, at); facing(w, v, at); w.fov = f; break; }
      case 'maze': mazeView(w, a, v, at); break;
      case 'intro': introView(w, c.clock, a, still, v, at);
    }
  }

  // ─────────────────────────────── input
  private grab(touch: boolean): boolean {
    const { c } = this; if (!this.limbs) return false; this.cast(); this.taken = false; const a = c.aim; if (this.placing.now) return touch || !c.input.locked; if (this.task || this.carry.holding) return false;
    if (c.tool === 'treat' && touch && c.mode === 'lean' && a.zone === 'cage') return true;
    if (c.tool === 'hand' && a.kind === 'rat' && a.rat) { const why = this.touching.canPet(a.rat); if (!why) { this.petAfter = 0.13; this.petId = a.rat; return true; } } return false;
  }
  private petAfter = 0; private petId: RatId | null = null;
  private release(): void { this.petId = null; if (this.touching.petting) { this.touching.endStroke(); this.taken = true; } }

  private tap(touch: boolean): void {
    const { c } = this; if (this.taken) { this.taken = false; return; } this.cast(); const a = c.aim;
    if (this.placing.now) { if (!touch) this.placeHere(); return; }
    if (c.mode === 'maze') { const r = a.ray.ray, t = (0.06 - r.origin.y) / r.direction.y; if (t > 0) this.maze.tap(r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t); return; }
    if (c.tool === 'clicker' && c.mode === 'lean' && a.kind !== 'rat') { this.click(); return; }
    if (a.kind === 'rat' && a.rat) { const id = a.rat; c.selected = c.selected === id ? null : id; return; }
    if (c.mode === 'lean') {
      if (this.carry.holding) return; if (a.kind === 'door') { this.toggleDoor(); return; } if (a.kind === 'item' && a.item && a.item.kind !== 'treat' && a.item.kind !== 'nesting') { this.pick = a.item; this.pickFor = 6; this.sincePrompt = 9; return; }
      if (c.tool === 'hand' && a.zone === 'cage') { v.copy(a.spot); if (c.state.housing.doorOpen) this.touching.lay(v, true); else this.start(this.openAndLay(v.clone())); } return;
    }
    if (c.mode !== 'walk' && c.mode !== 'sit') return; this.prompts.build(this);
    if (!this.carry.holding && c.tool === 'hand' && a.kind !== 'rat' && a.zone && a.zone !== 'cage' && within(c, a.spot) && this.carry.roaming()) { this.touching.lay(a.spot, false); return; } this.prompts.fire('E');
  }
  private *openAndLay(p: Vector3): Task { yield* door(this.c, true); yield* until(() => this.c.main.away, 0.25); this.after = () => this.touching.lay(p, true); }
  private after: (() => void) | null = null;

  private key(code: string): void {
    const { c } = this; if (!c.state) return; if (code === 'Escape' || code === 'KeyX') { if (code === 'Escape' && c.ui().modal) return; if (this.placing.now) this.placing.stop(); else if (this.touching.lying) this.touching.takeBack(); else if (code === 'KeyX' && this.prompts.fire('X')) return; else if (c.mode !== 'walk' && !this.task) this.enter('walk'); return; }
    if (code === 'KeyQ') { this.click(); return; } if (code === 'KeyC' && c.mode === 'walk') { this.crouch(!this.crouched); return; } const m = /^Key([ERFCH])$/.exec(code); if (m) { this.cast(); this.prompts.build(this); this.prompts.fire(m[1]!); }
  }
  crouch(on: boolean): void { const { c } = this; if (c.aim.kind && c.aim.distance < 3) c.watch.copy(c.aim.point); else fromEye(c, 0, -0.3, 4, c.watch); this.crouched = on; this.sincePrompt = 9; }
  setTool(t: ToolId): void { const { c } = this; if (c.tool === t) return; this.touching.endStroke(); this.touching.takeBack(); c.tool = t; this.placing.stop(); this.sincePrompt = 9; }

  // ─────────────────────────────── things to do
  toggleDoor(): void { const { c } = this, open = !c.state.housing.doorOpen; if (this.carry.holding) { c.world.setDoor(open, c.state); return; } if (!this.start(door(c, open))) c.world.setDoor(open, c.state); }
  refill(i: PlacedItem): void { this.start(fill(this.c, i)); }
  sweep(): void { this.start(sweep(this.c)); }
  switchLamp(id: LampId): void { const { c } = this; if (this.limbs && !this.carry.holding) this.start(lamp(c, id, c.aim.point)); else c.commands.setLamp(id, !c.state.room.lamps[id]); }
  drapes(): void { const { c } = this; this.start(curtains(c, c.aim.distance < 1.6 && !this.carry.holding)); }
  moveItem(i: PlacedItem): void { this.pick = null; this.touching.stop(); this.placing.begin(i.kind, i.variant, i, i.zone); this.sincePrompt = 9; }
  placeHere(): void { if (say(this.c, this.placing.confirm())) this.sincePrompt = 9; }
  putAway(id: string): void { this.placing.stop(); this.pick = null; say(this.c, this.c.commands.store(id)); }
  leaveTreat(): void { const { c } = this, s = c.state.economy.stock; if (!(s.treat! >= 1)) return; s.treat = s.treat! - 1; c.world.spawn('treat', 'cage', c.aim.spot, c.state); c.bus.emit('sound', { id: 'treat', pos: c.aim.spot.toArray(), gain: 0.5, pitch: 1 }); c.bus.emit('changed', { what: 'economy' }); }
  placeItem(kind: ItemKind, variant = 0): void {
    const { c } = this, maze = kind === 'mazeWall' || kind === 'mazeStart' || kind === 'mazeGoal'; if (!((c.state.economy.stock[kind] ?? 0) >= 1)) { c.ui().toast(`There is no ${ITEM_NAME[kind]} in the cupboard.`); return; } if (this.carry.holding) { c.ui().toast('Set your rat down first.'); return; }
    this.enter(maze ? 'maze' : 'lean'); this.placing.begin(kind, variant, null, maze ? 'maze' : 'cage');
  }
  chosen(): PlacedItem | null { const a = this.c.aim; if (this.pick && this.pickFor > 0 && this.c.tool === 'hand') return this.pick; return this.c.tool === 'hand' && !this.c.input.touch && a.kind === 'item' && a.item && a.item.kind !== 'treat' && a.item.kind !== 'nesting' ? a.item : null; }
  nearCage(): boolean { const p = this.c.walker.pos; return Math.hypot(p.x + 1.75, p.z - CAGE.z) < 0.55 && Math.cos(this.c.walker.yaw - Math.PI / 2) > 0.7; }

  setDown(zone: Where): void {
    const { c } = this; if (!this.carry.holding) return; const spot = zone === 'cage' ? (c.mode === 'lean' && c.aim.zone === 'cage' ? c.aim.spot.clone() : new Vector3(CAGE.x1 - 0.17, c.space.floor, 0.45)) : c.aim.spot.clone(); if (zone === 'cage' && c.mode !== 'lean') this.enter('lean'); this.start(this.putDown(zone, spot));
  }
  private *putDown(zone: Where, spot: Vector3): Task { const { c } = this; if (zone === 'cage') { if (!c.state.housing.doorOpen) { c.world.setDoor(true, c.state); yield* wait(0.5); } yield* until(() => c.rig.arrived > 0.7, 1.5); } yield* this.carry.down(zone, spot); }

  click(): void {
    const { c } = this; if (!c.state || c.mode === 'intro' || c.mode === 'laptop') return; this.pressed = 0.13; const hand = c.tool === 'clicker' ? c.main : c.off; if (this.limbs && hand.shown) hand.point(POINT.palm, v); else fromEye(c, 0.15, -0.2, 0.35, v);
    c.minds().stimulus({ kind: 'click', pos: v }); c.bus.emit('sound', { id: 'clicker', pos: [v.x, v.y, v.z], gain: 0.8, pitch: 1 }); if (c.tool !== 'clicker' && !this.carry.holding && !this.task) this.offUp = 1.5;
  }
  cue(t: TrickId): void {
    const { c } = this; if (!c.state || c.mode === 'laptop' || c.mode === 'intro') return; fromEye(c, 0, -0.15, 0.3, v); c.minds().stimulus({ kind: 'sound', what: 'voice', pos: v, loud: 0.35, byPlayer: true }); c.minds().stimulus({ kind: 'cue', trick: t, pos: v }); if (this.limbs && !this.carry.holding && !this.task) this.signing = sign(c, t, c.tool === 'hand' && !this.touching.lying && !this.touching.petting ? c.main : c.off);
  }
  private signing: Task | null = null;
  nextTrick(): void { this.trick = CUES[(CUES.indexOf(this.trick) + 1) % CUES.length]!; this.sincePrompt = 9; }
  /** A short closing of the eyes while everyone is carried back. */
  home(): void { if (this.fading || !this.carry.roaming() && !this.carry.holding && !this.carry.shoulder) return; this.cancel(); this.dark(() => { const n = this.carry.bringHome(); if (n) this.c.ui().toast(n > 1 ? 'Everyone is back in the cage.' : 'Back home in the cage.', 'info'); }); }
  private dark(what: () => void): void { this.fading = 1.25; this.onDark = what; this.veil.style.opacity = '1'; this.c.input.letGo(); }

  // ─────────────────────────────── every frame
  private cast(): void { const { c } = this, i = c.input; this.sinceAim = 0; const free = c.mode === 'lean' || c.mode === 'maze' || i.touch || !i.locked && i.pressed; c.aim.cast(free ? i.px : 0, free ? i.py : 0, c.state, c.minds(), c.views(), c.mode === 'lean', this.slack, this.carry.holding, this.carry.shoulder); }

  update(dt: number, state: GameState): void {
    const { c } = this, { input, walker, rig, lean } = c, first = c.state !== state; c.state = state; c.clock += dt; const S = state.settings;
    if (first) { walker.stand(state.player.pos[0], state.player.pos[2]); walker.yaw = state.player.yaw; walker.pitch = state.player.pitch; } this.sides(); c.space.sync(c.world.version, state);
    if (this.fading > 0) { const was = this.fading; this.fading -= dt; if (was > 0.7 && this.fading <= 0.7) { this.onDark?.(); this.onDark = null; this.veil.style.opacity = '0'; } if (this.fading <= 0) this.fading = 0; }
    // Turning the view.
    const k = SENSE * S.sensitivity * (rig.now.fov / 62), dx = input.drag.x * k, dy = input.drag.y * k * (S.invertY ? -1 : 1);
    if (c.mode === 'walk' || c.mode === 'sit') walker.look(dx, dy); else if (c.mode === 'lean') {
      const fit = 1 / Math.max(300, c.stage.renderer.domElement.clientHeight); if (dx || dy) lean.orbit(input.drag.x * fit * 1.5, input.drag.y * fit * 1.2); if (input.pan.x || input.pan.y) lean.pan(input.pan.x * fit, input.pan.y * fit);
      if (input.x) lean.pan(-input.x * dt * 0.42, 0); let z = input.zoom + (input.z ? input.z * dt * 0.7 : 0); if (this.placing.now && input.zoom) { this.placing.turn(Math.sign(input.zoom)); z -= input.zoom; } if (z && lean.closer(z)) { this.leaning += Math.abs(z); if (this.leaning > 0.35 && !this.task) { this.leaning = 0; this.enter('walk'); } } else if (z > 0) this.leaning = 0;
    } else if (c.mode === 'maze' && input.z < 0 && !this.placing.now && !c.minds().mazeRat) { if ((this.leaning += dt) > 0.4) { this.leaning = 0; this.enter('walk'); } } else this.leaning = 0;
    if (c.mode === 'walk') { const go = !this.fading && !c.ui().modal && !(this.task && c.bend); const g = this.steps; g.x = go ? input.x : 0; g.z = go ? input.z : 0; g.hurry = input.hurry; g.low = this.crouched || c.bend > 0; g.eye = this.crouched ? Math.min(c.bend, EYE_LOW) : c.bend; g.laden = !!this.carry.holding; walker.move(dt, g, c.minds()); state.player.pos[0] = walker.pos.x; state.player.pos[1] = walker.pos.y; state.player.pos[2] = walker.pos.z; state.player.yaw = walker.yaw; state.player.pitch = walker.pitch; }
    else if (c.mode === 'sit' && (input.z < -0.5 || input.z > 0.5) && !this.task) { if ((this.leaning += dt) > 0.25) { this.leaning = 0; this.enter('walk'); } }
    input.take(); this.aimView(dt); rig.update(dt, c.stage.camera, state.housing);
    // Laptop: the page opens as soon as the screen fills the view, and closing it by any way stands you up again.
    const ui = this.o.ui(); if (c.mode === 'laptop') { if (!this.opened && rig.arrived > 0.82) { this.opened = true; ui.openLaptop(); } else if (this.opened && !ui.laptopOpen) this.enter('walk'); if (rig.arrived > 0.5) this.screen.send(ui); } else if (ui.laptopOpen && c.mode !== 'intro') { if (this.carry.holding) this.dropGently(); this.enter('laptop'); this.opened = true; }
    this.slack = input.touch ? 0.05 : c.mode === 'lean' ? 0.02 : 0.03; if ((this.sinceAim += dt) > AIM_EVERY && c.mode !== 'laptop' && c.mode !== 'intro') this.cast();
    this.pickFor = Math.max(0, this.pickFor - dt); if (this.pick && (!this.pickFor || !state.items.includes(this.pick))) this.pick = null; if (c.selected && !state.rats[c.selected]) c.selected = null;
    if (this.limbs) this.handsFrame(dt); this.depth(dt);
    if ((this.sincePrompt += dt) > PROMPT_EVERY) { this.sincePrompt = 0; this.prompts.build(this); }
  }
  private leaning = 0; private readonly steps: Steps;
  private dropGently(): void { const { c } = this, id = this.carry.holding!; this.cancel(); if (this.carry.shoulder || c.state.rats[id]!.trust < 0.66) this.carry.bringHome(); else { c.minds().stimulus({ kind: 'release', ratId: id, zone: 'shoulder' }); this.carry.shoulder = id; this.carry.holding = null; c.main.rest(); c.off.rest(); } }

  private handsFrame(dt: number): void {
    const { c } = this; if (this.petId && c.input.pressed && !this.touching.petting && (this.petAfter -= dt) <= 0) { this.touching.beginStroke(this.petId); this.petId = null; this.taken = true; }
    this.pressed = Math.max(0, this.pressed - dt); this.touching.pressing = this.pressed > 0; c.props.press(smooth(0, 0.03, this.pressed));
    const tame = c.mode === 'walk' || c.mode === 'sit' || c.mode === 'lean'; if (this.task) { if (this.task.next(dt).done) { this.task = null; this.sincePrompt = 9; const f = this.after; this.after = null; f?.(); } } else if (this.carry.holding) { /* both hands are taken */ } else if (!tame || this.placing.now) this.touching.stop(); else if (!(this.signing && c.tool === 'hand' && !this.touching.lying && !this.touching.petting)) this.touching.update(dt);
    if (this.signing && (this.task || this.carry.holding || this.signing.next(dt).done)) { this.signing.return(); this.signing = null; }
    this.carry.update(dt); this.placing.update(dt);
    // Any time, whatever is in the hand: the other one brings the clicker up, presses, and goes again.
    if (this.offUp > 0 && !this.signing && !this.carry.holding && !this.task) { this.offUp -= dt; const o = c.off; if (this.offUp <= 0 || c.tool === 'clicker') { this.offUp = 0; o.rest(); } else { o.pose = this.pressed > 0 ? 'clickerDown' : 'clicker'; o.nimble = 38; o.haste = 16; o.top = 3; c.props.show(o.arm, 'clicker'); corner(c, 0.62, 0.56, v, o.side); level(c, -0.32 * o.side, 0.22, 1, at); o.to(v, POINT.pinch, at, UP); } } else if (c.off.away) c.props.show(c.off.arm, null);
    for (const l of this.limbs!) l.update(dt, c.stage.camera, c.space);
  }

  /** The eye focuses on the rat one looks at; everything far behind it goes soft. */
  private depth(dt: number): void {
    const { c } = this; if (c.mode !== 'lean' && c.mode !== 'intro') { if (this.focus) { this.focus = 0; c.stage.setFocus(null); } return; } const cam = c.stage.camera; cam.getWorldDirection(at); let best = 1e9, want = v.set(CAGE.x + 0.1, CAGE.y + 0.12, CAGE.z).sub(cam.position).dot(at);
    for (const [id, view] of c.views()) { const rt = c.minds().runtimes.get(id); if (!rt || rt.rat.where !== 'cage' && id !== this.carry.holding) continue; view.headPos(v).sub(cam.position); const along = v.dot(at), off = Math.sqrt(Math.max(0, v.lengthSq() - along * along)) + (id === c.selected ? -9 : 0) + (id === this.carry.holding ? -99 : 0); if (along > 0.1 && off < best) { best = off; want = along; } }
    this.focus = this.focus ? this.focus + (want - this.focus) * (1 - Math.exp(-dt * 3.2)) : want; c.stage.setFocus(this.focus);
  }
}
const LOOK = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 }, UP = new Vector3(0, 1, 0);

export function createPlayer(o: PlayerOptions): FullPlayer {
  const a = new Act(o, null), { c } = a;
  return {
    get mode() { return c.mode; }, get tool() { return c.tool; }, get holding() { return a.carry.holding; }, get shoulder() { return a.carry.shoulder; }, get selected() { return c.selected; }, get roaming() { return c.state ? a.carry.roaming() : 0; }, ready: a.ready,
    setTool: t => a.setTool(t), select: id => { c.selected = id; }, enter: m => a.enter(m), cue: t => a.cue(t), click: () => a.click(), update: (dt, s) => a.update(dt, s), placeItem: (k, n) => a.placeItem(k, n), carryHome: () => a.home(), dispose: () => a.dispose(),
  };
}
