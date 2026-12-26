/**
 * Shared contracts. Every module talks to the others only through what is declared here.
 *
 * Units: metres, kilograms, seconds, radians. World is Y up (see docs/ARCHITECTURE.md for the room layout).
 * Rat model space: +Z = nose, +Y = up, +X = the rat's LEFT, origin on the ground under the middle of the body.
 */
import type * as THREE from 'three';
import type { Tuner } from './tv';

// ───────────────────────────────────────────── time
export const MIN = 60,
  HOUR = 3600,
  DAY = 86400;
/**
 * Biological seconds per wall second. 0 pause, 1 real time, 10 ten minutes a minute (an evening lasts about forty minutes: the
 * comfortable pace for sitting with them, and how a new game starts), 60 an hour a minute, 1440 a day a minute, 10080 a week a minute.
 */
export type Speed = 0 | 1 | 10 | 60 | 1440 | 10080;
export const SPEEDS: readonly Speed[] = [0, 1, 10, 60, 1440, 10080];
/** Up to this speed needs are lived out by behaviour; above it `sim/care` feeds, waters and ages the rats statistically. */
export const LIVE_SPEED = 60;

export interface TimeState {
  /** Biological seconds since the save began. Clock hour of day = (bio / HOUR) % 24. */
  bio: number;
  speed: Speed;
  /** Date.now() at the last save, for time away. */
  savedAt: number;
}

// ───────────────────────────────────────────── genetics
export type Sex = 'f' | 'm';
/** Allele order in a pair carries no meaning except [from mother, from father]. */
export type Locus = 'A' | 'B' | 'D' | 'P' | 'C' | 'H' | 'Re' | 'Du';
/**
 * A: 'A' agouti > 'a' black.  B: 'B' > 'b' chocolate.  D: 'D' > 'd' blue dilution.  P: 'P' > 'p' pink-eyed dilution.
 * C: 'C' full > 'ch' himalayan > 'c' albino (series, hides other colours).
 * H: 'H' self, 'h' hooded; H/h shows a white belly patch (berkshire).  Re: 'Re' rex > 're'.  Du: 'Du' > 'du' dumbo.
 */
export type Allele = string;
export type Genotype = Record<Locus, [Allele, Allele]>;
export interface Polygenes {
  /** Each a list of additive effects per haplotype pair, ~N(0,1) in sum. */
  size: number[];
  bold: number[];
  curious: number[];
  social: number[];
  food: number[];
  calm: number[];
  hardy: number[];
}
export interface Genome {
  loci: Genotype;
  poly: Polygenes;
}

/** What the coat shader needs. Colours are linear RGB 0..1. */
export interface CoatLook {
  name: string; // "Black hooded rex dumbo"
  base: [number, number, number]; // guard hair colour over the back
  under: [number, number, number]; // belly / undercoat colour
  tick: number; // 0..1 agouti banding strength
  tickColor: [number, number, number];
  hooded: number; // 0 self, 1 hooded (white body, coloured hood + spine stripe)
  berkshire: number; // 0..1 white belly and feet
  /** 0..1 himalayan: `base` shows only on nose, ears, feet and tail root, the body takes `under`. Below 1 (siamese) the body also shades toward `base` over the rump. */
  points: number;
  albino: boolean;
  eye: [number, number, number]; // black, ruby or pink
  skin: [number, number, number]; // ears, feet, tail skin
  rex: number; // 0..1 curl
  dumbo: boolean;
  /** Per-rat pattern variation seed 0..1 (hood edge, stripe breaks). */
  seed: number;
}

// ───────────────────────────────────────────── rat (plain, serialisable)
export type RatId = string;
export type NeedId = 'hunger' | 'thirst' | 'sleep' | 'warmth' | 'safety' | 'company' | 'play' | 'curiosity';
export const NEEDS: readonly NeedId[] = ['hunger', 'thirst', 'sleep', 'warmth', 'safety', 'company', 'play', 'curiosity'];
/** 0 = fully satisfied, 1 = desperate. */
export type Needs = Record<NeedId, number>;
/** 0..1, 0.5 average. */
export interface Personality {
  bold: number;
  curious: number;
  social: number;
  food: number;
  calm: number;
}

export type LifeStage = 'pup' | 'juvenile' | 'adolescent' | 'adult' | 'senior';

/** Body shape for the renderer, a pure function of age, sex, genome, condition and pregnancy (`sim/lifecycle.morphOf`). */
export interface Morph {
  /** Uniform scale on the rigged model (1 = a 300 g adult). */
  scale: number;
  head: number; // head bone scale relative to the body, >1 in pups
  ears: number; // ear scale, ~0.3 newborn, 1 adult (dumbo handled by the coat)
  legs: number; // leg length ratio
  tail: number; // tail length ratio
  pup: number; // 0..1 blunt muzzle, round body
  fat: number; // -1 thin .. +1 fat
  belly: number; // 0..1 pregnancy
  fur: number; // 0 bald, 1 full length
  pink: number; // 0..1 bare pink skin (newborn 1)
  grey: number; // 0..1 brownish-grey, sparse old coat
  eyesOpen: number; // 0..1
  /** 0..1 how well it moves: wobbly crawl near 0. */
  coordination: number;
  /** 0..1 energy multiplier for speed and activity. */
  energy: number;
  stage: LifeStage;
}

