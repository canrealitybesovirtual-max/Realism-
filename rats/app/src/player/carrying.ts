/**
 * Picking up, carrying, the ride on the shoulder and setting down.
 * The rat's body belongs to its mind; this only says where the hands hold it, and lays the hands to it.
 */
import { Raycaster, Vector3 } from 'three';
import type { NavHit, RatId, RatView, Where } from '../core/types';
import { CAGE } from '../world/kinds';
import { fromEye, level, say, until, wait, type Ctx, type Task } from './ctx';
import { POINT } from './hand/limb';
import { DOOR, FREE, LADEN, WALL, doorY, doorZ } from './reach';
import { clamp, smooth } from './rig';
import { homeOf } from './touching';
import { EYE } from './walk';

/** Trust it takes to be fine with being lifted, and with sitting on a shoulder (the steps of the mind's own ladder). */
export const EASY = 0.58,
  RIDES = 0.7;
const UP = new Vector3(0, 1, 0),
  DOWN = new Vector3(0, -1, 0);
const UPWARD = new Raycaster(new Vector3(), UP, 0, 0.12);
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
type Hold = 'none' | 'over' | 'palm' | 'both';

export class Carrying {
  holding: RatId | null = null;
  shoulder: RatId | null = null;
  /** The one the hands are going for just now. */
  after: RatId | null = null;
  /** Where the hands hold it: the point under its belly. */
  readonly pos = new Vector3();
  private readonly vel = new Vector3();
  private readonly goal = new Vector3();
  private readonly last = new Vector3();
  private hold: Hold = 'none';
  private guided = false;
  private pace = 0.5;
  private yaw = 0;
  private readonly perch = new Vector3();
  private readonly perchVel = new Vector3();
  private peek = 0;
  private nextPeek = 9;
  private fetched = false;
  private low = 0;

