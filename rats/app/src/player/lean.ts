/**
 * Leaning in: a camera on a loose arm in front of the wire. It says how wide the picture should be at the rat and how near the wire the lens may
 * come; the angle of view follows from both, so moving in or out never changes how big the rat is. Up close the lens sits between two bars.
 */
import { Vector3 } from 'three';
import type { Housing } from '../core/types';
import { CAGE, cageFloor, cageTop } from '../world/kinds';
import { dist3, type Box } from '../world/shapes';
import { Ease } from './ease';
import { doorZ } from './reach';
import { clamp, facing, fovFor, smooth, type View } from './rig';
import type { Shot } from './watching';

const WALL = CAGE.x1,
  RAD = Math.PI / 180;
/** Picture width at the rat, metres, with the whole cage in view, and how fast it shrinks as one zooms. */
const WHOLE = 1.4,
  TIGHTER = 2;
/** Lens to wire with the whole cage in view, and the room two hands need. */
const BACK = 0.75,
  HANDS = 0.4;
/** Looking down a little, as one does with one's nose at the wire. */
const PITCH = 0.4;
/** How much closer the view comes to a rat one has chosen. */
const CHOSEN = 0.2;
/** Looking steeply down or along the wire, the arm stays this short: over the roof of the cage rather than up at the ceiling. */
const ARM = 1.2;
/** No rat's nose ever touches the lens. */
const NOSE = 0.15;
/** Where to look from when something stands in the way: turns to the side and up or down, tried in this order. */
const AROUND: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.24, 0],
  [-0.24, 0],
  [0, 0.17],
  [0, 0.32],
  [0, -0.18],
  [0.45, 0],
  [-0.45, 0],
  [0.3, 0.2],
  [-0.3, 0.2],
  [0.3, -0.18],
  [-0.3, -0.18],
  [0, 0.42],
  [0.65, 0.1],
  [-0.65, 0.1],
  [0.85, 0.05],
  [-0.85, 0.05],
];

/** What else has a say in the picture. */
export interface Needs {
  /** Hands are at work in the cage. */ hands: boolean;
  /** The whole cage matters, not one rat. */ whole: boolean;
  /** Less motion was asked for. */ still: boolean;
  /** A forearm in the cage, from the hand to the door, or null. */ arm: { hand: Vector3; door: Vector3 } | null;
  /** Which hand is at work, 1 right, -1 left, 0 when either would do. */ side: number;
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
  private readonly above = new Ease(0);
  private readonly lead = new Ease(0);
  private readonly right = new Ease(0);
  private readonly bottom = new Ease(0);
  private readonly nose = new Ease(0);
  private leadTo = 0;
  private around = 0;
  private sinceLook = 9;
  /** Seconds the player's own framing is left alone. */
  private away = 0;
  private held = 0;
  private handsFor = 0;
  private fresh = true;
  private readonly eye = new Vector3();
  private readonly mid = new Vector3();
  private readonly p = new Vector3();
  private readonly q = new Vector3();
  private readonly elbow = new Vector3();

  /** Start with a view that suits the place one came from. */
  enter(z: number): void {
    this.want.yaw = clamp((z - CAGE.z) * 0.35, -0.2, 0.2);
    this.want.pitch = PITCH;
    this.zoom = 0.5;
    this.away = this.held = this.handsFor = 0;
    this.around = -1;
    this.leadTo = 0;
    this.fresh = true;
  }
  orbit(dx: number, dy: number): void {
    const w = this.want;
    // Whatever way round had been found becomes the player's own.
    if (!this.held) {
      w.yaw += this.aside.x;
      w.pitch += this.above.x;
      this.yaw.set(this.yaw.x + this.aside.x);
      this.pitch.set(this.pitch.x + this.above.x);
      this.aside.set(0);
      this.above.set(0);
      this.around = 0;
    }
    this.held = 8;
    w.yaw = clamp(w.yaw - dx, -0.95, 0.95);
    w.pitch = clamp(w.pitch + dy, 0.02, 1);
  }
  /** Moves the picture, in shares of its height. */
  pan(dx: number, dy: number, aspect: number): void {
    const k = this.width.x / aspect;
    if (!this.away) this.goal.set(this.at[0].x, this.at[1].x, this.at[2].x);
    this.goal.z += dx * k;
    this.goal.y += dy * k;
    this.away = 9;
  }
  /** Returns true when one leans back further than the view of the whole cage. */
  closer(by: number): boolean {
    const z = this.zoom + by;
    this.zoom = clamp(z, 0, 1);
    return z < -0.12;
  }

