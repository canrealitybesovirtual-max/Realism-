/** Placing rules for the plans on the laptop. They are the world's own (`Layout`), so what the plan shows is where things end up. */
import type { GameState, ItemKind, PlacedItem } from '../core/types';
import { Layout, type Grounds, type Placed } from '../world/layout';

/** The cage and the maze board carry their own floors; ground height maps are only read for the room. */
const rules = new Layout({} as Grounds);

export interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
const pose = (p: Placed): Spot => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw });
const beside = (s: GameState, skip: string | null) =>
  rules.all(
    s.items.filter(i => i.zone === 'cage' && i.id !== skip).map(i => ({ ...i })),
    s.housing,
  );

/** The nearest pose in the cage where this thing fits beside everything else, or null when there is no room. */
export function fitInCage(s: GameState, kind: ItemKind, variant: number, at: Spot, skip: string | null): Spot | null {
  const it: PlacedItem = { id: skip ?? 'new', kind, zone: 'cage', ...at, wear: 0, amount: 0, variant },
    p = rules.settle(it, s.housing, beside(s, skip));
  return p && pose(p);
}

const REACH = 0.16,
  STEP = Math.PI / 4;
/** The next eighth of a turn that fits, nudged up to a hand's width aside when it has to be. */
export function turnInCage(s: GameState, it: PlacedItem): Spot | null {
  const others = beside(s, it.id);
  for (let k = 1; k < 8; k++)
    for (let r = 0; r <= REACH; r += 0.02)
      for (let i = 0, n = r ? 12 : 1; i < n; i++) {
        const a = (i / n) * Math.PI * 2,
          yaw = (it.yaw + k * STEP) % (Math.PI * 2);
        const p = rules.settle({ ...it, x: it.x + Math.cos(a) * r, z: it.z + Math.sin(a) * r, yaw }, s.housing, others);
        // The rules may offer the old direction when that is easier; that is no turn.
        if (p && Math.cos(p.yaw - yaw) > 0.999 && Math.hypot(p.x - it.x, p.z - it.z) <= REACH) return pose(p);
      }
  return null;
}
