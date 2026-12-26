import { Vector3 } from 'three';
import type { Affordance, Bus, GameState, Morph, NavHit, Rat, RatId, Rng, SoundEvent, Where, World } from '../core/types';
import type { Agent } from './agent';
import { Scents } from './scent';
import { clamp, ease, liveliness } from './util';

export interface Deps {
  world: World;
  bus: Bus;
  rng: Rng;
  morphOf(rat: Rat, bio: number): Morph;
  playerPos(out: Vector3): Vector3;
}

/** Cells of the ground looked at per step: about half a millisecond. A long way across the cage takes a tenth of a second to think out. */
const SEARCH = 450;

/** Your open hand, or the treat in it. */
export interface Offer {
  what: 'treat' | 'hand';
  readonly pos: Vector3;
  readonly last: Vector3;
  /** The side from which what it holds can be got at, level; nothing when that is all the same. */
  readonly open: Vector3;
  since: number;
  seen: number;
  speed: number;
  active: boolean;
}

/** What all rats share: the world, the clock, the air, and where you are. */
export class Hub {
  readonly world: World;
  readonly bus: Bus;
  readonly rng: Rng;
  readonly scents = new Scents();
  state!: GameState;
  /** Wall seconds since the start; behaviour runs on this. Biological seconds per wall second, smoothed. */
  clock = 0;
  pace = 1;
  /** Needs are lived out (up to 60 times speed); above that `sim/care` keeps the books and the rats only act. */
  live = true;
  lively = 0.5;
  /** The days go by, slowly enough for the light to be seen changing. */
  dayInAMinute = false;
  /** How much faster small habits go when days are short: 1 at real time, nearly 3 at an hour a minute. */
  tempo = 1;
  /** How much shorter one round of a pastime is then: 1 at real time, 0.6 at an hour a minute. */
  short = 1;
  readonly agents = new Map<RatId, Agent>();
  readonly list: Agent[] = [];
  readonly offer: Offer = {
    what: 'hand',
    pos: new Vector3(),
    last: new Vector3(),
    open: new Vector3(),
    since: -1e9,
    seen: -1e9,
    speed: 0,
    active: false,
  };
  /** Your head: place, speed, and how much you have been moving lately (0..1, fades in a quarter of a minute). */
  readonly player = { pos: new Vector3(), last: new Vector3(), speed: 0, stir: 0, known: false };
  light = 0.5;
  /** On a first evening: the one that stays where you can see it, and until when (seconds of the clock). */
  readonly host = { id: '' as RatId, until: 0 };
  /** Looking for ways that is still allowed in this step (cells of the ground), so that no single step runs long. */
  readonly work = { left: 0 };
  readonly hit: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'floor' };
  private readonly t = new Vector3();
  constructor(readonly deps: Deps) {
    this.world = deps.world;
    this.bus = deps.bus;
    this.rng = deps.rng;
  }

  step(dt: number, bioDt: number, live: boolean): void {
    this.clock += dt;
    this.work.left = SEARCH;
    this.live = live;
    this.dayInAMinute = this.state.time.speed === 1440;
    if (dt > 0) this.pace = live ? ease(this.pace, clamp(bioDt / dt, 1, 60), dt, 0.3) : ease(this.pace, 60, dt, 0.3);
    this.tempo = Math.pow(this.pace, 0.25);
    this.short = 1 / Math.sqrt(this.tempo);
    this.lively = liveliness(this.state.time.bio);
    const p = this.player,
      now = this.deps.playerPos(this.t);
    if (!p.known) {
      p.known = true;
      p.last.copy(now);
    }
    p.pos.copy(now);
    const v = dt > 0 ? Math.min(4, now.distanceTo(p.last) / dt) : 0;
    p.last.copy(now);
    p.speed = ease(p.speed, v, dt, 0.15);
    p.stir = Math.max(ease(p.stir, 0, dt, 14), clamp((p.speed - 0.12) / 0.9));
    const o = this.offer;
    if (o.active && this.clock - o.seen > 0.3) o.active = false;
    this.scents.step(dt);
  }

  sound(id: SoundEvent['id'], at: Vector3, gain: number, pitch: number): void {
    this.bus.emit('sound', { id, pos: [at.x, at.y + 0.03, at.z], gain, pitch });
  }
  private readonly covers = new Map<string, number>();
  private coversOf = -1;
  /** How covered the place of an offer of the world is (looked up once for as long as nothing is moved). */
  coverOf(a: Affordance): number {
    if (this.coversOf !== this.world.version) {
      this.coversOf = this.world.version;
      this.covers.clear();
    }
    let c = this.covers.get(a.id);
    if (c === undefined) this.covers.set(a.id, (c = this.world.cover(a.pos, a.zone)));
    return c;
  }
  /** The current version of an offer of the world (they are made anew when things move). */
  fresh(a: Affordance): Affordance | null {
    for (const b of this.world.affordances(a.zone)) if (b.id === a.id) return b;
    return null;
  }
  item(id: string | null): GameState['items'][number] | null {
    if (id) for (const i of this.state.items) if (i.id === id) return i;
    return null;
  }
  nav(z: Where): boolean {
    return z === 'cage' || z === 'bed' || z === 'floor' || z === 'desk' || z === 'maze';
  }
}
