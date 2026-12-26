import { Quaternion, Vector3 } from 'three';
import type {
  Affordance,
  Bus,
  Events,
  GameState,
  Housing,
  ItemKind,
  NavHit,
  NavOptions,
  PathStep,
  PlacedItem,
  Rat,
  RatId,
  Rng,
  RoomMap,
  Where,
} from '../core/types';
import { aboard, along, wayDown, within, topOf } from './aboard';
import { buildAffordances } from './affordances';
import { Bedding, footing, openSpot } from './bedding';
import { FloorGround, GridGround, mazeGround, type Ground } from './ground';
import { CAGE, CAPACITY, D, MAZE, ZONES, isLoose, isMaze } from './kinds';
import { Layout, cageParts, type Grounds, type Placed } from './layout';
import { lidStuck, lidSwing, onLid, openTop, viewInto } from './lid';
import { buildZone } from './nav/build';
import type { Graph } from './nav/graph';
import { distXZ, type Box } from './shapes';
import { blanket, hammockCloth, soilHeight } from './surfaces';

const NAV_ZONES = ['cage', 'floor', 'bed', 'desk', 'maze'] as const;
type NavZone = (typeof NAV_ZONES)[number];
const isNav = (z: Where): z is NavZone => (NAV_ZONES as readonly string[]).includes(z);
/** Weight of a rat of scale 1 (kg). */
const GROWN = 0.3;
const NONE: readonly Affordance[] = [];

const rolled = new Quaternion(),
  axis = new Vector3();

/** A pellet that has left a hand and falls into a bowl. */
export interface Crumb {
  /** The bowl. */ id: string;
  x: number;
  y: number;
  z: number;
  /** m/s downward. */ fall: number;
  turn: number;
  grams: number;
}

export interface Motion {
  /** Wheel angle and rim speed (rad, m/s). */
  angle: number;
  speed: number;
  want: number;
  wantFor: number;
  runner: number;
  /** Lever paddle 0 up .. 1 pressed, and time since a paw was on it. */
  press: number;
  idle: number;
  /** Ball velocity, and how it has turned by rolling (balls only). */
  vx: number;
  vz: number;
  turn: Quaternion | null;
  /** A ball let go of in the air: how far it still is above its place (m), and how fast it falls. */
  up: number;
  fall: number;
  /** Where it last came to rest. */
  lastX: number;
  lastZ: number;
  /** Hammock load 0..1 (eased), what of the food in a bowl (g) is not in it yet but on its way there, and bubbles rising in a bottle. */
  load: number;
  bubble: number;
  sip: number;
  /** World clock before which no other gulp is heard. */
  gulp: number;
  /** Roof of a nest box: 0 shut .. 1 open, and seconds left to wait for whoever sits on it. */
  lid: number;
  tapped: number;
}

/** How long the player waits with a hand on the roof of a nest box for a rat to get off it, seconds. */
const PATIENCE = 15;

const itemKey = (i: PlacedItem): string =>
  `${i.id}|${i.kind}|${i.variant}|${i.lid ? 1 : 0}|${i.x.toFixed(4)}|${i.y.toFixed(4)}|${i.z.toFixed(4)}|${i.yaw.toFixed(4)}`;

/** Everything about the world that is not a picture: where things stand, how rats get about, and what happens when they use things. */
export class WorldModel {
  version = 0;
  readonly bedding = new Bedding();
  placed: Placed[] = [];
  housing: Housing = { cage: 'standard', bedding: 'paper', beddingClean: 1, doorOpen: false, divider: false };
  readonly motion = new Map<string, Motion>();
  private readonly grounds: Grounds;
  private readonly floor: FloorGround;
  private readonly layout: Layout;
  private readonly graphs = new Map<NavZone, Graph>();
  private readonly keys = new Map<NavZone, string>();
  private readonly things = new Map<NavZone, Affordance[]>();
  private readonly byItem = new Map<string, Placed>();
  private seen: PlacedItem[] = [];
  private poses = new Float64Array(0);
  private house = '';
  /** Fixed parts of the cage as it is fitted out now. */
  private fixed: readonly Box[] = cageParts(this.housing);
  private readonly hides: Record<'floor' | 'bed', Vector3[]> = { floor: [], bed: [] };
  private clock = 0;
  private readonly t = new Vector3();

  constructor(
    map: RoomMap,
    private readonly bus: Bus,
    private readonly rng: Rng,
  ) {
    this.floor = new FloorGround(map);
    this.grounds = { floor: this.floor, bed: new GridGround(map.bed, 0.03), desk: new GridGround(map.desk, 0.012), maze: mazeGround() };
    this.layout = new Layout(this.grounds);
    this.findHides();
    bus.on('sound', e => {
      if (e.id === 'step' && e.surface === 'bedding' && e.pos) this.bedding.tread(e.pos[0], e.pos[2], 0.3 * Math.min(1.4, e.gain * 3));
    });
  }
  ground(z: Where): Ground | null {
    return z === 'floor' || z === 'bed' || z === 'desk' || z === 'maze' ? this.grounds[z] : null;
  }

