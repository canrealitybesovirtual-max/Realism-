// Cendrevoir: the plan of the hillside beyond the wine road: its ways, the fence line, the village's houses and square, the
// castle's origin. No imports, so any module may read it while the others are still loading (upland.mjs builds on it).
export const ss = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)); export const mix = (a, b, t) => a + (b - a) * t;
const round2 = p => { for (let n = 0; n < 2; n++) { const o = [p[0]]; for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]]; o.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)], [mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)]); } o.push(p[p.length - 1]); p = o; } return p; };

// ---------------------------------------------------------------- the ways: legs between hairpins (each climbs at 18 %; the path at 45 %)
const LEGS = [
  [[120, -292], [121.6, -300], [126, -306], [140, -313], [155, -320], [168, -326], [173, -333]],
  [[173, -333], [170, -341], [159, -345], [145, -352], [131, -360], [116, -366], [101, -372], [86, -377], [70, -381], [55, -385], [39, -389], [24, -393], [8, -397], [-2, -401], [-6, -407]],
  [[-6, -407], [-1, -412], [12, -414], [28, -419], [43, -423], [58, -428], [73, -432], [89, -437], [104, -442], [119, -448], [134, -453], [149, -459], [159, -464], [162, -470]],
  [[162, -470], [156, -475], [143, -474], [127, -476], [111, -479], [95, -481], [80, -485], [64, -489], [49, -494], [34, -500], [20, -506], [13, -510], [12, -516]],
  [[12, -516], [19, -519], [31, -518], [46, -519], [62, -521], [78, -524], [93, -529], [108, -534], [123, -541], [136, -550], [146, -557], [147, -563]],
  [[147, -563], [139, -566], [128, -564], [112, -565], [96, -568.5], [84, -572], [72, -576], [60, -580], [51, -581.5], [51, -592]],
];
const PATH = [[121.6, -300], [118, -307], [113, -322], [110, -331], [107, -341], [103, -350], [100, -359], [97, -369], [94, -380], [87, -388], [79, -395], [70, -401], [69, -408], [76, -415], [84, -421], [92, -427], [98, -434], [103, -443], [104, -451], [96, -457], [88, -461], [80, -466], [72, -472], [65, -480], [63, -490], [69, -496], [77, -502], [85, -507], [93, -511], [99, -516], [103, -525], [105, -535], [103, -543], [95, -548], [86, -551], [77, -555], [70, -560], [65, -567], [63, -574], [62, -580]];
const CLIMB = [[-258, -292.4], [-272, -294.6], [-284, -298.6], [-300, -304], [-315, -310], [-330, -316], [-344, -322], [-359, -328], [-374, -335], [-388, -342], [-402, -349], [-417, -356], [-431, -361.5], [-447, -363.5], [-463, -365], [-478, -370], [-488, -380], [-494, -391], [-503, -398.6], [-514, -400]];
export const STREET = { z: -400, x0: -661, x1: -508, y: 49, hw: 3.0 };          // the village street, level along its bench
export const COURT = { gate: [51, -583], x: 60, z: -628, y: 174 };             // the castle's local origin (castle.mjs) and its floor
export const CX = v => COURT.x + v, CZ = v => COURT.z + v;
export const UPLANES = [
  { id: 'chateau', name: 'Chemin du Château', kind: 2, hw: 1.5, up: 1, legs: LEGS.map(round2) },
  { id: 'sentier', name: 'Sentier du Château', kind: 3, hw: 0.7, up: 1, legs: [round2(PATH)] },
  { id: 'montee', name: 'Montée de Haut-Val', kind: 2, hw: 1.9, up: 1, legs: [round2(CLIMB)] },
  { id: 'haut-val', name: 'Rue des Vignerons, Haut-Val', kind: 5, hw: STREET.hw, up: 1, legs: [[[STREET.x1 - 6, STREET.z], [STREET.x0, STREET.z]]] },
  { id: 'cour', name: 'Château du Haut-Val, outer ward', kind: 3, hw: 1.2, up: 1, flat: 1, legs: [round2([[51, -592], [53, -599], [60, -604], [62, -608], [62, -619], [59, -623], [55, -624.5], [54, -626]])] },
];
for (const L of UPLANES) {
  L.pts = L.legs.flatMap((g, i) => (i ? g.slice(1) : g)); let s = 0; L.len = L.pts.map((p, i) => (i ? s += Math.hypot(p[0] - L.pts[i - 1][0], p[1] - L.pts[i - 1][1]) : 0));
  L.bb = [Math.min(...L.pts.map(p => p[0])) - 9, Math.min(...L.pts.map(p => p[1])) - 9, Math.max(...L.pts.map(p => p[0])) + 9, Math.max(...L.pts.map(p => p[1])) + 9];
}
export const addUpLanes = L => { const k = L.findIndex(l => l.id === 'chateau'); if (k >= 0) L.splice(k, 1); L.push(...UPLANES); };

