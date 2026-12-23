// Cendrevoir: worn door steps. Two or three centuries of feet hollow a stone step where people tread: a shallow dish
// in front of the door's middle, deepest a little behind the nosing, the stone there polished paler and smoother, the
// ends and the back against the wall left square and greyed with grime. kit.mjs leaves the flat tops of the house and
// shop steps (and the thresholds) out of the town mesh and records them (T.steps: frame, run, depth, height, the door's
// centre, a wear factor: lower steps, used by everyone, wear most); here each top is a small grid lowered by the wear,
// in the town's own stone material (same uvOf / TILE), its edges exactly at the step's height so the risers meet it.
import { wets } from './wet.mjs';
export function makeSteps(THREE, scene, T, M, uvOf, TILE) {
  const S = T.steps ?? [], base = new THREE.Color('#9a968c').toArray(), tS = TILE.stone || 4;
  const pos = [], nor = [], col = [], uv = [], idx = [], NS = 12, ND = 6;
  const hash = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
  S.forEach((st, i) => {
    const { o, r, n, s0, s1, d0, d1, y, sc } = st, len = s1 - s0, dep = d1 - d0;
    const dipMax = 0.04 * st.w * (0.75 + 0.5 * hash(i, 1)), off = (hash(i, 2) - 0.5) * 0.12;   // a little to one side: the hand on the door
    const W = (s, d, yy) => [o[0] + r[0] * s + n[0] * d, yy, o[1] + r[1] * s + n[1] * d];
    const grid = [];
    for (let a = 0; a <= NS; a++) {
      const s = s0 + len * a / NS, row = [];
      for (let b = 0; b <= ND; b++) {
        const d = d0 + dep * b / ND, ts = (s - sc - off) / Math.max(0.28, Math.min(0.42, len * 0.3)), td = b / ND;
        const edge = Math.sin(Math.PI * a / NS) * Math.sin(Math.PI * td);                // 0 on every edge: the risers and ends meet it
        const tread = Math.exp(-ts * ts) * Math.pow(Math.sin(Math.PI * Math.min(1, td * 0.85 + 0.12)), 0.8) * Math.min(1, edge * 3.2);
        const k = tread * (0.85 + 0.3 * hash(i * 31 + a, b));                              // uneven, stone wears unevenly
        row.push({ p: W(s, d, y - dipMax * k), k });
      }
      grid.push(row);
    }
    const v0 = pos.length / 3;
    for (const row of grid) for (const V of row) {
      pos.push(...V.p); nor.push(0, 1, 0);
      const [u, v] = uvOf(V.p, 0, 1, 0); uv.push(u / tS, v / tS);
      const w = V.k, g = 1 - 0.16 * (1 - Math.min(1, w * 4));                             // worn: paler, polished; edges: grimy
      col.push(base[0] * g * (1 + 0.14 * w), base[1] * g * (1 + 0.13 * w), base[2] * g * (1 + 0.11 * w));
    }
    const id = (a, b) => v0 + a * (ND + 1) + b, P = (a, b) => grid[a][b].p;
    const up = (() => { const A = P(0, 0), B = P(1, 0), C = P(1, 1); return (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0; })();   // y of (B-A) x (C-A)
    for (let a = 0; a < NS; a++) for (let b = 0; b < ND; b++) up ? idx.push(id(a, b), id(a + 1, b), id(a + 1, b + 1), id(a, b), id(a + 1, b + 1), id(a, b + 1)) : idx.push(id(a, b), id(a + 1, b + 1), id(a + 1, b), id(a, b), id(a, b + 1), id(a + 1, b + 1));
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  geo.computeVertexNormals();                                                               // a smooth hollow, not facets
  geo.computeBoundingSphere();
  const mat = wets(M.stone.clone(), 0.38, true); mat.vertexColors = true;                         // the town's stone without its weathering pass: no moss where people tread
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; scene.add(mesh);
  return { n: S.length, mesh, list: S };
}
