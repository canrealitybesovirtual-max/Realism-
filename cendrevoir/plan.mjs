// Cendrevoir-sur-Val, the first town (step 1 of the roadmap): the layout as data.
// Single source of truth: check.mjs validates it, build.mjs turns it into geometry and colliders.
import { APT_DOORS } from './apartments-data.mjs';
import { hotelPlots } from './hotelplan.mjs';
import { designApartments, hallOf } from './apartments.mjs';
import { FLATKINDS } from './flatkinds.mjs';
// Units metres. x = east, z = south (north is -z), y = up. Street level is y = 0.
// Rebuilt from the planning chat (docs/CHAT_TRANSCRIPT.md): 240 x 200 m town, 4 m grid, a split-level
// canal (street, wharf, water) with three bridges, Le Petrin Square with the church of Saint-Val and the
// cafe, Cotswold Lane, Old Well Court, Misty Avenue to the yellow turret villa, the Belvedere terrace on the
// main line (terrace -> square -> main bridge -> avenue -> villa), two enclosed five-storey courtyards.
// Step 2 (owner, 6 Dec 2026): the church is large, tall and in a big open square, so the town grows 24 m
// north: an L-shaped square (a deep parvis before the west front, a market square along the south flank,
// a churchyard lane on the north), sized from Sitte and measured Alsace church squares (docs/REFERENCES.md).

export const TOWN = { name: 'Cendrevoir-sur-Val', x0: -120, x1: 120, z0: -124, z1: 100, grid: 4, wallIn: 118.2, wallT: 1.2, wallInN: 122.2, wallInS: 98.2 };
export const insideWalls = (x, z) => Math.abs(x) <= TOWN.wallIn && z >= -TOWN.wallInN && z <= TOWN.wallInS;

// ---------------------------------------------------------------- the canal (Utrecht-style split level)
// cross-section from the canal centre line (z = 0): water |z| < 5, wharf 5..8.6 at -3.2, quay wall at 8.6,
// street from 8.6 (parapet 8.6..8.95) to the building fronts at 21.
export const CANAL = {
  water: 5, wharf: 8.6, front: 21, parapetT: 0.35, parapetH: 0.9,
  yStreet: 0, yWharf: -3.2, yWater: -3.9, yWaterLow: -5.4, yBed: -6.6,
  wharfX: [-112, 96],            // wharves run under the bridges from the west water gate to the lock
  lock: { x0: 98, x1: 110, walk: 1.4, mitre: 18 * Math.PI / 180, posts: [[101.6, -6.8], [108.5, -6.8]] },  // chamber + two gate footbridges (crossings); mitre gates; the keeper's control posts
  gates: [[-118.2, -112], [112, 118.2]], // water gates in the town wall
};

// Bridges span quay wall to quay wall (|z| < 8.6); the wharves pass under a small arch at each end.
export const BRIDGES = [
  { id: 'pont-moulin', name: 'Pont du Moulin', x: -78, w: 7 },
  { id: 'pont-neuf', name: 'Pont-Neuf', x: 0, w: 10, main: true },
  { id: 'pont-tanneurs', name: 'Pont des Tanneurs', x: 78, w: 7 },
];
export const BRIDGE = { hump: 0.35, deck: 0.45, pier: 0.6, wharfArchR: 1.8, waterSpring: -3.45, waterCrown: -0.55 };

// Wharf stairs: run along the quay wall on the wharf (|z| 7.3..8.6), top landing at street level
// through a gap in the parapet, 20 risers of 0.16 m down to the wharf.
export const STAIR = { w: 1.3, risers: 20, tread: 0.31 };
export const STAIRS = BRIDGES.flatMap(b => [-1, 1].map(side => ({ id: `${b.id}-${side < 0 ? 'n' : 's'}`, side, xs: b.x + b.w / 2 + 4 })));
// the canal parapets' colliders stand 0.3 m over the drawn stone (so nobody climbs them): what lies on them lies on the coping
export const copingAt = (x, z, h) => { const a = Math.abs(z), W = CANAL.wharf; if (h === null || a > W + CANAL.parapetT + 0.02 || h < 0.5) return h;
  for (const b of BRIDGES) { const e = b.w / 2 - Math.abs(x - b.x); if (e > -0.02 && e < CANAL.parapetT + 0.02) return 0.95 + BRIDGE.hump * Math.cos(Math.PI * Math.min(W, a) / (2 * W)) ** 2; }
  return a > W - 0.02 && h > CANAL.parapetH + 0.2 && h < CANAL.parapetH + 0.4 ? CANAL.parapetH : h; };
// the quay parapets of one side: [x0, x1] between the bridges and the stair landings
export const parapetRuns = s => { const g = [...BRIDGES.map(b => [b.x - b.w / 2, b.x + b.w / 2]), ...STAIRS.filter(t => t.side === s).map(t => [t.xs - STAIR.w, t.xs]), [CANAL.wharfX[1], Infinity]].sort((a, b) => a[0] - b[0]), out = []; let x = CANAL.wharfX[0]; for (const [a, b] of g) { if (a - x > 0.05) out.push([x, a]); x = Math.max(x, b); } return out; };
// the bulkhead lamps down on the wharves (wharflamps.mjs): p on the wall or vault, n out of it, top = where the conduit goes, half = half the arch's length
export const WHARF_LAMPS = [
  ...BRIDGES.flatMap(b => [-1, 1].map(s => ({ p: [b.x, -0.402, s * (CANAL.wharf + CANAL.water) / 2], n: [0, -1, 0], half: b.w / 2, run: b.x + b.w / 2 }))),
  ...STAIRS.map(t => ({ p: [t.xs + 19 * STAIR.tread + 0.75, -0.95, t.side * CANAL.wharf], n: [0, 0, -t.side], top: -0.16 })),
  { p: [-31.45, -0.95, -CANAL.wharf], n: [0, 0, 1], top: -0.16 }, { p: [31.45, -0.95, CANAL.wharf], n: [0, 0, -1], top: -0.16 },
  { p: [-38, -1.02, CANAL.wharf], n: [0, 0, -1], lav: true }, { p: [CANAL.wharfX[0], -0.7, 6.9], n: [1, 0, 0] },
];
export const stairRun = () => (STAIR.risers - 1) * STAIR.tread;

// ---------------------------------------------------------------- terrain: the Belvedere hill
// The Belvedere sits against the north wall on the main line: a 9 m terrace (x -12..12) with a grand stair
// down its south face to the square, and a long grassy ramp falling west along the wall to street level
// at x -50 ("a grassy ramp up to a park hill"), reached from Cotswold Lane by the Montee du Belvedere.
// East of the terrace the hill drops in a short bank.
// the Friday market in Place du Marche: two rows of stalls either side of an aisle at z -54.5, fronts to the aisle
// (face +1: the front looks +z), each a trestle table under a striped canopy; kind = what it sells
export const MARKET = [[54, 'veg'], [57.6, 'fruit'], [61.2, 'cheese'], [64.8, 'pumpkin'], [68.4, 'flowers'], [72, 'bread'], [75.6, 'mushroom'], [79.2, 'veg']].map(([x, k]) => ({ x, z: -58.5, face: 1, kind: k }))
  .concat([[54, 'flowers'], [57.6, 'pumpkin'], [61.2, 'fruit'], [64.8, 'veg'], [68.4, 'honey'], [72, 'fruit'], [75.6, 'cheese'], [79.2, 'mushroom']].map(([x, k]) => ({ x, z: -50.5, face: -1, kind: k })));
// what each market stall sells (2026 prices), keyed by MARKET kind; the market keeps Friday and Saturday mornings' hours
export const MARKET_LISTS = {
  veg: [['Pommes de terre (1 kg)', '1,80'], ['Poireaux (la botte)', '2,40'], ['Carottes (1 kg)', '2,10'], ['Chou blanc (pièce)', '2,50'], ['Oignons (1 kg)', '2,20']],
  fruit: [['Pommes (1 kg)', '2,90'], ['Poires (1 kg)', '3,40'], ['Raisin (500 g)', '3,20'], ['Quetsches (1 kg)', '3,80']],
  cheese: [['Munster (250 g)', '5,90'], ['Comté 18 mois (250 g)', '7,50'], ['Tomme de montagne (250 g)', '5,20'], ['Chèvre frais', '3,90']],
  pumpkin: [['Potiron (le kg)', '2,60'], ['Butternut (pièce)', '2,90'], ['Potimarron (pièce)', '3,50']],
  flowers: [['Chrysanthème (pot)', '6,50'], ['Bouquet de saison', '12,00'], ['Bruyère (pot)', '3,90']],
  bread: [['Baguette tradition', '1,30'], ['Pain de campagne', '3,80'], ['Bretzel', '1,60'], ['Kougelhopf', '9,50']],
  mushroom: [['Cèpes (250 g)', '9,90'], ['Girolles (250 g)', '8,50'], ['Champignons de Paris (500 g)', '3,20']],
  honey: [['Miel de sapin (500 g)', '9,50'], ['Miel de fleurs (500 g)', '7,80'], ["Pain d'épices", '6,50']],
};
export const MARKET_NAMES = { veg: 'Vegetables', fruit: 'Fruit', cheese: 'Fromages', pumpkin: 'Courges', flowers: 'Fleurs', bread: 'Pain', mushroom: 'Champignons', honey: 'Miel' };
// the Belvedere's formal parterre on the terrace top: a gravel ground, four beds edged with clipped box, a cross of walks; the four firs stand in the gravel strip along the wall
// flags on white poles in the Villa Jaune's garden, west of the turret path, flying over the parvis (flags.mjs)
export const FLAGS = [{ p: [-12.4, 87.6], h: 8, flag: 'fr' }, { p: [-9.8, 87.6], h: 8, flag: 'eu' }, { p: [-7.2, 87.6], h: 8, flag: 'als' }];
export const PARTERRE = { y: 9, gravel: [-11.5, -120.8, 11.5, -106.2], beds: [[-10, -117.9, -2.3, -115], [2.3, -117.9, 10, -115], [-10, -112.6, -2.3, -107.6], [2.3, -112.6, 10, -107.6]], hedge: { h: 0.42, w: 0.34 }, viewing: [-10.75, -110.2], telescope: [10.75, -110.2] };
export const PARK = { x0: -52, x1: 18, z0: -122.2, z1: -86, top: 9, tx: 12, zFoot: -88, zTop: -106, rampX: -50, rampFoot: -96, rampTop: -104, eastFall: 4 };
const sstep = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const OUT = { y: null };                       // the land outside the walls (outland.mjs groundY, set by build.mjs)
export function terrainY(x, z) {
  if (OUT.y && (x < -119.4 || x > 119.4 || z < -123.4 || z > 99.4)) return OUT.y(x, z) ?? 0;
  if (x <= PARK.x0 || x >= PARK.x1 || z >= PARK.z1 || z < PARK.z0 - 1.2) return 0;      // the row in the wall takes the terrace height
  const ax = Math.abs(x), t = Math.max(0, Math.min(1, (PARK.zFoot - z) / (PARK.zFoot - PARK.zTop)));   // an even embankment (26.6 deg) under the stair
  if (x >= -PARK.tx) {                              // the terrace and its stair face
    const mx = ax <= PARK.tx ? 1 : 1 - sstep((ax - PARK.tx) / PARK.eastFall);
    return PARK.top * mx * t;
  }
  // the ramp: 0 at its west foot, full at the terrace; blended into the embankment over 4 m west of the terrace
  const ramp = PARK.top * sstep((x - PARK.rampX) / (-PARK.tx - PARK.rampX)) * sstep((PARK.rampFoot - z) / (PARK.rampFoot - PARK.rampTop));
  const b = sstep((-PARK.tx - x) / PARK.eastFall);
  return PARK.top * t * (1 - b) + ramp * b;
}
export const PARK_STAIR = { x: 0, w: 4.4, riser: 0.15 };

// ---------------------------------------------------------------- streets (polyline + width)
// kind: quay | avenue | street | lane | alley | passage (under a building)
export const WAYS = [
  { id: 'quai-nord', name: 'Quai Nord', kind: 'quay', w: 12.4, pts: [[-112, -14.8], [112, -14.8]] },
  { id: 'quai-sud', name: 'Quai Sud', kind: 'quay', w: 12.4, pts: [[-112, 14.8], [112, 14.8]] },
  { id: 'rue-du-pont', name: 'Rue du Pont', kind: 'street', w: 10, pts: [[0, -21], [0, -35]] },
  { id: 'avenue', name: 'Misty Avenue', kind: 'avenue', w: 14, pts: [[0, 21], [0, 72]] },
  { id: 'rue-des-jardins', name: 'Rue des Jardins', kind: 'street', w: 8, pts: [[-82, 76], [82, 76]] },
  { id: 'rue-du-moulin', name: 'Rue du Moulin', kind: 'street', w: 8, pts: [[-78, 21], [-78, 90]] },
  { id: 'rue-de-lecluse', name: "Rue de l'Ecluse", kind: 'street', w: 8, pts: [[78, 21], [78, 90]] },
  { id: 'cotswold-lane', name: 'Cotswold Lane', kind: 'lane', w: 6, pts: [[-78, -21], [-78, -38], [-75, -52], [-70, -63], [-62, -73], [-48, -81], [-30, -83], [-16, -84]] },
  { id: 'ruelle-du-puits', name: 'Ruelle du Puits', kind: 'alley', w: 4, pts: [[-74, -58], [-90, -58]] },
  { id: 'rue-du-four', name: 'Rue du Four', kind: 'lane', w: 6, pts: [[33, -21], [33, -35]] },
  { id: 'rue-des-tanneurs', name: 'Rue des Tanneurs', kind: 'street', w: 8, pts: [[78, -21], [78, -35]] },
  { id: 'montee-belvedere', name: 'Montee du Belvedere', kind: 'path', w: 4, pts: [[-44, -82], [-44, -99]] },
  { id: 'passage-fontaine', name: 'Passage de la Fontaine', kind: 'passage', w: 4, pts: [[-16, -48], [-30, -48]] },
  { id: 'porche-ouest', name: 'Porche Ouest', kind: 'passage', w: 4, pts: [[-7, 52], [-21, 52]] },
  { id: 'porche-est', name: 'Porche Est', kind: 'passage', w: 4, pts: [[7, 52], [21, 52]] },
];

// Open spaces: square, courts, forecourt, park. surface: setts | flags | grass
export const SPACES = [
  // the church square (L-shaped): the parvis before the west front, the market square on the south flank,
  // the churchyard lane on the north; a flag apron round the church's foot
  { id: 'parvis-dalles', name: 'Parvis Saint-Val', kind: 'apron', surface: 'flags', rect: [33.5, -105.5, 97, -72.5] },
  { id: 'allee-cimetiere', name: 'Churchyard walk', kind: 'walk', surface: 'flags', rect: [67.6, -121, 70.4, -110] },
  { id: 'allee-villa', name: 'Villa garden', kind: 'walk', surface: 'flags', rect: [-1.5, 86, 1.5, 88.5] },
  { id: 'cimetiere', name: 'The old churchyard', kind: 'garden', surface: 'grass', rect: [38, -121, 100, -110], fenced: true },
  { id: 'place-petrin', name: 'Le Petrin Square', kind: 'square', surface: 'setts', rect: [-16, -104, 36, -35], faces: 'eglise' },
  { id: 'place-marche', name: 'Place du Marche', kind: 'square', surface: 'setts', rect: [36, -74, 104, -35] },
  { id: 'ruelle-eglise', name: 'Ruelle de l\'Eglise', kind: 'lane', surface: 'setts', rect: [18, -122.2, 104, -104] },
  { id: 'cour-fontaine', name: 'Cour de la Fontaine', kind: 'court', surface: 'flags', rect: [-44, -55, -30, -35] },
  { id: 'cour-du-puits', name: 'Old Well Court', kind: 'court', surface: 'flags', rect: [-104, -65, -90, -51] },
  { id: 'cour-ouest', name: 'Cour Ouest', kind: 'court', surface: 'flags', rect: [-44, 35, -21, 58] },
  { id: 'cour-est', name: 'Cour Est', kind: 'court', surface: 'flags', rect: [21, 35, 44, 58] },
  { id: 'parvis-villa', name: 'Parvis de la Villa', kind: 'forecourt', surface: 'flags', rect: [-14, 72, 14, 86] },
  { id: 'belvedere', name: 'Belvedere Terrace', kind: 'park', surface: 'grass', rect: [PARK.x0, PARK.z0, PARK.x1, PARK.z1] },
  { id: 'jardin-villa', name: 'Villa garden', kind: 'garden', surface: 'grass', rect: [-14, 86, 14, 98.2], fenced: true },
];

// ---------------------------------------------------------------- building styles
// Storey heights per style; eaves = plinth + ground floor + upper floors.
// Roofs: Alsace is a country of flat red-brown beaver-tail tiles; slate on the tall blocks and some stone and canal houses, stone slates on the cottages.
export const STYLE = {
  canal: { gf: 3.8, up: 3.1, roof: 'gableFront', pitch: 52, walls: ['brick', 'plaster', 'brick'], cols: ['#a06d5d', '#8d6152', '#b08468', '#d9cfb8', '#c9b48f', '#a89a86', '#cfc6b2'], roofs: ['#6c737c', '#8b6050', '#7d5f50'] },
  stone: { gf: 3.6, up: 3.0, roof: 'gable', pitch: 40, walls: ['stone'], cols: ['#cfc6b2', '#bdb4a0', '#d6ccb4', '#a89f8d'], roofs: ['#6c737a', '#8b6352'] },
  cottage: { gf: 2.6, up: 2.5, roof: 'gable', pitch: 50, walls: ['stone'], cols: ['#cdb98f', '#c2ad80', '#d4c29a', '#b9a47a'], roofs: ['#837a6c', '#77716a'] },
  block: { gf: 4.2, up: 3.0, roof: 'hip', pitch: 38, walls: ['plaster', 'stone'], cols: ['#d9cfb8', '#cfc6b2', '#c9b48f', '#bfb39b'], roofs: ['#697079', '#747a80'] },
  house: { gf: 3.2, up: 2.9, roof: 'gable', pitch: 48, walls: ['plaster', 'plaster', 'stone', 'brick'], cols: ['#d9cfb8', '#c9b48f', '#a89a86', '#a06d5d', '#cfc6b2', '#c9ad86', '#b9958a', '#a3ad9d', '#a6adb6', '#cdbb8e'], roofs: ['#8f6351', '#7d5b4c', '#74665a', '#9a6e58'] },
};
const BRICKS = ['#b8998a', '#a68d80', '#bfa68e', '#b09488'];
const LIMED = { '#a06d5d': '#b8917d', '#8d6152': '#b39c89', '#b08468': '#cbae91', '#b9958a': '#bf9f92' };      // brick reds as a lime wash are a pale rose, not crimson
export const PLINTH = 0.3;
// ---------------------------------------------------------------- the house kit (step 3): real sizes per style
// Openings are [width, height] in metres; sill = sill height over the floor; lintel = least wall over a window
// head; bay = window column spacing. Sizes from docs/REFERENCES.md (step 3): Alsace / Dutch / Cotswold houses,
// windows about twice as tall as wide, doors 1.0-1.1 x 2.1-2.4, sills 0.8-1.0, eaves overhang 0.25-0.45.
// dress: window dressings (surround = stone casing, lintel = stone lintel and keystone, hood = Cotswold drip mould)
// gables: canal front gables (step = crow-stepped, neck, bell, plain); shop = chance of a shopfront on the street.
export const KIT = {
  canal: { bay: 2.25, win: [1.05, 2.0], sill: 0.75, lintel: 0.45, door: [1.1, 2.4, 0.5], reveal: 0.12, dress: 'lintel', frame: '#e6e1d6',
    bars: 'sash', shutters: 0.1, boxes: 0.12, shop: 0.4, eave: 0.25, verge: 0.15, gables: { step: 0.4, neck: 0.3, bell: 0.15, plain: 0.15 }, dormer: 0.5 },
  stone: { bay: 2.4, win: [1.0, 1.75], sill: 0.85, lintel: 0.45, door: [1.1, 2.35, 0.45], reveal: 0.16, dress: 'surround', frame: '#ddd6c8',
    bars: 'casement', shutters: 0.6, boxes: 0.25, shop: 0.3, eave: 0.35, verge: 0.2, belt: true, cornice: true, dormer: 0.6 },
  cottage: { bay: 2.6, win: [1.25, 1.05], sill: 0.85, lintel: 0.4, door: [0.95, 2.05, 0], reveal: 0.22, dress: 'hood', frame: '#d8d2c4',
    bars: 'mullion', shutters: 0, boxes: 0.15, shop: 0, eave: 0.18, verge: 0.12, dormer: 0.7 },
  block: { bay: 2.6, win: [1.15, 2.25], sill: 0.05, lintel: 0.55, door: [1.4, 2.9, 0.6], reveal: 0.16, dress: 'surround', frame: '#e2dccf',
    bars: 'casement', french: true, balconies: [1, 4], shutters: 0, boxes: 0.1, shop: 0.5, eave: 0.4, verge: 0.3, belt: true, cornice: true, rustic: true, dormer: 1 },
  house: { bay: 2.4, win: [1.0, 1.5], sill: 0.85, lintel: 0.45, door: [1.05, 2.25, 0.45], reveal: 0.14, dress: 'surround', frame: '#ddd6c8',
    bars: 'casement', shutters: 0.75, boxes: 0.35, shop: 0.3, eave: 0.45, verge: 0.35, timber: 0.6, jetty: 0.3, dormer: 0.4 },
};
export const eavesOf = (st, n) => PLINTH + STYLE[st].gf + STYLE[st].up * (n - 1);

// ---------------------------------------------------------------- building runs (street fronts)
// a -> b is the front line; out = unit vector toward the street; buildings go back by depth.
// storeys [min, max], wide = frontage range, pave = raised pavement depth in front (0 = none).
const R = (id, a, b, out, depth, style, storeys, wide, pave = 0, extra = {}) => ({ id, a, b, out, depth, style, storeys, wide, pave, ...extra });
const N = [0, -1], S = [0, 1], E = [1, 0], Wd = [-1, 0];
export const RUNS = [
  // north quay (fronts at z = -21, facing the canal)
  R('quai-n1', [-112, -21], [-81, -21], S, 14, 'canal', [3, 4], [6, 8.5], 3.4),
  R('quai-n2', [-75, -21], [-14, -21], S, 14, 'canal', [3, 4], [6, 8.5], 3.4),
  R('quai-n3', [5, -21], [30, -21], S, 14, 'canal', [3, 4], [6, 8.5], 3.4),
  R('quai-n4', [36, -21], [74, -21], S, 14, 'canal', [3, 4], [6, 8.5], 3.4),
  R('quai-n5', [82, -21], [100, -21], S, 14, 'canal', [3, 4], [6, 8.5], 3.4),
  // south quay (fronts at z = 21)
  R('quai-s1', [-112, 21], [-82, 21], N, 14, 'canal', [3, 4], [6, 8.5], 3.4),
  R('quai-s2', [-74, 21], [-58, 21], N, 14, 'canal', [3, 4], [6, 8], 3.4),
  R('quai-s3', [58, 21], [74, 21], N, 14, 'canal', [3, 4], [6, 8], 3.4),
  R('quai-s4', [82, 21], [112, 21], N, 14, 'canal', [3, 4], [6, 8.5], 3.4),
  // the two enclosed five-storey courtyard blocks on Misty Avenue
  R('ilot-o-n', [-58, 21], [-7, 21], N, 14, 'block', [5, 5], [12, 17], 3.4),
  R('ilot-o-e1', [-7, 35], [-7, 50], E, 14, 'block', [5, 5], [12, 16], 2),
  R('ilot-o-e2', [-7, 54], [-7, 72], E, 14, 'block', [5, 5], [12, 18], 2),
  R('ilot-o-s', [-58, 72], [-21, 72], S, 14, 'block', [4, 4], [12, 18], 1.6),
  R('ilot-o-w', [-44, 35], [-44, 58], E, 14, 'block', [5, 5], [11, 12], 0),
  R('ilot-e-n', [7, 21], [58, 21], N, 14, 'block', [5, 5], [12, 17], 3.4),
  R('ilot-e-w1', [7, 35], [7, 50], Wd, 14, 'block', [5, 5], [12, 16], 2),
  R('ilot-e-w2', [7, 54], [7, 72], Wd, 14, 'block', [5, 5], [12, 18], 2),
  R('ilot-e-s', [21, 72], [58, 72], S, 14, 'block', [4, 4], [12, 18], 1.6),
  R('ilot-e-e', [44, 35], [44, 58], Wd, 14, 'block', [5, 5], [11, 12], 0),
  // Rue du Moulin / Rue de l'Ecluse (south of the canal) and Rue des Jardins
  R('moulin-e', [-74, 35], [-74, 72], Wd, 16, 'house', [3, 4], [7, 10], 1.6),
  R('moulin-w', [-82, 35], [-82, 90], E, 12, 'house', [2, 3], [7, 10], 1.6),
  R('ecluse-w', [74, 35], [74, 72], E, 16, 'house', [3, 4], [7, 10], 1.6),
  R('ecluse-e', [82, 35], [82, 90], Wd, 12, 'house', [2, 3], [7, 10], 1.6),
  R('jardins-sw', [-74, 80], [-14, 80], N, 10, 'house', [3, 3], [7, 10], 1.6),
  R('jardins-se', [14, 80], [74, 80], N, 10, 'house', [3, 3], [7, 10], 1.6),
  // Le Petrin Square, west side (the cafe stands between these runs)
  R('place-o2', [-16, -46], [-16, -35], E, 14, 'stone', [3, 4], [5, 6], 0),
  R('place-o3', [-16, -80], [-16, -62], E, 14, 'stone', [3, 4], [5.5, 7], 0),
  // Cour de la Fontaine (behind the square's west row, reached through the vaulted passage)
  R('fontaine-w', [-44, -55], [-44, -35], E, 14, 'stone', [3, 3], [6, 7.5], 0),
  R('fontaine-n', [-52, -55], [-30, -55], S, 14, 'stone', [3, 3], [6, 8.5], 0),
  // the market square's east side and the churchyard lane's east end
  R('marche-e', [104, -122.8], [104, -35], Wd, 12, 'house', [3, 4], [7, 9.5], 1.4),   // the last house is built into the town wall
  // Old Well Court: two-storey houses with steep roofs around the well
  R('puits-e1', [-90, -65], [-90, -60], Wd, 7, 'cottage', [2, 2], [5, 5], 0, { pitch: 55 }),
  R('puits-e2', [-90, -56], [-90, -51], Wd, 7, 'cottage', [2, 2], [5, 5], 0, { pitch: 55 }),
  R('puits-w', [-104, -65], [-104, -51], E, 9, 'cottage', [2, 2], [6, 7.5], 0, { pitch: 55 }),
  R('puits-n', [-113, -65], [-83, -65], S, 9, 'cottage', [2, 2], [6, 7.5], 0, { pitch: 55 }),
  R('puits-s', [-113, -51], [-90, -51], N, 8, 'cottage', [2, 2], [6, 7.5], 0, { pitch: 55 }),
];

// Cotswold Lane: stone cottages both sides of the curving lane (one straight run per segment).
export const LANE_RUNS = [
  { id: 'cotswold-w', way: 'cotswold-lane', side: 'left', depth: 8, style: 'cottage', storeys: [2, 2], wide: [6, 8], skip: [[0, 15], [25, 41.5], [73, 80]] },
  { id: 'cotswold-e', way: 'cotswold-lane', side: 'right', depth: 8, style: 'cottage', storeys: [2, 2], wide: [6, 8], skip: [[0, 15], [56, 72.5], [84, 105]] },
];

// ---------------------------------------------------------------- landmarks and special buildings
// box: [x0, z0, x1, z1]; eaves; roof. Passages are walkable underneath up to `under`.
export const LANDMARKS = [
  { id: 'maison-tourelle', name: 'Maison a la Tourelle', box: [-14, -35, -5, -21], style: 'stone', storeys: 4, roof: 'hip', col: '#cfc6b2',
    oriel: { x: -5.2, z: -20.8, r: 1.7, y0: 4.2, cone: 4.2 } },
  { id: 'eglise', name: 'Eglise Saint-Val', church: true, landmark: true },     // parts from CHURCH (below)
  { id: 'cafe-petrin', name: 'Cafe Le Petrin', box: [-30, -61, -16, -50], style: 'stone', storeys: 3, roof: 'gable', col: '#d6ccb4' },
  { id: 'passage-fontaine', name: 'Passage de la Fontaine', box: [-30, -50, -16, -46], style: 'stone', storeys: 3, roof: 'gable', col: '#cfc6b2', under: 3.5 },
  { id: 'porche-ouest', name: 'Porche Ouest', box: [-21, 50, -7, 54], style: 'block', storeys: 5, roof: 'hip', col: '#d9cfb8', under: 4.2 },
  { id: 'porche-est', name: 'Porche Est', box: [7, 50, 21, 54], style: 'block', storeys: 5, roof: 'hip', col: '#d9cfb8', under: 4.2 },
  { id: 'villa-jaune', name: 'Villa Jaune', box: [-10, 91, 10, 97.6], style: 'block', eaves: 11, roof: 'hip', col: '#dcbd7c', trim: '#cfc3a8', landmark: true,
    turret: { x: 0, z: 91, r: 2.8, h: 17, cone: 5, sides: 12 } },   // round tower on the main line, main door in it
  { id: 'maison-eclusier', name: "Maison de l'Eclusier", box: [100, -31, 112, -21], style: 'house', storeys: 2, roof: 'hip', col: '#c9b48f', landmark: true },
  { id: 'porte-eau-ouest', name: "Porte d'Eau Ouest", box: [-118.2, -21, -112, 21], style: 'stone', eaves: 11, roof: 'flat', col: '#a89f8d', landmark: true, waterArch: true, towers: 16 },
  { id: 'porte-eau-est', name: "Porte d'Eau Est", box: [112, -21, 118.2, 21], style: 'stone', eaves: 11, roof: 'flat', col: '#a89f8d', landmark: true, waterArch: true, towers: 16 },
  { id: 'porte-moulin', name: 'Porte du Moulin', box: [-86, 90, -70, 98.2], style: 'stone', eaves: 12, roof: 'hip', col: '#a89f8d', landmark: true, roofCol: '#8c6050', gate: 'n' },
  { id: 'porte-ecluse', name: "Porte de l'Ecluse", box: [70, 90, 86, 98.2], style: 'stone', eaves: 12, roof: 'hip', col: '#a89f8d', landmark: true, roofCol: '#8c6050', gate: 'n' },
];

