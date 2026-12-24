// Cendrevoir: cold weather (pure: no three.js, checked by wintertest.mjs). The air's temperature by date, hour and a
// week-long swing of mild and cold spells drawn from the save's seed; how much of what falls is snow; and the snow and ice
// it leaves, stepped in game minutes like climate.mjs's puddles.
// Colmar in the plain: January means about 1.7 C, snow lies some 15 to 25 days of a winter, seldom over 20 cm, and goes
// again within the week; the hills behind it (+400 m) are 2.6 degrees colder and stay white for weeks.
//   s = { sn: metres on open ground, hs: on the hills, rs / rn / sl: on roofs that hold it / that shed it / how far they have
//         shed 0..1, pw: powder 0..1, tr: how trodden the ways are, me: how much of the sunny side has gone, slush, fz: how
//         hard the ground and the puddles are frozen 0..1, fd: freezing degree-days (the canal's ice), hoar 0..1,
//         ic: icicles 0..1, hp: metres of snow cleared into the heaps (they outlast the rest), fl: how far the canal's ice has broken up into floes 0..1, fall: metres fallen since the game began (footprints fill by it) }
import { tempC, dateOf } from './season.mjs';
import { auto, rng } from './climate.mjs';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const LAPSE = 2.6;                                  // degrees colder 400 m up
const knot = (seed, k) => rng(seed ^ 0x71c3, k * 31 + 5)() * 2 - 1;
// cold and mild spells: smooth between one draw every four days, strongest in winter, nothing in summer and on 2 October
export function spell(seed, t) { const x = t / 5760, i = Math.floor(x), f = sm(0, 1, x - i), g = x * 0.41 + 7.3, j = Math.floor(g), h = sm(0, 1, g - j);
  return (knot(seed, i) + (knot(seed, i + 1) - knot(seed, i)) * f) * 0.65 + (knot(seed, 5000 + j) + (knot(seed, 5001 + j) - knot(seed, 5000 + j)) * h) * 0.75; }
// t: minutes from Friday 2 October 2026 00:00; over: how closed the sky is (a clear winter night loses its heat)
export function airT(seed, t, over = 0) {
  const day = Math.floor(t / 1440), min = t - day * 1440, m = tempC(day, 720) - 2, w = clamp((12.5 - m) / 9), h = min / 60;
  return tempC(day, min) + w * (spell(seed, t) * 7 - 0.9 - (1 - over) * 1.6 * (h < 9 ? 1 : h > 18 ? (h - 18) / 6 : 0)); }
