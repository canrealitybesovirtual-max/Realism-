/**
 * Leaning in: a camera on a loose arm in front of the wire. It says how wide the picture should be at the rat and how near the wire the lens may
 * come; the angle of view follows from both, so moving in or out never changes how big the rat is. Up close the lens sits between two bars.
 */
import { Vector3 } from 'three';
import type { Housing } from '../core/types';
import { CAGE, D, cageFloor, cageTop } from '../world/kinds';
import { Ease } from './ease';
import { doorZ, elbowAt, inSleeve, shoulderAt } from './reach';
import { clamp, facing, fovFor, smooth, wrap, type View } from './rig';
import { PARTS, type Sight } from './sight';
import type { Shot } from './watching';

const WALL = CAGE.x1,
  RAD = Math.PI / 180;
/** Picture width at the rat, metres, with the whole cage in view, and how fast it shrinks as one zooms. */
const WHOLE = 1.4,
  TIGHTER = 2;
/** Lens to wire with the whole cage in view, and the room two hands need. */
const BACK = 0.75,
  HANDS = 0.55,
  /** Least width of a picture that a hand held ready takes part in. */
  READY = 0.36;
/** How near one stays to a hand that takes a rat out of the cage. */
const WITHIN = 0.3;
/** Looking down a little, as one does with one's nose at the wire; more so on tall screens, where bedding fills the height better than wall. */
const PITCH = 0.36,
  TALL = 0.45;
/** How much closer the view comes to a rat one has chosen. */
const CHOSEN = 0.2;
/** Nobody in sight: width of the picture of the whole cage, and from how far aside it is taken. */
const CALM = 1.02,
  THREE_QUARTER = 0.36;
/** Width of the picture while a treat or an open hand is held out: the hand, and room for the one that comes. */
const OFFER = 0.58,
  /** With the door shut the hand stays outside and they come up to the wire from anywhere in the cage: a wider picture. */
  THROUGH = 0.62,
  /** Round a hand and the chosen rat when they are far apart. */
  BOTH = 0.26,
  /** Round the place where hands are at work, and seconds the eyes take to get there. */
  WORK = 0.46,
  TO_WORK = 0.8;
/** The hand has its place beside the middle of the picture, on the side it comes from, this share of the width away: the middle is for the rat. */
const BY_THE_EDGE = 0.16,
  /** Hand to door across the picture, metres, from which on that is all the way. */
  ACROSS = 0.1;
/** As long as the hand stays within this of where it was, metres, so does the view of it, unless it has become a bad one. */
const ELSEWHERE = 0.12,
  SPOILT = 1.5;
/** Looking steeply down or along the wire, the arm stays this short: over the roof of the cage rather than up at the ceiling. */
const ARM = 1.2;
/** Into an open nest box one looks from about here above, else from where nothing hangs in between; and from its front, or from one of its sides. */
const INTO = [1.05, 0.9, 1.2, 0.75, 0.6] as const,
  ROUND = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, Math.PI / 2, -Math.PI / 2] as const,
  /** Lens to the bars of the roof: near enough for them to vanish, and out of reach of whoever hangs from them. */
  OVER = 0.16,
  /** Half the inside of the box, and how much of its walls belongs in the picture. */
  NEST_X = D.nest.x / 2,
  NEST_Z = D.nest.z / 2,
  RIM = 0.03;
/** Middle of the rats that lie in it, above its floor. */
export const NEAR_BED = 0.025;
/** No rat's nose ever touches the lens. */
const NOSE = 0.15;
/** Seconds the eye takes to follow the place worked out for it. */
const GLIDE = 0.3;
/** Ways round something that stands in the way: turns to the side, and up or down. */
const TURNS = [0, 0.22, -0.22, 0.45, -0.45, 0.7, -0.7, 0.95, -0.95] as const,
  TILTS = [0, 0.18, -0.18, 0.36, -0.4, -0.58] as const,
  /** Past one's own arm one sees best from high up. */
  OVER_THE_ARM = [0, 0.18, -0.18, 0.36, 0.52, 0.7] as const;
/** Farthest one looks along the wire, and how steeply. */
const ASIDE = 1.1,
  STEEP = 1.15;
/** Where in the picture one looks for things in front, in shares of its half width and half height, and how much each spot matters. */
const SPOTS: readonly (readonly [number, number, number])[] = [
  [-0.75, 0.1, 0.6],
  [-0.4, 0, 1],
  [0.4, 0, 1],
  [0.75, 0.1, 0.6],
  [0, 0.45, 0.8],
  [0, -0.4, 1.2],
  [-0.45, -0.45, 0.9],
  [0.45, -0.45, 0.9],
  [-0.5, 0.5, 0.5],
  [0.5, 0.5, 0.5],
];
const SPOTS_ALL = SPOTS.reduce((n, s) => n + s[2], 0);
/** Half the thickness of a sleeve, where the shoulder is beside and below the eye, and how much of a picture full of sleeve is wrong. */
const SLEEVE = 0.05,
  BESIDE = 0.54,
  BELOW = 0.46,
  CLEARLY = 0.3,
  VEIL = 8;

