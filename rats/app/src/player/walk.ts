/** Walking: soft starts and stops, a quiet step rhythm, crouching, and care for whoever runs about on the floor. */
import { Vector3 } from 'three';
import type { Bus, Minds, RoomMap, SurfaceKind } from '../core/types';
import { BODY_R, planOf, slide, standable, type Plan } from './collide';
import { Ease } from './ease';
import { smooth } from './rig';

export const EYE = 1.62,
  EYE_LOW = 0.92;
const WALK = 1.25,
  HURRY = 1.95,
  SLOW = 0.85,
  LOW = 0.65,
  STRIDE = 0.68,
  HALF_PI = Math.PI / 2;
/** The soft rug between bed and TV, where steps are quiet. */
const RUG = { x0: -1.55, x1: 1.08, z0: -1.1, z1: 0.53 };
/** 1/s: how firmly the head is carried. When a wall stops the feet it still goes a few centimetres on and comes back. */
const NECK = 9;
/** Nobody is ever trodden on: feet stop this far from the middle of a rat. */
const TOES = 0.3,
  CARE = 0.75;

export interface Steps {
  /** right and forward, -1..1 */ x: number;
  z: number;
  hurry: boolean;
  low: boolean;
  /** eye height wanted for the moment, 0 = as one stands */ eye?: number;
  /** what the eyes stay with while they sink or rise */ watch?: Vector3;
  /** both hands full */ laden: boolean;
}

export class Walker {
  /** Under the feet. */
  readonly pos = new Vector3();
  yaw = 0;
  pitch = 0;
  readonly plan: Plan;
  private readonly rise = new Ease(EYE);
  speed = 0;
  private vx = 0;
  private vz = 0;
  private travelled = 0;
  private sway = 0;
  private breath = 0;
  private side = 1;
  /** Where the head is beside the feet, and how fast it moves against them. */
  private readonly nod = { x: 0, z: 0, vx: 0, vz: 0 };

  constructor(
    map: RoomMap,
    private readonly bus: Bus,
  ) {
    this.plan = planOf(map);
    this.pos.y = map.floorY;
  }

  /** Standing or crouched, or on the way. */
  get height(): number {
    return this.rise.x;
  }
  set height(y: number) {
    this.rise.set(y);
  }

  stand(x: number, z: number): void {
    const s = standable(this.plan, x, z);
    this.pos.x = s.x;
    this.pos.z = s.z;
    this.vx = this.vz = this.speed = 0;
    this.nod.x = this.nod.z = this.nod.vx = this.nod.vz = 0;
  }

  look(dx: number, dy: number): void {
    this.yaw -= dx;
    if (Math.abs(this.yaw) > Math.PI) this.yaw -= Math.sign(this.yaw) * Math.PI * 2;
    this.pitch = Math.max(-HALF_PI + 0.06, Math.min(HALF_PI - 0.2, this.pitch - dy));
  }

