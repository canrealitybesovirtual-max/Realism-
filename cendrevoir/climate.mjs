// Cendrevoir: the weather's calendar (pure: no three.js, checked by test.mjs). What falls when, and what it does to the
// ground. Colmar lies in the Vosges' rain shadow, one of the driest corners of France: in October it rains on eight or
// nine days, mostly passing showers and the odd Atlantic front, now and then a grey drizzly day, and once in a while a
// late warm afternoon ends in a thunderstorm. Each day's weather is drawn from (seed, day): the same save always meets
// the same weather. Friday the 2nd stays dry through the market and the early afternoon.
//   intensity I (0..1): drizzle 0.14 (~0.5 mm/h), steady rain 0.42 (~4 mm/h), downpour 0.85 (~25 mm/h), thunderstorm 1.
//   over: how closed the cloud deck is (it comes in before the rain and leaves after it); storm: how thundery; wind 0..1.
// The other months follow Colmar's year: grey, drizzly high-pressure days and Atlantic fronts from November to February,
// April's showers, thunderstorms on close afternoons from May to August.
import { dateOf } from './season.mjs';
export const LEVELS = [
  { n: 'Dry', I: 0, over: 0, storm: 0, wind: 0 }, { n: 'Drizzle', I: 0.14, over: 1, storm: 0, wind: 0.12 },
  { n: 'Steady rain', I: 0.42, over: 1, storm: 0, wind: 0.32 }, { n: 'Downpour', I: 0.85, over: 1, storm: 0, wind: 0.66 },
  { n: 'Thunderstorm', I: 1, over: 1, storm: 1, wind: 1 },
  { n: 'Light snow', I: 0.24, over: 1, storm: 0, wind: 0.14, snow: 1 }, { n: 'Heavy snow', I: 0.85, over: 1, storm: 0, wind: 0.42, snow: 1 }];   // (what falls in Auto turns to snow by the air's temperature: coldmodel.mjs)