export interface Forearm {
  /** Where they are, or will be when they are there: the palm, what the fingers hold, the wrist, and where the arm passes the door. */
  hand: Vector3;
  tip: Vector3;
  wrist: Vector3;
  door: Vector3;
  side: number;
  there: boolean;
}
/** What else has a say in the picture. */
export interface Needs {
  /** Hands are at work in the cage. */ hands: boolean;
  /** The whole cage matters, not one rat. */ whole: boolean;
  /** Less motion was asked for. */ still: boolean;
  /** Something is held out and waited with: the picture stays where it is. */ hold: boolean;
  /** A forearm in the cage, from the hand to the door, or null; `side`: whose, 1 the right one; `there`: it is through the door. */
  arm: Forearm | null;
  /** Which hand is at work, 1 right, -1 left, 0 when either would do. */ side: number;
  /** What is held out before the bars of a shut cage, and by which hand (1 right, -1 left). */ held: Vector3 | null;
  by: number;
  /** The hand that takes a rat out of the cage or sets it down there, while it is in there. */ takes?: Vector3 | null;
  /** Looking into a nest box whose lid is up. */ nest: Nest | null;
  /** Where hands are at work on something, if they are: one looks at what one does. */ work?: Vector3 | null;
}
/** An open nest box: the middle of its floor, and the direction (yaw, as a view from there) in which its front looks. */
export interface Nest {
  at: Vector3;
  yaw: number;
}

export class Lean {
  /** 0 = the whole cage, 1 = as close as it gets. */
  zoom = 0.5;
  private readonly want = { yaw: 0, pitch: PITCH };
  /** The point framed: where it should be and where it is. */
  private readonly goal = new Vector3(CAGE.x, CAGE.y + 0.1, CAGE.z);
  private readonly at = [new Ease(CAGE.x), new Ease(CAGE.y + 0.1), new Ease(CAGE.z)] as const;
  private readonly width = new Ease(0.5);
  private readonly gap = new Ease(0.17);
  private readonly yaw = new Ease(0);
  private readonly pitch = new Ease(PITCH);
  private readonly aside = new Ease(0);
  private readonly lift = new Ease(0);
  private readonly lead = new Ease(0);
  private readonly right = new Ease(0);
  private readonly bottom = new Ease(0);
  private readonly nose = new Ease(0);
  /** How far the gaze has run ahead of the eye after a rat that is faster, metres to the right. */
  private readonly chase = new Ease(0);
  private leadTo = 0;
  /** A hand takes a rat out of the cage, 0..1, and where along the cage. */
  private readonly takes = new Ease(0);
  private taken: number = CAGE.z;
  /** Over the open nest box: 0 no .. 1 yes, whether that is wanted, the picture it was chosen for, and from where one looks down. */
  private readonly over = new Ease(0);
  private looking = false;
  private shape = 0;
  private readonly down = { yaw: 0, pitch: INTO[0] as number, front: 0, time: 1.5 };
  /** The way round that was found. */
  private readonly way = { yaw: 0, pitch: 0 };
  private sinceLook = 9;
  private working = false;
  /** Seconds something has been held out, and for how many the view for it has been the same. */
  private holding = 0;
  private stood = 0;
  /** A view was chosen for it: where the hand was then, and what was wrong with it. */
  private settled = false;
  private fault = 0;
  private readonly spot = new Vector3();
  /** Width of what no card covers. */
  private free = 0.5;
  /** Middle of the picture of it, before room is made for the arm. */
  private readonly core = new Vector3();
  /** Seconds the player's own framing is left alone. */
  private away = 0;
  private held = 0;
  private handsFor = 0;
  private fresh = true;
  private readonly eye = new Vector3();
  private readonly stand = [new Ease(0), new Ease(0), new Ease(0)] as const;
  private readonly mid = new Vector3();
  private readonly p = new Vector3();
  private readonly r = new Vector3();
  /** The arm as it would lie for a view that is being thought of. */
  private readonly palm = new Vector3();
  private readonly wrist = new Vector3();
  private readonly elbow = new Vector3();
  private readonly shoulder = new Vector3();
  private sideOf = 1;
  /** The hand for which the view of what is held out was chosen, 1 the right one, 0 when there is no such view. */
  hand = 0;

  /** Start with a view that suits the place one came from. */
  enter(z: number): void {
    this.want.yaw = clamp((z - CAGE.z) * 0.35, -0.2, 0.2);
    this.want.pitch = PITCH;
    this.zoom = 0.5;
    this.away = this.held = this.handsFor = this.holding = this.stood = 0;
    this.settled = false;
    this.way.yaw = this.way.pitch = 0;
    this.leadTo = 0;
    this.over.set(0);
    this.looking = false;
    this.fresh = true;
  }
  /** 0..1 how far one looks down through the roof of the cage rather than through its front. */
  get above(): number {
    return this.over.x > 0.02 ? this.over.x : 0;
  }
  orbit(dx: number, dy: number): void {
    if (this.looking) {
      const n = this.down;
      // Not from behind the raised lid, and not from inside the wall behind the cage.
      n.yaw = clamp(n.yaw - dx, Math.max(-1.7, n.front - 1.7), Math.min(1.7, n.front + 1.7));
      n.pitch = clamp(n.pitch + dy, 0.6, 1.4);
      n.time = 0.35;
      return;
    }
    const w = this.want;
    // Whatever way round had been found becomes the player's own.
    if (!this.held) {
      w.yaw += this.aside.x;
      w.pitch += this.lift.x;
      this.yaw.set(this.yaw.x + this.aside.x);
      this.pitch.set(this.pitch.x + this.lift.x);
      this.aside.set(0);
      this.lift.set(0);
      this.way.yaw = this.way.pitch = 0;
    }
    this.held = 8;
    w.yaw = clamp(w.yaw - dx, -0.95, 0.95);
    w.pitch = clamp(w.pitch + dy, 0.02, 1);
  }
  /** Moves the picture, in shares of its height. */
  pan(dx: number, dy: number, aspect: number): void {
    const k = this.width.x / aspect;
    if (!this.away) this.goal.set(this.at[0].x, this.at[1].x, this.at[2].x);
    if (this.looking) {
      // Seen from above, up in the picture is farther away.
      const { yaw, pitch } = this.down,
        c = Math.cos(yaw),
        s = Math.sin(yaw),
        far = dy / Math.sin(pitch);
      this.goal.x -= (s * dx + c * far) * k;
      this.goal.z += (c * dx - s * far) * k;
    } else {
      this.goal.z += dx * k;
      this.goal.y += dy * k;
    }
    this.away = 9;
  }
  /** Returns true when one leans back further than the view of the whole cage. */
  closer(by: number): boolean {
    const z = this.zoom + by;
    this.zoom = clamp(z, 0, 1);
    return z < -0.12;
  }

