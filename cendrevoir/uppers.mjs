// Cendrevoir: the upper floors of the houses (design, pure data; geometry in upfloor.mjs, the game side in upstairs.mjs).
// Behind the ground-floor room of every home that has the depth for it lies a stair hall: the room's back door is an
// open doorway into it. The stair (a dog-leg with a half landing, winders round a newel, or one straight flight along
// the back) climbs to a landing on each storey, and off every landing open the real rooms of the house: the whole plot
// from the street wall to the back wall, at the storey heights the facade shows, each room's windows the ones you see
// from outside. Canal and Alsace houses with their gable on the street have an attic under the rafters as well.
// Coordinates: the front face's frame (s along it, d inward from its outer plane, y world height). Stair halls are laid
// out in x = side * s, so the flights always run toward +x (the party wall away from the ground-floor doorway).
// Every house is seeded by its plot: who sleeps where, the papers, the beds, what stands in the corners.
import { floorsOf } from './kit.mjs';
import { dressHotel } from './hotelplan.mjs';

import { FAMILY } from './apartments.mjs';
const r3 = v => Math.round(v * 1000) / 1000;
// more households than names on the ground floors: the flats above
const MOREFAM = ['Adam', 'Antoni', 'Bach', 'Baehr', 'Baltzer', 'Barth', 'Baumann', 'Beck', 'Berger', 'Biehler', 'Bischoff', 'Bitsch', 'Bohn', 'Bollinger', 'Braun', 'Brenner', 'Bucher', 'Burckel', 'Caspar', 'Christen', 'Clauss', 'Deck', 'Dietrich', 'Dreyer', 'Eber', 'Eckert', 'Egly', 'Ernst', 'Felder', 'Finck', 'Flory', 'Freund', 'Fritsch', 'Gass', 'Geiger', 'Gillig', 'Goetz', 'Grass', 'Gruber', 'Guth', 'Haas', 'Hahn', 'Hansen', 'Hatt', 'Heim', 'Heller', 'Hertz', 'Hess', 'Hirsch', 'Horn', 'Issler', 'Jacob', 'Jaeger', 'Joly', 'Kaiser', 'Karcher', 'Keller', 'Kern', 'Kessler', 'Kientz', 'Kirsch', 'Kling', 'Koch', 'Kopp', 'Kraemer', 'Kress', 'Kugler', 'Kuntz', 'Lamy', 'Lauer', 'Lehmann', 'Lepage', 'Litzler', 'Lorentz', 'Lux', 'Marx', 'Mathis', 'Maurer', 'Mercklen', 'Merkel', 'Metz', 'Mosser', 'Munch', 'Nagel', 'Neff', 'Obrecht', 'Oster', 'Pfister', 'Pierron', 'Rapp', 'Reeb', 'Reibel', 'Rieger', 'Rohmer', 'Rudolf', 'Sauer', 'Schaal', 'Scherrer', 'Schilling', 'Schlosser', 'Schott', 'Schreiber', 'Schuler', 'Schwartz', 'Seiler', 'Simon', 'Sommer', 'Specht', 'Stahl', 'Stein', 'Stephan', 'Straub', 'Strohm', 'Thomann', 'Trautmann', 'Uhl', 'Ulrich', 'Urban', 'Vetter', 'Vix', 'Voegel', 'Volk', 'Wack', 'Wendling', 'Werner', 'Widmer', 'Wild', 'Winter', 'Wirth', 'Witz', 'Zeller', 'Ziegler', 'Zind'];
// a floor of its own household: its front door stands across the landing (FL.flat, the wall at x = px, the door's middle at d)
const STAIRHEAD = 1.2, INNER = 1.55;                                     // landing left by the stair for everybody; least hall behind a flat's own door
const hashStr = str => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
export const WALL = 0.3, PART = 0.12, SLAB = 0.24, GO = 0.25, FLOORS = ['ground floor', 'first floor', 'second floor', 'third floor', 'fourth floor'];
const LINE = 1.02;                                                     // least width of landing in front of a room door

// ---------------------------------------------------------------- which houses, and where the stair goes
// called before the house kit builds: marks the homes (I.up), opens their back door, returns plot id -> house
export function pickUppers(P) {
  const out = new Map(), plots = P.plots(), dd = P.doors();
  for (const I of P.INTERIORS) {
    if (I.type !== 'home' || I.isHall || I.second || !(I.apt || ['home', 'stube', 'eclusier', 'hotel'].includes(I.id))) continue;      // the flats and the hand-made homes (not the school, the workshop, the town hall)
    const p = plots.find(q => q.id === I.plot), door = dd.find(d => d.id === I.door); if (!p || !door || p.lm?.oriel) continue;
    const n = door.n, along = Math.abs(n[0] * p.ux + n[1] * p.uz) < 0.5; if (!along) continue;                     // the door on the plot's front
    const hw = p.hw, depth = 2 * p.hd, L = floorsOf(p), sMax = hw - WALL, h0 = r3(I.back + PART), rest = depth - WALL - h0;
    if (L.length < 2 || rest < 1.9) continue;
    const H = hashStr(p.id), u = k => ((Math.imul(H ^ (k * 2654435761), 1597334677) >>> 8) % 10000) / 10000;
    const back = rest - 1.95 - PART >= 1.72, hd = back ? Math.min(2.1, Math.max(1.95, rest * 0.34)) : rest, h1 = r3(h0 + hd);
    const nUp = p.style === 'block' ? 1 : L.length - 1, storeys = [];                                             // a tall block's flat has one floor above; the storeys over it are other people's
    for (let k = 0; k < nUp; k++) { const h = L[k].h, nr = Math.ceil(h / 0.186); storeys.push({ k, y0: L[k].y, y1: L[k + 1].y, h, n: nr, r: h / nr }); }
    const ROOF = p.roof === 'gableFront' && p.style !== 'block' && Math.min(Math.tan(p.pitch * Math.PI / 180), 9 / hw) * hw > 4.0;
    if (ROOF && nUp === L.length - 1) { const t = L[nUp], nr = Math.ceil(t.h / 0.186); storeys.push({ k: nUp, y0: t.y, y1: t.y + t.h, h: t.h, n: nr, r: t.h / nr, attic: true }); }
    // the ground-floor doorway: one of the room's back doors, the stair on the side away from it
    const J = I.hall ?? I, many = !!J.several, cands = J.doors.map((o, i) => ({ o, i })).filter(c => c.o.wall === 'back').sort((a, b) => Math.abs(b.o.s) - Math.abs(a.o.s));
    let best = null; const tanR = Math.min(Math.tan(p.pitch * Math.PI / 180), 9 / hw), uMax = hw - 2.3 / tanR - 0.42;     // how far off the ridge an attic door still has its height
    const want = u(1), order = want < (p.style === 'cottage' ? 0.75 : 0.34) ? ['straight', 'dog', 'wind'] : want < 0.68 ? ['wind', 'dog', 'straight'] : ['dog', 'wind', 'straight'];
    let part = many; const seek = sts => { for (const type of order) { for (const c of cands) for (const side of c.o.s < 0 ? [1, -1] : [-1, 1]) {
      const S = layStair(type, side, sts, sMax, h0, h1), dx = side * c.o.s, top = sts[sts.length - 1].attic ? S?.st[sts.length - 1] : null; if (!S || (type === 'straight' && (back || top))) continue;
      if (type === 'straight' ? S.gal < 0.92 : dx + 0.5 > S.st[0].eA - 0.05 || dx - 0.42 < -sMax) continue;
      if (type !== 'straight' && S.st.some(q => Math.min(q.eA, q.eB) + sMax < 1.3)) continue;                     // a landing you can turn on
      if (part && (type === 'straight' || S.st.some((q, k) => !sts[k].attic && Math.min(q.eB, q.eA, sts[k + 1] ? S.st[k + 1].eA : 99) + sMax < STAIRHEAD + INNER))) continue;      // room for the stair head and, behind a flat's own door, its hall
      if (top && (top.eB - 0.44 < -uMax || (hw - top.eB - 0.3) * tanR - 0.2 < 2.0)) continue;                   // the attic: its doors under the ridge, headroom where the stair comes up
      return { S, c }; } } return null; };
    best = seek(storeys); if (!best && part) { part = false; best = seek(storeys); } if (!best && storeys.length > 1 && storeys[storeys.length - 1].attic) { storeys.pop(); best = seek(storeys); }
    if (!best) continue;
    if (!I.hall) clearWay(I, best.c.o.s, hw, (door.p[0] - p.cx) * -n[1] + (door.p[1] - p.cz) * n[0]);
    const o = best.c.o; o.open = true; o.w = 0.9; o.h = 2.05; o.plate = false; I.up = p.id; J.up = p.id;
    out.set(p.id, { id: I.id, plot: p.id, name: I.name, I, J, gdoor: o, several: part, p, H, F: null, n, hw, depth, sMax, L, storeys, h0, h1, back, side: best.S.side, stair: best.S, doorS: o.s, attic: storeys.some(q => q.attic), wins: [], lofts: [], jet: 0 });
  }
  return out;
}

// the ground floor: the way from the street door to the stair's doorway kept open (0.3 m round your body, on a 12 cm grid);
// where a flat's furniture closes it, the smallest piece in the way goes (a plant, a stool: twice in the whole town)
function clearWay(I, sD, hw, s0) {
  const CE = 0.12, NO = new Set(['rug', 'frame', 'hang', 'mat', 'board', 'pegs']), nx = Math.ceil(2 * hw / CE), nz = Math.ceil(I.back / CE), dF = (I.front ?? 0.32);
  const rects = f => f.k === 'partition' ? [[f.s - 0.06, f.s + 0.06, f.d - f.w / 2, f.d + f.door - 0.45], [f.s - 0.06, f.s + 0.06, f.d + f.door + 0.45, f.d + f.w / 2]] 
    : [f.k === 'kachelofen' ? rectOf({ ...f, w: f.w + 0.84, dp: f.dp + 0.84 }) : f.k === 'eckbank' ? rectOf({ ...f, w: f.w + 0.5, dp: f.dp + 0.5 }) : rectOf(f)];      // (the stove's bench, the chairs at the corner table)
  const open = (L, c = 0.32) => { const no = new Uint8Array(nx * nz), X = i => -hw + (i + 0.5) * CE, D = j => (j + 0.5) * CE; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (Math.abs(X(i)) > hw - WALL - 0.3 || (D(j) < dF + 0.3 && Math.abs(X(i) - s0) > 0.15) || (D(j) > I.back - 0.3 && Math.abs(X(i) - sD) > 0.14)) no[j * nx + i] = 1;
    for (const q of L) { const i0 = Math.max(0, Math.floor((q[0] - c + hw) / CE) - 2), i1 = Math.min(nx - 1, Math.ceil((q[1] + c + hw) / CE) + 2); for (let j = Math.max(0, Math.floor((q[2] - c) / CE) - 2), j1 = Math.min(nz - 1, Math.ceil((q[3] + c) / CE) + 2); j <= j1; j++) for (let i = i0; i <= i1; i++) if (within2(Math.max(q[0] - X(i), 0, X(i) - q[1]), Math.max(q[2] - D(j), 0, D(j) - q[3]), c)) no[j * nx + i] = 1; }
    const at = (s, d) => Math.floor(d / CE) * nx + Math.floor((s + hw) / CE), a = at(s0, dF + 0.1), b = at(sD, I.back - 0.1), Q = [a]; if (no[a] || no[b]) return false; no[a] = 1; for (let k = 0; k < Q.length; k++) { const c = Q[k], x = c % nx, z = (c - x) / nx; if (c === b) return true; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + i, v = z + j; if (u < 0 || v < 0 || u >= nx || v >= nz || no[v * nx + u]) continue; no[v * nx + u] = 1; Q.push(v * nx + u); } } return false; };
  const solid = L => L.filter(f => !NO.has(f.k) && f.w && f.dp).flatMap(rects), size = f => f.w * f.dp * (f.h ?? 1);
  // a tight squeeze past the stove or a chair: the armchair or the plant in it goes too
  if (!open(solid(I.fit), 0.35)) for (const f of I.fit) if (['plant', 'stool', 'sidetable', 'cane', 'armchair', 'basket'].includes(f.k)) { const L = I.fit.filter(g => g !== f); if (open(solid(L), 0.35)) { I.fit = L; return; } }
  if (open(solid(I.fit)) || !open(I.fit.filter(f => f.k === 'partition').flatMap(rects))) return; const small = I.fit.filter(f => f.k !== 'partition' && !NO.has(f.k)).sort((a, b) => size(a) - size(b));
  for (const f of small) { const L = I.fit.filter(g => g !== f); if (open(solid(L))) { I.fit = L; return; } } const drop = []; for (const f of small) { drop.push(f); const L = I.fit.filter(g => !drop.includes(g)); if (open(solid(L))) { I.fit = L; return; } }
}
// the flights of every storey in the hall's x frame. eA: where the departing flight starts, eB: where it arrives above
function layStair(type, side, storeys, sMax, h0, h1) {
  const HD = h1 - h0, st = [];
  if (type === 'straight') {
    const w = 0.9, gal = HD - w, land = 0.98;
    for (const q of storeys) { const run = (q.n - 1) * GO, xE = sMax - land, eS = xE - run; if (eS < -sMax + 0.95) return null;
      const x0 = eS + Math.max(0, Math.floor((q.h - SLAB - 2.04) / q.r)) * GO;                                     // the floor above may cover the first treads (2 m of headroom)
      st.push({ ...q, run, eA: eS, eB: xE, hole: Math.min(x0, eS + 1.75) }); }
    return { type, side, w, gal, d0: h1 - w, d1: h1, st };
  }
  const gap = 0.08, w = Math.min(1.02, (HD - gap) / 2), dm = (h0 + h1) / 2;
  for (const q of storeys) {
    if (type === 'dog') { const nA = Math.ceil(q.n / 2), nB = q.n - nA, HL = 0.92, eA = sMax - HL - (nA - 1) * GO; st.push({ ...q, nA, nB, eA, eB: eA, xh: eA + (nA - 1) * GO, xb: eA + (nB - 1) * GO }); }
    else { const m = q.n - 7, a = Math.ceil(m / 2), b = m - a, wr = w + gap / 2; st.push({ ...q, a, b, wr, eA: sMax - wr - a * GO, eB: sMax - wr - b * GO, xw: sMax - wr }); }
    if (st[st.length - 1].eA < -sMax + 1.25) return null;
  }
  return { type, side, w, gap, dm, gal: 0, d0: h0, d1: h1, st };
}

