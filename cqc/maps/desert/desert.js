/* DESERT ARENA: the outdoor map, its own module (loaded only when the map is chosen). Draws from the worker's bake:
 *  - terrain: one instanced draw (CDLOD: a 32 x 32 patch drawn per quadtree node, heights fetched in the vertex shader,
 *    vertices morphed toward the coarser grid with distance, so there are no cracks and no pops), colour / normal /
 *    baked sun shadow + sky occlusion from 1 m textures, 4 tiling detail layers (sand ripples, gravel, sandstone, clay)
 *    up close, aerial perspective (haze, warm toward the sun);
 *  - far ring: hills and mountains to ~12 km, one draw, hazed;
 *  - sky: one draw (gradient, sun, glow);
 *  - scatter: boulders (4 shapes), creosote bushes (2), grass tufts, each an InstancedMesh filled with what is near and
 *    in view (refilled 4 times a second), plus their sun shadows as soft decals conforming to the ground (one draw).
 * Lighting is baked (sun shadows of the land, sky occlusion); the sun and sky colours are uniforms shared by every part.
 * Frame: x east, z south, metres; the map's own group (place it anywhere). */
import { bake as bakeLocal, DESERT_VER } from './desert-bake.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const DESERT_DEFAULTS = {
  seed: 1337, sunEl: 24, sunAz: 235,                 // late afternoon: long shadows across the arena
  pads: [{ x: -250, z: 0, r: 22, hx: 16, hz: 12, blend: 35 }, { x: 250, z: 0, r: 22, hx: 16, hz: 12, blend: 35 }]
};

