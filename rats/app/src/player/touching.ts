/** The quiet work of one hand: holding out a treat, lying open on the bedding, and stroking along the fur. */
import { Vector3 } from 'three';
import type { RatId, RatView, Where } from '../core/types';
import { CAGE, D } from '../world/kinds';
import type { Placed } from '../world/layout';
import { above, fromEye, level, sound, surfaceAt, type Ctx } from './ctx';
import { POINT, type Limb } from './hand/limb';
import type { Side } from './hand/model';
import { DOOR, FREE, LYING, WALL, WRISTY, doorZ, grip, offLeaf, straightIn } from './reach';
import { clamp, smooth, wrap } from './rig';
import { EYE } from './walk';

/** How far a hand gets from the eye, and from where you stand when you bend down for it. */
const ARM = 1.25,
  STOOP = 1.02;
/** Whether something outside the cage is near enough to touch, `more` = with a step's lean on top. */
export function within(c: Ctx, at: Vector3, more = 0): boolean {
  return (
    at.distanceTo(c.stage.camera.position) < ARM + more ||
    (c.mode === 'walk' && at.y < 1.2 && Math.hypot(at.x - c.walker.pos.x, at.z - c.walker.pos.z) < STOOP + more)
  );
}
/** Back of the flat hand, the side that lies on the ground when the palm looks up. */
const KNUCKLES = new Vector3(-0.022, 0.012, -0.085);
const DOORWAY = { x: WALL, z: doorZ };
const NEXT_TREAT = 1.15,
  STROKE = 1.5,
  BACK_AGAIN = 0.6,
  /** Finger to fur of a hand that lies on it. */ ON_FUR = 0.016,
  /** How far along the back a pointer strays that rests, of the whole. */ RESTS = 0.035;
/** When a stroke that starts and ends softly has come this far. */
const eased = (x: number): number => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(x, 0, 1)) / 3);
/** Hand to where it was going: it has come to rest there; mouth to treat, speed (m, m/s) and seconds of a rat that has gone elsewhere. */
const NEARLY = 0.03,
  GONE = 0.2,
  STANDS = 0.12,
  AWAY = 1.2;
/** Teeth to treat: on it; reaching for it; how far a hand goes to meet them, and how far it draws back when it has let go. */
const TEETH = 0.008,
  REACHES = 0.075,
  GIVES = 0.045,
  BACK_OFF = 0.045,
  /** Seconds until it has its mouth open. */ OPENS = 0.16;
/** Thumb and forefinger open to the inner side of where a level hand points, by so much (rad). */
const OPENS_TO = 0.64;
/** In the cage, where the hand comes down from the door: so far beside where it points a face is clear of the forefinger, there it is in the middle of the gap, and so much is the hand rolled over, thumb up. */
const CLEARS = 1.15,
  GAP = 1.6,
  THUMB_UP = 0.4;
/** From the middle of a rat to the middle of a hand that lies beside it. */
const ROOM = 0.115;
/** Moves a place for the hand off somebody or something: toward the door when it is right in the middle. */
function clearOf(at: Vector3, o: { x: number; y: number; z: number }): void {
  const x = at.x - o.x,
    z = at.z - o.z,
    d = Math.hypot(x, z);
  if (d > ROOM || Math.abs(at.y - o.y) > 0.1) return;
  at.x = o.x + (d > 0.01 ? (x / d) * ROOM : ROOM);
  at.z = o.z + (d > 0.01 ? (z / d) * ROOM : 0);
}
/** How far behind the door the wrist of a hand on the bedding has to be. */
const RISES = 0.1;
/** Seconds a hand tries to get to where the treat is to be before the other one is asked. */
const OVER_TO = 0.5;
/** Height at which a treat is held over a place. */
const HANGS = 0.034;
/** Ways round a nose from the one that shows it best. */
const ROUND = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];
const NEAREST = grip(),
  AWAITED = grip();
/** Seconds a hand tries to reach a rat before it is said that it cannot. */
const SHORT = 0.9;
/** Between the pads of a stroking hand's first and third finger, along the back (m), and how far it is rolled over (rad) for both to be at one height. */
const SPAN = POINT.ring.x - POINT.index.x,
  ROLL = Math.atan2(POINT.index.y - POINT.ring.y, SPAN);
const UP = new Vector3(0, 1, 0),
  DOWN = new Vector3(0, -1, 0);
const p = new Vector3(),
  f = new Vector3(),
  v = new Vector3(),
  w = new Vector3(),
  head = new Vector3(),
  rump = new Vector3(),
  ahead = new Vector3();

/** Looking down, or up, more than this is steep, rad; at the cage one always looks down a good deal. */
const STEEP = 0.6,
  STEEP_THERE = 1.1;
/**
 * Lower corner of the view on the writing hand's side, at a comfortable distance, for things held ready. Zooming in leaves the hand where it is
 * as long as it can still be seen there, in a tall narrow picture it is held farther off, or it would fill half the width, and an open card
 * leaves it the corner of what is still free. With the wire close before one's nose it is held nearer, at the same place in the picture.
 */
