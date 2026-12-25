// Traffic of the interstate: who drives where. Pure (no three.js); drawing and collisions: src/stage/traffic.js.
// A car is a place on a road of the network (sample f, offset d), so it is always on pavement. It keeps its distance to whatever
// is in its way (the player too: Intelligent Driver Model, Treiber 2000), passes slower ones, takes exits, loops and entries.
// Where two roads run together a car has a place on both (c[1]), so those on either see it. Hit, it is a loose body.
import { rngAt } from '../gen/rng.js';
import { planStalls } from '../gen/highwayPlan.js';
import { netHits, netDeckY, deckAt, LANE } from '../gen/highway.js';

const DS = 2, TAPER = 45, EXLANE = 90, ENLANE = 165, ENTAPER = 50, G = 9.81;   // samples
const cl = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, i, t) => a[i] + (a[i + 1] - a[i]) * t;
// type: share, mass kg, top speed against the rest, pull m/s2 (US interstate mix: pickups and SUVs lead)
export const TYPES = { suv: [0.27, 1950, 1, 1.7], pickup: [0.22, 2250, 1, 1.6], sedan: [0.24, 1550, 1.03, 1.8], minivan: [0.1, 1980, 0.98, 1.5], swift: [0.07, 1000, 1, 1.6], truck: [0.1, 4200, 0.91, 0.8] };
const LIMIT = { main: 31, cd: 23, cross: 21, loop: 12, outer: 20, turn: 9 }, limit = q => q.rest ? 12 : q.dia ? 19 : LIMIT[q.kind];   // m/s they drive: 70 mph road, 25-45 mph ramps

