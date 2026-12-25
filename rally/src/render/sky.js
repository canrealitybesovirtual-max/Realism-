// Sky, sun and image-based light from one physically based model (docs/VISUALS.md).
//  - The sun direction is decided by the seed (same stage, same light, for every player).
//  - An atmosphere (Rayleigh + Mie + ozone, Bruneton / Hillaire constants; single scattering plus
//    Hillaire's 2020 multiple-scattering closure, so the zenith is a deep blue and the horizon pale by
//    itself) is integrated once on the CPU into a small sky-radiance table, in the same units as the sun
//    light (three's lux-like units: a directional light of intensity E gives irradiance E).
//    The sun colour and intensity at the ground are the transmittance of that same atmosphere,
//    so a low sun is warm and dimmer, and the sun : sky ratio comes out of the physics
//    (about 5-7 : 1 on a clear day, mostly sky when overcast).
//  - The visible sky dome, the fog / aerial-perspective colours and the environment map (IBL)
//    are all made from that table, so the sky you see is the sky that lights the scene.
//  - Clouds are ray-marched once, while the stage loads, into a panorama the dome and the env capture read with one
//    fetch (src/render/clouds.js): cumulus with sun-lit tops and shaded flat bases, high cirrus, the overcast deck.
//    Under a closed deck, fog or snowfall there is no direct sun at all: every shadow and glint is the sky's.
//  - Night (LOOK.night, the 'Night' time of day): LOOK.sunDir is a gibbous moon (~0.08 lux, 34 deg up). The moonlit
//    sky is the same single-scattering sky lit by the moon (moonlight is sunlight off grey rock, a little redder),
//    so the whole chain (sky, IBL, fog colours, the key light and its shadows) scales down together; plus airglow
//    (the moonless sky's own ~2e-4 cd/m2, brighter toward the horizon), stars and the moon's disk on the dome. The eye's
//    side (metering, adaptation to the own lamps, rod vision) is in look.js.
import * as THREE from 'three';
import { U, noiseTex } from './materials.js';
import { LOOK } from './look.js';
import { bakeClouds } from './clouds.js';
import { hash } from '../gen/rng.js';
import { WEATHER } from '../gen/world.js';

// ---- per-biome atmosphere and ground ---------------------------------------------------------
const AIR = {   // turbidity (haze), ground albedo (bounce light), canopy share of the horizon, fair-weather clouds [cumulus cover, cirrus]
  forest:   { turb: 2.6, alb: [0.10, 0.12, 0.07], canopy: 1.0, clouds: [0.34, 0.45] },
  snow:     { turb: 2.1, alb: [0.72, 0.75, 0.80], canopy: 0.8, clouds: [0.2, 0.7] },
  mountain: { turb: 2.0, alb: [0.16, 0.16, 0.13], canopy: 0.35, clouds: [0.4, 0.3] },
  desert:   { turb: 3.2, alb: [0.38, 0.29, 0.20], canopy: 0.0, clouds: [0.14, 0.8] },
  mud:      { turb: 3.0, alb: [0.12, 0.13, 0.08], canopy: 0.35, clouds: [0.42, 0.3] },
  tarmac:   { turb: 2.8, alb: [0.11, 0.12, 0.08], canopy: 0.6, clouds: [0.36, 0.4] },
  interstate: { turb: 3.2, alb: [0.11, 0.12, 0.07], canopy: 0.6, clouds: [0.34, 0.45] },
};
// cloud cover and how much of the clear-day light remains
const COVER = { clear: 0.18, overcast: 0.72, rain: 1, fog: 0.92, snow: 0.95 };
// the low cloud under an overcast deck (clouds.js): broken stratocumulus, rain's dark ragged scud under a deck with heavy
// folds, none in fog / snowfall
const CLOUDS = { overcast: { cover: 0.62, cirrus: 0, base: 850, low: 0.9 }, rain: { cover: 0.55, cirrus: 0, base: 600, low: 0.95, dim: 0.68, fold: 1.4 }, fog: { cover: 0, cirrus: 0, base: 600, low: 0 }, snow: { cover: 0.5, cirrus: 0, base: 700, low: 0.35 } };

// ---- the sun from the seed ------------------------------------------------------------------
// Elevation 24-44 deg on clear days (long, readable shadows; never noon-flat), higher and
// irrelevant under cloud. Azimuth anywhere.
export function sunFor(world) {
  const a = hash(world.seed, 0x5a11) / 4294967296, e = hash(world.seed, 0x5a12) / 4294967296;
  const elev = THREE.MathUtils.degToRad(world.weather === 'clear' ? 24 + 20 * e : 32 + 22 * e), az = a * Math.PI * 2;
  return new THREE.Vector3(Math.cos(elev) * Math.cos(az), Math.sin(elev), Math.cos(elev) * Math.sin(az)).normalize();
}