export function corner(c: Ctx, right: number, down: number, out: Vector3, side = c.main.side): Vector3 {
  const cam = c.stage.camera,
    lean = c.mode === 'lean',
    aside = lean ? c.cover.right : 0,
    under = lean ? c.cover.bottom : 0,
    off = 1 + 0.35 * smooth(1, 0.5, cam.aspect),
    // Leaning in, an arm stretched toward the wire takes the least of the picture.
    room = lean ? (cam.position.x - WALL) / Math.max(0.3, Math.sin(cam.rotation.y)) - 0.1 : 0,
    far = lean ? clamp(room, 0.28, 0.62) : 0.38 * off,
    h = far * Math.tan((Math.max(cam.fov, 34) * Math.PI) / 360),
    // Half the height of the picture out there, as it is.
    r = far * Math.tan((cam.fov * Math.PI) / 360),
    x = Math.min(0.24, Math.min(h * right, r * Math.max(right, 0.8)) * cam.aspect * (1 - Math.abs(aside))),
    y = Math.min(0.2 * off, Math.min(h * down, r * Math.max(down, 0.8)) * (1 - under));
  // Below the middle of the picture as it is seen, also when looking up or down; steeply down no farther off, and lower in the picture is nearer to one;
  // and steeply up no farther either, or it would hang under the ceiling.
  const pitch = cam.rotation.x,
    from = lean ? STEEP_THERE : STEEP,
    steep = -Math.sign(pitch) * Math.max(0, Math.abs(pitch) - from),
    reach = steep ? (far * Math.cos(pitch)) / Math.cos(from) : far;
  fromEye(c, x * side - r * cam.aspect * aside, 0, reach - y * Math.sin(steep), out);
  out.setY(cam.position.y + reach * Math.tan(pitch) - y * Math.cos(steep) + r * under);
  const wire = WALL + 0.045 - cam.position.x;
  if (lean && wire < 0 && out.x < WALL + 0.045 && out.y < c.space.top + 0.06)
    out
      .sub(cam.position)
      .multiplyScalar(Math.max(0.6, wire / (out.x - cam.position.x)))
      .add(cam.position);
  if (lean) offLeaf(out, c.world.doorAt, cam.position, fromEye(c, 0.3 * side, 0, 0, ahead));
  return out;
}

/** The box or the tunnel round a point in the cage, or null in the open. */
export function homeOf({ space, world }: Ctx, at: Vector3): Placed | null {
  for (const o of space.placed)
    if ((o.kind === 'nestBox' || o.kind === 'tunnel') && Math.hypot(o.x - at.x, o.z - at.z) < 0.15 && at.y < o.y + 0.13)
      return world.cover(at, 'cage') > 0.8 ? o : null;
  return null;
}

export class Touching {
  /** Open hand laid down: where, or null. */
  private laid: Vector3 | null = null;
  private laidIn = false;
  /** The hand has come to rest there. */
  private settled = false;
  private offered = false;
  private empty = 0;
  /** Rat under the hand. */
  petting: RatId | null = null;
  private along = 0;
  private lift = 0;
  private still = 0;
  private beat = 0;
  private readonly contact = new Vector3();
  private touching = false;
  /** It has been touched since the hand set out for it. */
  private felt = false;
  private readonly off: () => void;
  /** What the pointer was last put on in the cage. */
  private readonly target = { on: false, x: 0, y: 0, rat: null as RatId | null, at: new Vector3(), stays: false, done: false, near: 0 };
  private outOf = false;

  constructor(
    private readonly c: Ctx,
    private readonly onHand: (id: RatId) => void,
    /** A rat one wants to touch is where the hand does not get; null: now it has been touched. */ private readonly beyond: (
      id: RatId | null,
    ) => void,
  ) {
    this.off = c.bus.on('reach', e => this.reached(e.id, e.what));
  }
  dispose(): void {
    this.off();
  }

  /** Something is held out to the rats in the cage, or on its way to where they are: the picture waits for whoever comes. */
  get offering(): boolean {
    return this.c.tool === 'treat' ? this.target.on : this.laidIn && this.laid !== null;
  }
  get lying(): boolean {
    return this.laid !== null;
  }
  lay(at: Vector3, inCage: boolean): void {
    this.c.wake();
    this.beside((this.laid ??= new Vector3()).copy(at));
    // Where no arm gets, it lies on the bedding on the way there: never in the air.
    if (inCage) this.closest(w.copy(this.laid), this.laid);
    this.laidIn = inCage;
    this.settled = false;
  }
  /** Beside whoever sits there, and beside a ball, not in the middle of them. */
  private beside(at: Vector3): void {
    const { minds, state } = this.c;
    for (const i of state.items) if (i.kind === 'ball') clearOf(at, i);
    for (const { body } of minds().runtimes.values()) clearOf(at, body.pos);
  }
  takeBack(): void {
    this.laid = null;
  }
  /** Let go of everything and draw the hand back. */
  stop(): void {
    this.laid = null;
    this.c.bend = 0;
    this.endStroke();
    this.withdraw();
    this.c.props.want(this.c.main.arm, null);
    this.c.main.rest();
  }

