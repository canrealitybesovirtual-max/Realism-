import { Vector3 } from 'three';
import type { Act, Affordance, BehaviourId, Body, Needs, Rat, RatId, RatRuntime, Where } from '../core/types';
import { askRoom } from './crowd';
import type { Hub } from './hub';
import { Learner, readMemory } from './learning';
import { readMaze, type MazeMemory } from './maze';
import { Mover } from './mover';
import { clamp, lerp, toward } from './util';

/** Waits for something: called every step until it returns true. */
export type Tick = (dt: number, bio: number) => boolean;
/** What a rat is up to, written as a little story: `yield` a Tick to wait, `yield*` another story to do it. `finally` tidies up when interrupted. */
export type Script<T = void> = Generator<Tick, T, void>;
/** 0 idle hands, 1 ordinary, 2 busy (a need or a person), 3 cannot be interrupted. */
export type Hold = 0 | 1 | 2 | 3;
export type Gait = 'creep' | 'amble' | 'walk' | 'trot' | 'run' | 'flee';
/** Metres per second for a grown rat. Walking rats do 0.1-0.3, a gallop is about 1. */
const PACE: Record<Gait, [number, number]> = { creep: [0.075, 1.2], amble: [0.14, 1.6], walk: [0.22, 2], trot: [0.42, 2.8], run: [0.8, 4.5], flee: [1.2, 8] };

export interface ActOpts { power?: number; look?: Vector3 | null; partner?: RatId | null; holding?: Act['holding']; side?: number; dur?: number }
export interface GoOpts { gait?: Gait; as?: BehaviourId; holding?: Act['holding']; partner?: RatId | null; near?: number; climb?: boolean; look?: Vector3 | null; /** Stop early when this becomes true. */ until?: () => boolean }

const v = new Vector3(), AVOID: { pos: Vector3; r: number }[] = [];
for (let i = 0; i < 12; i++) AVOID.push({ pos: new Vector3(), r: 0.07 });

export class Agent {
  readonly rt: RatRuntime; readonly body: Body; readonly act: Act; readonly mover: Mover; readonly learner: Learner;
  // ── the story now going on
  private script: Script | null = null; private tick: Tick | null = null;
  goal = ''; hold: Hold = 0; since = 0; thinkAt = 0;
  // ── drives that are nobody else's business (0..1): grooming due, teeth to wear down, a stretch after sleep
  dirt: number; gnaw: number;
  /** Needs shown while days fly past; `sim/care` owns the real ones then. */
  private readonly show: Needs;
  /** Worry about you (0..1), interest worn off you, and gains in trust worn off for now. */
  wary = 0; bored = 0; fresh = 1; metAt = -1e9;
  /** How much each pastime has been done lately, and places stopped at lately. */
  readonly lately: Record<string, number> = {}; readonly spots: Vector3[] = []; private spot = 0;
  /** Item ids this rat has looked into, with their place, so a moved thing is new again. */
  readonly knownItems = new Map<string, number>(); novel: string | null = null; novelty = 0;
  /** Affordances that could not be reached the way the world is now. */
  readonly cant = new Set<string>(); private cantVersion = -1;
  /** With another rat in a joint action: bodies may touch. */
  duet: { over: boolean; a: Agent; b: Agent } | null = null; packed = false; passing = 0; blocked = 0;
  /** Grams in the mouth or paws. */
  mouthful = 0; lastMeal = -1e9; ateAt = -1e9; awakeSince = 0; asleep = false; heldFor = 0;
  /** Treats eaten lately (1 = has had enough), and when the last one came. */
  full = 0; paidAt = -1e9; chasedAt = -1e9;
  readonly look = new Vector3(); readonly gazeAt = new Vector3(); private gazeUntil = 0; private morphAt = -1e9;
  /** How covered it is where it stands (looked up a few times a second). */
  cover = 0;
  /** The maze it knows best, saved inside its learning. */
  maze!: MazeMemory; 
  /** How strong the wish was that started what it is doing. */
  drive = 0; brisk = 1; home: string | null = null;

