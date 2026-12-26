import type { GameState, PlacedItem, Rat } from '../core/types';
import { CAGE, D, isLoose } from './kinds';
import type { Placed } from './layout';
import { box, distXZ, lx, lz } from './shapes';

/** Is a rat at this place on the thing, in it or on its roof? One that stands beside it to eat, drink or gnaw is not. */
export function isAboard(p: Placed, x: number, y: number, z: number): boolean {
  if (p.kind === 'hammock') return distXZ(p.boxes[0]!, x, z) < 0.03 && Math.abs(y - p.y + D.hammock.sag / 2) < 0.07;
  return p.boxes.some(b => y > b.y - b.hy - 0.012 && y < b.y + b.hy + 0.07 && distXZ(b, x, z) < 0.03);
}
export function aboard(p: Placed, state: GameState): Rat[] {
  return Object.values(state.rats).filter(r => r.where === p.item.zone && isAboard(p, ...r.pos));
}
/** Where one knocks on it (a ball has nothing solid, see `Placed`). */
export const topOf = ({ y, boxes: [b] }: Placed): number => (b ? b.y + b.hy : y + 2 * D.ball.r);
/** Loose things that lie in a nest box, and go where it goes. */
export function within(it: PlacedItem, items: readonly PlacedItem[]): PlacedItem[] {
  if (it.kind !== 'nestBox') return [];
  const b = box(it.x, 0, it.z, D.nest.x / 2, 1, D.nest.z / 2, it.yaw);
  return items.filter(i => i.zone === it.zone && isLoose(i.kind) && distXZ(b, i.x, i.z) < 0);
}
interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** Where something in a box is when the box has gone from one place to another. */
export function along(from: Pose, to: Pose, i: Pose): Pose {
  const dx = i.x - from.x,
    dz = i.z - from.z,
    c = Math.cos(from.yaw),
    s = Math.sin(from.yaw),
    u = dx * c - dz * s,
    w = dx * s + dz * c;
  return { x: lx(to.x, to.yaw, u, w), y: i.y + to.y - from.y, z: lz(to.z, to.yaw, u, w), yaw: i.yaw + to.yaw - from.yaw };
}

const BESIDE = 0.06;
const roomFor = (x: number, z: number): boolean => Math.min(x - CAGE.x0, CAGE.x1 - x, z - CAGE.z0, CAGE.z1 - z) > 0.04;
/** The free spot on the ground beside a thing that is nearest to someone on it or in it at (x, z), and clear of where it `goes`. */
export function wayDown(p: Placed, others: readonly Placed[], x: number, z: number, goes?: Placed): [number, number] {
  // Its foot in its own frame.
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const b of p.boxes) {
    const u = (b.x - p.x) * b.c - (b.z - p.z) * b.s,
      w = (b.x - p.x) * b.s + (b.z - p.z) * b.c;
    x0 = Math.min(x0, u - b.hx);
    x1 = Math.max(x1, u + b.hx);
    z0 = Math.min(z0, w - b.hz);
    z1 = Math.max(z1, w + b.hz);
  }
  const [mu, mw, hu, hw] = [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + BESIDE, (z1 - z0) / 2 + BESIDE];
  let best = Infinity;
  const to: [number, number] = [lx(p.x, p.yaw, mu, mw + hw), lz(p.z, p.yaw, mu, mw + hw)];
  const ground = p.item.zone === 'cage' && p.y < CAGE.y + CAGE.storey ? CAGE.y : p.y;
  // Round it, always the same distance from its sides; farther off where there is no room as near.
  for (const more of [0, 0.06, 0.12]) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI;
      const reach = Math.min(hu / Math.abs(Math.sin(a) || 1e-6), hw / Math.abs(Math.cos(a) || 1e-6)) + more;
      const sx = lx(p.x, p.yaw, mu + Math.sin(a) * reach, mw + Math.cos(a) * reach);
      const sz = lz(p.z, p.yaw, mu + Math.sin(a) * reach, mw + Math.cos(a) * reach);
      const far = Math.hypot(sx - x, sz - z);
      if (far >= best || (p.item.zone === 'cage' && !roomFor(sx, sz))) continue;
      const taken = (o: Placed, near: number): boolean => o.boxes.some(b => b.y - b.hy < ground + 0.09 && distXZ(b, sx, sz) < near);
      if ((goes && taken(goes, 0.06)) || others.some(o => o.item !== p.item && o.item.zone === p.item.zone && taken(o, 0.04))) continue;
      best = far;
      [to[0], to[1]] = [sx, sz];
    }
    if (best < Infinity) break;
  }
  return to;
}
