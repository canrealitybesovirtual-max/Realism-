/**
 * Picking up, carrying, the ride on the shoulder and setting down.
 * The rat's body belongs to its mind; this says when the hands go where, and `Holding` how they have it.
 */
import { Vector3 } from 'three';
import type { NavHit, RatId, Where } from '../core/types';
import { CAGE } from '../world/kinds';
import { fromEye, level, say, until, wait, type Ctx, type Task } from './ctx';
import { glide } from './ease';
import { lowest } from './hand/lie';
import { POINT, type Limb } from './hand/limb';
import type { Side } from './hand/model';
import { DOWN, Holding, UP } from './holding';
import { DOOR, LADEN, LYING, WALL, WRISTY, doorY, doorZ, grip, handTurn, turnAside, wayOut } from './reach';
import { clamp, smooth, wrap } from './rig';
import { homeOf } from './touching';
import { EYE } from './walk';

/** Trust it takes to be fine with being lifted, and with sitting on a shoulder (the steps of the mind's own ladder). */
export const EASY = 0.58,
  RIDES = 0.7;
/** How far behind the door the hands set down, at least (m). */
const BEHIND = 0.25;
const p = new Vector3(),
  q = new Vector3(),
  f = new Vector3(),
  v = new Vector3(),
  w = new Vector3(),
  n = new Vector3();
/** Height of the eyes when bending down to reach there. */
const LOW: Partial<Record<Where, number>> = { floor: 0.72, bed: 1.02 };
/** Room between the point under its belly and what covers the lower part of the picture. */
const CHIN = 0.032;
/** Of an open hand: its back in the middle, which lies on the ground, and how far the fingertips are from the hollow of the palm. */
const BACK = new Vector3(-0.022, 0.024, -0.083),
  LONG = 0.092,
  WRIST = 0.083;
/** The middle of the body lies a little toward the fingers, clear of the heel of the hand. */
const FORTH = 0.012;
/** Ways to come at a rat with an open hand, flattest first (sine of the slope). */
const STEEP = [0, 0.5, 0.75, 0.88];
const TRY = grip(),
  at = new Vector3();
/** Behind the wire, or so near before it. (The desk stands beside the cage and reaches as far back.) */
const caged = (at: Vector3, near = 0): boolean => at.x < WALL + near && at.z > CAGE.z0 - 0.06 && at.z < CAGE.z1 + 0.06;

export class Carrying {
  holding: RatId | null = null;
  shoulder: RatId | null = null;
  /** The one the hands are going for just now. */
  after: RatId | null = null;
  /** Hands that take a rat or set one down keep the feet where they are. */
  still = false;
  readonly holds: Holding;
  private guided = false;
  /** What is held has come to its place before the chest. */
  private there = false;
  private readonly perch = new Vector3();
  private readonly perchVel = new Vector3();
  /** Which shoulder that is. */ private on: Side = 1;
  private peek = 0;
  private nextPeek = 9;
  private fetched = false;
  /** Which way the one on the shoulder looks from the way you do. */ private facing = 0;
  private low = 0;

  constructor(private readonly c: Ctx) {
    this.holds = new Holding(c);
  }

  private rt(id: RatId) {
    return this.c.minds().runtimes.get(id);
  }
  /** Follow what happened elsewhere: a save with a rat in the hands, a visit to the vet, a goodbye. */
  sync(): void {
    const { rats } = this.c.state;
    for (const k of ['holding', 'shoulder'] as const) {
      const id = this[k],
        at = k === 'holding' ? 'hand' : 'shoulder';
      if (id && (!rats[id] || (rats[id]!.where !== at && !this.c.busy))) {
        this[k] = null;
        if (k === 'holding') this.letGo();
      }
    }
    if (this.fetched || this.c.busy) return;
    this.fetched = true;
    for (const id in rats) {
      const r = rats[id]!;
      if (r.where === 'hand' && r.id !== this.holding) {
        if (this.holding || !this.rt(id)) this.sendHome(id);
        else {
          this.holding = id;
          this.holds.take(this.rt(id)!, 'both');
          this.holds.open(false, true);
          this.c.minds().stimulus({ kind: 'release', ratId: id, zone: 'hand' });
        }
      } else if (r.where === 'shoulder' && r.id !== this.shoulder) {
        if (this.shoulder || !this.rt(id)) this.sendHome(id);
        else {
          this.shoulder = id;
          this.on = this.c.main.side;
          this.perch.copy(this.rt(id)!.body.pos);
          this.c.minds().stimulus({ kind: 'release', ratId: id, zone: 'shoulder' });
        }
      }
    }
  }

