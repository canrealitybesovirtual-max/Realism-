/**
 * What hides a rat from the eye. Things in the cage are hollow: a rat in the wheel is seen from its open side and one in the nest box through the
 * doorway, so a line of sight is tested against thin shells with their openings, not against the solid blocks that keep hands and paws out.
 */
import { Vector3 } from 'three';
import type { ItemKind, RatRuntime, RatView } from '../core/types';
import { CAGE, D } from '../world/kinds';
import type { Placed } from '../world/layout';
import { LID } from '../world/lid';
import { dist3, type Box } from '../world/shapes';
import { hammockSag } from '../world/surfaces';
import type { CageSpace } from './reach';

/** Points of a rat that count, and for how much: between the ears, nose, shoulders, middle, rump. */
export const PARTS = [0.32, 0.18, 0.2, 0.18, 0.12] as const;
/** The head alone is worth this much. */
export const FACE = PARTS[0] + PARTS[1];
/** Where the doorway of the nest box ends at the top and begins above its foot. */
const SILL = 0.012;
/** Of a rat lying in front of another the camera sees this much of a ball. */
const BULK = 0.03;
/** This near its doorway a face can be seen. */
const PEEK = 0.075;

interface Hollow {
  readonly kind: ItemKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly c: number;
  readonly s: number;
  /** A nest box with its roof up. */ readonly open: boolean;
}

/** Fills in where the parts of a rat are. */
export function partsOf(rt: RatRuntime, view: RatView | undefined, out: readonly Vector3[]): void {
  const { pos, up, fwd } = rt.body,
    s = rt.morph.scale;
  if (view) {
    view.headPos(out[0]!);
    view.mouthPos(out[1]!);
  } else {
    out[0]!
      .copy(pos)
      .addScaledVector(fwd, 0.07 * s)
      .addScaledVector(up, 0.04 * s);
    out[1]!
      .copy(pos)
      .addScaledVector(fwd, 0.1 * s)
      .addScaledVector(up, 0.03 * s);
  }
  out[2]!
    .copy(pos)
    .addScaledVector(fwd, 0.035 * s)
    .addScaledVector(up, 0.042 * s);
  out[3]!
    .copy(pos)
    .addScaledVector(fwd, -0.01 * s)
    .addScaledVector(up, 0.045 * s);
  out[4]!
    .copy(pos)
    .addScaledVector(fwd, -0.055 * s)
    .addScaledVector(up, 0.035 * s);
}

export class Sight {
  private hollows: Hollow[] = [];
  private solids: Box[] = [];
  private seen: readonly Placed[] | null = null;
  /** From which end of the cage one looks into the wheel and the doorways: 1 toward the TV wall, -1 toward the desk. */
  side = 1;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly eye = new Vector3();
  private readonly door = new Vector3();

  sync(space: CageSpace): void {
    if (space.placed === this.seen) return;
    this.seen = space.placed;
    const own = new Set<string>();
    this.hollows = [];
    let side = 0.1;
    for (const p of space.placed) {
      if (p.kind !== 'wheel' && p.kind !== 'tunnel' && p.kind !== 'nestBox' && p.kind !== 'hammock') continue;
      own.add(p.item.id);
      this.hollows.push({ kind: p.kind, x: p.x, y: p.y, z: p.z, c: Math.cos(p.yaw), s: Math.sin(p.yaw), open: !!p.item.lid });
      if (p.kind === 'wheel' || p.kind === 'nestBox') side += Math.cos(p.yaw) * (p.kind === 'wheel' ? 2 : 1);
    }
    this.side = Math.sign(side);
    this.solids = space.boxes.filter(b => !own.has(b.id));
  }