export const MODES = ['Auto', 'Drizzle', 'Steady rain', 'Downpour', 'Thunderstorm', 'Dry', 'Light snow', 'Heavy snow'];   // R steps through them
export const MODE_LEVEL = [null, 1, 2, 3, 4, 0, 5, 6];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function rng(seed, day) {              // a small integer hash: its own stream per day
  let s = (Math.imul(seed | 0, 374761393) ^ Math.imul((day | 0) + 977, 668265263)) >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// the kind of day: settled (mist, then sun), showers, a front crossing, a grey drizzly day, a thundery evening. Weather
// has a memory: the day after a front or a storm is showery more often than not.
const KINDS = ['settled', 'showers', 'front', 'grey', 'thunder'];
const OCT0 = [0.56, 0.21, 0.12, 0.06, 0.05], OCT1 = [0.42, 0.37, 0.12, 0.07, 0.02];
const MONTH = [null, [0.5, 0.12, 0.18, 0.2, 0], [0.55, 0.14, 0.17, 0.14, 0], [0.56, 0.2, 0.15, 0.08, 0.01], [0.53, 0.28, 0.12, 0.04, 0.03], [0.48, 0.27, 0.1, 0.03, 0.12], [0.5, 0.22, 0.08, 0.02, 0.18],
  [0.54, 0.18, 0.07, 0.01, 0.2], [0.55, 0.18, 0.08, 0.02, 0.17], [0.58, 0.2, 0.1, 0.04, 0.08], OCT0, [0.46, 0.18, 0.18, 0.17, 0.01], [0.47, 0.13, 0.2, 0.2, 0]];
const AFTER = MONTH.map((p, m) => { if (!p) return p; if (m === 10) return OCT1; const q = [p[0] * 0.75, p[1] + 0.16, p[2], p[3] * 1.1, p[4] * 0.4], s = q.reduce((a, b) => a + b); return q.map(v => v / s); });
export function dayKind(seed, day) {
  if (day < 0) return 'settled';
  if (day === 0) return 'showers';                                       // Friday the 2nd: a shower late in the afternoon (after the market)
  const raw = d => { const r = rng(seed ^ 0x5bd1, d)(); const P = MONTH[dateOf(d).m]; let a = 0; for (let i = 0; i < 5; i++) if (r < (a += P[i])) return KINDS[i]; return 'settled'; };
  const y = raw(day - 1); if (y !== 'front' && y !== 'thunder') return raw(day);
  const r = rng(seed ^ 0x9e37, day)(); const P = AFTER[dateOf(day).m]; let a = 0; for (let i = 0; i < 5; i++) if (r < (a += P[i])) return KINDS[i];
  return 'settled';
}
// the day's rain: events in absolute minutes from Friday 00:00: { a, b, up, down (how fast it comes on and eases off), I, storm, wind, lead, trail }
const _ev = new Map();
export function dayEvents(seed, day) {
  const key = seed + ':' + day; let ev = _ev.get(key); if (ev) return ev;
  const r = rng(seed, day), o = day * 1440, kind = dayKind(seed, day); ev = [];
  const add = (h, len, up, down, I, x = {}) => ev.push({ a: o + h * 60, b: o + h * 60 + len, up, down, I, storm: 0, wind: 0.15 + I * 0.55, lead: 45, trail: 25, ...x });
  if (day === 0) add(16.1 + r() * 0.5, 26 + r() * 14, 5, 9, 0.44 + r() * 0.14, { lead: 60, trail: 6 });   // over in time for the low sun: the rainbow
  else if (kind === 'showers') { let h = 6 + r() * 5; const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n && h < 22; i++) { const len = 14 + r() * 34; add(h, len, 4 + r() * 5, 6 + r() * 10, r() < 0.3 ? 0.7 + r() * 0.22 : 0.26 + r() * 0.3, { lead: 25, trail: 14 }); h += len / 60 + 1.1 + r() * 3.2; } }
  else if (kind === 'front') { const h = 3 + r() * 13, body = 130 + r() * 150;      // drizzle ahead, steady rain, the cold front's squall, then clearing
    add(h, body, 50, 20, 0.36 + r() * 0.12, { lead: 150, trail: 60 }); add(h + body / 60 - 0.35, 18 + r() * 16, 4, 8, 0.82 + r() * 0.12, { wind: 0.78, lead: 20, trail: 40 });
    if (r() < 0.6) add(h + body / 60 + 1.6 + r() * 1.5, 12 + r() * 14, 5, 8, 0.4, { lead: 20, trail: 12 }); }
  else if (kind === 'grey') { let h = 5 + r() * 3; for (let i = 0; i < 3; i++) { const len = 70 + r() * 120; add(h, len, 25, 30, 0.1 + r() * 0.1, { lead: 240, trail: 200, wind: 0.08 }); h += len / 60 + 0.7 + r() * 1.4; } }
  else if (kind === 'thunder') { const h = 16.6 + r() * 3.2, len = 38 + r() * 30;     // a close, still afternoon; the squall line; an hour of rain behind it
    add(h, len, 7, 14, 1, { storm: 1, wind: 1, lead: 24, trail: 30 }); add(h + len / 60 - 0.2, 40 + r() * 45, 10, 25, 0.38, { lead: 10, trail: 50, wind: 0.3 }); }
  if (_ev.size > 40) _ev.clear(); _ev.set(key, ev); return ev;
}
// what the sky is doing at minute t (from Friday 00:00) in Auto
export function auto(seed, t, out = {}) {
  let I = 0, over = 0, storm = 0, wind = 0, cell = 0, gone = 0; const d = Math.floor(t / 1440);
  for (let k = -1; k <= 1; k++) for (const e of dayEvents(seed, d + k)) {
    if (e.storm) { cell = Math.max(cell, sm(e.a - 95, e.a - 45, t) * (1 - sm(e.a - 8, e.a + 3, t))); gone = Math.max(gone, sm(e.b + 10, e.b + 50, t) * (1 - sm(e.b + 80, e.b + 130, t))); }   // the anvil coming up in the west; its back lit in the east once it has passed
    if (t < e.a - e.lead || t > e.b + e.trail) continue;
    const env = sm(e.a, e.a + e.up, t) * (1 - sm(e.b - e.down, e.b, t));
    const wob = 0.86 + 0.14 * Math.sin(t * 0.55 + e.a) * Math.sin(t * 0.23 + e.b);                // rain comes in pulses
    I = Math.max(I, env * e.I * wob);
    const o = sm(e.a - e.lead, e.a - e.lead * 0.15, t) * (1 - sm(e.b - 2, e.b + e.trail, t)); over = Math.max(over, o);
    storm = Math.max(storm, e.storm * sm(e.a - 28, e.a + 3, t) * (1 - sm(e.b - 8, e.b + 12, t)));     // the first rumble-less flashes come before the rain
    wind = Math.max(wind, e.wind * sm(e.a - 14, e.a + 2, t) * (1 - sm(e.b, e.b + 25, t))); }
  out.I = I < 0.02 ? 0 : I; out.over = over; out.storm = storm; out.wind = wind; out.cell = cell; out.gone = gone; return out;
}
// ---------------------------------------------------------------- the ground: s = { wet, pud } stepped by gm game minutes of rain I
// wet: the film on the stone (soaked in ten minutes of drizzle, two of a downpour; dry again in an hour and a half, sooner
// in sun or wind). pud: standing water in the low spots, 0..1: it rises toward a level set by how hard it rains (a drizzle
// barely fills the deepest hollows) and drains away over a couple of hours.
export const pudGoal = I => I <= 0 ? 0 : clamp(0.1 + 1.02 * Math.pow(I, 0.8));
export function stepGround(s, I, gm, dryK = 0) {
  if (gm <= 0) return s;
  s.wet = I > 0 ? Math.min(1, s.wet + gm * (0.06 + 0.55 * I)) : Math.max(0, s.wet - gm / 90 * (1 + dryK));
  const g = pudGoal(I);
  s.pud = s.pud < g ? Math.min(g, s.pud + gm * (0.008 + 0.06 * I)) : Math.max(g, s.pud - gm / 130 * (1 + 0.5 * dryK));
  return s;
}
// after a jump of the clock (or loading): the ground as the last six hours of Auto weather left it
export function settle(seed, t) { const s = { wet: 0, pud: 0 }, o = {}; for (let m = t - 360; m < t; m += 3) stepGround(s, auto(seed, m, o).I, 3); return s; }
// how full the street gutters run: they lag the rain a few minutes and carry on a while after
export const stepRunoff = (r, I, gm) => { const g = clamp((I - 0.08) * 1.5); return r < g ? Math.min(g, r + gm * 0.16) : Math.max(g, r - gm * 0.05); };
export function rainName(I, storm = 0) { return I < 0.02 ? '' : storm > 0.5 && I > 0.5 ? 'thunderstorm' : I < 0.24 ? 'drizzle' : I < 0.62 ? 'rain' : 'downpour'; }
// ---------------------------------------------------------------- lightning: when. Few and soft: never two flashes within
// 4 seconds (photosensitivity guidance: no more than three in any one second), one single swell and fade each, no flicker.
export const FLASH_GAP = 4;
export function makeStrikes(seed = 7) {
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, S = { t: 5, n: 0, k: 0, age: 9, dur: 0.75, az: 0, dist: 5, bolt: false, seed: 0 };
  // storm 0..1; returns true on the frame a flash begins
  S.step = (dt, storm) => {
    S.age += dt; S.k = S.age < 0.09 ? S.age / 0.09 : S.age < S.dur * 2 ? Math.exp(-(S.age - 0.09) / (S.dur * 0.32)) * (1 - sm(S.dur * 1.4, S.dur * 2, S.age)) : 0;   // up in 90 ms, away over half a second
    if (storm < 0.12) { S.t = Math.max(S.t, 2.5); return false; }
    if ((S.t -= dt) > 0) return false;
    S.t = FLASH_GAP + (2 + r() * 11) / (0.35 + 0.65 * storm); S.age = 0; S.k = 0; S.n++;
    S.az = r() * Math.PI * 2; S.dist = 1.6 + r() * r() * 9; S.bolt = r() < 0.42; S.dur = 0.6 + r() * 0.35; S.seed = Math.floor(r() * 1e6); return true; };
  return S;
}