export type Where = 'cage' | 'bed' | 'floor' | 'maze' | 'hand' | 'shoulder' | 'desk';

export interface Skill {
  /** Trained cue -> action value from the learner, 0..1 success tendency (derived, for the records page). */
  level: number;
  trials: number;
  lastBio: number;
}
export interface PlaceMemory {
  x: number;
  y: number;
  z: number;
  zone: Where;
  kind: 'food' | 'water' | 'nest' | 'danger' | 'fun';
  value: number;
  bio: number;
}
export interface Bond {
  affinity: number;
  dominance: number;
  met: number;
} // affinity -1..1, dominance -1..1 (+ = I outrank them)
/** `sire` is the father's genome, kept because he may have left by the birth. */
export interface Pregnancy {
  fatherId: RatId;
  sire: Genome;
  conceived: number;
  due: number;
  litter: number;
  coi: number;
}
export interface WeightPoint {
  bio: number;
  g: number;
}

export interface Rat {
  id: RatId;
  name: string;
  sex: Sex;
  genome: Genome;
  coat: CoatLook;
  born: number; // bio seconds, may be negative (older than the save)
  lifespan: number; // bio seconds, natural length drawn at birth from genes, sex and inbreeding
  motherId: RatId | null;
  fatherId: RatId | null;
  coi: number; // inbreeding coefficient 0..1
  personality: Personality;
  /** kg. */
  weight: number;
  adultWeight: number;
  weights: WeightPoint[];
  needs: Needs;
  health: number; // 0..1
  illness: null | { kind: 'respiratory' | 'mites' | 'overgrown-teeth' | 'lump' | 'injury'; since: number; severity: number; treated: boolean };
  /** 0..1 trust in the player; `handled` counts gentle handling, `scares` frights by the player. */
  trust: number;
  handled: number;
  scares: number;
  bonds: Record<RatId, Bond>;
  places: PlaceMemory[];
  /** Learner state, owned by mind/learning (Q values, eligibility, seen counts). */
  learn: unknown;
  skills: Partial<Record<TrickId, Skill>>;
  pregnancy: Pregnancy | null;
  lastLitter: number; // bio of the last birth, -Infinity saved as null-safe large negative
  neutered: boolean;
  where: Where;
  /** Last position, restored on load. */
  pos: [number, number, number];
  yaw: number;
  source: 'breeder' | 'rescue' | 'bred';
  acquired: number;
  showWins: number;
}
export interface Memorial {
  rat: Pick<Rat, 'id' | 'name' | 'sex' | 'coat' | 'born' | 'motherId' | 'fatherId' | 'source'>;
  died: number;
  cause: string;
  words: string;
  photo: string | null;
}

// ───────────────────────────────────────────── things you own
export type ItemKind =
  | 'foodBowl'
  | 'waterBottle'
  | 'wheel'
  | 'tunnel'
  | 'hammock'
  | 'nestBox'
  | 'chewBlock'
  | 'digBox'
  | 'shelf'
  | 'ramp'
  | 'rope'
  | 'lever'
  | 'gap'
  | 'mazeWall'
  | 'mazeGoal'
  | 'mazeStart'
  | 'ball'
  | 'treat'
  | 'nesting';
export interface PlacedItem {
  id: string;
  kind: ItemKind;
  zone: Where;
  x: number;
  y: number;
  z: number;
  yaw: number;
  wear: number;
  /** food g, water ml, bedding depth... */ amount: number;
  variant: number;
  /** Nest box only: its hinged roof stands open (missing = shut). Change it through `World.setLid`. */
  lid?: boolean;
  /** Ramp only: how high its upper end stands (m). Worked out from what it is leaned on when it is put down. */
  rise?: number;
  /** In a hand at the moment, on its way elsewhere: it counts nowhere. Never saved; a game taken up again finds it where it stood. */
  held?: true;
}
export interface Housing {
  /** 'standard' is rat_cage.glb; 'tall' adds a second storey (needs the bigger-housing purchase). */
  cage: 'standard' | 'tall';
  bedding: 'none' | 'paper' | 'hemp' | 'aspen';
  beddingClean: number;
  doorOpen: boolean;
  /** Second cage section for keeping the sexes apart. */
  divider: boolean;
}
export type TxKind = 'allowance' | 'adopt' | 'supplies' | 'vet' | 'rehome' | 'show' | 'training' | 'gift';
export interface Tx {
  bio: number;
  kind: TxKind;
  label: string;
  amount: number;
}
export interface Economy {
  money: number;
  ledger: Tx[];
  nextAllowance: number;
  listings: Listing[];
  listingsUntil: number;
  stock: Record<string, number>;
  reputation: number;
  requests: HomeRequest[];
  shows: { nextBio: number; entered: RatId[] };
  /** The rescue looks in now and then. `kept`: 0..1 how the rats have been looked after lately, the average she goes by. */
  visits: { nextBio: number; kept: number };
}
export interface Listing {
  id: string;
  from: 'breeder' | 'rescue';
  seller: string;
  rat: Rat;
  price: number;
  note: string;
  bondedWith: string | null;
}
export interface HomeRequest {
  id: string;
  home: string;
  about: string;
  wants: { sex: Sex | null; maxAgeDays: number; minTrust: number; trick: TrickId | null; pairs: boolean };
  pays: number;
  until: number;
  good: boolean;
}

