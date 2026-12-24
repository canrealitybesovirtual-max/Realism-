// Cendrevoir: life in the town (step 10c): flocks of feral pigeons on the squares, mallards on the canal (their bodies: fauna.mjs).
// The pigeons walk with planted feet and a head that holds still between steps, peck, preen, sit puffed up on the warm stone; come
// within a few metres (or run at them) and the flock bursts up with a clatter of wings, climbs to the chimneys round the square,
// sits out rain and night there and glides back down. Crumbs on the ground bring them walking (index.html LIFE.crumbs).
import { WATER } from './watersim.mjs';
import { fauna, COL } from './fauna.mjs';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = (a, b, k) => a + (b - a) * Math.min(1, k), PI = Math.PI;
export function makeLife(THREE, scene, P, T, groundY, sfx = {}, boats = []) {
  const K = fauna(THREE, scene);
  const spots = [{ c: [6, -56], r: 7, n: 16 }, { c: [68, -52], r: 8, n: 14 }, { c: [-37, -45], r: 3.5, n: 6 }];
  const N = spots.reduce((a, s) => a + s.n, 0), B = K.add('pigeon', N, { range: 110 });
  // no two alike: blue-grey with two bars, chequered, nearly black, rust red, pied; ground colour, dark colour, pattern (0 bars, 1 chequer, 2 pied)
  const COATS = [['#8b919c', '#33363d', 0], ['#868c97', '#30333a', 1], ['#9399a3', '#3a3d45', 0], ['#54575f', '#26282d', 1], ['#8b919c', '#33363d', 0], ['#98796c', '#6e4436', 0], ['#7d838e', '#2d3036', 2], ['#80868f', '#2e3138', 1], ['#a3a7ae', '#474b54', 0], ['#3d4047', '#202227', 0], ['#8a909b', '#33363d', 0]];
  // the ground under their feet, remembered in 12 cm squares (a ray a bird a frame would cost more than the birds)
  const seen = new Map(); let mem = 0; const g0 = (x, z) => { const k = Math.round(x * 8) * 4096 + Math.round(z * 8); let y = seen.get(k); if (y === undefined) { if (++mem > 9000) { seen.clear(); mem = 0; } y = groundY(Math.round(x * 8) / 8, Math.round(z * 8) / 8); seen.set(k, y); } return y; };
  const gnd = (x, z) => g0(x, z) + (K.snow ? K.snow(x, z) * 0.7 : 0);
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const birds = [], crumbs = []; let tick = 0;
  // where a flock flies to: the ridges near by, a place every 30 cm or so (they sit in a loose row), clear of the chimneys
  const rows = c => { const L = [];
    for (const r of T.roofs ?? []) { if (r.type !== 'gable' && r.type !== 'gableFront') continue; const g = r.type === 'gable', [a0, a1, b0, b1] = r.rect, lo = (g ? a0 : -b1) + 0.7, hi = (g ? a1 : -b0) - 0.7, m = (b0 + b1) / 2, S = [];
      const sg = g ? 1 : -1, W = f => g ? [f, m] : [0, sg * f], ax = g ? r.u : r.v, px = r.c[0] + r.u[0] * W(0)[0] + r.v[0] * W(0)[1], pz = r.c[1] + r.u[1] * W(0)[0] + r.v[1] * W(0)[1];
      if (Math.hypot(px - c[0], pz - c[1]) > 42) continue;
      for (let f = lo; f < hi; f += 0.26 + rnd() * 0.22) { const [a, b] = W(f); if (r.chim.some(k => Math.abs(k[0] - a) < 1 && Math.abs(k[1] - b) < 1.2)) continue; S.push([r.c[0] + r.u[0] * a + r.v[0] * b, r.e + r.rise + r.tv + 0.1, r.c[1] + r.u[1] * a + r.v[1] * b, Math.atan2(ax[1], -ax[0])]); }
      if (S.length > 4) L.push(S); }
    return L.length ? L : [Array.from({ length: 16 }, (_, k) => [c[0] + k * 0.3, 12, c[1], 0])]; };
  for (const s of spots) {
    s.rows = rows(s.c); s.flock = [];
    for (let k = 0; k < s.n; k++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * s.r, x = s.c[0] + Math.cos(a) * r, z = s.c[1] + Math.sin(a) * r, i = birds.length, C = COATS[(i * 7 + (i >> 3)) % COATS.length];
      const b = { i, s, x, y: groundY(x, z), z, yaw: rnd() * 6.28, turn: 0, st: 'ground', t: rnd() * 3, peck: 0, walk: 0, sit: 0, preen: 0, v: 0, vx: 0, vy: 0, vz: 0, tgt: [0, 0, 0], ph: rnd() * 6, on: 0, dn: 0, cr: 0, hy: 0, lk: 0, lt: rnd() * 3, op: 0, food: null, tries: 0,
        q: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sc: 0.93 + rnd() * 0.14, nk: [0, 0, 0, 0, 0], hy: 0, hr: 0, hz: 0, open: 0, f1: 0, f2: 0, tw: 0, fan: 0, tail: 0, legs: 0, crouch: 0, air: false, trail: 1, gnd } };
      B.color(i, COL(C[0]), COL(C[1]), 1 + i * 1.7, C[2]); birds.push(b); s.flock.push(b);
    }
  }
  function scare(s, px, pz) {                                  // the whole flock goes up
    if (s.flock.every(b => b.st !== 'ground')) return;
    sfx.flutter?.(s.c[0], s.c[1]); let li = Math.floor(rnd() * s.rows.length), si = Math.floor(rnd() * Math.max(1, s.rows[li].length - 12));
    for (const b of s.flock) {
      if (b.st !== 'ground') continue;
      if (si >= s.rows[li].length) { li = (li + 1) % s.rows.length; si = 0; } const p = s.rows[li][si++], dx = b.x - px, dz = b.z - pz, l = Math.hypot(dx, dz) || 1;
      b.st = 'up'; b.wait = 0.03 + l * 0.05 + rnd() * 0.12; b.tgt[0] = p[0]; b.tgt[1] = p[1]; b.tgt[2] = p[2]; b.face = p[3] + (rnd() < 0.7 ? 0 : PI) + (rnd() - 0.5) * 0.7; b.vx = dx / l * 2.2; b.vz = dz / l * 2.2; b.vy = 3.4 + rnd() * 1.4; b.t = 0; b.food = null; b.sit = b.preen = b.peck = 0; b.cr = 0;
    }
  }
  const free = (b, x, z) => Math.abs(g0(x, z) - b.y) < 0.2 && Math.hypot(x - b.s.c[0], z - b.s.c[1]) < b.s.r + (b.food ? 12 : 0.6);
  function ground(b, dt) {                                      // walk with its nose ahead, peck, preen, sit down for a while
    const q = b.q; let want = 0, ty = null; b.lt -= dt;
    if (b.food) { const f = b.food; if (f.gone) b.food = null; else { const dx = f.x + Math.cos(b.i * 2.4) * 0.1 - b.x, dz = f.z + Math.sin(b.i * 2.4) * 0.1 - b.z, d = Math.hypot(dx, dz); b.sit = b.preen = 0; ty = Math.atan2(dx, dz); if (d > 0.13) { want = Math.min(0.75, 0.25 + d * 0.4); if (b.peck > 0) b.peck = 0; } else if (b.peck <= 0) { b.peck = 0.42; f.eat += 0.012; } } }
    else if (b.sit > 0) { b.sit -= dt; } else if (b.preen > 0) b.preen -= dt;
    else { if (b.walk > 0) { b.walk -= dt; want = 0.32; } else if (b.peck <= 0 && rnd() < dt * 0.55) { const r = rnd(); if (r < 0.06) b.sit = 14 + rnd() * 40; else if (r < 0.14) b.preen = 2.5 + rnd() * 4; else { b.walk = 0.6 + rnd() * 2.4; b.turn = b.yaw + (rnd() - 0.5) * 2.4; } }
      if (b.peck <= 0 && rnd() < dt * (b.walk > 0 ? 0.5 : 1.1)) b.peck = 0.42; ty = b.turn; }
    if (b.peck > 0) { b.peck -= dt; want = b.food ? want : 0; }
    if (ty !== null && b.sit <= 0) { const d = wrap(ty - b.yaw), w = Math.max(-1, Math.min(1, d * 3)) * (want > 0 ? 2.6 : 1.2); if (Math.abs(d) > 0.05) b.yaw += w * dt; }
    b.v = ease(b.v, want, dt * 7); const nx = b.x + Math.sin(b.yaw) * 0.16, nz = b.z + Math.cos(b.yaw) * 0.16;
    if (b.v > 0.02) { if (free(b, nx, nz)) { b.x += Math.sin(b.yaw) * b.v * dt; b.z += Math.cos(b.yaw) * b.v * dt; b.tries = 0; } else { b.v = 0; b.turn = Math.atan2(b.s.c[0] - b.x, b.s.c[1] - b.z) + (b.tries++ > 3 ? 1.6 : 0); if (b.food && b.tries > 60) { b.food = null; b.tries = 0; } } }
    for (const o of b.s.flock) if (o !== b && o.st === 'ground') { const ax = b.x - o.x, az = b.z - o.z, a = Math.hypot(ax, az); if (a < 0.2 && a > 1e-3) { const k = (0.2 - a) * Math.min(1, dt * 4), mx = b.x + ax / a * k, mz = b.z + az / a * k; if (Math.abs(g0(mx, mz) - b.y) < 0.2) { b.x = mx; b.z = mz; } } }
    b.y = ease(b.y, g0(b.x, b.z), dt * 14); q.y = b.y + (K.snow ? K.snow(b.x, b.z) * 0.7 : 0);
  }
  function fly(b, dt) {                                         // up steeply and across, then down; high over the eaves until it is near
    const q = b.q, [tx, ty, tz] = b.tgt, dx = tx - b.x, dz = tz - b.z, hd = Math.hypot(dx, dz), up = b.st === 'up', yw = up ? ty + Math.min(1.2, hd * 0.25) : ty + Math.min(Math.max(1, b.from - ty + 0.8), hd * 0.85), dy = yw - b.y, l = Math.hypot(hd, ty - b.y);
    const vh = Math.min(8.5, hd * 1.6 + 0.12) * (up ? Math.min(1, 0.25 + b.t * 0.6) : 1), k = Math.min(1, dt * (2.4 + 9 * Math.max(0, 1 - l / 3) * (b.t > 1 ? 1 : 0))), h = hd || 1; b.vx += (dx / h * vh - b.vx) * k; b.vz += (dz / h * vh - b.vz) * k; b.vy += (Math.max(-3.6, Math.min(up ? 4.6 : 2, dy * 2.2 + (up && hd > 3 ? 0.6 : 0))) - b.vy) * Math.min(1, dt * 4);
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const v = Math.hypot(b.vx, b.vz); if (v > 0.35) { const d = wrap(Math.atan2(b.vx, b.vz) - b.yaw), w = d * Math.min(1, dt * 6); b.yaw += w; b.bank = ease(b.bank ?? 0, Math.max(-0.7, Math.min(0.7, -w / Math.max(dt, 1e-3) * 0.25)), dt * 5); }
    const land = Math.max(0, 1 - l / 1.9) * (b.t > 1 ? 1 : 0), glide = !up && l > 5 && b.vy < -0.4 && Math.sin(b.t * 0.9 + b.ph) > -0.35; b.gl = ease(b.gl ?? 0, glide ? 1 : 0, dt * 5);
    const w = b.t * (up && b.t < 1.4 ? 56 : 44) + b.ph, a = 1 - b.gl; q.f1 = Math.sin(w) * (0.95 - 0.25 * land) * a + 0.12 + 0.42 * b.gl; q.f2 = Math.sin(w - 0.9) * 0.45 * a - 0.1 * b.gl; q.tw = Math.cos(w) * -0.25 * a; q.pitch = ease(q.pitch, 0.34 - Math.max(-0.5, Math.min(0.75, b.vy * 0.13)) * (b.gl > 0.5 ? 0.3 : 1) - land * 0.85, dt * 9); q.roll = b.bank ?? 0; q.fan = ease(q.fan, up && b.t < 0.9 ? 0.8 : land, dt * 8); q.tail = land * 0.5; q.legs = land > 0.35 ? 0 : 1; q.air = true; q.open = ease(q.open, 1, dt * 14);
    const st = 1 - land * 0.6; q.nk[0] = 0.5 * st; q.nk[1] = 0.2; q.nk[2] = 0; q.nk[3] = -0.2; q.nk[4] = -0.35 - 0.4 * st; q.hy = q.hr = q.hz = q.crouch = 0; q.y = b.y;
    if (l < 0.12 || (l < 0.35 && b.t > 25)) { b.x = tx; b.y = ty; b.z = tz; b.v = b.vx = b.vy = b.vz = 0; b.st = up ? 'perch' : 'ground'; b.t = 0; b.turn = b.yaw; b.walk = 0; b.wait = 18 + rnd() * 25; b.B = undefined; }
  }
  function update(dt, pos, running, rain = 0) {               // rain 0..1: they sit out anything more than a drizzle up on the chimneys
    if ((tick -= dt) < 0) { tick = 0.6; crumbs.length = 0; api.crumbs?.(crumbs); for (const f of crumbs) if (!f.gone) for (const s of spots) { if (Math.hypot(f.x - s.c[0], f.z - s.c[1]) > s.r + 10) continue; for (const b of s.flock) if (b.st === 'ground' && !b.food && Math.abs(f.y - b.y) < 0.4 && Math.hypot(f.x - b.x, f.z - b.z) < 13 && rnd() < 0.4 && s.flock.filter(o => o.food === f).length < 9) b.food = f; } }
    for (const s of spots) {
      if (rain > 0.25 && s.flock.some(b => b.st === 'ground')) scare(s, s.c[0], s.c[1]);
      const d = Math.hypot(pos.x - s.c[0], pos.z - s.c[1]);
      if (d < s.r + 18) for (const b of s.flock) if (b.st === 'ground' && Math.hypot(pos.x - b.x, pos.z - b.z) < (running ? 6 : b.food ? 1.4 : 3.2) && Math.abs(pos.y - b.y) < 2.5) { scare(s, pos.x, pos.z); break; }
      if (sfx.coo && d < 14 && rnd() < dt * 0.15 && s.flock.some(b => b.st === 'ground')) sfx.coo(s.c[0], s.c[1]);
    }
    for (const b of birds) {
      b.t += dt; const q = b.q;
      if (b.st === 'up' && (b.wait -= dt) > 0) { b.t = 0; q.crouch = 0.45; }                                           // a crouch, then off the ground
      else if (b.st === 'up' || b.st === 'home') fly(b, dt);
      else {
        if (b.st === 'ground') ground(b, dt);
        else { b.v = 0; q.y = b.y; if (b.st === 'perch') { const d = wrap(b.face - b.yaw); b.yaw += Math.max(-2, Math.min(2, d * 3)) * dt; } if (b.t > b.wait && rain < 0.12) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * b.s.r * 0.8, x = b.s.c[0] + Math.cos(a) * r, z = b.s.c[1] + Math.sin(a) * r, y = g0(x, z); if (Math.abs(y - g0(b.s.c[0], b.s.c[1])) < 0.2) { b.st = 'home'; b.from = b.y; b.tgt[0] = x; b.tgt[1] = y + (K.snow ? K.snow(x, z) * 0.7 : 0); b.tgt[2] = z; b.t = 0; b.vy = 1.4; b.vx = Math.sin(b.yaw) * 0.5; b.vz = Math.cos(b.yaw) * 0.5; } } if (b.preen > 0) b.preen -= dt; else if (rnd() < dt * 0.04) b.preen = 3 + rnd() * 3; }
        if (b.st !== 'home') { // standing: the head bobs with the steps, dips to peck, turns back to preen, sinks into the breast
          const low = b.sit > 0 || (b.st === 'perch' && rain > 0.25) ? 1 : 0, pk = b.peck > 0 ? Math.sin(Math.min(1, (0.42 - b.peck) / 0.42) * PI) : 0, pr = b.preen > 0 ? 1 : 0; b.dn = ease(b.dn, pk, dt * 22); b.cr = ease(b.cr, low, dt * 3); b.pr = ease(b.pr ?? 0, pr, dt * 5);
          if (b.lt < 0) { b.lt = 0.5 + rnd() * 2.4; b.lk = (rnd() - 0.5) * (low ? 0.8 : 1.7); } b.hy = ease(b.hy, b.peck > 0 ? 0 : b.lk, dt * 12);
          const u = (B.A[b.i].ph * 2) % 1, A = Math.min(1, b.v * 4) * 0.021, D = b.dn, C = b.cr, R = b.pr, e = 1 - D; q.hz = A * (u < 0.62 ? 0.5 - u / 0.62 : (u - 0.62) / 0.38 - 0.5) * e; q.pitch = ease(q.pitch, 0.78 * D + 0.05 * C, dt * 20); q.crouch = 0.1 * D + 0.6 * C; q.roll = ease(q.roll, 0, dt * 8);
          q.nk[0] = 0.62 * D - 0.5 * C * e - 0.25 * R; q.nk[1] = 0.32 * D - 0.1 * C * e - 0.35 * R; q.nk[2] = 0.12 * D + 0.5 * C * e; q.nk[3] = 0.2 * C * e + 0.4 * R; q.nk[4] = -0.12 * C * e + 0.55 * R + 0.12 * R * Math.sin(b.t * 13); q.hy = b.hy * (1 - R) + R * (b.i % 2 ? 2.3 : -2.3); q.hr = 0; q.open = ease(q.open, 0, dt * 9); q.f1 = ease(q.f1, 0.3, dt * 9); q.f2 = ease(q.f2, 0, dt * 9); q.fan = ease(q.fan, 0, dt * 7); q.tail = 0; q.legs = 0; q.air = false; q.gnd = b.st === 'ground' ? gnd : null; }
      }
      q.x = b.x; q.z = b.z; q.yaw = b.yaw; q.sy = q.air ? b.y - 9 : undefined; q.shk = q.air ? 0 : 1; B.bird(b.i, q, dt);
    }
    B.end(pos.x, pos.z);
    ducks.update(dt, pos, running, rain);
  }
  const ducks = makeDucks(THREE, scene, P, K, sfx, boats);
  const api = { update, birds, ducks: ducks.list, freeze: ducks.freeze, crumbs: null }; return api;
}