  /** Whether something stands between two points. What the second one lies in or on does not count, unless it is hollow; a band only counts before a `face`. */
  blocked(from: Vector3, to: Vector3, face = true): boolean {
    for (const h of this.hollows) if (this.shell(h, from, to, face)) return true;
    for (const b of this.solids) if (crosses(b, from, to) && dist3(b, to.x, to.y, to.z) > 0.012) return true;
    return false;
  }
  /** 0..1 how much of a rat is seen from a point. `others`: backs and heads of the whole company, itself included; `n`: only the first so many parts. */
  share(from: Vector3, parts: readonly Vector3[], others: readonly Vector3[] | null = null, n: number = PARTS.length): number {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const p = parts[i]!;
      if (!this.blocked(from, p, i < 2) && !(others && crowded(from, p, parts, others))) sum += PARTS[i]!;
    }
    return sum;
  }
  /** The best that can be had of a rat from in front of the cage. Of one in its hide only the face counts: nobody cares to watch a rump in a box. */
  best(rt: RatRuntime, parts: readonly Vector3[], top: number): number {
    const mid = parts[2]!,
      hides = this.mouth(rt.body.pos, this.door, this.eye),
      n = hides ? 2 : PARTS.length;
    // Farther back in the dark there is nothing to see, even with a free line to it.
    if (hides && parts[0]!.distanceTo(this.door) > PEEK) return 0;
    let most = 0;
    for (let i = -2; i <= 2; i++)
      for (let j = 0; j < 2; j++) {
        const yaw = i * 0.42,
          pitch = j ? 0.62 : 0.25,
          d = Math.min(1.1, (CAGE.x1 + 0.1 - mid.x) / Math.cos(yaw));
        this.eye.set(
          mid.x + d * Math.cos(yaw),
          Math.min(top - 0.03, mid.y + d * Math.tan(pitch)),
          Math.max(CAGE.z0 - 0.1, Math.min(CAGE.z1 + 0.1, mid.z + d * Math.sin(yaw))),
        );
        const s = this.share(this.eye, parts, null, n);
        if (s > (n > 2 ? 0.99 : FACE - 0.01)) return s;
        if (s > most) most = s;
      }
    return most;
  }

  /** In the nest box or the tunnel. */
  within(rt: RatRuntime): boolean {
    return this.mouth(rt.body.pos, this.a, this.b);
  }
  /** The way out of the hide a point is in: where, and which way it looks. False when the point is in no hide. */
  mouth(p: Vector3, at: Vector3, out: Vector3): boolean {
    for (const h of this.hollows) {
      if (h.kind !== 'nestBox' && h.kind !== 'tunnel') continue;
      const x = (p.x - h.x) * h.c - (p.z - h.z) * h.s,
        z = (p.x - h.x) * h.s + (p.z - h.z) * h.c,
        y = p.y - h.y,
        nest = h.kind === 'nestBox',
        half = nest ? D.nest.z / 2 : D.tunnel.len / 2;
      if (Math.abs(z) > half || y < -0.02 || y > (nest ? D.nest.h : D.tunnel.r * 2) || Math.abs(x) > (nest ? D.nest.x / 2 : D.tunnel.r)) continue;
      // The tube has two ends: the one that looks more toward the room, or else the nearer one.
      const way = nest ? 1 : Math.abs(h.s) > 0.35 ? Math.sign(h.s) : Math.sign(z) || 1,
        u = nest ? D.nest.holeX : 0,
        w = half * way;
      at.set(h.x + u * h.c + w * h.s, h.y + 0.045, h.z - u * h.s + w * h.c);
      out.set(h.s * way, 0, h.c * way);
      return true;
    }
    return false;
  }

  /** The line cut by the walls of a hollow thing, in the frame of the thing. */
  private shell(h: Hollow, from: Vector3, to: Vector3, face: boolean): boolean {
    const a = local(h, from, this.a),
      b = local(h, to, this.b);
    if (h.kind === 'nestBox') return house(a, b, h.open);
    if (h.kind === 'hammock') return cloth(a, b) || (face && strap(a, b));
    if (h.kind === 'tunnel') return pipe(a, b, D.tunnel.r, D.tunnel.r - 0.003, -D.tunnel.len / 2, D.tunnel.len / 2);
    const { hub, r, w, back } = D.wheel;
    return pipe(a, b, hub, r + 0.002, -w / 2, w / 2) || disc(a, b, hub, r + 0.004, -w / 2 - 0.003) || disc(a, b, hub * 0.5, 0.045, 0.008 - back);
  }
}

