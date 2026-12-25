// The interstate as it is seen and hit (biome 'interstate'): pavement, paint, bridges, guard rails, signs, from the network of
// src/gen/highway.js and the lists of src/gen/highwayPlan.js. Everything is built once and merged by TILE and material.
import * as THREE from 'three';
import { set } from '../render/assets.js';
import { U, noiseTex, ROAD_BIAS } from '../render/materials.js';
import { netHits, netDeckY, deckAt, DECK_D } from '../gen/highway.js';
import { height } from '../gen/terrain.js';
import { Walls } from './walls.js';
import { LOOK } from '../render/look.js';
import { LAMPS, LAMP_GLSL, LUX } from '../render/lamps.js';
import { planPaint, planRails, planPiers, planSigns, planLights, planReflectors, planStalls, spot } from '../gen/highwayPlan.js';

const TILE = 384, DS = 2, V3 = THREE.Vector3;
const lerp = (a, i, t) => a[i] + (a[i + 1] - a[i]) * t;

// growing vertex lists of one mesh: attributes by name, positions relative to the tile
class Buf {
  constructor(sizes) { this.s = sizes; this.a = {}; for (const k in sizes) this.a[k] = []; this.i = []; this.n = 0; }
  v(o) { for (const k in this.s) { const x = o[k]; if (this.s[k] === 1) this.a[k].push(x); else for (let j = 0; j < this.s[k]; j++) this.a[k].push(x[j]); } return this.n++; }
  geo() { const g = new THREE.BufferGeometry(); for (const k in this.s) g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], this.s[k])); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
class Tiles {
  constructor(sizes) { this.sizes = sizes; this.m = new Map(); }
  at(x, z) { const cx = Math.floor(x / TILE), cz = Math.floor(z / TILE), k = cx + ',' + cz; let t = this.m.get(k); if (!t) this.m.set(k, t = { ox: (cx + 0.5) * TILE, oz: (cz + 0.5) * TILE, b: new Buf(this.sizes) }); return t; }
  meshes(mat, f) { return [...this.m.values()].filter(t => t.b.i.length).map(t => { const m = f(t.b.geo(), mat); m.position.set(t.ox, 0, t.oz); t.mesh = m; return m; }); }
}

