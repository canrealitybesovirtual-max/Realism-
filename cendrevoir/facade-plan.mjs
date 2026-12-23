// Cendrevoir: the life on the facades, where everything goes (pure data and rules: build.mjs takes the colliders, facades.mjs
// draws it, test.mjs checks it). Every household decides once, from its own seed, and keeps to it:
// - washing: folding racks on the iron balconies, a towel or a rug over the rail, a dryer hooked on a French window's guard,
//   a short line across a window reveal on the lanes; put out mid-morning, in before dusk or when it rains;
// - pots on the upper window sills (geraniums, herbs, October heather and cyclamen, succulents), planters on guards and
//   balcony rails, shrubs, a bistro chair and a watering can on the balcony floor; a few households let theirs die;
// - bicycles and scooters leaning on walls near a door, on the quay parapet, one chained to the lock railing;
// - on the doorsteps: mats, cast-iron boot scrapers, wellingtons, a folded pushchair, the morning's bread bag or milk.
// Local frame of a facade: s along the wall (r), y up, d out of it (n), from the frame's origin o.
import { terraceThings } from './terraces.mjs';
import { onPave } from './street-plan.mjs';

export const hash = str => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return ((x >>> 0) % 100000) / 100000; };
const wiltHash = str => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } return ((x >>> 0) % 100000) / 100000; };   // kit.mjs shutHash: the houses whose window boxes have gone over
const H = (...k) => hash(k.join('|')), pick = (a, ...k) => a[Math.floor(H(...k) * a.length)];
export const at = (F, s, d) => [F.o[0] + F.r[0] * s + F.n[0] * d, F.o[1] + F.r[1] * s + F.n[1] * d];
const CIVIC = new Set(['villa-jaune', 'ilot-o-s.0', 'ilot-e-n.1', 'marche-e.9', 'quai-n3.0', 'maison-tourelle']);          // museum, school, gendarmerie, mairie: nobody's washing

// what hangs: atlas cell (facades.mjs), width, height, 'd' = drapes over a bar (no silhouette), tints it takes
export const CLOTH = { shirt: [0.52, 0.74], check: [0.52, 0.74], tee: [0.5, 0.64], breton: [0.5, 0.64], jeans: [0.42, 0.98], trousers: [0.4, 0.96], dress: [0.52, 0.98], skirt: [0.48, 0.6],
  towel: [0.52, 0.95, 'd'], stripe: [0.52, 0.95, 'd'], kelsch: [0.48, 0.66, 'd'], pillow: [0.6, 0.62, 'd'], sheet: [1.05, 1.5, 'd'], duvet: [1.1, 1.5, 'd'], socks: [0.24, 0.3], baby: [0.3, 0.38] };
const TINT = { shirt: ['#ffffff', '#e6ecf4', '#f0dfd6', '#d5dfe8'], check: ['#ffffff', '#f2d8cc', '#dfe9d8'], tee: ['#e9e6de', '#8fa0a8', '#a9665a', '#5f6f5a', '#c9b27a', '#3f4854', '#b9a7b0'], breton: ['#ffffff'], jeans: ['#ffffff', '#cfd6e4', '#9aa0ac'], trousers: ['#b9a888', '#6e7466', '#59544e', '#8a7a68'],
  dress: ['#ffffff', '#e8d6c4', '#cfe0dc'], skirt: ['#8a5a50', '#5a6a7a', '#a89a6a', '#4c5a4a'], towel: ['#dcd2be', '#9fb0a4', '#b98f84', '#8c9cb0', '#e8e4da', '#c7a86c'], stripe: ['#ffffff', '#e4eadf'], kelsch: ['#ffffff'], pillow: ['#f1eee6', '#dfe6ec', '#ecdcd2'], sheet: ['#f1eee6', '#e2e8ec', '#efe2cf'], duvet: ['#ffffff', '#eef0e4'], socks: ['#ffffff', '#c9c4ba'], baby: ['#ffffff', '#f3dcd8', '#d8e6ee', '#efe6c4'] };
const WASH = { couple: ['shirt', 'tee', 'jeans', 'dress', 'towel', 'socks', 'check', 'pillow', 'kelsch'], family: ['tee', 'baby', 'baby', 'jeans', 'socks', 'breton', 'towel', 'kelsch', 'tee'], linen: ['sheet', 'pillow', 'pillow', 'towel', 'stripe', 'duvet', 'kelsch'], alone: ['shirt', 'trousers', 'socks', 'tee', 'towel', 'shirt'] };
const item = (k, ...sd) => ({ k, w: CLOTH[k][0] * (0.92 + 0.16 * H('w', ...sd)), h: CLOTH[k][1] * (0.92 + 0.14 * H('h', ...sd)), c: pick(TINT[k], 'c', ...sd), drape: !!CLOTH[k][2] });

// plants: [height over the pot, half width, flowers]
export const PLANT = { gera: [0.26, 0.15, 1], basil: [0.2, 0.11], chives: [0.24, 0.09], thyme: [0.13, 0.12], parsley: [0.17, 0.12], heather: [0.2, 0.12], cycl: [0.2, 0.11, 1], succ: [0.09, 0.08], ivy: [0.1, 0.13], dead: [0.2, 0.12], bay: [0.62, 0.24], olive: [0.7, 0.3] };
const FLOWER = ['#c9372e', '#c9372e', '#d9808f', '#efe6dc', '#b2414f'], HEATH = ['#b58aa8', '#e6ddd6', '#a86a88'], CYC = ['#c25a78', '#efe4e0', '#a8324e'];
const POT = ['#b4643e', '#a85a36', '#c27a52', '#9a5638'], GLAZE = ['#5b7a8a', '#6d7f5a', '#c9bfa8', '#7a3f38', '#3f4a55'];

