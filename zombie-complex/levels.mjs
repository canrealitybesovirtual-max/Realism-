// Zombie complex level data at 1:1, traced from the DND 1999 guide floor plans (Phase 0; tools/trace_plans.py).
// Units: metres. Plan origin = inner face of the NW outer wall. Plan +x = east, plan +y = south (the plans' top = north).
// In three.js: world.x = x, world.z = y (north = -Z), world.y = up.
// Structure: 7 x 7 column bays of 6.5 m (inner faces of the outer walls on grid lines 0 and 7: 45.5 m inside,
// ~154 ft outside with 0.7 m walls), 36 interior columns on the grid. Rooms the plans leave vague are laid out
// at real size from the room list. Single source of truth: edit here, then run  node validate.mjs
const BAY = 6.5, W = 7 * BAY, H = 7 * BAY;
// R(name, x, y, w, h, type, doors, group). Rooms sharing a group are one open space (no wall between them).
const R = (n, x, y, w, h, t, d, g) => ({ n, x, y, w, h, t, d, g });
const COLS = []; for (let i = 1; i < 7; i++) for (let j = 1; j < 7; j++) COLS.push([i * BAY, j * BAY]);
// Three stairs serve every level (as at the Diefenbunker) plus the elevator. Same plan position on every level.
// Stair door: the landing end of the switchback is the end the door is nearest.
const CORE = {
  stairs: [R('STAIR 1', 8.3, 13.6, 2.2, 4.4, 'stair', 'w:0.65'), R('STAIR 2', 32.3, 10.2, 4.7, 3.4, 'stair', 'n:0.65'),
           R('STAIR 3', 29.3, 41.5, 2.3, 4.0, 'stair', 'n:0.65')],
  lift: R('ELEVATOR', 31.6, 41.5, 2.6, 4.0, 'lift', 'n'),
};
function doorsOf(r) {
  if (!r.d) return [];
  return r.d.split(',').map(tok => {
    const m = tok.match(/^([nsewNSEW])(?::([\d.]+))?(!)?$/); const s = m[1].toLowerCase();
    const len = (s === 'n' || s === 's') ? r.w : r.h, off = m[2] !== undefined ? +m[2] : len / 2;
    const P = { n: [r.x + off, r.y, 0], s: [r.x + off, r.y + r.h, 180], w: [r.x, r.y + off, -90], e: [r.x + r.w, r.y + off, 90] }[s];
    return { x: P[0], y: P[1], rot: P[2], s, dbl: m[1] !== s, d: m[1] !== s ? 1.8 : 0.9, lock: !!m[3] };
  });
}
// Rows of rooms between partition x positions (all doors on one side).
function row(y0, h, xs, names, t, d) { return names.map((n, i) => n && R(n, xs[i], y0, xs[i + 1] - xs[i], h, t, d)).filter(Boolean); }
function col(x0, w, ys, names, t, d) { return names.map((n, i) => n && R(n, x0, ys[i], w, ys[i + 1] - ys[i], t, d)).filter(Boolean); }