// ---- pavement ------------------------------------------------------------------------------------------------------------
// Rows across every road; what a road of lower id covers is cut off along that road's edge, so no two pavements lie on each
// other. aL: (d, s, left edge line, right edge line); aK: (deck, two-way, half width); aT: travel direction.
const PAVE = { position: 3, normal: 3, aL: 4, aK: 3, aT: 2, aG: 1 };
// lux on the ground from street lights near by (cobra heads, 14 klm: about 25 lx underneath)
const lit = (lamps, x, y, z) => { let e = 0; for (const l of lamps) { const dx = l.hx - x, dz = l.hz - z, q = dx * dx + dz * dz; if (q > 2500) continue; const h = Math.max(2, l.y + l.h - y), c = h / Math.sqrt(q + h * h); e += 3600 * c * c * c / (h * h) * Math.min(1, c * 1.6); } return e; };
function pavement(r, lamps) {
  const T = new Tiles(PAVE), H = r.net.hits;
  r.net.roads.forEach((R, id) => {
    const ramp = R.kind === 'loop' || R.kind === 'outer' || R.kind === 'turn' || R.kind === 'xover', cross = R.kind === 'cross', st = ramp || cross ? 1 : 2, cols = cross ? [-1, -0.5, 0, 0.5, 1] : [-1, -1 / 3, 1 / 3, 1];
    // the lanes as worn: a lane of another road on the shoulder counts as this road's own
    const row = i => {
      const hw = r.width[i] / 2, c = Math.cos(r.heading[i]), s = Math.sin(r.heading[i]), sl = [r.pl[i], r.pr[i]];
      if (!r.deck[i] && !cross) for (const q of [0, 1]) { const d = sl[q] + (q ? 0.12 : -0.12), [x, z] = spot(r, i, d), n = netHits(r, x, z); for (let j = 0; j < n; j++) { const h = H[j]; if (h.id === id || h.deck || h.e > 0 || Math.cos(r.heading[h.i] - r.heading[i]) < 0.9) continue; const a = lerp(r.pl, h.i, h.t), b = lerp(r.pr, h.i, h.t); if (h.d > a && h.d < b) { sl[q] += q ? b - h.d + 0.12 : a - h.d - 0.12; break; } } }
      return cols.map(f => { const d = f * hw, [x, z] = spot(r, i, d); let y = netDeckY(r, Math.min(i, R.b - 1), i === R.b ? 1 : 0, d), cov = -9;
        if (!r.deck[i]) { const n = netHits(r, x, z); for (let j = 0; j < n; j++) { const h = H[j]; if (h.id >= id || h.deck) continue; cov = Math.max(cov, -h.e); } }
        const g = r.bank[i] - Math.sign(d) * r.crown[i], a = Math.max(R.a, i - 1), b = Math.min(R.b, i + 1), gl = (r.y[b] - r.y[a]) / ((b - a) * DS), nl = Math.hypot(g, 1, gl);
        return { p: [x, y, z], n: [(-c * gl + s * g) / nl, 1 / nl, (-s * gl - c * g) / nl], L: [d, (i - R.a) * DS, sl[0], sl[1]], K: [r.deck[i] ? 1 : 0, cross ? 1 : 0, hw], T: [c, s], G: lamps.length ? lit(lamps, x, y, z) : 0, cov }; });
    };
    let A = row(R.a);
    for (let i = R.a; i < R.b; i += st) {
      const B = row(Math.min(R.b, i + st)), t = T.at(A[1].p[0], A[1].p[2]), b = t.b, memo = new Map();
      const put = v => { let k = memo.get(v); if (k === undefined) memo.set(v, k = b.v({ position: [v.p[0] - t.ox, v.p[1], v.p[2] - t.oz], normal: v.n, aL: v.L, aK: v.K, aT: v.T, aG: v.G })); return k; };
      const cut = (u, v) => { const f = (0.02 - u.cov) / (v.cov - u.cov), m = (p, q) => p.map((x, j) => x + (q[j] - x) * f); return { p: m(u.p, v.p), n: m(u.n, v.n), L: m(u.L, v.L), K: m(u.K, v.K), T: m(u.T, v.T), G: u.G + (v.G - u.G) * f, cov: 0.02 }; };
      const tri = (...q) => { const o = []; for (let j = 0; j < 3; j++) { const u = q[j], v = q[(j + 1) % 3], a = u.cov <= 0.02, c = v.cov <= 0.02; if (a) o.push(u); if (a !== c) o.push(cut(u, v)); } for (let j = 2; j < o.length; j++) b.i.push(put(o[0]), put(o[j - 1]), put(o[j])); };
      for (let c = 0; c < cols.length - 1; c++) { tri(A[c], A[c + 1], B[c]); tri(A[c + 1], B[c + 1], B[c]); }
      A = B;
    }
  });
  return T;
}
const SH_NOISE = /* glsl */`uniform sampler2D tNz; float hs1(float x) { return fract(sin(x * 127.1) * 43758.5453); }\n`;
function paveMaterial() {
  const a = set('worn_asphalt'), m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: ROAD_BIAS });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uWet: U.uWet, uSnow: U.uSnow, tA: { value: a.diff }, tAN: { value: a.nor }, tNz: { value: noiseTex() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aG; varying float vG; attribute vec4 aL; attribute vec3 aK; attribute vec2 aT; varying vec4 vL; varying vec3 vK; varying vec2 vT; varying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aG; vL = aL; vK = aK; vT = aT; vP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet, uSnow; uniform sampler2D tA, tAN; varying float vG; varying vec4 vL; varying vec3 vK; varying vec2 vT; varying vec3 vP;\nvec3 hN; float hR;\n' + SH_NOISE)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      {
        float d = vL.x, s = vL.y, dist = length(vP - cameraPosition), px = max(fwidth(d), 1e-4), ps = max(fwidth(s), 1e-4), deck = step(.5, vK.x);
        vec2 uv = vec2(d, s), wp = vP.xz;
        // breakup: tens of metres (paving days, patches), metres (stains drawn out along the travel), and the stone itself
        vec4 nL = texture2D(tNz, wp * .0061), nS = texture2D(tNz, uv * vec2(.19, .011) + .31), nF = texture2D(tNz, uv * vec2(.33, .27));
        vec3 t1 = texture2D(tA, uv / 1.3).rgb, t2 = texture2D(tA, mat2(.8, -.6, .6, .8) * uv / 2.9 + .37).rgb;
        float tl = dot(mix(t1, t2, .4), vec3(.33)), grain = clamp(tl / .05, .45, 1.9);
        // lanes: wheel paths 0.9 m either side of the lane's middle, polished; oil and rubber between them
        float two = step(.5, vK.y), dl = two > .5 ? abs(d) - 1.2 : d - vL.z, wide = two > .5 ? vL.w - 1.2 : vL.w - vL.z, ln = clamp(floor(dl / 3.7), 0., 4.);
        float x = min(3.7, wide) * .5; x = dl - ln * 3.7 - x; x += (nS.g - .5) * .28;
        float inL = smoothstep(-.1, .25, dl) * smoothstep(-.1, .25, wide - dl), wh = exp(-(abs(x) - .9) * (abs(x) - .9) * 7.7) * inL, oil = exp(-x * x * 5.7) * inL;
        float shd = 1. - inL;
        vec3 asp = vec3(.112, .110, .106) * mix(.78, 1.2, nL.r) * mix(.9, 1.1, nS.r);
        asp *= mix(1., .86, shd * smoothstep(.2, .7, nL.b));                                // the shoulder was paved another year
        asp = mix(asp, asp * vec3(1.13, 1.12, 1.1), wh * (.35 + .5 * nS.b)); asp *= 1. - oil * (.13 + .17 * nS.a);
        asp *= mix(1., grain, .75 * (1. - smoothstep(20., 90., dist) * .6));
        float rough = .93 - .15 * wh - .05 * oil, relief = 1. - .45 * wh, seal = 0.;
        vec3 n = texture2D(tAN, uv / 1.3).xyz * 2. - 1.;
        // cracks sealed with bitumen: across the lanes every 9-20 m, along the lane joints here and there
        float cs = s / 14., ci = floor(cs), wob = (texture2D(tNz, vec2(d * .021, ci * .137)).r - .5) * 1.5 + (nF.r - .5) * .12;
        float across = abs((fract(cs) - .2 - .6 * hs1(ci + floor(vL.w))) * 14. - wob), on = step(hs1(ci * 1.7 + 3.), .62 * smoothstep(.3, .62, nL.g));
        float w1 = .035 + .02 * nF.g; seal = on * (1. - smoothstep(w1, w1 + max(ps, .008), across)) * min(1., w1 * 2. / ps);
        float jl = abs(dl - ln * 3.7 - .16 + (texture2D(tNz, vec2(.71, s * .013)).b - .5) * .12), jo = smoothstep(.52, .6, texture2D(tNz, vec2(.37 + ln * .11, s * .0031)).g) * step(.5, ln) * inL;
        seal = max(seal, jo * (1. - smoothstep(.014, .014 + max(px, .008), jl)) * min(1., .03 / px) * .8);
        // milled patches: squared off, darker and younger
        float ps1 = floor(s / 61.), pr1 = hs1(ps1 + 7.7 + ln), pa = step(pr1, .13) * step(abs(fract(s / 61.) - .5), .07 + pr1 * 1.6) * step(abs(x), 1.8) * inL;
        asp *= 1. - .32 * pa; seal *= 1. - pa;
        // expansion joints, tined concrete on the bridge
        vec3 con = vec3(.215, .207, .19) * mix(.8, 1.12, nL.g) * mix(.86, 1.08, nS.r) * (1. - .16 * wh * nS.b - .22 * oil) * mix(1., grain, .22);
        vec3 col = mix(asp, con, deck); relief = mix(relief, .35, deck); rough = mix(rough, .86, deck); seal *= 1. - deck;
        float edge = smoothstep(.02, .0, abs(vK.x - .5) - .06) ; col *= 1. - .6 * edge * step(.001, fwidth(vK.x));
        col = mix(col, vec3(.017, .017, .018), seal * .9); rough = mix(rough, .5, seal); relief *= 1. - .8 * seal;
        // rumble strips milled into the shoulders: grooves of 18 cm every 30 cm, 40 cm wide (none on ramps, bridge, crossroad)
        float mainl = step(8., vK.z * 2. - .5) * (1. - two) * (1. - deck) * step(11., vK.z * 2.);
        float rr = d - vL.w - .28, rl = vL.z - .2 - d, rb = max(smoothstep(0., px + .02, rr) * smoothstep(0., px + .02, .4 - rr), smoothstep(0., px + .02, rl) * smoothstep(0., px + .02, .4 - rl)) * mainl;
        float rf = fract(s / .305), gro = smoothstep(.0, .12, rf) * smoothstep(.6, .48, rf), far = smoothstep(.08, .2, ps);
        col *= 1. - rb * mix(gro * .3, .17, far); float gz = rb * (1. - far) * (smoothstep(.0, .12, rf) * smoothstep(.24, .12, rf) - smoothstep(.36, .48, rf) * smoothstep(.6, .48, rf)) * .7;
        // skid marks: somebody braked hard here, two stripes a car's track apart, drifting a little sideways
        float sc = floor(s / 61.), h1 = hs1(sc + floor(vL.w) * 3.1 + .5), h2 = hs1(sc + 7.3), sm = fract(s / 61.) * 61., sk = step(.74, h1) * mainl * smoothstep(3., 9., sm) * (1. - smoothstep(14. + h2 * 26., 16. + h2 * 26., sm));
        float sx = abs(d - vL.z - 1.85 - 3.7 * step(.4, h2) - (h1 - .87) * sm * .22) - .74; col *= 1. - sk * .5 * smoothstep(.12 + px, .06, abs(sx)) * mix(.55, 1., nS.r);
        // the outer edge: sand and grass clippings washed onto it
        float ed = vK.z - abs(d), dirt = (1. - smoothstep(.05, .5 + .9 * nS.g, ed)) * (1. - deck) * smoothstep(.25, .7, nF.a * .5 + nS.b * .5);
        col = mix(col, vec3(.15, .125, .09) * mix(.7, 1.1, nF.g), dirt * .75);
        // rain: the pores fill (dark), the film lies in the wheel paths first
        float wd = smoothstep(0., .5, uWet), film = smoothstep(.05, .7, uWet) * (.45 + .45 * wh + .3 * nS.a) * (1. - .5 * dirt);
        col *= 1. - wd * .56; rough = mix(rough, .42, wd); rough = mix(rough, .14, clamp(film, 0., 1.)); relief *= 1. - .75 * clamp(film, 0., 1.);
        float sn = uSnow * smoothstep(.25, .6, nF.r * .5 + nL.a * .5 + (1. - wh) * .4 - .1); col = mix(col, vec3(.8, .82, .86), sn * .9); rough = mix(rough, .8, sn);
        relief *= 1. - smoothstep(15., 60., dist) * .8;
        vec3 T = normalize(vec3(vT.x, 0., vT.y)), R = vec3(-T.z, 0., T.x); vec3 N = normalize(inverseTransformDirection(vNormal, viewMatrix));
        hN = normalize(N + (R * n.x + T * n.y) * relief * .9 + T * gz); hR = rough; diffuseColor.rgb = col;
      }`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .86, .66) * vG * ${(LUX / Math.PI).toExponential(4)};`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = hR;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(hN, 0.)).xyz);');
  };
  m.customProgramCacheKey = () => 'hwy-pave3'; return m;
}

