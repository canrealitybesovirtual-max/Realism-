import type { GameState, Rng, Sex } from '../core/types';

const DOES = ['Pepper', 'Mabel', 'Olive', 'Juniper', 'Hazel', 'Clementine', 'Tilly', 'Nutmeg', 'Willow', 'Poppy', 'Fern', 'Biscuit', 'Maple', 'Dot', 'Ivy', 'Marigold', 'Pip', 'Tansy', 'Bramble', 'Luna', 'Sorrel', 'Edith', 'Minnow', 'Plum', 'Saffron', 'Wren', 'Clover', 'Agnes', 'Peach', 'Sesame', 'Truffle', 'Dahlia', 'Bean', 'Myrtle', 'Cricket', 'Lentil', 'Nell', 'Pansy', 'Rosie', 'Toffee', 'Beatrix', 'Posy', 'Sparrow', 'Thistle', 'Winnie', 'Zinnia', 'Cocoa', 'Freckle', 'Honey', 'Mina'];
const BUCKS = ['Oscar', 'Basil', 'Barley', 'Rufus', 'Chester', 'Otis', 'Huckleberry', 'Wilbur', 'Fennel', 'Gus', 'Domino', 'Monty', 'Teddy', 'Ludo', 'Ash', 'Bertie', 'Rowan', 'Figaro', 'Noodle', 'Milo', 'Arlo', 'Badger', 'Cosmo', 'Percy', 'Alder', 'Crumpet', 'Hugo', 'Moss', 'Ziggy', 'Pickle', 'Stanley', 'Walnut', 'Waffles', 'Fergus', 'Jasper', 'Clyde', 'Dill', 'Pretzel', 'Ralph', 'Sprout', 'Bruno', 'Finch', 'Harvey', 'Inkwell', 'Kipper', 'Marlow', 'Rusty', 'Tuck', 'Umber', 'Yorick'];

function taken(s: GameState): Set<string> {
  const used = new Set<string>();
  for (const id in s.rats) used.add(s.rats[id]!.name);
  for (const l of s.economy.listings) used.add(l.rat.name);
  return used;
}
/** A name nobody living here has; numbered in the rare case the list runs dry. */
export function freshName(s: GameState, sex: Sex, rng: Rng, alsoTaken: readonly string[] = []): string {
  const used = taken(s), pool = (sex === 'f' ? DOES : BUCKS).filter((n) => !used.has(n) && !alsoTaken.includes(n));
  if (pool.length) return rng.pick(pool);
  const base = rng.pick(sex === 'f' ? DOES : BUCKS);
  for (let i = 2; ; i++) if (!used.has(`${base} ${i}`) && !alsoTaken.includes(`${base} ${i}`)) return `${base} ${i}`;
}
export const MAX_NAME = 24;
/** Tidy a typed name, or null when nothing readable is left. */
export function cleanName(text: string): string | null {
  const t = text.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
  return t.length ? t : null;
}