  /** The other hand takes over; what it was doing stays wanted. */
  changeHands(): void {
    this.withdraw();
    this.c.props.want(this.c.main.arm, null);
    this.c.main.rest();
  }

  // ─────────────────────────────── a rat answers
  private reached(id: RatId, what: 'treat' | 'hand'): void {
    // (A treat it takes itself: see `treat`.)
    if (what === 'hand' && this.laid && !this.c.busy) this.onHand(id);
  }
  /** The one whose teeth are nearest to the treat, of those that reach for it. */
  private taker(seed: Vector3): RatId | null {
    const { c } = this;
    let who: RatId | null = null,
      least = REACHES;
    for (const [id, rt] of c.minds().runtimes) {
      const view = rt.act.id === 'take' && c.views().get(id),
        d = view ? view.mouthPos(v).distanceTo(seed) : 9;
      if (d >= least) continue;
      least = d;
      who = id;
    }
    return who;
  }
  /** It has its teeth on it: the fingers let go. */
  private give(id: RatId): void {
    const { c } = this,
      s = c.state.economy.stock,
      m = c.main,
      seed = m.point(POINT.seed, p);
    s.treat = s.treat! - 1;
    c.views().get(id)!.given(c.props.of(m.arm, 'treat'));
    c.minds().stimulus({ kind: 'treat', ratId: id, pos: seed });
    c.bus.emit('sound', { id: 'treat', pos: [seed.x, seed.y, seed.z], gain: 0.5, pitch: 1.1 });
    c.bus.emit('changed', { what: 'economy' });
    c.props.show(m.arm, null);
    m.pose = 'relaxed';
    // Out from beside its face, the way the hand has come.
    m.goal.at.add(v.subVectors(m.at, seed).setLength(BACK_OFF));
    this.empty = NEXT_TREAT;
    this.eater = id;
  }
  /** Who had the last treat. */
  private eater: RatId | null = null;
  /** It sits there with the treat in its paws, where the next one would be held out: that is worth seeing, not one's own arm. */
  private get enjoying(): boolean {
    const rt = this.eater && this.c.minds().runtimes.get(this.eater);
    return !!rt && rt.act.holding === 'treat' && (this.target.rat === this.eater || rt.body.pos.distanceTo(this.target.at) < 0.16);
  }

  /** Still on one's way across the room: a hand reaches for nothing in the cage before one is there. */
  private far = false;
  private waits(to: Vector3): boolean {
    const m = this.c.main;
    return this.far && (!m.shown || m.at.distanceTo(to) > 0.6);
  }
  /** Everything the hand does while no task has it. */
  update(dt: number, far: boolean): void {
    const { c } = this;
    this.far = far;
    c.bend = 0;
    if (!this.target.on) this.cannot = null;
    if (c.tool !== 'treat') this.target.on = this.target.done = false;
    if (this.awaited) this.resume();
    if (this.petting) {
      this.stroke(dt);
      return;
    }
    if (c.tool === 'treat') this.treat(dt);
    else if (this.laid && c.tool === 'hand') this.palm();
    else {
      this.withdraw();
      if (c.tool === 'clicker' || c.tool === 'broom') this.carryTool();
      else if (!c.main.resting) {
        c.props.want(c.main.arm, null);
        c.main.rest();
      }
    }
  }

  /** Down to it: standing upright, bed and floor are out of an arm's reach. */
  private stoop(to: Vector3): void {
    const { c } = this;
    if (c.mode !== 'walk') return;
    c.watch.copy(to);
    c.bend = clamp(to.y + 0.58, 0.72, EYE);
  }
  private offer(at: Vector3, what: 'treat' | 'hand', open?: Vector3): void {
    this.offered = true;
    this.guest = this.nearest(at, 0.3);
    this.c.wake();
    this.c.minds().stimulus({ kind: 'offer', pos: at, what, open });
  }
  private withdraw(): void {
    if (!this.offered) return;
    this.offered = false;
    this.guest = null;
    this.c.minds().stimulus({ kind: 'offer', pos: this.c.main.at, what: null });
  }
  private guest: RatId | null = null;
  /** The rat the hand is with: stroked, shown to it by the pointer, or simply the one next to it. */
  get company(): RatId | null {
    return this.petting ?? (this.target.on ? this.target.rat : null) ?? this.guest;
  }
  private nearest(at: Vector3, most: number, zone: Where = 'cage'): RatId | null {
    let d = most,
      who: RatId | null = null;
    for (const [id, rt] of this.c.minds().runtimes) {
      const e = rt.body.pos.distanceTo(at) - (id === this.guest ? 0.08 : 0);
      if (rt.rat.where !== zone || e > d) continue;
      d = e;
      who = id;
    }
    return who;
  }
  /** Whether anyone is close enough to notice a hand here. */
  private apart(at: Vector3): number {
    let d = 9;
    for (const rt of this.c.minds().runtimes.values()) d = Math.min(d, rt.body.pos.distanceTo(at));
    return d;
  }

