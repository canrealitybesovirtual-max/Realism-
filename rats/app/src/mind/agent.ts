import { Vector3 } from 'three';
import {
  HOUR,
  type Act,
  type Affordance,
  type Attempt,
  type BehaviourId,
  type Body,
  type Needs,
  type NavOptions,
  type PathJob,
  type Rat,
  type RatId,
  type RatRuntime,
  type Where,
} from '../core/types';
import { askRoom, openWay, Trunk } from './crowd';
import type { Hub } from './hub';
import { Learner, readMemory, type CueTrick } from './learning';
import { readMaze, type MazeMemory } from './maze';
import { Mover } from './mover';
import { playful } from './needs';
import { fits, type Berth } from './places';
import { CAGE, CAPACITY } from '../world/kinds';
import { clamp, lerp, toward } from './util';

/** Waits for something: called every step until it returns true. */
export type Tick = (dt: number, bio: number) => boolean;
/** What a rat is up to, written as a little story: `yield` a Tick to wait, `yield*` another story to do it. `finally` tidies up when interrupted. */
export type Script<T = void> = Generator<Tick, T, void>;
/** 0 idle hands, 1 ordinary, 2 busy (a need or a person), 3 cannot be interrupted. */
export type Hold = 0 | 1 | 2 | 3;
export type Gait = 'creep' | 'amble' | 'walk' | 'trot' | 'run' | 'flee';
/** In no hurry. */
const CALM: ReadonlySet<Gait> = new Set(['creep', 'amble', 'walk', 'trot']);
/** Metres per second for a grown rat. Walking rats do 0.1-0.3, a gallop is about 1. */
const PACE: Record<Gait, [number, number]> = {
  creep: [0.075, 1.2],
  amble: [0.14, 1.6],
  walk: [0.22, 2],
  trot: [0.42, 2.8],
  run: [0.8, 4.5],
  flee: [1.2, 8],
};

export interface ActOpts {
  power?: number;
  look?: Vector3 | null;
  partner?: RatId | null;
  holding?: Act['holding'];
  side?: number;
  dur?: number;
}
export interface GoOpts {
  gait?: Gait;
  as?: BehaviourId;
  holding?: Act['holding'];
  partner?: RatId | null;
  near?: number;
  climb?: boolean;
  look?: Vector3 | null;
  /** Stop early when this becomes true. */ until?: () => boolean;
  /** Is the way that has been found (`mover`) one it wants to take? */ way?: () => boolean;
}

const v = new Vector3(),
  aside = new Vector3(),
  AVOID: { pos: Vector3; r: number }[] = [];
for (let i = 0; i < 12; i++) AVOID.push({ pos: new Vector3(), r: 0.07 });
/** From the middle of your open hand to where a rat has room beside it (m). */
const HAND = 0.1;

/** Things done sitting in one place, for which the whole body wants room; and where nose and rump are from the middle of a grown rat. */
const SEATED: ReadonlySet<BehaviourId> = new Set(['groomFace', 'groomFlank', 'rest', 'idle', 'rearUp', 'yawn', 'stretch', 'flop']);
const ENDS = [0.1, -0.085];
/** Things one can go on doing while turning round. */
const UPRIGHT: ReadonlySet<BehaviourId> = new Set(['walk', 'idle', 'sniff', 'freeze', 'peek']);
/** Seconds after which a rat tries again what it could not get at. */
const RETRY = 60;
/** Grams of a whole treat. */
export const TREAT = CAPACITY.treat!;
/** From this many rats on it is a crowd. */
const CROWDED = 8;

