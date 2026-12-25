// Cendrevoir: weather (step 6b). Mist and drizzle over the town.
// - Mist: Auto (October valley fog: thick at dawn, lifting through the morning, a clear afternoon, rising again after
//   dark) or set by hand: Clear, Light mist, Dense, Pea-soup. The fog closes in, its colour greys (lit orange-grey by the
//   town at night), the sun dims and its shadows soften, the far hills and the sky fade into it, lamp halos swell and
//   distant lit windows and halos are swallowed by it.
// - Rain: Auto (climate.mjs: October's showers, fronts, grey days and the rare thunderstorm, seeded and saved) or set by
//   hand: Drizzle, Steady rain, Downpour, Thunderstorm, Dry. W.I is how hard it rains now (0..1), W.rk how closed the
//   sky is, W.storm how thundery, W.wind the blow, W.wet the film on the stone, W.pud the standing water, W.runoff the
//   gutters. The drops, splashes and squalls are rainfall.mjs; puddles, gutter streams, spilling gutters and your steps
//   runoff.mjs; awnings, washing, window glass, roof spray and steam raincover.mjs; the storm's sky and lightning
//   stormsky.mjs. The hiss and drips are the old drizzle's own; the thunderstorm is silent.
// - Moods from the planning chat: Bleak Mist (grey late morning, dense), Slate Dusk (19:30, light mist), Foggy Night
//   (22:30, dense). Changes tween smoothly.
// Everything here runs after daytime.mjs each frame and scales what it set.

import { sunTimes } from './daytime.mjs';
import { tzOf, dateOf, seasonOf, MO } from './season.mjs';
import { MODES as RAIN, MODE_LEVEL, LEVELS as RL, auto, settle, stepGround, stepRunoff, rainName } from './climate.mjs';
import { airT, snowShare, stepSnow, settleSnow, fresh, snowName, LAPSE } from './coldmodel.mjs';
import { makeRainfall } from './rainfall.mjs';
import { STORM_AIR, SAIR } from './stormsky.mjs';
import { AIR_GLSL } from './air.mjs';

const LEVELS = [['Clear', 0], ['Light mist', 0.36], ['Dense fog', 0.72], ['Pea-soup', 1]];
const MODES = ['Auto', ...LEVELS.map(l => l[0])];
const MOODS = [['Bleak Mist', 11, 15, 3], ['Slate Dusk', 19, 30, 2], ['Foggy Night', 22, 30, 3]];
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const addS = (c, g, k) => { c.r += g.r * k; c.g += g.g * k; c.b += g.b * k; return c; };   // colour + colour * k

// the fog in Auto: the valley's October pattern by the clock (minutes after midnight), moved with the sunrise and the
// sunset of the date and scaled by the season: thick November mornings that hardly lift before Christmas, clear summer dawns
const SUN0 = sunTimes(275), _sh = { day: -1, a: 0, b: 0 };
export function sunShift(day) {            // hours the date's sunrise and sunset lie after those of 2 October, on the clock
  if (_sh.day !== day) { const s = sunTimes(dateOf(day).doy), k = 2 - tzOf(day); _sh.a = (s.up - SUN0.up) / 60 - k; _sh.b = (s.down - SUN0.down) / 60 - k; _sh.day = day; } return _sh; }
export function autoFog(min, day = 0) {
  const h = min / 60, S = seasonOf(day), { a, b } = sunShift(day), lo = 0.04 + S.fogHold, F = S.fog, hm = h - a, he = h - b;
  if (hm < 8.5) return Math.max(lo, F * lerp(0.62, 0.74, sm(4, 7, hm)));
  if (hm < 12) return lerp(Math.max(lo, F * 0.74), lo, sm(8.5, 11.5, hm));
  if (he < 18.5) return lo;
  return lerp(lo, Math.max(lo, F * 0.6), sm(19, 23.5, he));
}