  // ─────────────────────────────── treat
  private treat(dt: number): void {
    const { c } = this,
      m = c.main,
      has = (c.state.economy.stock.treat ?? 0) >= 1;
    m.pose = 'pinch';
    m.haste = 7;
    if (!has && this.empty <= 0) {
      this.withdraw();
      if (!this.outOf) {
        this.outOf = true;
        c.ui().toast('No treats left. There are more in the shop on the laptop.');
      }
      m.rest();
      c.props.want(m.arm, null);
      return;
    }
    if (has) this.outOf = false;
    if (this.empty > 0) {
      // Fingers open, wait a breath, and dip out of the picture for the next one.
      if (this.empty > 0.1 || !this.enjoying) this.empty -= dt;
      this.withdraw();
      if (this.empty > NEXT_TREAT - 0.35) {
        m.pose = 'relaxed';
        return;
      }
      m.rest();
      m.top = this.inside(m.at) ? 0.8 : 1.5;
      return;
    }
    c.props.want(m.arm, 'treat');
    const go = this.where(p);
    if (go === 'near' || this.waits(p)) {
      this.ready(0.02);
      this.withdraw();
      return;
    }
    if (go === 'out') this.stoop(p);
    const d = this.apart(p),
      who = this.offered && m.gap < NEARLY + GIVES ? this.taker(m.point(POINT.seed, w)) : null;
    // (From farther off it comes faster, and slowly only for the last bit.)
    m.top = (d < 0.45 ? 0.34 : 0.75) + 2.5 * Math.max(0, p.distanceTo(m.at) - 0.45);
    if (who) {
      const mouth = c.views().get(who)!.mouthPos(v),
        { t } = c.minds().runtimes.get(who)!.act;
      if (t > OPENS && mouth.distanceTo(w) < TEETH) return this.give(who);
      // It stretches as far as it gets; what is missing then the hand does.
      if (t > 0.3) this.meet.addScaledVector(mouth.sub(w), 1 - Math.exp(-dt * 5)).clampLength(0, GIVES);
    } else this.meet.multiplyScalar(Math.exp(-dt * 4));
    p.add(this.meet);
    if (go === 'cage') {
      if (c.off.inside) return this.ready(0.02);
      const back = this.opens(p, dt);
      if (m.into(c.space, p, POINT.pinch, back, 0.24, null, FREE, this.aside)) this.fails = 0;
      else if ((this.fails += dt) > OVER_TO) {
        this.fails = 0;
        NEAREST.age = 99;
        this.cannot = c.space.reach(p, POINT.pinch, UP, 0.24, -m.side, NEAREST, null, FREE, true) ? m : null;
      }
    } else if (go === 'bars') {
      // From below and from its own side, all its fingertips against the wire and nothing of it through, so that whoever comes for it is seen over them.
      m.to(p, POINT.pinch, f.set(-0.51, 0.85, 0.15 * m.side), v.set(0.77, 0.37, 0.52 * m.side));
    } else {
      // Level, however steeply one looks down on it, and turned as far as an arm can so that the tips of thumb and forefinger face the rat: it is
      // not to reach through the knuckles or under the other fingers.
      f.subVectors(p, c.stage.camera.position);
      let way = Math.atan2(f.x, f.z);
      if (this.before.lengthSq()) way += clamp(wrap(Math.atan2(this.before.x, this.before.z) - OPENS_TO * m.side - way), -1, 1);
      m.to(p, POINT.pinch, f.set(Math.sin(way), 0, Math.cos(way)), UP);
    }
    if (d < 1.5 && m.gap < 0.5) this.offer(m.point(POINT.seed, w), 'treat', go === 'cage' ? this.opening(m) : undefined);
    else this.withdraw();
  }

  /** Which way from the treat the face is that it is held out to. */
  private readonly before = new Vector3();
  /** In the cage: how far the hand is turned aside from its arm, for the gap between thumb and forefinger to look at that face. */
  private aside = 0;
  private opens(at: Vector3, dt: number): Vector3 {
    const { before } = this,
      m = this.c.main;
    straightIn(at, m.goal.via.z, f);
    const way = Math.atan2(f.x, f.z),
      to = before.lengthSq() ? clamp(wrap(Math.atan2(before.x, before.z) - CLEARS * m.side - way), -WRISTY, WRISTY) : 0;
    this.aside += (to - this.aside) * (1 - Math.exp(-dt * 6));
    const y = way + this.aside,
      up = THUMB_UP * m.side;
    return f.set(-Math.cos(y) * up, 1, Math.sin(y) * up);
  }
  /** Where thumb and forefinger of a hand open to, level. */
  private opening(m: Limb): Vector3 {
    v.set(0, 0, -1).applyQuaternion(m.turn);
    const way = Math.atan2(v.x, v.z) + GAP * m.side;
    return v.set(Math.sin(way), 0, Math.cos(way));
  }
  /** How far the hand goes to meet the teeth. */
  private readonly meet = new Vector3();