// the flagged windows the house kit reports (their glass opens onto the real room): code = slot in the window table
export function windowTable(U) {
  let code = 0;
  return { n: () => code,
    win(pid, F, h, rd, d, cell) { const H = U.get(pid); if (!H) return null; code++; const w = { code, a: F.W(h.s0, h.y0, d), b: F.W(h.s1, h.y0, d), y0: h.y0, y1: h.y1, n: F.n, rd, f: h.f, attic: !!h.attic, french: !!h.french, cell }; H.wins.push(w); return w; },
    loft(pid, F, h, rd, col) { const H = U.get(pid); if (H && F.n[0] * H.n[0] + F.n[1] * H.n[1] > 0.9) H.lofts.push({ a: F.W(h.s0, h.y0, 0), b: F.W(h.s1, h.y0, 0), y0: h.y0, y1: h.y1, rd, col }); } };
}

// ---------------------------------------------------------------- the rooms
const PAPER = [['#e8dcc4', 'u_sprig'], ['#d9dccb', 'u_stripe'], ['#e6d2c2', 'u_sprig'], ['#d3dbe0', 'u_trellis'], ['#ead9b4', 'u_stripe'], ['#dcd0dc', 'u_sprig'], ['#cfd8c6', 'u_trellis'], ['#efe3cc', 'i_wall'], ['#e0cdb0', 'i_wall'], ['#d6dfe2', 'i_wall'], ['#e9d9c6', 'u_stripe'], ['#d8c8a8', 'u_trellis'], ['#e4d6d0', 'i_wall'], ['#cdd6cf', 'i_wall']];
const KIDPAPER = [['#cfdfe6', 'u_star'], ['#efe2b8', 'u_star'], ['#d8e4cc', 'u_star'], ['#ecd3cc', 'u_star'], ['#dcd6ea', 'u_star']];
const CURT = ['#7a2e28', '#5a6a52', '#a8824a', '#6a4a5a', '#4a5a6a', '#c8b48a', '#8a5a44', '#d8ccb4', '#7a8a8a', '#a86a5a', '#5a6a8a', '#b8a05a'];
const DUVET = ['#8a9aa8', '#c8b89a', '#7a8a6a', '#a87a6a', '#e0d8c8', '#6a7a9a', '#b8a0a8', '#9aa890', '#c49a5a', '#8a6a7a'];
const RUGS = ['#8a3a2e', '#6a3a2a', '#3a4a6a', '#7a5a3a', '#5a3a4a', '#4a5a4a', '#7a2a2a', '#5a4a2a'], RUG2 = ['#d8b878', '#e8dcc0', '#c8a060', '#a8b0a0', '#e0c8a0'], RUG3 = ['#2e3a58', '#3a2a24', '#4a5a3a', '#6a2a2a', '#2a3a3a'];
const PAINT = ['#8f9a8c', '#8a959e', '#a89a7a', '#9a8a7a', '#b8a888', '#78826f', '#a68a74', '#7a6a5a'], UPH = ['#74807a', '#94725a', '#80767e', '#6c7680', '#9a8468', '#8c5c50', '#76806a', '#a87c5e', '#66707c', '#8c8276'];
const OAKS = ['#b08a5a', '#8a6440', '#9a7048', '#7a5638', '#a07a50', '#94704c'], BOARDS = [[1, 1, 1], [1.12, 1.06, 0.98], [0.86, 0.82, 0.78], [1.05, 0.94, 0.82], [0.95, 0.95, 0.95]];
// a picture not yet in this room, and of those the one the house has least: no wall of three alike
const leastPic = (pics, fit, H, rnd) => { const U = [...new Set(pics)], n = p => 10 * fit.filter(f => f.k === 'frame' && f.pic === p).length + (H.pics[p] ?? 0), m = Math.min(...U.map(n)), L = U.filter(p => n(p) === m); return L[Math.floor(rnd() * L.length)]; };
const WOODS = ['#2a2220', '#a8843a', '#5a3a24', '#8a7a62', '#d8d0c0', '#3a4a44'];
const PICS = ['canal', 'portrait', 'vines', 'mountain', 'village', 'still', 'harbour', 'abstract', 'print'];
const TITLE = { cook: 'the kitchen', parents: 'the bedroom', child: "the children's room", teen: 'a bedroom', guest: 'the guest room', study: 'the study', music: 'the music room', bath: 'the bathroom', sewing: 'the sewing room', linen: 'the linen room', play: 'the playroom', studio: 'the studio', grandma: 'a bedroom', box: 'the box room', loft: 'the attic', den: 'the attic bedroom', drying: 'the drying loft', twin: 'the guest room', lodger: "the lodger's room", library: 'the library', sitting: 'the sitting room', dressing: 'the dressing room', models: 'the train room', winter: 'the garden room', games: 'the games room', photo: "the photographer's room", store: 'the apple store', hall: 'the landing', darkroom: 'the darkroom', cinema: 'the picture room', archive: 'the archive', costume: 'the wardrobe room' };
const DRYT = { wash: 'the drying loft', herbs: 'the herb loft', onions: 'the onion loft' };
// what a home wants upstairs, by who lives there (first the parents' room and the bathroom, then its own list)
const PROGRAM = { family: ['child', 'child', 'play', 'guest', 'study', 'linen'], reader: ['library', 'study', 'guest', 'linen', 'teen'], artist: ['studio', 'guest', 'teen', 'study', 'linen'], musician: ['music', 'guest', 'child', 'study', 'linen'], sewing: ['sewing', 'grandma', 'linen', 'guest', 'child'],
  stube: ['grandma', 'child', 'sewing', 'guest', 'linen'], salon: ['study', 'sitting', 'guest', 'linen', 'child'], cottage: ['child', 'grandma', 'sewing', 'guest', 'study'], kitchen: ['child', 'teen', 'linen', 'guest', 'study'], home: ['study', 'guest', 'child', 'linen', 'sewing'] };
// ... and what the bigger houses do with the rooms that are left, a different handful in each
const MORE = ['twin', 'lodger', 'sitting', 'dressing', 'models', 'winter', 'games', 'photo', 'teen', 'library', 'music', 'studio', 'grandma'], SMALL = new Set(['linen', 'sewing', 'study', 'dressing', 'teen', 'lodger', 'box', 'store']);
// a room must have what its name says; else the next idea is tried
const BEDS = ['bed', 'kidbed'], MUST = { cook: [['kitchen'], ['dining', 'teatable', 'gueridon']], parents: [BEDS, ['armoire', 'commode']], guest: [BEDS], grandma: [BEDS], child: [BEDS], teen: [BEDS, ['bureau']], twin: [BEDS], lodger: [BEDS, ['cane', 'armchair', 'kiddesk']], den: [BEDS], bath: [['tub'], ['washstand']], study: [['bureau'], ['bookcase']], library: [['bookcase'], ['armchair', 'cane', 'rocker']], music: [['upright']], sewing: [['sewing']], linen: [['linenpress']], play: [['traintable', 'dollhouse', 'toyshelf']], studio: [['easel'], ['painttable', 'canvases']], sitting: [['chester'], ['armchair', 'cane', 'rocker', 'ctable']], dressing: [['armoire'], ['chevalmirror', 'vanity']], models: [['traintable']], winter: [['cane'], ['plant']], games: [['babyfoot']], photo: [['camera'], ['backdrop']], store: [['applerack']], darkroom: [['darkbench']], cinema: [['moviescreen'], ['projector'], ['cinerow']], archive: [['bookcase']], costume: [['rail']] };
// a back room with no window on that side of the house (a neighbour's wall there): only uses that do without daylight
const DARK = ['darkroom', 'dressing', 'cinema', 'linen', 'archive', 'costume', 'box']; export const DARKOK = new Set([...DARK, 'store', 'bath', 'drying']);
// a house owns one of some things, a few of others (counted over the whole house, the ground floor too)
const CAP = { clock: 1, weddingchest: 1, cradle: 1, spinwheel: 1, gramophone: 1, telescope: 1, birdcage: 1, rods: 1, beekit: 1, noelbox: 1, pram: 1, shipmodel: 1, zinctub: 1, planchest: 1, mangle: 1, chesstable: 1, toybench: 1, rockinghorse: 1, demijohns: 1, camera: 1, babyfoot: 1, cello: 1, sledge: 1, rolls: 1, weigh: 1, trunk: 2, globe: 1, chevalmirror: 2, hatboxes: 2, suitcases: 2, dressform: 2, screen: 2, hatstand: 2, clotheshorse: 2, chester: 3, rocker: 2 };
// what else stands in a room of each kind; the ones that have been used least in the town come first
const ALSO = {
  cook: ['lowbooks', 'plantstand', 'seat', 'birdcage', 'clock', 'commode', 'gramophone', 'demijohns', 'stool', 'gueridon', 'bookcase', 'hatstand', 'basket'],
  parents: ['screen', 'weddingchest', 'gueridon', 'seat', 'lowbooks', 'hatstand', 'cradle', 'plantstand', 'trunk', 'hatboxes', 'suitcases', 'chester', 'sidetable', 'bench', 'clock'],
  guest: ['suitcases', 'seat', 'lowbooks', 'weddingchest', 'screen', 'plantstand', 'bookcase', 'gueridon', 'hatstand', 'sidetable', 'bench', 'trunk', 'chester'],
  grandma: ['spinwheel', 'weddingchest', 'seat', 'plantstand', 'lowbooks', 'gramophone', 'birdcage', 'gueridon', 'sidetable', 'bookcase', 'chester', 'screen', 'clock'],
  child: ['cradle', 'lowbooks', 'trunk', 'commode', 'dollhouse', 'pram', 'seat', 'birdcage', 'shipmodel', 'screen', 'boxes', 'bench', 'globe', 'plantstand', 'basket'],
  teen: ['gramophone', 'lowbooks', 'chesstable', 'commode', 'seat', 'suitcases', 'shipmodel', 'trunk', 'hatstand', 'globe', 'rods', 'chester', 'plantstand', 'bench'],
  twin: ['suitcases', 'lowbooks', 'seat', 'screen', 'plantstand', 'bookcase', 'hatstand', 'gueridon', 'sidetable', 'weddingchest', 'bench', 'chester'],
  lodger: ['suitcases', 'hatstand', 'shipmodel', 'seat', 'gueridon', 'birdcage', 'rods', 'chesstable', 'bookcase', 'plantstand', 'screen'],
  study: ['planchest', 'shipmodel', 'lowbooks', 'seat', 'chester', 'globe', 'plantstand', 'hatstand', 'commode', 'telescope', 'gueridon', 'bench', 'sidetable', 'clock'],
  library: ['planchest', 'chesstable', 'plantstand', 'seat', 'shipmodel', 'gueridon', 'lowbooks', 'chester', 'gramophone', 'sidetable', 'bench', 'telescope', 'clock'],
  music: ['gramophone', 'chester', 'seat', 'plantstand', 'lowbooks', 'gueridon', 'commode', 'screen', 'sidetable', 'bench', 'bookcase', 'clock'],
  sewing: ['mangle', 'hatboxes', 'seat', 'lowbooks', 'spinwheel', 'basket', 'plantstand', 'chester', 'screen', 'bookcase', 'clotheshorse', 'sidetable'],
  sitting: ['gramophone', 'chesstable', 'plantstand', 'weddingchest', 'seat', 'lowbooks', 'gueridon', 'shipmodel', 'birdcage', 'screen', 'sidetable', 'globe', 'clock'],
  games: ['chesstable', 'gramophone', 'lowbooks', 'seat', 'commode', 'plantstand', 'bookcase', 'bench', 'gueridon', 'sidetable', 'suitcases'],
  winter: ['plantstand', 'seat', 'birdcage', 'gueridon', 'basket', 'demijohns', 'bench', 'chester', 'sidetable', 'screen'],
  photo: ['planchest', 'screen', 'lowbooks', 'chester', 'hatstand', 'suitcases', 'seat', 'hatboxes', 'commode', 'plantstand', 'gueridon'],
  studio: ['planchest', 'screen', 'seat', 'plantstand', 'chester', 'commode', 'dressform', 'shipmodel', 'boxes', 'bench', 'gueridon', 'trunk'],
  models: ['boxes', 'seat', 'toybench', 'planchest', 'bookcase', 'shipmodel', 'chesstable', 'bench', 'globe', 'plantstand'],
  play: ['boxes', 'lowbooks', 'seat', 'chester', 'cradle', 'commode', 'pram', 'bench', 'plantstand', 'globe'],
  dressing: ['screen', 'hatboxes', 'suitcases', 'seat', 'weddingchest', 'rail', 'bench', 'trunk', 'gueridon', 'hatstand', 'linenpress'],
  linen: ['mangle', 'clotheshorse', 'linenpress', 'commode', 'weddingchest', 'seat', 'rolls', 'boxes', 'bench', 'armoire'],
  box: ['suitcases', 'rolls', 'noelbox', 'hatboxes', 'pram', 'cradle', 'birdcage', 'demijohns', 'beekit', 'rods', 'boxes', 'trunk', 'canvases', 'spinwheel', 'screen', 'seat', 'dressform', 'dollhouse', 'sledge', 'lowbooks'],
  store: ['demijohns', 'boxes', 'basket', 'sledge', 'beekit', 'rolls', 'noelbox', 'stool'],
  archive: ['lowbooks', 'boxes', 'suitcases', 'seat', 'trunk', 'globe', 'bench', 'gueridon', 'hatstand', 'commode'],
  costume: ['hatboxes', 'screen', 'suitcases', 'seat', 'dressform', 'weddingchest', 'trunk', 'bench', 'hatstand', 'commode'],
  cinema: ['lowbooks', 'seat', 'boxes', 'gramophone', 'gueridon', 'bench', 'suitcases', 'chester'],
  darkroom: ['boxes', 'stool', 'lowbooks', 'seat', 'canvases', 'planchest', 'commode', 'hatstand'],
  bath: ['boiler', 'bidet', 'zinctub', 'towelchair', 'stool', 'basket', 'linenpress', 'towelrail', 'plantstand', 'screen', 'commode', 'weigh', 'vanity', 'clotheshorse', 'bench'],
  den: ['telescope', 'shipmodel', 'gramophone', 'cello', 'chesstable', 'canvases', 'toybench', 'suitcases', 'birdcage', 'trunk', 'plantstand', 'globe', 'seat', 'commode', 'rods', 'rolls', 'sidetable', 'stool'],
  drying: ['basket', 'applerack', 'trunk', 'demijohns', 'mangle', 'clotheshorse', 'rolls', 'sledge', 'boxes', 'stool', 'beekit', 'zinctub', 'suitcases'],
};
// under the front of the roof: each house its own idea of it (dealt round the town, none twice until all have been used)
const LOFTS = ['observatory', 'reading', 'workshop', 'spinning', 'music', 'travels', 'theatre', 'games', 'keepsakes', 'bees', 'ships', 'garden', 'tea'], LOFTT = { observatory: 'the attic observatory', reading: 'the reading loft', workshop: 'the attic workshop', spinning: 'the spinning loft', music: 'the music loft', travels: 'the attic', theatre: 'the dressing-up loft', games: 'the games loft', keepsakes: 'the attic', bees: "the bee-keeper's loft", ships: 'the model loft', garden: 'the garden loft', tea: 'the attic' };
const TINY = new Set(['linen', 'dressing', 'box', 'store']);              // not in a big room
const LIGHT = new Set(['rug', 'frame', 'radiator', 'mat', 'plant']);

