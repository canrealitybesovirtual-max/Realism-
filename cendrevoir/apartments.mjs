// Cendrevoir: the flats behind the houses' front doors (step 23). Every house door that has no room yet (apartments-data.mjs,
// dumped from the kit by tools/apts_dump.mjs) gets a ground-floor flat of its own, designed here from the house itself:
// its frontage, depth, windows and door. Each flat has its residents (a family name), a theme that says who lives there
// (a stube with its tile stove, a Parisian salon, a cottage kitchen, a reader's room, a painter's, a musician's, a
// seamstress's, a young family's), its own muted palette, floor, panelling and beams, and is laid out like a real room:
// big pieces against the walls with a clear zone in front, a walkway from the door, nothing in the door's swing or in
// front of the back door, radiators under the windows. Wide houses are split by partitions into two or three rooms
// (a bedroom, a study or a kitchen beside the living room). Seeded by the plot, so a flat is the same every visit.
// Flats near each other share one bucket chunk ('in:apt-<cell>'), so 80 rooms cost a handful of draw calls.
const FAMILY = ['Muller', 'Schmitt', 'Weber', 'Meyer', 'Klein', 'Wagner', 'Fischer', 'Roth', 'Bauer', 'Hoffmann', 'Lang', 'Schneider', 'Ehrhart', 'Zimmermann',
  'Bernard', 'Dubois', 'Martin', 'Laurent', 'Lefebvre', 'Girard', 'Lambert', 'Fontaine', 'Rousseau', 'Mercier', 'Blanc', 'Garnier', 'Faure', 'Gauthier',
  'Perrin', 'Morel', 'Chevalier', 'Robin', 'Renard', 'Leclerc', 'Picard', 'Hartmann', 'Koenig', 'Jung', 'Wolff', 'Krebs', 'Herrmann', 'Strub', 'Haegel',
  'Ritter', 'Frey', 'Huber', 'Gerber', 'Kuhn', 'Marchal', 'Vogt', 'Burger', 'Sutter', 'Ott', 'Hug', 'Bader', 'Stoll', 'Spitz', 'Walter', 'Bertrand',
  'Collin', 'Durand', 'Lemoine', 'Roussel', 'Masson', 'Noel', 'Petit', 'Boyer', 'Fleury', 'Colin', 'Barbier', 'Arnaud', 'Royer', 'Brun', 'Michel',
  'Gaillard', 'Huet', 'Aubert', 'Riehl', 'Doll', 'Schoettel', 'Kempf', 'Graff', 'Ludwig', 'Erb', 'Heitz', 'Kauffmann', 'Weiss', 'Riff', 'Engel', 'Fuchs'];
const WALLS = ['#efe3c8', '#ead6b4', '#e8cfae', '#f0e0c4', '#e6d2b8', '#e9d8bc', '#dfcfae', '#ecd4bc', '#e4d3a8', '#e8dcc0', '#d8d4b4', '#efd9c0', '#e2c9a8', '#ead9b6'];
const CURT = ['#7a2e28', '#3e4a3a', '#8a6a3a', '#5a3a4a', '#a8824a', '#4a5a6a', '#6a3a24', '#c8b48a', '#7a5a4a', '#3a4a5a'];
const UPH = ['#74807a', '#94725a', '#80767e', '#6c7680', '#9a8468', '#8c5c50', '#76806a', '#a87c5e', '#66707c', '#8c8276', '#846a58', '#6e8282'];
const RUGS = ['#8a3a2e', '#6a3a2a', '#3a4a6a', '#7a5a3a', '#5a3a4a', '#4a5a4a', '#7a2a2a', '#5a4a2a'];
const DUVET = ['#8a9aa8', '#c8b89a', '#7a8a6a', '#a87a6a', '#e0d8c8', '#6a7a9a', '#b8a0a8', '#9aa890'];
const OAKS = ['#b08a5a', '#7a5232', '#9a7048', '#6a4a30', '#a07a50', '#8a6440'];
const PICS = ['canal', 'portrait', 'vines', 'mountain', 'village', 'still', 'harbour', 'portrait', 'vines'];
// themes: who lives here. f = weight per house style
const THEMES = {
  stube:    { f: { cottage: 2, house: 3, stone: 1, canal: 0.5, block: 0.3 }, floor: ['i_boards', 'i_boards', 'i_flags'], dado: 'panel', beams: 0.9, lamp: 'shade' },
  salon:    { f: { cottage: 0.3, house: 1, stone: 2.5, canal: 2.5, block: 3 }, floor: ['i_boards', 'i_boards', 'i_boards', 'i_damier'], dado: 'panel', beams: 0, lamp: 'globe' },
  cottage:  { f: { cottage: 4, house: 1.2, stone: 0.6, canal: 0.3, block: 0.2 }, floor: ['i_flags', 'i_terra', 'i_boards'], dado: 'none', beams: 1, lamp: 'shade' },
  kitchen:  { f: { cottage: 1.5, house: 2, stone: 1.5, canal: 2, block: 2 }, floor: ['i_terra', 'i_terra', 'i_boards', 'i_flags'], dado: 'panel', beams: 0.4, lamp: 'shade' },
  reader:   { f: { cottage: 1, house: 1.5, stone: 2, canal: 2, block: 1.5 }, floor: ['i_boards'], dado: 'panel', beams: 0.3, lamp: 'shade' },
  artist:   { f: { cottage: 0.8, house: 1, stone: 1, canal: 1.5, block: 1 }, floor: ['i_boards', 'i_terra'], dado: 'none', beams: 0.4, lamp: 'shade' },
  musician: { f: { cottage: 0.4, house: 0.8, stone: 1.2, canal: 1.5, block: 1.2 }, floor: ['i_boards', 'i_boards', 'i_terra'], dado: 'panel', beams: 0.2, lamp: 'globe' },
  sewing:   { f: { cottage: 1, house: 1, stone: 0.8, canal: 0.8, block: 0.8 }, floor: ['i_boards', 'i_terra'], dado: 'none', beams: 0.5, lamp: 'shade' },
  family:   { f: { cottage: 1, house: 1.5, stone: 1, canal: 1, block: 1.5 }, floor: ['i_boards', 'i_terra'], dado: 'panel', beams: 0.3, lamp: 'shade' },
};
const SIDE = { '-d': 0, '+d': 0, '+s': 1, '-s': 1 };
const rectOf = (it) => SIDE[it.face] ? [it.s - it.dp / 2, it.s + it.dp / 2, it.d - it.w / 2, it.d + it.w / 2] : [it.s - it.w / 2, it.s + it.w / 2, it.d - it.dp / 2, it.d + it.dp / 2];
const hit = (a, b, m = 0) => a[0] < b[1] + m && b[0] < a[1] + m && a[2] < b[3] + m && b[2] < a[3] + m;
const r3 = v => Math.round(v * 1000) / 1000;
const RUG2 = ['#d8b878', '#e8dcc0', '#c8a060', '#a8b0a0', '#e0c8a0'], RUG3 = ['#2e3a58', '#3a2a24', '#4a5a3a', '#6a2a2a', '#2a3a3a'];

