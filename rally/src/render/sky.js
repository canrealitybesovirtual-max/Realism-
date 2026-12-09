// Sky, sun and image-based light from one physically based model (docs/VISUALS.md).
//  - The sun direction is decided by the seed (same stage, same light, for every player).
//  - A single-scattering atmosphere (Rayleigh + Mie + ozone, Bruneton / Hillaire constants) is
//    integrated once on the CPU into a small sky-radiance table, in the same units as the sun
//    light (three's lux-like units: a directional light of intensity E gives irradiance E).
//    The sun colour and intensity at the ground are the transmittance of that same atmosphere,
//    so a low sun is warm and dimmer, and the sun : sky ratio comes out of the physics
//    (about 5-7 : 1 on a clear day, mostly sky when overcast).
//  - The visible sky dome, the fog / aerial-perspective colours and the environment map (IBL)
//    are all made from that table, so the sky you see is the sky that lights the scene.
//  - Weather: a cloud layer on the dome; overcast blends toward a CIE overcast sky, dims the sun
//    and raises the share of sky light (soft, grey, faint shadows).
//  - Night (LOOK.night, the 'Night' time of day): LOOK.sunDir is a bright moon (~0.35 lux, 34 deg up). The moonlit
//    sky is the same single-scattering sky lit by the moon (moonlight is sunlight off grey rock, a little redder),
//    so the whole chain (sky, IBL, fog colours, the key light and its shadows) scales down together; plus airglow
//    (the moonless sky's own ~2e-4 cd/m2, brighter toward the horizon), stars and the moon's disk on the dome. The eye's
//    side (metering, adaptation to the own lamps, rod vision) is in look.js.
import * as THREE from 'three';
import { U } from './materials.js';
import { LOOK } from './look.js';
import { hash } from '../gen/rng.js';
import { WEATHER } from '../gen/world.js';