  /** Calm places: under the table, the desk and the shelf on the floor; against the pillows on the bed. */
  private findHides(): void {
    const f = this.floor,
      bed = this.grounds.bed,
      scan = (g: Ground, out: Vector3[], step: number, max: number, ok: (x: number, z: number) => boolean): void => {
        for (let z = g.z0 + step; z < g.z1; z += step)
          for (let x = g.x0 + step; x < g.x1 && out.length < max; x += step)
            if (ok(x, z) && !out.some(h => Math.hypot(h.x - x, h.z - z) < 0.55)) out.push(new Vector3(x, g.height(x, z), z));
      };
    scan(f, this.hides.floor, 0.1, 10, (x, z) => f.clear(x, z) > 0.06 && f.clear(x, z) < 0.25 && f.covered(x, z));
    scan(bed, this.hides.bed, 0.05, 2, (x, z) => {
      const c = bed.clear(x, z);
      return c > 0.04 && c < 0.07;
    });
  }

  // ─────────────────────────────── keeping up with the state
  /** Returns true when anything that is built from the items has to be built again. */
  sync(state: GameState): boolean {
    if (!this.changed(state)) return false;
    this.housing = { ...state.housing };
    this.fixed = cageParts(state.housing);
    const was = this.placed;
    if (this.held && !state.items.includes(this.held.item)) [this.held, this.heldPaper] = [null, []];
    this.placed = this.layout.all(state.items, state.housing);
    this.bedding.set(state.housing, this.placed);
    // Loose things lie on top of the bedding as it is there, except in a box with a floor of its own.
    const feet = footing(this.placed);
    for (const p of this.placed)
      if (isLoose(p.kind) && p.item.zone === 'cage' && p.y < CAGE.y + 0.2 && openSpot(p.x, p.z, 0, feet))
        p.y = p.item.y = CAGE.y + this.bedding.lies(p.x, p.z);
    this.remember(state);
    this.byItem.clear();
    for (const p of this.placed) {
      this.byItem.set(p.item.id, p);
      if (!this.motion.has(p.item.id))
        this.motion.set(p.item.id, { ...still(), lid: p.item.lid ? 1 : 0, turn: p.kind === 'ball' ? new Quaternion() : null });
    }
    for (const id of this.motion.keys()) if (!this.byItem.has(id) && id !== this.held?.item.id) this.motion.delete(id);
    // Whoever was at something that stands elsewhere now, or nowhere, has to be told.
    const robbed = was.filter(p => !isLoose(p.kind) && this.gone(p)).flatMap(p => this.robbed(p));
    const h = state.housing,
      H = `${h.cage}|${h.bedding}|${h.divider}|${h.doorOpen}`;
    let moved = false;
    for (const zone of NAV_ZONES) {
      const here = this.placed.filter(p => p.item.zone === zone),
        solid = here.filter(p => !isLoose(p.kind)),
        board = zone === 'floor' && this.mazeOut;
      const key = solid.map(p => itemKey(p.item)).join() + (zone === 'cage' ? H : '') + board;
      const nav = this.keys.get(zone) !== key;
      if (nav) {
        const solidNow = here.map(p => (p.item.lid ? { ...p, boxes: [...p.boxes, openTop(p)] } : p)),
          g = buildZone(zone, board ? [...solidNow, boardAsItem()] : solidNow, h, this.ground(zone), this.bedding);
        this.graphs.set(zone, g);
        this.keys.set(zone, key);
      }
      this.reoffer(zone, buildAffordances(zone, here, h, this.graphs.get(zone)!, zone === 'floor' || zone === 'bed' ? this.hides[zone] : []));
      moved = moved || nav;
    }
    if (this.cleared) {
      const { id } = this.cleared;
      this.cleared = null;
      this.clear(id);
    }
    this.version++;
    for (const e of robbed) this.bus.emit('disturb', e);
    return true;
  }
  private gone(p: Placed): boolean {
    const now = this.byItem.get(p.item.id);
    return !now || Math.abs(now.x - p.x) + Math.abs(now.y - p.y) + Math.abs(now.z - p.z) + Math.abs(Math.sin((now.yaw - p.yaw) / 2)) > 0.01;
  }
  private robbed(p: Placed): Events['disturb'][] {
    const users = new Set<RatId>();
    for (const a of this.affordances(p.item.zone))
      if (a.itemId === p.item.id) {
        for (const id of a.users) users.add(id);
        a.users.clear();
      }
    return users.size ? [{ what: 'thing', itemId: p.item.id, open: false, pos: [p.x, p.y, p.z], robbed: [...users] }] : [];
  }
  /** New list of things to do; rats busy with something that is still there keep their place. */
  private reoffer(zone: NavZone, next: Affordance[]): void {
    const old = this.things.get(zone);
    if (old)
      for (const a of next) {
        const b = old.find(o => o.id === a.id);
        if (b) for (const u of b.users) a.users.add(u);
      }
    this.things.set(zone, next);
  }
  private changed(s: GameState): boolean {
    const h = s.housing,
      H = this.houseKey(h);
    if (H !== this.house || s.items.length !== this.seen.length) return true;
    for (let i = 0; i < s.items.length; i++) {
      const a = s.items[i]!,
        k = i * 5,
        p = this.poses;
      if (a !== this.seen[i] || a.x !== p[k] || a.y !== p[k + 1] || a.z !== p[k + 2] || a.yaw !== p[k + 3] || a.variant !== p[k + 4]) return true;
    }
    return false;
  }
  private houseKey(h: Housing): string {
    return h.cage === this.housing.cage &&
      h.bedding === this.housing.bedding &&
      h.divider === this.housing.divider &&
      h.doorOpen === this.housing.doorOpen &&
      this.house
      ? this.house
      : `${h.cage}${h.bedding}${h.divider}${h.doorOpen}`;
  }
  private remember(s: GameState): void {
    this.house = `${s.housing.cage}${s.housing.bedding}${s.housing.divider}${s.housing.doorOpen}`;
    this.seen = [...s.items];
    if (this.poses.length < s.items.length * 5) this.poses = new Float64Array(s.items.length * 10);
    s.items.forEach((a, i) => {
      const k = i * 5,
        p = this.poses;
      p[k] = a.x;
      p[k + 1] = a.y;
      p[k + 2] = a.z;
      p[k + 3] = a.yaw;
      p[k + 4] = a.variant;
    });
  }
  /** A treat lies in the bowl at the end of the maze. */
  prize = false;
  /** The board lies out while the player has it in use or any piece stands on it. */
  boardShown = false;
  get mazeOut(): boolean {
    return this.boardShown || this.placed.some(p => isMaze(p.kind));
  }
  showBoard(on: boolean): void {
    if (this.boardShown !== on) {
      this.boardShown = on;
      this.house = '';
    }
  }