  // ─────────────────────────────── every frame
  /** Between the hands, in front of the chest. */
  private front(out: Vector3): Vector3 {
    const { c } = this,
      { cover } = c,
      cam = c.stage.camera,
      open = Math.tan((cam.fov * Math.PI) / 360),
      // (Farther out where the picture is so low that the rat would fill it.)
      near = c.mode === 'lean' ? clamp(0.108 / open, 0.36, 0.46) : 0.43,
      half = near * open,
      // An open card does not hide the rat it is about: the hands hold it where there is room.
      aside = clamp(-cover.right * half * cam.aspect, -0.16, 0.16),
      lean = c.mode === 'lean',
      middle = near * Math.tan(lean ? cam.rotation.x : Math.min(0, cam.rotation.x)),
      // Leaning in one looks down along the arms, and the rat belongs in the lower half of that picture. Walking they are held before the chest,
      // and come down in front of the eyes when one looks down at the rat or at the place it is to go.
      low = lean ? middle - clamp(half * 0.5, 0.06, 0.2) : Math.max(-0.7, 0.92 * middle - clamp(half * 0.8, 0.13, 0.25)),
      // But always clear of the card and the buttons, however low the window is: chin and paws hang a little below the hands' hollow.
      under = Math.max(cover.bottom, cover.keys);
    fromEye(c, aside, under ? Math.max(low, middle + Math.min(0.02, (2 * under - 1) * half + CHIN)) : low, near, out);
    // Right before the cage they keep off the wire, and pass over the leaf of its open door.
    if (out.z > CAGE.z0 - 0.15 && out.z < CAGE.z1 + 0.15 && out.y < c.space.top + 0.06) {
      out.x = Math.max(out.x, WALL + 0.19);
      const { hingeX, hingeZ, swing } = CAGE.door,
        leaf = DOOR.z1 - DOOR.z0,
        by = Math.hypot(out.x - hingeX - 0.5 * leaf * Math.sin(swing), out.z - hingeZ + 0.5 * leaf * Math.cos(swing));
      if (!lean && c.state.housing.doorOpen) out.y += Math.max(0, DOOR.y1 + 0.08 - out.y) * smooth(0.42, 0.3, by);
    }
    return out;
  }
  private shoulderSpot(out: Vector3, peek: number, side = this.on): Vector3 {
    const { c } = this,
      half = Math.tan((c.stage.camera.fov * Math.PI) / 360) * c.stage.camera.aspect,
      fwd = 0.02 + 0.075 * peek,
      far = Math.max(0.135, 0.17 - 0.045 * peek, Math.min(0.17, (fwd + 0.095) * half * 0.9));
    return fromEye(c, far * side, -0.185 + 0.05 * peek, fwd, out);
  }