// ------------------------------------------------ ducks on the canal (step 8b)
// Mallards in pairs and small parties. They paddle about their stretch of the canal leaving a V of ripples, stop to preen, up-end to
// dabble (tail in the air), and quack; after dark they sleep with the bill in the back feathers. Come down onto the wharf near them
// and they paddle off; come close (or run) and they splash up and fly low along the canal, landing again 30-50 m on.
function makeDucks(THREE, scene, P, K, sfx, boats) {
  const Y = P.CANAL.yWater, X0 = P.CANAL.wharfX[0] + 4, X1 = P.CANAL.wharfX[1] - 2, ZM = P.CANAL.water - 0.8;
  // the party: who swims where
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const parties = [[-86, ['drake', 'hen']], [-48, ['drake', 'hen', 'hen']], [-6, ['drake', 'hen']], [30, ['drake', 'drake', 'hen', 'hen']], [70, ['hen', 'drake']]];
  const list = [];
  for (const [hx, ks] of parties) ks.forEach((k, j) => list.push({ k, hx, x: hx + j * 0.7 - 0.5, z: (rnd() - 0.5) * 4, y: Y, yaw: rnd() * 6.28, sp: 0, st: 'swim', t: rnd() * 5, tgt: null, dab: 0, preen: 0, ph: rnd() * 6, vy: 0, size: (k === 'drake' ? 1.0 : 0.92) * (0.96 + rnd() * 0.08), lead: j, up: 0, pr: 0, sl: 0,
    q: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sc: 1, nk: [0, 0, 0, 0, 0], hy: 0, hr: 0, open: 0, f1: 0, f2: 0, tw: 0, fan: 0, legs: 3, air: true, shk: 0 } }));
  const count = { drake: list.filter(d => d.k === 'drake').length, hen: list.filter(d => d.k === 'hen').length }, S = { drake: K.add('drake', count.drake, { shadow: false, range: 140 }), hen: K.add('hen', count.hen, { shadow: false, range: 140 }) };
  { const n = { drake: 0, hen: 0 }, HC = [['#8a6c4a', '#33241a'], ['#7d6142', '#2c1f17'], ['#97795a', '#3d2b1f']], DC = [['#a3a09a', '#5a4c42'], ['#9b9892', '#52463d'], ['#aba8a1', '#61534a']]; list.forEach((d, j) => { d.i = n[d.k]++; d.j = j; const c = (d.k === 'hen' ? HC : DC)[d.i % 3]; S[d.k].color(d.i, COL(c[0]), COL(c[1]), 1 + j * 3.1, 0); }); }
  // the wake: a soft V of two ripple lines behind each duck, scaled by its speed
  const wakeTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const cx = cv.getContext('2d'), im = cx.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const u = (x - 32) / 32, v = y / 63, arm = Math.abs(Math.abs(u) - v * 0.62), a = Math.max(0, 1 - arm * 14) * (1 - v) * Math.min(1, v * 6) + Math.max(0, 1 - Math.abs(Math.abs(u) - v * 0.62 + 0.12) * 20) * (1 - v) * 0.45 * Math.min(1, v * 4);
      im.data.set([235, 240, 242, Math.min(255, a * 200)], (y * 64 + x) * 4);
    }
    cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const wakes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, opacity: 0.55 }), list.length);
  wakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); wakes.frustumCulled = false; wakes.renderOrder = 3; scene.add(wakes);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const clampX = x => Math.max(X0, Math.min(X1, x)), clampZ = z => Math.max(-ZM, Math.min(ZM, z));
  // frozen over (snow.mjs): they all crowd into the one hole they keep open
  const HOLE = [-6, 0.6], inHole = () => { const a = rnd() * 6.28, q = 2.7 * Math.sqrt(rnd()); return [HOLE[0] + Math.cos(a) * q, HOLE[1] + Math.sin(a) * q]; }; let hole = false;
  const freeze = on => { if (on !== hole) { hole = on; for (const d of list) { d.feed = null; d.wait = 0; if (on) { [d.x, d.z] = inHole(); d.st = 'swim'; d.y = Y; d.vy = 0; } d.tgt = null; } } return HOLE; };
  function update(dt, pos, running, rain = 0) {
    for (const d of list) {
      d.t += dt;
      const dx = d.x - pos.x, dz = d.z - pos.z, dh = Math.hypot(dx, dz), near = Math.hypot(dh, (pos.y - Y) * 0.8);
      if (d.st === 'swim' || d.st === 'flee') {
        if (d.feed?.gone) { d.feed = null; d.tgt = null; }
        if (d.feed && near < 0.9) d.feed = null;
        const bold = d.feed ? 0.4 : 1;                                   // bread on the water: they come closer than they like
        if (near < 2.3 * bold || (running && near < 6 * bold)) {                      // splash up and away along the canal
          const dir = Math.sign(dx) || (rnd() < 0.5 ? -1 : 1), go = 30 + rnd() * 20;
          let tx = clampX(d.x + dir * go); if (Math.abs(tx - d.x) < 12) tx = clampX(d.x - dir * go);
          d.st = 'fly'; d.tgt = hole ? inHole() : [tx, clampZ((rnd() - 0.5) * 5)]; d.vy = 2.4; d.t = 0; d.dab = d.preen = 0; sfx.splash?.(d.x, d.z, 1); if (rnd() < 0.7) sfx.quack?.(d.x, d.z, d.k);
        } else if (near < 5.5 * bold && !hole) { d.st = 'flee'; d.tgt = [clampX(d.x + dx / dh * 6), clampZ(d.z + dz / dh * 3 - Math.sign(pos.z) * 2)]; d.dab = d.preen = 0; }
        else if (d.st === 'flee' && near > 8) d.st = 'swim';
        if (!d.tgt || (d.st === 'swim' && Math.hypot(d.tgt[0] - d.x, d.tgt[1] - d.z) < 0.4)) {          // a new spot on its stretch, or a rest
          if (d.tgt && rnd() < 0.6) { d.wait = rain > 0.95 ? 40 + rnd() * 90 : 2 + rnd() * 7; if (rain > 0.95) ; else if (rnd() < 0.45) d.dab = 2 + rnd() * 3; else if (rnd() < 0.5) d.preen = 3 + rnd() * 4; }
          const lead = list.find(o => o.hx === d.hx && o.lead === 0);
          d.tgt = d.lead && lead !== d ? [clampX(lead.x + (rnd() - 0.5) * 2.5), clampZ(lead.z + (rnd() - 0.5) * 2)] : hole ? inHole() : [clampX(d.hx + (rnd() - 0.5) * 40), clampZ((rnd() - 0.5) * 7)]; if (hole) d.tgt = inHole();
        }
        // bread: each to its own side of it, bill in (afloat.mjs hands out the sides); no two in one place
        let peck = false, hold = false; if (d.feed && d.st === 'swim') { const tx = d.feed.x + Math.cos(d.fa) * 0.52, tz = d.feed.z + Math.sin(d.fa) * 0.52, l = Math.hypot(tx - d.x, tz - d.z); d.wait = d.dab = d.preen = 0; d.tgt ??= [0, 0]; if (l > (d.hd ? 0.32 : 0.16)) { d.hd = false; d.tgt[0] = clampX(tx); d.tgt[1] = clampZ(tz); } else { hold = d.hd = true; d.tgt[0] = d.feed.x; d.tgt[1] = d.feed.z; if (Math.sin(d.yaw) * (d.x - d.feed.x) + Math.cos(d.yaw) * (d.z - d.feed.z) > 0.8 * Math.hypot(d.x - d.feed.x, d.z - d.feed.z)) { peck = true; d.feed.eat += dt * 0.03; if (rnd() < dt * 1.5) sfx.ring?.(d.feed.x, d.feed.z); } }
          for (const q of list) if (q !== d && q.st !== 'fly') { const ax = d.x - q.x, az = d.z - q.z, a = Math.hypot(ax, az); if (a < 0.42 && a > 1e-3) { d.x += ax / a * (0.42 - a) * Math.min(1, dt * 5); d.z += az / a * (0.42 - a) * Math.min(1, dt * 5); } } }
        d.peck = (d.peck ?? 0) + ((peck ? 1 : 0) - (d.peck ?? 0)) * Math.min(1, dt * 5);
        const want = hold ? 0 : d.feed && d.st === 'swim' ? 0.75 : d.st === 'flee' ? 1.1 : d.wait > 0 || d.dab > 0 || d.preen > 0 ? 0 : 0.38;
        if (d.wait > 0) d.wait -= dt; if (d.dab > 0) d.dab -= dt; if (d.preen > 0) d.preen -= dt;
        const ty = Math.atan2(-(d.tgt[0] - d.x), -(d.tgt[1] - d.z)); let da = ((ty - d.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
        if (want > 0 || hold) d.yaw += Math.max(-1, Math.min(1, da)) * dt * 2.2;
        d.sp += (want * Math.max(0, Math.cos(da)) - d.sp) * Math.min(1, dt * 1.8);
        d.x = clampX(d.x - Math.sin(d.yaw) * d.sp * dt); d.z = clampZ(d.z - Math.cos(d.yaw) * d.sp * dt); d.y = Y;
        for (const b of boats) {                                          // keep clear of the boats' hulls
          const c = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = (d.x - b.x) * c - (d.z - b.z) * sn, lz = (d.x - b.x) * sn + (d.z - b.z) * c, hx = b.len / 2 + 0.35, hz = b.beam / 2 + 0.3;
          if (Math.abs(lx) < hx && Math.abs(lz) < hz) { const nz = (lz >= 0 ? 1 : -1) * hz, wx = b.x + lx * c + nz * sn, wz = b.z - lx * sn + nz * c;
            if (Math.abs(wz) <= ZM) { d.x = wx; d.z = wz; } else { d.x = clampX(b.x + Math.sign(lx || 1) * (hx + 0.1) * c); } }
        }
        if (d.st === 'swim' && rnd() < dt * 0.012) sfx.quack?.(d.x, d.z, d.k);
      } else if (d.st === 'fly') {                                         // low over the water, wings beating; glide in, splash down
        const ex = d.tgt[0] - d.x, ez = d.tgt[1] - d.z, l = Math.hypot(ex, ez), cruise = Y + (boats.some(b => Math.abs(d.x - b.x) < b.len / 2 + 4 && Math.abs(d.z - b.z) < b.beam / 2 + 1.2) ? 2.95 : 1.6);
        const hs = Math.min(9, 2 + d.t * 9, l * 1.2 + 1.5); d.yaw += wrap(Math.atan2(-ex, -ez) - d.yaw) * Math.min(1, dt * 7);
        d.x += ex / (l || 1) * hs * dt; d.z += ez / (l || 1) * hs * dt;
        const ty = l > 6 ? cruise : Y + (l / 6) * 1.6; d.vy += ((ty - d.y) * 3 - d.vy) * Math.min(1, dt * 4); d.y += d.vy * dt;
        d.sp = hs;
        if (l < 0.3) { d.st = 'swim'; d.y = Y; d.sp = 0.6; d.t = 0; d.tgt = null; d.wait = 1.5; sfx.splash?.(d.x, d.z, 0.6); }
      }
      // pose
      const q = d.q, fly = d.st === 'fly', kd = Math.min(1, dt * 6), night = rain > 0.95 && !fly && d.wait > 0 && !(d.feed) ? 1 : 0, bob = fly ? 0 : Math.sin(d.t * 1.9 + d.ph) * 0.006; d.up = ease(d.up, d.dab > 0 && !fly ? 1 : 0, dt * 4.5); d.pr = ease(d.pr, d.preen > 0 && !fly ? 1 : 0, dt * 4); d.sl = ease(d.sl, night, dt * 1.5);
      const u = d.up, r = Math.max(d.pr, d.sl), land = fly ? Math.max(0, 1 - Math.hypot(d.tgt[0] - d.x, d.tgt[1] - d.z) / 4) : 0, pk = d.peck > 0.02 ? d.peck * Math.max(0, Math.sin(d.t * 7 + d.ph)) : 0; q.sc = d.size;
      q.x = d.x; q.z = d.z; q.y = d.y + bob + u * 0.015 + (fly ? 0 : WATER.h(d.x, d.z)); q.yaw = d.yaw + PI; q.pitch = ease(q.pitch, fly ? -0.02 - Math.max(-0.35, Math.min(0.6, d.vy * 0.14)) - land * 0.5 : u * (1.32 + 0.08 * Math.sin(d.t * 5)) + Math.sin(d.t * 1.3 + d.ph) * 0.025, dt * 8); q.roll = Math.sin(d.t * 1.1 + d.ph) * 0.03 + (u > 0.5 ? Math.sin(d.t * 6.3) * 0.06 : 0);
      const look = Math.sin(d.t * 0.7 + d.ph) * 0.45 * (1 - u) * (1 - r), n = q.nk, sv = Math.min(1, d.sp) * (fly ? 0 : 0.12) * Math.sin(d.t * 9);
      const t0 = fly ? 0.75 - 0.3 * land : 0.3 * u - 0.4 * r + pk * 0.75 + sv, t1 = fly ? 0.35 : 0.2 * u - 0.5 * r + pk * 0.4, t2 = fly ? 0.1 : 0, t3 = fly ? -0.1 : 0.5 * r, t4 = fly ? -0.95 : 0.35 * r + pk * 0.25 - sv + (d.pr > 0.5 && !night ? 0.12 * Math.sin(d.t * 12) : 0); n[0] = ease(n[0], t0, kd * 2); n[1] = ease(n[1], t1, kd * 2); n[2] = ease(n[2], t2, kd); n[3] = ease(n[3], t3, kd); n[4] = ease(n[4], t4, kd * 2); q.hy = ease(q.hy, fly ? 0 : look + r * (d.i % 2 ? 2.7 : -2.7), kd);
      q.open = ease(q.open, fly ? 1 : 0, dt * (fly ? 14 : 6)); const w = d.t * 40 + d.ph; q.f1 = fly ? Math.sin(w) * 0.72 + 0.14 : ease(q.f1, 0.5, dt * 5); q.f2 = fly ? Math.sin(w - 0.9) * 0.35 : ease(q.f2, 0, dt * 5); q.tw = fly ? Math.cos(w) * -0.2 : 0; q.fan = land; q.legs = fly ? 1 : 3; S[d.k].bird(d.i, q, dt);
      const wk = fly ? 0 : Math.min(1, d.sp / 0.9);
      Q.setFromAxisAngle(V.set(0, 1, 0), d.yaw); Sc.set(0.35 + wk * 1.4, 1, 0.3 + wk * 2.6 * (1 - 0.4 * WATER.k(d.x))); V.set(d.x, Y + 0.012 + WATER.h(d.x, d.z), d.z); wakes.setMatrixAt(d.j, M4.compose(V, Q, Sc.multiplyScalar(wk > 0.05 ? 1 : 0)));
    }
    S.drake.end(pos.x, pos.z); S.hen.end(pos.x, pos.z);
    wakes.instanceMatrix.needsUpdate = true;
  }
  return { update, list, freeze };
}