export class Agent {
  readonly rt: RatRuntime;
  readonly body: Body;
  readonly act: Act;
  readonly mover: Mover;
  readonly learner: Learner;
  /** The way being looked for, and what this rat can manage on it. */
  private readonly search: PathJob = { waiting: false };
  private readonly way: NavOptions;
  // ── the story now going on
  private script: Script | null = null;
  private tick: Tick | null = null;
  goal = '';
  hold: Hold = 0;
  since = 0;
  thinkAt = 0;
  // ── drives that are nobody else's business (0..1): grooming due, teeth to wear down, a stretch after sleep
  dirt: number;
  gnaw: number;
  /** Wish to romp with a friend, 0..1. No toy stills it: a wheel tires the legs, but only another rat can be pinned. */
  romp: number;
  /** Needs shown while days fly past; `sim/care` owns the real ones then. */
  private readonly show: Needs;
  /** Worry about you (0..1), interest worn off you, and gains in trust worn off for now. */
  wary = 0;
  bored = 0;
  /** Were you near when it last looked? */
  attended = false;
  fresh = 1;
  metAt = -1e9;
  /** How much each pastime has been done lately, and places stopped at lately. */
  readonly lately: Record<string, number> = {};
  readonly spots: Vector3[] = [];
  private spot = 0;
  /** Item ids this rat has looked into, with their place, so a moved thing is new again. */
  readonly knownItems = new Map<string, number>();
  novel: string | null = null;
  novelty = 0;
  /** Things that could not be reached or had nothing to give, and until when it does not try them again. */
  private readonly cant = new Map<string, number>();
  private cantVersion = -1;
  /** With another rat in a joint action: bodies may touch. */
  duet: { over: boolean; a: Agent; b: Agent } | null = null;
  packed = false;
  /** Its place in a bed or hideout with walls. */
  berth: Berth | null = null;
  passing = 0;
  blocked = 0;
  /** When it was last on its way somewhere. */
  movedAt = -1e9;
  /** When another body last leaned on this one. */
  pressed = -1e9;
  /** Food in the mouth or paws (g), what it is, and how much there was of it when the piece was whole. */
  mouthful = 0;
  morsel = 1;
  food: 'pellet' | 'treat' = 'pellet';
  lastMeal = -1e9;
  ateAt = -1e9;
  awakeSince = 0;
  asleep = false;
  sleptAt = -1e9;
  heldFor = 0;
  /** Treats eaten lately (1 = has had enough), and when the last one came. */
  full = 0;
  paidAt = -1e9;
  /** When a click last told it that a treat is coming. */
  clickedAt = -1e9;
  /** When it last heard a click, whatever that meant to it. */
  clickAt = -1e9;
  /** A signal given while it was still chewing: answered when it has swallowed. */
  asked: { trick: CueTrick; pos: Vector3; at: number } | null = null;
  chasedAt = -1e9;
  /** How it answered the last signal, and when it was done (seconds of the clock). */
  attempt: Attempt | null = null;
  attemptAt = -1e9;
  /** Blood still up from a romp, a run or a fright (0..1). Nobody falls asleep on it: first it washes and rests. */
  heat = 0;
  readonly look = new Vector3();
  readonly gazeAt = new Vector3();
  private gazeUntil = 0;
  private morphAt = -1e9;
  /** How covered it is where it stands (looked up a few times a second). */
  cover = 0;
  readonly coverAt = new Vector3(0, -9, 0);
  coverOf = -1;
  /** Its body as the others run into it. */
  readonly trunk = new Trunk();
  /** The maze it knows best, saved inside its learning. */
  maze!: MazeMemory;
  /** How strong the wish was that started what it is doing. */
  drive = 0;
  brisk = 1;
  home: string | null = null;
  /** Where she raises her pups. */
  litterBed: string | null = null;

  constructor(
    readonly hub: Hub,
    public rat: Rat,
  ) {
    const r = hub.rng,
      B: Body = (this.body = {
        pos: new Vector3(...rat.pos),
        prevPos: new Vector3(...rat.pos),
        up: new Vector3(0, 1, 0),
        prevUp: new Vector3(0, 1, 0),
        fwd: new Vector3(Math.sin(rat.yaw), 0, Math.cos(rat.yaw)),
        prevFwd: new Vector3(Math.sin(rat.yaw), 0, Math.cos(rat.yaw)),
        speed: 0,
        turn: 0,
        mode: 'ground',
        surface: 'bedding',
        vy: 0,
      });
    this.way = { climb: false, jump: 0, radius: 0.03, avoid: [], job: this.search, work: hub.work };
    this.act = { id: 'idle', t: 0, dur: 1, power: 0.5, look: null, partner: null, holding: null, left: 1, side: 0 };
    this.rt = {
      rat,
      morph: hub.deps.morphOf(rat, hub.state.time.bio),
      body: B,
      act: this.act,
      mood: { fear: 0, joy: 0.2, arousal: 0.4, sleepiness: rat.needs.sleep },
      gaze: null,
    };
    this.mover = new Mover(B, this.rt.morph.scale);
    const mem = readMemory(rat.learn, hub.state.time.bio);
    this.maze = readMaze((rat.learn as { maze?: unknown } | null)?.maze);
    this.learner = new Learner(mem);
    rat.learn = Object.assign(mem, { maze: this.maze });
    this.dirt = r.range(0.1, 0.6);
    this.gnaw = r.range(0, 0.5);
    this.show = { ...rat.needs };
    this.reshape();
    this.romp = rat.needs.play * playful(this);
    for (let i = 0; i < 10; i++) this.spots.push(new Vector3(0, -9, 0));
    this.thinkAt = r.range(0, 0.6);
  }