  constructor(private readonly c: Ctx) {}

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
        if (k === 'holding') this.hold = 'none';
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
          this.hold = 'both';
          this.pos.copy(this.rt(id)!.body.pos);
          this.c.minds().stimulus({ kind: 'release', ratId: id, zone: 'hand' });
        }
      } else if (r.where === 'shoulder' && r.id !== this.shoulder) {
        if (this.shoulder || !this.rt(id)) this.sendHome(id);
        else {
          this.shoulder = id;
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
    return fromEye(c, aside, under ? Math.max(low, middle + Math.min(0.02, (2 * under - 1) * half + CHIN)) : low, near, out);
  }
  private shoulderSpot(out: Vector3, peek: number): Vector3 {
    const { c } = this,
      half = Math.tan((c.stage.camera.fov * Math.PI) / 360) * c.stage.camera.aspect,
      fwd = 0.02 + 0.075 * peek,
      side = Math.max(0.135, 0.17 - 0.045 * peek, Math.min(0.17, (fwd + 0.095) * half * 0.9));
    return fromEye(c, side * c.main.side, -0.185 + 0.05 * peek, fwd, out);
  }

  update(dt: number): void {
    this.ease = 1 - Math.exp(-dt * 8);
    this.sync();
    const { c } = this,
      id = this.holding;
    if (id && this.rt(id)) {
      if (!this.guided) {
        this.front(this.goal);
        this.pace = 2.2;
        const { x, z } = level(c, -0.93 * c.main.side, 0, -0.32, w);
        this.yaw = Math.atan2(x, z);
      }
      this.glide(this.pos, this.vel, this.goal, this.guided ? 6 : 13, this.pace, dt);
      const speed = this.last.distanceTo(this.pos) / Math.max(dt, 1e-3);
      this.last.copy(this.pos);
      c.watch.copy(this.pos);
      // Bending down with a rat in the hands: the eyes sink no faster than the hands do.
      if (c.bend) c.bend = clamp(this.pos.y + 0.5, this.low, EYE);
      c.minds().stimulus({
        kind: 'held',
        ratId: id,
        pos: p.copy(this.pos).addScaledVector(this.vel, 1 / 18),
        steady: clamp(1.1 - speed * 0.9, 0, 1),
        yaw: this.yaw,
      });
      this.hands(id);
    }
    const up = this.shoulder;
    if (up && this.rt(up)) {
      // It sits still most of the time; now and then it leans forward past your cheek to see where you are going.
      this.nextPeek -= dt;
      if (this.nextPeek < 0) this.nextPeek = c.rng.range(11, 26);
      const out = this.nextPeek < 5.5 && !c.state.settings.reducedMotion ? smooth(5.5, 4.6, this.nextPeek) * smooth(0, 0.9, this.nextPeek) : 0;
      this.peek += (out - this.peek) * (1 - Math.exp(-dt * 3));
      this.shoulderSpot(q, this.peek);
      this.glide(this.perch, this.perchVel, q, 30, 9, dt);
      level(c, -0.12 * c.main.side * this.peek, 0, 1, w);
      c.minds().stimulus({
        kind: 'held',
        ratId: up,
        pos: p.copy(this.perch).addScaledVector(this.perchVel, 1 / 18),
        steady: clamp(1.2 - c.walker.speed * 0.25, 0.3, 1),
        yaw: Math.atan2(w.x, w.z),
      });
    }
  }
  private glide(at: Vector3, vel: Vector3, goal: Vector3, k: number, top: number, dt: number): void {
    const x = v.subVectors(at, goal),
      len = x.length(),
      most = (2 * top) / k;
    if (len > most) x.multiplyScalar(most / len);
    w.copy(at).sub(x);
    const e = Math.exp(-k * dt);
    n.copy(vel).addScaledVector(x, k).multiplyScalar(dt);
    vel.addScaledVector(n, -k).multiplyScalar(e);
    at.copy(w).add(x.add(n).multiplyScalar(e));
  }

  /** Lay the hands to where the rat really is. */
  private hands(id: RatId): void {
    const { c } = this,
      m = c.main,
      o = c.off,
      view = c.views().get(id),
      rt = this.rt(id)!;
    if (!view) return;
    const s = rt.morph.scale,
      F = rt.body.fwd;
    q.copy(view.root.position);
    m.haste = 22;
    m.top = 2.6;
    c.props.show(m.arm, null);
    if (this.hold === 'over') {
      // From above, thumb and fingers either side of the chest.
      m.pose = 'scoop';
      q.addScaledVector(F, 0.018 * s);
      q.y += 0.054 * s;
      this.bring(m, q, UP, 0.5);
      o.rest();
      return;
    }
    const right = level(c, 1, 0, 0, n),
      chest = F.dot(right) * m.side > 0 ? m : o,
      seat = chest === m ? o : m;
    m.pose = o.pose = 'cradle';
    if (this.hold === 'palm') {
      q.y += 0.002;
      this.bring(m, q, DOWN, -0.05);
      o.rest();
      return;
    }
    o.haste = 22;
    o.top = 2.6;
    for (let i = 0; i < 2; i++) {
      const l = i ? seat : chest,
        along = i ? -0.05 : 0.034;
      p.copy(q).addScaledVector(F, along * s);
      const under = this.belly(view, p);
      this.rise[i]! += (under - this.rise[i]!) * this.ease;
      p.y += 0.002 + this.rise[i]!;
      level(c, -0.42 * l.side, 0.1, 1, f);
      l.to(p, POINT.palm, f, DOWN);
    }
  }
  private readonly rise = [0, 0];
  private ease = 0;
  /** How far the belly hangs above the feet's level here: a tense rat stands off the hands, a calm one melts into them. */
  private belly(view: RatView, at: Vector3): number {
    const r = UPWARD.ray;
    r.origin.copy(at);
    r.origin.y -= 0.06;
    const d = view.raycast(UPWARD);
    return d === null ? 0 : clamp(d - 0.06 - 0.002, 0, 0.032);
  }
  private bring(l: Ctx['main'], at: Vector3, back: Vector3, slope: number): void {
    const { c } = this;
    if (at.x < WALL + 0.06 || (l.inCage && at.x < WALL + 0.2)) l.into(c.space, at, POINT.palm, back, slope, null, this.holding ? LADEN : FREE);
    else {
      f.subVectors(at, c.stage.camera.position);
      f.y *= 0.2;
      f.normalize();
      f.y -= slope * 0.5;
      l.to(at, POINT.palm, f, back);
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
    const { c } = this,
      on = this.rt(id)?.body.pos;
    if (on && c.state.rats[id]?.where === 'cage') c.suit(p.copy(on).setY(on.y + 0.04));
    const m = c.main,
      r = c.state.rats[id],
      rt = this.rt(id);
    if (!r || !rt) return;
    const inCage = r.where === 'cage';
    if (c.selected) c.selected = id;
    c.bend = this.low = LOW[r.where] ?? 0;
    c.watch.copy(rt.body.pos);
    this.after = id;
    try {
      if (inCage && !c.state.housing.doorOpen) return void say(c, 'Open the cage door first.');
      if (!willing) {
        // Follow it, unhurried. One that keeps running is not picked up: chasing would undo weeks of patience.
        let t = 0,
          hurry = 0,
          short = 0;
        const under = r.trust >= 0.3;
        m.pose = 'relaxed';
        c.props.show(m.arm, null);
        for (;;) {
          if (!c.views().has(id) || r.where !== (inCage ? 'cage' : r.where)) return;
          c.views().get(id)!.backPos(p);
          c.watch.copy(p);
          const near = Math.hypot(m.at.x - m.goal.at.x, m.at.z - m.goal.at.z) < 0.08 && m.shown;
          m.haste = 8;
          m.top = near ? 0.4 : r.trust >= EASY ? 0.85 : 0.6;
          if (under) {
            // Friends get an open hand that slides in beside them, low, and then goes under.
            m.pose = near ? 'cradle' : 'offer';
            v.subVectors(p.copy(rt.body.pos), inCage ? VIA.copy(m.goal.via) : c.stage.camera.position)
              .setY(0)
              .normalize();
            p.addScaledVector(v, -0.055);
            p.y += near ? 0.03 : 0.045;
            this.bring(m, p, DOWN, 0);
          } else {
            m.pose = near ? 'scoop' : 'relaxed';
            p.y += near ? 0.006 : 0.05;
            this.bring(m, p, UP, 0.4);
          }
          if (
            inCage &&
            c.world.cover(rt.body.pos, 'cage') > 0.85 &&
            c.space.placed.some(b => (b.kind === 'nestBox' || b.kind === 'tunnel') && Math.hypot(b.x - p.x, b.z - p.z) < 0.16)
          )
            return void say(c, `${r.name} is tucked away inside. Let ${r.sex === 'f' ? 'her' : 'him'} come out first.`);
          c.minds().stimulus({ kind: 'offer', pos: m.at, what: 'hand' });
          if (near && m.gap < 0.03) break;
          const dt: number = yield;
          t += dt;
          // Beside the door the wire is in the way: say so at once, and wait there with an open hand in case it comes.
          const told = short > 1.2;
          if (inCage && m.goal.share < 1 && t > 0.8) short += dt;
          if (!told && short > 1.2) this.beyond(id);
          if (rt.body.speed > 0.35 && m.gap < 0.35) hurry += dt;
          if (told && t > 6) return;
          if (t > 6 || hurry > 1.6) return void say(c, `${r.name} would rather not be picked up now. Sit still for a while, or offer a treat.`);
        }
        c.minds().stimulus({ kind: 'offer', pos: m.at, what: null });
        yield* wait(0.12);
      }
      const gentle = willing || (r.trust >= 0.17 && rt.mood.fear < 0.5);
      c.minds().stimulus({ kind: 'grab', ratId: id, gentle });
      this.holding = id;
      this.beyond(null);
      this.pos.copy(rt.body.pos);
      this.last.copy(this.pos);
      this.vel.set(0, 0, 0);
      this.guided = true;
      this.hold = willing || r.trust >= 0.3 ? 'palm' : 'over';
      this.yaw = Math.atan2(rt.body.fwd.x, rt.body.fwd.z);
      this.pace = 0.22;
      if (inCage) yield* this.out();
      else {
        this.goal.copy(this.pos);
        this.goal.y += 0.14;
        this.pace = 0.4;
        yield* until(() => this.pos.distanceTo(this.goal) < 0.03, 1.2);
      }
      this.hold = 'both';
      this.guided = false;
      if (!gentle && r.trust < 0.3) say(c, `${r.name} was frightened by that. A hand held out quietly works better.`);
    } finally {
      c.bend = 0;
      this.after = null;
      if (this.holding !== id) {
        m.rest();
      } else {
        this.guided = false;
        if (this.hold !== 'none') this.hold = 'both';
      }
      c.minds().stimulus({ kind: 'offer', pos: m.at, what: null });
    }
  }
  /** From wherever it is in the cage, up a little, to the door and out. */
  private *out(): Task {
    // (Out of an open nest box over its walls.)
    const deep = this.c.space.openNest(this.pos),
      y = deep ? DOOR.y1 - 0.09 : clamp(this.pos.y + 0.05, DOOR.y0 + 0.035, DOOR.y1 - 0.09);
    this.goal.set(this.pos.x, deep ? y + 0.06 : Math.max(y, this.pos.y + 0.03), this.pos.z);
    yield* until(() => this.pos.y > this.goal.y - 0.02, 1.2);
    this.pace = 0.5;
    this.goal.set(WALL - 0.09, y, doorZ);
    // Lined up with the opening is enough: the next move carries on from there without a stop.
    yield* until(() => this.pos.distanceTo(this.goal) < 0.1 && Math.abs(this.pos.z - doorZ) < 0.04, 2.6);
    const { x, z } = level(this.c, 0, 0, -1, w);
    this.yaw = Math.atan2(x, z);
    this.goal.set(WALL + 0.2, y + 0.02, doorZ - 0.02);
    yield* until(() => this.pos.x > WALL + 0.13, 1.6);
  }

  // ─────────────────────────────── shoulder
  *toShoulder(): Task {
    const { c } = this,
      id = this.holding;
    if (!id || this.shoulder) return;
    const r = c.state.rats[id]!;
    if (r.trust < RIDES - 0.04) return void say(c, `${r.name} does not feel safe enough up there yet.`);
    this.guided = true;
    this.pace = 0.5;
    for (let t = 0; t < 1.5; ) {
      this.shoulderSpot(this.goal, 0.4);
      if (t < 0.5) fromEye(c, 0.1 * c.main.side, -0.16, 0.3, this.goal);
      const a = level(c, 0, 0, 1, w);
      this.yaw = Math.atan2(a.x, a.z);
      if (t > 0.6 && this.pos.distanceTo(this.goal) < 0.05) break;
      t += yield;
    }
    if (this.holding !== id) return;
    this.perch.copy(this.pos);
    this.perchVel.copy(this.vel);
    this.shoulder = id;
    this.holding = null;
    this.hold = 'none';
    this.guided = false;
    this.nextPeek = 6;
    c.minds().stimulus({ kind: 'release', ratId: id, zone: 'shoulder' });
    c.main.rest();
    c.off.rest();
  }
  *fromShoulder(): Task {
    const { c } = this,
      id = this.shoulder;
    if (!id || this.holding) return;
    this.shoulderSpot(q, 0.3);
    for (const l of [c.main, c.off]) {
      l.pose = 'cup';
      l.haste = 12;
      l.top = 2;
      level(c, -0.86 * l.side, 0.14, 0.5, f);
      l.to(p.copy(q).addScaledVector(level(c, 1, 0, 0, w), 0.04 * l.side), POINT.palm, f, DOWN);
    }
    yield* wait(0.4);
    if (this.shoulder !== id) return;
    this.pos.copy(this.perch);
    this.last.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.shoulder = null;
    this.holding = id;
    this.hold = 'both';
    this.guided = false;
    c.minds().stimulus({ kind: 'release', ratId: id, zone: 'hand' });
    yield* wait(0.3);
  }

  // ─────────────────────────────── down
  /** Set the rat down at a spot, softly, and draw the hands away. */
  *down(zone: Where, at: Vector3): Task {
    const { c } = this,
      id = this.holding,
      spot = at.clone();
    if (!id) return;
    this.guided = true;
    this.low = LOW[zone] ?? 0;
    c.bend = this.low && EYE;
    try {
      if (zone === 'cage') {
        // Through the door on one palm, then down onto free bedding.
        if (!c.world.project(spot, 'cage', HIT, 0.4)) spot.set(WALL - 0.16, c.space.floor, doorZ);
        else spot.copy(HIT.pos);
        if (spot.y > DOOR.y1) spot.set(WALL - 0.16, c.space.floor, doorZ);
        this.pace = 0.5;
        this.goal.set(WALL + 0.17, doorY - 0.03, doorZ - 0.02);
        const x = level(c, 0, 0, 1, w);
        this.yaw = Math.atan2(x.x, x.z);
        yield* until(() => this.pos.distanceTo(this.goal) < 0.05, 2);
        this.hold = 'palm';
        this.pace = 0.38;
        this.goal.set(WALL - 0.1, clamp(doorY - 0.05, spot.y + 0.02, DOOR.y1 - 0.09), doorZ);
        yield* until(() => this.pos.distanceTo(this.goal) < 0.04, 2);
      }
      this.goal.copy(spot);
      this.goal.y += 0.03;
      this.pace = 0.45;
      yield* until(() => Math.hypot(this.pos.x - spot.x, this.pos.z - spot.z) < 0.03 && this.pos.y < spot.y + 0.05, 2.5);
      this.pace = 0.12;
      this.goal.y = spot.y + 0.012;
      yield* until(() => this.pos.y < spot.y + 0.018, 0.6);
      if (this.holding !== id || c.state.rats[id]?.where !== 'hand') return;
      c.minds().stimulus({ kind: 'release', ratId: id, zone });
      this.holding = null;
      this.hold = 'none';
      // The hands sink away from under it before they leave.
      const m = c.main;
      m.pose = 'offer';
      m.haste = 5;
      m.top = 0.25;
      c.off.rest();
      yield* wait(0.35);
    } finally {
      this.guided = false;
      if (this.holding === id) this.hold = 'both';
      else {
        c.main.rest();
        c.off.rest();
      }
      c.bend = 0;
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
  private sendHome(id: RatId): void {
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
    if (this.holding === id) {
      this.holding = null;
      this.hold = 'none';
      c.main.rest();
      c.off.rest();
    }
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
const VIA = new Vector3();
const HIT: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'bedding' };
