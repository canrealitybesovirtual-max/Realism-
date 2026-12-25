// What stands and lies on an interstate (road.net, src/gen/highway.js): lines, guard rails, signs, bridge piers. Pure (no
// three.js), a function of the world only: drawing and collisions (src/stage/highway.js) and the tests read the same lists.
import { rngAt } from './rng.js';
import { netHits, netHeight, netDeckY, deckAt, LANE, MED, DECK_D } from './highway.js';

const DS = 2, STREAM = 47, SAME = 0.35;   // SAME: two lines closer than this are one
const lerp = (a, i, t) => a[i] + (a[Math.min(a.length - 1, i + 1)] - a[i]) * t;
export const spot = (r, i, d) => [r.x[i] - Math.sin(r.heading[i]) * d, r.z[i] + Math.cos(r.heading[i]) * d];
// height of the drawn pavement at a place: the lowest road id wins, as in the ground
export function paveY(r, x, z, deck) { if (deck) { const y = deckAt(r, x, z); if (y === y) return y; } const n = netHits(r, x, z), H = r.net.hits; for (let j = 0; j < n; j++) if (!H[j].deck && H[j].e <= 0.02) return netDeckY(r, H[j].i, H[j].t, H[j].d); return NaN; }

// ---- lines. What a line of road `id` is at sample i, offset d, with its own lanes on the other side of `side`
export const NONE = 0, SOLID = 1, DOT = 2;
const out = { kind: 0, white: false };
function lineAt(r, id, i, d, side) {
  const [x, z] = spot(r, i, d), n = netHits(r, x, z), H = r.net.hits, deck = !!r.deck[i], h0 = r.heading[i]; out.kind = SOLID; out.white = false;
  for (let j = 0; j < n; j++) {
    const h = H[j]; if (h.id === id || !!h.deck !== deck || h.e > 0.3) continue; out.white = true;   // within another pavement: a gore, white on both sides
    if (h.e > 0 && Math.abs(h.d) < h.hw) continue;   // beyond its end
    const a = lerp(r.pl, h.i, h.t), b = lerp(r.pr, h.i, h.t), sg = Math.cos(r.heading[h.i] - h0) < 0 ? -1 : 1, inn = q => q > a + 0.03 && q < b - 0.03;
    if (inn(h.d - SAME) && inn(h.d + SAME)) { out.kind = NONE; return out; }
    if (inn(h.d + side * sg * SAME)) out.kind = h.id < id ? NONE : DOT; else if ((Math.abs(h.d - a) < SAME || Math.abs(h.d - b) < SAME) && h.id < id) out.kind = NONE;
    if (out.kind === NONE) return out;
  }
  return out;
}
// quads: { x, y, z, X, Y, Z, w (width), c (0 white, 1 yellow), dash }
export function planPaint(r) {
  const L = [], put = (R, a, b, dA, dB, w, c, dash) => {   // from metre a to b of a road
    const e = [a, b].map((s, q) => { const f = Math.min(R.b - R.a - 0.001, s / DS), i = R.a + Math.floor(f), t = f - Math.floor(f), d = q ? dB : dA, [x, z] = spot(r, i, d), [X, Z] = spot(r, i + 1, d); return [x + (X - x) * t, z + (Z - z) * t, r.deck[i] && r.deck[i + 1]]; });
    const y0 = paveY(r, e[0][0], e[0][1], e[0][2]), y1 = paveY(r, e[1][0], e[1][1], e[1][2]); if (y0 === y0 && y1 === y1) L.push({ x: e[0][0], y: y0, z: e[0][1], X: e[1][0], Y: y1, Z: e[1][1], w, c, dash });
  };
  const broken = (R, s0, s1, dOf, on, cyc, w, c) => { for (let s = Math.ceil(s0 / cyc) * cyc; s + on < s1; s += cyc) put(R, s, s + on, dOf(R.a + Math.floor(s / DS)), dOf(R.a + Math.floor((s + on) / DS)), w, c, 1); };
  r.net.roads.forEach((R, id) => {
    if (R.kind === 'xover') return;
    const cross = R.kind === 'cross', ramp = R.kind === 'loop' || R.kind === 'outer' || R.kind === 'turn', step = ramp || cross ? 1 : 2, len = (R.b - R.a) * DS;
    for (const side of cross ? [-1, 1, -2, 2] : [-1, 1]) {
      const inner = Math.abs(side) === 2, sg = Math.sign(side), dOf = inner ? () => sg * 1.1 : side < 0 ? i => r.pl[i] : i => r.pr[i];
      let run = R.a, st = null; const flush = i => { if (st && st[0] === DOT && i > run) broken(R, (run - R.a) * DS, (i - R.a) * DS, dOf, 0.9, 3.6, 0.2, 0); };
      for (let i = R.a; i <= R.b; i += step) {
        const o = lineAt(r, id, i, dOf(i), sg), k = inner && o.kind === DOT ? SOLID : o.kind, c = inner || (side < 0 && !cross && !o.white) ? 1 : 0;
        if (!st || st[0] !== k) { flush(i); run = i; }
        if (st && st[0] === SOLID && k === SOLID) put(R, (i - step - R.a) * DS, (i - R.a) * DS, dOf(i - step), dOf(i), ramp || cross ? 0.13 : 0.15, c, 0);
        st = [k, c];
      }
      flush(R.b);
    }
    // lane lines: 3 m on, 9 m off
    const lane = (dOf, on, dotted) => { let a = -1; for (let i = R.a; i <= R.b + 1; i++) { const ok = i <= R.b && on(i); if (ok && a < 0) a = i; if (!ok && a >= 0) { if (dotted) broken(R, (a - R.a) * DS, (i - 1 - R.a) * DS, dOf, 0.9, 3.6, 0.2, 0); else broken(R, (a - R.a) * DS, (i - 1 - R.a) * DS, dOf, 3, 12, 0.15, 0); a = -1; } } };
    if (cross) for (const s of [-1, 1]) { lane(() => s * (1.2 + LANE), () => true); lane(() => s * (1.2 + 2 * LANE), i => r.pr[i] > 1.2 + 2.4 * LANE, true); }
    else if (!ramp) lane(i => r.pl[i] + LANE, i => r.pr[i] - r.pl[i] > LANE * 1.95);
  });
  for (const R of r.net.roads) if (R.stop > 0) { const i = R.stop, [x, z] = spot(r, i, r.pl[i] + 0.1), [X, Z] = spot(r, i, r.pr[i] - 0.1); L.push({ x, y: paveY(r, x, z), z, X, Y: paveY(r, X, Z), Z, w: 0.6, c: 0, dash: 0 }); }   // stop lines
  for (const q of planStalls(r)) for (const [a, b] of q.lines) L.push({ x: a[0], y: paveY(r, a[0], a[1]), z: a[1], X: b[0], Y: paveY(r, b[0], b[1]), Z: b[1], w: 0.1, c: 0, dash: 0 });
  // chevrons in the gores: where two edge lines part, on pavement
  r.net.roads.forEach((R, id) => { if (R.kind === 'main' || R.kind === 'cross') return;
    for (let i = R.a + 2; i < R.b - 2; i += 3) { const d0 = r.pl[i], [x, z] = spot(r, i, d0), n = netHits(r, x, z), H = r.net.hits;
      for (let j = 0; j < n; j++) { const h = H[j]; if (h.id >= id || h.deck || r.deck[i] || h.e > 1.4 || r.net.roads[h.id].kind === 'cross') continue; const b = lerp(r.pr, h.i, h.t), g = h.d - b; if (g < 0.9 || g > 4.6 || Math.cos(r.heading[h.i] - r.heading[i]) < 0.7) continue;
        const [X, Z] = spot(r, h.i, b), y0 = paveY(r, x, z), ax = Math.cos(r.heading[i]), az = Math.sin(r.heading[i]), mx = (x + X) / 2 + ax * g * 0.6, mz = (z + Z) / 2 + az * g * 0.6, ym = paveY(r, mx, mz), y1 = paveY(r, X, Z);
        if (y0 === y0 && ym === ym && y1 === y1) L.push({ x, y: y0, z, X: mx, Y: ym, Z: mz, w: 0.3, c: 0, dash: 0 }, { x: mx, y: ym, z: mz, X, Y: y1, Z, w: 0.3, c: 0, dash: 0 }); break; } } });
  return L;
}

