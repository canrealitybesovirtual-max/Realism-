// Cendrevoir: brown rats, now and then. They live under the town and only cross the open to eat.
// - Homes: the kerb drains, the barred cellar vents, the log stacks in the courts, the iron outfalls in the wharf walls.
// - A trip: a nose at the hole first, then out, along the foot of the walls (the open street costs them dear: they cross it
//   where it is narrow, and fast) to something to eat - a litter bin, a wheelie bin, the market's ground when it has packed up,
//   food you left lying - there it sits up with it in its paws, and away down the same or another hole. Often a second one follows.
// - When: from dusk to dawn, fewest before ten; by day only once in a long while. A cloudburst fills the drains and flushes them out
//   of the grates to the cellar vents.
// - You: they freeze, then bolt for the end of their run that is away from you. Stand quite still and they come much nearer.
//   A cat that is about, or something thrown, does the same.
// The way is found on the real ground (colliders, kerbs, steps), a few squares a frame. Bodies: fauna.mjs.
import { fauna, COL } from './fauna.mjs';
import { POSES } from './fauna-shapes.mjs';
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// The way from a to b over squares of CELL metres. free(x, z) = the ground's height where a rat can stand, or null. A generator: it yields every few squares.
const CELL = 0.3, NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export function* ratWay(a, b, free, max = 2600) {
  const X0 = Math.min(a[0], b[0]) - 6, Z0 = Math.min(a[1], b[1]) - 6, W = Math.ceil((Math.abs(a[0] - b[0]) + 12) / CELL), H = Math.ceil((Math.abs(a[1] - b[1]) + 12) / CELL), N = W * H;
  const at = (x, z) => Math.floor((z - Z0) / CELL) * W + Math.floor((x - X0) / CELL), hy = new Float32Array(N).fill(NaN), g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), hug = new Float32Array(N);
  const px = k => X0 + (k % W + 0.5) * CELL, pz = k => Z0 + (Math.floor(k / W) + 0.5) * CELL, Y = k => { if (hy[k] !== hy[k]) { const h = free(px(k), pz(k)); hy[k] = h === null ? -999 : h; } return hy[k]; };
  // beside a wall it is at home; two squares off it feels bare; in the open it hurries
  const cost = k => { if (hug[k]) return hug[k]; const i = k % W, j = Math.floor(k / W); let c = 3; for (const r of [2, 1]) for (let q = 0; q < 4; q++) { const ii = i + NB[q][0] * r, jj = j + NB[q][1] * r; if (ii >= 0 && jj >= 0 && ii < W && jj < H && Y(jj * W + ii) < -900) c = r === 1 ? 1 : Math.min(c, 1.5); } return (hug[k] = c); };
  const s = at(a[0], a[1]), e = at(b[0], b[1]); if (Y(s) < -900) hy[s] = a[2]; if (Y(e) < -900) hy[e] = b[2];
  const hk = [], hv = []; const push = (v, k) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const pop = () => { const r = hk[0], k = hk.pop(), v = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hv[c + 1] < hv[c]) c++; if (hv[c] >= v) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; } return r; };
  g[s] = 0; push(0, s); let n = 0;
  while (hk.length) { const k = pop(); if (done[k]) continue; done[k] = 1; if (k === e) break; if (++n > max) return null; if (n % 24 === 0) yield; const i = k % W, j = (k - i) / W;
    for (const [u, v] of NB) { const ii = i + u, jj = j + v; if (ii < 1 || jj < 1 || ii >= W - 1 || jj >= H - 1) continue; const m = jj * W + ii; if (done[m] || Y(m) < -900 || Math.abs(Y(m) - Y(k)) > 0.2) continue; if (u && v && (Y(k + u) < -900 || Y(k + v * W) < -900)) continue;
      const c = g[k] + (u && v ? 1.414 : 1) * CELL * (cost(k) + cost(m)) / 2; if (c < g[m]) { g[m] = c; from[m] = k; push(c + Math.hypot(px(m) - b[0], pz(m) - b[1]), m); } } }
  if (!done[e]) return null; let p = [[b[0], b[1]]]; for (let k = from[e]; k >= 0 && k !== s; k = from[k]) p.push([px(k), pz(k)]); p.push([a[0], a[1]]); p.reverse();
  for (let it = 0; it < 2; it++) { const o = [p[0]]; for (let i = 0; i + 1 < p.length; i++) { const A = p[i], B = p[i + 1]; if (i) o.push([A[0] * 0.75 + B[0] * 0.25, A[1] * 0.75 + B[1] * 0.25]); if (i + 2 < p.length) o.push([A[0] * 0.25 + B[0] * 0.75, A[1] * 0.25 + B[1] * 0.75]); } o.push(p[p.length - 1]); p = o; }
  return p;
}