  get(id: string): Placed | undefined {
    return this.byItem.get(id);
  }
  affordances(zone: Where): readonly Affordance[] {
    return isNav(zone) ? (this.things.get(zone) ?? NONE) : NONE;
  }

  // ─────────────────────────────── navigation
  private readonly uv = { u: 0, v: 0 };
  project(p: Vector3, zone: Where, out: NavHit, maxDist = Infinity): boolean {
    const g = isNav(zone) ? this.graphs.get(zone) : null;
    if (!g) return false;
    const q = g.find(p, this.uv, 0.026, false, true, Number.isFinite(maxDist) ? maxDist : 1e6);
    if (!q) return false;
    g.hit(q, this.uv.u, this.uv.v, out);
    return true;
  }
  path(from: Vector3, to: Vector3, zone: Where, o: NavOptions): PathStep[] | null {
    const g = isNav(zone) ? this.graphs.get(zone) : null;
    return g ? g.path(from, to, o) : null;
  }
  randomPoint(zone: Where, rng: Rng, out: NavHit): boolean {
    const g = isNav(zone) ? this.graphs.get(zone) : null;
    return g ? g.random(rng, out, 0.035) : false;
  }
  graph(zone: Where): Graph | undefined {
    return isNav(zone) ? this.graphs.get(zone) : undefined;
  }

  cover(p: Vector3, zone: Where): number {
    const g = isNav(zone) ? this.graphs.get(zone) : null;
    if (!g) return 0;
    const q = g.find(p, this.uv, 0.02, false, true, 0.12);
    let c = q ? (q.name === 'nest' && this.byItem.get(q.item)?.item.lid ? 0.45 : q.cover) : 0;
    if (c < 1) {
      let near = 0;
      const see = (y: number, hy: number, d: number): void => {
        if (d < 0.01 && y - hy > p.y + 0.05 && y - hy < p.y + 0.3)
          c = Math.max(c, 0.72); // a roof
        else if (d < 0.09 && y + hy > p.y + 0.06 && y - hy < p.y + 0.05) near = Math.max(near, 1 - Math.max(0, d) / 0.09); // a side to press against
      };
      for (const i of this.placed) if (i.item.zone === zone) for (const b of i.boxes) see(b.y, b.hy, distXZ(b, p.x, p.z));
      if (zone === 'cage') {
        for (const b of this.fixed) if (b.hx > 0.02) see(b.y, b.hy, distXZ(b, p.x, p.z));
        const w = Math.min(p.x - CAGE.x0, CAGE.x1 - p.x),
          l = Math.min(p.z - CAGE.z0, CAGE.z1 - p.z);
        near = Math.max(near, 0.35 * Math.max(0, 1 - w / 0.12) + 0.35 * Math.max(0, 1 - l / 0.12));
      } else if (zone === 'maze') near = Math.max(near, 0.5);
      else if (zone === 'bed') near = Math.max(near, 0.7 * Math.max(0, 1 - this.grounds.bed.clear(p.x, p.z) / 0.12));
      else if (zone === 'floor') {
        if (this.floor.covered(p.x, p.z)) c = Math.max(c, 0.8);
        near = Math.max(near, 0.45 * Math.max(0, 1 - this.floor.clear(p.x, p.z) / 0.15));
      }
      c = Math.min(1, c + near * 0.45 * (1 - c));
    }
    return c;
  }

  // ─────────────────────────────── drawn surfaces
  floorAt(zone: Where, x: number, z: number): number {
    if (zone === 'cage') return CAGE.y + this.bedding.height(x, z);
    return zone === 'bed' ? blanket(x, z) : (this.ground(zone)?.height(x, z) ?? NaN);
  }
  softAt(id: string, x: number, z: number): number {
    const p = this.byItem.get(id),
      load = this.motion.get(id)?.load ?? 0;
    if (p?.kind === 'hammock') return p.y + hammockCloth(id, x, z, load);
    const d = D.dig;
    if (p?.kind !== 'digBox' || Math.abs(x) > d.x / 2 - d.t || Math.abs(z) > d.z / 2 - d.t) return NaN;
    return p.y + soilHeight(x, z, load);
  }

