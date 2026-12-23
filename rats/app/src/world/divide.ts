import type { GameState, ItemKind, PlacedItem } from '../core/types';
import type { Ground } from './ground';
import { CAGE, CAPACITY, DIVIDER_Z, cageFloor } from './kinds';
import { Layout, type Grounds, type Placed } from './layout';

/** One bowl or bottle that has to go to the other half: `item` = one already in the cage, null = one from the cupboard. */
export interface Share {
  kind: 'foodBowl' | 'waterBottle';
  item: PlacedItem | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
}
const NEEDED = ['foodBowl', 'waterBottle'] as const;
/** The cage carries its own floor, so its rules need no room height maps. */
const rules = new Layout({} as Record<keyof Grounds, Ground>);

/** Which half of a divided cage a place is in: 0 = the smaller one, 1 = the one with the door. */
export const halfOf = (z: number): 0 | 1 => (z < DIVIDER_Z ? 0 : 1);

/**
 * What has to be moved or put in before the cage is split, so that nobody ends up in a half without food or water. Spares standing on the
 * other side are used first, then the cupboard. A sentence saying what is missing when there are none. Changes nothing itself.
 */
export function planDivider(state: GameState): Share[] | string {
  const h = { ...state.housing, divider: true };
  const here = rules.all(
    state.items.filter(i => i.zone === 'cage').map(i => ({ ...i })),
    h,
  );
  const own = new Map(state.items.map(i => [i.id, i]));
  const out: Share[] = [];
  const lacking: ItemKind[] = [];
  for (const kind of NEEDED) {
    const sides: [Placed[], Placed[]] = [[], []];
    for (const p of here) if (p.kind === kind) sides[halfOf(p.z)].push(p);
    let left = state.economy.stock[kind] ?? 0;
    for (const half of [0, 1] as const) {
      if (sides[half].length) continue;
      const others = sides[1 - half]!;
      const spare = others.length > 1 ? others.pop()! : null;
      if (!spare && left < 1) {
        lacking.push(kind);
        continue;
      }
      if (spare) here.splice(here.indexOf(spare), 1);
      const at = spot(kind, half, here, h);
      if (!at) {
        const what = kind === 'foodBowl' ? 'a food bowl' : 'a water bottle';
        return `There is no room for ${what} on the ${half ? 'larger' : 'smaller'} side. Take something out first.`;
      }
      if (!spare) left--;
      here.push(at);
      out.push({ kind, item: spare ? (own.get(spare.item.id) ?? null) : null, x: at.x, y: at.y, z: at.z, yaw: at.yaw });
    }
  }
  if (!lacking.length) return out;
  const food = lacking.includes('foodBowl');
  const water = lacking.includes('waterBottle');
  const what = food && water ? 'neither food nor water' : food ? 'no food' : 'no water';
  const need = food && water ? 'a second bowl and a second bottle' : food ? 'a second bowl' : 'a second bottle';
  return `One half would have ${what}. Get ${need} first.`;
}

/** Where a bowl or a bottle fits in one half, as near as can be to where it is handy. */
function spot(kind: Share['kind'], half: 0 | 1, here: readonly Placed[], h: GameState['housing']): Placed | null {
  const [z0, z1] = half ? [DIVIDER_Z, CAGE.z1] : [CAGE.z0, DIVIDER_Z];
  const bottle = kind === 'waterBottle';
  const xs = bottle ? [CAGE.x1] : [-2.36, -2.48, -2.6, -2.72];
  for (const x of xs)
    for (const share of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const it: PlacedItem = {
        id: `share ${kind} ${half}`,
        kind,
        zone: 'cage',
        x,
        y: cageFloor(h),
        z: z0 + (z1 - z0) * share,
        yaw: 0,
        wear: 0,
        amount: CAPACITY[kind] ?? 0,
        variant: 0,
      };
      const p = rules.settle(it, h, here);
      if (p && halfOf(p.z) === half) return p;
    }
  return null;
}