function local(h: Hollow, p: Vector3, out: Vector3): Vector3 {
  const x = p.x - h.x,
    z = p.z - h.z;
  return out.set(x * h.c - z * h.s, p.y - h.y, x * h.s + z * h.c);
}
/** Through the wall of a tube along Z with its axis at height `y`. */
function pipe(a: Vector3, b: Vector3, y: number, r: number, z0: number, z1: number): boolean {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    k = dx * dx + dy * dy;
  if (k < 1e-9) return false;
  const h = (a.x * dx + (a.y - y) * dy) / k,
    c = (a.x * a.x + (a.y - y) * (a.y - y) - r * r) / k,
    q = h * h - c;
  if (q <= 0) return false;
  const root = Math.sqrt(q);
  for (let i = -1; i < 2; i += 2) {
    const t = -h + i * root,
      z = a.z + (b.z - a.z) * t;
    if (t > 0 && t < 1 && z > z0 && z < z1) return true;
  }
  return false;
}
/** Through a round pane across Z. */
function disc(a: Vector3, b: Vector3, y: number, r: number, z: number): boolean {
  const t = (z - a.z) / (b.z - a.z || 1e-9);
  return t > 0 && t < 1 && Math.hypot(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - y) < r;
}
/** Through the panels of the nest box, but for its doorway; its roof lies on it or stands up behind it. */
function house(a: Vector3, b: Vector3, open: boolean): boolean {
  const { x: X, z: Z, h, holeX, holeW, holeH } = D.nest;
  for (let i = -1; i < 2; i += 2) {
    const tx = (i * X * 0.5 - a.x) / (b.x - a.x || 1e-9),
      tz = (i * Z * 0.5 - a.z) / (b.z - a.z || 1e-9);
    if (tx > 0 && tx < 1) {
      const y = a.y + (b.y - a.y) * tx;
      if (y > 0 && y < h && Math.abs(a.z + (b.z - a.z) * tx) < Z / 2) return true;
    }
    if (tz > 0 && tz < 1) {
      const y = a.y + (b.y - a.y) * tz,
        x = a.x + (b.x - a.x) * tz;
      if (open && i < 0 && y >= h && y < h + LID.deep && Math.abs(x) < LID.half) return true;
      const side = Math.abs(x - holeX);
      if (y <= 0 || y >= h || Math.abs(x) >= X / 2) continue;
      // The doorway is round at the top.
      const arch = SILL + holeH - holeW / 2,
        hole = i > 0 && y > SILL && side < holeW / 2 && (y < arch || Math.hypot(side, y - arch) < holeW / 2);
      if (!hole) return true;
    }
  }
  if (open) return false;
  const t = (h - a.y) / (b.y - a.y || 1e-9);
  return t > 0 && t < 1 && Math.abs(a.x + (b.x - a.x) * t) < X / 2 && Math.abs(a.z + (b.z - a.z) * t) < Z / 2;
}
/** Through the sagging cloth of the hammock: some of the line lies above it and some below. */
function cloth(a: Vector3, b: Vector3): boolean {
  const { x: X, z: Z, sag } = D.hammock;
  if (Math.min(a.y, b.y) > 0.01 || Math.max(a.y, b.y) < -sag - 0.02) return false;
  let above = false,
    below = false;
  for (let i = 0; i <= FINE; i++) {
    // Closer together toward the far end, where the thing looked at is.
    const t = 1 - (i / FINE) ** 2,
      u = (a.x + (b.x - a.x) * t) / X,
      v = (a.z + (b.z - a.z) * t) / Z;
    if (Math.abs(u) > 0.5 || Math.abs(v) > 0.5) continue;
    const y = a.y + (b.y - a.y) * t + hammockSag(u + 0.5, v + 0.5);
    above ||= y > 0.006;
    below ||= y < -0.006;
  }
  return above && below;
}
const FINE = 24;
/** Past one of the four straps it hangs by, as wide as such a band looks near the lens. */
function strap(a: Vector3, b: Vector3): boolean {
  const { x: X, z: Z, drop } = D.hammock,
    dx = b.x - a.x,
    dz = b.z - a.z,
    k = dx * dx + dz * dz;
  if (k < 1e-9 || Math.max(a.y, b.y) < 0 || Math.min(a.y, b.y) > drop) return false;
  for (let i = -1; i < 2; i += 2)
    for (let j = -1; j < 2; j += 2) {
      const x = (i * X) / 2 - a.x,
        z = (j * Z) / 2 - a.z,
        t = (x * dx + z * dz) / k,
        y = a.y + (b.y - a.y) * t;
      // (Not the one it leans on itself.)
      if (t > 0 && t < 1 && y > 0 && y < drop && Math.abs(x * dz - z * dx) < BAND * Math.sqrt(k)) return true;
    }
  return false;
}
const BAND = 0.012;
/** Whether a line passes through a solid box. */
function crosses(b: Box, p: Vector3, q: Vector3): boolean {
  const ax = (p.x - b.x) * b.c - (p.z - b.z) * b.s,
    az = (p.x - b.x) * b.s + (p.z - b.z) * b.c,
    bx = (q.x - b.x) * b.c - (q.z - b.z) * b.s,
    bz = (q.x - b.x) * b.s + (q.z - b.z) * b.c;
  let t0 = 0,
    t1 = 1;
  for (let i = 0; i < 3; i++) {
    const a = i === 0 ? ax : i === 1 ? p.y - b.y : az,
      d = (i === 0 ? bx : i === 1 ? q.y - b.y : bz) - a,
      // Blurred as they are near the lens, thin things hide more than their own width.
      half = Math.max(0.013, i === 0 ? b.hx : i === 1 ? b.hy : b.hz);
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(a) > half) return false;
      continue;
    }
    const u = (-half - a) / d,
      v = (half - a) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}
/** Another rat lies across the line, nearer than the one looked at. */
function crowded(eye: Vector3, to: Vector3, own: readonly Vector3[], others: readonly Vector3[]): boolean {
  const dx = to.x - eye.x,
    dy = to.y - eye.y,
    dz = to.z - eye.z,
    k = dx * dx + dy * dy + dz * dz,
    mid = own[3]!,
    head = own[0]!;
  for (const o of others) {
    if (o.distanceToSquared(mid) < 0.0016 || o.distanceToSquared(head) < 0.0004) continue;
    const t = ((o.x - eye.x) * dx + (o.y - eye.y) * dy + (o.z - eye.z) * dz) / k;
    if (t < 0.1 || t > 0.97) continue;
    if (Math.hypot(eye.x + dx * t - o.x, eye.y + dy * t - o.y, eye.z + dz * t - o.z) < BULK) return true;
  }
  return false;
}
