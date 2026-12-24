import type { Housing, ItemKind } from '../core/types';
import { CAPACITY } from '../world/kinds';

/**
 * `economy.stock` keys. Placeable things use their ItemKind ('wheel', 'treat', 'mazeWall'...), counted in pieces.
 * The rest are measured supplies: food in grams, bedding in cage-loads.
 */
export type Supply = 'food' | 'beddingPaper' | 'beddingHemp' | 'beddingAspen';
export type StockKey = ItemKind | Supply;
export type CatalogCategory = 'food' | 'bedding' | 'toys' | 'training' | 'housing';

export interface CatalogEntry {
  sku: string;
  name: string;
  about: string;
  price: number;
  category: CatalogCategory;
  /** What lands in `economy.stock` per unit bought. Empty for the bigger cage and divider, which are fitted at once. */
  gives: Partial<Record<StockKey, number>>;
}

/** Full bowl in grams, full bottle in millilitres. */
export const BOWL_G = CAPACITY.foodBowl!,
  BOTTLE_ML = CAPACITY.waterBottle!;

export const CATALOG: readonly CatalogEntry[] = [
  {
    sku: 'food',
    name: 'Rat pellets, 1.5 kg',
    about: 'Complete extruded pellets. Two adults eat this in about six weeks.',
    price: 9,
    category: 'food',
    gives: { food: 1500 },
  },
  {
    sku: 'food-large',
    name: 'Rat pellets, 5 kg',
    about: 'The same pellets in a sack, for a bigger family.',
    price: 25,
    category: 'food',
    gives: { food: 5000 },
  },
  {
    sku: 'treats',
    name: 'Sunflower hearts, 100 pieces',
    about: 'Small, smelly and loved. The best pay for training. Fattening by the handful.',
    price: 4,
    category: 'food',
    gives: { treat: 100 },
  },
  { sku: 'bowl', name: 'Ceramic food bowl', about: 'Heavy enough that nobody can tip it over.', price: 7, category: 'food', gives: { foodBowl: 1 } },
  {
    sku: 'bottle',
    name: `Water bottle, ${BOTTLE_ML} ml`,
    about: 'Steel ball spout that clips to the bars. A second one is good insurance.',
    price: 6,
    category: 'food',
    gives: { waterBottle: 1 },
  },
  {
    sku: 'bedding-paper',
    name: 'Paper bedding, 2 cage-loads',
    about: 'Soft, almost dust free and good at holding smells down.',
    price: 8,
    category: 'bedding',
    gives: { beddingPaper: 2 },
  },
  {
    sku: 'bedding-hemp',
    name: 'Hemp bedding, 2 cage-loads',
    about: 'Chopped hemp stalk. Very absorbent, so it stays fresh longest.',
    price: 10,
    category: 'bedding',
    gives: { beddingHemp: 2 },
  },
  {
    sku: 'bedding-aspen',
    name: 'Aspen shavings, 2 cage-loads',
    about: 'Kiln-dried aspen. Good for digging, needs changing a little sooner. Never pine or cedar: the oils hurt lungs.',
    price: 6,
    category: 'bedding',
    gives: { beddingAspen: 2 },
  },
  {
    sku: 'nesting',
    name: 'Nesting paper, 6 handfuls',
    about: 'Unprinted paper strips to carry off, shred and sleep in.',
    price: 3,
    category: 'bedding',
    gives: { nesting: 6 },
  },
  {
    sku: 'nestBox',
    name: 'Wooden nest box',
    about: 'A dark, snug place to sleep. Every nervous rat needs one.',
    price: 12,
    category: 'toys',
    gives: { nestBox: 1 },
  },
  {
    sku: 'hammock',
    name: 'Fleece hammock',
    about: 'Hangs from the bars. The favourite place for a pile of sleeping rats.',
    price: 9,
    category: 'toys',
    gives: { hammock: 1 },
  },
  {
    sku: 'tunnel',
    name: 'Card tunnel',
    about: 'Rats feel safest with something touching both sides.',
    price: 4,
    category: 'toys',
    gives: { tunnel: 1 },
  },
  {
    sku: 'wheel',
    name: 'Solid running wheel, 34 cm',
    about: 'Big enough to run with a straight back, solid so tails are safe.',
    price: 24,
    category: 'toys',
    gives: { wheel: 1 },
  },
  {
    sku: 'chewBlock',
    name: 'Apple wood chew',
    about: 'Teeth never stop growing. Gnawing keeps them short.',
    price: 3,
    category: 'toys',
    gives: { chewBlock: 1 },
  },
  {
    sku: 'digBox',
    name: 'Dig box',
    about: 'A tray of clean soil to turn over and search through.',
    price: 14,
    category: 'toys',
    gives: { digBox: 1 },
  },
  { sku: 'rope', name: 'Cotton climbing rope', about: 'For balance, grip and showing off.', price: 6, category: 'toys', gives: { rope: 1 } },
  { sku: 'shelf', name: 'Wooden shelf', about: 'One more level to sit on and look out from.', price: 8, category: 'toys', gives: { shelf: 1 } },
  { sku: 'ramp', name: 'Wooden ramp', about: 'Makes the climb easy for pups and old rats.', price: 7, category: 'toys', gives: { ramp: 1 } },
  { sku: 'ball', name: 'Willow ball', about: 'Light enough to carry. Used to teach fetch.', price: 3, category: 'training', gives: { ball: 1 } },
  { sku: 'lever', name: 'Training lever', about: 'A small paddle that clicks when pressed.', price: 15, category: 'training', gives: { lever: 1 } },
  {
    sku: 'gap',
    name: 'Jumping platforms',
    about: 'Two padded blocks to set a little further apart each week.',
    price: 12,
    category: 'training',
    gives: { gap: 1 },
  },
  {
    sku: 'maze',
    name: 'Maze kit',
    about: 'Thirty wall pieces with a start and a goal box: enough for every plan in the book, and for your own.',
    price: 28,
    category: 'training',
    gives: { mazeWall: 30, mazeStart: 1, mazeGoal: 1 },
  },
  { sku: 'maze-walls', name: 'Ten more maze walls', about: 'For longer and meaner mazes.', price: 8, category: 'training', gives: { mazeWall: 10 } },
  {
    sku: 'cage-tall',
    name: 'Second storey for the cage',
    about: 'Doubles the room: space for twelve rats instead of six.',
    price: 130,
    category: 'housing',
    gives: {},
  },
];

const bySku = new Map(CATALOG.map(e => [e.sku, e]));
export const catalogEntry = (sku: string): CatalogEntry | null => bySku.get(sku) ?? null;

export const BEDDING_STOCK: Record<Exclude<Housing['bedding'], 'none'>, Supply> = {
  paper: 'beddingPaper',
  hemp: 'beddingHemp',
  aspen: 'beddingAspen',
};

export type VetService = 'checkup' | 'treat' | 'neuter';
export const VET_CHECKUP = 12,
  VET_NEUTER = 45;
/** What the vet asks at most when somebody else has to bring a rat in the night. */
export const EMERGENCY = 30;
export const VET_TREAT = { respiratory: 24, mites: 14, 'overgrown-teeth': 16, lump: 55, injury: 16 } as const;
