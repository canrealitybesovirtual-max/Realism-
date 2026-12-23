// Cendrevoir: the Moulin du Val, the mill the Rue du Moulin and the Porte du Moulin are named after (pure numbers, no imports:
// outland.mjs cuts the ground with them, moulin.mjs builds the house, mill.mjs makes it run).
// Where it stands is where the water falls: the brook south of the fields lies at +2.2, the canal's upper pool at -3.9. A weir in
// the brook turns part of it into a leat (the bief), 280 m along the orchard on its dyke, level with the ground at the canal's
// bank just west of the walls; there it drops 3.9 m onto a breast-shot wheel and runs out under the towpath into the canal.
const ss = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---------------------------------------------------------------- the leat: its middle line and its water, by z (it runs north)
export const LEAT = { z0: 20.2, z1: 298.6, half: 1.0, bank: 1.45, east: 3.1, west: 2.2, toe: 5.2, deep: 0.42 };   // half the water, the bank tops' inner edge, their outer edges (the path is on the east one), the foot of the dyke
export const leatX = z => -146 + 0.75 * Math.sin((z - 20) * 0.021) * ss((z - 30) / 40) * ss((290 - z) / 40);
const KEYS = [[-9, 0], [20, 0], [60, 0.035], [110, 0.075], [140, 0.16], [170, 0.52], [200, 1.08], [211, 1.22], [250, 1.66], [285, 2.0], [299, 2.16], [400, 2.16]];
export const leatY = z => { let i = 0; while (i + 2 < KEYS.length && KEYS[i + 1][0] < z) i++; const [a, u] = KEYS[i], [b, v] = KEYS[i + 1]; return u + (v - u) * Math.max(0, Math.min(1, (z - a) / (b - a))); };
export const leatD = (x, z) => (z < LEAT.z0 || z > LEAT.z1 ? null : x - leatX(z));                    // signed distance from its middle (+ east), null past its ends
// across it: [offset, height over the water (or null: the land's own height plus the third number)]
export const LEATSEC = [[-6.2, null, -0.9], [-5.0, null, 0.02], [-2.2, 0.2], [-1.45, 0.22], [-0.62, -0.42], [0, -0.46], [0.62, -0.42], [1.45, 0.22], [3.1, 0.2], [5.4, null, 0.02], [6.6, null, -0.9]];
export const WEIR = { x: -142.4, rise: 0.34 };                                 // a low stone sill across the brook, just below the intake

// ---------------------------------------------------------------- the wheel pit and the tail race
export const RACE = { x0: -146.9, x1: -145.1, z0: 5.0, z1: 19.9, bed: -4.6, tail: -3.9, wall: 0.42 };
export const WHEEL = { x: -146, y: -1.65, z: 14.0, R: 2.2, w: 1.24, n: 32, arms: 8, rpm: 7.5, lip: 15.52, lipY: -0.02 };   // 32 buckets, its foot just clear of the tail water
// the gears, true to their teeth: wheel shaft -> pit wheel 80 : wallower 20 -> great spur 96 : stone nut 24; x 16 in all
export const GEAR = { pit: 80, wall: 20, spur: 96, nut: 24, pitR: 1.15, spurR: 1.2, pitX: -148.7 };
GEAR.wallR = GEAR.pitR * GEAR.wall / GEAR.pit; GEAR.nutR = GEAR.spurR * GEAR.nut / GEAR.spur; GEAR.x = GEAR.pitX - GEAR.wallR; GEAR.z = WHEEL.z; GEAR.d = GEAR.spurR + GEAR.nutR;
GEAR.ratio = GEAR.pit / GEAR.wall * GEAR.spur / GEAR.nut;
export const STONES = [-1, 1].map(s => ({ s, a: s * Math.PI / 3, x: GEAR.x - GEAR.d * Math.cos(Math.PI / 3), z: GEAR.z + s * GEAR.d * Math.sin(Math.PI / 3), r: 0.6 }));   // the running pair (north), the pair laid open for dressing (south)

// ---------------------------------------------------------------- the house
export const HOUSE = { x0: -156.4, x1: -147, z0: 9.6, z1: 19.6, wall: 0.45, low: -2.85, floor: 0.12, stone: 2.92, eaves: 5.5, ridge: 10.7, over: 0.55, xm: -151.7 };
export const DOOR = { x: -153.6, w: 1.05, h: 2.05 };
export const TRAP = { x: -152.6, z: 14, r: 0.42 };                             // the sack hoist's trap in the stone floor
export const STAIRS = { x0: -155.92, x1: -154.98, up: [11.9, 15.2], down: [12.0, 15.45] };              // steep flights along the west wall, the way down under the way up
export const YARD = [-159.6, 20.2, -141, 32.6];
export const BRIDGE = { x0: -148.9, x1: -142.6, z: 24.4, w: 1.3, y: 0.34 };    // planks over the leat to the yard
export const TOWP = { z0: 5.62, z1: 8.15 };                                    // planks on the towpath over the tail race
export const FOOT = { z: 171.4 };                                              // and where the orchard path crosses
export const HOURS = [[9, 12.5], [14, 19.5]];

const inR = (x, z, a, b, c, d, m = 0) => x > a - m && x < c + m && z > b - m && z < d + m;
export const inHouse = (x, z, m = 0) => inR(x, z, HOUSE.x0, HOUSE.z0, HOUSE.x1, HOUSE.z1, m), inRace = (x, z, m = 0) => inR(x, z, RACE.x0, RACE.z0, RACE.x1, RACE.z1, m);
export const noLand = (x, z) => inHouse(x, z) || inRace(x, z);                 // here the ground is cut away
export const nearMill = (x, z, m = 0) => inR(x, z, YARD[0], 8.8, -140.6, YARD[3], m) || (leatD(x, z) !== null && Math.abs(leatD(x, z)) < 4.6 + m);   // nothing else is planted here
// how far the land's grid is lowered under the leat's own strip
export const leatDip = (x, z, land) => { const d = leatD(x, z); if (d === null || Math.abs(d) > 7) return 0; const bed = leatY(z) - 0.75, k = 1 - ss((Math.abs(d) - 3.1) / 1.9); return Math.max(0, land - bed + 0.15) * k; };