  /** Where the treat should be: in the cage, against the bars, on the bed or floor, or just held ready. */
  private where(out: Vector3): 'cage' | 'bars' | 'out' | 'near' {
    const { c } = this,
      a = c.aim;
    if (c.mode === 'lean') {
      const { touch, pressed, away } = c.input,
        { x, y } = a.ndc,
        to = this.target;
      // Over a button the pointer shows the cage nothing: the hand waits below, out of the picture.
      if (away && !touch) {
        to.on = false;
        return 'near';
      }
      // The view may drift while the pointer rests: the hand then stays with the rat or the spot it was shown.
      const moved = (!touch || pressed) && Math.hypot(x - to.x, y - to.y) > 0.012;
      if (!to.on || moved) {
        to.on = false;
        // (Where one has just been left, the next is not held out over it.)
        if (moved) to.done = false;
        if (to.done || (touch && !pressed)) return 'near';
        this.show();
        if (!to.on) return 'near';
      }
      // Once it hangs there it hangs still: a treat that backed off before every step toward it would never be taken. Only for one that has gone
      // off, and stands somewhere else for a while, does the hand move on: one that turns round over there may be on its way here. (As long as
      // the hand does not get there it goes on trying.)
      if (to.rat && c.views().has(to.rat) && c.state.rats[to.rat]?.where === 'cage') {
        to.stays ||= c.main.inCage && c.main.point(POINT.pinch, w).distanceTo(to.at) < NEARLY + GIVES;
        if (c.views().get(to.rat)!.mouthPos(v).distanceTo(to.at) < GONE || c.minds().runtimes.get(to.rat)!.body.speed > STANDS) to.near = c.clock;
        else if (c.clock - to.near > AWAY) to.stays = false;
        if (!to.stays) this.beforeNose(to.rat, to.at);
      } else this.before.set(0, 0, 0);
      out.copy(to.at);
      if (c.state.housing.doorOpen) return 'cage';
      // Door shut: fingers stay outside, the seed goes between the bars.
      const eye = c.stage.camera.position,
        t = (WALL - eye.x) / Math.min(-0.01, out.x - eye.x);
      out.sub(eye).multiplyScalar(t).add(eye);
      out.x = WALL;
      out.y = clamp(out.y, CAGE.y + 0.05, c.space.top - 0.04);
      out.z = clamp(out.z, CAGE.z0 + 0.03, CAGE.z1 - 0.03);
      return 'bars';
    }
    this.target.on = false;
    this.before.set(0, 0, 0);
    // (One who is still on the way there does not bend down for what the eye happens to pass.)
    if ((c.mode !== 'walk' && c.mode !== 'sit') || c.rig.arrived < 0.95) return 'near';
    if (a.kind === 'rat' && a.rat && c.state.rats[a.rat]?.where !== 'cage' && within(c, a.point)) {
      this.beforeNose(a.rat, out);
      return 'out';
    }
    if (a.zone && a.zone !== 'cage' && within(c, a.spot) && this.apart(a.spot) < 1.2) {
      // Right beside a rat it is meant for that one, and there is no room for a hand behind its back.
      const who = this.nearest(a.spot, 0.16, a.zone);
      if (who) this.beforeNose(who, out);
      else out.copy(a.spot).y += HANGS;
      return 'out';
    }
    return 'near';
  }
  /** The treat is to be laid down here: under where it is held, or where the pointer shows. */
  leaves(out: Vector3): Vector3 {
    const { ndc, spot } = this.c.aim,
      to = this.target;
    if (to.on) out.copy(to.at).y -= HANGS;
    else out.copy(spot);
    to.on = false;
    to.done = true;
    to.x = ndc.x;
    to.y = ndc.y;
    return out;
  }
  /** The rat or the spot in the cage that the pointer is on, or that a finger has just tapped, is where the treat goes. */
  show(): void {
    const a = this.c.aim,
      to = this.target;
    if (a.zone !== 'cage') return;
    to.on = true;
    to.stays = to.done = false;
    to.x = a.ndc.x;
    to.y = a.ndc.y;
    to.rat = a.kind === 'rat' ? a.rat : null;
    to.at.copy(a.spot).y += HANGS;
    if (a.kind === 'item' && a.item && a.point.y > a.spot.y + 0.05) to.at.copy(a.point).y += 0.045;
  }
  /** A little in front of its nose, so that it has to want it. */
  private beforeNose(id: RatId, out: Vector3): void {
    const rt = this.c.minds().runtimes.get(id)!;
    this.c.views().get(id)!.mouthPos(out);
    const home = rt.rat.where === 'cage' ? this.home(out) : null;
    if (home?.kind === 'tunnel') {
      // Before the opening it looks out of, low and beside its face, so that one sees it come.
      const { x, z, yaw } = home,
        along = (out.x - x) * Math.sin(yaw) + (out.z - z) * Math.cos(yaw),
        end = Math.abs(along) > 0.02 ? Math.sign(along) : Math.sign(Math.sin(yaw)) || 1,
        far = end * (D.tunnel.len / 2 + 0.024);
      v.set(Math.cos(yaw), 0, -Math.sin(yaw));
      if (v.z * (DOORWAY.z - z) < 0) v.negate();
      this.before.copy(out);
      out.set(x + Math.sin(yaw) * far, home.y + 0.022, z + Math.cos(yaw) * far).addScaledVector(v, 0.026);
      this.before.sub(out).setY(0).normalize();
      return;
    }
    const mine = rt.body.mode === 'held' || rt.body.mode === 'ride';
    if (!mine) {
      // On the side of its head where the arm comes from, so that neither hand nor sleeve covers the rat that takes it, or reaches through it.
      const caged = rt.rat.where === 'cage',
        from = caged ? DOORWAY : this.c.stage.camera.position;
      v.set(from.x - out.x, 0, from.z - out.z);
      if (v.lengthSq() > 0.0064) v.normalize();
      else v.set(1, 0, 0);
      const { x, z } = v;
      v.addScaledVector(rt.body.fwd, 0.8).setY(0);
      // (One that looks away gets it beside its face, on the side of the hand.)
      if (v.lengthSq() < 0.5)
        v.set(z, 0, -x)
          .multiplyScalar(this.c.main.side)
          .addScaledVector(rt.body.fwd, caged ? 0 : 0.5);
      if (v.lengthSq() < 0.1) v.copy(rt.body.fwd).setY(0);
      const way = Math.atan2(v.x, v.z);
      w.copy(out).setY(Math.max(rt.body.pos.y + 0.03, out.y + 0.004));
      this.before.set(-Math.sin(way), 0, -Math.cos(way));
      if (!caged) return void out.copy(w).addScaledVector(this.before, -0.034);
      // Beside a bowl or a tunnel round to where fingers have room, as little as will do.
      let most = -1;
      for (const a of ROUND) {
        v.set(w.x + 0.034 * Math.sin(way + a), w.y, w.z + 0.034 * Math.cos(way + a));
        const room = Math.min(0.004, this.c.space.room(v));
        if (room <= most) continue;
        most = room;
        out.copy(v);
        this.before.subVectors(w, v).setY(0).normalize();
        if (room > 0.003) break;
      }
      return;
    }
    out.addScaledVector(rt.body.fwd, 0.012);
    out.y = Math.max(rt.body.pos.y + 0.03, out.y - 0.004);
  }

