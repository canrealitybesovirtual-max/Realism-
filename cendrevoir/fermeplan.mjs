// Cendrevoir: the Ferme du Breuil, the farm east of the Route de Sainte-Odile (pure numbers, no imports: outland.mjs levels
// the ground with them, ferme-build.mjs builds the yard, fermelife.mjs keeps the animals in their places, ferme.mjs runs it).
// A closed yard as they are in the Ried: the house with its gable on the lane, a wall and a carriage gate beside it, one long
// building across the back (barn, and the stable with the hay loft over it), the cart shed on the south side. Round it lie
// the cows' meadow (straight out of the stable's east door), the horse's paddock, the sheep by the road, the goats' pen.
const ss = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const inR = (x, z, r, m = 0) => x > r[0] - m && x < r[2] + m && z > r[1] - m && z < r[3] + m;

export const Y0 = 3.72;                                                        // the yard's level
export const YARD = [134, 164, 170.2, 198];                                    // [x0, z0, x1, z1], paved or trodden
export const LANE = [[80.6, 181.4], [98, 182.6], [118, 181], [130, 179.4], [137, 179.2]];
export const HOUSE = { x0: 135, x1: 147.4, z0: 165, z1: 173.4, foot: 0.75, eaves: 5.9, zm: 169.2 };       // ridge along x, its west gable on the lane
export const GATEW = { x: 135.3, z0: 177.1, z1: 181.3 };                       // the carriage gate's opening in the yard's west wall
export const SHED = { x0: 136, x1: 148.4, z0: 191.4, z1: 197.4, eN: 2.75, eS: 2.2, top: 3.9 };            // the cart shed, open to the north
export const COOP = { x0: 150.6, x1: 153.4, z0: 194.6, z1: 196.8, door: [152.0, 194.35], goose: [149.2, 195.4, 1.1] };
export const MUCK = { x: 154.5, z: 190.6, w: 4.6, d: 3.4 };                      // the dung heap in its low walls
export const WELL = { x: 151.4, z: 176.6, r: 0.62 }, TROUGH = { x: 151.4, z: 179.3, l: 2.6, w: 0.75, h: 0.62 };
// the long building at the back: barn north of zc, stable south of it with the loft over it
export const BARN = { x0: 158.5, x1: 169.6, z0: 166, z1: 192, zc: 181, wall: 0.4, floor: 0.1, loft: 3.05, eaves: 5.2, ridge: 10.7, xm: 164.05 };
export const BIG = { z0: 171.0, z1: 175.2, h: 3.95 };                          // the barn's great doors (west; the same, shut, in the east)
export const COWDOOR = { z: 189.4, w: 1.9, h: 2.2 }, MANDOOR = { z: 189.4, w: 1.15, h: 2.1 };
export const STAIR = { x0: 159.1, x1: 160.05, z0: 175.9, z1: 180.0 };           // the steep stair along the barn's west wall, up to the loft's edge at zc
export const HATCH = { x: 164.4, z: 183.1, w: 1.0 };                           // the hay is thrown down through it into the passage before the manger
export const STALLS = Array.from({ length: 6 }, (_, i) => ({ x: 160.0 + i * 1.64, z: 185.55 }));        // a cow stands facing north, her manger before her
export const MANGER = { z0: 183.55, z1: 184.25, h: 0.55 };
export const WALKZ = 189.4;                                                    // the way behind them, from door to door

// pens: rect the animals keep to
export const PEN = {
  cows: [171.2, 127, 245.2, 205], horse: [127, 127, 167.4, 159.2], sheep: [88.6, 127.2, 121.4, 177.6], goats: [158, 193, 169.4, 204.8], yard: [136.6, 174.6, 157.6, 190.6],
};
export const PADDOCKS = { cows: [170.2, 126, 246.2, 206], horse: [126, 126, 168.4, 160.2], sheep: [87.4, 126, 122, 178.8], goats: [157.2, 192.2, 170.2, 205.6] };
export const GARDEN = [135.6, 199.4, 156, 206.2];
export const GATES = [                                                         // field gates you open: hinge, direction along the shut leaf, width
  { id: 'sheep', x: 104.2, z: 178.8, u: [1, 0], w: 3.2, name: 'the sheep meadow' }, { id: 'horse', x: 128.6, z: 160.2, u: [1, 0], w: 3.2, name: 'the paddock' },
  { id: 'goats', x: 157.2, z: 194.4, u: [0, 1], w: 1.3, name: "the goats' pen", small: 1 }, { id: 'cows', x: 170.2, z: 193.0, u: [0, 1], w: 3.2, name: "the cows' meadow" },
];
export const SHELTER = { x: 147, z: 128.6, w: 5.2, d: 3.4 };                    // the horse's, open to the south
export const RACK = { x: 97, z: 136, w: 2.4 };                                // the sheep's hay rack
export const DRINK = [{ pen: 'cows', x: 174.4, z: 178.6, l: 1.9, w: 1.1 }, { pen: 'sheep', x: 118.6, z: 172, l: 1.5, w: 0.6 }, { pen: 'horse', x: 163.6, z: 157.4, l: 1.5, w: 0.7 }];
// what the goats stand on: [x, z, half size, height over the ground, kind]
export const PERCH = [[161.4, 198.2, 0.85, 0.46, 'drum'], [164.6, 200.8, 0.95, 0.72, 'rock'], [166.0, 199.4, 0.7, 0.36, 'rock'], [162.2, 203.0, 0.75, 0.5, 'logs']];
export const HUT = { x: 167.4, z: 203.2, w: 2.6, d: 2.2 };                      // the goats' hut
export const FLAMP = { p: [BARN.x0 - 0.75, 180.2], n: [-1, 0], kind: 'console', lift: 0.07 };        // the lantern on the barn wall, over the well and the trough (its light lies on the paving)
export const TABLE = { x: 129.4, z: 175.6, face: 1 };                          // the honesty table by the lane