  /** Before the hands move. */
  update(dt: number): void {
    this.sync();
    const { c, holds } = this,
      id = this.holding;
    if (id && this.rt(id)) {
      holds.see(this.rt(id)!);
      if (this.guided) this.there = false;
      else {
        this.front(holds.goal);
        // (Calmly to there from wherever that was, and then with every step and turn.)
        this.there ||= holds.off < 0.05;
        holds.pace = this.there ? 2.2 : 0.75 + c.walker.speed;
        holds.eager = 13;
      }
      // (On the way to the door it straightens.)
      if (!holds.pinned) this.aside *= Math.exp(-dt * 2.5);
      holds.aim(dt, this.lead);
      // Bending down with a rat in the hands: the eyes sink no faster than the hands do.
      if (c.bend) c.bend = clamp(holds.pos.y + 0.5, this.low, EYE);
    }
    this.ride(dt);
  }
  /** The one on the shoulder goes wherever the shoulder goes, whatever the hands do. */
  ride(dt: number): void {
    const { c } = this,
      up = this.shoulder;
    if (up && this.rt(up)) {
      // It sits still most of the time; now and then it leans forward past your cheek to see where you are going.
      this.nextPeek -= dt;
      if (this.nextPeek < 0) this.nextPeek = c.rng.range(11, 26);
      const out = this.nextPeek < 5.5 && !c.state.settings.reducedMotion ? smooth(5.5, 4.6, this.nextPeek) * smooth(0, 0.9, this.nextPeek) : 0;
      this.peek += (out - this.peek) * (1 - Math.exp(-dt * 3));
      this.shoulderSpot(q, this.peek);
      glide(this.perch, this.perchVel, q, 30, 9, dt);
      this.facing += wrap(0.12 * this.on * this.peek - this.facing) * (1 - Math.exp(-dt * 4));
      c.minds().stimulus({
        kind: 'held',
        ratId: up,
        pos: this.perch,
        steady: clamp(1.2 - c.walker.speed * 0.25, 0.3, 1),
        yaw: c.rig.now.yaw + Math.PI + this.facing,
      });
    }
  }
  /** After they have: the rat is where they have it, in this very frame. */
  settle(dt: number): void {
    const { holds, holding: id } = this;
    if (!id || holds.kind === 'none') return;
    holds.settle(dt);
    this.c.minds().stimulus({ kind: 'held', ratId: id, pos: holds.pos, steady: clamp(1.1 - holds.speed(dt) * 0.9, 0, 1), yaw: holds.yaw });
  }
  /** Nothing in the hands any more. */
  private letGo(): void {
    this.holding = null;
    this.guided = false;
    this.holds.drop();
    this.c.main.rest();
    this.c.off.rest();
  }
  /** Brings a point of the working hand somewhere: through the door when that is in the cage, else straight from where one stands. */
  private readonly lead = (at: Vector3, back: Vector3, slope: number): void =>
    // (An open hand keeps level, whatever way its arm has to come.)
    this.bring(at, back, back === DOWN && caged(at) ? slope + this.dips(at, this.c.main.goal.via) : slope, POINT.palm, LADEN);
  /** How much the fingers point down of themselves in there, for the door is higher than what one reaches for. */
  private dips(at: Vector3, via: Vector3): number {
    return 0.45 * clamp((at.y - via.y) / Math.max(0.16, Math.hypot(at.x - WALL - 0.05, at.z - via.z)), -1.1, 0.5);
  }
  private bring(at: Vector3, back: Vector3, slope: number, local: Vector3, give: number): void {
    const { c } = this,
      l = c.main;
    if (caged(at, l.inCage ? 0.2 : 0.06)) {
      l.into(c.space, at, local, back, slope, null, give, this.aside);
      return;
    }
    // (Straight down at one's feet it still comes from the front.)
    f.subVectors(at, c.stage.camera.position).setY(0);
    level(c, 0, 0, 0.12, n);
    turnAside(f.add(n).normalize(), this.aside).y -= slope;
    l.to(at, local, f, back);
  }
  /** From both hands onto the one that is the main one now. */
  private *onto(): Task {
    const { c, holds } = this;
    if (holds.kind !== 'both') return;
    // (First it is taken into both to the end: half way there the one hand still has it from above.)
    yield* until(() => holds.settled, 3);
    holds.close();
    yield* until(() => holds.both === 0, 1);
    c.off.rest();
    holds.grasp('palm');
  }
  /** Something for one hand to do, this one, with the rat on the other meanwhile. What comes `after` that may take it from there. */
  *oneHanded(free: Side, t: Task, after: Task | null = null): Task {
    const { c, holds } = this;
    c.hand(free > 0 ? -1 : 1);
    yield* this.onto();
    try {
      yield* t;
      if (after) yield* after;
    } finally {
      if (this.holding && holds.kind === 'palm') holds.open();
    }
  }