  // ─────────────────────────────── using things
  /** Every use lasts dt seconds; amounts taken are real grams and millilitres (a rat eats about a gram and drinks about 2 ml a minute). */
  use(a: Affordance, by: RatId, dt: number, state: GameState): number {
    const p = a.itemId ? this.byItem.get(a.itemId) : undefined,
      it = p?.item,
      m = it ? this.motion.get(it.id) : undefined;
    switch (a.kind) {
      case 'food': {
        if (!it) return 0;
        const n = Math.min(it.amount, 0.018 * dt);
        it.amount -= n;
        return n;
      }
      case 'water': {
        if (!it || !m) return 0;
        const n = Math.min(it.amount, 0.032 * dt);
        it.amount -= n;
        m.sip += n;
        // Now and then a harder knock at the ball, and air rises in the bottle: never in a beat, however fast the hours go.
        if (m.sip > 0.16 && this.clock >= m.gulp) {
          m.sip = 0;
          m.bubble = 1;
          m.gulp = this.clock + this.rng.range(0.5, 2.6);
          this.sound('bottle', a.focus, this.rng.range(0.35, 0.7), 1);
        }
        return n;
      }
      case 'wheel':
        if (m) {
          m.runner = 0.5;
          return 1;
        }
        return 0;
      case 'lever': {
        if (!m) return 0;
        m.idle = 0;
        if (m.press > 0) return 0;
        m.press = 0.01;
        this.sound('lever', a.focus, 1, 1);
        return 1;
      }
      case 'dig': {
        const fx = a.focus.x - a.pos.x,
          fz = a.focus.z - a.pos.z,
          l = Math.hypot(fx, fz) || 1;
        if (it && m) m.load = Math.min(1, m.load + dt * 0.12);
        else this.bedding.dig(a.focus.x, a.focus.z, fx / l, fz / l, 0.0035 * dt);
        this.pulse('dig', a);
        return 1;
      }
      case 'chew':
        if (!it || it.wear >= 1) return 0;
        it.wear = Math.min(1, it.wear + dt / 9000);
        this.pulse('gnaw', a);
        return 1;
      case 'treat': {
        if (!it) return 0;
        const n = Math.max(it.amount, 0.3);
        this.remove(it.id, state);
        return n;
      }
      case 'nesting': {
        if (!it || it.amount <= 0) return 0;
        const n = Math.min(it.amount, 1.5);
        it.amount -= n;
        this.sound('rustle', a.focus, 0.6, 1);
        if (it.amount < 0.05) this.remove(it.id, state);
        return n;
      }
      case 'play':
        if (it?.kind === 'ball' && m) {
          // A nose push: away from the rat, a little to one side.
          if (m.vx * m.vx + m.vz * m.vz < 0.0025) {
            const r = state.rats[by]?.pos,
              dx = r ? it.x - r[0] : 0,
              dz = r ? it.z - r[2] : 0,
              d = Math.hypot(dx, dz),
              w = (d > 0.005 ? Math.atan2(dx, dz) : this.rng() * 6.283) + this.rng.gauss(0, 0.35),
              v = this.rng.range(0.18, 0.4);
            m.vx = Math.sin(w) * v;
            m.vz = Math.cos(w) * v;
          }
        }
        return 1;
      default:
        return 1;
    }
  }
  /** When each place in use was last heard, so that two rats gnawing at once are both heard. */
  private readonly pulses = new Map<string, number>();
  private pulse(id: 'dig' | 'gnaw', a: Affordance): void {
    if (this.clock - (this.pulses.get(a.id) ?? -1) > 0.25) {
      this.pulses.set(a.id, this.clock);
      this.sound(id, a.focus, 0.7, 1);
    }
  }
  private sound(
    id: 'bottle' | 'wheel' | 'lever' | 'rustle' | 'door' | 'doorShut' | 'lidOpen' | 'lidShut' | 'tap' | 'dig' | 'gnaw' | 'treat',
    p: Vector3,
    gain: number,
    pitch: number,
  ): void {
    this.bus.emit('sound', { id, pos: [p.x, p.y, p.z], gain, pitch });
  }

  setDoor(open: boolean, state: GameState): void {
    if (state.housing.doorOpen === open) return;
    state.housing.doorOpen = open;
    if (open) this.doorHeard('door');
    this.sync(state);
    this.bus.emit('changed', { what: 'housing' });
  }
  /** The leaf has come to its frame: only now is it heard to shut. */
  doorFell(): void {
    this.doorHeard('doorShut');
  }
  private doorHeard(id: 'door' | 'doorShut'): void {
    const d = CAGE.door;
    this.sound(id, this.t.set(CAGE.x1, (d.y0 + d.y1) / 2, (d.z0 + d.z1) / 2), 1, 1);
  }

