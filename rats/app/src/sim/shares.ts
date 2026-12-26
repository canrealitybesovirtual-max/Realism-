/** Putting things into the cage by the placing rules, and seeing to it that every side of it has a bowl and a bottle. */
import type { GameState, ItemKind, PlacedItem, Rat } from '../core/types';
import { aboard } from '../world/aboard';
import { planDivider } from '../world/divide';
import { CAGE } from '../world/kinds';
import { Layout, type Grounds } from '../world/layout';
import { fillBottle, fillBowl } from './feeding';
import { newId } from './rats';

/** The cage carries its own floor, so its placing rules need no room height maps. */
const cageRules = new Layout({} as Grounds);
/** Moves `it` to the nearest place where it may stand among the others, but for those that go `with` it. False when there is none. */
export function fits(s: GameState, it: PlacedItem, with_: readonly PlacedItem[] = []): boolean {
  if (it.zone !== 'cage') return true;
  const others = cageRules.all(
    s.items.filter(i => i.zone === 'cage' && i.id !== it.id && !with_.includes(i)).map(i => ({ ...i })),
    s.housing,
  );
  const p = cageRules.settle(it, s.housing, others);
  if (!p) return false;
  it.x = p.x;
  it.y = p.y;
  it.z = p.z;
  it.yaw = p.yaw;
  if (it.kind === 'ramp') it.rise = p.rise;
  return true;
}
/** Things in the cage for which there is no room in it any more, the cage being what it is now. */
export function homeless(s: GameState): PlacedItem[] {
  const out: PlacedItem[] = [],
    here = s.items.filter(i => i.zone === 'cage');
  cageRules.all(
    here.map(i => ({ ...i })),
    s.housing,
    out,
  );
  return here.filter(i => out.some(o => o.id === i.id));
}

/** The rats that are on a thing or in it. */
export function aboardOf(s: GameState, it: PlacedItem): Rat[] {
  const p = cageRules.all([{ ...it }], s.housing)[0];
  return p ? aboard(p, s) : [];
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
    if (!((s.economy.stock[kind] ?? 0) >= 1) || s.items.some(i => i.kind === kind && i.zone === 'cage')) continue;
    fits(s, putIn(s, kind, x, CAGE.y + CAGE.bed, CAGE.z + 0.2, 0));
  }
}