  get id(): RatId {
    return this.rat.id;
  }
  get zone(): Where {
    return this.rat.where;
  }
  get needs(): Needs {
    return this.hub.live ? this.rat.needs : this.show;
  }
  get trust(): number {
    return this.rat.trust;
  }
  get fear(): number {
    return this.rt.mood.fear;
  }
  get stage(): RatRuntime['morph']['stage'] {
    return this.rt.morph.stage;
  }
  get days(): number {
    return (this.hub.state.time.bio - this.rat.born) / 86400;
  }
  /** Withdrawn from being alone or ill, 0..1. */
  get low(): number {
    return clamp(
      Math.max((this.rat.needs.company - 0.78) / 0.2, this.rat.illness ? this.rat.illness.severity * 1.2 - 0.2 : 0, (0.4 - this.rat.health) * 2.5),
    );
  }
  get size(): number {
    return this.rt.morph.scale;
  }
  sees(o: Vector3): number {
    return this.body.pos.distanceTo(o);
  }
  /** The copy of the needs used above 60x starts from the real ones. */
  borrowNeeds(): void {
    Object.assign(this.show, this.rat.needs);
  }

  /** Body and pace for its age, a few times an hour of its life; minute by minute while a litter is born and her belly goes down. */
  reshape(): void {
    const bio = this.hub.state.time.bio,
      { pregnancy, lastLitter } = this.rat,
      wait = Math.abs(bio - (pregnancy?.due ?? lastLitter)) < 5 * HOUR ? 60 : this.days < 40 ? 900 : 7200;
    if (Math.abs(bio - this.morphAt) < wait) return;
    this.morphAt = bio;
    Object.assign(this.rt.morph, this.hub.deps.morphOf(this.rat, bio));
    const m = this.rt.morph;
    this.mover.size = m.scale;
    this.brisk = Math.sqrt(m.scale) * (0.45 + 0.55 * m.energy) * (0.12 + 0.88 * m.coordination);
    const p = this.rat.personality,
      age = m.stage === 'juvenile' || m.stage === 'adolescent' ? 1.15 : m.stage === 'senior' ? 0.75 : m.stage === 'pup' ? 0.8 : 1;
    this.learner.quick = age * (0.7 + 0.4 * p.curious + 0.2 * p.food) * (0.7 + 0.3 * this.rat.health);
  }

  // ─────────────────────────────── running the story
  begin(goal: string, hold: Hold, script: Script): void {
    this.drop();
    this.goal = goal;
    this.hold = hold;
    this.since = this.hub.clock;
    this.lately[goal] = Math.min(1, (this.lately[goal] ?? 0) + 0.34);
    this.script = script;
    this.tick = null;
  }
  /** End what is going on; its `finally` blocks run now. */
  drop(): void {
    const s = this.script;
    this.script = null;
    this.tick = null;
    if (s) s.return();
    // (A story that never came to its first word has nothing to end: what was put in its mouth for it falls all the same.)
    if (this.mouthful > 0) this.letGo();
    this.goal = '';
    this.hold = 0;
    this.drive = 0;
  }
  get idle(): boolean {
    return !this.script;
  }
  run(dt: number, bio: number): void {
    this.act.t += dt;
    if (this.act.holding) this.act.left = this.share;
    if (this.script && (!this.tick || this.tick(dt, bio))) {
      this.tick = null;
      const s = this.script,
        r = s.next();
      if (this.script !== s) return;
      if (r.done) {
        this.script = null;
        this.goal = '';
        this.hold = 0;
      } else this.tick = r.value;
    }
  }