  setLid(id: string, open: boolean, state: GameState): string | null {
    const p = this.byItem.get(id);
    if (p?.kind !== 'nestBox') return 'That has no lid.';
    const m = this.motion.get(id)!;
    if (!!p.item.lid === open) {
      if (m.tapped > 0) this.offerRoof(id, 2);
      m.tapped = 0;
      return null;
    }
    const why = open ? lidStuck(p, this.placed, this.housing) : null;
    if (why) return why;
    const who = open ? onLid(p, state) : null;
    if (who) {
      if (m.tapped <= 0) this.tap(p, who);
      m.tapped = PATIENCE;
      return `${who.name} is sitting on the lid. You tap the wood and wait for ${who.sex === 'f' ? 'her' : 'him'} to climb down.`;
    }
    m.tapped = 0;
    if (open) p.item.lid = true;
    else delete p.item.lid;
    if (open) this.sound('lidOpen', this.t.set(p.x, p.y + D.nest.h, p.z), 0.4, 1);
    this.house = '';
    this.sync(state);
    this.bus.emit('disturb', { what: 'lid', itemId: id, open, pos: [p.x, p.y + 0.05, p.z] });
    this.bus.emit('changed', { what: 'items' });
    return null;
  }
  /** Asks whoever sits on the roof to get off, and keeps the others from going up. The roof is lifted as soon as it is free (see `update`). */
  private tap(p: Placed, who: Rat): void {
    this.offerRoof(p.item.id, 0);
    this.t.set(p.x, p.y + D.nest.h, p.z);
    this.sound('tap', this.t, 0.4, 1);
    const [x, z] = wayDown(p, this.placed, who.pos[0], who.pos[2]);
    const to: [number, number, number] = [x, p.item.zone === 'cage' ? this.floorAt('cage', x, z) : p.y, z];
    const pos: [number, number, number] = [p.x, p.y + D.nest.h, p.z];
    this.bus.emit('disturb', { what: 'lid', itemId: p.item.id, open: true, pos, asked: { rat: who.id, to } });
  }
  private offerRoof(id: string, room: number): void {
    const roof = this.things.get('cage')?.find(a => a.id === `${id}:roof`);
    if (roof) roof.capacity = room;
  }
  lidOf(id: string): number {
    return this.motion.get(id)?.lid ?? 0;
  }
  /** The nest box whose roof a hand moves just now. */
  private led: string | null = null;
  leadLid(id: string, share: number | null): void {
    const m = this.motion.get(id);
    this.led = share === null || !m ? null : id;
    if (m && share !== null) m.lid = share;
  }
  /** Angle of the roof now, eased at both ends. */
  lidAngle(p: Placed): number {
    const t = this.lidOf(p.item.id);
    return t * t * (3 - 2 * t) * lidSwing(p);
  }
  nestView(id: string, at: Vector3, from: Vector3): boolean {
    const p = this.byItem.get(id);
    if (p?.kind !== 'nestBox') return false;
    viewInto(p, at, from);
    return true;
  }

  // ─────────────────────────────── in the hand
  /** What is being carried through the cage, where it is at the moment. */
  held: Placed | null = null;
  /** The paper that lies in it, in its own axes. */
  heldPaper: Placed[] = [];
  /** Lifts a thing off its place. It keeps that place in the state until it is put down elsewhere, so that nothing is lost on the way. */
  take(id: string, state: GameState): Placed | null {
    const p = this.byItem.get(id);
    if (!p || this.held) return null;
    const paper = within(p.item, state.items).filter(i => i.kind === 'nesting');
    this.heldPaper = this.placed
      .filter(o => paper.includes(o.item))
      .map(o => ({ ...o, ...along(p, { x: 0, y: 0, z: 0, yaw: 0 }, o), boxes: [], keep: [] }));
    for (const i of [p.item, ...paper]) i.held = true;
    this.held = { ...p };
    this.house = '';
    this.sync(state);
    return this.held;
  }
  /** The thing somebody was asked to get off, and what was offered at it until then. */
  private cleared: { id: string; room: Map<Affordance, number> } | null = null;
  /** Nobody new goes to a thing that is about to be taken up. */
  private clear(id: string | null): void {
    if (this.cleared?.id === id) return;
    for (const [a, n] of this.cleared?.room ?? []) a.capacity = n;
    this.cleared = null;
    if (!id) return;
    const room = new Map<Affordance, number>();
    for (const a of this.affordances('cage'))
      if (a.itemId === id) {
        room.set(a, a.capacity);
        a.capacity = 0;
      }
    this.cleared = { id, room };
  }
  /** See `WorldExtras.ask`. */
  ask(p: Placed, state: GameState, { goes, who }: { goes?: Placed; who?: RatId }): void {
    this.clear(p.item.id);
    const all = who ? [state.rats[who]!] : aboard(p, state);
    this.t.set(p.x, topOf(p), p.z);
    this.sound('tap', this.t, 0.4, 1);
    const pos: [number, number, number] = [this.t.x, this.t.y, this.t.z];
    for (const r of all) {
      const [x, z] = wayDown(p, this.placed, r.pos[0], r.pos[2], goes);
      const y = p.item.zone === 'cage' && p.y < CAGE.y + CAGE.storey ? this.floorAt('cage', x, z) : p.y;
      this.bus.emit('disturb', { what: 'thing', itemId: p.item.id, open: false, pos, asked: { rat: r.id, to: [x, y, z] } });
    }
  }
  /** Out of the hand: it stands where the state says. */
  letGo(state: GameState): void {
    this.clear(null);
    if (!this.held) return;
    for (const o of [this.held, ...this.heldPaper]) delete o.item.held;
    this.held = null;
    this.heldPaper = [];
    this.house = '';
    this.sync(state);
  }