  // ─────────────────────────────── up
  /** The answer that a rat cannot be reached, for as long as that is so. */
  private told: string | null = null;
  beyond(id: RatId | null): void {
    const { c } = this;
    if (this.told) c.ui().hush(this.told);
    this.told = null;
    if (!id) return;
    const r = c.state.rats[id]!,
      rt = this.rt(id)!,
      { x, z } = rt.body.pos,
      den = homeOf(c, rt.body.pos),
      where = den
        ? ` in the ${den.kind === 'tunnel' ? 'tunnel' : 'nest box'}`
        : rt.body.mode === 'wheel'
          ? ' in the wheel'
          : x > WALL - 0.2 && (z < DOOR.z0 || z > DOOR.z1)
            ? ', beside the door'
            : '';
    this.told = `${r.name} is just out of reach${where}. Keep still: ${r.sex === 'f' ? 'she' : 'he'} may come to your hand.`;
    c.ui().toast(this.told);
  }
  /** Pick a rat up: from the cage by way of the door, or from bed, desk or floor. */
  *lift(id: RatId, willing: boolean): Task {
    const { c, holds } = this,
      r = c.state.rats[id],
      rt = this.rt(id);
    if (!r || !rt) return;
    const { pos } = rt.body,
      inCage = r.where === 'cage',
      zone = r.where;
    if (inCage) {
      c.suit(at.copy(pos).setY(pos.y + 0.04));
      if (willing || r.trust >= 0.3) {
        holds.take(rt, 'none');
        c.suit(pos, l => this.slides(l));
      }
    }
    const m = c.main;
    if (c.selected) c.selected = id;
    c.bend = this.low = LOW[zone] ?? 0;
    c.watch.copy(rt.body.pos);
    this.after = id;
    this.still = true;
    try {
      if (inCage && !c.state.housing.doorOpen) return void say(c, 'Open the cage door first.');
      const how = yield* this.reach(id, willing);
      if (!how) return;
      c.minds().stimulus({ kind: 'offer', pos: m.at, what: null });
      const gentle = willing || (r.trust >= 0.17 && rt.mood.fear < 0.5);
      c.minds().stimulus({ kind: 'grab', ratId: id, gentle });
      this.holding = id;
      this.guided = true;
      this.beyond(null);
      holds.take(rt, how);
      if (how === 'over') {
        holds.grasp('over');
        holds.pinned = true;
        // Down with its back, which it makes low, and round it.
        for (let t = 0, dt = 0; t < 0.3; t += dt = yield) this.over(0, dt, true);
      } else yield* this.under();
      holds.grasp(how);
      if (inCage) yield* this.out();
      else {
        holds.goal.y += 0.12;
        holds.pace = 0.35;
        yield* until(() => holds.pos.distanceTo(holds.goal) < 0.03, 1.2);
      }
      holds.open(how === 'over');
      if (!gentle && r.trust < 0.3) say(c, `${r.name} was frightened by that. A hand held out quietly works better.`);
    } finally {
      c.bend = 0;
      this.still = false;
      this.after = null;
      c.minds().stimulus({ kind: 'offer', pos: m.at, what: null });
      if (this.holding !== id) m.rest();
      else if (holds.kind === 'palm' || holds.kind === 'over') this.leave(id, zone);
      this.guided = false;
    }
  }
  /** Broken off with only one hand at it: it is let go where it is. */
  private leave(id: RatId, zone: Where): void {
    this.c.minds().stimulus({ kind: 'release', ratId: id, zone });
    this.letGo();
  }
  /**
   * The hand comes to a rat, unhurried, and follows it: how it can have it then, or null when that comes to nothing. One that keeps running is not
   * picked up: chasing would undo weeks of patience.
   */
  private *reach(id: RatId, willing: boolean): Generator<void, 'palm' | 'over' | null, number> {
    const { c, holds } = this,
      m = c.main,
      r = c.state.rats[id]!,
      rt = this.rt(id)!,
      zone = r.where;
    // Friends get an open hand that slides in under them. One that does not know you is taken from above, round the back, and so is one down in a box
    // or where there is no way in beside it.
    const strange = r.trust < 0.3 && !willing;
    let t = 0,
      hurry = 0,
      short = 0,
      asked = 0,
      step = 0,
      above = strange;
    this.aside = 0;
    for (;;) {
      if (!c.views().has(id) || r.where !== zone) return null;
      c.watch.copy(rt.body.pos).y += 0.05;
      const near = Math.hypot(m.at.x - m.goal.at.x, m.at.z - m.goal.at.z) < 0.08 && m.shown;
      m.haste = 8;
      m.top = near ? 0.4 : r.trust >= EASY ? 0.85 : 0.6;
      holds.take(rt, 'none');
      if (!strange && zone === 'cage' && (!t || (t > asked && (!near || m.goal.share < 1)))) {
        above = !!c.space.openNest(rt.body.pos) || !this.slides(m);
        asked = t + 0.4;
      }
      if (above) this.over(near ? 0 : 0.05, step);
      else this.beside(1);
      if (
        zone === 'cage' &&
        c.world.cover(rt.body.pos, 'cage') > 0.85 &&
        c.space.placed.some(b => (b.kind === 'nestBox' || b.kind === 'tunnel') && Math.hypot(b.x - rt.body.pos.x, b.z - rt.body.pos.z) < 0.16)
      ) {
        say(c, `${r.name} is tucked away inside. Let ${r.sex === 'f' ? 'her' : 'him'} come out first.`);
        return null;
      }
      c.minds().stimulus({ kind: 'offer', pos: m.at, what: 'hand' });
      const there = m.goal.share === 1 || (above && this.nearly());
      if (near && m.gap < 0.02 && there && m.turn.angleTo(m.goal.turn) < 0.3) return above ? 'over' : 'palm';
      const dt: number = yield;
      t += step = dt;
      // Beside the door the wire is in the way: say so at once, and wait there with an open hand in case it comes.
      const told = short > 1.2;
      if (zone === 'cage' && !there && t > 0.8) short += dt;
      if (!told && short > 1.2) this.beyond(id);
      if (rt.body.speed > 0.35 && m.gap < 0.35) hurry += dt;
      if (t > 6 || hurry > 1.6) {
        // (One thing is said, not two.)
        if (told) return null;
        say(c, `${r.name} would rather not be picked up now. Sit still for a while, or offer a treat.`);
        return null;
      }
    }
  }
  /**
   * Where a hand is that lies on the ground palm up with its fingers toward the rat (in `p`: the middle of its back), and how steeply they point down:
   * `share` 1 just before it touches .. 0 all the way under its middle. `via`: where its arm comes through the door. `steep`: sine of how far they point
   * down to begin with, when there is no room to lie flat.
   */
  private slot(share: number, via: Vector3, steep: number): number {
    const { c, holds } = this,
      pos = holds.spot,
      inside = caged(pos);
    // The way the arm comes.
    if (inside) v.set(Math.min(pos.x - WALL - 0.05, -0.16), 0, pos.z - via.z);
    else {
      v.subVectors(pos, c.stage.camera.position).setY(0);
      v.add(level(c, 0, 0, 0.12, n));
    }
    v.normalize();
    const flank = holds.flank(v.x, v.z) + 0.008;
    p.copy(pos).addScaledVector(v, FORTH - (flank + LONG * Math.sqrt(1 - steep * steep) + FORTH) * share);
    if (!inside) return 0;
    // Near the door the wrist stays above its sill, and only the fingertips come down to the ground.
    const deep = WALL - p.x + v.x * WRIST,
      sin = Math.max(steep * smooth(0.45, 1, share), Math.min(0.8, (0.09 / (LONG + WRIST + Math.min(0, deep))) * smooth(0.06, 0, deep)));
    p.y += LONG * sin;
    return sin / Math.sqrt(1 - sin * sin) + this.dips(p, via);
  }
  private beside(share: number): void {
    const m = this.c.main;
    this.aside = 0;
    m.pose = 'under';
    m.around = null;
    this.bring(p, DOWN, this.slot(share, m.goal.via, this.steep), BACK, LYING);
    m.goal.at.y += this.holds.spot.y + 0.003 - lowest(m.goal.at, m.goal.turn, m.side);
  }
  /** Whether a hand can lie there beside it and get under it from there, and how steeply it has to come. */
  private slides(l: Limb): boolean {
    this.steep = 0;
    if (!caged(this.holds.pos)) return true;
    TRY.via.copy(l.goal.via);
    if (!this.fits(l, 0.2, 0)) return false;
    return STEEP.some(s => this.fits(l, 1, (this.steep = s)));
  }
  private fits(l: Limb, share: number, steep: number): boolean {
    let ok = false;
    // (The way in and the place depend on each other: a second look settles it.)
    for (let k = 0; k < 2; k++) {
      TRY.age = 99;
      const slope = this.slot(share, TRY.via, steep);
      ok = this.c.space.reach(p, BACK, DOWN, slope, l.side, TRY, null, LYING);
    }
    // While its wrist is in the doorway a hand points straight in, whatever is wanted of it.
    return ok && smooth(WALL - 0.03, WALL + 0.12, TRY.at.x) * Math.acos(Math.min(1, -q.set(0, 0, -1).applyQuaternion(TRY.turn).x)) < 0.2;
  }
  private steep = 0;
  /** Above its back, thumb and fingers either side, so far (m) from touching it. */
  private over(high: number, dt: number, close = false): void {
    const { holds } = this,
      m = this.c.main;
    this.across(dt);
    holds.clasp(m);
    if (!close) m.around = null;
    this.bring(holds.ribs(p), UP, 0.4, POINT.palm, LYING);
    m.goal.at.y += high - holds.free(m, -1, !close);
  }
  /** Whether a hand that cannot get all the way comes down on it all the same, a finger's width from where it was to be. */
  private nearly(): boolean {
    const { goal, side } = this.c.main;
    p.copy(POINT.palm).x *= side;
    p.applyQuaternion(goal.turn).add(goal.at);
    return Math.hypot(p.x - this.holds.ribs(q).x, p.z - q.z) < 0.022;
  }
  /** A hand from above comes across its back, as far as a wrist turns that way: along it the fingers would stand on it. */
  private across(dt: number): void {
    const { holds, c } = this,
      { via } = c.main.goal,
      { pos } = holds;
    if (caged(pos)) v.set(Math.min(pos.x - WALL - 0.05, -0.16), 0, pos.z - via.z);
    else v.subVectors(pos, c.stage.camera.position);
    const off = holds.yaw - Math.atan2(v.x, v.z),
      a = wrap(off + Math.PI / 2),
      b = wrap(off - Math.PI / 2),
      // (The way it is turned already counts for a little.)
      to = Math.abs(a - this.aside) < Math.abs(b - this.aside) ? a : b;
    this.aside += (clamp(to, -WRISTY, WRISTY) - this.aside) * (1 - Math.exp(-dt * 6));
  }
  /** How far the hand is turned aside from the way its arm comes. */
  private aside = 0;
  /** Slide in under it: it rises by what comes under it, and sits still meanwhile. */
  private *under(): Task {
    const { holds } = this,
      m = this.c.main;
    holds.pinned = true;
    m.haste = 24;
    m.top = 1;
    const long = 0.6 + 0.25 * this.steep;
    for (let t = 0; t < long + 0.12; ) {
      t += yield;
      this.beside(1 - smooth(0, long, t));
      // As far as the arm gets, or there is room behind it.
      if (m.goal.share < 1) break;
    }
  }
  /** From wherever it is in the cage, up a little, to the door and out. */
  private *out(): Task {
    const { holds } = this,
      { pos, goal } = holds,
      // (Out of an open nest box over its walls.)
      deep = this.c.space.openNest(pos),
      y = deep ? DOOR.y1 - 0.12 : clamp(pos.y + 0.05, ...this.gate);
    holds.pace = 0.22;
    holds.eager = 6;
    goal.set(pos.x, deep ? y + 0.06 : Math.max(y, pos.y + 0.03), pos.z);
    yield* until(() => pos.y > goal.y - 0.02, 1.2);
    holds.pace = 0.5;
    goal.set(WALL - 0.09, y, doorZ);
    // Lined up with the opening is enough: the next move carries on from there without a stop.
    yield* until(() => pos.distanceTo(goal) < 0.1 && Math.abs(pos.z - doorZ) < 0.04, 2.6);
    goal.set(WALL + 0.2, y + 0.02, doorZ - 0.02);
    yield* until(() => pos.x > WALL + 0.13, 1.6);
  }