const DIPOUT = 9.5;
// the land made level under the yard; a slab 6 cm thick lies on it
export function levelF(x, z, y) {
  const dx = Math.max(YARD[0] - x, 0, x - YARD[2]), dz = Math.max(YARD[1] - z, 0, z - YARD[3]), d = Math.hypot(dx, dz); if (d > DIPOUT) return y;
  return y + (Y0 - 0.07 - y) * (1 - ss((d - 0.4) / (DIPOUT - 0.4)));
}
export const inYard = (x, z, m = 0) => inR(x, z, YARD, m), inBarn = (x, z, m = 0) => inR(x, z, [BARN.x0, BARN.z0, BARN.x1, BARN.z1], m);
export const nearFarm = (x, z, m = 0) => inR(x, z, [125, 160, 171, 206.4], m) || inR(x, z, PADDOCKS.goats, m);       // nothing is planted or sown here by the valley's own rules
export const bareFarm = (x, z) => inR(x, z, YARD, 0.05) || inR(x, z, GARDEN, -0.1) || PERCH.some(p => Math.abs(x - p[0]) < p[2] && Math.abs(z - p[1]) < p[2]) || Math.hypot(x - TABLE.x, z - TABLE.z) < 1.2 || Math.hypot(x - 164, z - 199) < 2.4;     // no grass blades here
// grazed short, with taller tufts left standing here and there (what cows walk round)
export const grazed = (x, z) => { for (const k in PADDOCKS) if (inR(x, z, PADDOCKS[k], -0.4)) { const n = Math.sin(x * 0.71 + 1.3 * Math.sin(z * 0.43)) * Math.sin(z * 0.63 + 1.7 * Math.sin(x * 0.37)); return k === 'goats' ? 0.1 : n > 0.72 ? 0.5 : 0.17 + 0.07 * n; } return 9; };
export function farmWhere(x, z, y) {
  if (inBarn(x, z)) return y > Y0 + 2.4 ? 'Ferme du Breuil, the hay loft' : z < BARN.zc ? 'Ferme du Breuil, the barn' : 'Ferme du Breuil, the stable';
  if (inR(x, z, YARD)) return 'Ferme du Breuil'; if (inR(x, z, GARDEN)) return 'Ferme du Breuil, the kitchen garden';
  if (inR(x, z, PADDOCKS.cows)) return "The cows' meadow"; if (inR(x, z, PADDOCKS.horse)) return "The horse's paddock"; if (inR(x, z, PADDOCKS.sheep)) return 'The sheep meadow'; if (inR(x, z, PADDOCKS.goats)) return "The goats' pen"; return null;
}
// the farm's fences and hedge gaps go into outland.mjs's own lists: posts and wires, colliders and all
export const FARMFENCES = [
  [87.4, 126, 87.4, 178.8], [87.4, 126, 122, 126], [122, 126, 122, 178.8], [87.4, 178.8, 122, 178.8, [18.4, 3.4]],                          // sheep
  [126, 126, 168.4, 126], [126, 126, 126, 160.2], [168.4, 126, 168.4, 160.2], [126, 160.2, 168.4, 160.2, [4.2, 3.4]],                       // horse
  [170.2, 126, 246.2, 126], [246.2, 126, 246.2, 206], [170.2, 206, 246.2, 206], [170.2, 126, 170.2, 165.8], [170.2, 192.4, 170.2, 206, [2.2, 3.4]],            // cows
];
export const farmGap = (x, z) => GATES.some(g => Math.hypot(g.x + g.u[0] * g.w / 2 - x, g.z + g.u[1] * g.w / 2 - z) < 1.2);          // these have their own gates (ferme.mjs)
