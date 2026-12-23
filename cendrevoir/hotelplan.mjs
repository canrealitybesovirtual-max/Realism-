// Cendrevoir: the Hotel du Val and the Caisse du Val (design, pure data, and the furniture only they have).
// The hotel is the tall brick house at the corner of Quai Nord and the lane to Le Petrin Square (plot quai-n3.0): its
// front rooms look on the canal, its back rooms on the square. A family 2-star house: a lobby with the reception, the
// oak key rack and two armchairs; the house's own stair (uppers.mjs lays it out, as in every canal house); on the first
// floor the breakfast room and rooms 11 and 12, on the second 21 to 24, on the third 31 to 34, room 41 under the roof.
// Every room has its prefabricated shower cabin (the way such old houses got their second star).
// The bank is the old turreted house across the lane (plot maison-tourelle): one hall, a counter behind a brass grille,
// the strongroom door, a writing desk; its cash machine is set in the street wall (hotelgame.mjs draws that side).
const r3 = v => Math.round(v * 1000) / 1000;
export const HOTEL = 'quai-n3.0', BANK = 'maison-tourelle';

// room number -> what the desk says of it, its price for the night (2026, 2 stars, visitor's tax included)
export const ROOMS = {
  11: { n: 'Chambre 11 · double, canal et place', en: 'corner room, double bed', p: 89 }, 12: { n: 'Chambre 12 · familiale, place', en: 'family room, 4 people', p: 95 },
  21: { n: 'Chambre 21 · double, canal', en: 'double bed, canal side', p: 82 }, 22: { n: 'Chambre 22 · double, canal', en: 'corner room, double bed', p: 86 },
  23: { n: 'Chambre 23 · simple, place', en: 'single bed, square side', p: 59 }, 24: { n: 'Chambre 24 · double, place', en: 'double bed, square side', p: 76 },
  31: { n: 'Chambre 31 · double, canal', en: 'double bed, canal side', p: 82 }, 32: { n: 'Chambre 32 · double, canal', en: 'corner room, double bed', p: 86 },
  33: { n: 'Chambre 33 · simple, place', en: 'single bed, square side', p: 59 }, 34: { n: 'Chambre 34 · double, place', en: 'double bed, square side', p: 76 },
  41: { n: 'Chambre 41 · sous les toits', en: 'under the roof, double bed', p: 72 },
};
export const NUMS = Object.keys(ROOMS);
// who else has booked tonight: some rooms are taken every night, never both single rooms
export function booked(num, day) { let h = (day * 73856093) ^ (+num * 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); h = ((h ^ (h >>> 16)) >>> 0) % 100; return num === '23' ? false : h < (num === '33' ? 40 : 34); }

// ---------------------------------------------------------------- the two ground floors, in place of the flats there
export function hotelPlots(AP) {
  const swap = (plot, id, name, o) => { const I = AP.interiors.find(q => q.plot === plot), d = AP.doors.find(q => q.id === I.door), was = { ...I };
    d.id = id; d.name = name; for (const k of ['apt', 'theme', 'curtain', 'fit']) delete I[k]; Object.assign(I, { id, door: id, name, was, public: true, kinds: HKINDS }, o); return I; };
  swap(HOTEL, 'hotel', 'Hôtel du Val', {
    hotel: true, floor: 'i_damier', wallCol: '#e2cfa4', dado: 'panel', wainscot: 1.05, beams: null, lampKind: 'globe', lampDrop: 0.75, lampK: 0.55, oak: '#8a5a34', curtain: '#6a2428',
    lamps: [[-2.3, 3.0], [1.9, 2.2], [1.9, 5.35]],
    fit: [
      { k: 'counter', s: 2.05, d: 4.45, w: 3.1, dp: 0.62, h: 1.08, face: '-d', col: '#3a4a3e', top: 'marble', on: [['blamp', -1.2], ['till', 1.15]] },
      { k: 'deskkit', s: 2.05, d: 4.45, w: 3.1, dp: 0.62, h: 1.08, face: '-d' },
      { k: 'keyrack', s: 2.05, d: 6.385, w: 1.5, dp: 0.12, h: 2.05, face: '-d' },
      { k: 'cane', s: 3.35, d: 5.75, w: 0.5, dp: 0.5, h: 0.9, face: '-d' },
      { k: 'rug', s: 1.95, d: 1.72, w: 2.6, dp: 1.7, face: '-d', col: '#6a2a2a', pat: 0, c2: '#d8b878', c3: '#2e3a58' },
      { k: 'armchair', s: 1.0, d: 1.7, w: 0.82, dp: 0.82, h: 0.88, face: '+s', col: '#5a3a2a' },
      { k: 'armchair', s: 2.95, d: 1.7, w: 0.82, dp: 0.82, h: 0.88, face: '-s', col: '#5a3a2a' },
      { k: 'gueridon', s: 1.98, d: 1.62, w: 0.55, dp: 0.55, h: 0.62, face: '-d', top: '#ece8e0' },
      { k: 'radiator', s: -1.05, d: 0.39, w: 0.9, dp: 0.12, h: 0.6, face: '+d' }, { k: 'radiator', s: 1.05, d: 0.39, w: 0.9, dp: 0.12, h: 0.6, face: '+d' }, { k: 'radiator', s: 3.151, d: 0.39, w: 0.9, dp: 0.12, h: 0.6, face: '+d' },
      { k: 'press', s: -3.72, d: 2.7, w: 1.0, dp: 0.34, h: 1.7, face: '+s', leaflets: true },
      { k: 'clock', s: -3.74, d: 3.75, w: 0.5, dp: 0.3, h: 2.0, face: '+s' },
      { k: 'hatstand', s: -3.5, d: 4.75, w: 0.5, dp: 0.5, h: 1.85, face: '+s' },
      { k: 'luggage', s: -3.42, d: 5.85, w: 0.9, dp: 0.6, h: 1.5, face: '+s' },
      { k: 'plant', s: 3.5, d: 3.3, w: 0.45, dp: 0.45, h: 1.5, face: '-d', kind: 'palm' },
      { k: 'frame', s: 0.3, d: 6.428, y: 1.5, w: 0.62, h: 0.48, face: '-d', pic: 'canal' }, { k: 'frame', s: 3.3, d: 6.428, y: 1.5, w: 0.62, h: 0.48, face: '-d', pic: 'vines' },
      { k: 'frame', s: 3.882, d: 1.55, y: 1.5, w: 0.9, h: 0.62, face: '-s', pic: 'mountain' }, { k: 'frame', s: -2.6, d: 6.428, y: 1.5, w: 0.55, h: 0.72, face: '-d', pic: 'portrait' },
      { k: 'plate', s: 2.05, d: 6.43, w: 0.9, dp: 0.02, h: 0.2, y: 2.24, face: '-d', cell: 11 }, { k: 'plate', s: -1.55, d: 6.43, w: 0.5, dp: 0.02, h: 0.34, y: 1.62, face: '-d', cell: 12 },
    ] });
  swap(BANK, 'banque', 'Caisse du Val (bank)', {
    floor: 'i_flags', wallCol: '#e6dcc4', dado: 'panel', wainscot: 1.05, beams: null, lampKind: 'globe', lampDrop: 0.7, lampK: 0.55, oak: '#6e4a2c', curtain: '#3a4a3e',
    lamps: [[-2.2, 2.4], [2.0, 1.9], [2.0, 5.2]], doors: [{ wall: 'back', s: -2.9, w: 0.8, h: 2.05, plate: false }],
    fit: [
      { k: 'counter', s: 1.55, d: 3.95, w: 5.2, dp: 0.62, h: 1.05, face: '-d', col: '#6a4a30', top: 'marble', on: [['stamp', -1.75], ['blamp', 0.0], ['till', 1.95]] },
      { k: 'grille', s: 1.55, d: 3.95, w: 5.2, dp: 0.62, h: 1.05, face: '-d' },
      { k: 'gate', s: -1.42, d: 3.95, w: 0.74, dp: 0.08, h: 1.0, face: '-d' }, { k: 'counter', s: -2.97, d: 3.95, w: 2.36, dp: 0.42, h: 1.05, face: '-d', col: '#6a4a30', top: 'marble', on: [['books', -0.6]] },
      { k: 'safe', s: 2.7, d: 6.2, w: 1.3, dp: 0.22, h: 2.1, face: '-d' },
      { k: 'bureau', s: 0.35, d: 5.75, w: 1.4, dp: 0.9, h: 0.76, face: '-d', noRadio: true }, { k: 'cabinet', s: -1.35, d: 6.03, w: 1.3, dp: 0.45, h: 1.35, face: '-d' },
      { k: 'atmback', s: 0, d: 0.6, w: 0.8, dp: 0.55, h: 1.75, face: '+d' },
      { k: 'radiator', s: -1.45, d: 0.39, w: 0.7, dp: 0.12, h: 0.6, face: '+d' }, { k: 'radiator', s: 3.375, d: 0.39, w: 0.9, dp: 0.12, h: 0.6, face: '+d' },
      { k: 'bench', s: 3.9, d: 2.0, w: 1.6, dp: 0.45, h: 0.45, face: '-s' },
      { k: 'desk', s: -3.9, d: 2.55, w: 1.1, dp: 0.5, h: 1.05, face: '+s' },
      { k: 'press', s: 2.25, d: 0.52, w: 0.9, dp: 0.3, h: 1.5, face: '+d', leaflets: true },
      { k: 'plant', s: -1.35, d: 1.0, w: 0.45, dp: 0.45, h: 1.1, face: '-d', kind: 'fern' },
      { k: 'rug', s: -2.4, d: 1.55, w: 1.5, dp: 1.0, face: '-d', col: '#4a4a46', pat: 1, c2: '#5a5a54', c3: '#3a3a38' },
      { k: 'frame', s: -4.18, d: 3.2, y: 1.45, w: 0.6, h: 0.45, face: '+s', pic: 'villa' }, { k: 'frame', s: 4.18, d: 3.2, y: 1.5, w: 0.55, h: 0.72, face: '-s', pic: 'portrait' }, { k: 'frame', s: 0.35, d: 6.29, y: 1.6, w: 1.1, h: 0.6, face: '-d', pic: 'chart' },
      { k: 'plate', s: 1.55, d: 3.62, w: 1.5, dp: 0.02, h: 0.18, y: 2.02, face: '-d', cell: 13 },
    ] });
}