// ------------------------------------------------------------------ bake (worker, cached in IndexedDB)
function idb() {
  return new Promise((res) => {
    try { const r = indexedDB.open('cqc-desert', 1); r.onupgradeneeded = () => r.result.createObjectStore('bake'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }
    catch (e) { res(null); }
  });
}
async function cacheGet(key) {
  const db = await idb(); if (!db) return null;
  return new Promise((res) => { try { const q = db.transaction('bake').objectStore('bake').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } });
}
async function cachePut(key, val, keep = 3) {                       // the last `keep` bakes (one per building distance), oldest dropped
  const db = await idb(); if (!db) return;
  try {
    const st = db.transaction('bake', 'readwrite').objectStore('bake'), q = st.get('__keys');
    q.onsuccess = () => {
      let ks = Array.isArray(q.result) ? q.result.filter((k) => k !== key) : null;
      if (!ks) { st.clear(); ks = []; }                                  // an older store (one entry, no list): start over
      ks.push(key);
      while (ks.length > Math.max(1, keep)) st.delete(ks.shift());
      st.put(val, key); st.put(ks, '__keys');
    };
  } catch (e) { /* no cache: baked again next time */ }
}
export async function desertBake(opts, onStep) {
  const el = opts.sunEl * Math.PI / 180, az = opts.sunAz * Math.PI / 180;
  const P = { seed: opts.seed, tex: opts.tex, sun: [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)], pads: JSON.parse(JSON.stringify(opts.pads || [])), drops: opts.drops, corridor: opts.corridor || null };
  const key = `v${DESERT_VER}:${P.seed}:${P.tex}:${opts.sunEl}:${opts.sunAz}:${JSON.stringify(P.pads)}` + (P.corridor ? ':c' + JSON.stringify(P.corridor) : '');
  if (!opts.noCache) { const c = await cacheGet(key); if (c && c.ver === DESERT_VER) { onStep && onStep('cached'); return c; } }
  onStep && onStep('baking');
  let R = null;
  try {
    R = await new Promise((res, rej) => {
      const w = new Worker(new URL('./desert-bake.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { w.terminate(); if (e.data && e.data.error) rej(new Error(e.data.error)); else res(e.data); };
      w.onerror = (e) => { w.terminate(); rej(e); };
      w.postMessage(P);
    });
  } catch (e) { console.warn('[desert] worker bake failed, baking here', e); R = bakeLocal(P); }
  if (!opts.noCache) cachePut(key, R, opts.cacheKeep || (opts.lowMem ? 2 : 3));
  return R;
}

// ------------------------------------------------------------------ shared GLSL
const HEIGHT_GLSL = `
uniform highp sampler2D uH;
uniform vec4 uHm;                     // N, cell, half size, 0
float hAt(vec2 xz) {
  vec2 g = clamp((xz + uHm.z) / uHm.y, vec2(0.0), vec2(uHm.x - 1.001));
  ivec2 i = ivec2(floor(g)); vec2 f = g - vec2(i);
  float a = texelFetch(uH, i, 0).r, b = texelFetch(uH, i + ivec2(1, 0), 0).r, c = texelFetch(uH, i + ivec2(0, 1), 0).r, d = texelFetch(uH, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;
// light + haze, shared by terrain, scatter, ring (all in the map's local frame: uCam is the camera in it)
const LIGHT_GLSL = `
uniform vec3 uSun, uSunCol, uSkyCol, uGndCol, uFogCol, uGlowCol, uCam;
uniform vec4 uFog;                    // density, height falloff, max, glow power
uniform float uZoom;                  // the view's magnification (1 = no zoom; a scope: its power): LOD and detail reach scale with it
vec3 dsLight(vec3 alb, vec3 n, float shadow, float ao, float wrap) {
  float nl = clamp((dot(n, uSun) + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 sky = mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5);
  return alb * (uSunCol * nl * shadow + sky * ao);
}
vec3 dsHaze(vec3 col, vec3 wp) {
  vec3 v = wp - uCam; float d = length(v); vec3 dir = v / max(d, 1e-3);
  float hk = exp(-max(0.0, (wp.y + uCam.y) * 0.5) * uFog.y);
  float f = min(uFog.z, 1.0 - exp(-d * uFog.x * hk));
  vec3 fc = mix(uFogCol, uGlowCol, pow(max(dot(dir, uSun), 0.0), uFog.w));
  return mix(col, fc, f);
}`;

// ------------------------------------------------------------------ outposts (phase 2): one building per pad, the players never leave them
// Local frame of a building: u toward the other building (its front), v across, y up from the pad's height. A two-storey weathered concrete
// outpost, 10 x 14 m outside: the ground floor split by a partition (a doorway in it) into a front room (firing ports, the field table) and a
// back room (the stair, a locked steel door); an open upper floor with a half wall for cover and three wide ports (the shooting floor).
// Walls, slabs, roof and parapet are boxes (Rapier cuboids for rounds, walk boxes per floor for you). Drawn with baked vertex light (sky and
// ground seen through the openings, the sun, contact darkening from the same rays): the sun never shines through a wall and no light object
// is added. Three draws per building (concrete, floor, steel), drawn before the terrain (renderOrder -5).
export const OUTPOST = {
  OU: 5.0, OV: 7.0, T: 0.3, F0: 0.25, F1: 3.55, slab: 0.25, roof: 6.55, roofT: 0.25, par: 0.8, storey: 3.0,
  stair: { u0: -4.7, u1: -3.6, v0: -2.43, v1: 2.43, n: 18 },
  spawn: { u: 1.8, v: -1.8 }, table: { u: 3.0, v: -1.8, hu: 0.375, hv: 0.95 }
};
const OB_CACHE = new Map();                                            // outpost geometry + sky light per quality (the same for every distance)
export function outpostPlan(door) {
  const O = OUTPOST, IU = O.OU - O.T, IV = O.OV - O.T, F0 = O.F0, F1 = O.F1, St = O.stair, S = [], W = [], X = [];
  const DW = (door && door.width) || 0.9, DH = (door && door.height) || 2.1;   // the CQC doorway size
  const box = (x0, x1, y0, y1, z0, z1, m = 'w', col = true, occ = true) => { if (x1 - x0 > 1e-4 && y1 - y0 > 1e-4 && z1 - z0 > 1e-4) S.push({ x0, x1, y0, y1, z0, z1, m, col, occ }); };
  const trim = (x0, x1, y0, y1, z0, z1) => box(x0, x1, y0, y1, z0, z1, 's', false, false);
  const walk = (x0, x1, z0, z1, bot, top, lvTop) => W.push({ u: (x0 + x1) / 2, v: (z0 + z1) / 2, hu: (x1 - x0) / 2, hv: (z1 - z0) / 2, bot, top, lvTop });
  // a wall with openings. n 'u': its plane across u (front / back; c = u, a = v); n 'v': a side (c = v, a = u). Boxes between the openings;
  // walk boxes per floor: solid columns the storey high, a column with a window only up to its sill (you lean out, you never climb out)
  const wall = (n, c0, c1, a0, a1, y0, y1, holes, floors, out) => {
    const cuts = [a0, a1]; for (const h of holes) cuts.push(Math.min(a1, Math.max(a0, h.a0)), Math.min(a1, Math.max(a0, h.a1)));
    const xs = [...new Set(cuts)].sort((p, q) => p - q);
    const put = (p, q, ya, yb) => (n === 'u' ? box(c0, c1, ya, yb, p, q) : box(p, q, ya, yb, c0, c1));
    for (let i = 0; i < xs.length - 1; i++) {
      const p = xs[i], q = xs[i + 1]; if (q - p < 1e-4) continue;
      const hs = holes.filter((h) => h.a0 <= p + 1e-6 && h.a1 >= q - 1e-6).sort((g, h) => g.y0 - h.y0);
      let y = y0; for (const h of hs) { put(p, q, y, h.y0); y = h.y1; } put(p, q, y, y1);
      for (const f of floors) {
        const fh = hs.filter((h) => h.y1 > f + 0.05 && h.y0 < f + O.storey);
        const sill = fh.length ? Math.min(...fh.map((h) => h.y0)) - f : O.storey;
        if (sill <= 0.05) continue;                                      // a doorway: walk through
        if (n === 'u') walk(c0, c1, p, q, f, f + sill); else walk(p, q, c0, c1, f, f + sill);
      }
    }
    // steel lintels over every opening (both faces), concrete sills under the windows (outside)
    for (const h of holes) {
      const L0 = h.a0 - 0.1, L1 = h.a1 + 0.1, ly = h.y1;
      if (n === 'u') { trim(c0 - 0.03, c0, ly, ly + 0.1, L0, L1); trim(c1, c1 + 0.03, ly, ly + 0.1, L0, L1); }
      else { trim(L0, L1, ly, ly + 0.1, c0 - 0.03, c0); trim(L0, L1, ly, ly + 0.1, c1, c1 + 0.03); }
      if (h.y0 > F0 + 0.3 && out !== 0) {
        const o0 = out > 0 ? c1 : c0 - 0.06, o1 = out > 0 ? c1 + 0.06 : c0;
        if (n === 'u') box(o0, o1, h.y0 - 0.07, h.y0, h.a0 - 0.05, h.a1 + 0.05, 'w', false, false); else box(h.a0 - 0.05, h.a1 + 0.05, h.y0 - 0.07, h.y0, o0, o1, 'w', false, false);
      }
    }
  };
  const g2 = F0 + 2.0, w2 = F1 + 1.95, FL = [F0, F1];
  // front (toward the other building): real openings on both floors, sills at kneeling height (0.6 m: kneel and shoot, or stand and lean
  // out; the head 2.0 m), four on the ground floor, five on the upper floor (the shooting floor)
  const fw = [];
  for (const a of [-5.1, -2.3, 2.3, 5.1]) fw.push({ a0: a - 0.5, a1: a + 0.5, y0: F0 + 0.6, y1: g2 });
  for (const a of [-5.3, -2.65, 0, 2.65, 5.3]) fw.push({ a0: a - 0.5, a1: a + 0.5, y0: F1 + 0.6, y1: w2 });
  wall('u', IU, O.OU, -O.OV, O.OV, -0.5, O.roof, fw, FL, 1);
  // back: a vent up top (the locked door is only a steel leaf on the wall)
  wall('u', -O.OU, -IU, -O.OV, O.OV, -0.5, O.roof, [{ a0: 4.2, a1: 4.8, y0: F1 + 1.7, y1: F1 + 2.1 }], FL, -1);
  // sides: a small port near the front on each floor
  const side = [{ a0: 2.6, a1: 3.4, y0: F0 + 1.2, y1: g2 }, { a0: 2.55, a1: 3.45, y0: F1 + 1.1, y1: w2 }];
  wall('v', IV, O.OV, -IU, IU, -0.5, O.roof, side, FL, 1);
  wall('v', -O.OV, -IV, -IU, IU, -0.5, O.roof, side, FL, -1);
  // ground slab, upper slab round the stair's opening, roof, parapet, a string course at the upper floor outside
  box(-IU, IU, -0.5, F0 - 0.02, -IV, IV); box(-IU, IU, F0 - 0.02, F0, -IV, IV, 'f');
  const s0 = F1 - O.slab, sk = F1 - 0.02;
  for (const [x0, x1, z0, z1] of [[St.u1, IU, -IV, IV], [-IU, St.u1, -IV, St.v0], [-IU, St.u1, St.v1, IV]]) { box(x0, x1, s0, sk, z0, z1); box(x0, x1, sk, F1, z0, z1, 'f'); }
  const R1 = O.roof + O.roofT, P1 = R1 + O.par, pt = 0.25;
  box(-O.OU, O.OU, O.roof, R1, -O.OV, O.OV);
  box(O.OU - pt, O.OU, R1, P1, -O.OV, O.OV); box(-O.OU, -O.OU + pt, R1, P1, -O.OV, O.OV);
  box(-O.OU + pt, O.OU - pt, R1, P1, O.OV - pt, O.OV); box(-O.OU + pt, O.OU - pt, R1, P1, -O.OV, -O.OV + pt);
  box(O.OU, O.OU + 0.05, s0, F1, -O.OV - 0.05, O.OV + 0.05, 'w', false, false); box(-O.OU - 0.05, -O.OU, s0, F1, -O.OV - 0.05, O.OV + 0.05, 'w', false, false);
  box(-O.OU, O.OU, s0, F1, O.OV, O.OV + 0.05, 'w', false, false); box(-O.OU, O.OU, s0, F1, -O.OV - 0.05, -O.OV, 'w', false, false);
  // ground floor partition with a doorway (front room / back room)
  wall('u', 0.725, 0.875, -IV, IV, F0, s0, [{ a0: -DW / 2, a1: DW / 2, y0: F0 - 0.1, y1: F0 + DH }], [F0], 0);
  // its pressed-steel frame (jambs and head round the opening, a little proud of both faces)
  trim(0.705, 0.895, F0, F0 + DH + 0.06, -DW / 2 - 0.06, -DW / 2); trim(0.705, 0.895, F0, F0 + DH + 0.06, DW / 2, DW / 2 + 0.06);
  trim(0.705, 0.895, F0 + DH, F0 + DH + 0.06, -DW / 2, DW / 2);
  // the room kit's ceiling fittings: two in each room
  const troffers = [[2.8, -3.2, s0], [2.8, 3.2, s0], [-1.6, -4.2, s0], [-1.6, 4.2, s0], [3.2, -3.4, O.roof], [3.2, 3.4, O.roof], [-1.4, -4.0, O.roof], [-1.4, 3.6, O.roof]].map(([u, v, y]) => ({ u, v, y }));
  // upper floor: a half wall to duck behind
  box(1.95, 2.15, F1, F1 + 1.1, 1.2, 4.6); walk(1.95, 2.15, 1.2, 4.6, F1, F1 + 1.1);
  box(1.92, 2.18, F1 + 1.1, F1 + 1.16, 1.17, 4.63, 'w', false, false);
  // the stair: solid concrete steps along the back wall, up toward +v
  const rise = (F1 - F0) / St.n, tr = (St.v1 - St.v0) / St.n;
  for (let i = 0; i < St.n; i++) box(St.u0, St.u1, F0, F0 + (i + 1) * rise, St.v0 + i * tr, St.v0 + (i + 1) * tr, 'f');
  walk(St.u1 - 0.04, St.u1 + 0.04, St.v0, St.v1, F0, F1 + 1.0);          // its open side (the rail upstairs)
  walk(St.u0, St.u1 + 0.04, St.v0 - 0.04, St.v0 + 0.04, F1, F1 + 1.0);    // upstairs: the rail at the low end of the opening
  walk(St.u0, St.u1, St.v1 - 0.03, St.v1 + 0.05, F0, F0 + O.storey, F0 + 0.5);   // downstairs: no way onto it from its high end
  // steel: handrail up the stair (X: sloped bars), the rail round the opening upstairs, the locked door on the back wall
  const ang = Math.atan2(F1 - F0, St.v1 - St.v0), len = Math.hypot(F1 - F0, St.v1 - St.v0);
  X.push({ u: St.u1 - 0.02, y: F0 + (F1 - F0) / 2 + 0.9, v: (St.v0 + St.v1) / 2, len, ang });
  for (let i = 1; i < St.n; i += 4) { const v = St.v0 + (i + 0.5) * tr; trim(St.u1 - 0.04, St.u1, F0 + (i + 1) * rise, F0 + (i + 0.5) * rise + 0.9, v - 0.02, v + 0.02); }
  for (let k = 0; k <= 4; k++) { const v = St.v0 + (St.v1 - St.v0) * k / 4; trim(St.u1, St.u1 + 0.04, F1, F1 + 1.0, v - 0.02, v + 0.02); }
  trim(St.u1, St.u1 + 0.04, F1 + 0.96, F1 + 1.0, St.v0, St.v1); trim(St.u1, St.u1 + 0.04, F1 + 0.48, F1 + 0.52, St.v0, St.v1);
  trim(St.u0, St.u1, F1 + 0.96, F1 + 1.0, St.v0 - 0.04, St.v0); trim(St.u0, St.u1, F1 + 0.48, F1 + 0.52, St.v0 - 0.04, St.v0);
  for (const [x0, x1] of [[-IU, -IU + 0.035], [-O.OU - 0.035, -O.OU]]) {
    trim(x0, x1, F0, F0 + 2.1, 2.95, 4.05);                               // the leaf
    trim(x0 - 0.015, x1 + 0.015, F0 + 2.1, F0 + 2.18, 2.87, 4.13); trim(x0 - 0.015, x1 + 0.015, F0, F0 + 2.18, 2.87, 2.95); trim(x0 - 0.015, x1 + 0.015, F0, F0 + 2.18, 4.05, 4.13);
    trim(x0 - 0.02, x1 + 0.02, F0 + 0.95, F0 + 1.05, 3.85, 3.97);         // the handle (it does not open)
  }
  return { S, W, X, IU, IV, F0, F1, O, troffers };
}
// a ray against the building's boxes (its own frame): true when something solid is hit before tmax
function obHit(occ, ox, oy, oz, dx, dy, dz, tmax) {
  const ix = 1 / (Math.abs(dx) > 1e-9 ? dx : 1e-9), iy = 1 / (Math.abs(dy) > 1e-9 ? dy : 1e-9), iz = 1 / (Math.abs(dz) > 1e-9 ? dz : 1e-9);
  for (let k = 0; k < occ.length; k++) {
    const b = occ[k];
    let t0 = (b.x0 - ox) * ix, t1 = (b.x1 - ox) * ix; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
    let u0 = (b.y0 - oy) * iy, u1 = (b.y1 - oy) * iy; if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
    if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1;
    u0 = (b.z0 - oz) * iz; u1 = (b.z1 - oz) * iz; if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
    if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1;
    const lo = t0 > 0 ? t0 : 0;
    if (t1 > lo + 1e-4 && lo < tmax) return true;                         // (a ray grazing a face it starts on does not count)
  }
  return false;
}
// cosine-weighted directions round a normal n ([x, y, z])
function obDirs(n, count) {
  const out = [], a = Math.abs(n[1]) > 0.5 ? [1, 0, 0] : [0, 1, 0];
  const t = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]], b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  for (let k = 0; k < count; k++) {
    const u1 = (k + 0.5) / count, u2 = (k * 0.61803398875 + 0.13) % 1, r = Math.sqrt(u1), ph = u2 * Math.PI * 2, x = r * Math.cos(ph), y = r * Math.sin(ph), z = Math.sqrt(Math.max(0, 1 - u1));
    out.push([t[0] * x + b[0] * y + n[0] * z, t[1] * x + b[1] * y + n[1] * z, t[2] * x + b[2] * y + n[2] * z]);
  }
  return out;
}
// tileable canvas textures for the outposts (made once): weathered concrete, a dusty floor, old painted steel
function obTextures(THREE, aniso, S) {
  const hsh = (i, j, px, py, sd) => { i = ((i % px) + px) % px; j = ((j % py) + py) % py; let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(sd, 1013904223) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y, px, py, sd) => {                                     // value noise over the tile (x, y in 0..1), px x py cells, wraps
    const fx = x * px, fy = y * py, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const a = hsh(i, j, px, py, sd) * (1 - su) + hsh(i + 1, j, px, py, sd) * su, b = hsh(i, j + 1, px, py, sd) * (1 - su) + hsh(i + 1, j + 1, px, py, sd) * su;
    return a * (1 - sv) + b * sv;
  };
  const make = (fn) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'), im = x.createImageData(S, S), d = im.data;
    let r = 12345; const rnd = () => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; };
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const c = fn(i / S, j / S, i, j, rnd), o = (j * S + i) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
    x.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    return t;
  };
  const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const wall = make((u, v, i, j, rnd) => {                               // sandy board-formed concrete: blotches, rain streaks, form joints, tie holes
    const f = 0.5 * vn(u, v, 4, 4, 1) + 0.3 * vn(u, v, 12, 12, 2) + 0.2 * vn(u, v, 40, 40, 3);
    let k = 0.78 + 0.32 * f + (rnd() - 0.5) * 0.07;
    const st = vn(u, v, 34, 3, 4); if (st > 0.62) k *= 1 - (st - 0.62) * 0.55 * (0.4 + v);
    const ly = j % (S / 4); if (ly < 2) k *= 0.86; else if (ly < 4) k *= 1.04;
    const tx = ((i + S / 8) % (S / 4)) - S / 8, ty = ((j + S / 8) % (S / 4)) - S / 8; if (tx * tx + ty * ty < 9) k *= 0.55;
    const warm = vn(u, v, 3, 3, 5);
    return [cl(184 * k + warm * 10), cl(164 * k + warm * 4), cl(136 * k - warm * 4)];
  });
  const floor = make((u, v, i, j, rnd) => {                              // dusty concrete floor: patches, sand in the low spots, hairline cracks
    const f = 0.5 * vn(u, v, 5, 5, 11) + 0.3 * vn(u, v, 16, 16, 12) + 0.2 * vn(u, v, 50, 50, 13);
    let k = 0.74 + 0.36 * f + (rnd() - 0.5) * 0.08;
    if (Math.abs(vn(u, v, 7, 7, 14) - 0.5) < 0.012) k *= 0.72;
    const sand = Math.max(0, vn(u, v, 6, 6, 15) - 0.55) * 1.6;
    return [cl((128 + 60 * sand) * k), cl((120 + 46 * sand) * k), cl((108 + 26 * sand) * k)];
  });
  const steel = make((u, v, i, j, rnd) => {                              // old painted steel: rust blooms
    const f = vn(u, v, 6, 6, 21), rs = Math.max(0, vn(u, v, 10, 10, 22) * 0.7 + vn(u, v, 30, 6, 23) * 0.3 - 0.55) * 2.2;
    const k = 0.8 + 0.3 * f + (rnd() - 0.5) * 0.06;
    return [cl((66 + 70 * rs) * k), cl((64 + 30 * rs) * k), cl((60 + 8 * rs) * k)];
  });
  return { w: wall, f: floor, s: steel };
}

// ------------------------------------------------------------------ the map
export async function createDesert(THREE, renderer, o = {}) {
  const opts = Object.assign({}, DESERT_DEFAULTS, o);
  const lowMem = !!opts.lowMem, xr = !!opts.headset;
  opts.tex = opts.tex || (lowMem || xr ? 1024 : 2048);
  const B = await desertBake(opts, opts.onStep);
  const N = B.N, CELL = B.C, HALF = B.SIZE / 2, TX = B.TX;
  const sun = new THREE.Vector3().fromArray(B.sun).normalize();
  const group = new THREE.Group(); group.name = 'desert';

  // ---------------- textures
  const tH = new THREE.DataTexture(B.H, N, N, THREE.RedFormat, THREE.FloatType);
  tH.minFilter = tH.magFilter = THREE.NearestFilter; tH.generateMipmaps = false; tH.needsUpdate = true;
  const aniso = Math.min(opts.aniso || 8, renderer.capabilities.getMaxAnisotropy());
  const tex8 = (data, size, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
  };
  const tAlb = tex8(B.ALB, TX, true), tSpl = tex8(B.SPL, TX, false), tNL = tex8(B.NLT, TX, false);
  const tDet = new THREE.DataArrayTexture(B.DET, 512, 512, 4);
  tDet.format = THREE.RGBAFormat; tDet.type = THREE.UnsignedByteType; tDet.wrapS = tDet.wrapT = THREE.RepeatWrapping;
  tDet.minFilter = THREE.LinearMipmapLinearFilter; tDet.magFilter = THREE.LinearFilter; tDet.generateMipmaps = true; tDet.anisotropy = aniso; tDet.needsUpdate = true;

  // ---------------- shared uniforms (the sun, the sky, the haze)
  const U = {
    uH: { value: tH }, uHm: { value: new THREE.Vector4(N, CELL, HALF, 0) },
    uSun: { value: sun }, uSunCol: { value: new THREE.Color(1.0, 0.9, 0.76).multiplyScalar(opts.sunI || 3.1) },
    uSkyCol: { value: new THREE.Color(0.36, 0.48, 0.68).multiplyScalar(opts.skyI || 1.05) }, uGndCol: { value: new THREE.Color(0.5, 0.39, 0.29).multiplyScalar(0.75) },
    uFogCol: { value: new THREE.Color(0.66, 0.68, 0.70) }, uGlowCol: { value: new THREE.Color(1.0, 0.82, 0.62) },
    uFog: { value: new THREE.Vector4(1 / 5200, 1 / 900, 0.92, 7) }, uCam: { value: new THREE.Vector3() }, uZoom: { value: 1 }
  };
  const share = (extra) => Object.assign({}, U, extra);   // the same uniform objects everywhere (one update)

  // ---------------- terrain: CDLOD
  const G = 32, LEVELS = 6, LEAF = 64;                     // patch 32 x 32 quads; leaf node 64 m (2 m spacing); root 2048 m
  const R0 = opts.lod0 || (xr ? 80 : 110);                 // level 0 range; doubles per level
  const range = []; for (let l = 0; l < LEVELS; l++) range.push(R0 * Math.pow(2, l));
  const pg = new THREE.InstancedBufferGeometry();
  { const pos = new Float32Array((G + 1) * (G + 1) * 3), idx = [];
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const k = (j * (G + 1) + i) * 3; pos[k] = i / G; pos[k + 1] = 0; pos[k + 2] = j / G; }
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setIndex(idx); }
  const MAXN = 600, nodeAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4); nodeAttr.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('aNode', nodeAttr); pg.instanceCount = 0;
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); pg.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
  const morph = new Float32Array(LEVELS * 2); for (let l = 0; l < LEVELS; l++) { morph[l * 2] = range[l] * 0.72; morph[l * 2 + 1] = range[l] * 0.98; }
  const terrMat = new THREE.ShaderMaterial({
    uniforms: share({ uAlb: { value: tAlb }, uSpl: { value: tSpl }, uNL: { value: tNL }, uDet: { value: tDet }, uMorph: { value: morph }, uDetK: { value: xr ? 0.6 : 1 },
      uWind: { value: new THREE.Vector2(0.93, -0.36) } }),
    vertexShader: `
      precision highp float;
      ${HEIGHT_GLSL}
      attribute vec4 aNode;           // x0, z0, size, level
      uniform float uMorph[${LEVELS * 2}];
      uniform vec3 uCam; uniform float uZoom;
      varying vec3 vW; varying float vD;
      void main() {
        vec2 p = aNode.xy + position.xz * aNode.z;
        int l = int(aNode.w + 0.5);
        float h = hAt(p);
        float d = distance(vec3(p.x, h, p.y), uCam);
        float k = clamp((d - uMorph[l * 2] * uZoom) / ((uMorph[l * 2 + 1] - uMorph[l * 2]) * uZoom), 0.0, 1.0);
        vec2 f = fract(position.xz * ${G}.0 * 0.5) * 2.0;     // odd vertices: 1
        p -= f * (aNode.z / ${G}.0) * k;
        h = hAt(p);
        vW = vec3(p.x, h, p.y); vD = distance(vW, uCam);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `
      precision highp float;
      precision highp sampler2DArray;
      uniform sampler2D uAlb, uSpl, uNL; uniform sampler2DArray uDet; uniform float uDetK; uniform vec2 uWind;
      ${LIGHT_GLSL}
      varying vec3 vW; varying float vD;
      float h21(vec2 p) { uvec2 q = uvec2(ivec2(p) + 32768); uint h = q.x * 1597334677u ^ q.y * 3812015801u; h = (h ^ (h >> 16)) * 2246822519u; h ^= h >> 13; return float(h) * (1.0 / 4294967296.0); }   // integer hash (no sin per call)
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      vec3 detN(vec4 t) { vec2 xy = t.xy * 2.0 - 1.0; return vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy)))); }
      void main() {
        vec2 uv = (vW.xz + ${HALF}.0) / ${B.SIZE}.0;
        vec4 alb = texture(uAlb, uv), spl = texture(uSpl, uv), nl = texture(uNL, uv);
        vec2 nxz = nl.rg * 2.0 - 1.0;
        vec3 n = normalize(vec3(nxz.x, sqrt(max(0.0, 1.0 - dot(nxz, nxz))), nxz.y));
        vec3 col = alb.rgb;
        float dk = uDetK * (1.0 - smoothstep(45.0 * uZoom, 160.0 * uZoom, vD));
        if (dk > 0.01) {
          // tangent frame on the macro normal (x along +x, z along +z)
          vec3 t = normalize(vec3(n.y, -n.x, 0.0)), b = normalize(cross(t, n));
          float rock = alb.a;
          vec2 wr = vec2(uWind.x * vW.x + uWind.y * vW.z, -uWind.y * vW.x + uWind.x * vW.z);
          vec3 dn = vec3(0.0); float da = 0.0, wsum = 0.0;
          if (spl.r > 0.02) {             // sand: ripples across the wind (stronger on dunes), two scales
            float rw = spl.r * mix(0.55, 1.0, spl.a);
            vec4 s1 = texture(uDet, vec3(wr / 1.6, 0.0)), s2 = texture(uDet, vec3(wr / 4.7 + 0.37, 0.0));
            dn += (detN(s1) * 0.6 + detN(s2) * 0.4) * rw; da += (s1.b * 0.6 + s2.b * 0.4) * rw; wsum += rw;
          }
          if (spl.g > 0.02) { vec4 g1 = texture(uDet, vec3(vW.xz / 1.2, 1.0)), g2 = texture(uDet, vec3(vW.zx / 2.9 + 0.5, 1.0)); dn += (detN(g1) * 0.65 + detN(g2) * 0.35) * spl.g; da += (g1.b * 0.65 + g2.b * 0.35) * spl.g; wsum += spl.g; }
          if (rock > 0.02) {              // sandstone: projected on the two planes the face is closest to
            vec3 an = abs(n); vec2 pu = an.x > an.z ? vW.zy : vW.xy;
            vec4 r1 = texture(uDet, vec3(vW.xz / 3.0, 2.0)), r2 = texture(uDet, vec3(pu / 3.0, 2.0));
            float side = smoothstep(0.55, 0.85, 1.0 - n.y);
            vec4 r = mix(r1, r2, side);
            dn += detN(r) * rock * 1.2; da += r.b * rock; wsum += rock;
          }
          if (spl.b > 0.02) { vec4 c1 = texture(uDet, vec3(vW.xz / 4.0, 3.0)); dn += detN(c1) * spl.b; da += c1.b * spl.b; wsum += spl.b; }
          if (wsum > 0.0) {
            dn /= wsum; da /= wsum;
            vec3 nd = normalize(t * dn.x + b * dn.y + n * dn.z);
            n = normalize(mix(n, nd, dk));
            col *= mix(1.0, da * 2.0, dk * 0.7);
          }
        }
        // cliffs: the top-down colour stretches on steep faces, so they take sandstone from the side at every distance:
        // horizontal strata (by height, wavy), ledges catching light, varnish streaks running down, side-projected grain
        float steep = smoothstep(0.5, 0.82, 1.0 - n.y) * alb.a;
        if (steep > 0.01) {
          vec3 an = abs(n); vec2 pu = an.x > an.z ? vW.zy : vW.xy;
          float big = texture(uDet, vec3(pu / 23.0, 2.0)).a, mid = texture(uDet, vec3(pu / 6.5 + 0.21, 2.0)).a;
          float y = vW.y + (big - 0.5) * 3.0;
          float band = 0.5 + 0.5 * sin(y * 1.7), band2 = 0.5 + 0.5 * sin(y * 4.9 + mid * 2.0);
          vec3 strata = mix(vec3(0.24, 0.115, 0.06), vec3(0.47, 0.29, 0.17), band * 0.7 + band2 * 0.3);
          float streak = smoothstep(0.55, 0.85, texture(uDet, vec3(vec2(pu.x / 9.0, pu.y / 60.0), 2.0)).a);
          strata = mix(strata, vec3(0.07, 0.05, 0.04), streak * 0.55);
          strata *= 0.8 + 0.4 * mid;
          col = mix(col, strata, steep);
          // a ledge every few metres: the strata's soft layers recess (darker underside), hard ones stand out
          float ledge = smoothstep(0.82, 0.98, band2);
          n = normalize(mix(n, vec3(n.x * 0.4, 1.0, n.z * 0.4), ledge * steep * 0.6));
        }
        // mid-scale mottling (patches 1-6 m) from the detail layers' heights at large scales: the ground is never even
        { float mk = 1.0 - smoothstep(80.0 * uZoom, 500.0 * uZoom, vD);
          if (mk > 0.002) { float m1 = vnoise(vW.xz / 5.3) * 0.6 + vnoise(vW.zx / 1.9 + 7.1) * 0.4; col *= 0.92 + 0.16 * m1 * mk; }
          else col *= 0.92; }
        vec3 c = dsLight(col, n, nl.b, nl.a * (0.75 + 0.25 * nl.a), 0.0);
        // dry dust sheen at a grazing view toward the sun
        vec3 v = normalize(uCam - vW);
        c += uSunCol * col * 0.06 * pow(1.0 - max(dot(n, v), 0.0), 4.0) * nl.b;
        gl_FragColor = vec4(dsHaze(c, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const terrain = new THREE.Mesh(pg, terrMat); terrain.frustumCulled = false; terrain.name = 'desertTerrain'; terrain.renderOrder = -1; group.add(terrain);   // drawn after the scatter, before the ring and the sky (early depth rejects what is hidden)
  // quadtree with min / max heights (for culling and range tests)
  const mm = [];   // per level: Float32Array of min,max per node
  for (let l = 0; l < LEVELS; l++) {
    const n = Math.pow(2, LEVELS - 1 - l), sz = LEAF * Math.pow(2, l), a = new Float32Array(n * n * 2), step = sz / CELL;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let lo = 1e9, hi = -1e9;
      if (l === 0) { for (let jj = 0; jj <= step; jj++) for (let ii = 0; ii <= step; ii++) { const v = B.H[(j * step + jj) * N + i * step + ii]; if (v < lo) lo = v; if (v > hi) hi = v; } }
      else { const p = mm[l - 1], pn = n * 2; for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = ((j * 2 + dj) * pn + i * 2 + di) * 2; lo = Math.min(lo, p[q]); hi = Math.max(hi, p[q + 1]); } }
      a[(j * n + i) * 2] = lo; a[(j * n + i) * 2 + 1] = hi;
    }
    mm.push(a);
  }
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _box = new THREE.Box3(), _inv = new THREE.Matrix4(), _cl = new THREE.Vector3(), _q = new THREE.Vector3();
  let nCount = 0, zoomK = 1;
  const na = nodeAttr.array;
  const boxDist = (x0, z0, sz, lo, hi, c) => { const dx = Math.max(x0 - c.x, 0, c.x - (x0 + sz)), dy = Math.max(lo - c.y, 0, c.y - hi), dz = Math.max(z0 - c.z, 0, c.z - (z0 + sz)); return Math.hypot(dx, dy, dz); };
  const select = (l, i, j, c) => {
    const n = Math.pow(2, LEVELS - 1 - l), sz = LEAF * Math.pow(2, l), x0 = -HALF + i * sz, z0 = -HALF + j * sz, a = mm[l], lo = a[(j * n + i) * 2], hi = a[(j * n + i) * 2 + 1];
    _box.min.set(x0, lo - 1, z0); _box.max.set(x0 + sz, hi + 1, z0 + sz); _box.applyMatrix4(group.matrixWorld);
    if (!_fr.intersectsBox(_box)) return;
    if (l === 0 || boxDist(x0, z0, sz, lo, hi, c) > range[l - 1] * zoomK) {
      if (nCount < MAXN) { const o = nCount * 4; na[o] = x0; na[o + 1] = z0; na[o + 2] = sz; na[o + 3] = l; nCount++; }
      return;
    }
    // children nearest the camera first: the patches go to the GPU front to back, so hills hide what is behind them early
    const h = sz / 2, cx = x0 + h, cz = z0 + h, first = (c.x >= cx ? 1 : 0) | (c.z >= cz ? 2 : 0);
    for (let q = 0; q < 4; q++) { const k = q === 0 ? first : q === 3 ? first ^ 3 : q === 1 ? first ^ 1 : first ^ 2; select(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1), c); }
  };

  // ---------------- far ring
  const ringMat = new THREE.ShaderMaterial({
    uniforms: share({}),
    vertexShader: `attribute float aFar; varying vec3 vW; varying vec3 vN; varying float vF;
      void main() { vW = position; vN = normal; vF = aFar; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; ${LIGHT_GLSL} varying vec3 vW; varying vec3 vN; varying float vF;
      void main() {
        vec3 n = normalize(vN);
        float slope = 1.0 - n.y, band = 0.5 + 0.5 * sin(vW.y * 0.045 + vW.x * 0.0009);
        vec3 alb = mix(vec3(0.62, 0.50, 0.40), vec3(0.46, 0.34, 0.27), smoothstep(0.2, 0.6, slope));
        alb = mix(alb, alb * vec3(1.08, 1.0, 0.92), band * 0.4);
        alb = pow(alb, vec3(2.2));
        vec3 c = dsLight(alb, n, 1.0, 0.85, 0.15);
        gl_FragColor = vec4(dsHaze(c, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  { const RA = B.RA, RR = B.RR, pos = new Float32Array(RA * RR * 3), far = new Float32Array(RA * RR), idx = [];
    for (let b = 0; b < RR; b++) for (let a = 0; a < RA; a++) { const s = (b * RA + a) * 4, d = b * RA + a; pos[d * 3] = B.ring[s]; pos[d * 3 + 1] = B.ring[s + 1]; pos[d * 3 + 2] = B.ring[s + 2]; far[d] = B.ring[s + 3]; }
    for (let b = 0; b < RR - 1; b++) for (let a = 0; a < RA; a++) { const a1 = (a + 1) % RA, p = b * RA + a, q = b * RA + a1, r = (b + 1) * RA + a, s = (b + 1) * RA + a1; idx.push(p, r, q, q, r, s); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aFar', new THREE.BufferAttribute(far, 1)); g.setIndex(idx); g.computeVertexNormals();
    const ring = new THREE.Mesh(g, ringMat); ring.name = 'desertRing'; ring.frustumCulled = false; ring.renderOrder = 2; group.add(ring); }

  // ---------------- sky
  const skyMat = new THREE.ShaderMaterial({
    uniforms: share({ uZen: { value: new THREE.Color(0.17, 0.33, 0.62) }, uHor: { value: new THREE.Color(0.70, 0.74, 0.79) } }),
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `precision highp float; uniform vec3 uZen, uHor; ${LIGHT_GLSL} varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y, s = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHor, uZen, pow(clamp(y, 0.0, 1.0), 0.45));
        c = mix(c, uFogCol * 1.05, smoothstep(0.08, -0.02, y));               // the haze band at the horizon
        c += uGlowCol * (0.55 * pow(s, 8.0) + 0.25 * pow(s, 2.5) * smoothstep(0.35, 0.0, y));
        c += uSunCol * 8.0 * smoothstep(0.999955, 0.99998, s);              // the disc, ~0.5 deg (bloom does the rest)
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthWrite: false, depthTest: true, side: THREE.BackSide
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat); sky.name = 'desertSky'; sky.frustumCulled = false; sky.renderOrder = 20; group.add(sky);   // last of the opaque: its far-plane depth (1.0) passes only where nothing else drew

  // ---------------- scatter
  const rnd = (() => { let s = 99991; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  // rocks: displaced icosahedra, flattened base, chipped faces
  const rockGeo = (seed, det, pl) => {                                 // det / pl: a coarser copy of a shape (same chip planes, no new random draws)
    const g = new THREE.IcosahedronGeometry(1, det !== undefined ? det : seed > 8 ? 1 : 2), p = g.attributes.position, sh = 0.5 + 0.4 * ((seed * 0.37) % 1);
    const planes = pl || []; if (!pl) for (let i = 0; i < 7; i++) { const a = rnd() * 6.283, b = Math.acos(rnd() * 1.4 - 0.4); planes.push([Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b), 0.62 + rnd() * 0.3]); }
    g.userData.planes = planes;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 0.85 + 0.25 * Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 - seed) * Math.sin(z * 3.3 + seed * 2);
      x *= n * (1.15 + 0.2 * seed % 1); y *= n * sh; z *= n;
      for (const [a, b, c, d] of planes) { const t = x * a + y * b + z * c - d; if (t > 0) { x -= a * t; y -= b * t; z -= c * t; } }   // chipped faces
      if (y < -0.25) y = -0.25 - (y + 0.25) * 0.15;                                                       // a flattish base (sits in the ground)
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  };
  const scatterMat = (kind, map) => new THREE.ShaderMaterial({
    uniforms: share({ uNL: { value: tNL }, uDet: { value: tDet }, uMap: { value: map || null }, uKind: { value: kind } }),
    vertexShader: `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vY; varying float vId; varying vec3 vB;
      void main() {
        vec4 lp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mat4 im = instanceMatrix;
        #else
          mat4 im = mat4(1.0);
        #endif
        vec4 w = im * lp; vW = w.xyz; vB = im[3].xyz;
        vN = normalize(mat3(im) * normal); vUv = uv; vY = position.y; vId = float(gl_InstanceID);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * w;
      }`,
    fragmentShader: `
      precision highp float; precision highp sampler2DArray;
      uniform sampler2D uNL, uMap; uniform sampler2DArray uDet; uniform int uKind;
      ${LIGHT_GLSL}
      varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vY; varying float vId; varying vec3 vB;
      float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      void main() {
        vec2 uv = (vB.xz + ${HALF}.0) / ${B.SIZE}.0;
        vec4 nl = texture(uNL, uv);                                   // the ground's baked shadow where it stands
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 c;
        if (uKind == 0) {                                             // boulder: sandstone, varnished top, dusty base
          float h = hash(vId), h2 = hash(vId + 11.0);
          vec3 alb = h2 < 0.35 ? mix(vec3(0.58, 0.40, 0.29), vec3(0.50, 0.40, 0.33), h)
                   : h2 < 0.62 ? mix(vec3(0.42, 0.40, 0.37), vec3(0.33, 0.31, 0.29), h)
                   : h2 < 0.85 ? mix(vec3(0.30, 0.25, 0.21), vec3(0.24, 0.20, 0.17), h)
                   : mix(vec3(0.70, 0.64, 0.55), vec3(0.62, 0.56, 0.48), h);
          alb = mix(alb, vec3(0.30, 0.22, 0.17), smoothstep(0.3, 0.9, n.y) * 0.45 * hash(vId + 3.0));
          vec3 an = abs(n); vec2 pu = an.y > max(an.x, an.z) ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
          vec4 d = texture(uDet, vec3(pu / 1.4, 2.0));
          alb *= d.b * 2.0;
          alb = mix(alb, vec3(0.75, 0.63, 0.48), (1.0 - smoothstep(-0.25, 0.05, vY)) * 0.6);   // dust settled at the foot
          alb = pow(alb, vec3(2.2));
          float ao = mix(0.45, 1.0, smoothstep(-0.3, 0.6, vY));
          c = dsLight(alb, n, mix(nl.b, 1.0, 0.25 * smoothstep(0.2, 1.0, vY)), ao * nl.a, 0.0);
        } else {                                                      // cards: creosote / grass, alpha cut, light through the leaves
          vec4 t = texture(uMap, vUv);
          float a = (t.a - 0.4) / max(fwidth(t.a), 1e-4) + 0.5;            // keeps thin twigs from vanishing in the mips
          if (a < 0.5) discard;
          vec3 alb = pow(t.rgb, vec3(2.2));
          float ao = mix(0.55, 1.0, smoothstep(0.0, 0.9, vUv.y));
          vec3 vd = normalize(vW - uCam);
          float trans = pow(max(dot(vd, uSun), 0.0), 3.0) * 0.5;
          c = dsLight(alb, vec3(0.0, 1.0, 0.0), nl.b, ao * nl.a, 0.0) * 0.5 + alb * uSunCol * (0.2 + trans) * nl.b * ao;
        }
        gl_FragColor = vec4(dsHaze(c, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: kind ? THREE.DoubleSide : THREE.FrontSide,
    alphaToCoverage: !!kind && !!opts.msaa
  });
  // card textures: creosote (twiggy, small dark olive leaves) and dry grass, drawn once on a canvas
  const cardTex = (kind) => {
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
    x.clearRect(0, 0, S, S);
    if (kind === 1) {
      // creosote: many thin grey-brown stems fanning up from the base (a vase), small olive leaf clusters on their outer two thirds
      const stems = [];
      for (let i = 0; i < 46; i++) {
        let px = S / 2 + (rnd() - 0.5) * 22, py = S - 3, a = -Math.PI / 2 + (rnd() - 0.5) * 1.55, w = 2.4 + rnd();
        const pts = [[px, py, w]];
        for (let st = 0; st < 22; st++) { px += Math.cos(a) * 9.5; py += Math.sin(a) * 9.5; a += (rnd() - 0.5) * 0.32 + (a > -Math.PI / 2 ? 0.01 : -0.01); w *= 0.9; pts.push([px, py, w]); if (py < 14 || px < 8 || px > S - 8) break; }
        stems.push(pts);
      }
      for (const pts of stems) {
        x.strokeStyle = `rgb(${88 + rnd() * 26},${78 + rnd() * 18},${66 + rnd() * 14})`; x.lineCap = 'round';
        for (let i = 1; i < pts.length; i++) { x.lineWidth = Math.max(0.9, pts[i][2]); x.beginPath(); x.moveTo(pts[i - 1][0], pts[i - 1][1]); x.lineTo(pts[i][0], pts[i][1]); x.stroke(); }
      }
      for (const pts of stems) for (let i = Math.floor(pts.length * 0.35); i < pts.length; i++) {
        for (let q = 0; q < 5; q++) {
          const lx = pts[i][0] + (rnd() - 0.5) * 16, ly = pts[i][1] + (rnd() - 0.5) * 12, g = rnd();
          x.fillStyle = g < 0.18 ? `rgb(${118 + rnd() * 20},${116 + rnd() * 16},${86 + rnd() * 12})` : `rgb(${64 + g * 26},${72 + g * 24},${42 + g * 16})`;
          x.beginPath(); x.ellipse(lx, ly, 1.8 + rnd() * 1.8, 1.0 + rnd() * 0.9, rnd() * 3, 0, 7); x.fill();
        }
      }
    } else {
      for (let i = 0; i < 140; i++) {                                    // dry blades, pale gold, a few grey
        const bx = S / 2 + (rnd() - 0.5) * 70, len = 90 + rnd() * 150, a = -Math.PI / 2 + (rnd() - 0.5) * 0.9, cv2 = (rnd() - 0.5) * 0.9;
        const g = rnd(); x.strokeStyle = g < 0.15 ? `rgb(${150 + rnd() * 30},${145 + rnd() * 25},${125 + rnd() * 20})` : `rgb(${195 + rnd() * 40},${165 + rnd() * 35},${105 + rnd() * 35})`;
        x.lineWidth = 1.2 + rnd() * 1.6; x.beginPath(); x.moveTo(bx, S - 1);
        x.quadraticCurveTo(bx + Math.cos(a) * len * 0.5, S - 1 + Math.sin(a) * len * 0.5, bx + Math.cos(a + cv2) * len, S - 1 + Math.sin(a + cv2) * len); x.stroke();
      }
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  };
  const cardGeo = (n, w, h) => {                                        // n crossed cards, base at y 0
    const gs = []; for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); g.rotateY(i * Math.PI / n); gs.push(g); }
    const out = new THREE.BufferGeometry(), pos = [], nor = [], uv = [], idx = []; let off = 0;
    for (const g of gs) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); for (const i of g.index.array) idx.push(i + off); off += g.attributes.position.count; }
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(idx);
    return out;
  };
  const types = [];
  const addType = (name, geo, mat, src, stride, filter, far, sizeOf) => {
    const list = []; for (let i = 0; i < src.length; i += stride) if (filter(src, i)) list.push(i);
    const max = Math.min(list.length, opts.maxInst || 6000) * (name === 'bush' ? 2 : 1);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, max)); mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'desert:' + name;
    mesh.renderOrder = name === 'grass' || name === 'bush' ? -2 : -3;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh);
    // the matrices, once
    const M = new Float32Array(list.length * 16), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    list.forEach((i, k) => {
      const sc = src[i + 3], tilt = name.startsWith('rock') ? src[i + 5] : 0; p.set(src[i], src[i + 1], src[i + 2]); e.set(tilt, src[i + 4], tilt * 0.6); q.setFromEuler(e);
      sizeOf(s, sc, src, i); if (name.startsWith('rock')) p.y -= sc * 0.18; m.compose(p, q, s); m.toArray(M, k * 16);
    });
    // buckets of GC m cells (list order inside each): fill() visits only the cells in reach and in view
    const nc = Math.ceil(B.SIZE / GC), cnt = new Int32Array(nc * nc + 1), cyLo = new Float32Array(nc * nc).fill(1e9), cyHi = new Float32Array(nc * nc).fill(-1e9), cr = new Float32Array(nc * nc);
    const cellOf = (i) => clamp(Math.floor((src[i + 2] + HALF) / GC), 0, nc - 1) * nc + clamp(Math.floor((src[i] + HALF) / GC), 0, nc - 1);
    for (const i of list) cnt[cellOf(i) + 1]++;
    for (let c = 0; c < nc * nc; c++) cnt[c + 1] += cnt[c];
    const at = cnt.slice(0, nc * nc), ord = new Int32Array(list.length);
    list.forEach((i, k) => { const c = cellOf(i); ord[at[c]++] = k; const y = src[i + 1], sc = src[i + 3]; if (y - sc < cyLo[c]) cyLo[c] = y - sc; if (y + sc * 2 > cyHi[c]) cyHi[c] = y + sc * 2; if (sc > cr[c]) cr[c] = sc; });
    types.push({ name, mesh, list, src, M, far: far * (xr ? 0.7 : 1), max, nc, cnt, ord, cyLo, cyHi, cr, isRock: name.startsWith('rock'), isGrass: name === 'grass' });
  };
  const GC = 64;
  const rocks = B.rocks, bushes = B.bushes, grass = B.grass;
  for (let sh = 0; sh < 4; sh++) addType('rock' + sh, rockGeo(sh + 1), scatterMat(0), rocks, 8, (a, i) => a[i + 6] === sh, 900, (s, sc) => s.setScalar(sc));
  const tBush = cardTex(1), tGrass = cardTex(2);
  addType('bush', cardGeo(3, 2.2, 1.7), scatterMat(1, tBush), bushes, 8, (a, i) => a[i + 5] === 0 || a[i + 5] === 1, opts.bushFar || 340, (s, sc, a, i) => s.set(sc, sc * (0.85 + 0.3 * ((a[i] * 7.31) % 1)), sc));   // both variants were the same cards: one draw
  addType('grass', cardGeo(2, 1.1, 0.75), scatterMat(1, tGrass), grass, 8, () => true, opts.grassFar || 130, (s, sc) => s.setScalar(sc));
  // pebbles: small stones round the camera, from a hash per 3 m cell (nothing stored), refilled as you move
  // two meshes: pebbles over ~22 px keep 80 faces, smaller ones 20 (the same shape and chips; a quarter of the vertices)
  const pebMax = xr ? 450 : 1000, pebGeo = rockGeo(9), pebMat = scatterMat(0), pebMesh = new THREE.InstancedMesh(pebGeo, pebMat, pebMax), pebFar = new THREE.InstancedMesh(rockGeo(9, 0, pebGeo.userData.planes), pebMat, pebMax);
  for (const m of [pebMesh, pebFar]) { m.count = 0; m.frustumCulled = false; m.renderOrder = -3; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  pebMesh.name = 'desert:pebbles'; pebFar.name = 'desert:pebblesFar';
  const pebAt = { x: 1e9, z: 1e9 }, _pm2 = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _ps = new THREE.Vector3(), _pp = new THREE.Vector3();
  const hash2 = (i, j, k) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function pebFill(c) {
    const CS = 3, R = xr ? 26 : 38, ci = Math.floor(c.x / CS), cj = Math.floor(c.z / CS), rc = Math.ceil(R / CS); let n = 0;
    const arr = pebMesh.instanceMatrix.array, arf = pebFar.instanceMatrix.array, st = B.SIZE / TX, pxK = 771 * zoomK * 2; let nf = 0;
    for (let j = -rc; j <= rc && n < pebMax; j++) for (let i = -rc; i <= rc && n < pebMax; i++) {
      const gi = ci + i, gj = cj + j, cx = (gi + 0.5) * CS, cz = (gj + 0.5) * CS; if ((cx - c.x) ** 2 + (cz - c.z) ** 2 > R * R) continue;
      const ti = clamp(Math.floor((cx + HALF) / st), 0, TX - 1), tj = clamp(Math.floor((cz + HALF) / st), 0, TX - 1), o = (tj * TX + ti) * 4;
      const grav = B.SPL[o + 1] / 255, rock = B.ALB[o + 3] / 255, sand = B.SPL[o] / 255, k = Math.round(1 + grav * 7 + rock * 5 + sand * 0.5 - B.SPL[o + 3] / 255 * 2);
      for (let q = 0; q < k && n < pebMax; q++) {
        const x = gi * CS + hash2(gi, gj, q * 3) * CS, z = gj * CS + hash2(gi, gj, q * 3 + 1) * CS, sc = 0.035 + Math.pow(hash2(gi, gj, q * 3 + 2), 3) * (0.12 + rock * 0.25);
        if (buildings.length && keepOut(x, z)) continue;                // never inside a building
        _pp.set(x, heightAt(x, z) - sc * 0.15, z); _pe.set((hash2(gi, q, 7) - 0.5) * 0.8, hash2(gj, q, 9) * 6.28, 0); _pq.setFromEuler(_pe); _ps.set(sc * (0.8 + 0.5 * hash2(q, gi, 11)), sc, sc);
        _pm2.compose(_pp, _pq, _ps);
        const near = sc * pxK > 22 * Math.hypot(x - c.x, z - c.z);       // its size on screen (1080 lines; scaled by the zoom)
        if (near) _pm2.toArray(arr, (n - nf) * 16); else { _pm2.toArray(arf, nf * 16); nf++; }
        n++;
      }
    }
    for (const [m, k] of [[pebMesh, n - nf], [pebFar, nf]]) { m.count = k; if (k) { const im = m.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, k * 16); im.needsUpdate = true; } }
  }
  // shadow decals for what is near: a soft dark ellipse stretched away from the sun, laid on the ground (vertex heights)
  const decN = 3000;
  const decGeo = new THREE.InstancedBufferGeometry();
  { const g = new THREE.PlaneGeometry(1, 1, 4, 4); g.rotateX(-Math.PI / 2); decGeo.setIndex(g.index); decGeo.setAttribute('position', g.attributes.position); decGeo.setAttribute('uv', g.attributes.uv); }
  const decAttr = new THREE.InstancedBufferAttribute(new Float32Array(decN * 4), 4); decAttr.setUsage(THREE.DynamicDrawUsage); decGeo.setAttribute('aDec', decAttr); decGeo.instanceCount = 0;
  const sunAz = Math.atan2(sun.x, sun.z), tanEl = sun.y / Math.hypot(sun.x, sun.z);
  const decMat = new THREE.ShaderMaterial({
    uniforms: share({ uNL: { value: tNL }, uAz: { value: new THREE.Vector2(-Math.sin(sunAz), -Math.cos(sunAz)) } }),
    vertexShader: `precision highp float; ${HEIGHT_GLSL}
      attribute vec4 aDec; uniform vec2 uAz; uniform vec3 uCam; varying vec2 vUv; varying vec3 vW; varying float vK;
      void main() {
        // aDec: x, z, width, length (m); the long axis points away from the sun; it starts a little behind the object
        vec2 ax = uAz, sd = vec2(-ax.y, ax.x);
        vec2 p = aDec.xy + sd * position.x * aDec.z + ax * (position.z + 0.5) * aDec.w - ax * aDec.z * 0.35;
        float h = hAt(p) + 0.03;
        vW = vec3(p.x, h, p.y); vUv = uv; vK = 1.0 - smoothstep(60.0, 130.0, distance(vW, uCam));
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `precision highp float; uniform sampler2D uNL; varying vec2 vUv; varying vec3 vW; varying float vK;
      void main() {
        vec2 q = vUv * 2.0 - 1.0; q.y = q.y * 1.0;
        float e = 1.0 - smoothstep(0.35, 1.0, length(q));
        float lit = texture(uNL, (vW.xz + ${HALF}.0) / ${B.SIZE}.0).b;        // no extra shadow where the land already shades
        float a = e * 0.55 * lit * vK;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vec3(1.0 - a), 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4
  });
  const decals = new THREE.Mesh(decGeo, decMat); decals.frustumCulled = false; decals.renderOrder = 1; decals.name = 'desertShadows'; group.add(decals);

  // ---------------- outposts (phase 2): a building on each pad, its front toward the other pad. Drawn with the game's own room
  // materials when the page passes them (opts.outpost.mats: wall paint, lower band, floor finish, ceiling tiles, outside concrete, pressed
  // steel; each reads an aDs attribute: x = the sun seen from that vertex, y = how much of the sky / ground it sees, baked here from the
  // building's boxes, so the sun never shines through a wall and inside is darker than outside); a plain fallback for the preview page.
  const buildings = [];
  if (opts.buildings !== false && B.pads && B.pads.length >= 2) {
    const OP = opts.outpost || {}, plan = outpostPlan(OP.door), occ = plan.S.filter((s) => s.occ), small = lowMem || xr;
    let mats = OP.mats;
    if (!mats) {
      const tx = obTextures(THREE, aniso, 256), sm = (t, c) => new THREE.MeshStandardMaterial({ map: t, color: c, roughness: 0.9 });
      mats = { wall: sm(tx.w, 0xd8d4cc), lower: sm(tx.w, 0x8a8f94), floor: sm(tx.f, 0xffffff), ceil: sm(tx.w, 0xeeeeee), ext: sm(tx.w, 0xffffff), trim: sm(tx.s, 0xffffff) };
    }
    const TILE = Object.assign({ wall: 1.5, lower: 1.5, floor: 2.0, ceil: 1.2, ext: 1.5, trim: 0.8 }, OP.tile || {}), dado = OP.dado || 1.2;
    const SEG = small ? 0.9 : 0.6, NR = small ? 8 : 10, hitK = 0.3, slots = Object.keys(TILE), F0 = plan.F0, F1 = plan.F1, IU = plan.IU, IV = plan.IV, roof = plan.O.roof;
    const dirCache = new Map(), dirsOf = (nx, ny, nz) => { const k = `${nx.toFixed(2)},${ny.toFixed(2)},${nz.toFixed(2)}`; let d = dirCache.get(k); if (!d) dirCache.set(k, d = obDirs([nx, ny, nz], NR)); return d; };
    const indAt = (x, y, z, nx, ny, nz) => {                                // the share of the sky and the ground a point sees (inside: the room's bounce)
      const D = dirsOf(nx, ny, nz), ox = x + nx * 0.01, oy = y + ny * 0.01, oz = z + nz * 0.01; let e = 0;
      for (const d of D) e += obHit(occ, ox, oy, oz, d[0], d[1], d[2], 40) ? hitK : 1;
      return e / D.length;
    };
    const obKey = `${SEG}|${NR}|${JSON.stringify(TILE)}|${dado}|${JSON.stringify(OP.door || null)}`;   // the geometry and its sky light: once a session
    let ST = OB_CACHE.get(obKey);
    const Q = {}; for (const k of slots) Q[k] = { p: [], n: [], uv: [], ind: [], i: [] };
    const emit = (slot, ox, oy, oz, ax, ay, az, la, bx, by, bz, lb, nx, ny, nz) => {   // a face as a grid (the light varies across it)
      const q = Q[slot], na = Math.max(1, Math.ceil(la / SEG - 1e-6)), nb = Math.max(1, Math.ceil(lb / SEG - 1e-6)), base = q.p.length / 3, T = TILE[slot];
      const anx = Math.abs(nx), anz = Math.abs(nz), any = Math.abs(ny);
      for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
        const fa = la * i / na, fb = lb * j / nb, x = ox + ax * fa + bx * fb, y = oy + ay * fa + by * fb, z = oz + az * fa + bz * fb;
        q.p.push(x, y, z); q.n.push(nx, ny, nz);
        if (any >= anx && any >= anz) q.uv.push(x / T, z / T); else if (anx >= anz) q.uv.push(z / T, y / T); else q.uv.push(x / T, y / T);
        q.ind.push(indAt(x, y, z, nx, ny, nz));
      }
      for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const a = base + j * (na + 1) + i, b = a + 1, c = a + na + 1, d = c + 1; q.i.push(a, b, d, a, d, c); }
    };
    const inside = (x, y, z) => Math.abs(x) <= IU + 1e-3 && Math.abs(z) <= IV + 1e-3 && y >= F0 - 0.6 && y <= roof + 1e-3;
    const cuts = [F0, F0 + dado, F1, F1 + dado];
    const vert = (sb, ox, oz, ax, az, la, nx, nz, cx, cz) => {             // a vertical face: interior paint split at the dado on each floor
      const inn = sb.m === 'w' && inside(cx, (sb.y0 + sb.y1) / 2, cz), ys = [sb.y0];
      if (inn) for (const c of cuts) if (c > sb.y0 + 1e-4 && c < sb.y1 - 1e-4) ys.push(c);
      ys.push(sb.y1);
      for (let k = 0; k < ys.length - 1; k++) {
        const ya = ys[k], yb = ys[k + 1], ym = (ya + yb) / 2;
        if (inn && yb <= F0 + 1e-3) continue;                               // under the ground slab
        if (!inn && sb.m === 'w' && yb <= 0.01 && ya < -0.4) continue;      // in the ground
        const slot = sb.m === 's' ? 'trim' : sb.m === 'f' ? 'floor' : !inn ? 'ext' : ((ym >= F0 && ym <= F0 + dado) || (ym >= F1 && ym <= F1 + dado)) ? 'lower' : 'wall';
        emit(slot, ox, ya, oz, ax, 0, az, la, 0, 1, 0, yb - ya, nx, 0, nz);
      }
    };
    if (!ST) for (const sb of plan.S) {
      const { x0, x1, y0, y1, z0, z1 } = sb, dx = x1 - x0, dz = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      vert(sb, x1, z1, 0, -1, dz, 1, 0, x1, cz); vert(sb, x0, z0, 0, 1, dz, -1, 0, x0, cz);
      vert(sb, x0, z1, 1, 0, dx, 0, 1, cx, z1); vert(sb, x1, z0, -1, 0, dx, 0, -1, cx, z0);
      const up = sb.m === 's' ? 'trim' : sb.m === 'f' ? 'floor' : inside(cx, y1, cz) ? 'lower' : 'ext';
      emit(up, x0, y1, z1, 1, 0, 0, dx, 0, 0, -1, dz, 0, 1, 0);
      if (sb.m !== 'f' && y0 > -0.4) emit(sb.m === 's' ? 'trim' : !inside(cx, y0, cz) ? 'ext' : dx > 1.5 && dz > 1.5 ? 'ceil' : 'wall', x0, y0, z0, 1, 0, 0, dx, 0, 0, 1, dz, 0, -1, 0);   // ceiling tiles under the slabs and the roof
    }
    if (!ST) for (const x of plan.X) {                                       // the sloped handrail (light from beside it)
      const g = new THREE.BoxGeometry(0.04, 0.045, x.len); g.rotateX(-x.ang); g.translate(x.u, x.y, x.v);
      const P = g.attributes.position.array, Nn = g.attributes.normal.array, I = g.index.array, q = Q.trim, base = q.p.length / 3, k0 = indAt(x.u + 0.05, x.y, x.v, 1, 0, 0);
      for (let i = 0; i < P.length; i += 3) { q.p.push(P[i], P[i + 1], P[i + 2]); q.n.push(Nn[i], Nn[i + 1], Nn[i + 2]); q.uv.push(P[i + 2] / TILE.trim, P[i + 1] / TILE.trim); q.ind.push(k0); }
      for (const i of I) q.i.push(base + i);
      g.dispose();
    }
    if (!ST) { ST = {}; OB_CACHE.set(obKey, ST); }
    for (const k of slots) { const q = Q[k]; if (q.i.length) ST[k] = { p: new Float32Array(q.p), n: new Float32Array(q.n), uv: new THREE.Float32BufferAttribute(q.uv, 2), ind: new Float32Array(q.ind), idx: new THREE.Uint32BufferAttribute(q.i, 1), nv: q.p.length / 3 }; }
    const sky8 = []; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, e = k & 1 ? 0.35 : 0.9; sky8.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]); }
    const TR = OP.troffer;                                                   // the room kit's troffer (housing + glowing diffuser), when given
    B.pads.slice(0, 2).forEach((pd, k) => {
      const ot = B.pads[1 - k], ddx = ot.x - pd.x, ddz = ot.z - pd.z, dl = Math.hypot(ddx, ddz) || 1, ux = ddx / dl, uz = ddz / dl;
      const th = Math.atan2(-uz, ux), c = Math.cos(th), s = Math.sin(th), by = pd.y;   // local +u -> map (c, -s): toward the other pad
      const sL = [sun.x * c - sun.z * s, sun.y, sun.x * s + sun.z * c];
      const sunAt = (x, y, z, nx, ny, nz) => (nx * sL[0] + ny * sL[1] + nz * sL[2] > 0 && !obHit(occ, x + nx * 0.01, y + ny * 0.01, z + nz * 0.01, sL[0], sL[1], sL[2], 80) ? 1 : 0);
      const meshes = [];
      const toMapGeo = (pos, nor, nv) => {
        const wp = new Float32Array(nv * 3), wn = new Float32Array(nv * 3);
        for (let i = 0; i < nv; i++) {
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], nx = nor[i * 3], nz = nor[i * 3 + 2];
          wp[i * 3] = pd.x + c * x + s * z; wp[i * 3 + 1] = by + y; wp[i * 3 + 2] = pd.z - s * x + c * z;
          wn[i * 3] = c * nx + s * nz; wn[i * 3 + 1] = nor[i * 3 + 1]; wn[i * 3 + 2] = -s * nx + c * nz;
        }
        return [wp, wn];
      };
      const addMesh = (geo, mat, name) => {
        geo.computeBoundingSphere(); geo.computeBoundingBox();
        const m = new THREE.Mesh(geo, mat); m.name = name; m.renderOrder = -5; m.castShadow = m.receiveShadow = false; group.add(m); meshes.push(m); return m;
      };
      for (const sl of slots) {
        const L = ST[sl]; if (!L) continue;
        const [wp, wn] = toMapGeo(L.p, L.n, L.nv), ds = new Float32Array(L.nv * 2);
        for (let i = 0; i < L.nv; i++) { ds[i * 2] = sunAt(L.p[i * 3], L.p[i * 3 + 1], L.p[i * 3 + 2], L.n[i * 3], L.n[i * 3 + 1], L.n[i * 3 + 2]); ds[i * 2 + 1] = L.ind[i]; }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(wp, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(wn, 3)); geo.setAttribute('uv', L.uv);
        geo.setAttribute('aDs', new THREE.BufferAttribute(ds, 2)); geo.setIndex(L.idx);
        addMesh(geo, mats[sl], `desertOutpost${k}:${sl}`);
      }
      if (TR && TR.housing && TR.diffuser) {                                 // the ceiling fittings (two a room), merged per material
        const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(1, 1, 1);
        for (const [src, mat, dy, rx] of [[TR.housing, TR.hMat, -0.012, 0], [TR.diffuser, TR.dMat, -0.0385, Math.PI / 2]]) {
          const P = [], Nn = [], U2 = [], I = [];
          for (const t of plan.troffers) {
            const g = src.clone(); g.applyMatrix4(m4.compose(v4.set(t.u, t.y + dy, t.v), q4.setFromEuler(e4.set(rx, 0, 0)), s4));
            const base = P.length / 3, pa = g.attributes.position.array, na = g.attributes.normal.array, ua = g.attributes.uv ? g.attributes.uv.array : null;
            for (let i = 0; i < pa.length; i++) { P.push(pa[i]); Nn.push(na[i]); }
            if (ua) for (let i = 0; i < ua.length; i++) U2.push(ua[i]); else for (let i = 0; i < pa.length / 3; i++) U2.push(0, 0);
            if (g.index) for (const i of g.index.array) I.push(base + i); else for (let i = 0; i < pa.length / 3; i++) I.push(base + i);
            g.dispose();
          }
          const nv = P.length / 3, [wp, wn] = toMapGeo(P, Nn, nv), geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(wp, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(wn, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U2, 2)); geo.setIndex(I);
          addMesh(geo, mat, `desertOutpost${k}:troffer`);
        }
      }
      const St = OUTPOST.stair;
      buildings.push({
        k, x: pd.x, z: pd.z, y: by, theta: th, c, s, ux, uz, yaw: Math.atan2(-ux, -uz), plan, F0, F1, inU: IU, inV: IV, spot: OUTPOST, meshes, sunL: sL,
        toLocal: (mx, mz, out) => { const du = mx - pd.x, dz = mz - pd.z; out.x = c * du - s * dz; out.y = s * du + c * dz; return out; },   // (u, v) in out.x, out.y
        toMap: (u, v, out) => { out.x = pd.x + c * u + s * v; out.y = pd.z - s * u + c * v; return out; },
        floorAt: (u, v, hint) => {                                       // the floor (over the pad's height) under (u, v); hint: the floor you were on
          if (u >= St.u0 - 0.05 && u <= St.u1 + 0.05 && v >= St.v0 && v <= St.v1) return F0 + (F1 - F0) * clamp((v - St.v0) / (St.v1 - St.v0), 0, 1);
          return hint > (F0 + F1) / 2 ? F1 : F0;
        },
        lightAt: (u, y, v, nx, ny, nz) => [sunAt(u, y, v, nx, ny, nz), indAt(u, y, v, nx, ny, nz)],   // a local point and normal: [sun, sky share] (aDs)
        sunVis: (mx, my, mz) => { const du = mx - pd.x, dz = mz - pd.z; return obHit(occ, c * du - s * dz, my - by, s * du + c * dz, sL[0], sL[1], sL[2], 80) ? 0 : 1; },
        skyVis: (mx, my, mz) => { const du = mx - pd.x, dz = mz - pd.z, u = c * du - s * dz, v = s * du + c * dz, y = my - by; let n = 0; for (const d of sky8) if (!obHit(occ, u, y, v, d[0], d[1], d[2], 60)) n++; return n / sky8.length; }
      });
    });
  }
  const keepOut = (x, z) => {                                              // inside a building (pebbles are made on the fly, not baked)
    for (const b of buildings) { const du = x - b.x, dz = z - b.z; if (Math.abs(b.c * du - b.s * dz) < OUTPOST.OU + 0.6 && Math.abs(b.s * du + b.c * dz) < OUTPOST.OV + 0.6) return true; }
    return false;
  };

  // ---------------- per frame
  const _c = new THREE.Vector3(), _s = new THREE.Sphere(), lastFill = { t: -1, x: 1e9, z: 1e9, qx: 0, qz: 0 };
  const _dir = new THREE.Vector3();
  function fill(c) {                                                       // scatter near the camera and in view
    let dn = 0; const da = decAttr.array;
    const mw = group.matrixWorld.elements, ox = mw[12], oy = mw[13], oz = mw[14];   // the map is only moved (never turned or scaled)
    for (const T of types) {
      let n = 0; const far = T.far * zoomK, far2 = far * far, arr = T.mesh.instanceMatrix.array, isRock = T.isRock, isGrass = T.isGrass, nc = T.nc, src = T.src;
      const reach = isRock ? Math.min(far, (140 + 6 * 420) * zoomK) : far;
      const c0 = clamp(Math.floor((c.x - reach + HALF) / GC), 0, nc - 1), c1 = clamp(Math.floor((c.x + reach + HALF) / GC), 0, nc - 1);
      const r0 = clamp(Math.floor((c.z - reach + HALF) / GC), 0, nc - 1), r1 = clamp(Math.floor((c.z + reach + HALF) / GC), 0, nc - 1);
      for (let r = r0; r <= r1 && n < T.max; r++) for (let q = c0; q <= c1 && n < T.max; q++) {
        const ci = r * nc + q, a = T.cnt[ci], b = T.cnt[ci + 1]; if (a === b) continue;
        const x0 = -HALF + q * GC, z0 = -HALF + r * GC, ex = Math.max(x0 - c.x, 0, c.x - x0 - GC), ez = Math.max(z0 - c.z, 0, c.z - z0 - GC);
        if (ex * ex + ez * ez > far2) continue;                         // the whole cell out of reach
        const pad = T.cr[ci] * 2.6;
        _box.min.set(x0 - pad + ox, T.cyLo[ci] - pad + oy, z0 - pad + oz); _box.max.set(x0 + GC + pad + ox, T.cyHi[ci] + pad + oy, z0 + GC + pad + oz);
        if (!_fr.intersectsBox(_box)) continue;                         // the whole cell out of view
        for (let o2 = a; o2 < b && n < T.max; o2++) {
          const k = T.ord[o2], i = T.list[k], x = src[i], z = src[i + 2], sc = src[i + 3], dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz;
          const lim = isRock ? Math.min(far2, Math.pow((140 + sc * 420) * zoomK, 2)) : far2;
          if (d2 > lim) continue;
          _s.center.set(x + ox, src[i + 1] + sc + oy, z + oz); _s.radius = sc * 2.6;
          if (!_fr.intersectsSphere(_s)) continue;
          { const Mm = T.M, s0 = k * 16, d0 = n * 16; for (let e = 0; e < 16; e++) arr[d0 + e] = Mm[s0 + e]; } n++;   // (no view object per instance)
          if (dn < decN && d2 < 130 * 130 && !isGrass) {
            const hgt = isRock ? sc * 0.9 : sc * 1.5, wd = isRock ? sc * 1.9 : sc * 1.6, ln = Math.min(hgt / tanEl, 12) + wd * 0.5;
            const o = dn * 4; da[o] = x; da[o + 1] = z; da[o + 2] = wd; da[o + 3] = ln; dn++;
          }
        }
      }
      const im = T.mesh.instanceMatrix; T.mesh.count = n;
      if (n) { im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true; }   // only the part in use goes to the GPU
    }
    decGeo.instanceCount = dn; if (dn) { decAttr.clearUpdateRanges(); decAttr.addUpdateRange(0, dn * 4); decAttr.needsUpdate = true; }
  }
  function update(camera) {
    group.updateMatrixWorld();
    _inv.copy(group.matrixWorld).invert();
    camera.getWorldPosition(_c); _cl.copy(_c).applyMatrix4(_inv);       // camera in the map's frame
    U.uCam.value.copy(_cl);
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    zoomK = clamp(camera.projectionMatrix.elements[5] / 1.428, 1, 14);   // cot(fov / 2) against a 70 degree view
    U.uZoom.value = zoomK;
    nCount = 0; select(LEVELS - 1, 0, 0, _cl);
    pg.instanceCount = nCount; nodeAttr.needsUpdate = true; nodeAttr.clearUpdateRanges(); nodeAttr.addUpdateRange(0, nCount * 4);
    camera.getWorldDirection(_dir);
    const now = performance.now();
    if (zoomK !== lastFill.k || now - lastFill.t > 250 || Math.hypot(_cl.x - lastFill.x, _cl.z - lastFill.z) > 8 || Math.abs(_dir.x - lastFill.qx) + Math.abs(_dir.z - lastFill.qz) > 0.25) {
      lastFill.k = zoomK; lastFill.t = now; lastFill.x = _cl.x; lastFill.z = _cl.z; lastFill.qx = _dir.x; lastFill.qz = _dir.z;
      fill(_cl);
    }
    if (Math.hypot(_cl.x - pebAt.x, _cl.z - pebAt.z) > 2.5 || zoomK !== pebAt.k) { pebAt.x = _cl.x; pebAt.z = _cl.z; pebAt.k = zoomK; pebFill(_cl); }
    return nCount;
  }
  // ---------------- queries (the map's own frame)
  const heightAt = (x, z) => {                                             // the same triangles as the near terrain mesh
    const fx = clamp((x + HALF) / CELL, 0, N - 1.0001), fz = clamp((z + HALF) / CELL, 0, N - 1.0001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const a = B.H[k], b = B.H[k + 1], c = B.H[k + N], d = B.H[k + N + 1];
    if ((i + j) & 1) return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    return u > v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u;
  };
  function dispose() {
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !(o.material.userData && o.material.userData.keep)) { for (const k in o.material.uniforms || {}) { const v = o.material.uniforms[k].value; if (v && v.isTexture) v.dispose(); } o.material.dispose(); } });
    for (const t of [tH, tAlb, tSpl, tNL, tDet, tBush, tGrass]) t.dispose();
  }
  return { group, update, heightAt, uniforms: U, bake: B, sun, pads: B.pads, buildings, terrain, dispose, stats: () => ({ nodes: nCount, tris: nCount * G * G * 2, inst: types.map((t) => [t.name, t.mesh.count]), dec: decGeo.instanceCount }) };
}