export type AlertKind = 'info' | 'care' | 'birth' | 'death' | 'health' | 'social' | 'money' | 'training';
export interface Alert {
  id: number;
  bio: number;
  kind: AlertKind;
  text: string;
  ratId: RatId | null;
  read: boolean;
}

export interface MazeRun {
  ratId: RatId;
  bio: number;
  seconds: number;
  length: number;
  errors: number;
  path: number[]; /* x,z pairs, decimated */
}
/** How a run stands among this rat's others on the same board: which one it was, metres of its first and of its best so far, and of the shortest way there is. */
export interface MazeNews {
  no: number;
  first: number;
  best: number;
  shortest: number;
}
export interface MazeState {
  layout: number;
  runs: MazeRun[];
}

export interface Settings {
  quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra';
  volume: number;
  muted: boolean;
  sensitivity: number;
  invertY: boolean;
  fov: number;
  reducedMotion: boolean;
  leftHanded: boolean;
  units: 'metric' | 'imperial';
  hints: boolean;
  /** Everything written is a size bigger. */ largeText: boolean;
}

export const SAVE_VERSION = 2;
export interface GameState {
  version: number;
  seed: number;
  /** Counter for ids. */
  next: number;
  time: TimeState;
  rats: Record<RatId, Rat>;
  /** Kept for family trees after death or rehoming. */
  gone: Record<
    RatId,
    Pick<Rat, 'id' | 'name' | 'sex' | 'coat' | 'born' | 'motherId' | 'fatherId' | 'source'> & { left: number; how: 'died' | 'rehomed' }
  >;
  memorials: Memorial[];
  items: PlacedItem[];
  housing: Housing;
  economy: Economy;
  alerts: Alert[];
  /** When something was last said or done (bio seconds), so warnings do not repeat and rewards come once. Owned by sim/. */
  marks: Record<string, number>;
  maze: MazeState;
  room: {
    lamps: Record<LampId, boolean>;
    curtains: number /* 0 closed .. 1 open */;
    /** by number, see core/channels */ tv: { on: boolean; channel: number };
  };
  player: { pos: [number, number, number]; yaw: number; pitch: number };
  /** First-visit guidance steps already shown. */
  seen: Record<string, boolean>;
  settings: Settings;
}
export type LampId = 'pendant' | 'ceiling' | 'vanity';

// ───────────────────────────────────────────── behaviour (mind -> body -> animator)
export type BehaviourId =
  | 'idle'
  | 'sniff'
  | 'walk'
  | 'rearUp'
  | 'groomFace'
  | 'groomFlank'
  | 'scratch'
  | 'eat'
  | 'drink'
  | 'climb'
  | 'squeeze'
  | 'dig'
  | 'carry'
  | 'nest'
  | 'stretch'
  | 'yawn'
  | 'sleepCurl'
  | 'sleepPile'
  | 'sleepFlat'
  | 'wrestle'
  | 'pin'
  | 'pinned'
  | 'chase'
  | 'startle'
  | 'freeze'
  | 'popcorn'
  | 'brux'
  | 'wheel'
  | 'chew'
  | 'allogroom'
  | 'groomed'
  | 'beg'
  | 'take'
  | 'spin'
  | 'stand'
  | 'jump'
  | 'pressLever'
  | 'fetch'
  | 'nurse'
  | 'huddle'
  | 'ride'
  | 'held'
  | 'flop'
  | 'peek'
  | 'rest';

export type TrickId = 'come' | 'spin' | 'stand' | 'fetch' | 'jump' | 'lever' | 'maze';
export const TRICKS: readonly TrickId[] = ['come', 'spin', 'stand', 'fetch', 'jump', 'lever', 'maze'];

/** A place to do something. Provided by the world, used by minds. */
export interface Affordance {
  id: string;
  itemId: string | null;
  zone: Where;
  kind: 'food' | 'water' | 'sleep' | 'hide' | 'wheel' | 'dig' | 'chew' | 'perch' | 'climb' | 'lever' | 'play' | 'treat' | 'nesting' | 'goal';
  /** Where the rat stands and which way it faces. */
  pos: THREE.Vector3;
  yaw: number;
  /** What it works on (bowl centre, spout tip, lever paddle). */
  focus: THREE.Vector3;
  capacity: number;
  users: Set<RatId>;
  /** A place with walls round it: its middle, and half its inner size along its own x and z, turned by `yaw`. Bodies have to fit in there. */
  room?: { x: number; z: number; yaw: number; hx: number; hz: number };
  /** 0..1 quality / how much is left. */
  value(): number;
}