  update(dt: number, h: Housing, shot: Shot, boxes: readonly Box[], needs: Needs, cover: { right: number; bottom: number }, aspect: number): void {
    const { still } = needs,
      snap = this.fresh;
    this.fresh = false;
    this.away = Math.max(0, this.away - dt);
    this.held = Math.max(0, this.held - dt);
    // Between two moves of the hands the view waits a moment before it leans in again.
    this.handsFor = needs.hands ? 1.6 : Math.max(0, this.handsFor - dt);
    const close = needs.whole ? 0.04 : clamp(this.zoom + (shot.chosen ? CHOSEN * Math.min(1, aspect) : 0), 0, 1);

    // ── how wide
    const covered =
      1 / ((1 - 0.6 * Math.abs(this.right.to(cover.right, snap ? 0 : 0.9, dt))) * (1 - 0.55 * this.bottom.to(cover.bottom, snap ? 0 : 0.9, dt)));
    let width = WHOLE * Math.exp(-TIGHTER * close);
    if (aspect < 1.4) width *= Math.pow(aspect / 1.4, 0.5);
    if (!needs.whole)
      width =
        Math.max(width, shot.width * (0.75 + 1.1 * (1 - close)) * (aspect < 1 ? 1.3 : 1), shot.height * 1.3 * aspect, shot.hidden ? 0.36 : 0) *
        (1 + 0.4 * shot.pace * (1 - 0.6 * close));
    width = Math.min(width, WHOLE) * covered;

    // ── where
    const floor = cageFloor(h),
      top = cageTop(h),
      W = this.width.x,
      H = W / aspect,
      g = this.goal,
      s = this.p.copy(shot.at).addScaledVector(shot.facing, shot.hidden ? 0 : 0.055 * smooth(0.55, 1, close));
    if (needs.whole) g.set(CAGE.x + 0.06, CAGE.y + 0.15, CAGE.z);
    else if (!this.away) {
      // Small steps of the rat are left alone; the view only comes along when it goes somewhere.
      const share = smooth(0, 0.3, close),
        z = CAGE.z + (s.z - CAGE.z) * share,
        y = CAGE.y + 0.14 + (s.y - CAGE.y - 0.14) * share;
      if (snap) g.set(s.x, y, z);
      else {
        const rz = 0.1 * W,
          ry = 0.1 * H;
        if (Math.abs(z - g.z) > rz) g.z = z - Math.sign(z - g.z) * rz;
        if (Math.abs(y - g.y) > ry) g.y = y - Math.sign(y - g.y) * ry;
        g.x = s.x;
      }
    }
    const edge = Math.min(0.42, W * (0.18 - 0.13 * smooth(0.4, 0.8, close)));
    g.z = clamp(g.z, CAGE.z0 + edge, CAGE.z1 - edge);
    g.y = clamp(g.y, floor + 0.02, top - 0.05);
    // The tighter the picture and the faster the rat, the less it may lag behind.
    const brisk = shot.pace * Math.max(close, smooth(1.2, 0.5, aspect)),
      T = snap ? 0 : still ? 0.4 : this.away ? 0.35 : 1.5 / (1 + 1.1 * brisk);
    // Nearer or farther hardly moves the eye, but near the wire it decides how high in the picture the rat is.
    this.at[0].to(g.x, T * 0.6, dt);
    // A rat that stands up does not wait for the camera.
    this.at[1].to(g.y, T * 0.65, dt);
    this.at[2].to(g.z, T, dt);
    this.width.to(width, snap ? 0 : 1.1, dt);
    this.gap.to(Math.max(BACK * Math.pow(1 - close, 2.7), this.handsFor > 0 ? HANDS : 0), snap ? 0 : 1, dt);

    // ── from where
    this.yaw.to(this.want.yaw, snap ? 0 : 0.35, dt);
    this.pitch.to(this.want.pitch, snap ? 0 : 0.35, dt);
    if (!this.held && !needs.whole && !still && (snap || (this.sinceLook += dt) > 0.6)) {
      this.sinceLook = 0;
      this.around = this.clearest(boxes, h, shot, needs, aspect);
    }
    const [a, b] = (needs.whole || still ? undefined : AROUND[this.around]) ?? AROUND[0]!;
    const swing = snap ? 0 : needs.arm ? 1.7 : 2.4;
    this.aside.to(a, swing, dt);
    this.above.to(b, swing, dt);

    // ── what is where in the picture: room in the direction it faces
    const f = needs.whole || shot.hidden || close < 0.25 ? 0 : -shot.facing.z;
    if (Math.abs(f) > 0.45 || !f) this.leadTo = f ? Math.sign(f) : 0;
    this.lead.to(this.leadTo * 0.13, snap ? 0 : 3.4, dt);

    // ── not into anybody's face
    this.mid.set(this.at[0].x, this.at[1].x, this.at[2].x);
    this.place(this.yaw.x + this.aside.x, this.pitch.x + this.above.x, h, aspect, this.eye);
    let out = 0;
    for (const n of shot.others) {
      const dy = n.y - this.eye.y,
        dz = n.z - this.eye.z,
        r = NOSE * NOSE - dy * dy - dz * dz;
      if (r > 0) out = Math.max(out, n.x + Math.sqrt(r) - this.eye.x);
    }
    this.nose.to(out, snap ? 0 : 0.5, dt);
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
      k = W * (this.lead.x + this.right.x * 0.5);
    p.set(mid.x + rx * k, mid.y + H * (0.05 - this.bottom.x * 0.5), mid.z + rz * k);
    facing(out, eye, p);
    out.fov = clamp((2 * Math.atan(H / 2 / d)) / RAD, 13, most(aspect) + 4);
  }

