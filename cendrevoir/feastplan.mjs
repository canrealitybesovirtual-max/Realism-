// Cendrevoir: the feasts of the year, the plan (pure dates, places and rules: no three.js; feasttest.mjs checks it).
// Advent has its own module. What an Alsatian town keeps beside it, each up for its days and gone afterwards:
//   rois       Epiphany: galettes with their paper crowns in the bakers' windows (the first week of January)
//   carnaval   Carnival: streamers and confetti in the streets, doughnuts, masks in the windows, till Shrove Tuesday
//   schiewe    Schieweschlawe, the first Sunday of Lent: a bonfire on the castle's hill, and beech discs made to glow in
//              it and struck off a bench down the slope in the dark (Offwiller and other villages of the north still do)
//   paques     Easter: painted eggs on the trees and round the fountains (from Palm Sunday week to the Sunday after)
//   muguet     1 May: lily of the valley sold from small tables, sprigs on the doorsteps
//   fleurs     June to August: the town in flower for the judges of the "villes et villages fleuris"
//   juillet    14 July: tricolour bunting, paper lanterns on the bandstand, fireworks over the canal at 22:45
//   marie      15 August: blue and white at the church door, and the Wurzwisch, the herb bunches blessed that day
//   vin        the second weekend of October: the new wine under vine leaves on Le Petrin Square, with walnut bread
//   martin     11 November: paper lanterns, and faces cut in beets (Rueweliechter) on the doorsteps
//   nicolas    5 and 6 December: clogs on the steps, a carrot for the donkey in them; in the morning they are full
//   sylvestre  New Year's Eve: small fireworks from the gardens at midnight
import { dateOf, dayOf, easter } from './season.mjs';
const E = y => dayOf(y, ...easter(y));
const secondSat = y => { const d = dayOf(y, 10, 8); return d + ((6 - dateOf(d).wd + 7) % 7); };      // the second Saturday of October
export const FEAST = {                                  // first and last day of each, for the year y
  rois: y => [dayOf(y, 1, 2), dayOf(y, 1, 10)], carnaval: y => [E(y) - 53, E(y) - 47], schiewe: y => [E(y) - 43, E(y) - 36], paques: y => [E(y) - 9, E(y) + 7],
  muguet: y => [dayOf(y, 4, 30), dayOf(y, 5, 2)], fleurs: y => [dayOf(y, 5, 28), dayOf(y, 9, 4)], juillet: y => [dayOf(y, 7, 11), dayOf(y, 7, 16)], marie: y => [dayOf(y, 8, 14), dayOf(y, 8, 16)],
  vin: y => [secondSat(y) - 1, secondSat(y) + 1], martin: y => [dayOf(y, 11, 9), dayOf(y, 11, 12)], nicolas: y => [dayOf(y, 12, 5), dayOf(y, 12, 6)], sylvestre: y => [dayOf(y, 12, 31), dayOf(y, 12, 31)],
};
export const on = (id, day) => { const r = FEAST[id](dateOf(day).y); return day >= r[0] && day <= r[1]; };
export const feastsOn = day => Object.keys(FEAST).filter(k => on(k, day));
export const schieweDay = y => E(y) - 42;                  // the Sunday itself
export const vinDays = y => [secondSat(y), secondSat(y) + 1];
// what the almanac writes on the day (public holidays have their own line)
export function feastName(day) {
  const { y, m, d } = dateOf(day), e = E(y), v = secondSat(y);
  if (m === 1 && d === 6) return 'Épiphanie'; if (day === e - 47) return 'Mardi gras'; if (day === e - 42) return 'Schieweschlawe'; if (day === e - 7) return 'Rameaux'; if (m === 5 && d === 1) return 'Muguet'; if (m === 7 && d === 14) return 'Feu 22h45';
  if (day === v || day === v + 1) return 'Vin nouveau'; if (m === 11 && d === 11) return 'Saint-Martin'; if (m === 12 && d === 6) return 'Saint-Nicolas'; if (m === 12 && d === 31) return 'Saint-Sylvestre';
  return '';
}
const M2 = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const frDate = day => { const t = dateOf(day); return `${t.d === 1 ? '1er' : t.d} ${M2[t.m - 1]}`; };
// ---------------------------------------------------------------- the shows: when, and for how long (minutes of the clock; while one runs the clock keeps real time)
export const SHOW = { juillet: { at: 22 * 60 + 45, len: 12 }, sylvestre: { at: 0, len: 9 } };
export function showOn(day, min) {                       // { id, t: seconds into it } or null
  const { m, d } = dateOf(day);
  if (m === 7 && d === 14 && min >= SHOW.juillet.at && min < SHOW.juillet.at + SHOW.juillet.len) return { id: 'juillet', t: (min - SHOW.juillet.at) * 60 };
  if (m === 1 && d === 1 && min < SHOW.sylvestre.len) return { id: 'sylvestre', t: min * 60 };
  return null;
}
// the pontoon they are fired from: moored on the canal outside the west gate from the evening on (the hire cruiser has passed by then)
export const PONTOON = { x: -186, z: 0.6, y: -3.9, l: 12, w: 4.2 };
export const pontoonUp = (day, min) => { const { m, d } = dateOf(day); return (m === 7 && d === 14 && min >= 1140) || (m === 7 && d === 15 && min < 420); };
// Schieweschlawe: the pile of wood on a shoulder of the castle's hill, by the lane's first long bend, in sight of the town
export const PYRE = { x: -9.5, z: -398.5, r: 1.75, h: 3.5 };
export const pyre = (day, min) => { const y = dateOf(day).y, s = schieweDay(y); if (day < s - 1 || day > s + 6) return null; const lit = day === s && min >= 1140 ? Math.min(1, (min - 1140) / 25) * (min > 1350 ? Math.max(0.12, 1 - (min - 1350) / 80) : 1) : 0;
  return { stack: day < s || (day === s && min < 1290) ? 1 : 0, lit, discs: day === s && min >= 1170 && min < 1335, ash: day > s || (day === s && min >= 1200) }; };