  /** Treats on their way down, by id: from where they lie to where they were let go of, the share of that way still to go, and their speed, m/s. */
  readonly falls = new Map<string, { way: Vector3; left: number; speed: number }>();
  spawn(kind: ItemKind, zone: Where, p: Vector3, state: GameState, variant = 0, share = 1, from = p): PlacedItem {
    if (!ZONES[kind].includes(zone)) zone = 'cage';
    if (kind === 'nesting') {
      const pile = state.items.find(i => i.kind === 'nesting' && i.zone === zone && Math.hypot(i.x - p.x, i.z - p.z) < 0.07);
      if (pile) {
        pile.amount = Math.min(pile.amount + 1.5, CAPACITY.nesting! * 2);
        return pile;
      }
    }
    const amount = kind === 'nesting' ? 1.5 : (CAPACITY[kind] ?? 0) * share,
      it: PlacedItem = { id: `i${state.next++}`, kind, zone, x: p.x, y: p.y, z: p.z, yaw: this.rng() * 6.283, wear: 0, amount, variant };
    if (kind === 'mazeWall') it.yaw = 0;
    state.items.push(it);
    this.sync(state);
    if (kind === 'treat') {
      if (from.y > p.y + 0.002) this.falls.set(it.id, { way: from.clone().sub(p), left: 1, speed: 0 });
      else this.sound('treat', p, 0.7, 1);
    }
    if (kind === 'ball') this.motion.get(it.id)!.up = Math.max(0, p.y - it.y);
    this.bus.emit('changed', { what: 'items' });
    return it;
  }
  remove(id: string, state: GameState): void {
    const i = state.items.findIndex(x => x.id === id);
    if (i >= 0) {
      state.items.splice(i, 1);
      this.sync(state);
      this.bus.emit('changed', { what: 'items' });
    }
  }

  turnOf(id: string): Quaternion | null {
    return this.motion.get(id)?.turn ?? null;
  }

  // ─────────────────────────────── moving parts
  setWheelSpeed(id: string, v: number): void {
    const m = this.motion.get(id);
    if (m) {
      m.want = v;
      m.wantFor = 0.3;
    }
  }
  /** Contact point under a rat running in the wheel: a little up the leading side the faster it goes. */
  wheelPose(id: string, pos: Vector3, fwd: Vector3, up: Vector3): void {
    const p = this.byItem.get(id),
      m = this.motion.get(id);
    if (!p || !m) return;
    const w = D.wheel,
      a = Math.min(Math.abs(m.speed) * 0.16, 0.26) * Math.sign(m.speed || 1),
      r = w.r - 0.003,
      c = Math.cos(p.yaw),
      s = Math.sin(p.yaw),
      u = Math.sin(a) * r;
    pos.set(p.x + c * u, p.y + w.hub - Math.cos(a) * r, p.z - s * u);
    fwd.set(c * Math.cos(a), Math.sin(a), -s * Math.cos(a));
    up.set(-Math.sin(a) * c, Math.cos(a), Math.sin(a) * s);
  }