/** What a rat's body is doing right now. Written by mind/body code at the fixed step, read by the animator. */
export interface Act {
  id: BehaviourId;
  /** Seconds since this behaviour began, and how long it is planned to last (Infinity = until told). */
  t: number;
  dur: number;
  /** 0..1 vigour. */
  power: number;
  /** World point to look / work at, or null. */
  look: THREE.Vector3 | null;
  partner: RatId | null;
  /** Item kind held in the paws or mouth. */
  holding: 'treat' | 'pellet' | 'paper' | 'ball' | null;
  /** Share of that piece not eaten yet (0..1, all of it when not given). Once its paws are empty: how much of it fell out of them. */
  left?: number;
  /** Behaviour-specific side (-1 right, +1 left) or variant. */
  side: number;
  /** How the ball between its teeth lies in the world: as it was picked up, and from then on kept by the animator, so that it can be laid down so. */
  turn?: THREE.Quaternion;
}

export type SurfaceKind = 'plastic' | 'bedding' | 'wood' | 'wire' | 'fabric' | 'rug' | 'floor' | 'skin' | 'metal' | 'card';

/** Continuous body state at the fixed step. Position is the ground contact point under the body centre. */
export interface Body {
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  /** Unit normal of what it stands on (wall normal when climbing). */
  up: THREE.Vector3;
  prevUp: THREE.Vector3;
  /** Unit nose direction, perpendicular to `up`. */
  fwd: THREE.Vector3;
  prevFwd: THREE.Vector3;
  /** Signed forward speed m/s along fwd, and turn rate rad/s about up. */
  speed: number;
  turn: number;
  mode: 'ground' | 'climb' | 'air' | 'held' | 'ride' | 'wheel';
  surface: SurfaceKind;
  /** Vertical speed when airborne. */
  vy: number;
}

/** Live, non-saved side of a rat. */
export interface RatRuntime {
  rat: Rat;
  morph: Morph;
  body: Body;
  act: Act;
  /** Emotional read-out for the animator and sounds, 0..1. */
  mood: { fear: number; joy: number; arousal: number; sleepiness: number };
  /** World points it is attending to. */
  gaze: THREE.Vector3 | null;
  /** Where the leap it gathers for, or is in, comes down. */
  leap?: THREE.Vector3 | null;
  /** The place it is in, as its paws, flanks and tail feel it. Without it the ground is the plane under the body. */
  around?: Surroundings;
  /** Mates within reach of its body right now, kept by the minds. */
  near?: RatRuntime[];
  /** Clambering over a mate: how far that lifts the ground under its middle (m), and how it slopes along the body (rad, nose up +). */
  mount?: { lift: number; slope: number } | undefined;
  /** Carried in the teeth of `act.partner`: 0 it lies on the ground yet, 1 it hangs there. */
  teeth?: number | undefined;
  /** Seconds since it began to draw breath for its last sneeze. */
  sneeze?: number;
  /** Its trunk and head as last posed: balls in the world, x y z r each, and behind them six numbers of the animator's own. Written by it for the others to keep out of. */
  flesh?: Float64Array;
}
/** So long it draws breath before a sneeze is heard (s). */
export const SNEEZE = 0.16;
/** Asked by the animator every frame, for one rat at a time. Points are in the world; vectors handed in are written to. */
export interface Surroundings {
  /** Turn to a rat: what is near it is looked up now. */
  enter(rt: RatRuntime): void;
  /** Turns heading `fwd` and moves ground point `pos` (world) as a narrow tube makes a rat of this scale lie; `was` is the way it lies now. */
  snug(pos: THREE.Vector3, fwd: THREE.Vector3, was: THREE.Vector3, scale: number): void;
  /** The ground here is folded cloth: a body lies on ridges narrower than itself. */
  readonly rough: boolean;
  /** Height of the highest thing at p that is no higher than p itself: ground, board, cloth or tube as it is drawn (-Infinity: none). The ground of the zone counts even above it. */
  height(p: THREE.Vector3): number;
  /** The same for a point (NaN: none there), with the slope over a paw's length. */
  ground(p: THREE.Vector3, normal: THREE.Vector3): number;
  /** Is it standing on a round perch, thinner than its stance? */
  readonly onPole: boolean;
  /** Put a paw that lands near `at` onto the perch, `out` radians down the side that `normal` points to; writes both. False when it stands on no perch. */
  grip(at: THREE.Vector3, out: number, normal: THREE.Vector3): boolean;
  /** Move a ball of radius r out of walls and things, back to the side `from` is on. True when it had to move. */
  push(p: THREE.Vector3, from: THREE.Vector3, r: number): boolean;
}

// ───────────────────────────────────────────── world navigation
/** A place on a walkable (or climbable) patch. */
export interface NavPos {
  patch: number;
  u: number;
  v: number;
}
export interface NavHit {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  surface: SurfaceKind;
}
export interface PathStep {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  surface: SurfaceKind;
  how: 'walk' | 'climb' | 'jump' | 'squeeze' | 'drop';
  /** Top of a rim that stands up between the last step and this one (world height, m): to be leaped over however low it is. */
  over?: number;
}
export interface NavOptions {
  climb: boolean;
  jump: number /* max gap m */;
  radius: number /* body half-width m */;
  avoid?: { pos: THREE.Vector3; r: number }[];
  /** How many times dearer than walking a metre of climbing is (1.7 unless given). */
  climbCost?: number;
  /** Spread a long search over several steps: at most `work.left` more cells are looked at now (shared by all who search in a step).
   *  While `job.waiting` is set the null that comes back means "not yet": ask again next step with the same ends, or clear it to give up. */
  job?: PathJob;
  work?: { left: number };
}
export interface PathJob {
  waiting: boolean;
}