  /** Lowest and highest that a rat can be when one hand takes it through the door: that hand is under it or over it. */
  private get gate(): readonly [number, number] {
    return this.holds.kind === 'palm' ? [DOOR.y0 + 0.074, DOOR.y1 - 0.085] : [DOOR.y0 + 0.01, DOOR.y0 + 0.035];
  }

  // ─────────────────────────────── shoulder
  *toShoulder(): Task {
    const { c, holds } = this,
      id = this.holding;
    if (!id || this.shoulder) return;
    const r = c.state.rats[id]!;
    if (r.trust < RIDES - 0.04) return void say(c, `${r.name} does not feel safe enough up there yet.`);
    this.guided = true;
    try {
      for (let t = 0; t < 1.5; ) {
        // (Walking on, the hands go along.)
        holds.pace = 0.5 + c.walker.speed;
        this.shoulderSpot(holds.goal, 0.4, c.main.side);
        if (t < 0.5) fromEye(c, 0.1 * c.main.side, -0.16, 0.3, holds.goal);
        if (t > 0.6 && holds.pos.distanceTo(holds.goal) < 0.05 + 0.1 * c.walker.speed) break;
        t += yield;
      }
    } finally {
      this.guided = false;
    }
    if (this.holding !== id) return;
    this.mount();
    // The hands sink away from under it no faster than it can shift its weight.
    c.main.top = c.off.top = 0.6;
  }
  /** What the hands hold sits on the shoulder from now on. */
  mount(): void {
    const { holds, holding: id } = this;
    if (!id) return;
    this.perch.copy(holds.pos);
    this.perchVel.copy(holds.vel);
    this.facing = wrap(holds.yaw - this.c.rig.now.yaw - Math.PI);
    this.shoulder = id;
    this.on = this.c.main.side;
    this.nextPeek = 6;
    this.c.minds().stimulus({ kind: 'release', ratId: id, zone: 'shoulder' });
    this.letGo();
  }
  *fromShoulder(): Task {
    const { c, holds } = this,
      id = this.shoulder;
    if (!id || this.holding) return;
    let there = false;
    try {
      for (let t = 0; t < 0.4; t += yield)
        for (const l of [c.main, c.off]) {
          this.shoulderSpot(q, 0.3);
          l.pose = 'cup';
          l.haste = 12;
          l.top = 2 + c.walker.speed;
          level(c, -0.86 * l.side, 0.14, 0.5, f);
          l.to(p.copy(q).addScaledVector(level(c, 1, 0, 0, w), 0.04 * l.side), POINT.palm, f, DOWN);
        }
      there = true;
    } finally {
      // (Called away meanwhile, neither of them stays up there.)
      if (!there) for (const l of [c.main, c.off]) l.rest();
    }
    const rt = this.rt(id);
    if (this.shoulder !== id || !rt) return;
    this.shoulder = null;
    this.holding = id;
    c.minds().stimulus({ kind: 'release', ratId: id, zone: 'hand' });
    holds.take(rt, 'both');
    holds.open();
    yield* wait(0.3);
  }