// ---- paint ---------------------------------------------------------------------------------------------------------------
// Thin quads. Far away a line is drawn as wide as a pixel and that much fainter: no crawling, no shimmer.
function paint(list, lamps) {
  const T = new Tiles({ position: 3, aS: 3, aC: 3, aG: 1 });
  for (const q of list) { const t = T.at(q.x, q.z), b = t.b, dx = q.X - q.x, dz = q.Z - q.z, l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l, w = q.w / 2, k = b.n;
    for (const [x, y, z, sg] of [[q.x, q.y, q.z, -1], [q.x, q.y, q.z, 1], [q.X, q.Y, q.Z, -1], [q.X, q.Y, q.Z, 1]]) b.v({ position: [x - t.ox, y + 0.004, z - t.oz], aS: [sx * sg, sz * sg, w], aC: [q.c, sg, q.dash], aG: lamps.length ? lit(lamps, x, y, z) : 0 });
    b.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  return T;
}
function paintMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: ROAD_BIAS - 220 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uWet: U.uWet, uSnow: U.uSnow, tNz: { value: noiseTex() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aG; varying float vG; attribute vec3 aS, aC; varying vec4 vC; varying vec3 vP;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vG = aG; { vec3 wp = (modelMatrix * vec4(position, 1.)).xyz; float D = distance(wp, cameraPosition), px = D * .0011 * 1.55 / projectionMatrix[1][1] * 1.4, h = max(aS.z, px * .55);
        transformed.xz += aS.xy * h; vP = wp + vec3(aS.x, 0., aS.y) * h; vC = vec4(aC.x, aC.y * h, aS.z, aS.z / h * mix(1., 1. - smoothstep(350., 800., D), aC.z)); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet, uSnow; varying float vG; varying vec4 vC; varying vec3 vP;\n' + SH_NOISE)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .86, .66) * vG * ${(LUX / Math.PI).toExponential(4)};`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      { vec4 a = texture2D(tNz, vP.xz * .71), b = texture2D(tNz, vP.xz * .043); float D = distance(vP, cameraPosition), near = 1. - smoothstep(12., 60., D);
        float wear = smoothstep(.10, .34, a.r * .55 + a.g * .25 + b.r * .42 - .06), fd = mix(.82, mix(.5, 1., wear), near) * mix(.74, 1., b.g);
        diffuseColor.rgb = mix(vec3(.60, .60, .57), vec3(.62, .37, .045), vC.x) * mix(.72, 1., b.b) * mix(1., .85 + .3 * a.b, near) * (1. - .22 * uWet);
        diffuseColor.a = vC.w * fd * (1. - .85 * uSnow); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.62, .25, smoothstep(.1, .7, uWet));');
  };
  m.customProgramCacheKey = () => 'hwy-paint2'; return m;
}

// ---- concrete, steel -------------------------------------------------------------------------------------------------------
const SOLID = { position: 3, normal: 3, color: 3 };
// a prism: profile points [a, h] (a: sideways, h: up) swept from P to Q (arrays of { x, y, z, nx, nz }), flat shaded
function sweep(t, P, prof, col, close = true) {
  const b = t.b, m = close ? prof.length : prof.length - 1; let ar = 0; if (close) for (let j = 0; j < m; j++) { const p = prof[j], q = prof[(j + 1) % m]; ar += p[0] * q[1] - q[0] * p[1]; }
  const o = ar < 0 ? -1 : 1, f = o * Math.sign((P[1].x - P[0].x) * P[0].nz - (P[1].z - P[0].z) * P[0].nx) > 0;   // outward normals and faces, whichever way round the profile and the path are given
  for (let i = 0; i < P.length - 1; i++) { const A = P[i], B = P[i + 1];
    for (let j = 0; j < m; j++) { const p = prof[j], q = prof[(j + 1) % prof.length], da = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(da, dh) || 1, n = [o * A.nx * dh / l, -o * da / l, o * A.nz * dh / l], k = b.n, c = p[2] ? col.map(x => x * p[2]) : col, ce = q[2] ? col.map(x => x * q[2]) : col;
      for (const [S, r, cc] of [[A, p, c], [A, q, ce], [B, p, c], [B, q, ce]]) b.v({ position: [S.x + S.nx * r[0] - t.ox, S.y + r[1], S.z + S.nz * r[0] - t.oz], normal: n, color: cc });
      if (f) b.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); else b.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
}
// the end of a prism at S, facing (dx, dz)
function caps(t, S, prof, col, dx, dz) { const b = t.b, k = b.n, l = Math.hypot(dx, dz) || 1; for (const p of prof) b.v({ position: [S.x + S.nx * p[0] - t.ox, S.y + p[1], S.z + S.nz * p[0] - t.oz], normal: [dx / l, 0, dz / l], color: col }); let ar = 0; for (let j = 0; j < prof.length; j++) { const p = prof[j], q = prof[(j + 1) % prof.length]; ar += p[0] * q[1] - q[0] * p[1]; }
  const f = ar * (S.nx * dz - S.nz * dx) > 0; for (let j = 2; j < prof.length; j++) f ? b.i.push(k, k + j - 1, k + j) : b.i.push(k, k + j, k + j - 1); }
// a box: centre of its foot, half sizes along (dx, dz) and across, height
function box(t, x, y, z, dx, dz, a, c, h, col, foot = 1) {
  const P = [{ x: x - dx * a, y, z: z - dz * a, nx: -dz, nz: dx }, { x: x + dx * a, y, z: z + dz * a, nx: -dz, nz: dx }], pr = [[-c, 0, foot], [-c, h], [c, h], [c, 0, foot]]; sweep(t, P, pr, col); caps(t, P[0], pr, col, -dx, -dz); caps(t, P[1], pr, col, dx, dz);
}
function column(t, x, y, z, r, h, col) { const b = t.b, k = b.n, n = 14; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); for (const [q, f] of [[-0.6, 0.62], [Math.min(h, 1.2), 0.95], [h, 1]]) b.v({ position: [x + c * r - t.ox, y + q, z + s * r - t.oz], normal: [c, 0, s], color: col.map(v => v * f) }); } for (let i = 0; i < n; i++) for (const o of [0, 1]) { const p = k + i * 3 + o; b.i.push(p, p + 1, p + 3, p + 1, p + 4, p + 3); } }
const CON = [0.36, 0.345, 0.315], STEEL = [0.17, 0.2, 0.185], ZINC = [0.52, 0.53, 0.54];

