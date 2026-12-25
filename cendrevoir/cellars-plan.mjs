// Cendrevoir: the cellars under the houses (design, pure data; geometry in cellar-build.mjs, the game side in cellars.mjs).
// Alsace houses stand on their cellar: a stone stair goes down under the flight that climbs to the first floor (behind a
// plank door in the stair hall), or behind the back door of a shop; at its foot a low passage under the hall, and from it
// the cellar itself runs to the street front under the living room, with the soupirail in its end wall.
// Coordinates: the house front's frame (s along it, d inward, y world). Each cellar is laid out in x = sx * s, so that its
// stair always runs down toward +x. Floor and roof levels are the same everywhere: Y0 (floor) and YC (crown), dry above
// the canal (water at -3.9) and clear of the street's paving.
const r3 = v => Math.round(v * 1000) / 1000;
const hash = str => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
export const Y0 = -2.35, YC = -0.06, YP = -0.06, STEPS = 13, TW = 0.3, HEAD = 2.02, GE = 0.19;      // GE: half the width of the arches between a groin vault's bays

// roof: barrel | groin (bays on pillars) | jack (brick arches between iron joists) | beam (oak joists under the boards)
// wall / vault: texture and tint; floor; use: what it is for (cellar-build.mjs fits it out)
const OF = {
  'quai-n2.4': { use: 'own', roof: 'barrel', wall: ['u_rubble', '#e2d6c0'], top: ['u_oldbrick', '#f0dccb'], floor: 'u_earth' },
  'moulin-w.0': { use: 'press', roof: 'barrel', wall: ['u_rubble', '#ecc9b0'], top: ['u_rubble', '#ecc9b0'], floor: 'i_flags' },
  'quai-n1.1': { use: 'laundry', roof: 'barrel', wall: ['i_wall', '#d6d2c4'], top: ['i_wall', '#dcd8cc'], floor: 'i_flags' },
  'quai-n5.1': { use: 'workshop', roof: 'jack', wall: ['u_oldbrick', '#e8c8b4'], top: ['u_oldbrick', '#f0d4c0'], floor: 'u_earth' },
  'quai-s1.3': { use: 'roots', roof: 'barrel', wall: ['u_rubble', '#d8ccb6'], top: ['u_rubble', '#dccfb8'], floor: 'u_earth' },
  'ilot-o-w.0': { use: 'lockers', roof: 'jack', wall: ['i_wall', '#cfc9b8'], top: ['u_oldbrick', '#ecd0bc'], floor: 'i_flags' },
  'ilot-e-e.0': { use: 'bikes', roof: 'jack', wall: ['u_oldbrick', '#dcbca8'], top: ['i_wall', '#d8d4c6'], floor: 'i_flags' },
  'moulin-e.2': { use: 'cooper', roof: 'beam', wall: ['u_rubble', '#e6ccb4'], top: ['i_oak', '#8a6a4a'], floor: 'u_earth' },
  'ecluse-w.0': { use: 'coal', roof: 'beam', wall: ['i_wall', '#d4cdb8'], top: ['i_oak', '#967450'], floor: 'i_flags' },
  'ecluse-e.3': { use: 'crocks', roof: 'barrel', wall: ['u_rubble', '#e0d0b8'], top: ['u_oldbrick', '#ecd2be'], floor: 'i_flags' },
  'jardins-sw.1': { use: 'garden', roof: 'groin', wall: ['u_rubble', '#dccdb4'], top: ['i_wall', '#d2ccba'], floor: 'u_earth' },
  'jardins-se.3': { use: 'mushrooms', roof: 'barrel', wall: ['u_rubble', '#ccc4b4'], top: ['u_rubble', '#c8c0b0'], floor: 'u_earth' },
  'fontaine-n.2': { use: 'wine', roof: 'groin', wall: ['u_rubble', '#e4c4ac'], top: ['u_rubble', '#e6c8b0'], floor: 'i_flags' },
  'marche-e.5': { use: 'wood', roof: 'barrel', wall: ['u_rubble', '#dfd0ba'], top: ['u_oldbrick', '#eccfba'], floor: 'u_earth' },
  'puits-w.0': { use: 'cider', roof: 'beam', wall: ['u_rubble', '#e6d6b0'], top: ['i_oak', '#7a5c40'], floor: 'i_flags' },
  winstub: { use: 'casks', roof: 'barrel', wall: ['u_rubble', '#e8c6ac'], top: ['u_oldbrick', '#efd2be'], floor: 'i_flags' },
  fromagerie: { use: 'cheese', roof: 'barrel', wall: ['i_wall', '#dad6ca'], top: ['i_wall', '#dedace'], floor: 'i_flags' },
  grandval: { use: 'restaurant', roof: 'groin', wall: ['u_rubble', '#e0caae'], top: ['u_oldbrick', '#eccfba'], floor: 'i_flags' },
};
export const USES = { own: 'the cellar', press: 'the press cellar', laundry: 'the wash cellar', coal: 'the coal cellar', roots: 'the potato cellar', lockers: 'the tenants\' cellars', bikes: 'the bicycle cellar', cooper: 'the cooper\'s cellar', workshop: 'the workshop in the cellar',
  crocks: 'the sauerkraut cellar', garden: 'the garden cellar', mushrooms: 'the mushroom cellar', wine: 'the wine cellar', wood: 'the wood cellar', cider: 'the cider cellar', casks: 'the cask cellar', cheese: 'the cheese cellar', restaurant: 'the restaurant\'s wine cellar' };

