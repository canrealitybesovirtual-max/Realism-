import type { Vector3 } from 'three';
import type { GameState, Housing, Rat } from '../core/types';
import { CAGE, D } from './kinds';
import { cageParts, type Placed } from './layout';
import { box, dist3, distXZ, lx, lz, type Box } from './shapes';

/** The roof of a nest box is hinged along the top of its back wall: here is how it moves, and when it can. Own frame of the box. */
const { x: X, z: Z, h: H } = D.nest;
export const LID = {
  /** Hinge line. */
  y: H,
  z: -Z / 2,
  /** From the hinge to its front edge, and half its width. */
  deep: Z + 0.006,
  half: X / 2 + 0.006,
} as const;
const STRAIGHT = Math.PI / 2;
/** Leans back this far past upright where there is room. */
const LEAN = 0.16;

/** How far (radians) the roof swings open where the box stands: upright, and leaning back a little if nothing is behind it. */
export function lidSwing(p: Placed): number {
  if (p.item.zone !== 'cage') return STRAIGHT + LEAN;
  let room = LID.deep;
  for (const u of [-LID.half, LID.half]) {
    const x = lx(p.x, p.yaw, u, LID.z);
    const z = lz(p.z, p.yaw, u, LID.z);
    const dx = -Math.sin(p.yaw);
    const dz = -Math.cos(p.yaw);
    if (Math.abs(dx) > 0.05) room = Math.min(room, ((dx > 0 ? CAGE.x1 : CAGE.x0) - x) / dx);
    if (Math.abs(dz) > 0.05) room = Math.min(room, ((dz > 0 ? CAGE.z1 : CAGE.z0) - z) / dz);
  }
  return STRAIGHT + Math.min(LEAN, Math.asin(Math.max(0, room - 0.004) / LID.deep));
}

/** Middle of the front edge of the roof when it stands open by this angle. */
export function lidEdge(p: Placed, angle: number, out: Vector3): Vector3 {
  const w = LID.z + Math.cos(angle) * LID.deep;
  return out.set(lx(p.x, p.yaw, 0, w), p.y + LID.y + Math.sin(angle) * LID.deep, lz(p.z, p.yaw, 0, w));
}

/** Who sits on the roof. */
export function onLid(p: Placed, state: GameState): Rat | null {
  for (const id in state.rats) {
    const r = state.rats[id]!;
    if (r.where !== p.item.zone) continue;
    const dx = r.pos[0] - p.x;
    const dz = r.pos[2] - p.z;
    const u = Math.abs(dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw));
    const w = Math.abs(dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw));
    const up = r.pos[1] - p.y - H;
    if (u < X / 2 + 0.03 && w < Z / 2 + 0.03 && up > -0.03 && up < 0.12) return r;
  }
  return null;
}
/** The free spot on the ground beside the box that is nearest to someone on its roof at (x, z). */
export function wayDown(p: Placed, others: readonly Placed[], x: number, z: number): [number, number] {
  let best = Infinity;
  const to: [number, number] = [lx(p.x, p.yaw, 0, Z / 2 + BESIDE), lz(p.z, p.yaw, 0, Z / 2 + BESIDE)];
  for (let k = 0; k < 24; k++) {
    // Round the box, always the same distance from its walls.
    const a = (k / 24) * 2 * Math.PI;
    const reach = Math.min((X / 2 + BESIDE) / Math.abs(Math.sin(a) || 1e-6), (Z / 2 + BESIDE) / Math.abs(Math.cos(a) || 1e-6));
    const sx = lx(p.x, p.yaw, Math.sin(a) * reach, Math.cos(a) * reach);
    const sz = lz(p.z, p.yaw, Math.sin(a) * reach, Math.cos(a) * reach);
    const far = Math.hypot(sx - x, sz - z);
    if (far >= best || (p.item.zone === 'cage' && !roomFor(sx, sz))) continue;
    if (others.some(o => o !== p && o.item.zone === p.item.zone && o.boxes.some(b => b.y - b.hy < p.y + 0.06 && distXZ(b, sx, sz) < 0.04))) continue;
    best = far;
    [to[0], to[1]] = [sx, sz];
  }
  return to;
}
const BESIDE = 0.06;
const roomFor = (x: number, z: number): boolean => Math.min(x - CAGE.x0, CAGE.x1 - x, z - CAGE.z0, CAGE.z1 - z) > 0.04;

/** What is in the way of the roof, in a plain sentence, or null. */
export function lidStuck(p: Placed, others: readonly Placed[], h: Housing): string | null {
  const near: Box[] = others.filter(o => o !== p && o.item.zone === p.item.zone && o.kind !== 'waterBottle').flatMap(o => o.boxes);
  for (const o of others)
    if (o.kind === 'hammock' && o.item.zone === p.item.zone) near.push(box(o.x, o.y, o.z, D.hammock.x / 2, 0.03, D.hammock.z / 2, o.yaw));
  if (p.item.zone === 'cage') near.push(...cageParts(h));
  const most = lidSwing(p);
  for (let i = 1; i <= 6; i++) {
    const a = (most * i) / 6;
    for (const far of [0.5, 0.8, 1])
      for (let k = -2; k <= 2; k++) {
        const w = LID.z + Math.cos(a) * LID.deep * far;
        const y = p.y + LID.y + Math.sin(a) * LID.deep * far;
        const x = lx(p.x, p.yaw, (k / 2) * LID.half, w);
        const z = lz(p.z, p.yaw, (k / 2) * LID.half, w);
        if (y > p.top - 0.004 || near.some(b => dist3(b, x, y, z) < 0.004))
          return 'There is no room to lift the lid: something is in the way above it.';
      }
  }
  return null;
}

/** See `World.nestView`. */
export function viewInto(p: Placed, at: Vector3, from: Vector3): void {
  at.set(lx(p.x, p.yaw, -0.02, 0), p.y + 0.02, lz(p.z, p.yaw, -0.02, 0));
  // Past the front wall, steep enough to see the floor over its edge.
  from.set(Math.sin(p.yaw) * 0.5, 1, Math.cos(p.yaw) * 0.5).normalize();
}

/** While the roof is up nobody can stand on it: a thin block over the box, for finding ways only. */
export const openTop = (p: Placed): Box => box(p.x, p.y + H + 0.012, p.z, X / 2, 0.012, Z / 2, p.yaw, `${p.item.id} open`);