// ---- atmosphere (metres, per-metre coefficients) ---------------------------------------------
const RE = 6360e3, RT = 6460e3, H0 = 300;
const BR = [5.802e-6, 13.558e-6, 33.1e-6], HR = 8000, HM = 1200, BMS = 3.996e-6, BME = 4.40e-6, BO = [0.65e-6, 1.881e-6, 0.085e-6], G = 0.8;
const E0 = 6.0;                       // sun irradiance above the atmosphere (sets the unit scale)
// real aerosols also scatter broadly (dust, pollen: not only the forward lobe G): a gain on the sky plus a small
// grey share of its luminance, calibrated to measured clear-sky diffuse fractions (~14-20 % of the global
// horizontal irradiance at 25-45 deg sun). Kept small: a large grey share is what washes a sky out.
const SKY_A = 1.6, SKY_B = 0.24;
function dens(h) { return [Math.exp(-h / HR), Math.exp(-h / HM), Math.max(0, 1 - Math.abs(h - 25000) / 15000)]; }
function hitTop(px, py, pz, dx, dy, dz) { const b = px * dx + py * dy + pz * dz, c = px * px + py * py + pz * pz - RT * RT; return -b + Math.sqrt(Math.max(0, b * b - c)); }
function hitGround(px, py, pz, dx, dy, dz) { const b = px * dx + py * dy + pz * dz, c = px * px + py * py + pz * pz - RE * RE, d = b * b - c; if (d < 0 || b > 0) return -1; return -b - Math.sqrt(d); }
// optical depth (r,g,b extinction) from a point to space along d; Infinity when the earth is in the way
function tauToSpace(px, py, pz, dx, dy, dz, mie, n = 24) {
  if (hitGround(px, py, pz, dx, dy, dz) > 0) return [Infinity, Infinity, Infinity];
  const T = hitTop(px, py, pz, dx, dy, dz); const out = [0, 0, 0]; let prev = 0;
  for (let i = 1; i <= n; i++) {
    const t = T * (i / n) ** 2, dt = t - prev, tm = (t + prev) / 2; prev = t;
    const x = px + dx * tm, y = py + dy * tm, z = pz + dz * tm, h = Math.hypot(x, y, z) - RE, [r, m, o] = dens(h);
    for (let k = 0; k < 3; k++) out[k] += (BR[k] * r + BME * mie * m + BO[k] * o) * dt;
  }
  return out;
}
const phaseR = c => 3 / (16 * Math.PI) * (1 + c * c);
const phaseM = c => 3 / (8 * Math.PI) * (1 - G * G) * (1 + c * c) / ((2 + G * G) * Math.pow(1 + G * G - 2 * G * c, 1.5));

