/** Putting things into the cage by the placing rules, and seeing to it that every side of it has a bowl and a bottle. */
import type { GameState, ItemKind, PlacedItem } from '../core/types';
import { planDivider } from '../world/divide';
import { CAGE } from '../world/kinds';
import { Layout, type Grounds } from '../world/layout';
import { fillBottle, fillBowl } from './feeding';
import { newId } from './rats';

/** The cage carries its own floor, so its placing rules need no room height maps. */
const cageRules = new Layout({} as Grounds);
/** Moves `it` to the nearest place where it may stand among the others. False when there is none. */
export function fits(s: GameState, it: PlacedItem): boolean {
  if (it.zone !== 'cage') return true;
  const others = cageRules.all(
    s.items.filter((i) => i.zone === 'cage' && i.id !== it.id).map((i) => ({ ...i })),
    s.housing,
  );
  const p = cageRules.settle(it, s.housing, others);
  if (!p) return false;
  it.x = p.x;
  it.y = p.y;
  it.z = p.z;
  it.yaw = p.yaw;
  return true;
}

function putIn(s: GameState, kind: ItemKind, x: number, y: number, z: number, yaw: number): PlacedItem {
  const it: PlacedItem = { id: newId(s, 'i'), kind, zone: 'cage', x, y, z, yaw, wear: 0, amount: 0, variant: 0 };
  s.economy.stock[kind] = Math.max(0, (s.economy.stock[kind] ?? 0) - 1);
  if (kind === 'foodBowl') fillBowl(s, it);
  else fillBottle(it);
  s.items.push(it);
  return it;
}

/**
 * Shares out bowls and bottles, spares and those in the cupboard, for a cage split by the divider. Says what is missing when there are
 * not enough, and changes nothing then.
 */
export function shareHalves(s: GameState): string | null {
  const plan = planDivider(s);
  if (typeof plan === 'string') return plan;
  for (const { kind, item, x, y, z, yaw } of plan)
    if (item) Object.assign(item, { x, y, z, yaw });
    else putIn(s, kind, x, y, z, yaw);
  return null;
}
/** The same for whatever cage there is: also puts the only bowl or bottle in from the cupboard. */
export function shareOut(s: GameState): void {
  if (s.housing.divider) {
    shareHalves(s);
    return;
  }
  for (const [kind, x] of [
    ['foodBowl', -2.47],
    ['waterBottle', CAGE.x1],
  ] as const) {
    if (!((s.economy.stock[kind] ?? 0) >= 1) || s.items.some((i) => i.kind === kind && i.zone === 'cage')) continue;
    fits(s, putIn(s, kind, x, CAGE.y + CAGE.bed, CAGE.z + 0.2, 0));
  }
}