// ---------------------------------------------------------------- the church of Saint-Val (step 2)
// Proportions from Thann (Saint-Thiebaut), Colmar, Selestat and Rouffach (docs/REFERENCES.md): a basilica
// without transept, 11.2 m clear central vessel 22 m to the vault, 5 m aisles, bays of 5.6 m, a choir as long
// as the nave with a five-sided apse, 60 deg glazed-tile roofs, buttresses 2.2 m deep with flying buttresses,
// and a west tower: a square shaft to 40 m, an octagon to 56 m and a stone spire to 78 m.
// x0 = the tower's west face, zc = the axis; the church runs east (+x).
export const CHURCH_X0 = 36, CHURCH_ZC = -89;
export const CHURCH = {
  id: 'eglise', x0: CHURCH_X0, zc: CHURCH_ZC, wall: 1.1,
  tower: { w: 10, stages: [15, 27, 40], oct: 16, spire: 22, but: 1.6 },
  nave: { bays: 4, bay: 5.6, w: 13.4, h: 24, pitch: 60 },
  aisle: { w: 6.1, h: 11.5, rise: 4.6 },
  choir: { bays: 3, w: 12.6, h: 23, pitch: 60 },
  buttress: { w: 1.0, d: 2.2 }, southPortalBay: 1,
  col: '#d9b48f',
};
export function churchDims(c = CHURCH) {
  const T = c.tower.w, nb = c.nave.bays, bay = c.nave.bay;
  const XNe = T + nb * bay, nw2 = c.nave.w / 2, Za = nw2 + c.aisle.w, cw2 = c.choir.w / 2;
  // apse: three facets of an octagon; the straight choir walls end at the first facet corner (XNe + bays * bay)
  const R0 = cw2 / Math.sin(3 * Math.PI / 8), XCe = XNe + c.choir.bays * bay - R0 * Math.cos(3 * Math.PI / 8), XA = XCe + R0 * Math.cos(Math.PI / 8);
  const tan = d => Math.tan(d * Math.PI / 180);
  const naveRidge = c.nave.h + (nw2 + 0.45) * tan(c.nave.pitch), choirRidge = c.choir.h + (cw2 + 0.45) * tan(c.choir.pitch);
  const towerTop = c.tower.stages[c.tower.stages.length - 1], octTop = towerTop + c.tower.oct, spireTop = octTop + c.tower.spire;
  const apseA = [3, 1, -1, -3].map(k => k * Math.PI / 8), AV = apseA.map(a => [XCe + R0 * Math.cos(a), R0 * Math.sin(a)]);
  return { T, nb, bay, XNe, XCe, nw2, Za, cw2, R0, XA, naveRidge, choirRidge, towerTop, octTop, spireTop, apseA, AV, turret: [T - 2.4, -(T / 2 + 1.705), 1.9] };
}
// the stair turret on the tower's north face (stairs.mjs draws it; church.mjs gives its colliders): an octagon of
// circumradius 1.9 m bonded into the tower, walls 0.34 m, a stone newel stair winding up inside (16 steps a turn,
// 203 steps of 19.7 cm to the gallery 40 m up), a door at the foot facing west and one at the top onto the gallery.
// Angles: x = cos a, z = sin a (a = pi: west, pi/2: south, toward the tower). Step i (1..N) is centred at a = pi + i * da,
// its top at i * rise; four more blocks at the gallery level make the landing round to the top door (a fifth would hang over the stair coming up).
export function turretStair(c = CHURCH) {
  const D = churchDims(c), [sx, sz, R] = D.turret, towerTop = D.towerTop, n = 8;
  const ao = R * Math.cos(Math.PI / n), ai = 1.42, newel = 0.17, N = 203, perTurn = 16, da = 2 * Math.PI / perTurn, rise = towerTop / N;
  const top = towerTop + 2.6, door = { a: Math.PI, w: 0.82, y0: 0, y1: 2.05 }, doorTop = { a: Math.PI / 2, w: 0.82, y0: towerTop, y1: towerTop + 2.1 };
  const steps = []; for (let i = 1; i <= N + 4; i++) steps.push({ a: Math.PI + i * da, y: Math.min(i, N) * rise, landing: i > N });
  return { x: c.x0 + sx, z: c.zc + sz, R, n, ao, ai, newel, N, da, rise, top, door, doorTop, steps, towerTop, thick: 0.28, roof: 4.2 };
}
// footprint parts (world plots: axis boxes or oriented boxes) for the checker, sight lines and the walk raster
export function churchParts(c = CHURCH) {
  const D = churchDims(c), out = [], X = v => c.x0 + v, Z = v => c.zc + v, tan = d => Math.tan(d * Math.PI / 180);
  const box = (id, X0, Z0, X1, Z1, o) => out.push({ id: 'eglise-' + id, ...boxObb([X(X0), Z(Z0), X(X1), Z(Z1)]), ...o });
  const obb = (id, cx, cz, ux, uz, hw, hd, o) => out.push({ id: 'eglise-' + id, cx: X(cx), cz: Z(cz), ux, uz, hw, hd, ...o });
  const th = D.T / 2, tb = c.tower.but, ah = c.aisle.h;
  box('tower', 0, -th, D.T, th, { eaves: D.towerTop, roof: 'spire', spire: D.spireTop - D.towerTop });
  [[0, -th], [0, th], [D.T, -th], [D.T, th]].forEach(([cx, cz], k) => {
    const sx = cx ? 1 : -1, sz = cz > 0 ? 1 : -1;
    box(`tb${k}a`, sx < 0 ? cx : cx - 1.25, sz < 0 ? cz - tb : cz, sx < 0 ? cx + 1.25 : cx, sz < 0 ? cz : cz + tb, { eaves: c.tower.stages[1], roof: 'flat' });
    box(`tb${k}b`, sx < 0 ? cx - tb : cx, sz < 0 ? cz : cz - 1.25, sx < 0 ? cx : cx + tb, sz < 0 ? cz + 1.25 : cz, { eaves: c.tower.stages[1], roof: 'flat' });
  });
  const [tx, tz, tr] = D.turret; box('turret', tx - tr, tz - tr, tx + tr, tz + tr, { eaves: D.towerTop + 2.6, roof: 'flat' });
  // nave with its aisles: lean-to aisle roofs, clerestory, the high roof
  const zc = c.zc, nh = c.nave.h, nTan = tan(c.nave.pitch), ridge = D.naveRidge;
  const basilica = (x, z) => { const dn = Math.abs(z - zc); return dn <= D.nw2 ? Math.min(ridge, nh + (D.nw2 + 0.45 - dn) * nTan) : ah + (D.Za - dn) / (D.Za - D.nw2) * c.aisle.rise; };
  box('nave', D.T, -D.Za, D.XNe, D.Za, { eaves: ah, roof: 'basilica', roofFn: basilica });
  box('choir', D.XNe, -D.cw2, D.AV[0][0], D.cw2, { eaves: c.choir.h, roof: 'gable', pitch: c.choir.pitch });
  box('apse', D.AV[0][0], -D.AV[1][1], D.XA, D.AV[1][1], { eaves: c.choir.h, roof: 'gable', pitch: c.choir.pitch });
  const bd = c.buttress.d, bw = c.buttress.w / 2;
  for (let i = 0; i <= D.nb; i++) for (const sd of [-1, 1]) box(`ab${i}${sd > 0 ? 's' : 'n'}`, D.T + i * D.bay - bw, sd > 0 ? D.Za : -D.Za - bd, D.T + i * D.bay + bw, sd > 0 ? D.Za + bd : -D.Za, { eaves: ah + 0.9, roof: 'flat' });
  // choir buttresses: at the bay lines and the apse corners, radial at the apse
  const cb = [];
  for (const sd of [-1, 1]) for (let i = 1; i < c.choir.bays; i++) cb.push([D.XNe + i * D.bay, sd * D.cw2, 0, sd]);
  for (const k of [0, 1, 2, 3]) cb.push([D.AV[k][0], D.AV[k][1], Math.cos(D.apseA[k]), Math.sin(D.apseA[k])]);
  cb.forEach(([bx, bz, dx, dz], k) => { const L = Math.hypot(dx, dz); dx /= L; dz /= L; obb(`cb${k}`, bx + dx * 1.15, bz + dz * 1.15, -dz, dx, 0.5, 1.25, { eaves: c.choir.h - 1.2, roof: 'flat' }); });
  return out;
}

// small solid features
// cast-iron drains out in the open of the squares and courts (clutter.mjs moves each to the nearest free spot), so the rain has somewhere to go
export const SQUARE_DRAINS = [[-9, -58], [9, -58], [14, -69], [-8, -87], [12, -92], [24, -99], [41, -48], [48, -64], [64, -48.5], [70, -64], [85, -48.5], [93, -66], [96, -88], [-91.5, -55], [-36, -47], [-33, 46], [33, 46], [-24, 80], [24, 80]];
export const FEATURES = [
  { id: 'puits', name: 'The old well', kind: 'well', x: -97, z: -58, r: 0.95, h: 0.95 },
  { id: 'fontaine', name: 'Wall fountain', kind: 'fountain', x: -43.4, z: -45, w: 2.2, d: 1.2, h: 0.7 },
  // the market fountain (Place du Marche): an octagonal sandstone basin on a step, a column with four spouts and a carved pine cone on top
  { id: 'fontaine-marche', name: 'Fontaine du Marche', kind: 'basin', x: 92, z: -55, r: 2.2, h: 0.72 },
  // the war memorial (monument aux morts) south of the church axis, front to the west: granite steps, a red sandstone pedestal and
  // obelisk, black granite name tablets (Alsace monuments say "A nos morts", not "pour la France"), corner posts with chains
  { id: 'monument', name: 'Monument aux morts', kind: 'monument', x: 26, z: -80, w: 4.4 },
  // the old phone box beside the post box, now the town's book exchange (bookbox.mjs), door to the square's middle
  { id: 'boite-livres', name: 'Boite a livres', kind: 'bookbox', x: 11.2, z: -49, n: [0, -1], w: 1.0 },
  // the green octagonal newspaper kiosk where the lane from the quay opens on the square, its counter to the north (kiosk.mjs)
  { id: 'kiosque-presse', name: 'Kiosque a journaux', kind: 'presse', x: 7.4, z: -45.2, r: 1.3, face: -1 },
  { id: 'recyclage', name: 'Point recyclage', kind: 'recycle', x: 86.78, z: -36.1, w: 4.2, d: 1.4 },   // three bell banks against the quay row's back wall (civic.mjs)
  // the boules court along the quiet south edge of Place du Petrin (the back walls of Quai Nord, no doors), boules.mjs
  { id: 'boules', name: 'Terrain de petanque', kind: 'boules', x: 20.5, z: -38.4, w: 13, d: 4 },
  // the lavoir: a lean-to wash house against the south quay wall on the wharf, its washing stones on a low step at the water
  { id: 'lavoir', name: 'Lavoir', kind: 'lavoir', x: -38, side: 1, w: 8.4, deep: 0.6 },
  // the bandstand (kiosque a musique) in the empty west half of Le Petrin Square, off the main line, its steps toward the church
  { id: 'kiosque', name: 'Kiosque a musique', kind: 'bandstand', x: -8, z: -74, a: 3.5, h: 1.0 },
  { id: 'grille-villa', name: 'Villa railing', kind: 'railing', a: [-14, 86], b: [14, 86], gap: [-1.6, 1.6], h: 1.4 },
  // the old churchyard: railings on its open sides, a gate opposite the church's north flank
  { id: 'grille-cimetiere', name: 'Churchyard railing', kind: 'railing', a: [38, -110], b: [100, -110], gap: [67.4, 70.6], h: 1.2 },
  { id: 'grille-cimetiere-o', name: 'Churchyard railing (west)', kind: 'railing', a: [38, -122.2], b: [38, -110], h: 1.2 },
  { id: 'grille-cimetiere-e', name: 'Churchyard railing (east)', kind: 'railing', a: [100, -122.2], b: [100, -110], h: 1.2 },
];

// ---------------------------------------------------------------- doors (the 16 places of step 1)
// p = point on the facade, n = outward normal, level = street | wharf
export const DOORS = [
  { id: 'home', name: 'Quai Nord 11 (your flat)', p: [-42.12, -21], n: S, kind: 'house' },
  { id: 'boulangerie', name: 'Boulangerie Moreau', p: [-23, -21], n: S, kind: 'shop' },
  { id: 'cafe', name: 'Cafe Le Petrin', p: [-16, -55.5], n: E, kind: 'shop' },
  { id: 'poste', name: 'La Poste', p: [-16, -40.5], n: E, kind: 'shop' },
  { id: 'eglise', name: 'Eglise Saint-Val (west portal)', p: [CHURCH_X0, CHURCH_ZC], n: Wd },
  { id: 'eclusier', name: "Maison de l'Eclusier (lock)", p: [106, -21], n: S, kind: 'house' },
  { id: 'mairie', name: 'Mairie (town hall)', p: [104, -44.51], n: Wd, kind: 'house' },
  { id: 'ecole', name: 'Ecole primaire', p: [-49.07, 72], n: S, kind: 'house' },
  { id: 'stube', name: 'Chez les Kieffer (Rue du Moulin)', p: [-82, 41.56], n: E, kind: 'house' },
  { id: 'cottage', name: 'Rose Cottage (Cotswold Lane)', p: [-68.603, -58.822], n: [-0.9104, -0.4138], kind: 'house' },
  { id: 'barques', name: 'Location de barques (rowboats)', p: [-30, -8.6], n: S, level: 'wharf' },
  { id: 'musee', name: 'Musee de la Villa Jaune', p: [0, 91 - 2.8 * Math.cos(Math.PI / 12)], n: N, turret: 'villa-jaune' },
  { id: 'cave', name: 'Cave a vins (wine cellar)', p: [30, 8.6], n: N, level: 'wharf' },
  { id: 'salon-the', name: 'Salon de the (tea room)', plot: 'cotswold-e-1a.0', kind: 'shop' },
  { id: 'bibliotheque', name: 'Bibliotheque', p: [-7, 43], n: E, kind: 'shop' },
  { id: 'epicerie', name: 'Epicerie', p: [-74, 48], n: Wd, kind: 'shop' },
  { id: 'pharmacie', name: 'Pharmacie', p: [-30, 21], n: N, kind: 'shop' },
  { id: 'fleuriste', name: 'Fleuriste', p: [-16, -71], n: E, kind: 'shop' },
  { id: 'atelier', name: 'Atelier municipal (lamp round)', p: [104, -57], n: Wd, kind: 'carriage' },
  { id: 'brasserie', name: 'Brasserie du Quai', p: [34, 21], n: N, kind: 'shop' },
  { id: 'winstub', name: 'Winstub du Canal (wine bar)', p: [64.5, 21], n: N, kind: 'shop' },
  { id: 'velours', name: 'Le Velours (piano bar)', p: [-39.5, 21], n: N, kind: 'shop' },
  { id: 'cercle', name: 'Le Cercle (club lounge)', p: [7, 63], n: Wd, kind: 'shop' },
  { id: 'orangerie', name: "L'Orangerie (garden lounge)", p: [52.5, 80], n: N, kind: 'shop' },
  { id: 'librairie', name: 'Librairie du Pont (bookshop)', p: [74, 57.4], n: E, kind: 'shop' },
  { id: 'antiquaire', name: 'Antiquites (antiques)', p: [13, 21], n: N, kind: 'shop' },
  { id: 'tabac', name: 'Tabac-presse', p: [-71, -21], n: S, kind: 'shop' },
  { id: 'chocolatier', name: 'Chocolatier', p: [92.9, 21], n: N, kind: 'shop' },
  { id: 'coiffeur', name: 'Salon de coiffure (barber)', p: [-16, -65], n: E, kind: 'shop' },
  { id: 'galerie', name: "Galerie d'art (gallery)", p: [-74, 39.3], n: Wd, kind: 'shop' },
  { id: 'creperie', name: "Creperie Ty Breizh", p: [-54.1, -21], n: S, kind: 'shop' },
  { id: 'fromagerie', name: "Fromagerie (cheese shop)", p: [-46.7, -21], n: S, kind: 'shop' },
  { id: 'boucherie', name: "Boucherie-charcuterie", p: [-32, -21], n: S, kind: 'shop' },
  { id: 'tourisme', name: "Office de tourisme", p: [17.2, -21], n: S, kind: 'shop' },
  { id: 'glacier', name: "Glacier (ice cream)", p: [-100.3, 21], n: N, kind: 'shop' },
  { id: 'patisserie', name: "Patisserie Hansi", p: [-70.2, 21], n: N, kind: 'shop' },
  { id: 'opticien', name: "Opticien", p: [70.1, 21], n: N, kind: 'shop' },
  { id: 'horloger', name: "Horloger-bijoutier", p: [85.6, 21], n: N, kind: 'shop' },
  { id: 'barport', name: "Bar du Port", p: [100.6, 21], n: N, kind: 'shop' },
  { id: 'pizzeria', name: "Pizzeria Da Marco", p: [-52.4, 21], n: N, kind: 'shop' },
  { id: 'mode', name: "Boutique Odile (clothes)", p: [-13.4, 21], n: N, kind: 'shop' },
  { id: 'grandval', name: "Restaurant Le Grand Val", p: [-7, 63], n: E, kind: 'shop' },
  { id: 'quincaillerie', name: "Quincaillerie Baumann", p: [51, 21], n: N, kind: 'shop' },
  { id: 'jouets', name: "Jouets du Val (toy shop)", p: [7, 42.5], n: Wd, kind: 'shop' },
  { id: 'cinema', name: "Cinema Le Rex", p: [49.6, 72], n: S, kind: 'shop' },
  { id: 'herboriste', name: "Herboristerie", p: [74, 67.1], n: E, kind: 'shop' },
  { id: 'velos', name: "Cycles Meyer (bike shop)", p: [82, 49.4], n: Wd, kind: 'shop' },
  { id: 'mercerie', name: "Mercerie (haberdasher)", p: [-69.8, 80], n: N, kind: 'shop' },
  { id: 'cordonnier', name: "Cordonnier (cobbler)", p: [-25.6, 80], n: N, kind: 'shop' },
  { id: 'laverie', name: "Laverie (launderette)", p: [-17.8, 80], n: N, kind: 'shop' },
  { id: 'poterie', name: "Atelier de poterie (pottery)", p: [26.6, 80], n: N, kind: 'shop' },
  { id: 'photo', name: "Photographe", p: [-41.4, -55], n: S, kind: 'shop' },
  { id: 'primeur', name: "Primeur (greengrocer)", p: [104, -119.5], n: Wd, kind: 'shop' },
  { id: 'poissonnerie', name: "Poissonnerie", p: [104, -72.5], n: Wd, kind: 'shop' },
  { id: 'graineterie', name: "Graineterie (seeds and garden)", p: [104, -64.9], n: Wd, kind: 'shop' },
];