export const snowShare = T => 1 - sm(0.3, 1.7, T);         // of what falls: all snow under freezing, all rain by 2 degrees
export const fallRate = I => 0.055 * Math.pow(Math.max(0, I), 1.15);    // metres of snow an hour: flurries 6 mm, steady 2 cm, heavy 4 to 5
export const fresh = () => ({ sn: 0, hs: 0, rs: 0, rn: 0, sl: 0, pw: 0, tr: 0, me: 0, slush: 0, fz: 0, fd: 0, hoar: 0, ic: 0, fall: 0, hp: 0, fl: 0 });
// one step of gm game minutes. e: { S: snow now 0..1, R: rain now 0..1, T: air, sun 0..1 (how strong it shines), wind 0..1, fog 0..1, h: hour, over, up: fallen on the hills now 0..1 }
export function stepSnow(s, e, gm) {
  if (gm <= 0) return s; const hr = gm / 60, T = e.T, add = fallRate(e.S) * hr;
  s.fall += add; s.sn += add; s.rs += add; s.rn += add; s.hs += fallRate(e.up ?? e.S) * 1.4 * hr;
  // new snow covers the tracks and dresses the sunny side again; it lies loose while it is cold
  if (add > 0) { const c = clamp(add / 0.035); s.tr -= s.tr * c; s.me -= s.me * c; s.slush -= s.slush * c; s.pw += (1 - s.pw) * clamp(add / 0.012) * (T < -1 ? 1 : 0.5); }
  s.pw = clamp(s.pw - hr * (T > 0 ? 0.5 : 0.045));
  // it packs down under its own weight, slower the denser it is
  const pack = 1 - Math.min(0.02, 0.006 + 0.10 * s.sn * 0.1) * hr * (0.35 + s.pw); s.sn *= pack; s.rs *= pack; s.rn *= pack; s.hs *= 1 - 0.0015 * hr;
  // the thaw: warm air, sun even in light frost, rain on snow
  const melt = (Math.max(0, T) * 0.00062 + Math.max(0, e.sun) * sm(-6, 2, T) * 0.0011 + (T > 0 ? e.R * 0.004 : 0)) * hr;
  s.sn = Math.max(0, s.sn - melt); s.rs = Math.max(0, s.rs - melt * 0.8); s.rn = Math.max(0, s.rn - melt * 1.3); s.hs = Math.max(0, s.hs - Math.max(0, T - LAPSE) * 0.0006 * hr - (T > LAPSE ? e.R * 0.003 * hr : 0));
  if (s.sn < 0.0006 && e.S === 0) s.sn = 0;
  s.me = clamp(s.me + hr * Math.max(0, e.sun) * sm(-7, 1, T) * 0.13);
  // the roofs let go once the sheet is wet underneath, one after another over a couple of hours; when all have, they start level again
  if (s.rs > 0.03 && (T > 0.6 || (T > -2 && e.sun > 0.45)) && e.S < 0.05) s.sl = clamp(s.sl + hr * (0.18 + 0.12 * Math.max(0, T)));
  if (s.sl >= 1 || (s.sl > 0 && s.rs < 0.012)) { s.rs = s.rn; s.sl = 0; } if (s.sl === 0) s.rn = 0;
  // people are about from six to nine: the ways are trodden and the shop fronts swept within a few hours
  if (s.sn > 0.002) s.tr = clamp(s.tr + hr * (e.h >= 6.5 && e.h < 21 ? 0.24 : 0.015)); else s.tr = clamp(s.tr - hr * 0.5);
  s.hp ??= 0; s.fl ??= 0; if (s.sn > 0.02) s.hp = Math.max(s.hp, Math.min(0.2, s.sn * s.tr)); s.hp = Math.max(0, s.hp - melt * 0.4 - (T > 0 ? 0.00006 * hr : 0));           // packed and heaped, it melts at a third of the pace
  s.slush = clamp(s.slush + hr * (T > 0.4 && s.sn > 0.001 ? 0.35 + 0.1 * T : -0.5));
  // frost: puddles and wet stone freeze within an hour or two of a hard evening and let go by late morning
  s.fz = clamp(s.fz + hr * (T < -0.4 ? Math.min(0.9, 0.22 - T * 0.12) : -(T + 0.8) * 0.4 - e.sun * 0.3));
  s.fd = Math.max(0, T < 0 ? s.fd - T * hr / 24 : s.fd - (T * 2.6 + e.sun * 0.6 + e.R * 3) * hr / 24);
  s.fl = clamp(s.fl + hr * (T > 0.2 && s.fd > 0.3 ? 0.07 + 0.03 * T : s.fd <= 0.3 ? -0.3 : T < -0.5 ? -0.12 : 0));                // the thaw cracks the canal's sheet, frost knits it again
  // hoar grows on still clear nights (and in freezing fog), and is gone an hour or two after the sun finds it
  const still = 1 - sm(0.15, 0.5, e.wind), dark = e.h < 8.5 || e.h > 19 ? 1 : 0, grow = T < -0.3 && e.S < 0.02 && e.R < 0.02 ? still * Math.max(dark * (1 - e.over * 0.8), e.fog * 0.8) : 0;
  s.hoar = clamp(s.hoar + hr * (grow > 0.2 ? 0.28 * grow : -(e.sun * 0.9 + Math.max(0, T + 0.3) * 0.7 + 0.04 + (e.S > 0.02 ? 1 : 0))));
  // icicles want snow on a roof, meltwater by day and frost by night
  s.ic = clamp(s.ic + hr * (T > 2 ? -0.25 - 0.1 * T : s.rs + s.rn > 0.01 && T < 0.8 && T > -9 ? 0.035 + 0.12 * e.sun : T > 0 ? -0.08 * T : -0.004));
  return s;
}
const sunAt = (day, h, over) => { const x = (dateOf(day).sd + 10) / 365 * 6.2832, up = 6.6 + 1.7 * Math.cos(x), dn = 18.8 - 2.1 * Math.cos(x); return h > up && h < dn ? Math.sin((h - up) / (dn - up) * Math.PI) * (0.62 - 0.35 * Math.cos(x)) * (1 - over) : 0; };
// after a jump of the clock: what the last fortnight's weather has left
export function settleSnow(seed, t, o = {}) {
  const s = fresh(), w = {}, day = Math.floor(t / 1440); if (tempC(day, 720) > 11.5 && tempC(day - 14, 720) > 11.5) return s;    // the warm half of the year: nothing to work out
  const st = 20; for (let m = t - 20160; m < t; m += st) { const a = auto(seed, m, w), T = airT(seed, m, a.over), k = snowShare(T), d = Math.floor(m / 1440), h = m / 60 - d * 24;
    stepSnow(s, { S: a.I * k, R: a.I * (1 - k), T, sun: sunAt(d, h, a.over), wind: a.wind, fog: o.fog ? o.fog(m - d * 1440, d) : 0, h, over: a.over, up: a.I * snowShare(T - LAPSE) }, st); }
  return s;
}
export const snowName = S => S < 0.02 ? '' : S < 0.3 ? 'light snow' : S < 0.62 ? 'snow' : 'heavy snow';