  // ─────────────────────────────── ready in the corner of the view
  private ready(low: number): void {
    const { c } = this,
      m = c.main;
    if (above(c)) return m.rest();
    m.top = 1.5;
    if (this.inside(m.at)) m.haste = 6;
    // (On a touch screen it waits lower: until a finger shows it where to go, it is only in the way. Meant for one rat it is wanted in the picture.)
    const cam = c.stage.camera;
    const more = c.input.touch && c.mode === 'lean' ? (c.tool === 'clicker' || c.selected ? 0.005 : 0.05) * (1 - c.cover.bottom) : 0;
    corner(c, 0.62, 0.56, p).y -= (low + more) * (c.mode === 'lean' ? Math.min(1, cam.fov / 34) : 1);
    level(c, -0.32 * m.side, 0.22, 1, f);
    m.to(p, POINT.pinch, f, v.set(0, 1, 0).addScaledVector(level(c, 1, 0, 0, w), 0.35 * m.side));
    m.carried = true;
  }
  private carryTool(): void {
    const { c } = this,
      m = c.main;
    if (c.tool === 'clicker') {
      m.pose = this.pressing ? 'clickerDown' : 'clicker';
      m.nimble = 38;
      c.props.want(m.arm, 'clicker');
      this.ready(0);
      return;
    }
    if (above(c)) return m.rest();
    m.pose = 'grip';
    c.props.want(m.arm, 'brush');
    m.top = 1.5;
    corner(c, 0.86, 0.98, p);
    level(c, -0.25 * m.side, -0.75, 0.55, f);
    m.to(p, POINT.palm, f, level(c, 0.75 * m.side, 0.35, 0.3, v));
    m.carried = true;
  }
  pressing = false;

  // ─────────────────────────────── open hand
  private palm(): void {
    const { c } = this,
      m = c.main,
      at = this.laid!;
    m.pose = 'offer';
    m.haste = 5;
    m.top = this.apart(at) < 0.5 ? 0.3 : 0.6;
    c.props.want(m.arm, null);
    if (this.laidIn ? !c.state.housing.doorOpen : !within(c, at, 0.2)) {
      this.laid = null;
      return;
    }
    // Comes in over the place, and over the backs of whoever sits before it, with the palm already turned up, then settles.
    p.copy(at);
    p.y += 0.004 + 0.1 * smooth(0.03, 0.16, Math.hypot(m.at.x - m.goal.at.x, m.at.z - m.goal.at.z));
    if (this.waits(at)) return m.rest();
    if (this.laidIn && c.off.inside) return this.ready(0.02);
    if (this.laidIn) m.into(c.space, p, KNUCKLES, DOWN, -0.02);
    else {
      this.stoop(at);
      f.subVectors(p, c.stage.camera.position).setY(0).normalize();
      f.y = -0.04;
      m.to(p, KNUCKLES, f, DOWN);
    }
    if (!this.settled && m.gap < 0.015) {
      this.settled = true;
      sound(c, 'rustle', at, 0.35, this.laidIn ? 'bedding' : surfaceAt(c, at, c.aim.zone ?? 'bed'));
    }
    if (m.gap < 0.12 && this.apart(at) < 1.6) {
      m.point(POINT.palm, w);
      w.y += 0.006;
      this.offer(w, 'hand');
    } else if (this.offered && m.gap > 0.3) this.withdraw();
  }