// the pots and pumpkins clutter.mjs sets beside the front doors (same seeds, same places): bicycles keep clear of them
// The street's height under a round foot (null: half on the raised pavement, half off it).
export function footing(P, T, x, z, r) { const up = onPave(T, x, z); for (let i = 0; i < 8; i++) if (onPave(T, x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r) !== up) return null; return Math.max(0, P.terrainY(x, z)) + (up ? 0.12 : 0); }
// A pot or pumpkin (size, radius per size) beside a door: where the pavement ends under it, it is stood nearer the door, smaller if it must be; null: no room.
export function standBy(P, T, d, s, dd, size, rk = 0.2, foot = 0.13) {
  const sg = s < (d.s0 + d.s1) / 2 ? -1 : 1, edge = sg < 0 ? d.s0 : d.s1;
  for (let k = 0; k < 12; k++) { const q = s - sg * k * 0.03, z = k ? Math.min(size, (Math.abs(q - edge) - 0.03) / rk) : size; if (z < size * 0.7) return null; const p = at(d, q, dd), y = footing(P, T, p[0], p[1], foot * z); if (y !== null) return { x: p[0], z: p[1], y, size: z }; }
  return null;
}
export function doorPots(P, T) {
  const hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); }, out = [];
  for (const d of T.houseDoors) { const h = hs(d.o[0], d.o[1]), side = hs(d.o[1], d.s0) < 0.5 ? -1 : 1, sA = d.s0 - 0.5, sB = d.s1 + 0.5, dd = d.d + 0.3, put = (s, e, size) => { const q = standBy(P, T, d, s, e, size); if (q) out.push({ p: [q.x, q.z], r: 0.2 * q.size, id: d.id }); };
    if (h >= 0.48) { if (h < 0.66) { const z = 1 + hs(d.o[0], 3) * 0.45; put(sA, dd, z); put(sB, dd, z); } else if (h < 0.82) put(side < 0 ? sA - 0.05 : sB + 0.05, dd + 0.05, 1.4 + hs(d.o[1], 4) * 0.4);
      else { const s = side < 0 ? sA : sB; put(s, dd, 1.25); put(s + side * 0.42, dd + 0.12, 0.9); put(s + side * 0.2, dd + 0.42, 0.75); } }
    if (hs(d.o[0] * 0.71, d.o[1] * 1.3) <= 0.2) { const sd = hs(d.o[1], d.o[0]) < 0.5 ? -1 : 1, s0 = sd < 0 ? d.s0 - 0.35 : d.s1 + 0.35, n = 1 + Math.floor(hs(d.s0, d.o[1]) * 3); for (let k = 0; k < n; k++) put(s0 + sd * k * 0.36, d.d + 0.22 + (k === 2 ? 0.25 : 0), 1.1); } }
  return out;
}

// everything that leans: length along the wall, height, how far it stands out; bar = where its handlebar is along it
export const RIDE = { dutch: [1.86, 1.12, 0.6, 0.42], racer: [1.68, 0.95, 0.5, 0.45], mixte: [1.76, 1.05, 0.56, 0.42], porteur: [1.8, 1.08, 0.6, 0.42], mtb: [1.74, 1.02, 0.62, 0.42], vintage: [1.78, 1.05, 0.56, 0.42], child: [1.18, 0.78, 0.48, 0.27], junior: [1.42, 0.9, 0.54, 0.34], folder: [1.46, 1.05, 0.52, 0.42], scooter: [0.72, 0.78, 0.36, 0.26], trott: [0.98, 1.0, 0.42, 0.36] };
// one of each, no two the same machine: type, paint, what is on it
const BIKES = [
  { t: 'dutch', c: '#22262a', skirt: 1, case: 1, rack: 1, front: 'wicker', stand: 0 }, { t: 'racer', c: '#8c2f2a', c2: '#e6ddc8', tape: '#d8cfba' }, { t: 'mixte', c: '#6f8f96', case: 0, rack: 1, fend: 1, front: 'wire' },
  { t: 'child', c: '#c9a23a', c2: '#3f6a86', stab: 1, fend: 1 }, { t: 'porteur', c: '#3f5a48', rack: 1, fend: 1, crate: 1, case: 1 }, { t: 'vintage', c: '#7f8a7c', rack: 1, fend: 1, rust: 1, flat: 1, front: null },
  { t: 'mtb', c: '#3a4660', c2: '#8a8f94', mud: 1 }, { t: 'junior', c: '#a4453a', fend: 1 }, { t: 'vintage', c: '#d2c8b0', rack: 1, fend: 1, bags: 1 }, { t: 'folder', c: '#6a7a4a', rack: 1, fend: 1 },
  { t: 'dutch', c: '#4a6a78', skirt: 1, case: 1, rack: 1, seat: 1, fend: 1 }, { t: 'racer', c: '#2f4a72', c2: '#c9ccd0', tape: '#1d1d1f', bottle: 1 }, { t: 'mixte', c: '#a8544c', rack: 1, fend: 1, front: 'wicker', cover: 1 }, { t: 'vintage', c: '#2e3a34', rack: 1, fend: 1, front: 'crate' },
  { t: 'child', c: '#7a4a6e', c2: '#d8cfc0', fend: 1 }, { t: 'mtb', c: '#7a7f56', c2: '#2a2a2a', fend: 0 },
];