// ---- parking at the rest areas, angled, along the kerb and in the middle: { x, y, z, h (heading of a car in it), lines: [[x, z], [x, z]] .. }
export function planStalls(r) {
  const L = []; for (const R of r.net.roads) { if (!R.rest) continue;
    for (const back of [0.4, 14.2]) for (let i = R.mid - 24; i <= R.mid + 24; i += 2) { const e = r.width[i] / 2 - back, at = (s, d) => { const [x, z] = spot(r, i, d); return [x + Math.cos(r.heading[i]) * s, z + Math.sin(r.heading[i]) * s]; };
      const lines = [[at(0, e), at(-3.2, e - 5.5)]]; if (i >= R.mid + 23) { L.push({ lines }); continue; } const [x, z] = at(2 - 1.6, e - 2.85); L.push({ x, z, y: paveY(r, x, z), h: r.heading[i] + Math.PI / 3, lines }); } }
  return L;
}
// ---- guard rails: { pts: [x, y, z, nx, nz, ..] (n: towards the traffic), h, kind: 'w' beam | 'c' concrete }, in driving direction
export const RAILD = 0.55;
export function planRails(w, r) {
  const L = [], clear = (x, z, m) => { const n = netHits(r, x, z), H = r.net.hits; for (let j = 0; j < n; j++) if (!H[j].deck && H[j].e < m) return false; return true; };
  r.net.roads.forEach((R, id) => {
    if (R.kind === 'xover') return; const n = R.b - R.a + 1, two = R.kind === 'cross';
    for (const side of [-1, 1]) {
      const need = new Uint8Array(n), ok = new Uint8Array(n), dir = two ? side : 1;
      for (let q = 0; q < n; q++) { const i = R.a + q, hw = r.width[i] / 2, [x, z] = spot(r, i, side * (hw + RAILD)); if (r.deck[i]) continue; ok[q] = clear(x, z, RAILD - 0.12) ? 1 : 0; if (!ok[q]) continue;
        const [X, Z] = spot(r, i, side * (hw + 4)), [X2, Z2] = spot(r, i, side * (hw + 10)); if (!clear(X, Z, 1.5)) continue; const y = r.y[i];   // a bank steeper than about 1:3 and deeper than 2 m, or the bridge's end
        if (y - netHeight(w, r, X2, Z2) > 2.9) need[q] = 1; }
      if (R.kind === 'main' || R.kind === 'cd' && !R.dia && !R.rest) for (const c of r.net.ics) for (let q = 0; q < n; q++) { const u = (r.ms[R.a + q] - c.s) * R.side; if (u > -62 && u < 14 && (side < 0) === (R.kind === 'main')) need[q] = 1; }   // piers
      if (two) for (let q = 0; q < n; q++) if (r.deck[R.a + q] || r.deck[Math.max(R.a, R.a + q - 14)] || r.deck[Math.min(R.b, R.a + q + 14)]) need[q] = 1;
      if (R.kind === 'main') for (let q = 0; q < n; q++) for (let e = -10; e <= 30; e += 5) if (r.deck[Math.max(R.a, Math.min(R.b, R.a + q + e))]) { need[q] = 1; break; }   // to a river bridge and off it
      const runs = []; for (let q = 0; q < n; q++) if (need[q]) { const p = runs[runs.length - 1]; if (p && q - p[1] < 22) p[1] = q; else runs.push([q, q]); }
      for (const run of runs) {
        if ((run[1] - run[0]) * DS < 14) continue; const a = Math.max(0, run[0] - (dir > 0 ? 12 : 4)), b = Math.min(n - 1, run[1] + (dir > 0 ? 4 : 12));   // starts well before what it guards
        let pts = []; const flush = () => { if (pts.length >= 5 * 6) L.push({ pts, h: 0.79, kind: 'w', dir, road: id }); pts = []; };
        for (let q = a; q <= b; q++) { const i = R.a + q; if (!ok[q]) { flush(); continue; } const hw = r.width[i] / 2, [x, z] = spot(r, i, side * (hw + RAILD)); pts.push(x, netHeight(w, r, x, z), z, Math.sin(r.heading[i]) * side, -Math.cos(r.heading[i]) * side); }
        flush();
      }
    }
  });
  // bridge parapets: on the edges of the deck, a sample longer at each end
  for (const d of r.net.decks) for (const side of [-1, 1]) { const R = r.net.roads[d.road], pts = []; for (let i = Math.max(R.a, d.i0 - 1); i <= Math.min(R.b, d.i1 + 1); i++) { const e = side * (r.width[i] / 2 - 0.42), [x, z] = spot(r, i, e); pts.push(x, netDeckY(r, i, 0, e), z, Math.sin(r.heading[i]) * side, -Math.cos(r.heading[i]) * side); } L.push({ pts, h: 0.86, kind: 'c', dir: 1, road: d.road }); }
  return L;
}

