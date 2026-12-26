/**
 * How the hands have hold of a rat. One hand alone carries it wherever that hand really is; in two hands it lies before the chest, and both follow it
 * to the last millimetre. How high it lies on them comes from the shapes of hand and body as they are just now, never from a table.
 */
import { Vector3 } from 'three';
import type { RatRuntime } from '../core/types';
import type { Ctx } from './ctx';
import { glide } from './ease';
import { room, type Lump } from './hand/lie';
import { POINT, type Limb } from './hand/limb';
import type { PoseId } from './hand/poses';
import { clamp, smooth, wrap } from './rig';

/** On one palm; hanging from one hand that has it round the back; lying in both. */
export type Hold = 'none' | 'palm' | 'over' | 'both';

export const UP = new Vector3(0, 1, 0),
  DOWN = new Vector3(0, -1, 0);
const p = new Vector3(),
  q = new Vector3(),
  f = new Vector3(),
  v = new Vector3(),
  w = new Vector3();
/** Middle of the hollow that one of two hands offers: nearer to the little finger, where they meet. */
const HOLLOW = new Vector3(-0.012, -0.024, -0.086);
/** Parts of a body lying in the hand, in its own frame (300 g; x left, y up, z ahead, radius): the trunk for before it has been posed once, and hind feet. */
const LOAF = [
  [0, 0.025, 0.104, 0.0085],
  [0, 0.036, 0.08, 0.0175],
  [0, 0.034, 0.058, 0.0225],
  [0, 0.034, 0.034, 0.027],
  [0, 0.036, -0.012, 0.031],
  [0, 0.036, -0.056, 0.0315],
  [0, 0.027, -0.08, 0.023],
  [0.028, 0.018, -0.044, 0.01],
  [-0.028, 0.018, -0.044, 0.01],
] as const;
/** The balls are made for keeping bodies apart. For a hand they are wider where the thighs are, and hang lower, as fur and skin do. */
const WIDE = [0, 0, 0, 0.002, 0.005, 0.005, 0.002] as const,
  SAG = [0, 0.004, 0.007, 0.004, 0.001, -0.003, -0.002] as const;
const PARTS = LOAF.length,
  TRUNK = PARTS - 2;
/** Where the two hands have it, along its body from its middle: under the hips, under the chest (m, 300 g); and how near to each other two hands can be. */
const SEAT = -0.052,
  CHEST = 0.05,
  APART = 0.102;
/** Which way it looks from the way one looks oneself: across, a little toward one's face (rad, to the side of the other hand). */
const ACROSS = 1.9;
const RISES = -0.17;
/** From above the hand goes round the ribs, this far ahead of its middle. */
const RIBS = 0.03;
/** 1/s: how what is held before the chest follows the eyes. Seconds in which a rat turns over from one hand onto two, and the hand from above comes round. */
const FOLLOW = 13,
  OVER = 0.65,
  ROUND = 0.9;

export class Holding {
  kind: Hold = 'none';
  /** The point under the middle of its belly, where that is wanted just now, and the speed of the latter. */
  readonly pos = new Vector3();
  private readonly want = new Vector3();
  readonly vel = new Vector3();
  /** Where it is to go, how fast at most (m/s), and how eagerly (1/s). */
  readonly goal = new Vector3();
  pace = 0.5;
  eager = FOLLOW;
  /** The way it looks. */
  yaw = 0;
  /** How much the fingers of the one hand under it point down (they rise: heel and fingertips are then level with each other): wanted, and just now. */
  tilt = RISES;
  private slope = 0;
  /** While a hand comes under it or leaves it, it sits here. */
  readonly spot = new Vector3();
  pinned = false;
  /** 0 it lies on the first hand alone .. 1 both share it, and which of the two is wanted. */
  both = 0;
  share = 1;

  /** The one that is held, as balls: in its own frame as last posed, and in the world where it is now. */
  private readonly shape = new Float64Array(PARTS * 4);
  readonly body: Lump = { at: new Float64Array(PARTS * 4), n: PARTS };
  /** From the hollow of the one hand to the rat: along the fingers, to the left of them, up; and how it is turned from them. */
  private along = 0;
  private aside = 0;
  private sits = 0;
  private turned = 0;
  /** 0 the first hand is still over its back .. 1 it has gone round and lies under it as well. */
  private round = 1;
  /** The way one looks, as the hands follow it, and how it lay on the one hand (rad from there). */
  private ahead = 0;
  private aheadVel = 0;
  private from = 0;
  private readonly rise = [0, 0];
  /** In two hands: the one that has it under the hips; its head is toward the other. */
  private hips!: Limb;
  private readonly was = new Vector3();

