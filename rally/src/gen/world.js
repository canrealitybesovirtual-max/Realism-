// World configuration. A stage is fully reproducible from this object; save / sync this,
// never generated geometry.
import { seedOf } from './rng.js';
export const GEN_VERSION = 'rally-gen-1';

export const BIOMES = {
  forest:   { name: 'Dense forest',     relief: 55, ridge: 0.35, treeDensity: 1.0, surface: 'gravel',  ground: ['forest_ground_04', 'leafy_grass', 'mossy_rock', 'rock_face'], ibl: 'misty_pines', fog: [0.62, 0.68, 0.70], snow: 0, dryness: 0.2 },
  snow:     { name: 'Snow forest',      relief: 60, ridge: 0.4,  treeDensity: 0.85, surface: 'snow',   ground: ['snow_02', 'snow_02', 'rock_face', 'rock_face'],                ibl: 'snowy_forest', fog: [0.80, 0.84, 0.88], snow: 1, dryness: 0 },
  mountain: { name: 'Mountain roads',   relief: 150, ridge: 0.75, treeDensity: 0.45, surface: 'gravel', ground: ['leafy_grass', 'forest_ground_04', 'rock_face', 'rock_face'],   ibl: 'kloofendal_overcast', fog: [0.66, 0.71, 0.76], snow: 0, dryness: 0.3 },
  desert:   { name: 'Desert',           relief: 45, ridge: 0.55, treeDensity: 0.03, surface: 'sand',   ground: ['red_sand', 'red_sand', 'rock_face', 'rock_face'],              ibl: 'drakensberg_solitary_mountain', fog: [0.86, 0.78, 0.68], snow: 0, dryness: 1 },
  mud:      { name: 'Muddy countryside', relief: 30, ridge: 0.15, treeDensity: 0.35, surface: 'mud',   ground: ['leafy_grass', 'brown_mud_02', 'mossy_rock', 'rock_face'],      ibl: 'kloofendal_overcast', fog: [0.64, 0.66, 0.64], snow: 0, dryness: 0 },
  tarmac:   { name: 'Wet asphalt',      relief: 70, ridge: 0.45, treeDensity: 0.6, surface: 'asphalt', ground: ['leafy_grass', 'forest_ground_04', 'mossy_rock', 'rock_face'],  ibl: 'kloofendal_overcast', fog: [0.6, 0.63, 0.66], snow: 0, dryness: 0.1 },
};
export const WEATHER = {
  clear:  { wet: 0, rain: 0, snowfall: 0, fog: 0.0004 },
  overcast:{ wet: 0.1, rain: 0, snowfall: 0, fog: 0.0008 },
  rain:   { wet: 1, rain: 1, snowfall: 0, fog: 0.0016 },
  fog:    { wet: 0.3, rain: 0, snowfall: 0, fog: 0.005 },
  snow:   { wet: 0.2, rain: 0, snowfall: 1, fog: 0.002 },
};

export function makeWorld(o = {}) {
  const biome = BIOMES[o.biome] ? o.biome : 'forest';
  const weather = WEATHER[o.weather] ? o.weather : (biome === 'snow' ? 'snow' : 'clear');
  return { version: GEN_VERSION, seed: seedOf(o.seed ?? 1977), seedText: String(o.seed ?? 1977), biome, weather, stageKm: Math.max(2, Math.min(30, +o.stageKm || 12)) };
}
// Short text for sharing a stage: "1977:forest:clear:12"
export const worldCode = w => `${w.seedText}:${w.biome}:${w.weather}:${w.stageKm}:${w.version}`;
export function parseWorldCode(s) { const [seed, biome, weather, km] = String(s).split(':'); return makeWorld({ seed, biome, weather, stageKm: km }); }
