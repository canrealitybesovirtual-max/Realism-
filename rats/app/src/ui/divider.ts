/** Splitting the cage: what it takes, what that costs, and doing it in one go. */
import type { GameState } from '../core/types';
import { catalogEntry, type CatalogEntry } from '../sim/catalog';
import { planDivider } from '../world/divide';
import type { AppCtx } from './ctx';
import { listWords, money } from './text';

const PAIRS = [
  { kind: 'foodBowl', sku: 'bowl', text: 'a second bowl' },
  { kind: 'waterBottle', sku: 'bottle', text: 'a second bottle' },
] as const;

export interface Need {
  buy: readonly CatalogEntry[];
  price: number;
  /** "a second bowl and a second bottle" */
  text: string;
}
/** Both halves need a bowl and a bottle of their own. Null when there are enough already. */
export function dividerNeeds(s: GameState): Need | null {
  const short = PAIRS.filter(
    ({ kind }) => s.items.filter(i => i.kind === kind && i.zone === 'cage').length + Math.floor(s.economy.stock[kind] ?? 0) < 2,
  );
  if (!short.length) return null;
  const buy = short.map(x => catalogEntry(x.sku)!);
  return { buy, price: buy.reduce((n, e) => n + e.price, 0), text: listWords(short.map(x => x.text)) };
}
/** What the divider needs and costs, as part of a sentence: "a second bottle, $6". */
export const needText = (n: Need): string => `${n.text}, ${money(n.price)}`;

/** On the button that fits it: "Put the divider in", with the price when something has to be bought for it. */
export const fitText = (s: GameState): string => {
  const need = dividerNeeds(s);
  return `Put the divider in${need ? `, ${money(need.price)} with ${need.text}` : ''}`;
};

/** Buys what is missing and fits the divider, `kept` dollars being spoken for. Says why when it cannot be done, and then nothing has changed. */
export function fitDivider(app: AppCtx, kept = 0): string | null {
  const s = app.getState(),
    need = dividerNeeds(s);
  if (need) {
    if (s.economy.money < need.price + kept) return `The divider needs ${needText(need)}. That is more than you have.`;
    const stock = { ...s.economy.stock };
    for (const e of need.buy) for (const [k, n] of Object.entries(e.gives)) stock[k] = (stock[k] ?? 0) + n;
    const plan = planDivider({ ...s, economy: { ...s.economy, stock } });
    if (typeof plan === 'string') return plan;
    for (const e of need.buy) {
      const no = app.commands.buy(e.sku);
      if (no) return no;
    }
  }
  return app.commands.setDivider(true);
}