  // ─────────────────────────────── food in its paws
  /** Takes a piece of food up in its teeth: it has it, whatever it does, until it is eaten, taken away or let go. */
  take(food: 'pellet' | 'treat', grams: number, whole = grams): void {
    this.food = food;
    this.mouthful = grams;
    this.morsel = whole;
  }
  /** From this moment on that is between its teeth, or nothing any more. */
  holds(what: Act['holding']): void {
    this.act.holding = what;
    this.act.left = what ? this.share : 0;
  }
  /** Empty paws: what it has not eaten by now falls, and the rest of a treat lies there for whoever comes for it. (A last crumb goes down.) */
  letGo(): void {
    const { hub, body, act, zone } = this;
    act.left = this.mouthful > 0 && act.holding ? this.share : 0;
    act.holding = null;
    this.mouthful = 0;
    if (this.food !== 'treat' || act.left < 0.12 || !hub.nav(zone) || hub.state.rats[this.id] !== this.rat) return;
    // (Between its paws.)
    v.copy(body.pos).addScaledVector(body.fwd, 0.047 * this.size);
    v.y += 0.012 * this.size;
    hub.world.spawn('treat', zone, hub.world.project(v, zone, hub.hit, 0.12) ? hub.hit.pos : body.pos, hub.state, 0, act.left, v);
    act.left = 0;
  }
  private get share(): number {
    const { holding } = this.act;
    return holding === 'pellet' || holding === 'treat' ? clamp(this.mouthful / this.morsel) : 1;
  }

