// Determinism test (docs/SEEDS.md): a stage code must rebuild the identical stage on every client.
// Same stage code -> identical hashes of the road samples and of several chunks' terrain + vegetation
// arrays (built twice, once in reverse order, so generation order cannot leak in). A different seed ->
// different road and chunks. Each seed modifier changes only what docs/SEEDS.md says it does.
// Pure Node, no browser. Usage (from rally/): node tools/tests/determinism.mjs [--code <stage code>] [--quick]
import { makeWorld, parseWorldCode, worldCode, GEN_VERSION, BIOMES, surfaceOf } from '../../src/gen/world.js';
import { buildRoad, DS } from '../../src/gen/road.js';
import { genChunk, CHUNK } from '../../src/gen/chunk.js';

const args = process.argv.slice(2), arg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const QUICK = args.includes('--quick');
const BASE = arg('--code') || `1977:forest:clear:6:biome:0:1:0.3:0.5:0.5:1:1:${GEN_VERSION}`;
let fails = 0, passes = 0;
const check = (ok, msg) => { if (ok) passes++; else fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };

// ---- hashing: FNV-1a 32 over the raw bytes of typed arrays, structure-aware for objects
function fnv(h, bytes) { for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 16777619) >>> 0; } return h; }
const enc = new TextEncoder();
function hashAny(v, h = 2166136261) {
  if (v == null) return fnv(h, enc.encode(String(v)));
  if (ArrayBuffer.isView(v)) { h = fnv(h, enc.encode(v.constructor.name + v.length)); return fnv(h, new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); }
  if (Array.isArray(v)) { h = fnv(h, enc.encode('[' + v.length)); for (const x of v) h = hashAny(x, h); return h; }
  if (v instanceof Map) { const ks = [...v.keys()].sort(); h = fnv(h, enc.encode('M' + ks.length)); for (const k of ks) { h = hashAny(k, h); h = hashAny(v.get(k), h); } return h; }
  if (typeof v === 'object') { for (const k of Object.keys(v).sort()) { if (k === 'ms' || typeof v[k] === 'function') continue; h = fnv(h, enc.encode(k)); h = hashAny(v[k], h); } return h; }
  if (typeof v === 'number') { const f = new Float64Array([v]); return fnv(h, new Uint8Array(f.buffer)); }
  return fnv(h, enc.encode(typeof v + String(v)));
}
const hx = h => h.toString(16).padStart(8, '0');
// road parts hashed separately so a modifier test can say which one changed
const ROAD_PARTS = ['x', 'z', 'y', 'heading', 'curv', 'width', 'bank', 'surf'];
const roadHash = r => Object.fromEntries([...ROAD_PARTS.map(k => [k, hx(hashAny(r[k]))]), ['N', r.N]]);
const roadAll = r => hx(hashAny(ROAD_PARTS.map(k => r[k])));
// chunks: on the road near the start, the middle and 3/4 along, one off the road; LOD 0 and 2
function chunkKeys(road) {
  const at = f => { const n = Math.floor((road.N - 1) * f); return [Math.floor(road.x[n] / CHUNK), Math.floor(road.z[n] / CHUNK)]; };
  const ks = [[...at(0.02), 0], [...at(0.5), 0], [...at(0.75), 2]];
  const [mx, mz] = at(0.5); ks.push([mx + 6, mz - 5, 1]);             // away from the road (forest / open land)
  return QUICK ? ks.slice(0, 2) : ks;
}
function chunkHashes(w, road, keys) {
  const out = {};
  for (const [cx, cz, lod] of keys) {
    const c = genChunk(w, road, cx, cz, lod);
    // geo: the terrain without the baked canopy shade (aux channel 1, AO), which follows the tree density on purpose
    const t = c.terrain, auxNoAo = t?.aux ? t.aux.filter((_, i) => i % 3 !== 1) : null;
    out[`${cx},${cz},L${lod}`] = { terrain: hx(hashAny(c.terrain)), geo: hx(hashAny(t ? { pos: t.pos, nor: t.nor, mat: t.mat, idx: t.idx, aux: auxNoAo } : t)), road: hx(hashAny(c.road)), veg: hx(hashAny(c.veg)), vegCount: (c.veg || []).reduce((n, a) => n + (a ? a.length : 0), 0) };
  }
  return out;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const t0 = performance.now();
const w0 = parseWorldCode(BASE);
console.log(`stage code ${worldCode(w0)}`);
check(worldCode(w0) === BASE, 'stage code round-trips through parseWorldCode / worldCode');
check(worldCode(parseWorldCode(worldCode(w0))) === worldCode(w0), 'parsed code parses back to the same code');
// ---- 1. same code twice -> identical
const rA = buildRoad(w0), rB = buildRoad(parseWorldCode(BASE));
check(same(roadHash(rA), roadHash(rB)), `same code: identical road samples (${rA.N} samples, hash ${roadAll(rA)})`);
const keys = chunkKeys(rA);
const cA = chunkHashes(w0, rA, keys), cB = chunkHashes(parseWorldCode(BASE), rB, [...keys].reverse());
check(same(cA, Object.fromEntries(Object.keys(cA).map(k => [k, cB[k]]))), `same code: identical chunk terrain + road + vegetation arrays (${keys.length} chunks, built in reverse order the second time)`);
for (const [k, v] of Object.entries(cA)) console.log(`      chunk ${k}: terrain ${v.terrain} road ${v.road} veg ${v.veg} (${v.vegCount} floats)`);
check(Object.values(cA).some(v => v.vegCount > 0), 'the sampled chunks contain vegetation (the veg hash is not trivially empty)');
// ---- 2. different seed -> different
const wS = parseWorldCode(BASE.replace(/^[^:]*/, s => s + 'x')), rS = buildRoad(wS);
check(roadAll(rS) !== roadAll(rA), 'different seed: different road');
const cS = chunkHashes(wS, rS, chunkKeys(rS));
check(Object.values(cS).every(v => !Object.values(cA).some(u => u.terrain === v.terrain)), 'different seed: different chunk terrain');
// ---- 3. each modifier changes only what it should (docs/SEEDS.md)
const withMod = (k, v) => makeWorld({ seed: w0.seedText, biome: w0.biome, weather: w0.weather, stageKm: w0.stageKm, mods: { ...w0.mods, [k]: v } });
const plan = ['x', 'z', 'heading'];
const T = [
  // [label, world, road parts that must be unchanged, parts that must change, chunk terrain same?, chunk veg same?]
  ['weather rain (changes no geometry)', makeWorld({ ...w0, seed: w0.seedText, mods: w0.mods, weather: 'rain' }), ROAD_PARTS, [], true, true],
  // trees: 'geo' = terrain geometry, ground materials and every baked channel but the canopy shade (AO under the trees)
  ['trees 2 (vegetation + canopy shade only)', withMod('trees', 2), ROAD_PARTS, [], 'geo', false],
  ['trees 0 (vegetation + canopy shade only)', withMod('trees', 0), ROAD_PARTS, [], 'geo', false],
  ['width 1.3 (road width only)', withMod('width', 1.3), ['x', 'z', 'y', 'heading', 'curv', 'bank', 'surf'], ['width'], null, null],
  ['road asphalt (surface + width)', withMod('road', 'asphalt'), ['x', 'z', 'y', 'heading', 'curv', 'bank'], ['surf', 'width'], null, null],
  ['relief 2.5 (heights only)', withMod('relief', 2.5), [...plan, 'curv', 'width', 'surf'], ['y'], false, null],
  ['relief 0 (flat)', withMod('relief', 0), [...plan, 'curv', 'width', 'surf'], ['y'], false, null],
  ['trend -1 (downhill: heights only)', withMod('trend', -1), [...plan, 'curv', 'width', 'surf'], ['y'], false, null],
  ['jumps 1 (heights only)', withMod('jumps', 1), [...plan, 'curv', 'width', 'surf'], ['y'], null, null],
  ['sharpness 0.9 (corners: plan changes, surface pattern kept)', withMod('sharpness', 0.9), ['surf'], ['x', 'curv'], false, null],
  ['twist 0.1 (plan changes, surface pattern kept)', withMod('twist', 0.1), ['surf'], ['x', 'curv'], false, null],
  ['twist -1 (dead straight: plan changes, surface pattern kept)', withMod('twist', -1), ['surf'], ['x', 'curv'], false, null],
];
for (let [label, w, keep, change, terrSame, vegSame] of T) {
  // --code with a base that already has this value: nothing to compare
  if (worldCode(w) === worldCode(w0)) { console.log(`SKIP  ${label}: the base stage code already has this value`); continue; }
  if (/^sharpness/.test(label) && w0.mods.twist <= -1) { console.log(`SKIP  ${label}: the base stage is dead straight (twist -1), corner sharpness has nothing to act on`); continue; }
  if (/^road /.test(label) && surfaceOf(w) === surfaceOf(w0)) { console.log(`SKIP  ${label}: the base stage already drives on ${surfaceOf(w0)}`); continue; }
  // a biome with no trees, or the desert (src/gen/chunk.js uses a fixed sparse density there): the multiplier changes nothing
  if (/^trees/.test(label) && (!(BIOMES[w0.biome].treeDensity > 0) || BIOMES[w0.biome].dryness > 0.8)) { vegSame = null; console.log(`      (${w0.biome}: tree density is fixed, the vegetation check is skipped)`); }
  const r = buildRoad(w), h0 = roadHash(rA), h1 = roadHash(r);
  const kept = keep.filter(k => h0[k] !== h1[k]), notChanged = change.filter(k => h0[k] === h1[k]);
  check(kept.length === 0 && notChanged.length === 0, `${label}: road ${keep.length ? 'keeps ' + keep.join('/') : ''}${change.length ? '; changes ' + change.join('/') : ''}${kept.length ? '  (WRONGLY changed: ' + kept.join(',') + ')' : ''}${notChanged.length ? '  (did NOT change: ' + notChanged.join(',') + ')' : ''}`);
  if (terrSame === null && vegSame === null) continue;
  const c = chunkHashes(w, r, keys), ks = Object.keys(cA);
  if (terrSame === 'geo') { const s = ks.filter(k => cA[k].geo === c[k].geo).length; check(s === ks.length, `${label}: chunk terrain geometry, materials and baked channels other than canopy shade identical (${s}/${ks.length} equal)`); }
  else if (terrSame !== null) { const s = ks.filter(k => cA[k].terrain === c[k].terrain).length; check(terrSame ? s === ks.length : s < ks.length, `${label}: chunk terrain ${terrSame ? 'identical' : 'differs'} (${s}/${ks.length} equal)`); }
  if (vegSame !== null) { const s = ks.filter(k => cA[k].veg === c[k].veg).length; check(vegSame ? s === ks.length : s < ks.length, `${label}: chunk vegetation ${vegSame ? 'identical' : 'differs'} (${s}/${ks.length} equal)`); }
}
// ---- 4. stage length: a longer stage keeps the same route for the shared part
{
  const r2 = buildRoad(makeWorld({ ...w0, seed: w0.seedText, mods: w0.mods, stageKm: w0.stageKm + 4 })), n = Math.floor(rA.N * 0.8);
  let d = 0; for (let i = 0; i < n; i++) d = Math.max(d, Math.hypot(rA.x[i] - r2.x[i], rA.z[i] - r2.z[i]));
  check(d < 1e-6, `km +4: the first 80 % of the route is unchanged (max xz difference ${d.toExponential(1)} m)`);
}
// ---- 4b. straight stages (Corners slider at its straight end, twist < 0)
{
  const code = worldCode(withMod('twist', -1)), wa = parseWorldCode(code), ra = buildRoad(wa), rb = buildRoad(parseWorldCode(code));
  check(same(roadHash(ra), roadHash(rb)), `straight stage (twist -1): identical road samples from the same code (hash ${roadAll(ra)})`);
  const ks = chunkKeys(ra), ca2 = chunkHashes(wa, ra, ks), cb2 = chunkHashes(parseWorldCode(code), rb, [...ks].reverse());
  check(same(ca2, Object.fromEntries(Object.keys(ca2).map(k => [k, cb2[k]]))), `straight stage: identical chunk terrain + road + vegetation (${ks.length} chunks, reverse order)`);
  let mk = 0, dh = 0; for (let n = 0; n < ra.N; n++) { mk = Math.max(mk, Math.abs(ra.curv[n])); dh = Math.max(dh, Math.abs(ra.heading[n] - ra.heading[0])); }
  const reach = Math.hypot(ra.x[ra.N - 1] - ra.x[0], ra.z[ra.N - 1] - ra.z[0]);
  check(mk === 0 && dh === 0 && Math.abs(reach - ra.L) < 0.01 * ra.L, `straight stage: no curvature, constant heading, finish ${(reach / 1000).toFixed(2)} km from the start in a line (${(ra.L / 1000).toFixed(2)} km road)`);
  const maxK = r => r.curv.reduce((a, k) => Math.max(a, Math.abs(k)), 0), turned = r => r.curv.reduce((a, k) => a + Math.abs(k) * DS, 0);
  const tw = [-0.75, -0.5, -0.25, 0].map(t => turned(buildRoad(withMod('twist', t))));
  check(tw.slice(0, 3).every(v => v > 0 && v < tw[3]) && tw[0] === Math.min(...tw), `Corners slider: the straight range turns less than the old minimum (total turning at twist -0.75 / -0.5 / -0.25 / 0: ${tw.map(v => Math.round(v * 57.3) + '°').join(' / ')})`);
  check(maxK(buildRoad(withMod('twist', -0.75))) < 1 / 200, 'twist -0.75: only fast kinks (no bend tighter than 200 m radius)');
}
// ---- 5. no Math.random in generation
{
  const R = Math.random; let used = 0; Math.random = () => { used++; return R(); };
  try { const r = buildRoad(w0); genChunk(w0, r, keys[0][0], keys[0][1], 0); } finally { Math.random = R; }
  check(used === 0, `generation never calls Math.random (${used} calls)`);
}
console.log(`\n${passes} passed, ${fails} failed  (${((performance.now() - t0) / 1000).toFixed(1)} s, DS ${DS} m)`);
process.exit(fails ? 1 : 0);
