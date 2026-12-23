// Checks for the things you buy (node test.mjs): every line of every price list that costs something has a model of a
// real size that stands on y 0, in every state from whole to empty; and the rules for where a thing may stand.
import { specOf, buildItem, title, shopName, lies, BOARD } from './goods.mjs';
import { chunk } from './goodskit.mjs';
import { shopList, stallList } from './seasonshop.mjs';
import { FSTALLS } from './feastplan.mjs';
import { makeSurfaces } from './surfaces.mjs';

export function testGoods(THREE, P, T, fail) {
  const atlas = { tile: () => [0, 0, 1, 1], label: () => [0, 0, 1, 1], pic: () => [0, 0, 1, 1] }, SH = { ...P.SHOPS };
  for (const [i, m] of P.MARKET.entries()) SH['marche-' + i] = { title: 'Marché · ' + (P.MARKET_NAMES[m.kind] ?? m.kind), list: P.MARKET_LISTS[m.kind] };
  for (const f of FSTALLS) SH[f.id] = f;
  let n = 0, tris = 0, most = 0, whole = null; const kinds = new Set();
  // every list as it is through a whole year (seasonshop.mjs), each product once
  const yearOf = id => { const b = Array.isArray(SH[id].list) ? SH[id].list : P.SIGNS[SH[id].list].list, L = new Map(b.map(r => [r[0], r])), m = id.startsWith('marche-') && P.MARKET[+id.slice(7)]; for (let d = 0; d < 366; d += 2) for (const r of m ? stallList(m.kind, b, d) : shopList(id, b, d)) if (!L.has(r[0])) L.set(r[0], r); return [...L.values()]; };
  for (const id in SH) for (const [name, price] of yearOf(id)) {
    if (!/^\d+,\d\d$/.test(price)) continue; const it = { n: name, from: SH[id].title, p: 1, i: n + 1, d: 0 }, sp = specOf(it), who = id + ' ' + name;
    if (sp.unknown) { fail('nothing to hold for', who); continue; } if (!title(it) || !shopName(it.from)) fail('no name for', who);
    for (let b = 0; b <= (sp.n ?? 0); b++) { let B; try { B = buildItem(THREE, atlas, { ...it, b }); } catch (e) { fail('model breaks', who, 'after', b, e.message); break; }
      const t = (B.s.i.length + B.g.i.length) / 3, d = [B.box[3] - B.box[0], B.box[4] - B.box[1], B.box[5] - B.box[2]], big = Math.max(...d);
      for (const X of [B.s, B.g]) { if (X.l && X.l.length !== X.p.length / 3) fail('drink flags differ', who, b); if ([X.p, X.n, X.u, X.c].some(a => a.some(v => !Number.isFinite(v)))) fail('NaN in', who, b); if (X.i.some(k => k >= X.p.length / 3)) fail('index out of range', who, b); if (X.p.length !== X.n.length || X.p.length !== X.c.length || X.p.length / 3 !== X.u.length / 2) fail('attribute sizes differ', who, b); }
      if (!b) whole = d; else if (sp.use === 'eat' && !lies(it) && (d[0] > whole[0] + 0.012 || d[1] > whole[1] + 0.012 || d[2] > whole[2] + 0.012)) fail('grows when bitten', who, b, d, whole);
      if (Math.abs(B.box[1]) > 0.006) fail('does not stand on its base', who, b, B.box[1]); if (big < 0.012 || big > 1.05) fail('not a real size', who, d); if (t > 4600) fail('too many triangles', who, b, t); if (!b) { n++; tris += t; most = Math.max(most, t); } }
    if (/[A-Z]{3}/.test(title(it).replace(/IGN|BD/g, ''))) fail('still in capitals in the bag', who, title(it));
    if (lies(it)) { const B = buildItem(THREE, atlas, it, { lie: true }), w = buildItem(THREE, atlas, it).box; if (B.box[4] > Math.max(B.box[3] - B.box[0], B.box[5] - B.box[2]) + 0.002 || Math.abs(B.box[1]) > 1e-6) fail('does not lie on its side', who, B.box, w); }
    kinds.add(sp.f);
  }
  console.log(`goods: ${n} products from ${kinds.size} families, ${(tris / n).toFixed(0)} triangles on average (most ${most})`);

  // the last mouthfuls are lumps: never growing, never a column higher than it is wide
  for (const [L, W, Q, n] of [[0.11, 0.06, 0.075, 5], [0.16, 0.1, 0.075, 12], [0.062, 0.058, 0.035, 4], [0.27, 0.11, 0.095, 9], [0.12, 0.08, 0.022, 6]]) { let o = [L, W, Q]; for (let k = 1; k < n; k++) { const c = chunk(L, W, Q, k, n); if (c.some((v, i) => !(v > 0.004) || v > o[i] + 0.0005)) fail('a bite makes it bigger', [L, W, Q, n], k, c, o); o = c; } if (o[2] > Math.min(o[0], o[1]) * 1.15) fail('the last bite is a column', [L, W, Q, n], o); }

  // where a thing may stand: a table against a wall, a slatted seat, a narrow ledge, a shelf under a shelf
  const S = new THREE.Scene(), M = new THREE.MeshBasicMaterial(), box = (x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M); m.position.set(x, y, z); S.add(m); };
  box(0, -0.05, 0, 8, 0.1, 8); box(0, 0.73, -1, 1.2, 0.04, 0.7); box(0, 1.5, -1.45, 4, 3, 0.2); for (let i = 0; i < 4; i++) box(1.8, 0.44, -1 + i * 0.12, 1.2, 0.03, 0.09); box(-1.8, 0.9, -1.33, 1, 0.04, 0.03); box(-1.8, 0.4, 0.4, 1, 0.02, 0.4); box(-1.8, 0.6, 0.4, 1, 0.02, 0.4);
  const Q = makeSurfaces(THREE, S, {}), at = { x: 0, y: 0, z: 0 }; Q.scan(at, true); const st = (x, y, z, hx, hz, h, yaw = 0) => Q.stand(x, y, z, hx, hz, h, yaw), near = (a, b) => a !== null && Math.abs(a - b) < 0.004;
  if (!near(st(0, 0.75, -1, 0.05, 0.05, 0.2), 0.75)) fail('a cup does not stand on a table'); if (st(0, 0.75, -1.32, 0.06, 0.06, 0.2) !== null) fail('a cup stands in the wall'); if (st(0.6, 0.75, -1, 0.06, 0.06, 0.2) !== null) fail('a cup half over the edge');
  if (!near(st(1.8, 0.455, -0.82, 0.09, 0.09, 0.03), 0.455)) fail('nothing stands on a slatted bench'); if (st(-1.8, 0.92, -1.33, 0.05, 0.05, 0.1) !== null) fail('a cup on a 3 cm ledge');
  if (!near(st(-1.8, 0.41, 0.4, 0.05, 0.05, 0.12), 0.41)) fail('a small thing does not fit a shelf'); if (st(-1.8, 0.41, 0.4, 0.05, 0.05, 0.25) !== null) fail('a bottle through the shelf above');
  { const d = new THREE.Vector3(0, 0.74 - 1.6, -0.655).normalize(), r = Q.aim(at, 0, 1.6, 0, d.x, d.y, d.z, 2.15, 0.05, 0.05, 0.15, 0, null); if (!r.ok || !near(r.y, 0.75)) fail('looking at the edge of a table does not put it on top', r); }
  // a basin of water and a pane of glass: nothing goes under the one or through the other
  { const S2 = new THREE.Scene(), W = new THREE.MeshPhongMaterial({ transparent: true, opacity: 0.94, map: new THREE.Texture() }), G = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }), add = (m, x, y, z, w, h, d) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); S2.add(q); }; add(M, 0, -0.05, 0, 8, 0.1, 8); add(W, 0, 0.3, -1.2, 1.4, 0.02, 1.4); add(G, 1.6, 1, -0.8, 1, 2, 0.01);
    const R2 = makeSurfaces(THREE, S2, { wet: [W] }); R2.scan(at, true); const look = (x, y, z) => { const d = new THREE.Vector3(x, y - 1.6, z).normalize(); return R2.aim(at, 0, 1.6, 0, d.x, d.y, d.z, 2.6, 0.04, 0.04, 0.2, 0, null); }; let r = look(0, 0.31, -1.2); if (r.ok) fail('a bottle goes under water', r); r = look(1.6, 0.2, -1.1); if (r.ok && r.z < -0.8) fail('a bottle goes through a window', r); r = look(0, 0, -0.35); if (!r.ok) fail('nothing stands beside the basin', r.why); }
  // a shut door is a wall, whatever stands behind it; open, the way is free. A thin wall is not a table edge. A gate that swings carries nothing
  { const S3 = new THREE.Scene(), add = (x, y, z, w, h, d) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M); q.position.set(x, y, z); S3.add(q); return q; }; add(0, -0.05, 0, 8, 0.1, 8); add(2, 1, -1, 1.4, 2, 0.02); const beam = add(-2, 0.5, -1, 1, 0.3, 0.3), D = { w: 1, y: 0, L: { h: 2, hinge: [-0.5, 0, -1] }, g: { rotation: { y: 0 } } };
    const R3 = makeSurfaces(THREE, S3, { leaves: () => [D], moving: new Set([beam]) }), look = (x, y, z) => { const d = new THREE.Vector3(x, y - 1.6, z).normalize(), r = R3.aim(at, x, 1.6, 0, 0, d.y, d.z, 2.9, 0.04, 0.04, 0.2, 0, null); return r; }; let r;
    for (const y of [0.05, 0.4, 0.9]) { r = look(0, y, -1); if (r.ok && r.z < -1) fail('a thing goes through a shut door', y, r); r = look(2, y, -1); if (r.ok && r.z < -1) fail('a thing goes through a thin wall', y, r); }
    r = look(0, 0, -1.4); if (r.ok && r.z < -1) fail('a thing goes under a shut door', r); D.g.rotation.y = 1.6; r = look(0, 0, -1.4); if (!r.ok || r.z > -1) fail('an open door still blocks', r); r = look(-2, 0.65, -1); if (r.ok && r.y > 0.3) fail('a thing stands on a gate that swings', r); }
  // your bread board lies flat on the worktop
  let on = 0; for (const b of T.parts.values()) if (b.chunk === 'in:home') for (let i = 0; i < b.p.length; i += 9) { if (b.n[i + 1] < 0.9 || Math.abs(b.p[i + 1] - BOARD.at[1]) > 0.004) continue; const xs = [b.p[i], b.p[i + 3], b.p[i + 6]], zs = [b.p[i + 2], b.p[i + 5], b.p[i + 8]]; if (Math.min(...xs) < BOARD.at[0] - 0.2 && Math.max(...xs) > BOARD.at[0] + 0.2 && Math.min(...zs) < BOARD.at[2] && Math.max(...zs) > BOARD.at[2]) on++; }
  if (!on) fail('the bread board is not on the worktop');
}