export interface World {
  /** Everything visible that belongs to the cage, items and maze; added to the scene by main. */
  readonly root: THREE.Group;
  /** Rebuild from state.items / state.housing (cheap when nothing changed). */
  sync(state: GameState): void;
  update(dt: number, state: GameState): void;
  /** Bumped whenever paths or affordances may have changed. */
  readonly version: number;
  affordances(zone: Where): readonly Affordance[];
  /** Nearest standable point to p in a zone, or null. Writes into out. */
  project(p: THREE.Vector3, zone: Where, out: NavHit, maxDist?: number): boolean;
  /** A path (first step = near the start). null when unreachable. Steps are pooled: copy what you keep. */
  path(from: THREE.Vector3, to: THREE.Vector3, zone: Where, opt: NavOptions): PathStep[] | null;
  randomPoint(zone: Where, rng: Rng, out: NavHit): boolean;
  /** 0..1 how covered / enclosed a point is (rats feel safe in cover). */
  cover(p: THREE.Vector3, zone: Where): number;
  /** Height of the ground of a zone as it is drawn, straight under (x, z): bedding as it lies now, the folds of the blanket. NaN beyond its edge. */
  floorAt(zone: Where, x: number, z: number): number;
  /** World height of the soft face of an item (hammock cloth as it hangs now, soil of a dig box) at a place in its own axes (m); NaN past its edge. */
  softAt(itemId: string, x: number, z: number): number;
  /** Use an affordance for dt seconds: eats food, drains water, spins the wheel, presses the lever, digs. Returns the amount taken (g, ml, or 1/0). */
  use(a: Affordance, by: RatId, dt: number, state: GameState): number;
  /** Items for picking and hover. */
  pick(ray: THREE.Raycaster): { kind: 'door' | 'item' | 'cage'; item: PlacedItem | null; point: THREE.Vector3; distance: number } | null;
  setDoor(open: boolean, state: GameState): void;
  /**
   * Lift or shut the roof of a nest box. Null when done, or a plain sentence saying why not (something above it is in the way, a rat sits on it, it is
   * no nest box). A rat that sits there is asked to get off, and the roof lifts by itself once it has, if that takes no more than a few seconds.
   * It swings up about the hinges at its back; while it is open nobody can sit on the roof. Tells the minds through the `disturb` event.
   * Shutting one also stops waiting for whoever sits on it, so shut every nest box when the player turns away.
   */
  setLid(itemId: string, open: boolean, state: GameState): string | null;
  /** How far a nest box's roof is open now, 0 shut .. 1 wide (it takes about a second to swing). */
  lidOf(itemId: string): number;
  /**
   * For looking into a nest box: `at` = middle of the nest on its floor, `from` = unit direction from there out through the open top
   * toward the room (the raised roof stands on the other side). False when there is no such box.
   */
  nestView(itemId: string, at: THREE.Vector3, from: THREE.Vector3): boolean;
  /** Put a loose thing down (treat, ball, nesting); returns its placed item. */
  spawn(
    kind: ItemKind,
    zone: Where,
    p: THREE.Vector3,
    state: GameState,
    variant?: number,
    /** how much of a whole one */ share?: number,
    /** where a treat falls from, when it was let go of above there */ from?: THREE.Vector3,
  ): PlacedItem;
  remove(id: string, state: GameState): void;
  /** Whether a treat lies in the bowl at the end of the maze. */
  prize: boolean;
  /** How a ball lies, or has rolled, in the world (to read and to set); null for anything else. */
  turnOf(id: string): THREE.Quaternion | null;
  /** Wheel angle etc. for the rat inside: world position and tangent of the running surface. */
  wheelPose(itemId: string, outPos: THREE.Vector3, outFwd: THREE.Vector3, outUp: THREE.Vector3): void;
  setWheelSpeed(itemId: string, metresPerSecond: number): void;
}

// ───────────────────────────────────────────── stimuli (player and world -> minds)
export type Stimulus =
  | {
      kind: 'sound';
      pos: THREE.Vector3;
      loud: number /* 0..1 at 1 m */;
      what: 'step' | 'voice' | 'clicker' | 'door' | 'bang' | 'squeak' | 'rustle';
      byPlayer: boolean;
    }
  /** A trained signal (voice / hand sign). `to`: the rat it is meant for, when you have one in mind; without it the one nearest your treat, or all of them. */
  | { kind: 'cue'; trick: TrickId; pos: THREE.Vector3; to?: RatId }
  | { kind: 'click'; pos: THREE.Vector3 } // clicker: marks the moment
  | { kind: 'offer'; pos: THREE.Vector3; what: 'treat' | 'hand' | null; open?: THREE.Vector3 | undefined } // hand held out (null = withdrawn); repeat each step while held. open: from which side (level) it can be got at
  | { kind: 'treat'; ratId: RatId; pos: THREE.Vector3 } // the rat got a treat from the player
  | { kind: 'stroke'; ratId: RatId; speed: number; where: 'back' | 'head' | 'belly' | 'tail' }
  | { kind: 'grab'; ratId: RatId; gentle: boolean }
  | {
      kind: 'held';
      ratId: RatId;
      pos: THREE.Vector3;
      steady: number;
      /** Heading of its nose (radians about Y, 0 = +Z), when you turn it. */ yaw?: number;
    }
  | { kind: 'release'; ratId: RatId; zone: Where }
  | { kind: 'light'; level: number };

