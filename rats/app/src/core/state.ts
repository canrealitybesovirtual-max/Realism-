import { cross, founderGenome, phenotype } from '../sim/genetics';
import { refreshListings } from '../sim/market';
import { freshName } from '../sim/names';
import { bond, createRat, newId } from '../sim/rats';
import { coatOf } from '../sim/coat';
import { CAGE } from '../world/kinds';
import { makeRng } from './rng';
import { DAY, HOUR, SAVE_VERSION, type GameState, type ItemKind, type PlacedItem, type Settings } from './types';

export const defaultSettings = (): Settings => ({
  quality: 'auto',
  volume: 0.8,
  muted: false,
  sensitivity: 1,
  invertY: false,
  fov: 62,
  reducedMotion: false,
  leftHanded: false,
  units: 'metric',
  hints: true,
  largeText: false,
});

/**
 * The cage as you furnished it the evening before: kind, x, z from the middle of the cage, yaw, amount. You stand at +X, so the doorway of the box, the open side of the
 * wheel and the mouth of the tunnel look that way, and nothing tall stands between you and the middle of the floor.
 */
const FURNITURE: readonly (readonly [ItemKind, number, number, number, number])[] = [
  ['nestBox', -2.732, -0.355, Math.PI / 2, 0],
  ['nesting', -2.745, -0.338, 0.4, 12],
  ['wheel', -2.742, 0.348, Math.PI / 2, 0],
  ['tunnel', -2.62, -0.115, 1.43, 0],
  ['hammock', -2.645, 0.018, 0, 0],
  ['chewBlock', -2.395, -0.405, 0.62, 1],
  ['foodBowl', -2.468, 0.18, 0, 120],
  ['waterBottle', -2.42, 0.5, Math.PI, 230],
  ['ball', -2.4, -0.188, 0, 0],
];

/** Where a new game begins. */
export const START: readonly [number, number, number] = [-1.2, 0.01, 0.85];
/** A new save: half past five on the first evening, two bonded young sisters from a rescue already settling in. */
export function newGame(seed: number): GameState {
  const rng = makeRng(seed),
    bio = 17.5 * HOUR;
  const s: GameState = {
    version: SAVE_VERSION,
    seed,
    next: 1,
    time: { bio, speed: 10, savedAt: Date.now() },
    rats: {},
    gone: {},
    memorials: [],
    items: [],
    housing: { cage: 'standard', bedding: 'paper', beddingClean: 1, doorOpen: false, divider: false },
    economy: {
      money: 80,
      ledger: [],
      nextAllowance: 2 * DAY + 9 * HOUR,
      listings: [],
      listingsUntil: 0,
      stock: { food: 1500, treat: 80, beddingPaper: 2, nesting: 3, foodBowl: 1, waterBottle: 1 },
      reputation: 0.5,
      requests: [],
      shows: { nextBio: 12 * DAY + 10 * HOUR, entered: [] },
      visits: { nextBio: 3 * DAY + 17 * HOUR, kept: 0.85 },
    },
    alerts: [],
    marks: {},
    maze: { layout: 0, runs: [] },
    room: { lamps: { pendant: true, ceiling: false, vanity: false }, curtains: 1, tv: { on: false, channel: 9 } },
    // The first look: the cage in the evening light, the lamp, the desk and the laptop beyond it.
    player: { pos: [...START], yaw: 0.88, pitch: -0.32 },
    seen: {},
    settings: defaultSettings(),
  };
  for (const [kind, x, z, yaw, amount] of FURNITURE) {
    const it: PlacedItem = { id: newId(s, 'i'), kind, zone: 'cage', x, y: CAGE.y + CAGE.bed, z: CAGE.z + z, yaw, wear: 0, amount, variant: 0 };
    s.items.push(it);
  }

  // The rescue took in a pregnant doe; she and the father have homes of their own now.
  const mother = founderGenome(rng, {
    A: ['A', 'a'],
    B: ['B', 'B'],
    C: ['C', 'C'],
    P: ['P', 'P'],
    H: ['h', 'h'],
    Re: ['re', 're'],
    Du: ['Du', 'du'],
  });
  const father = founderGenome(rng, { A: ['a', 'a'], P: ['P', 'P'], H: ['H', 'h'], Re: ['re', 're'], Du: ['Du', 'Du'] });
  const born = bio - 63 * DAY,
    motherId = newId(s, 'r'),
    fatherId = newId(s, 'r');
  s.gone[motherId] = {
    id: motherId,
    name: freshName(s, 'f', rng),
    sex: 'f',
    coat: coatOf(mother, 'f', motherId),
    born: born - 210 * DAY,
    motherId: null,
    fatherId: null,
    source: 'rescue',
    left: born + 40 * DAY,
    how: 'rehomed',
  };
  s.gone[fatherId] = {
    id: fatherId,
    name: freshName(s, 'm', rng),
    sex: 'm',
    coat: coatOf(father, 'm', fatherId),
    born: born - 240 * DAY,
    motherId: null,
    fatherId: null,
    source: 'rescue',
    left: born + 10 * DAY,
    how: 'rehomed',
  };
  // Two sisters anyone can tell apart: one hooded, one not, one agouti and one black where the genes allow.
  const names = [s.gone[motherId]!.name];
  for (const [agouti, marking] of [
    [true, 'berkshire'],
    [false, 'hooded'],
  ] as const) {
    let g = cross(mother, father, rng);
    while (phenotype(g.loci).agouti !== agouti || phenotype(g.loci).marking !== marking) g = cross(mother, father, rng);
    const id = newId(s, 'r'),
      name = freshName(s, 'f', rng, names),
      at = s.items[0]!;
    names.push(name);
    s.rats[id] = createRat(
      {
        id,
        name,
        sex: 'f',
        genome: g,
        born,
        source: 'rescue',
        motherId,
        fatherId,
        trust: 0.14,
        health: 0.97,
        pos: [at.x + 0.2, at.y, at.z + (marking === 'hooded' ? 0.05 : -0.05)],
      },
      bio,
      rng,
    );
    s.rats[id]!.acquired = bio - 20 * HOUR;
  }
  const [a, b] = Object.values(s.rats);
  bond(a!, b!, 0.85, born);
  refreshListings(s, rng);
  return s;
}