// ---------------------------------------------------------------- where you may walk: the hill's fence line and the village's
export const REGION = {
  1: [[-17, -301], [186, -302.4], [188, -350], [177, -480], [166, -566], [134, -592], [118, -640], [98, -678], [40, -678], [12, -650], [12, -602], [30, -574], [0, -528], [-17, -430]],
  2: [[-279.5, -301.4], [-301, -297.6], [-331, -307.6], [-389, -333.4], [-432, -353.4], [-479, -361], [-497, -378.5], [-650, -379.5], [-661.5, -391], [-661.5, -428], [-652, -436], [-482, -436], [-476, -392], [-470, -379], [-446, -373.4], [-400, -358.6], [-345, -333], [-300, -313.6], [-279.5, -305.8]],
};
export const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[i], [bx, bz] = P[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; };
// the two regions are asked for a million squares, row by row: a row's crossings with the outline are kept
const ROWS = { 1: { z: NaN, x: [], n: 0 }, 2: { z: NaN, x: [], n: 0 } };
export function inRegion(R, x, z) {
  const Q = ROWS[R], X = Q.x; if (Q.z !== z) { const P = REGION[R]; let n = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const ax = P[i][0], az = P[i][1], bx = P[j][0], bz = P[j][1]; if ((az > z) !== (bz > z)) X[n++] = (bx - ax) * (z - az) / (bz - az) + ax; } Q.n = n; Q.z = z; }
  let c = false; for (let i = 0; i < Q.n; i++) if (x < X[i]) c = !c; return c; }
export const regionAt = (x, z) => (inRegion(1, x, z) ? 1 : inRegion(2, x, z) ? 2 : 0);

// ---------------------------------------------------------------- the land's shape
// houses stand on level plots [x0, z0, x1, z1, y]; hautval.mjs reads its houses from HOUSES
export const HOUSES = (() => {
  const o = [], row = (north, x, list) => { for (const [w, d, storeys, roof, gap = 3.4, t = 0] of list) { const z = STREET.z + (north ? -4.7 : 4.7); o.push({ id: `hv-${north ? 'n' : 's'}${o.length}`, x: x - w / 2, w, d, storeys, roof, north, zf: z, cz: z + (north ? -d / 2 : d / 2), t, gap }); x -= w + gap; } return x; };
  row(true, -513, [[9.4, 9.2, 2, 'gableFront'], [10.8, 9.6, 2, 'gable', 3.6], [8.8, 9.4, 3, 'gableFront', 0]]);
  row(true, -588, [[10.4, 9.6, 2, 'gable', 3.6], [8.6, 9.2, 3, 'gableFront'], [11, 9.6, 2, 'gable', 3.4], [9, 9.2, 2, 'gableFront', 0]]);
  row(false, -518, [[9.2, 8.8, 2, 'gable', 3.4], [10.6, 9.2, 3, 'gableFront', 3.6], [9.6, 9, 2, 'gable', 3.2], [8.8, 8.8, 2, 'gableFront', 0]]);
  row(false, -592, [[9.6, 9, 2, 'gableFront', 3.6], [10.8, 9.2, 2, 'gable', 3.4], [9, 8.8, 3, 'gableFront', 0]]);
  return o;
})();
export const SQUARE = { x0: -585, z0: -433, x1: -551, z1: -391, fountain: [-560.5, -409.5], terrace: [-586, -396, -568.4, -388.6] };

// the ground is open over the Schoenlebers' cellar and its stair (upland.mjs cuts it, hvhouses.mjs builds it): x0, z0, x1, z1
export const DUG = [HOUSES[0].x - 4.4, HOUSES[0].zf - 8.9, HOUSES[0].x + 4.4, HOUSES[0].zf - 0.35];