  update(dt: number, h: Housing, shot: Shot, sight: Sight, needs: Needs, cover: { right: number; bottom: number }, aspect: number): void {
    const { still } = needs,
      // (Work inside the open nest box is seen from above it.)
      nest = needs.nest && !(needs.work && needs.work.distanceTo(needs.nest.at) > D.nest.x) ? needs.nest : null,
      work = needs.whole || nest ? null : (needs.work ?? null),
      snap = this.fresh,
      narrow = smooth(1.2, 0.5, aspect),
      calm = shot.empty && !needs.whole && !needs.hold && !nest && !work;
    this.fresh = false;
    // When work begins, one looks at once for the place to see it from.
    if (work && !this.working) this.sinceLook = this.stood = 9;
    this.working = work !== null;
    this.away = Math.max(0, this.away - dt);
    this.held = Math.max(0, this.held - dt);
    this.holding = needs.hold ? this.holding + dt : 0;
    this.stood += dt;
    if (!needs.hold || (needs.arm && this.spot.distanceTo(needs.arm.hand) > ELSEWHERE)) this.settled = false;
    if (!needs.hold) this.hand = 0;
    // Between two moves of the hands the view waits a moment before it leans in again.
    this.handsFor = needs.hands ? 1.6 : Math.max(0, this.handsFor - dt);
    // (One who has an arm in the cage up to the elbow does not stand back from it, or it would have to be a very long one.)
    if (needs.takes) this.taken = needs.takes.z;
    const takes = this.takes.to(needs.whole && needs.takes ? 1 : 0, snap ? 0 : 0.7, dt);
    const close = needs.whole
      ? 0.04 + (WITHIN - 0.04) * takes
      : calm
        ? clamp(this.zoom * 0.5 - 0.05, 0, 1)
        : clamp(this.zoom + (shot.chosen && !shot.hidden ? CHOSEN * Math.min(1, aspect) : 0), 0, 1);

    // ── how wide
    const right = this.right.to(cover.right, snap ? 0 : 0.9, dt),
      bottom = this.bottom.to(cover.bottom, snap ? 0 : 0.9, dt),
      covered = 1 / ((1 - 0.9 * Math.abs(right)) * (1 - 0.55 * bottom)),
      slim = aspect < 1.4 ? Math.pow(aspect / 1.4, 0.5) : 1;
    // (Turning a phone round makes another view of the nest the better one.)
    if (nest && (!this.looking || Math.abs(this.shape / aspect - 1) > 0.25)) this.into(nest, sight, h, cover, aspect);
    this.looking = nest !== null;
    let width: number;
    if (nest) width = this.inside(nest, this.down.yaw, this.down.pitch, cover, aspect) * Math.exp(-1.2 * (this.zoom - 0.5));
    else if (needs.whole) width = WHOLE * Math.exp(-TIGHTER * close) * slim;
    else if (calm) width = CALM * Math.exp(-0.9 * (this.zoom - 0.5)) * (aspect < 1.4 ? Math.pow(aspect / 1.4, 0.75) : 1);
    else if (needs.hold) {
      width = (h.doorOpen ? OFFER : THROUGH) * Math.exp(-1.2 * (this.zoom - 0.5)) * (1 - 0.1 * narrow);
      // The one that was chosen stays in the picture with the hand, however far off it waits.
      const hand = needs.held ?? needs.arm?.hand,
        a = this.yaw.x + this.aside.x;
      if (hand && shot.chosen) {
        const p = this.p.subVectors(shot.at, hand);
        width = Math.max(width, Math.abs(p.x * Math.sin(a) - p.z * Math.cos(a)) + BOTH, (Math.abs(p.y) + BOTH) * aspect);
      }
    } else
      width =
        Math.max(
          WHOLE * Math.exp(-TIGHTER * close) * slim,
          shot.width * (0.75 + 1.1 * (1 - close)) * (1 + 0.3 * narrow),
          shot.height * 1.3 * aspect,
          shot.hidden ? 0.42 : 0,
          needs.hands ? READY * (1 - 0.15 * narrow) : 0,
        ) *
        (1 + 0.4 * shot.pace * (1 - 0.6 * close));
    if (work) {
      // The rat stays in the picture with it.
      const a = this.yaw.x + this.aside.x,
        p = shot.empty ? this.p.set(0, 0, 0) : this.p.subVectors(shot.at, work);
      width = Math.max(width, Math.abs(p.x * Math.sin(a) - p.z * Math.cos(a)) + WORK, (Math.abs(p.y) + 0.75 * WORK) * aspect);
    }
    width = nest ? clamp(width, 0.12, 0.7) : Math.min(width, WHOLE) * covered;

    this.free = this.width.x / covered;

    // ── where
    const floor = cageFloor(h),
      top = cageTop(h),
      W = this.width.x,
      H = W / aspect,
      g = this.goal,
      s = this.p.copy(shot.at);
    if (!shot.hidden) s.addScaledVector(shot.facing, 0.055 * smooth(0.4, 0.8, close));
    if (nest) {
      if (this.away) g.set(clamp(g.x, nest.at.x - 0.15, nest.at.x + 0.15), nest.at.y + NEAR_BED, clamp(g.z, nest.at.z - 0.15, nest.at.z + 0.15));
      else g.copy(nest.at).y += NEAR_BED;
    } else if (needs.whole) g.set(CAGE.x + 0.06, CAGE.y + 0.15, CAGE.z + (work ? 0.3 * (work.z - CAGE.z) : 0.6 * takes * (this.taken - CAGE.z)));
    else if (work) shot.empty ? g.copy(work) : g.lerpVectors(work, shot.at, 0.5);
    else if (needs.hold) this.settle(needs, shot, W, H);
    else if (this.away) g.x += (s.x - g.x) * (1 - Math.exp(-dt * 2));
    else if (calm) g.set(CAGE.x + 0.02, CAGE.y + 0.14 - 0.05 * narrow, CAGE.z + (shot.at.z - CAGE.z) * 0.8 * narrow);
    else {
      // Small steps of the rat are left alone; the view only comes along when it goes somewhere.
      const share = smooth(0, 0.3, close),
        z = CAGE.z + (s.z - CAGE.z) * share,
        y = CAGE.y + 0.14 + (s.y - CAGE.y - 0.14) * share;
      if (snap) g.set(s.x, y, z);
      else {
        // With a hand at work the picture is steadier still.
        const loose = (needs.hands ? 0.2 : shot.leap ? 0.04 : 0.1) / covered,
          rz = loose * W,
          ry = loose * H;
        if (Math.abs(z - g.z) > rz) g.z = z - Math.sign(z - g.z) * rz;
        if (Math.abs(y - g.y) > ry) g.y = y - Math.sign(y - g.y) * ry;
        g.x = s.x;
      }
    }
    // (A rat at the end of the cage may sit in the middle of the picture when the arm needs the other half of it.)
    const edge = needs.hold ? 0.04 * W : Math.min(0.42, W * (0.18 - 0.13 * smooth(0.4, 0.8, close)));
    if (!nest) g.z = clamp(g.z, CAGE.z0 + edge, CAGE.z1 - edge);
    // A wide picture is not half table: what is on the bedding then sits a little below its middle.
    if (!nest) g.y = clamp(g.y, floor + Math.max(0.02, needs.whole ? 0 : Math.min(0.1, 0.22 * H) * (1 - 0.8 * narrow)), top - 0.05);
    // The tighter the picture and the faster the rat, the less it may lag behind. To and from the whole cage one takes one's time.
    const brisk = shot.pace * Math.max(close, narrow),
      // (From very close by the head has farther to go back than neck and lens can follow in that time.)
      back = TO_WORK + 0.75 * smooth(1.4, 2.4, width / W),
      // Moved by hand the picture follows at once, but it does not dash to where something else has called it.
      moved = 0.35 + 3 * Math.hypot(g.y - this.at[1].x, g.z - this.at[2].x),
      T = snap
        ? 0
        : nest
          ? this.away
            ? moved
            : this.down.time
          : still
            ? 0.4
            : work
              ? back
              : this.away
                ? moved
                : calm
                  ? 2.6
                  : (shot.leap ? 0.6 : 1.5) / (1 + 1.1 * brisk);
    // Nearer or farther hardly moves the eye, but near the wire it decides how high in the picture the rat is.
    this.at[0].to(g.x, T * 0.6, dt);
    // A rat that stands up does not wait for the camera.
    this.at[1].to(g.y, T * 0.65, dt);
    this.at[2].to(g.z, T, dt);
    this.width.to(width, snap ? 0 : work ? back : calm ? 2.4 : shot.leap && width > W ? 0.7 : 1.3, dt);
    this.gap.to(Math.max(BACK * Math.pow(1 - close, 2.7), this.handsFor > 0 ? HANDS + 0.1 * narrow : 0), snap ? 0 : calm ? 2 : 1, dt);

    // ── from where
    // Up over the cage and down again in one slow arc round what one looks at.
    this.over.to(nest ? 1 : 0, snap ? 0 : nest ? 1 : 1.6, dt);
    const arc = nest ? this.down.time : 0.35 + 1.2 * smooth(0, 0.3, this.over.x);
    this.yaw.to(nest ? this.down.yaw : this.want.yaw, snap ? 0 : arc, dt);
    this.pitch.to(nest ? this.down.pitch : this.want.pitch, snap ? 0 : arc, dt);
    const down = TALL * narrow * (this.held ? 0 : 1);
    if (!this.held && !needs.whole && !nest) this.look(dt, h, shot, sight, needs, aspect, calm, snap, down);
    const steady = needs.whole || this.held > 0 || nest !== null,
      swing = snap ? 0 : work ? 1.4 : needs.arm ? 1.7 : calm || still ? 3.2 : 2.5;
    this.aside.to(steady ? 0 : this.way.yaw, swing, dt);
    this.lift.to(steady ? 0 : this.way.pitch + down, swing, dt);

    // ── what is where in the picture: room in the direction it faces
    const f = nest || needs.whole || needs.hold || calm || shot.hidden || close < 0.25 ? 0 : -shot.facing.z;
    if (Math.abs(f) > 0.45 || !f) this.leadTo = f ? Math.sign(f) : 0;
    this.lead.to((this.leadTo * 0.07) / covered, snap ? 0 : 3.4, dt);

    // ── not into anybody's face
    this.mid.set(this.at[0].x, this.at[1].x, this.at[2].x);
    this.place(this.yaw.x + this.aside.x, this.pitch.x + this.lift.x, h, aspect, this.eye, this.over.x);
    // Where one limit takes over from another the head still moves like a head.
    const { eye } = this,
      soon = snap ? 0 : GLIDE;
    eye.set(this.stand[0].to(eye.x, soon, dt), this.stand[1].to(eye.y, soon, dt), this.stand[2].to(eye.z, soon, dt));
    let out = 0;
    for (const n of shot.others) {
      const dy = n.y - this.eye.y,
        dz = n.z - this.eye.z,
        r = NOSE * NOSE - dy * dy - dz * dz;
      if (r > 0) out = Math.max(out, n.x + Math.sqrt(r) - this.eye.x);
    }
    this.nose.to(out, snap ? 0 : 0.5, dt);

    // ── one that dashes off is followed with the eyes first
    const dx = this.mid.x - this.eye.x,
      dz = this.mid.z - this.eye.z,
      off = ((shot.at.z - this.mid.z) * dx - (shot.at.x - this.mid.x) * dz) / (Math.hypot(dx, dz) || 1) - this.lead.x * W,
      lim = (0.2 * W) / covered,
      free = nest || work || needs.whole || needs.hold || calm || this.away > 0,
      // To another rat at the far end one does not jerk one's head round.
      near = smooth(1, 0.55, Math.abs(off) / W);
    this.chase.to(free ? 0 : (off - clamp(off, -lim, lim)) * near, snap ? 0 : 0.6, dt);
  }