// Sky radiance table: equirect, u = azimuth, v = elevation with more rows near the horizon
// (v = 0.5 + 0.5 sign(e) sqrt(|e| / 90 deg)). Same mapping in GLSL (skyUV).
const LW = 128, LH = 64;
function skyTable(sun, turb, alb) {
  const mie = Math.max(0.2, (turb - 1) / 1.1);
  // sun transmittance as a function of height (the sun direction barely changes over the path)
  const NH = 48, tauH = [];
  for (let i = 0; i < NH; i++) { const h = 60000 * (i / (NH - 1)) ** 2; tauH.push(tauToSpace(0, RE + h, 0, sun.x, sun.y, sun.z, mie, 16)); }
  const tauSun = h => { const f = Math.sqrt(Math.min(1, Math.max(0, h / 60000))) * (NH - 1), i = Math.min(NH - 2, Math.floor(f)), a = f - i; return [0, 1, 2].map(k => tauH[i][k] * (1 - a) + tauH[i + 1][k] * a); };
  // multiple scattering (Hillaire 2020): per height, the light scattered once toward the point from every direction
  // (ground bounce included), times the closed sum of all further isotropic orders 1 / (1 - f)
  const NM = 24, msH = [], gE = tauH[0].map((t, k) => Math.exp(-t) * Math.max(0, sun.y) * alb[k] / Math.PI);
  for (let i = 0; i < NM; i++) {
    const py = RE + 60000 * (i / (NM - 1)) ** 2 + 1, L = [0, 0, 0], F = [0, 0, 0];
    for (let a = 0; a < 48; a++) {
      const c = -1 + (Math.floor(a / 6) + 0.5) / 4, s = Math.sqrt(1 - c * c), ph = (a % 6 + 0.5) / 6 * Math.PI * 2, dx = s * Math.cos(ph), dz = s * Math.sin(ph);
      const tg = hitGround(0, py, 0, dx, c, dz), T = tg > 0 ? tg : hitTop(0, py, 0, dx, c, dz), tc = [0, 0, 0]; let prev = 0;
      for (let k = 1; k <= 14; k++) {
        const t = T * (k / 14) ** 2, dt = t - prev, tm = (t + prev) / 2; prev = t;
        const h = Math.hypot(dx * tm, py + c * tm, dz * tm) - RE, [r, m, o] = dens(h), ts = tauSun(h);
        for (let q = 0; q < 3; q++) { const sc = BR[q] * r + BMS * mie * m, ext = BR[q] * r + BME * mie * m + BO[q] * o, tr = Math.exp(-(tc[q] + ext * dt * 0.5)) * sc * dt; L[q] += tr * Math.exp(-ts[q]) / (4 * Math.PI); F[q] += tr; tc[q] += ext * dt; }
      }
      if (tg > 0) for (let q = 0; q < 3; q++) L[q] += Math.exp(-tc[q]) * gE[q];
    }
    msH.push(L.map((l, q) => l / 48 / (1 - F[q] / 48)));
  }
  const msAt = h => { const f = Math.sqrt(Math.min(1, Math.max(0, h / 60000))) * (NM - 1), i = Math.min(NM - 2, Math.floor(f)), a = f - i; return [0, 1, 2].map(k => msH[i][k] * (1 - a) + msH[i + 1][k] * a); };
  const data = new Float32Array(LW * LH * 4), N = 28, p0y = RE + H0;
  for (let j = 0; j < LH; j++) {
    const v = (j + 0.5) / LH, s = Math.sign(v - 0.5), e = s * ((v - 0.5) * 2) ** 2 * Math.PI / 2;
    const ee = Math.max(e, -0.02);   // below the horizon: reuse the horizon (terrain covers it)
    for (let i = 0; i < LW; i++) {
      const az = ((i + 0.5) / LW - 0.5) * Math.PI * 2, dx = Math.cos(ee) * Math.cos(az), dy = Math.sin(ee), dz = Math.cos(ee) * Math.sin(az);
      const tg = hitGround(0, p0y, 0, dx, dy, dz), tEnd = tg > 0 ? tg : hitTop(0, p0y, 0, dx, dy, dz);
      const c = dx * sun.x + dy * sun.y + dz * sun.z, pr = phaseR(c), pm = phaseM(c);
      const L = [0, 0, 0], tc = [0, 0, 0]; let prev = 0;
      for (let k = 1; k <= N; k++) {
        const t = tEnd * (k / N) ** 2, dt = t - prev, tm = (t + prev) / 2; prev = t;
        const x = dx * tm, y = p0y + dy * tm, z = dz * tm, h = Math.hypot(x, y, z) - RE, [r, m, o] = dens(h), ts = tauSun(h), ms = msAt(h);
        for (let q = 0; q < 3; q++) {
          const ext = BR[q] * r + BME * mie * m + BO[q] * o, mid = tc[q] + ext * dt * 0.5;
          L[q] += (Math.exp(-(mid + ts[q])) * (BR[q] * r * pr + BMS * mie * m * pm) + Math.exp(-mid) * ms[q] * (BR[q] * r + BMS * mie * m)) * dt;
          tc[q] += ext * dt;
        }
      }
      const o = (j * LW + i) * 4, gl = (0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2]) * SKY_B; for (let q = 0; q < 3; q++) data[o + q] = (L[q] * SKY_A + gl) * E0;
      // through tens of km of low haze every order of scattering has mixed: the last degrees above the horizon go white
      // (a low sun is already reddened on its way in: the horizon on its side keeps the colour, the one across from it
      // gets the last red light thrown back over the blue, a pale rose, not the table's green)
      const low = 1 - THREE.MathUtils.smoothstep(sun.y, 0.1, 0.35), across = low * (0.5 - 0.5 * c), rose = low * Math.max(0, -c);
      const wh = (0.6 + 0.2 * rose) * Math.exp(-Math.max(0, e) / 0.11) * Math.max(1 - low, across), lo = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2], to = [1 + 0.08 * rose, 1 - 0.03 * rose, 1.04 + 0.03 * rose];
      for (let q = 0; q < 3; q++) data[o + q] += (lo * to[q] - data[o + q]) * wh; data[o + 3] = 1;
    }
  }
  const sunT = tauToSpace(0, p0y, 0, sun.x, sun.y, sun.z, mie, 64).map(t => Math.exp(-t) * E0);
  return { data, sunE: sunT, mie };
}
// cosine-weighted irradiance on an up-facing surface, and the radiance just above the horizon (~2 deg): right under
// the sun, and averaged over the half of the sky away from it
function tableStats(data, sun) {
  const E = [0, 0, 0], hs = [0, 0, 0], ha = [0, 0, 0]; let ws = 0, wa = 0;
  for (let j = LH / 2; j < LH; j++) {
    const v0 = j / LH, v1 = (j + 1) / LH, e0 = ((v0 - 0.5) * 2) ** 2 * Math.PI / 2, e1 = ((v1 - 0.5) * 2) ** 2 * Math.PI / 2, em = (e0 + e1) / 2;
    const dw = (Math.sin(e1) - Math.sin(e0)) * (2 * Math.PI / LW), cosT = Math.sin(em);
    for (let i = 0; i < LW; i++) {
      const o = (j * LW + i) * 4; for (let k = 0; k < 3; k++) E[k] += data[o + k] * cosT * dw;
      if (em > 0.02 && em < 0.05) { const az = ((i + 0.5) / LW - 0.5) * Math.PI * 2, c = (Math.cos(az) * sun.x + Math.sin(az) * sun.z) / Math.max(1e-3, Math.hypot(sun.x, sun.z));
        if (c > 0.97) { for (let k = 0; k < 3; k++) hs[k] += data[o + k]; ws++; } else if (c < 0.1) { for (let k = 0; k < 3; k++) ha[k] += data[o + k]; wa++; } }
    }
  }
  return { E, horizSun: hs.map(x => x / ws), horizAway: ha.map(x => x / wa) };
}
const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// GLSL shared by the dome and the env capture: the clear sky from the table, the baked clouds over it
const SKY_GLSL = /* glsl */`
uniform sampler2D uLut, uClouds, tNz; uniform vec3 uSunDir, uSunE, uAlb; uniform float uSkyE, uCloudK, uCanopy, uTime, uFogD, uGlare;
varying vec3 vD;
float skyCov = 0.;   // cloud in front of the last skyRadiance direction (sun disk, stars)
float sh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(sh(i),sh(i+vec2(1,0)),f.x), mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x), f.y); }
vec3 skyRadiance(vec3 d){
  float y = max(d.y, -.02), e = sqrt(abs(asin(y)) / 1.5707963), az = atan(d.z, d.x) / 6.2831853 + .5;
  vec3 L = texture2D(uLut, vec2(az, .5 + .5 * sign(y) * e)).rgb;
  // the panorama turns very slowly (the clouds' drift; ~1 deg a minute)
  vec2 cu = vec2(az + uTime * 5e-5, y > 0. ? e : 0.);
  #ifdef CLOUD_FRAY
  cu += (texture2D(tNz, d.xz / (y + .3) * 3.).ba - .5) * CLOUD_FRAY;   // a texel of the panorama covers 2-3 pixels of a headset: this frays its edges at the pixel's own size
  #endif
  vec4 C = texture2D(uClouds, cu);
  skyCov = C.a;
  return L * (1. - C.a) + C.rgb * uCloudK;
}
`;
// haze toward the sky at infinite distance (the table already holds the clear air)
const ATMO_SKY = /* glsl */`
vec3 atmoSky(vec3 L, vec3 d){
  float Tm = exp(-uFogD * exp(-AT_B * cameraPosition.y) / (max(d.y, 2e-3) * AT_B));
  return mix(atHaze(d), L, Tm);
}
`;
// ---- night ---------------------------------------------------------------------------------------------------
// A gibbous moon: ~0.08 lux at 34 deg (a full moon ~0.25; the light drops fast with the phase), i.e. the sun's light
// x 1.4e-6, its colour a little redder (the moon's albedo rises toward red). So beside the own lamps (look.js adaptNight)
// the sky is almost black and the clouds a faint soft tone, as in any photo of a night stage. Airglow: ~2e-4 cd/m2 at the
// zenith, x ~3 at the horizon.
const MOON = 0.08 / 128000 / Math.sin(34 * Math.PI / 180) * 1.25, MOON_COL = [1.05, 1.0, 0.9], AIRGLOW = 2e-4 / (128000 / E0), AIRGLOW_COL = [0.92, 1.0, 0.9];
function moonlit(tab) {
  const d = tab.data;
  for (let j = 0; j < LH; j++) {
    const v = (j + 0.5) / LH, e = Math.max(0, Math.sign(v - 0.5) * ((v - 0.5) * 2) ** 2 * Math.PI / 2), ag = AIRGLOW / Math.sqrt(1 - 0.9 * Math.cos(e) ** 2);   // van Rhijn: a longer path through the glowing layer toward the horizon
    for (let i = 0; i < LW; i++) { const o = (j * LW + i) * 4; for (let k = 0; k < 3; k++) d[o + k] = d[o + k] * MOON * MOON_COL[k] + ag * AIRGLOW_COL[k]; }
  }
  tab.sunE = tab.sunE.map((x, k) => x * MOON * MOON_COL[k]);
}
// stars on the dome: a grid on the cube faces (0.12 deg cells, four in 1024 hold a star: ~900 per sr), brightness from a
// steep distribution, so a few dozen stand out beside the own lamps and the rest fade in when they go off; hidden by cloud,
// dimmed by the air toward the horizon. The cells are drawn by an integer hash: the bits of a sine hash are too coarse
// to pick one cell in hundreds. The moon: 0.6 deg across, lit from its upper left (the phase its light belongs to), with
// grey maria; the eye adapts to it on its own, so it is drawn just under white beside the lamp-lit road, not at its true
// level (x 300), where disk, phase and maria would burn out to one white dot
const STARS_GLSL = /* glsl */`
float starField(vec3 d) {
  vec3 a = abs(d); vec2 uv; uint f;
  if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; f = d.x > 0. ? 0u : 1u; } else if (a.y > a.z) { uv = d.xz / a.y; f = d.y > 0. ? 2u : 3u; } else { uv = d.xy / a.z; f = d.z > 0. ? 4u : 5u; }
  vec2 g = uv * 480. + 512., c = floor(g); uint n = uint(c.x) + (uint(c.y) << 10u) + (f << 20u);
  n = n * 747796405u + 2891336453u; n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u; n = (n >> 22u) ^ n;   // PCG
  if ((n & 1023u) > 3u) return 0.;
  vec2 o = vec2(float((n >> 10u) & 63u), float((n >> 16u) & 63u)) / 63. * .2 + .4; float r = length(g - c - o);
  return pow(float(n >> 22u) / 1023., 6.) * smoothstep(.4, .1, r);
}
float moonDisk(vec3 d) {
  vec3 X = normalize(cross(uSunDir, vec3(0., 1., 0.))); vec2 p = vec2(dot(d, X), dot(d, cross(X, uSunDir))) / .0052; float r2 = dot(p, p);
  if (r2 > 1.1 || dot(d, uSunDir) < 0.) return 0.;
  float lit = smoothstep(-.02, .5, dot(vec3(p, sqrt(max(1. - r2, 0.))), vec3(-.80, .38, .46)));
  return smoothstep(1.05, .92, r2) * lit * (.45 + .55 * smoothstep(.25, .75, sn(p * 1.7 + 4.) * .7 + sn(p * 5. + 9.) * .3));
}
`;
const STARS_ADD = /* glsl */`L += vec3(.92, .96, 1.) * 3e-5 * starField(d) * (1. - skyCov) * smoothstep(.0, .25, d.y);`;
export function makeSky(scene, renderer, B, weather, q, biome = 'forest') {
  const sunDir = LOOK.sunDir, A = AIR[biome] || AIR.forest, cover = COVER[weather] ?? 0.2;
  const turb = A.turb + (weather === 'fog' ? 1.5 : weather === 'clear' ? 0 : 0.6);
  const t0 = performance.now();
  const tab = skyTable(sunDir, turb, A.alb), night = !!LOOK.night;
  if (night) moonlit(tab);
  const st = tableStats(tab.data, sunDir);
  // weather: how much direct sun gets through, and the overcast sky that replaces the clear one
  const cv = Math.max(0, (cover - 0.2) / 0.8);                    // scattered fair-weather cloud does not dim the sun
  // a closed deck, fog and snowfall let no direct sun through (nothing casts a shadow or glints under them, and look.js
  // skips the shadow maps): its light is part of the deck's
  const sunVis = weather in CLOUDS ? 0 : 1;
  const sunH = lum(tab.sunE) * sunDir.y, skyClear = lum(st.E);
  const totalClear = sunH + skyClear, keep = 1 - 0.72 * cv;          // overcast days are ~0.3x as bright
  const ovW = Math.min(1, Math.max(0, (cover - 0.25) / 0.6));
  const skyTarget = Math.max(skyClear, totalClear * keep - sunVis * sunH);
  // the deck's luminance from the zenith Lz down to ovK Lz at the horizon: the CIE overcast sky has 1/3 and a rain sky
  // comes near it (weight over the hills); seen under broken low cloud, or in fog, the horizon is about as bright as the
  // zenith. E = 2 pi (1/3 + ovK / 6) Lz
  const ovK = { rain: 0.4, overcast: 1 }[weather] ?? 0.95, Eov = 2 * Math.PI * (1 / 3 + ovK / 6);
  const ovLum = ovW > 0 ? Math.max(0, skyTarget - (1 - ovW) * skyClear) / (ovW * Eov) : 0;
  const ovTint = weather === 'rain' ? [0.93, 0.96, 1.0] : [0.96, 0.975, 1.0];
  // brighter deck toward the hidden sun: the glow's cosine-weighted mean over the dome is divided out, so the sky's
  // irradiance (and with it exposure and IBL) stays as calibrated; only its direction changes
  const ovGlow = ovW > 0 ? (weather === 'rain' ? 1.6 : weather === 'snow' || weather === 'fog' ? 1.2 : 1.7) * Math.max(0.3, 1 - sunDir.y * 0.6) : 0;
  let gm = 0, gw = 0;
  for (let j = 0; j < 24; j++) for (let i = 0; i < 48; i++) {
    const e = (j + 0.5) / 24 * Math.PI / 2, az = (i + 0.5) / 48 * Math.PI * 2, dx = Math.cos(e) * Math.cos(az), dy = Math.sin(e), dz = Math.cos(e) * Math.sin(az);
    const w = dy * Math.cos(e) * (ovK + (1 - ovK) * dy), c = Math.max(0, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z); gm += w * (1 + ovGlow * c * c * c); gw += w;
  }
  const glowMean = gm / gw;
  const skyE = ovW > 0 ? skyTarget : skyClear, skyRGB = st.E.map((x, k) => x * (1 - ovW) + ovTint[k] * ovLum * Eov * ovW);
  const sunE = tab.sunE.map(x => x * sunVis);                        // rgb irradiance, perpendicular
  const sunMax = Math.max(...tab.sunE), sunI = sunMax * sunVis, sunCol = new THREE.Color(...tab.sunE.map(x => x / sunMax));
  // half-float table (core linear filtering everywhere, Quest included)
  const half = new Uint16Array(tab.data.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(tab.data[i]);
  const lut = new THREE.DataTexture(half, LW, LH, THREE.RGBAFormat, THREE.HalfFloatType);
  lut.wrapS = THREE.RepeatWrapping; lut.wrapT = THREE.ClampToEdgeWrapping; lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.needsUpdate = true;
  // ---- fog / aerial perspective colours (look.js atmosphere chunk) from the same sky: haze far away is the sky just
  // above the horizon, so ridges fade into it with no line. An even part plus a Henyey-Greenstein lobe toward the sun,
  // fitted to the table's horizon right under the sun and across from it (overcast: to the deck and its glow)
  const cosE = Math.max(0.05, Math.hypot(sunDir.x, sunDir.z)), hg = c => 0.64 / (12.566 * (1.36 - 1.2 * c) ** 1.5), dHG = hg(cosE) - hg(-1);
  const ovBase = ovLum * ovK / glowMean, fsun = [0, 1, 2].map(k => ((1 - ovW) * Math.max(0, st.horizSun[k] - st.horizAway[k]) + ovW * ovTint[k] * ovBase * ovGlow * cosE ** 3) / dHG);
  const fiso = [0, 1, 2].map(k => Math.max(0, (1 - ovW) * st.horizAway[k] + ovW * ovTint[k] * ovBase - fsun[k] * hg(-1)));
  LOOK.setAtmosphere({ sunDir, sunE, skyE, fiso, fsun, ovW, far: q.farField });
  scene.fog = new THREE.FogExp2(new THREE.Color(...fiso), 0.0006); scene.background = null;
  const fogD = (WEATHER[weather]?.fog ?? 0.0004) * (q.fog ?? 1);
  const alb = A.alb;
  // the road's mirror corridor (materials.js roadIBL): the forest edge beside the road as a wall of dark crowns
  // (same colour as the env map's treeline), height from the biome's canopy share and the tree density
  { const sunHz = Math.max(...sunE) * Math.max(0, sunDir.y), k = (skyE * 0.8 + sunHz * 0.15) / Math.PI;
    U.uCorr.value.set(0.045 * k, 0.06 * k, 0.035 * k, 20 * A.canopy * Math.min(1, B.treeDensity * 1.2));
    // the ground the car mirrors: sky plus the sun on the open road (trees shade part of it), the verge's albedo
    const gE = (skyE + sunHz * 0.6) / Math.PI; U.uGroundE.value = gE; U.uVergeL.value.set(alb[0] * gE * 0.8, alb[1] * gE * 0.8, alb[2] * gE * 0.8); }
  // ---- clouds: marched once into a panorama (clouds.js)
  const skyRad = st.E.map(x => x / Math.PI), gndRad = alb.map((x, k) => x * (sunE[k] * Math.max(0, sunDir.y) + st.E[k]) / Math.PI);
  const cl = bakeClouds(renderer, { sunDir, sunE, amb: skyRad, gnd: gndRad, ...CLOUDS[weather] || { cover: A.clouds[0], cirrus: A.clouds[1], base: 1300, low: 1 }, ovL: ovTint.map(x => x * ovLum / glowMean), ovW, ovGlow, ovK, seed: (Math.atan2(sunDir.z, sunDir.x) / (2 * Math.PI) * 17.3 + 40 + Object.keys(AIR).indexOf(biome) * 0.377) % 1, lo: q.texQ === 'lo' });   // the sun's azimuth is the seed's: every player gets the same clouds, every biome its own
  const uni = () => ({
    uLut: { value: lut }, uClouds: { value: cl.texture }, uCloudK: { value: cl.K }, uSunDir: { value: sunDir }, uSunE: { value: new THREE.Vector3(...sunE) }, uSkyE: { value: skyE },
    uGlare: { value: q.post ? 0.6 : 1 }, uAlb: { value: new THREE.Vector3(...alb) }, uFogD: { value: fogD }, uCanopy: { value: A.canopy * Math.min(1, B.treeDensity * 1.2) }, uTime: U.uTime,
  });
  // ---- the visible dome: sky + sun disk + clouds, then the same haze as the terrain at infinity
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...uni(), tNz: { value: noiseTex() } }, defines: { CLOUD_FRAY: `vec2(${cl.fray.map(x => x.toFixed(6)).join(', ')})` },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: SKY_GLSL + LOOK.atmoGLSL() + ATMO_SKY + (night ? STARS_GLSL : '') + /* glsl */`
      void main(){ vec3 d = normalize(vD); vec3 L = skyRadiance(d);
        float sd = dot(d, uSunDir);
        // the sun: a disk far past white and the bright air right around it, falling off with the square of the angle.
        // Only where the sky is seen, so trees and ridges in front cut it like real backlight; the glare in the lens,
        // which lies over them too, is look.js sunGlare. A closed deck, fog and snowfall hide the disk: the glow in the
        // deck is all that shows where the sun stands
        ${ovW > 0 ? '' : `float x = max(1. - sd, 0.);
        L += uSunE * (1. - skyCov) * (${night ? '30. * moonDisk(d)' : '24. * smoothstep(4.5e-5, 3.2e-5, x) * step(0., d.y)'} + uGlare / (1. + 1.4e4 * x));`}
        ${night && ovW < 1 ? STARS_ADD : ''}
        L = atmoSky(L, d);
        gl_FragColor = vec4(L, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  domeMat.addEventListener('dispose', cl.dispose);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3800, 48, 24), domeMat); dome.frustumCulled = false; dome.renderOrder = 0.9;   // after everything solid, on what is left of the view (the stones' shades, a multiplier, come at 1: fx.js)
  scene.add(dome);
  // ---- the sun light (look.js turns it into shadow cascades)
  const sun = new THREE.DirectionalLight(sunCol, sunI);
  sun.position.copy(sunDir).multiplyScalar(200); scene.add(sun, sun.target);
  // ---- IBL: render the same sky (no sun disk; the sun is the directional light) plus ground
  // and, around forest roads, the treeline, into a cube and prefilter it
  const envMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uni(),
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: SKY_GLSL + LOOK.atmoGLSL() + ATMO_SKY + /* glsl */`
      void main(){ vec3 d = normalize(vD); vec3 L = skyRadiance(d);
        // treeline: dark crowns up to ~12 deg (ragged), lit a little on the sun side
        float az = atan(d.z, d.x); float top = (.08 + .14 * sn(vec2(az * 9., 1.)) + .05 * sn(vec2(az * 37., 2.))) * uCanopy;
        float wall = (1. - smoothstep(top - .02, top + .01, d.y)) * step(-.01, d.y) * step(.001, uCanopy);
        vec3 crown = mix(vec3(.045, .06, .035), uAlb * .6, smoothstep(.4, .7, uAlb.g));   // snow-laden in the snow biome
        vec3 Lw = crown * (uSunE * max(dot(normalize(vec3(d.x, 0., d.z)), -uSunDir), 0.) * .35 + uSkyE * .8) / 3.14159;
        L = mix(L, Lw, wall);
        // banks, slopes and trees all around throw the day's light back too: about a quarter of what flat ground in the
        // shade sees is lit surroundings, not sky. Nothing much in a dark forest, but the reason why shade on snow is a
        // light blue-grey instead of navy, and why a desert's shade is warm
        L += .75 * max(1. - d.y, 0.) * step(0., d.y) * uAlb * (uSunE * max(uSunDir.y, 0.) + uSkyE) / 3.14159;
        L = atmoSky(L, d);
        if (d.y < 0.) L = mix(L, uAlb * (uSunE * max(uSunDir.y, 0.) + uSkyE) / 3.14159, smoothstep(0., -.05, d.y));   // the ground's bounce
        gl_FragColor = vec4(L, 1.); }`,
  });
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), envMat));
  const cubeRT = new THREE.WebGLCubeRenderTarget(q.texQ === 'lo' ? 64 : 128, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cubeCam = new THREE.CubeCamera(0.5, 200, cubeRT); envScene.add(cubeCam);
  const pm = new THREE.PMREMGenerator(renderer);
  cubeCam.update(renderer, envScene);
  const env = pm.fromCubemap(cubeRT.texture);
  scene.environment = env.texture; scene.environmentIntensity = 1;
  if ('environmentRotation' in scene) scene.environmentRotation.set(0, 0, 0);
  cubeRT.dispose(); pm.dispose(); envMat.dispose();
  // Optional: a real HDRI for the IBL instead (?ibl=hdri), rescaled so its sky irradiance
  // matches this sky (E_up measured offline per file; files with a sun in them are not used).
  const P = new URLSearchParams(location.search);
  if (P.get('ibl') === 'hdri' && HDRI_E[B.ibl] && !HDRI_E[B.ibl].sun) {
    import('./assets.js').then(({ hdr }) => hdr(B.ibl)).then(t => { const p2 = new THREE.PMREMGenerator(renderer); scene.environment = p2.fromEquirectangular(t).texture; scene.environmentIntensity = skyE / HDRI_E[B.ibl].E; t.dispose(); p2.dispose(); }).catch(() => {});
  }
  const info = { sunElevDeg: +(Math.asin(sunDir.y) * 57.2958).toFixed(1), sunI: +sunI.toPrecision(3), sunCol: sunCol.toArray().map(x => +x.toFixed(3)), sunH: +(sunI * sunDir.y * lum(sunCol.toArray())).toFixed(3),
    skyE: +skyE.toPrecision(3), night, ratio: +((sunI * sunDir.y * lum(sunCol.toArray())) / skyE).toFixed(2), cover, lux: +((sunI * lum(sunCol.toArray()) * sunDir.y + skyE) * 128000 / E0).toPrecision(3), ms: +(performance.now() - t0).toFixed(0) };
  LOOK.skyInfo = info; const eTotal = sunI * lum(sunCol.toArray()) * sunDir.y + skyE;
  return {
    dome, sun, fogCol: scene.fog.color, sunDir, info, sunE, skyE, skyRGB,
    // total horizontal irradiance, and what a camera's average metering of the view sees (look.js exposure): the open
    // ground and the sky low over the horizon (a low sun: dark ground under a bright sky, exposed for in between)
    // (a deck's mean over its lowest 20 deg stands for the horizon)
    eTotal, eMeter: 0.5 * eTotal + 0.5 * Math.PI * (0.35 * lum(fsun) * dHG + lum(fiso) + lum(fsun) * hg(-1)) * (1 + ovW * 0.35 * (1 - ovK) / ovK),
    // bright open ground (snow, pale desert under a dusty sky): a camera meters off it and stops down
    exposureK: { snow: 0.97, desert: 0.84 }[biome] ?? 1,
    lightK: (night ? MOON : 1) * (sunVis || 0.15),   // the light level against the daylight calibration (look.js uLightK); under a deck only its glow comes through a leaf
    follow(p) { dome.position.copy(p); domeMat.uniforms.uFogD.value = scene.fog.density; },
  };
}
// Sky irradiance (E_up, sun excluded) of the shipped HDRIs, measured with tools (hdrstat).
const HDRI_E = { misty_pines: { E: 8.0 }, kloofendal_overcast: { E: 4.05 }, snowy_forest: { E: 3.15, sun: true }, drakensberg_solitary_mountain: { E: 0.6, sun: true } };
// for tools / tests: physical numbers of a sky without a renderer
export function skyNumbers(sunDir, turb = 2.6) { const t = skyTable(sunDir, turb, AIR.forest.alb), s = tableStats(t.data, sunDir); return { sunE: t.sunE, skyE: s.E, horizSun: s.horizSun, horizAway: s.horizAway }; }
