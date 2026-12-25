// World configuration. A stage is fully reproducible from this object; save / sync this,
// never generated geometry.
import { seedOf, hash } from './rng.js';
export const GEN_VERSION = 'rally-gen-6';   // 6: trees modifier > 1 shrinks the tree cell (density scales; trees <= 1 as gen-5)
//   // 5: LOLIPOP spruce / birch models, birch patches
//   // 4: forest structure round 2 (stands, clearings, age mix, edge regrowth, floor decals, tree shade)
// Approved stages (docs/SEEDS.md): stage codes the owner has driven and signed off, listed in the
// menu (click one to load it into the controls). A string, or { code, name } to give it a name.
export const APPROVED = [
  { code: '1977:forest:clear:12:biome:0:1:0.3:0.5:0.5:1:1:rally-gen-6', name: 'Default forest stage' },
];

export const BIOMES = {
  forest:   { name: 'Dense forest',     relief: 55, ridge: 0.35, treeDensity: 1.0, surface: 'gravel',  ground: ['forrest_ground_01', 'sparse_grass', 'mossy_rock', 'rock_boulder_dry'], ibl: 'misty_pines', fog: [0.62, 0.68, 0.70], snow: 0, dryness: 0.2 },
  snow:     { name: 'Snow forest',      relief: 60, ridge: 0.4,  treeDensity: 0.85, surface: 'snow',   ground: ['snow_02', 'snow_02', 'rock_boulder_dry', 'rock_boulder_dry'],                ibl: 'snowy_forest', fog: [0.80, 0.84, 0.88], snow: 1, dryness: 0 },
  mountain: { name: 'Mountain roads',   relief: 150, ridge: 0.75, treeDensity: 0.45, surface: 'gravel', ground: ['sparse_grass', 'forrest_ground_01', 'rock_boulder_dry', 'rock_boulder_dry'], ibl: 'kloofendal_overcast', fog: [0.66, 0.71, 0.76], snow: 0, dryness: 0.3 },
  desert:   { name: 'Desert',           relief: 45, ridge: 0.55, treeDensity: 0.03, surface: 'sand',   ground: ['red_sand', 'red_sand', 'rock_face', 'rock_face'],              ibl: 'drakensberg_solitary_mountain', fog: [0.86, 0.78, 0.68], snow: 0, dryness: 1 },
  mud:      { name: 'Muddy countryside', relief: 30, ridge: 0.15, treeDensity: 0.35, surface: 'mud',   ground: ['leafy_grass', 'brown_mud_02', 'mossy_rock', 'rock_boulder_dry'],      ibl: 'kloofendal_overcast', fog: [0.64, 0.66, 0.64], snow: 0, dryness: 0 },
  tarmac:   { name: 'Tarmac roads',     relief: 70, ridge: 0.45, treeDensity: 0.6, surface: 'asphalt', ground: ['forrest_ground_01', 'sparse_grass', 'mossy_rock', 'rock_boulder_dry'],  ibl: 'kloofendal_overcast', fog: [0.6, 0.63, 0.66], snow: 0, dryness: 0.1 },
  interstate: { name: 'Interstate',    relief: 42, ridge: 0.3, treeDensity: 0.9, surface: 'asphalt', ground: ['forrest_ground_01', 'sparse_grass', 'mossy_rock', 'rock_boulder_dry'],  ibl: 'kloofendal_overcast', fog: [0.6, 0.64, 0.68], snow: 0, dryness: 0.1 },   // src/gen/highway.js
};
export const WEATHER = {
  clear:  { wet: 0, rain: 0, snowfall: 0, fog: 0.0004 },
  overcast:{ wet: 0.1, rain: 0, snowfall: 0, fog: 0.0008 },
  rain:   { wet: 1, rain: 1, snowfall: 0, fog: 0.0016 },
  fog:    { wet: 0.3, rain: 0, snowfall: 0, fog: 0.005 },
  snow:   { wet: 0.2, rain: 0, snowfall: 1, fog: 0.002 },
};

// Seed modifiers (docs/SEEDS.md). Same seed + same modifiers = same stage. Each modifier only
// rescales what the seed decided, so a seed keeps its character as you turn the knobs.
export const MODS = {
  road:      { def: 'biome', opts: ['biome', 'gravel', 'asphalt', 'mud', 'snow', 'sand', 'mixed'] },   // surface override
  trend:     { def: 0, min: -1, max: 1 },     // -1 downhill all the way .. +1 uphill (about 6 % average)
  relief:    { def: 1, min: 0, max: 3 },      // land height: 0 completely flat .. 3 alpine
  jumps:     { def: 0.3, min: 0, max: 1 },    // crests and yumps: 0 smooth .. 1 big jumps
  sharpness: { def: 0.5, min: 0, max: 1 },    // corner tightness, hairpins
  twist:     { def: 0.5, min: -1, max: 1 },   // corners: -1 dead straight, -0.5 long straights + fast kinks, 0 long straights .. 1 corner after corner
  trees:     { def: 1, min: 0, max: 2 },      // forest density multiplier
  width:     { def: 1, min: 0.7, max: 1.4 },  // road width multiplier
};
const clampMod = (k, v) => { const m = MODS[k]; if (m.opts) return m.opts.includes(v) ? v : m.def; v = +v; return Number.isFinite(v) ? Math.max(m.min, Math.min(m.max, v)) : m.def; };
export function makeWorld(o = {}) {
  const biome = BIOMES[o.biome] ? o.biome : 'forest';
  const weather = WEATHER[o.weather] ? o.weather : (biome === 'snow' ? 'snow' : 'clear');
  const mods = {}; for (const k of Object.keys(MODS)) mods[k] = clampMod(k, o.mods?.[k] ?? o[k] ?? MODS[k].def);
  const seed = seedOf(o.seed ?? 1977);
  // stage direction is decided by the seed, so the land can tilt along it (trend)
  const goal = (hash(seed, 999) / 4294967296) * Math.PI * 2;
  return { version: GEN_VERSION, seed, seedText: String(o.seed ?? 1977), biome, weather, stageKm: Math.max(2, Math.min(30, +o.stageKm || 12)), mods, goal };
}
// Shareable stage code: seed:biome:weather:km:road:trend:relief:jumps:sharp:twist:trees:width:version
export const worldCode = w => [w.seedText, w.biome, w.weather, w.stageKm, ...Object.keys(MODS).map(k => w.mods[k]), w.version].join(':');
export function parseWorldCode(s) {
  const a = String(s).split(':'), mods = {}; Object.keys(MODS).forEach((k, i) => { if (a[4 + i] !== undefined) mods[k] = a[4 + i]; });
  return makeWorld({ seed: a[0], biome: a[1], weather: a[2], stageKm: a[3], mods });
}
export const surfaceOf = w => w.mods.road === 'biome' ? BIOMES[w.biome].surface : w.mods.road;