/** How training goes for one rat, for the interface. */
export interface Lesson {
  /** 0..1 how surely it expects a treat after a click. */
  click: number;
  /** What it did about the last cue, in plain words ("Turned half way round"), null when that is a while ago. */
  did: string | null;
  /** Whether the last click and treat came in time to mean something ("In time", "The treat came late"), null when that is a while ago. */
  timing: string | null;
  /** 0..1 how much of a lesson still goes in: tired of practice, or full of treats, below about 0.4 a break of some hours teaches more. */
  keen?: number;
  /** It is busy with a cue at this moment. */
  busy?: boolean;
  /** The last answer in figures, however long ago. */
  last?: Attempt | null;
}
/** How a rat answered the last signal it was given, and whether the reward came while it still knew what for. */
export interface Attempt {
  trick: TrickId;
  /** What it did, in plain words without a full stop: "Half a turn", "Sniffed about instead". */
  did: string;
  /** It tried what was asked, and how far it got (0..1 of the whole trick; from 0.8 on it counts). */
  asked: boolean;
  reach: number;
  /** null: none came. A treat after a click in time is in time as well: that is what the click is for (once it knows the click). */
  /** Early: it was still on its way there. */
  click: 'early' | 'inTime' | 'late' | null;
  treat: 'inTime' | 'late' | null;
  /** Biological seconds. */
  bio: number;
}
export interface Minds {
  /** Make / drop runtimes to match state.rats. */
  sync(state: GameState): void;
  /** One fixed step. dt = wall seconds (behaviour runs at natural pace), bioDt = biological seconds of the same step. */
  step(dt: number, bioDt: number, state: GameState): void;
  stimulus(s: Stimulus): void;
  readonly runtimes: ReadonlyMap<RatId, RatRuntime>;
  /** One plain sentence on what the body language shows, for the profile panel ("Bruxing softly: content"). */
  describe(id: RatId): string;
  /** Is this rat up for a run now, and is there a way through the maze as it stands? */
  mayRun(id: RatId, state: GameState): boolean;
  /** Start / stop a maze run for a rat. Both put rats from one place to another at once: nobody should be looking. */
  startMaze(id: RatId, state: GameState): boolean;
  stopMaze(state: GameState): void;
  readonly mazeRat: RatId | null;
  /** How far it has come, along the middle of the lanes (m), and how often it went wrong. */
  readonly soFar: { readonly length: number; readonly errors: number };
  /** null for a rat that is not here or too young to learn. The object is reused: read it at once. */
  lesson?(id: RatId): Lesson | null;
}

// ───────────────────────────────────────────── events
/**
 * One-shots (one event = one sound): step (one paw), squeak, squeal, chirp, land, sneeze, rustle, bottle (one lick rattling the ball in the spout; brings the lapping with it), lever, door, clicker,
 * treat, pour, footfall (player), switch, curtain, key, chime, coin, birth.
 * Going on (emit again at least twice a second while it lasts, any rate up to every step; it fades out by itself after the last one):
 * wheel (pitch = running speed in m/s), brux, chew, lap, scratch, dig, sniff.
 * gain 1 = natural loudness of that sound, pitch 1 = an adult rat (pups 1.3-1.6).
 */
export interface SoundEvent {
  id:
    | 'step'
    | 'chew'
    | 'brux'
    | 'squeak'
    | 'squeal'
    | 'chirp'
    | 'sniff'
    | 'scratch'
    | 'lap'
    | 'bottle'
    | 'dig'
    | 'wheel'
    | 'land'
    | 'rustle'
    | 'sneeze'
    | 'lever'
    | 'door'
    | 'doorShut'
    | 'clicker'
    | 'treat'
    | 'pour'
    | 'footfall'
    | 'switch'
    | 'curtain'
    | 'key'
    | 'chime'
    | 'coin'
    | 'birth'
    | 'groom'
    /** incisors on wood; the roof of a nest box; two fingers knocking on it; water into the bottle; a key of the laptop */
    | 'gnaw'
    | 'lidOpen'
    | 'lidShut'
    | 'tap'
    | 'water'
    | 'type'
    /** a thing put down on `surface`, or taken up from it */
    | 'place'
    | 'lift';
  pos: [number, number, number] | null; // null = not positional (interface)
  gain: number;
  pitch: number;
  surface?: SurfaceKind;
}
export interface Events {
  sound: SoundEvent;
  alert: Omit<Alert, 'id' | 'read' | 'bio'>;
  born: { motherId: RatId; ids: RatId[] };
  died: { id: RatId; cause: string };
  /** You have closed the page that remembers it. */
  goodbye: { id: RatId };
  adopted: { id: RatId };
  rehomed: { id: RatId };
  /** They have been to the village hall and are back. */
  show: { ids: RatId[] };
  /** A signal was answered. `did`: what the rat made of it, in plain words ("Half a turn"). */
  skill: { id: RatId; trick: TrickId; success: boolean; did?: string };
  /** A rat puts its mouth to the treat you hold out, or its paws on your open hand. Answer with a `treat` stimulus, or a gentle `grab`; without an answer it gives up after a moment. */
  reach: { id: RatId; what: 'treat' | 'hand' };
  mazeDone: MazeRun & MazeNews;
  /** The player opened, shut or took away something the rats live in. `pos` = middle of it. */
  disturb: {
    what: 'lid' | 'thing';
    itemId: string;
    open: boolean;
    pos: [number, number, number];
    /** Set when it cannot move yet because this rat is on it or in it: you tapped the wood, and it should go to the free spot `to`. */
    asked?: { rat: RatId; to: [number, number, number] };
    /** Who was using it, or on the way to it, when it went. */
    robbed?: RatId[];
  };
  changed: { what: 'rats' | 'items' | 'housing' | 'economy' | 'settings' | 'time' };
}
export interface Bus {
  on<K extends keyof Events>(k: K, f: (e: Events[K]) => void): () => void;
  emit<K extends keyof Events>(k: K, e: Events[K]): void;
}