  /** From where to look into an open nest box: nothing in between, steep enough for its walls, and so turned that it fills the picture. */
  private into(nest: Nest, sight: Sight, h: Housing, cover: { right: number; bottom: number }, aspect: number): void {
    const { p, r, down, mid } = this;
    mid.copy(nest.at).y += NEAR_BED;
    let best = Infinity,
      yaw = nest.yaw,
      pitch: number = INTO[0];
    for (const b of INTO)
      for (const t of ROUND) {
        const a = wrap(nest.yaw + t);
        this.place(a, b, h, aspect, p, 1);
        let c = 3 * this.inside(nest, a, b, cover, aspect) + 0.5 * Math.abs(b - INTO[0]) + 0.08 * Math.abs(a);
        // Nobody stands in the wall behind the cage, or in the lamp beside it.
        if (Math.abs(a) > 1.7 || p.x < CAGE.x0 + 0.04 || p.z < CAGE.z0 - 0.35 || p.z > CAGE.z1 + 0.35) c += 9;
        for (let i = 0; i < 9; i++) {
          const u = ((i % 3) - 1) * 0.07,
            w = (Math.floor(i / 3) - 1) * 0.045;
          r.copy(mid);
          r.x += u * Math.sin(nest.yaw) + w * Math.cos(nest.yaw);
          r.z += w * Math.sin(nest.yaw) - u * Math.cos(nest.yaw);
          if (sight.blocked(p, r)) c += i === 4 ? 0.8 : 0.4;
        }
        if (c >= best) continue;
        best = c;
        yaw = a;
        pitch = b;
      }
    const from = this.yaw.x + this.aside.x;
    down.front = wrap(nest.yaw);
    down.yaw = from + wrap(yaw - from);
    down.pitch = pitch;
    down.time = 1.2 + 0.5 * Math.abs(down.yaw - from);
    this.shape = aspect;
  }
  /** Width of the picture in which the inside of a nest box just fits into what no card covers, seen from there. */
  private inside(nest: Nest, yaw: number, pitch: number, cover: { right: number; bottom: number }, aspect: number): number {
    const c = Math.abs(Math.cos(yaw - nest.yaw)),
      s = Math.abs(Math.sin(yaw - nest.yaw)),
      across = 2 * (NEST_X * c + NEST_Z * s),
      deep = 2 * (NEST_X * s + NEST_Z * c) * Math.sin(pitch) + RIM;
    return Math.max(across / (1 - Math.abs(cover.right)), (deep * aspect) / (1 - cover.bottom));
  }