// o: { free(x, z), ground(x, z), homes: [{ x, z, y, out: [x, y, z] deeper inside, kind }], bins: [[x, z]], stalls() -> [[x, z]] | [], food(list), cats: [{ x, y, z, hid, pose, st }] }
export function makeRats(THREE, scene, o) {
  const MAX = 4, K = fauna(THREE, scene), F = K.add('rat', MAX, { range: 60 }), PO = POSES.rat, H = o.homes; let seed = 71, wait = 20, job = null, still = 0, lp = null, lastHeavy = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, S = { force: null, made: 0, failed: 0, ate: 0 };
  const COATS = ['#6d5843', '#5f4f40', '#77614a', '#554a40'], rats = Array.from({ length: MAX }, (_, i) => { F.color(i, COL(COATS[i]), COL('#8f877b'), 2 + i * 9.1, 0); return { i, st: 'none', q: { x: 0, y: 0, z: 0, yaw: 0, sc: [1, 0.86, 1.08, 0.78][i], pose: PO.stand, hy: 0, hp: 0, hr: 0, eL: 0, eR: 0, ts: [0, 0, 0, 0], tu: [0, 0, 0, 0], gnd: (x, z) => o.ground(x, z) + (K.snow ? K.snow(x, z) * 0.6 : 0), air: false, hop: 0, breath: 0, rate: 9, pitch: 0 } }; });
  const catNear = (x, y, z, r) => o.cats.some(c => !c.hid && !(c.st === 'rest' && c.pose === 'curl') && Math.hypot(c.x - x, c.z - z) < r && Math.abs(c.y - y) < 1.5);
  const D2 = (a, x, z) => Math.hypot(a.x - x, a.z - z);

  // ---------------------------------------------------------------- a trip: hole, something to eat, hole
  function* plan(pos, flood) {
    const near = H.filter(h => { const d = D2(h, pos.x, pos.z); return d > (still > 4 ? 5 : 7) && d < 22 && Math.abs(h.y - pos.y) < 1 && !(flood && h.kind !== 'drain') && !catNear(h.x, h.y, h.z, 6) && !rats.some(r => r.st !== 'none' && r.T && (r.T.a === h || r.T.b === h)); });
    if (!near.length) return null; const seen = near.filter(h => K.sees(h.x, h.z)), L = seen.length && rnd() < 0.8 ? seen : near, a = L[Math.floor(rnd() * L.length)];
    const F0 = []; o.food(F0); const eats = [...F0.filter(f => Math.abs(f.y - a.y) < 0.3 && !(f.eat >= 1)).map(f => ({ x: f.x, z: f.z, f, w: 6 })), ...[...o.bins, ...o.stalls()].map(p => ({ x: p[0], z: p[1], w: 1 }))].filter(f => { const d = D2(f, a.x, a.z); return d > 1 && d < 15; });
    let eat = null; if (!flood && eats.length && rnd() < (eats.some(f => f.w > 1) ? 0.95 : 0.7)) { let s = rnd() * eats.reduce((q, f) => q + f.w, 0); for (const f of eats) if ((s -= f.w) <= 0) { eat = f; break; } }
    if (eat) { let best = null; for (let q = 0; q < 10; q++) { const an = q * 0.628, r = eat.f ? 0.13 : 0.5, x = eat.x + Math.cos(an) * r, z = eat.z + Math.sin(an) * r; const y = o.free(x, z); if (y !== null && Math.abs(y - a.y) < 0.4 && (!best || D2(a, x, z) < best[3])) best = [x, z, y, D2(a, x, z)]; } eat = best && { ...eat, at: best }; }
    else if (!flood && (a.kind === 'pipe' || rnd() < 0.4)) for (let q = 0; q < 14; q++) { const an = rnd() * 6.283, r = 3.5 + rnd() * 6, x = a.x + Math.cos(an) * r, z = a.z + Math.sin(an) * r, y = o.free(x, z); if (y !== null && Math.abs(y - a.y) < 0.3) { eat = { x: x + 0.1, z, at: [x, z, y] }; break; } }      // nothing to be had near by: it noses about for crumbs and seeds
    const src = eat ? { x: eat.at[0], z: eat.at[1] } : a, ends = H.filter(h => h !== a && Math.abs(h.y - a.y) < 0.5 && D2(h, src.x, src.z) < 14 && D2(h, src.x, src.z) > (eat ? 0.8 : 3.5) && !(flood && h.kind === 'drain')).map(h => [D2(h, src.x, src.z) * (0.6 + rnd()), h]).sort((p, q) => p[0] - q[0]);
    if (eat && (rnd() < 0.3 || !ends.length)) ends.unshift([0, a]);
    for (const [, b] of ends.slice(0, 3)) { const A = [a.x, a.z, a.y], B = [b.x, b.z, b.y]; let p, cut = -1; if (eat) { const E = eat.at, p1 = yield* ratWay(A, E, o.free); if (!p1) return null; const p2 = yield* ratWay(E, B, o.free); if (!p2) continue; cut = p1.length - 1; p = [...p1, ...p2.slice(1)]; } else p = yield* ratWay(A, B, o.free); if (!p) continue;
      const L2 = [0]; for (let i = 1; i < p.length; i++) L2.push(L2[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); if (L2[L2.length - 1] > 34) continue; return { a, b, p, L: L2, len: L2[L2.length - 1], eat: eat ? { d: L2[cut], x: eat.x, z: eat.z, f: eat.f } : null }; }
    return null;
  }
  const pt = [0, 0]; const along = (T, d) => { d = cl(d, 0, T.len); let i = 1; while (i < T.L.length - 1 && T.L[i] < d) i++; const k = (d - T.L[i - 1]) / Math.max(1e-5, T.L[i] - T.L[i - 1]); pt[0] = T.p[i - 1][0] + (T.p[i][0] - T.p[i - 1][0]) * k; pt[1] = T.p[i - 1][1] + (T.p[i][1] - T.p[i - 1][1]) * k; return pt; };
  function send(T, lag, peek) { const r = rats.find(q => q.st === 'none'); if (!r) return null; const kth = rats.filter(q => q.T === T && q.st !== 'none').length; Object.assign(r, { st: 'hole', T, d: 0, dir: 1, v: 0, t: -lag, hold: peek, u: 0, end: T.a, ate: false, eatFor: 5 + rnd() * 10, next: 0.8 + rnd() * 2.5, stop: 0, ph: rnd() * 9, yaw: null, fear: 0, hy: 0, k: kth }); r.q.x = T.a.x; r.q.y = T.a.y; r.q.z = T.a.z; S.made++; return r; }

  // in or out of the hole: u 0 = inside, 1 = at its mouth
  function mouth(r, u, q) { const h = r.end, T = r.T, e = u * u * (3 - 2 * u), A = h.out, n = along(T, h === T.a && r.dir > 0 || r.d < 0.5 ? 0.3 : T.len - 0.3), ax = h.kind === 'drain' ? n[0] - h.x : h.x - A[0], az = h.kind === 'drain' ? n[1] - h.z : h.z - A[2]; r.yaw = Math.atan2(ax, az); q.air = true; q.pose = PO.climb;
    if (h.kind === 'pipe') { const k = cl(u / 0.6), m = cl((u - 0.6) / 0.4), ex = A[0], ez = A[2]; q.x = ex + (h.x - ex) * m; q.z = ez + (h.z - ez) * m; q.y = A[1] + (h.y - 0.14 - A[1]) * k + 0.14 * Math.sin(m * Math.PI / 2); q.pitch = -1.35 * (1 - m); }        // up the wall's face from the pipe and over the edge
    else { q.x = A[0] + (h.x - A[0]) * e; q.z = A[2] + (h.z - A[2]) * e; q.y = A[1] + (h.y - A[1]) * (h.kind === 'drain' ? Math.min(1, u * 1.35) : e) + (h.kind === 'vent' ? 0.05 * Math.sin(Math.PI * u) : 0); q.pitch = h.kind === 'drain' ? -0.85 * (1 - e) : h.kind === 'vent' ? 0.5 * Math.sin(Math.PI * cl(u * 1.4 - 0.4)) : 0; }
    q.yaw = r.yaw; q.shk = u > 0.85 ? 1 : 0; }

  function update(dt, pos, night, min, rain, inside) {
    const mv = lp ? Math.hypot(pos.x - lp[0], pos.z - lp[1]) / Math.max(dt, 1e-3) : 0; if (dt > 0) lp = [pos.x, pos.z]; still = mv > 0.25 ? 0 : still + dt; const run = mv > 3.6;
    // ---- when
    const heavy = rain > 0.7; if (heavy && lastHeavy <= 0) lastHeavy = 90; if (!heavy) lastHeavy = Math.min(lastHeavy, 0); else lastHeavy = Math.max(0.01, lastHeavy - dt); const flood = heavy && lastHeavy > 1;      // the first minute and a half of a cloudburst
    const late = min > 22 * 60 || min < 300 ? 1 : 0.6, act = flood ? 1.6 : (night > 0.3 ? late * night : 0.04) * (rain > 0.15 ? 0.5 : 1), live = rats.reduce((n, r) => n + (r.st !== 'none' ? 1 : 0), 0);
    if (job) { const j = job.next(); if (j.done) { job = null; const T = j.value; if (T) { send(T, 0, 0.8 + rnd() * 2.2); if (rnd() < (T.eat ? 0.45 : 0.3)) { send(T, 0.9 + rnd() * 1.6, 0.2); if (rnd() < 0.3) send(T, 2.4 + rnd() * 2, 0.2); } wait = (28 + rnd() * 50) / act; } else { S.failed++; wait = 2.5 / Math.min(1, act * 4); } } }
    else if (inside || dt <= 0) { /* (they are out there without you) */ } else { wait = Math.min(wait, 85 / act) - dt; if (S.force || (wait <= 0 && !live)) { S.force = null; job = plan(pos, flood); } }
    // ---- each one
    for (const r of rats) { if (r.st === 'none') { if (r.on) { F.hide(r.i); r.on = false; } continue; } const q = r.q, T = r.T; r.t += dt; if (r.t < 0) { F.hide(r.i); continue; } r.on = true; q.air = false; q.hop = 0; q.pitch = 0; q.shk = 1; q.rate = 9; let hy = 0, hp = 0, pose = PO.stand; const jit = 0.035 * Math.sin(r.t * 47) * (Math.sin(r.t * 5.1) > -0.2 ? 1 : 0);     // the nose never rests
      const dx = pos.x - q.x, dz = pos.z - q.z, d = Math.hypot(dx, dz), lvl = Math.abs(pos.y - r.end.y) < 2.2, reach = run ? 7.5 : still > 3 ? 1.9 : 4.2, scare = !inside && lvl && d < reach || catNear(q.x, q.y, q.z, 3.2) || K.scared(q.x, q.y, q.z, 2.4);
      if (d > 60) { r.st = 'none'; F.hide(r.i); r.on = false; continue; }
      if (r.st === 'hole') {                                                    // first the head, a look, then out
        r.end = T.a; if (scare && r.u < 0.6) { r.u -= dt * 5; if (r.u <= 0) { r.st = 'none'; F.hide(r.i); r.on = false; wait = Math.min(wait, 14); continue; } } else if (r.u < 0.42) r.u = Math.min(0.42, r.u + dt * 1.1); else if ((r.hold -= dt) <= 0) r.u += dt * 2.6;
        mouth(r, cl(r.u), q); hy = r.u >= 0.42 && r.hold > 0 ? Math.sin(r.t * 2.3 + r.ph) * 0.6 : 0; hp = jit; pose = PO.climb; if (r.u >= 1) { r.st = 'go'; r.d = 0; }
      } else if (r.st === 'leave') { r.u -= dt * (r.fear ? 4.5 : 2.6); if (r.u <= 0) { r.st = 'none'; F.hide(r.i); r.on = false; continue; } mouth(r, cl(r.u), q); r.yaw += Math.PI; q.yaw = r.yaw; q.pitch = -q.pitch; pose = PO.climb;
      } else {
        // fright: a beat of stone stillness, then away toward the end that keeps clear of you
        if (scare && !r.fear) { const side = (s, e) => { let m = 9; for (let k = 0; k <= 6; k++) { const p = along(T, s + (e - s) * k / 6); m = Math.min(m, Math.hypot(p[0] - pos.x, p[1] - pos.z)); } return m * 2 - Math.abs(e - s) * 0.12; }; r.dir = side(r.d, T.len) >= side(r.d, 0) ? 1 : -1; r.fear = 1; r.stop = d > 2.2 && r.st !== 'eat' ? 0.25 + rnd() * 0.45 : 0; r.st = 'go'; r.frz = r.stop > 0; }
        let want = 0; const E = T.eat, eD = E ? E.d - r.k * 0.26 : 0;
        if (r.st === 'eat') { r.eatFor -= dt; const f = E.f; if (f && !f.gone) { f.eat += dt * 0.035; S.ate += dt; } const a = Math.atan2(E.x - q.x, E.z - q.z); r.yaw += cl(wrap(a - r.yaw) * 6, -5, 5) * dt; const look = Math.sin(r.t * 0.7 + r.ph) > 0.72; pose = look ? PO.up : PO.eat; q.rate = 7; hp = look ? jit : 0.05 * Math.sin(r.t * 24); hy = look ? Math.sin(r.t * 1.9) * 0.7 : 0; if (r.eatFor <= 0 || (f && (f.gone || f.eat >= 1))) { r.st = 'go'; r.next = 1.5; }
        } else {
          if (r.stop > 0) { r.stop -= dt; pose = r.frz ? PO.low : r.sn ? PO.up : PO.sniff; q.rate = r.frz ? 14 : 7; hy = r.frz ? 0 : Math.sin(r.t * 3.1 + r.ph) * 0.75; hp = r.frz ? 0 : jit * 1.6; if (r.stop <= 0) r.frz = false; }
          else { want = r.fear ? 3.3 : 1.25; const left = r.dir > 0 ? T.len - r.d : r.d; if (!r.fear) { if ((r.next -= r.v * dt) <= 0) { r.next = 1.6 + rnd() * 4; r.stop = 0.35 + rnd() * 1.5; r.sn = rnd() < 0.25; if (r.sn) r.stop += 0.9; } if (E && !r.ate && r.dir > 0 && eD - r.d < 0.5) want = Math.max(0.3, (eD - r.d) * 2.4); for (const w of rats) if (w !== r && w.T === T && w.st === 'go' && w.dir === r.dir && (w.d - r.d) * r.dir > 0 && (w.d - r.d) * r.dir < 0.36) want = 0; } want = Math.min(want, 0.7 + left * 3); pose = PO.run; }
          r.v += cl(want - r.v, -dt * (r.stop > 0 ? 14 : 9), dt * 8); if (r.v < 0.01) r.v = 0; r.d += r.v * r.dir * dt;
          if (E && !r.ate && !r.fear && r.dir > 0 && r.d >= eD - 0.01) { r.d = Math.max(0, eD); r.ate = true; r.st = 'eat'; r.v = 0; }
          const p = along(T, r.d), x = p[0], z = p[1], n = along(T, r.d + r.dir * 0.16), a = Math.atan2(n[0] - x, n[1] - z), end = r.d <= 0 && r.dir < 0 || r.d >= T.len && r.dir > 0; if (!end && r.v > 0.05) { const w = wrap(a - r.yaw); r.yaw += cl(w * 11, -13, 13) * dt; }
          const gy = q.gnd(x, z); q.x = x; q.z = z; q.y = q.y + (gy - q.y) * Math.min(1, dt * 16);
          if (end) { r.end = r.dir > 0 ? T.b : T.a; r.st = 'leave'; r.u = 1; } }
        const wag = r.v * 0.09 * Math.sin(r.t * 13); q.ts[0] = wag; q.ts[1] = wag * 0.8; q.ts[2] = 0.25 * Math.sin(r.t * 1.3 + r.ph) * (r.v > 0.3 ? 0.4 : 1); q.ts[3] = q.ts[2]; q.hop = r.v > 1.9 ? 0.012 * Math.abs(Math.sin(r.d * 22)) : 0; }
      r.hy += (cl(hy, -0.9, 0.9) - r.hy) * Math.min(1, dt * 8); q.hy = r.hy; q.hp = hp; q.eL = q.eR = r.frz ? 0.5 : 0.12 * Math.sin(r.t * 3.3 + r.ph); q.breath = Math.sin(r.t * 9) * 0.35; q.pose = pose; q.yaw = r.yaw; F.quad(r.i, q, dt); }
    F.end(pos.x, pos.z);
  }
  for (const r of rats) F.hide(r.i); F.end(0, 0);
  return { update, rats, S, homes: H, plan, free: o.free };
}

// the ways down: drains, barred vents, log stacks, outfalls
export function ratHomes(P, grates, vents, stacks, outs, groundAt) {
  const L = [], rail = P.CANAL; for (const g of grates) { const y = groundAt(g.x, g.z); L.push({ kind: 'drain', x: g.x, z: g.z, y, out: [g.x, y - 0.24, g.z] }); }
  for (const v of vents) if (v.kind === 0) { const x = v.o[0] + v.n[0] * 0.2, z = v.o[2] + v.n[2] * 0.2; L.push({ kind: 'vent', x, z, y: groundAt(x, z), out: [v.o[0] - v.n[0] * 0.28, v.y0 + 0.01, v.o[2] - v.n[2] * 0.28] }); }
  for (const t of stacks) { const nx = Math.sin(t.yaw), nz = Math.cos(t.yaw); for (const s of [-0.6, 0.6]) { const x = t.x + nx * 0.5 + nz * s, z = t.z + nz * 0.5 - nx * s; L.push({ kind: 'logs', x, z, y: groundAt(x, z), out: [t.x + nz * s, groundAt(x, z), t.z - nx * s] }); } }
  for (const q of outs) { const z = q.sd * (rail.water + 0.24); L.push({ kind: 'pipe', x: q.x, z, y: groundAt(q.x, z), out: [q.x, q.y - 0.05, q.sd * (rail.water - 0.05)] }); }
  return L;
}
