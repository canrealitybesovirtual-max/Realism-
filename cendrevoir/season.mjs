// Cendrevoir: the calendar and the year (pure: no three.js, checked by test.mjs; anything may ask it).
// - Dates: game day 0 is Friday 2 October 2026; dateOf / dayOf run on through the years, summer time ends and starts on
//   the last Sundays of October and March (tzOf), French public holidays with Alsace's two extra (Good Friday, 26 December).
// - The year on the land, for a town at 190 m in the plain below the Vosges (Colmar): curves by day of the year, each
//   through a few dated points and periodic. Every curve passes through its "as drawn" value on 2 October (doy 275):
//   the town was modelled on that day, and on that day nothing here changes it.
// - Colour keys are [doy, w, A, B, m]: w how far the leaves have left their 2 October colours, A and B the two colours
//   they turn to, m the share of B. seasonOf(day) packs it all for one day.
// For the winter weather: tempC(day, min) (Colmar's climate means), seasonOf(day).winter, .leaf, .grass.
const EPOCH = Date.UTC(2026, 9, 2), DAYMS = 864e5;
export const MAXDAY = 7305;                               // twenty years on
export const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const _d = new Map();
export function dateOf(day) {                             // { y, m 1..12, d, wd 0 = Sunday, doy 1..366 (the sun's), sd 1..365 (the season's: 2 October is always 275) }
  let r = _d.get(day); if (r) return r;
  const t = new Date(EPOCH + day * DAYMS), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
  r = { y, m, d, wd: t.getUTCDay(), doy: Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / DAYMS) + 1, sd: CUM[m - 1] + (m === 2 ? Math.min(28, d) : d) };
  if (_d.size > 800) _d.clear(); _d.set(day, r); return r;
}
export const dayOf = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAYMS);
const lastSunday = (y, m) => { const e = new Date(Date.UTC(y, m, 0)); return e.getUTCDate() - e.getUTCDay(); };
// hours ahead of UTC at local minute min: 2 in summer, 1 in winter. In October the hour from 2 to 3 comes twice: the first (summer) one here
export function tzOf(day, min = 720) {
  const { y, m, d } = dateOf(day);
  if (m > 3 && m < 10) return 2; if (m < 3 || m > 10) return 1;
  const s = lastSunday(y, m); if (m === 3) return d > s || (d === s && min >= 120) ? 2 : 1;
  return d < s || (d === s && min < 180) ? 2 : 1;
}
// ---------------------------------------------------------------- public holidays
export function easter(y) {                               // month, day (Gregorian, the anonymous algorithm)
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), n % 31 + 1];
}
const _h = new Map();
export function holiday(day) {                            // its French name, or ''
  const { y, m, d } = dateOf(day); let H = _h.get(y);
  if (!H) { const E = dayOf(y, ...easter(y)); H = new Map([[dayOf(y, 1, 1), "Jour de l'An"], [E - 2, 'Vendredi saint'], [E, 'Pâques'], [E + 1, 'Lundi de Pâques'], [dayOf(y, 5, 1), 'Fête du Travail'], [dayOf(y, 5, 8), 'Victoire 1945'],
    [E + 39, 'Ascension'], [E + 50, 'Lundi de Pentecôte'], [dayOf(y, 7, 14), 'Fête nationale'], [dayOf(y, 8, 15), 'Assomption'], [dayOf(y, 11, 1), 'Toussaint'], [dayOf(y, 11, 11), 'Armistice 1918'], [dayOf(y, 12, 25), 'Noël'], [dayOf(y, 12, 26), 'Saint-Étienne']]); _h.set(y, H); }
  return H.get(day) ?? '';
}
export const deadDay = day => { const { m, d } = dateOf(day); return (m === 1 && d === 1) || (m === 5 && d === 1) || (m === 12 && d === 25); };   // the three days everything is shut
// ---------------------------------------------------------------- the market: Friday 7-18 and Saturday morning, not on a holiday. The stalls are
// put up before dawn on Friday (5:30), stay under the canopies overnight and are gone by two on Saturday
const open5 = day => dateOf(day).wd === 5 && !holiday(day), open6 = day => dateOf(day).wd === 6 && !holiday(day);
export function marketUp(day, min) {
  if (day === 0) return true;
  if (open5(day)) return min >= 330; if (open6(day)) return min < 840 && (open5(day - 1) || min >= 330);
  return false;
}
// ---------------------------------------------------------------- curves by day of the year
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
// a periodic line through [doy, v] points; ease rounds the corners
export function curve(pts, ease = false) {
  return x => { const n = pts.length; let i = 0; while (i < n && pts[i][0] <= x) i++;
    const a = pts[(i + n - 1) % n], b = pts[i % n], xa = i === 0 ? a[0] - 365 : a[0], xb = i === n ? b[0] + 365 : b[0]; let t = xb > xa ? clamp((x - xa) / (xb - xa)) : 0; if (ease) t = t * t * (3 - 2 * t);
    return a[1] + (b[1] - a[1]) * t; };
}
const hex = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);   // to linear light
// a periodic run of colour keys -> { w, A, B, m } (linear light)
export function colours(keys) {
  const K = keys.map(k => [k[0], k[1], hex(k[2]), hex(k[3]), k[4] ?? 0.4]);
  return (x, o = { A: [0, 0, 0], B: [0, 0, 0] }) => { const n = K.length; let i = 0; while (i < n && K[i][0] <= x) i++;
    const a = K[(i + n - 1) % n], b = K[i % n], xa = i === 0 ? a[0] - 365 : a[0], xb = i === n ? b[0] + 365 : b[0], t = xb > xa ? clamp((x - xa) / (xb - xa)) : 0;
    o.w = a[1] + (b[1] - a[1]) * t; o.m = a[4] + (b[4] - a[4]) * t;
    // a key with w = 0 has no colour of its own: take the other's
    const ta = a[1] === 0 ? 1 : b[1] === 0 ? 0 : t; for (let c = 0; c < 3; c++) { o.A[c] = a[2][c] + (b[2][c] - a[2][c]) * ta; o.B[c] = a[3][c] + (b[3][c] - a[3][c]) * ta; }
    return o; };
}
// ---------------------------------------------------------------- the trees: how much leaf is on, and its colours
export const SPECIES = ['plane', 'lime', 'chestnut', 'oak', 'apple'];
export const LEAF = {
  plane: curve([[106, 0], [118, 0.32], [136, 1], [292, 1], [305, 0.8], [318, 0.46], [332, 0.13], [346, 0]]),
  lime: curve([[98, 0], [108, 0.35], [122, 1], [279, 1], [291, 0.72], [303, 0.34], [313, 0.07], [321, 0]]),
  chestnut: curve([[90, 0], [98, 0.4], [111, 1], [279, 1], [291, 0.62], [302, 0.26], [312, 0]]),
  oak: curve([[60, 0.08], [102, 0.02], [113, 0], [123, 0.4], [138, 1], [299, 1], [318, 0.76], [332, 0.36], [346, 0.15]]),       // an oak keeps some of its dead leaves till spring
  apple: curve([[103, 0], [112, 0.35], [129, 1], [289, 1], [301, 0.72], [315, 0.28], [326, 0]]),
};
const G0 = 0x000000;
export const LEAFC = {
  plane: colours([[106, 1, 0x9bab58, 0x86994a], [136, 1, 0x6d8a40, 0x7c9a4a], [172, 1, 0x4d6c32, 0x5b7a3a], [235, 1, 0x4a6632, 0x586f36], [262, 0.75, 0x596b34, 0x857f40], [275, 0, G0, G0], [290, 0.6, 0x74742f, 0x9a8436, 0.5], [306, 1, 0x9a7a30, 0x83682c, 0.5], [332, 1, 0x7c5a30, 0x694a2a, 0.5]]),
  lime: colours([[98, 1, 0xa0b85a, 0x90aa50], [122, 1, 0x779a42, 0x88a84c], [165, 1, 0x4f7032, 0x5e7e3a], [235, 1, 0x4b6830, 0x5c7036], [260, 0.8, 0x687434, 0x8c8a3c], [275, 0, G0, G0], [289, 0.8, 0xbb9d36, 0x959238, 0.35], [303, 1, 0xb48f32, 0x9a7a30, 0.4], [321, 1, 0x86652e, 0x74542a]]),
  chestnut: colours([[90, 1, 0x93ac50, 0x7f9c46], [111, 1, 0x5f8038, 0x6f9040], [160, 1, 0x40602c, 0x4d6c32], [215, 1, 0x44602c, 0x6a6a30, 0.25], [255, 0.7, 0x5a6430, 0x8a6a2e, 0.45], [275, 0, G0, G0], [288, 0.75, 0xa0702a, 0xb58c34, 0.45], [303, 1, 0x86582a, 0x73482a]]),
  oak: colours([[60, 1, 0x7a5a3a, 0x6a4c32], [113, 1, 0x94884a, 0xa09450], [126, 1, 0x86943f, 0x7a8a3c], [140, 1, 0x64803a, 0x74903f], [175, 1, 0x46632e, 0x547036], [255, 1, 0x4c6430, 0x626e36], [275, 0, G0, G0], [292, 0.5, 0x7c7a34, 0x6c7034], [311, 1, 0x9c7030, 0xaa7e38, 0.45], [336, 1, 0x7d5834, 0x6b4a2e]]),
  apple: colours([[103, 1, 0x8ea25a, 0x7f9550], [129, 1, 0x6b8a42, 0x7c9a4e], [180, 1, 0x4f6e38, 0x5f7c42], [245, 1, 0x55703a, 0x6a7c42], [262, 0.7, 0x5f7238, 0x7c8040], [275, 0, G0, G0], [297, 0.8, 0x9a8c3c, 0x7c7e3a, 0.4], [314, 1, 0xa88a3c, 0x8a6a34]]),
};
// blossom: apple pink and white in the last days of April, the chestnuts' candles in May, the limes' pale flowers at the end of June
export const BLOOM = {
  apple: curve([[104, 0], [111, 0.45], [116, 1], [123, 1], [131, 0]]), chestnut: curve([[115, 0], [121, 0.9], [134, 1], [146, 0]]), lime: curve([[163, 0], [171, 1], [183, 1], [192, 0]]),
  cherry: curve([[93, 0], [98, 0.8], [103, 1], [109, 1], [117, 0]]) };
