// Determinism test (docs/SEEDS.md): a stage code must rebuild the identical stage on every client.
// Same stage code -> identical hashes of the road samples and of several chunks' terrain + vegetation
// arrays (built twice, once in reverse order, so generation order cannot leak in). A different seed ->
// different road and chunks. Each seed modifier changes only what docs/SEEDS.md says it does.
// Pure Node, no browser. Usage (from rally/): node tools/tests/determinism.mjs [--code <stage code>] [--quick]
import { makeWorld, parseWorldCode, worldCode, GEN_VERSION } from '../../src/gen/world.js';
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
    out[`${cx},${cz},L${lod}`] = { terrain: hx(hashAny(c.terrain)), road: hx(hashAny(c.road)), veg: hx(hashAny(c.veg)), vegCount: (c.veg || []).reduce((n, a) => n + (a ? a.length : 0), 0) };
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
  ['trees 2 (vegetation only)', withMod('trees', 2), ROAD_PARTS, [], true, false],
  ['trees 0 (vegetation only)', withMod('trees', 0), ROAD_PARTS, [], true, false],
  ['width 1.3 (road width only)', withMod('width', 1.3), ['x', 'z', 'y', 'heading', 'curv', 'bank', 'surf'], ['width'], null, null],
  ['road asphalt (surface + width)', withMod('road', 'asphalt'), ['x', 'z', 'y', 'heading', 'curv', 'bank'], ['surf', 'width'], null, null],
  ['relief 2.5 (heights only)', withMod('relief', 2.5), [...plan, 'curv', 'width', 'surf'], ['y'], false, null],
  ['relief 0 (flat)', withMod('relief', 0), [...plan, 'curv', 'width', 'surf'], ['y'], false, null],
  ['trend -1 (downhill: heights only)', withMod('trend', -1), [...plan, 'curv', 'width', 'surf'], ['y'], false, null],
  ['jumps 1 (heights only)', withMod('jumps', 1), [...plan, 'curv', 'width', 'surf'], ['y'], null, null],
  ['sharpness 0.9 (corners: plan changes, surface pattern kept)', withMod('sharpness', 0.9), ['surf'], ['x', 'curv'], false, null],
  ['twist 0.1 (plan changes, surface pattern kept)', withMod('twist', 0.1), ['surf'], ['x', 'curv'], false, null],
];
for (const [label, w, keep, change, terrSame, vegSame] of T) {
  const r = buildRoad(w), h0 = roadHash(rA), h1 = roadHash(r);
  const kept = keep.filter(k => h0[k] !== h1[k]), notChanged = change.filter(k => h0[k] === h1[k]);
  check(kept.length === 0 && notChanged.length === 0, `${label}: road ${keep.length ? 'keeps ' + keep.join('/') : ''}${change.length ? '; changes ' + change.join('/') : ''}${kept.length ? '  (WRONGLY changed: ' + kept.join(',') + ')' : ''}${notChanged.length ? '  (did NOT change: ' + notChanged.join(',') + ')' : ''}`);
  if (terrSame === null && vegSame === null) continue;
  const c = chunkHashes(w, r, keys), ks = Object.keys(cA);
  if (terrSame !== null) { const s = ks.filter(k => cA[k].terrain === c[k].terrain).length; check(terrSame ? s === ks.length : s < ks.length, `${label}: chunk terrain ${terrSame ? 'identical' : 'differs'} (${s}/${ks.length} equal)`); }
  if (vegSame !== null) { const s = ks.filter(k => cA[k].veg === c[k].veg).length; check(vegSame ? s === ks.length : s < ks.length, `${label}: chunk vegetation ${vegSame ? 'identical' : 'differs'} (${s}/${ks.length} equal)`); }
}
// ---- 4. stage length: a longer stage keeps the same route for the shared part
{
  const r2 = buildRoad(makeWorld({ ...w0, seed: w0.seedText, mods: w0.mods, stageKm: w0.stageKm + 4 })), n = Math.floor(rA.N * 0.8);
  let d = 0; for (let i = 0; i < n; i++) d = Math.max(d, Math.hypot(rA.x[i] - r2.x[i], rA.z[i] - r2.z[i]));
  check(d < 1e-6, `km +4: the first 80 % of the route is unchanged (max xz difference ${d.toExponential(1)} m)`);
}
// ---- 5. no Math.random in generation
{
  const R = Math.random; let used = 0; Math.random = () => { used++; return R(); };
  try { const r = buildRoad(w0); genChunk(w0, r, keys[0][0], keys[0][1], 0); } finally { Math.random = R; }
  check(used === 0, `generation never calls Math.random (${used} calls)`);
}
console.log(`\n${passes} passed, ${fails} failed  (${((performance.now() - t0) / 1000).toFixed(1)} s, DS ${DS} m)`);
process.exit(fails ? 1 : 0);