// ---------------------------------------------------------------- interiors (step 9)
// Rooms behind a door, laid out in shop coordinates: s along the shopfront (the kit's face frame: for the cafe
// s runs north to south), d = metres in from the outer wall face, y above the room's floor. The plot's
// ground floor becomes a hollow room (wall 0.3 m; the shopfront glazing is the front wall); upper floors stay solid.
// Real sizes: counter 1.05-1.10 m with a zinc top, bistro tables 0.72-0.76 m, chair seats 0.44-0.48 m,
// banquette seat 0.45 m, aisles 0.9 m and more. The door leaf (1.05 m) swings in; its hinge is on hinge side.
export const INTERIORS = [{
  id: 'cafe', type: 'cafe', plot: 'cafe-petrin', door: 'cafe', name: 'Cafe Le Petrin', wall: 0.3, hinge: -1,
  counter: { s: [-5.2, 3.5], d: 11.0, deep: 0.65, h: 1.08 },          // zinc-topped bar, walk round its south end
  backbar: { d: 12.95, h: 0.92, shelves: [1.55, 1.95, 2.35] },          // back counter, espresso machine, bottle shelves
  pastryCase: { s: [-4.35, -1.75], h: 0.44, deep: 0.55 },               // on the counter, two glass tiers of pastries
  banquette: { s: -5.2, d: [2.0, 8.4], deep: 0.55, seat: 0.45, back: 1.0 },
  tables: [
    { s: -3.0, d: 0.86, kind: 'round', chairs: ['n', 's'], window: true, deco: 'flowers' },   // the window table
    { s: 3.1, d: 0.86, kind: 'round', chairs: ['n', 's'], window: true, deco: 'cups' },
    { s: -4.25, d: 3.0, kind: 'square', chairs: ['s'], deco: 'paper' },
    { s: -4.25, d: 5.2, kind: 'square', chairs: ['s'], deco: 'cups' },
    { s: -4.25, d: 7.4, kind: 'square', chairs: ['s'] },
    { s: -1.5, d: 4.4, kind: 'round', chairs: ['in', 'out'], deco: 'croissant' },
    { s: -1.5, d: 6.9, kind: 'round', chairs: ['in', 'out'] },
    { s: 2.7, d: 3.4, kind: 'round', chairs: ['n', 's', 'in'], deco: 'cups' },
    { s: 2.7, d: 6.0, kind: 'round', chairs: ['n', 's', 'out'] },
    { s: 2.7, d: 8.5, kind: 'round', chairs: ['n', 's'] },
  ],
  lamps: [[-3.0, 0.86], [3.1, 0.86], [-4.0, 3.0], [-4.0, 5.2], [-4.0, 7.4], [-1.5, 4.4], [-1.5, 6.9], [2.7, 3.4], [2.7, 6.0], [2.7, 8.5], [-3.0, 11.3], [-0.2, 11.3], [2.4, 11.3]],
  beams: { step: 1.0, w: 0.18, h: 0.22 }, wainscot: 1.15,
  doors: [{ wall: 'back', s: 4.3, w: 0.9, h: 2.1, sign: 'CUISINE', window: true }, { wall: 'right', d: 9.9, w: 0.8, h: 2.05, sign: 'WC' }],
  mirror: { d: [2.3, 8.1], y: [1.35, 2.45] }, menu: { wall: 'right', d: 7.9, y: 1.55, w: 1.0, h: 1.25 }, clock: { wall: 'right', d: 4.5, y: 2.75 },
  coat: [1.45, 0.5], plants: [[4.65, 0.55], [-4.75, 9.6]],
}, {
  // Boulangerie Moreau on Quai Nord: a narrow, tall shop (6.4 x 6.7 m to the fournil partition). Tomette floor, cream
  // faience to 1.35 m under a green frieze. The counter runs across the room with a glass case of pastries on it;
  // behind it the bread rack fills the back wall (baguettes standing in the top baskets); jams and biscuits on the
  // customers' wall; a wicker stand of baguettes by the window. Counter 0.95 m (French bakery counters 0.9-1.0 m).
  // fit: items in shop coordinates, centre (s, d), width w along their front, depth dp, height h; face = the way
  // their front looks: '-d' toward the shop window, '+d' toward the back, '+s' / '-s' along the room.
  id: 'boulangerie', type: 'shop', plot: 'quai-n2.6', door: 'boulangerie', name: 'Boulangerie Moreau', wall: 0.3, hinge: -1, back: 6.8,
  floor: 'i_terra', wallCol: '#efe6d2', ceilCol: '#efe8d8', dado: 'tile', wainscot: 1.35, tileCol: '#f4ead4', frieze: '#5c7a68', paint: '#4b6655',
  beams: null, lampKind: 'shade', lampDrop: 0.95, lampK: 0.5,
  lamps: [[-1.7, 1.8], [1.5, 1.8], [-1.0, 5.2], [1.9, 5.2]],
  doors: [{ wall: 'back', s: -2.45, w: 0.85, h: 2.05, sign: 'FOURNIL', window: true }],
  fit: [
    { k: 'counter', s: 1.11, d: 3.95, w: 4.22, dp: 0.7, h: 0.95, face: '-d', top: 'marble', col: '#4b6655',
      glass: { x: [-1.95, 1.0], h: 0.42 }, on: [['till', 1.5], ['scale', 1.75], ['bags', -1.6]] },
    { k: 'breadrack', s: 0.6, d: 6.575, w: 4.8, dp: 0.45, h: 2.15, face: '-d' },
    { k: 'shelves', s: -3.01, d: 2.6, w: 2.2, dp: 0.42, h: 1.9, face: '+s', levels: 4, goods: 'grocery' },
    { k: 'baskets', s: 2.62, d: 1.55, w: 0.9, dp: 0.55, h: 0.62, face: '-s' },
    { k: 'board', s: 0.6, d: 6.79, y: 2.35, w: 1.3, h: 0.95, face: '-d', cell: 1 },
  ],
}, {
  // The fleuriste on the church square's west row: grey stone flags, whitewashed walls, zinc buckets of cut flowers on
  // tiered oak staging along both walls and low in the window, a zinc-topped work table with the paper roll and
  // ribbons, vases and pots on the back wall, the cold room door. Staging steps 0.3 m, buckets 30 cm.
  id: 'fleuriste', type: 'shop', plot: 'place-o3.1', door: 'fleuriste', name: 'Fleuriste', wall: 0.3, hinge: -1, back: 7.0,
  floor: 'i_flags', wallCol: '#eeeae0', ceilCol: '#f0ece4', dado: 'none', beams: null, lampKind: 'shade', lampDrop: 1.0, lampK: 0.5,
  lamps: [[-1.6, 2.6], [1.6, 2.6], [0.6, 5.2]],
  doors: [{ wall: 'back', s: -2.0, w: 0.9, h: 2.05, sign: 'FROID' }],
  fit: [
    { k: 'staging', s: -2.33, d: 3.05, w: 3.0, dp: 0.9, h: 0.95, face: '+s', tiers: 3 },
    { k: 'staging', s: 2.33, d: 2.75, w: 2.4, dp: 0.9, h: 0.95, face: '-s', tiers: 3 },
    { k: 'staging', s: -1.75, d: 0.52, w: 1.8, dp: 0.42, h: 0.4, face: '-d', tiers: 1 },
    { k: 'staging', s: 1.75, d: 0.52, w: 1.7, dp: 0.42, h: 0.4, face: '-d', tiers: 1 },
    { k: 'counter', s: 1.2, d: 5.35, w: 3.1, dp: 0.75, h: 0.92, face: '-d', top: 'zinc', col: '#6f8a78', on: [['paper', -0.9], ['ribbons', 0.3], ['till', 1.15]] },
    { k: 'shelves', s: 1.2, d: 6.8, w: 3.0, dp: 0.4, h: 1.85, face: '-d', levels: 4, goods: 'vases' },
    { k: 'plant', s: 2.35, d: 4.32, w: 0.6, dp: 0.6, h: 1.7, face: '-s', kind: 'olive' },
    { k: 'plant', s: -2.4, d: 5.0, w: 0.5, dp: 0.5, h: 1.2, face: '+s', kind: 'fern' },
    { k: 'board', s: -2.765, d: 5.2, y: 1.45, w: 1.0, h: 0.9, face: '+s', cell: 2 },
  ],
}, {
  // The pharmacie on Rue des Jardins' corner block: an old officine. Black and white marble damier, oak dado, a wall of
  // apothecary drawers under shelves of white porcelain jars on the left and along the back, glazed display cabinets
  // on the right, a double-sided gondola of boxed remedies in the middle, the counter with glass-fronted vitrines,
  // a bench and the old weighing scale by the window, the préparatoire door at the back; the green cross outside.
  id: 'pharmacie', type: 'shop', plot: 'ilot-o-n.2', door: 'pharmacie', name: 'Pharmacie', wall: 0.3, hinge: -1, back: 8.6,
  floor: 'i_damier', wallCol: '#f1ede4', ceilCol: '#f3efe8', dado: 'panel', wainscot: 0.95, beams: null, lampKind: 'globe', lampDrop: 1.2, lampK: 0.55,
  lamps: [[-2.5, 2.2], [2.5, 2.2], [-2.5, 5.2], [2.5, 5.2], [1.4, 7.2]],
  doors: [{ wall: 'back', s: -4.7, w: 0.9, h: 2.1, sign: 'PREPARATOIRE', window: true }],
  fit: [
    { k: 'drawers', s: -5.6, d: 4.1, w: 5.2, dp: 0.55, h: 2.75, face: '+s' },
    { k: 'drawers', s: 1.25, d: 8.325, w: 8.6, dp: 0.55, h: 2.75, face: '-d' },
    { k: 'counter', s: 1.25, d: 6.6, w: 5.6, dp: 0.7, h: 0.95, face: '-d', top: 'oak', col: '#3e2a1e', vitrine: true, on: [['till', 2.0], ['scale', -2.2], ['bags', 0.6]] },
    { k: 'vitrine', s: 5.6, d: 3.4, w: 3.6, dp: 0.5, h: 2.2, face: '-s' },
    { k: 'gondola', s: 0.4, d: 3.4, w: 2.6, dp: 0.8, h: 1.35, face: '-s' },
    { k: 'gondola', s: -2.7, d: 4.6, w: 2.0, dp: 0.8, h: 1.3, face: '-s', goods: 'pharma' },
    { k: 'bench', s: -1.9, d: 0.75, w: 1.3, dp: 0.42, h: 0.45, face: '+d' },
    { k: 'weigh', s: 4.9, d: 0.95, w: 0.5, dp: 0.5, h: 1.6, face: '-d' },
    { k: 'cross', s: 4.8, d: -0.62, y: 3.7, w: 0.72, dp: 0.12, h: 0.72, face: '+s' },
  ],
}, {
  // The épicerie on Rue du Moulin: old oak floorboards and beams, shelves of tins, jars and packets to the ceiling on the
  // left wall, Alsace wines on the right, sloped crates of fruit and vegetables in the window and the middle, sacks of
  // potatoes and onions, the cheese counter with a glass case (Comté, Munster, a tomme) and saucissons hanging over it.
  id: 'epicerie', type: 'shop', plot: 'moulin-e.1', door: 'epicerie', name: 'Epicerie', wall: 0.3, hinge: -1, back: 8.0,
  floor: 'i_boards', wallCol: '#ece2cc', ceilCol: '#e8dcc4', dado: 'panel', wainscot: 0.9, beams: { step: 1.1, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.75, lampK: 0.5,
  lamps: [[-1.0, 1.6], [-1.0, 4.4], [2.2, 2.4], [2.2, 5.6]],
  doors: [{ wall: 'back', s: -2.6, w: 0.9, h: 2.05, sign: 'RESERVE' }],
  fit: [
    { k: 'shelves', s: -3.68, d: 3.7, w: 4.6, dp: 0.44, h: 2.6, face: '+s', levels: 5, goods: 'grocery' },
    { k: 'shelves', s: 3.68, d: 2.9, w: 3.0, dp: 0.44, h: 2.4, face: '-s', levels: 5, goods: 'wine' },
    { k: 'crates', s: -2.3, d: 0.78, w: 2.0, dp: 0.75, h: 0.85, face: '-d' },
    { k: 'crates', s: -1.0, d: 3.35, w: 1.6, dp: 0.75, h: 0.85, face: '+s' },
    { k: 'sacks', s: 2.85, d: 0.9, w: 1.1, dp: 0.6, h: 0.6, face: '-d' },
    { k: 'counter', s: 2.25, d: 5.2, w: 3.3, dp: 0.75, h: 0.95, face: '-d', top: 'marble', col: '#7a3a2a', glass: { x: [-1.55, 0.7], h: 0.4, goods: 'cheese' }, on: [['till', 1.2], ['scale', 0.95]] },
    { k: 'shelves', s: 1.9, d: 7.78, w: 3.8, dp: 0.44, h: 2.4, face: '-d', levels: 4, goods: 'grocery' },
    { k: 'hang', s: 1.9, d: 5.45, y: 2.25, w: 2.6, dp: 0.1, h: 0.5, face: '-d' },
    { k: 'board', s: -1.2, d: 7.99, y: 1.45, w: 0.9, h: 0.85, face: '-d', cell: 3 },
  ],
}, {
  // La Poste on the church square's west row: a narrow post office (4.9 m). Grey flags, cream faience to 1.4 m under a
  // Poste-blue frieze. The guichet counter crosses the room behind a glazed screen with two windows; behind it the
  // sorting pigeonholes and parcels; the PO boxes on the left wall, the standing writing desk and the yellow letter box
  // on the right, a brass-post queue rope, the tariff board. Counter 1.0 m, screen to 2.4 m.
  id: 'poste', type: 'shop', plot: 'place-o2.1', door: 'poste', name: 'La Poste', wall: 0.3, hinge: -1, back: 9.0,
  floor: 'i_flags', wallCol: '#f0ead8', ceilCol: '#f2eee4', dado: 'tile', wainscot: 1.4, tileCol: '#f6f0dc', frieze: '#2a4a8a', beams: null,
  lampKind: 'shade', lampDrop: 1.0, lampK: 0.5,
  lamps: [[-0.6, 2.0], [0.6, 4.2], [-0.6, 7.2], [1.2, 7.2]],
  doors: [{ wall: 'back', s: -1.7, w: 0.9, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'counter', s: 0, d: 5.6, w: 4.92, dp: 0.7, h: 1.0, face: '-d', top: 'oak', col: '#2a4a8a', screen: 2.4, on: [['scale', -1.0], ['till', 1.15], ['bags', 0.2]] },
    { k: 'pigeon', s: 0.6, d: 8.82, w: 3.2, dp: 0.36, h: 2.2, face: '-d' },
    { k: 'parcels', s: 2.0, d: 7.4, w: 0.8, dp: 0.6, h: 0.9, face: '-s' },
    { k: 'poboxes', s: -2.31, d: 3.2, w: 3.2, dp: 0.3, h: 2.1, face: '+s' },
    { k: 'desk', s: 2.21, d: 3.4, w: 1.6, dp: 0.5, h: 1.08, face: '-s' },
    { k: 'letterbox', s: 2.36, d: 1.55, w: 0.42, dp: 0.2, h: 1.55, face: '-s' },
    { k: 'rope', s: 0.3, d: 3.0, w: 2.4, dp: 0.1, h: 0.95, face: '+s' },
    { k: 'board', s: -2.445, d: 1.05, y: 1.55, w: 0.9, h: 0.85, face: '+s', cell: 4 },
  ],
}, {
  // The Brasserie du Quai on the south quay's corner block: the cafe's kit grown up. White marble mosaic with lozenges,
  // tall oak panelling, dark beams; a long zinc bar with three beer towers, a red banquette under the gilt mirror,
  // tables in white cloths laid for lunch (choucroute, flammekueche), the bill of fare on the right wall.
  id: 'brasserie', type: 'cafe', plot: 'ilot-e-n.2', door: 'brasserie', name: 'Brasserie du Quai', wall: 0.3, hinge: -1,
  floor: 'i_mosaic', wallCol: '#eadcc0', ceilCol: '#e2d0b0', wainscot: 1.55, lampK: 0.5,
  counter: { s: [-5.18, 3.2], d: 11.0, deep: 0.65, h: 1.08 },
  backbar: { d: 12.95, h: 0.92, shelves: [1.6, 2.0, 2.4] },
  taps: [-3.6, -2.6, 0.3],
  banquette: { s: -5.2, d: [2.0, 8.4], deep: 0.55, seat: 0.45, back: 1.0 },
  tables: [
    { s: -2.5, d: 0.86, kind: 'round', chairs: ['n', 's'], window: true, cloth: true, deco: 'wine' },
    { s: 0.6, d: 0.86, kind: 'round', chairs: ['n', 's'], window: true, cloth: true, deco: 'beer' },
    { s: 3.6, d: 0.86, kind: 'round', chairs: ['n', 's'], window: true, cloth: true, deco: 'dinner' },
    { s: -4.25, d: 3.0, kind: 'square', chairs: ['s'], cloth: true, deco: 'dinner' },
    { s: -4.25, d: 5.2, kind: 'square', chairs: ['s'], cloth: true, deco: 'wine' },
    { s: -4.25, d: 7.4, kind: 'square', chairs: ['s'], cloth: true },
    { s: -1.4, d: 4.2, kind: 'square', chairs: ['in', 'out'], cloth: true, deco: 'dinner' },
    { s: -1.4, d: 6.8, kind: 'square', chairs: ['in', 'out'], cloth: true, deco: 'beer' },
    { s: 1.6, d: 4.2, kind: 'square', chairs: ['in', 'out'], cloth: true, deco: 'wine' },
    { s: 1.6, d: 6.8, kind: 'square', chairs: ['in', 'out'], cloth: true },
    { s: 4.2, d: 3.4, kind: 'round', chairs: ['n', 'in'], cloth: true, deco: 'dinner' },
    { s: 4.2, d: 6.0, kind: 'round', chairs: ['n', 'out'], cloth: true, deco: 'wine' },
    { s: 2.9, d: 9.2, kind: 'round', chairs: ['n', 's'], cloth: true, deco: 'beer' },
  ],
  lamps: [[-2.5, 0.86], [0.6, 0.86], [3.6, 0.86], [-4.0, 3.0], [-4.0, 5.2], [-4.0, 7.4], [-1.4, 5.5], [1.6, 5.5], [4.2, 4.7], [2.9, 9.2], [-3.0, 11.3], [-0.2, 11.3], [2.2, 11.3]],
  beams: { step: 1.2, w: 0.2, h: 0.24 },
  doors: [{ wall: 'back', s: 4.3, w: 0.9, h: 2.1, sign: 'CUISINE', window: true }, { wall: 'right', d: 9.9, w: 0.8, h: 2.05, sign: 'WC' }],
  mirror: { d: [2.3, 8.1], y: [1.7, 2.7] }, menu: { wall: 'right', d: 8.1, y: 1.7, w: 1.0, h: 1.25, cell: 5 }, clock: { wall: 'right', d: 2.0, y: 2.9 },
  coat: [-4.7, 1.45], plants: [[4.75, 2.0], [-4.75, 9.6]],
}, {
  // The bibliothèque on the west block by the avenue: a reading room 14.4 m wide. Oak floorboards and dado, bookcases
  // floor to 2.8 m on three walls with a rolling ladder, two long reading tables with green banker's lamps, the
  // librarian's desk by the door, the card catalogue, a globe in the window, the opening hours, the archives door.
  id: 'bibliotheque', type: 'shop', plot: 'ilot-o-e1.0', door: 'bibliotheque', name: 'Bibliotheque', wall: 0.3, hinge: -1, back: 9.0,
  floor: 'i_boards', wallCol: '#e9e0cc', ceilCol: '#eee6d6', dado: 'panel', wainscot: 0.9, beams: null, lampKind: 'shade', lampDrop: 1.4, lampK: 0.45,
  lamps: [[-3.2, 3.6], [-3.2, 5.6], [0.6, 3.6], [0.6, 5.6], [4.5, 2.6], [4.5, 6.6]],
  doors: [{ wall: 'back', s: -5.6, w: 0.9, h: 2.1, sign: 'ARCHIVES' }],
  fit: [
    { k: 'bookcase', s: -7.025, d: 5.0, w: 7.2, dp: 0.35, h: 2.8, face: '+s', ladder: 2.0 },
    { k: 'bookcase', s: 7.025, d: 5.0, w: 7.2, dp: 0.35, h: 2.8, face: '-s' },
    { k: 'bookcase', s: 0.975, d: 8.825, w: 11.75, dp: 0.35, h: 2.8, face: '-d' },
    { k: 'rtable', s: -3.2, d: 4.6, w: 3.2, dp: 1.9, h: 0.76, face: '+s' },
    { k: 'rtable', s: 0.6, d: 4.6, w: 3.2, dp: 1.9, h: 0.76, face: '+s' },
    { k: 'counter', s: 4.5, d: 2.6, w: 2.4, dp: 0.7, h: 0.95, face: '-d', top: 'oak', col: '#5a3e28', on: [['books', -0.7], ['stamp', 0.2], ['blamp', 0.8]] },
    { k: 'catalog', s: 4.5, d: 5.6, w: 1.2, dp: 0.5, h: 1.25, face: '-s' },
    { k: 'globe', s: -5.8, d: 1.3, w: 0.6, dp: 0.6, h: 1.1, face: '-d' },
    { k: 'board', s: 7.185, d: 0.8, y: 1.5, w: 0.8, h: 0.75, face: '-s', cell: 6 },
  ],
}, {
  // The salon de thé in a Cotswold cottage on the lane: a low room (2.6 m) under dark oak beams, old boards, an
  // inglenook in Cotswold stone with a log fire, a Welsh dresser of blue-and-white china, round tables in white
  // cloths laid for tea (a teapot, cups, a tiered cake stand), the cake counter with glass domes, the tea list.
  id: 'salon', type: 'shop', plot: 'cotswold-e-1a.0', door: 'salon-the', name: 'Salon de the', wall: 0.3, hinge: -1,
  floor: 'i_boards', wallCol: '#efe4cc', ceilCol: '#ece2cc', dado: 'none', beams: { step: 0.9, w: 0.17, h: 0.18 }, lampKind: 'globe', lampDrop: 0.55, lampK: 0.4,
  lamps: [[-1.75, 1.3], [1.75, 1.3], [-1.75, 3.6], [1.3, 3.5], [1.4, 6.1]],
  doors: [{ wall: 'back', s: -1.6, w: 0.8, h: 1.95, sign: 'CUISINE' }],
  fit: [
    { k: 'teatable', s: -1.75, d: 1.3, w: 0.8, dp: 1.6, h: 0.74, face: '-d' },
    { k: 'teatable', s: 1.75, d: 1.3, w: 0.8, dp: 1.6, h: 0.74, face: '-d' },
    { k: 'teatable', s: -1.75, d: 3.6, w: 0.8, dp: 1.6, h: 0.74, face: '-d' },
    { k: 'teatable', s: 1.3, d: 3.5, w: 0.8, dp: 1.6, h: 0.74, face: '-d' },
    { k: 'fireplace', s: -2.55, d: 5.4, w: 1.6, dp: 0.5, h: 1.45, face: '+s' },
    { k: 'dresser', s: 2.575, d: 4.6, w: 1.4, dp: 0.45, h: 2.0, face: '-s' },
    { k: 'counter', s: 1.4, d: 6.1, w: 2.6, dp: 0.6, h: 0.92, face: '-d', top: 'oak', col: '#8a9a88', on: [['cakes', -0.6], ['till', 0.85]] },
    { k: 'board', s: 1.4, d: 7.69, y: 1.25, w: 0.8, h: 0.75, face: '-d', cell: 7 },
  ],
}];
// ---------------------------------------------------------------- your flat (step 9j; its own front door off the hall since step 24)
// Quai Nord 11, ground floor right: a 5.8 x 8.3 m studio behind the entrance hall (hallOf, further down). The fire on the
// party wall with the sofa drawn up to it, the table by the window, kitchen along the back, a shower cabin beside it, the
// bed in the far corner behind a folding screen. Real sizes: worktop 0.90 m, dining table 0.75 m, sofa seat 0.44 m.
INTERIORS.push({
  id: 'home', type: 'home', plot: 'quai-n2.4', door: 'home', name: 'Your flat', wall: 0.3, front: 0.32, hinge: -1, back: 8.6,
  floor: 'i_boards', wallCol: '#ece4d2', ceilCol: '#f1ebdd', dado: 'none', lampKind: 'shade', lampDrop: 1.25, lampK: 0.42, oak: '#b08a5a',
  lamps: [[0.0, 1.95], [-2.0, 4.2], [0.8, 7.0]], kinds: FLATKINDS, several: true,
  doors: [{ wall: 'right', d: 5.2, w: 0.9, h: 2.06, open: true, plate: false }],
  fit: [
    { k: 'mantel', s: -3.405, d: 3.85, w: 1.7, dp: 0.45, h: 1.15, face: '+s' },
    { k: 'rug', s: -2.0, d: 3.85, w: 2.4, dp: 2.0, face: '+s', col: '#8a3a2e' },
    { k: 'ctable', s: -1.85, d: 3.85, w: 1.1, dp: 0.55, h: 0.42, face: '-s' },
    { k: 'sofa', s: -0.72, d: 3.95, w: 2.1, dp: 0.9, h: 0.84, face: '-s', col: '#74807a' },
    { k: 'armchair', s: -2.3, d: 2.45, w: 0.82, dp: 0.82, h: 0.86, face: '+d', col: '#a87c5e' },
    { k: 'flamp', s: -0.72, d: 5.25, w: 0.4, dp: 0.4, h: 1.6, face: '-s' },
    { k: 'dining', s: 0.0, d: 1.95, w: 1.5, dp: 1.85, h: 0.75, face: '-d' },
    { k: 'bookcase', s: 1.725, d: 1.95, w: 1.4, dp: 0.34, h: 2.3, face: '-s' },
    { k: 'armoire', s: 1.6, d: 3.45, w: 1.2, dp: 0.58, h: 2.1, face: '-s' },
    { k: 'kitchen', s: -1.98, d: 8.29, w: 3.3, dp: 0.62, h: 0.9, face: '-d', sink: -0.3, hob: 0.38, fridge: 1 },
    { k: 'sdb', s: -3.06, d: 6.0, w: 1.9, dp: 1.15, h: 2.26, face: '+s', flip: 1, basin: '#eef0ea' },
    { k: 'bed', s: 1.05, d: 7.55, w: 1.5, dp: 2.05, h: 1.05, face: '-d', col: '#7a8c94', throw: '#8a4a34' },
    { k: 'screen', s: -0.05, d: 7.3, w: 1.5, dp: 0.35, h: 1.7, face: '-s', col: '#c8b48e' },
    { k: 'radiator', s: -2.62, d: 0.39, w: 0.9, dp: 0.12, h: 0.7, face: '+d' },
    { k: 'radiator', s: 0.0, d: 0.39, w: 0.9, dp: 0.12, h: 0.7, face: '+d' },
    { k: 'hall', s: -1.3, d: 0.49, w: 0.8, dp: 0.34, h: 0.8, face: '+d' },
    { k: 'plant', s: -3.3, d: 0.75, w: 0.5, dp: 0.5, h: 1.1, face: '+s', kind: 'fern' },
    { k: 'mat', s: 1.44, d: 5.2, w: 0.8, dp: 0.5, h: 0.015, face: '-s', col: '#6a5a42' },
    { k: 'frame', s: 1.89, d: 6.35, y: 1.5, w: 0.7, h: 0.5, face: '-s', pic: 'canal' },
    { k: 'frame', s: 1.05, d: 8.59, y: 1.55, w: 0.55, h: 0.7, face: '-d', pic: 'portrait' },
  ],
});
// ---------------------------------------------------------------- the lock keeper's house (step 9k)
// Maison de l'Eclusier by the lock: the ground-floor room where the keeper works and eats; stone flags, whitewash, oak
// beams, a cast-iron wood stove with its flue, the passage ledger, the VHF radio and telephone on a bureau, oilskins,
// windlass and boathook on a peg rail, a lifebuoy, the tariff board, a chart of the canal; the stair door and the store.
INTERIORS.push({
  id: 'eclusier', type: 'home', plot: 'maison-eclusier', door: 'eclusier', name: "Maison de l'Eclusier", wall: 0.3, front: 0.4, hinge: 1, back: 6.2,
  floor: 'i_flags', wallCol: '#ece6d8', ceilCol: '#e8e2d2', dado: 'none', beams: { step: 1.0, w: 0.18, h: 0.2 }, lampKind: 'shade', lampDrop: 0.95, lampK: 0.4, oak: '#9a7a52',
  lamps: [[-3.0, 3.3], [3.3, 4.4]],
  doors: [{ wall: 'back', s: -0.9, w: 0.85, h: 2.05, plate: false }, { wall: 'back', s: 5.0, w: 0.8, h: 2.0, plate: false }],
  fit: [
    { k: 'stove', s: -3.0, d: 5.75, w: 0.7, dp: 0.9, h: 0.78, face: '-d' },
    { k: 'dining', s: -3.0, d: 3.1, w: 1.6, dp: 1.85, h: 0.76, face: '-d', bare: true },
    { k: 'dresser', s: -5.46, d: 3.2, w: 1.4, dp: 0.48, h: 2.0, face: '+s' },
    { k: 'bureau', s: 3.3, d: 5.75, w: 1.4, dp: 0.9, h: 0.76, face: '-d' },
    { k: 'board', s: 1.55, d: 6.19, y: 1.35, w: 1.0, h: 0.85, face: '-d', cell: 8 },
    { k: 'bookcase', s: 5.53, d: 3.4, w: 1.2, dp: 0.34, h: 2.0, face: '-s', binders: true },
    { k: 'frame', s: 5.7, d: 1.6, y: 1.3, w: 1.1, h: 0.8, face: '-s', pic: 'chart' },
    { k: 'pegs', s: -5.55, d: 1.35, w: 1.4, dp: 0.3, h: 1.75, face: '+s' },
    { k: 'plant', s: 1.25, d: 0.75, w: 0.5, dp: 0.5, h: 1.2, face: '-s', kind: 'fern' },
  ],
});
// ---------------------------------------------------------------- the mairie (Place du Marche)
// The ground floor of a small Alsace mairie is the salle du conseil, which is also the salle des mariages: a long oak
// council table with the mayor's chair at its head, the tricolour and the European flag in a stand behind it, Marianne
// on a pedestal, the President's portrait (every mairie hangs it), the Declaration of the Rights of Man framed, the
// commune's map, the cork board of notices, the secretary's counter by the door with the register and the stamp,
// chairs in rows for a wedding. Parquet, cream walls over oak panelling, opal globes. Door on the square (west).
INTERIORS.push({
  id: 'mairie', type: 'home', plot: 'marche-e.9', door: 'mairie', name: 'Mairie', wall: 0.3, front: 0.4, hinge: 1, back: 10.2,
  floor: 'i_boards', wallCol: '#ece2cc', ceilCol: '#f2ebdc', dado: 'panel', wainscot: 1.0, beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.5, oak: '#8a6038',
  lamps: [[0.6, 3.4], [0.6, 6.6], [-2.6, 2.0]],
  doors: [{ wall: 'back', s: -1.95, w: 0.9, h: 2.1, plate: false }],
  fit: [
    { k: 'rtable', s: 0.7, d: 5.2, w: 3.4, dp: 1.0, h: 0.76, face: '+s' },
    { k: 'armchair', s: 0.7, d: 7.35, w: 0.82, dp: 0.82, h: 0.95, face: '-d', col: '#84584e' },
    { k: 'flagstand', s: -0.3, d: 9.75, w: 0.5, dp: 0.5, h: 2.4, face: '-d' },
    { k: 'bust', s: 2.4, d: 9.6, w: 0.44, dp: 0.44, h: 1.75, face: '-d', cap: true },
    { k: 'frame', s: 1.45, d: 10.18, y: 1.55, w: 0.5, h: 0.66, face: '-d', pic: 'portrait' },
    { k: 'frame', s: 4.03, d: 6.4, y: 1.3, w: 0.66, h: 0.92, face: '-s', pic: 'ddhc' },
    { k: 'frame', s: 4.03, d: 3.6, y: 1.35, w: 1.0, h: 0.7, face: '-s', pic: 'chart' },
    { k: 'frame', s: -4.03, d: 5.0, y: 1.2, w: 1.1, h: 0.85, face: '+s', pic: 'notices' },
    { k: 'counter', s: 2.7, d: 1.75, w: 1.6, dp: 0.6, h: 0.95, face: '-s', col: '#3e4e5e', on: [['books', -0.4], ['stamp', 0.15], ['till', 0.55]] },
    { k: 'bench', s: -2.75, d: 3.0, w: 1.7, dp: 0.45, h: 0.45, face: '+d' },
    { k: 'bench', s: -2.75, d: 4.3, w: 1.7, dp: 0.45, h: 0.45, face: '+d' },
    { k: 'bench', s: -2.75, d: 5.6, w: 1.7, dp: 0.45, h: 0.45, face: '+d' },
    { k: 'plant', s: -3.5, d: 9.6, w: 0.5, dp: 0.5, h: 1.4, face: '-d', kind: 'palm' },
    { k: 'radiator', s: 3.6, d: 8.6, w: 0.9, dp: 0.12, h: 0.7, face: '-s' },
    { k: 'clock', s: -3.9, d: 7.9, w: 0.5, dp: 0.3, h: 2.0, face: '+s' },
  ],
});
// ---------------------------------------------------------------- the village school (Rue des Jardins)
// The ecole primaire's ground floor: one classroom 13 m long (a village school's single class) and, through a doorway
// in the partition, the headmaster's office. The blackboard on the end wall with the day's lesson in chalk, the
// teacher's desk on its platform (estrade) with the register and the hand bell, four rows of old double desks on cast
// iron with the bench behind and an inkwell each, a cast-iron stove with its flue, the map of France, the children's
// drawings pinned up along the back wall, a class library. The office: a desk, box files, a drawing on the wall.
INTERIORS.push({
  id: 'ecole', type: 'home', plot: 'ilot-o-s.0', door: 'ecole', name: 'Ecole primaire', wall: 0.3, front: 0.45, hinge: -1, back: 9.5,
  floor: 'i_boards', wallCol: '#e8e4cc', ceilCol: '#f0ecdc', dado: 'panel', wainscot: 1.15, beams: null, lampKind: 'globe', lampDrop: 0.8, lampK: 0.55, oak: '#7e5a36',
  lamps: [[-7.0, 2.8], [-7.0, 6.6], [-3.4, 2.8], [-3.4, 6.6], [0.4, 2.8], [0.4, 6.6], [6.6, 4.6]],
  doors: [{ wall: 'back', s: 2.25, w: 0.9, h: 2.1, plate: false }, { wall: 'back', s: 8.2, w: 0.8, h: 2.0, plate: false }],
  fit: [
    { k: 'partition', s: 3.4, d: 4.975, w: 9.05, dp: 0.12, face: '+s', door: 2.5 },
    { k: 'blackboard', s: -9.88, d: 4.6, y: 0.95, w: 3.0, h: 1.2, face: '+s' },
    { k: 'estrade', s: -8.62, d: 4.6, w: 2.4, dp: 1.6, face: '+s' },
    { k: 'schooldesks', s: -3.8, d: 4.6, w: 4.8, dp: 3.3, face: '-s', rows: 4, cols: 4, dx: 1.5, dz: 1.1 },
    { k: 'frame', s: -6.4, d: 9.48, y: 1.3, w: 1.3, h: 1.1, face: '-d', pic: 'france' },
    ...[-3.9, -3.2, -2.5, -1.8, -1.1].map((x, k) => ({ k: 'frame', s: x, d: 9.48, y: 1.55 + (k % 2) * 0.06, w: 0.42, h: 0.3, face: '-d', pic: 'kids' })),
    { k: 'stove', s: 0.4, d: 8.4, w: 0.7, dp: 0.9, h: 0.78, face: '-d' },
    { k: 'bookcase', s: 3.17, d: 4.3, w: 1.6, dp: 0.34, h: 1.8, face: '-s' },
    { k: 'globe', s: -9.25, d: 8.6, w: 0.5, dp: 0.5, h: 1.0, face: '+s' },
    { k: 'radiator', s: -6.2, d: 0.62, w: 1.0, dp: 0.12, h: 0.7, face: '+d' },
    { k: 'radiator', s: -1.9, d: 0.62, w: 1.0, dp: 0.12, h: 0.7, face: '+d' },
    { k: 'bureau', s: 6.6, d: 6.6, w: 1.4, dp: 0.9, h: 0.76, face: '-d', noRadio: true },
    { k: 'bookcase', s: 9.73, d: 4.4, w: 2.2, dp: 0.34, h: 2.2, face: '-s', binders: true },
    { k: 'frame', s: 3.48, d: 6.6, y: 1.4, w: 0.5, h: 0.38, face: '-s', pic: 'kids' },
    { k: 'plant', s: 9.4, d: 8.9, w: 0.5, dp: 0.5, h: 1.2, face: '-s', kind: 'fern' },
  ],
});
// ---------------------------------------------------------------- a home: the Alsace stube (Rue du Moulin)
// In a half-timbered house the stube is the heart of it: oak panelling, a low beamed ceiling, the Eckbank (corner
// bench) round the table in the corner between the street windows, a Kelsch-check cloth, the Herrgottswinkel with the
// crucifix above the bench's corner, and in the opposite corner the Kachelofen (green faience stove) with its Ofenbank,
// fired from the kitchen behind; a painted dresser, a comtoise clock, a rug, an armchair drawn up to the stove.
INTERIORS.push({
  id: 'stube', type: 'home', plot: 'moulin-w.0', door: 'stube', name: 'Chez les Kieffer', wall: 0.3, front: 0.32, hinge: -1, back: 6.4,
  floor: 'i_boards', wallCol: '#eadcc0', ceilCol: '#d6c09a', dado: 'panel', wainscot: 1.1, beams: { step: 0.8, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.85, lampK: 0.42, oak: '#7a5232',
  lamps: [[-2.48, 1.24], [-0.4, 3.7]], kinds: FLATKINDS,
  doors: [{ wall: 'right', d: 2.75, w: 0.9, h: 2.06, open: true, plate: false }],
  fit: [
    { k: 'eckbank', s: -2.48, d: 1.24, w: 1.4, dp: 0.85, face: '-d' },
    { k: 'kachelofen', s: 1.33, d: 5.9, w: 1.1, dp: 0.9, h: 1.95, face: '-d' },
    { k: 'kitchen', s: -2.2, d: 6.09, w: 2.7, dp: 0.62, h: 0.9, face: '-d', sink: -0.5, hob: 0.4, fridge: -1, col: '#7a8a72' },
    { k: 'dresser', s: -3.4, d: 4.15, w: 1.2, dp: 0.48, h: 2.0, face: '+s' },
    { k: 'clock', s: 1.75, d: 4.3, w: 0.5, dp: 0.3, h: 2.1, face: '-s' },
    { k: 'rug', s: -0.6, d: 3.6, w: 2.2, dp: 1.6, face: '-d', col: '#7a2a24' },
    { k: 'armchair', s: 0.2, d: 4.7, w: 0.82, dp: 0.82, h: 0.9, face: '+s', col: '#76806a' },
    { k: 'frame', s: 0.2, d: 6.38, y: 1.5, w: 0.5, h: 0.62, face: '-d', pic: 'portrait' },
    { k: 'frame', s: -3.63, d: 2.75, y: 1.4, w: 0.8, h: 0.55, face: '+s', pic: 'vines' },
    { k: 'plant', s: 1.0, d: 0.75, w: 0.45, dp: 0.45, h: 0.9, face: '-d', kind: 'fern' },
  ],
});
// ---------------------------------------------------------------- a Cotswold cottage (step 18d): the living kitchen
// Rose Cottage on the lane: a low room under dark oak beams, worn limestone flags, limewashed walls; an inglenook with a
// fire on the gable wall and two armchairs drawn up to it, a scrubbed table in the middle under herbs drying from a beam,
// the dresser on the back wall, a clock, books, the back door to the garden.
INTERIORS.push({
  id: 'cottage', type: 'home', plot: 'cotswold-e-2a.0', door: 'cottage', name: 'Rose Cottage', wall: 0.3, front: 0.32, hinge: -1, back: 7.4,
  floor: 'i_flags', wallCol: '#efe6d2', ceilCol: '#e8dcc4', dado: 'none', beams: { step: 0.85, w: 0.18, h: 0.2 }, lampKind: 'shade', lampDrop: 0.55, lampK: 0.4, oak: '#5a3c24',
  lamps: [[0.6, 4.4], [-2.6, 4.2]],
  doors: [{ wall: 'back', s: -2.9, w: 0.8, h: 1.9, plate: false }],
  fit: [
    { k: 'fireplace', s: -3.8, d: 4.2, w: 1.8, dp: 0.5, h: 1.45, face: '+s' },
    { k: 'rug', s: -2.55, d: 4.2, w: 1.5, dp: 2.4, face: '-d', col: '#6a3a2a' },
    { k: 'armchair', s: -2.55, d: 2.85, w: 0.82, dp: 0.82, h: 0.9, face: '-s', col: '#6a5a3a' },
    { k: 'armchair', s: -2.55, d: 5.55, w: 0.82, dp: 0.82, h: 0.9, face: '-s', col: '#6c7680' },
    { k: 'dining', s: 0.7, d: 4.5, w: 1.5, dp: 1.85, h: 0.76, face: '-d', bare: true },
    { k: 'hang', s: 0.7, d: 4.5, y: 2.0, w: 1.6, dp: 0.1, h: 0.5, face: '-d', herbs: true },
    { k: 'dresser', s: 1.0, d: 7.16, w: 1.6, dp: 0.48, h: 2.0, face: '-d' },
    { k: 'clock', s: 3.9, d: 4.6, w: 0.5, dp: 0.3, h: 2.0, face: '-s' },
    { k: 'bookcase', s: 3.88, d: 6.4, w: 1.2, dp: 0.34, h: 1.8, face: '-s' },
    { k: 'frame', s: -0.8, d: 7.38, y: 1.6, w: 0.5, h: 0.62, face: '-d', pic: 'portrait' },
    { k: 'frame', s: 4.03, d: 3.2, y: 1.45, w: 0.7, h: 0.5, face: '-s', pic: 'mountain' },
    { k: 'plant', s: -1.2, d: 0.75, w: 0.45, dp: 0.45, h: 0.8, face: '-d', kind: 'fern' },
  ],
});
// ---------------------------------------------------------------- the wine cellar (step 9l)
// Cave a vins: a barrel-vaulted cellar dug under the south quay street, entered from the wharf through a plank door in
// the 1 m quay wall. Limestone walls and vault (springing 1.5 m, crown 2.6 m: 0.6 m of fill under the street), flagged
// floor, bottle racks down both walls, casks on chocks, a cask for a tasting table, bare bulbs. The footprint stays under
// the quay street (the houses start at z 21). cellar: inner width, inner depth, quay wall, side and back walls.
INTERIORS.push({
  id: 'cave', type: 'cellar', plot: 'cellar-cave', door: 'cave', name: 'Cave a vins', wall: 0.5, front: 1.0, hinge: 1,
  cellar: { w: 5.2, d: 9.0, front: 1.0, wall: 0.5, door: [1.1, 2.05] }, vault: { spring: 1.5 },
  floor: 'i_flags', wallMat: 'i_flags', wallCol: '#b8aa8e', ceilCol: '#b0a286', dado: 'none', lampKind: 'bulb', lampDrop: 0.35, lampK: 0.75, oak: '#8a6a44',
  lamps: [[0, 2.4], [0, 5.6], [0, 8.4]],
  doors: [{ wall: 'back', s: 1.6, w: 0.8, h: 1.9, plate: false }],
  fit: [
    { k: 'winerack', s: -2.43, d: 4.6, w: 6.4, dp: 0.34, h: 1.45, face: '+s' },
    { k: 'winerack', s: 2.43, d: 4.0, w: 5.2, dp: 0.34, h: 1.45, face: '-s' },
    { k: 'casks', s: -0.9, d: 9.4, w: 2.6, dp: 0.9, h: 1.3, face: '-d' },
    { k: 'casktable', s: 0.6, d: 3.6, w: 0.62, dp: 0.62, h: 0.95, face: '-d' },
    { k: 'board', s: 2.6, d: 7.6, y: 1.55, w: 0.8, h: 0.75, face: '-s', cell: 9 },
  ],
});
// ---------------------------------------------------------------- the rowing-boat hire (step 9m)
// Location de barques: a vaulted store in the north quay wall where the boats' gear is kept: a clinker rowboat upturned
// on trestles for its winter varnish, oars racked on iron brackets, life jackets on hooks, fenders and rope, the hire
// counter and its price board. Same cellar shell as the wine cellar.
INTERIORS.push({
  id: 'barques', type: 'cellar', plot: 'cellar-barques', door: 'barques', name: 'Location de barques', wall: 0.5, front: 1.0, hinge: 1,
  cellar: { w: 4.6, d: 7.5, front: 1.0, wall: 0.5, door: [1.1, 2.05] }, vault: { spring: 1.5 },
  floor: 'i_flags', wallMat: 'i_flags', wallCol: '#c2b69c', ceilCol: '#bcb096', dado: 'none', lampKind: 'bulb', lampDrop: 0.35, lampK: 0.8, oak: '#9a7a52',
  lamps: [[0, 2.6], [0, 5.8]],
  doors: [],
  fit: [
    { k: 'hull', s: 0.2, d: 5.2, w: 1.35, dp: 3.6, h: 1.15, face: '-d' },
    { k: 'oars', s: -2.12, d: 4.6, w: 2.6, dp: 0.36, h: 1.3, face: '+s' },
    { k: 'jackets', s: 2.1, d: 4.6, w: 2.2, dp: 0.4, h: 1.45, face: '-s' },
    { k: 'counter', s: 1.25, d: 2.25, w: 1.3, dp: 0.55, h: 0.95, face: '-d', top: 'oak', col: '#4a6a7a', on: [['till', 0.35], ['books', -0.3]] },
    { k: 'board', s: 0.9, d: 8.49, y: 1.15, w: 0.8, h: 0.75, face: '-d', cell: 10 },
  ],
});
// ---------------------------------------------------------------- the municipal workshop (step 9n)
// Atelier municipal, behind a pair of carriage doors on the market square: where the lamp round starts. Concrete
// floor at street level, whitewash, a long workbench with a vise and a pegboard of outlined tools, lantern heads being
// serviced, steel racking of bulbs, glass and paint, the long lamplighter's ladder hung on the wall, the handcart, the
// round's board; the yard door at the back.
INTERIORS.push({
  id: 'atelier', type: 'home', plot: 'marche-e.8', door: 'atelier', name: 'Atelier municipal', wall: 0.3, front: 0.4, hinge: 1, back: 9.0,
  floor: 'i_flags', wallCol: '#e6e2d6', ceilCol: '#e2ded2', dado: 'none', beams: { step: 1.8, w: 0.2, h: 0.28 }, lampKind: 'shade', lampDrop: 0.9, lampK: 0.6, oak: '#9a7a52',
  lamps: [[-1.0, 7.6], [1.2, 4.2], [-2.6, 4.6]],
  doors: [{ wall: 'back', s: 3.2, w: 0.9, h: 2.1, plate: false }],
  fit: [
    { k: 'workbench', s: -1.0, d: 8.6, w: 3.4, dp: 0.75, h: 0.9, face: '-d', lantern: true },
    { k: 'racking', s: -3.89, d: 5.0, w: 3.0, dp: 0.5, h: 2.2, face: '+s' },
    { k: 'ladder', s: 3.99, d: 5.6, w: 5.6, dp: 0.3, h: 1.8, face: '-s' },
    { k: 'cart', s: 2.0, d: 5.2, w: 1.2, dp: 2.3, h: 0.9, face: '-d' },
    { k: 'lanterns', s: -1.3, d: 5.4, w: 1.6, dp: 0.6, h: 0.75, face: '-d' },
    { k: 'board', s: 1.75, d: 8.99, y: 1.3, w: 0.8, h: 0.75, face: '-d', cell: 11 },
  ],
});
// ---------------------------------------------------------------- the Musee de la Villa Jaune (step 9o)
// The villa's ground floor is the town museum. The round turret's ground floor is the entrance hall (a glazed door in
// its front facet, two windows, cream plaster, a marble damier, the ticket desk and a bust); its back half opens straight
// into the gallery: oxblood walls over oak panelling, oak boards, the town in a glass-cased model, paintings of the canal,
// the valley and the villa, table cases of keys, coins and deeds, cabinets of the town's old things, leather benches.
// turret: wall, door [w, h], windows [w, h, sill] in the facets either side of the door.
INTERIORS.push({
  id: 'musee', type: 'museum', plot: 'villa-jaune', door: 'musee', name: 'Musee de la Villa Jaune', wall: 0.4, front: 0.4, hinge: -1,
  turret: { wall: 0.4, door: [1.0, 2.5], win: [0.6, 1.5, 1.15], col: '#2e4a3a' }, rotCol: '#e8dec6',
  floor: 'i_boards', wallCol: '#8a3a32', ceilCol: '#efe8d8', wainscot: 1.0, frontDado: true, lampKind: 'globe', lampDrop: 1.1, lampK: 0.6, oak: '#8a6438',
  lamps: [[-6.8, 3.3], [-2.4, 2.6], [2.4, 2.6], [6.8, 3.3], [0, -1.1]],
  doors: [{ wall: 'back', s: 2.6, w: 0.9, h: 2.2 }],
  fit: [
    { k: 'counter', s: -1.4, d: -0.75, w: 1.1, dp: 0.55, h: 0.95, face: '+s', top: 'oak', col: '#2e4a3a', on: [['till', 0.25], ['books', -0.25]] },
    { k: 'bust', s: 1.45, d: -0.8, w: 0.42, dp: 0.42, h: 1.65, face: '-s' },
    { k: 'model', s: 0, d: 3.6, w: 2.0, dp: 1.2, h: 0.95, face: '-d' },
    { k: 'ottoman', s: -4.6, d: 3.4, w: 1.4, dp: 0.5, h: 0.45, face: '+d' },
    { k: 'ottoman', s: 4.6, d: 3.4, w: 1.4, dp: 0.5, h: 0.45, face: '+d' },
    { k: 'showcase', s: -6.8, d: 1.9, w: 1.4, dp: 0.7, h: 0.9, face: '-d' },
    { k: 'showcase', s: 6.8, d: 1.9, w: 1.4, dp: 0.7, h: 0.9, face: '-d' },
    { k: 'vitrine', s: -9.35, d: 3.3, w: 2.0, dp: 0.5, h: 2.1, face: '+s', goods: 'relics', back: '#4a3442' },
    { k: 'vitrine', s: 9.35, d: 3.3, w: 2.0, dp: 0.5, h: 2.1, face: '-s', goods: 'relics', back: '#4a3442' },
    { k: 'plant', s: -9.0, d: 0.95, w: 0.5, dp: 0.5, h: 1.1, face: '+d', kind: 'fern' },
    { k: 'plant', s: 9.0, d: 0.95, w: 0.5, dp: 0.5, h: 1.1, face: '+d', kind: 'fern' },
    { k: 'frame', s: -7.4, d: 6.2, y: 1.45, w: 1.5, h: 1.05, face: '-d', pic: 'canal', label: true },
    { k: 'frame', s: -4.6, d: 6.2, y: 1.4, w: 0.8, h: 1.1, face: '-d', pic: 'portrait', label: true },
    { k: 'frame', s: 0, d: 6.2, y: 1.35, w: 2.2, h: 1.25, face: '-d', pic: 'chart', label: true },
    { k: 'frame', s: 4.6, d: 6.2, y: 1.5, w: 1.4, h: 1.0, face: '-d', pic: 'mountain', label: true },
    { k: 'frame', s: 7.4, d: 6.2, y: 1.5, w: 1.3, h: 0.95, face: '-d', pic: 'villa', label: true },
    { k: 'frame', s: -9.6, d: 3.3, y: 2.55, w: 0.75, h: 0.95, face: '+s', pic: 'portrait' },
    { k: 'frame', s: 9.6, d: 3.3, y: 2.55, w: 1.2, h: 0.85, face: '-s', pic: 'vines' },
    { k: 'board', s: 2.78, d: 0.4, y: 1.25, w: 0.55, h: 0.52, face: '+d', cell: 12 },
  ],
});
// the turret of a museum: its door facet, its windows, the wall's outer and inner apothems (facet k faces angle k * 2pi / n)
// ---------------------------------------------------------------- lounges in the empty shopfronts
// Four shopfronts that stood empty are bars and lounges, each in its own style, built from the shop kit (interior.mjs).
// Real sizes: bar counters 1.05 m, bar stools 0.76 m, armchair seats 0.44 m, lounge tables (gueridons) 0.62 m,
// a baby grand 1.5 x 1.7 m, a French carom billiard table 2.84 x 1.42 m playing field (no pockets), winstub tables 0.76 m.
// The Winstub du Canal on the south quay: an Alsace wine bar. Dark oak panelling to 1.6 m, ochre plaster, heavy beams,
// oak boards; long tables in red and white checked cloths with benches, a pichet of riesling and green-stemmed glasses;
// the oak bar with stools, bottles of Alsace wine on the shelves behind, the wine list on a slate.
INTERIORS.push({
  id: 'winstub', type: 'shop', plot: 'quai-s3.0', door: 'winstub', name: 'Winstub du Canal', wall: 0.3, hinge: -1, back: 9.0,
  floor: 'i_boards', floorTint: [0.62, 0.5, 0.42], wallCol: '#d8bf8a', ceilCol: '#c9b088', wainscot: 1.6, panel: [0.95, 0.68, 0.48],
  beams: { step: 0.9, w: 0.2, h: 0.22 }, lampKind: 'shade', lampDrop: 1.05, lampK: 0.42, oak: '#6a4a30',
  lamps: [[-2.55, 2.0], [-2.55, 4.2], [-2.55, 6.4], [0.3, 2.4], [1.6, 6.6]],
  doors: [{ wall: 'back', s: -2.9, w: 0.85, h: 2.05, sign: 'CUISINE' }],
  fit: [
    { k: 'counter', s: 1.6, d: 6.6, w: 4.2, dp: 0.65, h: 1.05, face: '-d', top: 'oak', col: '#4a3424', rail: true, on: [['bottles', -1.4], ['glasses', -0.3], ['till', 1.5]] },
    { k: 'shelves', s: 1.6, d: 8.79, w: 3.6, dp: 0.4, h: 2.1, face: '-d', levels: 4, goods: 'wine' },
    { k: 'stools', s: 1.9, d: 5.75, w: 2.6, dp: 0.4, h: 0.76, face: '-d', col: '#5a3a24' },
    { k: 'wtable', s: -2.55, d: 2.0, w: 1.6, dp: 1.75, h: 0.76, face: '+s' },
    { k: 'wtable', s: -2.55, d: 4.2, w: 1.6, dp: 1.75, h: 0.76, face: '+s' },
    { k: 'wtable', s: -2.55, d: 6.4, w: 1.6, dp: 1.75, h: 0.76, face: '+s' },
    { k: 'wtable', s: 0.3, d: 2.4, w: 1.4, dp: 1.75, h: 0.76, face: '-d' },
    { k: 'frame', s: -3.84, d: 3.1, y: 1.75, w: 0.9, h: 0.6, face: '+s', pic: 'vines' },
    { k: 'frame', s: -3.84, d: 5.3, y: 1.75, w: 0.9, h: 0.6, face: '+s', pic: 'chart' },
    { k: 'board', s: 3.84, d: 3.2, y: 1.7, w: 1.0, h: 0.8, face: '-s', cell: 13 },
  ],
});
// Le Velours on the south quay's west block: a piano bar in the 1930s style. Black and white damier, oxblood velvet walls
// over dark panelling, opal globes turned low; a baby grand with its lid up in the corner, velvet armchairs round
// marble gueridons, a velvet sofa, palms by the window, a marble bar with a brass foot rail and leather stools.
INTERIORS.push({
  id: 'velours', type: 'shop', plot: 'ilot-o-n.1', door: 'velours', name: 'Le Velours', wall: 0.3, hinge: -1, back: 11.0,
  floor: 'i_damier', wallCol: '#7c2c38', ceilCol: '#7a6458', wainscot: 1.0, panel: [0.6, 0.42, 0.32], beams: null,
  lampKind: 'globe', lampDrop: 0.7, lampK: 0.5, oak: '#3a2620',
  lamps: [[-4.6, 2.2], [4.6, 2.2], [0, 4.8], [5.5, 5.6], [-4.8, 6.6], [3.5, 9.2], [0, 7.6]],
  doors: [{ wall: 'back', s: -5.8, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'piano', s: -5.15, d: 7.2, w: 1.5, dp: 2.5, h: 1.0, face: '+s' },
    { k: 'counter', s: 3.5, d: 9.2, w: 5.0, dp: 0.65, h: 1.05, face: '-d', top: 'marble', col: '#1f1a18', rail: true, on: [['bottles', -1.9], ['shaker', 0.4], ['glasses', -0.8], ['till', 2.0]] },
    { k: 'shelves', s: 3.5, d: 10.79, w: 4.6, dp: 0.4, h: 2.2, face: '-d', levels: 4, goods: 'wine' },
    { k: 'stools', s: 3.6, d: 8.3, w: 4.2, dp: 0.4, h: 0.76, face: '-d', col: '#7a1f2a' },
    { k: 'gueridon', s: -4.6, d: 2.2, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'armchair', s: -5.5, d: 2.2, w: 0.82, dp: 0.82, h: 0.86, face: '+s', col: '#7a1f2a' },
    { k: 'armchair', s: -3.7, d: 2.2, w: 0.82, dp: 0.82, h: 0.86, face: '-s', col: '#7a1f2a' },
    { k: 'gueridon', s: 4.6, d: 2.2, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'armchair', s: 3.7, d: 2.2, w: 0.82, dp: 0.82, h: 0.86, face: '+s', col: '#2e4a4a' },
    { k: 'armchair', s: 5.5, d: 2.2, w: 0.82, dp: 0.82, h: 0.86, face: '-s', col: '#2e4a4a' },
    { k: 'rug', s: 0, d: 4.8, w: 2.8, dp: 2.4, face: '-d', col: '#4a1a22' },
    { k: 'gueridon', s: 0, d: 4.8, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'armchair', s: -0.95, d: 4.8, w: 0.82, dp: 0.82, h: 0.86, face: '+s', col: '#7a1f2a' },
    { k: 'armchair', s: 0.95, d: 4.8, w: 0.82, dp: 0.82, h: 0.86, face: '-s', col: '#7a1f2a' },
    { k: 'sofa', s: 6.55, d: 5.6, w: 2.1, dp: 0.9, h: 0.84, face: '-s', col: '#7a1f2a' },
    { k: 'gueridon', s: 5.4, d: 5.6, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'plant', s: -6.6, d: 0.7, w: 0.7, dp: 0.7, h: 2.0, face: '+d', kind: 'palm' },
    { k: 'plant', s: 6.6, d: 0.7, w: 0.7, dp: 0.7, h: 2.0, face: '+d', kind: 'palm' },
    { k: 'flamp', s: -6.6, d: 4.8, w: 0.4, dp: 0.4, h: 1.6, face: '+s' },
    { k: 'frame', s: -7.04, d: 3.4, y: 1.5, w: 0.8, h: 1.0, face: '+s', pic: 'portrait' },
    { k: 'frame', s: 7.04, d: 8.2, y: 1.5, w: 1.2, h: 0.8, face: '-s', pic: 'mountain' },
    { k: 'board', s: 7.04, d: 3.3, y: 1.6, w: 1.0, h: 0.8, face: '-s', cell: 14 },
  ],
});
// Le Cercle on the avenue: a gentlemen's club lounge. Bottle-green walls over dark oak panelling, dark boards; a French
// carom billiard table under its long green lamp, the cue rack; Chesterfield and club chairs in oxblood leather round a
// marble fireplace on a rug, a card table with banker's lamps, books to the ceiling, a small bar of whisky and cognac.
INTERIORS.push({
  id: 'cercle', type: 'shop', plot: 'ilot-e-w2.0', door: 'cercle', name: 'Le Cercle', wall: 0.3, hinge: -1, back: 12.0,
  floor: 'i_boards', floorTint: [0.66, 0.52, 0.42], wallCol: '#557059', ceilCol: '#d8ccb0', wainscot: 1.4, panel: [0.86, 0.62, 0.45], beams: null,
  lampKind: 'shade', lampDrop: 0.9, lampK: 0.85, oak: '#4a3022',
  lamps: [[3.5, 1.6], [6.6, 5.0], [2.5, 9.0], [-7.6, 3.5], [-1.0, 3.0]],
  doors: [{ wall: 'back', s: -1.0, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'rug', s: 0.4, d: 4.6, w: 2.6, dp: 3.4, h: 0.012, face: '-d', col: '#3a2a3a' }, { k: 'globe', s: 0.4, d: 4.6, w: 0.6, dp: 0.6, h: 1.1, face: '-d' },
    { k: 'billiard', s: -4.0, d: 7.0, w: 3.1, dp: 1.7, h: 0.8, face: '-d' },
    { k: 'gueridon', s: -4.2, d: 1.9, w: 0.6, dp: 0.6, h: 0.6, face: '-d' }, { k: 'chester', s: -5.2, d: 1.9, w: 0.95, dp: 0.9, h: 0.76, face: '+s', col: '#5a2a1e', n: 1 }, { k: 'chester', s: -3.2, d: 1.9, w: 0.95, dp: 0.9, h: 0.76, face: '-s', col: '#5a2a1e', n: 1 },
    { k: 'cues', s: -4.0, d: 11.93, y: 0.9, w: 1.4, h: 1.5, face: '-d' },
    { k: 'mantel', s: 8.475, d: 5.0, w: 1.7, dp: 0.45, h: 1.15, face: '-s' },
    { k: 'rug', s: 6.4, d: 5.0, w: 3.6, dp: 3.4, face: '-s', col: '#5a2a24' },
    { k: 'chester', s: 4.9, d: 5.0, w: 2.2, dp: 0.95, h: 0.75, face: '+s', col: '#5a2418', n: 3 },
    { k: 'ctable', s: 6.6, d: 5.0, w: 1.0, dp: 0.55, h: 0.42, face: '+s' },
    { k: 'chester', s: 6.6, d: 3.35, w: 0.95, dp: 0.9, h: 0.75, face: '+d', col: '#5a2418', n: 1 },
    { k: 'chester', s: 6.6, d: 6.65, w: 0.95, dp: 0.9, h: 0.75, face: '-d', col: '#5a2418', n: 1 },
    { k: 'gueridon', s: 3.5, d: 1.6, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'chester', s: 2.5, d: 1.6, w: 0.95, dp: 0.9, h: 0.75, face: '+s', col: '#3a2418', n: 1 },
    { k: 'chester', s: 4.5, d: 1.6, w: 0.95, dp: 0.9, h: 0.75, face: '-s', col: '#3a2418', n: 1 },
    { k: 'rtable', s: 2.5, d: 9.0, w: 2.4, dp: 1.6, h: 0.76, face: '-d' },
    { k: 'bookcase', s: 5.6, d: 11.83, w: 6.0, dp: 0.34, h: 2.6, face: '-d' },
    { k: 'bookcase', s: 8.53, d: 9.6, w: 3.2, dp: 0.34, h: 2.6, face: '-s' },
    { k: 'counter', s: -7.6, d: 3.5, w: 2.6, dp: 0.6, h: 1.05, face: '+s', top: 'oak', col: '#2a1a14', on: [['bottles', -0.6], ['glasses', 0.5]] },
    { k: 'shelves', s: -8.5, d: 3.5, w: 2.6, dp: 0.36, h: 2.0, face: '+s', levels: 4, goods: 'wine' },
    { k: 'flamp', s: 8.3, d: 7.3, w: 0.4, dp: 0.4, h: 1.6, face: '-s' },
    { k: 'plant', s: -8.2, d: 0.8, w: 0.5, dp: 0.5, h: 1.2, face: '+d', kind: 'fern' },
    { k: 'frame', s: 8.69, d: 2.6, y: 1.5, w: 0.75, h: 0.95, face: '-s', pic: 'portrait' },
    { k: 'frame', s: -8.69, d: 7.0, y: 1.5, w: 1.4, h: 0.9, face: '+s', pic: 'canal' },
  ],
});
// L'Orangerie on the Rue des Jardins: a garden lounge. Terracotta tomettes, pale sage walls, opal globes; rattan tub
// chairs with linen cushions round small marble tables, palms in pots, a marble counter of cakes and lemonade.
INTERIORS.push({
  id: 'orangerie', type: 'shop', plot: 'jardins-se.4', door: 'orangerie', name: "L'Orangerie", wall: 0.3, hinge: -1, back: 8.4,
  floor: 'i_terra', wallCol: '#dfe6d2', ceilCol: '#f2f0e6', dado: 'none', beams: null, lampKind: 'globe', lampDrop: 0.8, lampK: 0.45,
  lamps: [[-3.0, 2.0], [3.0, 2.0], [-2.2, 4.6], [1.6, 4.4], [2.4, 6.9]],
  doors: [{ wall: 'back', s: -2.0, w: 0.85, h: 2.05, sign: 'CUISINE' }],
  fit: [
    { k: 'gueridon', s: -3.0, d: 2.0, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: -3.85, d: 2.0, w: 0.7, dp: 0.7, h: 0.82, face: '+s' },
    { k: 'cane', s: -2.15, d: 2.0, w: 0.7, dp: 0.7, h: 0.82, face: '-s' },
    { k: 'gueridon', s: 3.0, d: 2.0, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: 2.15, d: 2.0, w: 0.7, dp: 0.7, h: 0.82, face: '+s', cushion: '#c8d8c0' },
    { k: 'cane', s: 3.85, d: 2.0, w: 0.7, dp: 0.7, h: 0.82, face: '-s', cushion: '#c8d8c0' },
    { k: 'gueridon', s: -2.2, d: 4.6, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: -3.05, d: 4.6, w: 0.7, dp: 0.7, h: 0.82, face: '+s' },
    { k: 'cane', s: -1.35, d: 4.6, w: 0.7, dp: 0.7, h: 0.82, face: '-s' },
    { k: 'gueridon', s: 1.6, d: 4.4, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: 0.75, d: 4.4, w: 0.7, dp: 0.7, h: 0.82, face: '+s', cushion: '#d8b8a8' },
    { k: 'cane', s: 2.45, d: 4.4, w: 0.7, dp: 0.7, h: 0.82, face: '-s', cushion: '#d8b8a8' },
    { k: 'counter', s: 2.4, d: 6.9, w: 3.0, dp: 0.6, h: 0.95, face: '-d', top: 'marble', col: '#7a8a6a', on: [['cakes', -0.7], ['till', 0.9]] },
    { k: 'shelves', s: 2.4, d: 8.2, w: 2.6, dp: 0.36, h: 1.9, face: '-d', levels: 4, goods: 'vases' },
    { k: 'plant', s: -4.35, d: 0.7, w: 0.7, dp: 0.7, h: 2.0, face: '+d', kind: 'palm' },
    { k: 'plant', s: 4.35, d: 0.7, w: 0.7, dp: 0.7, h: 2.0, face: '+d', kind: 'palm' },
    { k: 'plant', s: -4.3, d: 7.6, w: 0.7, dp: 0.7, h: 2.0, face: '+d', kind: 'palm' },
    { k: 'plant', s: -0.6, d: 7.9, w: 0.5, dp: 0.5, h: 1.1, face: '+d', kind: 'olive' },
    { k: 'frame', s: -4.79, d: 3.3, y: 1.5, w: 1.2, h: 0.8, face: '+s', pic: 'villa' },
    { k: 'board', s: 4.79, d: 3.4, y: 1.5, w: 1.0, h: 0.8, face: '-s', cell: 15 },
  ],
});
// Six more shops in the empty shopfronts.
// La Librairie du Pont (rue de l'Ecluse): oak shelves to the ceiling with a rolling ladder, display tables of new books,
// a reading corner with an armchair and a lamp, the counter at the back.
INTERIORS.push({
  id: 'librairie', type: 'shop', plot: 'ecluse-w.2', door: 'librairie', name: 'Librairie du Pont', wall: 0.3, hinge: -1, back: 9.0,
  floor: 'i_boards', wallCol: '#e6dcc4', ceilCol: '#efe6d2', dado: 'panel', wainscot: 0.9, beams: { step: 1.2, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.8, lampK: 0.5,
  lamps: [[-1.4, 3.4], [1.5, 3.4], [1.8, 6.9], [-2.9, 7.6]],
  doors: [{ wall: 'back', s: -1.6, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'bookcase', s: -4.28, d: 4.6, w: 6.0, dp: 0.34, h: 2.7, face: '+s', ladder: 1.0 },
    { k: 'bookcase', s: 4.28, d: 4.0, w: 4.8, dp: 0.34, h: 2.7, face: '-s' },
    { k: 'bookcase', s: 1.5, d: 8.83, w: 4.6, dp: 0.34, h: 2.7, face: '-d' },
    { k: 'booktable', s: -1.5, d: 3.4, w: 1.4, dp: 0.9, h: 0.78, face: '-d' },
    { k: 'booktable', s: 1.6, d: 3.4, w: 1.4, dp: 0.9, h: 0.78, face: '-d' },
    { k: 'booktable', s: 0, d: 5.4, w: 1.2, dp: 0.8, h: 0.78, face: '-d' },
    { k: 'counter', s: 2.2, d: 7.0, w: 2.2, dp: 0.6, h: 0.95, face: '-d', top: 'oak', col: '#3a4a3a', on: [['books', -0.6], ['till', 0.6], ['bags', 0.2]] },
    { k: 'rug', s: -2.9, d: 7.5, w: 1.8, dp: 1.6, face: '-d', col: '#6a2a22' },
    { k: 'armchair', s: -2.8, d: 7.8, w: 0.82, dp: 0.82, h: 0.86, face: '-d', col: '#5a3a2a' },
    { k: 'flamp', s: -3.75, d: 8.4, w: 0.4, dp: 0.4, h: 1.6, face: '-d' },
    { k: 'frame', s: 4.44, d: 7.6, y: 1.5, w: 1.0, h: 0.7, face: '-s', pic: 'canal' },
  ],
});
// Antiquites on the avenue: an antique dealer's crowded room. A longcase clock, a dresser of old china, a vitrine of
// curiosities, a bust, a globe, a velvet settee and a chair to sell, a table case of keys and coins, paintings frame to
// frame, the dealer's bureau at the back.
INTERIORS.push({
  id: 'antiquaire', type: 'shop', plot: 'ilot-e-n.0', door: 'antiquaire', name: 'Antiquites', wall: 0.3, hinge: -1, back: 9.5,
  floor: 'i_boards', floorTint: [0.62, 0.52, 0.44], wallCol: '#cdbb98', ceilCol: '#e2d6bc', wainscot: 1.0, panel: [1.1, 0.82, 0.6], beams: { step: 1.2, w: 0.18, h: 0.2 },
  lampKind: 'shade', lampDrop: 0.85, lampK: 0.45, oak: '#6a4628',
  lamps: [[-3.0, 2.6], [2.6, 2.6], [-1.6, 6.0], [2.6, 7.6]],
  doors: [{ wall: 'back', s: -4.4, w: 0.85, h: 2.05, sign: 'RESERVE' }],
  fit: [
    { k: 'clock', s: -5.5, d: 2.3, w: 0.5, dp: 0.36, h: 2.2, face: '+s' },
    { k: 'dresser', s: -5.47, d: 4.6, w: 1.5, dp: 0.45, h: 2.0, face: '+s' },
    { k: 'vitrine', s: 5.45, d: 3.2, w: 2.0, dp: 0.5, h: 2.0, face: '-s', goods: 'relics', back: '#3a2a22' },
    { k: 'bust', s: 5.3, d: 6.0, w: 0.42, dp: 0.42, h: 1.65, face: '-s' },
    { k: 'globe', s: 3.4, d: 2.0, w: 0.6, dp: 0.6, h: 1.1, face: '-d' },
    { k: 'rug', s: -2.0, d: 4.6, w: 2.8, dp: 2.2, face: '-d', col: '#5a2a2a' },
    { k: 'sofa', s: -2.0, d: 5.4, w: 1.9, dp: 0.85, h: 0.84, face: '-d', col: '#3a4a3a' },
    { k: 'armchair', s: -3.6, d: 3.6, w: 0.82, dp: 0.82, h: 0.86, face: '+s', col: '#6a3a2a' },
    { k: 'ctable', s: -2.0, d: 4.2, w: 0.9, dp: 0.5, h: 0.42, face: '-d' },
    { k: 'showcase', s: 1.4, d: 4.4, w: 1.4, dp: 0.7, h: 0.9, face: '-d' },
    { k: 'easel', s: -4.0, d: 1.3, w: 0.66, dp: 0.6, h: 1.6, face: '-d', pic: 'landscape', cw: 0.3, ch: 0.42 },
    { k: 'bureau', s: 2.6, d: 8.2, w: 1.4, dp: 0.9, h: 0.76, face: '-d', noRadio: true, till: true },
    { k: 'flamp', s: 4.6, d: 8.9, w: 0.4, dp: 0.4, h: 1.6, face: '-d' },
    { k: 'frame', s: -5.69, d: 6.8, y: 1.45, w: 0.7, h: 0.9, face: '+s', pic: 'portrait' },
    { k: 'frame', s: -5.69, d: 8.3, y: 1.55, w: 0.9, h: 0.6, face: '+s', pic: 'mountain' },
    { k: 'frame', s: 5.69, d: 7.4, y: 1.4, w: 1.2, h: 0.8, face: '-s', pic: 'still' },
    { k: 'frame', s: 5.69, d: 8.9, y: 1.6, w: 0.6, h: 0.5, face: '-s', pic: 'vines' },
    { k: 'frame', s: 0, d: 9.49, y: 1.45, w: 1.2, h: 0.8, face: '-d', pic: 'harbour' },
  ],
});
// The tabac-presse on Quai Nord: a wall of magazines, the morning papers, postcards on a spinner, the tobacco counter with
// its wall of cigarette packs behind, sweets on a gondola.
INTERIORS.push({
  id: 'tabac', type: 'shop', plot: 'quai-n2.0', door: 'tabac', name: 'Tabac-presse', wall: 0.3, hinge: -1, back: 8.0,
  floor: 'i_floor', wallCol: '#e8e2d2', ceilCol: '#f2eee4', dado: 'tile', wainscot: 1.2, tileCol: '#e8ecea', frieze: '#a8302a', beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.55,
  lamps: [[-1.6, 2.4], [1.6, 2.4], [-1.0, 5.2], [1.8, 5.8]],
  doors: [{ wall: 'back', s: -2.6, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'press', s: -3.45, d: 3.6, w: 4.0, dp: 0.45, h: 1.9, face: '+s', tiers: 4 },
    { k: 'press', s: 3.45, d: 2.9, w: 2.4, dp: 0.45, h: 1.5, face: '-s', tiers: 2, papers: true },
    { k: 'spinner', s: 2.5, d: 4.9, w: 0.54, dp: 0.54, h: 1.75, face: '-d' },
    { k: 'gondola', s: -0.9, d: 4.6, w: 1.6, dp: 0.7, h: 1.25, face: '-d', goods: 'grocery' },
    { k: 'counter', s: 1.5, d: 6.4, w: 3.2, dp: 0.6, h: 1.0, face: '-d', top: 'oak', col: '#8a2a22', on: [['till', 1.0], ['books', -0.9]] },
    { k: 'shelves', s: 1.1, d: 7.8, w: 3.8, dp: 0.36, h: 2.3, face: '-d', levels: 7, goods: 'tabac' },
  ],
});
// The chocolatier on the south quay: pralines and truffles under the counter glass, boxes tied with ribbon on the shelves,
// a small marble table by the window for a hot chocolate.
INTERIORS.push({
  id: 'chocolatier', type: 'shop', plot: 'quai-s4.1', door: 'chocolatier', name: 'Chocolatier', wall: 0.3, hinge: -1, back: 8.0,
  floor: 'i_damier', wallCol: '#efe0c4', ceilCol: '#f2e8d4', wainscot: 1.0, panel: [0.62, 0.42, 0.3], beams: null, lampKind: 'globe', lampDrop: 0.75, lampK: 0.5,
  lamps: [[0, 2.6], [-1.0, 5.4], [1.2, 5.4]],
  doors: [{ wall: 'back', s: 2.85, w: 0.85, h: 2.05, sign: 'LABO' }],
  fit: [
    { k: 'counter', s: -0.2, d: 5.4, w: 4.0, dp: 0.7, h: 0.95, face: '-d', top: 'marble', col: '#4a2a1e', glass: { x: [-1.8, 1.2], h: 0.4, goods: 'choco' }, on: [['till', 1.5]] },
    { k: 'shelves', s: -0.4, d: 7.8, w: 4.8, dp: 0.36, h: 2.3, face: '-d', levels: 6, goods: 'choco' },
    { k: 'shelves', s: -3.2, d: 3.0, w: 2.6, dp: 0.36, h: 2.0, face: '+s', levels: 5, goods: 'choco' },
    { k: 'gueridon', s: 2.5, d: 2.2, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: 2.5, d: 3.05, w: 0.7, dp: 0.7, h: 0.82, face: '-d', cushion: '#a8202a' },
    { k: 'plant', s: 3.0, d: 0.6, w: 0.5, dp: 0.5, h: 1.1, face: '+d', kind: 'olive' },
    { k: 'frame', s: 3.39, d: 4.6, y: 1.5, w: 1.0, h: 0.7, face: '-s', pic: 'villa' },
  ],
});
// The barber's on the church square: white tiles to shoulder height, two chrome-and-leather chairs at mirrored stations,
// a waiting bench, the till by the back door.
INTERIORS.push({
  id: 'coiffeur', type: 'shop', plot: 'place-o3.2', door: 'coiffeur', name: 'Coiffeur', wall: 0.3, hinge: -1, back: 7.0,
  floor: 'i_damier', wallCol: '#dfe6e4', ceilCol: '#f2f2ee', dado: 'tile', wainscot: 1.5, tileCol: '#f2f2ee', frieze: '#2a4a6a', beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.55,
  lamps: [[-1.4, 2.4], [-1.4, 4.4], [1.4, 3.6]],
  doors: [{ wall: 'back', s: -1.6, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'station', s: -2.52, d: 2.4, w: 1.1, dp: 0.3, h: 1.95, face: '+s' },
    { k: 'station', s: -2.52, d: 4.4, w: 1.1, dp: 0.3, h: 1.95, face: '+s' },
    { k: 'barber', s: -1.62, d: 2.4, w: 0.68, dp: 0.8, h: 1.34, face: '-s' },
    { k: 'barber', s: -1.62, d: 4.4, w: 0.68, dp: 0.8, h: 1.34, face: '-s', col: '#1a1a1a' },
    { k: 'bench', s: 2.45, d: 3.2, w: 1.8, dp: 0.42, h: 0.45, face: '-s' },
    { k: 'counter', s: 1.5, d: 6.4, w: 1.4, dp: 0.55, h: 1.0, face: '-d', top: 'marble', col: '#2a4a6a', on: [['till', 0.2], ['bottles', -0.6]] },
    { k: 'plant', s: 2.3, d: 0.6, w: 0.5, dp: 0.5, h: 1.2, face: '+d', kind: 'fern' },
    { k: 'frame', s: 2.69, d: 5.2, y: 1.6, w: 0.6, h: 0.8, face: '-s', pic: 'portrait' },
  ],
});
// The Galerie on the Rue du Moulin: white walls, pale boards, paintings hung with space round them, a bench in the
// middle, a picture on an easel in the window, a bust on a plinth, the gallerist's table at the back.
INTERIORS.push({
  id: 'galerie', type: 'shop', plot: 'moulin-e.0', door: 'galerie', name: 'Galerie', wall: 0.3, hinge: -1, back: 9.0,
  floor: 'i_boards', floorTint: [1.15, 1.08, 1.0], wallCol: '#f2f0ea', ceilCol: '#f6f4ee', dado: 'none', beams: null, lampKind: 'globe', lampDrop: 0.6, lampK: 0.5,
  lamps: [[-2.0, 2.8], [2.0, 2.8], [-2.0, 6.4], [2.0, 6.4]],
  doors: [{ wall: 'back', s: 2.9, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'bust', s: -1.6, d: 6.3, w: 0.42, dp: 0.42, h: 1.72, face: '-d' }, { k: 'rug', s: 0, d: 4.6, w: 3.0, dp: 1.8, h: 0.012, face: '-d', col: '#4a5058' },
    { k: 'easel', s: -2.8, d: 1.2, w: 0.66, dp: 0.6, h: 1.7, face: '-d', pic: 'abstract', cw: 0.34, ch: 0.5 },
    { k: 'ottoman', s: 0, d: 4.6, w: 1.6, dp: 0.5, h: 0.45, face: '-d' },
    { k: 'bust', s: -3.4, d: 7.8, w: 0.42, dp: 0.42, h: 1.65, face: '+s' },
    { k: 'counter', s: 1.6, d: 7.9, w: 1.6, dp: 0.6, h: 0.9, face: '-d', top: 'oak', col: '#e8e4dc', on: [['books', -0.4], ['blamp', 0.4]] },
    { k: 'frame', s: -3.99, d: 2.6, y: 1.25, w: 1.4, h: 1.0, face: '+s', pic: 'abstract' },
    { k: 'frame', s: -3.99, d: 5.2, y: 1.35, w: 1.0, h: 0.75, face: '+s', pic: 'harbour' },
    { k: 'frame', s: 3.99, d: 2.6, y: 1.3, w: 1.0, h: 0.8, face: '-s', pic: 'still' },
    { k: 'frame', s: 3.99, d: 5.0, y: 1.2, w: 1.4, h: 1.0, face: '-s', pic: 'mountain' },
    { k: 'frame', s: -0.9, d: 8.99, y: 1.3, w: 1.2, h: 0.9, face: '-d', pic: 'vines' },
  ],
});
// The creperie on Quai Nord: blue and white checked cloths on oak tables with benches, the cook's griddles on the back counter, cider bowls on the dresser.
INTERIORS.push({
  id: 'creperie', type: 'shop', plot: 'quai-n2.2', door: 'creperie', name: "Creperie Ty Breizh", wall: 0.3, hinge: -1, back: 8.5, floor: 'i_boards', wallCol: '#e6e8e2', ceilCol: '#eeeee8', wainscot: 1.1, panel: [1.2, 1.25, 1.35], beams: { step: 1.2, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.85, lampK: 0.5,
  lamps: [[-2.4, 2.2], [2.4, 2.2], [-2.4, 4.6], [2.4, 4.6], [0.8, 7.0]],
  doors: [{ wall: 'back', s: -2.8, w: 0.85, h: 2.05, sign: 'CUISINE' }],
  fit: [
    { k: 'wtable', s: -2.7, d: 2.2, w: 1.5, dp: 1.75, h: 0.76, face: '+s', cloth: ['#2a4a8a', '#efe8dc'] },
    { k: 'wtable', s: 2.7, d: 2.2, w: 1.5, dp: 1.75, h: 0.76, face: '-s', cloth: ['#2a4a8a', '#efe8dc'] },
    { k: 'wtable', s: -2.7, d: 4.6, w: 1.5, dp: 1.75, h: 0.76, face: '+s', cloth: ['#2a4a8a', '#efe8dc'] },
    { k: 'wtable', s: 2.7, d: 4.6, w: 1.5, dp: 1.75, h: 0.76, face: '-s', cloth: ['#2a4a8a', '#efe8dc'] },
    { k: 'counter', s: 0.9, d: 7.1, w: 3.2, dp: 0.7, h: 0.95, face: '-d', top: 'oak', col: '#2a4a6a', on: [['griddle', -0.6], ['bottles', 0.5], ['till', 1.3]] },
    { k: 'dresser', s: 3.67, d: 6.6, w: 1.4, dp: 0.45, h: 2.0, face: '-s' },
    { k: 'frame', s: -3.89, d: 6.6, y: 1.5, w: 1.0, h: 0.7, face: '+s', pic: 'harbour' },
  ],
});
// The fromagerie on Quai Nord: grey flags, white faience, a cold counter of Munster, Comte and chevres under glass, wheels maturing on oak boards to the ceiling.
INTERIORS.push({
  id: 'fromagerie', type: 'shop', plot: 'quai-n2.3', door: 'fromagerie', name: "Fromagerie", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_flags', wallCol: '#eceae2', ceilCol: '#f2f0e8', dado: 'tile', wainscot: 1.3, tileCol: '#f2f2ec', frieze: '#3a5a3a', beams: { step: 1.1, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.8, lampK: 0.55,
  lamps: [[0, 2.4], [-1.0, 5.2], [1.2, 5.6]],
  doors: [{ wall: 'back', s: 2.2, w: 0.85, h: 2.05, sign: 'CAVE' }],
  fit: [
    { k: 'counter', s: -0.2, d: 5.4, w: 4.2, dp: 0.75, h: 0.95, face: '-d', top: 'marble', col: '#3a5a3a', glass: { x: [-1.9, 1.0], h: 0.4, goods: 'cheese' }, on: [['scale', 1.5], ['till', 1.6]] },
    { k: 'shelves', s: -0.6, d: 7.8, w: 3.6, dp: 0.4, h: 2.5, face: '-d', levels: 6, goods: 'wheels' },
    { k: 'shelves', s: -2.73, d: 2.8, w: 2.8, dp: 0.44, h: 2.3, face: '+s', levels: 5, goods: 'wheels' },
    { k: 'shelves', s: 2.75, d: 2.8, w: 2.2, dp: 0.4, h: 2.0, face: '-s', levels: 4, goods: 'wine' },
    { k: 'hang', s: -0.2, d: 6.6, y: 2.25, w: 2.6, dp: 0.1, h: 0.5, face: '-d' },
  ],
});
// The butcher on Quai Nord: white faience with a red band, sawdust-pale tiles, the cold counter of steaks, sausages and terrines, hams hung over it, the beech block behind, the cold-room door.
INTERIORS.push({
  id: 'boucherie', type: 'shop', plot: 'quai-n2.5', door: 'boucherie', name: "Boucherie", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_floor', wallCol: '#f2f0ea', ceilCol: '#f4f2ee', dado: 'tile', wainscot: 1.8, tileCol: '#f6f4ee', frieze: '#a8222a', beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.6,
  lamps: [[0, 2.4], [-1.2, 5.2], [1.2, 5.2]],
  doors: [{ wall: 'back', s: -2.2, w: 0.9, h: 2.05, sign: 'FROID' }],
  fit: [
    { k: 'counter', s: 0.2, d: 4.9, w: 4.6, dp: 0.8, h: 0.95, face: '-d', top: 'marble', col: '#f2f0ea', glass: { x: [-2.1, 1.2], h: 0.42, goods: 'meat' }, on: [['scale', 1.6], ['till', 1.7]] },
    { k: 'block', s: 0.4, d: 6.9, w: 1.0, dp: 0.7, h: 0.86, face: '-d' },
    { k: 'hang', s: 0.2, d: 6.0, y: 2.25, w: 3.4, dp: 0.1, h: 0.5, face: '-d' },
    { k: 'shelves', s: 3.1, d: 2.6, w: 2.4, dp: 0.36, h: 2.0, face: '-s', levels: 4, goods: 'grocery' },
    { k: 'shelves', s: 2.0, d: 7.8, w: 2.4, dp: 0.36, h: 2.2, face: '-d', levels: 4, goods: 'terrine' },
  ],
});
// The tourist office by the Pont-Neuf: racks of leaflets, the canal chart and the valley on the walls, a globe, the welcome counter, a bench to read the town plan.
INTERIORS.push({
  id: 'tourisme', type: 'shop', plot: 'quai-n3.1', door: 'tourisme', name: "Office de tourisme", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_flags', wallCol: '#e8ecee', ceilCol: '#f2f2ee', wainscot: 1.0, panel: [0.9, 1.0, 1.15], beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.55,
  lamps: [[-1.6, 2.4], [1.6, 2.4], [0, 5.4]],
  doors: [{ wall: 'back', s: 2.6, w: 0.85, h: 2.05, sign: 'BUREAU' }],
  fit: [
    { k: 'press', s: -3.31, d: 3.2, w: 3.4, dp: 0.42, h: 1.8, face: '+s', tiers: 4, leaflets: true },
    { k: 'press', s: 3.31, d: 2.6, w: 2.2, dp: 0.42, h: 1.8, face: '-s', tiers: 4, leaflets: true },
    { k: 'counter', s: -0.4, d: 6.0, w: 3.6, dp: 0.65, h: 1.0, face: '-d', top: 'oak', col: '#2a4a6a', on: [['books', -1.2], ['till', 1.2]] },
    { k: 'bench', s: 3.27, d: 5.2, w: 1.6, dp: 0.42, h: 0.45, face: '-s' },
    { k: 'globe', s: 1.6, d: 4.2, w: 0.6, dp: 0.6, h: 1.1, face: '-d' },
    { k: 'frame', s: -1.2, d: 7.99, y: 1.2, w: 2.2, h: 1.1, face: '-d', pic: 'chart' },
    { k: 'frame', s: -3.53, d: 6.2, y: 1.4, w: 1.2, h: 0.8, face: '+s', pic: 'vines' },
  ],
});
// The ice-cream parlour on Quai Sud: pastel walls, a damier floor, steel tubs of every colour under the counter glass, small marble tables with rattan chairs by the window.
INTERIORS.push({
  id: 'glacier', type: 'shop', plot: 'quai-s1.1', door: 'glacier', name: "Glacier", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_damier', wallCol: '#f2dce0', ceilCol: '#f6f0ee', wainscot: 1.0, panel: [1.5, 1.6, 1.55], beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.55,
  lamps: [[-1.4, 2.2], [1.4, 2.2], [0, 5.2]],
  doors: [{ wall: 'back', s: 2.4, w: 0.85, h: 2.05, sign: 'LABO' }],
  fit: [
    { k: 'counter', s: -0.3, d: 5.6, w: 4.4, dp: 0.75, h: 0.95, face: '-d', top: 'marble', col: '#7aa8a0', glass: { x: [-2.0, 1.3], h: 0.38, goods: 'glace' }, on: [['till', 1.6]] },
    { k: 'gueridon', s: -2.2, d: 2.2, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: -2.2, d: 3.05, w: 0.7, dp: 0.7, h: 0.82, face: '-d', cushion: '#e89ab0' },
    { k: 'gueridon', s: 2.2, d: 2.2, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: 2.2, d: 3.05, w: 0.7, dp: 0.7, h: 0.82, face: '-d', cushion: '#a8d070' },
    { k: 'shelves', s: -1.0, d: 7.8, w: 3.6, dp: 0.36, h: 2.0, face: '-d', levels: 4, goods: 'vases' },
    { k: 'plant', s: 2.8, d: 4.2, w: 0.5, dp: 0.5, h: 1.6, face: '+d', kind: 'palm' },
  ],
});
// The patisserie on Quai Sud: a long glass case of tarts, eclairs, macarons and kouglof, cakes under domes on the marble, ribboned boxes on the shelves, two tables in the window.
INTERIORS.push({
  id: 'patisserie', type: 'shop', plot: 'quai-s2.0', door: 'patisserie', name: "Patisserie Hansi", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_mosaic', wallCol: '#f2e6d0', ceilCol: '#f6f0e4', wainscot: 1.0, panel: [1.6, 1.45, 1.3], beams: null, lampKind: 'globe', lampDrop: 0.75, lampK: 0.55,
  lamps: [[-1.4, 2.2], [1.4, 2.2], [-0.8, 5.3], [1.4, 5.3]],
  doors: [{ wall: 'back', s: -2.6, w: 0.85, h: 2.05, sign: 'LABO' }],
  fit: [
    { k: 'counter', s: 0.2, d: 5.4, w: 5.0, dp: 0.75, h: 0.95, face: '-d', top: 'marble', col: '#c8a8b8', glass: { x: [-2.3, 1.2], h: 0.42, goods: 'pastry' }, on: [['cakes', 1.75]] },
    { k: 'shelves', s: 1.0, d: 7.8, w: 4.0, dp: 0.36, h: 2.2, face: '-d', levels: 5, goods: 'choco' },
    { k: 'gueridon', s: -2.6, d: 2.0, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: -2.6, d: 2.85, w: 0.7, dp: 0.7, h: 0.82, face: '-d', cushion: '#c8a8b8' },
    { k: 'gueridon', s: 2.6, d: 2.0, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: 2.6, d: 2.85, w: 0.7, dp: 0.7, h: 0.82, face: '-d', cushion: '#c8a8b8' },
    { k: 'frame', s: -3.54, d: 4.2, y: 1.5, w: 1.0, h: 0.7, face: '+s', pic: 'vines' },
  ],
});
// The optician on Quai Sud: pale grey walls, glazed cabinets of frames down both sides, a table of frames with a mirror, the eye chart at the back, the fitting desk.
INTERIORS.push({
  id: 'opticien', type: 'shop', plot: 'quai-s3.1', door: 'opticien', name: "Opticien", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_boards', floorTint: [1.1, 1.05, 1.0], wallCol: '#e4e6e6', ceilCol: '#f2f2f0', dado: 'none', beams: null, lampKind: 'globe', lampDrop: 0.6, lampK: 0.6,
  lamps: [[-1.6, 2.4], [1.6, 2.4], [0, 5.6]],
  doors: [{ wall: 'back', s: 2.6, w: 0.85, h: 2.05, sign: 'EXAMEN' }],
  fit: [
    { k: 'vitrine', s: -3.29, d: 2.4, w: 2.6, dp: 0.45, h: 2.0, face: '+s', goods: 'specs', back: '#d8dcdc' },
    { k: 'vitrine', s: 3.29, d: 2.6, w: 2.4, dp: 0.45, h: 2.0, face: '-s', goods: 'specs', back: '#d8dcdc' },
    { k: 'vitrine', s: -3.29, d: 5.4, w: 2.4, dp: 0.45, h: 2.0, face: '+s', goods: 'specs', back: '#d8dcdc' },
    { k: 'station', s: 3.38, d: 5.4, w: 1.0, dp: 0.3, h: 1.95, face: '-s', form: 'plain' },
    { k: 'counter', s: -0.4, d: 6.4, w: 2.4, dp: 0.6, h: 0.9, face: '-d', top: 'oak', col: '#e8e6e2', on: [['till', 0.8], ['books', -0.6]] },
    { k: 'frame', s: 0.4, d: 7.99, y: 1.2, w: 0.7, h: 1.0, face: '-d', pic: 'eyechart' },
  ],
});
// The watchmaker and jeweller on Quai Sud: dark green walls over oak, longcase clocks ticking, glazed cases of watches, the counter with its own glazed front, the watchmaker bench at the back.
INTERIORS.push({
  id: 'horloger', type: 'shop', plot: 'quai-s4.0', door: 'horloger', name: "Horlogerie Wendling", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_boards', floorTint: [0.7, 0.6, 0.5], wallCol: '#6d8371', ceilCol: '#e2d8c0', wainscot: 1.1, panel: [1.0, 0.78, 0.58], beams: null, lampKind: 'shade', lampDrop: 0.8, lampK: 0.95,
  lamps: [[-1.4, 2.4], [1.4, 2.4], [0, 5.4], [1.8, 7.2]],
  doors: [{ wall: 'back', s: -2.4, w: 0.85, h: 2.05, sign: 'ATELIER' }],
  fit: [
    { k: 'clock', s: -3.07, d: 1.4, w: 0.5, dp: 0.36, h: 2.2, face: '+s' },
    { k: 'clock', s: 3.07, d: 1.4, w: 0.5, dp: 0.36, h: 2.15, face: '-s', col: '#3a2416' },
    { k: 'vitrine', s: -3.03, d: 3.4, w: 2.2, dp: 0.45, h: 2.0, face: '+s', goods: 'watches', back: '#2a3a2e' },
    { k: 'vitrine', s: 3.03, d: 3.4, w: 2.2, dp: 0.45, h: 2.0, face: '-s', goods: 'watches', back: '#2a3a2e' },
    { k: 'counter', s: 0.3, d: 5.6, w: 3.4, dp: 0.7, h: 0.95, face: '-d', top: 'oak', col: '#5a3a22', vitrine: true, vgoods: 'watches', on: [['till', 1.2]] },
    { k: 'workbench', s: 1.4, d: 7.6, w: 2.0, dp: 0.7, h: 0.9, face: '-d' },
  ],
});
// The Bar du Port by the lock: a zinc bar with a brass rail and stools, bottles to the ceiling, a babyfoot, small tables, the bargees chart on the wall.
INTERIORS.push({
  id: 'barport', type: 'shop', plot: 'quai-s4.2', door: 'barport', name: "Bar du Port", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_floor', wallCol: '#c8a878', ceilCol: '#d8c8a8', wainscot: 1.2, panel: [1.0, 0.75, 0.55], beams: { step: 1.2, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.85, lampK: 0.5,
  lamps: [[-1.8, 2.2], [1.8, 2.2], [-1.8, 4.8], [1.2, 6.2]],
  doors: [{ wall: 'back', s: -2.8, w: 0.85, h: 2.05, sign: 'WC' }],
  fit: [
    { k: 'counter', s: 1.0, d: 6.2, w: 4.0, dp: 0.65, h: 1.05, face: '-d', top: 'zinc', col: '#5a3a22', rail: true, on: [['bottles', -1.6], ['glasses', -0.3], ['till', 1.4]] },
    { k: 'shelves', s: 1.0, d: 7.8, w: 4.6, dp: 0.36, h: 2.4, face: '-d', levels: 5, goods: 'wine' },
    { k: 'stools', s: 1.0, d: 5.4, w: 3.6, dp: 0.4, h: 0.76, face: '-d', col: '#2a2a2a' },
    { k: 'babyfoot', s: -2.4, d: 4.6, w: 1.2, dp: 0.75, h: 0.9, face: '+s' },
    { k: 'gueridon', s: -2.6, d: 2.0, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: -2.6, d: 2.85, w: 0.7, dp: 0.7, h: 0.82, face: '-d' },
    { k: 'gueridon', s: 2.6, d: 2.0, w: 0.6, dp: 0.6, h: 0.62, face: '-d' },
    { k: 'cane', s: 2.6, d: 2.85, w: 0.7, dp: 0.7, h: 0.82, face: '-d' },
    { k: 'frame', s: -3.69, d: 6.4, y: 1.4, w: 1.4, h: 0.8, face: '+s', pic: 'chart' },
  ],
});
// The pizzeria on the south quay block: terracotta floor, ochre walls, a wood-fired oven glowing in the corner, tables in red and white checks, the counter and the wine shelf.
INTERIORS.push({
  id: 'pizzeria', type: 'shop', plot: 'ilot-o-n.0', door: 'pizzeria', name: "Pizzeria Da Marco", wall: 0.3, hinge: -1, back: 10.0, floor: 'i_terra', wallCol: '#e0b878', ceilCol: '#efe0c4', wainscot: 1.0, panel: [1.1, 0.85, 0.62], beams: { step: 1.2, w: 0.18, h: 0.2 }, lampKind: 'shade', lampDrop: 0.85, lampK: 0.5,
  lamps: [[-3.4, 2.2], [3.4, 2.2], [-3.4, 4.8], [3.4, 4.8], [0, 7.2], [3.6, 8.4]],
  doors: [{ wall: 'back', s: -0.6, w: 0.85, h: 2.05, sign: 'CUISINE' }],
  fit: [
    { k: 'wtable', s: -4.05, d: 2.4, w: 1.5, dp: 1.75, h: 0.76, face: '+s' },
    { k: 'wtable', s: 4.05, d: 2.4, w: 1.5, dp: 1.75, h: 0.76, face: '-s' },
    { k: 'wtable', s: -4.05, d: 4.9, w: 1.5, dp: 1.75, h: 0.76, face: '+s' },
    { k: 'wtable', s: 4.05, d: 4.9, w: 1.5, dp: 1.75, h: 0.76, face: '-s' },
    { k: 'wtable', s: -1.4, d: 3.6, w: 1.5, dp: 1.75, h: 0.76, face: '+s' },
    { k: 'oven', s: -4.1, d: 8.7, w: 2.2, dp: 2.0, h: 1.8, face: '+s' },
    { k: 'counter', s: 2.6, d: 7.6, w: 3.6, dp: 0.65, h: 0.95, face: '-d', top: 'marble', col: '#6a2a22', on: [['bottles', -1.4], ['till', 1.2]] },
    { k: 'shelves', s: 2.6, d: 9.8, w: 3.6, dp: 0.36, h: 2.3, face: '-d', levels: 5, goods: 'wine' },
    { k: 'plant', s: 1.2, d: 0.6, w: 0.5, dp: 0.5, h: 1.1, face: '+d', kind: 'olive' },
  ],
});
// Boutique Odile on the south quay block: pale boards, dove-grey walls, chrome rails of coats and shirts, dressed mannequins in the window, a velvet bench, mirrors, the fitting-room curtain, the cash desk.
INTERIORS.push({
  id: 'mode', type: 'shop', plot: 'ilot-o-n.3', door: 'mode', name: "Boutique Odile", wall: 0.3, hinge: -1, back: 10.0, floor: 'i_boards', floorTint: [1.1, 1.05, 1.0], wallCol: '#dcd8d2', ceilCol: '#f2f0ec', dado: 'none', beams: null, lampKind: 'globe', lampDrop: 0.6, lampK: 0.55,
  lamps: [[-3.0, 2.4], [3.0, 2.4], [-3.0, 5.6], [3.0, 5.6], [0, 8.0]],
  doors: [{ wall: 'back', s: -4.6, w: 0.9, h: 2.1, sign: 'CABINE' }, { wall: 'back', s: 4.8, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'mannequin', s: -2.6, d: 1.0, w: 0.6, dp: 0.6, h: 1.76, face: '-d', col: '#6a2a3a', hat: '#2a2a2a' },
    { k: 'mannequin', s: 2.6, d: 1.0, w: 0.6, dp: 0.6, h: 1.76, face: '-d', col: '#2a4a6a' },
    { k: 'rail', s: -5.6, d: 3.6, w: 2.8, dp: 0.55, h: 1.7, face: '+s' },
    { k: 'rail', s: 5.6, d: 3.6, w: 2.8, dp: 0.55, h: 1.7, face: '-s' },
    { k: 'rail', s: -2.4, d: 4.2, w: 2.0, dp: 0.55, h: 1.6, face: '-d' },
    { k: 'rail', s: 2.4, d: 4.2, w: 2.0, dp: 0.55, h: 1.6, face: '-d' },
    { k: 'ottoman', s: 0, d: 6.2, w: 1.6, dp: 0.5, h: 0.45, face: '-d' },
    { k: 'station', s: -5.94, d: 7.0, w: 1.0, dp: 0.3, h: 2.05, face: '+s', form: 'full' },
    { k: 'rug', s: 0, d: 6.2, w: 3.6, dp: 2.4, h: 0.012, face: '-d', col: '#6a4a4a' }, { k: 'chester', s: -2.6, d: 6.2, w: 0.95, dp: 0.9, h: 0.8, face: '+s' }, { k: 'gueridon', s: -2.6, d: 7.3, w: 0.6, dp: 0.6, h: 0.74, face: '-d' }, { k: 'shelves', s: 5.88, d: 8.5, w: 2.4, dp: 0.42, h: 1.9, face: '-s', levels: 4, goods: 'shoes' },
    { k: 'counter', s: 3.0, d: 8.4, w: 2.4, dp: 0.6, h: 0.95, face: '-d', top: 'marble', col: '#e8e4dc', on: [['bags', -0.6], ['till', 0.6]] },
    { k: 'plant', s: 5.6, d: 6.6, w: 0.6, dp: 0.6, h: 1.8, face: '-s', kind: 'palm' },
  ],
});
// Le Grand Val on Misty Avenue: the town best table. Oak parquet, deep red walls over panelling, white cloths laid for four with candles and a rose, a marble fireplace, the maitre d desk and the wine wall.
INTERIORS.push({
  id: 'grandval', type: 'shop', plot: 'ilot-o-e2.0', door: 'grandval', name: "Le Grand Val", wall: 0.3, hinge: -1, back: 11.5, floor: 'i_boards', floorTint: [0.75, 0.6, 0.48], wallCol: '#7a2a2a', ceilCol: '#efe6d2', wainscot: 1.2, panel: [0.85, 0.62, 0.45], beams: null, lampKind: 'globe', lampDrop: 0.9, lampK: 0.38,
  lamps: [[-6.0, 2.6], [-2.0, 2.6], [2.0, 2.6], [6.0, 2.6], [-6.0, 6.0], [-2.0, 6.0], [2.0, 6.0], [6.0, 6.0], [-4.0, 9.4], [4.0, 9.4]],
  doors: [{ wall: 'back', s: 0, w: 0.9, h: 2.1, sign: 'CUISINE' }],
  fit: [
    { k: 'rug', s: 0, d: 5.4, w: 1.7, dp: 8.4, h: 0.012, face: '-d', col: '#5a2228' },
    { k: 'dining', s: -6.2, d: 2.6, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'dining', s: -2.4, d: 2.6, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'dining', s: 2.4, d: 2.6, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'dining', s: 6.2, d: 2.6, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'dining', s: -6.2, d: 6.0, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'dining', s: -2.4, d: 6.0, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'dining', s: 2.4, d: 6.0, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'dining', s: 6.2, d: 6.0, w: 1.5, dp: 1.85, h: 0.76, face: '-d', laid: true },
    { k: 'mantel', s: -8.475, d: 9.4, w: 1.7, dp: 0.45, h: 1.15, face: '+s' },
    { k: 'shelves', s: 6.0, d: 11.3, w: 4.0, dp: 0.36, h: 2.4, face: '-d', levels: 5, goods: 'wine' },
    { k: 'desk', s: 3.2, d: 9.0, w: 1.4, dp: 0.5, h: 1.08, face: '-d' },
    { k: 'plant', s: 8.2, d: 8.8, w: 0.7, dp: 0.7, h: 2.0, face: '-s', kind: 'palm' },
    { k: 'frame', s: -4.0, d: 11.49, y: 1.4, w: 1.4, h: 0.9, face: '-d', pic: 'mountain' },
    { k: 'frame', s: 8.69, d: 4.3, y: 1.5, w: 1.2, h: 0.8, face: '-s', pic: 'vines' },
  ],
});
// The hardware shop on the south quay block: worn boards, a wall of little drawers of screws and nails, steel racking of paint, rope and wire, the long counter with the scale, ladders and brooms.
INTERIORS.push({
  id: 'quincaillerie', type: 'shop', plot: 'ilot-e-n.3', door: 'quincaillerie', name: "Quincaillerie Baumann", wall: 0.3, hinge: -1, back: 10.0, floor: 'i_boards', floorTint: [0.8, 0.72, 0.62], wallCol: '#dcd2bc', ceilCol: '#e6dcc6', wainscot: 1.0, panel: [1.2, 0.95, 0.7], beams: { step: 1.2, w: 0.18, h: 0.2 }, lampKind: 'shade', lampDrop: 0.85, lampK: 0.55,
  lamps: [[-3.4, 2.4], [3.4, 2.4], [-3.4, 5.6], [3.4, 5.6], [0, 8.0]],
  doors: [{ wall: 'back', s: 5.6, w: 0.9, h: 2.1, sign: 'RESERVE' }],
  fit: [
    { k: 'drawers', goods: 'boxes', s: -6.45, d: 4.6, w: 5.6, dp: 0.55, h: 2.6, face: '+s' },
    { k: 'shelves', s: 6.5, d: 3.6, w: 4.4, dp: 0.44, h: 2.4, face: '-s', levels: 5, goods: 'hardware' },
    { k: 'gondola', s: -1.6, d: 3.6, w: 2.4, dp: 0.8, h: 1.35, face: '-s', goods: 'hardware' },
    { k: 'workbench', s: 2.0, d: 3.6, w: 2.0, dp: 0.75, h: 0.9, face: '-s' },
    { k: 'counter', s: 0, d: 7.6, w: 6.0, dp: 0.7, h: 0.95, face: '-d', top: 'oak', col: '#4a5a6a', on: [['scale', -2.2], ['paper', 0.2], ['till', 2.4]] },
    { k: 'shelves', s: -2.0, d: 9.8, w: 4.0, dp: 0.36, h: 2.4, face: '-d', levels: 4, goods: 'hardware' },
    { k: 'ladder', s: 6.55, d: 7.2, w: 2.4, dp: 0.3, h: 2.4, face: '-s' },
  ],
});
// The toy shop on Misty Avenue: sunny yellow walls, shelves of teddy bears, boxed games, wooden trains and balls, a rocking horse in the window, a globe, the counter by the stair.
INTERIORS.push({
  id: 'jouets', type: 'shop', plot: 'ilot-e-w1.0', door: 'jouets', name: "Jouets du Val", wall: 0.3, hinge: -1, back: 10.0, floor: 'i_boards', wallCol: '#efd890', ceilCol: '#f4ecd6', wainscot: 1.0, panel: [1.0, 1.25, 1.4], beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.55,
  lamps: [[-3.6, 2.4], [3.6, 2.4], [-3.6, 5.6], [3.6, 5.6], [0, 8.0]],
  doors: [{ wall: 'back', s: -5.8, w: 0.85, h: 2.05, sign: 'RESERVE' }],
  fit: [
    { k: 'rockinghorse', s: -4.4, d: 1.1, w: 0.5, dp: 1.1, h: 1.06, face: '+s' },
    { k: 'shelves', s: -6.99, d: 4.4, w: 4.8, dp: 0.42, h: 2.3, face: '+s', levels: 5, goods: 'toys' },
    { k: 'shelves', s: 6.99, d: 4.4, w: 4.8, dp: 0.42, h: 2.3, face: '-s', levels: 5, goods: 'toys' },
    { k: 'gondola', s: -2.0, d: 4.6, w: 2.4, dp: 0.8, h: 1.35, face: '-s', goods: 'toys' },
    { k: 'rug', s: 3.6, d: 4.6, w: 3.0, dp: 2.6, h: 0.012, face: '-d', col: '#3a5a7a' }, { k: 'booktable', s: 3.6, d: 4.9, w: 1.5, dp: 0.8, h: 0.55, face: '-d' },
    { k: 'globe', s: 2.4, d: 2.6, w: 0.6, dp: 0.6, h: 1.1, face: '-d' },
    { k: 'counter', s: 2.6, d: 8.2, w: 3.2, dp: 0.65, h: 0.95, face: '-d', top: 'oak', col: '#2a6a8a', on: [['bags', -0.8], ['till', 0.8]] },
    { k: 'shelves', s: 2.6, d: 9.8, w: 3.6, dp: 0.36, h: 2.2, face: '-d', levels: 4, goods: 'toys' },
  ],
});
// The foyer of Cinema Le Rex: red carpet over a damier, film posters in gilt frames, the ticket counter, the sweets counter, velvet ropes on brass posts, benches, the doors to the two screens.
INTERIORS.push({
  id: 'cinema', type: 'shop', plot: 'ilot-e-s.1', door: 'cinema', name: "Cinema Le Rex", wall: 0.3, hinge: -1, back: 10.0, floor: 'i_damier', wallCol: '#6a1a22', ceilCol: '#e8dcc0', wainscot: 1.1, panel: [0.8, 0.6, 0.45], beams: null, lampKind: 'globe', lampDrop: 0.9, lampK: 0.45,
  lamps: [[-4.0, 2.4], [4.0, 2.4], [-4.0, 6.0], [4.0, 6.0], [0, 4.2], [0, 8.4]],
  doors: [{ wall: 'back', s: -4.6, w: 1.1, h: 2.2, sign: 'SALLE 1' }, { wall: 'back', s: 4.6, w: 1.1, h: 2.2, sign: 'SALLE 2' }],
  fit: [
    { k: 'rug', s: 0, d: 5.0, w: 3.0, dp: 8.0, face: '-d', col: '#8a1a22' },
    { k: 'counter', s: 0, d: 8.6, w: 3.6, dp: 0.7, h: 1.0, face: '-d', top: 'marble', col: '#2a1a1a', screen: 1.9, on: [['till', -0.9], ['till', 0.9]] },
    { k: 'counter', s: -6.0, d: 5.0, w: 2.6, dp: 0.7, h: 0.95, face: '+s', top: 'marble', col: '#c8a040', glass: { x: [-1.1, 1.1], h: 0.38, goods: 'choco' } },
    { k: 'rope', s: -2.0, d: 5.4, w: 3.2, dp: 0.3, h: 0.95, face: '+s' },
    { k: 'rope', s: 2.0, d: 5.4, w: 3.2, dp: 0.3, h: 0.95, face: '-s' },
    { k: 'bench', s: 7.8, d: 3.0, w: 1.8, dp: 0.42, h: 0.45, face: '-s' },
    { k: 'bench', s: 7.8, d: 6.4, w: 1.8, dp: 0.42, h: 0.45, face: '-s' },
    { k: 'plant', s: -7.6, d: 0.8, w: 0.7, dp: 0.7, h: 2.0, face: '+d', kind: 'palm' },
    { k: 'plant', s: 7.6, d: 0.8, w: 0.7, dp: 0.7, h: 2.0, face: '+d', kind: 'palm' },
    { k: 'frame', s: -8.09, d: 2.4, y: 1.2, w: 0.8, h: 1.15, face: '+s', pic: 'poster' },
    { k: 'frame', s: -8.09, d: 7.8, y: 1.2, w: 0.8, h: 1.15, face: '+s', pic: 'poster2' },
    { k: 'frame', s: 8.09, d: 4.7, y: 1.2, w: 0.8, h: 1.15, face: '-s', pic: 'poster' },
    { k: 'frame', s: 8.09, d: 8.6, y: 1.2, w: 0.8, h: 1.15, face: '-s', pic: 'poster2' },
    { k: 'frame', s: -2.2, d: 9.99, y: 1.3, w: 0.8, h: 1.15, face: '-d', pic: 'poster2' },
    { k: 'frame', s: 2.2, d: 9.99, y: 1.3, w: 0.8, h: 1.15, face: '-d', pic: 'poster' },
  ],
});
// The herbalist on Rue de l Ecluse: sage-green panelling, a wall of little drawers of dried herbs, shelves of porcelain jars and brown bottles, bunches drying from the beams, sacks of lime blossom, the counter and its brass scale.
INTERIORS.push({
  id: 'herboriste', type: 'shop', plot: 'ecluse-w.3', door: 'herboriste', name: "Herboristerie Ritter", wall: 0.3, hinge: -1, back: 9.0, floor: 'i_terra', wallCol: '#e2e0cc', ceilCol: '#ece8d6', wainscot: 1.1, panel: [1.0, 1.15, 0.95], beams: { step: 1.1, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.8, lampK: 0.55,
  lamps: [[-1.8, 2.4], [1.8, 2.4], [0, 5.4], [1.2, 7.2]],
  doors: [{ wall: 'back', s: -3.2, w: 0.85, h: 2.05, sign: 'SECHOIR' }],
  fit: [
    { k: 'drawers', s: -4.37, d: 4.2, w: 4.8, dp: 0.55, h: 2.6, face: '+s' },
    { k: 'shelves', s: 4.43, d: 3.8, w: 4.0, dp: 0.42, h: 2.4, face: '-s', levels: 5, goods: 'jars' },
    { k: 'counter', s: 0.6, d: 6.8, w: 3.4, dp: 0.65, h: 0.95, face: '-d', top: 'oak', col: '#4a5a3a', on: [['scale', -1.0], ['paper', 0.2], ['till', 1.3]] },
    { k: 'shelves', s: 1.2, d: 8.8, w: 3.6, dp: 0.36, h: 2.3, face: '-d', levels: 5, goods: 'pharma' },
    { k: 'gueridon', s: -1.9, d: 3.7, w: 0.6, dp: 0.6, h: 0.73, face: '-d', on: 'cups' },   // a cup of tisane to try before you buy
    { k: 'cane', s: -2.65, d: 3.7, w: 0.62, dp: 0.6, h: 0.8, face: '+s', col: '#7a8a5a' }, { k: 'cane', s: -1.15, d: 3.7, w: 0.62, dp: 0.6, h: 0.8, face: '-s', col: '#7a8a5a' },
    { k: 'sacks', s: 1.8, d: 3.6, w: 1.1, dp: 0.6, h: 0.6, face: '-d' },
    { k: 'hang', s: -1.0, d: 3.2, y: 2.25, w: 2.4, dp: 0.1, h: 0.5, face: '-d', herbs: true },
    { k: 'hang', s: 0.6, d: 5.8, y: 2.25, w: 2.6, dp: 0.1, h: 0.5, face: '-d', herbs: true },
    { k: 'plant', s: 3.9, d: 0.7, w: 0.5, dp: 0.5, h: 1.2, face: '+d', kind: 'fern' },
  ],
});
// The bicycle shop by the lock: a concrete-grey floor, town bikes in a row, one up on the red work stand, the bench of tools, inner tubes and tyres on the racking, the counter.
INTERIORS.push({
  id: 'velos', type: 'shop', plot: 'ecluse-e.1', door: 'velos', name: "Cycles Meyer", wall: 0.3, hinge: -1, back: 7.5, floor: 'i_flags', wallCol: '#e4e2da', ceilCol: '#eeece6', wainscot: 1.0, panel: [0.9, 0.95, 1.05], beams: { step: 1.2, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.8, lampK: 0.6,
  lamps: [[-2.4, 2.4], [2.4, 2.4], [0, 5.2]],
  doors: [{ wall: 'back', s: 3.6, w: 0.9, h: 2.1, sign: 'ATELIER' }],
  fit: [
    { k: 'bikes', s: -3.7, d: 3.6, w: 1.8, dp: 3.0, h: 1.1, face: '-d', n: 5 },
    { k: 'bikes', s: 1.6, d: 3.2, w: 1.8, dp: 0.7, h: 1.6, face: '-d', stand: true, seed: 1 },
    { k: 'workbench', s: 1.4, d: 7.1, w: 2.4, dp: 0.7, h: 0.9, face: '-d' },
    { k: 'racking', s: 4.43, d: 4.0, w: 3.0, dp: 0.5, h: 2.2, face: '-s' },
    { k: 'counter', s: -2.0, d: 6.6, w: 2.2, dp: 0.6, h: 0.95, face: '-d', top: 'oak', col: '#2a4a6a', on: [['till', 0.6]] },
  ],
});
// The haberdasher and dressmaker on the Rue des Jardins: bolts of cloth to the ceiling, a dress form, the treadle sewing machine in the window light, ribbons and buttons on the counter.
INTERIORS.push({
  id: 'mercerie', type: 'shop', plot: 'jardins-sw.0', door: 'mercerie', name: "Mercerie Schaeffer", wall: 0.3, hinge: -1, back: 6.5, floor: 'i_boards', wallCol: '#e8d8d4', ceilCol: '#f2ece6', wainscot: 1.0, panel: [1.3, 1.1, 1.05], beams: { step: 1.1, w: 0.14, h: 0.16 }, lampKind: 'shade', lampDrop: 0.7, lampK: 0.55,
  lamps: [[-1.8, 2.0], [1.8, 2.0], [0, 4.4]],
  doors: [{ wall: 'back', s: -2.8, w: 0.85, h: 2.05, sign: 'ATELIER' }],
  fit: [
    { k: 'shelves', s: -3.63, d: 3.2, w: 3.2, dp: 0.44, h: 2.3, face: '+s', levels: 6, goods: 'bolts' },
    { k: 'shelves', s: 3.63, d: 3.4, w: 3.0, dp: 0.44, h: 2.3, face: '-s', levels: 6, goods: 'bolts' },
    { k: 'sewing', s: -2.0, d: 1.2, w: 0.9, dp: 0.45, h: 0.75, face: '+d', cloth: '#6a2a3a' },
    { k: 'mannequin', s: 2.2, d: 1.0, w: 0.6, dp: 0.6, h: 1.68, face: '-d', col: '#e8dccc' },
    { k: 'counter', s: 0.6, d: 5.0, w: 3.0, dp: 0.65, h: 0.95, face: '-d', top: 'oak', col: '#6a3a3a', on: [['ribbons', -1.0], ['paper', 0.3], ['till', 1.2]] },
    { k: 'drawers', goods: 'yarn', s: 1.0, d: 6.22, w: 3.4, dp: 0.55, h: 2.3, face: '-d' },
  ],
});
// The cobbler on the Rue des Jardins: shelves of shoes waiting with their tickets, the bench of lasts and hammers under the lamp, keys cut at the counter.
INTERIORS.push({
  id: 'cordonnier', type: 'shop', plot: 'jardins-sw.5', door: 'cordonnier', name: "Cordonnerie Hertz", wall: 0.3, hinge: -1, back: 6.5, floor: 'i_boards', floorTint: [0.75, 0.66, 0.58], wallCol: '#d8ccb4', ceilCol: '#e6dcc8', wainscot: 1.1, panel: [1.0, 0.78, 0.6], beams: { step: 1.1, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.8, lampK: 0.55,
  lamps: [[-1.8, 2.0], [1.8, 2.0], [0, 4.6]],
  doors: [{ wall: 'back', s: 2.9, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'shelves', s: -3.58, d: 3.0, w: 3.6, dp: 0.42, h: 2.2, face: '+s', levels: 6, goods: 'shoes' },
    { k: 'shelves', s: 3.58, d: 2.8, w: 2.4, dp: 0.42, h: 2.0, face: '-s', levels: 5, goods: 'shoes' },
    { k: 'counter', s: 0.0, d: 4.4, w: 3.2, dp: 0.65, h: 0.95, face: '-d', top: 'oak', col: '#5a3a22', on: [['till', 1.1], ['paper', -0.4]] },
    { k: 'workbench', s: -1.0, d: 6.1, w: 2.4, dp: 0.7, h: 0.85, face: '-d' },
    { k: 'bench', s: 2.6, d: 1.2, w: 1.2, dp: 0.42, h: 0.45, face: '-s' },
  ],
});
// The launderette on the Rue des Jardins: white tiles, a row of washing machines with washing turning behind the glass, dryers stacked opposite, a folding table, a bench to wait, the change machine.
INTERIORS.push({
  id: 'laverie', type: 'shop', plot: 'jardins-sw.6', door: 'laverie', name: "Laverie du Val", wall: 0.3, hinge: -1, back: 6.5, floor: 'i_floor', wallCol: '#dfe8ea', ceilCol: '#f2f2f0', dado: 'tile', wainscot: 1.6, tileCol: '#f2f4f4', frieze: '#2a6a8a', beams: null, lampKind: 'globe', lampDrop: 0.6, lampK: 0.6,
  lamps: [[-1.4, 2.0], [1.4, 2.0], [0, 4.6]],
  doors: [{ wall: 'back', s: 2.6, w: 0.85, h: 2.05, sign: 'PRIVE' }],
  fit: [
    { k: 'washers', s: -3.12, d: 3.4, w: 4.0, dp: 0.62, h: 0.85, face: '+s' },
    { k: 'washers', s: 3.12, d: 3.0, w: 2.64, dp: 0.62, h: 1.7, face: '-s', stack: true },
    { k: 'booktable', s: 0.2, d: 5.6, w: 1.6, dp: 0.7, h: 0.86, face: '-d' },
    { k: 'bench', s: 0.3, d: 2.9, w: 1.4, dp: 0.42, h: 0.45, face: '+d' },
    { k: 'desk', s: -2.2, d: 6.2, w: 1.0, dp: 0.5, h: 1.08, face: '-d', till: true },
  ],
});
// The potter on the Rue des Jardins: a clay-dusted floor, two wheels in the window light, the kiln, shelves of glazed bowls, jugs and vases for sale, the counter.
INTERIORS.push({
  id: 'poterie', type: 'shop', plot: 'jardins-se.1', door: 'poterie', name: "Atelier Terre et Feu", wall: 0.3, hinge: -1, back: 6.5, floor: 'i_terra', floorTint: [1.05, 1.0, 0.95], wallCol: '#ece4d6', ceilCol: '#f2ece2', dado: 'none', beams: { step: 1.1, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.75, lampK: 0.55,
  lamps: [[-2.0, 2.0], [2.0, 2.0], [0, 4.6]],
  doors: [{ wall: 'back', s: -3.0, w: 0.85, h: 2.05, sign: 'ATELIER' }],
  fit: [
    { k: 'potwheel', s: -2.6, d: 1.6, w: 0.9, dp: 1.4, h: 0.78, face: '+d' },
    { k: 'potwheel', s: 2.6, d: 1.6, w: 0.9, dp: 1.4, h: 0.78, face: '+d' },
    { k: 'kiln', s: -3.6, d: 4.4, w: 0.9, dp: 0.9, h: 1.1, face: '+s' },
    { k: 'shelves', s: 3.98, d: 3.8, w: 3.0, dp: 0.42, h: 2.2, face: '-s', levels: 5, goods: 'vases' },
    { k: 'counter', s: 0.6, d: 5.0, w: 2.8, dp: 0.6, h: 0.95, face: '-d', top: 'oak', col: '#8a6a4a', on: [['paper', -0.5], ['till', 0.9]] },
    { k: 'shelves', s: 0.6, d: 6.3, w: 3.4, dp: 0.36, h: 2.0, face: '-d', levels: 4, goods: 'vases' },
  ],
});
// The photographer on the Cour de la Fontaine: wedding and family portraits in frames, the counter for prints, and behind it the studio: a painted backdrop, a posing stool, the bellows camera on its tripod.
INTERIORS.push({
  id: 'photo', type: 'shop', plot: 'fontaine-n.1', door: 'photo', name: "Studio Photo Bloch", wall: 0.3, hinge: -1, back: 8.0, floor: 'i_boards', wallCol: '#e6e0d4', ceilCol: '#f0ece4', wainscot: 1.0, panel: [0.9, 0.75, 0.6], beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.6,
  lamps: [[0, 1.8], [0, 4.0], [0, 6.6]],
  doors: [{ wall: 'back', s: 2.2, w: 0.8, h: 2.05, sign: 'LABO' }],
  fit: [
    { k: 'counter', s: -0.8, d: 3.2, w: 2.0, dp: 0.6, h: 0.95, face: '-d', top: 'oak', col: '#2a2a2a', vitrine: true, vgoods: 'pharma', on: [['till', 0.5]] },
    { k: 'backdrop', s: -0.6, d: 6.8, w: 3.4, dp: 1.6, h: 2.6, face: '-d' },
    { k: 'camera', s: -0.6, d: 4.4, w: 0.7, dp: 0.7, h: 1.44, face: '+d' },
    { k: 'frame', s: -2.79, d: 1.4, y: 1.3, w: 0.6, h: 0.8, face: '+s', pic: 'portrait' },
    { k: 'frame', s: -2.79, d: 2.6, y: 1.4, w: 0.6, h: 0.8, face: '+s', pic: 'portrait' },
    { k: 'frame', s: 2.79, d: 1.6, y: 1.3, w: 0.9, h: 0.6, face: '-s', pic: 'villa' },
    { k: 'frame', s: 2.79, d: 3.2, y: 1.3, w: 0.9, h: 0.6, face: '-s', pic: 'canal' },
  ],
});
// The greengrocer on the market square: tiers of crates of apples, pears, grapes and squashes, sacks of potatoes and onions, the counter with its scale, wicker baskets by the door.
INTERIORS.push({
  id: 'primeur', type: 'shop', plot: 'marche-e.0', door: 'primeur', name: "Primeur Weiss", wall: 0.3, hinge: -1, back: 7.5, floor: 'i_flags', wallCol: '#e4e8d8', ceilCol: '#eeeee4', wainscot: 1.0, panel: [1.0, 1.15, 0.9], beams: { step: 1.1, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.8, lampK: 0.55,
  lamps: [[-1.2, 2.0], [1.2, 2.0], [0, 4.8]],
  doors: [{ wall: 'back', s: -2.0, w: 0.85, h: 2.05, sign: 'RESERVE' }],
  fit: [
    { k: 'crates', s: -2.6, d: 3.0, w: 2.6, dp: 0.75, h: 0.85, face: '+s' },
    { k: 'crates', s: 2.6, d: 3.0, w: 2.6, dp: 0.75, h: 0.85, face: '-s' },
    { k: 'crates', s: 1.65, d: 0.8, w: 1.2, dp: 0.75, h: 0.85, face: '-d' },
    { k: 'sacks', s: -1.6, d: 0.9, w: 1.1, dp: 0.6, h: 0.6, face: '-d' },
    { k: 'counter', s: 0.6, d: 5.6, w: 2.6, dp: 0.65, h: 0.95, face: '-d', top: 'oak', col: '#4a6a3a', on: [['scale', -0.6], ['paper', 0.3], ['till', 1.0]] },
    { k: 'shelves', s: 0.6, d: 7.3, w: 3.2, dp: 0.36, h: 2.0, face: '-d', levels: 4, goods: 'grocery' },
  ],
});
// The fishmonger on the market square: blue and white tiles to the ceiling line, trout, pike and carp from the river on crushed ice, salmon steaks, mussels, lemons, the scale and the wrapping paper.
INTERIORS.push({
  id: 'poissonnerie', type: 'shop', plot: 'marche-e.6', door: 'poissonnerie', name: "Poissonnerie du Rhin", wall: 0.3, hinge: -1, back: 7.5, floor: 'i_floor', wallCol: '#e8eef2', ceilCol: '#f2f4f4', dado: 'tile', wainscot: 2.0, tileCol: '#eef2f4', frieze: '#2a4a7a', beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.6,
  lamps: [[0, 2.0], [-1.2, 4.6], [1.2, 4.6]],
  doors: [{ wall: 'back', s: 2.4, w: 0.9, h: 2.05, sign: 'FROID' }],
  fit: [
    { k: 'counter', s: -0.4, d: 4.6, w: 5.0, dp: 0.85, h: 0.95, face: '-d', top: 'marble', col: '#2a4a7a', glass: { x: [-2.4, 1.0], h: 0.42, goods: 'fish' }, on: [['scale', 1.6], ['paper', 1.4]] },
    { k: 'block', s: -0.6, d: 6.6, w: 1.0, dp: 0.7, h: 0.86, face: '-d' },
    { k: 'shelves', s: 3.23, d: 2.4, w: 2.2, dp: 0.36, h: 1.8, face: '-s', levels: 4, goods: 'tins' },
    { k: 'frame', s: -3.44, d: 2.4, y: 1.5, w: 1.2, h: 0.8, face: '+s', pic: 'harbour' },
  ],
});
// The seed and garden shop on the market square: sacks of grain and bulbs, tins and packets of seeds, staging of autumn chrysanthemums and young plants, the counter with its scale.
INTERIORS.push({
  id: 'graineterie', type: 'shop', plot: 'marche-e.7', door: 'graineterie', name: "Graineterie Fritsch", wall: 0.3, hinge: -1, back: 7.5, floor: 'i_boards', floorTint: [0.8, 0.74, 0.64], wallCol: '#dfe2cc', ceilCol: '#ebe8d8', wainscot: 1.0, panel: [1.0, 1.1, 0.85], beams: { step: 1.1, w: 0.16, h: 0.18 }, lampKind: 'shade', lampDrop: 0.8, lampK: 0.55,
  lamps: [[-1.4, 2.0], [1.4, 2.0], [0, 4.8]],
  doors: [{ wall: 'back', s: -2.4, w: 0.9, h: 2.05, sign: 'RESERVE' }],
  fit: [
    { k: 'staging', s: 3.0, d: 3.0, w: 2.6, dp: 0.9, h: 0.95, face: '-s', tiers: 3 },
    { k: 'sacks', s: -2.7, d: 1.2, w: 1.1, dp: 0.6, h: 0.6, face: '+s' },
    { k: 'sacks', s: -2.7, d: 2.6, w: 1.1, dp: 0.6, h: 0.6, face: '+s' },
    { k: 'shelves', s: -3.38, d: 4.4, w: 2.2, dp: 0.42, h: 2.2, face: '+s', levels: 5, goods: 'seeds' },
    { k: 'counter', s: 0.8, d: 5.6, w: 2.6, dp: 0.65, h: 0.95, face: '-d', top: 'oak', col: '#5a6a3a', on: [['scale', -0.6], ['paper', 0.3], ['till', 1.0]] },
    { k: 'shelves', s: 1.0, d: 7.3, w: 3.0, dp: 0.36, h: 2.0, face: '-d', levels: 4, goods: 'hardware' },
  ],
});
// ---------------------------------------------------------------- the flats behind every other house door (step 23, apartments.mjs)
{ const AP = designApartments(APT_DOORS, KIT); hotelPlots(AP); DOORS.push(...AP.doors); INTERIORS.push(...AP.interiors); }
// your house's entrance hall and the Kieffers': made with the same rules, their rooms are the hand-made ones above
for (const [id, name, ds, a, several, chunk, d] of [['home', 'The entrance hall, Quai Nord 11', 2.62, 1.96, true, 'home', 5.2], ['stube', 'Chez les Kieffer, the hall', 2.62, 1.96, false, 'stube', 2.75]]) { const I = INTERIORS.find(q => q.id === id), J = hallOf({ id: 'hall-' + id, plot: I.plot, door: id, name, chunk, ds, sMax: 3.645, wall: I.wall, front: I.front, back: I.back, cell: { a, b: null }, flats: [{ id, wall: 'left', d }], several, boxes: 5, hinge: 1, oak: I.oak, H: id === 'home' ? 90210 : 4711 }); I.cell = { s0: -3.645, s1: a - 0.06 }; I.hall = J; INTERIORS.push(J); }
export function turretOf(I) {
  const d = DOORS.find(x => x.id === I.door), t = LANDMARKS.find(l => l.id === I.plot).turret, n = t.sides, c = I.turret, step = 2 * Math.PI / n;
  const Ro = t.r * Math.cos(Math.PI / n), Ri = Ro - c.wall, kd = ((Math.round(Math.atan2(d.n[1], d.n[0]) / step) % n) + n) % n;
  const facet = k => { const a = k * step, nn = [Math.cos(a), Math.sin(a)]; return { k, a, n: nn, t: [-nn[1], nn[0]] }; };
  return { d, t, n, c: [t.x, t.z], Ro, Ri, wall: c.wall, kd, ho: Ro * Math.tan(Math.PI / n), hi: Ri * Math.tan(Math.PI / n), facet,
    wins: [kd - 1, kd + 1].map(k => (k + n) % n), door: c.door, win: c.win };
}
// a cellar's room in the town frame: the door on the quay wall, the footprint (with its walls) running in under the street
export function cellarOf(I) {
  const d = DOORS.find(x => x.id === I.door), c = I.cellar, inn = [-d.n[0], -d.n[1]], L = c.front + c.d + c.wall, hw = c.w / 2 + c.wall;
  return { door: d, c, inn, hw, len: L, cx: d.p[0] + inn[0] * L / 2, cz: d.p[1] + inn[1] * L / 2, ux: Math.abs(inn[1]) > 0.5 ? 1 : 0, uz: Math.abs(inn[1]) > 0.5 ? 0 : 1,
    pw: Math.abs(inn[1]) > 0.5 ? hw : L / 2, pd: Math.abs(inn[1]) > 0.5 ? L / 2 : hw };
}
// window frames (casements: frame, meeting stile, two glazing bars a leaf) and a door's fanlight (frame and radial bars),
// as rectangles [s0, s1, y0, y1] in the facade; kit.mjs draws their outer face, interior.mjs their inner face
export function winBars(s0, s1, y0, y1) {
  const f = 0.055, m = (s0 + s1) / 2, bars = [[s0, s0 + f, y0, y1], [s1 - f, s1, y0, y1], [s0 + f, s1 - f, y0, y0 + f + 0.02], [s0 + f, s1 - f, y1 - f, y1], [m - 0.04, m + 0.04, y0 + f, y1 - f]];
  for (const k of [1, 2]) { const y = y0 + f + (y1 - y0 - 2 * f) * k / 3; bars.push([s0 + f, m - 0.04, y - 0.013, y + 0.013], [m + 0.04, s1 - f, y - 0.013, y + 0.013]); }
  return bars;
}
export function fanBars(s0, s1, y0, y1) {
  const f = 0.05, bars = [[s0, s1, y0, y0 + 0.07], [s0, s0 + f, y0, y1], [s1 - f, s1, y0, y1], [s0, s1, y1 - f, y1]];
  for (const k of [1, 2]) { const s = s0 + (s1 - s0) * k / 3; bars.push([s - 0.013, s + 0.013, y0 + 0.07, y1 - f]); }
  return bars;
}
// the chalk boards (2026 prices in euros), one 1 m board each in the sign atlas (tex.mjs); cell = index here
export const CAFE_MENU = [['CAFE', '2,20'], ['CREME', '3,80'], ['CHOCOLAT', '4,20'], ['THE', '3,50'], ['CROISSANT', '1,40'], ['PAIN CHOCO', '1,60'], ['KOUGLOF', '3,50'], ['TARTE', '4,50']];
export const SIGNS = [
  { title: 'LE PETRIN', list: CAFE_MENU },
  { title: 'MOREAU', list: [['BAGUETTE', '1,30'], ['TRADITION', '1,50'], ['PAIN COMPLET', '3,20'], ['BOULE', '3,80'], ['CROISSANT', '1,40'], ['PAIN CHOCO', '1,60'], ['KOUGLOF', '4,50'], ['TARTE', '4,80']] },
  { title: 'FLEURS', list: [['ROSE', '3,50'], ['TULIPE', '1,80'], ['PIVOINE', '4,50'], ['DAHLIA', '2,90'], ['BOUQUET', '25,00'], ['ORCHIDEE', '29,00'], ['OLIVIER', '45,00'], ['COURONNE', '35,00']] },
  { title: 'EPICERIE', list: [['COMTE 18M', '26,00'], ['MUNSTER', '6,40'], ['SAUCISSON', '7,90'], ['POMMES KG', '2,80'], ['CHOUCROUTE', '4,20'], ['MIEL', '8,50'], ['RIESLING', '11,00'], ['CONFITURE', '4,90']] },
  { title: 'LA POSTE', list: [['LETTRE VERTE', '1,52'], ['LETTRE', '2,10'], ['INTERNATIONAL', '2,10'], ['RECOMMANDE', '5,95'], ['COLIS 1 KG', '8,95'], ['COLIS 5 KG', '16,90'], ['CARNET X12', '18,24'], ['ENVELOPPE', '0,60']] },
  { title: 'DU QUAI', list: [['CHOUCROUTE', '19,50'], ['FLAMMEKUECHE', '12,00'], ['BAECKEOFFE', '21,00'], ['COQ RIESLING', '18,00'], ['MYRTILLES', '7,50'], ['BIERE 25CL', '3,80'], ['RIESLING', '5,50'], ['CAFE', '2,20']] },
  { title: 'HORAIRES', list: [['MARDI', '10-18'], ['MERCREDI', '10-18'], ['JEUDI', '14-19'], ['VENDREDI', '10-18'], ['SAMEDI', '10-17'], ['DIMANCHE', 'FERME'], ['LUNDI', 'FERME'], ['PRET 3 SEM.', '0,00']] },
  { title: 'SALON', list: [['DARJEELING', '4,50'], ['EARL GREY', '4,50'], ['SCONES', '5,50'], ['CREAM TEA', '9,00'], ['TARTE CITRON', '5,80'], ['VICTORIA', '5,20'], ['CHOCOLAT', '4,80'], ['LIMONADE', '3,90']] },
  { title: 'ECLUSE 12', list: [['CHUTE', '2,20 M'], ['MONTEE', '7-19'], ['DESCENTE', '7-19'], ['PAUSE', '12-13'], ['DUREE', '15 MIN'], ['VIGNETTE 1 J', '18,00'], ['VIGNETTE 7 J', '55,00'], ['VHF CANAL', '10']] },
  { title: 'CAVE', list: [['RIESLING', '11,00'], ['SYLVANER', '8,50'], ['PINOT GRIS', '13,00'], ['GEWURZ', '14,50'], ['MUSCAT', '12,00'], ['PINOT NOIR', '15,00'], ['CREMANT', '12,50'], ['DEGUSTATION', '5,00']] },
  { title: 'BARQUES', list: [['1 HEURE', '15,00'], ['2 HEURES', '25,00'], ['DEMI-JOURNEE', '40,00'], ['JOURNEE', '65,00'], ['CAUTION', '50,00'], ['GILETS', 'OFFERTS'], ['PECHE 1 JOUR', '12,00'], ['CANNE 1 JOUR', '6,00']] },
  { title: 'TOURNEE', list: [['QUAI NORD', '24'], ['QUAI SUD', '22'], ['PL. MARCHE', '16'], ['RUE MOULIN', '9'], ['JARDINS', '11'], ['AVENUE', '18'], ['BELVEDERE', '8'], ['ALLUMAGE', '19H10']] },
  { title: 'MUSEE', list: [['ENTREE', '6,00'], ['REDUIT', '3,50'], ['ENFANTS', '0,00'], ['GROUPES', '4,00'], ['MAR-SAM', '10-18H'], ['DIMANCHE', '14-18H'], ['LUNDI', 'FERME'], ['VILLA', '1902']] },
  { title: 'WINSTUB', list: [['RIESLING', '4,50'], ['SYLVANER', '3,80'], ['GEWURZ', '5,50'], ['PICHET', '14,00'], ['FLAMBEE', '11,00'], ['ASSIETTE', '13,50'], ['MUNSTER', '8,00'], ['BIERE', '4,00']] },
  { title: 'VELOURS', list: [['CREMANT', '9,00'], ['CHAMPAGNE', '14,00'], ['NEGRONI', '11,00'], ['MARTINI', '11,00'], ['WHISKY', '10,00'], ['COGNAC', '12,00'], ['CAFE', '2,80'], ['PIANO', '21H']] },
  { title: 'ORANGERIE', list: [['LIMONADE', '4,50'], ['THE GLACE', '4,20'], ['INFUSION', '3,80'], ['CAFE', '2,40'], ['TARTE', '5,20'], ['SORBET', '5,80'], ['MADELEINE', '3,50'], ['KIR', '5,00']] },
];

// shops (step 11): who keeps them, opening hours (hours, decimal: Friday and weekdays; sat = Saturday if different; sun = Sunday, shut if absent), and what they sell (the price board's list,
// or their own). Money is euros, written the French way on the boards ("1,30").
export const SHOPS = {
  cafe: { keeper: 'Jeanne', title: 'Cafe Le Petrin', hours: [[7, 23]], sun: [[8, 20]], list: 0, col: '#2d2a28', apron: '#7a1f24', hair: '#3a2416', woman: true },
  boulangerie: { keeper: 'Madame Moreau', title: 'Boulangerie Moreau', hours: [[6.5, 13], [15.5, 19.5]], sun: [[7, 13]], list: 1, col: '#e8e2d4', apron: '#f4f0e6', hair: '#6a5a4a', woman: true },
  fleuriste: { keeper: 'Elodie', title: 'Fleurs', hours: [[9, 12.5], [14.5, 19]], sun: [[9, 12.5]], list: 2, col: '#3a4a3a', apron: '#4a6a3a', hair: '#a8742e', woman: true },
  epicerie: { keeper: 'Monsieur Schmitt', title: 'Epicerie Schmitt', hours: [[8.5, 12.5], [15, 19.5]], sun: [[9, 12.5]], list: 3, col: '#5a4a3a', apron: '#2f3f5f', hair: '#8a8a86', woman: false },
  poste: { keeper: 'Madame Weber', title: 'La Poste', hours: [[9, 12], [14, 17.5]], sat: [[9, 12]], list: 4, col: '#f2c230', apron: '#1d3a7a', hair: '#2a1e18', woman: true },
  brasserie: { keeper: 'Hans', title: 'Brasserie du Quai', hours: [[11.5, 14.5], [18.5, 23]], sun: [[11.5, 15]], list: 5, col: '#f4f2ec', apron: '#1a1a1a', hair: '#c8b088', woman: false },
  bibliotheque: { keeper: 'Mademoiselle Roth', title: 'Bibliotheque', hours: [[10, 18]], sat: [[10, 17]], list: [['EMPRUNT LIVRE', '0,00'], ['CARTE LECTEUR', '0,00']], col: '#5a3a4a', apron: '#5a3a4a', hair: '#1e1a18', woman: true },
  salon: { keeper: 'Margaret', title: 'Salon de the', hours: [[10, 18.5]], sun: [[14, 18.5]], list: 7, col: '#c8b8c8', apron: '#f2eadc', hair: '#d8d0c8', woman: true },
  pharmacie: { keeper: 'Madame Kieffer', title: 'Pharmacie', hours: [[9, 12.5], [14, 19.5]], sat: [[9, 12.5], [14, 18]], list: [['DOLIPRANE', '2,18'], ['PASTILLES', '4,90'], ['CREME MAINS', '6,50'], ['PANSEMENTS', '3,90'], ['TISANE', '5,20'], ['VITAMINE C', '6,80']], col: '#f4f4f2', apron: '#f4f4f2', hair: '#4a3a2e', woman: true },
  barques: { keeper: 'Lucien', title: 'Location de barques', hours: [[10, 19]], sun: [[10, 19]], list: 10, col: '#2e4a6a', apron: '#d8742a', hair: '#5a4a3a', woman: false },
  musee: { keeper: 'Madame Fischer', title: 'Musee de la Villa Jaune', hours: [[10, 18]], sun: [[14, 18]], list: 12, col: '#3a3a46', apron: '#3a3a46', hair: '#8a7a6a', woman: true },
  winstub: { keeper: 'Albert', title: 'Winstub du Canal', hours: [[11, 24]], sun: [[11, 23]], list: 13, col: '#3a2a20', apron: '#2a3a2a', hair: '#8a8a86', woman: false },
  velours: { keeper: 'Solange', title: 'Le Velours', hours: [[12, 24]], sun: [[15, 24]], list: 14, col: '#1a1a1a', apron: '#1a1a1a', hair: '#2a1e18', woman: true },
  cercle: { keeper: 'Bernard', title: 'Le Cercle', hours: [[10, 24]], sun: [[12, 22]], list: [['WHISKY', '9,00'], ['COGNAC', '10,00'], ['PORTO', '6,50'], ['ARMAGNAC', '9,50'], ['CIGARE', '14,00'], ['CAFE', '2,50'], ['BILLARD 1 H', '8,00']], col: '#2a2a2a', apron: '#2a2a2a', hair: '#c8c8c4', woman: false },
  librairie: { keeper: 'Monsieur Haas', title: 'Librairie du Pont', hours: [[9.5, 19]], sat: [[9.5, 19]], list: [['ROMAN POCHE', '8,90'], ['GUIDE ALSACE', '14,50'], ['CARTE IGN', '12,90'], ['BD', '13,95'], ['LIVRE ENFANT', '9,90'], ['MARQUE-PAGE', '2,50']], col: '#3a4a3a', apron: '#3a4a3a', hair: '#6a5a4a', woman: false },
  antiquaire: { keeper: 'Madame Bauer', title: 'Antiquites', hours: [[10, 12.5], [14.5, 18.5]], sat: [[10, 18.5]], list: [['CARTE POSTALE 1910', '6,00'], ['CLE ANCIENNE', '12,00'], ['GRAVURE', '45,00'], ['PIECE 1 FRANC', '8,00'], ['TASSE FAIENCE', '18,00']], col: '#4a3a4a', apron: '#4a3a4a', hair: '#c8c0b0', woman: true },
  tabac: { keeper: 'Patrick', title: 'Tabac-presse', hours: [[6.5, 19.5]], sat: [[7, 19]], sun: [[8, 12.5]], list: [['JOURNAL', '1,50'], ['MAGAZINE', '4,90'], ['CARTE POSTALE', '1,00'], ['TIMBRE', '1,39'], ['BONBONS', '2,20'], ['BRIQUET', '2,00']], col: '#2a3a5a', apron: '#2a3a5a', hair: '#4a3a2e', woman: false },
  chocolatier: { keeper: 'Madame Lutz', title: 'Chocolatier', hours: [[9.5, 12.5], [14, 19]], sat: [[9.5, 19]], sun: [[10, 13]], list: [['CHOCOLAT CHAUD', '4,50'], ['BALLOTIN 250G', '22,00'], ['TABLETTE NOIR', '6,50'], ['TRUFFES 100G', '9,80'], ['MENDIANTS', '7,20'], ['ORANGETTES', '8,40']], col: '#4a2a1e', apron: '#efe0c4', hair: '#2a1e18', woman: true },
  coiffeur: { keeper: 'Antoine', title: 'Coiffeur', hours: [[9, 12], [14, 19]], sat: [[8.5, 17]], list: [['COUPE HOMME', '22,00'], ['TAILLE BARBE', '15,00'], ['RASAGE', '18,00'], ['COUPE ENFANT', '14,00']], col: '#f2f2ee', apron: '#2a2a2a', hair: '#1e1a18', woman: false },
  galerie: { keeper: 'Ines', title: 'Galerie', hours: [[11, 19]], sun: [[14, 18]], list: [['CATALOGUE', '18,00'], ['AFFICHE', '12,00'], ['CARTE ART', '2,50'], ['GRAVURE SIGNEE', '120,00']], col: '#1a1a1a', apron: '#1a1a1a', hair: '#2a1e18', woman: true },
  orangerie: { keeper: 'Claire', title: "L'Orangerie", hours: [[9, 22]], sun: [[10, 20]], list: 15, col: '#e8e4d8', apron: '#8aa07a', hair: '#a8742e', woman: true },
  creperie: { keeper: 'Gwen', title: 'Creperie Ty Breizh', hours: [[11.5, 22]], sun: [[11.5, 21]], list: [['CREPE SUCRE', '3,50'], ['CREPE CHOCOLAT', '5,00'], ['GALETTE COMPLETE', '9,50'], ['GALETTE CHEVRE', '10,50'], ['BOLEE DE CIDRE', '3,80'], ['CAFE', '2,20']], col: '#2a4a6a', apron: '#efe8dc', hair: '#a8742e', woman: true },
  fromagerie: { keeper: 'Monsieur Kuntz', title: 'Fromagerie', hours: [[8.5, 12.5], [15, 19]], sat: [[8, 13], [15, 18]], sun: [[9, 12]], list: [['MUNSTER', '6,90'], ['COMTE 200G', '7,20'], ['TOMME', '5,80'], ['CHEVRE', '4,50'], ['BEURRE', '3,40'], ['CREME', '2,90']], col: '#f2f2ec', apron: '#3a5a3a', hair: '#8a8a86', woman: false },
  boucherie: { keeper: 'Monsieur Muller', title: 'Boucherie-charcuterie', hours: [[7.5, 12.5], [15, 19]], sat: [[7, 13]], sun: [[8, 12]], list: [['JAMBON 4 TR.', '5,60'], ['SAUCISSE STRASBOURG', '4,20'], ['PATE EN CROUTE', '3,80'], ['STEAK', '6,90'], ['CERVELAS', '3,20'], ['LARDONS', '3,50']], col: '#f2f0ea', apron: '#f2f0ea', hair: '#5a4a3a', woman: false },
  tourisme: { keeper: 'Sophie', title: 'Office de tourisme', hours: [[9.5, 18]], sun: [[10, 13]], list: [['PLAN DE LA VILLE', '0,00'], ['VISITE GUIDEE', '8,00'], ['CARTE RANDO', '6,50'], ['PASS MUSEES', '12,00'], ['CARTE POSTALE', '1,00']], col: '#2a4a6a', apron: '#2a4a6a', hair: '#a8742e', woman: true },
  glacier: { keeper: 'Lucia', title: 'Glacier', hours: [[11, 22]], sun: [[11, 22]], list: [['1 BOULE', '2,80'], ['2 BOULES', '4,80'], ['3 BOULES', '6,50'], ['SORBET', '2,80'], ['MILKSHAKE', '5,50'], ['COUPE GLACEE', '8,50']], col: '#f2dce0', apron: '#7aa8a0', hair: '#2a1e18', woman: true },
  patisserie: { keeper: 'Madame Hansi', title: 'Patisserie Hansi', hours: [[8, 12.5], [14.5, 19]], sat: [[8, 19]], sun: [[8, 13]], list: [['ECLAIR', '3,40'], ['TARTE AUX POMMES', '3,90'], ['KOUGLOF', '9,50'], ['MACARONS X6', '9,00'], ['FORET-NOIRE', '4,60'], ['BREDELE 200G', '7,50']], col: '#c8a8b8', apron: '#f6f0e4', hair: '#6a5a4a', woman: true },
  opticien: { keeper: 'Monsieur Roos', title: 'Opticien', hours: [[9.5, 12], [14, 19]], sat: [[9.5, 17]], list: [['ETUI', '8,00'], ['CHIFFONNETTE', '3,00'], ['LUNETTES SOLEIL', '45,00'], ['CORDON', '6,00'], ['LUNETTES LECTURE', '19,00']], col: '#e8e6e2', apron: '#2a3a4a', hair: '#8a8a86', woman: false },
  horloger: { keeper: 'Monsieur Wendling', title: 'Horlogerie Wendling', hours: [[9.5, 12], [14, 19]], sat: [[9.5, 17]], list: [['PILE MONTRE', '9,00'], ['BRACELET CUIR', '29,00'], ['NETTOYAGE', '15,00'], ['BOUCLES D OREILLE', '49,00'], ['MONTRE', '129,00']], col: '#3a3a3a', apron: '#3a3a3a', hair: '#c8c8c4', woman: false },
  barport: { keeper: 'Raymond', title: 'Bar du Port', hours: [[7, 23]], sun: [[8, 21]], list: [['CAFE', '1,80'], ['DEMI', '3,20'], ['PASTIS', '3,50'], ['VIN BLANC', '3,00'], ['DIABOLO', '2,80'], ['BABYFOOT', '1,00']], col: '#2a2a2a', apron: '#2a2a2a', hair: '#5a4a3a', woman: false },
  pizzeria: { keeper: 'Marco', title: 'Pizzeria Da Marco', hours: [[11.5, 14.5], [18, 23]], sun: [[18, 22.5]], list: [['MARGHERITA', '9,50'], ['REGINA', '12,00'], ['FLAMMEKUECHE', '10,50'], ['TIRAMISU', '6,00'], ['CHIANTI 25CL', '5,50'], ['ESPRESSO', '2,00']], col: '#f2ece0', apron: '#f2ece0', hair: '#2a1e18', woman: false },
  mode: { keeper: 'Odile', title: 'Boutique Odile', hours: [[10, 12.5], [14, 19]], sat: [[10, 19]], list: [['ECHARPE', '29,00'], ['BONNET', '19,00'], ['CHEMISE', '59,00'], ['GANTS', '35,00'], ['PULL', '79,00'], ['MANTEAU', '189,00']], col: '#1a1a1a', apron: '#1a1a1a', hair: '#2a1e18', woman: true },
  grandval: { keeper: 'Monsieur Fournier', title: 'Le Grand Val', hours: [[12, 14.5], [19, 23]], sun: [[12, 15]], list: [['MENU DU MARCHE', '38,00'], ['FOIE GRAS', '24,00'], ['CHOUCROUTE ROYALE', '29,00'], ['SANDRE', '27,00'], ['VERRE DE RIESLING', '8,00'], ['DESSERT', '12,00']], col: '#1a1a1a', apron: '#f4f2ec', hair: '#c8c8c4', woman: false },
  quincaillerie: { keeper: 'Monsieur Baumann', title: 'Quincaillerie Baumann', hours: [[8.5, 12], [14, 19]], sat: [[8.5, 17]], list: [['CANNE A PECHE', '24,90'], ['CLOUS 500G', '3,90'], ['AMPOULE', '4,50'], ['PINCEAU', '6,90'], ['FICELLE', '2,80'], ['PEINTURE 1L', '18,50'], ['CADENAS', '12,00']], col: '#5a6a7a', apron: '#5a6a7a', hair: '#8a8a86', woman: false },
  jouets: { keeper: 'Monsieur Klein', title: 'Jouets du Val', hours: [[10, 12.5], [14, 19]], sat: [[9.5, 19]], list: [['TOUPIE', '6,50'], ['BALLE', '4,00'], ['OURS EN PELUCHE', '24,00'], ['PETIT TRAIN', '32,00'], ['JEU DE SOCIETE', '29,00'], ['BILLES', '3,50']], col: '#2a6a8a', apron: '#efd890', hair: '#6a5a4a', woman: false },
  cinema: { keeper: 'Madame Vogel', title: 'Cinema Le Rex', hours: [[13.5, 23]], sun: [[13.5, 22]], list: [['BILLET', '8,50'], ['TARIF REDUIT', '6,50'], ['POP-CORN', '4,50'], ['ESQUIMAU', '3,00'], ['LIMONADE', '2,80'], ['PROGRAMME', '1,00']], col: '#6a1a22', apron: '#6a1a22', hair: '#2a1e18', woman: true },
  herboriste: { keeper: 'Madame Ritter', title: 'Herboristerie Ritter', hours: [[9.5, 12.5], [14.5, 18.5]], sat: [[9.5, 12.5]], list: [['TILLEUL 50G', '4,80'], ['VERVEINE 50G', '5,20'], ['CAMOMILLE', '4,50'], ['MIEL DE SAPIN', '9,50'], ['HUILE DE LAVANDE', '8,90'], ['SAVON', '5,00']], col: '#4a5a3a', apron: '#e2e0cc', hair: '#c8c0b0', woman: true },
  velos: { keeper: 'Monsieur Meyer', title: 'Cycles Meyer', hours: [[9, 12], [14, 19]], sat: [[9, 17]], list: [['CHAMBRE A AIR', '7,50'], ['REPARATION', '12,00'], ['LOCATION 1 JOUR', '18,00'], ['PHARE', '14,00'], ['SONNETTE', '6,00'], ['ANTIVOL', '22,00']], col: '#2a4a6a', apron: '#3a3a3a', hair: '#5a4a3a', woman: false },
  mercerie: { keeper: 'Madame Schaeffer', title: 'Mercerie Schaeffer', hours: [[9, 12], [14, 18.5]], sat: [[9, 12]], list: [['FIL', '2,40'], ['BOUTONS', '3,50'], ['RUBAN 1M', '1,80'], ['LAINE', '6,90'], ['AIGUILLES', '2,90'], ['TISSU 1M', '14,00']], col: '#6a3a3a', apron: '#e8d8d4', hair: '#c8c0b0', woman: true },
  cordonnier: { keeper: 'Monsieur Hertz', title: 'Cordonnerie Hertz', hours: [[9, 12], [14, 18.5]], sat: [[9, 12]], list: [['TALONS', '14,00'], ['RESSEMELAGE', '45,00'], ['CIRAGE', '5,50'], ['LACETS', '3,00'], ['DOUBLE DE CLE', '6,00']], col: '#5a3a22', apron: '#3a2a1a', hair: '#8a8a86', woman: false },
  laverie: { keeper: 'Madame Zimmer', title: 'Laverie du Val', hours: [[7, 21]], sun: [[7, 21]], list: [['LAVAGE 7KG', '4,50'], ['SECHAGE 15 MIN', '1,50'], ['LESSIVE', '1,00'], ['ADOUCISSANT', '1,00']], col: '#2a6a8a', apron: '#dfe8ea', hair: '#5a4a3a', woman: true },
  // the hotel's desk, the bank's counter and the newspaper kiosk (hotelgame.mjs fills in what the first two do)
  hotel: { keeper: 'Famille Rousseau', title: 'Hôtel du Val', hours: [[6.5, 23]], sun: [[6.5, 23]], always: true, lit: true, list: [], col: '#3a4a3e', apron: '#3a4a3e', hair: '#5a4a3a', woman: true },
  banque: { keeper: 'Madame Schoettel', title: 'Caisse du Val', hours: [[8.5, 12], [13.75, 17.5]], sat: [], list: [], col: '#2e4a3a', apron: '#2e4a3a', hair: '#3a2e24', woman: true },
  petitdej: { keeper: '', title: 'Petit-déjeuner', hours: [[7, 10.5]], sat: [[7, 10.5]], sun: [[7, 10.5]], always: true, list: [['CAFE', '2,40'], ['CREME', '3,40'], ['THE', '3,20'], ['CHOCOLAT', '3,80'], ['CROISSANT', '1,70'], ['PAIN CHOCO', '1,90'], ['BRETZEL', '1,60']], col: '#3a4a3e', apron: '#3a4a3e', hair: '#5a4a3a', woman: true },      // served at the tables of the hotel's breakfast room
  kiosque: { keeper: 'Raymond', title: 'Kiosque du Pétrin', hours: [[7, 19]], sat: [[7, 19]], sun: [[8, 13]], list: [['JOURNAL', '1,50'], ['MAGAZINE', '4,90'], ['CARTE POSTALE', '1,00'], ['TIMBRE', '1,39'], ['PLAN DE LA VILLE', '2,00'], ['BONBONS', '2,20'], ['LIMONADE', '2,80']], col: '#2a4a3a', apron: '#2a4a3a', hair: '#8a8a86', woman: false },
  poterie: { keeper: 'Ines Morel', title: 'Atelier Terre et Feu', hours: [[10, 13], [14.5, 19]], sat: [[10, 18]], list: [['BOL', '18,00'], ['TASSE', '14,00'], ['VASE', '45,00'], ['PICHET', '38,00'], ['COURS 1 H', '25,00']], col: '#8a6a4a', apron: '#b88a6a', hair: '#2a1e18', woman: true },
  photo: { keeper: 'Monsieur Bloch', title: 'Studio Photo Bloch', hours: [[9.5, 12], [14, 19]], sat: [[9.5, 18]], list: [['PHOTO IDENTITE', '10,00'], ['TIRAGE 10X15', '0,40'], ['PORTRAIT', '45,00'], ['CADRE', '12,00'], ['PELLICULE', '14,00']], col: '#2a2a2a', apron: '#2a2a2a', hair: '#5a4a3a', woman: false },
  primeur: { keeper: 'Monsieur Weiss', title: 'Primeur Weiss', hours: [[8, 12.5], [15, 19]], sat: [[7.5, 13]], sun: [[8.5, 12]], list: [['POMMES 1KG', '2,90'], ['POIRES 1KG', '3,40'], ['RAISIN 500G', '3,20'], ['COURGE', '2,50'], ['POMMES DE TERRE 2KG', '3,00'], ['CHAMPIGNONS', '4,80']], col: '#4a6a3a', apron: '#4a6a3a', hair: '#8a8a86', woman: false },
  poissonnerie: { keeper: 'Madame Roth', title: 'Poissonnerie du Rhin', hours: [[8, 12.5], [15.5, 19]], sat: [[7.5, 13]], list: [['TRUITE', '7,50'], ['FILET DE SANDRE', '9,80'], ['MOULES 1KG', '6,50'], ['SAUMON 200G', '8,90'], ['CARPE FRITE', '7,00']], col: '#f2f4f4', apron: '#2a4a7a', hair: '#a8742e', woman: true },
  graineterie: { keeper: 'Monsieur Fritsch', title: 'Graineterie Fritsch', hours: [[8.5, 12], [14, 18.5]], sat: [[8, 12.5]], list: [['GRAINES', '2,20'], ['BULBES TULIPES', '6,50'], ['TERREAU 20L', '7,90'], ['CHRYSANTHEME', '8,50'], ['GANTS DE JARDIN', '9,00'], ['FICELLE', '2,80']], col: '#5a6a3a', apron: '#5a6a3a', hair: '#c8c8c4', woman: false },
};
export const WALLET0 = 80;                     // euros in your pocket on Friday morning

// Places the 1-5 keys jump to (and the start), [x, z, yaw] with yaw 0 = looking north (-z).
export const PLACES = [
  { key: 1, id: 'start', name: 'Quai Nord, by your flat', at: [-39.6, -19.1, -Math.PI / 2] },
  { key: 2, id: 'place', name: 'Le Petrin Square', at: [0.3, -39.7, 0.0] },
  { key: 3, id: 'cotswold', name: 'Cotswold Lane', at: [-77.7, -25.7, 0.0] },
  { key: 4, id: 'avenue', name: 'Misty Avenue', at: [0.3, 26.3, Math.PI] },
  { key: 5, id: 'belvedere', name: 'Belvedere Terrace', at: [0.3, -112.3, Math.PI] },
];
export const START = PLACES[0];

// Planned views (stamp spots later): eye point and what it should see.
export const VIEWS = [
  { id: 'main-line', name: 'The main line', eye: [0, -112], to: [0, 92], note: 'terrace, square, Pont-Neuf, avenue, villa' },
  { id: 'pont-neuf-east', name: 'Pont-Neuf looking east', eye: [0, 0], to: [112, 0] },
  { id: 'pont-neuf-west', name: 'Pont-Neuf looking west', eye: [0, 0], to: [-112, 0] },
  { id: 'rue-du-pont', name: 'Rue du Pont to the church', eye: [0, -36], to: [41, -89] },
  { id: 'square-bank', name: 'Square up the Belvedere stair', eye: [0, -60], to: [0, -112] },
  { id: 'parvis', name: 'The west front from the parvis', eye: [-8, -89], to: [41, -89] },
  { id: 'marche', name: 'The south flank from the market', eye: [70, -40], to: [66, -89] },
  { id: 'avenue-villa', name: 'Avenue to the villa', eye: [0, 22], to: [0, 91] },
  { id: 'cotswold-curve', name: 'Cotswold Lane curve', eye: [-78, -30], to: [-69, -63] },
  { id: 'well', name: 'Old Well Court', eye: [-91, -58], to: [-97, -58] },
  { id: 'fontaine', name: 'Cour de la Fontaine', eye: [-31, -48], to: [-43.4, -45] },
  { id: 'lock', name: 'The lock', eye: [92, -12], to: [104, 0] },
  { id: 'wharf-arch', name: 'Wharf under Pont-Neuf', eye: [-12, -6.8], to: [12, -6.8], level: 'wharf' },
  { id: 'tanneurs', name: 'Rue des Tanneurs into the market', eye: [78, -22], to: [78, -70] },
];

// ---------------------------------------------------------------- street trees and lamps (positions)
function quayRow(z, step, x0, x1, gap) {
  const out = [];
  for (let x = x0; x <= x1 + 1e-6; x += step) {
    if (BRIDGES.some(b => Math.abs(x - b.x) < b.w / 2 + 3)) continue;
    if (STAIRS.some(s => s.side === Math.sign(z) && x > s.xs - STAIR.w - 2 && x < s.xs + 1)) continue;
    if (x > CANAL.lock.x0 - 3 && x < CANAL.lock.x1 + 3) continue;
    if (gap && gap(x)) continue;
    out.push([x, z]);
  }
  return out;
}
export const TREES = [
  ...quayRow(-10.4, 8, -108, 94).map(p => ({ p, kind: 'plane' })),
  ...quayRow(10.4, 8, -108, 94).map(p => ({ p, kind: 'plane' })),
  ...[-4.4, 4.4].flatMap(x => [27, 35, 43, 51, 59, 67].map(z => ({ p: [x, z], kind: 'lime' }))),
  ...[[-10, -118.5], [-4, -120], [4, -120], [10, -118.5], [-24, -115], [-38, -117], [-52, -114]].map(p => ({ p, kind: 'pine' })),
  ...[[50, -114.25], [64, -114.25], [78, -114.25], [92, -114.25]].map((p, i) => ({ p, kind: i === 1 || i === 2 ? 'chestnut' : 'plane' })),   // two of them horse chestnuts (conkers on the walk)
  ...[[-28, -98], [-34, -104]].map(p => ({ p, kind: 'oak' })),                                // two oaks on the Belvedere bank   // limes in the churchyard, in the path between two rows of graves (beds run 1.9 m south of the headstones)
  ...[45, 53.5, 62, 70.5].map(x => ({ p: [x, -41], kind: 'plane' })),                               // a row of shade along the sunny side of Place du Marche, clear of the stalls
  { p: [-31.5, 46], kind: 'plane' }, { p: [31.5, 46], kind: 'lime' },                               // a tree for each of the big courts on the avenue
  ...[15, 21, 27].map(x => ({ p: [x, -43.4], kind: 'plane' })),                                  // shade over the boules court
];
// benches on the quays, by the parapet facing the water, between the trees and the lamps (1.8 m, seat 0.45 m)
export const BENCHES = [-1, 1].flatMap(sd => quayRow(sd * 9.75, 16, -106, 94).map(p => ({ p, face: [0, -sd] })))
  // four on the Belvedere terrace's front edge, facing the view over the town (y: the terrace top)
  .concat([-8.2, -5, 5, 8.2].map(x => ({ p: [x, -106.8], face: [0, 1], y: 9, park: true })))
  // two under the tree of each court on the avenue, one by the well, one by the fountain
  .concat([-31.5, 31.5].flatMap(x => [-1, 1].map(s => ({ p: [x + s * 2.0, 46], face: [s, 0], park: true }))), [{ p: [-94.2, -61.6], face: [-0.62, 0.78], park: true }, { p: [-38.6, -45], face: [-1, 0], park: true }])
  // four round the market fountain, facing it (no bins: park)
  .concat([[0, 4.6], [0, -4.6], [4.6, 0], [-4.6, 0]].map(([dx, dz]) => ({ p: [92 + dx, -55 + dz], face: [-Math.sign(dx), -Math.sign(dz)], park: true })))
  // four on the west side of the bandstand, facing it, clear of the florist's and the next house's doors (park: no bins)
  .concat([102, 133, 227, 258].map(d => { const a = d * Math.PI / 180; return { p: [-8 + Math.cos(a) * 6.8, -74 + Math.sin(a) * 6.8], face: [-Math.cos(a), -Math.sin(a)], park: true }; }))
  // two for watching the boules, between the plane trees on the court's north side
  .concat([18, 24].map(x => ({ p: [x, -42.9], face: [0, 1], park: true })))
  // three between the plane trees of Place du Marche, looking at the church
  .concat([49.2, 57.7, 66.2].map(x => ({ p: [x, -41], face: [0, -1], park: true })));
// cast-iron mooring bollards along both wharf edges every 12 m (0.32 m head, 0.45 m high)
const LAV = FEATURES.find(f => f.kind === 'lavoir');   // no bollards in front of the lavoir's washing step
export const BOLLARDS = [-1, 1].flatMap(sd => quayRow(sd * (CANAL.water + 0.45), 12, -106, 92, x => LAV && sd === LAV.side && Math.abs(x - LAV.x) < LAV.w / 2 + 0.8).map(p => ({ p, y: -3.2 })));
// boats moored at the wharves (step 8c): x along the canal, z of the hull's centre line, length, beam, heading (+1: bow to
// +x), the bollards their lines run to (bow, stern). The hire rowboats lie by the boat-hire door (Location de barques).
const wz = (sd, beam) => sd * (CANAL.water - 0.22 - beam / 2);
export const BOATS = [
  { id: 'marie-louise', kind: 'barge', x: 44, z: wz(1, 3.3), len: 15.2, beam: 3.3, dir: -1, lines: [[38, 1], [50, 1]] },
  { id: 'launch', kind: 'launch', x: 20, z: wz(-1, 2.0), len: 6.2, beam: 2.0, dir: 1, lines: [[26, -1], [14, -1]] },
  { id: 'punt', kind: 'skiff', x: -52, z: wz(1, 1.45), len: 4.6, beam: 1.45, dir: 1, lines: [[-46, 1], [-58, 1]], col: [0.22, 0.38, 0.27] },
  { id: 'hire1', kind: 'row', x: -35.2, z: wz(-1, 1.3), len: 3.9, beam: 1.3, dir: 1, lines: [[-34, -1]], col: [0.86, 0.85, 0.8], n: 1 },
  { id: 'hire2', kind: 'row', x: -30.6, z: wz(-1, 1.3), len: 3.9, beam: 1.3, dir: 1, lines: [[-34, -1]], col: [0.25, 0.45, 0.6], n: 2, hire: true },
  { id: 'hire3', kind: 'row', x: -26.0, z: wz(-1, 1.3), len: 3.9, beam: 1.3, dir: 1, lines: [[-22, -1]], col: [0.36, 0.5, 0.33], n: 3 },
];
// litter bins beside every other bench; Sheffield bike stands (hoops 0.8 x 0.75 m, 1 m apart) by the shops
export const BINS = BENCHES.filter((b, i) => !b.park && i % 2 === 0).map(b => ({ p: [b.p[0] + 1.35, b.p[1]] }));
// the old churchyard: three rows of graves, heads to the north wall, feet to the walks; the gate's walk up the middle
// kind: 0 sandstone tablet, 1 stone cross, 2 cast-iron cross, 3 ledger slab (no stone), 4 tall stele (an old family)
export const GRAVES = (() => {
  const out = [], hs = (i) => { const h = Math.sin(i * 127.1 + 311.7) * 43758.5453; return h - Math.floor(h); };
  let n = 0;
  for (const zh of [-113.4, -117.0, -120.6]) for (let x = 39.6; x <= 98.6; x += 2.25) {
    n++; if (x > 65.6 && x < 72.4) continue;                       // the walk up the middle
    const r = hs(n); if (r < 0.1) continue;                           // an empty plot
    const k = hs(n + 0.5), kind = k < 0.42 ? 0 : k < 0.62 ? 1 : k < 0.77 ? 2 : k < 0.9 ? 3 : 4;
    out.push({ p: [x + (hs(n + 0.2) - 0.5) * 0.16, zh], kind, lean: (hs(n + 0.7) - 0.5) * (zh < -118 ? 0.12 : 0.05), tilt: (hs(n + 0.9) - 0.5) * 0.06, planted: hs(n + 0.3) < 0.75, flowers: hs(n + 0.4) < 0.35, h: 0.85 + hs(n + 0.6) * 0.3, tone: 0.78 + hs(n + 0.8) * 0.3 });
  }
  return out;
})();
export const BIKE_STANDS = [[-26.6, -18.6], [-25.4, -18.6], [-14.2, -42], [-14.2, -43.1], [-26.6, 19.2], [-25.4, 19.2], [-4.6, 48.2], [-4.6, 49.3]].map(p => ({ p, along: Math.abs(p[1]) === 18.6 || Math.abs(p[1]) === 19.2 ? 'z' : 'x' }))
  .concat([-41.2, -40.3, -39.4, -38.5].map(x => ({ p: [x, 56.85], along: 'z', y: 0 })));      // under the bicycle shelter in Cour Ouest (lanes.mjs)
// ---------------------------------------------------------------- PS1 props converted from CC0 scans (props.mjs, step 4)
// { m: model in props.mjs, p: [x, z], y: floor height (default terrain), dy: stacked on something, yaw (rad, 0 = model's +z) }
// box: collider half size [x, y, z] in the model's frame (none for things on walls)
export const PROP_BOX = {
  wine_barrel_01: [0.37, 0.435, 0.37], wooden_crate_01: [0.41, 0.175, 0.2], wooden_crate_02: [0.26, 0.23, 0.58], standing_chalkboard_01: [0.45, 0.6, 0.32],
  round_wooden_table_02: [0.4, 0.375, 0.4], painted_wooden_chair_01: [0.21, 0.45, 0.25], planter_box_01: [0.45, 0.25, 0.2], wooden_bucket_01: [0.18, 0.27, 0.17],
};
const W_ = CANAL.yWharf;
// a cafe table with a chair either side (chairs face the table, along the facade)
const terrace = (x, z, along, k) => {
  const a = along === 'z' ? [[0, -0.64, 0], [0, 0.64, Math.PI]] : [[-0.64, 0, Math.PI / 2], [0.64, 0, -Math.PI / 2]];
  return [{ m: 'round_wooden_table_02', p: [x, z], yaw: k }, ...a.map(([dx, dz, yaw], i) => ({ m: 'painted_wooden_chair_01', p: [x + dx, z + dz], yaw: yaw + (i ? -0.18 : 0.14) * (k ? 1 : -1) }))];
};
// a planter each side of a shop door, against the facade (p = door point, n = outward normal)
const flank = (p, n, off = 1.7) => [-1, 1].map(s => ({ m: 'planter_box_01', p: [p[0] - n[1] * s * off + n[0] * 0.25, p[1] + n[0] * s * off + n[1] * 0.25], yaw: Math.atan2(n[0], n[1]) }));
const doorAt = id => DOORS.find(d => d.id === id);
export const PROPS = [
  // Cafe Le Petrin: chalkboard menu by the door, two terrace tables, planters at the corners
  { m: 'standing_chalkboard_01', p: [-14.7, -57.3], yaw: Math.PI / 2 - 0.45 },
  ...terrace(-12.8, -59.6, 'z', 0.3), ...terrace(-12.8, -51.6, 'z', -0.2),
  { m: 'planter_box_01', p: [-15.7, -61.9], yaw: Math.PI / 2 }, { m: 'planter_box_01', p: [-15.7, -49.6], yaw: Math.PI / 2 },
  // planters by the florist, the bakery and the Brasserie du Quai, whose terrace looks over the canal
  ...flank(doorAt('fleuriste').p, doorAt('fleuriste').n), ...flank(doorAt('boulangerie').p, doorAt('boulangerie').n), ...flank(doorAt('brasserie').p, doorAt('brasserie').n),
  ...terrace(38.4, 19.2, 'x', 0.5), ...terrace(41.9, 19.2, 'x', -0.4),   // both before its own window, not the gendarmerie's
  // the grocer: produce crates stacked by the door
  { m: 'wooden_crate_01', p: [-74.35, 46.4], yaw: Math.PI / 2 }, { m: 'wooden_crate_01', p: [-74.35, 46.4], dy: 0.35, yaw: Math.PI / 2 + 0.08 },
  // the wine cellar on the south wharf: barrels either side of its door, a chest and a crate further on
  { m: 'wine_barrel_01', p: [28.1, 8.12], y: W_, yaw: 0.4 }, { m: 'wine_barrel_01', p: [31.9, 8.12], y: W_, yaw: 1.3 }, { m: 'wine_barrel_01', p: [33.6, 8.12], y: W_, yaw: 2.2 },
  { m: 'wooden_crate_02', p: [36.0, 8.25], y: W_, yaw: Math.PI / 2 }, { m: 'wooden_crate_01', p: [36.05, 8.32], y: W_, dy: 0.46, yaw: 0.06 },
  // the rowboat hire on the north wharf: a crate, a bucket, a barrel
  { m: 'wooden_crate_01', p: [-33.2, -8.28], y: W_, yaw: 0 }, { m: 'wooden_bucket_01', p: [-31.9, -8.3], y: W_, yaw: 1 }, { m: 'wine_barrel_01', p: [-35.0, -8.12], y: W_, yaw: 0.7 },
  // a bucket by the old well
  { m: 'wooden_bucket_01', p: [-95.6, -59.1], yaw: 2.3 },
  // lifebuoys on the quay walls above the wharves (no collider: hung on the wall)
  ...[[-96, -1], [-50, -1], [-28.3, -1], [40, -1], [66, -1], [-96, 1], [-50, 1], [22, 1], [52, 1], [66, 1]].map(([x, sd]) => ({ m: 'lifebuoy', p: [x, sd * (CANAL.wharf - 0.09)], y: W_ + 1.45, yaw: sd > 0 ? Math.PI : 0, wall: true })),
];
export const LAMPS = [
  ...quayRow(-9.4, 8, -104, 96).map(p => ({ p, kind: 'quay' })),
  ...quayRow(9.4, 8, -104, 96).map(p => ({ p, kind: 'quay' })),
  { p: [105, -10.6], kind: 'quay' }, { p: [105, 10.6], kind: 'quay' },      // by the lock, for whoever works its gates in the dark
  ...[-4.4, 4.4].flatMap(x => [31, 39, 47, 55, 63].map(z => ({ p: [x, z], kind: 'arched' }))),
  ...[[-14.5, -36.5], [31.5, -36.5], [-14.5, -82], [102.5, -36.5], [102.5, -103], [37.5, -107], [-42.5, -36.5], [-91.1, -63.6], [-11, -107.5], [11, -107.5]].map(p => ({ p, kind: 'wall' })),
];
// lamps in the squares, courts and forecourts (step 7): the same cast-iron standard, set clear of trees, benches and plots
LAMPS.push(...[[5, -41], [21, -57.5], [-5, -93], [35.4, -57.5], [43, -47.5], [-3.2, -58], [3.2, -70], [-3.2, -82], [13, -68.6], [28.5, -68.8], [51.4, -41], [68.3, -41], [59.4, -46.6], [73.8, -46.6], [80.4, -52], [60, -70.5], [65, -63], [85, -43], [97, -67], [40.5, -102.5], [74.5, -76.5], [90.5, -82.5],
  [-35, -44], [-101, -54], [-37, 38], [36, 38], [-9, 75], [9, 75], [-27, 54.6], [27, 54.6], [-3.6, 87.2], [3.6, 87.2]].map(p => ({ p, kind: 'square' })));
// street furniture (step 7): a Morris column with the week's posters, a La Poste box on a post, bicycles at the stands
export const FURNITURE = { morris: [49, -61], postbox: [13, -49], bikes: [0, 2, 4, 5, 7, 8, 9, 11] };

// ---------------------------------------------------------------- 2D geometry helpers
export const segDist2 = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  const qx = ax + t * dx - px, qz = az + t * dz - pz;
  return qx * qx + qz * qz;
};
export function wayDist(w, x, z) {
  let d = Infinity;
  for (let i = 0; i + 1 < w.pts.length; i++) { const [a, b] = [w.pts[i], w.pts[i + 1]]; d = Math.min(d, segDist2(x, z, a[0], a[1], b[0], b[1])); }
  return Math.sqrt(d);
}
// a way covers points within w/2 of its centre line: square at its two ends, round at inner joints
export function inWay(w, x, z, pad = 0) {
  const r = w.w / 2 + pad, P = w.pts;
  for (let i = 0; i + 1 < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[i + 1];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const along = (x - ax) * ux + (z - az) * uz, across = -(x - ax) * uz + (z - az) * ux;
    if (along >= 0 && along <= L && Math.abs(across) <= r) return true;
    if (i > 0 && (x - ax) ** 2 + (z - az) ** 2 <= r * r) return true;
  }
  return false;
}
export const inRect = (r, x, z, pad = 0) => x >= r[0] - pad && x <= r[2] + pad && z >= r[1] - pad && z <= r[3] + pad;

// plots are oriented rectangles: centre c, unit u along the front, n toward the street (out), half sizes hw, hd
export function obbCorners(p) {
  const { cx, cz, ux, uz, hw, hd } = p, nx = -uz, nz = ux;   // n perpendicular to u (either side is fine for corners)
  return [[cx - ux * hw - nx * hd, cz - uz * hw - nz * hd], [cx + ux * hw - nx * hd, cz + uz * hw - nz * hd],
    [cx + ux * hw + nx * hd, cz + uz * hw + nz * hd], [cx - ux * hw + nx * hd, cz - uz * hw + nz * hd]];
}
// is (x, z) in this interior? rect is its box in the world; a slanted cottage's own frame decides
export function inRoom(I, x, z) { const r = I.rect, o = I.obb; if (!(x > r[0] && x < r[2] && z > r[1] && z < r[3])) return false; if (!o) return true;
  const a = x - o[0], b = z - o[1], s = a * o[2] + b * o[3], d = -(a * o[4] + b * o[5]); return s > o[6] && s < o[7] && d > o[8] && d < o[9]; }
export function inObb(p, x, z, pad = 0) {
  const dx = x - p.cx, dz = z - p.cz;
  return Math.abs(dx * p.ux + dz * p.uz) <= p.hw + pad && Math.abs(-dx * p.uz + dz * p.ux) <= p.hd + pad;
}
function satOverlap(A, B, tol) {
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const a = P[i], b = P[(i + 1) % 4], ax = -(b[1] - a[1]), az = b[0] - a[0], l = Math.hypot(ax, az), nx = ax / l, nz = az / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const q of A) { const v = q[0] * nx + q[1] * nz; a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
    for (const q of B) { const v = q[0] * nx + q[1] * nz; b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    if (a1 <= b0 + tol || b1 <= a0 + tol) return false;
  }
  return true;
}
export const obbOverlap = (p, q, tol = 0.05) => satOverlap(obbCorners(p), obbCorners(q), tol);
export const boxObb = (b, extra = {}) => ({ cx: (b[0] + b[2]) / 2, cz: (b[1] + b[3]) / 2, ux: 1, uz: 0, hw: (b[2] - b[0]) / 2, hd: (b[3] - b[1]) / 2, ...extra });

// ---------------------------------------------------------------- deterministic plot expansion
function rng(seedStr) {
  let h = 2166136261; for (const c of seedStr) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function laneRunsOf(L) {
  const w = WAYS.find(q => q.id === L.way), off = w.w / 2, pts = w.pts, out = [];
  const sgn = L.side === 'left' ? 1 : -1;               // left of travel = (dz, -dx)
  let s0 = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    const sx = sgn * dz, sz = -sgn * dx;                // side normal (buildings on this side)
    let t0 = 0, t1 = len;
    const trim = (j, end) => {                          // inner corner: trim depth * tan(turn / 2)
      const p0 = pts[j - 1], p1 = pts[j], p2 = pts[j + 1]; if (!p0 || !p2) return 0;
      const d1x = p1[0] - p0[0], d1z = p1[1] - p0[1], d2x = p2[0] - p1[0], d2z = p2[1] - p1[1];
      const l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
      const turn = Math.acos(Math.max(-1, Math.min(1, (d1x * d2x + d1z * d2z) / (l1 * l2))));
      const inner = (d2x / l2) * (sgn * d1z / l1) + (d2z / l2) * (-sgn * d1x / l1) > 0;   // next segment bends toward this side
      return inner ? (L.depth + off) * Math.tan(turn / 2) + 0.4 : 0;
    };
    t0 += trim(i, 0); t1 -= trim(i + 1, 1);
    const pieces = [[t0, t1]];
    for (const [k0, k1] of L.skip || []) for (let k = pieces.length - 1; k >= 0; k--) {
      const [p0, p1] = pieces[k], a0 = k0 - s0, a1 = k1 - s0;
      if (a1 <= p0 || a0 >= p1) continue;
      pieces.splice(k, 1, ...[[p0, Math.min(p1, a0)], [Math.max(p0, a1), p1]].filter(([u, v]) => v - u > 0.5));
    }
    pieces.forEach(([u, v], k) => {
      if (v - u < Math.max(4, L.wide[0] * 0.75)) return;
      out.push(R(`${L.id}-${i}${String.fromCharCode(97 + k)}`, [ax + dx * u + sx * off, az + dz * u + sz * off], [ax + dx * v + sx * off, az + dz * v + sz * off], [-sx, -sz], L.depth, L.style, L.storeys, L.wide, 0));
    });
    s0 += len;
  }
  return out;
}

export function allRuns() { return [...RUNS, ...LANE_RUNS.flatMap(laneRunsOf)]; }

function plotsOfRun(run) {
  const r = rng(run.id), [ax, az] = run.a, [bx, bz] = run.b, L = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / L, uz = (bz - az) / L, mid = (run.wide[0] + run.wide[1]) / 2;
  const n = Math.max(1, Math.round(L / mid));
  const ws = Array.from({ length: n }, () => run.wide[0] + r() * (run.wide[1] - run.wide[0]));
  const k = L / ws.reduce((s, v) => s + v, 0);
  const St = STYLE[run.style], out = [];
  let s = 0, prevCol = -1;
  ws.forEach((w0, i) => {
    const w = w0 * k, fx = ax + ux * (s + w / 2), fz = az + uz * (s + w / 2);
    const cx = fx - run.out[0] * run.depth / 2, cz = fz - run.out[1] * run.depth / 2;
    const storeys = run.storeys[0] + Math.floor(r() * (run.storeys[1] - run.storeys[0] + 1));
    let ci = Math.floor(r() * St.cols.length); if (ci === prevCol) ci = (ci + 1) % St.cols.length; prevCol = ci;
    const roof = run.style === 'canal' ? (r() < 0.7 ? 'gableFront' : 'gable') : run.style === 'house' && !run.roof ? (r() < 0.5 ? 'gableFront' : 'gable') : (run.roof || St.roof);
    out.push({
      id: `${run.id}.${i}`, run: run.id, style: run.style, cx, cz, ux, uz, hw: w / 2, hd: run.depth / 2,
      out: run.out, storeys, eaves: eavesOf(run.style, storeys), roof, pitch: run.pitch || St.pitch,
      wall: St.walls[Math.floor(r() * St.walls.length)], col: St.cols[ci], roofCol: St.roofs[Math.floor(r() * St.roofs.length)],
      pave: run.pave, front: [fx, fz],
    });
    // bare stone and brick have their own colours: lime wash tints (green, blue, plum) are for render only
    const q = out[out.length - 1]; if (q.wall === 'plaster') q.col = LIMED[q.col] ?? q.col;
    const own = q.wall === 'stone' ? STYLE.stone.cols : q.wall === 'brick' ? BRICKS : null;
    if (own && !(q.wall === 'stone' && run.style !== 'house')) q.col = own[ci % own.length];
    s += w;
  });
  return out;
}

// Landmark footprints as plot-like records (axis aligned)
export function landmarkPlots() {
  return LANDMARKS.flatMap(l => l.church ? churchParts().map(q => ({ ...q, name: l.name, style: 'stone', storeys: Math.round(q.eaves / 3), pitch: q.pitch || 60,
    wall: 'sandstone', col: CHURCH.col, roofCol: '#7a5a46', landmark: true, church: true, lm: { ...l, spire: q.spire }, under: 0, pave: 0 })) : [l]).map(l => {
    if (l.church) return l;
    const st = STYLE[l.style], eaves = l.eaves ?? eavesOf(l.style, l.storeys);
    return { ...boxObb(l.box), id: l.id, name: l.name, style: l.style, storeys: l.storeys || Math.max(1, Math.round((eaves - PLINTH - st.gf) / st.up) + 1), eaves, roof: l.roof, pitch: l.pitch || st.pitch,
      wall: st.walls[0], col: l.col, roofCol: l.roofCol ?? st.roofs[0], landmark: true, lm: l, under: l.under || 0, pave: 0 };
  });
}

// Every building footprint: runs expanded, landmarks, then plots that overlap anything already placed,
// a street, an open space or the canal are dropped (reported by the checker).
let _plots = null;
export function plots() {
  if (_plots) return _plots;
  const keep = landmarkPlots(), dropped = [];
  for (const run of allRuns()) for (const p of plotsOfRun(run)) {
    const why = plotConflict(p, keep);
    if (why) dropped.push({ id: p.id, why }); else keep.push(p);
  }
  _plots = keep; _plots.dropped = dropped;
  return _plots;
}
export function plotConflict(p, others) {
  for (const q of others) if (obbOverlap(p, q)) return `overlaps ${q.id}`;
  // sample the footprint inset 0.1 m against streets, spaces and the canal corridor
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
    const a = (i / 6 * 2 - 1) * (p.hw - 0.1), b = (j / 6 * 2 - 1) * (p.hd - 0.1);
    const x = p.cx + p.ux * a - p.uz * b, z = p.cz + p.uz * a + p.ux * b;
    if (Math.abs(z) < CANAL.front - 0.05 && x > -112 && x < 112) return 'in the canal corridor';
    for (const w of WAYS) if (inWay(w, x, z, -0.05)) return `in ${w.id}`;
    for (const s of SPACES) if (s.kind !== 'park' && inRect(s.rect, x, z, -0.05)) return `in ${s.id}`;
    if (inRect(SPACES.find(s => s.kind === 'park').rect, x, z, -0.05) && terrainY(x, z) > 0.3) return 'on the Belvedere bank';
  }
  return null;
}

// doors given by plot id take that plot's front centre and facing
export function doors() {
  const ps = plots();
  return DOORS.map(d => {
    if (!d.plot) return d;
    const p = ps.find(q => q.id === d.plot); if (!p) throw new Error('door plot missing ' + d.plot);
    return { ...d, p: p.front, n: p.out };
  });
}

// height of a building's roof surface above a point inside its footprint (for sight lines)
export function roofY(p, x, z) {
  const dx = x - p.cx, dz = z - p.cz, du = Math.abs(dx * p.ux + dz * p.uz), dn = Math.abs(-dx * p.uz + dz * p.ux);
  const tan = Math.tan((p.pitch || 40) * Math.PI / 180);
  if (p.roofFn) return p.roofFn(x, z);
  if (p.roof === 'flat') return p.eaves + 1;
  if (p.roof === 'spire') { const r = Math.max(du, dn), R = Math.min(p.hw, p.hd); return p.eaves + (p.lm?.spire || 10) * Math.max(0, 1 - r / R); }
  if (p.roof === 'gableFront') return p.eaves + Math.max(0, p.hw - du) * tan;
  if (p.roof === 'hip') return p.eaves + Math.max(0, Math.min(p.hw - du, p.hd - dn)) * tan;
  return p.eaves + Math.max(0, p.hd - dn) * tan;      // gable, ridge along the front
}

// ---------------------------------------------------------------- the valley round the town (backdrop, step 1.5)
// From the region map (docs/refs/regionmap-v3.png): the town on the valley floor, the canal running east-west;
// north: south-facing vineyards up to ~220 m above the town, the Chateau du Haut-Val on the first hill ~650 m
// out, then a forested ridge with open summits (chaumes) ~520 m up; south: fields, then forest rising to a
// ridge ~380 m up; west: the Lac du Val; east: the valley narrows. Heights in metres above the town.
// Baked low-poly terrain 300-2500 m out; its colour fades into the fog colour with distance like real ridges.
export const VALLEY = { r0: 300, r1: 2500, fog: '#a9b5be', lake: { x: -1350, z: 0, rx: 420, rz: 260 }, chateau: { x: 60, z: -650 }, village: { x: -560, z: -400, y: 49 } };
const vnoise = (x, z) => Math.sin(x * 0.0041 + Math.sin(z * 0.0023) * 2) * Math.cos(z * 0.0037 - x * 0.0011) + 0.5 * Math.sin(x * 0.011 + z * 0.0093) * Math.sin(z * 0.013 - x * 0.004);
export function valleyY(x, z) {
  const east = Math.max(0, Math.min(1, (x - 900) / 1400));                    // the valley narrows to the east
  const floor = 280 - 120 * east;                                             // half width of the flat valley floor
  const L = VALLEY.lake, dl = Math.hypot((x - L.x) / L.rx, (z - L.z) / L.rz);
  if (dl < 1) return -1.5;                                                    // the lake
  let y, calm = 1, bench = 1;
  if (z < 0) {                                                                // north: vineyards, then the forest ridge
    const d = Math.max(0, -z - floor), vine = 220 * (1 - Math.exp(-d / 520)), ridge = 330 * Math.max(0, Math.min(1, (d - 700) / 1100)) ** 1.4;
    y = vine + ridge;
    const c = VALLEY.chateau, dc = Math.hypot(x - c.x, z - c.z);              // the chateau's knoll: a level summit (the castle), steep wooded sides
    if (dc < 292) y += 62 * (dc < 42 ? 1 : Math.cos((dc - 42) / 250 * Math.PI / 2) ** 2);
    if (dc < 150) { const dcz = Math.max(0, -c.z - floor), yc = 220 * (1 - Math.exp(-dcz / 520)) + 62, t = Math.max(0, (dc - 48) / 102); y = yc + (y - yc) * (0.45 * t + 0.55 * t * t * (3 - 2 * t)); }   // the summit level, its brow eased (a lane climbs it)
    { const v = VALLEY.village, e = Math.max(0, Math.hypot(Math.max(Math.abs(x - v.x) - 78, 0) * 0.8, Math.max(Math.abs(z - v.z) - 15, 0))), k = 1 - sstep(e / 52); if (k > 0) y += (v.y - (z - v.z) * 0.1 - y) * k; bench = 1 - k; }   // the bench Haut-Val stands on
    calm = Math.min(1, Math.max(0, (dc - 45) / 60));
  } else {                                                                    // south: fields, forest, a long ridge
    const d = Math.max(0, z - floor - 250);
    y = 380 * (1 - Math.exp(-d / 900)) ** 1.3;
  }
  y += (8 + y * 0.12) * vnoise(x, z) * calm * bench;
  const rim = Math.max(0, Math.min(1, (dl - 1) / 0.6)), cf = Math.abs(x) < 1500 ? sstep((Math.abs(z) - 15) / 130) : 1;   // the lake shore; level beside the canal
  return Math.max(0.3, y * rim + 0.3 * (1 - rim)) * cf;
}


// the names as they are written: capitals and accents (the ids stay plain; goods.mjs norm() reads either, so old bags still open)
const ACCENTS = [[/\bCafe\b/, 'Café'], [/Petrin/, 'Pétrin'], [/\bEglise\b/, 'Église'], [/\bEcluse/, 'Écluse'], [/\bEcole\b/, 'École'], [/\bMusee\b/, 'Musée'], [/de the\b/, 'de thé'], [/Bibliotheque/, 'Bibliothèque'], [/\bEpicerie/, 'Épicerie'],
  [/Antiquites/, 'Antiquités'], [/Creperie/, 'Crêperie'], [/Patisserie/, 'Pâtisserie'], [/Cinema/, 'Cinéma'], [/Cave a vins/, 'Cave à vins'], [/\bMarche\b/, 'Marché'], [/\bMontee\b/, 'Montée']];
export const accent = n => ACCENTS.reduce((t, [a, b]) => t.replace(a, b), n);
for (const o of [...DOORS, ...INTERIORS, ...SPACES, ...WAYS, ...Object.values(SHOPS)]) for (const k of ['name', 'title']) if (typeof o[k] === 'string') o[k] = accent(o[k]);