// ---- per-biome atmosphere and ground ---------------------------------------------------------
const AIR = {   // turbidity (haze), ground albedo (bounce light), canopy share of the horizon
  forest:   { turb: 2.6, alb: [0.10, 0.12, 0.07], canopy: 1.0 },
  snow:     { turb: 2.1, alb: [0.72, 0.75, 0.80], canopy: 0.8 },
  mountain: { turb: 2.0, alb: [0.16, 0.16, 0.13], canopy: 0.35 },
  desert:   { turb: 3.6, alb: [0.38, 0.29, 0.20], canopy: 0.0 },
  mud:      { turb: 3.0, alb: [0.12, 0.13, 0.08], canopy: 0.35 },
  tarmac:   { turb: 2.8, alb: [0.11, 0.12, 0.08], canopy: 0.6 },
};
// cloud cover and how much of the clear-day light remains
const COVER = { clear: 0.18, overcast: 0.72, rain: 1, fog: 0.92, snow: 0.95 };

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
// multiple scattering (not integrated): a gain on the single-scattered sky plus a grey share of
// its luminance (higher orders are less wavelength-selective); calibrated to measured clear-sky
// diffuse fractions (~12-20 % of global horizontal irradiance at 25-45 deg sun)
const MS_A = 1.35, MS_B = 0.75;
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
function skyTable(sun, turb) {
  const mie = Math.max(0.2, (turb - 1) / 1.1);
  // sun transmittance as a function of height (the sun direction barely changes over the path)
  const NH = 48, tauH = [];
  for (let i = 0; i < NH; i++) { const h = 60000 * (i / (NH - 1)) ** 2; tauH.push(tauToSpace(0, RE + h, 0, sun.x, sun.y, sun.z, mie, 16)); }
  const tauSun = h => { const f = Math.sqrt(Math.min(1, Math.max(0, h / 60000))) * (NH - 1), i = Math.min(NH - 2, Math.floor(f)), a = f - i; return [0, 1, 2].map(k => tauH[i][k] * (1 - a) + tauH[i + 1][k] * a); };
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
        const x = dx * tm, y = p0y + dy * tm, z = dz * tm, h = Math.hypot(x, y, z) - RE, [r, m, o] = dens(h), ts = tauSun(h);
        for (let q = 0; q < 3; q++) {
          const ext = BR[q] * r + BME * mie * m + BO[q] * o, mid = tc[q] + ext * dt * 0.5;
          L[q] += Math.exp(-(mid + ts[q])) * (BR[q] * r * pr + BMS * mie * m * pm) * dt;
          tc[q] += ext * dt;
        }
      }
      const o = (j * LW + i) * 4, gl = (0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2]) * MS_B; for (let q = 0; q < 3; q++) data[o + q] = (L[q] * MS_A + gl) * E0; data[o + 3] = 1;
    }
  }
  const sunT = tauToSpace(0, p0y, 0, sun.x, sun.y, sun.z, mie, 64).map(t => Math.exp(-t) * E0);
  return { data, sunE: sunT, mie };
}
// cosine-weighted irradiance on an up-facing surface, and mean horizon radiance toward / away from the sun
function tableStats(data, sun) {
  const E = [0, 0, 0], hs = [0, 0, 0], ha = [0, 0, 0]; let ws = 0, wa = 0;
  for (let j = LH / 2; j < LH; j++) {
    const v0 = j / LH, v1 = (j + 1) / LH, e0 = ((v0 - 0.5) * 2) ** 2 * Math.PI / 2, e1 = ((v1 - 0.5) * 2) ** 2 * Math.PI / 2, em = (e0 + e1) / 2;
    const dw = (Math.sin(e1) - Math.sin(e0)) * (2 * Math.PI / LW), cosT = Math.sin(em);
    for (let i = 0; i < LW; i++) {
      const o = (j * LW + i) * 4; for (let k = 0; k < 3; k++) E[k] += data[o + k] * cosT * dw;
      if (em < 0.06) { const az = ((i + 0.5) / LW - 0.5) * Math.PI * 2, c = Math.cos(az) * sun.x + Math.sin(az) * sun.z, w = Math.max(0, c) ** 2, wa2 = Math.max(0, -c);
        for (let k = 0; k < 3; k++) { hs[k] += data[o + k] * w; ha[k] += data[o + k] * wa2; } ws += w; wa += wa2; }
    }
  }
  return { E, horizSun: hs.map(x => x / ws), horizAway: ha.map(x => x / wa) };
}
const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// GLSL shared by the dome and the env capture
const SKY_GLSL = /* glsl */`
uniform sampler2D uLut; uniform vec3 uSunDir, uSunE, uSkyE, uOvL, uAlb, uWall; uniform float uOver, uOvW, uCanopy, uEnv, uTime, uFogD, uOvGlow, uGlare;
varying vec3 vD;
float skyCov = 0.;   // cloud cover in the last skyRadiance direction (stars behind clouds)
vec2 skyUV(vec3 d){ float e = asin(clamp(d.y, -1., 1.)); return vec2(atan(d.z, d.x) / 6.2831853 + .5, .5 + .5 * sign(e) * sqrt(abs(e) / 1.5707963)); }
uniform sampler2D uCloud;
float sh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(sh(i),sh(i+vec2(1,0)),f.x), mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x), f.y); }
// 5-octave fbm baked into a tileable texture (one fetch instead of ~20 hashes per sky pixel; Quest)
float sfb(vec2 p){ return texture2D(uCloud, p * .125).r; }
vec3 skyRadiance(vec3 d){
  float y = max(d.y, -.02); vec3 dd = normalize(vec3(d.x, y, d.z));
  vec3 L = texture2D(uLut, skyUV(dd)).rgb;
  float sd = max(dot(dd, uSunDir), 0.);
  // overcast: CIE overcast luminance distribution, slightly bluish grey; the deck is brighter toward the hidden
  // sun (a soft direction to the skylight: lit and shaded sides, readable form) and has structure: darker, thicker
  // cores and thinner, brighter gaps in two layers drifting at different speeds (mean kept: the IBL / exposure
  // calibration in makeSky divides the glow's mean out of uOvL)
  vec3 Lov = uOvL * (1. + 2. * max(dd.y, 0.)) / 3. * (1. + uOvGlow * pow(sd, 3.));
  if (uOvW > 0.) {
    vec2 cq = dd.xz / (max(dd.y, 0.) + .07) * .45;
    float a = sfb(cq + uTime * vec2(.0045, .0016)), b = sfb(cq * 2.6 + vec2(5.2, 1.3) + uTime * vec2(.011, .004));
    float dens = smoothstep(.4, .66, a * .62 + b * .48);   // the baked fbm sits around .5 +- .1
    float st = mix(1.55, .58, dens) * (1. + (b - .5) * .35);
    Lov *= mix(1., st, smoothstep(0., .05, dd.y));
  }
  L = mix(L, Lov, uOvW);
  // cloud layer (2 km), lit by the sun (forward-scattering silver lining) and the sky; thick
  // cores are darker underneath
  vec2 cp = dd.xz / max(dd.y, .035) * 1.25 + uTime * .004;
  float n = sfb(cp), n2 = sfb(cp * 2.7 + 3.1);
  float cov = smoothstep(.62 - uOver * .5, .9 - uOver * .25, n * .75 + n2 * .35) * smoothstep(0., .1, dd.y);
  float thick = clamp((n * .75 + n2 * .35 - .55) * 2.2, 0., 1.);
  vec3 Lc = (uSunE * (.22 + 1.3 * pow(sd, 6.)) * (1. - thick * .55) + uSkyE * .9) * (.85 / 3.14159);
  L = mix(L, Lc, cov * (1. - uOvW * .92));
  skyCov = max(cov, uOvW);
  return L;
}
vec3 envGround(vec3 d){
  // ground below the horizon, and in the capture the treeline that rings a forest road
  vec3 Lg = uAlb * (uSunE * uSunDir.y + uSkyE) / 3.14159;
  return Lg;
}
`;

