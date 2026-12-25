// Road conditions: what the weather does to the grip of each surface, over the stage and across the road.
// Deterministic: a pure function of the world (seed, biome, weather), the stage time and the position
// on the road, so the same seed and weather always drive the same.
//
//   rain     a water film that soaks in over the stage (it has been raining for a while when the stage
//            starts; the seed decides how long), puddles at fixed spots off the racing line (edges, dips)
//            that get deeper as it soaks and start to aquaplane above about 60 km/h
//   snow     falling snow settles on gravel / tarmac / mud as a slippery loose layer that builds over the
//            stage; the cars before you have swept the racing line (two wheel tracks), so the line keeps
//            the base surface under a thin compacted film and is grippier than off line
//   fog      dampness: a thin film on tarmac (a few %), next to nothing on loose surfaces
//   cold     tarmac rubber grip falls below about 12 C (hard, cold rubber; frost-dull road)
// Peak friction, standard tyre for the surface (vehicle.js TYRE): dry tarmac 1.17, damp about 1.1, wet
// (soaked) 0.80, a puddle at speed 0.45-0.6; snow-covered tarmac 0.37 (studs about 0.45), swept line
// 0.85-0.95; dry gravel 0.73, wet 0.66 (and looser: a softer slip curve); snow on gravel 0.37.
import { WEATHER, BIOMES } from '../gen/world.js';
import { hash } from '../gen/rng.js';

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const U32 = 1 / 4294967296;
// ambient temperature range (C) by weather, shifted by the biome
const TEMP = { clear: [12, 24], overcast: [7, 15], rain: [5, 13], fog: [1, 8], snow: [-9, -1] };
const BIOME_DT = { forest: 0, mountain: -4, snow: -8, desert: 12, mud: 0, tarmac: 2, interstate: 2 };
export const SNOW_MU = 0.37;   // a loose layer of fresh snow over a hard base, standard tyre (real 0.3-0.4)