  // ─────────────────────────────── stroking
  /** Whether a rat can be touched from here. */
  canPet(id: RatId): string | null {
    const { c } = this,
      r = c.state.rats[id],
      view = c.views().get(id);
    if (!r || !view) return 'gone';
    view.backPos(p);
    if (r.where === 'cage') {
      if (c.mode !== 'lean') return 'far';
      if (!c.state.housing.doorOpen) return 'shut';
      return this.home(p) ? 'home' : null;
    }
    return within(c, p, 0.12) || r.where === 'hand' || r.where === 'shoulder' ? null : 'far';
  }
  home(at: Vector3): Placed | null {
    return homeOf(this.c, at);
  }
  beginStroke(id: RatId, resumed = false): void {
    this.c.wake();
    this.awaited = null;
    this.resumed = resumed;
    this.withdraw();
    this.laid = null;
    // Nobody is reached for in a tunnel or a nest.
    if (this.canPet(id) === 'home') return this.miss(id);
    this.petting = id;
    this.along = 0.08;
    this.lift = 1;
    this.still = 0;
    this.beat = -1;
    this.touching = this.felt = false;
    this.short = this.level = 0;
  }
  endStroke(): void {
    if (!this.petting) return;
    this.c.views().get(this.petting)?.touch(null, 0, null);
    this.petting = null;
    this.touching = false;
    this.c.main.top = 0.7;
  }