// ---- piers of each bridge: rows of columns between the roads under it. u: along the main road, v: across it (along the bridge)
export function planPiers(w, r) {
  const L = [];
  for (const d of r.net.decks) { const R = r.net.roads[d.road], rows = d.river ? [-1, 1].map(s => s * (d.river.hw * 1.2 + 4 + Math.abs(d.river.skew) * 8)) : [0];
    if (!d.river) for (const s of [1, -1]) { let a = 0; for (let v = MED + 2; v < d.half - 2; v += 0.5) { const x = d.x + d.dx * v * s, z = d.z + d.dz * v * s, n = netHits(r, x, z), H = r.net.hits; let e = 1e9; for (let j = 0; j < n; j++) if (!H[j].deck) e = Math.min(e, H[j].e); if (e > 1.5) { if (!a) a = v; } else if (a) { if (v < d.half - 12) rows.push(s * (a + v) / 2); a = 0; } } }
    for (const v of rows) for (const u of d.river ? [-0.62, 0, 0.62] : [-0.72, -0.24, 0.24, 0.72]) { const px = d.x + d.dx * v + d.dz * u * d.hw, pz = d.z + d.dz * v - d.dx * u * d.hw, y = netHeight(w, r, px, pz), top = deckAt(r, px, pz) - DECK_D; L.push({ x: px, z: pz, y, h: top - y, r: 0.48, dx: d.dx, dz: d.dz, v, road: d.road }); } }
  return L;
}