// leaves lying about: 1 as drawn on 2 October, the big fall in the first half of November, swept and rotted away by February
export const LITTER = curve([[45, 0.05], [100, 0], [250, 0], [262, 0.45], [275, 1], [297, 1.9], [313, 3], [326, 2.6], [345, 1.3], [365, 0.6]]);
export const FALLING = Object.fromEntries(SPECIES.map(s => [s, x => { const a = LEAF[s](x), b = LEAF[s](Math.min(365, x + 5)); return x >= 240 && x <= 350 ? clamp((a - b) * 9) : 0; }]));   // the share coming off now
// ---------------------------------------------------------------- the valley
export const WOODC = colours([[1, 1, 0x6e6358, 0x7a6c5c], [84, 1, 0x776a5a, 0x857562], [104, 1, 0x93955a, 0x7f7658, 0.5], [118, 1, 0x8fa650, 0xa3b45e, 0.45], [137, 1, 0x6d8c40, 0x7f9a4a], [170, 1, 0x4a6a34, 0x587638], [240, 1, 0x4c6836, 0x5e7038], [260, 0.7, 0x606e36, 0x8a7c3a], [275, 0, G0, G0],
  [292, 0.45, 0xb0803a, 0x9c5f30, 0.5], [308, 1, 0x9a6634, 0xa8783a, 0.5], [325, 1, 0x80603c, 0x755844], [342, 1, 0x71645a, 0x7c6a58]]);