// ---------------------------------------------------------------- the new wine on Le Petrin Square: three stalls in a row, barrels to stand at, the old press
export const VIN = {
  stalls: [{ x: 14.6, z: -63.4, w: 3.2 }, { x: 19.8, z: -63.8, w: 3.2 }, { x: 25.0, z: -63.4, w: 3.2 }],
  barrels: [[13.2, -58.9], [16.2, -57.0], [17.6, -60.0], [24.2, -59.7], [26.9, -57.6], [23.9, -55.4], [18.4, -54.2], [28.2, -60.6]], bales: [[12.0, -56.0, 0.5], [21.2, -53.4, 0.06], [29.9, -57.2, 1.35]], press: [31.2, -63.0],
};
export const MUGUET = [{ x: 7.6, z: -53.0 }, { x: -8.4, z: 19.2 }, { x: 44.6, z: -66.2 }].map(t => ({ ...t, w: 1.1 }));       // three little tables: by the press kiosk, at the head of the avenue, before the church
// the feasts' counters are shops of the street, like the market's (shops.mjs): bought from on the +z side
export const FSTALLS = [
  { id: 'fete-vin-1', feast: 'vin', ...VIN.stalls[0], face: 1, keeper: 'stall', title: 'Vin nouveau · Domaine Schoenleber', hours: [[10, 21]], list: [['Neuer Süsser (verre)', '3,00'], ['Vin nouveau (verre)', '3,20'], ['Jus de raisin (verre)', '2,50']] },
  { id: 'fete-vin-2', feast: 'vin', ...VIN.stalls[1], face: 1, keeper: 'stall', title: 'Pain et noix · Boulangerie Moreau', hours: [[10, 20]], list: [['Pain aux noix', '4,80'], ['Bretzel', '1,60'], ['Noix (1 kg)', '6,90']] },
  { id: 'fete-vin-3', feast: 'vin', ...VIN.stalls[2], face: 1, keeper: 'stall', title: 'Four à pain · Amicale des pompiers', hours: [[11, 21]], list: [["Tarte à l'oignon", '4,00'], ['Flambée', '8,50'], ['Munster', '3,80']] },
  ...MUGUET.map((t, i) => ({ id: 'fete-muguet-' + (i + 1), feast: 'muguet', ...t, face: 1, keeper: 'stall', title: 'Muguet du 1er mai', hours: [[8, 18]], list: [['Muguet (brin)', '2,50'], ['Muguet (bouquet)', '7,00'], ['Muguet (en pot)', '6,50']] })),
];
export const stallOpen = (f, day) => { const { y, m, d } = dateOf(day); return f.feast === 'vin' ? vinDays(y).includes(day) : f.feast === 'muguet' ? m === 5 && d === 1 : false; };
// ---------------------------------------------------------------- where a cord can cross a way: between two real walls, its ends clear of every window (looser than advent.mjs: a thin cord on a hook)
const hsh = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
export function cords(P, T, ways, step, y0) {
  const out = [], wall = (x, z, nx, nz, R) => { for (let s = 1.2; s < R; s += 0.05) for (const p of T.plots) if (!p.under && P.inObb(p, x + nx * s, z + nz * s)) return { s, p }; return null; };
  const wins = (T.windows ?? []).map(w => { const q = w.q; if (!q.length) return null; const xs = q.map(v => v[0]), ys = q.map(v => v[1]), zs = q.map(v => v[2]); return [Math.min(...xs) - 0.25, Math.min(...ys) - 0.2, Math.min(...zs) - 0.25, Math.max(...xs) + 0.25, Math.max(...ys) + 0.2, Math.max(...zs) + 0.25]; }).filter(Boolean);
  const clear = ([x, y, z]) => wins.every(w => x < w[0] || x > w[3] || y < w[1] || y > w[4] || z < w[2] || z > w[5]);
  for (const id of ways) { const w = P.WAYS.find(q => q.id === id); if (!w) continue; let along = 3 + step * 0.4;
    for (let s = 0; s + 1 < w.pts.length; s++) { const [ax, az] = w.pts[s], [bx, bz] = w.pts[s + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      for (; along < L - 2; along += 0.5) { const x = ax + ux * along, z = az + uz * along, A = wall(x, z, -uz, ux, 11), B = wall(x, z, uz, -ux, 11); if (!A || !B || A.p.church || B.p.church) continue;
        let got = null; for (const dy of [0, 0.35, -0.35, 0.7, -0.6, 1.0]) { const y = y0 + dy + 0.12 * hsh(along, dy); if (A.p.eaves < y + 0.5 || B.p.eaves < y + 0.5) continue; const a = [x - uz * (A.s - 0.06), y, z + ux * (A.s - 0.06)], b = [x + uz * (B.s - 0.06), y + 0.1, z - ux * (B.s - 0.06)]; if (clear(a) && clear(b)) { got = { a, b }; break; } }
        if (!got || (P.TREES ?? []).some(t => Math.abs((t.p[0] - x) * ux + (t.p[1] - z) * uz) < 2.2 && Math.abs(-(t.p[0] - x) * uz + (t.p[1] - z) * ux) < Math.max(A.s, B.s))) continue;
        const D = Math.hypot(got.a[0] - got.b[0], got.a[2] - got.b[2]); out.push({ ...got, way: id, sag: 0.045 * D + 0.1 }); along += step; } along = Math.max(2, along - L); } }
  return out;
}
// from lamp to lamp: along the quays, and across the avenue between its pairs
export function lampCords(P) {
  const out = [], q = P.LAMPS.filter(l => l.kind === 'quay'), av = P.LAMPS.filter(l => l.kind === 'arched'), H = 3.28;
  for (const s of [-1, 1]) { const L = q.filter(l => l.p[1] * s > 0).sort((a, b) => a.p[0] - b.p[0]); for (let i = 0; i + 1 < L.length; i++) { const [a, b] = [L[i].p, L[i + 1].p]; if (b[0] - a[0] < 9 && !P.BRIDGES.some(k => a[0] < k.x + k.w / 2 && b[0] > k.x - k.w / 2)) out.push({ a: [a[0], H, a[1]], b: [b[0], H, b[1]], sag: 0.34, way: 'quai' }); } }
  for (const l of av) if (l.p[0] < 0) { const r = av.find(k => k.p[0] > 0 && Math.abs(k.p[1] - l.p[1]) < 0.1); if (r) out.push({ a: [l.p[0], H + 0.2, l.p[1]], b: [r.p[0], H + 0.2, r.p[1]], sag: 0.36, way: 'avenue-lampes' }); }
  return out;
}
// the bandstand's cords: from its eaves out to the lamps round it
export function kioskCords(P) {
  const f = P.FEATURES.find(k => k.kind === 'bandstand'), y = P.terrainY(f.x, f.z) + f.h + 2.62, R = f.a + 0.3;
  return P.LAMPS.filter(l => Math.hypot(l.p[0] - f.x, l.p[1] - f.z) < 21 && Math.hypot(l.p[0] - f.x, l.p[1] - f.z) > 6 && l.p[1] > -90).map(l => { const d = Math.hypot(l.p[0] - f.x, l.p[1] - f.z); return { a: [f.x + (l.p[0] - f.x) / d * R, y, f.z + (l.p[1] - f.z) / d * R], b: [l.p[0], P.terrainY(...l.p) + 3.35, l.p[1]], sag: Math.min(0.75, 0.05 * d), way: 'kiosque' }; });
}