  /** What is held out and the one that comes for it share a picture that otherwise does not move; the arm keeps to the edge of it. */
  private settle(needs: Needs, shot: Shot, W: number, H: number): void {
    const { goal: g, core, mid } = this,
      hand = needs.held ?? needs.arm?.tip;
    if (this.holding < 0.1 && !this.away) g.set(this.at[0].x, this.at[1].x, this.at[2].x);
    if (this.holding < 0.1 || this.away) core.copy(g);
    if (!hand || this.away) return;
    // Half way to a chosen one, else a little to the side of the one that comes.
    mid.copy(hand).y -= 0.02;
    const n = shot.empty ? 0 : shot.chosen ? 0.5 : Math.min(0.5, 0.09 / (mid.distanceTo(shot.at) || 1));
    mid.lerp(shot.at, n);
    core.x = mid.x;
    core.y = clamp(core.y, mid.y - 0.05 * H, mid.y + 0.05 * H);
    core.z = clamp(core.z, mid.z - 0.05 * W, mid.z + 0.05 * W);
    const yaw = this.want.yaw + this.way.yaw;
    this.beside(needs.arm, yaw, g);
    if (!needs.held || shot.empty) return;
    // Before the bars the arm comes up from below: its hand has its place on its own side of the middle, as far as the rat stays in the picture.
    const rx = Math.sin(yaw) * needs.by,
      rz = -Math.cos(yaw) * needs.by,
      aside = (q: Vector3): number => (q.x - core.x) * rx + (q.z - core.z) * rz,
      k = clamp(0.25 * this.free - aside(hand), 0, Math.max(0, 0.36 * this.free - aside(shot.at)));
    g.x -= rx * k;
    g.z -= rz * k;
  }
  /** That picture, seen from there: moved away from the side on which the arm comes in. */
  private beside(arm: Forearm | null, yaw: number, out: Vector3): void {
    const { core, free } = this;
    out.copy(core);
    if (!arm) return;
    const rx = Math.sin(yaw),
      rz = -Math.cos(yaw),
      { hand, door, tip } = arm,
      from = clamp(((hand.x - door.x) * rx + (hand.z - door.z) * rz) / ACROSS, -1, 1),
      // (As far as what the fingers hold stays in the picture.)
      off = Math.max(0, Math.sign(from) * ((core.x - tip.x) * rx + (core.z - tip.z) * rz)),
      k = from * Math.min(BY_THE_EDGE * free, Math.max(0, 0.38 * free - off));
    out.x += rx * k;
    out.z += rz * k;
  }