  constructor(private readonly c: Ctx) {}

  /** Begin with a rat where it is. */
  take(rt: RatRuntime, kind: Hold): void {
    const { pos, fwd } = rt.body;
    this.kind = kind;
    for (const to of [this.pos, this.want, this.was, this.goal, this.spot]) to.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = Math.atan2(fwd.x, fwd.z);
    this.pinned = false;
    this.both = 0;
    this.share = 1;
    this.eager = FOLLOW;
    this.tilt = RISES;
    this.slope = 0;
    this.see(rt);
  }
  drop(): void {
    this.kind = 'none';
    this.pinned = false;
  }

  /** The body as it was last posed, in its own frame, and where that is now. */
  see(rt: RatRuntime): void {
    const { flesh } = rt,
      s = this.shape;
    for (let i = flesh ? TRUNK : 0; i < PARTS; i++) for (let k = 0; k < 4; k++) s[i * 4 + k] = LOAF[i]![k]! * rt.morph.scale;
    if (flesh) {
      const o = TRUNK * 4,
        yaw = Math.atan2(flesh[o + 3]!, flesh[o + 5]!),
        sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      for (let i = 0; i < o; i += 4) {
        const x = flesh[i]! - flesh[o]!,
          z = flesh[i + 2]! - flesh[o + 2]!;
        s[i] = x * cos - z * sin;
        s[i + 1] = flesh[i + 1]! - flesh[o + 1]! - SAG[i / 4]! * rt.morph.scale;
        s[i + 2] = x * sin + z * cos;
        s[i + 3] = flesh[i + 3]! + WIDE[i / 4]! * rt.morph.scale;
      }
    }
    this.lay();
  }
  private lay(): void {
    const { shape: s, pos } = this,
      b = this.body.at,
      sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    for (let i = 0; i < PARTS * 4; i += 4) {
      b[i] = pos.x + s[i]! * cos + s[i + 2]! * sin;
      b[i + 1] = pos.y + s[i + 1]!;
      b[i + 2] = pos.z - s[i]! * sin + s[i + 2]! * cos;
      b[i + 3] = s[i + 3]!;
    }
  }
  /** How far from its middle a hand meets it that comes along this level direction, and how high its back is there. */
  flank(x: number, z: number): number {
    const { at } = this.body;
    let most = 0;
    for (let i = 0; i < PARTS * 4; i += 4) {
      const dx = at[i]! - this.pos.x,
        dz = at[i + 2]! - this.pos.z;
      if (Math.abs(dx * z - dz * x) < at[i + 3]! + 0.03) most = Math.max(most, at[i + 3]! - dx * x - dz * z);
    }
    return most;
  }

  /** Over the ribs, where a hand from above has it. */
  ribs(out: Vector3): Vector3 {
    const d = RIBS * this.size;
    return out.set(this.pos.x + Math.sin(this.yaw) * d, this.pos.y + 0.07, this.pos.z + Math.cos(this.yaw) * d);
  }
  /** The hand opens round a back, or closes on it. */
  clasp(l: Limb): void {
    this.fold(l, 'span', 'clasp', 0.6);
  }
  /** How far a hand can still move from where it is wanted, up (1) or down (-1), until it touches. */
  free(l: Limb, way: 1 | -1, whole = false): number {
    return room(l.goal.at, l.goal.turn, l.side, l.bent, this.body, way, 0, whole);
  }

  // ─────────────────────────────── before the hands move: where each of them has to be
  /** Level heading of the fingers of a hand. */
  private heading(l: Limb): number {
    v.set(0, 0, -1).applyQuaternion(l.turn);
    return Math.atan2(v.x, v.z);
  }
  private looking(): number {
    return this.c.rig.now.yaw + Math.PI;
  }
  private get size(): number {
    return this.shape[PARTS * 4 - 1]! / LOAF[PARTS - 1]![3];
  }
  private fold(l: Limb, open: PoseId, shut: PoseId, rest: number): void {
    l.pose = open;
    l.shut = shut;
    l.open = rest;
    l.around = this.body;
  }
  /** From one hand, under it or `above`, to both: they come to where they will have it, and it turns over onto them. `whole`: it lies in both already. */
  open(above = false, whole = false): void {
    this.kind = 'both';
    this.hips = this.c.main;
    this.round = above ? 0 : 1;
    this.pinned = false;
    this.want.copy(this.pos);
    this.share = 1;
    this.both = whole ? 1 : 0;
    this.ahead = this.looking();
    this.aheadVel = 0;
    if (whole) this.yaw = this.ahead + ACROSS * this.c.main.side;
    this.from = this.yaw - this.ahead;
    this.rise[0] = this.rise[1] = NaN;
  }
  /** Back onto the one hand, whichever that is by now, lying along it with its nose where the fingers point. */
  close(): void {
    this.share = 0;
    this.from = 0;
  }
  /** Both hands have it, as they will go on having it, or the one has it again. */
  get settled(): boolean {
    return this.both === this.share && this.round === 1;
  }

