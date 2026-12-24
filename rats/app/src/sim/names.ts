import type { GameState, Rng, Sex } from '../core/types';

const list = (text: string): readonly string[] => text.trim().split(/\s+/);

const DOES = list(`
  Pepper Mabel Olive Juniper Hazel Clementine Tilly Nutmeg Willow Poppy Fern Biscuit Maple Dot Ivy Marigold Pip Tansy Bramble Luna
  Sorrel Edith Minnow Plum Saffron Wren Clover Agnes Peach Sesame Truffle Dahlia Bean Myrtle Cricket Lentil Nell Pansy Rosie Toffee
  Beatrix Posy Sparrow Thistle Winnie Zinnia Cocoa Freckle Honey Mina Acorn Ada Apricot Aster Betony Blossom Bluebell Button Caraway
  Chestnut Cinnamon Comfrey Damson Daisy Dora Elderberry Etta Fig Flora Gertie Ginger Greta Heather Hettie Holly Iris Isolde Jasmine
  Kiwi Lark Linnet Lottie Magpie Maude Mimosa Moth Muffin Nettle Opal Orla Paprika Pearl Petal Phoebe Primrose Quince Rhubarb Rue Sage
  Sloe Sukie Teasel Thea Tulip Vesper Viola Yarrow
`);
const BUCKS = list(`
  Oscar Basil Barley Rufus Chester Otis Huckleberry Wilbur Fennel Gus Domino Monty Teddy Ludo Ash Bertie Rowan Figaro Noodle Milo Arlo
  Badger Cosmo Percy Alder Crumpet Hugo Moss Ziggy Pickle Stanley Walnut Waffles Fergus Jasper Clyde Dill Pretzel Ralph Sprout Bruno
  Finch Harvey Inkwell Kipper Marlow Rusty Tuck Umber Yorick Albie Amos Archie Barnaby Birch Bobbin Bracken Brindle Burdock Cedar
  Chutney Cobnut Conker Crispin Dexter Digby Edgar Elmer Enzo Flint Freddie Gherkin Gilbert Hamish Hobnob Horace Hops Ignatius Ivor Kit
  Larch Leopold Linus Mackerel Maurice Merlin Mortimer Mustard Nacho Nimbus Olaf Oregano Parsnip Peanut Pippin Quentin Radish Reuben
  Rollo Sherlock Smudge Spud Tarragon Thaddeus Toast Turnip Vincent Wallace Winston Wilf Yuki
`);

/**
 * A name nobody here or in this week's listings has, and while the list allows one that nobody you ever knew had: a name on
 * the memorial wall is not handed out again. Numbered in the rare case the list runs dry.
 */
export function freshName(s: GameState, sex: Sex, rng: Rng, alsoTaken: readonly string[] = []): string {
  const here = new Set(alsoTaken),
    ever = new Set<string>(),
    all = sex === 'f' ? DOES : BUCKS;
  for (const id in s.rats) here.add(s.rats[id]!.name);
  for (const l of s.economy.listings) here.add(l.rat.name);
  for (const id in s.gone) ever.add(s.gone[id]!.name);
  const free = all.filter(n => !here.has(n)),
    unused = free.filter(n => !ever.has(n));
  if (free.length) return rng.pick(unused.length ? unused : free);
  const base = rng.pick(all);
  for (let i = 2; ; i++) if (!here.has(`${base} ${i}`)) return `${base} ${i}`;
}
export const MAX_NAME = 24;
/** Tidy a typed name, or null when nothing readable is left. */
export function cleanName(text: string): string | null {
  const t = text
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .trim();
  return t.length ? t : null;
}