  /** The eye for a direction of view: as near the wire as asked for, but never so near the rat that the picture would have to bulge. */
  private place(yaw: number, pitch: number, h: Housing, aspect: number, out: Vector3): void {
    const { mid } = this,
      c = Math.cos(pitch),
      dx = c * Math.cos(yaw),
      need = this.width.x / aspect / 2 / Math.tan((most(aspect) * RAD) / 2),
      wire = WALL - mid.x,
      d = Math.max(need, 0.17, Math.min((wire + this.gap.x) / dx, Math.max(ARM, (wire + 0.05) / dx)));
    out.set(mid.x + d * dx, mid.y + d * Math.sin(pitch), mid.z + d * c * Math.sin(yaw));
    // Close to the wire the frame of the cage, its corners and the table are in the way.
    const k = smooth(0.4, 0.12, out.x - WALL);
    out.z += (clamp(out.z, CAGE.z0 + 0.03, CAGE.z1 - 0.03) - out.z) * k;
    out.y += (clamp(out.y, CAGE.y + 0.05, cageTop(h) - 0.035) - out.y) * k;
  }

  /** Which way round has the best sight of the rat. The present one keeps a small advantage. */
  private clearest(boxes: readonly Box[], h: Housing, shot: Shot, needs: Needs, aspect: number): number {
    const { p, q } = this;
    this.mid.copy(this.goal);
    let best = 1e9,
      which = this.around;
    for (let i = 0; i < AROUND.length; i++) {
      const [a, b] = AROUND[i]!,
        pitch = clamp(this.want.pitch + b, 0.02, 1);
      this.place(this.want.yaw + a, pitch, h, aspect, p);
      let cost = Math.abs(a) * 0.5 + Math.abs(b) * 0.7 - (i === this.around ? 0.35 : 0);
      for (const o of boxes) if (dist3(o, p.x, p.y, p.z) < 0.035) cost += 2;
      // Through the front wall, not round the corner of the table, and past an open door rather than through it.
      cost += 4 * Math.max(0, CAGE.z0 - p.z, p.z - CAGE.z1);
      if (h.doorOpen && leaf(p, shot.at)) cost += 0.7;
      if (crossed(p, shot.at, h.doorOpen)) cost += 0.8;
      // The door on the side of the hand that is at work: then the arm stays at the edge of the picture.
      if (needs.side && (doorZ - p.z) * needs.side > -0.04) cost += 0.8;
      if (needs.arm) {
        q.copy(shot.at).addScaledVector(shot.facing, 0.05);
        const near = Math.min(
          apart(p, q, needs.arm.hand),
          apart(p, q, needs.arm.door),
          apart(p, q, this.elbow.lerpVectors(needs.arm.hand, needs.arm.door, 0.5)),
        );
        // The palm is broad: over the back it hides as much of the rat as over the face.
        cost += 1.6 * smooth(0.09, 0.03, near) + 0.9 * smooth(0.09, 0.04, apart(p, shot.at, needs.arm.hand));
      }
      for (let k = -1; k <= 1; k++) {
        q.copy(shot.at).addScaledVector(shot.facing, k * 0.06);
        cost += this.hidden(p, q, boxes);
      }
      // Something big right in front spoils the picture even when the rat can be seen past it.
      const w = this.width.x * 0.33;
      for (let k = -1; k <= 1; k++) {
        q.set(shot.at.x, shot.at.y + (k ? 0.02 : (0.7 * w) / aspect), shot.at.z + k * w);
        cost += 0.45 * this.hidden(p, q, boxes);
      }
      q.set(shot.at.x + 0.05, shot.at.y - 0.03, shot.at.z);
      cost += 0.6 * this.hidden(p, q, boxes);
      if (cost < best) {
        best = cost;
        which = i;
      }
    }
    return which;
  }
  /** 1 when something solid stands between two points. What the rat itself sits in or on does not count. */
  private hidden(from: Vector3, to: Vector3, boxes: readonly Box[]): number {
    for (const b of boxes) {
      if (dist3(b, to.x, to.y, to.z) < 0.012) continue;
      for (let i = 0; i < 14; i++) {
        const t = i / 14;
        if (dist3(b, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t) < 0.008) return 1;
      }
    }
    return 0;
  }
}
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
/** Whether one of the thick level bars of the front lies across the line from the eye to a point: round the doorway and in its door, or in the wire beside it. */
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
/** How far a point is from the line of sight, before what is looked at. */
function apart(eye: Vector3, to: Vector3, p: Vector3): number {
  const vx = to.x - eye.x,
    vy = to.y - eye.y,
    vz = to.z - eye.z,
    t = clamp(((p.x - eye.x) * vx + (p.y - eye.y) * vy + (p.z - eye.z) * vz) / (vx * vx + vy * vy + vz * vz || 1), 0, 1);
  return Math.hypot(eye.x + vx * t - p.x, eye.y + vy * t - p.y, eye.z + vz * t - p.z);
}
/** Widest angle of view, top to bottom, that still looks natural this near. */
const most = (aspect: number): number => fovFor(54, aspect, 1.2, 80);