  /** `bring` leads the one hand to where the hollow of its palm has to be, through the door if need be. */
  aim(dt: number, bring: (at: Vector3, back: Vector3, slope: number) => void): void {
    if (this.pinned) return;
    glide(this.want, this.vel, this.goal, this.eager, this.pace, dt);
    const m = this.c.main,
      palm = this.kind === 'palm';
    if (!palm && this.kind !== 'over') return this.pair(dt);
    // (The hand is where its door and its joints let it be; the rat is on it, see `settle`.)
    const h = this.heading(m),
      sin = Math.sin(h),
      cos = Math.cos(h);
    p.copy(this.want);
    p.x -= sin * this.along + cos * this.aside;
    p.z -= cos * this.along - sin * this.aside;
    p.y -= this.sits;
    m.haste = 22;
    m.top = 2.6;
    this.slope += (this.tilt - this.slope) * (1 - Math.exp(-dt * 7));
    if (palm) this.fold(m, 'under', 'wrap', 0.3);
    else this.clasp(m);
    bring(p, palm ? DOWN : UP, palm ? this.slope : 0.4);
  }
  private pair(dt: number): void {
    const { c, pos, hips } = this,
      o = c.off,
      s = this.size;
    pos.copy(this.want);
    // What lies in the hands turns with the one who holds it, a little behind the eyes.
    const x = wrap(this.ahead - this.looking()),
      e = Math.exp(-FOLLOW * dt),
      n = (this.aheadVel + FOLLOW * x) * dt;
    this.aheadVel = (this.aheadVel - FOLLOW * n) * e;
    this.ahead = this.looking() + (x + n) * e;
    // The other hand has to be there before it can take its half. From above, the first one then lets go and comes round under it.
    const there = this.share < this.both || o.gap < 0.02;
    if (there) this.both += clamp(this.share - this.both, -dt / OVER, dt / OVER);
    if (this.both === 1) this.round = Math.min(1, this.round + dt / ROUND);
    const k = smooth(0, 1, this.both),
      r = this.round,
      to = ACROSS * hips.side;
    this.yaw = this.ahead + this.from + wrap(to - this.from) * k;
    this.lay();
    const spread = Math.max(0, APART - (CHEST - SEAT) * s) / 2,
      seat = SEAT * s - spread,
      chest = CHEST * s + spread,
      a = this.ahead + to;
    w.set(Math.sin(a), 0, Math.cos(a));
    for (let i = 0; i < 2; i++) {
      const l = i ? o : c.main,
        h = this.ahead + 0.16 * l.side;
      l.firm = true;
      l.haste = 11;
      l.top = there || !i ? 1.6 : 1.1;
      l.flow.copy(this.vel);
      if (!i && r < 1) this.comes(l, r, seat, dt);
      else {
        // (The one hand has it in the middle before the other comes and when that has left. While the first is not under it, the other has it there.)
        const own = l === hips ? seat : chest;
        p.copy(pos).addScaledVector(w, i ? (own - (seat + chest - own) * (1 - k)) * smooth(0.4, 1, r) : own * k);
        l.to(p, HOLLOW, f.set(Math.sin(h), 0.06, Math.cos(h)), DOWN);
        this.fold(l, 'under', 'wrap', 0.3);
        // Both lie open while it turns round on them.
        if (this.both !== this.share || (i && !this.share)) l.around = null;
        this.meets(l, 1, dt);
      }
    }
  }
  /** The hand from above opens, goes round behind its hips, and comes back under them. */
  private comes(l: Limb, r: number, seat: number, dt: number): void {
    const { pos } = this,
      off = smooth(0, 0.5, r),
      back = smooth(0.5, 1, r),
      turn = Math.PI * smooth(0.12, 0.88, r),
      h = this.ahead + 0.16 * l.side;
    this.ribs(p);
    p.lerp(q.copy(pos).addScaledVector(w, seat - 0.13 * this.size), off).lerp(q.copy(pos).addScaledVector(w, seat), back);
    p.y += 0.035 * Math.sin(Math.PI * Math.min(1, r * 2.2)) - 0.03 * Math.sin(Math.PI * back);
    v.copy(w).multiplyScalar(-Math.sin(turn)).setY(Math.cos(turn));
    // (Over the back it is the middle of its palm that lies on it, under the belly the hollow between two hands.)
    l.to(p, q.lerpVectors(POINT.palm, HOLLOW, back), f.set(Math.sin(h), 0.06 - 0.3 * (1 - off), Math.cos(h)), v);
    this.clasp(l);
    if (r > 0.02) l.around = null;
    if (r > 0.5) l.pose = 'under';
    if (r < 0.02) this.meets(l, -1, dt);
    else {
      // (Up against it as it arrives.)
      const up = this.rise[0]!;
      l.goal.at.y += this.rise[0] = up + (back * this.free(l, 1) - up) * (1 - Math.exp(-dt * 12));
    }
  }
  /** Up or down to where it touches. */
  private meets(l: Limb, way: 1 | -1, dt: number): void {
    // (One that is to leave does not follow it up.)
    const i = l === this.hips ? 0 : 1,
      was = way * this.rise[i]!,
      // (Beside it for a moment, as under a pup, it stays as high as it was.)
      free = room(l.goal.at, l.goal.turn, l.side, l.bent, this.body, way, Number.isNaN(was) ? 0 : was),
      high = l === this.c.off && !this.share && was < free ? was : free,
      most = 0.45 * dt,
      now = Number.isNaN(was) ? high : was + clamp((high - was) * (1 - Math.exp(-dt * 22)), -most, most);
    l.goal.at.y += this.rise[i] = way * now;
  }