const FLOORS = [
// ------------------------------------------------------------------ 400
{ key: 'l400', title: '400 Level · Entrance, decon, medical', stairTxt: 'DN to 300', tunnel: true,
  note: 'Top level. Front entrance and vestibule from the blast tunnel (south wall), undress and decontamination, medical centre, communications centre, telephone maintenance, toll and switchboard, the Governor General suite and the RCMP vault. Exit hatches at the NW and NE corners.',
  corr: [
    [6.5, 6.42, 30.5, 2.23, 'RING CORRIDOR'], [6.5, 6.42, 1.75, 32.56], [37.0, 0, 2.0, 38.98, 'EAST CORRIDOR'], [8.25, 36.88, 28.75, 2.1, 'RING CORRIDOR'],
    [32.3, 8.65, 4.7, 1.55], [8.25, 21.07, 17.73, 1.18], [25.65, 38.98, 8.55, 2.52, 'ENTRANCE LOBBY'], [25.65, 41.5, 3.65, 4.0]],
  rooms: [
    R('Communications centre', 0, 0, 6.5, 9.93, 'cmd', 'e:8'),
    ...col(0, 6.5, [9.93, 12.8, 16.07, 19.3, 22.6, 25.85, 29.07, 32.33, 38.98],
      ['MCC 406A', '405B', '405A', '404B', '404A', 'Pharmacy 403B', 'Isolation 403A', 'Medical ward 402B'], 'off', 'e'),
    R('Escape hatch 417A', 6.5, 0, 3.0, 6.42, 'hatch', 's'),
    ...row(0, 6.42, [9.5, 12.93, 16.2, 19.43, 22.7, 26.0, 29.25, 32.55, 37.0], ['417B', '427A', '427B', '437A', '437B', '447A', '447B', '457A'], 'off', 's'),
    R('477A', 39.0, 0, 6.5, 3.5, 'off', 'w'), R('Escape hatch 477B', 39.0, 3.5, 6.5, 3.2, 'hatch', 'w'),
    ...col(39.0, 6.5, [6.7, 13.22, 16.48, 19.82, 23.02, 26.25, 29.52, 32.75],
      ['Emergency radios 466A', '465B', '465A', '464B', '464A', '463B', 'Orderly room 461B'], 'off', 'w'),
    R('Governor General suite 462A', 39.0, 32.75, 6.5, 6.52, 'off', 'w'), R('RCMP vault', 39.0, 39.27, 6.5, 6.23, 'arm', 'w!'),
    R('Telephone maintenance 416A', 8.25, 8.65, 11.2, 4.95, 'plant', 'n'), R('Building systems computer 436A', 19.45, 8.65, 6.53, 4.3, 'cmd', 'n'),
    R('CE admin 446A', 25.98, 8.65, 6.32, 4.3, 'off', 'n'),
    R('Riser 415C', 10.5, 13.6, 2.53, 4.4, 'plant', 'n!'), R('SOR 415B', 13.03, 13.6, 6.42, 7.47, 'cmd', 'n'),
    R('415A', 8.25, 18.0, 4.78, 3.07, 'off', 'w'),
    R('CE drafting', 19.45, 12.95, 6.53, 3.48, 'off', 'n'), R('Secure telecom 424B', 19.45, 16.43, 6.53, 4.64, 'cmd', 'n!'),
    R('Toll', 25.98, 12.95, 6.32, 13.07, 'cmd', 'n'), R('Switchboard', 32.3, 13.6, 4.7, 12.42, 'cmd', 'e'),
    R('Machine room A/C 5', 8.25, 22.25, 4.78, 10.27, 'plant', 'w'), R('434', 13.03, 22.25, 6.42, 3.77, 'off', 'n'), R('433A', 19.45, 22.25, 6.53, 3.77, 'off', 'n'),
    R('OLC', 13.03, 26.02, 6.42, 6.5, 'cmd', 'n'), R('FCC', 19.45, 26.02, 12.85, 6.5, 'cmd', 'n:3'), R('Toll 433C', 32.3, 26.02, 4.7, 6.5, 'cmd', 'e'),
    R('Washroom 412A', 8.25, 32.52, 6.5, 4.36, 'wc', 'w'), R('Coats 422B', 14.75, 32.52, 4.7, 4.36, 'store', 's'), R('432A', 19.45, 32.52, 6.53, 4.36, 'off', 's'),
    R('Conference room', 25.98, 32.52, 9.72, 4.36, 'off', 's'), R('442A', 35.7, 32.52, 1.3, 4.36, 'store', 'e'),
    R('Medical centre 402A', 0, 38.98, 10.1, 6.52, 'med', 'n:7.3'), R('411B', 10.1, 38.98, 2.93, 6.52, 'off', 'n'),
    R('Decontamination showers 413B', 13.03, 38.98, 3.97, 6.52, 'wc', 'n,e:3.5'), R('Undress 431B', 17.0, 38.98, 4.62, 6.52, 'entry', 'e:3.5'),
    R('Vestibule', 21.62, 38.98, 4.03, 6.52, 'entry', 'e:4'), R('MPOR', 34.2, 38.98, 4.8, 6.52, 'cmd', 'w:1.25')],
  water: [], voids: [], blast: [[27.47, 45.5, 'h', 2.0]],
  marks: [[5, 41, 'Meds'], [22.7, 18.7, 'EXIT KEY'], [42, 42, 'Code 4/4'], [27, 40, 'Exit keypad']] },
// ------------------------------------------------------------------ 300
{ key: 'l300', title: '300 Level · Government operations', stairTxt: 'UP 400 / DN 200',
  note: 'OSAX area (Faraday cage), the War Cabinet room and the military information centre, the PM suite, the CBC studio and ministerial offices round the corridors.',
  corr: [
    [6.5, 9.62, 1.8, 35.88, 'WEST CORRIDOR'], [22.95, 6.47, 22.55, 1.85, 'NORTH CORRIDOR'], [39.05, 8.32, 2.85, 37.18, 'EAST CORRIDOR'],
    [32.3, 8.32, 4.7, 1.88], [8.3, 13.0, 2.2, 0.6], [10.5, 17.6, 28.55, 1.88, 'CENTRE CORRIDOR'], [8.3, 18.0, 2.2, 1.48],
    [8.3, 37.12, 30.75, 1.9, 'SOUTH CORRIDOR'], [29.3, 39.02, 4.9, 2.48]],
  rooms: [
    R('OSAX lobby 307B', 0, 0, 8.3, 9.62, 'cmd', 's:7.4'),
    ...col(0, 6.5, [9.62, 12.97, 16.18, 19.43, 22.65, 25.93, 29.23, 32.52, 35.75, 38.98, 42.23, H],
      ['306A', '305B', '305A', '304B', '304A', '303B', '303A', '302B', '302A', '301B', '301A'], 'off', 'e'),
    R('OSAX 327A', 8.3, 0, 14.65, 13.0, 'cmd', 'w:11!'),
    ...row(0, 6.47, [22.95, 26.25, 29.45, 32.6], ['337B', '347B', '347A'], 'off', 's'),
    R('357B', 32.6, 0, 6.45, 3.27, 'off', 's'), R('357A', 32.6, 3.27, 6.45, 3.2, 'off', 's'),
    R('367B', 39.05, 0, 6.45, 3.27, 'off', 's'), R('367A', 39.05, 3.27, 6.45, 3.2, 'off', 's'),
    R('Shower 326B', 22.95, 8.32, 4.0, 4.68, 'wc', 'n'), R('Washroom', 26.95, 8.32, 5.35, 4.68, 'wc', 'n'), R('Janitor 366', 37.0, 8.32, 2.05, 4.73, 'store', 'e'),
    ...row(13.0, 4.6, [10.5, 13.0, 16.35, 19.65, 22.9, 26.15, 29.38, 32.3], ['315A', 'Cabinet secretariat 325A', '325B', '335A', '335B', '345B', '345A'], 'off', 's'),
    R('355B', 32.3, 13.6, 4.7, 4.0, 'off', 's'), R('355A', 37.0, 13.05, 2.05, 4.55, 'off', 'e'),
    ...row(19.48, 6.47, [8.3, 10.5, 12.9, 15.15, 17.5, 19.7, 21.93, 24.02, 26.12, 28.43, 30.65],
      ['314-1', '314-2', '324-1', '324-2', '324-3', '334-1', '334-2', '334-3', '344-3', '344-2'], 'off', 'n'),
    R('CBC studio 344A', 30.65, 19.48, 3.27, 6.47, 'cmd', 'n'), R('CBC control', 33.92, 19.48, 5.13, 6.47, 'cmd', 'n'),
    R('War Cabinet room 313A', 8.3, 25.95, 17.55, 11.17, 'cmd', 'S'), R('Military information centre 343A', 25.85, 25.95, 6.5, 11.17, 'cmd', 's'),
    R('PM suite 363A', 32.35, 25.95, 6.7, 11.17, 'off', 'e'),
    R('311', 8.3, 39.02, 4.55, 6.48, 'off', 'n'), R('321', 12.85, 39.02, 6.38, 6.48, 'off', 'n'), R('Situation centre 331A', 19.23, 39.02, 6.25, 6.48, 'cmd', 'n'),
    R('341A', 25.48, 39.02, 3.82, 6.48, 'off', 'n'),
    R('351A', 34.2, 39.02, 4.85, 2.48, 'off', 'w'), R('351-1', 34.2, 41.5, 1.6, 4.0, 'off', 'n'), R('351-2', 35.8, 41.5, 1.6, 4.0, 'off', 'n'), R('351B', 37.4, 41.5, 1.65, 4.0, 'off', 'n'),
    R('366A', 41.9, 8.32, 3.6, 4.86, 'off', 'w'),
    ...col(41.9, 3.6, [13.18, 15.12, 17.32, 19.55, 21.68, 23.88, 26.02, 28.07, 30.23, 32.48, 34.65, 36.83, 39.02, 41.23, 43.38, H],
      ['Minister 1', 'Minister 2', 'Minister 3', 'Minister 4', 'Minister 5', 'Minister 6', 'Minister 7', 'Minister 8', 'Minister 9', 'Minister 10', 'Minister 11', 'Minister 12', 'Minister 13', '361-2', '361-3'], 'off', 'w')],
  water: [], voids: [], blast: [],
  marks: [[12, 29, 'Code 3/4'], [35, 30, 'Pistol'], [32, 23, 'Radio log']] },
// ------------------------------------------------------------------ 200
{ key: 'l200', title: '200 Level · Quarters and dining', stairTxt: 'UP 300 / DN 100',
  note: 'Senior officers\' quarters, dormitories, the men\'s washroom and showers, main dining room, kitchen, machine room and its mezzanine (open to the 100 Level machine room), fresh air intake.',
  corr: [
    [6.5, 0, 1.8, 26.15, 'WEST CORRIDOR'], [8.3, 6.55, 37.2, 2.05, 'NORTH CORRIDOR'], [10.5, 13.6, 35.0, 1.68, 'CENTRE CORRIDOR'],
    [32.3, 8.6, 4.7, 1.6], [10.5, 15.28, 2.0, 2.72], [8.3, 18.0, 4.2, 2.5], [26.0, 27.5, 3.2, 12.0, 'SERVICE CORRIDOR'], [26.0, 39.5, 8.2, 2.0]],
  rooms: [
    ...col(0, 6.5, [0, 3.45, 6.67, 9.97, 13.28, 16.5, 19.68, 23.0, 26.15],
      ['Sleeping 207B', 'Sleeping 207A', 'Sleeping 206B', 'Sleeping 206A', 'Sleeping 205B', 'Sleeping 205A', 'Sleeping 204B', 'Sleeping 204A'], 'bunk', 'e'),
    R('SOQ 217B', 8.3, 0, 4.52, 3.4, 'soq', 'w'), R('SOQ 217A', 8.3, 3.4, 4.52, 3.15, 'soq', 'w'),
    R('SOQ 227A', 12.82, 0, 3.38, 6.55, 'soq', 's'), R('SOQ 227B', 16.2, 0, 3.4, 6.55, 'soq', 's'),
    ...Array.from({ length: 8 }, (_, i) => [R('SOQ ' + (237 + 10 * (i >> 1)) + 'EF'[i & 1], 19.6 + i * 3.2375, 0, 3.2375, 3.3, 'soq', 's'),
      R('SOQ ' + (237 + 10 * (i >> 1)) + 'CD'[i & 1], 19.6 + i * 3.2375, 3.3, 3.2375, 3.25, 'soq', 's')]).flat(),
    R('216', 8.3, 8.6, 1.25, 5.0, 'store', 'n'), R('Officers common 226A', 9.55, 8.6, 6.77, 5.0, 'rec', 'n'), R('226B', 16.32, 8.6, 3.33, 5.0, 'soq', 'n'),
    R('Showers 236', 19.65, 8.6, 6.25, 5.0, 'wc', 's'), R('Washroom 246C', 25.9, 8.6, 6.4, 5.0, 'wc', 's'),
    R('266C', 37.0, 8.6, 2.95, 5.0, 'soq', 's'), R('266D', 39.95, 8.6, 2.85, 5.0, 'soq', 's'), R('266E', 42.8, 8.6, 2.7, 5.0, 'soq', 's'),
    R('Shower 1', 8.3, 20.5, 4.2, 2.5, 'wc', 'n'), R('Shower 2', 8.3, 23.0, 4.2, 2.45, 'wc', 'e'),
    R('Barber', 12.5, 15.28, 6.23, 3.47, 'rec', 'n'), R('Laundry', 18.73, 15.28, 7.27, 3.47, 'wet', 'n'),
    R("Men's washroom", 12.5, 18.75, 13.5, 6.7, 'wc', 'w:0.8'),
    R('Main dining room', 26.0, 15.28, 19.5, 12.22, 'mess', 'N,s:1.6', 'dine'), R('Main dining room', 32.5, 27.5, 13.0, 6.45, 'mess', '', 'dine'),
    R('Serving area', 32.5, 33.95, 13.0, 2.6, 'food', '', 'dine'),
    R("WOs & Sr NCOs dining room", 29.2, 27.5, 3.3, 6.45, 'mess', 'w'),
    R('Dry storage', 29.2, 33.95, 3.3, 2.0, 'food', 'w'), R('Garbage', 29.2, 35.95, 3.3, 1.65, 'store', 'w'), R('Fridge', 29.2, 37.6, 3.3, 1.9, 'food', 'w'),
    R('Kitchen', 34.2, 36.55, 11.3, 8.95, 'food', 'n', 'kit'), R('Kitchen', 32.5, 36.55, 1.7, 2.95, 'food', '', 'kit'),
    R('242A', 26.0, 41.5, 3.3, 4.0, 'store', 'n'),
    R('Machine room', 8.3, 25.45, 17.7, 6.65, 'plant', 'e:4,S'),
    R('Machine mezzanine 243B', 0, 26.15, 8.3, 5.95, 'plant', '', 'mezz'), R('Machine mezzanine 243B', 0, 32.1, 26.0, 6.52, 'plant', '', 'mezz'),
    R('Machine mezzanine 243B', 13.55, 38.62, 12.45, 6.88, 'plant', 'e:2', 'mezz'),
    R('Fresh air intake', 0, 38.62, 13.55, 6.88, 'plant', 'n')],
  water: [], voids: [[2.5, 33.0, 9.5, 5.0]], blast: [],
  marks: [[20, 36, 'Code 2/4'], [38, 40, 'Food'], [30, 35, 'Food'], [3, 5, 'Rifle']] },
// ------------------------------------------------------------------ 100
{ key: 'l100', title: '100 Level · Machinery, stores, saferoom', stairTxt: 'UP 200 / DN B',
  note: 'Lowest main level and the start. Main machine room, filter room, fire tanks, day tank and diesel, sprinkled storage, the records vault, the elevator motor room. The corridor to the Bank of Canada vault leaves through the south wall.',
  corr: [
    [0, 6.62, 6.8, 3.26, 'NORTH CORRIDOR'], [6.8, 6.92, 37.43, 2.11], [6.8, 2.5, 1.95, 4.42], [6.8, 9.03, 1.5, 8.97],
    [0, 18.0, 12.4, 1.6, 'CORRIDOR 103'], [10.5, 13.6, 1.9, 4.4], [32.3, 9.03, 4.7, 1.17],
    [24.02, 25.65, 2.7, 13.9, 'SERVICE CORRIDOR'], [22.85, 39.55, 6.45, 1.95], [22.85, 41.5, 2.0, 4.0], [29.3, 39.55, 9.18, 1.95]],
  rooms: [
    R('107B', 0, 0, 6.8, 3.35, 'store', 'e:2.85'), R('107C', 6.8, 0, 1.95, 2.5, 'store', 's'), R('107A', 0, 3.35, 6.8, 3.27, 'store', 'e'),
    ...row(0, 6.92, [8.75, 12.82, 16.2, 19.32, 22.6, 25.8, 29.1, 32.35, 35.55, 38.7, 41.98, W],
      ['117A', '127A', '127B', '137A', '137B', '147A', 'Hot-bunk 147B', '157A Food store', '157B Food store', '167A', '167B'], 'store', 's'),
    R('166E', 44.23, 6.92, 1.27, 2.08, 'store', 'w'),
    R('106A', 0, 9.88, 6.8, 3.24, 'store', 'n'), R('105A', 0, 13.12, 6.8, 4.88, 'store', 'e'),
    R('Saferoom 116A', 8.3, 9.03, 7.77, 4.57, 'safe', 'n,s:3.15'),
    ...row(9.03, 4.57, [16.07, 19.38, 22.62, 25.8, 29.1, 32.3], ['Saferoom store 126B', '136A', 'CE workshop 136B', '146A', '146B'], 'store', 'n'),
    R('166A', 37.0, 9.03, 8.5, 4.57, 'store', 'n:3'),
    R('Radiac maintenance', 12.4, 13.6, 7.48, 6.0, 'cmd', 'w:2'),
    R('Day tank', 13.5, 19.6, 6.38, 3.67, 'plant', 'w!'), R('Fire tank 2', 13.5, 23.27, 6.38, 3.13, 'plant', 'w!'), R('Fire tank 1', 13.5, 26.4, 6.38, 2.9, 'plant', 'w!'),
    R('Diesel fuel storage', 19.88, 25.65, 4.14, 3.65, 'plant', 's!'),
    R('Main machine room', 0, 19.6, 13.5, 18.98, 'plant', 'N', 'mach'),
    R('Main machine room', 13.5, 29.3, 10.52, 10.25, 'plant', 'e:5.7', 'mach'),
    R('Main machine room', 13.5, 39.55, 9.35, 3.05, 'plant', 'e:1.0', 'mach'),
    R('Main machine room', 13.5, 42.6, 6.0, 2.9, 'plant', '', 'mach'),
    R('Filter room', 0, 38.58, 13.5, 6.92, 'plant', 'n'),
    R('Weapons store', 19.5, 42.6, 3.35, 2.9, 'arm', 'e!'),
    R('Sprinkled storage', 19.88, 13.6, 6.12, 3.8, 'store', '', 'stor'), R('Sprinkled storage', 38.7, 13.6, 6.8, 3.8, 'store', '', 'stor'),
    R('Sprinkled storage', 19.88, 17.4, 25.62, 8.25, 'store', 's:5.5', 'stor'),
    R('Storage office 138', 26.0, 13.6, 6.3, 3.8, 'off', 's'), R('Storage office 154', 32.3, 13.6, 6.4, 3.8, 'off', 's'),
    R('Store 133A', 26.72, 25.65, 5.88, 6.25, 'store', 'w'), R('Records vault', 32.6, 25.65, 12.9, 6.25, 'arm', 'w!'),
    R('Store 152A', 26.72, 31.9, 11.76, 7.65, 'store', 'w,s:6'), R('Refrigerated stores / morgue 161', 38.48, 31.9, 7.02, 9.6, 'med', 'w:7'),
    R('Elevator motor room', 34.2, 41.5, 4.28, 4.0, 'plant', 'n'), R('161B', 38.48, 41.5, 7.02, 4.0, 'store', 'n'),
    R('131A', 24.85, 41.5, 4.45, 4.0, 'store', 'w')],
  out: { dy: 0, corr: [[22.85, 45.5, 2.0, 26.5, 'VAULT TUNNEL'], [15, 72, 18, 2], [15, 72, 2, 16], [31, 72, 2, 16], [15, 86, 18, 2]],
    rooms: [R('Bank of Canada vault', 17, 74, 14, 12, 'arm', 'n!')], box: [15, 72, 18, 16] },
  water: [], voids: [], blast: [[23.85, 45.5, 'h', 2.0]],
  marks: [[11, 11, 'START'], [6, 28, 'Breaker'], [24, 11, 'Wrench'], [38, 28, 'Code 1/4'], [21, 44, 'Guns'], [34, 4, 'Food'], [24, 80, 'Rare loot']] },
// ------------------------------------------------------------------ basement (game addition)
{ key: 'b', title: 'Basement · Reservoirs and drainage (flooded)', stairTxt: 'UP to 100',
  note: 'Below the 100 Level (game addition, same footprint). A cracked reservoir has flooded the whole level to just under knee height. The bolt cutters are down here.',
  corr: [[6.3, 6.4, 2.0, 35.1, 'DRAIN GALLERY'], [6.3, 6.4, 32.7, 2.2, 'DRAIN GALLERY'], [37.0, 6.4, 2.0, 35.1], [6.3, 39.3, 32.7, 2.2, 'DRAIN GALLERY'], [32.3, 8.6, 4.7, 1.6]],
  rooms: [
    R('Intake sump', 0, 0, 15, 6.4, 'plant', 's:7.3'), R('Cable gallery', 15, 0, 15, 6.4, 'plant', 's'), R('Exhaust sump', 30, 0, 15.5, 6.4, 'plant', 's:5'),
    R('Grease trap', 0, 6.4, 6.3, 17.5, 'plant', 'e'), R('Foundation drain', 0, 23.9, 6.3, 17.6, 'plant', 'e'),
    R('Septic tank', 0, 41.5, 15, 4.0, 'plant', 'n:7.3'), R('Store B1', 15, 41.5, 14.3, 4.0, 'store', 'n'), R('Store B2', 34.2, 41.5, 11.3, 4.0, 'store', 'n:2'),
    R('Pipe gallery', 39.0, 6.4, 6.5, 35.1, 'plant', 'w'),
    R('Valve room', 8.3, 8.6, 2.2, 5.0, 'plant', 'n'), R('Chlorination', 8.3, 18.0, 2.2, 4.6, 'plant', 'w'),
    R('Reservoir 1 (cracked)', 10.5, 8.6, 11.8, 14.0, 'res', 'n'), R('Reservoir 2', 22.3, 8.6, 10.0, 14.0, 'res', 'n'), R('Pump controls', 32.3, 13.6, 4.7, 9.0, 'plant', 'e'),
    R('Sewage ejectors', 8.3, 22.6, 14.0, 8.35, 'plant', 'w'), R('Sump pit room', 8.3, 30.95, 14.0, 8.35, 'plant', 'w'),
    R('Pump gallery', 22.3, 22.6, 14.7, 8.35, 'plant', 'e'), R('Maintenance store', 22.3, 30.95, 14.7, 8.35, 'store', 'e')],
  water: [[0, 0, W, H]], voids: [], blast: [],
  marks: [[30, 35, 'BOLT CUTTERS'], [34.5, 18, 'Pump controls'], [9.4, 11, 'Shutoff valve']] },
];

