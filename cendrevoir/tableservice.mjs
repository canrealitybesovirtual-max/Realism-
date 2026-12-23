// Cendrevoir: served at the table. Sit down at a cafe, restaurant, tea room or bar table (or on its terrace) in opening
// hours and its menu opens there, only what one eats and drinks at the table; what you order is paid from the wallet and
// set down in front of you a moment later: food in the middle, drinks to the right. Whatever the last guests left standing
// on that spot is cleared first. Look at a glass or a plate and click (A in the headset, the button on a phone) for a sip
// or a bite: it comes up, and goes back to its place on the table. Leave, and the table is cleared after you. At night and
// out of hours you just sit. Models, bites and leftovers: useitems.mjs, goods.mjs; where a plate can stand: surfaces.mjs.
import { specOf, finished, title, lies } from './goods.mjs';

// who serves at the table; what is only sold over the counter there (boxes and bars to take away)
export const SERVED = { cafe: null, brasserie: null, salon: null, winstub: null, velours: null, cercle: null, orangerie: null, creperie: null, chocolatier: /\d+ ?G$|TABLETTE|MENDIANTS|ORANGETTES/, glacier: null, patisserie: /\d+ ?G$|X6|KOUGLOF/, barport: null, petitdej: null, pizzeria: null, grandval: null };
export const servedRow = (shop, from, r) => { const u = specOf({ n: r.n, from }).use; return (u === 'eat' || u === 'drink') && !SERVED[shop]?.test(r.n); };

