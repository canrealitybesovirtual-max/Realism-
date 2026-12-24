// Cendrevoir: the snow people move. Which ways the town's little plough clears, where feet beat a path between a door and
// the cleared way, and the heaps of shovelled snow: at the ends of the swept shop fronts, along the ploughed ways, beside
// house doors, in the farmyard and Haut-Val. They grow with what is cleared (coldmodel.mjs hp), go grey, and lie on for
// days after the rest has melted.
//   CLEAR, TRAILS: for snowplan.mjs. planHeaps(P, T, HT, clearOf): pure, checked by wintertest.mjs. makeHeaps: one draw a shape.
import { SNOW_GL } from './snowglsl.mjs';
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const h2 = (a, b) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };
export const CLEAR = [                                              // [half width, points]: ploughed down to the stones
  [1.15, [[0, 71], [0, 21], [0, -21], [0, -35], [0, -85]]], [0.85, [[0, -72.5], [35, -72.5]]], [0.85, [[0, -54.5], [86, -54.5]]], [0.75, [[33, -21], [33, -71]]], [0.8, [[78, -21], [78, -54.5]]],
  [1.05, [[-108, -14.8], [104, -14.8]]], [1.05, [[-108, 14.8], [104, 14.8]]], [0.95, [[-78, 16], [-78, 88]]], [0.95, [[78, 16], [78, 88]]], [0.95, [[-78, 76], [78, 76]]], [0.8, [[-78, -15], [-78, 15]]], [0.8, [[78, -15], [78, 15]]],
];
export const TRAILS = [                                             // trodden only: courts, wharves, the churchyard, the terrace, the museum's path
  [[-7, 52], [-21, 52], [-32.5, 46.5]], [[7, 52], [21, 52], [32.5, 46.5]], [[-16, -48], [-30, -48], [-37, -45.5]], [[-90, -58], [-97.5, -58]], [[-112, -7], [104, -7]], [[-112, 7], [104, 7]],
  [[33.5, -71], [35, -88], [35.5, -107.6], [103, -107.6]], [[69, -108], [69, -120]], [[0, -104.6], [0, -119.5]], [[-11, -113.8], [11, -113.8]], [[0, 72], [0, 88]], [[-4.4, -74], [0, -74]], [[0, -85], [0, -87]],
];
export const OUTWAYS = [                                            // outside the walls: the farm, the mill's door, the castle's ward (the lanes come from outland.mjs)
  [[134, 179.3], [150, 180.6], [157.6, 189.4]], [[145, 179.9], [141.2, 174.2]], [[150, 180.6], [158.2, 173.2]], [[151.5, 181], [152, 193.6]], [[152.6, 185], [154.4, 189]], [[-566, -400], [-560.5, -406]],
];
// where the heaps lie: [x, y, z, size, turn, shape]
export function planHeaps(P, T, HT, site) {
  const out = [], boxes = [], C = 4, grid = new Map();
  for (const c of T.colliders) { if (c.t === 'mesh') continue; const r = c.t === 'box' ? Math.hypot(c.h[0], c.h[2]) : c.r, hy = c.t === 'box' ? c.h[1] : c.hh; if (r > 90) continue; const b = { c, r, y0: c.c[1] - hy, y1: c.c[1] + hy }; boxes.push(b);
    for (let i = Math.floor((c.c[0] - r - 1) / C); i <= Math.floor((c.c[0] + r + 1) / C); i++) for (let j = Math.floor((c.c[2] - r - 1) / C); j <= Math.floor((c.c[2] + r + 1) / C); j++) { const k = i + ',' + j; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(b); } }
  const doors = [...T.houseDoors.map(d => { const s = (d.s0 + d.s1) / 2; return [d.o[0] + d.r[0] * s + d.n[0] * d.d, d.o[1] + d.r[1] * s + d.n[1] * d.d, d.n[0], d.n[1]]; }), ...(T.doors ?? []).filter(d => d.pos && d.n).map(d => [d.pos[0], d.pos[2] ?? d.pos[1], d.n[0], d.n[1]])];
  const free = (x, y, z, r) => { for (const b of grid.get(Math.floor(x / C) + ',' + Math.floor(z / C)) ?? []) { if (b.y1 < y + 0.1 || b.y0 > y + 0.7) continue; const c = b.c; if (c.t === 'cyl') { if (Math.hypot(x - c.c[0], z - c.c[2]) < c.r + r * 0.8) return false; continue; }
      const s = Math.sin(c.yaw ?? 0), k = Math.cos(c.yaw ?? 0), dx = x - c.c[0], dz = z - c.c[2], u = Math.abs(dx * k - dz * s) - c.h[0], v = Math.abs(dx * s + dz * k) - c.h[2]; if (u < r * 0.8 && v < r * 0.8) return false; }
    for (const d of doors) { const dx = x - d[0], dz = z - d[1], al = dx * d[2] + dz * d[3], ac = Math.abs(-dx * d[3] + dz * d[2]); if (al > -0.6 && al < 3 && ac < r + 0.75) return false; }
    for (const h of out) if (Math.hypot(h[0] - x, h[2] - z) < h[3] + r + 0.5) return false; return true; };
  const put = (x, z, r, y = HT.at(x, z), town = true, along = null) => { if (y === null || y === undefined || !Number.isFinite(y)) return false; if (town) { const k = site.at(x, z); if (k < 0 || site.solid[k / 4] || site.data[k + 3] > 120) return false; for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const q = HT.at(x + a * 0.8, z + b * 0.8); if (q === null || Math.abs(q - y) > 0.16) return false; } }
    if (!free(x, y, z, r)) return false; const h = h2(x, z); out.push([x, y, z, r, along === null ? h * 6.283 : along + (h - 0.5) * 0.5 + (h > 0.5 ? Math.PI : 0), Math.floor(h2(z, x) * 4), along === null ? 1 : 0.58 + 0.2 * h2(x, r)]); return true; };   // along = thrown off the plough: a long low bank beside its way
  for (const d of T.shopFronts) { const n = [d.n[0], d.n[2] ?? d.n[1]], mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[2] + d.b[2]) / 2, W = Math.hypot(d.a[0] - d.b[0], d.a[2] - d.b[2]) / 2, h = h2(mx, mz), sd = h > 0.5 ? 1 : -1; for (const s of [sd, -sd]) if (put(mx + n[0] * 2.25 - n[1] * s * (W + 0.1), mz + n[1] * 2.25 + n[0] * s * (W + 0.1), 0.42 + 0.3 * h2(mz, s))) break; }
  for (const [hw, pts] of CLEAR) for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; for (let s = 4 + 6 * h2(ax, bz); s < L - 2; s += 9 + 9 * h2(s, az)) { const r = 0.5 + 0.42 * h2(az, s), sd = h2(s, ax) > 0.5 ? 1 : -1; for (const q of [sd, -sd]) { const o = (hw + 0.45 + r * 0.75) * q; if (put(ax + ux * s - uz * o, az + uz * s + ux * o, r, undefined, true, Math.atan2(-uz, ux))) break; } } }
  for (const d of doors.slice(0, T.houseDoors.length)) { const h = h2(d[0] * 1.7, d[1]); if (h > 0.55) continue; const sd = h > 0.27 ? 1 : -1; for (const s of [sd, -sd]) if (put(d[0] + d[2] * 1.5 - d[3] * s * 1.3, d[1] + d[3] * 1.5 + d[2] * s * 1.3, 0.3 + 0.2 * h2(d[1], d[0]))) break; }
  for (const [x, z, r] of [[148.6, 174.6, 0.8], [139.2, 176.0, 0.6], [157.0, 177.4, 0.9], [150.0, 190.0, 0.7], [156.4, 169.4, 0.7]]) put(x, z, r, 3.72, false);
  for (let x = -652; x < -512; x += 11 + 7 * h2(x, 3)) { const sd = h2(x, 9) > 0.5 ? 1 : -1; for (const s of [sd, -sd]) if (put(x, -400 + s * (2.1 + 0.3 * h2(x, 1)), 0.5 + 0.4 * h2(x, 5), 49, false, 0)) break; }
  return out;
}
export function makeHeaps(THREE, scene, list, U) {
  const HU = { uHp: { value: 0 }, uHd: { value: 0 } }, mat = new THREE.MeshLambertMaterial({ color: 0xffffff }); mat.defines = { SN_OFF: 1 };
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, HU, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uHp; uniform vec4 snA; varying vec3 vHw; varying float vHy;')
      .replace('#include <begin_vertex>', 'float hk = clamp(uHp * 9.0, 0.0, 1.25); vec3 transformed = vec3(position.x * sqrt(hk), position.y * hk - 0.03 + snA.x * 0.7, position.z * sqrt(hk)); vHy = position.y; vHw = (instanceMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHd; varying vec3 vHw; varying float vHy;')
      .replace('#include <lights_lambert_fragment>', `{ float g = snv(vHw.xz * 5.0 + vHw.y * 7.0), dirt = clamp(uHd * (0.35 + 0.7 * g + 0.35 * (1.0 - smoothstep(0.0, 0.2, vHy))) + 0.05 * g, 0.0, 0.92); diffuseColor.rgb = snWhite(vHw + vec3(vHw.y, 0.0, vHw.y), dirt); normal = normalize(normal + mat3(viewMatrix) * vec3(snv(vHw.xz * 9.0) - 0.5, 0.0, snv(vHw.zx * 9.0 + 4.0) - 0.5) * 0.55); diffuseColor.rgb *= 1.0 - 0.5 * uHd * step(0.95, snh(floor(vHw.xz * 40.0) + floor(vHw.y * 40.0) * vec2(3.7, 7.3))); }                 // road grit in it, more as it shrinks
        #include <lights_lambert_fragment>`); };
  mat.customProgramCacheKey = () => 'snowheap2';
  const shape = k => { const r = rng(977 + k * 131), p = [], nn = [], N = 14, R = [[1.04, 0], [0.96, 0.11], [0.82, 0.25], [0.6, 0.38], [0.32, 0.46], [0, 0.48]], a0 = r() * 6, H = (x, z) => 0.1 * Math.sin(x * 4.3 + k * 2) * Math.cos(z * 5.1 + k) + 0.05 * Math.sin(x * 11 + z * 9 + k), top = R.length - 1;
    const ring = R.map(([q, y], j) => Array.from({ length: N }, (_, i) => { const a = i / N * 6.283 + (j % 2) * 0.2, w = 1 + 0.16 * Math.sin(a * 2 + a0) + 0.08 * Math.sin(a * 5 + a0 * 3), b = q * w, x = Math.cos(a) * b, z = Math.sin(a) * b * 0.8; return [x, j ? Math.max(0, y + H(x, z) * (j > 1 ? 1 : 0.4) + (r() - 0.5) * 0.055) : 0, z]; })); for (const e of ring[top]) { e[0] = ring[top][0][0]; e[1] = ring[top][0][1]; e[2] = ring[top][0][2]; }
    const nrm = (j, i) => { const l = ring[j][(i + N - 1) % N], q = ring[j][(i + 1) % N], u = ring[Math.min(top, j + 1)][i], d = ring[Math.max(0, j - 1)][i], a = [q[0] - l[0], q[1] - l[1], q[2] - l[2]], b = [u[0] - d[0], u[1] - d[1], u[2] - d[2]], n = j === top ? [0, 1, 0] : [a[2] * b[1] - a[1] * b[2], a[0] * b[2] - a[2] * b[0], a[1] * b[0] - a[0] * b[1]], L = Math.hypot(...n) || 1, s = n[1] < 0 ? -1 : 1; return n.map(e => e / L * s); };
    for (let j = 0; j < top; j++) for (let i = 0; i < N; i++) { const i1 = (i + 1) % N; for (const [J, I] of [[j, i], [j + 1, i], [j + 1, i1], [j, i], [j + 1, i1], [j, i1]]) { p.push(...ring[J][I]); nn.push(...nrm(J, I)); } }
    const tri = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...n) || 1; p.push(...a, ...b, ...c); for (let e = 0; e < 3; e++) nn.push(n[0] / L, n[1] / L, n[2] / L); };
    for (let c = 0; c < 22; c++) { const a = r() * 6.283, on = c < 13, q = on ? 0.85 * Math.sqrt(r()) : 1 + 0.35 * r(), s = on ? 0.045 + 0.075 * r() : 0.025 + 0.045 * r(), x = Math.cos(a) * q, z = Math.sin(a) * q * 0.8, y = on ? 0.44 * Math.pow(1 - q * q, 0.55) + H(x, z) - 0.02 : s * 0.4, t = r() * 6, M = 5;                 // lumps off the shovel, half sunk in it or rolled off its foot
      const e = Array.from({ length: M }, (_, i) => { const b = t + i / M * 6.283, w = s * (0.75 + 0.5 * r()); return [x + Math.cos(b) * w, y + (r() - 0.5) * s * 0.4, z + Math.sin(b) * w]; }), up = [x + (r() - 0.5) * s * 0.6, y + s * (0.6 + 0.4 * r()), z + (r() - 0.5) * s * 0.6], dn = [x, y - s * 0.7, z]; for (let i = 0; i < M; i++) { const f = e[i], g = e[(i + 1) % M]; tri(f, up, g); tri(f, g, dn); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); return g; };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), ims = [];
  for (let k = 0; k < 4; k++) { const L = list.filter(h => h[5] === k); if (!L.length) continue; const im = new THREE.InstancedMesh(shape(k), mat, L.length); L.forEach((h, i) => im.setMatrixAt(i, m4.compose(v.set(h[0], h[1], h[2]), q.setFromAxisAngle(Y, h[4]), s.set(h[3], 0.5 + h[3] * 0.85, h[3] * (h[6] ?? 1))))); im.receiveShadow = true; im.matrixAutoUpdate = false; im.name = 'snow heaps'; im.visible = false; im.userData.town = 0; im.computeBoundingSphere(); scene.add(im); ims.push(im); }
  return { list, ims, update(hp, dirt, grow) { const on = hp > 0.006; for (const m of ims) m.visible = on; HU.uHp.value = hp; HU.uHd.value = dirt; } };
}