// ---------------------------------------------------------------- the rooms upstairs (after uppers.mjs has divided the floors and found the windows)
export function dressHotel(H) {
  const f = (k, s, d, w, dp, h, face, o = {}) => ({ k, s: r3(s), d: r3(d), w, dp, h, face, ...o });
  const pic = (s, d, face, w, h, p, y = 1.5) => f('frame', s, d, w, undefined, h, face, { y, pic: p, wood: '#5a3a24' });
  H.oak = '#8a5a34'; H.trim = '#e6decb'; H.carpet = '#6a2428'; H.hallCol = '#e6d6b2'; H.hallDado = true; H.ends = H.ends.map((e, k) => e ? ['lowbooks', 'commode', 'plantstand', 'bench', 'lowbooks'][k] ?? 'commode' : e);
  const DUV = ['#efe8da', '#e8ded0', '#ece6dc'], THR = ['#7a2a2a', '#3a4a6a', '#4a5a4a', '#8a6a3a', '#5a3a4a'];
  const PAP = { 11: ['#e2d3b4', 'u_stripe'], 12: ['#dfe0cc', 'u_sprig'], 21: ['#d6dfe2', 'u_stripe'], 22: ['#ead9b4', 'u_trellis'], 23: ['#e8ddc6', 'i_wall'], 24: ['#dcd3da', 'u_sprig'], 31: ['#e6d2c2', 'u_trellis'], 32: ['#d3dbcf', 'u_stripe'], 33: ['#dde0d6', 'i_wall'], 34: ['#e9d9c6', 'u_sprig'], 41: ['#efe8d8', 'i_wall'] };
  const CURT = { 11: '#6a2428', 12: '#5a6a52', 21: '#4a5a6a', 22: '#a8824a', 23: '#7a8a8a', 24: '#6a4a5a', 31: '#8a5a44', 32: '#5a6a52', 33: '#4a5a6a', 34: '#8a4a3a', 41: '#c8b48a' };
  const name = (R, n) => { const i = NUMS.indexOf(String(n)); Object.assign(R, { num: String(n), title: 'room ' + n, kind: 'hotelroom', wallCol: PAP[n][0], wallMat: PAP[n][1], curtain: CURT[n], net: true, floor: 'i_boards', floorTint: [0.95, 0.9, 0.84], tile: null, dado: 0, lampKind: i % 3 ? 'shade' : 'globe', seed: 31 + i * 7 }); R.dv = { col: DUV[i % 3], throw: THR[i % 5], frame: ['#6a4428', undefined, '#7a5a40'][i % 3], ns: true }; R.ht = r3((R.ceil ?? R.y + 2.3) - R.y); };
  const rads = R => R.fit.filter(q => q.k === 'radiator'), cabin = (R, s, d, face, flip) => f('sdb', s, d, 1.9, 1.15, R.attic ? 2.12 : R.ht, face, { flip, basin: ['#eef0ea', '#e2ebe6', '#e8e2d4'][R.seed % 3] });
  const setA = (R, n) => { name(R, n); const L = R.s0, W = R.s1, T = n === 31;                                                 // front, over the quay, east half
    R.fit = [...rads(R), cabin(R, L + 0.96, R.d1 - 0.585, '-d', 1), f('bed', L + 1.035, 2.75, 2.6, 2.05, 1.05, '+s', R.dv), f('rug', L + 2.62, 2.75, 1.7, 0.8, 0, '+s', { col: T ? '#5a3a4a' : '#3a4a6a', pat: T ? 1 : 0, c2: '#d8c8a0', c3: '#2a3040' }),
      f('armoire', W - 0.32, 4.72, 1.1, 0.6, 2.1, '-s', { col: T ? '#8a8a7a' : undefined }), f('kiddesk', W - 0.29, 2.1, 1.1, 0.55, 0.74, '-s', { big: true }), f('luggrack', W - 0.27, 3.45, 0.62, 0.45, 0.48, '-s', { bag: !T }), f('tv', W - 0.05, 3.3, 0.72, 0.08, 0.44, '-s', { y: 1.55 }), f('tray', W - 0.29, 2.1, 1.1, 0.55, 0.74, '-s'),
      f('cane', L + 2.9, 1.0, 0.5, 0.5, 0.9, '+d'), pic(L + 0.02, 2.75, '+s', 0.8, 0.55, T ? 'harbour' : 'canal'), pic(W - 0.02, 1.15, '-s', 0.4, 0.5, 'still')]; };
  const setB = (R, n) => { name(R, n); const L = R.s0, W = R.s1, K = { 11: 0, 22: 1, 32: 2 }[n];                                // front, west corner
    R.fit = [...rads(R), cabin(R, W - 0.96, R.d1 - 0.585, '-d', -1), f('bed', L + 1.035, 2.75, 2.6, 2.05, 1.05, '+s', R.dv), f('rug', L + 2.5, 2.75, 1.7, 0.75, 0, '+s', { col: ['#7a3a2e', '#6a4a2a', '#3e4e46'][K], pat: [3, 1, 2][K], c2: '#e0c8a0', c3: '#3a2a24' }),
      f('armoire', L + 0.32, 4.72, 1.1, 0.6, 2.1, '+s', { col: [undefined, '#7a6a5a', '#8a9a8a'][K] }), f('kiddesk', W - 0.29, 2.35, 1.1, 0.55, 0.74, '-s', { big: true }), f('tray', W - 0.29, 2.35, 1.1, 0.55, 0.74, '-s'), K === 1 ? f('cane', L + 2.75, 1.05, 0.5, 0.5, 0.9, '+d') : f('armchair', L + 2.7, 1.15, 0.8, 0.8, 0.88, '+d', { col: ['#8a5a3a', 0, '#5d6e66'][K] }),
      f('tv', L + 0.05, 0.95, 0.72, 0.08, 0.44, '+s', { y: 1.6 }), f('luggrack', W - 0.27, 4.72, 0.62, 0.45, 0.48, '-s', { bag: K === 2 }), pic(L + 0.02, 2.75, '+s', [0.9, 0.7, 0.55][K], [0.6, 0.5, 0.7][K], ['vines', 'villa', 'portrait'][K])]; };
  const setC = (R, n) => { name(R, n); R.dv.ns = false; const L = R.s0, W = R.s1, T = n === 33;                               // back, over the square, east half: single
    R.fit = [...rads(R), cabin(R, L + 0.96, R.d0 + 0.585, '+d', -1), f('kidbed', L + 0.49, 11.5, 1.95, 0.95, 0.8, '+s', { col: T ? '#6a7a9a' : '#a87a6a', frame: T ? '#c8b8a0' : '#6a4428', }), f('sidetable', L + 0.27, 10.25, 0.42, 0.42, 0.55, '+s', { shade: '#e8d8b0' }), f('rug', L + 1.6, 11.5, 1.6, 0.8, 0, '+s', { col: T ? '#4a5a4a' : '#5a3a2a', pat: 2, c2: '#e8dcc0', c3: '#2e3a58' }),
      f('armoire', W - 0.32, 10.4, 1.0, 0.6, 2.05, '-s', { col: T ? undefined : '#9a8a7a' }), f('kiddesk', W - 0.29, 12.1, 1.1, 0.55, 0.74, '-s', { big: true }), f('tray', W - 0.29, 12.1, 1.1, 0.55, 0.74, '-s'), f('tv', W - 0.05, 11.2, 0.6, 0.08, 0.36, '-s', { y: 1.6 }), pic(L + 0.02, 11.5, '+s', 0.6, 0.45, T ? 'mountain' : 'vines')]; };
  const setD = (R, n) => { name(R, n); const L = R.s0, W = R.s1, T = n === 34;                                                 // back, west corner
    R.fit = [...rads(R), cabin(R, W - 0.96, R.d0 + 0.585, '+d', 1), f('bed', L + 1.035, 12.25, 2.5, 2.05, 1.05, '+s', R.dv), f('rug', L + 2.5, 12.2, 1.6, 0.7, 0, '+s', { col: T ? '#7a5a3a' : '#5a3a4a', pat: T ? 0 : 3, c2: '#d8b878', c3: '#3a2a24' }),
      f('armoire', L + 0.32, 10.32, 1.05, 0.6, 2.1, '+s', { col: T ? '#7a8a9a' : undefined }), f('kiddesk', W - 0.29, 11.65, 1.0, 0.55, 0.74, '-s', { big: true }), f('tray', W - 0.29, 11.65, 1.0, 0.55, 0.74, '-s'), f('cane', W - 0.75, 13.1, 0.5, 0.5, 0.9, '-d'), pic(L + 0.02, 12.25, '+s', 0.7, 0.5, T ? 'abstract' : 'harbour'), f('tv', W - 0.95, R.d0 + 1.22, 0.01, 0.01, 0.01, '+d', { none: true })].filter(q => !q.none); };
  for (const FL of H.floors) for (const R of FL.rooms) {
    const west = R.s1 > 1 && R.s0 > -1;                                       // (s runs west: the front of the house looks south)
    if (FL.f === 1 && R.zone === 'F' && !west) {                              // ---- the breakfast room
      Object.assign(R, { kind: 'breakfast', serve: 'petitdej', title: 'the breakfast room', wallCol: '#ead9b0', wallMat: 'i_wall', curtain: '#a86a5a', net: true, floor: 'i_boards', floorTint: [1, 0.95, 0.88], tile: null, dado: 0.95, dadoMat: 'i_plain', lampKind: 'shade', seed: 5 });
      const a = R.s0 + 0.62, b = R.s1 - 0.72; R.lamps = [[(a + b) / 2, 2.2], [(a + b) / 2, 4.8]];
      R.fit = [...rads(R), ...[[a, 1.45, 0], [a, 3.3, 1], [b, 1.45, 2], [b, 3.3, 3]].map(([s, d, v]) => f('bfast', s, d, 0.72, 1.6, 0.75, '-d', { v })), f('buffet', R.s0 + 0.27, 5.25, 1.9, 0.52, 0.9, '+s'), f('lowbooks', R.s1 - 0.18, 4.75, 0.9, 0.32, 0.85, '-s'),
        pic(R.s0 + 0.02, 2.4, '+s', 0.9, 0.6, 'vines'), pic(R.s1 - 0.02, 2.4, '-s', 0.7, 0.5, 'still'), pic(R.s1 - 0.02, 4.75, '-s', 0.6, 0.45, 'canal', 1.6)];
    } else if (FL.f === 1 && R.zone === 'F') setB(R, 11);
    else if (FL.f === 1) {                                                    // ---- 12, the family room across the back: a double bed and two single ones
      name(R, 12); R.lamps = [[-2.2, 11.3], [1.9, 11.3]]; const L = R.s0, W = R.s1;
      R.fit = [...rads(R), cabin(R, W - 0.96, R.d0 + 0.585, '+d', 1), f('bed', 0.12, R.d0 + 1.035, 2.6, 2.05, 1.05, '+d', R.dv), f('rug', 0.12, 11.35, 1.9, 0.8, 0, '+d', { col: '#7a2a2a', pat: 0, c2: '#d8b878', c3: '#2e3a58' }),
        f('armoire', -2.2, R.d0 + 0.32, 1.1, 0.6, 2.1, '+d', {}), f('kidbed', L + 0.49, 11.95, 1.95, 0.95, 0.8, '+s', { col: '#7a8a6a', frame: '#c8b8a0' }), f('kidbed', L + 2.25, 12.35, 1.95, 0.95, 0.8, '+s', { col: '#a87a6a', frame: '#c8b8a0' }),
        f('armchair', 2.0, 12.6, 0.8, 0.8, 0.88, '+s', { col: '#7a3a2e' }), f('gueridon', 2.95, 12.5, 0.55, 0.55, 0.62, '-d', { top: '#8a5a4a' }), f('commode', W - 0.27, 11.65, 0.95, 0.5, 0.85, '-s', {}), f('luggrack', 1.0, 13.0, 0.62, 0.45, 0.48, '-d', { bag: true }), pic(-1.55, R.d0 + 0.02, '+d', 0.0, 0.0, 'canal')].filter(q => q.k !== 'frame' || q.w > 0);
    } else if (!R.attic) { const n = FL.f * 10; if (R.zone === 'F') west ? setB(R, n + 2) : setA(R, n + 1); else west ? setD(R, n + 4) : setC(R, n + 3); }
    else if (R.zone === 'F') {                                                // ---- 41, under the roof
      name(R, 41); R.dv.ns = false; const tan = H.roof.tan, room = s => (H.hw - Math.abs(s)) * tan - 0.2, cab = room(2.0) > 2.2;
      R.fit = [f('bed', 0, R.d0 + 1.035, 1.55, 2.05, 1.05, '+d', R.dv), f('sidetable', -1.05, R.d0 + 0.3, 0.42, 0.42, 0.55, '+d', { shade: '#e8d8b0' }), f('sidetable', 1.05, R.d0 + 0.3, 0.42, 0.42, 0.55, '+d', { shade: '#e8d8b0' }), f('rug', 0, 2.95, 1.8, 0.8, 0, '+d', { col: '#7a5a3a', pat: 1, c2: '#c8a060', c3: '#4a5a3a' }),
        ...(cab ? [cabin(R, -1.05, R.d1 - 0.585, '-d', 1)] : [f('washstand', -1.0, R.d1 - 0.27, 0.9, 0.5, 0.82, '-d', { col: '#d8d2c0', mirror: true })]), f('commode', R.s1 - 0.27, 3.4, 1.0, 0.5, 0.85, '-s', {}), f('lowbooks', R.s0 + 0.18, 3.2, 1.2, 0.32, 0.85, '+s'), f('cane', 2.2, 2.2, 0.5, 0.5, 0.9, '-s'), f('trunk', R.s1 - 0.27, 4.7, 0.95, 0.5, 0.5, '-s', { col: '#3a4a6a' })];
    } else { R.title = 'the linen loft'; R.num = 'P'; }                        // the back of the roof keeps what the house had stored there
    R.leaf = true;                                                            // its door is a real leaf (hotelgame.mjs)
  }
}
export const plateOf = R => R.kind === 'breakfast' ? 'B' : R.num;