  /** Now and then: is there a better place to look from? */
  private look(dt: number, h: Housing, shot: Shot, sight: Sight, needs: Needs, aspect: number, calm: boolean, snap: boolean, down: number): void {
    const { way } = this;
    if (calm) {
      // From a corner, so that one looks into things as well as at them.
      way.yaw = THREE_QUARTER * sight.side - this.want.yaw;
      way.pitch = 0;
      return;
    }
    // Whoever holds out a hand keeps still: one place to look from is chosen as soon as it is clear where the hand goes, and that is that,
    // unless arm or rat come to lie so that one no longer sees what one is waiting for.
    if (needs.hold && !needs.arm) return;
    if (!snap && (this.sinceLook += dt) < (needs.hold && !this.settled ? 0.15 : 0.5)) return;
    this.sinceLook = 0;
    const base = this.want.pitch + down,
      now = snap ? 9 : this.cost(way.yaw, way.pitch, base, h, shot, sight, needs, aspect),
      stay = needs.hold ? (this.settled ? 0.8 : 0.25) : needs.hands ? 0.6 : 0.3;
    if (this.settled && (now < this.fault + SPOILT || this.stood < 2)) return;
    // Nor does one who is at work bob up and down for everybody who comes by.
    if (needs.work && this.stood < 4) return;
    // A view that shows the rat is kept: one that shows it a little better is not worth a journey, least of all to one who asked for less motion.
    if (!needs.hold && now < (needs.still ? 1.3 : 0.5)) return;
    let best = now - stay,
      side = this.sideOf,
      yaw = way.yaw,
      pitch = way.pitch;
    for (const a of TURNS)
      for (const b of needs.hold ? OVER_THE_ARM : TILTS) {
        const c = this.cost(a, b, base, h, shot, sight, needs, aspect, best);
        if (c < best) {
          best = c;
          yaw = a;
          pitch = b;
          side = this.sideOf;
        }
      }
    if (yaw !== way.yaw || pitch !== way.pitch) this.stood = 0;
    way.yaw = yaw;
    way.pitch = pitch;
    if (!needs.hold) return;
    this.settled = true;
    this.hand = side;
    this.fault = best === now - stay ? now : best;
    this.spot.copy(needs.arm!.hand);
  }

  view(out: View, aspect: number): void {
    const { eye, mid, p } = this,
      W = this.width.x,
      H = W / aspect;
    eye.x += this.nose.x;
    const d = p.subVectors(mid, eye).length(),
      // Level right of the line of sight.
      rx = -p.z / (Math.hypot(p.x, p.z) || 1),
      rz = p.x / (Math.hypot(p.x, p.z) || 1),
      k = W * (this.lead.x + this.right.x * 0.5) + this.chase.x;
    // Up in the picture: the steeper one looks down, the more that is away from the eye.
    const flat = Math.hypot(p.x, p.z) / d,
      up = H * (0.05 * (1 - this.over.x) - 0.5 * this.bottom.x),
      back = (-p.y / d) * up;
    p.set(mid.x + rx * k + rz * back, mid.y + flat * up, mid.z + rz * k - rx * back);
    facing(out, eye, p);
    out.fov = clamp((2 * Math.atan(H / 2 / d)) / RAD, 13, most(aspect) + 4);
  }

  /** The eye for a direction of view: as near the wire as asked for, but never so near the rat that the picture would have to bulge. */
  private place(yaw: number, pitch: number, h: Housing, aspect: number, out: Vector3, over = 0): void {
    const { mid } = this,
      c = Math.cos(pitch),
      dx = c * Math.cos(yaw),
      need = this.width.x / aspect / 2 / Math.tan((most(aspect) * RAD) / 2),
      wire = WALL - mid.x,
      ahead = Math.max(0.05, dx),
      near = larger(Math.max(need, 0.17), soft((wire + this.gap.x) / ahead, larger(ARM, (wire + 0.06) / ahead))),
      free = over ? Math.max(need, this.beyond(dx, Math.sin(pitch), c * Math.sin(yaw), h)) : near,
      // (On the way from one side of the cage the front is a long way off.)
      d = over ? free * over + Math.min(near, free + 0.3 / over) * (1 - over) : near;
    out.set(mid.x + d * dx, mid.y + d * Math.sin(pitch), mid.z + d * c * Math.sin(yaw));
    // Close to the wire the frame of the cage, its corners and the table are in the way.
    const k = smooth(0.4, 0.12, out.x - WALL) * smooth(0.35, 0, over);
    out.z += (soft(larger(out.z, CAGE.z0 + 0.03), CAGE.z1 - 0.03) - out.z) * k;
    out.y += (clamp(out.y, CAGE.y + 0.05, cageTop(h) - 0.035) - out.y) * k;
  }