// ---- signs: { type, x, y, z, yaw (its face looks back at the driver), w, h, lift, t: texts }
const TOWNS = ['Cedar Gap', 'Millbrook', 'Harlan Ford', 'Stonewall', 'Ridgeway', 'Fairmont', 'Ashby', 'New Salem', 'Laurel Springs', 'Weston', 'Buckhorn', 'Mt Olive', 'Clearfork', 'Holloway', 'Pine Bluff', 'Draper'];
const RIVERS = ['Cedar River', 'Stony Creek', 'Little Otter River', 'Maury Creek', 'Buffalo River', 'Tye River', 'Back Creek', 'Catawba Creek'];
// is a wheel at (x, z) on the rumble strip of a shoulder (the shader of src/stage/highway.js mills it at the same place)
export function onRumble(r, x, z) {
  const n = netHits(r, x, z), H = r.net.hits; for (let j = 0; j < n; j++) { const h = H[j], i = h.i; if (h.deck || h.e > 0 || r.net.roads[h.id].kind === 'cross' || r.width[i] < 11 || r.deck[i]) continue; const a = h.d - r.pr[i] - 0.28, b = r.pl[i] - 0.2 - h.d; if (a > -0.1 && a < 0.5 || b > -0.1 && b < 0.5) return true; } return false;
}
export const RUMBLE = 0.305;   // m from groove to groove
// street lights along the exit and entry lanes: { x, z, y, yaw (toward the road), h }
export function planLights(w, r) {
  const L = []; r.net.roads.forEach(R => { if (R.kind !== 'cd') return; const m = R.mid; for (const [a, b] of [[R.a + 24, R.a + 170], [R.b - 220, R.b - 16], ...R.rest ? [[m - 44, m + 48]] : R.dia ? [[m - 12, m + 20]] : []]) for (let i = a; i < b; i += 29) { if (r.deck[i]) continue; const [x, z] = spot(r, i, r.width[i] / 2 + 2.4), n = netHits(r, x, z), H = r.net.hits; let ok = 1; for (let j = 0; j < n; j++) if (H[j].e < 1.2) ok = 0; if (ok) L.push({ x, z, y: netHeight(w, r, x, z), yaw: r.heading[i] - Math.PI / 2, h: 12 }); } }); return L;
}
// raised reflectors between the dashes of the lane lines and on the guard rails: { x, y, z, yaw (travel), c (0 white, 1 yellow) }
export function planReflectors(r, rails) {
  const L = []; r.net.roads.forEach(R => { const main = R.kind === 'main'; if (!main && R.kind !== 'cd') return;
    for (let s = 7.6; s < (R.b - R.a) * DS - 4; s += 24.4) { const i = R.a + Math.floor(s / DS); if (r.pr[i] - r.pl[i] < 1.9 * LANE) continue; const [x, z] = spot(r, i, r.pl[i] + LANE), y = paveY(r, x, z, r.deck[i]); if (y === y) L.push({ x, y: y + 0.012, z, yaw: r.heading[i], c: 0 }); } });
  for (const q of rails) if (q.kind === 'w') { const R = r.net.roads[q.road], p = q.pts; for (let k = 10; k < p.length - 5; k += 60) { const h = Math.atan2(p[k + 7] - p[k + 2], p[k + 5] - p[k]), i = Math.round((R.a + R.b) / 2); let b = i, m = 1e9; for (let j = R.a; j <= R.b; j += 3) { const e = (r.x[j] - p[k]) ** 2 + (r.z[j] - p[k + 2]) ** 2; if (e < m) { m = e; b = j; } } const u = r.heading[b], left = (p[k + 2] - r.z[b]) * Math.cos(u) - (p[k] - r.x[b]) * Math.sin(u) < 0; L.push({ x: p[k] + p[k + 3] * 0.12, y: p[k + 1] + 0.62, z: p[k + 2] + p[k + 4] * 0.12, yaw: Math.cos(h - u) < 0 ? h + Math.PI : h, c: left ? 1 : 0 }); } }
  return L;
}
export function planSigns(w, r) {
  const L = [], g = rngAt(w.seed, STREAM, 1, 0), hwy = 61 + 2 * Math.floor(g.next() * 14), base = 20 + Math.floor(g.next() * 200), pool = TOWNS.slice(); const town = () => pool.length ? pool.splice(Math.floor(g.next() * pool.length), 1)[0] : 'Weston', farN = town(), farS = town();
  const put = (type, i, d, W, H, lift, t, turn = 0) => { const [x, z] = spot(r, i, d), n = netHits(r, x, z), hs = r.net.hits; for (let j = 0; j < n; j++) if (!hs[j].deck && hs[j].e < W / 2 * 0.98 + 0.3 && type !== 'gore') return; if (type === 'gore') for (let j = 0; j < n; j++) if (!hs[j].deck && hs[j].e < 0.7) return;
    L.push({ type, x, z, y: netHeight(w, r, x, z), yaw: r.heading[i] + turn, w: W, h: H, lift, t }); return true; };
  const [A, B] = [0, 1].map(k => r.net.roads[k]);
  const mainAt = (side, s) => { const R = side > 0 ? A : B, i = side > 0 ? R.a + Math.round(s / DS) : R.b - Math.round(s / DS); return i > R.a + 4 && i < R.b - 4 ? i : -1; };
  for (const c of r.net.ics) {
    const ex = base + Math.round(c.s / 1609), route = 11 + Math.floor(g.next() * 480), t1 = town(), t2 = town();
    for (const side of [1, -1]) {
      const AB = c.dia[side] ? '' : ' A-B', cd = r.net.roads.findIndex(q => q.kind === 'cd' && q.ic === c.exit && q.side === side), C = r.net.roads[cd], u0 = Math.abs(r.ms[C.a] - c.s), away = k => mainAt(side, c.s - side * (u0 + k));
      const far = [[1609, '1 MILE'], [805, '1/2 MILE'], [420, '1/4 MILE']]; for (const [k, txt] of far) { const i = away(k); if (i > 0) put('guide', i, r.width[i] / 2 + 6.2, 5.4, 3.3, 2.1, { exit: `EXIT ${ex}${AB}`, route, lines: [t1, t2], foot: txt }); }
      // over the road, where the exit lane opens: through traffic, and the exit
      const i0 = away(26); if (i0 > 0 && !r.deck[i0]) { const hw = r.width[i0] / 2, over = (d, W, H, type, t) => { const [x, z] = spot(r, i0, d); L.push({ type, x, z, y: r.y[i0], yaw: r.heading[i0], w: W, h: H, lift: 5.7, t, over: 1 }); };
        over(-1.9, 4.3, 2.7, 'thru', { n: hwy, dir: side > 0 ? 'NORTH' : 'SOUTH', town: side > 0 ? farN : farS }); over(3.4, 4.9, 3.0, 'guide', { exit: `EXIT ${ex}${AB}`, route, lines: [t1, t2], arrow: 1 }); L.push({ type: 'gantry', x: r.x[i0], z: r.z[i0], y: r.y[i0], yaw: r.heading[i0], a: -hw - 1.7, b: hw + 1.7, w: 0, h: 0 }); }
      const i1 = away(-150); if (i1 > 0) put('guide', C.a + 75, r.width[C.a + 75] / 2 + 5.6, 5.4, 3.3, 2.1, { exit: `EXIT ${ex}${AB}`, route, lines: [t1, t2], arrow: 1 });
      // gores: where the pavements have parted enough for a sign between them
      const gore = (Rk, prev, txt) => { const P = r.net.roads[prev]; for (let i = Rk.a + 4; i < Rk.b; i++) { const [x, z] = spot(r, i, r.pl[i] - 1.6); let e = 1e9; const n = netHits(r, x, z), H = r.net.hits; for (let j = 0; j < n; j++) if (!H[j].deck) e = Math.min(e, H[j].e); const q = spot(r, i, -r.width[i] / 2 - 1.5), m = netHits(r, q[0], q[1]); let f = 1e9; for (let j = 0; j < m; j++) if (!H[j].deck) f = Math.min(f, H[j].e); if (f > 1.3 && P) { put('gore', i, -r.width[i] / 2 - 1.5, 1.5, 1.5, 1.5, { txt }); return; } } };
      gore(C, side > 0 ? 0 : 1, `${ex}${AB}`);
      if (c.dia[side]) { const i = C.stop, e = r.width[i] / 2; for (const d of [e + 1.5, -e - 1.5]) put('stop', i - 1, d, 0.9, 0.9, 1.7, {}); put('speed', C.mid - 130, r.width[C.mid - 130] / 2 + 2, 0.9, 1.1, 1.6, { exit: 1, v: 35 });
        for (const d of [e + 1.5, -e - 1.5]) put('wrong', C.mid - (C.stop - C.mid) + 6, d, 0.9, 0.9, 1.5, {}, Math.PI); for (const k of [14, 26, 38, 50, 62, 74]) if (put('ends', i - k, r.width[i - k] / 2 + 2.6, 2.4, 1.5, 1.6, { route, l: t1, r: t2 })) break; }
      r.net.roads.forEach((Q, k) => { if (Q.from !== cd || Q.kind === 'turn') return; const outer = Q.kind === 'outer', L2 = outer ? 'A' : 'B'; gore(Q, cd, ex + L2);
        put('guide', Q.a + 3, r.width[Q.a + 3] / 2 + (outer ? 4.6 : 4.4), 3.6, 2.2, 1.9, { exit: `EXIT ${ex}${L2}`, route, dir: outer === (side > 0) ? 'SOUTH' : 'NORTH', lines: [outer ? t1 : t2], arrow: 1 });
        put('speed', Q.a + (outer ? 40 : 26), r.width[Q.a + 26] / 2 + 1.9, 0.9, 1.1, 1.6, { exit: 1, v: outer ? 45 : 25 }); });
    }
  }
  for (const q of r.net.rests) { const C = r.net.roads[q.id], u0 = Math.abs(r.ms[C.a] - q.s);
    for (const [k, foot] of [[1609, '1 MILE'], [805, '1/2 MILE'], [30, 'NEXT RIGHT']]) { const i = mainAt(q.side, q.s - q.side * (u0 + k)); if (i > 0) put('rest', i, r.width[i] / 2 + 5, 3.9, 2.2, 2.1, { foot }); }
    put('rest', C.a + 78, r.width[C.a + 78] / 2 + 4.4, 3.9, 2.2, 2.1, { arrow: 1 }); put('speed', C.mid - 130, r.width[C.mid - 130] / 2 + 2, 1.0, 1.25, 1.7, { v: 25 }); }
  for (const s of r.net.xovers) for (const [R, sd] of [[A, 1], [B, -1]]) { const i = mainAt(sd, s - sd * 9); if (i > 0) put('noturn', i, -r.width[i] / 2 - 1.6, 0.9, 1.25, 1.5, {}); }
  for (const d of r.net.decks) if (d.river) { const i = d.i0 - 24; put('river', i, r.width[i] / 2 + 2.6, 2.7, 0.75, 1.7, { name: RIVERS[Math.floor(rngAt(w.seed, STREAM, 2, d.river.s).next() * RIVERS.length)] }); }
  for (const R of [A, B]) { for (let s = 180; s < r.L - 60; s += 322) { const i = R.a + Math.round(s / DS); put('mile', i, r.width[i] / 2 + 2.1, 0.36, 0.72, 1.2, { v: (base + (R === A ? s : r.L - s) / 1609).toFixed(1) }); }
    for (const s of [120, 1500, 6000]) { const i = R.a + s / DS; if (i < R.b - 20) { put('speed', i, r.width[i] / 2 + 3, 1.22, 1.52, 2, { v: 70 }); } }
    const i = R.a + 32; put('shield', i, r.width[i] / 2 + 3, 1, 1.5, 2, { dir: R === A ? 'NORTH' : 'SOUTH', n: hwy }); }
  return L;
}