// ───────────────────────────────────────────── random
export interface Rng {
  (): number;
  range(a: number, b: number): number;
  int(a: number, bInclusive: number): number;
  pick<T>(a: readonly T[]): T;
  gauss(mean?: number, sd?: number): number;
  chance(p: number): boolean;
}

// ───────────────────────────────────────────── room (public/assets/room/map.json, written by the room bake)
export interface RoomBox {
  name: string;
  min: [number, number, number];
  max: [number, number, number];
  /** blocks the player */ solid: boolean;
}
export interface HeightGrid {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  /** row-major nz*nx heights, NaN stored as null where nothing to stand on */ h: (number | null)[];
}
export interface RoomMap {
  boxes: RoomBox[];
  bed: HeightGrid;
  desk: HeightGrid;
  floorY: number;
  /** walkable floor outline for rats and player, x,z pairs */ outline: number[];
}

// ───────────────────────────────────────────── render
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export interface Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly quality: QualityLevel;
  readonly map: RoomMap;
  /** Uniforms any fur / skin / item shader may share: key light direction and colour, sky and lamp ambient. */
  readonly light: {
    keyDir: THREE.Vector3;
    keyColor: THREE.Color;
    ambient: THREE.Color;
    /** 0 night .. 1 bright day */ day: number;
    /** lux-like brightness at the cage 0..1 */ atCage: number;
  };
  /** Things in the room the player can use. */
  readonly fixtures: {
    lamps: Record<LampId, THREE.Object3D[]>;
    curtains: THREE.Object3D[];
    laptop: THREE.Object3D;
    screen: THREE.Mesh;
    tv: THREE.Object3D;
    door: THREE.Object3D | null;
    stool: THREE.Object3D | null;
    bed: THREE.Object3D[];
  };
  /** Pose the camera takes to read the laptop squarely, for an aspect ratio. */
  laptopPose(aspect: number, outPos: THREE.Vector3, outTarget: THREE.Vector3): number /* fov deg */;
  /** Where the inner edge of one half of the curtains hangs just now (`side` 1: the right half, seen from the room), at the height `y`. */
  curtainEdge(side: 1 | -1, y: number, out: THREE.Vector3): THREE.Vector3;
  setLaptopImage(c: HTMLCanvasElement): void;
  /** The receiver whose picture the television shows. */
  watch(t: Tuner): void;
  /** Shallow depth of field: metres to the focus plane, null = off. `lit`: how much of what is looked at the light at `keyDir` reaches, for the exposure. */
  setFocus(metres: number | null, lit?: number): void;
  update(dt: number, state: GameState): void;
  render(): void;
  resize(w: number, h: number, dpr: number): void;
  /** Shift quality from measured frame times when settings.quality is 'auto'. */
  frame(ms: number, state: GameState): void;
  on(what: 'quality', f: (q: QualityLevel) => void): void;
  /** Makes every shader that can be needed at this level before the first picture; `told` how far that is. */
  ready(told?: (share: number) => void): Promise<void>;
  /** After the browser gave a lost graphics context back: fetches and draws anew what only lived there. */
  revive(): Promise<void>;
}

// ───────────────────────────────────────────── rat view
export interface RatView {
  readonly id: RatId;
  readonly root: THREE.Object3D;
  /** alpha = interpolation between the last two fixed steps; dt = wall seconds for cosmetic motion. */
  update(rt: RatRuntime, alpha: number, dt: number, camera: THREE.Camera, others: (id: RatId) => RatView | null): void;
  /** World positions for hands, treats and sound. */
  headPos(out: THREE.Vector3): THREE.Vector3;
  mouthPos(out: THREE.Vector3): THREE.Vector3;
  backPos(out: THREE.Vector3): THREE.Vector3;
  /** On the fur along the side of its body that is up, its back as long as it stands: 0 between the ears .. 1 the root of the tail. */
  ridge(along: number, out: THREE.Vector3): THREE.Vector3;
  raycast(ray: THREE.Raycaster): number | null;
  /** Which paws stand on something now: fore left, fore right, hind left, hind right. */
  readonly paws: readonly [boolean, boolean, boolean, boolean];
  /** Press the fur where a hand strokes it (world point, radius m), null = no hand. */
  touch(p: THREE.Vector3 | null, radius: number, dir: THREE.Vector3 | null): void;
  /** What it takes hold of next is this very thing: in its mouth it begins where that lies now. */
  given(o: THREE.Object3D): void;
  dispose(): void;
}
export interface RatFactory {
  create(rat: Rat, morph: Morph): RatView;
  /** Studio portrait as a data URL (webp), rendered with the real model. Cached by coat and stage. */
  portrait(rat: Rat, morph: Morph, size: number): Promise<string>;
  setQuality(q: QualityLevel): void;
}