// ---- Streaming model: every room is a cell; corridors are split into cells by fire doors (portals). ----
// Rooms of one group are one open space: linked with no door.
const G = .5, BUDGET = { now: 2500, prefetch: 6000 };
function extentOf(F) { const O = F.out || { corr: [], rooms: [] }; let gw = W, gh = H; for (const c of O.corr) { gw = Math.max(gw, c[0] + c[2]); gh = Math.max(gh, c[1] + c[3]); } for (const r of O.rooms) { gw = Math.max(gw, r.x + r.w); gh = Math.max(gh, r.y + r.h); } return [Math.ceil(gw + 1), Math.ceil(gh + 1)]; }
function buildCells(F) {
  const [GW, GH] = extentOf(F), nx = Math.ceil(GW / G), ny = Math.ceil(GH / G), grid = new Int32Array(nx * ny).fill(-1), O = F.out || { corr: [], rooms: [] };
  const C = [...F.corr, ...O.corr].map(c => ({ x: c[0], y: c[1], w: c[2], h: c[3], n: c[4] }));
  const id = (ix, iy) => iy * nx + ix;
  for (const c of C) for (let iy = Math.round(c.y / G); iy < Math.round((c.y + c.h) / G); iy++) for (let ix = Math.round(c.x / G); ix < Math.round((c.x + c.w) / G); ix++) if (ix >= 0 && iy >= 0 && ix < nx && iy < ny) grid[id(ix, iy)] = -2;
  const rooms = [...F.rooms, ...O.rooms, ...CORE.stairs, CORE.lift];
  const doors = rooms.flatMap(r => doorsOf(r));
  const cuts = [];
  for (const c of C) { const hz = c.w >= c.h, L = hz ? c.w : c.h, a0 = hz ? c.x : c.y; if (L <= 30) continue; const n = Math.ceil(L / 26);
    for (let k = 1; k < n; k++) { const t = a0 + L * k / n; let p = null;
      for (let dd = 0; dd <= 10 && p === null; dd += .5) for (const s of [t + dd, t - dd]) {
        if (s < a0 + 3 || s > a0 + L - 3) continue;
        const cross = C.some(o => o !== c && (hz ? (o.x < s + 2.5 && o.x + o.w > s - 2.5 && o.y < c.y + c.h && o.y + o.h > c.y) : (o.y < s + 2.5 && o.y + o.h > s - 2.5 && o.x < c.x + c.w && o.x + o.w > c.x)));
        const near = doors.some(d => hz ? ((d.s === 'n' || d.s === 's') && Math.abs(d.x - s) < 1.7 && d.y >= c.y - .1 && d.y <= c.y + c.h + .1) : ((d.s === 'e' || d.s === 'w') && Math.abs(d.y - s) < 1.7 && d.x >= c.x - .1 && d.x <= c.x + c.w + .1));
        if (!cross && !near) { p = Math.round(s / G) * G; break; } }
      if (p !== null) cuts.push(hz ? [p, c.y + c.h / 2, 'v', c.h] : [c.x + c.w / 2, p, 'h', c.w]); } }
  const portals = [...cuts, ...F.blast];
  for (const [x, y, o, d] of portals) {
    if (o === 'v') { const ix = Math.round(x / G); for (let iy = Math.round((y - d / 2) / G); iy < Math.round((y + d / 2) / G); iy++) if (ix >= 0 && ix < nx && iy >= 0 && iy < ny && grid[id(ix, iy)] === -2) grid[id(ix, iy)] = -3; }
    else { const iy = Math.round(y / G); for (let ix = Math.round((x - d / 2) / G); ix < Math.round((x + d / 2) / G); ix++) if (ix >= 0 && ix < nx && iy >= 0 && iy < ny && grid[id(ix, iy)] === -2) grid[id(ix, iy)] = -3; } }
  const comps = [];
  for (let i = 0; i < grid.length; i++) if (grid[i] === -2) { const k = comps.length, q = [i]; grid[i] = k; let n = 0, sx = 0, sy = 0;
    while (q.length) { const j = q.pop(); n++; const ix = j % nx, iy = (j - ix) / nx; sx += ix; sy += iy;
      for (const [a, b] of [[ix + 1, iy], [ix - 1, iy], [ix, iy + 1], [ix, iy - 1]]) if (a >= 0 && a < nx && b >= 0 && b < ny && grid[id(a, b)] === -2) { grid[id(a, b)] = k; q.push(id(a, b)); } }
    const cx = (sx / n + .5) * G, cy = (sy / n + .5) * G, host = C.find(c => c.n && cx >= c.x && cx <= c.x + c.w && cy >= c.y && cy <= c.y + c.h);
    comps.push({ n: (host ? host.n.toLowerCase().replace(/^./, m => m.toUpperCase()) : 'Corridor') + ' · ' + (k + 1), area: n * G * G, k }); }
  const cells = [...rooms.map(r => ({ n: r.n, area: r.w * r.h, r })), ...comps.map(c => ({ ...c, corr: true }))], R0 = rooms.length;
  const cellAt = (x, y) => { const ri = rooms.findIndex(r => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h); if (ri >= 0) return ri;
    const ix = Math.floor(x / G), iy = Math.floor(y / G); if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) return -1; const v = grid[id(ix, iy)]; return v >= 0 ? R0 + v : -1; };
  const adj = cells.map(() => new Set()), orphanDoors = [];
  const link = (a, b) => { if (a >= 0 && b >= 0 && a !== b) { adj[a].add(b); adj[b].add(a); } };
  rooms.forEach((r, ri) => doorsOf(r).forEach(d => { const t = d.rot * Math.PI / 180, o = cellAt(d.x + .6 * Math.sin(t), d.y - .6 * Math.cos(t)); if (o < 0) orphanDoors.push(r.n); link(ri, o); }));
  rooms.forEach((a, i) => { if (a.g) rooms.forEach((b, j) => { if (j > i && b.g === a.g && touch(a, b)) link(i, j); }); });
  for (const [x, y, o] of portals) o === 'v' ? link(cellAt(x - .75, y), cellAt(x + G + .75, y)) : link(cellAt(x, y - .75), cellAt(x, y + G + .75));
  return { cells, adj, cuts, grid, nx, ny, cellAt, orphanDoors, R: R0 };
}
function touch(a, b) { const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return (ox > .5 && Math.abs(oy) < 1e-6) || (oy > .5 && Math.abs(ox) < 1e-6); }
function loadSets(S, i) { const a = new Set([i, ...S.adj[i]]), b = new Set(a); for (const j of a) for (const k of S.adj[j]) b.add(k); return { now: a, pre: b }; }
const areaOf = (S, set) => [...set].reduce((t, i) => t + S.cells[i].area, 0);
function streamReport(S) { let worst = { now: 0, pre: 0, nowN: '', preN: '' };
  S.cells.forEach((c, i) => { const L = loadSets(S, i), a = areaOf(S, L.now), b = areaOf(S, L.pre); if (a > worst.now) worst = { ...worst, now: a, nowN: c.n }; if (b > worst.pre) worst = { ...worst, pre: b, preN: c.n }; });
  const seen = new Set([S.R - 4]), q = [S.R - 4]; while (q.length) { const i = q.pop(); for (const j of S.adj[i]) if (!seen.has(j)) { seen.add(j); q.push(j); } }
  return { ...worst, unreached: S.cells.filter((c, i) => !seen.has(i)).map(c => c.n), orphan: S.orphanDoors, cells: S.cells.length, portals: S.cuts.length };
}
export { W, H, G, BAY, COLS, CORE, FLOORS, doorsOf, buildCells, loadSets, areaOf, streamReport, BUDGET, touch };
