/** The quiet work of one hand: holding out a treat, lying open on the bedding, and stroking along the fur. */
import { Raycaster, Vector3 } from 'three';
import type { RatId, RatView } from '../core/types';
import { CAGE, D } from '../world/kinds';
import type { Placed } from '../world/layout';
import { above, fromEye, level, sound, surfaceAt, type Ctx } from './ctx';
import { POINT } from './hand/limb';
import { DOOR, LYING, WALL, doorZ, grip } from './reach';
import { clamp, smooth } from './rig';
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
  BACK_AGAIN = 0.6;
/** Hand to where it was going: it has come to rest there; mouth to treat, and speed, of a rat that has gone elsewhere, metres. */
const NEARLY = 0.03,
  GONE = 0.2,
  STANDS = 0.12;
/** Ways round a nose from the one that shows it best. */
const ROUND = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];
const NEAREST = grip(),
  AWAITED = grip();
/** Seconds a hand tries to reach a rat before it is said that it cannot. */
const SHORT = 0.9;
const UP = new Vector3(0, 1, 0),
  DOWN = new Vector3(0, -1, 0);
const DOWNWARD = new Raycaster(new Vector3(), DOWN, 0, 0.16);
const p = new Vector3(),
  f = new Vector3(),
  v = new Vector3(),
  w = new Vector3(),
  head = new Vector3(),
  rump = new Vector3();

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
  fromEye(c, x * side - r * cam.aspect * aside, 0, far, out);
  // Below the middle of the picture as it is seen, also when looking down.
  out.setY(cam.position.y + far * Math.tan(cam.rotation.x) - y + r * under);
  const wire = WALL + 0.045 - cam.position.x;
  if (lean && wire < 0 && out.x < WALL + 0.045 && out.y < c.space.top + 0.06)
    out
      .sub(cam.position)
      .multiplyScalar(Math.max(0.6, wire / (out.x - cam.position.x)))
      .add(cam.position);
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
  private readonly was = new Vector3();
  private touching = false;
  private readonly off: () => void;
  /** What the pointer was last put on in the cage. */
  private readonly target = { on: false, x: 0, y: 0, rat: null as RatId | null, at: new Vector3(), stays: false };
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
    (this.laid ??= new Vector3()).copy(at);
    this.laidIn = inCage;
    this.settled = false;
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
    this.c.props.show(this.c.main.arm, null);
    this.c.main.rest();
  }

  /** The other hand takes over; what it was doing stays wanted. */
  changeHands(): void {
    this.withdraw();
    this.c.props.show(this.c.main.arm, null);
    this.c.main.rest();
  }

  // ─────────────────────────────── a rat answers
  private reached(id: RatId, what: 'treat' | 'hand'): void {
    const { c } = this;
    if (what === 'hand') {
      if (this.laid && !c.busy) this.onHand(id);
      return;
    }
    if (c.tool !== 'treat' || c.busy || this.empty > 0 || !this.offered) return;
    const s = c.state.economy.stock;
    if (!(s.treat! >= 1)) return;
    s.treat = s.treat! - 1;
    c.minds().stimulus({ kind: 'treat', ratId: id, pos: c.main.point(POINT.pinch, p) });
    c.bus.emit('sound', { id: 'treat', pos: [p.x, p.y, p.z], gain: 0.5, pitch: 1.1 });
    c.bus.emit('changed', { what: 'economy' });
    c.props.show(c.main.arm, null);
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

  /** Everything the hand does while no task has it. */
  update(dt: number): void {
    const { c } = this;
    c.bend = 0;
    if (c.tool !== 'treat') this.target.on = false;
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
        c.props.show(c.main.arm, null);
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
  private offer(at: Vector3, what: 'treat' | 'hand'): void {
    this.offered = true;
    this.guest = this.nearest(at, 0.3);
    this.c.wake();
    this.c.minds().stimulus({ kind: 'offer', pos: at, what });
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
  private nearest(at: Vector3, most: number): RatId | null {
    let d = most,
      who: RatId | null = null;
    for (const [id, rt] of this.c.minds().runtimes) {
      const e = rt.body.pos.distanceTo(at) - (id === this.guest ? 0.08 : 0);
      if (rt.rat.where !== 'cage' || e > d) continue;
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
      c.props.show(m.arm, null);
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
      fromEye(c, 0.16 * m.side, -0.34, 0.2, p);
      level(c, -0.2 * m.side, -0.2, 1, f);
      m.to(p, POINT.pinch, f, UP);
      m.top = this.inside(m.at) ? 0.8 : 1.5;
      if (this.empty <= 0) c.props.show(m.arm, 'treat');
      return;
    }
    c.props.show(m.arm, 'treat');
    const go = this.where(p);
    if (go === 'near') {
      this.ready(0.02);
      this.withdraw();
      return;
    }
    if (go === 'out') this.stoop(p);
    const d = this.apart(p);
    m.top = d < 0.45 ? 0.34 : 0.75;
    if (go === 'cage') {
      if (c.off.inside) return this.ready(0.02);
      m.into(c.space, p, POINT.pinch, UP, 0.24);
    } else if (go === 'bars') {
      // From below and edge on, so that whoever comes for it is seen over the fingertips and not hidden by the back of the hand.
      level(c, -0.3 * m.side, 0.82, 0.5, f);
      m.to(p, POINT.pinch, f, level(c, 0.94 * m.side, 0.3, 0.1, v));
    } else {
      f.subVectors(p, c.stage.camera.position);
      f.y *= 0.55;
      f.normalize();
      m.to(p, POINT.pinch, f, UP);
    }
    if (d < 1.5 && m.gap < 0.5) this.offer(m.point(POINT.pinch, w), 'treat');
    else this.withdraw();
  }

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
      if (!to.on || ((!touch || pressed) && Math.hypot(x - to.x, y - to.y) > 0.012)) {
        to.on = false;
        if (touch && !pressed) return 'near';
        this.show();
        if (!to.on) return 'near';
      }
      // Once it hangs there it hangs still: a treat that backed off before every step toward it would never be taken. Only for one that has gone
      // off, and stands somewhere else by now, does the hand move on.
      if (to.rat && c.views().has(to.rat) && c.state.rats[to.rat]?.where === 'cage') {
        to.stays ||= c.main.inCage && c.main.gap < NEARLY;
        if (to.stays && c.views().get(to.rat)!.mouthPos(v).distanceTo(to.at) > GONE && c.minds().runtimes.get(to.rat)!.body.speed < STANDS)
          to.stays = false;
        if (!to.stays) this.beforeNose(to.rat, to.at);
      }
      out.copy(to.at);
      if (c.state.housing.doorOpen) return 'cage';
      // Door shut: fingers stay outside, the seed goes between the bars.
      const eye = c.stage.camera.position,
        t = (WALL + 0.004 - eye.x) / Math.min(-0.01, out.x - eye.x);
      out.sub(eye).multiplyScalar(t).add(eye);
      out.x = WALL + 0.004;
      out.y = clamp(out.y, CAGE.y + 0.05, c.space.top - 0.04);
      out.z = clamp(out.z, CAGE.z0 + 0.03, CAGE.z1 - 0.03);
      return 'bars';
    }
    this.target.on = false;
    // (One who is still on the way there does not bend down for what the eye happens to pass.)
    if ((c.mode !== 'walk' && c.mode !== 'sit') || c.rig.arrived < 0.95) return 'near';
    if (a.kind === 'rat' && a.rat && c.state.rats[a.rat]?.where !== 'cage' && within(c, a.point)) {
      this.beforeNose(a.rat, out);
      return 'out';
    }
    if (a.zone && a.zone !== 'cage' && within(c, a.spot) && this.apart(a.spot) < 1.2) {
      out.copy(a.spot);
      out.y += 0.034;
      return 'out';
    }
    return 'near';
  }
  /** The rat or the spot in the cage that the pointer is on, or that a finger has just tapped, is where the treat goes. */
  show(): void {
    const a = this.c.aim,
      to = this.target;
    if (a.zone !== 'cage') return;
    to.on = true;
    to.stays = false;
    to.x = a.ndc.x;
    to.y = a.ndc.y;
    to.rat = a.kind === 'rat' ? a.rat : null;
    to.at.copy(a.spot).y += 0.034;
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
      out.set(x + Math.sin(yaw) * far, home.y + 0.022, z + Math.cos(yaw) * far).addScaledVector(v, 0.026);
      return;
    }
    const mine = rt.body.mode === 'held' || rt.body.mode === 'ride';
    if (rt.rat.where === 'cage') {
      // On the side of its head where the arm comes from, so that neither hand nor sleeve covers the rat that takes it.
      v.set(DOORWAY.x - out.x, 0, DOORWAY.z - out.z);
      if (v.lengthSq() > 0.0064) v.normalize();
      else v.set(1, 0, 0);
      v.addScaledVector(rt.body.fwd, 0.8).setY(0);
      if (v.lengthSq() < 0.1) v.copy(rt.body.fwd).setY(0);
      const way = Math.atan2(v.x, v.z);
      w.copy(out).setY(Math.max(rt.body.pos.y + 0.03, out.y + 0.004));
      // Beside a bowl or a tunnel round to where fingers have room, as little as will do.
      let most = -1;
      for (const a of ROUND) {
        v.set(w.x + 0.034 * Math.sin(way + a), w.y, w.z + 0.034 * Math.cos(way + a));
        const room = Math.min(0.004, this.c.space.room(v));
        if (room <= most) continue;
        most = room;
        out.copy(v);
        if (room > 0.003) break;
      }
      return;
    }
    out.addScaledVector(rt.body.fwd, mine ? 0.012 : 0.03);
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
  }
  private carryTool(): void {
    const { c } = this,
      m = c.main;
    if (c.tool === 'clicker') {
      m.pose = this.pressing ? 'clickerDown' : 'clicker';
      m.nimble = 38;
      c.props.show(m.arm, 'clicker');
      this.ready(0);
      return;
    }
    if (above(c)) return m.rest();
    m.pose = 'grip';
    c.props.show(m.arm, 'brush');
    m.top = 1.5;
    corner(c, 0.86, 0.98, p);
    level(c, -0.25 * m.side, -0.75, 0.55, f);
    m.to(p, POINT.palm, f, level(c, 0.75 * m.side, 0.35, 0.3, v));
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
    c.props.show(m.arm, null);
    if (this.laidIn ? !c.state.housing.doorOpen : !within(c, at, 0.2)) {
      this.laid = null;
      return;
    }
    // Comes in over the place with the palm already turned up, then settles.
    p.copy(at);
    p.y += 0.004 + 0.05 * smooth(0.05, 0.2, Math.hypot(m.at.x - m.goal.at.x, m.at.z - m.goal.at.z));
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
    this.beat = 0;
    this.touching = false;
    this.skin = this.short = 0;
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
    const s = rt.morph.scale,
      F = rt.body.fwd;
    view.backPos(rump);
    view.headPos(head);
    head.y += 0.004 * s;
    head.addScaledVector(F, -0.02 * s);
    rump.addScaledVector(F, -0.045 * s);
    const len = Math.max(0.03, head.distanceTo(rump));
    w.subVectors(rump, head).multiplyScalar(1 / len);
    // Pointer along that line: nearest approach of the two lines. Left alone, the hand goes on by itself, slowly, in the direction of the fur.
    const o = c.aim.ray.ray.origin,
      d = c.aim.ray.ray.direction,
      b = w.dot(d),
      g = v.subVectors(o, head),
      den = 1 - b * b;
    let want = den > 0.02 ? clamp((g.dot(w) - b * g.dot(d)) / den / len, -0.05, 1.12) : this.along;
    const steady = Math.abs(want - this.pointed) < 0.02;
    this.pointed = want;
    this.still = steady ? this.still + dt : 0;
    const was = this.along;
    if (this.still > 0.3) {
      this.beat += dt;
      const t = this.beat % (STROKE + BACK_AGAIN),
        k = t / STROKE;
      if (k < 1) {
        want = 0.05 + 0.98 * (k * k * (3 - 2 * k));
        this.lift += (0 - this.lift) * (1 - Math.exp(-dt * 10));
      } else {
        want = 1.03 - 0.98 * smooth(0, 1, (t - STROKE) / BACK_AGAIN);
        this.lift += (1 - this.lift) * (1 - Math.exp(-dt * 12));
      }
    } else {
      this.beat = 0;
      this.lift += ((want < this.along - 0.05 ? 0.35 : 0) - this.lift) * (1 - Math.exp(-dt * 9));
    }
    this.along += (want - this.along) * (1 - Math.exp(-dt * (this.still > 0.3 ? 16 : 9)));
    p.lerpVectors(head, rump, this.along);
    this.skin += (this.fur(view, p) - this.skin) * (1 - Math.exp(-dt * 22));
    p.y += this.skin;
    this.contact.copy(p);
    p.y += 0.03 * this.lift;
    m.pose = 'stroke';
    m.haste = 15;
    c.props.show(m.arm, null);
    const close = m.gap < 0.05;
    m.top = this.touching ? 1.2 : close ? 0.25 : 0.55;
    if (rt.rat.where === 'cage') m.into(c.space, p, POINT.pads, UP, 0.06, null, LYING);
    else {
      if (rt.rat.where !== 'hand' && rt.rat.where !== 'shoulder') this.stoop(p);
      f.subVectors(p, c.stage.camera.position);
      f.y *= 0.3;
      f.normalize();
      m.to(p, POINT.pads, f, UP);
    }
    m.point(POINT.pads, v);
    const touch = v.distanceTo(p) < 0.022 && this.lift < 0.3;
    // The wire or something else is in the way.
    if (touch || rt.rat.where !== 'cage') this.short = 0;
    else if (m.goal.share < 1 || (m.gap < 0.02 && this.lift < 0.3)) this.short += rt.body.speed < STANDS ? dt : 0.3 * dt; // (one that walks may be on its way here)
    if (this.short > SHORT) return this.miss(id);
    if (touch && !this.touching) {
      this.was.copy(this.contact).sub(rt.body.pos);
      this.beyond(null);
    }
    this.touching = touch;
    if (!touch) {
      view.touch(null, 0, null);
      return;
    }
    // Speed of the hand over the fur, whatever the rat itself does.
    const speed = Math.min(1.5, v.copy(this.contact).sub(rt.body.pos).sub(this.was).length() / Math.max(dt, 1e-3));
    this.was.copy(this.contact).sub(rt.body.pos);
    const forward = this.along >= was;
    view.touch(this.contact, 0.03 * s, f.copy(w).multiplyScalar(forward ? 1 : -1));
    c.minds().stimulus({ kind: 'stroke', ratId: id, speed, where: this.along < 0.22 ? 'head' : this.along > 1.06 ? 'tail' : 'back' });
  }
  private pointed = 0;
  private skin = 0;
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
    else if (!this.canPet(id) && c.space.reach(view.backPos(v), POINT.pads, UP, 0.06, c.main.side, AWAITED, null, LYING)) {
      this.beginStroke(id, true);
    }
  }
  /** The place on the bedding nearest to a rat where an open hand can lie. */
  private closest(to: Vector3, out: Vector3): Vector3 {
    const { c } = this,
      from = v.set(WALL - 0.15, c.space.floor, doorZ),
      m = c.main;
    for (let k = 1; k > 0; k -= 0.125) {
      out.lerpVectors(from, to, k).setY(c.space.floor);
      NEAREST.age = 99;
      if (c.space.reach(out, KNUCKLES, DOWN, -0.02, m.side, NEAREST)) return out;
    }
    return out.copy(from);
  }
  /**
   * How far the fur lies above or below the straight line of the back at this point.
   * It is looked up from above, so the fingers rest on a rat that sits, stretches or curls up as well.
   */
  private fur(view: RatView, at: Vector3): number {
    const r = DOWNWARD.ray;
    r.origin.copy(at);
    r.origin.y += 0.08;
    const d = view.raycast(DOWNWARD);
    return d === null ? 0 : clamp(0.08 - d - 0.0035, -0.045, 0.035);
  }
  private inside(at: Vector3): boolean {
    return at.x < WALL + 0.19 && at.z > DOOR.z0 - 0.4 && at.z < DOOR.z1 + 0.4 && at.y < this.c.space.top && at.y > CAGE.y;
  }
}