// dealt like cards: every idea once round the town before any comes again
function deck(L, seed) { let bag = []; let x = seed; const r = () => ((x = (x * 16807) % 2147483647) / 2147483647); return ok => { for (let t = 0; t < 2; t++) { const i = bag.findIndex(k => !ok || ok(k)); if (i >= 0) return bag.splice(i, 1)[0]; const b = L.slice(); for (let j = b.length - 1; j > 0; j--) { const q = Math.floor(r() * (j + 1)); [b[j], b[q]] = [b[q], b[j]]; } bag = bag.concat(b); } return null; }; }
export function designUppers(U, T) {
  // what the whole town has: how often each thing stands in each kind of room, and the sets already used (no two rooms alike)
  const TOWN = { use: new Map(), seen: new Set(), loft: deck(LOFTS, 7919), dark: deck(DARK, 104729), dry: deck(['wash', 'herbs', 'onions'], 1299709), form: deck([0, 1, 2, 3], 15485863), end: deck(['commode', 'lowbooks', 'bench', 'weddingchest', 'plantstand', 'hatstand', 'trunk', 'suitcases', 'birdcage', 'commode', 'lowbooks'], 32452843) };
  const FAM = MOREFAM.filter(n => !FAMILY.includes(n)); let nf = 0; const family = h => { const i = (h % 97 + nf * 29) % FAM.length; nf++; return FAM.length ? FAM.splice(i, 1)[0] : MOREFAM[h % MOREFAM.length]; };
  for (const H of U.values()) {
    const { p, n, sMax, hw, depth, side, stair: ST, storeys, h0, h1 } = H, r = [-n[1], n[0]], o = [p.cx + n[0] * p.hd, p.cz + n[1] * p.hd];
    H.F = { o, r, n, hw, W: (s, y, d) => [o[0] + r[0] * s + n[0] * d, y, o[1] + r[1] * s + n[1] * d] }; H.jet = p.jetty ?? 0; const I = H.I, front = (I.front ?? 0.32) - H.jet;
    const toF = q => [(q[0] - o[0]) * r[0] + (q[2] - o[1]) * r[1], -((q[0] - o[0]) * n[0] + (q[2] - o[1]) * n[1])];
    let seed = H.H % 2147483646 + 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), pick = L => L[Math.floor(rnd() * L.length)];
    // windows in the front frame: wall F / B / L / R, u along the wall
    for (const w of H.wins) { const a = toF(w.a), b = toF(w.b), nn = [w.n[0] * r[0] + w.n[1] * r[1], -(w.n[0] * n[0] + w.n[1] * n[1])];
      w.wall = nn[1] < -0.7 ? 'F' : nn[1] > 0.7 ? 'B' : nn[0] < -0.7 ? 'L' : 'R'; const k = w.wall === 'F' || w.wall === 'B' ? 0 : 1;
      w.u0 = Math.min(a[k], b[k]); w.u1 = Math.max(a[k], b[k]); w.out = k ? a[0] : a[1]; w.live = false; }
    H.lofts = H.lofts.map(w => { const a = toF(w.a), b = toF(w.b); return { u0: Math.min(a[0], b[0]), u1: Math.max(a[0], b[0]), y0: w.y0, y1: w.y1, rd: w.rd, col: w.col }; });
    const roofR = T.roofs.find(q => q.id === p.id), tanR = roofR?.tan ?? 0, eav = p.eaves;
    H.roof = H.attic ? { e: eav, tan: tanR, rise: tanR * hw } : null;
    if (H.attic && roofR) H.chim = roofR.chim.map(([a, b]) => { const x = p.cx + p.ux * a + roofR.v[0] * b, z = p.cz + p.uz * a + roofR.v[1] * b; return toF([x, 0, z]); });
    const I0 = I.was ?? I, theme = I0.theme ?? { home: 'reader', stube: 'stube', eclusier: 'cottage' }[I.id] ?? 'home', wishesOf = th => { const wishes = (PROGRAM[th] ?? PROGRAM.home).slice(); const m = MORE.filter(k => !wishes.includes(k)); while (m.length) wishes.push(m.splice(Math.floor(rnd() * m.length), 1)[0]); return wishes; }; let wishes = wishesOf(theme);
    H.oak = I0.oak ?? pick(OAKS); H.boards = pick(BOARDS); H.trim = pick(['#efe9dc', '#e6decb', '#d8d2c0', '#c9c2ae', '#b8bfae', '#a9b3b6']); H.carpet = rnd() < 0.55 ? pick(['#7a2e28', '#3e4a5a', '#5a6a4a', '#6a4a3a', '#7a5a2a']) : null; H.hallCol = pick(['#ece2cc', '#e4dcc8', '#dfe0d2', '#ead8bc', '#e8d6c6', '#d9dcd8']); H.hallDado = rnd() < 0.5;
    H.floors = []; let baths = 0, first = true, used = {};
    H.pics = {}; H.n = {}; for (const q of I0.fit) H.n[q.k] = (H.n[q.k] ?? 0) + 1; H.TOWN = TOWN; H.bath = { tile: new Set(), wall: new Set(), floor: new Set() }; H.wantClock = !H.n.clock && (H.H >>> 5) % 100 < 72;      // seven homes in ten have a longcase clock somewhere: one
    const nF = storeys.length;
    for (let f = 1; f <= nF; f++) {
      const sb = storeys[f - 1], up = storeys[f] ?? null, attic = !!sb.attic, y = sb.y1, h = attic ? 0 : H.L[f].h, sq = ST.st[f - 1], nx = ST.st[f] ?? null;
      const FL = { f, y, h, ceil: attic ? null : y + h - SLAB, attic, name: attic ? 'attic' : FLOORS[f], rooms: [] };
      // the hole in this floor: x from hA (over the departing side) / hB (the arriving side) to the party wall
      if (ST.type === 'straight') { FL.hole = { x0: sq.hole, x1: sq.eB, d0: ST.d0, d1: ST.d1 }; }
      else FL.hole = { hB: sq.eB, hA: nx ? Math.max(sq.eA, Math.min(nx.eA, sq.eA + 1.7)) : sq.eB };
      // a household of its own on this floor: a wall across the landing with its front door, the stair head left to everybody
      if (H.several && !attic) { FL.flat = { px: r3(Math.min(FL.hole.hA, FL.hole.hB, nx ? nx.eA : 99) - STAIRHEAD), d: r3((h0 + h1) / 2), w: 0.88, h: 2.04, name: 'Chez les ' + family(H.H >>> f) }; baths = 0; used = {}; wishes = wishesOf(Object.keys(PROGRAM)[(H.H >>> (3 * f)) % 10]); }
      const limit = k => FL.flat ? [-sMax, FL.flat.px - PART / 2] : ST.type === 'straight' ? [-sMax, sMax] : [-sMax, k === 'F' ? (nx ? Math.min(nx.eA, FL.hole.hA) : FL.hole.hA) : FL.hole.hB];   // how far along x a door can open on the landing
      const knee = attic ? hw - (1.0 + 0.2) / tanR : sMax;                                                       // attic rooms: a 1 m knee wall under the slope
      const sides = attic ? knee : sMax, W = H.wins.filter(w => attic ? w.attic && w.y0 < y + 1.6 : !w.attic && w.f === f);
      for (const zone of H.back ? ['F', 'B'] : ['F']) {
        if (attic && zone === 'B' && (H.chim ?? []).some(c => Math.abs(c[0]) < 1.2 && c[1] - 0.42 - h1 - PART < 1.05)) continue;      // the chimney stands right behind where the door would be: that end of the attic stays shut
        const d0 = zone === 'F' ? (attic ? Math.max(front, 0.34) : front) : h1 + PART, d1 = zone === 'F' ? h0 - PART : depth - WALL;
        const zw = W.filter(w => w.wall === zone).sort((a, b) => a.u0 - b.u0), lim = limit(zone).map(v => v * side).sort((a, b) => a - b);
        // partitions between the windows: every room at least 2.3 m wide (1.9 behind) and with its door on the landing
        const wMin = zone === 'F' ? 2.3 : d1 - d0 < 2 ? 3.3 : 2.0, total = 2 * sides, nWant = attic ? 1 : total > 13 ? 3 : total > 10.8 && d1 - d0 > 4 ? 3 : total > 5.5 ? 2 : 1;
        const okCut = (c, lo, hi) => c - lo >= wMin && hi - c >= wMin && !zw.some(w => c + 0.06 > w.u0 - 0.28 && c - 0.06 < w.u1 + 0.28);
        const cuts = []; const spots = []; for (let c = -sides + wMin; c <= sides - wMin; c += 0.05) spots.push(c);
        for (let k = 1; k < nWant; k++) { const lo = cuts.length ? cuts[cuts.length - 1] : -sides, tgt = lo + (sides - lo) * (1 / (nWant - k + 1)) + (rnd() - 0.5) * 0.7; let b = null, bd = 9;
          for (const c of spots) { if (!okCut(c, lo, sides)) continue; const a1 = Math.max(lo, lim[0]), b1 = Math.min(c, lim[1]), a2 = Math.max(c, lim[0]), b2 = lim[1]; if (b1 - a1 < LINE || b2 - a2 < LINE) continue; const e = Math.abs(c - tgt); if (e < bd) { bd = e; b = c; } }
          if (b == null) break; cuts.push(r3(b)); }
        const E = [-sides, ...cuts, sides];
        for (let k = 0; k + 1 < E.length; k++) {
          const R = { f, zone, s0: r3(k ? E[k] + PART / 2 : E[k]), s1: r3(k + 2 < E.length ? E[k + 1] - PART / 2 : E[k + 1]), d0: r3(d0), d1: r3(d1), y, ceil: FL.ceil, attic, wins: [], doors: [], fit: [], lamps: [] };
          for (const w of zw) if (w.u0 >= R.s0 + 0.05 && w.u1 <= R.s1 - 0.05) { R.wins.push(w); w.live = true; }
          if (!attic) for (const w of W) { if (w.wall === 'L' && k === 0 || w.wall === 'R' && k + 2 === E.length) if (w.u0 >= R.d0 + 0.12 && w.u1 <= R.d1 - 0.12) { R.wins.push(w); w.live = true; } }
          // the door: beside the partition (its leaf folds back along it), else near the stair head
          const lo = Math.max(R.s0, lim[0]), hi = Math.min(R.s1, lim[1]), dw = 0.84, nearL = k > 0, nearR = k + 2 < E.length; let ds, hinge;
          if (nearR && R.s1 <= lim[1] + 0.01) { ds = R.s1 - 0.16 - dw / 2; hinge = 1; } else if (nearL && R.s0 >= lim[0] - 0.01) { ds = R.s0 + 0.16 + dw / 2; hinge = -1; }
          else if (lo <= R.s0 + 0.01) { ds = lo + 0.16 + dw / 2; hinge = -1; } else { ds = hi - 0.16 - dw / 2; hinge = 1; }
          if (ds - dw / 2 < lo - 0.01 || ds + dw / 2 > hi + 0.01) ds = (lo + hi) / 2;
          if (attic) { const m = hw - 2.3 / tanR - dw / 2, xm = Math.min(m, ST.st[f - 1].eB - 0.44); ds = side * Math.max(-m, xm - 0.0); hinge = -side; }
          R.doors.push({ wall: zone === 'F' ? 'B' : 'F', u: r3(ds), w: dw, h: 2.04, hinge });
          FL.rooms.push(R);
        }
      }
      // the landing's own windows: at the back when the hall runs to the back wall, and at the side, on the landing only (not across a flight)
      FL.hallWins = attic ? [] : W.filter(w => { const x0 = Math.min(side * w.u0, side * w.u1), x1 = Math.max(side * w.u0, side * w.u1);
        if (w.wall === 'B' && !H.back) return x0 > -sMax + 0.05 && (ST.type === 'straight' ? x1 < FL.hole.x0 - 0.05 && (!nx || x1 < nx.eA) || (x0 > ST.st[f - 1].eB + 0.02 && x1 < sMax - 0.02) : x1 < Math.min(FL.hole.hB, nx ? nx.eA : 99) - 0.05);
        if ((w.wall === 'L' || w.wall === 'R') && w.u0 > h0 + 0.05 && w.u1 < h1 - 0.05) return (w.wall === 'L' ? -1 : 1) * side < 0; return false; });
      for (const w of FL.hallWins) { w.live = true; w.room = H.hallRoom ??= {}; }
      H.floors.push(FL);
      // who gets which room: the parents the best front room, one bathroom behind (or the smallest room), then the home's own wishes
      const rs = FL.rooms, dark = R => !R.wins.length, area = R => (R.s1 - R.s0) * (R.d1 - R.d0), narrow = R => Math.min(R.s1 - R.s0, R.d1 - R.d0) < 2.35;
      if (attic) rs.forEach((R, i) => { R.kind = i === 0 ? (theme === 'artist' ? 'studio' : pick(['den', 'loft', 'den', 'play', 'loft'])) : pick(['drying', 'box', 'drying', 'box']); });
      else { const left = rs.slice();
        if (FL.flat) { const lit = left.filter(R => !dark(R)), take = (R, k) => { R.kind = k; left.splice(left.indexOf(R), 1); };      // a flat: the kitchen to live in, a bedroom, a bathroom, then what the household likes
          const ck = lit.slice().sort((a, c) => (narrow(a) - narrow(c)) || area(c) - area(a) + (rs.length > 2 ? 0 : (a.zone < c.zone ? -9 : 9)))[0] ?? left[0]; take(ck, 'cook');
          const lo = R => Math.min(R.s1 - R.s0, R.d1 - R.d0), hi = R => Math.max(R.s1 - R.s0, R.d1 - R.d0), pr = lit.filter(R => R !== ck && lo(R) > 2.2).sort((a, c) => (narrow(a) - narrow(c)) || area(c) - area(a))[0]; if (pr) take(pr, 'parents'); else ck.studio = true;
          const ba = left.filter(R => (dark(R) || area(R) < 20) && (lo(R) > 1.9 || hi(R) > 3.2)).sort((a, c) => (dark(c) - dark(a)) || area(a) - area(c))[0]; if (ba) take(ba, 'bath'); else (pr ?? ck).cabin = true; }      // (no room a bath fits in: a shower cabin stands in the bedroom)
        else if (first) { const b = left.filter(R => R.zone === 'F').sort((a, c) => (dark(a) - dark(c)) || area(c) - area(a))[0]; b.kind = 'parents'; left.splice(left.indexOf(b), 1); first = false; }
        if (!FL.flat && left.length && (baths === 0 || (baths === 1 && f >= 3 && left.length > 1))) { const b = left.slice().sort((a, c) => (dark(c) - dark(a)) || (narrow(c) - narrow(a)) || (a.zone < c.zone ? -1 : 1) || area(a) - area(c)).filter(R => R.zone === 'B' || !left.some(q => q.zone === 'B'))[0]; b.kind = 'bath'; baths++; left.splice(left.indexOf(b), 1); }
        for (const R of left) { if (dark(R)) { R.kind = TOWN.dark(k => !used[k] && !rs.some(q => q !== R && q.kind === k) && (k !== 'cinema' || (area(R) > 11 && !narrow(R)))) ?? 'box'; continue; } const k = narrow(R) ? wishes.findIndex(w => SMALL.has(w)) : wishes.findIndex(w => area(R) < 13 || !TINY.has(w)); R.kind = (k < 0 ? null : wishes.splice(k, 1)[0]) ?? (narrow(R) ? (used.box ? 'store' : 'box') : 'guest'); } }
      for (const R of rs) for (const w of R.wins) w.room = R;
      rs.forEach((R, i) => { R.id = `${H.id}-${f}${R.zone}${i}`; 
        // furnished; if the room will not take what it needs (a bed that leaves no way round it), first a smaller set, then another use for it
        const need = k => FL.flat && k === 'bath' ? [...MUST.bath, ['wc']] : R.cabin ? [...MUST[k], ['sdb']] : MUST[k] ?? [], real = () => R.fit.filter(f => !LIGHT.has(f.k)).length, good = () => need(R.kind).every(g => R.fit.some(f => g.includes(f.k))) && real() >= (area(R) > 9 ? 4 : area(R) > 5.5 ? 3 : 2), was = R.kind;
        const other = attic ? ['loft', 'den', 'drying', 'box'] : dark(R) ? DARK.filter(k => k !== was && !used[k] && k !== 'cinema').concat('box', 'store') : wishes.filter(k => narrow(R) ? SMALL.has(k) : area(R) < 13 || !TINY.has(k)).slice(0, 5).concat(['box', 'store', 'linen'].sort((a, b) => (used[a] ?? 0) - (used[b] ?? 0)));
        const tries = [[was, 0], [was, 1], ...(was === 'parents' || was === 'bath' || was === 'cook' ? [] : other.map(k => [k, 0]))]; let best = null, twin = null;
        const setOf = () => R.kind + ' ' + (R.kind === 'loft' ? R.idea + ' ' : '') + R.fit.filter(f => !LIGHT.has(f.k)).map(f => f.k).sort().join(' ');
        seek: for (const [k, slim] of tries) for (let t = 0; t < (area(R) > 7 ? 7 : 3); t++) { R.kind = k; R.fit = []; R.lamps = []; R.ex = []; R.chim = null; R.slim = slim; if (k === 'loft') R.idea ??= TOWN.loft(); if (k === 'drying') R.dry ??= TOWN.dry(); furnish(H, R, rnd, pick, knee);
          if (good()) { best = null; if (!TOWN.seen.has(setOf())) { twin = null; break seek; } twin ??= { ...R }; continue; }                    // a set some other room in the town has already: shuffle again
          if (twin) continue; const q = [real() + (k === was ? 1.5 : 0) - 3 * need(k).filter(g => !R.fit.some(f => g.includes(f.k))).length, { ...R }]; if (!best || q[0] > best[0]) best = q; if (t) break; }
        if (twin) { Object.assign(R, twin); best = null; } if (best) { Object.assign(R, best[1]); R.poor = true; } if (R.kind !== was) { const k = wishes.indexOf(R.kind); if (k >= 0) wishes.splice(k, 1, was); }
        TOWN.seen.add(setOf()); for (const f of R.fit) H.n[f.k] = (H.n[f.k] ?? 0) + 1; for (const e of R.ex) TOWN.use.set(R.kind + e, (TOWN.use.get(R.kind + e) ?? 0) + 1); if (R.kind === 'bath') { H.bath.tile.add(R.tile); H.bath.wall.add(R.wallCol); H.bath.floor.add(R.floor); }
        used[R.kind] = (used[R.kind] ?? 0) + 1; R.title = R.kind === 'bath' && !R.fit.some(f => f.k === 'tub') ? 'the washroom' : R.kind === 'loft' ? LOFTT[R.idea] : R.kind === 'drying' ? DRYT[R.dry] : TITLE[R.kind]; });
    }
    // what stands against the end wall of each landing (and by the foot of the stair), where a door does not need the room
    H.hallForm = TOWN.form(); H.ends = [null, ...H.floors].map((FL, k) => { const x = Math.min(...(FL ? FL.rooms.map(R => side * R.doors[0].u) : [side * H.doorS])) - 0.42 + sMax; if (x <= 0.52 || FL?.attic || FL?.hallWins.some(w => w.wall === (side > 0 ? 'L' : 'R'))) return null;
      const q = H.wantClock && !H.n.clock && k ? 'clock' : TOWN.end(e => (H.n[e] ?? 0) < (CAP[e] ?? 9)) ?? 'lowbooks'; H.n[q] = (H.n[q] ?? 0) + 1; return q; });
    if (I.hotel) dressHotel(H);                                              // (drawn as a home first: the town's own dealing of furniture stays as it was)
    H.windowCount = H.wins.filter(w => w.live).length;
  }
}