  // ─────────────────────────────── down
  /** Set the rat down at a spot, softly, and draw the hands away. */
  *down(zone: Where, where: Vector3): Task {
    const { c, holds } = this,
      { pos, goal } = holds,
      id = this.holding,
      spot = where.clone();
    if (!id) return;
    this.guided = this.still = true;
    this.low = LOW[zone] ?? 0;
    c.bend = this.low && EYE;
    holds.eager = 6;
    if (c.world.project(spot, zone, HIT, 0.4)) spot.copy(HIT.pos);
    else if (zone === 'cage') spot.y = 9;
    if (zone === 'cage' && spot.y > DOOR.y1) spot.set(WALL - BEHIND, c.space.floor, doorZ);
    this.clear(zone, spot, id);
    c.watch.copy(spot);
    try {
      if (zone === 'cage') {
        // Through the door on one hand, then down onto free bedding.
        holds.pace = 0.5;
        goal.set(WALL + 0.17, doorY - 0.02, doorZ - 0.02);
        yield* until(() => pos.distanceTo(goal) < 0.05, 2);
        yield* this.onto();
        holds.pace = 0.38;
        goal.set(WALL - 0.1, clamp(spot.y + 0.02, ...this.gate), doorZ);
        yield* until(() => pos.distanceTo(goal) < 0.04, 2);
      }
      goal.copy(spot);
      goal.y += 0.08;
      holds.pace = Math.max(0.4, pos.distanceTo(goal) / 1.7);
      // As far as the hands get, when something stands in their way.
      const was = pos.clone();
      for (let t = 0, still = 0; t < 5 && still < 0.3 && !(Math.hypot(pos.x - spot.x, pos.z - spot.z) < 0.02 && pos.y < spot.y + 0.1); ) {
        const dt = yield;
        t += dt;
        still = was.distanceTo(pos) < 0.01 * dt ? still + dt : 0;
        was.copy(pos);
      }
      if (Math.hypot(pos.x - spot.x, pos.z - spot.z) > 0.03 && c.world.project(p.copy(pos).setY(spot.y), zone, HIT, 0.2))
        goal.copy(spot.copy(HIT.pos));
      yield* this.lower(spot);
      if (this.holding !== id || c.state.rats[id]?.where !== 'hand') return;
      c.minds().stimulus({ kind: 'release', ratId: id, zone });
      this.letGo();
    } finally {
      this.guided = this.still = false;
      if (this.holding === id && (holds.pinned || (holds.kind === 'palm' && caged(pos)))) this.leave(id, zone);
      c.bend = 0;
    }
  }
  /**
   * The nearest place to `spot` where nobody else is and that the hands get to: before the table of the cage and not under it; in the cage round what
   * stands there, and so far in that one can lie down behind the sill of the door.
   */
  private clear(zone: Where, spot: Vector3, id: RatId): void {
    const { c } = this,
      from = spot.clone();
    let found = false;
    for (let k = 0; k < 49; k++) {
      const r = 0.06 * Math.ceil(k / 8);
      p.set(from.x + r * Math.cos(k * 0.785), from.y, from.z + r * Math.sin(k * 0.785));
      if (zone === 'cage') {
        // (And room for its nose before the wire at the back and the sides.)
        p.x = clamp(p.x, CAGE.x0 + 0.12, WALL - Math.max(0.18, Math.sqrt(Math.max(0, BEHIND ** 2 - (p.z - doorZ) ** 2))));
        p.z = clamp(p.z, CAGE.z0 + 0.09, CAGE.z1 - 0.09);
      } else p.add(wayOut(p, 0.19, c.space.top, v));
      if (!c.world.project(p, zone, HIT, 0.15) || (k && Math.abs(HIT.pos.y - from.y) > 0.03)) continue;
      let free = true;
      for (const [other, { rat, body }] of c.minds().runtimes) free &&= other === id || rat.where !== zone || body.pos.distanceTo(HIT.pos) > 0.15;
      if (!free) continue;
      TRY.age = 99;
      const fits = zone !== 'cage' || c.space.reach(p.copy(HIT.pos), POINT.palm, DOWN, 0.1, c.main.side, TRY, null, LYING);
      if (fits || !found) spot.copy(HIT.pos);
      if (fits) return;
      found = true;
    }
  }
  /** Down until the hands lie on the ground, and then out from under it. */
  private *lower(spot: Vector3): Task {
    const { c, holds } = this,
      { pos, goal } = holds,
      under = holds.kind === 'palm' ? [c.main] : [c.main, c.off],
      // (The sill of the door may hold it up a little on its way.)
      out = ({ at, goal: { at: to } }: Limb): boolean => Math.hypot(at.x - to.x, at.z - to.z) < 0.01,
      flat = (l: Limb): boolean => lowest(l.at, l.turn, l.side) < spot.y + 0.006 && q.set(0, 0, -1).applyQuaternion(l.turn).y < 0.08;
    holds.pace = 0.14;
    goal.y = spot.y - 0.03;
    holds.tilt = 0.02;
    yield* until(() => under.every(flat), 3);
    holds.spot.set(pos.x, spot.y, pos.z);
    holds.pinned = true;
    const start = under.map(l => l.goal.at.clone());
    for (const l of under) {
      l.around = null;
      l.firm = false;
      l.haste = 20;
      l.top = 0.6;
    }
    // The fingers open first.
    yield* wait(0.18);
    for (let t = 0; t < 0.7 || (t < 1.1 && (pos.y > spot.y || !under.every(out))); ) {
      t += yield;
      under.forEach((l, i) => {
        const g = l.goal;
        q.set(0, 0, -1).applyQuaternion(g.turn).setY(0).normalize();
        g.at.copy(start[i]!).addScaledVector(q, -(holds.flank(q.x, q.z) + LONG + 0.02) * smooth(0, 0.7, t));
        // Fingertips last, and those along the ground; on the way the wrist comes before the opening of the door and rises to its sill.
        const door = l.inCage ? smooth(WALL - 0.15, WALL - 0.03, g.at.x) : 0;
        g.at.z += (clamp(g.at.z, DOOR.z0 + 0.035, DOOR.z1 - 0.035) - g.at.z) * door;
        handTurn(q.setY(-Math.max(0.13 * smooth(0, 0.35, t), ((DOOR.y0 + 0.03 - spot.y) * door) / 0.16)), DOWN, g.turn);
        g.at.y += spot.y + 0.002 - lowest(g.at, g.turn, l.side);
      });
    }
  }