export const WOODLEAF = curve([[100, 0], [112, 0.4], [130, 1], [290, 1], [306, 0.75], [322, 0.3], [338, 0]]);
// vines: bare brown wood until mid-April, tucked green rows by June, gold in mid-October, down by mid-November
// Lombardy poplars: clear yellow at the end of October
export const POPLARC = colours([[1, 1, 0x776b58, 0x6c614f], [100, 1, 0x857c5a, 0x776f50], [116, 1, 0x93a052, 0x84944a], [140, 1, 0x64803c, 0x708a44], [230, 1, 0x547038, 0x647a3c], [262, 0.6, 0x74803c, 0x8a883e], [275, 0, G0, G0], [294, 0.8, 0xb8a440, 0xa89a3e], [308, 1, 0xb0923a, 0x9c8036], [326, 1, 0x7c6a4c, 0x6e6250]]);
export const VINELEAF = curve([[107, 0], [120, 0.2], [140, 0.6], [162, 1], [294, 1], [308, 0.6], [320, 0.12], [330, 0]]);
export const VINEC = colours([[1, 1, 0x685f46, 0x5c5644], [107, 1, 0x6e7044, 0x66643e], [122, 1, 0x93a550, 0x7f964a], [160, 1, 0x5b7a38, 0x688a42], [240, 1, 0x567236, 0x66803e], [262, 0.7, 0x7c8038, 0x8c8a3c], [275, 0, G0, G0], [290, 0.6, 0xc4a03c, 0xae8436], [306, 1, 0xb8983a, 0xa27a32, 0.45], [325, 1, 0x6c5e42, 0x605440]]);
export const SWARD = colours([[1, 0.6, 0x6d7548, 0x7c7a50], [50, 0.7, 0x737848, 0x84805a], [85, 0.8, 0x5c7438, 0x6a7d40], [115, 0.95, 0x5a7340, 0x667d46], [150, 0.9, 0x5b7240, 0x707d48], [195, 0.8, 0x7c8250, 0x958c5e, 0.42], [235, 0.7, 0x808150, 0x968c5a, 0.42], [262, 0.3, 0x70823e, 0x868a48], [275, 0, G0, G0], [320, 0.4, 0x66743c, 0x787a48]]);
// ---------------------------------------------------------------- the small things, 0..1 (1 = all of what stands there on 2 October, unless said)
export const AMT = {
  geranium: curve([[134, 0], [138, 1], [299, 1], [306, 0]]), winterbox: curve([[70, 1], [78, 0], [303, 0], [312, 1]]), springbox: curve([[66, 0], [76, 1], [130, 1], [138, 0]]),
  pumpkin: curve([[255, 0], [268, 1], [306, 1], [318, 0]]), conker: curve([[255, 0], [266, 1], [300, 1], [330, 0.25], [345, 0]]), acorn: curve([[262, 0], [274, 1], [320, 1], [350, 0]]),
  seedball: curve([[60, 0.6], [110, 0], [240, 0.5], [268, 1], [330, 1]]), limenut: curve([[60, 0], [235, 0], [262, 1], [310, 1], [345, 0.3]]),
  windfall: curve([[225, 0], [262, 1], [300, 1], [322, 0.3], [335, 0]]), apples: curve([[165, 0], [195, 0.3], [240, 0.8], [262, 1], [280, 1], [296, 0.25], [312, 0]]),
  mushroom: curve([[244, 0], [262, 1], [305, 1], [322, 0.4], [332, 0]]),
  mum: curve([[250, 0], [268, 0.75], [272, 1], [297, 1], [304, 2.6], [325, 2.4], [345, 0.8], [360, 0.3], [365, 0]]),                       // the graves: Toussaint fills the churchyard
  aster: curve([[245, 0], [262, 1], [310, 1], [322, 0]]),
  reedgreen: curve([[95, 0], [135, 0.5], [165, 1], [255, 0.4], [275, 0]]), pad: curve([[110, 0], [150, 0.8], [180, 1], [290, 1], [318, 0]]), lily: curve([[155, 0], [175, 6], [245, 5], [266, 1.4], [272, 1], [284, 1], [292, 0]]),
  frog: curve([[72, 0], [85, 1], [293, 1], [303, 0]]), wasp: curve([[182, 0], [215, 1], [290, 1], [304, 0]]), butterfly: curve([[86, 0], [115, 0.6], [185, 1], [288, 1], [302, 0]]),
  bat: curve([[78, 0], [95, 1], [300, 1], [318, 0]]), moth: curve([[90, 0], [140, 1], [296, 1], [315, 0.2], [335, 0]]),
  starling: curve([[52, 1], [72, 0], [252, 0], [270, 1]]), web: curve([[150, 0.15], [230, 0.4], [262, 1], [305, 1], [335, 0.1], [365, 0]]),
  smoke: curve([[1, 2.3], [55, 2.1], [95, 1.1], [130, 0.35], [165, 0.12], [240, 0.12], [262, 0.7], [275, 1], [310, 1.8], [345, 2.3]]),
  parasol: curve([[84, 0], [92, 1], [300, 1], [306, 0]]), song: curve([[1, 0.35], [45, 0.6], [80, 1.5], [150, 1.6], [185, 1], [215, 0.6], [275, 1], [320, 0.5]]),
  weedflower: curve([[78, 0], [100, 1], [160, 0.9], [275, 0], [300, 0]]), weed: curve([[1, 0.45], [70, 0.5], [110, 1], [290, 1], [335, 0.55]]),
  crop: curve([[1, 0.15], [60, 0.35], [90, 1], [290, 1], [320, 0.4], [345, 0.15]]),
  straw: curve([[100, 1], [118, 0], [285, 0], [322, 1]]),                                                                                 // the reeds: dead and pale from mid-November till the new shoots
  daffodil: curve([[70, 0], [80, 1], [102, 1], [112, 0]]), crocus: curve([[48, 0], [56, 1], [74, 1], [82, 0]]), dandelion: curve([[95, 0], [106, 1], [122, 1], [140, 0.25], [165, 0]]), daisy: curve([[80, 0], [110, 1], [180, 1], [250, 0.4], [272, 0]]),
};
// how the valley fogs (weather.mjs's October pattern x this) and how far it holds through the day
export const FOGK = curve([[1, 0.9], [45, 0.75], [75, 0.45], [110, 0.25], [160, 0.12], [225, 0.18], [255, 0.7], [275, 1], [330, 1.08], [350, 1]]), FOGHOLD = curve([[1, 0.2], [45, 0.05], [75, 0], [300, 0], [330, 0.16]]);
export const DEWK = curve([[1, 0.35], [60, 0.4], [100, 0.9], [190, 0.7], [255, 1], [310, 1], [345, 0.4]]);
// ---------------------------------------------------------------- the storks: up from Africa in the second half of February, gone by the end of August.
// In 2026 the last pair is still on the nests on 2 October and leaves within the week
export function storksHere(day) {                         // how many of the three birds are home
  const { y, sd } = dateOf(day); if (y === 2026) return day < 5 ? 3 : day < 8 ? 1 : 0;
  return sd < 47 ? 0 : sd < 54 ? 1 : sd < 61 ? 2 : sd < 230 ? 3 : sd < 238 ? 1 : 0;
}
// the cygnets hatched in May 2026 stay grey-brown over the winter, whiten by spring and are driven off; next year's brood hatches on 14 May
export function cygnets(day) {                             // { n, age (days), k: size against the October birds, white 0..1 }
  const { sd, y } = dateOf(day), hatch = 134;
  if (sd >= hatch) { const age = sd - hatch; return { n: 3, age, k: clamp(0.24 + 0.76 * (1 - Math.exp(-age / 48)) / (1 - Math.exp(-141 / 48)), 0.2, 1.04), white: 0 }; }
  const age = sd + 365 - hatch; return { n: sd < 78 ? 3 : 0, age, k: 1.04, white: clamp((sd - 5) / 80) * 0.7 };
}
// ---------------------------------------------------------------- air temperature, degrees C: Colmar's means by day, the usual daily swing (for the winter weather)
export function tempC(day, min = 720) {
  const { sd } = dateOf(day), mean = 11.3 - 9.6 * Math.cos((sd - 17) / 365 * 6.2832), swing = 4.4 - 2.2 * Math.cos((sd - 10) / 365 * 6.2832);
  return mean + swing * Math.cos((min - 15 * 60) / 1440 * 6.2832);
}
// ---------------------------------------------------------------- the day's season in one object (cached; do not write to it)
let _s = null;
export function seasonOf(day) {
  if (_s && _s.day === day) return _s;
  const D = dateOf(day), x = D.sd, o = { day, sd: x, date: D, leaf: {}, leafc: {}, bloom: {}, falling: {}, amt: {} };
  for (const s of SPECIES) { o.leaf[s] = LEAF[s](x); o.leafc[s] = LEAFC[s](x); o.falling[s] = FALLING[s](x); }
  for (const k in BLOOM) o.bloom[k] = BLOOM[k](x); for (const k in AMT) o.amt[k] = AMT[k](x);
  o.litter = LITTER(x); o.wood = WOODC(x); o.woodLeaf = WOODLEAF(x); o.vine = VINEC(x); o.vineLeaf = VINELEAF(x); o.sward = SWARD(x);
  o.fog = FOGK(x); o.fogHold = FOGHOLD(x); if (o.date && (o.date.m === 12 && o.date.d === 31 || o.date.m === 1 && o.date.d === 1)) { o.fog *= 0.2; o.fogHold = 0; }      // clear and cold over the New Year (the sky is wanted)
  o.dew = DEWK(x); o.winter = 1 - clamp((tempC(day) - 2) / 8); o.storks = storksHere(day); o.cygnets = cygnets(day); o.holiday = holiday(day);
  o.name = x >= 60 && x < 152 ? 'spring' : x < 244 && x >= 152 ? 'summer' : x >= 244 && x < 335 ? 'autumn' : 'winter';
  return _s = o;
}