  // ─────────────────────────────── acting
  set(id: BehaviourId, o: ActOpts = {}): void {
    const a = this.act;
    a.id = id;
    a.t = 0;
    a.dur = o.dur ?? Infinity;
    a.power = clamp(o.power ?? 0.6);
    a.partner = o.partner ?? null;
    a.holding = o.holding ?? (this.mouthful > 0 ? this.food : null);
    if (a.holding) a.left = this.share;
    a.side = o.side ?? 0;
    if (o.look) {
      this.look.copy(o.look);
      a.look = this.look;
    } else a.look = null;
  }
  /** Do something for a while. */
  *pose(id: BehaviourId, seconds: number, o: ActOpts = {}): Script {
    // (No headroom to rear up under a shelf or in a house.)
    if (id === 'rearUp' && this.cover > 0.8) id = 'sniff';
    if (seconds > 1.2 && SEATED.has(id)) yield* this.faceIn();
    this.set(id, { ...o, dur: seconds });
    yield () => this.act.t >= seconds;
  }
  /** Be still and take the world in for a moment. */
  *pause(seconds: number): Script {
    yield* this.pose('idle', seconds, { power: 0.4 });
  }
  *sniff(seconds: number, look: Vector3 | null = null, power = 0.6): Script {
    yield* this.pose('sniff', seconds, { look, power });
  }
  *turn(to: Vector3, rate = 3): Script {
    v.subVectors(to, this.body.pos);
    v.addScaledVector(this.body.up, -v.dot(this.body.up));
    if (v.lengthSq() < 1e-8 || v.angleTo(this.body.fwd) < 0.09) return;
    this.mover.face(v, rate * (0.5 + 0.5 * this.brisk));
    // (The feet step round by themselves; standing or sniffing it simply goes on doing so.)
    if (!UPRIGHT.has(this.act.id)) this.set(this.act.holding ? 'carry' : 'walk', { power: 0.3, holding: this.act.holding });
    const from = this.hub.clock;
    yield () => !this.mover.busy || this.hub.clock - from > 2.5;
    this.mover.stop();
  }
  /** How far the nose or the rump would stick out through the wire, facing this way, here or there (m). */
  sticksOut(x: number, z: number, p = this.body.pos): number {
    let out = 0;
    if (this.zone !== 'cage') return 0;
    for (const l of ENDS) {
      const px = p.x + x * l * this.size,
        pz = p.z + z * l * this.size;
      out += Math.max(0, CAGE.x0 - px, px - CAGE.x1) + Math.max(0, CAGE.z0 - pz, pz - CAGE.z1);
    }
    return out;
  }
  /** Before sitting down to something: turn away from the wire far enough for the whole rat to fit. */
  *faceIn(): Script {
    const f = this.body.fwd;
    if (this.berth || this.duet || this.body.mode !== 'ground' || this.body.up.y < 0.9) return;
    if (this.sticksOut(f.x, f.z) < 0.01) return;
    const yaw = Math.atan2(f.x, f.z);
    let best = 1e9,
      to = yaw;
    for (let k = -6; k <= 6; k++) {
      const y = yaw + (k * Math.PI) / 6,
        cost = this.sticksOut(Math.sin(y), Math.cos(y)) + Math.abs(k) * 0.002;
      if (cost < best) {
        best = cost;
        to = y;
      }
    }
    if (to !== yaw) yield* this.turnYaw(to, 3.5);
  }
  *turnYaw(yaw: number, rate = 3): Script {
    yield* this.turn(new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).add(this.body.pos), rate);
  }

  setPace(g: Gait, vary = 1): void {
    const [p, push] = PACE[g];
    this.mover.pace = Math.max(0.018, p * this.brisk * vary);
    this.mover.push = push;
  }
  get canClimb(): boolean {
    const m = this.rt.morph;
    return m.coordination > 0.62 && m.belly < 0.6 && this.days > 20;
  }
  get leapLimit(): number {
    const m = this.rt.morph;
    return m.coordination < 0.5
      ? 0.12 * m.coordination
      : lerp(0.14, 0.34, clamp((m.coordination - 0.5) * 2.2)) * Math.min(1.05, m.scale) * (1 - 0.6 * m.belly);
  }

  /** Your open hand lies there. */
  private get handLies(): boolean {
    const { offer } = this.hub;
    return offer.active && offer.what === 'hand';
  }
  /** A place under your hand is taken: beside it then. */
  private besideHand(to: Vector3): void {
    const { offer, world, hit } = this.hub;
    if (!this.handLies || this.goal === 'hand' || to.distanceToSquared(offer.pos) > HAND * HAND) return;
    aside.subVectors(to, offer.pos).setY(0);
    if (aside.lengthSq() < 1e-4) aside.subVectors(this.body.pos, offer.pos).setY(0);
    aside.setLength(HAND).add(offer.pos).setY(to.y);
    if (world.project(aside, this.zone, hit, 0.1)) to.copy(hit.pos);
  }

  /** Find a way: floor and furniture before the wire, unless told to climb. Null while the search is still going on. */
  private route(to: Vector3, climb: boolean): boolean | null {
    const o = this.way;
    if (!this.search.waiting) {
      const about = o.avoid!;
      about.length = 0;
      for (const other of this.hub.list)
        if (
          other !== this &&
          about.length < AVOID.length &&
          other.zone === this.zone &&
          other.body.speed < 0.05 &&
          other.body.pos.distanceToSquared(to) > 0.012
        ) {
          const s = AVOID[about.length]!;
          s.pos.copy(other.body.pos);
          s.r = 0.075 * other.size;
          about.push(s);
        }
      // Round your open hand as well.
      const { offer } = this.hub;
      if (this.handLies && about.length < AVOID.length) {
        const s = AVOID[about.length]!;
        s.pos.copy(offer.pos);
        s.r = HAND;
        about.push(s);
      }
      o.climb = climb || this.canClimb;
      o.climbCost = climb ? 1.7 : 3.5;
      o.jump = this.leapLimit;
      o.radius = clamp(0.032 * this.size, 0.016, 0.034);
    }
    const p = this.hub.world.path(this.body.pos, to, this.zone, o);
    if (this.search.waiting) return null;
    // (The nearest place to stand may be on the floor below: that is not where it wanted to go.)
    if (!p || Math.abs(p[p.length - 1]!.pos.y - to.y) > 0.08) return false;
    this.mover.follow(p);
    return true;
  }
  /** Close to a place, and no wall in between. */
  private beside(to: Vector3, near: number): boolean {
    return this.body.pos.distanceTo(to) < near && openWay(this, to);
  }
  /** Go somewhere. False when there is no way or something kept getting in it. */
  *go(to: Vector3, o: GoOpts = {}): Script<boolean> {
    const hub = this.hub,
      goal = to.clone(),
      near = o.near ?? 0,
      // Where many live together nobody stands waiting for long.
      patience = hub.list.length < CROWDED ? 0.9 : 0.5;
    let waited = 0,
      asked = false;
    try {
      if (this.mover.bound) yield () => !this.mover.bound;
      for (let tries = 0; tries < 5; tries++) {
        this.besideHand(goal);
        if (this.body.pos.distanceTo(goal) < 0.006 || (near > 0 && this.beside(goal, near))) return true;
        const wire = o.climb ?? false;
        const stuck = this.mover.phase === 'stuck';
        let way = this.route(goal, wire);
        if (way === null) yield () => (way = this.route(goal, wire)) !== null;
        if (!way || o.way?.() === false) return false;
        this.setPace(o.gait ?? 'walk', hub.rng.range(0.86, 1.14));
        // It has only just got here, or has just given up a leap: before it turns back, or tries from another side, it looks about.
        if (!this.duet && CALM.has(o.gait ?? 'walk') && (tries ? stuck : hub.clock - this.movedAt < 1.5 && this.mover.behind > 1.4))
          this.mover.wait = hub.rng.range(0.9, 2);
        this.blocked = 0;
        const version = hub.world.version,
          from = hub.clock,
          hand = this.handLies && hub.offer.since;
        let quit = false,
          rest = -1,
          legs = 0;
        yield dt => {
          this.movedAt = hub.clock;
          const m = this.mover,
            free = m.motion !== 'air' && m.motion !== 'aim' && m.motion !== 'land' && m.motion !== 'still';
          this.wear(o);
          if (free && ((near > 0 && this.beside(goal, near)) || o.until?.())) {
            quit = true;
            return true;
          }
          if (free && (hub.world.version !== version || (this.handLies && hub.offer.since) !== hand)) return true;
          // Held up: it waits for somebody, or leans against them and gets nowhere.
          if (!free || rest < 0) {
            rest = m.rest;
            legs = 0;
          } else if ((legs += this.body.speed * dt) > 0.03) {
            if (rest - m.rest < 0.4 * legs && hub.clock - this.pressed < 0.3) this.blocked = 1;
            rest = m.rest;
            legs = 0;
          }
          this.blocked = m.clear < 0.5 && free ? this.blocked + dt : Math.max(0, this.blocked - dt);
          return !m.busy || this.blocked > patience || hub.clock - from > 40;
        };
        if (quit) return true;
        // (A very long way is walked in two goes.)
        if (this.mover.phase === 'done' && this.body.pos.distanceTo(goal) < 0.06) return true;
        // It has waited, gathered to spring, for the place where it would land: whoever sits there is asked, once.
        if (this.mover.phase === 'stuck') {
          if (asked) return false;
          asked = true;
          askRoom(this);
        }
        // Somebody will not move: look for another way, and in the end squeeze past, over or under, as rats do.
        if (this.blocked > patience) {
          askRoom(this);
          waited += patience;
          if (waited > 0.8) this.passing = clamp(0.3 / this.mover.pace, 1.6, 4);
        }
      }
      return this.body.pos.distanceTo(goal) < 0.05;
    } finally {
      this.search.waiting = false;
      this.passing = 0;
      this.mover.stop();
    }
  }
  /** While on the way, look like what the legs are doing. */
  private wear(o: GoOpts): void {
    const m = this.mover.motion;
    let id: BehaviourId =
      m === 'still' ? 'sniff' : m === 'climb' ? 'climb' : m === 'squeeze' ? 'squeeze' : m === 'aim' || m === 'air' ? 'jump' : 'walk';
    // (With a ball between its teeth there is no sniffing at the ground while it waits.)
    if (o.as && (id === 'walk' || (m === 'still' && o.holding === 'ball'))) id = o.as;
    if (this.act.id !== id || (m === 'still' && this.act.partner))
      this.set(id, {
        power: clamp(this.mover.pace),
        holding: o.holding ?? null,
        partner: m === 'still' ? null : (o.partner ?? null),
        look: o.look ?? (id === 'jump' ? this.mover.goal : null),
      });
  }

  // ─────────────────────────────── places
  can(a: Affordance): boolean {
    if (this.cantVersion !== this.hub.world.version) {
      this.cantVersion = this.hub.world.version;
      this.cant.clear();
    }
    const not = this.cant.get(a.id);
    if (not !== undefined) {
      if (this.hub.clock < not) return false;
      this.cant.delete(a.id);
    }
    return a.users.has(this.id) || (a.users.size < a.capacity && !(a.capacity === 1 && this.taken(a.pos)) && fits(this, a));
  }
  /** Leave this one alone for a while. */
  shun(a: Affordance): void {
    this.can(a);
    this.cant.set(a.id, this.hub.clock + RETRY);
  }
  /** Is somebody sitting right there, though not on account of the thing? */
  private taken(p: Vector3): boolean {
    for (const o of this.hub.list) if (o !== this && !o.mover.busy && o.zone === this.zone && o.body.pos.distanceToSquared(p) < 0.0049) return true;
    return false;
  }
  /** Walk to a thing, claim it and face it. */
  *visit(a: Affordance, o: GoOpts = {}): Script<boolean> {
    this.leave();
    a.users.add(this.id);
    // Places are laid out for a grown rat; under a spout, which is out of a small one's reach from there, that one steps in closer.
    const near = a.kind === 'water' ? 1 - Math.min(1, this.size) : 0,
      to = v.lerpVectors(a.pos, a.focus, near).setY(a.pos.y);
    if (!(yield* this.go(to, { ...o, climb: o.climb || a.kind === 'climb' }))) {
      if (this.body.pos.distanceTo(a.pos) > 0.05) this.shun(a);
      this.leave();
      return false;
    }
    if (a.kind !== 'climb' && a.kind !== 'perch' && Math.abs(a.focus.x - a.pos.x) + Math.abs(a.focus.z - a.pos.z) > 0.015) yield* this.turnYaw(a.yaw);
    return true;
  }
  /** Give up every claim. */
  leave(): void {
    this.berth = null;
    for (const a of this.hub.world.affordances(this.zone)) if (a.users.size) a.users.delete(this.id);
  }
  /** Remember stopping here, so the next trip goes elsewhere. */
  mark(p: Vector3): void {
    this.spots[this.spot]!.copy(p);
    this.spot = (this.spot + 1) % this.spots.length;
  }
  /** 0..1 how recently this neighbourhood was visited. */
  stale(p: Vector3): number {
    let s = 0;
    for (let i = 0; i < this.spots.length; i++) {
      const d = this.spots[i]!.distanceTo(p);
      if (d < 0.14) s = Math.max(s, (1 - d / 0.14) * (1 - ((this.spot - 1 - i + this.spots.length) % this.spots.length) / this.spots.length));
    }
    return s;
  }

  gaze(at: Vector3 | null, seconds = 1.5): void {
    if (!at) {
      this.rt.gaze = null;
      return;
    }
    this.gazeAt.copy(at);
    this.rt.gaze = this.gazeAt;
    this.gazeUntil = this.hub.clock + seconds;
  }
  ageGaze(): void {
    if (this.rt.gaze && this.hub.clock > this.gazeUntil) this.rt.gaze = null;
  }
  /** Put the body somewhere at once (moved by hand, taken out of a wall). */
  place(p: Vector3, up?: Vector3): void {
    const B = this.body;
    this.mover.phase = 'idle';
    B.pos.copy(p);
    B.prevPos.copy(p);
    B.up.copy(up ?? v.set(0, 1, 0));
    B.prevUp.copy(B.up);
    B.fwd.addScaledVector(B.up, -B.fwd.dot(B.up));
    if (B.fwd.lengthSq() < 1e-4) B.fwd.set(1, 0, 0);
    B.fwd.normalize();
    B.prevFwd.copy(B.fwd);
    B.speed = B.turn = B.vy = 0;
    B.mode = 'ground';
  }
  startle(f: number): void {
    this.rt.mood.fear = clamp(Math.max(this.rt.mood.fear, f));
    this.warm(f);
    this.rt.mood.arousal = 1;
  }
  /** Exertion or excitement: it takes minutes to settle. */
  warm(by: number): void {
    this.heat = Math.min(1, this.heat + by);
  }
  calm(by: number): void {
    this.rt.mood.fear = toward(this.rt.mood.fear, 0, by);
  }
}