export function designApartments(APT, KIT) {
  const doors = [], interiors = [], used = new Set();
  // these houses' front doors open onto closed yards the street network does not reach (check.mjs): no flat behind them
  const SKIP = new Set(['fontaine-n.0', 'puits-n.0', 'puits-n.1', 'puits-n.3', 'puits-s.0', 'puits-s.1']);
  if (globalThis.process?.env?.APTOFF) return { doors, interiors };
  APT.forEach((a, idx) => { if (SKIP.has(a.plot)) return;
    let seed = 0; for (const ch of a.plot) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0; seed = seed % 2147483646 + 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), pick = L => L[Math.floor(rnd() * L.length)];
    // residents: a family name of their own
    let fam = FAMILY[(seed + idx * 7) % FAMILY.length]; for (let k = 0; used.has(fam) && k < FAMILY.length; k++) fam = FAMILY[(FAMILY.indexOf(fam) + 1) % FAMILY.length]; used.add(fam);
    const id = 'apt-' + a.plot, name = 'Chez les ' + fam;
    doors.push({ id, name, p: a.p, n: a.n, kind: 'house', gen: true });
    // the room: the whole frontage, from the front wall's inner face back to the rest of the house
    const wall = 0.3, front = a.style === 'cottage' ? 0.36 : 0.32, sMax = a.hf - wall;
    const pref = { cottage: 5.3, house: 5.9, canal: 6.3, stone: 6.1, block: 6.1 }[a.style] ?? 6;
    const back = r3(Math.max(4.8, Math.min(a.depth - 0.7, pref + (rnd() - 0.5) * 0.6)));
    const ds = a.sc, hinge = ds > 0 ? 1 : -1;
    // the theme
    const tw = Object.entries(THEMES).map(([k, t]) => [k, t.f[a.style] ?? 1]), tot = tw.reduce((s, [, w]) => s + w, 0);
    let pr = rnd() * tot, theme = tw[0][0]; for (const [k, w] of tw) { if ((pr -= w) <= 0) { theme = k; break; } }
    const TH = THEMES[theme], oak = pick(OAKS), wallCol = pick(WALLS), floor = pick(TH.floor);
    const dado = TH.dado === 'panel' ? (rnd() < 0.75 ? 'panel' : 'none') : TH.dado === 'tile' ? (rnd() < 0.6 ? 'tile' : 'none') : 'none';
    const beams = rnd() < TH.beams || a.style === 'cottage' ? { step: 0.75 + rnd() * 0.2, w: 0.16, h: 0.18 } : null;
    const fit = [], hard = [], zone = [], tall = { L: [], R: [], B: [] };
    // the rooms: wide houses get partitions (a bedroom, and a study or kitchen past it), never through the front door
    const W = 2 * sMax, rooms = [];
    const cuts = W > 12.5 ? [W / 3, 2 * W / 3] : W > 7.0 ? [W * (0.5 + rnd() * 0.1)] : [];
    let lastS = -sMax; const sCuts = cuts.map(c => -sMax + c).map(sc0 => { let sc = sc0; if (Math.abs(sc - ds) < 1.4) sc = ds + (sc > ds ? 1.4 : -1.4); return sc; }).filter(sc => sc > -sMax + 2.4 && sc < sMax - 2.4);
    for (const sc of [...sCuts, sMax]) { rooms.push([lastS, sc === sMax ? sMax : sc - 0.06]); lastS = sc + 0.06; }
    const main = rooms.findIndex(([a0, b0]) => ds > a0 && ds < b0);
    const dF = front, dB = back;
    // the door's swing and a walkway in from it; the back door and its landing; every partition's own doorway
    hard.push([ds - 0.65, ds + 0.65, 0, 1.3]); zone.push([ds - 0.5, ds + 0.5, 0, Math.min(dB - 0.5, 2.4)]);
    const backDoors = [];
    const pdd = [];
    for (const sc of sCuts) { const dd = dF + (dB - dF) * (0.55 + rnd() * 0.2); pdd.push(dd);
      fit.push({ k: 'partition', s: r3(sc), d: r3((dF + dB) / 2), w: r3(dB - dF), dp: 0.12, face: '+s', door: r3(dd - (dF + dB) / 2) });
      hard.push([sc - 0.07, sc + 0.07, dF, dB]); zone.push([sc - 0.9, sc + 0.9, dd - 0.55, dd + 0.55]); }
    { const [ra, rb] = rooms[main]; const bs = ds > (ra + rb) / 2 ? ra + 0.75 : rb - 0.75;
      backDoors.push({ wall: 'back', s: r3(bs), w: 0.8, h: 2.05, plate: false }); zone.push([bs - 0.55, bs + 0.55, dB - 1.0, dB]); hard.push([bs - 0.45, bs + 0.45, dB - 0.25, dB]); }
    // radiators under every front window, an item set at the window wall
    for (const [w0, w1] of a.wins) { const wc = (w0 + w1) / 2, ww = Math.min(0.9, w1 - w0 - 0.1); if (wc - ww / 2 < -sMax || wc + ww / 2 > sMax) continue;
      const it = { k: 'radiator', s: r3(wc), d: r3(dF + 0.07), w: r3(ww), dp: 0.12, h: 0.62, face: '+d' }; const R = rectOf(it);
      if (hard.some(H => hit(R, H, 0.02))) continue; fit.push(it); hard.push(R); }
    const free = (R, m = 0.03) => R[0] >= -sMax - 0.001 && R[1] <= sMax + 0.001 && R[2] >= dF - 0.001 && R[3] <= dB + 0.001 && !hard.some(H => hit(R, H, m)) && !zone.some(Z => hit(R, Z, 0));
    const inRoom = (R, ri) => R[0] >= rooms[ri][0] - 0.001 && R[1] <= rooms[ri][1] + 0.001;
    // a piece against a wall of room ri: L (its -s wall), R (+s), B (back). Tries positions out from 'at' (0..1 along it).
    const onWall = (ri, side, k, w, dp, h, extra = {}, at = 0.5, use = 0.6) => {
      const [ra, rb] = rooms[ri], len = side === 'B' ? rb - ra : dB - dF;
      for (let t = 0; t < 1; t += 0.04) for (const sg of [1, -1]) {
        const u = at + sg * t; if (u < 0 || u > 1) continue;
        const along = side === 'B' ? ra + w / 2 + 0.02 + u * (len - w - 0.04) : dF + w / 2 + 0.02 + u * (len - w - 0.04);
        const it = side === 'L' ? { k, s: r3(ra + dp / 2 + 0.01), d: r3(along), w, dp, h, face: '+s', ...extra }
          : side === 'R' ? { k, s: r3(rb - dp / 2 - 0.01), d: r3(along), w, dp, h, face: '-s', ...extra }
          : { k, s: r3(along), d: r3(dB - dp / 2 - 0.01), w, dp, h, face: '-d', ...extra };
        const R = rectOf(it); if (!inRoom(R, ri) || !free(R)) continue;
        const U = side === 'L' ? [R[1], R[1] + use, R[2], R[3]] : side === 'R' ? [R[0] - use, R[0], R[2], R[3]] : [R[0], R[1], R[2] - use, R[2]];
        if (hard.some(H => hit(U, H, 0))) continue;
        fit.push(it); hard.push(R); zone.push(U); if (h > 1.25 && tall[side]) tall[side].push([side === 'B' ? R[0] : R[2], side === 'B' ? R[1] : R[3], ri]); return it;
      }
      return null;
    };
    // a free-standing piece in room ri, searched over the floor from a preferred spot
    const onFloor = (ri, k, w, dp, h, face, extra = {}, pref = [0.5, 0.5], margin = 0.45) => {
      const [ra, rb] = rooms[ri], best = [];
      for (let i = 0; i <= 14; i++) for (let j = 0; j <= 14; j++) { const u = i / 14, v = j / 14, du = Math.hypot(u - pref[0], v - pref[1]); best.push([du, u, v]); }
      best.sort((x, y) => x[0] - y[0]);
      for (const [, u, v] of best) {
        const it = { k, s: r3(ra + 0.3 + u * (rb - ra - 0.6)), d: r3(dF + 0.3 + v * (dB - dF - 0.6)), w, dp, h, face, ...extra };
        const R = rectOf(it), Rm = [R[0] - margin, R[1] + margin, R[2] - margin, R[3] + margin];
        if (!inRoom(R, ri) || !free(R) || hard.some(H => hit(Rm, H, 0))) continue;
        fit.push(it); hard.push(R); zone.push(Rm); return it;
      }
      return null;
    };
    const lamps = [], uph = () => pick(UPH), rugX = () => ({ col: pick(RUGS), pat: Math.floor(rnd() * 4), c2: pick(RUG2), c3: pick(RUG3) });
    let clocks = 0;
    // ---- the living room (the door's room): the theme's heart
    const M = main, [ma, mb] = rooms[M], mw = mb - ma, farSide = ds > (ma + mb) / 2 ? 'L' : 'R';   // the wall away from the door
    const living = () => {
      if (theme === 'stube') {
        const near = farSide === 'L' ? 'R' : 'L', ko = onWall(M, farSide, 'kachelofen', 1.1, 0.9, 1.95, {}, 0.45, 0.7);
        // the corner bench in the back corner on the door's side (the stove is across the room from it)
        const w2 = 0.65, td = 0.41, eb = near === 'L' ? { k: 'eckbank', s: r3(ma + td + 0.5), d: r3(dB - w2 - 0.5), w: 1.3, dp: 0.82, face: '-s' }
          : { k: 'eckbank', s: r3(mb - w2 - 0.5), d: r3(dB - td - 0.5), w: 1.3, dp: 0.82, face: '+d' };
        const R = near === 'L' ? [ma, ma + 2 * td + 0.65, dB - 2 * w2 - 0.65, dB] : [mb - 2 * w2 - 0.65, mb, dB - 2 * td - 0.65, dB];
        if (free(R, 0)) { fit.push(eb); hard.push(R); zone.push([R[0] - 0.45, R[1] + 0.45, R[2] - 0.5, R[3]]); }
        else onFloor(M, 'dining', 1.4, 1.75, 0.75, '-d', { bare: true }, [0.5, 0.7]);
        onWall(M, 'B', 'dresser', 1.3, 0.48, 2.0, {}, farSide === 'L' ? 0.3 : 0.7);
        onFloor(M, 'armchair', 0.8, 0.8, 0.88, farSide === 'L' ? '+s' : '-s', { col: uph() }, [farSide === 'L' ? 0.35 : 0.65, 0.45], 0.25);
        if (ko) fit.push({ k: 'rug', s: r3(ko.face === '+s' ? ko.s + 1.3 : ko.s - 1.3), d: ko.d, w: 1.6, dp: 1.2, face: ko.face, ...rugX() });
      } else if (theme === 'salon' || theme === 'musician' || theme === 'family') {
        const mt = onWall(M, farSide, 'mantel', 1.6, 0.45, 1.15, {}, 0.45, 1.9);
        if (mt) { const toward = mt.face === '+s' ? 1 : -1, sc = mt.s + toward * 1.55;
          fit.push({ k: 'rug', s: r3(sc - toward * 0.1), d: mt.d, w: 2.2, dp: 2.0, face: mt.face, ...rugX() });
          for (const sg of [-1, 1]) { const it = { k: 'armchair', s: r3(sc + toward * 0.2), d: r3(mt.d + sg * 0.95), w: 0.8, dp: 0.8, h: 0.88, face: sg < 0 ? '+d' : '-d', col: uph() }; const R = rectOf(it); if (free(R, 0.02)) { fit.push(it); hard.push(R); } }
          const ct = { k: 'ctable', s: r3(sc - toward * 0.25), d: mt.d, w: 0.9, dp: 0.5, h: 0.42, face: mt.face }; const R2 = rectOf(ct); if (free(R2, 0.02)) { fit.push(ct); hard.push(R2); } }
        onWall(M, farSide === 'L' ? 'R' : 'L', 'sofa', 2.0, 0.9, 0.84, { col: uph() }, 0.5, 0.8);
        if (theme === 'musician') onFloor(M, 'piano', 1.5, 2.5, 1.0, farSide === 'L' ? '-s' : '+s', {}, [farSide === 'L' ? 0.75 : 0.25, 0.7], 0.3);
        if (theme === 'family') { onFloor(M, 'rockinghorse', 0.5, 1.1, 1.06, '+s', {}, [0.5, 0.35], 0.2); onFloor(M, 'dining', 1.5, 1.85, 0.75, '-d', {}, [0.5, 0.75]); }
        onWall(M, 'B', 'bookcase', 1.4, 0.34, 2.2, {}, farSide === 'L' ? 0.8 : 0.2);
      } else if (theme === 'cottage') {
        const fp = onWall(M, farSide, 'fireplace', 1.7, 0.5, 1.45, {}, 0.5, 1.6);
        if (fp) { const toward = fp.face === '+s' ? 1 : -1;
          fit.push({ k: 'rug', s: r3(fp.s + toward * 1.2), d: fp.d, w: 1.5, dp: 1.6, face: fp.face, ...rugX() });
          for (const sg of [-1, 1]) { const it = { k: 'armchair', s: r3(fp.s + toward * 1.35), d: r3(fp.d + sg * 1.25), w: 0.8, dp: 0.8, h: 0.88, face: sg < 0 ? '+d' : '-d', col: uph() }; const R = rectOf(it); if (free(R, 0.02)) { fit.push(it); hard.push(R); } } }
        onFloor(M, 'dining', 1.4, 1.75, 0.76, '-d', { bare: true }, [0.55, 0.65]);
        onWall(M, 'B', 'dresser', 1.4, 0.48, 2.0, {}, 0.5);
        if (onWall(M, farSide === 'L' ? 'R' : 'L', 'clock', 0.5, 0.3, 2.0, {}, 0.6, 0.3)) clocks = 1;
      } else if (theme === 'kitchen') {
        onWall(M, 'B', 'kitchen', Math.min(3.4, mw - 1.9), 0.62, 0.9, { sink: -0.6, hob: 0.7, fridge: mw > 5.2 ? 1 : 0 }, 0.5, 0.9);
        onFloor(M, 'dining', 1.5, 1.85, 0.75, '-d', {}, [0.5, 0.55]);
        onWall(M, farSide, 'dresser', 1.3, 0.48, 2.0, {}, 0.35);
        onFloor(M, 'armchair', 0.8, 0.8, 0.88, farSide === 'L' ? '+s' : '-s', { col: uph() }, [farSide === 'L' ? 0.2 : 0.8, 0.2], 0.25);
        onWall(M, farSide === 'L' ? 'R' : 'L', 'stove', 0.7, 0.9, 0.78, {}, 0.6, 0.6);
      } else if (theme === 'reader') {
        onWall(M, farSide, 'bookcase', Math.min(2.6, dB - dF - 1.4), 0.34, 2.3, {}, 0.55);
        onWall(M, 'B', 'bookcase', 1.6, 0.34, 2.3, {}, farSide === 'L' ? 0.2 : 0.8);
        const ac = onFloor(M, 'armchair', 0.82, 0.82, 0.9, farSide === 'L' ? '-s' : '+s', { col: uph() }, [farSide === 'L' ? 0.3 : 0.7, 0.45], 0.3);
        if (ac) { const it = { k: 'flamp', s: r3(ac.s + (farSide === 'L' ? -0.65 : 0.65)), d: r3(ac.d + 0.55), w: 0.4, dp: 0.4, h: 1.6, face: ac.face }; const R = rectOf(it); if (free(R, 0.02)) { fit.push(it); hard.push(R); }
          fit.push({ k: 'rug', s: ac.s, d: ac.d, w: 1.8, dp: 1.4, face: '-d', ...rugX() }); }
        onWall(M, farSide === 'L' ? 'R' : 'L', 'bureau', 1.4, 0.9, 0.76, { noRadio: true }, 0.6, 0.6);
        onFloor(M, 'globe', 0.5, 0.5, 1.0, '-d', {}, [0.5, 0.25], 0.15);
      } else if (theme === 'artist') {
        onFloor(M, 'easel', 0.66, 0.6, 1.7, '-d', { cw: 0.32, ch: 0.44, pic: pick(['vines', 'mountain', 'still', 'abstract', 'canal']) }, [0.5, 0.3], 0.5);
        onWall(M, farSide, 'sofa', 1.9, 0.88, 0.84, { col: uph() }, 0.5, 0.8);
        onFloor(M, 'dining', 1.4, 1.75, 0.76, '-d', { bare: true }, [0.5, 0.7]);
        onFloor(M, 'cane', 0.6, 0.6, 0.9, '-d', {}, [0.65, 0.55], 0.2);
        onWall(M, farSide === 'L' ? 'R' : 'L', 'dresser', 1.3, 0.48, 2.0, {}, 0.6);
      } else if (theme === 'sewing') {
        onWall(M, farSide, 'sewing', 0.9, 0.45, 0.75, {}, 0.3, 0.7);
        onWall(M, 'B', 'armoire', 1.2, 0.6, 2.1, {}, 0.5);
        onWall(M, farSide === 'L' ? 'R' : 'L', 'sofa', 1.9, 0.88, 0.84, { col: uph() }, 0.55, 0.8);
        onFloor(M, 'teatable', 0.8, 1.6, 0.74, '-d', {}, [0.5, 0.55], 0.25);
      }
      lamps.push([r3((ma + mb) / 2), r3(dF + (dB - dF) * 0.45)]);
    };
    living();
    // ---- the other rooms: a bedroom, then a study or a dining kitchen
    rooms.forEach(([ra, rb], ri) => { if (ri === M) return;
      const isBed = ri === (M === 0 ? 1 : M - 1) || rooms.length === 2;
      if (isBed) {
        const dbl = rb - ra > 3.4, outer = ri < M ? 'L' : 'R', bedSide = rnd() < 0.4 && dB - dF > 4.6 ? outer : 'B';
        const bd = onWall(ri, bedSide, 'bed', dbl ? 2.6 : 1.9, 2.05, 1.05, { ns: true, col: pick(DUVET), throw: pick(RUGS) }, bedSide === 'B' ? 0.5 : 0.62, 0.6)
          ?? onWall(ri, 'B', 'bed', 1.9, 2.05, 1.05, { ns: true, col: pick(DUVET), throw: pick(RUGS) }, 0.5, 0.6);
        if (bd) { const ax = bd.face === '-d' ? [0, -1] : bd.face === '+s' ? [1, 0] : [-1, 0], off = bd.dp / 2 + 0.55;
          fit.push({ k: 'rug', s: r3(bd.s + ax[0] * off), d: r3(bd.d + ax[1] * off), w: r3(Math.min(2.2, bd.w - 0.4)), dp: 0.9, face: bd.face, ...rugX() }); }
        onWall(ri, bedSide === 'B' ? outer : 'B', 'armoire', 1.1, 0.6, 2.1, { col: pick(['#8a9a8a', '#7a8a9a', '#a89a7a', '#9a8a7a', undefined, undefined]) }, bedSide === 'B' ? 0.25 : 0.85);
        onWall(ri, pick(['L', 'R', 'B']), 'commode', 1.0, 0.5, 0.85, { col: pick(['#8a6a4a', '#a8988a', '#6a5a4a', undefined]), jug: pick(['#efe9dc', '#c8d8e0', '#e8d0b0']) }, 0.3 + rnd() * 0.4, 0.5);
        onFloor(ri, 'cane', 0.55, 0.55, 0.9, '-d', {}, [rnd() < 0.5 ? 0.15 : 0.85, 0.2], 0.2);
      } else {
        if (rnd() < 0.5) { onWall(ri, 'B', 'kitchen', Math.min(3.2, rb - ra - 1.2), 0.62, 0.9, { sink: -0.5, hob: 0.6, fridge: 1 }, 0.5, 0.9); onFloor(ri, 'dining', 1.5, 1.85, 0.75, '-d', {}, [0.5, 0.5]); }
        else { onWall(ri, 'B', 'bookcase', Math.min(2.4, rb - ra - 0.6), 0.34, 2.3, {}, 0.5); onWall(ri, ri < M ? 'L' : 'R', 'bureau', 1.4, 0.9, 0.76, { noRadio: true }, 0.5, 0.6); onFloor(ri, 'armchair', 0.8, 0.8, 0.88, '-d', { col: uph() }, [0.5, 0.4], 0.3); }
      }
      lamps.push([r3((ra + rb) / 2), r3(dF + (dB - dF) * 0.5)]);
    });
    // ---- fill every room's bare walls: a dresser, a small bookcase, a chest of drawers, a clock, an armchair (until each has enough)
    rooms.forEach(([ra, rb], ri) => { const area = (rb - ra) * (dB - dF), inR = fit.filter(f => f.k !== 'frame' && f.k !== 'rug' && f.k !== 'radiator' && f.k !== 'partition' && f.s > ra && f.s < rb).length;
      let need = Math.max(0, Math.round(area / 5) - inR); const isBedR = fit.some(f => f.k === 'bed' && f.s > ra && f.s < rb), opts = isBedR ? ['bookcase', 'armchair', 'commode'] : ['dresser', 'bookcase', 'armchair', 'clock', 'bookcase', 'commode'];
      for (let t = 0; t < 8 && need > 0; t++) { const k = pick(opts), side = pick(['L', 'R', 'B']), at = 0.2 + rnd() * 0.6;
        const got = k === 'commode' ? onWall(ri, side, 'commode', 1.0, 0.5, 0.85, { col: pick(['#8a6a4a', '#6a5a4a', undefined]) }, at, 0.5) : k === 'dresser' ? onWall(ri, side, 'dresser', 1.2, 0.48, 2.0, {}, at) : k === 'bookcase' ? onWall(ri, side, 'bookcase', 1.0, 0.34, 2.1, {}, at)
          : k === 'clock' ? (clocks ? null : (clocks = 1, onWall(ri, side, 'clock', 0.5, 0.3, 2.0, {}, at, 0.3))) : onWall(ri, side, 'armchair', 0.8, 0.8, 0.88, { col: uph() }, at, 0.4);
        if (got) need--; } });
    // ---- a side table with a lamp beside one end of every sofa and armchair, where there is room
    const AX = { '-d': [1, 0], '+d': [-1, 0], '+s': [0, 1], '-s': [0, -1] };
    for (const it of fit.slice()) { if (it.k !== 'armchair' && it.k !== 'sofa') continue; if (rnd() < (it.k === 'sofa' ? 0.15 : 0.35)) continue;
      const [ax, ay] = AX[it.face]; for (const sg of [1, -1]) { const off = it.w / 2 + 0.3, st = { k: 'sidetable', s: r3(it.s + ax * sg * off), d: r3(it.d + ay * sg * off), w: 0.45, dp: 0.45, h: 0.6, face: it.face, shade: pick(['#e8d8b0', '#d8c098', '#efe4cc', '#c8a878']), base: pick(['#5a6a5a', '#8a3a2a', '#e8e0d0', '#3a4a6a', '#a8843a']), book: pick(RUGS) };
        const R = rectOf(st); if (!free(R, 0.02)) continue; fit.push(st); hard.push(R); break; } }
    // ---- a rug under every dining and tea table, and one in the middle of a room that still has none
    const rugFree = (c) => { const R = rectOf(c); return !fit.some(f => f.k === 'rug' && hit(R, rectOf(f), 0.05)) && R[0] >= -sMax && R[1] <= sMax && R[2] >= dF && R[3] <= dB; };   // rugs never overlap (same height: they would flicker)
    for (const it of fit.slice()) if ((it.k === 'dining' || it.k === 'teatable') && rnd() < 0.7) { const c = { k: 'rug', s: it.s, d: it.d, w: r3(it.w + 1.1), dp: r3(it.dp + 1.0), face: it.face, ...rugX() }; if (rugFree(c)) fit.push(c); }
    // a rug ends short of a partition or an outer wall (a bedside one came out into the next room)
    for (const it of fit) if (it.k === 'rug') { const [ra, rb] = rooms.find(([a, b]) => it.s >= a && it.s <= b) ?? [-sMax, sMax], R = rectOf(it), a = Math.max(R[0], ra + (ra > -sMax + 0.01 ? 0.12 : 0.06)), b = Math.min(R[1], rb - (rb < sMax - 0.01 ? 0.12 : 0.06));
      if (a > R[0] || b < R[1]) { it.s = r3((a + b) / 2); if (it.face[1] === 's') it.dp = r3(b - a); else it.w = r3(b - a); } }
    rooms.forEach(([ra, rb]) => { if (fit.some(f => f.k === 'rug' && f.s > ra && f.s < rb)) return;
      const c = { k: 'rug', s: r3((ra + rb) / 2), d: r3(dF + (dB - dF) * 0.5), w: r3(Math.min(2.4, rb - ra - 1.6)), dp: r3(Math.min(1.7, (dB - dF) - 2.4)), face: '-d', ...rugX() };
      if (c.w > 1 && c.dp > 0.9 && rugFree(c)) fit.push(c); });
    // ---- the rest of every room: a plant by a window, a clock, frames on the walls clear of tall pieces
    rooms.forEach(([ra, rb], ri) => {
      if (rnd() < 0.7) onFloor(ri, 'plant', 0.45, 0.45, 0.9 + rnd() * 0.4, '-d', { kind: pick(['fern', 'fern', 'palm']) }, [ri === M ? ((rooms[ri][0] + rooms[ri][1]) / 2 > ds ? 1 : 0) : (rnd() < 0.5 ? 0 : 1), 0.0], 0.05);
      if (ri === M && !clocks && rnd() < 0.35 && onWall(ri, 'L', 'clock', 0.5, 0.3, 2.0, {}, 0.3, 0.3)) clocks = 1;
      for (const side of ['L', 'R', 'B', 'L', 'R']) { if (rnd() < 0.25) continue;
        const pd = side === 'L' && ri > 0 ? pdd[ri - 1] : side === 'R' && ri < rooms.length - 1 ? pdd[ri] : null;   // a partition: keep frames off its doorway
        const len = side === 'B' ? rb - ra : dB - dF, fw = 0.5 + rnd() * 0.6;
        for (let t = 0; t < 8; t++) { const u = 0.15 + rnd() * 0.7, along = (side === 'B' ? ra : dF) + u * len;
          if ((tall[side] ?? []).some(([x0, x1, r0]) => r0 === ri && along + fw / 2 > x0 - 0.1 && along - fw / 2 < x1 + 0.1)) continue;
          if (side === 'B' && backDoors.some(o => Math.abs(o.s - along) < 0.9)) continue;
          if (side !== 'B' && Math.abs(along - (dF + 0.1)) < 0.6) continue;
          if (pd != null && Math.abs(along - pd) < fw / 2 + 0.6) continue;
          if (fit.some(f => f.k === 'frame' && f.face === (side === 'L' ? '+s' : side === 'R' ? '-s' : '-d') && Math.abs((side === 'B' ? f.s : f.d) - along) < (f.w + fw) / 2 + 0.25 && (side === 'B' || Math.abs(f.s - (side === 'L' ? ra : rb)) < 0.1))) continue;
          const pic = pick(PICS), h = pic === 'portrait' ? 0.7 : 0.55, w = pic === 'portrait' ? 0.55 : fw;
          fit.push(side === 'L' ? { k: 'frame', s: r3(ra + 0.02), d: r3(along), y: 1.45, w, h, face: '+s', pic } : side === 'R' ? { k: 'frame', s: r3(rb - 0.02), d: r3(along), y: 1.45, w, h, face: '-s', pic }
            : { k: 'frame', s: r3(along), d: r3(dB - 0.02), y: 1.5, w, h, face: '-d', pic }); break; } }
    });
    // ---- a big room with nothing but a rug in its middle is a hall, not a home: a seating group stands on it (own numbers, no
    // random draws): two easy chairs either side of a low table, a tea table, or a globe and a chair with a lamp
    { let q = 5381; for (const c of id) q = Math.imul(q, 33) ^ c.charCodeAt(0); const num = k => (Math.imul(q ^ (k * 40503), 2654435761) >>> 9) % 997, bare = R => R[0] >= -sMax + 0.3 && R[1] <= sMax - 0.3 && R[2] >= dF + 0.5 && R[3] <= dB - 0.5 && !hard.some(H => hit(R, H, 0.72)) && !zone.some(Z => hit(R, Z, 0.02)) && !backDoors.some(o => Math.hypot(Math.max(R[0] - o.s, 0, o.s - R[1]), dB - R[3]) < 1.35);
      rooms.forEach(([ra, rb], ri) => { if ((rb - ra) * (dB - dF) < 14) return; let best = null; const lone = fit.find(f => f.k === 'rug' && f.s > ra && f.s < rb && !fit.some(g => g !== f && !['rug', 'frame', 'radiator', 'partition'].includes(g.k) && hit(rectOf(g), rectOf(f), -0.1))), at = lone ? [lone.s, lone.d] : [(ra + rb) / 2, (dF + dB) / 2];
        for (let s = ra + 1.2; s <= rb - 1.19; s += 0.15) for (let d = dF + 1.2; d <= dB - 1.19; d += 0.15) for (const [w, dp, g] of [[2.7, 0.9, 0], [0.9, 2.7, 1], [1.5, 0.75, 2], [0.75, 1.5, 3]]) { const R = [s - w / 2, s + w / 2, d - dp / 2, d + dp / 2]; if (R[0] < ra + 0.35 || R[1] > rb - 0.35 || !bare(R)) continue;
          const v = (g < 2 ? 0 : 3) + Math.hypot(s - at[0], d - at[1]); if (!best || v < best[0]) best = [v, s, d, g]; }
        if (!best) return; const [, s, d, g] = best, c1 = UPH[num(ri) % UPH.length], c2 = num(ri + 9) % 3 ? c1 : UPH[num(ri + 5) % UPH.length], put = it => { fit.push({ ...it, s: r3(it.s), d: r3(it.d) }); hard.push(rectOf(it)); };
        const old = lone;
        if (g < 2) { const t = num(ri + 2) % 3, chair = (o, face) => put(t === 1 && o > 0 ? { k: 'cane', s: s + (g ? 0 : o), d: d + (g ? o : 0), w: 0.55, dp: 0.55, h: 0.9, face } : { k: 'armchair', s: s + (g ? 0 : o), d: d + (g ? o : 0), w: 0.8, dp: 0.8, h: 0.88, face, col: o > 0 ? c2 : c1 });
          chair(-0.95, g ? '+d' : '+s'); chair(0.95, g ? '-d' : '-s'); put(t === 2 ? { k: 'sidetable', s, d, w: 0.45, dp: 0.45, h: 0.6, face: '-d', shade: '#e8d8b0', base: '#8a7a5a', book: '#6a4a3a' } : { k: 'ctable', s, d, w: 0.75, dp: 0.5, h: 0.42, face: g ? '-d' : '-s' }); }
        else put({ k: 'teatable', s, d, w: 0.7, dp: 1.4, h: 0.74, face: g === 2 ? '-s' : '-d' });
        if (old) { old.s = r3(s); old.d = r3(d); const R = rectOf(old); if (fit.some(f => f.k === 'rug' && f !== old && hit(R, rectOf(f), 0.05)) || R[0] < ra + 0.1 || R[1] > rb - 0.1 || R[2] < dF || R[3] > dB) fit.splice(fit.indexOf(old), 1); } }); }
    const cell = 'apt-' + Math.floor((a.p[0] + 120) / 60) + '-' + Math.floor((a.p[1] + 124) / 56) + '-' + ((Math.round(Math.atan2(a.n[1], a.n[0]) / (Math.PI / 2)) % 4 + 4) % 4);   // flats facing one way together: the whole chunk is hidden from behind (index.html)
    interiors.push({
      id, type: 'home', apt: true, theme, plot: a.plot, door: id, name, chunk: cell, wall, front, hinge, back,
      floor, wallCol, ceilCol: '#efe8d8', dado, wainscot: dado === 'panel' ? 1.0 + rnd() * 0.2 : dado === 'tile' ? 1.4 : 0, beams,
      lampKind: TH.lamp, lampDrop: 0.7 + rnd() * 0.4, lampK: 0.5 + rnd() * 0.08, oak, curtain: pick(CURT),
      lamps, doors: backDoors, fit,
    });
  });
  return { doors, interiors };
}