  /** How far one has to go from the middle of the picture in this direction to be out of the cage, over its roof or past its sides; round its edges in a curve. */
  private beyond(dx: number, dy: number, dz: number, h: Housing): number {
    const { mid } = this,
      n =
        (Math.max(dx / (WALL + 0.12 - mid.x), dx / (CAGE.x0 - 0.12 - mid.x)) ** 6 +
          Math.max(0, dy / (cageTop(h) + OVER - mid.y)) ** 6 +
          Math.max(dz / (CAGE.z1 + 0.14 - mid.z), dz / (CAGE.z0 - 0.14 - mid.z)) ** 6) **
        (1 / 6);
    return 1 / n;
  }

  /**
   * How much is wrong with a view turned this far aside and down: 0 = the rat is in plain sight and nothing else is in the way.
   * Faults only add up: one that is no better than the `best` so far is not looked at to the end.
   */
  private cost(a: number, b: number, base: number, h: Housing, shot: Shot, sight: Sight, needs: Needs, aspect: number, best = Infinity): number {
    const { p, r } = this,
      yaw = this.want.yaw + a,
      pitch = base + b,
      enough = best + 1e-9;
    if (Math.abs(yaw) > ASIDE || pitch < 0.06 || pitch > STEEP) return 99;
    if (needs.hold) this.beside(needs.arm, yaw, this.mid);
    else this.mid.copy(this.goal);
    this.place(yaw, pitch, h, aspect, p);
    let cost = Math.abs(a) * 0.35 + Math.abs(b) * 0.4;
    // Through the front wall, not round the corner of the table, and past an open door rather than through it.
    cost += 4 * Math.max(0, CAGE.z0 - 0.05 - p.z, p.z - CAGE.z1 - 0.05);
    if (h.doorOpen && leaf(p, shot.at)) cost += 0.7;
    if (needs.work && h.doorOpen && leaf(p, needs.work)) cost += 1.2;
    // The door on the side of the hand that is at work: then the arm stays at the edge of the picture.
    if (needs.side && (doorZ - p.z) * needs.side > -0.04) cost += 0.6;
    if (cost >= enough) return cost;
    const waits = needs.hold && shot.empty;
    if (!waits) {
      if (crossed(p, shot.at, h.doorOpen)) cost += 0.25;
      cost += 3 * (1 - sight.share(p, shot.parts, shot.others));
      // A face is worth more than a back, and into a doorway one looks from the front.
      const d = p.distanceTo(shot.at) || 1,
        toward = ((p.x - shot.at.x) * shot.facing.x + (p.z - shot.at.z) * shot.facing.z) / d;
      cost += shot.hidden ? 1 - toward : 0.22 * (1 - toward);
      if (cost >= enough) return cost;
    }
    if (needs.arm) {
      this.reach(p, needs.arm);
      // Neither hand nor sleeve over the rat it is about.
      if (!waits)
        for (let i = 0; i < PARTS.length; i++) {
          if (this.sleeve(p, shot.parts[i]!)) cost += 6 * PARTS[i]!;
          // Nor where it will be when it has come for what is held out.
          if (needs.hold && this.sleeve(p, r.subVectors(shot.parts[i]!, shot.parts[1]!).add(needs.arm.tip))) cost += 3 * PARTS[i]!;
        }
      if (needs.hold && (sight.blocked(p, needs.arm.tip) || this.sleeve(p, needs.arm.tip, false))) cost += 2;
      // One wants to see what one does.
      if (needs.work && this.sleeve(p, needs.work, false)) cost += 2;
    }
    // Something big in front spoils the picture even when the rat can be seen past it.
    const { mid } = this,
      flat = Math.hypot(p.x - mid.x, p.z - mid.z) || 1,
      rx = (p.z - mid.z) / flat,
      rz = -(p.x - mid.x) / flat,
      w = this.width.x * 0.5,
      floor = cageFloor(h) + 0.015;
    let clutter = 0;
    for (const [x, y, k] of SPOTS) {
      r.set(mid.x + rx * x * w, Math.max(floor, mid.y + (y * w) / aspect), mid.z + rz * x * w);
      r.lerp(p, 0.12);
      if (!sight.blocked(p, r) && !(needs.arm && this.sleeve(p, r))) continue;
      clutter += k;
      if (cost + (1.8 * clutter) / SPOTS_ALL >= enough) return enough;
    }
    cost += (1.8 * clutter) / SPOTS_ALL;
    if (!needs.hold || !needs.arm) return cost;
    // As little sleeve as can be in a picture that will not change for a while, least of all in the middle of it.
    let veil = 0,
      all = 0;
    for (let x = -0.875; x < 1; x += 0.25)
      for (let y = -0.8; y < 1; y += 0.4) {
        const k = Math.max(Math.abs(x), Math.abs(y)) < 0.5 ? 1.2 : 0.4;
        r.set(mid.x + rx * x * w, mid.y + (y * w) / aspect, mid.z + rz * x * w);
        all += k;
        if (this.sleeve(p, r)) veil += k;
      }
    return cost + (VEIL * veil) / all;
  }
  /** Lays the arm out for an eye: from the hand to the door, and on to the shoulder, of the other hand when the door is on its side by then. */
  private reach(eye: Vector3, arm: Forearm): void {
    const { wrist, elbow, shoulder } = this,
      { door } = arm,
      dx = this.mid.x - eye.x,
      dz = this.mid.z - eye.z,
      n = Math.hypot(dx, dz) || 1,
      right = ((door.z - eye.z) * dx - (door.x - eye.x) * dz) / (n * (Math.hypot(door.x - eye.x, door.z - eye.z) || 1)),
      // (A hand that is in there already is not changed for the other one.)
      side = !arm.there && right > CLEARLY ? 1 : !arm.there && right < -CLEARLY ? -1 : arm.side;
    this.sideOf = side;
    this.palm.copy(arm.hand);
    wrist.copy(arm.wrist);
    shoulder.set(eye.x - (dz / n) * BESIDE * side, eye.y - BELOW, eye.z + (dx / n) * BESIDE * side);
    elbowAt(wrist, door, shoulder, elbow);
    inSleeve(wrist, elbow);
    shoulderAt(elbow, door, shoulder, shoulder);
  }
  /** Whether that arm lies across a line of sight; `hand`: or the back of its hand does. */
  private sleeve(eye: Vector3, to: Vector3, hand = true): boolean {
    const { palm, wrist, elbow, shoulder } = this;
    return (hand && apart(eye, to, palm, wrist) < SLEEVE) || apart(eye, to, wrist, elbow) < SLEEVE || apart(eye, to, elbow, shoulder) < SLEEVE;
  }
}
/** The smaller of two, without a corner where the other takes over: the eye glides from one limit to the next. */
function soft(a: number, b: number): number {
  const h = Math.max(0, 0.16 - Math.abs(a - b));
  return Math.min(a, b) - (h * h) / 0.64;
}
const larger = (a: number, b: number): number => -soft(-a, -b);
/** Free edge of the open door leaf, seen from above. */
const LEAF_X = CAGE.door.hingeX + Math.sin(CAGE.door.swing) * (CAGE.door.z1 - CAGE.door.z0),
  LEAF_Z = CAGE.door.hingeZ - Math.cos(CAGE.door.swing) * (CAGE.door.z1 - CAGE.door.z0);