// ---------------------------------------------------------------- furnishing one room
const hit = (a, b, m = 0) => a[0] < b[1] + m && b[0] < a[1] + m && a[2] < b[3] + m && b[2] < a[3] + m;
const FACE = { F: '+d', B: '-d', L: '+s', R: '-s' }, TURN = { '-d': 0, '+d': 0, '+s': 1, '-s': 1 };
// Math.hypot(a, b) < r, to the last bit, without its cost where the answer is plain
const within2 = (a, b, r) => { const q = a * a + b * b, r2 = r * r; return q < r2 * (1 - 1e-12) || !(q > r2 * (1 + 1e-12)) && Math.hypot(a, b) < r; };
const rectOf = it => TURN[it.face] ? [it.s - it.dp / 2, it.s + it.dp / 2, it.d - it.w / 2, it.d + it.w / 2] : [it.s - it.w / 2, it.s + it.w / 2, it.d - it.dp / 2, it.d + it.dp / 2];
function furnish(H, R, rnd, pick, knee) {
  const fit = R.fit, hard = [], zone = [], tall = [], K = R.kind, y = R.y, W = R.s1 - R.s0, D = R.d1 - R.d0, area = W * D, roof = H.roof;
  const room = s => R.attic ? (H.hw - Math.abs(s)) * roof.tan - 0.2 : R.ceil - y;                                  // headroom at s
  const wallLen = w => w === 'L' || w === 'R' ? [R.d0, R.d1] : [R.s0, R.s1];
  // doors: the opening, the leaf folded back into the room along its hinge side, a clear way in
  for (const o of R.doors) { const dB = o.wall === 'B' ? R.d1 : R.d0, sg = o.wall === 'B' ? -1 : 1, box = (a, b, c, e) => [a, b, Math.min(dB, dB), 0] && [a, b, Math.min(dB + sg * c, dB + sg * e), Math.max(dB + sg * c, dB + sg * e)];
    hard.push(box(o.u - o.w / 2 - 0.1, o.u + o.w / 2 + 0.1, 0, 0.35)); zone.push(box(o.u - o.w / 2, o.u + o.w / 2, 0, 1.25));
    const hs = o.u + o.hinge * (o.w / 2 + 0.02); hard.push(box(hs - 0.06, hs + 0.06, 0, o.w + 0.04)); }
  for (const c of R.attic ? H.chim ?? [] : []) if (c[1] > R.d0 && c[1] < R.d1) { const q = [c[0] - 0.36, c[0] + 0.36, Math.max(R.d0, c[1] - 0.42), Math.min(R.d1, c[1] + 0.42)]; hard.push(q); R.chim = q; }
  const rugX = () => ({ col: pick(RUGS), pat: Math.floor(rnd() * 4), c2: pick(RUG2), c3: pick(RUG3) });
  const free = (Q, m = 0.02) => Q[0] >= R.s0 - 0.001 && Q[1] <= R.s1 + 0.001 && Q[2] >= R.d0 - 0.001 && Q[3] <= R.d1 + 0.001 && !hard.some(h => hit(Q, h, m)) && !zone.some(z => hit(Q, z, 0));
  const winsOn = w => R.wins.filter(q => q.wall === w);
  // radiators under the windows that have a sill (bathrooms and living rooms alike)
  if (!R.attic) for (const w of R.wins) { if (w.y0 - y < 0.6) continue; const uc = (w.u0 + w.u1) / 2, ww = Math.min(0.9, w.u1 - w.u0 - 0.1), t = w.wall, off = 0.07;
    const it = { k: 'radiator', s: r3(t === 'L' ? R.s0 + off : t === 'R' ? R.s1 - off : uc), d: r3(t === 'F' ? R.d0 + off : t === 'B' ? R.d1 - off : uc), w: r3(ww), dp: 0.12, h: 0.6, face: FACE[t] }, Q = rectOf(it);
    if (!hard.some(h => hit(Q, h, 0.02))) { fit.push(it); hard.push(Q); } }
  // against a wall; low things may stand under a sill, tall ones keep clear of windows and drapes; use = clear depth in front
  const ON = new Set();
  const full = k => (H.n[k] ?? 0) + fit.filter(f => f.k === k).length >= (CAP[k] ?? 99) || (k === 'clock' && !H.wantClock);
  const onWall = (sides, k, w, dp, h, extra = {}, at = 0.5, use = 0.55) => { if (full(k)) return null;
    for (const t of Array.isArray(sides) ? sides : [sides]) { const [a, b] = wallLen(t), len = b - a; if (len < w + 0.04) continue;
      for (let q = 0; q <= 1; q += 0.04) for (const sg of [1, -1]) { const uu = at + sg * q; if (uu < 0 || uu > 1) continue; const al = a + w / 2 + 0.02 + uu * (len - w - 0.04);
        if (winsOn(t).some(v => al - w / 2 < v.u1 + 0.4 && al + w / 2 > v.u0 - 0.4 && (h > v.y0 - y - 0.04 || v.y0 - y < 0.6))) continue;
        const it = { k, s: r3(t === 'L' ? R.s0 + dp / 2 + 0.01 : t === 'R' ? R.s1 - dp / 2 - 0.01 : al), d: r3(t === 'F' ? R.d0 + dp / 2 + 0.01 : t === 'B' ? R.d1 - dp / 2 - 0.01 : al), w, dp, h, face: FACE[t], ...extra }, Q = rectOf(it);
        if (!free(Q) || room(Math.max(Math.abs(Q[0]), Math.abs(Q[1]))) < h + 0.06) continue;
        const Z = t === 'L' ? [Q[1], Q[1] + use, Q[2], Q[3]] : t === 'R' ? [Q[0] - use, Q[0], Q[2], Q[3]] : t === 'F' ? [Q[0], Q[1], Q[3], Q[3] + use] : [Q[0], Q[1], Q[2] - use, Q[2]];
        if (hard.some(z => hit(Z, z, 0))) continue;
        fit.push(it); hard.push(Q); zone.push(Z); if (h > 1.2) { tall.push([t, al - w / 2, al + w / 2]); ON.add(it); } return it; } }
    return null; };
  const onFloor = (k, w, dp, h, face, extra = {}, pref = [0.5, 0.5], margin = 0.3, minRoom = 0) => { if (full(k)) return null;
    const spots = []; for (let i = 0; i <= 14; i++) for (let j = 0; j <= 14; j++) spots.push([Math.hypot(i / 14 - pref[0], j / 14 - pref[1]), i / 14, j / 14]); spots.sort((a, b) => a[0] - b[0]);
    for (const [, uu, v] of spots) { const it = { k, s: r3(R.s0 + 0.2 + uu * (W - 0.4)), d: r3(R.d0 + 0.2 + v * (D - 0.4)), w, dp, h, face, ...extra }, Q = rectOf(it), M = [Q[0] - margin, Q[1] + margin, Q[2] - margin, Q[3] + margin];
      if (!free(Q) || hard.some(z => hit(M, z, 0)) || room(Math.max(Math.abs(Q[0]), Math.abs(Q[1]))) < Math.max(h + 0.1, minRoom)) continue;
      if (R.wins.some(q => q.wall === 'F' && h > 0.6 && Q[2] < R.d0 + 0.3 && Q[0] < q.u1 + 0.3 && Q[1] > q.u0 - 0.3)) continue;
      fit.push(it); hard.push(Q); zone.push(M); return it; }
    return null; };
  const rug = (s, d, w, dp, face = '-d') => { const c = { k: 'rug', s: r3(s), d: r3(d), w: r3(w), dp: r3(dp), face, ...rugX() }, Q = rectOf(c); if (w < 0.6 || dp < 0.6 || Q[0] < R.s0 || Q[1] > R.s1 || Q[2] < R.d0 || Q[3] > R.d1 || fit.some(f => f.k === 'rug' && hit(Q, rectOf(f), 0.05)) || (R.chim && hit(Q, R.chim))) return null; fit.push(c); return c; };
  const doorS = R.doors[0].u, away = doorS > (R.s0 + R.s1) / 2 ? 'L' : 'R', near = away === 'L' ? 'R' : 'L', inn = R.zone === 'F' ? 'B' : 'F', out = R.zone === 'F' ? 'F' : 'B';   // out = the window wall
  const bedRug = b => { if (!b) return; const a = { '-d': [0, -1], '+d': [0, 1], '+s': [1, 0], '-s': [-1, 0] }[b.face], off = b.dp / 2 + 0.5; rug(b.s + a[0] * off, b.d + a[1] * off, Math.min(1.9, b.w), 0.8, b.face); };
  const fresh = (L, had) => { const q = L.filter(v => !had.has(v)); return pick(q.length ? q : L); };                 // (the house's other bathroom looks different)
  const paper = K === 'child' || K === 'play' ? pick(KIDPAPER) : K === 'bath' ? [fresh(['#eef0ea', '#e2ebe6', '#f0e8d8', '#dfe7ec', '#efe2d4', '#e6e6d2', '#ece0e2'], H.bath.wall), 'i_wall'] : pick(PAPER);
  R.wallCol = R.attic ? pick(['#efe8d8', '#e8dfca', '#e6e2d6']) : paper[0]; R.wallMat = R.attic ? 'i_wall' : paper[1]; R.oak = H.oak; R.curtain = K === 'bath' ? '#f0ece2' : pick(CURT); R.net = rnd() < 0.35;
  const wet = K === 'bath' || K === 'darkroom'; R.floor = K === 'bath' ? fresh(['i_damier', 'i_terra', 'i_mosaic', 'i_floor', 'i_flags', 'i_boards'], H.bath.floor) : K === 'darkroom' ? 'i_terra' : 'i_boards'; if (R.floor === 'i_boards' && !R.attic && R.zone === 'F' && ['parents', 'sitting', 'study', 'library', 'music', 'guest', 'winter', 'games'].includes(K) && (H.p.style === 'block' || (H.p.style === 'canal' || H.p.style === 'stone') && ['salon', 'musician', 'reader'].includes(H.I.theme) && R.f === 1)) R.floor = 'u_chevron';      // (the best rooms of the better houses: point de Hongrie)
  R.floorTint = R.floor === 'i_boards' || R.floor === 'u_chevron' ? H.boards : [1, 1, 1]; R.tile = K === 'bath' ? fresh(['#f2ecdc', '#d6e4de', '#e4dfe8', '#d4e0ea', '#ece0c0', '#c4d4c4', '#ead6cc', null, null], H.bath.tile) : null; R.dado = K === 'bath' ? (R.tile ? 0 : 1.05) : !R.attic && !wet && rnd() < 0.3 ? 0.9 : 0;
  R.lampKind = K === 'bath' || rnd() < 0.3 ? 'globe' : R.attic || rnd() < 0.15 ? 'bulb' : 'shade'; R.seed = Math.floor(rnd() * 1000) + 1;
  const chairs = ['cane', 'rocker', 'armchair'], stand = (pref) => { const c = pick(chairs); return c === 'armchair' ? onFloor('armchair', 0.8, 0.8, 0.88, pick(['-d', '+s', '-s']), { col: pick(UPH) }, pref, 0.2) : c === 'rocker' ? onFloor('rocker', 0.56, 0.8, 1.05, pick(['+s', '-s']), {}, pref, 0.2) : onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, pref, 0.2); };
  // the things a room has besides what its name says, by name; the least used in the town first
  const cor = () => pick([0.02, 0.98]), end = R.zone === 'F' ? [0.96, 0.04] : [0.04, 0.96], EX = {
    lowbooks: () => onWall([near, away, inn], 'lowbooks', pick([1.0, 1.2, 1.4]), 0.32, 0.85, {}, rnd(), 0.4), commode: () => onWall([away, near, inn], 'commode', 1.0, 0.5, 0.85, { mirror: rnd() < 0.5, col: rnd() < 0.5 ? pick(PAINT) : undefined }, rnd(), 0.45), chester: () => onWall([near, away, inn], 'chester', 1.5, 0.86, 0.78, { n: 2, col: pick(UPH) }, rnd(), 0.45),
    trunk: () => onWall([away, near, inn], 'trunk', 0.95, 0.5, 0.5, { col: pick(RUGS) }, rnd(), 0.3), armoire: () => onWall([near, away, inn], 'armoire', 1.1, 0.6, 2.1, { col: rnd() < 0.5 ? pick(PAINT) : undefined }, rnd(), 0.5), bookcase: () => onWall([near, away, inn], 'bookcase', 1.1, 0.34, 2.1, {}, rnd(), 0.45), gueridon: () => onFloor('gueridon', 0.55, 0.55, 0.62, '-d', { top: pick(['#ece8e0', '#b8b2a6', '#6a6a66', '#8a5a4a']) }, [rnd(), rnd()], 0.2),
    seat: () => stand([rnd(), rnd()]), clock: () => onWall([near, away, inn], 'clock', 0.5, 0.3, 2.0, { col: H.clockCol ??= pick(['#5a321e', '#3e5048', '#7a4a2a', '#34303a', '#8a6a48', '#6a2e26', '#4a5a6a']) }, rnd(), 0.3), sidetable: () => onFloor('sidetable', 0.45, 0.45, 0.6, '-d', { shade: pick(['#e8d8b0', '#d8b8a0', '#c8d0b0', '#e0d0d0']), base: pick(['#5a6a5a', '#8a5a4a', '#4a5a7a', '#c8b48a']), book: pick(RUGS) }, [cor(), rnd()], 0.1), bench: () => onWall([inn, near, away, out], 'bench', 1.1, 0.42, 0.45, {}, rnd(), 0.35),
    screen: () => onWall([away, near, inn], 'screen', 1.35, 0.42, 1.65, {}, cor(), 0.2), hatstand: () => onFloor('hatstand', 0.46, 0.46, 1.85, '-d', {}, [cor(), pick(end)], 0.05), plantstand: () => R.wins.length ? onFloor('plantstand', 0.42, 0.42, 1.25, '-d', {}, [cor(), R.zone === 'F' ? 0.02 : 0.98], 0.03) : null, weddingchest: () => onWall([away, inn, near, out], 'weddingchest', 1.25, 0.55, 0.62, {}, rnd(), 0.45),
    cradle: () => onFloor('cradle', 0.56, 0.95, 0.85, pick(['+s', '-s', '-d']), {}, [cor(), rnd()], 0.1), spinwheel: () => onFloor('spinwheel', 0.5, 0.98, 1.1, pick(['-d', '+s', '-s']), {}, [cor(), rnd()], 0.15), gramophone: () => onWall([away, near, inn], 'gramophone', 0.52, 0.5, 1.35, {}, cor(), 0.4), chesstable: () => onFloor('chesstable', 0.62, 1.45, 0.75, pick(['-d', '+s']), {}, [rnd(), rnd()], 0.18),
    suitcases: () => onWall([near, inn, away], 'suitcases', 0.76, 0.46, 0.85, {}, cor(), 0.25), birdcage: () => onFloor('birdcage', 0.42, 0.42, 1.55, '-d', {}, [cor(), pick(end)], 0.06), rods: () => onWall(R.attic ? [inn, out] : [near, away, inn], 'rods', 0.9, 0.26, 1.72, {}, cor(), 0.25), demijohns: () => onWall([near, away, inn], 'demijohns', 1.2, 0.46, 0.6, {}, rnd(), 0.3), beekit: () => onWall([near, away, inn], 'beekit', 1.15, 0.5, 0.9, {}, rnd(), 0.4),
    noelbox: () => onWall([away, near, inn], 'noelbox', 0.95, 0.5, 0.5, {}, rnd(), 0.3), pram: () => onFloor('pram', 0.52, 1.0, 1.05, pick(['+s', '-s', '-d']), {}, [cor(), rnd()], 0.08), shipmodel: () => onWall([inn, near, away], 'shipmodel', 0.95, 0.36, 1.3, {}, rnd(), 0.4), planchest: () => onWall([near, away, inn], 'planchest', 1.2, 0.72, 0.8, {}, rnd(), 0.6), mangle: () => onWall([near, away, inn], 'mangle', 0.95, 0.5, 1.25, {}, rnd(), 0.5),
    clotheshorse: () => onFloor('clotheshorse', 0.95, 0.44, 1.2, pick(['-d', '+s']), {}, [rnd(), rnd()], 0.15), hatboxes: () => onWall([near, away, inn], 'hatboxes', 0.48, 0.46, 1.05, {}, cor(), 0.25), rolls: () => onWall([away, near, inn], 'rolls', 1.7, 0.46, 0.4, {}, rnd(), 0.25), toybench: () => onWall([near, away, inn, out], 'toybench', 1.5, 0.6, 0.86, {}, rnd(), 0.6), globe: () => onFloor('globe', 0.5, 0.5, 1.0, '-d', {}, [cor(), rnd()], 0.08), telescope: () => R.wins.some(w => w.wall === 'F' || w.wall === 'B') ? onFloor('telescope', 0.6, 0.6, 1.4, R.zone === 'F' ? '-d' : '+d', {}, [0.3 + rnd() * 0.4, R.zone === 'F' ? 0.1 : 0.9], 0.05) : null,
    boxes: () => onWall([near, away, inn], 'boxes', 1.15, 0.58, 0.95, {}, rnd(), 0.3), basket: () => onWall([out, near, away, inn], 'basket', 0.5, 0.42, 0.45, { linen: true }, rnd(), 0.2), stool: () => onFloor('stool', 0.34, 0.34, pick([0.44, 0.6]), '-d', {}, [rnd(), rnd()], 0.12), canvases: () => onWall([near, away, inn], 'canvases', 1.0, 0.4, 0.92, {}, rnd(), 0.3), cello: () => onFloor('cello', 0.5, 0.5, 1.25, '-d', {}, [rnd(), rnd()], 0.1), sledge: () => onWall([near, away, inn], 'sledge', 1.1, 0.42, 0.4, {}, cor(), 0.2), applerack: () => onWall([near, away, inn], 'applerack', 1.3, 0.5, 0.9, {}, rnd(), 0.4),
    dressform: () => onFloor('dressform', 0.45, 0.45, 1.5, '-d', { col: pick(DUVET) }, [cor(), rnd()], 0.08), dollhouse: () => onWall([near, away, inn], 'dollhouse', 0.8, 0.42, R.attic ? 0.9 : 1.25, { col: pick(['#d8b8a8', '#c8d0b8', '#e0d4b0']) }, rnd(), 0.4), linenpress: () => onWall([near, inn, away], 'linenpress', 0.9, 0.42, 1.9, { col: pick(PAINT) }, rnd(), 0.5), rail: () => onWall([away, near, inn], 'rail', 1.5, 0.56, 1.7, {}, rnd(), 0.4), boiler: () => onWall([out, away, near, inn], 'boiler', 0.52, 0.52, 1.72, { yc: r3(R.ceil - y) }, cor(), 0.45),
    bidet: () => onWall([near, inn, away, out], 'bidet', 0.4, 0.58, 0.45, {}, rnd(), 0.4), zinctub: () => onWall([near, away, inn], 'zinctub', 0.62, 0.3, 1.15, {}, cor(), 0.25), towelchair: () => onFloor('towelchair', 0.42, 0.42, 0.93, pick(['-d', '+s', '-s']), {}, [rnd(), rnd()], 0.12), towelrail: () => onWall([near, away, inn], 'towelrail', 0.75, 0.3, 0.95, { c: [pick(DUVET), pick(RUGS)] }, rnd(), 0.35), weigh: () => onWall([near, away, inn], 'weigh', 0.46, 0.5, 1.6, {}, rnd(), 0.4), vanity: () => onWall([out, near, away], 'vanity', 1.0, 0.45, 0.76, { cloth: pick(['#e8dcd0', '#d8c8c0', '#c8d0c8', '#dcd8c0']) }, 0.5, 0.75) };
  const also = (L, n) => { const U = H.TOWN.use, ord = (L ?? []).filter(k => EX[k] && !full(k)).map(k => [(U.get(K + k) ?? 0) + rnd() * 1.6, k]).sort((a, b) => a[0] - b[0]); for (const [, k] of ord) { if (n <= 0) break; const l = fit.length, was = new Set(fit.map(f => f.k)), q = EX[k](); if (!q) continue; if (was.has(q.k) && !(q.k === 'armoire' && K === 'dressing')) { fit.length = l; hard.pop(); zone.pop(); if (q.h > 1.2 && ON.has(q)) tall.pop(); continue; } R.ex.push(k); n--; } };
  // a line from rafter to rafter under the slopes (or wall to wall), y above the floor
  const line = (what, y0, d) => { const x = R.attic ? H.hw - (y0 + 0.2) / roof.tan : null, a = R.attic ? Math.max(R.s0, -x) : R.s0, b = R.attic ? Math.min(R.s1, x) : R.s1; let dd = R.d0 + D * d; if (R.chim && dd > R.chim[2] - 0.2 && dd < R.chim[3] + 0.2 && a < R.chim[1] && b > R.chim[0]) dd = R.chim[2] - 0.35 > R.d0 + 0.5 ? R.chim[2] - 0.35 : R.chim[3] + 0.35; if (dd > R.d1 - 0.3 || b - a < 1.2) return; fit.push({ k: 'dryline', s: r3((a + b) / 2), d: r3(dd), w: r3(b - a), dp: 0.3, y: y0, h: 0.05, face: '-d', what, keep: R.attic ? r3((b - a) / 2 - 0.45) : undefined }); };
  // beds: the head on the wall away from the door, else the partition behind, else beside the window
  const bed = (dbl, extra = {}) => { const w = dbl ? 2.6 : 1.9, e = { ns: true, col: pick(DUVET), throw: pick(RUGS), frame: rnd() < 0.4 ? pick(PAINT) : undefined, ...extra };
    const b = (R.slim ? null : onWall([away, inn, near], 'bed', w, 2.05, 1.05, e, 0.45, 0.6) ?? onWall([away, inn, near], 'bed', 1.55, 2.05, 1.05, { ...e, ns: false }, 0.5, 0.55)) ?? (R.slim && Math.min(W, D) < 3.2 ? kidbed(0.3, { frame: rnd() < 0.5 ? H.oak : pick(PAINT) }) : null) ?? onWall([away, inn, near, out], 'bed', 1.02, 2.0, 1.05, { ...e, ns: false }, 0.2, 0.5); bedRug(b); return b; };
  const kidbed = (at = 0.3, extra = {}) => { const e = { col: pick(DUVET), frame: pick(['#c8d4d8', '#e0d0a8', '#c8b8a0', '#a8b8a0', '#d8b8a8']), ...extra };   // along a wall, long side to it
    return onWall([away, near, inn], 'kidbed', 1.95, 0.95, 0.8, e, at, 0.5) ?? onWall([out, inn], 'kidbed', 1.95, 0.95, 0.5, e, at, 0.5); };
  const wardrobe = () => onWall([near, inn, away], 'armoire', 1.1, 0.6, 2.1, { col: rnd() < 0.5 ? pick(PAINT) : undefined }, 0.3 + rnd() * 0.5, 0.6);
  const chest = () => onWall([near, inn, away, out], 'commode', 1.0, 0.5, 0.85, { col: rnd() < 0.4 ? pick(PAINT) : undefined, jug: pick(['#efe9dc', '#c8d8e0', '#e8d0b0', '#b8c4a8']), mirror: rnd() < 0.7 }, rnd(), 0.5);
  if (R.cabin || R.studio) { const c = { flip: pick([1, -1]), basin: pick(['#eef0ea', '#e2ebe6', '#e8e2d4']) }; if (R.studio) bed(false); if (R.cabin) onWall([away, near, inn], 'sdb', 1.9, 1.15, 2.26, c, pick([0.02, 0.98]), 0.5); }
  if (K === 'cook') { const kw = r3(Math.max(1.8, Math.min(3.0, Math.max(W, D) - 1.6))), kx = { sink: r3(-kw * 0.18), hob: r3(kw * 0.12), fridge: pick([1, -1]), col: pick(PAINT) }, S3 = W > D ? [inn, away, near] : [away, near, inn];      // the run along a wall away from the window (its cupboards reach 2.2 m)
    const k = onWall(S3, 'kitchen', kw, 0.62, 2.25, kx, 0.5, 0.85) ?? onWall([away, near, inn], 'kitchen', 1.8, 0.62, 2.25, { ...kx, sink: -0.33, hob: 0.22 }, 0.5, 0.75); if (k) k.h = 0.9;
    const t = onFloor('dining', 1.5, 1.85, 0.75, '-d', { bare: rnd() < 0.5 }, [0.5, out === 'F' ? 0.35 : 0.65], 0.35) ?? onFloor('dining', 1.4, 1.75, 0.75, '-d', { bare: true }, [0.5, 0.5], 0.2) ?? onFloor('teatable', 0.7, 1.4, 0.74, pick(['-d', '+s']), {}, [0.5, 0.5], 0.2); if (t && rnd() < 0.6) rug(t.s, t.d, t.w + 1.0, t.dp + 0.9);
    if (area > 13) onWall([near, away, inn], 'dresser', 1.2, 0.48, 2.0, {}, rnd(), 0.5); if (area > 16) { const u = pick(UPH); onWall([away, near, inn], 'chester', 1.5, 0.86, 0.78, { n: 2, col: u }, rnd(), 0.5) ?? onFloor('armchair', 0.8, 0.8, 0.88, pick(['-d', '+s', '-s']), { col: u }, [rnd() < 0.5 ? 0.1 : 0.9, 0.2], 0.15); } }
  else if (K === 'parents') { bed(W > 3.0 || D > 4.4); wardrobe(); chest(); if (area > 13) { onWall([out, near, away], 'vanity', 1.0, 0.45, 0.76, { cloth: pick(['#e8dcd0', '#d8c8c0', '#c8d0c8']) }, 0.5, 0.75); onFloor('chevalmirror', 0.6, 0.5, 1.7, pick(['+s', '-s', '-d']), {}, [rnd() < 0.5 ? 0 : 1, 0.1], 0.1); } stand([away === 'L' ? 0.85 : 0.15, 0.15]); if (area > 18) onWall([away, near], 'trunk', 0.95, 0.5, 0.5, { col: pick(RUGS) }, 0.9, 0.3); }
  else if (K === 'guest' || K === 'grandma') { bed(W > 3.3 && rnd() < 0.5, { ns: W > 2.9 }); wardrobe(); chest(); if (K === 'grandma') { onFloor('rocker', 0.56, 0.8, 1.05, '+s', {}, [0.5, 0.2], 0.2); onWall([near, away], 'clock', 0.5, 0.3, 2.0, { col: H.clockCol ??= pick(['#5a321e', '#3e5048', '#7a4a2a', '#8a6a48', '#6a2e26']) }, 0.5, 0.3); onWall([out, near], 'basket', 0.45, 0.4, 0.4, { yarn: true }, 0.2, 0.2); } else stand([0.5, 0.15]); }
  else if (K === 'child') { const a = kidbed(0.25); if (area > 14) kidbed(0.85, { bear: true }); onWall([inn, near, away], 'toyshelf', 1.2, 0.34, 1.35, {}, 0.7, 0.5); onWall([out, near, away], 'kiddesk', 1.0, 0.55, 0.68, {}, 0.5, 0.7); wardrobe();
    const c = [(R.s0 + R.s1) / 2, (R.d0 + R.d1) / 2], g = rug(c[0], c[1], Math.min(2.2, W - 1.6), Math.min(1.6, D - 2.2)); onFloor('toys', 0.9, 0.8, 0.25, '-d', { n: Math.floor(rnd() * 99) }, [0.5, 0.5], 0.05); if (rnd() < 0.5) onFloor('rockinghorse', 0.5, 1.1, 1.06, pick(['+s', '-s']), {}, [0.4, 0.2], 0.1); else onWall([near, away, inn], 'dollhouse', 0.8, 0.42, 1.25, { col: pick(['#d8b8a8', '#c8d0b8', '#e0d4b0']) }, 0.4, 0.4); }
  else if (K === 'twin') { const c = pick(DUVET), e = { col: c, frame: rnd() < 0.5 ? H.oak : pick(PAINT) }; onWall([away, inn, near], 'kidbed', 1.95, 0.95, 0.8, e, 0.1, 0.45); onWall([near, inn, away, out], 'kidbed', 1.95, 0.95, 0.8, e, 0.1, 0.45); onWall([inn, near, away], 'commode', 0.9, 0.48, 0.85, { col: rnd() < 0.5 ? pick(PAINT) : undefined, jug: '#efe9dc', mirror: true }, 0.6, 0.5); wardrobe(); stand([0.5, 0.15]); rug((R.s0 + R.s1) / 2, (R.d0 + R.d1) / 2, Math.min(1.4, W - 2.2), Math.min(1.8, D - 1.6)); }
  else if (K === 'lodger') { kidbed(0.2, { frame: H.oak }); onWall([out, near, away], 'kiddesk', 1.1, 0.6, 0.74, { big: true }, 0.5, 0.7); onWall([near, inn, away], 'washstand', 0.8, 0.5, 0.85, { col: pick(PAINT), mirror: true }, 0.7, 0.5); wardrobe(); onWall([near, away], 'trunk', 0.95, 0.5, 0.5, { col: pick(RUGS) }, 0.4, 0.3); onWall([away, near, inn], 'lowbooks', 0.9, 0.3, 0.85, {}, 0.8, 0.4); stand([0.5, 0.3]); }
  else if (K === 'library') { onWall([away], 'bookcase', Math.min(3.4, Math.max(1.0, D - 0.9)), 0.34, 2.2, {}, 0.5); onWall([inn, near], 'bookcase', Math.min(2.2, Math.max(1.0, W - 2.2)), 0.34, 2.2, {}, 0.6); onWall([near], 'bookcase', 1.4, 0.34, 1.5, {}, 0.3); const c = onFloor('armchair', 0.82, 0.82, 0.9, away === 'L' ? '-s' : '+s', { col: pick(UPH) }, [0.5, 0.35], 0.2); onFloor('gueridon', 0.55, 0.55, 0.62, '-d', {}, [0.5, 0.6], 0.15); onFloor('globe', 0.5, 0.5, 1.0, '-d', {}, [0.85, 0.12], 0.1); if (area > 14) onFloor('armchair', 0.82, 0.82, 0.9, away === 'L' ? '-s' : '+s', { col: pick(UPH) }, [0.5, 0.85], 0.2); if (c) rug(c.s, c.d, 1.9, 1.5); }
  else if (K === 'sitting') { const u = pick(UPH); onWall([away, inn, near], 'chester', 1.7, 0.88, 0.78, { n: 2, col: u }, 0.5, 0.6); const c = fit.find(f => f.k === 'chester'); if (c) { const a = { '-d': [0, -1], '+d': [0, 1], '+s': [1, 0], '-s': [-1, 0] }[c.face]; rug(c.s + a[0] * 1.1, c.d + a[1] * 1.1, 2.0, 1.4, c.face); const t = { k: 'ctable', s: r3(c.s + a[0] * 1.05), d: r3(c.d + a[1] * 1.05), w: 0.95, dp: 0.5, h: 0.42, face: c.face }, Q = rectOf(t); if (!hard.some(h => hit(Q, h, 0.3)) && Q[0] > R.s0 + 0.6 && Q[1] < R.s1 - 0.6) { fit.push(t); hard.push(Q); } } onFloor('armchair', 0.8, 0.8, 0.88, near === 'L' ? '+s' : '-s', { col: u }, [near === 'L' ? 0.1 : 0.9, 0.3], 0.1); onWall([near, inn, away], 'commode', 1.0, 0.5, 0.85, { mirror: false }, 0.7, 0.5); onWall([inn, near], 'clock', 0.5, 0.3, 2.0, { col: H.clockCol ??= pick(['#5a321e', '#3e5048', '#7a4a2a', '#8a6a48', '#6a2e26']) }, 0.8, 0.3); onWall([near, inn], 'bookcase', 1.0, 0.34, 1.5, {}, 0.4); }
  else if (K === 'dressing') { onWall([away, inn, near], 'armoire', 1.2, 0.6, 2.1, { col: pick(PAINT) }, 0.3, 0.6); onWall([away, inn, near], 'armoire', 1.1, 0.6, 2.1, {}, 0.9, 0.6); onWall([out, near, away], 'vanity', 1.0, 0.45, 0.76, { cloth: pick(['#e8dcd0', '#d8c8c0', '#c8d0c8']) }, 0.5, 0.75); onFloor('chevalmirror', 0.6, 0.5, 1.7, near === 'L' ? '+s' : '-s', {}, [near === 'L' ? 0.1 : 0.9, 0.3], 0.08); onWall([near, inn, away], 'commode', 1.0, 0.5, 0.85, { mirror: false }, 0.6, 0.5); onFloor('dressform', 0.45, 0.45, 1.5, '-d', { col: pick(DUVET) }, [0.8, 0.9], 0.08); onFloor('stool', 0.34, 0.34, 0.44, '-d', {}, [0.5, 0.5], 0.12); }
  else if (K === 'models') { onFloor('traintable', 1.6, 1.05, 0.6, '-d', {}, [0.5, 0.45], 0.45); onWall([out, near, away], 'kiddesk', 1.1, 0.6, 0.74, { big: true }, 0.5, 0.7); onWall([away, inn, near], 'toyshelf', 1.3, 0.34, 1.35, {}, 0.5, 0.45); onWall([inn, near, away], 'boxes', 1.1, 0.55, 0.9, {}, 0.8, 0.3); onWall([near, away], 'lowbooks', 1.2, 0.3, 0.85, {}, 0.4, 0.4); onFloor('stool', 0.34, 0.34, 0.6, '-d', {}, [0.2, 0.4], 0.1); }
  else if (K === 'winter') { for (const q of [[0, 0], [1, 0], [0.5, 0], [0, 0.4], [1, 0.4], [0.05, 0.9]]) onFloor('plant', 0.45, 0.45, 0.9 + rnd() * 0.45, '-d', { kind: pick(['fern', 'palm', 'fern', 'palm']) }, q, 0.02); onFloor('teatable', 0.7, 1.4, 0.74, '-s', {}, [0.5, 0.45], 0.2) ?? onFloor('gueridon', 0.55, 0.55, 0.62, '-d', {}, [0.5, 0.4], 0.2); onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, [0.3, 0.6], 0.15); onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, [0.7, 0.6], 0.15); onWall([inn, near, away], 'applerack', 1.2, 0.5, 0.9, {}, 0.7, 0.4); onWall([near, away], 'lowbooks', 1.1, 0.3, 0.85, {}, 0.6, 0.4); }
  else if (K === 'games') { onFloor('babyfoot', 0.75, 1.2, 0.9, '-d', {}, [0.5, 0.45], 0.6) ?? onFloor('babyfoot', 1.2, 0.75, 0.9, '-d', {}, [0.5, 0.45], 0.55); onWall([away, near, inn], 'chester', 1.6, 0.88, 0.78, { n: 2, col: pick(UPH) }, 0.4, 0.45); onWall([inn, near], 'toyshelf', 1.2, 0.34, 1.35, {}, 0.7, 0.5); onFloor('gueridon', 0.55, 0.55, 0.62, '-d', {}, [0.12, 0.12], 0.1); onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, [0.85, 0.12], 0.1); onWall([near, away], 'lowbooks', 1.2, 0.3, 0.85, {}, 0.5, 0.4); }
  else if (K === 'photo') { onWall([inn, away, near], 'backdrop', Math.min(3.0, W - 1.3), 1.5, 2.6, {}, 0.6, 0.8) ?? onWall([away, inn, near], 'backdrop', 2.2, 1.4, 2.5, {}, 0.5, 0.8); onFloor('camera', 0.7, 0.7, 1.44, '+d', {}, [0.5, 0.35], 0.2); onWall([out, near, away], 'bureau', 1.3, 0.8, 0.76, { noRadio: true }, 0.5, 0.45); onWall([near, away], 'canvases', 1.0, 0.4, 0.95, {}, 0.5, 0.3); onWall([near, away], 'lowbooks', 1.2, 0.3, 0.85, {}, 0.3, 0.4); }
  else if (K === 'teen') { kidbed(0.3, { frame: H.oak }); onWall([out, near, away], 'bureau', 1.4, 0.9, 0.76, { noRadio: true }, 0.5, 0.45); onWall([inn, near], 'bookcase', 1.0, 0.34, 2.1, {}, 0.6); wardrobe(); onFloor('cello', 0.5, 0.5, 1.25, '-d', {}, [0.9, 0.2], 0.1); }
  else if (K === 'study') { onWall([away, inn], 'bookcase', Math.min(2.6, Math.max(1.0, D - 1.6)), 0.34, 2.2, {}, 0.5); onWall([inn, near], 'bookcase', 1.2, 0.34, 2.2, {}, 0.4); onWall([out, near, away], 'bureau', 1.4, 0.9, 0.76, { noRadio: true }, 0.5, 0.6);
    const c = onFloor('armchair', 0.82, 0.82, 0.9, away === 'L' ? '-s' : '+s', { col: pick(UPH) }, [0.5, 0.5], 0.2); if (c) { const l = { k: 'flamp', s: r3(c.s + 0.05), d: r3(c.d + 0.68), w: 0.4, dp: 0.4, h: 1.6, face: c.face }, Q = rectOf(l); if (free(Q)) { fit.push(l); hard.push(Q); } rug(c.s, c.d, 1.8, 1.5); } onFloor('globe', 0.5, 0.5, 1.0, '-d', {}, [0.15, 0.15], 0.1); }
  else if (K === 'music') { onWall([away, inn, near], 'upright', 1.45, 0.62, 1.25, {}, 0.5, 0.95); onFloor('cello', 0.5, 0.5, 1.25, '-d', {}, [0.75, 0.25], 0.15); onFloor('musicstand', 0.45, 0.4, 1.25, '+d', {}, [0.55, 0.3], 0.25); onWall([near, inn], 'bookcase', 1.2, 0.34, 1.5, {}, 0.6); stand([0.3, 0.3]); onWall([inn, near], 'chester', 1.6, 0.88, 0.78, { n: 2, col: pick(UPH) }, 0.4, 0.5); rug((R.s0 + R.s1) / 2, (R.d0 + R.d1) / 2, Math.min(2.4, W - 1.2), Math.min(1.7, D - 1.6)); }
  else if (K === 'bath' && R.slim) { const T4 = [inn, near, away, out]; onWall([near, inn, away, out], 'washstand', 0.6, 0.42, 0.85, { col: pick(PAINT), mirror: true }, 0.5, 0.5); onWall([away, out, inn, near], 'tub', 1.3, 0.68, 0.6, { feet: true }, 0.2, 0.4); onWall(T4, 'wc', 0.42, 0.66, 2.05, {}, 0.8, 0.4); onWall(T4, 'towelrail', 0.6, 0.28, 0.95, { c: [pick(DUVET), pick(RUGS)] }, 0.6, 0.3); also(ALSO.bath, 1); }
  else if (K === 'store') { onWall([away, inn, near], 'applerack', 1.3, 0.5, 0.9, {}, 0.3, 0.45); onWall([near, inn, away, out], 'applerack', 1.1, 0.45, 0.9, {}, 0.6, 0.45); onWall([inn, near, away, out], 'boxes', 0.9, 0.5, 0.8, {}, 0.7, 0.3); onWall([out, near, away], 'basket', 0.55, 0.42, 0.45, {}, 0.5, 0.25); onWall([near, away], 'sledge', 1.1, 0.42, 0.4, {}, 0.9, 0.2); }
  else if (K === 'bath') { const o = pick([[away, inn, out, near], [inn, away, near, out], [out, away, inn, near], [near, inn, away, out]]), at = rnd(), T = () => ({ feet: rnd() < 0.65 }), mid = area > 15 && rnd() < 0.4 ? onFloor('tub', 1.65, 0.75, 0.6, pick(['-d', '+s', '-s']), { feet: true }, [0.4 + rnd() * 0.2, 0.5], 0.5) : null;
    mid ?? onWall(o, 'tub', 1.65, 0.75, 0.6, T(), at, 0.55) ?? onWall([inn, out, away, near], 'tub', 1.5, 0.7, 0.6, { feet: true }, 0.5, 0.4); onWall(pick([[near, inn, away, out], [inn, near, out, away], [out, near, inn, away]]), 'washstand', pick([0.8, 0.8, 1.05]), 0.5, 0.85, { col: pick(PAINT), mirror: true }, rnd(), 0.6); if (rnd() < 0.86) onWall([inn, near, away], 'wc', 0.42, 0.68, 2.05, {}, cor(), 0.5);
    also(ALSO.bath, Math.max(1, Math.min(6, Math.round(area / 3.1 + rnd() * 1.4) - 2))); const t = fit.find(q => q.k === 'tub'); if (t) { const a = { '-d': [0, -1], '+d': [0, 1], '+s': [1, 0], '-s': [-1, 0] }[t.face]; fit.push({ k: 'mat', s: r3(t.s + a[0] * 0.72), d: r3(t.d + a[1] * 0.72), w: 0.8, dp: 0.5, face: t.face, col: pick(DUVET) }); } }
  else if (K === 'sewing') { onWall([out, away, near], 'sewing', 0.9, 0.45, 0.75, { cloth: pick(DUVET) }, 0.5, 0.75) ?? onWall([away, inn, near], 'sewing', 0.9, 0.45, 0.75, { cloth: pick(DUVET) }, 0.4, 0.75); onFloor('dressform', 0.45, 0.45, 1.5, '-d', { col: pick(RUGS.concat(DUVET)) }, [0.8, 0.2], 0.1); onWall([inn, away, near], 'linenpress', 1.1, 0.42, 1.9, { bolts: true }, 0.5); onWall([near, away, inn], 'ironing', 1.3, 0.4, 0.88, {}, 0.6, 0.4); onWall([away, near, inn], 'commode', 1.0, 0.5, 0.85, { mirror: false }, 0.4, 0.45); stand([0.4, 0.5]); rug((R.s0 + R.s1) / 2, (R.d0 + R.d1) / 2, Math.min(1.8, W - 1.2), Math.min(1.2, D - 1.2)); }
  else if (K === 'linen') { onWall([away, inn, near], 'linenpress', 1.2, 0.42, 1.95, { col: pick(PAINT) }, 0.4); onWall([near, inn, away], 'linenpress', 0.9, 0.42, 1.95, {}, 0.5); onWall([inn, away, near, out], 'ironing', 1.3, 0.4, 0.88, {}, 0.5, 0.45); onWall([out, near, away], 'trunk', 0.95, 0.5, 0.5, { col: pick(RUGS) }, 0.5, 0.35); onWall([near, away, out], 'basket', 0.55, 0.42, 0.45, { linen: true }, 0.8, 0.25); }
  else if (K === 'play') { onWall([away, inn], 'toyshelf', 1.4, 0.34, 1.35, {}, 0.5, 0.5) ?? onWall([away, near], 'lowbooks', 1.4, 0.32, 0.85, {}, 0.5, 0.4); onFloor('traintable', 1.6, 1.05, 0.6, '-d', {}, [0.5, 0.45], 0.4); onWall([near, inn, away], 'dollhouse', 0.8, 0.42, R.attic ? 0.9 : 1.25, { col: pick(['#d8b8a8', '#c8d0b8', '#e0d4b0']) }, 0.5, 0.4); onFloor('rockinghorse', 0.5, 1.1, 1.06, pick(['+s', '-s']), {}, [0.2, 0.2], 0.1); onFloor('toys', 0.9, 0.8, 0.25, '-d', { n: Math.floor(rnd() * 99) }, [0.7, 0.8], 0.05); onWall([near, away], 'trunk', 0.9, 0.48, 0.48, { col: pick(DUVET) }, 0.8, 0.3); }
  else if (K === 'studio') { onFloor('easel', 0.66, 0.6, 1.7, R.zone === 'F' ? '-d' : '+d', { cw: 0.32, ch: 0.44, pic: pick(['vines', 'mountain', 'still', 'abstract', 'canal']) }, [0.5, 0.35], 0.4); onWall([away, near, inn], 'painttable', 1.4, 0.6, 0.8, {}, 0.5, 0.6); onWall([near, inn, away], 'canvases', 1.2, 0.4, 0.95, {}, 0.6, 0.3); onFloor('stool', 0.34, 0.34, 0.6, '-d', {}, [0.5, 0.55], 0.15); if (R.attic) onWall([near, away], 'lowbooks', 1.2, 0.32, 0.85, {}, 0.2, 0.4); else onWall([inn, near], 'bookcase', 1.0, 0.34, 2.1, {}, 0.3); onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, [0.2, 0.7], 0.2); }
  else if (K === 'den') { onWall(pick([[away, near], [near, away]]), 'kidbed', 1.95, 0.95, 0.8, { col: pick(DUVET), frame: rnd() < 0.5 ? H.oak : pick(PAINT) }, 0.2 + rnd() * 0.6, 0.45); if (rnd() < 0.75) onWall([out], 'kiddesk', 1.1, 0.55, 0.72, { big: true }, 0.5, 0.7); if (rnd() < 0.7) onWall([near, away], 'lowbooks', 1.4, 0.32, 0.85, {}, rnd(), 0.4); also(ALSO.den, 3 + Math.floor(rnd() * 2.4)); rug((R.s0 + R.s1) / 2, R.d0 + D * (0.4 + rnd() * 0.2), 2.0, 1.4); }
  else if (K === 'loft') { const I = R.idea, arm = p => onFloor('armchair', 0.82, 0.82, 0.9, pick(['-d', '+s', '-s']), { col: pick(UPH) }, p, 0.25), low = (a = 0.5, w = 1.6) => onWall([away, near], 'lowbooks', w, 0.32, 0.85, {}, a, 0.4), P = L => also(L, 2 + Math.floor(rnd() * 1.8));
    if (I === 'observatory') { EX.telescope(); onWall([out, near], 'kiddesk', 1.1, 0.55, 0.72, { big: true }, 0.5, 0.7); EX.globe(); low(rnd()); arm([0.4, 0.35]); P(['planchest', 'trunk', 'stool', 'canvases', 'rolls', 'sidetable']); }
    else if (I === 'reading') { low(0.2, 1.8); low(0.7, 1.8); onWall([near, away], 'lowbooks', 1.4, 0.32, 0.85, {}, 0.5, 0.4); arm([0.45, 0.35]); arm([0.6, 0.65]); P(['sidetable', 'plantstand', 'globe', 'rolls', 'gueridon', 'chesstable']); }
    else if (I === 'workshop') { EX.toybench(); onFloor('stool', 0.34, 0.34, 0.6, '-d', {}, [0.4, 0.4], 0.12); EX.boxes(); onFloor('rockinghorse', 0.5, 1.1, 1.06, pick(['+s', '-s']), {}, [0.6, 0.6], 0.15); P(['rods', 'sledge', 'canvases', 'demijohns', 'lowbooks', 'rolls', 'dollhouse']); }
    else if (I === 'spinning') { EX.spinwheel(); onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, [0.4, 0.4], 0.15); onWall([near, away], 'basket', 0.5, 0.44, 0.42, { yarn: true }, 0.4, 0.2); EX.weddingchest(); P(['clotheshorse', 'mangle', 'rolls', 'trunk', 'plantstand', 'dressform', 'lowbooks']); }
    else if (I === 'music') { EX.gramophone(); onFloor('gramophone', 0.52, 0.5, 1.35, '-d', {}, [0.5, 0.3], 0.3); EX.cello(); onFloor('musicstand', 0.45, 0.4, 1.25, '+d', {}, [0.55, 0.4], 0.2); arm([0.4, 0.6]); low(rnd(), 1.3); P(['chester', 'trunk', 'stool', 'gueridon', 'plantstand', 'suitcases']); }
    else if (I === 'travels') { EX.suitcases(); EX.trunk(); EX.globe(); arm([0.5, 0.35]); EX.birdcage(); P(['planchest', 'canvases', 'rolls', 'sidetable', 'lowbooks', 'hatboxes', 'telescope']); }
    else if (I === 'theatre') { onFloor('rail', 1.5, 0.56, 1.6, '-d', {}, [0.5, 0.6], 0.25); onFloor('chevalmirror', 0.6, 0.5, 1.7, pick(['+s', '-s']), {}, [0.4, 0.3], 0.15); EX.dressform(); EX.hatboxes(); EX.trunk(); P(['suitcases', 'stool', 'cinerow', 'canvases', 'seat', 'birdcage']); }
    else if (I === 'games') { onFloor('babyfoot', 0.75, 1.2, 0.9, '-d', {}, [0.5, 0.45], 0.5); EX.chesstable(); low(rnd(), 1.2); P(['chester', 'seat', 'toybench', 'boxes', 'gueridon', 'gramophone']); }
    else if (I === 'keepsakes') { EX.cradle(); EX.pram(); EX.dollhouse(); EX.noelbox(); EX.trunk(); P(['seat', 'rolls', 'hatboxes', 'suitcases', 'rockinghorse', 'birdcage']); }
    else if (I === 'bees') { EX.beekit(); EX.demijohns(); EX.applerack(); onFloor('stool', 0.34, 0.34, 0.44, '-d', {}, [0.45, 0.4], 0.12); line('herbs', 1.95, 0.62); P(['boxes', 'sledge', 'seat', 'rolls', 'basket']); }
    else if (I === 'ships') { onFloor('shipmodel', 0.95, 0.36, 1.35, '-d', {}, [0.5, 0.6], 0.3); EX.planchest(); onWall([out, near], 'kiddesk', 1.1, 0.55, 0.72, { big: true }, 0.5, 0.7); EX.rods(); low(rnd(), 1.3); P(['toybench', 'telescope', 'seat', 'stool', 'canvases', 'trunk']); }
    else if (I === 'garden') { for (const q of [[0.12, 0.02], [0.9, 0.02], [0.05, 0.4], [0.95, 0.5]]) onFloor('plant', 0.45, 0.45, 0.9 + rnd() * 0.2, '-d', { kind: pick(['fern', 'olive', 'fern']) }, q, 0.02); onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, [0.4, 0.4], 0.15); onFloor('cane', 0.55, 0.55, 0.9, '-d', {}, [0.65, 0.4], 0.15); P(['gueridon', 'bench', 'birdcage', 'demijohns', 'applerack', 'basket']); line('herbs', 1.95, 0.7); }
    else { onFloor('teatable', 0.7, 1.4, 0.74, '-s', {}, [0.5, 0.35], 0.2); arm([0.4, 0.7]); low(rnd()); EX.trunk(); P(['canvases', 'chester', 'sidetable', 'plantstand', 'rolls', 'dressform', 'rockinghorse']); } if (I !== 'workshop' && I !== 'bees') rug((R.s0 + R.s1) / 2, R.d0 + D * 0.4, 2.2, 1.6); }
  else if (K === 'drying') { line(R.dry, 1.95, 0.35 + rnd() * 0.15); if (D > 4.4) line(R.dry, 1.95, 0.72); if (R.dry === 'wash') EX.basket(); else EX.applerack(); also(ALSO.drying, 3 + Math.floor(rnd() * 2)); }
  else if (K === 'box') also(ALSO.box, area > 14 ? 5 + Math.floor(rnd() * 3) : 4);
  else if (K === 'darkroom') { onWall([away, inn, near], 'darkbench', Math.min(2.0, Math.max(1.6, (away === 'L' ? D : W) - 1.2)), 0.6, 0.9, {}, 0.5, 0.6) ?? onWall([inn, near, out], 'darkbench', 1.7, 0.6, 0.9, {}, 0.5, 0.5); line('prints', Math.min(2.02, room(0) - 0.4), 0.3 + rnd() * 0.2); onFloor('stool', 0.34, 0.34, 0.6, '-d', {}, [0.4, 0.4], 0.1); if (rnd() < 0.6) onFloor('camera', 0.7, 0.7, 1.44, '+d', {}, [cor(), rnd()], 0.1); if (rnd() < 0.7) onWall([near, inn, away], 'bookcase', 1.0, 0.34, 2.1, { binders: true }, rnd(), 0.4); also(ALSO.darkroom, Math.max(1, Math.round(area / 5) - 1)); }
  else if (K === 'cinema') { const S = pick(area > 14 ? [away, inn] : [away]), len = S === 'L' || S === 'R' ? D : W; const q = onWall([S, away, inn, near], 'moviescreen', Math.min(2.0, len - 1.4), 0.24, 1.95, {}, 0.5, 1.2); if (q) { const f = q.face, go = { '-d': [0, -1], '+d': [0, 1], '+s': [1, 0], '-s': [-1, 0] }[f], back = { '-d': '+d', '+d': '-d', '+s': '-s', '-s': '+s' }[f], along = f === '+s' || f === '-s' ? D : W, deep = f === '+s' || f === '-s' ? W : D, n = Math.min(3, Math.floor((along - 1.5) / 0.55)), pu = e => { const x = q.s + go[0] * e, z = q.d + go[1] * e; return [(x - R.s0 - 0.2) / (W - 0.4), (z - R.d0 - 0.2) / (D - 0.4)]; };
      if (n > 1) { onFloor('cinerow', n * 0.55, 0.55, 0.94, back, {}, pu(Math.min(2.2, deep * 0.55)), 0.05); if (deep > 3.9) onFloor('cinerow', n * 0.55, 0.55, 0.94, back, {}, pu(Math.min(3.05, deep * 0.76)), 0.05); } onFloor('projector', 0.5, 0.52, 1.35, back, {}, pu(deep - 0.55), 0.05) ?? onFloor('projector', 0.5, 0.52, 1.35, back, {}, pu(deep - 1.2), 0.02); } also(ALSO.cinema, Math.max(1, Math.round(area / 7))); }
  else if (K === 'archive') { onWall([away, inn, near], 'bookcase', Math.min(2.6, Math.max(1.0, D - 1.6)), 0.34, 2.2, { binders: true }, 0.5); onWall([inn, near, away], 'bookcase', 1.6, 0.34, 2.2, { binders: rnd() < 0.5 }, 0.5); EX.planchest(); if (rnd() < 0.6) onWall([near, away], 'kiddesk', 1.1, 0.6, 0.74, { big: true }, 0.5, 0.7); also(ALSO.archive, Math.max(2, Math.round(area / 4.5))); }
  else if (K === 'costume') { onWall([away, inn, near], 'rail', 1.6, 0.56, 1.7, {}, 0.3, 0.45); onWall([near, inn, away], 'rail', 1.5, 0.56, 1.7, {}, 0.6, 0.45); onFloor('chevalmirror', 0.6, 0.5, 1.7, near === 'L' ? '+s' : '-s', {}, [near === 'L' ? 0.1 : 0.9, 0.5], 0.08); EX.dressform(); also(ALSO.costume, Math.max(2, Math.round(area / 4.5))); }
  // a long room gets more against its walls
  if (!R.attic && !R.slim && !['bath', 'box', 'darkroom', 'cinema', 'archive', 'costume'].includes(K)) also(ALSO[K], Math.round(area / 2.3) - fit.filter(f => !LIGHT.has(f.k)).length); if (R.attic && (K === 'studio' || K === 'play')) also(ALSO[K], 2 + Math.floor(rnd() * 2));
  // the wide lofts fill up the way lofts do: what the house no longer uses pushed back under the slopes
  if (R.attic && ['loft', 'den', 'box', 'drying', 'play'].includes(K)) also(['trunk', 'suitcases', 'boxes', 'hatboxes', 'basket', 'canvases', 'rolls', 'demijohns', 'seat', 'lowbooks', 'bench', 'sidetable', 'zinctub', 'sledge'], Math.max(0, Math.min(6, Math.round(area / 4.2) - fit.filter(f => !LIGHT.has(f.k)).length)));
  // a plant at the window
  if (!['bath', 'linen', 'box', 'drying', 'winter', 'store'].includes(K) && !(K === 'loft' && R.idea === 'garden') && R.wins.length && rnd() < 0.45) { const p0 = fit.length, p = onFloor('plant', 0.45, 0.45, 0.9 + rnd() * 0.3, '-d', { kind: pick(['fern', 'fern', 'palm']) }, [rnd() < 0.5 ? 0 : 1, R.zone === 'F' ? 0 : 1], 0.03); if (p && Math.min(p.s - R.s0, R.s1 - p.s) > 0.45) fit.length = p0; }
  // you must be able to walk about in it: the floor reached from the door on a 12 cm grid (your body 0.3 m round), against
  // what an empty room would give; the piece most in the way goes until it is enough
  { const CE = 0.12, nx = Math.ceil(W / CE), nz = Math.ceil(D / CE), leaf = R.doors.map(o => { const dB = o.wall === 'B' ? R.d1 : R.d0, sg = o.wall === 'B' ? -1 : 1, hs = o.u + o.hinge * (o.w / 2 - 0.02), a = dB + sg * o.w; return [hs - 0.03, hs + 0.03, Math.min(dB, a), Math.max(dB, a)]; }), o = R.doors[0], ds0 = o.u, dd0 = o.wall === 'B' ? R.d1 - 0.35 : R.d0 + 0.35;
    const CHAIR = { toybench: 0.1, kiddesk: 0.36, sewing: 0.56, vanity: 0.4, upright: 0.5 }, NO = new Set(['rug', 'frame', 'mat', 'toys', 'dryline']), KEEP = new Set(['bed', 'kidbed', 'tub', 'washstand', 'wc', 'upright', 'babyfoot', 'traintable', 'backdrop', 'camera', 'moviescreen', 'projector', 'cinerow', 'darkbench', 'toybench', 'telescope', 'spinwheel']);
    const foot = it => { const q = rectOf(it), e = CHAIR[it.k]; if (e) { if (it.face === '-d') q[2] -= e; else if (it.face === '+d') q[3] += e; else if (it.face === '+s') q[1] += e; else q[0] -= e; } return q; };
    const bare = new Uint8Array(nx * nz); { const no = bare; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = R.s0 + (i + 0.5) * CE, z = R.d0 + (j + 0.5) * CE, nearDoor = Math.abs(x - o.u) < o.w / 2 - 0.28; if (x < R.s0 + 0.3 || x > R.s1 - 0.3 || (z < R.d0 + 0.3 && !(nearDoor && o.wall === 'F')) || (z > R.d1 - 0.3 && !(nearDoor && o.wall === 'B')) || (R.attic && room(Math.abs(x)) < 1.75)) no[j * nx + i] = 1; } }
    const reach = L => { const no = bare.slice();
      for (const q of L) for (let j = Math.max(0, Math.floor((q[2] - 0.36 - R.d0) / CE)); j < Math.min(nz, Math.ceil((q[3] + 0.36 - R.d0) / CE)); j++) for (let i = Math.max(0, Math.floor((q[0] - 0.36 - R.s0) / CE)); i < Math.min(nx, Math.ceil((q[1] + 0.36 - R.s0) / CE)); i++) { const x = R.s0 + (i + 0.5) * CE, z = R.d0 + (j + 0.5) * CE; if (within2(Math.max(q[0] - x, 0, x - q[1]), Math.max(q[2] - z, 0, z - q[3]), 0.35)) no[j * nx + i] = 1; }
      let st = -1, bd = 9; for (let k = 0; k < nx * nz; k++) if (!no[k]) { const a = R.s0 + (k % nx + 0.5) * CE - ds0, b = R.d0 + (Math.floor(k / nx) + 0.5) * CE - dd0; if (within2(a, b, bd)) { bd = Math.hypot(a, b); st = k; } } if (bd > 0.45) return [0, 0];
      const Q = [st]; no[st] = 1; let far = 0; for (let k = 0; k < Q.length; k++) { const c = Q[k], a = c % nx, b = (c - a) / nx; { const u = R.s0 + (a + 0.5) * CE - o.u, w = R.d0 + (b + 0.5) * CE - (o.wall === 'B' ? R.d1 : R.d0); if (!within2(u, w, far)) far = Math.max(far, Math.hypot(u, w)); } for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = a + i, z = b + j; if (x < 0 || z < 0 || x >= nx || z >= nz || no[z * nx + x]) continue; no[z * nx + x] = 1; Q.push(z * nx + x); } } return [Q.length * CE * CE, far]; };
    const base = [...leaf, ...(R.chim ? [R.chim] : [])], [E, eFar] = reach(base), need = Math.min(E, Math.max(0.95, E * 0.3)), nFar = Math.min(eFar - 0.1, Math.max(1.35, eFar * 0.62)), ok = q => q[0] >= need && q[1] >= nFar;
    for (let t = 0; t < 12; t++) { const FT = fit.filter(f => !NO.has(f.k)).map(f => [f, foot(f)]), now = reach([...base, ...FT.map(p => p[1])]); if (ok(now)) break; let b = null, bs = -1; fit.forEach((it, i) => { if (NO.has(it.k) || it.k === 'radiator') return; const q = reach([...base, ...FT.filter(p => p[0] !== it).map(p => p[1])]), v = Math.min(q[0] / need, 1.5) + Math.min(q[1] / nFar, 1.2) + (KEEP.has(it.k) ? -1.2 : 0) + i * 0.002; if (v > bs) { bs = v; b = it; } }); if (!b) break; fit.splice(fit.indexOf(b), 1); hard.splice(hard.findIndex(h => h === b.Q || (Math.abs(h[0] - rectOf(b)[0]) < 1e-6 && Math.abs(h[2] - rectOf(b)[2]) < 1e-6)), 1); R.cut = (R.cut ?? 0) + 1; }
    R.reach = E; }
  // a rug in a bare room, pictures on the clear walls
  if (!fit.some(f => f.k === 'rug') && !['bath', 'box', 'drying', 'linen', 'darkroom', 'store', 'loft'].includes(K)) rug((R.s0 + R.s1) / 2, (R.d0 + R.d1) / 2, Math.min(2.2, W - 1.4), Math.min(1.5, D - 1.8));
  const pics = K === 'child' || K === 'play' ? ['kids', 'kids', 'print', 'village'] : K === 'study' || K === 'library' ? ['print', 'mountain', 'portrait', 'harbour'] : K === 'studio' ? ['abstract', 'still', 'vines', 'canal'] : K === 'bath' ? ['still', 'harbour', 'vines', 'canal', 'mountain'] : K === 'cinema' ? ['poster', 'poster2', 'portrait', 'harbour'] : K === 'costume' ? ['poster', 'portrait', 'poster2'] : K === 'darkroom' ? ['mountain', 'village', 'canal', 'portrait'] : PICS; let left = K === 'bath' ? 1 : TINY.has(K) || K === 'darkroom' ? 2 : Math.min(6, new Set(pics).size);
  for (const t of R.attic ? ['B', 'F'] : ['L', 'R', 'B', 'F', 'L', 'R']) { if (rnd() < 0.3 || left <= 0) continue; const [a, b] = wallLen(t); if ((t === 'L' || t === 'R') && R.attic) continue;
    for (let q = 0; q < 10; q++) { const pic = q < 6 ? leastPic(pics, fit, H, rnd) : pick(pics), up = pic === 'portrait' || pic === 'poster' || pic === 'poster2', h = pic === 'portrait' ? 0.62 : up ? 0.72 : 0.48, w = up ? 0.48 : K === 'bath' ? 0.5 : 0.45 + rnd() * 0.45, al = a + (0.12 + rnd() * 0.76) * (b - a);
      if (al - w / 2 < a + 0.12 || al + w / 2 > b - 0.12 || tall.some(([k2, x0, x1]) => k2 === t && al + w / 2 > x0 - 0.08 && al - w / 2 < x1 + 0.08) || winsOn(t).some(v => al + w / 2 > v.u0 - 0.5 && al - w / 2 < v.u1 + 0.5)) continue;
      if (R.doors.some(o => o.wall === t && Math.abs(o.u - al) < (o.w + w) / 2 + 0.2) || ((t === 'L' || t === 'R') && R.doors.some(o => Math.abs((t === 'L' ? R.s0 : R.s1) - o.u) < 0.75 && Math.abs(al - (o.wall === 'B' ? R.d1 : R.d0)) < w / 2 + 1.0))) continue;
      if (R.attic && (room(Math.abs(al) + w / 2) < 1.5 + h + 0.1 || (R.chim && t === 'B' && al > R.chim[0] - w && al < R.chim[1] + w) || (t === 'F' && H.lofts.some(l => l.u1 > al - w && l.u0 < al + w && l.y0 < y + 2.2)))) continue;
      if (fit.some(f => f.k === 'frame' && f.face === FACE[t] && Math.abs((t === 'L' || t === 'R' ? f.d : f.s) - al) < (f.w + w) / 2 + 0.2)) continue;
      const lo = fit.some(f => f.k !== 'rug' && f.k !== 'frame' && ((f.h > 1.0 && f.h < 1.4) || f.k === 'washstand' || f.k === 'vanity' || (f.k === 'commode' && f.mirror)) && f.face === FACE[t] && Math.abs((t === 'L' || t === 'R' ? f.d : f.s) - al) < (f.w + w) / 2); if (lo) continue;
      fit.push({ k: 'frame', s: r3(t === 'L' ? R.s0 + 0.02 : t === 'R' ? R.s1 - 0.02 : al), d: r3(t === 'F' ? R.d0 + 0.02 : t === 'B' ? R.d1 - 0.02 : al), y: 1.46, w: r3(w), h, face: FACE[t], pic, tone: [0, 1, 2].map(() => r3(0.8 + rnd() * 0.32)), wood: pick(WOODS) }); H.pics[pic] = (H.pics[pic] ?? 0) + 1; left--; break; } }
  // the ceiling lamp, over the middle (attics: from the ridge)
  const lc = [r3((R.s0 + R.s1) / 2), r3((R.d0 + R.d1) / 2)]; if (R.attic) { lc[0] = 0; if (R.chim && Math.abs(R.chim[2] - lc[1]) < 0.9) lc[1] = r3((R.d0 + R.chim[2]) / 2); } R.lamps.push(lc);
  for (const f of fit) if (f.k === 'bookcase') f.fat = 1.8;            // fewer, thicker books: half the triangles, the same look at this pixel size
  R.hard = hard;
}