// Stage conditions from the world: constants for the whole stage.
export function conditions(world) {
  const W = WEATHER[world.weather] || WEATHER.clear, seed = world.seed | 0, r = k => hash(seed, 8, 7001, k) * U32;
  const tr = TEMP[world.weather] || TEMP.clear, b = BIOMES[world.biome] || {};
  let temp = tr[0] + (tr[1] - tr[0]) * r(1) + (BIOME_DT[world.biome] || 0);
  if (W.snowfall) temp = Math.min(temp, 0); else if (W.rain) temp = Math.max(temp, 2);
  else if (b.snow) temp = -10 + 9 * r(1);   // a snow road that has not melted (it was up to +16 C on a clear day)
  return {
    weather: world.weather, seed, temp,
    rain: W.rain || 0, snowfall: W.snowfall || 0,
    damp: W.rain ? 0 : world.weather === 'fog' ? 0.14 + 0.06 * r(2) : world.weather === 'overcast' ? 0.05 * r(2) : 0,
    // rain: soaked share at the start (how long it has rained) and the soak time constant (s)
    wet0: W.rain ? 0.45 + 0.4 * r(3) : 0, tauWet: 150 + 150 * r(4),
    // snow: cover at the start and how fast it builds (s); none on a snow road (it is snow already)
    cover0: W.snowfall ? 0.25 + 0.35 * r(5) : 0, tauSnow: 240 + 240 * r(6),
    snowRoad: !!b.snow,
    puddles: W.rain ? 0.1 + 0.08 * r(7) : 0,   // share of road patches with standing water
  };
}
// Conditions at stage time t (s) -> out { water, snow } (0..1): the water film and the snow cover off line.
export function stateAt(c, t, out = { water: 0, snow: 0 }) {
  out.water = c.rain ? c.wet0 + (1 - c.wet0) * (1 - Math.exp(-t / c.tauWet)) : c.damp;
  out.snow = c.snowfall ? c.cover0 + (1 - c.cover0) * (1 - Math.exp(-t / c.tauSnow)) : 0;
  return out;
}
// Racing line offset per road sample (m, + = road's left): toward the inside of corners, up to 40 % of the
// half width, from the curvature smoothed over about 40 m (drivers straighten the road).
export function racingLine(road) {
  const N = road.N, out = new Float32Array(N), K = 10;
  for (let n = 0; n < N; n++) {
    let k = 0, m = 0; for (let j = Math.max(0, n - K); j <= Math.min(N - 1, n + K); j++) { k += road.curv[j]; m++; }
    const hw = road.width[n] * 0.5; out[n] = clamp(k / m * 12 * hw, -0.4 * hw, 0.4 * hw);
  }
  return out;
}
// Grip factor of a surface under the current conditions, relative to the dry surface (standard tyre),
// and the snow layer share for the compound blend. line: 0 on the swept racing line .. 1 off line; puddle:
// standing-water depth 0..1 here; v: speed (m/s, aquaplaning). Writes out.k, out.layer; allocation-free.
export function surfaceGrip(c, st, surf, line, puddle, v, out) {
  const w = st.water; let k = 1;
  if (surf === 'asphalt') {
    k = 1 - 0.32 * w;                                                            // soaked: 0.68 (wet tarmac 0.75-0.8 vs 1.1-1.2 dry)
    if (puddle > 0) k *= 1 - puddle * (0.12 + 0.38 * sstep(14, 30, v));          // standing water, aquaplaning from ~50 km/h
    k *= c.temp < 12 ? Math.max(0.86, 1 - 0.009 * (12 - c.temp)) : 1;          // cold rubber, -10 % at about 0 C
  } else if (surf === 'gravel' || surf === 'sand') {
    k = surf === 'sand' ? 1 + 0.04 * w : 1 - 0.1 * w;                            // wet gravel a little lower (looser); damp sand packs
    if (puddle > 0) k *= 1 - puddle * (0.1 + 0.2 * sstep(14, 30, v));
  } else if (surf === 'mud') { k = 1 - 0.14 * w; if (puddle > 0) k *= 1 - puddle * 0.2; }
  else if (surf === 'grass') k = 1 - 0.3 * w;
  else if (surf === 'snow') k = 1 - 0.18 * w;                                    // rain on snow: slush
  else if (surf === 'ice') k = 1 - 0.4 * w;                                      // wet ice: about 0.1
  // falling snow: a layer on the hard surfaces, swept to a thin film on the racing line
  let layer = 0;
  if (st.snow > 0 && surf !== 'ice') {
    if (surf === 'snow') k *= 1 - 0.07 * st.snow * line;                         // fresh powder over the packed base
    else layer = st.snow * (0.22 + 0.78 * line);
  }
  out.k = k; out.layer = layer;
  return out;
}
// Standing water at a road position: fixed patches (seeded) about 8 m long, toward the road edges and in
// dips, filling as the road soaks. i: road sample, side: 0 right / 1 left of the line, edge: 0 on the line ..
// 1 at the edge, dip: road concavity (> 0 = a dip).
export function puddleAt(c, st, i, side, edge, dip) {
  if (!c.puddles || st.water < 0.3) return 0;
  const h = hash(c.seed, 8, i >> 2, side) * U32, p = c.puddles * (1 + clamp(dip * 400, 0, 2));
  if (h > p) return 0;
  return clamp((st.water - 0.3) / 0.6, 0, 1) * (0.4 + 0.6 * h / p) * sstep(0.35, 0.8, edge);
}
// Mean grip factor per surface for menus, the HUD and the speed profile (driving the line, no puddles).
export function meanGrip(c, st, surf) {
  const o = surfaceGrip(c, st, surf, 0.25, 0, 0, _o);
  return o.k * (1 - o.layer) + o.layer * SNOW_MU / (BASE_MU[surf] || 1);
}
const _o = { k: 1, layer: 0 };
// meanGrip for every surface -> out (the speed profile's grip table: src/car/autopilot.js speedProfile).
export const SURFS = ['asphalt', 'gravel', 'mud', 'snow', 'ice', 'sand', 'grass'];
export function gripFactors(c, st, out = {}) { for (let i = 0; i < SURFS.length; i++) out[SURFS[i]] = Math.round(meanGrip(c, st, SURFS[i]) * 100) / 100; return out; }
// dry standard-tyre peak friction per surface (= vehicle.js TYRE[s].mu; kept here to avoid an import cycle)
export const BASE_MU = { asphalt: 1.17, gravel: 0.73, mud: 0.49, snow: 0.405, ice: 0.24, sand: 0.55, grass: 0.52 };
// Short words for the HUD / garage.
export function describe(c, st) {
  const t = Math.round(c.temp) + ' C';
  if (c.rain) return `${st.water > 0.85 ? 'Soaked' : 'Wet'}, standing water · ${t}`;
  if (c.snowfall) return `Snow settling ${Math.round(st.snow * 100)} %, line swept · ${t}`;
  if (c.damp > 0.1) return `Damp · ${t}`;
  return (c.temp < 6 ? 'Cold, dry' : 'Dry') + ' · ' + t;
}