/** Whether the open door stands across the line from the eye to a point. */
function leaf(eye: Vector3, to: Vector3): boolean {
  const D = CAGE.door,
    ux = LEAF_X - D.hingeX,
    uz = LEAF_Z - D.hingeZ,
    vx = to.x - eye.x,
    vz = to.z - eye.z,
    n = vx * uz - vz * ux;
  if (Math.abs(n) < 1e-6) return false;
  const t = ((D.hingeX - eye.x) * uz - (D.hingeZ - eye.z) * ux) / n,
    s = ((D.hingeX - eye.x) * vz - (D.hingeZ - eye.z) * vx) / n,
    y = eye.y + (to.y - eye.y) * t;
  return t > 0 && t < 1 && s > -0.05 && s < 1.1 && y > D.y0 - 0.03 && y < D.y1 + 0.03;
}
/**
 * Whether one of the thick level bars of the front lies across the line from the eye to a point:
 * round the doorway and in its door, or in the wire beside it.
 */
function crossed(eye: Vector3, to: Vector3, open: boolean): boolean {
  const D = CAGE.door,
    t = (WALL - eye.x) / Math.min(-1e-3, to.x - eye.x);
  if (t <= 0 || t >= 1) return false;
  const y = eye.y + (to.y - eye.y) * t,
    z = eye.z + (to.z - eye.z) * t;
  if (z < D.z0 || z > D.z1) {
    const third = (y - CAGE.y) / (CAGE.storey / 3);
    return Math.abs(third - Math.round(third)) < 0.1;
  }
  return Math.min(Math.abs(y - D.y0), Math.abs(y - D.y1), open ? 1 : Math.abs(y - (D.y0 + D.y1) / 2)) < 0.014;
}
/** How near two straight pieces come to each other: a line of sight from `eye` to `to`, and a piece of arm from `a` to `b`. */
function apart(eye: Vector3, to: Vector3, a: Vector3, b: Vector3): number {
  const ux = to.x - eye.x,
    uy = to.y - eye.y,
    uz = to.z - eye.z,
    vx = b.x - a.x,
    vy = b.y - a.y,
    vz = b.z - a.z,
    wx = eye.x - a.x,
    wy = eye.y - a.y,
    wz = eye.z - a.z,
    uu = ux * ux + uy * uy + uz * uz || 1,
    vv = vx * vx + vy * vy + vz * vz || 1,
    uv = ux * vx + uy * vy + uz * vz,
    uw = ux * wx + uy * wy + uz * wz,
    vw = vx * wx + vy * wy + vz * wz,
    n = uu * vv - uv * uv;
  let s = n > 1e-9 ? clamp((uv * vw - vv * uw) / n, 0, 1) : 0;
  const t = clamp((uv * s + vw) / vv, 0, 1);
  s = clamp((uv * t - uw) / uu, 0, 1);
  return Math.hypot(wx + ux * s - vx * t, wy + uy * s - vy * t, wz + uz * s - vz * t);
}
/** Widest angle of view, top to bottom, that still looks natural this near. */
const most = (aspect: number): number => fovFor(54, aspect, 1.2, 80);