  constructor(readonly hub: Hub, public rat: Rat) {
    const r = hub.rng, B: Body = this.body = { pos: new Vector3(...rat.pos), prevPos: new Vector3(...rat.pos), up: new Vector3(0, 1, 0), prevUp: new Vector3(0, 1, 0), fwd: new Vector3(Math.sin(rat.yaw), 0, Math.cos(rat.yaw)), prevFwd: new Vector3(Math.sin(rat.yaw), 0, Math.cos(rat.yaw)), speed: 0, turn: 0, mode: 'ground', surface: 'bedding', vy: 0 };
    this.act = { id: 'idle', t: 0, dur: 1, power: 0.5, look: null, partner: null, holding: null, side: 0 };
    this.rt = { rat, morph: hub.deps.morphOf(rat, hub.state.time.bio), body: B, act: this.act, mood: { fear: 0, joy: 0.2, arousal: 0.4, sleepiness: rat.needs.sleep }, gaze: null };
    this.mover = new Mover(B, this.rt.morph.scale);
    const mem = readMemory(rat.learn, hub.state.time.bio); this.maze = readMaze((rat.learn as { maze?: unknown } | null)?.maze); this.learner = new Learner(mem); rat.learn = Object.assign(mem, { maze: this.maze });
    this.dirt = r.range(0.1, 0.6); this.gnaw = r.range(0, 0.5); this.show = { ...rat.needs }; this.reshape();
    for (let i = 0; i < 10; i++) this.spots.push(new Vector3(0, -9, 0));
    this.thinkAt = r.range(0, 0.6);
  }

  get id(): RatId { return this.rat.id; }
  get zone(): Where { return this.rat.where; }
  get needs(): Needs { return this.hub.live ? this.rat.needs : this.show; }
  get trust(): number { return this.rat.trust; }
  get fear(): number { return this.rt.mood.fear; }
  get stage(): RatRuntime['morph']['stage'] { return this.rt.morph.stage; }
  get days(): number { return (this.hub.state.time.bio - this.rat.born) / 86400; }
  /** Withdrawn from being alone or ill, 0..1. */
  get low(): number { return clamp(Math.max((this.rat.needs.company - 0.78) / 0.2, this.rat.illness ? this.rat.illness.severity * 1.2 - 0.2 : 0, (0.4 - this.rat.health) * 2.5)); }
  get size(): number { return this.rt.morph.scale; }
  sees(o: Vector3): number { return this.body.pos.distanceTo(o); }
  /** The copy of the needs used above 60x starts from the real ones. */
  borrowNeeds(): void { Object.assign(this.show, this.rat.needs); }

  /** Body and pace for its age, a few times an hour of its life. */
  reshape(): void {
    const bio = this.hub.state.time.bio, wait = this.days < 40 ? 900 : 7200; if (Math.abs(bio - this.morphAt) < wait) return; this.morphAt = bio;
    Object.assign(this.rt.morph, this.hub.deps.morphOf(this.rat, bio)); const m = this.rt.morph; this.mover.size = m.scale;
    this.brisk = Math.sqrt(m.scale) * (0.45 + 0.55 * m.energy) * (0.12 + 0.88 * m.coordination);
    const p = this.rat.personality, age = m.stage === 'juvenile' || m.stage === 'adolescent' ? 1.15 : m.stage === 'senior' ? 0.75 : m.stage === 'pup' ? 0.8 : 1;
    this.learner.quick = age * (0.7 + 0.4 * p.curious + 0.2 * p.food) * (0.7 + 0.3 * this.rat.health);
  }

  // ─────────────────────────────── running the story
  begin(goal: string, hold: Hold, script: Script): void {
    this.drop(); this.goal = goal; this.hold = hold; this.since = this.hub.clock; this.lately[goal] = Math.min(1, (this.lately[goal] ?? 0) + 0.34); this.script = script; this.tick = null;
  }
  /** End what is going on; its `finally` blocks run now. */
  drop(): void { const s = this.script; this.script = null; this.tick = null; if (s) s.return(); this.goal = ''; this.hold = 0; this.drive = 0; }
  get idle(): boolean { return !this.script; }
  run(dt: number, bio: number): void {
    this.act.t += dt;
    if (this.script && (!this.tick || this.tick(dt, bio))) {
      this.tick = null; const s = this.script, r = s.next(); if (this.script !== s) return;
      if (r.done) { this.script = null; this.goal = ''; this.hold = 0; } else this.tick = r.value;
    }
  }