export function makeTableService(THREE, o) {
  const { P, T, PL, SHOP, ITEMS, SEATS, say } = o, xrOn = () => o.renderer.xr.isPresenting, key = () => xrOn() ? 'trigger' : o.touch ? 'USE' : 'E';
  const S = { shop: null, sh: null, table: null, menuT: 0, queue: [], tables: [], sip: null, near: null, shut: 0 }, SU = ITEMS.SURF, title1 = it => title(it);
  const spot = new THREE.Vector3();
  // ------------------------------------------------ the table in front of a seat: its top, found on the drawn triangles
  // (the level most of the points in front of you meet, under whatever stands on it)
  function tableOf(q) {
    const [x, , z] = [q.s.x, 0, q.s.z], [fx, fz] = q.face, y = q.s.y, H = new Map(); SU.scan(PL.pos, true);
    for (const d of [0.34, 0.42, 0.5, 0.58, 0.68]) for (const l of [-0.22, -0.11, 0, 0.11, 0.22]) {
      const X = x + fx * d - fz * l, Z = z + fz * d + fx * l; let Y = y + 1.3;
      for (let k = 0; k < 7; k++) { const h = SU.ray(X, Y, Z, 0, -1, 0, Y - y - 0.36); if (!h) break; const t = Y - h.t, n = SU.C.N[h.i * 3 + 1]; if (Math.abs(n) > 0.95) { const r = Math.round((t - y) * 125); H.set(r, (H.get(r) ?? 0) + 1); } Y = t - 0.002; }
    }
    let best = null, bn = 0; for (const [r, n] of H) { const m = n + (H.get(r - 1) ?? 0) + (H.get(r + 1) ?? 0); if (r / 125 < 0.4 || r / 125 > 1.16) continue; if (m > bn || m === bn && r < best) { bn = m; best = r; } }
    if (best === null || bn < 5) return null;
    const top = y + best / 125; return { x, z, fx, fz, y, top, I: o.roomOf(x, y + 0.5, z), items: [], gone: [], away: 0, shop: q.shop, seat: q.seat };
  }
  // where on it: food in front of you, a glass or a cup to the right, further ones round them
  const cand = (drink) => drink ? [[0.5, 0.2], [0.42, 0.24], [0.56, 0.12], [0.5, -0.2], [0.6, 0.24], [0.42, -0.24], [0.56, -0.1], [0.62, 0], [0.36, 0.28], [0.36, -0.28], [0.44, 0], [0.7, 0.15], [0.7, -0.15]] : [[0.44, 0], [0.47, 0], [0.41, 0], [0.5, 0], [0.46, -0.08], [0.46, 0.08], [0.46, -0.18], [0.46, 0.18], [0.55, 0], [0.46, -0.28], [0.46, 0.28], [0.62, 0], [0.62, -0.2], [0.62, 0.2]];
  // stands there without falling off the edge or into another plate (the last guests' things do not count: they are cleared)
  function place(t, it) {
    const B = ITEMS.made(it, lies(it) ? 'l' : '').box, hx = (B[3] - B[0]) / 2, hz = (B[5] - B[2]) / 2, h = B[4], yaw = Math.atan2(-t.fx, -t.fz), cx = (B[0] + B[3]) / 2, cz = (B[2] + B[5]) / 2, c = Math.cos(yaw), s = Math.sin(yaw), drink = specOf(it).use === 'drink';
    for (const slack of [0.92, 0.7]) for (const [d, l] of cand(drink)) {
      const X = t.x + t.fx * d - t.fz * l, Z = t.z + t.fz * d + t.fx * l; let ok = true, up = t.top;
      for (let i = -1; i < 2 && ok; i++) for (let j = -1; j < 2 && ok; j++) { const dx = i * hx * slack, dz = j * hz * slack; const y = carries(X + dx * c + dz * s, Z - dx * s + dz * c, t.top, t.I ? 0.0055 : 0.0105); ok = y !== null; if (ok && !t.I) up = Math.max(up, y); }
      if (!ok) continue;
      let clash = false; for (const w of [...ITEMS.S.put, ...S.queue.map(q => q.w)]) { if (Math.abs(w.at[1] - t.top) > 0.3 || Math.hypot(w.at[0] - X, w.at[2] - Z) > 0.7) continue; const b = ITEMS.boxOf(w), wc = Math.cos(w.yaw), ws = Math.sin(w.yaw), mx = (b[0] + b[3]) / 2, mz = (b[2] + b[5]) / 2, wx = w.at[0] + mx * wc + mz * ws, wz = w.at[2] - mx * ws + mz * wc; if (ITEMS.rect2(X, Z, hx + 0.004, hz + 0.004, yaw, wx, wz, (b[3] - b[0]) / 2, (b[5] - b[2]) / 2, w.yaw)) { clash = true; break; } }
      if (clash) continue;
      const w = { it, at: [X - cx * c - cz * s, up + 0.0006, Z + cx * s - cz * c].map(v => +v.toFixed(4)), yaw: +yaw.toFixed(3), t: o.now() }; w.foot = [X, Z, hx, hz, h, yaw]; return w;
    }
    return null;
  }
  // the table's top is there at this level (looking down through what stands on it); the terrace's old planks are uneven
  function carries(x, z, top, tol) { let Y = top + 0.6; for (let k = 0; k < 9; k++) { const h = SU.ray(x, Y, z, 0, -1, 0, Y - top + tol); if (!h) return null; const y = Y - h.t; if (Math.abs(y - top) < tol && Math.abs(SU.C.N[h.i * 3 + 1]) > 0.94) return y; Y = y - 0.001; } return null; }

  // ------------------------------------------------ clearing what the last guests left: the loose pieces of the room's mesh
  // over the spot (joined triangles, and what stands on them) are folded away, and put back when the table is laid again
  function clear(t, [X, Z, hx, hz, , yaw]) {
    if (!t.I) return; const r = Math.hypot(hx, hz) + 0.02, lo = t.top + 0.0008, comps = [];
    for (const m of o.meshes(t.I)) {
      const A = m.geometry.attributes.position, p = A.array; if (m.geometry.index || A.isInterleavedBufferAttribute) continue; const id = new Map(), par = [], tri = [];
      const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
      for (let i = 0; i < p.length; i += 9) {
        const y0 = Math.min(p[i + 1], p[i + 4], p[i + 7]), y1 = Math.max(p[i + 1], p[i + 4], p[i + 7]); if (y0 < lo || y1 > t.top + 0.62 || Math.abs(p[i] - X) > 0.75 || Math.abs(p[i + 2] - Z) > 0.75) continue;
        const v = [0, 3, 6].map(k => { const q = Math.round(p[i + k] * 2000) + ',' + Math.round(p[i + k + 1] * 2000) + ',' + Math.round(p[i + k + 2] * 2000); let n = id.get(q); if (n === undefined) { n = par.length; par.push(n); id.set(q, n); } return n; });
        par[find(v[1])] = find(v[0]); par[find(v[2])] = find(v[0]); tri.push([i, v[0]]);
      }
      const by = new Map(); for (const [i, v] of tri) { const k = find(v); let c = by.get(k); if (!c) by.set(k, c = { m, A, T: [], b: [1e9, 1e9, -1e9, -1e9, 1e9, -1e9] }); c.T.push(i); for (const q of [0, 3, 6]) { const b = c.b; b[0] = Math.min(b[0], p[i + q]); b[1] = Math.min(b[1], p[i + q + 2]); b[2] = Math.max(b[2], p[i + q]); b[3] = Math.max(b[3], p[i + q + 2]); b[4] = Math.min(b[4], p[i + q + 1]); b[5] = Math.max(b[5], p[i + q + 1]); } }
      for (const c of by.values()) if (c.b[2] - c.b[0] < 0.6 && c.b[3] - c.b[1] < 0.6 && !(c.b[5] - t.top < 0.0052 && Math.max(c.b[2] - c.b[0], c.b[3] - c.b[1]) > 0.26)) comps.push(c);     // (a cloth or a runner stays)
    }
    // what touches the spot, then what stands on or belongs to those (a flame to its candle, a bite to its plate)
    const hit = [], over = (a, x0, z0, x1, z1) => a[0] < x1 && a[2] > x0 && a[1] < z1 && a[3] > z0, c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), ex = hx * c + hz * s + 0.004, ez = hx * s + hz * c + 0.004;
    for (const q of comps) if (over(q.b, X - ex, Z - ez, X + ex, Z + ez)) { q.on = true; hit.push(q); }
    for (let i = 0; i < hit.length; i++) for (const q of comps) if (!q.on) { const b = hit[i].b, w = Math.min(b[2] - b[0], q.b[2] - q.b[0]), d = Math.min(b[3] - b[1], q.b[3] - q.b[1]), ox = Math.min(b[2], q.b[2]) - Math.max(b[0], q.b[0]), oz = Math.min(b[3], q.b[3]) - Math.max(b[1], q.b[1]); if (ox > w * 0.45 && oz > d * 0.45) { q.on = true; hit.push(q); } }
    for (const q of hit) { const p = q.A.array, keep = []; for (const i of q.T) { keep.push([i, p.slice(i, i + 9)]); for (let k = 3; k < 9; k++) p[i + k] = p[i + k % 3]; } q.A.needsUpdate = true; t.gone.push({ A: q.A, keep }); }
    if (hit.length) SU.scan(PL.pos, true);
  }
  function lay(t) { for (const g of t.gone) { for (const [i, v] of g.keep) g.A.array.set(v, i); g.A.needsUpdate = true; } if (t.gone.length) SU.C.x = 1e9; t.gone = []; }

  // ------------------------------------------------ the menu
  const open = () => !!S.sh && !!SHOP.keepers[S.shop]?.g.visible;
  function menu() {
    if (!S.table || !open()) return false; const from = S.sh.title;
    SHOP.S.menu = { ok: r => servedRow(S.shop, from, r), order: r => order(r, from), foot: 'choose · order · close' }; SHOP.openPanel(S.shop); o.hush(); return true;
  }
  function order(r, from) {
    const it = { n: r.n, from, p: r.p, i: ITEMS.S.uid++, d: o.day(), tb: 1 }, w = place(S.table, it); if (!w) return null;
    const food = specOf(it).use === 'eat', last = S.queue.length ? S.queue[S.queue.length - 1].at : 0; S.queue.push({ w, t: S.table, at: Math.max(S.now + (food ? 6 : 3.2), last + 1.1) }); S.shut = 1.3; return w;
  }
  S.now = 0;
  function arrive(q) {
    const w = q.w, t = q.t; clear(t, w.foot); delete w.foot; w.tb = 1; t.items.push(w); if (!S.tables.includes(t)) S.tables.push(t);
    ITEMS.S.put.push(w); ITEMS.launch(w.it, { it: w.it, at: [w.at[0] + t.fx * 0.05, w.at[1] + 0.16, w.at[2] + t.fz * 0.05], yaw: w.yaw }, w, () => ITEMS.stood(w)); S.near = null;
    if (S.table === t && !SHOP.S.open) say(`${title1(w.it)} · ${xrOn() ? 'look at it, A' : o.touch ? 'look at it, the button' : 'look at it, click'}: ${specOf(w.it).use === 'eat' ? 'a bite' : 'a sip'}`);
  }

  // ------------------------------------------------ a sip or a bite, and back to its place
  const mine = w => !!w?.tb && !!S.table && S.table.items.includes(w);
  function sip(w) {
    if (!mine(w) || S.sip || ITEMS.S.held || SHOP.S.open) return false;
    if (finished(w.it)) { say(`${title1(w.it)}: ${specOf(w.it).use === 'drink' ? 'empty' : 'finished'} · ${key()}: the menu`); return true; }
    S.sip = { w, t: 0, on: false, it: w.it }; ITEMS.take(w); return true;
  }
  function sipping(dt) {
    const q = S.sip; q.t += dt; const h = ITEMS.S.held;
    if (!q.on) { if (h !== q.it) { S.sip = null; return; } if (q.t > 0.26) { q.on = ITEMS.bite(); if (!q.on) end(q); } return; }
    if (ITEMS.eat.t > 0) return; if (q.t < 0.98) return;                    // a breath before it goes down
    end(q);
  }
  function end(q) {
    S.sip = null; const h = ITEMS.S.held, i = S.table ? S.table.items.indexOf(q.w) : -1; ITEMS.S.quiet = false;
    if (!h || h.i !== q.it.i) { if (i >= 0) S.table.items.splice(i, 1); return; }                       // all gone, nothing left of it
    h.tb = 1; q.w.it = h; if (ITEMS.S.placing) ITEMS.togglePlacing(); ITEMS.giveBack(q.w); S.near = null;
  }
  // what you point at on your table
  const at = () => { if (!S.table || S.sip || SHOP.S.open || ITEMS.S.held) return null; const w = ITEMS.aimed(1.25); return mine(w) ? w : null; };
  function tap() { const w = at(); return w ? sip(w) : false; }

  // ------------------------------------------------ sitting down, getting up
  function sat(q) {                                          // called every frame while seated: the first time finds the table
    S.q = q; S.shop = q.seat.shop ?? SHOP.shopOf(q.seat.id ?? '') ?? null; if (S.shop && !(S.shop in SERVED)) S.shop = null; S.sh = S.shop ? P.SHOPS[S.shop] : null; S.table = null; S.menuT = 0;
    if (!S.sh) return; q.shop = S.shop; const old = S.tables.find(t => t.seat === q.seat && Math.hypot(t.x - q.s.x, t.z - q.s.z) < 0.2); S.table = old ?? tableOf(q); if (!S.table) return; S.table.away = 0; if (open()) { S.menuT = 0.7; if (ITEMS.S.held) ITEMS.hold(null, true); }      // hands free to eat: what you carried (a rod) goes into the bag
  }
  function left() { if (S.sip) end(S.sip); if (SHOP.S.open && SHOP.S.menu) SHOP.close(); SHOP.S.menu = null; S.q = null; S.table = null; S.shop = S.sh = null; }
  // the words when you sit down
  function words(s) {
    const id = s.shop ?? SHOP.shopOf(s.id ?? ''), up = xrOn() ? 'stick: stand up' : o.touch ? 'thumb stick: stand up' : 'W: stand up'; if (!id || !(id in SERVED)) return undefined;
    return SHOP.keepers[id]?.g.visible ? '' : `${P.SHOPS[id].title}: Fermé, no service now · ${up}`;
  }
  // E while seated: a sip of what you look at, else the menu; false: get up
  function use() { if (S.sip) return true; const w = at(); if (w) return sip(w); return S.table ? menu() : false; }

  function update(dt) {
    S.now += dt; const q = PL.sit; if (q !== (S.q ?? null)) { if (S.q) left(); if (q) sat(q); }
    if (S.menuT > 0 && (S.menuT -= dt) <= 0 && !S.table.items.length && !S.queue.length) menu();
    if (!SHOP.S.open && SHOP.S.menu) SHOP.S.menu = null;
    if (S.shut > 0 && (S.shut -= dt) <= 0 && SHOP.S.open && SHOP.S.menu) SHOP.close();             // the menu goes once you have ordered (E: order more)
    if (S.queue.length && S.queue[0].at <= S.now && !(SHOP.S.open && SHOP.S.menu && S.shut <= 0)) arrive(S.queue.shift());
    if (S.sip) sipping(dt);
    // gone from the table: cleared and laid again
    for (let i = S.tables.length - 1; i >= 0; i--) { const t = S.tables[i]; if (t === S.table || S.queue.some(k => k.t === t)) { if (t !== S.table && Math.hypot(PL.pos.x - t.x, PL.pos.z - t.z) > 12) S.queue = S.queue.filter(k => k.t !== t); continue; }
      t.items = t.items.filter(w => ITEMS.S.put.includes(w) && w.tb); const far = Math.hypot(PL.pos.x - t.x, PL.pos.z - t.z) > (t.I ? 4.5 : 9) || Math.abs(PL.pos.y - t.y) > 1.5; t.away = far ? t.away + dt : 0;
      if (t.away > 12) { for (const w of t.items) ITEMS.lift(w); lay(t); S.tables.splice(i, 1); } }
  }
  // buttons on a phone while something of yours is in view at the table
  const touch = () => { if (!S.table || SHOP.S.open) return null; const w = at(); return w && !finished(w.it) ? [[specOf(w.it).use === 'drink' ? 'SIP' : 'BITE', () => sip(w)]] : null; };
  // the line at a thing on your table instead of "pick it up"
  const word = w => mine(w) ? `${title1(w.it)}${finished(w.it) ? '' : ` (${xrOn() ? 'A' : o.touch ? 'the button' : 'click'}: ${specOf(w.it).use === 'drink' ? 'a sip' : 'a bite'})`}` : null;
  return { S, use, tap, sip, menu, words, update, touch, word, mine, tableOf, place, clear, lay, left };
}