  update(dt: number, state: GameState): void {
    this.clock += dt;
    for (const [id, f] of this.falls) {
      f.speed += 9.81 * dt;
      f.left -= (f.speed * dt) / f.way.y;
      if (f.left > 0) continue;
      this.falls.delete(id);
      const it = state.items.find(i => i.id === id);
      if (it) this.sound('treat', this.t.set(it.x, it.y, it.z), 0.7, 1);
    }
    for (let i = this.held ? -1 : 0; i < this.placed.length; i++) {
      const p = i < 0 ? this.held! : this.placed[i]!,
        m = this.motion.get(p.item.id);
      if (!m) continue;
      switch (p.kind) {
        case 'wheel': {
          // The rim follows the paws at once; left alone, bearings bring it to rest in a couple of seconds.
          m.wantFor -= dt;
          m.runner -= dt;
          const drive = m.wantFor > 0;
          m.speed += ((drive ? m.want : 0) - m.speed) * Math.min(1, dt * (drive ? 9 : 1.1));
          if (!drive && Math.abs(m.speed) < 0.01) m.speed = 0;
          m.angle += (m.speed / D.wheel.r) * dt;
          if (m.speed && (m.idle += dt) > 0.12) {
            m.idle = 0;
            this.t.set(p.x, p.y + D.wheel.hub, p.z);
            this.sound('wheel', this.t, Math.min(1, Math.abs(m.speed) * 0.8 + 0.1), Math.abs(m.speed));
          }
          break;
        }
        case 'lever':
          m.idle += dt;
          if (m.press > 0) {
            if (m.idle < 0.22) m.press = Math.min(1, m.press + dt * 16);
            else m.press = Math.max(0, m.press - dt * 7);
          }
          break;
        case 'waterBottle':
          if (m.bubble > 0) m.bubble = Math.max(0, m.bubble - dt * 1.15);
          break;
        case 'hammock': {
          // It hangs lower under whoever is in it, asleep there or only passing through.
          let kg = 0;
          for (const id in state.rats) {
            const r = state.rats[id]!;
            if (r.where !== 'cage' || Math.abs(r.pos[1] - p.y + D.hammock.sag / 2) > 0.05) continue;
            const dx = r.pos[0] - p.x,
              dz = r.pos[2] - p.z,
              c = Math.cos(p.yaw),
              s = Math.sin(p.yaw);
            if (Math.abs(dx * c - dz * s) < D.hammock.x / 2 && Math.abs(dx * s + dz * c) < D.hammock.z / 2) kg += r.weight;
          }
          m.load += (Math.min(1, kg / 0.3) - m.load) * Math.min(1, dt * 3.5);
          break;
        }
        case 'nestBox': {
          const want = p.item.lid ? 1 : 0;
          if (m.lid !== want && p.item.id !== this.led) {
            m.lid = want ? Math.min(1, m.lid + dt * 1.1) : Math.max(0, m.lid - dt * 1.4);
            // It is heard to shut when it lies on the walls again.
            if (!m.lid) this.sound('lidShut', this.t.set(p.x, p.y + D.nest.h, p.z), 0.4, 1);
          }
          if (m.tapped > 0) {
            m.tapped -= dt;
            // (A hand that is there lifts it itself.)
            if (p.item.id !== this.led && !onLid(p, state)) this.setLid(p.item.id, true, state);
            else if (m.tapped <= 0) this.offerRoof(p.item.id, 2);
          }
          break;
        }
        case 'foodBowl':
          if (m.load > 0) this.rain(p, m, dt);
          break;
        case 'digBox':
          if (m.load > 0) m.load = Math.max(0, m.load - dt * 0.002);
          break;
        case 'ball':
          if (m.up > 0) {
            m.fall += 9.81 * dt;
            m.up -= m.fall * dt;
            if (m.up <= 0) m.up = m.fall = 0;
          }
          if (p === this.held) break;
          this.shove(p, m, state);
          if (m.vx || m.vz) this.roll(p, m, dt, state);
          break;
        default:
          break;
      }
    }
    this.bedding.slump(dt);
    if (this.clock - this.slump > 5) {
      this.slump = this.clock;
      this.bedding.settle(0.004);
    }
  }
  private slump = 0;

  // Food comes into a bowl by the rules at once, and to the eye as it falls there from the hand.
  readonly falling: Crumb[] = [];
  /** The bowl that a hand holds food over. */
  private poured: string | null = null;
  /** So much of what is in the bowl by the rules is still in a hand; null: that hand is empty, or has gone. */
  pour(id: string, grams: number | null): void {
    this.poured = grams === null ? null : id;
    const m = this.motion.get(id);
    if (m && grams) m.load = grams;
  }
  spill(id: string, from: Vector3, grams: number): void {
    this.falling.push({ id, x: from.x, y: from.y, z: from.z, fall: 0.15, turn: this.rng() * 6.283, grams });
  }
  private rain(p: Placed, m: Motion, dt: number): void {
    const { falling } = this,
      { id, amount } = p.item,
      top = p.y + D.bowl.h - D.bowl.depth * (1 - 0.8 * Math.min(1, (amount - m.load) / CAPACITY.foodBowl!));
    let none = true;
    for (let i = falling.length - 1; i >= 0; i--) {
      const c = falling[i]!;
      if (c.id !== id) continue;
      none = false;
      c.fall += 9.81 * dt;
      c.y -= c.fall * dt;
      c.turn += 7 * dt;
      if (c.y > top) continue;
      m.load = Math.max(0, m.load - c.grams);
      falling[i] = falling[falling.length - 1]!;
      falling.length--;
    }
    if (none && this.poured !== id) m.load = 0;
  }