export function makeWeather(THREE, o) {
  const { scene, renderer, M, rig, sun, hemi, camera, P, night: NIGHT, vibes, phone } = o;
  const W = { mode: 0, rainMode: 0, seed: o.seed ?? 2026, rain: false, I: 0, rk: 0, storm: 0, wind: 0, cell: 0, gone: 0, k: autoFog(390), wet: 0, pud: 0, runoff: 0, flash: 0, S: 0, T: 8, cold: fresh(), lastMin: null, mood: -1 };
  const now = {}, air = new THREE.Color(), week = () => o.day ? o.day.week() : 390;
  let cover = null, sky2 = null, run = null, snow = null;                  // raincover.mjs, stormsky.mjs, runoff.mjs (attached once the town is up)
  const fogBase = new THREE.Color(), grey = new THREE.Color(), glow = new THREE.Color(0.075, 0.058, 0.04);

  // ------------------------------------------------ the veil over the sky dome (the dome ignores fog)
  const VU = { uCol: { value: new THREE.Color() }, uK: { value: 0 }, uR: { value: 0 }, uT: { value: 0 }, uMu: { value: 0 } };
  const veil = new THREE.Mesh(new THREE.SphereGeometry(2100, 24, 12), new THREE.ShaderMaterial({ uniforms: VU, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    vertexShader: `varying float vH; varying vec3 vD; void main() { vD = position; vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uK, uR, uT, uMu; varying float vH; varying vec3 vD;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() { float a = clamp(uK * mix(1.7, 0.95, pow(max(vH, 0.0), 0.5)), 0.0, 1.0); vec3 c = uCol;
        if (uR > 0.01 && vH > 0.0) { vec3 d = normalize(vD); vec2 q = d.xz / (d.y + 0.16) + vec2(uT, uT * 0.35);                     // a rain sky is a low grey ceiling, with darker torn scud hurrying under it
          float n = vn(q * 0.7) * 0.5 + vn(q * 1.7 + 4.0) * 0.32 + vn(q * 4.1 + 9.0) * 0.18, s = smoothstep(0.5, 0.72, vn(q * vec2(1.1, 1.6) + uT * 1.4 + 20.0) * 0.65 + vn(q * 3.3 + uT * 2.0) * 0.35);
          c *= mix(1.0, (0.8 + 0.36 * n) * (1.0 - 0.2 * s), uR * mix(smoothstep(0.0, 0.25, vH), smoothstep(0.38, 0.62, vH), uMu)); }                   // hard rain hides the scud as high as the ridges stand: they fade to this same colour
        gl_FragColor = vec4(c, a); }` }));
  veil.renderOrder = -0.9; veil.frustumCulled = false; rig.add(veil);

  // the rainbow: after a shower, with the sun out behind you and under 42 degrees, on the rain moving away opposite the
  // sun. Primary bow at 40.6-42.3 degrees from the antisolar point (red outside), the fainter secondary at 50.4-53.5
  // (colours reversed), brighter sky inside the primary; smeared by the sun's half-degree disc. Over the clouds, hidden
  // by buildings (depth test), faded by mist.
  const BU = { uAnti: { value: new THREE.Vector3(0, 0, 1) }, uK: { value: 0 } };
  const bow = new THREE.Mesh(new THREE.SphereGeometry(1700, 64, 32), new THREE.ShaderMaterial({ uniforms: BU, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: true, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uAnti; uniform float uK; varying vec3 vD;
      vec3 spec(float t) { return clamp(vec3(1.5 - abs(t * 4.0 - 0.6), 1.5 - abs(t * 4.0 - 1.9), 1.5 - abs(t * 4.0 - 3.3)), 0.0, 1.0) * vec3(1.0, 0.85, 1.0); }   // 0 red .. 1 violet
      void main() {
        vec3 d = normalize(vD); if (d.y < -0.02) discard;
        float th = degrees(acos(clamp(dot(d, uAnti), -1.0, 1.0)));
        vec3 c = vec3(0.0);
        float t1 = (42.4 - th) / 1.9; c += spec(t1) * smoothstep(-0.15, 0.08, t1) * smoothstep(1.15, 0.85, t1);
        float t2 = (th - 50.3) / 3.2; c += 0.22 * spec(t2) * smoothstep(-0.15, 0.08, t2) * smoothstep(1.15, 0.85, t2);
        c += vec3(0.9, 0.92, 1.0) * 0.18 * smoothstep(41.0, 30.0, th) * smoothstep(0.0, 40.0, th);   // the brighter sky inside the bow
        c *= smoothstep(-0.02, 0.06, d.y);
        gl_FragColor = vec4(c * uK, 1.0);
      }` }));
  bow.renderOrder = -0.85; bow.frustumCulled = false; bow.visible = false; rig.add(bow);

  // the far hills ignore scene fog (their haze is baked); let the mist swallow them
  SAIR.value ??= new THREE.Vector4();
  const HU = M.hillFog ??= { uVC: { value: new THREE.Color() }, uVR: { value: new THREE.Vector3(70, 900, 0) } };   // (shared with the land outside the walls: outside.mjs)
  for (const m of [M.hills, M.castleFar, M.vines, M.valley]) {
    if (!m) continue;
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.() || 'hills';
    m.onBeforeCompile = (sh, r) => {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
      Object.assign(sh.uniforms, HU, { uSAir: SAIR });
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uVC, uVR;' + STORM_AIR + AIR_GLSL)
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = airC(gl_FragColor.rgb, uVC, airK(length(vViewPosition))' + (m === M.castleFar ? ' * 0.6' : '') + ');')       // (the ruin keeps more of its red: it is what the eye looks for up there)
        .replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uVC * stormAir(normalize(-vViewPosition * mat3(viewMatrix))), smoothstep(uVR.x, uVR.y, vViewPosition.z) * uVR.z);\n#include <dithering_fragment>');
    };
    m.customProgramCacheKey = () => key + '-6e'; m.needsUpdate = true;
  }

  // ------------------------------------------------ the rain itself (rainfall.mjs), asked of the wind at street level
  const FALL = makeRainfall(THREE, { scene, renderer, M, camera, P, lite: o.lite ?? phone, WU: M.weatherU });

  // ------------------------------------------------ wet streets and walls, rain rings on the canal (uniforms into tex.mjs)
  const WU = M.weatherU;                 // shared uniforms of the weathering shader (uWet, uWetSky) and the water's uRain
  const wu = M.water.userData.u;

  // ------------------------------------------------ sound: the hiss of drizzle (muffled indoors) and drips
  const S = {};
  function audio(ctx) {
    if (S.ctx || !ctx) return; S.ctx = ctx;
    try {
      const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.18) * 0.55; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      S.lp = ctx.createBiquadFilter(); S.lp.type = 'lowpass'; S.lp.frequency.value = 8000;
      S.g = ctx.createGain(); S.g.gain.value = 0;
      src.connect(hp).connect(S.lp).connect(S.g).connect(ctx.master || ctx.destination); src.start();
      S.out = ctx.createGain(); S.out.gain.value = 0.5; S.out.connect(ctx.master || ctx.destination); S.next = 0;
    } catch { }
  }
  function drip(inside) {                 // one drop off a gutter, a sill or a branch
    const c = S.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), f = 1400 + Math.random() * 2600;
    o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.03);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((inside ? 0.012 : 0.03) * (0.4 + Math.random() * 0.6), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    const pan = c.createStereoPanner ? c.createStereoPanner() : null; if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    o.connect(g); (pan ? g.connect(pan) : g).connect(S.out); o.start(t); o.stop(t + 0.09);
  }

  // ------------------------------------------------ the frame (after daytime.mjs)
  const target = (min) => {
    const base = W.mode === 0 ? autoFog(min, o.day ? o.day.D.day : 0) * (1 - 0.8 * Math.min(1, W.I * 1.6)) : LEVELS[W.mode - 1][1];
    return Math.min(1, base + 0.12 * Math.min(1, W.I * 6) * (1 - W.I));                         // a drizzle comes with its own murk; hard rain washes the air (it hides things itself)
  };
  function update(dt, pos, inside, min, nightK, dmin) {
    W.k += (target(min) - W.k) * Math.min(1, dt * 0.35);
    // what falls: Auto from the calendar, else the level set by hand (coming on over a few seconds, like walking into it)
    const lv = RL[MODE_LEVEL[W.rainMode]], T = W.rainMode === 0 ? auto(W.seed, week(), now) : lv, ez = Math.min(1, dt * 0.45);
    W.T = airNow(week(), W.rk); const sw = lv ? lv.snow ?? 0 : snowShare(W.T), tI = T.I * (1 - sw), tS = T.I * sw;                                                                     // rain or snow, by the air
    W.I += (tI - W.I) * Math.min(1, dt * 0.4); if (tI < 0.012 && W.I < 0.012) W.I = 0; W.S += (tS - W.S) * Math.min(1, dt * 0.4); if (tS < 0.012 && W.S < 0.012) W.S = 0;
    W.rk += (T.over - W.rk) * ez; W.storm += (T.storm - W.storm) * Math.min(1, dt * 0.16); W.wind += (T.wind - W.wind) * Math.min(1, dt * 0.3);
    if (T.storm === 0 && W.storm < 0.01) W.storm = 0;
    const cw = W.rainMode === 0 ? now.cell : T.storm > 0 ? Math.max(0, 1 - W.storm * 1.6) : 0; W.cell += (cw - W.cell) * Math.min(1, dt * (cw > W.cell ? 0.7 : 0.4)); W.gone += ((W.rainMode === 0 ? now.gone : 0) - W.gone) * ez;
    W.rain = W.I > 0.015;
    if (W.rk > 0.5 && W.rain) W.wasRain = true;                       // a shower that has stopped leaves a rainbow for about a minute and a half
    if (!W.rain && W.wasRain && W.rk < 0.6) { W.wasRain = false; W.bowT = 90; }
    W.bowT = Math.max(0, (W.bowT || 0) - dt);
    const k = W.k, rk = W.rk, I = W.I, X = Math.max(I, W.S);                                  // X: whatever falls (it closes the view and the sky alike)
    // the ground in game time (a jump of the clock: as the calendar's last hours would have left it, in Auto)
    const wk = week(), dm = W.last == null ? 1e9 : wk - W.last, jump = dm < -0.01 || dm > 20, gm = jump ? 0 : Math.max(0, dm); W.last = wk;
    if (jump && W.rainMode === 0) { const g = settle(W.seed, week()); W.wet = g.wet; W.pud = g.pud; auto(W.seed, week(), now); part(now.I); W.rk = now.over; W.storm = now.storm; W.wind = now.wind; W.cell = now.cell; W.gone = now.gone; W.runoff = Math.max(0, Math.min(1, (W.I - 0.08) * 1.5)); (W.dark = isNight(), cover?.snap(W)); }
    else { stepGround(W, Math.max(I, thaw() * 0.13), W.cold.fz > 0.5 && I === 0 ? gm * 0.12 : gm, (1 - rk) * (1 - nightK) + W.wind); W.runoff = stepRunoff(W.runoff, Math.max(I, thaw() * 0.4), gm); }
    cold(wk, dm, gm, min, nightK);
    // fog: distance, colour (greyer the thicker; lit warm by the town at night)
    const far = 900 * Math.pow(50 / 900, k) * (1 - 0.18 * rk) * (1 - 0.52 * I * I) * (1 - 0.86 * Math.pow(W.S, 0.6));       // a cloudburst closes the view to a few hundred metres
    scene.fog.far = far; scene.fog.near = far * 0.06;
    fogBase.copy(scene.fog.color);
    const l = 0.2126 * fogBase.r + 0.7152 * fogBase.g + 0.0722 * fogBase.b;
    grey.setRGB(l, l * 1.01, l * 1.03).multiplyScalar(1 + 0.12 * (1 - nightK));
    const gloom = 1 - rk * (0.06 + 0.34 * Math.min(1, I * 1.3 + W.S * 0.35)) - 0.16 * W.storm;                                                 // thick cloud lets less day through
    addS(scene.fog.color.lerp(grey, Math.min(1, 0.75 * k + 0.4 * rk + 0.3 * X)).multiplyScalar(gloom * (1 - 0.24 * W.storm)), glow, nightK * Math.min(1, k * 1.4 + 0.5 * rk));
    // the sun through the mist and cloud, its shadows softer; the sky a little brighter and flatter
    const sunK = (1 - 0.86 * sm(0.1, 0.85, k)) * (1 - 0.85 * rk);   // drizzle comes from an overcast sky
    sun.intensity *= sunK; sun.shadow.intensity = 0.25 + 0.75 * sunK;
    hemi.intensity *= (1 + 0.12 * k) * (1 - (1 - gloom) * (0.9 - 0.4 * (1 - nightK))); hemi.color.lerp(grey, 0.35 * Math.max(k, rk));
    wu.uSunCol.value.multiplyScalar(sunK); wu.uSkyHor.value.lerp(scene.fog.color, k); wu.uSkyTop.value.lerp(scene.fog.color, Math.min(1, k * 1.2 + rk * 0.4));
    vibes?.setRain?.(I, W.wind, gloom * (1 - 0.35 * rk)); vibes?.setFogSun?.(sunK); vibes?.setCanalMist?.(Math.min(1, k * 1.6 + 0.6 * nightK + 0.3 * rk));
    if (o.day) { const c = (1 - rk) * (1 - sm(0.05, 0.45, k)); o.day.stars.material.opacity *= c; o.day.disc.material.opacity *= c; if (o.day.moon) { o.day.moon.U.uK.value *= 0.15 + 0.85 * c; o.day.moon.halo.material.opacity *= 1 + 1.5 * Math.min(1, k * 2) * (1 - rk); o.day.moon.halo.scale.multiplyScalar(1 + k); } }   // no stars or sun disc through cloud or thick mist
    if (o.day) {
      const sd = o.day.D.sunDir, el = o.day.D.el, bk = Math.min(1, W.bowT / 12) * Math.min(1, (90 - W.bowT) / 6) * sm(1, 4, el) * (1 - sm(36, 42, el)) * (1 - sm(0.05, 0.4, k)) * (1 - rk);
      BU.uK.value = 0.45 * (W.bowForce ?? bk); bow.visible = BU.uK.value > 0.002; if (bow.visible) BU.uAnti.value.copy(sd).negate();
    }
    // the sky veil, the hills, the lamps and windows
    VU.uCol.value.copy(scene.fog.color); VU.uK.value = Math.min(1, k * 1.25 + rk * (0.7 + 0.3 * Math.min(1, X * 4))); VU.uR.value = rk * (1 - sm(0.1, 0.5, k)); VU.uT.value += dt * (0.006 + 0.03 * W.wind); veil.visible = VU.uK.value > 0.003;
    // the hills ignore the scene's fog (their own haze is painted in): mist and rain take them on top of it, the rain at the
    // same pace as the fields inside the fog's reach, so the far ground never stops in an edge and the castle goes before the church does
    // (by depth, as three's own fog goes: by distance the fields outside the walls broke off in a hard line at the sides of the view)
    const rf = Math.max(sm(0.08, 0.72, I), sm(0.02, 0.4, W.S)), mf = sm(0.03, 0.3, k);
    HU.uVC.value.copy(scene.fog.color); HU.uVR.value.set(scene.fog.near, far * (1.6 - 0.6 * rf), Math.max(mf * 0.97 + 0.03 * rk, rf * 0.965));
    VU.uMu.value = rf;
    NIGHT?.setFog?.(k, far); o.valley?.setFog?.(Math.max(k, 0.75 * rf), far);
    // the rain and what it does
    addS(air.copy(scene.fog.color).multiplyScalar(1.2), glow, nightK * 1.2);
    const vx = o.wind?.x ?? 1.9, vz = o.wind?.z ?? -0.7;
    if (WU) { WU.uWet.value = W.wet; addS(WU.uWetSky.value.copy(scene.fog.color), glow, nightK * 1.1); WU.uMir.value.copy(scene.fog.color).multiplyScalar(1 - 0.35 * (W.storm ?? 0)); WU.uRainI.value = I; WU.uRT.value = (WU.uRT.value + dt) % 8192;
      const bl = Math.hypot(vx, vz) || 1, G = WU.uGustB.value; G.x = vx / bl; G.y = vz / bl; G.z += dt * (6 + 9 * W.wind); G.w = Math.min(1, W.wind * 1.25) * Math.min(1, I * 3); }
    wu.uRain.value = I;
    sky2 && (W.flash = sky2.update(dt, { murk: rf, mist: Math.min(1, k * 1.25), storm: W.storm, cell: W.cell, gone: W.gone, fog: scene.fog.color, sun: sun.color, nightK, flashes: o.flashes?.() !== false, from: [-0.93, 0.36] }));
    HU.uVC.value.copy(scene.fog.color); VU.uCol.value.copy(scene.fog.color);                      // a flash lights the air before the hills and the veil as it does the town's
    if (W.flash > 0.004) { const f = W.flash * (0.1 + 0.08 * (1 - nightK)); air.r += 0.74 * f; air.g += 0.82 * f; air.b += f; }      // each drop catches the flash
    FALL.update(dt, I, vx, vz, air, far);
    run?.update(dt, { I, runoff: W.runoff, pud: W.pud, sky: WU.uMir.value, air, pos: o.walker?.(), grounded: o.grounded?.() ?? true, halfH: o.halfH?.(), wet: W.wet, frozen: W.cold.fz > 0.5 && W.runoff < 0.05 });
    W.dark = isNight(); cover?.update(dt, { dark: W.dark, I, wind: W.wind, wet: W.wet, over: rk, air, sun: Math.min(1, sun.intensity / 1.1) * (o.day && o.day.D.el > 2 ? 1 : 0), vx, vz, gm });
    snow?.update(dt, { W, nightK, sky: scene.fog.color, sun, hemi, vx, vz, air, far, min, day: o.day, fall: FALL });
    // sound
    if (S.ctx && S.ctx.state === 'running' && S.g) {
      const t = S.ctx.currentTime;
      S.g.gain.setTargetAtTime(Math.min(1, I * 7) * (inside ? 0.05 : 0.11), t, 0.5); S.lp.frequency.setTargetAtTime(inside ? 700 : 7500, t, 0.4);
      if (W.rain && (S.next -= dt) <= 0) { S.next = 0.15 + Math.random() * (inside ? 1.6 : 0.7); drip(inside); }
    }
  }
  // ------------------------------------------------ the cold: temperature, snow, ice (coldmodel.mjs), in game time
  const _e = {}, _a = {}, _st = { day: -1, s: null }, hand = () => RL[MODE_LEVEL[W.rainMode]];
  function airNow(t, over) { const l = hand(), T = airT(W.seed, t, over); return l?.snow ? Math.min(T, -2.2) : l?.I ? Math.max(T, 2.6) : T; }   // snow called up by hand brings its own cold, rain its mild air
  function part(I) { W.T = airNow(week(), now.over); const k = hand() ? hand().snow ?? 0 : snowShare(W.T); W.I = I * (1 - k); W.S = I * k; }
  const thaw = () => W.cold.sn > 0.001 && W.T > 0.2 && W.S < 0.02 ? Math.min(1, W.T * 0.22) : 0;
  function envAt(t) { const l = hand(), a = l ? l : auto(W.seed, t, _a), T = airNow(t, a.over), k = l ? l.snow ?? 0 : snowShare(T), day = Math.floor(t / 1440), min = t - day * 1440, h = min / 60, s = _st.day === day ? _st.s : (_st.day = day, _st.s = sunTimes(dateOf(day).doy)), z = (2 - tzOf(day)) * 60;
    _e.S = a.I * k; _e.R = a.I * (1 - k); _e.T = T; _e.wind = a.wind; _e.over = a.over; _e.fog = autoFog(min, day); _e.h = h; _e.up = l ? _e.S : a.I * snowShare(T - LAPSE);
    const x = (min + z - s.up) / Math.max(60, s.down - s.up); _e.sun = x > 0 && x < 1 ? Math.sin(x * Math.PI) * (0.36 + 0.6 * sm(-1, 1, -Math.cos((dateOf(day).sd + 10) / 365 * 6.2832))) * (1 - a.over) * (1 - Math.min(1, _e.fog * 1.6)) : 0; return _e; }
  function cold(t, dm, gm, min, nightK) {
    const c = W.cold;
    if (dm > 20 && dm < 2881) { for (let m = t - dm + 10; m <= t; m += 10) stepSnow(c, envAt(m), 10); }                 // a few hours further by hand: what falls meanwhile lies there
    else if (dm < -0.01 || dm >= 2881) { const f = c.fall; W.cold = settleSnow(W.seed, t, { fog: autoFog }); W.cold.fall += f + 1; }
    else if (gm > 0) { const e = envAt(t); e.S = W.S; e.R = W.I; stepSnow(c, e, gm); } }
  function cycle() { W.mode = (W.mode + 1) % MODES.length; return 'Mist: ' + MODES[W.mode]; }
  function cycleRain() { W.rainMode = (W.rainMode + 1) % RAIN.length; if (W.rainMode === 0) auto(W.seed, week(), now); return 'Weather: ' + RAIN[W.rainMode] + (W.rainMode === 0 ? ` (${MO[(o.day?.date().m ?? 10) - 1]} weather)` : ''); }
  function mood(day) {                     // the chat's three presets, one after another
    W.mood = (W.mood + 1) % MOODS.length; const [name, h, m, lvl] = MOODS[W.mood];
    day.setTime(h, m + (h > 12 ? Math.round(sunShift(day.D.day).b * 60) : 0)); W.mode = lvl; W.rainMode = 5; return name;   // (the dusk and the night come with the date's sunset)
  }
  function label() { const n = W.mode === 0 ? (W.k < 0.18 ? 'Clear' : W.k < 0.5 ? 'Light mist' : W.k < 0.86 ? 'Dense fog' : 'Pea-soup') : MODES[W.mode], r = W.S > W.I ? snowName(W.S) : rainName(W.I, W.storm);
    const q = r ? (n === 'Clear' ? r[0].toUpperCase() + r.slice(1) : n + ', ' + r) : n === 'Clear' && W.rk > 0.55 ? 'Overcast' : n; const d = Math.round(W.T); return q + ', ' + (d < 0 ? '\u2212' + -d : d) + ' \u00b0C'; }
  // saving: the seed and mode make the weather; the ground's wetness is kept so puddles are where you left them
  const save = () => ({ mode: W.rainMode, seed: W.seed, wet: +W.wet.toFixed(3), pud: +W.pud.toFixed(3), cold: Object.fromEntries(Object.entries(W.cold).map(([k, v]) => [k, +v.toFixed(5)])), prints: snow?.save?.() });
  function load(s) {                         // s.weather (new) or the old save's s.rain (a drizzle on or off)
    const w = s.weather; if (!w) { W.rainMode = s.rain ? 1 : 0; const g = settle(W.seed, week()); W.wet = s.rain ? Math.max(g.wet, 0.6) : g.wet; W.pud = g.pud; W.cold = settleSnow(W.seed, week(), { fog: autoFog }); settleIn(); return; }
    if (Number.isFinite(w.seed)) W.seed = w.seed | 0; W.rainMode = Math.max(0, Math.min(RAIN.length - 1, w.mode | 0)); const c = v => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; W.wet = c(w.wet); W.pud = c(w.pud);
    if (w.cold) { W.cold = fresh(); for (const k in W.cold) if (Number.isFinite(w.cold[k])) W.cold[k] = Math.max(0, Math.min(k === 'fd' || k === 'fall' ? 1e4 : k === 'hs' ? 3 : 1, w.cold[k])); } else W.cold = settleSnow(W.seed, week(), { fog: autoFog }); snow?.load?.(w.prints);
    settleIn(); }
  // (W.last: the first frame after a load is no jump of the clock; it threw the saved snow and puddles away) you come back into the rain you left: falling, the gutters running, awnings and washing already in
  const isNight = () => { const m = week() % 1440; return m < 500 || m > 1170; };                 // the hours nobody leaves washing out
  function settleIn() { W.last = week(); snap(); W.k = target(week() % 1440); W.runoff = Math.max(0, Math.min(1, (W.I - 0.08) * 1.5)); (W.dark = isNight(), cover?.snap(W)); }
  // tests and jumps: be at this weather now
  function snap() { const lv = RL[MODE_LEVEL[W.rainMode]], T = W.rainMode === 0 ? auto(W.seed, week(), now) : lv; if (lv) now.over = lv.over; part(T.I); W.rk = T.over; W.storm = T.storm; W.wind = T.wind; W.cell = T.cell ?? 0; W.gone = T.gone ?? 0; }
  return { W, update, cycle, cycleRain, toggleRain: cycleRain, mood, label, audio, save, load, snap, fall: FALL, bow, attach: x => { cover = x.cover ?? cover; sky2 = x.sky ?? sky2; run = x.run ?? run; snow = x.snow ?? snow; if (x.cover) x.cover.onRoof = () => { FALL.R.dirty = true; }; } };
}