function bridges(w, r, rails) {
  const T = new Tiles(SOLID);
  for (const d of r.net.decks) {
    const t = T.at(d.x, d.z), P = []; for (let i = d.i0; i <= d.i1; i++) P.push({ x: r.x[i], y: r.y[i], z: r.z[i], nx: -Math.sin(r.heading[i]), nz: Math.cos(r.heading[i]) });
    const hw = d.hw, bk = r.bank[(d.i0 + d.i1) >> 1], Q = P.filter((p, i) => i % 3 === 0 || i === P.length - 1), low = v => bk ? v * bk : -Math.abs(v) * 0.018;
    sweep(t, Q, [[-hw, low(-hw) - 0.02], [-hw - 0.02, low(-hw) - 0.28], [-hw + 0.5, low(-hw) - 0.3, 0.6], [0, -0.3, 0.45], [hw - 0.5, low(hw) - 0.3, 0.6], [hw + 0.02, low(hw) - 0.28], [hw, low(hw) - 0.02]], CON, false);
    const N = Math.round(hw * 2 / 2.7); for (let g = 0; g <= N; g++) { const a = -hw + 1 + g / N * (hw * 2 - 2), y = low(a) - 0.29, e = DECK_D - 0.33 + low(a) * 0;   // weathered steel plate girders
      sweep(t, Q, [[a - 0.2, y - e], [a - 0.2, y - e + 0.04], [a - 0.02, y - e + 0.04], [a - 0.02, y], [a + 0.02, y], [a + 0.02, y - e + 0.04], [a + 0.2, y - e + 0.04], [a + 0.2, y - e]], STEEL); }
    for (const [E, s] of [[P[0], -1], [P[P.length - 1], 1]]) {   // abutments
      const q = { ...E }, g = Math.min(...[-hw, 0, hw].map(a => height(w, r, E.x + E.nx * a - d.dx * s * 3, E.z + E.nz * a - d.dz * s * 3))), h = E.y - g + 1; box(t, q.x + d.dx * s * 0.4, g - 1, q.z + d.dz * s * 0.4, d.dz, -d.dx, hw - 0.35, 0.9, h - 0.42 - hw * 0.018, CON, 0.6); }
  }
  const rows = new Map(); for (const p of planPiers(w, r)) { const t = T.at(p.x, p.z); column(t, p.x, p.y, p.z, p.r, p.h - 0.9, CON); const k = p.road + ',' + Math.round(p.v * 10) + ',' + Math.round((p.x - p.dx * p.v) / 40); let o = rows.get(k); if (!o) rows.set(k, o = []); o.push(p); }
  for (const o of rows.values()) { const a = o[0], b = o[o.length - 1], x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, y = Math.min(...o.map(p => p.y + p.h)), l = Math.hypot(b.x - a.x, b.z - a.z) / 2 + 1.6; box(T.at(x, z), x, y - 1, z, a.dz, -a.dx, l, 0.6, 1.0 + 0.02, CON, 0.8); }
  // parapets: New Jersey shape, open joints every 6 m are left to the shader
  for (const R of rails) if (R.kind === 'c') { const P = []; for (let i = 0; i < R.pts.length; i += 5) P.push({ x: R.pts[i], y: R.pts[i + 1], z: R.pts[i + 2], nx: R.pts[i + 3], nz: R.pts[i + 4] });
    const t = T.at(P[P.length >> 1].x, P[P.length >> 1].z), pr = [[0.2, -0.05, 0.55], [0.2, 0.08, 0.7], [0.02, 0.33], [-0.05, 0.86], [-0.28, 0.86], [-0.38, -0.05]]; sweep(t, P, pr, CON); const A = P[0], B = P[1], Y = P[P.length - 1], X = P[P.length - 2]; caps(t, A, pr, CON, A.x - B.x, A.z - B.z); caps(t, Y, pr, CON, Y.x - X.x, Y.z - X.z); }
  return T;
}
// W-beam on steel posts. near: the rolled section, posts and blocks; far: a plain band
const WB = [[0, 0.785], [0.03, 0.775], [0.085, 0.745], [0.085, 0.7], [0.012, 0.655], [0.012, 0.61], [0.085, 0.565], [0.085, 0.52], [0.03, 0.49], [0, 0.48]];
function guardRails(rails) {
  const near = new Tiles(SOLID), far = new Tiles(SOLID);
  for (const R of rails) if (R.kind === 'w') {
    const P = []; for (let i = 0; i < R.pts.length; i += 5) P.push({ x: R.pts[i], y: R.pts[i + 1], z: R.pts[i + 2], nx: R.pts[i + 3], nz: R.pts[i + 4] });
    const S = P, two = pr => [...pr, ...pr.slice().reverse().map(([a, h]) => [a - 0.006, h, 0.7])];
    for (let i = 0; i < S.length - 1; i++) { const n = near.at(S[i].x, S[i].z), f = far.at(S[i].x, S[i].z); sweep(n, [S[i], S[i + 1]], two(WB).reverse(), ZINC); if (i % 3 === 0) sweep(f, [S[i], S[Math.min(S.length - 1, i + 3)]], two([[0.05, 0.785], [0.05, 0.48]]).reverse(), ZINC.map(x => x * 0.8)); 
      const p = S[i], dx = -p.nz, dz = p.nx; box(n, p.x - p.nx * 0.29, p.y - 0.2, p.z - p.nz * 0.29, dx, dz, 0.05, 0.075, 0.94, ZINC.map(x => x * 0.62), 0.5); box(n, p.x - p.nx * 0.11, p.y + 0.46, p.z - p.nz * 0.11, dx, dz, 0.075, 0.1, 0.34, [0.16, 0.115, 0.075]); }
    // the end that faces the traffic: an energy-absorbing head
    const e = R.dir > 0 ? P[0] : P[P.length - 1], t = near.at(e.x, e.z); box(t, e.x, e.y + 0.4, e.z, -e.nz, e.nx, 0.3, 0.24, 0.5, [0.5, 0.36, 0.03]);
  }
  return [near, far];
}
function solidMaterial(metal) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: metal ? 0.46 : 0.9, metalness: metal ? 0.55 : 0 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uWet: U.uWet, tNz: { value: noiseTex() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet; varying vec3 vP;\n' + SH_NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 nw = inverseTransformDirection(normalize(vNormal), viewMatrix); vec2 q = abs(nw.y) > .6 ? vP.xz : vec2(dot(vP.xz, normalize(vec2(-nw.z, nw.x) + 1e-4)), vP.y); nw = abs(nw);
      float run = texture2D(tNz, vec2(q.x * .31, q.y * .021 + .2)).r, blot = texture2D(tNz, q * .05).g, fine = texture2D(tNz, q * .6).b;
      ${metal ? 'diffuseColor.rgb *= mix(.72, 1.1, blot) * mix(.86, 1.08, fine); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .09, .035), smoothstep(.86, .97, run * .6 + blot * .4) * .5);'
        : 'diffuseColor.rgb *= mix(.8, 1.1, blot) * mix(.92, 1.06, fine) * (1. - .2 * smoothstep(.55, .95, run) * step(nw.y, .6)); diffuseColor.rgb *= 1. - .35 * uWet;'}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * mix(.8, 1.15, fine) * (1. - .4 * uWet);`); };
  m.customProgramCacheKey = () => 'hwy-solid' + (metal ? 1 : 0); return m;
}

// ---- signs ---------------------------------------------------------------------------------------------------------------
const PXM = 96, GREEN = '#00593b';
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function plate(c, x, y, w, h, bg, r, line = 5, fg = '#f2f4f1') { rr(c, x, y, w, h, r); c.fillStyle = bg; c.fill(); rr(c, x + line * 1.2, y + line * 1.2, w - line * 2.4, h - line * 2.4, r * 0.85); c.lineWidth = line; c.strokeStyle = fg; c.stroke(); }
function text(c, s, x, y, px, max, col = '#f2f4f1', al = 'center') { c.font = `700 ${px}px Overpass, "Highway Gothic", Arial, sans-serif`; c.textAlign = al; c.textBaseline = 'alphabetic'; c.fillStyle = col; const w = c.measureText(s).width, k = max && w > max ? max / w : 1; c.save(); c.translate(x, y); c.scale(k, 1); c.fillText(s, 0, 0); c.restore(); }
function arrow(c, x, y, s, a) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = '#f2f4f1'; c.beginPath(); for (const [u, v] of [[0, -1], [0.62, -0.28], [0.62, 0.06], [0.17, -0.3], [0.17, 1], [-0.17, 1], [-0.17, -0.3], [-0.62, 0.06], [-0.62, -0.28]]) c.lineTo(u * s, v * s); c.fill(); c.restore(); }
function shield(c, x, y, s, n) { rr(c, x - s, y - s, s * 2, s * 2, s * 0.2); c.fillStyle = '#111'; c.fill(); c.beginPath(); c.moveTo(x - s * 0.8, y - s * 0.62); c.quadraticCurveTo(x - s * 0.4, y - s * 0.62, x, y - s * 0.9); c.quadraticCurveTo(x + s * 0.4, y - s * 0.62, x + s * 0.8, y - s * 0.62); c.bezierCurveTo(x + s * 1.05, y + s * 0.2, x + s * 0.5, y + s * 0.7, x, y + s * 0.92); c.bezierCurveTo(x - s * 0.5, y + s * 0.7, x - s * 1.05, y + s * 0.2, x - s * 0.8, y - s * 0.62); c.fillStyle = '#f2f4f1'; c.fill(); text(c, '' + n, x, y + s * 0.42, s * 0.95, s * 1.4, '#111'); }
function inter(c, x, y, s, n) { const P = () => { c.beginPath(); c.moveTo(x - s * 0.66, y - s * 0.95); c.quadraticCurveTo(x - s * 0.3, y - s * 0.75, x, y - s * 0.92); c.quadraticCurveTo(x + s * 0.3, y - s * 0.75, x + s * 0.66, y - s * 0.95); c.bezierCurveTo(x + s * 1.2, y - s * 0.1, x + s * 0.75, y + s * 0.65, x, y + s); c.bezierCurveTo(x - s * 0.75, y + s * 0.65, x - s * 1.2, y - s * 0.1, x - s * 0.66, y - s * 0.95); };
  c.save(); P(); c.clip(); c.fillStyle = '#143a83'; c.fillRect(x - s * 1.3, y - s, s * 2.6, s * 2); c.fillStyle = '#b2202c'; c.fillRect(x - s * 1.3, y - s, s * 2.6, s * 0.56); c.fillStyle = '#f2f4f1'; c.fillRect(x - s * 1.3, y - s * 0.46, s * 2.6, s * 0.07); c.restore(); P(); c.lineWidth = s * 0.08; c.strokeStyle = '#f2f4f1'; c.stroke(); text(c, 'INTERSTATE', x, y - s * 0.56, s * 0.24, s * 1.35); text(c, '' + n, x, y + s * 0.45, s * 0.98, s * 1.5); }
const DRAW = {
  guide(c, w, h, t) { const top = h * 0.17, m = h * 0.02, y0 = top + m; c.clearRect(0, 0, w, h); const tw = Math.min(w * 0.62, t.exit.length * h * 0.085 + h * 0.12);
    plate(c, w - tw, 0, tw, top + 4, GREEN, h * 0.035, h * 0.013); text(c, t.exit, w - tw / 2, top * 0.79, top * 0.72, tw * 0.86); plate(c, 0, y0, w, h - y0, GREEN, h * 0.06, h * 0.015);
    const H = h - y0, n = t.lines.length, sx = t.dir ? w * 0.27 : w * 0.18, sy = y0 + H * (n > 1 ? 0.36 : 0.3); shield(c, sx, sy, H * (n > 1 ? 0.2 : 0.19), t.route); if (t.dir) text(c, t.dir, w * 0.66, sy + H * 0.09, H * 0.2, w * 0.5);
    const tx = t.dir ? w / 2 : w * 0.36, al = t.dir ? 'center' : 'left', ym = t.dir ? [y0 + H * 0.72] : n > 1 ? [y0 + H * 0.32, y0 + H * 0.58] : [y0 + H * 0.5]; t.lines.forEach((s, i) => text(c, s, tx, ym[i], H * 0.215, w * (t.dir ? 0.74 : 0.58), '#f2f4f1', al));
    if (t.foot) text(c, t.foot, w / 2, y0 + H * 0.88, H * 0.2, w * 0.8); if (t.arrow) arrow(c, w * (t.dir ? 0.88 : 0.5), y0 + H * (t.dir ? 0.72 : 0.81), H * 0.13, Math.PI / 4); },
  gore(c, w, h, t) { plate(c, 0, 0, w, h, GREEN, h * 0.07, h * 0.025); text(c, 'EXIT', w / 2, h * 0.36, h * 0.28, w * 0.84); text(c, t.txt, w * 0.5, h * 0.66, h * 0.28, w * 0.84); arrow(c, w * 0.5, h * 0.83, h * 0.12, Math.PI / 4); },
  speed(c, w, h, t) { plate(c, 0, 0, w, h, t.exit ? '#f3b600' : '#f1f2ef', h * 0.05, h * 0.018, '#141414'); if (t.exit) { text(c, 'EXIT', w / 2, h * 0.27, h * 0.2, w * 0.8, '#141414'); text(c, '' + t.v, w / 2, h * 0.68, h * 0.42, w * 0.8, '#141414'); text(c, 'MPH', w / 2, h * 0.88, h * 0.14, w * 0.8, '#141414'); } else { text(c, 'SPEED', w / 2, h * 0.23, h * 0.17, w * 0.8, '#141414'); text(c, 'LIMIT', w / 2, h * 0.41, h * 0.17, w * 0.8, '#141414'); text(c, '' + t.v, w / 2, h * 0.86, h * 0.47, w * 0.84, '#141414'); } },
  mile(c, w, h, t) { plate(c, 0, 0, w, h, GREEN, h * 0.04, h * 0.02); text(c, 'MILE', w / 2, h * 0.2, h * 0.14, w * 0.8); const [a, b] = t.v.split('.'); text(c, a, w / 2, h * 0.55, h * 0.3, w * 0.84); text(c, '.' + b, w / 2, h * 0.88, h * 0.26, w * 0.8); },
  thru(c, w, h, t) { plate(c, 0, 0, w, h, GREEN, h * 0.06, h * 0.015); inter(c, w * 0.27, h * 0.29, h * 0.17, t.n); text(c, t.dir, w * 0.62, h * 0.37, h * 0.2, w * 0.5); text(c, t.town, w / 2, h * 0.68, h * 0.22, w * 0.86); for (const x of [0.27, 0.73]) arrow(c, w * x, h * 0.85, h * 0.09, Math.PI); },
  stop(c, w, h) { c.clearRect(0, 0, w, h); const o = k => { c.beginPath(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; c.lineTo(w / 2 + Math.cos(a) * w * k, h / 2 + Math.sin(a) * h * k); } c.closePath(); c.fill(); }; c.fillStyle = '#f2f4f1'; o(0.54); c.fillStyle = '#a5121b'; o(0.505); text(c, 'STOP', w / 2, h * 0.62, h * 0.36, w * 0.84); },
  wrong(c, w, h) { plate(c, 0, 0, w, h, '#f1f2ef', h * 0.04, 1, '#f1f2ef'); c.fillStyle = '#a5121b'; c.beginPath(); c.arc(w / 2, h / 2, h * 0.46, 0, 7); c.fill(); c.fillStyle = '#f2f4f1'; c.fillRect(w * 0.16, h * 0.44, w * 0.68, h * 0.12); text(c, 'DO NOT', w / 2, h * 0.36, h * 0.15, w * 0.6); text(c, 'ENTER', w / 2, h * 0.74, h * 0.15, w * 0.6); },
  noturn(c, w, h) { plate(c, 0, 0, w, h, '#f1f2ef', h * 0.05, h * 0.018, '#141414'); ['AUTHORIZED', 'VEHICLES', 'ONLY'].forEach((s, i) => text(c, s, w / 2, h * (0.3 + i * 0.24), h * 0.17, w * 0.84, '#141414')); },
  ends(c, w, h, t) { plate(c, 0, 0, w, h, GREEN, h * 0.06, h * 0.02); arrow(c, w * 0.12, h * 0.31, h * 0.12, -Math.PI / 2); text(c, t.l, w * 0.22, h * 0.4, h * 0.25, w * 0.72, '#f2f4f1', 'left'); arrow(c, w * 0.88, h * 0.7, h * 0.12, Math.PI / 2); text(c, t.r, w * 0.78, h * 0.79, h * 0.25, w * 0.72, '#f2f4f1', 'right'); },
  rest(c, w, h, t) { plate(c, 0, 0, w, h, '#14458f', h * 0.06, h * 0.018); text(c, 'REST AREA', w / 2, h * 0.42, h * 0.27, w * 0.88); if (t.foot) text(c, t.foot, w / 2, h * 0.8, h * 0.25, w * 0.86); if (t.arrow) arrow(c, w / 2, h * 0.72, h * 0.16, Math.PI / 4); },
  river(c, w, h, t) { plate(c, 0, 0, w, h, GREEN, h * 0.1, h * 0.04); text(c, t.name, w / 2, h * 0.66, h * 0.46, w * 0.88); },
  shield(c, w, h, t) { c.clearRect(0, 0, w, h); plate(c, 0, 0, w, h * 0.3, '#143a83', h * 0.03, h * 0.012); text(c, t.dir, w / 2, h * 0.23, h * 0.2, w * 0.84); inter(c, w / 2, h * 0.66, h * 0.32, t.n); },
};
// a straight bar from A to B
function bar(t, A, B, r, col, n = 6, r2 = r) {
  const b = t.b, d = new V3(...B).sub(new V3(...A)).normalize(), u = new V3(0, 1, 0); if (Math.abs(d.y) > 0.9) u.set(1, 0, 0); u.cross(d).normalize(); const v = d.clone().cross(u), k = b.n;
  for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, N = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)); for (const [P, q] of [[A, r], [B, r2]]) b.v({ position: [P[0] + N.x * q - t.ox, P[1] + N.y * q, P[2] + N.z * q - t.oz], normal: N.toArray(), color: col }); }
  for (let i = 0; i < n; i++) { const o = k + i * 2; b.i.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
}
// the frame of overhead signs: two posts, a lattice between them; returns its posts for collisions
function gantry(t, s) {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), at = (d, y, f) => [s.x - n * d + c * f, s.y + y, s.z + c * d + n * f], col = ZINC.map(x => x * 0.75), F = 0.45, Y = [6.2, 7.6], posts = [];
  for (const d of [s.a, s.b]) { bar(t, at(d, -0.8, F + 0.35), at(d, 7.9, F + 0.35), 0.2, col, 10); posts.push({ x: at(d, 0, F + 0.35)[0], z: at(d, 0, F + 0.35)[2], y: s.y, r: 0.22, h: 7.5, t: 2 }); }
  for (const y of Y) for (const f of [F, F + 0.7]) bar(t, at(s.a - 0.2, y, f), at(s.b + 0.2, y, f), 0.055, col, 6);
  const N = Math.round((s.b - s.a) / 1.5); for (let i = 0; i < N; i++) { const a = s.a + (s.b - s.a) * i / N, b = s.a + (s.b - s.a) * (i + 1) / N; for (const f of [F, F + 0.7]) bar(t, at(a, Y[i % 2], f), at(b, Y[(i + 1) % 2], f), 0.03, col, 4); bar(t, at(a, Y[0], F), at(a, Y[0], F + 0.7), 0.025, col, 4); bar(t, at(a, Y[1], F), at(a, Y[1], F + 0.7), 0.025, col, 4); }
  return posts;
}
// a street light: tapered pole, arm over the shoulder, flat head
const lampHead = l => { l.hx = l.x + Math.cos(l.yaw) * 2.9; l.hz = l.z + Math.sin(l.yaw) * 2.9; return l; };
function street(t, l) {
  const c = Math.cos(l.yaw), n = Math.sin(l.yaw), col = ZINC.map(x => x * 0.8), at = (d, y) => [l.x + c * d, l.y + y, l.z + n * d];
  bar(t, at(0, -0.3), at(0, l.h - 0.6), 0.11, col, 8, 0.06); bar(t, at(0, l.h - 0.65), at(1.2, l.h - 0.12), 0.04, col, 5); bar(t, at(1.2, l.h - 0.12), at(2.6, l.h), 0.04, col, 5); box(t, at(2.9, 0)[0], l.y + l.h - 0.07, at(2.9, 0)[2], c, n, 0.34, 0.15, 0.1, col.map(x => x * 0.6));
}
// glowing at night: the heads of the street lights and what throws the head lamps' light back (retroreflectors: nearly all of it
// returns to the lamp, 300 mcd a lux for a road marker). Points drawn no smaller than a pixel and that much fainter
function glints(refl, lamps) {
  const T = new Tiles({ position: 3, aQ: 2, aF: 3, aM: 1 });
  const add = (x, y, z, fx, fz, w, m) => { const t = T.at(x, z), b = t.b, k = b.n; for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.v({ position: [x - t.ox, y, z - t.oz], aQ: [u, v], aF: [fx, fz, w], aM: m }); b.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); };
  for (const q of refl) add(q.x, q.y, q.z, -Math.cos(q.yaw), -Math.sin(q.yaw), 0.045, q.c); for (const l of lamps) add(l.hx, l.y + l.h - 0.1, l.hz, 0, 0, 0.16, 2);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { hlU: { value: LAMPS.vec } },
    vertexShader: `#define HL_SETS ${Math.max(1, LAMPS.sets)}
      attribute vec2 aQ; attribute vec3 aF; attribute float aM; uniform vec4 hlU[${Math.max(6, LAMPS.vec.length)}]; varying vec2 vQ; varying vec3 vC;
${LAMP_GLSL}
      void main() { vec4 w = modelMatrix * vec4(position, 1.), v = viewMatrix * w; float D = length(v.xyz), h = max(aF.z, D * .0016 / projectionMatrix[1][1] * 1.5); vec3 c = vec3(0.);
        if (aM > 1.5) c = vec3(1., .82, .6) * ${(9000 * LUX).toExponential(4)} * smoothstep(0., .25, (w.y - cameraPosition.y) / D + .12);
        else { vec3 d = w.xyz - (hlU[0].xyz + hlU[1].xyz) * .5; float z = dot(d, hlU[2].xyz), f = dot(normalize(vec3(cameraPosition.x - w.x, 0., cameraPosition.z - w.z)), vec3(aF.x, 0., aF.y)); if (z > 1. && f > .2) c = mix(vec3(1.), vec3(1., .62, .06), aM) * min(hlFront(0, d, z) / dot(d, d), ${(60 * LUX).toExponential(4)}) * 90. * f; }
        vC = c * (aF.z * aF.z) / (h * h); vQ = aQ; v.xy += aQ * h * 1.5; gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { float r = dot(vQ, vQ); gl_FragColor = vec4(vC * exp(-r * 2.5) * step(r, 1.), 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
  return T.meshes(m, (g, m) => new THREE.Mesh(g, m));
}
async function signs(w, r, lamps) {
  try { const f = new FontFace('Overpass', 'url(assets/fonts/overpass-700.woff2)', { weight: '700' }); await f.load(); document.fonts.add(f); } catch (e) { console.warn('sign font', e); }
  const all = planSigns(w, r), list = all.filter(s => s.type !== 'gantry'), W = 2048, cells = new Map(); let x = 4, y = 4, row = 0, H = 0;
  for (const s of [...list].sort((a, b) => b.h - a.h)) { const k = s.type + JSON.stringify(s.t); if (!cells.has(k)) { const d = s.type === 'mile' ? 1.5 : 1, pw = Math.round(s.w * PXM * d), ph = Math.round(s.h * PXM * d); if (x + pw + 6 > W) { x = 4; y += row + 6; row = 0; } cells.set(k, { x, y, w: pw, h: ph, s }); x += pw + 6; row = Math.max(row, ph); H = y + row + 4; } s.cell = cells.get(k); }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.min(4096, 2 ** Math.ceil(Math.log2(H))); const c = cv.getContext('2d'); for (const q of cells.values()) { c.save(); c.translate(q.x, q.y); c.beginPath(); c.rect(-2, -2, q.w + 4, q.h + 4); c.clip(); DRAW[q.s.type](c, q.w, q.h, q.s.t); c.restore(); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const F = new Tiles({ position: 3, normal: 3, uv: 2 }), P = new Tiles(SOLID), posts = [];
  for (const s of all) if (s.type === 'gantry') posts.push(...gantry(P.at(s.x, s.z), s));
  for (const l of lamps) { const t = P.at(l.x, l.z), k = t.b.n; street(t, l); l.parts = [[t, k, t.b.n]]; posts.push({ x: l.x, z: l.z, y: l.y, r: 0.12, h: 8, t: 2, m: 160, brk: 9000, sign: l }); }
  for (const s of list) {
    const t = F.at(s.x, s.z), b = t.b, fx = Math.cos(s.yaw), fz = Math.sin(s.yaw), rx = -fz, rz = fx, k = b.n, q = s.cell, y0 = s.y + s.lift, a = s.w / 2;
    for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) b.v({ position: [s.x + rx * u * a - t.ox, y0 + v * s.h, s.z + rz * u * a - t.oz], normal: [-fx, 0, -fz], uv: [(q.x + (u + 1) / 2 * q.w) / W, 1 - (q.y + (1 - v) * q.h) / cv.height] });
    b.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    const p = P.at(s.x, s.z), k0 = p.b.n; s.parts = [[t, k, k + 4]]; const n = s.over ? [] : s.w > 2.5 ? [-0.6, 0.6] : [0], th = s.w > 2.5 ? 0.09 : 0.03, top = s.type === 'guide' ? s.h * 0.8 : s.h * 0.92;
    for (const u of n) { const px = s.x + rx * u * a + fx * (th + 0.02), pz = s.z + rz * u * a + fz * (th + 0.02), g = height(w, r, px, pz); box(p, px, g - 0.2, pz, rx, rz, th, th, y0 + top - g + 0.2, ZINC.map(x => x * 0.6), 0.6); posts.push({ x: px, z: pz, y: g, r: th, h: y0 - g + 1, t: 2, m: s.w > 2.5 ? 90 : 14, brk: s.w > 2.5 ? 900 : 160, sign: s }); }
    if (s.type !== 'guide') box(p, s.x + fx * 0.012, y0, s.z + fz * 0.012, rx, rz, a * 0.985, 0.004, s.h * (s.type === 'shield' ? 0.3 : 0.99), ZINC.map(x => x * 0.8)); else box(p, s.x + fx * 0.012, y0, s.z + fz * 0.012, rx, rz, a * 0.99, 0.006, s.h * 0.8, ZINC.map(x => x * 0.8));
    s.parts.push([p, k0, p.b.n]);
  }
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.5, metalness: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: LOOK.night ? 0 : 0.03 });
  // sheeting: throws the head lamps' light back to the car (held to what the eye still reads: right under main beam a real one glares)
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSw = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSw;').replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
    #ifdef HL_ON
    { vec3 dS = vSw - (hlU[0].xyz + hlU[1].xyz) * .5; float zS = dot(dS, hlU[2].xyz); if (zS > 1. && hlU[0].w > 0.) totalEmissiveRadiance += diffuseColor.rgb * hlU[5].rgb * min(hlFront(0, dS, zS) / dot(dS, dS), ${LUX.toExponential(4)}) * 16.; }
    #endif`); };
  m.customProgramCacheKey = () => 'hwy-sign';
  return { F, P, m, posts, list: [...list, ...lamps] };
}

// --------------------------------------------------------------------------------------------------------------------------
// ---- rivers: a ribbon of water, a little into its banks. aF: (m across from the middle, half width, m downstream)
function water(r) {
  const T = new Tiles({ position: 3, normal: 3, aF: 3 }); for (const q of r.net.rivers) { let s = 0; const n = q.x.length, row = i => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), h = Math.atan2(q.z[b] - q.z[a], q.x[b] - q.x[a]), w = q.hw[i] + 2.2; return [-1, 0, 1].map(f => ({ p: [q.x[i] - Math.sin(h) * f * w, q.y[i], q.z[i] + Math.cos(h) * f * w], f: [f * w, q.hw[i], s] })); };
    let A = row(0); for (let i = 1; i < n; i++) { s += Math.hypot(q.x[i] - q.x[i - 1], q.z[i] - q.z[i - 1]); const B = row(i), t = T.at(A[1].p[0], A[1].p[2]), b = t.b, k = b.n; for (const v of [...A, ...B]) b.v({ position: [v.p[0] - t.ox, v.p[1], v.p[2] - t.oz], normal: [0, 1, 0], aF: v.f }); for (const c of [0, 1]) b.i.push(k + c, k + c + 1, k + c + 3, k + c + 1, k + c + 4, k + c + 3); A = B; } }
  return T;
}
function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x1d2a20, roughness: 0.07, metalness: 0, transparent: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uTime: U.uTime, uRain: U.uRain, tNz: { value: noiseTex() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aF; varying vec3 vF; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aF; vP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime, uRain; uniform sampler2D tNz; varying vec3 vF; varying vec3 vP; float gRip;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float e = vF.y - abs(vF.x), D = distance(vP, cameraPosition); vec4 n = texture2D(tNz, vec2(vF.x * .05, vF.z * .012 - uTime * .012)); gRip = 1. - smoothstep(60., 260., D);
        diffuseColor.rgb = mix(vec3(.105, .085, .05), diffuseColor.rgb, smoothstep(.0, 5., e)) * mix(.8, 1.2, n.r); diffuseColor.a = mix(.45, .97, smoothstep(-.4, 3.5, e)); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 q = vec2(vF.x, vF.z); float t = uTime; vec2 a = texture2D(tNz, q * vec2(.19, .11) - vec2(0., t * .1)).rg, b = texture2D(tNz, q * vec2(.61, .37) + vec2(t * .02, -t * .26)).gb, c = texture2D(tNz, vP.xz * .9 + t * .7).rb;
        vec2 g = ((a - .5) * .06 + (b - .5) * .06 * gRip + (c - .5) * .25 * uRain * gRip); vec3 wn = normalize(vec3(g.x, 1., g.y)); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); }`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(6e4));'); };
  m.customProgramCacheKey = () => 'hwy-water'; return m;
}
// ---- rest areas: a brick house under a hipped roof, two picnic shelters, a flagpole. walls: what a car runs into
const BRICK = [0.21, 0.085, 0.055], ROOF = [0.075, 0.07, 0.068], TRIM = [0.62, 0.6, 0.55], GLASS = [0.03, 0.04, 0.05], WOOD = [0.2, 0.13, 0.075];
function houses(w, r, T, walls, posts) {
  for (const P of r.net.pads) { const C = Math.cos(P.h), S = Math.sin(P.h), at = (u, v) => [P.x + C * u - S * v, P.z + S * u + C * v], t = T.at(P.x, P.z), b = t.b, B = (u, v, y, a, c, h, col, f = 1) => { const [x, z] = at(u, v); box(t, x, P.y + y, z, C, S, a, c, h, col, f); };
    const hip = (u, v, a, c, y, h, col) => { const e = [[-a, -c], [a, -c], [a, c], [-a, c]].map(([p, q]) => at(u + p, v + q)), g = [-(a - c * 0.9), a - c * 0.9].map(p => at(u + p, v)), y0 = P.y + y, y1 = y0 + h, f = (...q) => { const [A, D, E] = q, n = new V3(D[0] - A[0], D[2] - A[2], D[1] - A[1]).cross(new V3(E[0] - A[0], E[2] - A[2], E[1] - A[1])).normalize(), up = n.y < 0 ? -1 : 1, k = b.n; for (const o of q) b.v({ position: [o[0] - t.ox, o[2], o[1] - t.oz], normal: [n.x * up, n.y * up, n.z * up], color: col }); for (let j = 2; j < q.length; j++) up > 0 ? b.i.push(k, k + j - 1, k + j) : b.i.push(k, k + j, k + j - 1); };
      const E = e.map(p => [p[0], p[1], y0]), G = g.map(p => [p[0], p[1], y1]); f(E[0], E[1], G[1], G[0]); f(E[2], E[3], G[0], G[1]); f(E[1], E[2], G[1]); f(E[3], E[0], G[0]); };
    B(0, 0, -1, 8.4, 4.6, 1.15, CON); B(0, 0, 0.15, 7.6, 3.8, 2.75, BRICK, 0.8); B(0, 0, 2.9, 8.5, 4.7, 0.22, TRIM); hip(0, 0, 8.6, 4.8, 3.12, 2.1, ROOF);
    for (const u of [-4.6, 4.6]) { B(u, -3.8, 0.15, 0.55, 0.05, 2.15, TRIM); B(u, -3.83, 0.15, 0.46, 0.05, 2.05, [0.07, 0.1, 0.13]); } for (const u of [-1.5, 0, 1.5]) { B(u, -3.8, 0.75, 0.66, 0.05, 1.5, TRIM); B(u, -3.83, 0.8, 0.58, 0.05, 1.4, GLASS); }
    B(0, -9.4, -0.6, 10, 1.1, 0.68, CON); B(0, -6.4, -0.6, 1.4, 2.4, 0.7, CON);   // walks
    for (const u of [-15.5, 15.5]) { B(u, 1, -0.6, 2.6, 2.6, 0.68, CON); for (const [p, q] of [[-2.1, -2.1], [2.1, -2.1], [2.1, 2.1], [-2.1, 2.1]]) { B(u + p, 1 + q, 0, 0.09, 0.09, 2.5, WOOD); const [x, z] = at(u + p, 1 + q); posts.push({ x, z, y: P.y, r: 0.12, h: 2.5, t: 1 }); } hip(u, 1, 2.8, 2.6, 2.5, 1.2, ROOF); B(u, 1, 0.68, 0.95, 0.4, 0.06, WOOD); for (const q of [-0.75, 0.75]) B(u, 1 + q, 0.4, 0.95, 0.14, 0.05, WOOD); B(u, 1, 0.05, 0.08, 0.6, 0.64, WOOD); }
    const [fx, fz] = at(9.6, -7.2); bar(t, [fx, P.y - 0.2, fz], [fx, P.y + 9, fz], 0.05, ZINC); posts.push({ x: fx, z: fz, y: P.y, r: 0.06, h: 9, t: 1 });
    const c = [[-7.6, -3.8], [7.6, -3.8], [7.6, 3.8], [-7.6, 3.8]], N = [[0, -1], [1, 0], [0, 1], [-1, 0]]; c.forEach((p, i) => { const q = c[(i + 1) % 4], [x, z] = at(...p), [X, Z] = at(...q), [nu, nv] = N[i], n = [C * nu - S * nv, S * nu + C * nv]; walls.push({ kind: 'c', h: 3, pts: [x, P.y, z, ...n, X, P.y, Z, ...n] }); }); }
}
export class Highway {
  constructor(scene, world, road, q, { onAdd } = {}) {
    this.road = road; this.world = world; this.group = new THREE.Group(); this.group.name = 'highway'; scene.add(this.group); this.near = []; this.far = [];
    this.dist = /quest/i.test(q.name) ? 110 : 200;
    const add = (list, cast, recv = true) => { for (const m of list) { m.castShadow = cast; m.receiveShadow = recv; m.updateMatrix(); m.matrixAutoUpdate = false; this.group.add(m); if (m.isInstancedMesh) onAdd?.(m); } return list; };
    const plain = (g, m) => new THREE.Mesh(g, m), once = (g, m) => { const o = new THREE.InstancedMesh(g, m, 1); o.setMatrixAt(0, new THREE.Matrix4()); return o; };   // (only instanced meshes cast shadows here: look.js CasterSets)
    this.ready = (async () => {
      const lamps = planLights(world, road).map(lampHead); add(pavement(road, LOOK.night ? lamps : []).meshes(paveMaterial(), plain), false);
      for (const m of add(paint(planPaint(road), LOOK.night ? lamps : []).meshes(paintMaterial(), plain), false)) m.renderOrder = 1;
      const rails = planRails(world, road), con = solidMaterial(false), zinc = solidMaterial(true);
      const solid = bridges(world, road, rails), walls = [], posts = []; houses(world, road, solid, walls, posts); add(solid.meshes(con, once), true);
      for (const m of add(water(road).meshes(waterMaterial(), plain), false)) m.renderOrder = 1;
      const [a, b] = guardRails(rails); this.near = add(a.meshes(zinc, once), true); this.far = add(b.meshes(zinc, plain), false);
      const S = await signs(world, road, lamps); if (LOOK.night && LAMPS.installed) for (const m of add(glints(planReflectors(road, rails), lamps), false, false)) m.renderOrder = 3; add(S.F.meshes(S.m, plain), false); add(S.P.meshes(zinc, once), true);
      this.signs = S;
      this.body = new Walls([...rails, ...walls], [...planPiers(world, road), ...posts], S.posts);
    })();
  }
  walls(p, fwd, box, out) { this.body?.near(p, fwd, box, out); }
  // a sign's posts sheared off: it falls away from the car and lies there until the stage restarts
  broken(ev) {
    const s = ev.o.sign; if (!s || s.down) return; s.down = true; for (const p of this.signs.posts) if (p.sign === s) p.broken = true;
    const fx = Math.cos(s.yaw), fz = Math.sin(s.yaw), sg = ev.vx * fx + ev.vz * fz < 0 ? -1 : 1;
    for (const [t, a, b] of s.parts) { const at = t.mesh.geometry.attributes.position, p = at.array; for (let j = a * 3; j < b * 3; j += 3) { const x = p[j] + t.ox - s.x, z = p[j + 2] + t.oz - s.z, u = x * fx + z * fz, h = p[j + 1] - s.y, v = h * sg - u; p[j] += (v - u) * fx; p[j + 2] += (v - u) * fz; p[j + 1] = height(this.world, this.road, p[j] + t.ox, p[j + 2] + t.oz) + 0.1 + Math.abs(u) * 0.5; } at.needsUpdate = true; }
  }
  reset() { for (const s of this.signs?.list || []) if (s.down) { s.down = false; for (const [t, a, b] of s.parts) { const at = t.mesh.geometry.attributes.position; at.array.set(t.b.a.position.slice(a * 3, b * 3), a * 3); at.needsUpdate = true; } } for (const p of this.signs?.posts || []) p.broken = false; }
  // before every pass: rails in full near the eye, a band beyond
  cull(cam) {
    const e = cam.matrixWorld.elements, x = e[12], z = e[14], D = this.dist + TILE * 0.5, on = m => Math.max(Math.abs(m.position.x - x), Math.abs(m.position.z - z)) < D;
    for (const m of this.near) m.visible = on(m); for (const m of this.far) m.visible = !on(m);
  }
}