  /** A ball gives way to whoever walks into it: chest and flanks push it off, so that it is never inside a rat. */
  private shove(p: Placed, m: Motion, state: GameState): void {
    for (const id in state.rats) {
      const a = state.rats[id]!;
      if (a.where !== p.item.zone || Math.abs(a.pos[1] - p.y) > 0.05) continue;
      const s = Math.cbrt(a.weight / GROWN),
        x = p.x - a.pos[0],
        z = p.z - a.pos[2],
        sin = Math.sin(a.yaw),
        cos = Math.cos(a.yaw),
        // (The muzzle is free to nudge it, and to pick it up.)
        on = Math.max(-0.05 * s, Math.min(0.055 * s, x * sin + z * cos)),
        dx = x - on * sin,
        dz = z - on * cos,
        d = Math.hypot(dx, dz),
        deep = D.ball.r + 0.028 * s - d;
      if (deep <= 0.001) continue;
      const nx = d > 1e-4 ? dx / d : cos,
        nz = d > 1e-4 ? dz / d : -sin,
        more = Math.min(0.45, 14 * deep) - (m.vx * nx + m.vz * nz);
      if (more <= 0) continue;
      m.vx += more * nx;
      m.vz += more * nz;
    }
  }
  /** Ball: rolling friction, bounces off whatever stands in the way, stays in its zone. */
  private roll(p: Placed, m: Motion, dt: number, state: GameState): void {
    const r = D.ball.r,
      it = p.item,
      zone = it.zone,
      nx = p.x + m.vx * dt,
      nz = p.z + m.vz * dt,
      free = (x: number, z: number): boolean => this.ballFits(zone, x, p.y, z, r, it.id);
    if (free(nx, nz)) {
      p.x = nx;
      p.z = nz;
      const v = Math.hypot(m.vx, m.vz);
      if (v > 0) m.turn!.premultiply(rolled.setFromAxisAngle(axis.set(m.vz / v, 0, -m.vx / v), (v * dt) / r)).normalize();
    } else if (free(p.x, nz)) {
      m.vx *= -0.45;
      p.z = nz;
    } else if (free(nx, p.z)) {
      m.vz *= -0.45;
      p.x = nx;
    } else {
      m.vx *= -0.45;
      m.vz *= -0.45;
    }
    const v = Math.hypot(m.vx, m.vz),
      k = Math.max(0, v - dt * (zone === 'cage' ? 0.55 : 0.22)) / (v || 1);
    m.vx *= k;
    m.vz *= k;
    p.y = this.surface(zone, p.x, p.z, p.y);
    it.x = p.x;
    it.y = p.y;
    it.z = p.z;
    const i = this.seen.indexOf(it);
    if (i >= 0) {
      this.poses[i * 5] = it.x;
      this.poses[i * 5 + 1] = it.y;
      this.poses[i * 5 + 2] = it.z;
    }
    for (const a of this.affordances(zone))
      if (a.itemId === it.id) {
        a.focus.set(p.x, p.y + r, p.z);
        a.pos.set(p.x, p.y, p.z);
      }
    // (What can be done with it, and from where, is worked out anew once it lies in another place.)
    if (!m.vx && !m.vz && Math.hypot(p.x - m.lastX, p.z - m.lastZ) > 0.02) {
      m.lastX = p.x;
      m.lastZ = p.z;
      this.house = '';
      this.sync(state);
    }
  }
  private ballFits(zone: Where, x: number, y: number, z: number, r: number, self: string): boolean {
    if (zone === 'cage') {
      if (x < CAGE.x0 + r || x > CAGE.x1 - r || z < CAGE.z0 + r || z > CAGE.z1 - r) return false;
    } else {
      const g = this.ground(zone);
      if (!g || g.clear(x, z) < r) return false;
    }
    for (const q of this.placed)
      if (q.item.zone === zone && q.item.id !== self && !isLoose(q.kind))
        for (const b of q.boxes) if (b.y - b.hy < y + r * 1.6 && b.y + b.hy > y + 0.004 && distXZ(b, x, z) < r) return false;
    if (zone === 'floor' && this.mazeOut && Math.abs(x - MAZE.x) < MAZE.size / 2 + r && Math.abs(z - MAZE.z) < MAZE.size / 2 + r) return false;
    return true;
  }
  /** Height of the ground a loose thing lies on. */
  surface(zone: Where, x: number, z: number, y: number): number {
    if (zone === 'cage') return y > CAGE.y + 0.2 ? y : CAGE.y + this.bedding.height(x, z);
    const h = this.ground(zone)?.height(x, z);
    return h === undefined || Number.isNaN(h) ? y : h;
  }
  /** Where a new item would end up, for a placement preview; null when it does not fit. */
  preview(
    kind: ItemKind,
    zone: Where,
    x: number,
    y: number,
    z: number,
    yaw: number,
    variant: number,
    state: GameState,
    moving: string | null,
  ): Placed | null {
    if (!ZONES[kind].includes(zone)) return null;
    const it: PlacedItem = { id: moving ?? 'preview', kind, zone, x, y, z, yaw, wear: 0, amount: CAPACITY[kind] ?? 0, variant };
    const own = moving ? this.byItem.get(moving) : undefined,
      with_ = own ? within(own.item, state.items) : [];
    return this.layout.settle(
      it,
      state.housing,
      this.placed.filter(p => p.item.id !== moving && !with_.includes(p.item)),
    );
  }
}

const still = (): Motion => ({
  angle: 0,
  speed: 0,
  want: 0,
  wantFor: 0,
  runner: 0,
  press: 0,
  idle: 0,
  vx: 0,
  vz: 0,
  turn: null,
  up: 0,
  fall: 0,
  lastX: 0,
  lastZ: 0,
  load: 0,
  bubble: 0,
  sip: 0,
  gulp: 0,
  lid: 0,
  tapped: 0,
});

/** The maze board is an obstacle for rats on the room floor. */
function boardAsItem(): Placed {
  const s = MAZE.size / 2 + 0.01,
    item: PlacedItem = {
      id: 'maze board',
      kind: 'mazeWall',
      zone: 'floor',
      x: MAZE.x,
      y: 0,
      z: MAZE.z,
      yaw: 0,
      wear: 0,
      amount: 0,
      variant: 0,
    };
  return {
    item,
    kind: 'mazeWall',
    x: MAZE.x,
    y: 0,
    z: MAZE.z,
    yaw: 0,
    top: 0,
    rise: 0,
    keep: [],
    boxes: [{ x: MAZE.x, y: MAZE.wallH, z: MAZE.z, hx: s, hy: MAZE.wallH, hz: s, yaw: 0, c: 1, s: 0, id: 'maze board' }],
  };
}