// ───────────────────────────────────────────── player
export type PlayerMode = 'walk' | 'sit' | 'lean' | 'laptop' | 'maze' | 'intro';
export type ToolId = 'hand' | 'treat' | 'clicker' | 'broom';
export interface Player {
  readonly mode: PlayerMode;
  readonly tool: ToolId;
  /** Rat in the hands or on the shoulder. */
  readonly holding: RatId | null;
  readonly shoulder: RatId | null;
  /** Rat under the pointer or last chosen. */
  readonly selected: RatId | null;
  /** The cue given last, or picked with R. */ readonly trick: TrickId;
  setTool(t: ToolId): void;
  select(id: RatId | null): void;
  /** True when it goes there; from the cage it may take until the hands are done, and past the maze it goes behind closed eyes. */
  enter(mode: PlayerMode): boolean;
  /** Go to the maze and let this rat run it (ask `Minds.mayRun` first). */
  runMaze(id: RatId): void;
  /** Give a trained cue now. */
  cue(t: TrickId): void;
  click(): void;
  /** Draw these runs on the maze board, first to last from pale to warm; null takes the lines away. */
  showRuns(runs: readonly MazeRun[] | null): void;
  readonly runsShown: readonly MazeRun[] | null;
  update(dt: number, state: GameState): void;
}

// ───────────────────────────────────────────── interface
export interface Prompt {
  key: string;
  text: string;
  /** shown as a button on touch */ act: () => void;
}
export interface Ui {
  update(dt: number, state: GameState): void;
  /** Up to four things the player can do right now. */
  prompts(list: readonly Prompt[]): void;
  toast(text: string, kind?: AlertKind): void;
  /** What a toast said is no longer so: it goes at once. */
  hush(text: string): void;
  /** "While you were away": all the lines on one card that stays until it is closed, with the portrait of the rat it is most about. */
  away(lines: readonly string[], ratId?: RatId | null): void;
  /** Rat panel with body-language reading, needs, trust, skills. null closes. */
  showRat(id: RatId | null): void;
  openLaptop(): void;
  closeLaptop(): void;
  readonly laptopOpen: boolean;
  /** Drawn on the laptop in the room when nobody sits at it. */
  readonly idleScreen: HTMLCanvasElement;
  /** True while a dialog or the laptop has the pointer. */
  readonly modal: boolean;
}

/** Everything the interface may ask for. Implemented in sim/commands. Every call returns null when done, or a plain sentence saying why not. */
export interface Commands {
  adopt(listingId: string): string | null;
  buy(sku: string, qty?: number): string | null;
  /** Put a bought item from stock into the cage or maze, move it, take it back. */
  place(kind: ItemKind, zone: Where, x: number, y: number, z: number, yaw: number, variant?: number): string | null;
  move(itemId: string, x: number, y: number, z: number, yaw: number): string | null;
  store(itemId: string): string | null;
  /** What speaks against moving it there, or against taking it out (`to` null), before a hand is laid on it. Null when nothing does. */
  check(itemId: string, to: { x: number; y: number; z: number; yaw: number } | null): string | null;
  /** `ask`: only whether it can be done. */
  refill(itemId: string, ask?: boolean): string | null;
  cleanCage(): string | null;
  setBedding(kind: Housing['bedding']): string | null;
  upgradeCage(): string | null;
  /** Putting it in first shares out bowls and bottles (`world/divide.planDivider`) or says what is missing. */
  setDivider(on: boolean): string | null;
  vet(id: RatId, service: 'checkup' | 'treat' | 'neuter'): string | null;
  rename(id: RatId, name: string): string | null;
  rehome(id: RatId, requestId: string): string | null;
  enterShow(id: RatId): string | null;
  /** Money for the rescue, toward what it is saving for (`sim/giving`). */
  give(dollars: number): string | null;
  /** Expected litter for the breeding page. */
  setSpeed(s: Speed): void;
  setLamp(id: LampId, on: boolean): void;
  setCurtains(open: number): void;
  setTv(on: boolean, channel?: number): void;
  readAlerts(): void;
}

// ───────────────────────────────────────────── audio and saving
export interface Audio {
  unlock(): void;
  /** Sound of the television, from where it hangs. */ hearTv(v: HTMLVideoElement): void;
  update(dt: number, camera: THREE.Camera, state: GameState): void;
}
export interface SaveStore {
  load(): Promise<GameState | null>;
  save(s: GameState): Promise<void>;
  /** Raw save text for export; import validates, migrates and returns the state or throws an Error with a plain message. */
  toText(s: GameState): string;
  fromText(t: string): GameState;
  clear(): Promise<void>;
}