  move(dt: number, s: Steps, minds: Minds): void {
    const want = s.eye || (s.low ? EYE_LOW : EYE),
      was = this.height;
    this.rise.to(want, 0.85, dt);
    // The head tips along, so that what one looks at stays where it is in the view, less and less as one turns away or walks past it.
    if (s.watch && was !== this.height) {
      const dx = s.watch.x - this.pos.x,
        dz = s.watch.z - this.pos.z,
        r = Math.hypot(dx, dz),
        d = Math.max(0.35, r),
        y = s.watch.y - this.pos.y,
        ahead = Math.max(smooth(0.35, 0.65, (-dx * Math.sin(this.yaw) - dz * Math.cos(this.yaw)) / Math.max(r, 1e-6)), smooth(0.3, 0.15, r));
      this.look(0, (Math.atan2(y - was, d) - Math.atan2(y - this.height, d)) * ahead);
    }
    const len = Math.max(1, Math.hypot(s.x, s.z)),
      top = s.low ? LOW : s.laden ? SLOW : s.hurry ? HURRY : WALK,
      sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    let wx = ((s.x * cos - s.z * sin) / len) * top,
      wz = ((-s.x * sin - s.z * cos) / len) * top;
    // Rats on the floor: go gently near them, and never toward one that is right at your feet.
    for (const rt of minds.runtimes.values()) {
      if (rt.rat.where !== 'floor') continue;
      const dx = rt.body.pos.x - this.pos.x,
        dz = rt.body.pos.z - this.pos.z,
        d = Math.hypot(dx, dz);
      if (d > CARE || d < 1e-4) continue;
      const near = (wx * dx + wz * dz) / d;
      if (near <= 0) continue;
      const keep = Math.max(0, (d - TOES) / (CARE - TOES)),
        cut = near * (1 - keep);
      wx -= (dx / d) * cut;
      wz -= (dz / d) * cut;
      if (d < TOES + 0.03) {
        const v = (this.vx * dx + this.vz * dz) / d;
        if (v > 0) {
          this.vx -= (dx / d) * v;
          this.vz -= (dz / d) * v;
        }
      }
    }
    const k = 1 - Math.exp(-dt * (wx || wz ? 7.5 : 10));
    this.vx += (wx - this.vx) * k;
    this.vz += (wz - this.vz) * k;
    if (Math.abs(this.vx) + Math.abs(this.vz) < 1e-3) {
      this.vx = this.vz = 0;
    }
    const x = this.pos.x,
      z = this.pos.z;
    if (this.vx || this.vz) slide(this.plan, this.pos, this.vx * dt, this.vz * dt, BODY_R);
    // What a wall took away is gone: no pushing on against it, no lurch when it ends.
    if (dt > 0) {
      const ax = (this.pos.x - x) / dt,
        az = (this.pos.z - z) / dt,
        n = this.nod,
        e = Math.exp(-NECK * dt),
        // (Only what was really under way is stopped: one who goes on pushing against a wall stands still.)
        hit = Math.min(1, this.speed / (Math.hypot(this.vx, this.vz) || 1));
      n.vx += (this.vx - ax) * hit;
      n.vz += (this.vz - az) * hit;
      const px = (n.vx + NECK * n.x) * dt,
        pz = (n.vz + NECK * n.z) * dt;
      n.vx = (n.vx - NECK * px) * e;
      n.vz = (n.vz - NECK * pz) * e;
      n.x = (n.x + px) * e;
      n.z = (n.z + pz) * e;
      this.vx += (ax - this.vx) * 0.6;
      this.vz += (az - this.vz) * 0.6;
      this.speed = Math.hypot(ax, az);
    }
    this.travelled += this.speed * dt;
    this.sway += (Math.min(1, this.speed / WALK) - this.sway) * (1 - Math.exp(-dt * 6));
    this.breath += dt;
    const stride = STRIDE * (s.low ? 0.7 : 1);
    if (this.travelled > stride) {
      this.travelled -= stride;
      this.side = -this.side;
      this.footfall(s.low);
    }
    if (this.speed < 0.05) this.travelled = Math.min(this.travelled, stride * 0.45);
  }

  private footfall(low: boolean): void {
    const { x, y, z } = this.pos,
      rug = x > RUG.x0 && x < RUG.x1 && z > RUG.z0 && z < RUG.z1,
      surface: SurfaceKind = rug ? 'rug' : 'floor';
    this.bus.emit('sound', {
      id: 'footfall',
      pos: [x, y, z],
      gain: (0.25 + 0.4 * Math.min(1.5, this.speed / WALK)) * (low ? 0.45 : 1),
      pitch: this.side > 0 ? 1 : 0.96,
      surface,
    });
  }

  /** Where the eyes are; `still` leaves out all motion that does not come from the player. */
  eye(out: Vector3, still: boolean): Vector3 {
    out.set(this.pos.x + this.nod.x, this.pos.y + this.height, this.pos.z + this.nod.z);
    if (still) return out;
    const p = (this.travelled / STRIDE) * Math.PI,
      w = Math.min(1, this.sway),
      across = this.side * Math.sin(p) * 0.0055 * w;
    out.y += (Math.abs(Math.sin(p)) - 0.6) * 0.011 * w + Math.sin(this.breath * 1.45) * 0.0016;
    out.x += Math.cos(this.yaw) * across;
    out.z -= Math.sin(this.yaw) * across;
    return out;
  }
}