export class TrafficSim {
  constructor(world, road, dims, { count = 30, reach = 650, ground, walls } = {}) {
    this.road = road; this.dims = dims; this.count = count; this.reach = reach; this.ground = ground; this.walls = walls; this.rng = rngAt(world.seed, 53, 0, 0); this.cars = []; this.t = 0; this.pl = { c: [], n: 0, player: true, len: 4.2, wid: 1.85, v: 0 }; this.box = { x: 0.9, z: 2.2 }; this.obs = []; this.pool = [];
    const R = road.net.roads, ramps = R.map((q, id) => ({ q, id })).filter(o => o.q.from >= 0);
    this.mains = R.map((q, i) => i).filter(i => R[i].kind === 'main'); this.crosses = R.map((q, i) => i).filter(i => R[i].kind === 'cross');
    const at = (id, i) => { const o = this.project(id, road.x[i], road.z[i], {}); o.D = R[id].kind === 'cross' && Math.cos(road.heading[i] - road.heading[Math.round(o.f)]) < 0 ? -1 : 1; return o; };
    this.off = R.map(() => []);   // ways off each road: { f, D, to, end (where it joins), D1 }
    for (const { q, id } of ramps) { const a = at(q.from, q.a), b = at(q.to, q.b); this.off[q.from].push({ ramp: id, f: a.f, D: a.D }); R[id].join = b; }
    R.forEach((q, id) => { if (q.kind !== 'cd') return; const m = this.mains.find(k => R[k].side === q.side); q.main = m; this.off[m].push({ cd: id, f: at(m, q.a).f, D: 1 }); q.on = at(m, q.b).f; if (q.stop >= 0) q.at = this.project(q.cross, road.x[q.mid], road.z[q.mid], {}).f; });
    const g = rngAt(world.seed, 53, 1, 0); this.stalls = planStalls(road).filter(o => o.h !== undefined && g.next() < 0.38).map(o => ({ ...o, u: g.next(), col: g.next(), nose: g.range(-0.35, 0.35), car: null })); this.parked = 0;
  }
  project(id, x, z, o, hint = -1) {
    const r = this.road, q = r.net.roads[id], a = hint < 0 ? q.a : Math.max(q.a, Math.floor(hint) - 6), b = hint < 0 ? q.b : Math.min(q.b, Math.floor(hint) + 7); let m = 1e18, n = a;
    for (let i = a; i <= b; i++) { const d = (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2; if (d < m) { m = d; n = i; } }
    const h = r.heading[n], dx = x - r.x[n], dz = z - r.z[n], C = Math.cos(h), S = Math.sin(h); o.id = id; o.f = cl(n + (dx * C + dz * S) / DS, q.a, q.b); o.d = dz * C - dx * S; return o;
  }
  lanes(id, i) { const r = this.road, k = r.net.roads[id].kind; return k === 'main' ? 2 : k === 'cd' ? r.pr[i] - r.pl[i] > 1.9 * LANE ? 2 : 1 : k === 'cross' ? r.pr[i] > 1.2 + 2.9 * LANE ? 3 : 2 : 1; }
  lane(id, i, l, D) { const r = this.road, k = r.net.roads[id].kind; i = cl(i, r.net.roads[id].a, r.net.roads[id].b);
    if (k === 'main') return r.pl[i] + LANE * (l + 0.5); if (k === 'cross') return D * (1.2 + LANE * (l + 0.5)); if (k !== 'cd') return -0.6;
    return r.pr[i] - r.pl[i] < LANE ? (r.pl[i] + r.pr[i]) / 2 : l ? r.pr[i] - LANE / 2 : r.pl[i] + LANE / 2; }
  // is there room beside: at f on a road, offset d
  room(car, id, f, d, D, force = 0) {
    for (const o of this.near(car)) for (let k = 0; k < o.n; k++) { const c = o.c[k]; if (c.id !== id || Math.abs(c.d - d) > (car.wid + o.wid) / 2 + 0.6 && !(o.tg !== undefined && k === 0 && Math.abs(o.tg - d) < 1.6)) continue;
      const u = (c.f - f) * DS * D, gap = Math.abs(u) - (car.len + o.len) / 2, v = c.va * D, q = 1 - force * 0.45, e = Math.max(0, u > 0 ? car.v - v : v - car.v); if (gap < 2 + 0.5 * (u > 0 ? car.v : v) * q + e * 0.6 + e * e / 5) return false; }   // (the one behind has to brake at 2.5 m/s2 at most)
    return true;
  }
  near(car) { return car.nb; }
  add(id, f, l, D, v) {
    const g = this.rng, u = g.next(); let s = 0, type = 'suv'; for (const k in TYPES) { s += TYPES[k][0]; if (u < s) { type = k; break; } } const T = TYPES[type], M = this.dims[type];
    const c = { type, len: M.len, wid: M.wid, mass: T[1], k: T[2] * g.range(0.93, 1.08), pull: T[3], gap: g.range(1.0, 1.9), c: [{ id, f, d: 0, D, va: 0 }, { id: -1, f: 0, d: 0, D: 1, va: 0 }], n: 1, l, v: 0, vd: 0, a: 0, spin: g.next() * 6, col: g.next(), blink: 0, brake: 0, think: g.next() * 2, want: null, seen: -1, stuck: 0, nb: [], x: 0, y: 0, z: 0, h: 0, sf: 0, sr: 0, loose: null, tone: g.next() };
    c.c[0].d = c.tg = this.lane(id, Math.floor(f), l, D); c.v = v ?? Math.min(limit(this.road.net.roads[id]) * c.k, this.bend(c)); this.place(c, 1e-6); this.cars.push(c); return c;
  }
  // speed the road ahead allows
  bend(c) { const r = this.road, p = c.c[0], q = r.net.roads[p.id]; let m = 60, n = Math.floor(p.f); for (let j = 0; j <= 55; j += 5) { const i = n + j * p.D; if (i < q.a || i > q.b) break; const k = Math.abs(r.curv[i]); if (k > 1e-3) m = Math.min(m, Math.sqrt(2.3 / k + 2 * 1.6 * j * DS)); }
    const e = q.from >= 0 ? (q.b - p.f) * DS : 1e9; if (e < 90) { const w = limit(r.net.roads[q.to]); m = Math.min(m, Math.sqrt(w * w + 3.2 * e)); } return m; }
  place(c, dt) {
    const r = this.road, p = c.c[0], i = Math.min(Math.floor(p.f), r.net.roads[p.id].b - 1), t = p.f - i, h = lerp(r.heading, i, t), S = Math.sin(h), C = Math.cos(h); c.x = lerp(r.x, i, t) - S * p.d; c.z = lerp(r.z, i, t) + C * p.d; c.y = netDeckY(r, i, t, p.d);
    const yaw = Math.atan2(c.vd, Math.max(6, c.v)); c.h = h + (p.D < 0 ? Math.PI : 0) + yaw; c.sf = (r.y[i + 1] - r.y[i]) / DS * p.D; c.sr = (lerp(r.bank, i, t) - Math.sign(p.d) * lerp(r.crown, i, t)) * p.D; p.va = c.v * p.D; c.spin = (c.spin + c.v * dt / 0.32) % (2 * Math.PI);
  }
  // onto another road where it stands
  swap(c, id, D) { const o = this.project(id, c.x, c.z, {}), p = c.c[0], h0 = c.h; p.id = id; p.f = o.f; p.d = o.d; p.D = D; const h = this.road.heading[Math.round(o.f)] + (D < 0 ? Math.PI : 0); c.vd = cl(Math.sin(h0 - h) * c.v, -1.6, 1.6); c.n = 1; c.want = null; c.seen = -1; c.go = false; c.wait = 0; }
  // the player, or a loose car: its places on every road under it
  spots(o, x, y, z, vx, vz) {
    const r = this.road, n = netHits(r, x, z), H = r.net.hits, dy = deckAt(r, x, z), up = dy === dy && y > dy - 2; o.n = 0;
    for (let j = 0; j < n && o.n < 4; j++) { const h = H[j]; if (!!h.deck !== up || h.e > 0.8) continue; const c = o.c[o.n] || (o.c[o.n] = {}), a = r.heading[h.i]; c.id = h.id; c.f = h.i + h.t; c.d = h.d; c.va = vx * Math.cos(a) + vz * Math.sin(a); o.n++; }
  }
  update(dt, px, py, pz, pvx = 0, pvz = 0, hold = false) {
    dt = Math.min(dt, 0.1); this.t += dt; const P = this.pl, L = this.cars, r = this.road, R = r.net.roads; P.x = px; P.z = pz; P.y = py; P.v = Math.hypot(pvx, pvz); if (hold) P.n = 0; else this.spots(P, px, py, pz, pvx, pvz);
    for (const c of L) { c.nb.length = 0; if (c.loose) this.spots(c, c.x, c.y, c.z, c.loose.vx, c.loose.vz); }
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (P.n && (a.x - px) ** 2 + (a.z - pz) ** 2 < 32400) a.nb.push(P); for (let j = i + 1; j < L.length; j++) { const b = L[j]; if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 32400) { a.nb.push(b); b.nb.push(a); } } }
    let w = 0;
    for (const o of this.stalls) if (!o.car && (o.x - px) ** 2 + (o.z - pz) ** 2 < this.reach * this.reach) this.park(o);
    for (const c of L) { if (c.loose ? this.slide(c, dt) : c.park || this.drive(c, dt)) { const d = (c.x - px) ** 2 + (c.z - pz) ** 2; if (d < this.reach * this.reach * 1.15) L[w++] = c; else if (c.park) { c.park.car = null; this.parked--; } } else if (c.park) { c.park.car = null; this.parked--; } }
    L.length = w; this.bump();
    for (let k = 0; k < 3 && L.length - this.parked < this.count; k++) this.spawn(px, pz, this.reach * 0.82, this.reach);
  }
  // a car left at a rest area
  park(o) { let s = 0, type = 'suv'; for (const k in TYPES) { s += TYPES[k][0]; if (o.u < s) { type = k; break; } } if (type === 'truck') type = 'pickup'; const M = this.dims[type]; const r = this.road;
    const c = o.car = { type, len: M.len, wid: M.wid, mass: TYPES[type][1], k: 1, pull: 1.5, gap: 1.5, c: [{ id: -1, f: 0, d: 0, D: 1, va: 0 }, { id: -1, f: 0, d: 0, D: 1, va: 0 }], n: 0, l: 0, v: 0, vd: 0, a: 0, spin: o.col * 6, col: o.col, blink: 0, brake: 0, nb: [], x: o.x + Math.cos(o.h) * o.nose, y: o.y, z: o.z + Math.sin(o.h) * o.nose, h: o.h, sf: 0, sr: 0, loose: null, tone: 0, park: o };
    const y = (u, v) => { const q = this.ground ? this.ground(c.x + Math.cos(c.h) * u - Math.sin(c.h) * v, c.z + Math.sin(c.h) * u + Math.cos(c.h) * v, c.y) : c.y; return q; }; c.sf = (y(1.3, 0) - y(-1.3, 0)) / 2.6; c.sr = (y(0, 0.8) - y(0, -0.8)) / 1.6; this.cars.push(c); this.parked++; }
  spawn(px, pz, near, far) {
    const g = this.rng, r = this.road, R = r.net.roads, near2 = this.crosses.filter(k => { const m = (R[k].a + R[k].b) >> 1; return Math.hypot(r.x[m] - px, r.z[m] - pz) < far + 500; }), cross = near2.length && g.next() < 0.22, id = cross ? near2[Math.floor(g.next() * near2.length)] : this.mains[g.next() < 0.55 ? 0 : 1], q = R[id]; if (q === undefined) return;
    let f; if (cross) f = g.range(q.a + 4, q.b - 5); else { const o = this.project(id, px, pz, {}); f = o.f + (g.next() < 0.5 ? -1 : 1) * g.range(near, far) / DS; } if (f < q.a + 2 || f > q.b - 60 && !cross) return;
    const i = Math.floor(f), d = Math.hypot(r.x[i] - px, r.z[i] - pz); if (d < near || d > far) return; const D = cross ? g.sign() : 1, l = g.next() < 0.62 ? 1 : 0, o = this.lane(id, i, l, D);
    const v = limit(q); for (const c of this.cars) for (let k = 0; k < c.n; k++) if (c.c[k].id === id && (Math.abs(c.c[k].d - o) < 2.6 || Math.abs((c.tg ?? 99) - o) < 2.6 || k > 0) && Math.abs(c.c[k].f - f) * DS < 14 + v * 1.3) return;
    this.add(id, f, l, D);
  }
  fill(px, pz, clear = 70) { for (let k = 0; k < 900 && this.cars.length - this.parked < this.count; k++) this.spawn(px, pz, clear, this.reach); }
  drive(c, dt) {
    const r = this.road, R = r.net.roads, p = c.c[0], q = R[p.id], kind = q.kind, n = Math.floor(p.f), D = p.D, NL = this.lanes(p.id, n); let stop = 1e9;
    // ---- where to: the next way off is chosen once, well before it
    if (!c.want && kind !== 'loop' && kind !== 'outer' && kind !== 'turn') { let b = null, m = 1e9; for (const e of this.off[p.id]) if (e.D === D) { const u = (e.f - p.f) * D; if (u > (e.cd ? -10 : 8) && u < (kind === 'main' ? 190 : 160) && u < m) { m = u; b = e; } }
      if (b && c.seen !== b) { c.seen = b; if (this.rng.next() < (R[b.cd]?.rest ? 0.14 : kind === 'main' ? 0.32 : kind === 'cd' ? 0.6 : 0.55)) c.want = b; } }
    const W = c.want, u = W ? (W.f - p.f) * D : 0;
    // ---- lane
    if (c.l >= NL) c.l = NL - 1; let go = c.l, must = 0, blink = 0;
    if (W && W.cd !== undefined) { go = 1; must = 1; const a = p.f - W.f; if (a > TAPER * 0.75 && c.l === 1) { blink = 1; const e = this.project(W.cd, c.x, c.z, {}); if (a > TAPER + EXLANE - 12) c.want = null; else if (this.room(c, W.cd, e.f, this.lane(W.cd, Math.floor(e.f), 0, 1), 1)) { this.swap(c, W.cd, 1); c.l = 0; c.sig = 3; return this.move(c, 0, dt); } } else if (a > -90) blink = 1; }
    else if (W) { if (u <= 0.02) { if (c.l === NL - 1 && Math.abs(p.d - c.tg) < 0.7) { this.swap(c, W.ramp, 1); c.l = 0; c.sig = 1; return this.move(c, 0, dt); } c.want = null; } else { go = NL - 1; must = 1; if (u < 70) blink = 1; } }
    else if (kind === 'cd') { const e = q.b - p.f; if (e < ENLANE + ENTAPER && e > 2) { blink = -1; const o = this.project(q.main, c.x, c.z, {}), g = (e - ENTAPER * 0.8) * DS; if (this.room(c, q.main, o.f, this.lane(q.main, Math.floor(o.f), 1, 1), 1, g < 90 ? 1 : 0) && e < ENLANE + ENTAPER - 8) { this.swap(c, q.main, 1); c.l = 1; c.sig = -2; return this.move(c, 0, dt); } stop = Math.min(stop, g); } }
    else if (kind === 'cross' && c.l === 2) { go = 1; must = 1; blink = -1; let e = 0; while (e < 60 && this.lanes(p.id, cl(n + e * D, q.a, q.b)) > 2) e += 4; if (e < 60) stop = Math.min(stop, e * DS + 6); }
    // the end of a ramp gives way to whoever is in the lane it joins
    else if (q.from >= 0 && c.n > 1 && c.c[1].id === q.to) { const e = (q.b - p.f) * DS, m = c.c[1]; if (e < 70 && e > 10 && !this.room(c, q.to, m.f, c.jd, m.D, 1)) stop = Math.min(stop, e - 7); }
    // the stop line before a crossroad: stand, look, and go when nobody will be there for as long as it takes to cross
    if (q.stop >= 0 && !c.go && !(W && W.ramp !== undefined)) { const e = (q.stop - p.f) * DS - c.len / 2 + 1.5; if (e > -2 && e < 130) { stop = Math.min(stop, Math.max(0.1, e)); if (e < 4.5 && c.v < 0.5) { c.wait += dt; if (c.wait > 1 + c.tone && this.clearOver(c, q)) { c.go = true; this.over = (this.over || 0) + 1; } } } }
    // ---- what is ahead, in its lane or on the way into it
    let gap = 1e9, vl = 0, still = 0; const tg = this.lane(p.id, n, c.l, D), at = this.lane(p.id, n + 20 * D, Math.min(c.l, this.lanes(p.id, cl(n + 20 * D, q.a, q.b)) - 1), D) - tg;
    for (let k = 0; k < c.n; k++) { const m = c.c[k]; for (const o of c.nb) for (let j = 0; j < o.n; j++) { const e = o.c[j]; if (e.id !== m.id) continue; const s = (e.f - m.f) * DS * m.D; if (s <= 0 || s > 170) continue; const wd = (c.wid + o.wid) / 2 + 0.25, a = k ? 0 : tg - m.d, lo = Math.min(0, a, a + at) - wd, hi = Math.max(0, a, a + at) + wd, y = e.d - m.d, y2 = j === 0 && o.tg !== undefined && o.sig ? o.tg - m.d : j === 1 && !o.loose && o.jd !== undefined ? o.jd - m.d : y; if ((y < lo || y > hi) && (y2 < a - wd || y2 > a + wd)) continue; const g = s - (c.len + o.len) / 2; if (g < gap) { gap = g; vl = e.va * m.D; still = (o.player || o.loose) && Math.abs(vl) < 1 ? 1 : 0; } } }
    if (stop < gap) { gap = Math.max(0.1, stop); vl = 0; }
    // ---- another lane: to the exit, past a slow one, or back to the right
    c.think -= dt; if (c.think < 0 && NL > 1 && Math.abs(p.d - c.tg) < 0.4) {
      c.think = must ? 0.3 : 0.9 + c.tone; const top = limit(q) * c.k, slow = gap < 25 + c.v * 1.8 && vl < Math.min(top, this.bend(c)) - 1.2, top2 = kind === 'cross' ? 2 : NL;
      if (!must) { if (slow && c.l > 0) go = c.l - 1; else if (slow && vl < 5 && gap < 30 && c.l + 1 < top2) go = c.l + 1; else if (c.l === 0 && !slow && (kind !== 'cd') && this.rng.next() < 0.25) go = 1; }
      if (go !== c.l) { const l = c.l + Math.sign(go - c.l), d = this.lane(p.id, n, l, D), wayOut = !must && l > c.l && this.ahead(c, p.id, p.f, d, D) < 40 + c.v * 2.2; blink ||= l > c.l ? 1 : -1; if (!wayOut && this.room(c, p.id, p.f, d, D, must)) { c.l = l; c.sig = blink * 2.5; } } }
    if (c.sig) { blink ||= Math.sign(c.sig); c.sig = Math.abs(c.sig) < dt * 1.01 ? 0 : c.sig - Math.sign(c.sig) * dt; } c.blink = blink;
    const v0 = Math.max(1, Math.min((kind === 'cd' && !W && q.b - p.f < ENLANE + ENTAPER + 40 ? LIMIT.main : limit(q)) * c.k, this.bend(c))), v = c.v, dv = v - vl, s = (still ? 9 : 2.5) + Math.max(0, v * c.gap + v * dv / (2 * Math.sqrt(c.pull * 2.2)));
    let a = c.pull * (v > v0 ? -Math.min(1.6, (v - v0) * 0.6) / c.pull : 1 - (v / v0) ** 4) - (gap < 900 ? c.pull * (s / Math.max(0.5, gap)) ** 2 : 0); if (still && gap > 1 && v < 2.2 && Math.abs(tg - p.d) > 0.3) a = Math.max(a, 0.8 * (2.2 - v));   // round something that stands there: creep out of the lane
    return this.move(c, cl(a, -8.5, c.pull), dt);
  }
  clearOver(c, q) { const T = Math.sqrt(2 * (36 + c.len) / c.pull) + 1; for (const o of c.nb) for (let j = 0; j < o.n; j++) { const e = o.c[j]; if (e.id !== q.cross) { if (e.id === this.road.net.roads.indexOf(q) && e.f > q.stop + 1 && e.f < q.mid + 14 && Math.abs(e.va) < 3) return false; continue; } const s = (e.f - q.at) * DS; if (Math.abs(s) < 14 || s * e.va < 0 && Math.abs(s) < Math.abs(e.va) * T + 10) return false; } return true; }
  ahead(c, id, f, d, D) { let g = 1e9; for (const o of c.nb) for (let j = 0; j < o.n; j++) { const e = o.c[j], s = (e.f - f) * DS * D; if (e.id === id && s > 0 && Math.abs(e.d - d) < 2 && e.va * D < limit(this.road.net.roads[id]) * c.k - 1) g = Math.min(g, s); } return g; }
  move(c, a, dt) {
    const r = this.road, R = r.net.roads, p = c.c[0], q = R[p.id]; c.a += cl(a - c.a, -30 * dt, 12 * dt); c.v = Math.max(0, c.v + c.a * dt); if (c.v < 0.05 && a <= 0) c.v = 0; c.brake = c.a < -0.7 || c.v < 0.3 ? 1 : 0; c.stuck = c.v < 1 ? c.stuck + dt : 0;
    const n = Math.min(Math.floor(p.f), q.b - 1); p.f += p.D * c.v * dt / (r.len[n] || DS); c.tg = this.lane(p.id, Math.floor(cl(p.f, q.a, q.b)), c.l, p.D);
    // sideways: a lane change takes about four seconds, eased in and out, and never on the spot
    const e = c.tg - p.d, m = Math.min(1.5, c.v < 6 ? c.v * 0.4 : 1.5), want = cl(e * 0.9, -m, m); c.vd += cl(want - c.vd * 1, -1.4 * dt, 1.4 * dt) * 1.6; if (Math.abs(e) < 0.02 && Math.abs(c.vd) < 0.05) c.vd = e; const side = c.vd; p.d += side * dt; c.vd = side; const vdRoad = side * p.D;
    if (q.from >= 0 && p.f >= q.b - 1) { const J = q.join; this.place(c, dt); this.swap(c, q.to, J.D); c.l = R[q.to].kind === 'cross' ? 2 : 1; c.sig = -2; c.tg = this.lane(q.to, Math.floor(p.f), c.l, J.D); }
    else if (p.f <= q.a + 1 && p.D < 0 || p.f >= q.b - 1) return false;
    const keep = c.vd; c.vd = vdRoad; this.place(c, dt); c.vd = keep;
    // its place on the road beside or ahead
    const Q = R[p.id], o = c.c[1]; let id = -1, D = 1; if (Q.kind === 'cd') { if (p.f - Q.a < TAPER + EXLANE + 20 || Q.b - p.f < ENLANE + ENTAPER + 20) id = Q.main; } else if (Q.from >= 0) { if (Q.b - p.f < 45) { id = Q.to; D = Q.join.D; } else if (p.f - Q.a < 25) id = Q.from; if (id === Q.from) D = this.off[id].find(e => e.ramp === p.id).D; }
    c.jd = undefined; if (id < 0) c.n = 1; else { this.project(id, c.x, c.z, o, o.id === id && c.n > 1 ? o.f : -1); o.D = D; o.va = c.v * D; c.n = 2; if (Q.from >= 0 && id === Q.to) c.jd = this.lane(id, Math.floor(o.f), R[id].kind === 'cross' ? 2 : 1, D); }
    // (where pavements overlap the lower road is the one that is there)
    let y = 0; if (id >= 0 && id < p.id && this.road.net.roads[id].kind !== 'cross') { const i = Math.min(Math.floor(o.f), R[id].b - 1); if (Math.abs(o.d) < r.width[i] / 2) y = netDeckY(r, i, o.f - i, o.d) - c.y; } c.dy = (c.dy || 0) + cl(y - (c.dy || 0), -0.8 * dt, 0.8 * dt); c.y += c.dy; return true;
  }
  // ---- hit: a body on four sliding tyres. (jx, jz) N s at (x, z)
  knock(c, jx, jz, x, z) {
    const b = c.loose ||= { vx: Math.cos(c.h) * c.v, vz: Math.sin(c.h) * c.v, w: 0, t: 0 }, I = c.mass * (c.len * c.len + c.wid * c.wid) / 12; b.vx += jx / c.mass; b.vz += jz / c.mass; b.w += ((x - c.x) * jz - (z - c.z) * jx) / I; b.t = 0; c.blink = 2; c.brake = 1; c.sig = 0; delete c.tg;
  }
  slide(c, dt) {
    const b = c.loose; b.t += dt; const C = Math.cos(c.h), S = Math.sin(c.h), vf = b.vx * C + b.vz * S, vr = b.vz * C - b.vx * S, sp = Math.hypot(b.vx, b.vz), P = this.pl;
    if (sp > 0.02 || Math.abs(b.w) > 0.01) {   // rolling with the brakes on; sideways the tyres scrub
      const g = 0.72 * G * dt, side = cl(-vr, -g, g), roll = cl(-vf, -g * 0.55, g * 0.55), nf = vf + roll, nr = vr + side; b.vx = nf * C - nr * S; b.vz = nf * S + nr * C; b.w *= Math.exp(-dt * (1.6 + 3 / (1 + sp)));
      if (Math.abs(b.w) < 0.02 && sp < 0.1) b.vx = b.vz = b.w = 0; c.x += b.vx * dt; c.z += b.vz * dt; c.h += b.w * dt; c.spin = (c.spin + vf * dt / 0.32) % (2 * Math.PI);
      if (this.walls) { const O = this.obs; O.length = 0; const F = { x: C, z: S }; this.walls({ x: c.x, y: c.y + 0.5, z: c.z }, F, this.box, O);
        for (const o of O) { if (o.broken || o.brk) continue; for (const q of [-1, 0, 1]) { const x = c.x + C * q * (c.len / 2 - c.wid / 2), z = c.z + S * q * (c.len / 2 - c.wid / 2), dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), e = o.r + c.wid / 2 - d; if (e <= 0 || d < 0.01) continue; const nx = dx / d, nz = dz / d, vn = (b.vx - b.w * (z - c.z)) * nx + (b.vz + b.w * (x - c.x)) * nz; c.x += nx * e; c.z += nz * e; if (vn < 0) this.knock(c, -vn * nx * c.mass * 0.75, -vn * nz * c.mass * 0.75, x, z); } } }
      const y = this.ground ? this.ground(c.x, c.z, c.y) : c.y; if (this.ground) { const e = 1.3, a = this.ground(c.x + C * e, c.z + S * e, y), d = this.ground(c.x - S * 0.8, c.z + C * 0.8, y); c.sf += (cl((a - y) / e, -0.6, 0.6) - c.sf) * Math.min(1, dt * 12); c.sr += (cl((d - y) / 0.8, -0.6, 0.6) - c.sr) * Math.min(1, dt * 12); } c.y += (y - c.y) * Math.min(1, dt * 15);
    }
    c.v = sp; return true;
  }
  // ---- what the player's car can hit: three circles a car, moving on their own through the steps of a frame (Vehicle.collideList)
  circles(p) {
    let n = 0; for (const c of this.cars) { if ((c.x - p.x) ** 2 + (c.z - p.z) ** 2 > 400) continue; const C = Math.cos(c.h), S = Math.sin(c.h), b = c.loose, vx = b ? b.vx : C * c.v, vz = b ? b.vz : S * c.v, w = b ? b.w : 0, r = c.wid / 2;
      for (const q of [-1, 0, 1]) { const o = this.pool[n] ||= { t: 1, y: 0, move: 1 }; n++; const e = q * (c.len / 2 - r); o.r = r; o.h = 1.3; o.car = c; o.x = c.x + C * e; o.z = c.z + S * e; o.y = c.y; o.vx = vx - w * S * e; o.vz = vz + w * C * e; o.m = c.mass; } }
    this.nc = n;
  }
  touch(out) { for (let i = 0; i < (this.nc || 0); i++) out.push(this.pool[i]); }
  // the push the player's car gave it (N s)
  push(o, jx, jz, x, z) { const c = o.car; this.knock(c, jx, jz, x, z); const b = c.loose; for (let i = 0; i < this.nc; i++) { const q = this.pool[i]; if (q.car === c) { q.vx = b.vx - b.w * (q.z - c.z); q.vz = b.vz + b.w * (q.x - c.x); } } }
  // cars into each other: a loose one against any
  bump() {
    const L = this.cars; for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a.loose) continue; for (let j = 0; j < L.length; j++) { const b = L[j]; if (b === a || b.loose && j < i || (a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 60 || Math.abs(a.y - b.y) > 2) continue;
      const va = a.loose, vb = b.loose || { vx: Math.cos(b.h) * b.v, vz: Math.sin(b.h) * b.v, w: 0 }; let best = 0, X, Z, NX, NZ;
      for (const q of [-1, 0, 1]) for (const s of [-1, 0, 1]) { const A = q * (a.len - a.wid) / 2, B = s * (b.len - b.wid) / 2, x = a.x + Math.cos(a.h) * A, z = a.z + Math.sin(a.h) * A, u = b.x + Math.cos(b.h) * B, w = b.z + Math.sin(b.h) * B, d = Math.hypot(x - u, z - w), e = (a.wid + b.wid) / 2 - d; if (e > best && d > 0.01) { best = e; NX = (x - u) / d; NZ = (z - w) / d; X = (x + u) / 2; Z = (z + w) / 2; } }
      if (!best) continue; const vn = (va.vx - va.w * (Z - a.z) - vb.vx + vb.w * (Z - b.z)) * NX + (va.vz + va.w * (X - a.x) - vb.vz - vb.w * (X - b.x)) * NZ; a.x += NX * best * 0.5; a.z += NZ * best * 0.5; if (vn < -0.2) { const J = -vn * 1.15 / (1 / a.mass + 1 / b.mass) * 0.8; this.knock(a, J * NX, J * NZ, X, Z); this.knock(b, -J * NX, -J * NZ, X, Z); this.crash?.(X, a.y, Z, -vn); } if (b.loose) { b.x -= NX * best * 0.5; b.z -= NZ * best * 0.5; } } }
  }
}