export function layoutFacades(P, T) {
  const L = { racks: [], lines: [], sills: [], boxes: [], balcony: [], bikes: [], prams: [], mats: [], scrapers: [], boots: [], morning: [], colliders: [] };
  const onWay = (x, z, k) => P.WAYS.some(w => k.includes(w.kind) && P.inWay(w, x, z));
  // ------------------------------------------------ window sills, French-window guards
  const lineOf = new Map();
  for (const S of T.sills) {
    if (S.f < 1 || S.loft || CIVIC.has(S.id)) continue;
    const w = S.s1 - S.s0, mid = (S.s0 + S.s1) / 2, key = S.id + ':' + S.o.map(v => v.toFixed(1)) + ':' + S.f + ':' + mid.toFixed(1), wilted = wiltHash(S.id + 'wilt') < 0.14;
    if (S.french) {
      if (!S.guard) continue;
      const flat = S.id + S.f + (mid < 0 ? 'l' : 'r'), F = { o: S.o, r: S.r, n: S.n };
      if (H(flat, 'gb') < 0.3) { if (H(key, 'gb') < 0.78) L.boxes.push({ F, s: mid, w: w - 0.14 - 0.1 * H(key, 'l'), y: S.y0 + 0.93, d: S.d + 0.1, k: wilted ? 'dead' : pick(['gera', 'gera', 'heather', 'ivy', 'cycl'], flat, 'k'), c: pick(FLOWER, flat, 'fc'), box: pick(['#5b4a36', '#7a7f7c', '#4e5a3c', '#a65a3a', '#3c3f42'], flat, 'bx'), key }); continue; }
      if (H(flat, 'gr') < 0.32 && !lineOf.has(flat)) { lineOf.set(flat, 1); L.racks.push(wash({ kind: 'guard', F, s: mid, w: w - 0.08, y: S.y0 + 0.95, d: S.d + 0.09, key })); }
      continue;
    }
    if (S.box || S.shut === 2) continue;                                                      // it has its geraniums already, or a shutter swings across here at dusk
    const green = H(S.id, 'green'), p = (green < 0.38 ? 0.015 : green < 0.76 ? 0.18 : 0.4) * (S.attic ? 0.35 : S.full ? 1 : 0.7);
    const F = { o: S.o, r: S.r, n: S.n };
    if (H(key, 'pot') < p) {
      const room = S.rd + S.out, rMax = Math.min(0.082, room / 2 - 0.012), dc = S.d - S.rd + room / 2, back = S.d - S.rd + 0.012, set = pick(['row', 'row', 'herbs', 'herbs', 'autumn', 'autumn', 'succ', 'single'], S.id, 'set'), pots = [];
      const spans = S.style === 'cottage' ? [[S.s0 + 0.04, mid - 0.09], [mid + 0.09, S.s1 - 0.04]] : [[S.s0 + 0.04, S.s1 - 0.04]];   // a cottage window has a stone mullion in its middle
      const n0 = set === 'single' ? 1 : set === 'succ' ? 3 + Math.floor(H(key, 'n') * 3) : 2 + Math.floor(H(key, 'n') * 2.6), fc = pick(FLOWER, S.id, 'fc');
      spans.forEach(([a, b], q) => { let s = a + (set === 'single' ? H(key, 's' + q) * (b - a - 0.2) : 0.02 + H(key, 's' + q) * 0.12);
        if (spans.length > 1 && H(key, 'half' + q) < 0.3) return;
        for (let i = 0; i < n0; i++) { const u = m => H(key, q, i, m), r = Math.max(0.045, rMax * (set === 'succ' ? 0.62 : 0.78 + 0.22 * u('r'))); if (s + 2 * r > b) break;
          const k = wilted ? (u('w') < 0.7 ? 'dead' : 'empty') : set === 'row' || set === 'single' ? (u('k') < 0.9 ? 'gera' : 'ivy') : set === 'herbs' ? pick(['basil', 'chives', 'thyme', 'parsley', 'basil', 'empty'], key, q, i) : set === 'succ' ? 'succ' : pick(['heather', 'cycl', 'heather', 'ivy'], key, q, i);
          pots.push({ s: s + r, d: dc + (u('d') - 0.5) * Math.max(0, room - 2 * r - 0.03) * 0.8, r, h: r * (1.55 + 0.5 * u('h')), k, sc: r / 0.082 * (0.85 + 0.35 * u('z')), yaw: u('y') * 6.28, tin: set === 'herbs' && u('t') < 0.25, saucer: u('sa') < 0.4,
            c: u('g') < (set === 'succ' || set === 'herbs' ? 0.45 : 0.15) ? pick(GLAZE, key, q, i, 'g') : pick(POT, key, q, i, 'p'), fc: k === 'gera' ? (set === 'row' ? fc : pick(FLOWER, key, i)) : k === 'heather' ? pick(HEATH, key, i) : k === 'cycl' ? pick(CYC, key, i) : null });
          s += 2 * r + 0.035 + u('gap') ** 2 * (set === 'row' ? 0.1 : 0.22); } });
      if (pots.length) L.sills.push({ F, S, y: S.y0, back, pots, key });
      continue;
    }
    // a line across the reveal: mostly on lanes and courts, seldom on the quays and squares, one or two a house
    const [x, z] = at(F, mid, 3), main = Math.abs(z) < 24 || P.SPACES.some(q => q.kind === 'square' && P.inRect(q.rect, x, z));
    if (S.attic || S.style === 'cottage' || w < 0.9 || (lineOf.get(S.id) ?? 0) > 1 || H(S.id, 'line') > 0.6 || H(key, 'line') > (main ? 0.05 : 0.2)) continue;
    lineOf.set(S.id, (lineOf.get(S.id) ?? 0) + 1); L.racks.push(wash({ kind: 'line', F, s: mid, w: w - 0.01, y: S.y1 - 0.16 - 0.1 * H(key, 'y'), d: S.d - 0.03, hmax: S.y1 - S.y0 - 0.35, key }));
  }
  // what a household has on its line: its own mix, its own hours, how much rain it takes before somebody runs out for it
  function wash(R) {
    const kinds = WASH[pick(Object.keys(WASH), R.key, 'who')], g = m => H(R.key, m), len = R.w;
    R.out = 500 + g('out') * 145; R.in = 1010 + g('in') * 105; R.wet = 0.12 + g('wet') * 0.6; R.items = [];
    if (R.kind === 'line') { let s = -len / 2 + 0.05 + g('s') * 0.1; for (let i = 0; s < len / 2 - 0.26 && i < 7; i++) { const it = item(pick(['socks', 'kelsch', 'baby', 'socks', 'pillow', 'tee', 'baby'], R.key, i), R.key, i); if (it.h > R.hmax) it.h = R.hmax; if (s + it.w > len / 2 - 0.04) { s += 0.1; continue; } it.drape = false; R.items.push({ ...it, s: s + it.w / 2, b: 0 }); s += it.w + 0.03 + H(R.key, i, 'g') * 0.09; } }
    else { const bars = R.kind === 'guard' ? 4 : 6; R.bars = bars;                              // bars run along the wall, nearest the wall first
      for (let b = 0; b < bars; b++) { if (H(R.key, 'bar', b) < 0.2) continue; let s = -len / 2 + 0.04 + H(R.key, b, 's') * 0.18;
        for (let i = 0; i < 4 && s < len / 2 - 0.22; i++) { const k = pick(kinds, R.key, b, i), it = item(k, R.key, b, i); it.drape = true; if (it.h > (R.kind === 'guard' ? 1.35 : 1.5)) it.h = 1.35;
          if (s + it.w > len / 2 - 0.02) { s += 0.12; continue; } R.items.push({ ...it, s: s + it.w / 2, b }); s += it.w + 0.03 + H(R.key, b, i, 'g') * 0.14; } } }
    return R;
  }
  // ------------------------------------------------ the iron balconies: two flats share each, split at the middle
  for (const B of T.balc) {
    if (CIVIC.has(B.id)) continue; const F = { o: B.o, r: B.r, n: B.n }, wins = T.sills.filter(S => S.id === B.id && S.f === B.f && S.french && S.o[0] === B.o[0] && S.o[1] === B.o[1]).map(S => [S.s0, S.s1]).sort((a, b) => a[0] - b[0]);
    for (const [q, a, b] of [['l', B.s0 + 0.08, -0.12], ['r', 0.12, B.s1 - 0.08]]) {
      const key = B.id + B.f + q + B.n, g = m => H(key, m), busy = [], free = (s, w, d0 = 0) => s - w / 2 > a && s + w / 2 < b && busy.every(([x, u, e]) => (d0 > 0.6) !== (e > 0.6) || Math.abs(x - s) > (w + u) / 2 + 0.06);
      const find = (w, m, d0 = 0, wall = false) => { for (let i = 0; i < 14; i++) { const s = a + w / 2 + H(key, m, i) * Math.max(0, b - a - w); if (free(s, w, d0) && !(wall && wins.some(([x0, x1]) => s + w / 2 > x0 - 0.05 && s - w / 2 < x1 + 0.05))) { busy.push([s, w, d0]); return s; } } return null; };   // wall: against the masonry between two French windows
      for (const [x0, x1] of B.open ?? []) busy.push([(x0 + x1) / 2, x1 - x0 + 0.2, 0]);          // room to step out of a door that opens
      const put = (kind, s, o = {}) => { if (s != null) L.balcony.push({ F, y: B.y, s, kind, key: key + kind + L.balcony.length, ...o }); return s != null; };
      if (!B.open && g('wash') < 0.5) { const w = 1.05 + 0.35 * g('rw'), s = find(w, 'rack'); if (s != null) { const R = wash({ kind: 'rack', F, s, w, y: B.y, d: 0.37, key }); L.racks.push(R); const f = find(0.56, 'fold', 0, true); if (f != null) R.fold = f; } }
      else if (g('wash') < 0.74) { const k = pick(['towel', 'stripe', 'duvet', 'towel', 'sheet'], key, 'dr'), it = item(k, key, 'dr'), s = find(it.w + 0.1, 'drape', 0.7); if (s != null) L.racks.push(wash1({ kind: 'rail', F, s, w: it.w, y: B.y + 1.025, d: 0.725, key }, it)); }
      const wilted = wiltHash(B.id + 'wilt') < 0.14 || g('wilt') < 0.08;
      if (g('box') < 0.5) { const n = 1 + Math.floor(g('bn') * 3), out = g('bo') < 0.6, k = wilted ? 'dead' : pick(['gera', 'gera', 'gera', 'heather', 'ivy', 'cycl'], key, 'bk'), c = pick(FLOWER, key, 'bc'), box = pick(['#5b4a36', '#7a7f7c', '#4e5a3c', '#a65a3a', '#3c3f42'], key, 'bx');
        for (let i = 0; i < n; i++) { const w = 0.62 + 0.2 * g('bw'), s = find(w, 'box' + i, 0.8); if (s != null) L.boxes.push({ F, s, w, y: B.y + 0.98, d: out ? 0.76 : 0.52, k, c, box, key: key + i }); } }
      if (g('cane') < 0.13) { const w = 1.5 + g('cw') * 0.9, s = find(w, 'cane', 0.9); put('cane', s, { w }); }
      if (g('sit') < (B.open && !B.small ? 1 : 0.34)) { const s = find(0.95, 'sit'); put('bistro', s, { c: pick(['#3f5a48', '#8a3a34', '#5a6a78', '#cfc6b0', '#2e2e30'], key, 'sc'), flip: g('fl') < 0.5 }); }
      if (g('shrub') < (B.open ? 1 : 0.5)) { const n = 1 + Math.floor(g('sn') * 2.4); let got = 0; for (let i = 0; i < n; i++) got += put('pot', find(0.34, 'shrub' + i, 0, i === 0), { k: wilted && H(key, i, 'w') < 0.6 ? 'dead' : pick(['bay', 'olive', 'gera', 'thyme', 'heather', 'bay'], key, i, 'k'), r: 0.13 + 0.05 * H(key, i, 'r'), d: 0.2 + 0.08 * H(key, i, 'd'), c: H(key, i, 'gl') < 0.35 ? pick(GLAZE, key, i) : pick(POT, key, i), fc: pick(FLOWER, key, i, 'f'), yaw: H(key, i, 'y') * 6.28 });
        if (got && g('can') < 0.5) put('can', find(0.36, 'can'), { c: pick(['#7d8a86', '#46694e', '#8a8f92', '#a8583e'], key, 'cc'), yaw: g('cy') * 6.28 }); }
    }
  }
  // the roof terraces: pots along the parapets, bistro sets, the week's washing on a rack (terraces.mjs says where, in the house's frame: d inward)
  for (const p of T.terraces ?? []) if (!p.sky) terraceThings(p).forEach(([kind, s, d, o = {}], i) => { const key = p.id + 'terr' + i, F0 = { o: p.F.o, r: p.F.r, n: p.F.n }, q = d + 0.35, F = kind === 'pot' ? F0 : { o: [F0.o[0] - F0.n[0] * q, F0.o[1] - F0.n[1] * q], r: F0.r, n: F0.n }, box = (w, h, dp, y0 = 0) => { const [x, z] = at(F0, s, -d); L.colliders.push({ t: 'box', c: [x, p.y + y0 + h, z], h: [w, h, dp], yaw: Math.atan2(-F0.r[1], F0.r[0]), tag: 'terrace things', thin: true }); };
    if (kind === 'pot') { L.balcony.push({ F, y: p.y, s, kind, key, d: -d, yaw: H(key, 'y') * 6.28, c: H(key, 'gl') < 0.35 ? pick(GLAZE, key) : pick(POT, key), fc: pick(FLOWER, key, 'f'), ...o }); box(o.r * 0.9, 0.4, o.r * 0.9); }
    else if (kind === 'rack') { L.racks.push(wash({ kind: 'rack', F, s, w: o.w, y: p.y, d: 0.37, key, terr: true })); box(o.w / 2, 0.45, 0.25); }
    else { L.balcony.push({ F, y: p.y, s, kind, key, terr: true, c: pick(['#3f5a48', '#8a3a34', '#5a6a78', '#cfc6b0', '#2e2e30'], p.id, 'sc'), yaw: H(key, 'y') * 6.28, ...o }); if (kind === 'bistro') box(0.42, 0.36, 0.2); } });
  // what stands on a balcony you can walk onto is solid
  for (const b of L.balcony) { const B = T.balc.find(q => q.open && q.o[0] === b.F.o[0] && q.o[1] === b.F.o[1] && q.y === b.y); if (!B || !['pot', 'bistro'].includes(b.kind)) continue; const pot = b.kind === 'pot', [x, z] = at(b.F, b.s, pot ? b.d : 0.35), h = pot ? 0.45 : 0.36; L.colliders.push({ t: 'box', c: [x, b.y + h, z], h: pot ? [b.r, h, b.r] : [0.42, h, 0.2], yaw: Math.atan2(-b.F.r[1], b.F.r[0]), tag: 'balcony things', thin: true }); }
  function wash1(R, it) { R.out = 500 + H(R.key, 'out') * 145; R.in = 1010 + H(R.key, 'in') * 105; R.wet = 0.12 + H(R.key, 'wet') * 0.6; R.items = [{ ...it, drape: true, s: 0, b: 0 }]; return R; }

  // ------------------------------------------------ doorsteps
  const mid = d => (d.s0 + d.s1) / 2, pots = doorPots(P, T), clearOf = (F, s, d, m) => { const [x, z] = at(F, s, d); return pots.every(q => Math.hypot(q.p[0] - x, q.p[1] - z) > q.r + m); }, blockOf = Object.fromEntries(T.plots.map(p => [p.id, p.style === 'block']));
  // the design wanted, or the next one no door within m metres already has; if they all are taken, the one farthest off
  const apart = (list, d, k0, n, m) => { let best = k0, far = -1; for (let j = 0; j < n; j++) { const k = (k0 + j) % n; let r = 1e9; for (const o of list) if (o.k === k) r = Math.min(r, Math.hypot(o.F.o[0] + o.F.r[0] * o.s - d.o[0] - d.r[0] * mid(d), o.F.o[1] + o.F.r[1] * o.s - d.o[1] - d.r[1] * mid(d))); if (r > m) return k; if (r > far) { far = r; best = k; } } return best; };
  T.houseDoors.forEach((d, i) => {
    const g = m => H(d.id, i, m), civic = CIVIC.has(d.id), w = d.s1 - d.s0, y = d.y;                       // d.y: the pavement in front of the door
    if (civic || g('mat') < 0.66) L.mats.push({ i, id: d.id, F: d, s: mid(d) + (g('ms') - 0.5) * 0.12, w: civic || blockOf[d.id] ? Math.min(0.95, w - 0.2) : 0.56 + 0.1 * g('mw'), dp: 0.36 + 0.05 * g('md'), k: civic ? 5 : apart(L.mats, d, Math.floor(g('mk') * 7.99), 8, 22), yaw: (g('my') - 0.5) * 0.16, c: pick(['#ffffff', '#e2dace', '#cfc6ba', '#f0ead8'], d.id, 'mc') });
    const sd = g('side') < 0.5 ? -1 : 1, sg = [sd, -sd].find(q => clearOf(d, (q < 0 ? d.s0 : d.s1) + q * 0.33, 0.14, 0.24)) ?? 0, edge = sg < 0 ? d.s0 : d.s1;   // the side with no flower pot; none: nothing stands there
    if (sg && !civic && !blockOf[d.id] && g('scr') < 0.36) L.scrapers.push({ id: d.id, F: d, s: edge + sg * 0.33, d: 0.13, y, k: apart(L.scrapers, d, Math.floor(g('sk') * 3), 3, 12), yaw: 0 });
    else if (sg && !civic && g('boot') < 0.12) L.boots.push({ id: d.id, F: d, s: edge + sg * 0.3, d: 0.16, y, c: pick(['#3f5a44', '#2f3a4e', '#8a3a34', '#3a3632'], d.id, 'bc'), small: g('bs') < 0.4 });
    if (!civic) L.morning.push({ i, id: d.id, F: d, y, sg: sd });                               // bread or milk: which mornings, facades.mjs
  });

  // ------------------------------------------------ what leans: a clear piece of wall near a front door
  const others = T.cols.filter(c => !/^(ground|building|interior|quay wall|wharf|pavement|step|terrain|park|valley|bridge deck)/.test(c.tag ?? '') && c.t !== 'mesh'), taken = [];
  // where a downpipe can stand (clutter.mjs: 14 cm in from either end of a plot's faces)
  const corners = T.plots.flatMap(p => [-1, 1].flatMap(a => [-1, 1].flatMap(b => [[p.hw - 0.14, p.hd], [p.hw, p.hd - 0.14]].map(([u, v]) => [p.cx + p.ux * u * a - p.uz * v * b, p.cz + p.uz * u * a + p.ux * v * b]))));
  const boxClear = (c, u, hl, hw, y, skip) => others.every(o => { if (o.tag === skip) return true; const hy = o.t === 'cyl' ? o.hh : o.h[1]; if (o.c[1] - hy > y + 1.1 || o.c[1] + hy < y + 0.16) return true; const R = o.t === 'cyl' ? o.r : Math.hypot(o.h[0], o.h[2]), dx = o.c[0] - c[0], dz = o.c[2] - c[1], a = Math.abs(dx * u[0] + dz * u[1]), b = Math.abs(-dx * u[1] + dz * u[0]);
    if (a > hl + R || b > hw + R) return true; if (o.t === 'cyl') return a > hl + o.r + 0.05 || b > hw + o.r + 0.05;
    const cs = Math.cos(o.yaw || 0), sn = Math.sin(o.yaw || 0), ax = [[cs, -sn], [sn, cs]], ext = (v, us, h) => Math.abs(v[0] * us[0][0] + v[1] * us[0][1]) * h[0] + Math.abs(v[0] * us[1][0] + v[1] * us[1][1]) * h[1], me = [u, [-u[1], u[0]]];
    return [...me, ...ax].some(v => Math.abs(dx * v[0] + dz * v[1]) > ext(v, me, [hl, hw]) + ext(v, ax, [o.h[0], o.h[2]]) + 0.03); });
  // no opening in the wall below height h between s0 and s1 (a bicycle may stand under a window, its handlebar beside it)
  const wallFree = (F, s0, s1, h) => { const [x, z] = at(F, 0, 0), on = (px, pz, nx, nz) => nx * F.n[0] + nz * F.n[1] > 0.9 && Math.abs((px - x) * F.n[0] + (pz - z) * F.n[1]) < 0.45, sa = (px, pz) => (px - x) * F.r[0] + (pz - z) * F.r[1], hit = (a, b, m) => Math.min(a, b) - m < s1 && Math.max(a, b) + m > s0;
    return !T.sills.some(S => S.y0 < h && on(...at(S, S.s0, 0), ...S.n) && hit(sa(...at(S, S.s0, 0)), sa(...at(S, S.s1, 0)), 0.08)) && !T.houseDoors.some(d => on(...at(d, d.s0, 0), ...d.n) && hit(sa(...at(d, d.s0, 0)), sa(...at(d, d.s1, 0)), 0.3))
      && !T.shopFronts.some(f => on(f.a[0], f.a[2], f.n[0], f.n[2]) && hit(sa(f.a[0], f.a[2]), sa(f.b[0], f.b[2]), 0.05)) && !T.doors.some(d => d.p && d.n && d.level !== 'wharf' && on(...d.p, ...d.n) && hit(sa(...d.p), sa(...d.p), d.kind === 'carriage' ? 1.9 : 0.95)); };
  const spot = (F, s, dir, t, o = {}) => {                          // is this piece of wall free for a thing of that size?
    const [len, hgt, dep, bar] = RIDE[t], hl = len / 2 + 0.04, c = at(F, s, dep / 2 + 0.02), y0 = P.terrainY(...c), inAny = (x, z) => T.plots.some(q => P.inObb(q, x, z)), solid = (x, z) => T.plots.some(q => !q.under && P.inObb(q, x, z));   // under a vaulted passage there is no wall to lean on
    if (o.free === undefined) { for (const e of [-1, -0.5, 0, 0.5, 1]) { if (!solid(...at(F, s + e * (hl + 0.1), -0.12)) || inAny(...at(F, s + e * hl, 0.12)) || inAny(...at(F, s + e * hl, 1.9))) return null; }
      if (!wallFree(F, s - len / 2, s + len / 2, 0.8) || !wallFree(F, s + dir * bar - 0.3, s + dir * bar + 0.3, 1.25)) return null; }
    if (corners.some(([x, z]) => { const dx = x - c[0], dz = z - c[1], m = Math.abs(dx * F.r[0] + dz * F.r[1]); return m < hl + 0.1 && Math.abs(dx * F.n[0] + dz * F.n[1]) < dep / 2 + 0.15; })) return null;   // a downpipe may run down there
    const pv = e => onPave(T, ...at(F, s + e * hl * 0.8, 0.1)), pav = pv(0); if (pv(-1) !== pav || pv(1) !== pav || (pav && !onPave(T, ...at(F, s, dep * 0.7)))) return null;
    if ([-1, 1].some(e => Math.abs(P.terrainY(...at(F, s + e * hl, 0.3)) - y0) > 0.015) || onWay(...c, ['passage', 'alley', 'path'])) return null;
    if (P.STAIRS.some(q => Math.hypot(c[0] - q.xs, c[1] - q.side * 9.4) < 1.9) || (P.GRAVES ?? []).some(q => Math.hypot(c[0] - q.p[0], c[1] - q.p[1]) < 2)) return null;
    if (pots.some(q => { const dx = q.p[0] - c[0], dz = q.p[1] - c[1]; return Math.abs(dx * F.r[0] + dz * F.r[1]) < hl + q.r + 0.04 && Math.abs(dx * F.n[0] + dz * F.n[1]) < dep / 2 + q.r + 0.04; })) return null;
    if (T.houseDoors.some(d => { const m = at(d, mid(d), 0), dx = c[0] - m[0], dz = c[1] - m[1], out = dx * d.n[0] + dz * d.n[1]; return out > 0 && out < 3.5 && Math.abs(dx * d.r[0] + dz * d.r[1]) < (d.s1 - d.s0) / 2 + 0.25 + Math.abs(F.r[0] * d.r[0] + F.r[1] * d.r[1]) * hl; })) return null;   // never in a door's way
    if (T.doors.some(d => d.n && d.p && d.level !== 'wharf' && Math.hypot(c[0] - d.p[0] - d.n[0] * 0.8, c[1] - d.p[1] - d.n[1] * 0.8) < hl + 0.75)) return null;
    if (!boxClear(c, F.r, hl, dep / 2 - 0.04, y0, o.lock === 'rail' && 'railing')) return null;
    return { F: { o: F.o.slice(), r: F.r.slice(), n: F.n.slice() }, s, dir, t, c, y: y0 + (pav ? 0.12 : 0), hl, dep, hgt, top: o.top ?? 9, plinth: o.free === undefined ? 0.65 : 0 };
  };
  const place = (q, bike, id) => { taken.push(q); L.bikes.push({ ...q, bike, id }); L.colliders.push({ t: 'box', c: [q.c[0], q.y + q.hgt / 2, q.c[1]], h: [q.hl - 0.05, q.hgt / 2, q.dep / 2 - 0.03], yaw: Math.atan2(-q.F.r[1], q.F.r[0]), tag: 'bicycle', thin: true }); };
  const far = (q, m) => taken.every(o => Math.hypot(o.c[0] - q.c[0], o.c[1] - q.c[1]) > m);
  // by hand first: one chained to the railing at the head of the lock, the others on the quay parapets
  const zp = P.CANAL.wharf + P.CANAL.parapetT, own = [];
  own.push([{ o: [P.CANAL.wharfX[1] + 0.08, 7.0], r: [0, 1], n: [1, 0] }, 0, 1, 8, { free: 1, top: 0.98, lock: 'rail' }]);
  own.push([{ o: [-56.5, -zp], r: [1, 0], n: [0, -1] }, 0, 1, 1, { free: 1, top: 0.9 }], [{ o: [44, zp], r: [-1, 0], n: [0, 1] }, 0, -1, 14, { free: 1, top: 0.9 }], [{ o: [45.6, zp], r: [-1, 0], n: [0, 1] }, 0, 1, 11, { free: 1, top: 0.9 }]);
  for (const [F, s, dir, b, o] of own) { let q = null; for (let k = 0; k < 40 && !q; k++) { const e = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2; q = spot(F, s + (o.lock ? e * 0.2 : e), dir, BIKES[b].t, o); if (q && !taken.every(a => Math.hypot(a.c[0] - q.c[0], a.c[1] - q.c[1]) > a.hl + q.hl + 0.1)) q = null; } if (q) { q.lock = o.lock; place(q, BIKES[b], 'quay'); } }
  // then beside front doors, one machine of each kind left, spread over the town; the children's next to a grown-up's
  const left = BIKES.map((b, i) => i).filter(i => !own.some(o => o[3] === i)), cand = [];
  T.houseDoors.forEach((d, i) => { if (!CIVIC.has(d.id)) cand.push([H(d.id, 'bike'), d]); }); cand.sort((a, b) => a[0] - b[0]);
  const beside = (d, t, from = 0.62, max = 3.4) => { const sg0 = H(d.id, 'bside', t) < 0.5 ? -1 : 1; for (const sg of [sg0, -sg0]) for (let e = from; e < max; e += 0.12) for (const dir of H(d.id, 'dir') < 0.5 ? [1, -1] : [-1, 1]) { const q = spot(d, (sg < 0 ? d.s0 : d.s1) + sg * (e + RIDE[t][0] / 2), dir, t); if (q) return q; } return null; };
  for (const [, d] of cand) { if (!left.length) break; if (left.length === 1 && BIKES[left[0]].t === 'child') break;
    const b = left.find(i => BIKES[i].t !== 'child'); if (b === undefined) break; const q = beside(d, BIKES[b].t); if (!q || !far(q, 13)) continue;
    place(q, BIKES[b], d.id); left.splice(left.indexOf(b), 1);
    const kid = left.find(i => BIKES[i].t === 'child'); if (kid !== undefined && H(d.id, 'kid') < 0.6) { for (const g of [0.12, 0.25, 0.4, 0.7, 1.1]) { const e = [1, -1].map(sg => spot(q.F, q.s + sg * (q.hl + RIDE.child[0] / 2 + g), sg, 'child')).find(v => v && far(v, 0.9)); if (e) { place(e, BIKES[kid], d.id); left.splice(left.indexOf(kid), 1); break; } } }
  }
  for (const [, d] of cand) { if (!left.length || BIKES[left[0]].t !== 'child') break; const q = beside(d, 'child', 0.55, 2.2); if (q && far(q, 9)) { place(q, BIKES[left[0]], d.id); left.shift(); } }   // no grown-up's bicycle had room beside it
  // scooters, and a folded pushchair, by four other doors
  const ride = [{ t: 'scooter', c: '#c25a6a', c2: '#e6e2da' }, { t: 'trott', c: '#3a3d40', c2: '#8f9598' }, { t: 'scooter', c: '#3f6f8a', c2: '#d8b84a' }]; let pr = 0;
  for (const [, d] of cand.slice().reverse()) { if (!ride.length && pr > 1) break;
    if (pr < 2 && H(d.id, 'pram') < 0.35) { const q = beside(d, 'scooter', 0.62, 1.6); if (q && far(q, 9)) { taken.push(q); L.prams.push({ ...q, id: d.id, col: pr ? '#4e5a66' : '#7a3a3a', k: pr++ }); L.colliders.push({ t: 'box', c: [q.c[0] - d.n[0] * 0.06, q.y + 0.5, q.c[1] - d.n[1] * 0.06], h: [0.2, 0.5, 0.13], yaw: Math.atan2(-d.r[1], d.r[0]), tag: 'pushchair', thin: true }); continue; } }
    if (ride.length && H(d.id, 'scoot') < 0.4) { const q = beside(d, ride[0].t, 0.62, 1.8); if (q && far(q, 9)) place(q, ride.shift(), d.id); } }
  return L;
}

