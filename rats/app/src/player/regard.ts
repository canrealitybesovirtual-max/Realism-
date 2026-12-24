/** Eyes that rest on a rat beside one: they turn to it and go gently after it, until one looks or walks elsewhere oneself. */
import { Vector3 } from 'three';
import type { RatId } from '../core/types';
import type { Ctx } from './ctx';
import { clamp, facing, wrap, type View } from './rig';

/** Beside one, m; beyond the second it has gone its own way. */
const BESIDE = 1.7,
  GONE = 2.6;
/** It may wander this far from the middle of the view before the eyes go after it, rad. */
const ROOM = 0.07;
/** How briskly they do (1/s), and at most (rad/s). */
const PACE = 3.2,
  MOST = 1.5;
/** Pixels of dragging that mean it, rather than a hand resting on the mouse. */
const MEANT = 14;
const to: View = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 };

export class Regard {
  private id: RatId | null = null;
  private yaw = 0;
  private pitch = 0;
  private pushed = 0;

  get on(): boolean {
    return this.id !== null;
  }
  begin(id: RatId | null): void {
    this.id = id;
    this.yaw = this.pitch = this.pushed = 0;
  }
  /** Who is out here beside a point: the chosen one, else the nearest. */
  beside({ minds, selected }: Ctx, p: Vector3): RatId | null {
    let who: RatId | null = null,
      least = BESIDE;
    for (const [id, { rat, body }] of minds().runtimes) {
      if (rat.where !== 'bed' && rat.where !== 'floor' && rat.where !== 'desk') continue;
      const d = body.pos.distanceTo(p);
      if (d >= (id === selected ? BESIDE : least)) continue;
      who = id;
      least = id === selected ? 0 : d;
    }
    return who;
  }
  update(dt: number, c: Ctx, eye: Vector3): void {
    const { input, walker } = c,
      rt = this.id && c.minds().runtimes.get(this.id);
    if (!rt) return;
    this.pushed = Math.max(0, this.pushed + Math.abs(input.drag.x) + Math.abs(input.drag.y) - 20 * dt);
    const { where } = rt.rat;
    if (
      this.pushed > MEANT ||
      input.x ||
      input.z ||
      where === 'cage' ||
      where === 'hand' ||
      where === 'shoulder' ||
      rt.body.pos.distanceTo(eye) > GONE
    )
      return this.begin(null);
    facing(to, eye, rt.body.pos);
    const go = (v: number, off: number): number => clamp(v + (PACE * PACE * (off - clamp(off, -ROOM, ROOM)) - 2 * PACE * v) * dt, -MOST, MOST);
    // (Right below, the way it turns means little.)
    this.yaw = go(this.yaw, wrap(to.yaw - walker.yaw) * Math.min(1, 1.6 * Math.cos(to.pitch)));
    this.pitch = go(this.pitch, to.pitch - walker.pitch);
    walker.look(-this.yaw * dt, -this.pitch * dt);
  }
}