  // ─────────────────────────────── after the hands have moved: where that has the rat
  settle(dt: number): void {
    const { pos } = this,
      m = this.c.main,
      way = this.kind === 'over' ? -1 : 1;
    if (this.pinned) {
      // It sits on its spot, raised by whatever slides in under it, and comes down on its feet when that leaves: softly both.
      const { spot } = this,
        was = pos.y;
      let y = spot.y;
      pos.copy(spot);
      this.lay();
      if (way > 0) for (const l of [m, this.c.off]) if (l.shown) y = Math.max(y, spot.y - room(l.at, l.turn, l.side, l.bent, this.body, 1, 1, true));
      pos.y = clamp(y, was - 0.3 * dt, was + 0.6 * dt);
    } else if (this.kind === 'palm' || this.kind === 'over') {
      const h = this.heading(m),
        ease = 1 - Math.exp(-dt * 5),
        ribs = way < 0 ? -RIBS * this.size : 0,
        along = this.along - ribs * Math.cos(this.turned),
        aside = this.aside - ribs * Math.sin(this.turned);
      m.point(POINT.palm, p);
      // It settles along the hand, whichever way round is nearer.
      const to = Math.abs(wrap(this.turned)) > Math.PI / 2 ? Math.PI : 0;
      if (way > 0) this.turned += clamp(wrap(to - this.turned) * ease, -2.4 * dt, 2.4 * dt);
      this.along -= clamp(along * ease, -0.09 * dt, 0.09 * dt);
      this.aside -= clamp(aside * ease, -0.06 * dt, 0.06 * dt);
      this.yaw = h + this.turned;
      pos.set(p.x + Math.sin(h) * this.along + Math.cos(h) * this.aside, p.y, p.z + Math.cos(h) * this.along - Math.sin(h) * this.aside);
      this.lay();
      const high = -way * room(m.at, m.turn, m.side, m.bent, this.body, way, 0);
      this.sits += (high - this.sits) * (1 - Math.exp(-dt * 24));
      pos.y += this.sits;
    }
    this.lay();
  }
  /** The one hand has come under it, or closed round it: from now on it goes where that hand goes. */
  grasp(kind: 'palm' | 'over'): void {
    const m = this.c.main,
      h = this.heading(m);
    m.point(POINT.palm, p);
    q.subVectors(this.pos, p);
    this.along = q.x * Math.sin(h) + q.z * Math.cos(h);
    this.aside = q.x * Math.cos(h) - q.z * Math.sin(h);
    this.sits = q.y;
    this.turned = wrap(this.yaw - h);
    this.kind = kind;
    this.pinned = false;
    this.want.copy(this.pos);
    this.goal.copy(this.pos);
    this.vel.copy(m.vel);
    m.firm = false;
  }
  /** How far it still is from where it is to go. */
  get off(): number {
    return this.want.distanceTo(this.goal);
  }
  /** How fast it was moved since the last time this was asked (m/s). */
  speed(dt: number): number {
    const d = this.was.distanceTo(this.pos) / Math.max(dt, 1e-3);
    this.was.copy(this.pos);
    return d;
  }
}