  // ─────────────────────────────── acting
  set(id: BehaviourId, o: ActOpts = {}): void {
    const a = this.act; a.id = id; a.t = 0; a.dur = o.dur ?? Infinity; a.power = clamp(o.power ?? 0.6); a.partner = o.partner ?? null; a.holding = o.holding ?? null; a.side = o.side ?? 0;
    if (o.look) { this.look.copy(o.look); a.look = this.look; } else a.look = null;
  }
  /** Do something for a while. */
  *pose(id: BehaviourId, seconds: number, o: ActOpts = {}): Script { this.set(id, { ...o, dur: seconds }); yield () => this.act.t >= seconds; }
  /** Be still and take the world in for a moment. */
  *pause(seconds: number): Script { yield* this.pose('idle', seconds, { power: 0.4 }); }
  *sniff(seconds: number, look: Vector3 | null = null, power = 0.6): Script { this.hub.sound('sniff', this.body.pos, 0.5, 1); yield* this.pose('sniff', seconds, { look, power }); }
  *turn(to: Vector3, rate = 4.5): Script {
    v.subVectors(to, this.body.pos); v.addScaledVector(this.body.up, -v.dot(this.body.up)); if (v.lengthSq() < 1e-8 || v.angleTo(this.body.fwd) < 0.09) return; this.mover.face(v, rate * (0.5 + 0.5 * this.brisk)); if (this.act.id !== 'walk') this.set('walk', { power: 0.3 }); const from = this.hub.clock;
    yield () => !this.mover.busy || this.hub.clock - from > 2.5; this.mover.stop();
  }
  *turnYaw(yaw: number, rate = 4.5): Script { yield* this.turn(new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).add(this.body.pos), rate); }

  setPace(g: Gait, vary = 1): void { const [p, push] = PACE[g]; this.mover.pace = Math.max(0.018, p * this.brisk * vary); this.mover.push = push; }
  get canClimb(): boolean { const m = this.rt.morph; return m.coordination > 0.62 && m.belly < 0.6 && this.days > 20; }
  get leapLimit(): number { const m = this.rt.morph; return m.coordination < 0.5 ? 0.12 * m.coordination : lerp(0.14, 0.34, clamp((m.coordination - 0.5) * 2.2)) * Math.min(1.05, m.scale) * (1 - 0.6 * m.belly); }

  /** Find a way. Prefers floor and ladders of furniture to the wire unless told to climb. */
  private route(to: Vector3, climb: boolean): boolean {
    const w = this.hub.world, list = AVOID; let k = 0; const used: typeof AVOID = [];
    for (const o of this.hub.list) if (o !== this && k < 12 && o.zone === this.zone && o !== this.duet?.a && o !== this.duet?.b && o.body.speed < 0.05 && o.body.pos.distanceToSquared(to) > 0.012) { const s = list[k++]!; s.pos.copy(o.body.pos); s.r = 0.075 * o.size; used.push(s); }
    const opt = { climb, jump: this.leapLimit, radius: clamp(0.032 * this.size, 0.016, 0.034), avoid: used };
    let p = w.path(this.body.pos, to, this.zone, opt); if (!p && !climb && this.canClimb) p = w.path(this.body.pos, to, this.zone, { ...opt, climb: true });
    if (!p) return false; this.mover.follow(p); return true;
  }
  /** Go somewhere. False when there is no way or something kept getting in it. */
  *go(to: Vector3, o: GoOpts = {}): Script<boolean> {
    const hub = this.hub, goal = to.clone(), near = o.near ?? 0;
    try {
      for (let tries = 0; tries < 5; tries++) {
        if (this.body.pos.distanceTo(goal) < Math.max(0.006, near)) return true;
        if (!this.route(goal, o.climb ?? false)) return false;
        this.setPace(o.gait ?? 'walk', hub.rng.range(0.86, 1.14)); this.blocked = 0; const version = hub.world.version, from = hub.clock; let quit = false, rest = -1, legs = 0;
        yield (dt) => {
          const m = this.mover, free = m.motion !== 'air' && m.motion !== 'aim' && m.motion !== 'land'; this.wear(o);
          if (free && ((near > 0 && this.body.pos.distanceTo(goal) < near) || o.until?.())) { quit = true; return true; }
          if (free && hub.world.version !== version) return true;
          // Held up: it waits for somebody, or leans against them and gets nowhere.
          if (!free || rest < 0) { rest = m.rest; legs = 0; } else if ((legs += this.body.speed * dt) > 0.03) { if (rest - m.rest < 0.4 * legs) this.blocked = 1; rest = m.rest; legs = 0; }
          this.blocked = m.clear < 0.5 && free ? this.blocked + dt : Math.max(0, this.blocked - dt);
          return !m.busy || this.blocked > 0.9 || hub.clock - from > 40;
        };
        if (quit) return true;
        // (A very long way is walked in two goes.)
        if (this.mover.phase === 'done' && this.body.pos.distanceTo(goal) < 0.06) return true;
        // Somebody will not move: squeeze past, over or under, as rats do.
        if (this.blocked > 0.9) { askRoom(this); this.passing = clamp(0.3 / this.mover.pace, 1.6, 4); }
      }
      return this.body.pos.distanceTo(goal) < 0.05;
    } finally { this.mover.stop(); }
  }
  /** While on the way, look like what the legs are doing. */
  private wear(o: GoOpts): void {
    const m = this.mover.motion; let id: BehaviourId = m === 'climb' ? 'climb' : m === 'squeeze' ? 'squeeze' : m === 'aim' || m === 'air' ? 'jump' : 'walk';
    if (o.as && id === 'walk') id = o.as;
    if (this.act.id !== id) this.set(id, { power: clamp(this.mover.pace), holding: o.holding ?? null, partner: o.partner ?? null, look: o.look ?? (id === 'jump' ? this.mover.goal : null) });
  }

  // ─────────────────────────────── places
  can(a: Affordance): boolean { if (this.cantVersion !== this.hub.world.version) { this.cantVersion = this.hub.world.version; this.cant.clear(); } return !this.cant.has(a.id) && (a.users.size < a.capacity || a.users.has(this.id)); }
  /** Walk to a thing, claim it and face it. */
  *visit(a: Affordance, o: GoOpts = {}): Script<boolean> {
    this.leave(); a.users.add(this.id);
    if (!(yield* this.go(a.pos, { ...o, climb: o.climb || a.kind === 'climb' }))) { this.can(a); if (this.body.pos.distanceTo(a.pos) > 0.05) this.cant.add(a.id); this.leave(); return false; }
    if (a.kind !== 'climb' && Math.abs(a.focus.x - a.pos.x) + Math.abs(a.focus.z - a.pos.z) > 0.015) yield* this.turnYaw(a.yaw);
    return true;
  }
  /** Give up every claim. */
  leave(): void { for (const a of this.hub.world.affordances(this.zone)) if (a.users.size) a.users.delete(this.id); }
  /** Remember stopping here, so the next trip goes elsewhere. */
  mark(p: Vector3): void { this.spots[this.spot]!.copy(p); this.spot = (this.spot + 1) % this.spots.length; }
  /** 0..1 how recently this neighbourhood was visited. */
  stale(p: Vector3): number { let s = 0; for (let i = 0; i < this.spots.length; i++) { const d = this.spots[i]!.distanceTo(p); if (d < 0.14) s = Math.max(s, (1 - d / 0.14) * (1 - ((this.spot - 1 - i + this.spots.length) % this.spots.length) / this.spots.length)); } return s; }

  gaze(at: Vector3 | null, seconds = 1.5): void { if (!at) { this.rt.gaze = null; return; } this.gazeAt.copy(at); this.rt.gaze = this.gazeAt; this.gazeUntil = this.hub.clock + seconds; }
  ageGaze(): void { if (this.rt.gaze && this.hub.clock > this.gazeUntil) this.rt.gaze = null; }
  /** Put the body somewhere at once (moved by hand, taken out of a wall). */
  place(p: Vector3, up?: Vector3): void { const B = this.body; this.mover.stop(); this.mover.phase = 'idle'; B.pos.copy(p); B.prevPos.copy(p); B.up.copy(up ?? v.set(0, 1, 0)); B.prevUp.copy(B.up); B.fwd.addScaledVector(B.up, -B.fwd.dot(B.up)); if (B.fwd.lengthSq() < 1e-4) B.fwd.set(1, 0, 0); B.fwd.normalize(); B.prevFwd.copy(B.fwd); B.speed = B.turn = B.vy = 0; B.mode = 'ground'; }
  startle(f: number): void { this.rt.mood.fear = clamp(Math.max(this.rt.mood.fear, f)); this.rt.mood.arousal = 1; }
  calm(by: number): void { this.rt.mood.fear = toward(this.rt.mood.fear, 0, by); }
}