// called once the upper floors have chosen their stairs, before the ground and the houses are built.
// Marks H.cellar on the homes and I.cellar on the shops; returns plot id -> cellar
export function pickCellars(P, uppers) {
  const out = new Map(), plots = P.plots(), dd = P.doors();
  for (const [key, S] of Object.entries(OF)) {
    const H = uppers.get(key), I = H ? H.I : P.INTERIORS.find(q => q.id === key), p = plots.find(q => q.id === (H ? key : I?.plot)); if (!I || !p) continue;
    const n = H ? H.n : dd.find(q => q.id === I.door).n; if (Math.min(Math.abs(n[0]), Math.abs(n[1])) > 1e-6) continue;      // square with the map only: the ground is cut in rectangles
    const along = Math.abs(n[0] * p.ux + n[1] * p.uz) < 0.5, hw = along ? p.hw : p.hd, depth = 2 * (along ? p.hd : p.hw), sM = hw - (H ? 0.3 : I.wall);
    const o = [p.cx + n[0] * depth / 2, p.cz + n[1] * depth / 2], r = [-n[1], n[0]], K = { id: 'cellar-' + I.id, key, plot: p.id, name: H?.several && key !== 'quai-n2.4' ? 'Under the house' : I.name.replace(/ \(.*/, ''), title: USES[S.use], ...S, n, r, o, hw, depth, sM, shop: !H, H: H ?? null, seed: hash(key), yG: 0.3 };
    if (H) { const T = H.stair, q = T.st[0], st = T.type === 'straight';
      K.sx = st ? -H.side : H.side; K.L0 = r3(st ? T.d0 + 0.06 : T.dm + 0.05); K.L1 = H.h1; K.kind = T.type;
      const from = st ? -q.eB : q.eB, room = sM - 0.92 - from; K.t = r3(Math.min(0.26, Math.max(0.2, room / (STEPS - 1)))); K.x0 = r3(Math.min(from, sM - 0.92 - (STEPS - 1) * K.t)); K.xA = st ? K.x0 : q.eA; K.board = r3(H.L[0].y + H.L[0].h - 0.24);
      if (K.x0 < from - 0.75 || K.x0 + sM < 0.85) continue; }                                                   // you must be able to stand before the door
    else { const D = I.doors.find(q => q.wall === 'back'), h0 = r3(I.back + 0.12); if (!D || I.back === undefined || depth - 0.3 - h0 < 1.05) continue;
      K.sx = D.s < 0.01 ? 1 : -1; K.L0 = h0; K.L1 = r3(h0 + 1.02); K.kind = 'shop'; const xd = K.sx * D.s; K.door = { x: xd, w: D.w, h: D.h }; K.xc = r3(xd - D.w / 2 - 0.14); K.x0 = r3(xd + D.w / 2 + 0.12); K.t = r3(Math.min(0.26, (sM - 0.95 - K.x0) / (STEPS - 1))); if (K.t < 0.2) continue;
      D.open = true; D.plate = false; I.cellar = K; }
    K.rise = (K.yG - Y0) / STEPS; K.xf = r3(K.x0 + (STEPS - 1) * K.t); K.xe = r3(Math.min(sM, K.xf + 0.95));
    // the rooms: the passage behind the stair's wall, the cellar from it to the front
    K.dK = r3(K.L0 - TW); K.dF = 0.55; const flat = S.roof === 'jack' || S.roof === 'beam';
    K.dV = r3(K.dK - (flat ? 0 : Math.min(1.55, (K.dK - K.dF) * 0.3)));
    const most = { barrel: 4.5, groin: 6.4, jack: 5.6, beam: 5.0 }[S.roof], W = Math.min(most, K.xe + sM - 0.1); K.v1 = K.xe; K.v0 = r3(K.xe - W);
    if (S.roof === 'groin') { K.nx = Math.max(1, Math.round(W / 2.9)); K.nd = Math.max(1, Math.round((K.dV - K.dF) / 2.9)); }
    K.spring = S.roof === 'barrel' ? 1.5 : 1.32;
    // the hole through the ground floor (the stair), and the block of ground taken out for it all
    K.well = { s0: Math.min(K.sx * K.x0, K.sx * K.xe), s1: Math.max(K.sx * K.x0, K.sx * K.xe), d0: K.L0, d1: K.L1 }; (H?.J ?? I).well = { ...K.well, shop: K.shop };
    const a = Math.max(-hw, K.v0 - 0.3), b = Math.min(hw, K.xe + 0.3), c = [wOf(K, a, 0.2), wOf(K, b, Math.min(depth - 0.05, K.L1 + 0.28))];
    K.box = { x0: a, x1: b, d0: 0.2, d1: Math.min(depth - 0.05, K.L1 + 0.28) }; K.dig = [Math.min(c[0][0], c[1][0]), Math.min(c[0][1], c[1][1]), Math.max(c[0][0], c[1][0]), Math.max(c[0][1], c[1][1])];
    if (H) H.cellar = K; out.set(p.id, K);
  }
  return out;
}
// cellar frame (x, d) to the map
export function wOf(K, x, d) { const s = K.sx * x; return [K.o[0] + K.r[0] * s - K.n[0] * d, K.o[1] + K.r[1] * s - K.n[1] * d]; }
export function toK(K, x, z) { const u = x - K.o[0], v = z - K.o[1]; return [K.sx * (u * K.r[0] + v * K.r[1]), -(u * K.n[0] + v * K.n[1])]; }
// nothing is drawn of the paving over the dug-out part (you would look at it from below, down the stair)
// a ground cell (centre x, z) that touches a cellar's hole: build.mjs leaves it out and puts the strip round the hole back, cut to its edge
const M = 0.249;
export function dugAt(C, x, z) { if (C) for (const K of C.values()) { const g = K.dig; if (x > g[0] - M && x < g[2] + M && z > g[1] - M && z < g[3] + M) return true; } return false; }

// the height of the roof over the floor plan (world y)
export function roofY(K, x, d) {
  if (d > K.dV) return YP; const seg = (u, r) => { const R = (1 + r * r) / (2 * r); return (Math.sqrt(Math.max(0, R * R - u * u)) - (R - r)) / r; };   // a segmental arch over -1..1, 1 at its crown
  const lo = Y0 + K.spring, up = YC - lo;
  if (K.roof === 'barrel') return lo + up * seg(Math.max(-1, Math.min(1, 2 * (x - K.v0) / (K.v1 - K.v0) - 1)), 0.55);
  if (K.roof === 'groin') { const f = (v, a, b, n, last) => { const w = (b - a) / n, I = Math.max(0, Math.min(n - 1, Math.floor((v - a) / w))), p = a + I * w + (I ? GE : 0), q = a + (I + 1) * w - (I < n - 1 || last ? GE : 0); return seg(Math.max(-1, Math.min(1, 2 * (v - p) / (q - p) - 1)), 0.75); }; return lo + up * Math.max(f(x, K.v0, K.v1, K.nx, false), f(d, K.dF, K.dV, K.nd, true)); }
  if (K.roof === 'jack') { const n = jacks(K), u = (x - K.v0) / (K.v1 - K.v0) * n, f = u - Math.floor(Math.min(n - 1e-9, u)); return YC - 0.12 + 0.12 * seg(2 * f - 1, 0.35); }
  return YC;
}
export const jacks = K => Math.max(3, Math.round((K.v1 - K.v0) / 1.0));
// walking down and back up (tests): from before the door, down the stair, through the passage to the middle of the cellar
export function walkOf(K) {
  const ml = (K.L0 + K.L1) / 2, xm = (K.xf + K.xe) / 2, dp = K.dV < K.dK ? (K.dV + K.dK) / 2 : K.dK - 0.6, top = K.shop ? [[K.door.x, K.L0 - 0.7], [K.door.x, ml]] : [[K.x0 - 0.45, ml]];
  return { start: top[0], down: [...top.slice(1), [K.x0 + 0.1, ml], [xm, ml], [xm, dp], ...K.way ?? []] };
}