// what test.mjs asks: pots within their sill and out of the shutters' way, racks inside their balcony, nothing that leans in a door's way
export function facadeIssues(P, T) {
  const L = T.facade, bad = [];
  for (const q of L.sills) for (const p of q.pots) { const S = q.S; if (S.box || S.shut === 2 || S.french) bad.push(['pot on a sill that is taken', q.key]);
    if (p.s - p.r < S.s0 || p.s + p.r > S.s1 || p.d - p.r < S.d - S.rd - 1e-6 || p.d + p.r > S.d + S.out + 0.004) bad.push(['pot off its sill', q.key, p.s.toFixed(2), p.d.toFixed(3), p.r.toFixed(3)]); }
  for (const q of L.sills) for (let i = 1; i < q.pots.length; i++) if (q.pots[i].s - q.pots[i - 1].s < q.pots[i].r + q.pots[i - 1].r) bad.push(['pots into each other', q.key]);
  for (const R of L.racks) { if (R.out < 480 || R.in > 1125) bad.push(['washing out at night', R.key]); for (const it of R.items) if (Math.abs(it.s) + it.w / 2 > R.w / 2 + 0.02 && R.kind !== 'rail') bad.push(['cloth off its line', R.key]); if (!R.items.length) bad.push(['an empty rack', R.key]);
    if (R.kind === 'rack' && !R.terr) { const B = T.balc.find(b => b.o[0] === R.F.o[0] && b.o[1] === R.F.o[1] && b.y === R.y); if (!B || R.s - R.w / 2 < B.s0 || R.s + R.w / 2 > B.s1) bad.push(['rack off its balcony', R.key]); } }
  for (const b of L.bikes) { if (T.plots.some(p => P.inObb(p, b.c[0], b.c[1], b.dep / 2 - 0.05))) bad.push(['bicycle in a wall', b.id]);
    for (const d of [...T.houseDoors.map(d => ({ id: d.id, m: at(d, (d.s0 + d.s1) / 2, 0), n: d.n })), ...T.doors.filter(d => d.n && d.p && d.level !== 'wharf').map(d => ({ id: d.id, m: d.p, n: d.n }))]) for (const e of [-1, 0, 1]) { const x = b.c[0] + b.F.r[0] * b.hl * e - d.m[0], z = b.c[1] + b.F.r[1] * b.hl * e - d.m[1], o = x * d.n[0] + z * d.n[1]; if (o > -0.1 && o < 3 && Math.abs(z * d.n[0] - x * d.n[1]) < 0.85) bad.push(['bicycle before a door', b.id, d.id]); } }
  for (const [n, l, r] of [['scraper', L.scrapers, 0.1], ['boots', L.boots, 0.12]]) for (const q of l) { const [x, z] = at(q.F, q.s, q.d); if (footing(P, T, x, z, r) === null) bad.push([n + ' half off the pavement', q.id]); }
  for (const b of [...L.bikes, ...L.prams]) { const y = [-1, 1].map(e => { const x = b.c[0] + b.F.r[0] * (b.hl - 0.3) * e, z = b.c[1] + b.F.r[1] * (b.hl - 0.3) * e; return footing(P, T, x, z, 0.04); }); if (y[0] === null || y[0] !== y[1]) bad.push(['wheels at two heights', b.id]); }
  for (const p of doorPots(P, T)) if (footing(P, T, p.p[0], p.p[1], p.r * 0.65) === null) bad.push(['pot half off the pavement', p.id]);
  const mp = q => at(q.F, q.s, 0); for (let i = 0; i < L.mats.length; i++) for (let j = 0; j < i; j++) { const a = L.mats[i], b = L.mats[j], p = mp(a), q = mp(b); if (a.k === b.k && !CIVIC.has(a.id) && !CIVIC.has(b.id) && Math.hypot(p[0] - q[0], p[1] - q[1]) < 14) bad.push(['the same doormat next door', a.id, b.id]); }
  for (let i = 0; i < L.bikes.length; i++) for (let j = 0; j < i; j++) { const a = L.bikes[i], b = L.bikes[j]; if (a.bike === b.bike) bad.push(['the same bicycle twice', a.id, b.id]); if (Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) < 30 && a.t === b.t) bad.push(['two alike in sight', a.id, b.id]); }
  return bad;
}