// ---------------------------------------------------------------- the furniture only these houses have (interior.mjs kinds: (K, it, T, w2, z0, z1))
import { UPKINDS, legs, mirrorQ } from './upkinds.mjs';
import { UPEXTRA } from './upextra.mjs';
const P = 'i_plain', O = 'i_oak', ALL = 'tbzZxX';
export const RACK = { cols: 6, rows: 2, dx: 0.235, y0: 1.2, dy: 0.34 };      // the key rack's hooks: number i at column i % 6, the keys are drawn by hotelgame.mjs
const HK = {
  // ---- on the reception counter: the brass bell, the open guest book with a pen, a bowl of sweets, a card stand
  deskkit(K, it, T, w2, z0, z1) {
    const h = it.h, B = K.BRASS; K.cyl(T, P, 0.55, z0 + 0.2, 0.045, 0.045, h, h + 0.012, 10, K.mulc(B, 0.7), 't'); for (const [r0, r1, a, b] of [[0.04, 0.036, 0.018, 0.035], [0.036, 0.02, 0.035, 0.05], [0.02, 0.0, 0.05, 0.055]]) K.cyl(T, P, 0.55, z0 + 0.2, r0, r1, h + a, h + b, 10, K.mulc(B, 1.15), ''); K.cyl(T, P, 0.55, z0 + 0.2, 0.006, 0.006, h + 0.05, h + 0.066, 6, B, 't');
    const Q = K.loc(T, -0.25, z0 + 0.24, 0.12); K.box(Q, P, -0.23, 0.23, h, h + 0.018, -0.16, 0.16, K.C('#5a1f24'), 'tzZxX'); for (const s of [-1, 1]) { K.box(Q, P, s > 0 ? 0.004 : -0.215, s > 0 ? 0.215 : -0.004, h + 0.018, h + 0.032, -0.145, 0.145, K.C('#f1ead8'), 'tzZxX'); for (let i = 0; i < 8; i++) K.box(Q, P, s > 0 ? 0.025 : -0.195, (s > 0 ? 0.025 : -0.195) + 0.09 + K.rnd() * 0.08, h + 0.032, h + 0.0325, 0.11 - i * 0.03, 0.115 - i * 0.03, K.C('#4a4a6a'), 't'); } K.bar(Q, [0.06, h + 0.038, -0.1], [0.17, h + 0.038, -0.02], 0.005, K.C('#1a1a1e'));      // the guest book
    K.cyl(T, P, 0.9, z0 + 0.2, 0.05, 0.085, h, h + 0.05, 10, K.C('#d8d8d0'), ''); for (let i = 0; i < 7; i++) { const a = i * 0.9; K.box(K.loc(T, 0.9 + Math.cos(a) * 0.035 * (i ? 1 : 0), z0 + 0.2 + Math.sin(a) * 0.035, a), P, -0.018, 0.018, h + 0.03, h + 0.052, -0.01, 0.01, K.C(['#b03a2a', '#d8b04a', '#4a7a4a'][i % 3]), 'tzZxX'); }
    K.box(T, P, -0.78, -0.58, h, h + 0.02, z0 + 0.1, z0 + 0.2, K.OAK, 'tzZxX'); K.box(T, P, -0.77, -0.59, h + 0.02, h + 0.1, z0 + 0.145, z0 + 0.155, K.C('#f4efe2'), 'tzZxX'); K.box(T, P, -0.75, -0.61, h + 0.07, h + 0.085, z0 + 0.1445, z0 + 0.145, K.C('#6a2428'), 'z');
  },
  // ---- the key rack behind the desk: an oak board, a pigeonhole over every hook, brass numbers' plates
  keyrack(K, it, T, w2, z0, z1) {
    const { cols, rows, dx, y0, dy } = RACK, c = K.OAK, x0 = -dx * cols / 2, x1 = -x0, yb = y0 - 0.16, yt = y0 + rows * dy + 0.02; K.box(T, O, x0 - 0.06, x1 + 0.06, yb, yt, z1 - 0.02, z1, K.mulc(c, 0.8), 'tbzxX'); K.box(T, O, x0 - 0.09, x1 + 0.09, yt, yt + 0.05, z0 - 0.02, z1, c, ALL); K.box(T, O, x0 - 0.06, x1 + 0.06, yb - 0.03, yb, z0 + 0.03, z1, c, ALL);
    for (let r = 0; r < rows; r++) { const y = y0 + r * dy; for (const v of [0.07, 0.2]) K.box(T, O, x0, x1, y + v, y + v + 0.014, z0, z1 - 0.02, K.mulc(c, 0.95), ALL); for (let i = 0; i <= cols; i++) K.box(T, O, x0 + i * dx - 0.007, x0 + i * dx + 0.007, y + 0.07, y + 0.214, z0, z1 - 0.02, K.mulc(c, 0.9), ALL);
      for (let i = 0; i < cols; i++) { const x = x0 + (i + 0.5) * dx; if ((rows - 1 - r) * cols + cols - 1 - i > 10) continue; K.bar(T, [x, y + 0.04, z1 - 0.02], [x, y + 0.03, z1 - 0.065], 0.004, K.BRASS); K.box(T, P, x - 0.028, x + 0.028, y + 0.05, y + 0.07, z0 - 0.002, z0, K.BRASS, 'z'); if (K.rnd() < 0.45) K.box(K.loc(T, x, (z0 + z1) / 2, (K.rnd() - 0.5) * 0.2), P, -0.08, 0.08, y + 0.085, y + 0.09 + K.rnd() * 0.03, -0.035, 0.03, K.C(['#f2ecdc', '#dcd2bc', '#c8d2d8'][Math.floor(K.rnd() * 3)]), 'tzxX'); } }
    for (const x of [-1, 1]) K.box(T, O, x * (x1 + 0.03) - 0.03, x * (x1 + 0.03) + 0.03, yb, yt, z0, z1 - 0.02, c, 'zxX');
  },
  // ---- a brass luggage trolley with two cases and a bag
  luggage(K, it, T, w2, z0, z1) {
    const B = K.mulc(K.BRASS, 1.05); K.box(T, P, -w2, w2, 0.14, 0.18, z0, z1, K.C('#6a2428'), ALL); K.box(T, P, -w2 - 0.01, w2 + 0.01, 0.145, 0.165, z0 - 0.012, z1 + 0.012, B, 'zZxX'); for (const x of [-w2 + 0.08, w2 - 0.08]) for (const z of [z0 + 0.08, z1 - 0.08]) K.cyl({ ...K.loc(T, x, z, 0) }, P, 0, 0, 0.05, 0.05, 0.01, 0.13, 8, K.C('#26262a'), 'tb');
    for (const x of [-w2 + 0.03, w2 - 0.03]) for (const z of [z0 + 0.03, z1 - 0.03]) K.bar(T, [x, 0.18, z], [x, it.h - 0.12, z * 0.6], 0.013, B); for (const z of [z0 + 0.03, z1 - 0.03]) K.bar(T, [-w2 + 0.03, it.h - 0.12, z * 0.6], [w2 - 0.03, it.h - 0.12, z * 0.6], 0.013, B); for (const x of [-w2 + 0.03, w2 - 0.03]) K.bar(T, [x, it.h - 0.12, (z0 + 0.03) * 0.6], [x, it.h - 0.12, (z1 - 0.03) * 0.6], 0.013, B);
    const cs = (x, y, z, w, h, d, c) => { K.box(T, P, x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, K.C(c), ALL); for (const s of [-0.3, 0.3]) K.box(T, P, x + s * w - 0.015, x + s * w + 0.015, y - 0.0, y + h + 0.004, z - d / 2 - 0.004, z + d / 2 + 0.004, K.mulc(K.C(c), 0.6), 'tzZ'); K.box(T, P, x - 0.07, x + 0.07, y + h, y + h + 0.025, z - 0.012, z + 0.012, K.C('#2a201a'), ALL); }; cs(-0.12, 0.18, 0.05, 0.56, 0.42, 0.2, '#7a4a2a'); cs(-0.1, 0.18, -0.17, 0.48, 0.36, 0.17, '#3a4a5a'); cs(0.3, 0.18, 0.0, 0.2, 0.3, 0.4, '#5a5a3a');
    K.colT(T, -w2, w2, 0, it.h - 0.1, z0, z1, 'luggage trolley');
  },
  // ---- a lettered plate on a wall (the sign atlas cells 11 .. of hotelgame.mjs are drawn there; here the brass it stands on)
  plate(K, it, T, w2, z0, z1) { K.box(T, P, -w2 - 0.012, w2 + 0.012, it.y - 0.012, it.y + it.h + 0.012, z1 - 0.012, z1, K.BRASS, 'tbzxX'); K.box(T, P, -w2, w2, it.y, it.y + it.h, z1 - 0.014, z1 - 0.012, K.C('#1f2a24'), 'z'); },
  // ---- the bank: a brass grille on the counter with two arched windows
  grille(K, it, T, w2, z0, z1) {
    const h = it.h, B = K.BRASS, y1 = 1.98, z = 0.02, G = [-1.3, 1.3], g = 0.34; K.box(T, O, -w2, w2, y1, y1 + 0.24, z - 0.05, z + 0.05, K.OAK, ALL); K.box(T, O, -w2 - 0.02, w2 + 0.02, y1 + 0.24, y1 + 0.29, z - 0.08, z + 0.08, K.mulc(K.OAK, 1.1), ALL); for (const x of [-w2 + 0.04, 0, w2 - 0.04]) K.box(T, O, x - 0.04, x + 0.04, h, y1, z - 0.04, z + 0.04, K.OAK, 'zZxX');
    for (let x = -w2 + 0.16; x < w2 - 0.1; x += 0.085) { const q = G.find(c => Math.abs(x - c) < g), a = q === undefined ? h : h + 0.34 + Math.sqrt(Math.max(0, g * g - (x - q) ** 2)) * 0.45; if (Math.abs(x) < 0.06) continue; K.box(T, P, x - 0.007, x + 0.007, a, y1, z - 0.007, z + 0.007, B, 'zZxX'); }
    for (const y of [h + 0.06, 1.72]) for (const [a, b] of y < 1.5 ? [[-w2 + 0.08, G[0] - g], [G[0] + g, -0.04], [0.04, G[1] - g], [G[1] + g, w2 - 0.08]] : [[-w2 + 0.08, w2 - 0.08]]) K.box(T, P, a, b, y - 0.01, y + 0.01, z - 0.012, z + 0.012, K.mulc(B, 0.9), ALL);
    for (const c of G) { for (const s of [-1, 1]) K.bar(T, [c + s * g, h, z], [c + s * g, h + 0.34, z], 0.012, B); for (let i = 0; i < 8; i++) { const a = Math.PI * i / 8, b = Math.PI * (i + 1) / 8; K.bar(T, [c + Math.cos(a) * g, h + 0.34 + Math.sin(a) * g * 0.45, z], [c + Math.cos(b) * g, h + 0.34 + Math.sin(b) * g * 0.45, z], 0.012, B); } K.box(T, P, c - 0.2, c + 0.2, h, h + 0.012, z0 + 0.02, z0 + 0.24, K.mulc(B, 0.8), 'tzxX'); }
    K.colT(T, -w2, w2, h, y1 + 0.29, z - 0.05, z + 0.05, 'grille');
  },
  gate(K, it, T, w2, z0, z1) { const c = K.OAK; for (const x of [-w2 + 0.04, w2 - 0.04]) K.box(T, O, x - 0.035, x + 0.035, 0, it.h, z0, z1, c, ALL); K.box(T, O, -w2 + 0.09, w2 - 0.09, 0.12, it.h - 0.06, -0.018, 0.018, K.mulc(c, 0.9), ALL); K.box(T, O, -w2 + 0.17, w2 - 0.17, 0.22, it.h - 0.18, -0.026, 0.026, c, 'zZ'); K.box(T, P, w2 - 0.17, w2 - 0.13, 0.76, 0.82, -0.05, -0.018, K.BRASS, ALL); K.colT(T, -w2, w2, 0, it.h, z0, z1, 'gate'); },
  // ---- the strongroom: a steel frame in the wall, a thick door, three spoked wheel, dial, hinges, rivets
  safe(K, it, T, w2, z0, z1) {
    const S = K.C('#5c666a'), D = K.C('#76828a'), B = K.BRASS, h = it.h; K.box(T, P, -w2, w2, 0, h, z0 + 0.08, z1, S, 'tzxX'); K.box(T, P, -w2 + 0.1, w2 - 0.1, 0.1, h - 0.1, z0 + 0.02, z0 + 0.08, D, ALL); K.box(T, P, -w2 + 0.18, w2 - 0.18, 0.2, h - 0.2, z0, z0 + 0.02, K.mulc(D, 1.12), ALL); for (const y of [0.45, h - 0.45]) K.cyl(T, P, w2 - 0.1, z0 + 0.03, 0.045, 0.045, y - 0.12, y + 0.12, 8, K.mulc(S, 0.8), 'tb');
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const y = 0.14 + i * (h - 0.28) / 8; K.box(T, P, s * (w2 - 0.05) - 0.014, s * (w2 - 0.05) + 0.014, y - 0.014, y + 0.014, z0 + 0.066, z0 + 0.08, K.mulc(S, 1.2), ALL); }
    const ring = (x, y, r, z, t, n = 14) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283; K.bar(T, [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z], t, B); } }; ring(-0.05, 1.05, 0.17, z0 - 0.09, 0.014); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + 0.3; K.bar(T, [-0.05, 1.05, z0 - 0.09], [-0.05 + Math.cos(a) * 0.23, 1.05 + Math.sin(a) * 0.23, z0 - 0.09], 0.01, B); } K.bar(T, [-0.05, 1.05, z0], [-0.05, 1.05, z0 - 0.1], 0.03, K.mulc(B, 0.8)); ring(-0.05, 1.48, 0.05, z0 - 0.012, 0.012, 10); K.box(T, P, -0.075, -0.025, 1.455, 1.505, z0 - 0.02, z0, K.C('#1e2022'), 'z'); K.box(T, P, -0.24, 0.14, 1.66, 1.74, z0 - 0.006, z0, B, 'z');
    K.colT(T, -w2, w2, 0, h, z0, z1, 'safe');
  },
  cabinet(K, it, T, w2, z0, z1) { const c = K.C('#5a6458'), h = it.h, n = 3; for (let k = 0; k < n; k++) { const a = -w2 + it.w * k / n + 0.005, b = -w2 + it.w * (k + 1) / n - 0.005; K.box(T, P, a, b, 0.03, h, z0 + 0.015, z1, c, 'tzxX'); for (let j = 0; j < 4; j++) { const y = 0.05 + j * (h - 0.07) / 4, q = (h - 0.07) / 4 - 0.015; K.box(T, P, a + 0.015, b - 0.015, y, y + q, z0, z0 + 0.015, K.mulc(c, 1.12), 'tbzxX'); K.box(T, P, (a + b) / 2 - 0.05, (a + b) / 2 + 0.05, y + q * 0.72, y + q * 0.8, z0 - 0.02, z0, K.C('#b8bab4'), ALL); K.box(T, P, (a + b) / 2 - 0.045, (a + b) / 2 + 0.045, y + q * 0.35, y + q * 0.55, z0 - 0.003, z0, K.C('#efe8d6'), 'z'); } } for (let i = 0; i < 6; i++) { const x = -w2 + 0.15 + i * 0.085, q = 0.29 + K.rnd() * 0.03; K.box(T, P, x, x + 0.07, h, h + q, z0 + 0.08, z1 - 0.03, K.C(['#2a3a5a', '#5a2a2a', '#2e4a3a'][i % 3]), 'tzZxX'); K.box(T, P, x + 0.015, x + 0.055, h + 0.12, h + 0.2, z0 + 0.078, z0 + 0.08, K.C('#efe8d6'), 'z'); } K.colT(T, -w2, w2, 0, h, z0, z1, 'filing cabinet'); },
  // ---- the back of the cash machine, inside: a grey steel safe with its service door
  atmback(K, it, T, w2, z0, z1) { const c = K.C('#8a9094'); K.box(T, P, -w2, w2, 0, it.h, z0, z1, c, 'tzZxX'); K.box(T, P, -w2 + 0.05, w2 - 0.05, 0.08, 0.95, z0 - 0.02, z0, K.mulc(c, 0.85), ALL); K.box(T, P, -w2 + 0.05, w2 - 0.05, 1.0, it.h - 0.06, z0 - 0.012, z0, K.mulc(c, 1.1), ALL); K.cyl(T, P, 0.2, z0 - 0.02, 0.03, 0.03, 0.5, 0.56, 8, K.C('#26282a'), 'tb'); K.box(T, P, -0.28, -0.1, 0.52, 0.55, z0 - 0.05, z0 - 0.02, K.C('#c8ccce'), ALL); K.box(T, P, -0.25, 0.25, 1.35, 1.5, z0 - 0.014, z0 - 0.012, K.C('#2a5a4a'), 'z'); K.colT(T, -w2, w2, 0, it.h, z0, z1, 'cash machine'); },
  // ---- a prefabricated bathroom: white panels, tiled inside, a sliding door left half open; shower, basin with mirror and lamp, WC
  sdb(K, it, T, w2, z0, z1) {
    const h = it.h, W = K.C('#ece8de'), t = 0.045, m = it.flip ?? 1, X = x => x * m, bx = (mat, a, b, ...r) => K.box(T, mat, Math.min(X(a), X(b)), Math.max(X(a), X(b)), ...r), f0 = -0.27, f1 = 0.37, En = K.C('#f4f2ec'), Cr = K.C('#c2c8ca'), TI = K.C(it.basin ?? '#eef0ea');
    bx(P, -w2, f0, 0, h, z0, z0 + t, W, 'zxXt'); bx(P, f1, w2, 0, h, z0, z0 + t, W, 'zxXt'); bx(P, f0, f1, 2.02, h, z0, z0 + t, W, 'zbt'); for (const s of [-1, 1]) K.box(T, P, s < 0 ? -w2 : w2 - t, s < 0 ? -w2 + t : w2, 0, h, z0 + t, z1, W, s < 0 ? 'xt' : 'Xt');     // the shell
    K.box(T, P, -w2, w2, h - 0.03, h, z0, z1, K.mulc(W, 0.95), 'tb'); for (const x of [-w2 + 0.02, w2 - 0.02]) K.box(T, P, x - 0.02, x + 0.02, 0, h, z0 - 0.006, z0, K.mulc(W, 0.8), 'zxX'); bx(P, f0 - 0.05, f0, 0, 2.07, z0 - 0.012, z0, K.mulc(W, 0.78), ALL); bx(P, f0 - 0.05, w2 - 0.03, 2.02, 2.07, z0 - 0.05, z0, K.mulc(W, 0.78), ALL);
    bx(P, f1 - 0.12, Math.min(w2 - 0.03, f1 + 0.52), 0.01, 2.02, z0 - 0.036, z0 - 0.008, K.mulc(W, 1.02), ALL); bx(P, f1 - 0.09, f1 - 0.06, 0.95, 1.15, z0 - 0.044, z0 - 0.036, Cr, 'zxXtb');                                                                    // the sliding leaf on its rail
    const zi = z0 + t, xi = w2 - t; K.lit(() => { const L = [0.95, 0.93, 0.88], q = c => [c[0] * L[0], c[1] * L[1], c[2] * L[2]]; const ti = q(K.mulc(TI, 0.86));                                                                          // its own lamp is always on when the door stands open: evenly lit
      K.box(T, 'i_tile', -xi, xi, 0.012, h - 0.03, z1 - 0.012, z1, ti, 'z'); K.box(T, 'i_tile', -xi, -xi + 0.004, 0.012, h - 0.03, zi, z1, K.mulc(ti, 0.92), 'X'); K.box(T, 'i_tile', xi - 0.004, xi, 0.012, h - 0.03, zi, z1, K.mulc(ti, 0.92), 'x'); bx('i_tile', -w2 + t, f0, 0.012, h - 0.03, zi - 0.001, zi, K.mulc(ti, 0.8), 'Z'); bx('i_tile', f1, w2 - t, 0.012, h - 0.03, zi - 0.001, zi, K.mulc(ti, 0.8), 'Z'); bx('i_tile', f0, f1, 2.02, h - 0.03, zi - 0.001, zi, K.mulc(ti, 0.8), 'Z');
      K.box(T, 'i_terra', -xi, xi, 0, 0.012, z0, z1, q(K.C('#b8bcb4')), 't'); K.box(T, P, -xi, xi, h - 0.032, h - 0.03, zi, z1, [0.86, 0.85, 0.8], 'b'); K.box(T, P, -0.14, 0.14, h - 0.045, h - 0.032, -0.08, 0.2, [1.5, 1.42, 1.25], 'bzZxX');
      // shower on one end: tray, chrome bar, hand shower, a glass screen's rail and the drawn-back curtain
      bx(P, -xi, -xi + 0.72, 0.012, 0.09, zi, z1 - 0.012, q(En), 'tzZxX'); bx(P, -xi + 0.05, -xi + 0.67, 0.0905, 0.091, zi + 0.05, z1 - 0.07, q(K.mulc(En, 0.88)), 't'); K.bar(T, [X(-xi + 0.05), 1.0, 0.1], [X(-xi + 0.05), 2.0, 0.1], 0.011, Cr); K.bar(T, [X(-xi + 0.05), 1.96, 0.1], [X(-xi + 0.24), 1.99, 0.1], 0.01, Cr); K.cyl(T, P, X(-xi + 0.25), 0.1, 0.055, 0.03, 1.95, 1.99, 10, Cr, 'b'); K.bar(T, [X(-xi + 0.06), 1.05, 0.02], [X(-xi + 0.06), 1.05, 0.18], 0.02, Cr); K.bar(T, [X(-xi + 0.72), 2.0, zi], [X(-xi + 0.72), 2.0, z1], 0.012, Cr); for (let i = 0; i < 6; i++) bx(P, -xi + 0.7 + (i % 2) * 0.02, -xi + 0.73 + (i % 2) * 0.02, 0.14, 1.99, z1 - 0.06 - i * 0.035, z1 - 0.028 - i * 0.035, q(K.C(i % 2 ? '#dfe6e6' : '#cdd8da')), 'zZxXb');
      // basin on the back wall, mirror, shelf with glasses, towels
      const cx = 0.1; bx(P, cx - 0.24, cx + 0.24, 0.72, 0.86, z1 - 0.38, z1 - 0.012, q(En), 'bzxXZ'); for (const [a, b, c, d] of [[-0.24, 0.24, -0.38, -0.34], [-0.24, 0.24, -0.1, -0.012], [-0.24, -0.2, -0.34, -0.1], [0.2, 0.24, -0.34, -0.1]]) bx(P, cx + a, cx + b, 0.86, 0.862, z1 + c, z1 + d, q(En), 't'); bx(P, cx - 0.2, cx + 0.2, 0.8, 0.802, z1 - 0.34, z1 - 0.1, q(K.mulc(En, 0.85)), 't'); K.cyl(T, P, X(cx), z1 - 0.13, 0.05, 0.04, 0, 0.72, 8, q(K.mulc(En, 0.92)), ''); K.bar(T, [X(cx), 0.86, z1 - 0.07], [X(cx), 0.98, z1 - 0.07], 0.012, Cr); K.bar(T, [X(cx), 0.97, z1 - 0.07], [X(cx), 0.95, z1 - 0.18], 0.01, Cr);
      const [a, b] = [X(cx - 0.24), X(cx + 0.24)].sort((p, q) => p - q); mirrorQ(K, T, a, b, 1.15, 1.8, z1 - 0.016); bx(P, cx - 0.22, cx + 0.22, 1.84, 1.89, z1 - 0.06, z1 - 0.012, [1.5, 1.45, 1.3], 'bzxX'); bx(P, cx - 0.24, cx + 0.24, 1.08, 1.09, z1 - 0.1, z1 - 0.012, Cr, ALL); K.cyl(T, P, X(cx - 0.14), z1 - 0.06, 0.028, 0.032, 1.09, 1.18, 8, q(K.C('#cfdcdf')), 't');
      // WC at the other end, facing the basin's side
      const V = K.loc(T, X(xi - 0.36), 0.14, 0); K.box(V, P, X(0.18) - 0.09, X(0.18) + 0.09, 0.4, 0.8, -0.19, 0.19, q(En), ALL); K.cyl(V, P, X(0), 0, 0.12, 0.13, 0.012, 0.2, 10, q(En), ''); K.cyl(V, P, X(-0.03), 0, 0.13, 0.19, 0.2, 0.4, 12, q(En), ''); K.cyl(V, P, X(-0.04), 0, 0.195, 0.19, 0.4, 0.435, 12, q(K.mulc(En, 1.03)), 't'); K.box(V, P, X(0.18) - 0.02, X(0.18) + 0.02, 0.8, 0.812, -0.03, 0.03, Cr, 'tzZxX');
      const tw = z0 + t; for (const [i, c] of ['#f2efe6', '#7a2a2e'].entries()) bx(P, f1 + 0.1 + i * 0.2, f1 + 0.27 + i * 0.2, 1.0, 1.42, tw + 0.02, tw + 0.05, q(K.C(c)), ALL); K.bar(T, [X(f1 + 0.06), 1.43, tw + 0.04], [X(f1 + 0.5), 1.43, tw + 0.04], 0.008, Cr); });
    const c2 = (a, b, y, c, d) => K.colT(T, Math.min(X(a), X(b)), Math.max(X(a), X(b)), 0, y, c, d, 'shower cabin'); c2(-w2, f0, h, z0, z0 + t); c2(f1, w2, h, z0 - 0.03, z0 + t); K.colT(T, -w2, -w2 + t, 0, h, z0, z1, 'shower cabin'); K.colT(T, w2 - t, w2, 0, h, z0, z1, 'shower cabin'); c2(0.1 - 0.24, 0.1 + 0.24, 0.86, z1 - 0.38, z1); c2(xi - 0.55, xi, 0.8, 0.14 - 0.19, 0.14 + 0.19);
  },
  // ---- a folding luggage rack of webbing, a case on it in some rooms
  luggrack(K, it, T, w2, z0, z1) { const c = K.mulc(K.OAK, 0.85), h = it.h; for (const z of [z0 + 0.03, z1 - 0.03]) { K.bar(T, [-w2, 0.0, z], [w2 - 0.06, h - 0.03, z], 0.012, c); K.bar(T, [w2, 0.0, z], [-w2 + 0.06, h - 0.03, z], 0.012, c); } for (const x of [-w2 + 0.04, w2 - 0.04]) K.bar(T, [x, h - 0.03, z0], [x, h - 0.03, z1], 0.014, c); for (let i = 0; i < 4; i++) { const z = z0 + 0.06 + i * (it.dp - 0.14) / 3; K.box(T, P, -w2 + 0.04, w2 - 0.04, h - 0.025, h - 0.02, z - 0.02, z + 0.02, K.C('#6a2428'), 'tb'); }
    if (it.bag) { const y = h - 0.02, q = K.C('#6a4a30'); K.box(T, P, -0.27, 0.27, y, y + 0.17, z0 + 0.04, z1 - 0.03, q, ALL); for (const x of [-0.16, 0.16]) K.box(T, P, x - 0.016, x + 0.016, y, y + 0.174, z0 + 0.036, z1 - 0.028, K.mulc(q, 0.6), 'tzZ'); K.box(T, P, -0.06, 0.06, y + 0.07, y + 0.1, z0 + 0.015, z0 + 0.04, K.mulc(q, 0.5), ALL); } K.colT(T, -w2, w2, 0, h + (it.bag ? 0.15 : 0), z0, z1, 'luggage rack'); },
  tv(K, it, T, w2, z0, z1) { const y = it.y, h = it.h; K.box(T, P, -0.09, 0.09, y + h * 0.3, y + h * 0.7, z0 + 0.03, z1, K.C('#1c1d1f'), 'tbxX'); K.box(T, P, -w2, w2, y, y + h, z0, z0 + 0.03, K.C('#17181a'), ALL); K.box(T, P, -w2 + 0.015, w2 - 0.015, y + 0.025, y + h - 0.015, z0 - 0.001, z0, K.C('#2a3034'), 'z'); K.box(T, P, w2 - 0.05, w2 - 0.04, y + 0.008, y + 0.014, z0 - 0.002, z0, [0.9, 0.12, 0.08], 'z'); },
  // ---- on the desk: a kettle on its tray, two cups, sachets, the folder with the house's notes
  tray(K, it, T, w2, z0, z1) { const h = it.h, x = -w2 + 0.22, z = z1 - 0.17; K.box(T, P, x - 0.17, x + 0.17, h, h + 0.012, z - 0.12, z + 0.12, K.C('#4a3626'), 'tzZxX'); K.cyl(T, P, x - 0.07, z, 0.065, 0.05, h + 0.012, h + 0.17, 10, K.C('#d8dadb'), 't'); K.box(T, P, x - 0.01, x + 0.005, h + 0.05, h + 0.16, z - 0.012, z + 0.012, K.C('#26282a'), ALL); for (const e of [-0.05, 0.05]) { K.cyl(T, P, x + 0.09, z + e, 0.025, 0.036, h + 0.016, h + 0.08, 8, K.C('#f4f0e6'), ''); K.cyl(T, P, x + 0.09, z + e, 0.03, 0.03, h + 0.02, h + 0.024, 8, K.C('#e8e2d4'), 't'); } K.box(K.loc(T, 0.22, z0 + 0.2, 0.1), P, -0.11, 0.11, h, h + 0.012, -0.15, 0.15, K.C('#6a2428'), 'tzZxX'); K.box(K.loc(T, 0.22, z0 + 0.2, 0.1), P, -0.06, 0.06, h + 0.012, h + 0.0125, -0.03, 0.05, K.C('#d8b878'), 't'); },
  // ---- a breakfast table for two: cloth, bowls, cups, a basket of croissants, jam, a small vase; it.v: how each is laid
  bfast(K, it, T, w2, z0, z1) {
    const h = it.h, v = it.v ?? 0, t = 0.36; K.cyl(T, P, 0, 0, 0.2, 0.05, 0, 0.05, 10, K.C('#2a2826'), ''); K.cyl(T, P, 0, 0, 0.035, 0.035, 0.05, h - 0.03, 8, K.C('#2a2826'), ''); const C1 = K.C(['#f2ecdf', '#eee4d6'][v % 2]), C2 = K.C(['#a83a32', '#3a5a7a'][v % 2]); K.box(T, P, -t, t, h - 0.02, h, -t, t, C1, 'tb'); for (let i = 0; i < 6; i++) { const a = -t + 0.03 + i * 0.135; K.box(T, P, a, a + 0.035, h, h + 0.0006, -t, t, C2, 't'); K.box(T, P, -t, t, h + 0.0006, h + 0.0012, a, a + 0.035, C2, 't'); } K.box(T, P, -t - 0.004, t + 0.004, h - 0.2, h, -t - 0.004, t + 0.004, K.mulc(C1, 0.93), 'zZxX');
    for (const s of [-1, 1]) { K.chair(K.loc(T, 0, s * 0.6, s > 0 ? Math.PI : 0)); const z = s * 0.2; K.cyl(T, P, 0, z, 0.1, 0.105, h, h + 0.008, 12, K.C('#f6f3ea'), 't'); K.cyl(T, P, s * 0.17, z, 0.062, 0.046, h, h + 0.06, 10, K.C(v % 2 ? '#e8d8b8' : '#f6f3ea'), ''); K.cyl(T, P, s * 0.17, z, 0.046, 0.046, h + 0.058, h + 0.06, 10, K.C('#e6dfd0'), 't'); K.cyl(T, P, s * 0.17, z, 0.024, 0.026, h + 0.06, h + 0.066, 8, K.C('#d8d0c0'), 't'); K.box(T, P, s * -0.14 - 0.008, s * -0.14 + 0.008, h + 0.001, h + 0.004, z - 0.09, z + 0.09, K.C('#c8ccce'), 't'); }
    if (v !== 1) { K.cyl(T, P, 0.16, 0, 0.07, 0.1, h, h + 0.05, 10, K.C('#a87a48'), 'b'); for (let i = 0; i < 3; i++) { const Q = K.loc(T, 0.13 + i * 0.035, (i - 1) * 0.03, i * 0.8); K.box(Q, P, -0.055, 0.055, h + 0.03, h + 0.075, -0.022, 0.022, K.C('#b8742e'), 'tzZxX'); } } K.cyl(T, P, -0.13, 0.03, 0.028, 0.028, h, h + 0.055, 8, K.C(['#8a1f2a', '#c87a1a', '#4a2038'][v % 3]), ''); K.cyl(T, P, -0.13, 0.03, 0.03, 0.03, h + 0.055, h + 0.068, 8, K.C('#e8e2d2'), 't'); K.cyl(T, P, -0.02, 0, 0.02, 0.026, h, h + 0.1, 8, K.C('#dfe8ea'), ''); K.bar(T, [-0.02, h + 0.04, 0], [-0.02 + 0.02 * (v - 1), h + 0.2, 0.01], 0.003, K.C('#4a6a3a')); K.cyl(T, P, -0.02 + 0.02 * (v - 1), 0.01, 0.025, 0.012, h + 0.19, h + 0.215, 7, K.C(['#c8506a', '#e8c04a', '#d8d8e8', '#a84a8a'][v]), 't');
    K.colT(T, -t, t, 0, h, -t, t, 'breakfast table');
  },
  // ---- the breakfast sideboard: urns, juice, cereal jars, bread under a cloth, ham and cheese under a dome, a kougelhopf
  buffet(K, it, T, w2, z0, z1) {
    const h = it.h, c = K.OAK, E = K.C('#f4f0e6'); K.box(T, O, -w2, w2, 0.08, h - 0.03, z0 + 0.02, z1, c, 'zxX'); K.box(T, P, -w2 + 0.03, w2 - 0.03, 0, 0.08, z0 + 0.06, z1, K.mulc(c, 0.4), 'z'); K.box(T, O, -w2 - 0.02, w2 + 0.02, h - 0.03, h, z0 - 0.02, z1, K.mulc(c, 1.1), ALL); for (let i = 0; i < 4; i++) { const a = -w2 + it.w * i / 4 + 0.025, b = -w2 + it.w * (i + 1) / 4 - 0.025; K.box(T, O, a, b, 0.13, h - 0.24, z0 + 0.005, z0 + 0.02, K.mulc(c, 1.1), 'tbzxX'); K.box(T, O, a, b, h - 0.21, h - 0.06, z0 + 0.005, z0 + 0.02, K.mulc(c, 1.12), 'tbzxX'); K.box(T, P, (a + b) / 2 - 0.02, (a + b) / 2 + 0.02, h - 0.145, h - 0.125, z0 - 0.012, z0 + 0.005, K.BRASS, ALL); }
    K.box(T, P, -w2 + 0.04, w2 - 0.04, h, h + 0.003, z0 + 0.02, z1 - 0.04, E, 't'); for (const [i, x] of [-w2 + 0.17, -w2 + 0.45].entries()) { K.cyl(T, P, x, 0.02, 0.1, 0.1, h + 0.06, h + 0.36, 12, K.C('#c4c8ca'), ''); K.cyl(T, P, x, 0.02, 0.1, 0.03, h + 0.36, h + 0.41, 12, K.C('#d4d8da'), 't'); K.cyl(T, P, x, 0.02, 0.08, 0.06, h, h + 0.06, 10, K.C('#2a2a2c'), ''); K.bar(T, [x, h + 0.1, -0.08], [x, h + 0.1, -0.14], 0.012, K.C('#1e1e20')); K.box(T, P, x - 0.04, x + 0.04, h + 0.2, h + 0.25, -0.09, -0.082, K.C(i ? '#5a7a4a' : '#5a3020'), 'z'); }
    for (const [x, q] of [[-0.3, '#e08a1a'], [-0.14, '#c8402a']]) { K.cyl(T, P, x, 0.06, 0.05, 0.06, h, h + 0.2, 10, K.C(q), 't'); K.cyl(T, P, x, 0.06, 0.06, 0.064, h + 0.2, h + 0.24, 10, K.C('#dfe8ea'), ''); } for (const [i, q] of ['#c89a4a', '#6a3a1c', '#d8c08a'].entries()) { const x = 0.04 + i * 0.14; K.cyl(T, P, x, 0.1, 0.055, 0.055, h, h + 0.16, 8, K.C(q), ''); K.cyl(T, P, x, 0.1, 0.058, 0.058, h + 0.16, h + 0.2, 8, K.OAK, 't'); }
    K.cyl(T, P, 0.52, 0.0, 0.13, 0.16, h, h + 0.08, 12, K.C('#a87a48'), 'b'); for (let i = 0; i < 6; i++) { const a = i * 1.05, Q = K.loc(T, 0.52 + Math.cos(a) * 0.07, Math.sin(a) * 0.07, a + 1); K.box(Q, P, -0.06, 0.06, h + 0.05, h + 0.1 + (i % 2) * 0.015, -0.025, 0.025, K.C(i % 3 ? '#b8742e' : '#8a5226'), 'tzZxX'); } K.cyl(T, P, 0.8, 0.02, 0.11, 0.11, h, h + 0.012, 12, E, 't'); K.cyl(T, P, 0.8, 0.02, 0.09, 0.08, h + 0.012, h + 0.05, 10, K.C('#9a5a24'), ''); K.cyl(T, P, 0.8, 0.02, 0.08, 0.035, h + 0.05, h + 0.1, 10, K.C('#7a4218'), 't'); for (let i = 0; i < 7; i++) K.box(T, P, 0.8 + Math.cos(i * 0.9) * 0.05 - 0.008, 0.8 + Math.cos(i * 0.9) * 0.05 + 0.008, h + 0.08, h + 0.092, 0.02 + Math.sin(i * 0.9) * 0.05 - 0.005, 0.02 + Math.sin(i * 0.9) * 0.05 + 0.005, K.C('#f0e2c0'), 't');
    for (let i = 0; i < 6; i++) K.cyl(T, P, 0.2, -0.12, 0.1, 0.105, h + i * 0.012, h + i * 0.012 + 0.01, 12, E, 't'); K.colT(T, -w2, w2, 0, h, z0, z1, 'buffet');
  },
};
export const HKINDS = { ...UPKINDS, ...UPEXTRA, ...HK };
