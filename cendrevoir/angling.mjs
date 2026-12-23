// Cendrevoir: the fish of the canal and how they bite. No scene, no DOM: test.mjs runs it in Node. The species are those
// of an Alsace canal (second category water) with their real sizes, weights (W = a L^3), seasons and habits; what bites,
// and how soon, follows the water's warmth, the light, the weather and the place; the fight is a line's strain between a
// fish that runs and tires and a rod that gives. The rules are France's: half an hour before sunrise to half an hour after
// sunset, pike and pike-perch closed from the last Sunday of January to the last Saturday of April, pike 60 cm and
// pike-perch 50 cm at least, three of the two a day of which two pike.

// L: length in m [least, usual, most]; a: g per cm3; w: how common; T: water it likes (C) [from, best, to]; lo / hi: feeding by
// day and in the dusk and the dark; at: places it keeps to; go: how it fights (pull, runs a second, stamina)
// body: depth and thickness over the length, the back, the flank, the belly, the fins
export const FISH = {
  gardon: { n: 'Gardon', en: 'roach', L: [0.09, 0.175, 0.38], a: 0.013, w: 30, T: [3, 15, 27], day: 1, dusk: 1.1, dark: 0.25, at: {}, go: [0.5, 0.5, 0.7], body: { h: 0.27, t: 0.11, back: '#46544c', flank: '#aeb4ab', belly: '#dcdccf', fin: '#8e5648', eye: '#b5532c', tail: 0.2 } },
  ablette: { n: 'Ablette', en: 'bleak', L: [0.08, 0.125, 0.19], a: 0.0085, w: 15, T: [9, 21, 29], day: 1.1, dusk: 0.6, dark: 0, at: { open: 1.4 }, go: [0.3, 1, 0.4], body: { h: 0.19, t: 0.08, back: '#5c7468', flank: '#ccd2cd', belly: '#e6e6de', fin: '#9aa39a', eye: '#d8d4b8', tail: 0.19 } },
  breme: { n: 'Brème', en: 'bream', L: [0.16, 0.35, 0.62], a: 0.0125, w: 11, T: [6, 18, 27], day: 0.7, dusk: 1.5, dark: 1.2, at: { deep: 1.5 }, go: [0.45, 0.25, 0.9], body: { h: 0.4, t: 0.1, back: '#4c4a38', flank: '#a0967a', belly: '#c6bd9e', fin: '#4a463c', eye: '#c9b46a', tail: 0.2 } },
  perche: { n: 'Perche', en: 'perch', L: [0.1, 0.19, 0.45], a: 0.0135, w: 15, T: [4, 17, 26], day: 1.1, dusk: 1.2, dark: 0.05, at: { hull: 2.2, shade: 1.7, wall: 1.3 }, go: [0.65, 0.8, 0.8], body: { h: 0.29, t: 0.15, back: '#3f4a2a', flank: '#85875a', belly: '#d2cdb2', fin: '#985f46', eye: '#c89a3a', tail: 0.17, bars: '#2f3620', spiny: 1 } },
  tanche: { n: 'Tanche', en: 'tench', L: [0.18, 0.33, 0.56], a: 0.0155, w: 4, T: [12, 21, 29], day: 0.8, dusk: 1.6, dark: 0.5, at: { reeds: 4 }, go: [0.75, 0.3, 1.2], body: { h: 0.28, t: 0.16, back: '#2e3a22', flank: '#5c6344', belly: '#9c9468', fin: '#2f3426', eye: '#b8482a', tail: 0.17, round: 1, slime: 1 } },
  carpe: { n: 'Carpe', en: 'carp', L: [0.26, 0.54, 0.95], a: 0.0175, w: 3.4, T: [9, 21, 30], day: 0.8, dusk: 1.4, dark: 1.1, at: { reeds: 2.4, deep: 1.3 }, go: [1, 0.28, 1.5], body: { h: 0.32, t: 0.19, back: '#4a3c22', flank: '#8a7650', belly: '#c4b48c', fin: '#66503a', eye: '#a8803a', tail: 0.2, scales: 1 } },
  sandre: { n: 'Sandre', en: 'pike-perch', L: [0.22, 0.47, 0.9], a: 0.0088, w: 2.8, T: [4, 17, 26], day: 0.35, dusk: 2, dark: 1.6, at: { lock: 2.4, shade: 1.6, deep: 1.4 }, go: [0.8, 0.45, 1], body: { h: 0.19, t: 0.12, back: '#4c5444', flank: '#9aa08a', belly: '#dcd9cc', fin: '#8a8a76', eye: '#c8ccc0', tail: 0.18, bars: '#59604c', spiny: 1 } },
  brochet: { n: 'Brochet', en: 'pike', L: [0.28, 0.57, 1.08], a: 0.0068, w: 3.6, T: [2, 14, 24], day: 1.2, dusk: 1.2, dark: 0.1, at: { reeds: 3, hull: 1.5 }, go: [0.95, 0.6, 0.9], body: { h: 0.16, t: 0.11, back: '#3a4426', flank: '#707850', belly: '#d2cdb6', fin: '#80603f', eye: '#c8a83c', tail: 0.17, spots: '#c9c884', snout: 1 } },
  silure: { n: 'Silure', en: 'wels catfish', L: [0.4, 0.95, 1.95], a: 0.0072, w: 0.75, T: [13, 23, 30], day: 0.3, dusk: 1.4, dark: 2.2, at: { lock: 2.5, deep: 1.6 }, go: [1.15, 0.22, 2.2], body: { h: 0.17, t: 0.17, back: '#2c2e2a', flank: '#5a584a', belly: '#b8b0a0', fin: '#3c3a34', eye: '#8a8060', tail: 0.09, whiskers: 1, long: 1 } },
};
export const KINDS = Object.keys(FISH);
export const weight = (k, L) => FISH[k].a * Math.pow(L * 100, 3) / 1000;                       // kg
export const cm = L => Math.round(L * 100), kgs = v => v < 1 ? Math.round(v * 1000 / 10) * 10 + ' g' : v.toFixed(v < 10 ? 2 : 1).replace('.', ',') + ' kg';
// what the Poissonnerie du Rhin pays the kilo for a fresh one (euros)
export const PAYS = { gardon: 5, ablette: 7, breme: 3, perche: 12, tanche: 7, carpe: 5, sandre: 14, brochet: 9, silure: 4 };
export const worth = (k, kg) => Math.max(0.2, Math.round(PAYS[k] * kg * 10) / 10);