// tileable fbm (value noise, periodic lattice) for the cloud layer, made once
let CLOUD = null;
function cloudTexture() {
  if (CLOUD) return CLOUD;
  const N = 256, data = new Uint8Array(N * N); let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const oct = [8, 16, 32, 64, 128].map(P => { const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = rnd(); return { P, g }; });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, a = 0.5;
    for (const { P, g } of oct) {
      const fx = x / N * P, fy = y / N * P, ix = Math.floor(fx), iy = Math.floor(fy); let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const v = (i, j) => g[((j % P) * P) + (i % P)];
      s += a * ((v(ix, iy) * (1 - tx) + v(ix + 1, iy) * tx) * (1 - ty) + (v(ix, iy + 1) * (1 - tx) + v(ix + 1, iy + 1) * tx) * ty); a *= 0.5;
    }
    data[y * N + x] = Math.round(Math.min(1, s) * 255);
  }
  CLOUD = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  CLOUD.wrapS = CLOUD.wrapT = THREE.RepeatWrapping; CLOUD.magFilter = THREE.LinearFilter; CLOUD.minFilter = THREE.LinearMipmapLinearFilter; CLOUD.generateMipmaps = true; CLOUD.needsUpdate = true;
  return CLOUD;
}
// haze toward the sky at infinite distance (the table already holds the clear air)
const ATMO_SKY = /* glsl */`
vec3 atmoSky(vec3 L, vec3 d){
  float ry = max(d.y, 2e-3); float tauM = uFogD * exp(-AT_B * cameraPosition.y) / (ry * AT_B);
  float Tm = exp(-tauM); vec3 fc = AT_FISO + AT_FSUN * atHG(dot(d, AT_SUN));
  return L * Tm + fc * (1. - Tm);
}
`;
// ---- night ---------------------------------------------------------------------------------------------------
// A bright moon: ~0.35 lux at 34 deg (full moon high in clean air ~0.25-0.3), i.e. the sun's light x 2.7e-6, its
// colour a little redder (the moon's albedo rises toward red). Airglow: ~2e-4 cd/m2 at the zenith, x ~3 at the horizon.
const MOON = 0.35 / 128000 / Math.sin(34 * Math.PI / 180) * 1.25, MOON_COL = [1.05, 1.0, 0.9], AIRGLOW = 2e-4 / (128000 / E0), AIRGLOW_COL = [0.92, 1.0, 0.9];
function moonlit(tab) {
  const d = tab.data;
  for (let j = 0; j < LH; j++) {
    const v = (j + 0.5) / LH, e = Math.max(0, Math.sign(v - 0.5) * ((v - 0.5) * 2) ** 2 * Math.PI / 2), ag = AIRGLOW / Math.sqrt(1 - 0.9 * Math.cos(e) ** 2);   // van Rhijn: a longer path through the glowing layer toward the horizon
    for (let i = 0; i < LW; i++) { const o = (j * LW + i) * 4; for (let k = 0; k < 3; k++) d[o + k] = d[o + k] * MOON * MOON_COL[k] + ag * AIRGLOW_COL[k]; }
  }
  tab.sunE = tab.sunE.map((x, k) => x * MOON * MOON_COL[k]);
}
// stars on the dome: a hashed cell grid on the cube faces (~0.06 deg cells, ~1.5 % hold a star), brightness from a
// steep distribution (many faint, few bright: the eye adapted to the lamps sees only the brightest), hidden by
// cloud and dimmed by the air toward the horizon; the moon's disk gets its grey maria
const STARS_GLSL = /* glsl */`
float starField(vec3 d) {
  vec3 a = abs(d); vec2 uv; float f;
  if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; f = sign(d.x); } else if (a.y > a.z) { uv = d.xz / a.y; f = 2. + sign(d.y); } else { uv = d.xy / a.z; f = 4. + sign(d.z); }
  vec2 g = uv * 720., c = floor(g); float h = sh(c + f * 37.1);
  if (h < .985) return 0.;
  vec2 o = vec2(sh(c + 1.7 + f), sh(c + 9.3 + f)) * .5 + .25; float r = length(fract(g) - o);
  return pow(fract(h * 71.3), 7.) * smoothstep(.45, .05, r);
}
`;
const STARS_ADD = /* glsl */`L += vec3(.92, .96, 1.) * 6e-4 * starField(d) * (1. - skyCov) * smoothstep(.0, .25, d.y);`;
const MOON_DISK = ' * (.72 + .28 * sn((d.xz - uSunDir.xz) * 2600.) * sn((d.xz - uSunDir.xz) * 900. + 3.))';
export function makeSky(scene, renderer, B, weather, q, biome = 'forest') {
  const sunDir = LOOK.sunDir, A = AIR[biome] || AIR.forest, cover = COVER[weather] ?? 0.2;
  const turb = A.turb + (weather === 'fog' ? 1.5 : weather === 'clear' ? 0 : 0.6);
  const t0 = performance.now();
  const tab = skyTable(sunDir, turb), night = !!LOOK.night;
  if (night) moonlit(tab);
  const st = tableStats(tab.data, sunDir);
  // weather: how much direct sun gets through, and the overcast sky that replaces the clear one
  const cv = Math.max(0, (cover - 0.2) / 0.8);                    // scattered fair-weather cloud does not dim the sun
  const sunVis = Math.max(0.03, 1 - 0.97 * Math.pow(cv, 0.75));
  const sunH = lum(tab.sunE) * sunDir.y, skyClear = lum(st.E);
  const totalClear = sunH + skyClear, keep = 1 - 0.72 * cv;          // overcast days are ~0.3x as bright
  const ovW = Math.min(1, Math.max(0, (cover - 0.25) / 0.6));
  const skyTarget = Math.max(skyClear, totalClear * keep - sunVis * sunH);
  const ovLum = ovW > 0 ? Math.max(0, skyTarget - (1 - ovW) * skyClear) / (ovW * 2.443) : 0;   // E = 7 pi / 9 * Lz
  const ovTint = weather === 'rain' ? [0.86, 0.9, 0.96] : [0.95, 0.97, 1.0];
  // brighter deck toward the hidden sun: the glow's cosine-weighted mean over the dome is divided out, so the sky's
  // irradiance (and with it exposure and IBL) stays as calibrated; only its direction changes
  const ovGlow = ovW > 0 ? (weather === 'rain' ? 1.6 : weather === 'snow' || weather === 'fog' ? 1.2 : 2.2) * Math.max(0.3, 1 - sunDir.y * 0.6) : 0;
  let gm = 0, gw = 0;
  for (let j = 0; j < 24; j++) for (let i = 0; i < 48; i++) {
    const e = (j + 0.5) / 24 * Math.PI / 2, az = (i + 0.5) / 48 * Math.PI * 2, dx = Math.cos(e) * Math.cos(az), dy = Math.sin(e), dz = Math.cos(e) * Math.sin(az);
    const w = dy * Math.cos(e) * (1 + 2 * dy), c = Math.max(0, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z); gm += w * (1 + ovGlow * c * c * c); gw += w;
  }
  const glowMean = gm / gw;
  const skyE = ovW > 0 ? skyTarget : skyClear;
  const sunE = tab.sunE.map(x => x * sunVis);                        // rgb irradiance, perpendicular
  const sunI = Math.max(...sunE), sunCol = new THREE.Color(sunE[0] / sunI, sunE[1] / sunI, sunE[2] / sunI);
  // half-float table (core linear filtering everywhere, Quest included)
  const half = new Uint16Array(tab.data.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(tab.data[i]);
  const lut = new THREE.DataTexture(half, LW, LH, THREE.RGBAFormat, THREE.HalfFloatType);
  lut.wrapS = THREE.RepeatWrapping; lut.wrapT = THREE.ClampToEdgeWrapping; lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.needsUpdate = true;
  // ---- fog / aerial perspective colours (look.js atmosphere chunk) from the same sky
  const fogIso = st.horizAway.map((x, k) => x * (1 - ovW) + ovTint[k] * ovLum * 0.4 * ovW);
  LOOK.setAtmosphere({ sunDir, sunE, skyE, horizSun: st.horizSun.map((x, k) => x * (1 - ovW) + ovTint[k] * ovLum * 0.4 * ovW), horizAway: fogIso, cover, ovW });
  scene.fog = new THREE.FogExp2(new THREE.Color(...fogIso), 0.0006); scene.background = null;
  const fogD = (WEATHER[weather]?.fog ?? 0.0004) * (q.fog ?? 1);
  const alb = A.alb;
  // the road's mirror corridor (materials.js roadIBL): the forest edge beside the road as a wall of dark crowns
  // (same colour as the env map's treeline), height from the biome's canopy share and the tree density
  { const sunHz = Math.max(...sunE) * Math.max(0, sunDir.y), k = (skyE * 0.8 + sunHz * 0.15) / Math.PI;
    U.uCorr.value.set(0.045 * k, 0.06 * k, 0.035 * k, 20 * A.canopy * Math.min(1, B.treeDensity * 1.2));
    // the ground the car mirrors: sky plus the sun on the open road (trees shade part of it), the verge's albedo
    const gE = (skyE + sunHz * 0.6) / Math.PI; U.uGroundE.value = gE; U.uVergeL.value.set(alb[0] * gE * 0.8, alb[1] * gE * 0.8, alb[2] * gE * 0.8); }
  const uni = () => ({
    uLut: { value: lut }, uSunDir: { value: sunDir }, uSunE: { value: new THREE.Vector3(...sunE) }, uSkyE: { value: new THREE.Vector3(skyE, skyE, skyE) },
    uOvL: { value: new THREE.Vector3(...ovTint.map(x => x * ovLum / glowMean)) }, uOvW: { value: ovW }, uOvGlow: { value: ovGlow }, uGlare: { value: q.post ? 0.5 : 1 }, uOver: { value: cover }, uAlb: { value: new THREE.Vector3(...alb) },
    uWall: { value: new THREE.Vector3() }, uFogD: { value: fogD }, uCloud: { value: cloudTexture() }, uCanopy: { value: A.canopy * Math.min(1, B.treeDensity * 1.2) }, uEnv: { value: 0 }, uTime: U.uTime,
  });
  // ---- the visible dome: sky + sun disk + clouds, then the same haze as the terrain at infinity
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uni(),
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: SKY_GLSL + LOOK.atmoGLSL() + ATMO_SKY + (night ? STARS_GLSL : '') + /* glsl */`
      void main(){ vec3 d = normalize(vD); vec3 L = skyRadiance(d);
        float sd = dot(d, uSunDir);
        // sun disk (0.53 deg) with limb darkening; HDR but within half-float range
        float disk = smoothstep(.999955, .999968, sd);
        L += uSunE * 3000. * disk * (1. - uOvW) * (.6 + .4 * smoothstep(.999955, .99999, sd)) * step(.0, d.y)${night ? MOON_DISK : ''};
        // glare around the sun (the eye's / lens's scatter; Quest has no bloom pass): a tight core and a wide soft
        // halo, only where the sky is seen, so trees and ridges in front cut it like real backlight
        L += uSunE * (1. - uOvW * .85) * (.5 * pow(max(sd, 0.), 6000.) + .045 * pow(max(sd, 0.), 350.) + .006 * pow(max(sd, 0.), 40.)) * uGlare;
        ${night ? STARS_ADD : ''}
        L = atmoSky(L, d);
        gl_FragColor = vec4(L, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3800, 48, 24), domeMat); dome.frustumCulled = false; dome.renderOrder = -1;
  scene.add(dome);
  // ---- the sun light (look.js turns it into shadow cascades)
  const sun = new THREE.DirectionalLight(sunCol, sunI);
  sun.position.copy(sunDir).multiplyScalar(200); scene.add(sun, sun.target);
  // ---- IBL: render the same sky (no sun disk; the sun is the directional light) plus ground
  // and, around forest roads, the treeline, into a cube and prefilter it
  const envMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...uni(), uEnv: { value: 1 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: SKY_GLSL + LOOK.atmoGLSL() + ATMO_SKY + /* glsl */`
      void main(){ vec3 d = normalize(vD); vec3 L = skyRadiance(d);
        // treeline: dark crowns up to ~12 deg (ragged), lit a little on the sun side
        float az = atan(d.z, d.x); float top = (.08 + .14 * sn(vec2(az * 9., 1.)) + .05 * sn(vec2(az * 37., 2.))) * uCanopy;
        float wall = (1. - smoothstep(top - .02, top + .01, d.y)) * step(-.01, d.y) * step(.001, uCanopy);
        vec3 Lw = vec3(.045, .06, .035) * (uSunE * max(dot(normalize(vec3(d.x, 0., d.z)), -uSunDir), 0.) * .35 + uSkyE * .8) / 3.14159;
        L = mix(L, Lw, wall);
        L = atmoSky(L, d);
        if (d.y < 0.) L = mix(L, envGround(d), smoothstep(0., -.05, d.y));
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
  LOOK.skyInfo = info;
  return {
    dome, sun, fogCol: scene.fog.color, sunDir, info, sunE, skyE,
    // total horizontal irradiance (for exposure)
    eTotal: sunI * lum(sunCol.toArray()) * sunDir.y + skyE,
    // snow fields: a camera meters off the bright ground and stops down (otherwise the sky and snow clip)
    exposureK: (AIR[biome] || AIR.forest).alb[1] > 0.5 ? 0.7 : 1,
    lightK: night ? MOON : 1,   // the light level against the daylight calibration (look.js uLightK)
    follow(p) { dome.position.copy(p); domeMat.uniforms.uFogD.value = scene.fog.density; },
  };
}
// Sky irradiance (E_up, sun excluded) of the shipped HDRIs, measured with tools (hdrstat).
const HDRI_E = { misty_pines: { E: 8.0 }, kloofendal_overcast: { E: 4.05 }, snowy_forest: { E: 3.15, sun: true }, drakensberg_solitary_mountain: { E: 0.6, sun: true } };
// for tools / tests: physical numbers of a sky without a renderer
export function skyNumbers(sunDir, turb = 2.6) { const t = skyTable(sunDir, turb), s = tableStats(t.data, sunDir); return { sunE: t.sunE, skyE: s.E, horizSun: s.horizSun, horizAway: s.horizAway }; }