  private stroke(dt: number): void {
    const { c } = this,
      id = this.petting!,
      m = c.main,
      rt = c.minds().runtimes.get(id),
      view = c.views().get(id);
    if (!rt || !view || this.canPet(id)) {
      this.endStroke();
      return;
    }
    // The line of the back, from between the ears to the root of the tail.
    view.ridge(0, head);
    view.ridge(1, rump);
    if (this.waits(head)) return m.rest();
    const len = Math.max(0.03, head.distanceTo(rump));
    w.subVectors(rump, head).multiplyScalar(1 / len);
    // Pointer along that line: nearest approach of the two lines. Left alone, the hand goes on by itself, slowly, in the direction of the fur.
    const o = c.aim.ray.ray.origin,
      d = c.aim.ray.ray.direction,
      b = w.dot(d),
      g = v.subVectors(o, head),
      den = 1 - b * b;
    let want = den > 0.02 ? clamp((g.dot(w) - b * g.dot(d)) / den / len, -0.05, 1.12) : this.along;
    this.still += dt;
    if (Math.abs(want - this.pointed) > RESTS) {
      this.pointed = want;
      this.still = 0;
    }
    const alone = this.still > 0.3;
    if (alone) {
      // On from where it is.
      this.beat = this.beat < 0 ? STROKE * eased((this.along - 0.05) / 0.98) : this.beat + dt;
      const t = this.beat % (STROKE + BACK_AGAIN);
      if (t < STROKE) {
        want = 0.05 + 0.98 * smooth(0, 1, t / STROKE);
        this.lift += (0 - this.lift) * (1 - Math.exp(-dt * 10));
      } else {
        want = 1.03 - 0.98 * smooth(0, 1, (t - STROKE) / BACK_AGAIN);
        this.lift += (1 - this.lift) * (1 - Math.exp(-dt * 12));
      }
    } else {
      this.beat = -1;
      this.lift += ((want < this.along - 0.05 ? 0.35 : 0) - this.lift) * (1 - Math.exp(-dt * 9));
    }
    this.along += (want - this.along) * (1 - Math.exp(-dt * (alone ? 16 : 9)));
    view.ridge(this.along, p);
    // It comes down on it from above, not through ears and flank.
    p.y += 0.03 * this.lift + 0.05 * smooth(0.05, 0.16, Math.hypot(m.at.x - m.goal.at.x, m.at.z - m.goal.at.z));
    m.pose = 'stroke';
    m.haste = 15;
    c.props.want(m.arm, null);
    // Slowly down on one that has not felt it yet; from stroke to stroke as fast as that goes.
    const close = m.gap < 0.05;
    m.top = this.touching ? 1.2 : close ? (this.felt ? 0.8 : 0.25) : 0.55;
    const back = this.across(view, w, len, dt);
    if (rt.rat.where === 'cage') {
      // (To one right beside the door it gets only when it is held level: rolled over it would go through the frame.)
      if (!m.into(c.space, p, POINT.rests, back, 0.06, null, LYING)) this.level = Math.min(1, this.level + 4 * dt);
    } else {
      if (rt.rat.where !== 'hand' && rt.rat.where !== 'shoulder') this.stoop(p);
      f.subVectors(p, c.stage.camera.position);
      f.y *= 0.3;
      f.normalize();
      m.to(p, POINT.rests, f, back);
    }
    // Where it really is along the back by now, and whether it lies on the fur there.
    const was = this.over,
      over = (this.over = clamp(m.point(POINT.rests, v).sub(head).dot(w) / len, -0.05, 1.12)),
      touch = m.point(POINT.rests, v).distanceTo(view.ridge(over, this.contact)) < ON_FUR && this.lift < 0.3;
    // The wire or something else is in the way.
    if (touch || rt.rat.where !== 'cage') this.short = 0;
    else if (m.goal.share < 1 || (m.gap < 0.02 && this.lift < 0.3)) this.short += rt.body.speed < STANDS ? dt : 0.3 * dt; // (one that walks may be on its way here)
    if (this.short > SHORT) return this.miss(id);
    if (touch && !this.felt) {
      this.felt = true;
      this.beyond(null);
    }
    this.touching = touch;
    if (!touch) {
      view.touch(null, 0, null);
      return;
    }
    // Speed of the hand over the fur, whatever the rat itself does.
    const speed = Math.min(1.5, (Math.abs(over - was) * len) / Math.max(dt, 1e-3)),
      forward = over >= was;
    view.touch(this.contact, 0.03 * rt.morph.scale, f.copy(w).multiplyScalar(forward ? 1 : -1));
    c.minds().stimulus({ kind: 'stroke', ratId: id, speed, where: over < 0.22 ? 'head' : over > 1.06 ? 'tail' : 'back' });
  }
  /** Where the back of the stroking hand looks: it is rolled over as far as it takes for the first and the third finger to rest on the fur beside the middle one. */
  private across(view: RatView, line: Vector3, len: number, dt: number): Vector3 {
    const m = this.c.main;
    ahead.set(0, 0, -1).applyQuaternion(m.goal.turn);
    ahead.set(-ahead.z, 0, ahead.x).normalize().multiplyScalar(m.side);
    // Along the back these are so far apart.
    const k = ahead.dot(line) / len,
      first = view.ridge(this.along + (POINT.index.x - POINT.rests.x) * k, v).y,
      third = view.ridge(this.along + (POINT.ring.x - POINT.rests.x) * k, v).y;
    this.roll += (clamp(ROLL - Math.atan2(first - third, SPAN), 0, 0.8) * (1 - this.level) - this.roll) * (1 - Math.exp(-dt * 8));
    return ahead.multiplyScalar(-Math.sin(this.roll)).addScaledVector(UP, Math.cos(this.roll));
  }
  private roll = ROLL;
  /** How much of that has to be given up for it to get there at all, 0..1. */
  private level = 0;
  /** Where the pointer last came to rest along the back, and the hand itself is. */
  private pointed = 0;
  private over = 0;
  /** Seconds the hand has been as near as it gets without a touch. */
  private short = 0;
  /** One it cannot get at: says so, and waits with an open hand as near as it gets, for the rat may come to it. */
  private miss(id: RatId): void {
    // (Said once: when it walks off again before it was touched, one knows.)
    if (!this.resumed) this.beyond(id);
    this.endStroke();
    this.awaited = id;
    this.lay(this.closest(this.c.minds().runtimes.get(id)!.body.pos, p), true);
  }
  /** The one that could not be reached, for as long as one keeps pressing: when it comes to where the hand gets, it is stroked after all. */
  private awaited: RatId | null = null;
  private resumed = false;
  private resume(): void {
    const { c } = this,
      id = this.awaited!,
      view = c.views().get(id);
    if (!view || !c.input.pressed || c.tool !== 'hand') this.awaited = null;
    else if (!this.canPet(id) && c.space.reach(view.backPos(v), POINT.rests, UP, 0.06, c.main.side, AWAITED, null, LYING)) {
      this.beginStroke(id, true);
    }
  }
  /** Whether this hand can lie there as well, or hold the treat there. */
  may(l: Limb): boolean {
    if (this.c.tool === 'treat') return l !== this.cannot;
    return !this.laid || !this.laidIn || (l.side > 0 ? this.fits[0] : this.fits[1]);
  }
  /** How long the hand has been stopping short of where the treat is to be, and the one that does not get there while the other does. */
  private fails = 0;
  private cannot: Limb | null = null;
  private readonly fits = [true, true];
  /** There, or as near as an open hand can lie on the bedding: which of the two that can be is in `fits`. */
  private closest(to: Vector3, out: Vector3): Vector3 {
    const { space } = this.c,
      { fits } = this,
      from = v.set(WALL - 0.23, space.floor, doorZ);
    for (let k = 1; k >= 0; k -= 0.125) {
      out.lerpVectors(from, to, k);
      if (k < 1) out.y = space.floor;
      fits[0] = this.lies(out, 1);
      fits[1] = this.lies(out, -1);
      if (fits[0] || fits[1]) return out;
    }
    fits.fill(true);
    return out.copy(from);
  }
  /** An open hand gets there, and lies far enough in for its sleeve to rise over the sill of the door. */
  private lies(at: Vector3, side: Side): boolean {
    NEAREST.age = 99;
    return this.c.space.reach(at, KNUCKLES, DOWN, -0.02, side, NEAREST) && NEAREST.at.x < WALL - RISES;
  }
  private inside(at: Vector3): boolean {
    return at.x < WALL + 0.19 && at.z > DOOR.z0 - 0.4 && at.z < DOOR.z1 + 0.4 && at.y < this.c.space.top && at.y > CAGE.y;
  }
}
