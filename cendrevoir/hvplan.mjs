// Cendrevoir: what lies along the ways up to Haut-Val (pure data, for outlay.mjs's colliders and hvways.mjs's drawing): the
// winegrowers' oratory on the wine road, the Empress's bench on the Montee, and the season's work left at the vine rows' ends.
import { UPLANES, HOUSES } from './upplan.mjs';

const hs = (a, b = 0) => { const h = Math.sin(a * 77.7 + b * 191.3) * 43758.5453; return h - Math.floor(h); };
export const ORATORY = { x: -86, zf: -287.7, w: 2.7, d: 3.3, y: 0.46, floor: 0.17 };   // on the south side of the wine road, its door to the road
// a banc-reposoir: the Bas-Rhin put them up along the roads in 1811 (for the King of Rome) and 1854 (for the Empress): a slab to
// sit on, and a lintel at head height where a woman could rest the basket she carried without help; this one looks out over the valley
export const EMPRESS = { p: [-438.6, -358.2], face: [0.1, 0.995] };
// seasons: 0 winter pruning, 1 spring tying, 2 summer, 3 harvest; [first, last] day of the year of each
export const WHEN = [[335, 59], [62, 122], [146, 250], [254, 297]];
export const working = (k, x) => (WHEN[k][0] < WHEN[k][1] ? x >= WHEN[k][0] && x <= WHEN[k][1] : x >= WHEN[k][0] || x <= WHEN[k][1]);
const WHAT = [['canes', 'burner', 'canes2'], ['osier', 'posts', 'reel'], ['sprayer', 'hoes', 'shoots'], ['crates', 'tub', 'hod', 'cart']], SIZE = { canes: [0.55, 0.32, 0.5], burner: [0.8, 0.36, 0.72], canes2: [0.55, 0.42, 0.62], osier: [0.24, 0.24, 0.7], posts: [0.95, 0.26, 0.36], reel: [0.34, 0.34, 0.5], sprayer: [0.4, 0.22, 0.5], hoes: [0.3, 0.2, 0.6], shoots: [0.75, 0.34, 0.55], crates: [0.5, 0.34, 0.6], tub: [0.46, 0.34, 0.6], hod: [0.4, 0.24, 0.86], cart: [0.75, 0.42, 0.7] };
export const WORK = (() => { const o = [], by = id => UPLANES.find(l => l.id === id), put = (L, i, sd, n) => { const a = L.pts[i], b = L.pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], e = L.hw + 0.62, x = a[0] - t[1] * sd * e, z = a[1] + t[0] * sd * e, yaw = Math.atan2(-t[1], t[0]) + (hs(i, n) - 0.5) * 0.3; WHAT.forEach((w, k) => { if (hs(i * 3 + n, k + 1) < 0.82) o.push({ x, z, yaw, k, what: w[(n + k) % w.length], v: hs(i, k + 9), h: SIZE[w[(n + k) % w.length]] }); }); };
  let n = 0; for (const [i, s] of [[14, 1], [21, -1], [27, 1], [33, -1], [39, 1], [44, -1], [52, 1], [59, -1]]) put(by('montee'), i, s, n++); for (const [i, s] of [[27, -1], [38, 1], [47, -1], [61, 1], [75, -1], [92, 1]]) put(by('chateau'), i, s, n++);
  const H = HOUSES[0]; [['tub', 3.55], ['crates', 2.45], ['tub', 1.4]].forEach(([w, u], i) => o.push({ x: H.x - u, z: H.zf + 0.62, yaw: 0.06 * (i - 1), k: 3, what: w, v: 0.3 * i + 0.1, h: SIZE[w], street: true })); o.push({ x: H.x - 3.4, z: H.zf + 0.55, yaw: 0, k: 0, what: 'canes2', v: 0.7, h: SIZE.canes2, street: true }); return o; })();