// ------------------------------------------------ the calendar: day 0 is Friday 2 October 2026
export const dateAt = day => new Date(Date.UTC(2026, 9, 2 + day));
export const doyOf = day => { const d = dateAt(day); return Math.round((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1; };
export function closed(day) {                                   // the predators' spring close season
  const d = dateAt(day), y = d.getUTCFullYear(), jan = new Date(Date.UTC(y, 0, 31)), a = Date.UTC(y, 0, 31 - jan.getUTCDay()), ap = new Date(Date.UTC(y, 3, 30)), b = Date.UTC(y, 3, 30 - (ap.getUTCDay() + 1) % 7);
  return +d > a && +d < b;
}
export const MINCM = { brochet: 60, sandre: 50 }, PRED = new Set(['brochet', 'sandre']);
// may it be kept? '' or why not. kept: the predators kept today { brochet, sandre }
export function mayKeep(k, L, day, kept = {}) {
  if (k === 'silure' && L > 1.05) return 'far too big to carry';
  if (!PRED.has(k)) return '';
  if (closed(day)) return `close season for the ${FISH[k].en}`;
  if (cm(L) < MINCM[k]) return `under the size limit (${MINCM[k]} cm)`;
  if ((kept.brochet ?? 0) + (kept.sandre ?? 0) >= 3) return 'three predators a day at most';
  if (k === 'brochet' && (kept.brochet ?? 0) >= 2) return 'two pike a day at most';
  return '';
}
// the canal's water: coldest at the end of January, warmest at the end of July
export const waterT = day => Math.max(3.5, 12.4 + 9.4 * Math.cos((doyOf(day) - 208) / 365 * Math.PI * 2));

// ------------------------------------------------ what bites, and when. env: { day, el (the sun's height), rain, over, storm, wind,
// at: { reeds, shade, hull, lock, wall, deep, open } 0..1 }
const bell = (x, [a, m, b]) => x <= a || x >= b ? 0.02 : x < m ? 0.02 + 0.98 * Math.sin(Math.PI / 2 * (x - a) / (m - a)) : 0.02 + 0.98 * Math.cos(Math.PI / 2 * (x - m) / (b - m));
export function chances(env) {
  const T = waterT(env.day), el = env.el, dusk = Math.exp(-(((el - 1) / 6) ** 2)), day = el > 1 ? 1 : 0, dark = el < -4 ? 1 : el < 1 ? (1 - el) / 5 : 0, W = {}; let sum = 0;
  for (const k of KINDS) {
    const f = FISH[k]; let w = f.w * bell(T, f.T) * (dusk * f.dusk + (1 - dusk) * (day ? f.day * (el > 30 ? 0.7 : 1) : f.dark * Math.min(1, dark) + f.day * (1 - Math.min(1, dark)) * 0.6));
    if (PRED.has(k) || k === 'perche') w *= 1 + 0.35 * (env.over ?? 0);                      // the hunters like a grey sky
    for (const a in f.at) w *= 1 + (f.at[a] - 1) * (env.at?.[a] ?? 0);
    W[k] = w; sum += w;
  }
  // the weather: a soft rain wakes them up, a storm shuts them up, bright high sun slows them
  const sky = (1 + 0.35 * Math.min(1, (env.rain ?? 0) * 3) * (1 - Math.min(1, (env.rain ?? 0) * 0.9)) + 0.15 * (env.over ?? 0)) * (1 - 0.75 * (env.storm ?? 0));
  return { W, sum, rate: Math.max(0.12, Math.min(1.7, sum / 62 * sky)) };                 // 1: a good hour
}
// seconds until the next fish takes an interest (real seconds: the mean runs from about 13 to about 50)
export const waitFor = (env, rnd) => { const m = 11 + 11 / Math.max(0.25, chances(env).rate); return Math.max(4, Math.min(90, -Math.log(1 - rnd() * 0.93) * m * 0.8 + m * 0.35)); };
export function draw(env, rnd) {
  const { W, sum } = chances(env); let r = rnd() * sum, k = KINDS[0]; for (const q of KINDS) { if ((r -= W[q]) <= 0) { k = q; break; } }
  const [a, m, b] = FISH[k].L, g = Math.sqrt(-2 * Math.log(1 - rnd() * 0.9999)) * Math.cos(2 * Math.PI * rnd());                  // lengths: most near the usual, a rare big one
  let L = m * Math.exp(g * 0.27); if (L < a) L = a + (m - a) * rnd() * 0.5; if (L > b) L = b - (b - m) * rnd() * 0.3; L = Math.round(L * 100) / 100; return { k, L, kg: weight(k, L) };
}

// ------------------------------------------------ the fight. F.t: strain of the line, 1 is its limit (a 0.18 mm line, 3 kg);
// d: metres of line out; s: the fish's strength left. reel: pulling now
export function hooked(f, d) { const g = FISH[f.k].go, p = Math.min(1.12, g[0] * (0.3 + 0.36 * Math.log(1 + 2.2 * f.kg))); return { f, d, d0: d, s: 1, t: 0.35, run: 0, rest: 0.4, over: 0, slack: 0, pull: p, time: 0, end: '' }; }
export function fight(F, dt, reel, rnd) {
  if (F.end) return F; const g = FISH[F.f.k].go; F.time += dt;
  if (F.run > 0) F.run -= dt; else if ((F.rest -= dt) <= 0) { F.run = 0.5 + rnd() * 1.1 * (0.5 + F.s); F.rest = (1.1 + rnd() * 1.6) / (0.45 + g[1]) / (0.35 + 0.65 * F.s); }
  const run = F.run > 0 ? 1 : 0, pull = F.pull * (0.3 + 0.7 * F.s) * (run ? 1 : 0.42), want = reel ? 0.34 + pull * 0.95 : 0.08 + pull * (run ? 0.5 : 0.3);
  F.t += (want - F.t) * Math.min(1, dt * (want > F.t ? 2.3 : 5));
  if (reel) F.d -= dt * Math.max(0.08, 1.15 - pull * 1.15); else if (run) F.d += dt * pull * 1.5;
  F.d = Math.min(F.d, F.d0 + 9); F.s = Math.max(0, F.s - dt * (0.05 + 0.3 * F.t) / (1.6 + 5.2 * g[2] * F.pull));
  F.over = F.t > 1 ? F.over + dt : Math.max(0, F.over - dt * 2); F.slack = F.t < 0.13 ? F.slack + dt : 0;
  if (F.over > 0.55) F.end = 'snap'; else if (F.slack > 2.2) F.end = 'off'; else if (F.d < 1.1) { if (F.s < 0.3 || F.f.kg < 0.25) F.end = 'land'; else F.d = 1.1; }
  return F;
}

// ------------------------------------------------ the catch book: { k: { n, L, kg, day } } best of each kind, all told
export function note(book, f, day) { const b = book[f.k], rec = !b || f.L > b.L; if (!b) book[f.k] = { n: 1, L: f.L, kg: f.kg, day }; else { b.n++; if (rec) { b.L = f.L; b.kg = f.kg; b.day = day; } } return rec; }
export function cleanBook(q) { const B = {}; for (const k of KINDS) { const b = q?.[k]; if (b && b.n > 0 && b.L > 0 && b.L < 3) B[k] = { n: b.n | 0, L: +b.L, kg: +b.kg || weight(k, +b.L), day: b.day | 0 }; } return B; }