  // ─────────────────────────────── everyone home
  roaming(): number {
    let k = 0;
    for (const id in this.c.state.rats) {
      const w = this.c.state.rats[id]!.where;
      if (w === 'bed' || w === 'floor' || w === 'desk' || (w === 'maze' && this.c.mode !== 'maze')) k++;
    }
    return k;
  }
  /** Into the cage at once, wherever it was. */
  sendHome(id: RatId): void {
    const { c } = this,
      rt = this.rt(id);
    if (!rt) return;
    const s = c.minds();
    s.stimulus({ kind: 'grab', ratId: id, gentle: true });
    const k = this.homeAt++;
    for (let t = 0; t < 12; t++) {
      p.set(CAGE.x + 0.12 * Math.cos(k * 2.4 + t), c.space.floor, CAGE.z + 0.05 + 0.2 * Math.sin(k * 2.4 + t * 1.7));
      if (c.world.project(p, 'cage', HIT, 0.25) && c.space.boxes.every(b => Math.hypot(b.x - HIT.pos.x, b.z - HIT.pos.z) > 0.04)) break;
    }
    rt.body.pos.copy(HIT.pos);
    rt.body.prevPos.copy(HIT.pos);
    s.stimulus({ kind: 'held', ratId: id, pos: HIT.pos, steady: 1 });
    s.stimulus({ kind: 'release', ratId: id, zone: 'cage' });
    if (this.holding === id) this.letGo();
    if (this.shoulder === id) this.shoulder = null;
  }
  private homeAt = 0;
  bringHome(): number {
    const { c } = this;
    let k = 0,
      maze = false;
    for (const id in c.state.rats) {
      const w = c.state.rats[id]!.where;
      if (w === 'cage' || !this.rt(id)) continue;
      if (w === 'maze') maze = true;
      else this.sendHome(id);
      k++;
    }
    if (maze) c.minds().stopMaze(c.state);
    return k;
  }
}
const HIT: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'bedding' };
