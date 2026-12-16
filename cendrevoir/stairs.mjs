// Cendrevoir: the stair turret of Saint-Val, inside and out (plan.mjs turretStair; colliders in church.mjs).
// Outside: an octagonal sandstone turret bonded into the tower's north face, rising past the belfry to the gallery, its
// cornice and a glazed-tile cone; slit windows up its north faces; a plain door at the foot facing west (open: the tower
// is open to visitors) and one at the top onto the gallery through a gap in the parapet. Inside: the bare stone shaft,
// a newel post, and 203 solid stone steps (19.7 cm, 16 a turn) winding up round it, each a wedge from the newel to the
// wall, the treads worn paler along the walking line; light from the slits, darker down the shaft. Own meshes (not in
// the town's triangle budget): the outside in the town's sandstone and glaze, the inside unlit with its light baked.
import { turretStair, CHURCH } from './plan.mjs';

export function makeStairs(THREE, scene, M, uvOf, TILE) {
  const S = turretStair(CHURCH), { x: X, z: Z, R, n, ao, ai, newel, top, door, doorTop, steps, thick, roof } = S;
  const ri = ai / Math.cos(Math.PI / n);
  const out = { p: [], n: [], u: [], c: [] }, inn = { p: [], n: [], u: [], c: [] }, rf = { p: [], n: [], u: [], c: [] };
  const P = (r, a, y) => [X + r * Math.cos(a), y, Z + r * Math.sin(a)];
  // one flat triangle, wound to face `face`; uv from world position like the town (uvOf / TILE)
  const tri = (B, a, b, c, col, face, tile) => {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l; if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
    for (const v of [a, b, c]) { B.p.push(...v); B.n.push(nx, ny, nz); const [s, t] = uvOf(v, nx, ny, nz); B.u.push(s / tile, t / tile); B.c.push(...(typeof col === 'function' ? col(v) : col)); }
  };
  const quad = (B, a, b, c, d, col, face, tile) => { tri(B, a, b, c, col, face, tile); tri(B, a, c, d, col, face, tile); };
  const facetA = k => 2 * Math.PI * k / n, half = Math.PI / n;
  const doorOf = am => [door, doorTop].find(d => Math.abs(Math.atan2(Math.sin(d.a - am), Math.cos(d.a - am))) < 0.1);
  // ---- a wall facet (outer or inner) with its door hole: rectangles round the hole; u along the facet (-1..1 of its half)
  function facet(B, r, k, y0, y1, col, inward, tile) {
    const am = facetA(k), a0 = am - half, a1 = am + half, nrm = [Math.cos(am) * (inward ? -1 : 1), 0, Math.sin(am) * (inward ? -1 : 1)];
    const A0 = P(r, a0, 0), A1 = P(r, a1, 0), at = (f, y) => [A0[0] + (A1[0] - A0[0]) * f, y, A0[2] + (A1[2] - A0[2]) * f];
    const L = Math.hypot(A1[0] - A0[0], A1[2] - A0[2]), d = doorOf(am);
    if (!d) { quad(B, at(0, y0), at(0, y1), at(1, y1), at(1, y0), col, nrm, tile); return; }
    const f0 = 0.5 - d.w / 2 / L, f1 = 0.5 + d.w / 2 / L;
    quad(B, at(0, y0), at(0, y1), at(f0, y1), at(f0, y0), col, nrm, tile); quad(B, at(f1, y0), at(f1, y1), at(1, y1), at(1, y0), col, nrm, tile);
    quad(B, at(f0, d.y1), at(f0, y1), at(f1, y1), at(f1, d.y1), col, nrm, tile);
    if (d.y0 > y0) quad(B, at(f0, y0), at(f0, d.y0), at(f1, d.y0), at(f1, y0), col, nrm, tile);
  }
  // ======================================================================== outside (lit sandstone, glaze cone)
  const tint = k => [k, k * 0.985, k * 0.97], cW = tint(1), cT = tint(1.08), cD = tint(0.62);
  for (let k = 0; k < n; k++) facet(out, R, k, -0.3, top, cW, false, TILE.sandstone || 4);
  // door reveals through the wall (jambs, lintel soffit, sill), dark stone surrounds on the outer face
  for (const d of [door, doorTop]) {
    const am = d.a, cs = Math.cos(am), sn = Math.sin(am), tx = -sn, tz = cs, hw = d.w / 2;
    const at = (r, s, y) => [X + cs * r + tx * s, y, Z + sn * r + tz * s];
    for (const s of [-1, 1]) quad(out, at(ai, s * hw, d.y0), at(ao, s * hw, d.y0), at(ao, s * hw, d.y1), at(ai, s * hw, d.y1), cD, [-tx * s, 0, -tz * s], TILE.sandstone || 4);
    quad(out, at(ai, -hw, d.y1), at(ao, -hw, d.y1), at(ao, hw, d.y1), at(ai, hw, d.y1), cD, [0, -1, 0], TILE.sandstone || 4);
    if (d.y0 > 0.1) quad(out, at(ai, -hw, d.y0), at(ao + 0.04, -hw, d.y0), at(ao + 0.04, hw, d.y0), at(ai, hw, d.y0), cT, [0, 1, 0], TILE.sandstone || 4);
    const ro = ao + 0.06, sw = 0.16;                                     // the dressed surround: jambs and a lintel standing 6 cm proud
    for (const s of [-1, 1]) { const s0 = s * hw, s1 = s * (hw + sw);
      quad(out, at(ro, s0, d.y0), at(ro, s0, d.y1 + sw), at(ro, s1, d.y1 + sw), at(ro, s1, d.y0), cT, [cs, 0, sn], TILE.sandstone || 4);
      quad(out, at(ao, s1, d.y0), at(ro, s1, d.y0), at(ro, s1, d.y1 + sw), at(ao, s1, d.y1 + sw), cT, [tx * s, 0, tz * s], TILE.sandstone || 4); }
    quad(out, at(ro, -hw, d.y1), at(ro, -hw, d.y1 + sw), at(ro, hw, d.y1 + sw), at(ro, hw, d.y1), cT, [cs, 0, sn], TILE.sandstone || 4);
    quad(out, at(ao, -hw - sw, d.y1 + sw), at(ro, -hw - sw, d.y1 + sw), at(ro, hw + sw, d.y1 + sw), at(ao, hw + sw, d.y1 + sw), cT, [0, 1, 0], TILE.sandstone || 4);
  }
  // slit windows up the north faces (dark glass set in the wall)
  for (const k of [5, 6, 7]) { const am = facetA(k), cs = Math.cos(am), sn = Math.sin(am), ra = ao + 0.012;
    for (let y = 3.0 + k * 0.6; y < top - 2; y += 3.6) { const ex = X + ra * cs, ez = Z + ra * sn;
      quad(out, [ex - sn * 0.09, y, ez + cs * 0.09], [ex - sn * 0.09, y + 0.8, ez + cs * 0.09], [ex + sn * 0.09, y + 0.8, ez - cs * 0.09], [ex + sn * 0.09, y, ez - cs * 0.09], [0.16, 0.17, 0.19], [cs, 0, sn], 1); } }
  // cornice band under the cone, and the cone
  const P8 = (r, y, a) => P(r, a, y);
  for (let k = 0; k < n; k++) { const am = facetA(k), a0 = am - half, a1 = am + half, ro = R + 0.14;
    quad(out, P8(ro, top - 0.32, a0), P8(ro, top, a0), P8(ro, top, a1), P8(ro, top - 0.32, a1), cT, [Math.cos(am), 0, Math.sin(am)], TILE.sandstone || 4);
    quad(out, P8(R, top - 0.32, a0), P8(ro, top - 0.32, a0), P8(ro, top - 0.32, a1), P8(R, top - 0.32, a1), cT, [0, -1, 0], TILE.sandstone || 4);
    quad(out, P8(R, top, a0), P8(ro, top, a0), P8(ro, top, a1), P8(R, top, a1), cT, [0, 1, 0], TILE.sandstone || 4);
    tri(rf, P8(ro + 0.06, top, a0), P8(0, top + roof, 0), P8(ro + 0.06, top, a1), [1, 1, 1], [Math.cos(am), 0.5, Math.sin(am)], TILE.glaze || 3.75);
    quad(rf, P8(ro + 0.06, top, a0), P8(ro + 0.06, top, a1), P8(R, top + 0.02, a1), P8(R, top + 0.02, a0), [0.6, 0.6, 0.6], [0, -1, 0], TILE.glaze || 3.75);
  }
  // ======================================================================== inside (unlit, light baked: slits, the doors, dark low down)
  const slitY = []; for (const k of [5, 6, 7]) for (let y = 3.0 + k * 0.6; y < top - 2; y += 3.6) slitY.push([facetA(k), y + 0.4]);
  const shade = v => {                                                    // light at a point: the slits near it, the two doors, a dim fill
    const a = Math.atan2(v[2] - Z, v[0] - X); let L = 0.018 + 0.02 * Math.min(1, v[1] / 30);
    for (const [sa, sy] of slitY) { const dy = v[1] - sy, da = Math.abs(Math.atan2(Math.sin(a - sa), Math.cos(a - sa))); L += 0.085 * Math.exp(-(dy * dy) / 2.0) * (0.45 + 0.55 * Math.cos(Math.min(da, Math.PI)) ** 2); }
    for (const d of [door, doorTop]) { const dy = v[1] - (d.y0 + 1.1), da = Math.abs(Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a))); L += 0.45 * Math.exp(-(dy * dy) / 3) * (0.35 + 0.65 * Math.cos(da / 2) ** 2); }
    L = Math.min(0.7, L); return [L, L * 0.97, L * 0.92];
  };
  const TI = TILE.i_ashlar || 4;
  for (let k = 0; k < n; k++) {                                           // the shaft, in 2 m lifts so the light can change up it
    for (let y = 0; y < top - 0.3; y += 2) facetLift(k, y, Math.min(top - 0.3, y + 2));
  }
  function facetLift(k, y0, y1) {
    const am = facetA(k), d = doorOf(am);
    // inner face, wound inward; the door hole only in the lifts it crosses
    const nrm = [-Math.cos(am), 0, -Math.sin(am)], A0 = P(ri, am - half, 0), A1 = P(ri, am + half, 0), at = (f, y) => [A0[0] + (A1[0] - A0[0]) * f, y, A0[2] + (A1[2] - A0[2]) * f];
    const L = Math.hypot(A1[0] - A0[0], A1[2] - A0[2]);
    if (!d || y1 <= d.y0 || y0 >= d.y1) { quad(inn, at(0, y0), at(0, y1), at(1, y1), at(1, y0), shade, nrm, TI); return; }
    const f0 = 0.5 - d.w / 2 / L, f1 = 0.5 + d.w / 2 / L, ya = Math.max(y0, d.y0), yb = Math.min(y1, d.y1);
    quad(inn, at(0, y0), at(0, y1), at(f0, y1), at(f0, y0), shade, nrm, TI); quad(inn, at(f1, y0), at(f1, y1), at(1, y1), at(1, y0), shade, nrm, TI);
    if (yb < y1) quad(inn, at(f0, yb), at(f0, y1), at(f1, y1), at(f1, yb), shade, nrm, TI);
    if (ya > y0) quad(inn, at(f0, y0), at(f0, ya), at(f1, ya), at(f1, y0), shade, nrm, TI);
  }
  // inner slit reveals (dark) so the windows read from inside too
  for (const [sa, sy] of slitY) { const cs = Math.cos(sa), sn = Math.sin(sa), ex = X + (ai - 0.01) * cs, ez = Z + (ai - 0.01) * sn;
    quad(inn, [ex - sn * 0.13, sy - 0.45, ez + cs * 0.13], [ex - sn * 0.13, sy + 0.45, ez + cs * 0.13], [ex + sn * 0.13, sy + 0.45, ez - cs * 0.13], [ex + sn * 0.13, sy - 0.45, ez - cs * 0.13], [0.9, 0.92, 0.95], [-cs, 0, -sn], 1); }
  // floor and ceiling
  for (let k = 0; k < n; k++) { const a0 = facetA(k) - half, a1 = facetA(k) + half;
    tri(inn, [X, 0.002, Z], P(ri, a0, 0.002), P(ri, a1, 0.002), shade, [0, 1, 0], TILE.i_flags || 2);
    tri(inn, [X, top - 0.3, Z], P(ri, a0, top - 0.3), P(ri, a1, top - 0.3), v => shade(v).map(c => c * 0.7), [0, -1, 0], TI); }
  // newel post (octagonal)
  for (let k = 0; k < 8; k++) { const a0 = 2 * Math.PI * k / 8, a1 = 2 * Math.PI * (k + 1) / 8, am = (a0 + a1) / 2;
    for (let y = 0; y < top - 0.3; y += 4) quad(inn, P(newel, a0, y), P(newel, a0, Math.min(top - 0.3, y + 4)), P(newel, a1, Math.min(top - 0.3, y + 4)), P(newel, a1, y), shade, [Math.cos(am), 0, Math.sin(am)], TI); }
  // the steps: stone wedges from the newel to the wall (the outer edge follows the octagon), worn along the walking line
  const rOct = a => { const k = Math.round(a / (2 * half)), d = a - k * 2 * half; return ai / Math.cos(d); };
  const hsh = i => { const s = Math.sin(i * 127.1) * 43758.5; return s - Math.floor(s); };
  steps.forEach((st, i) => {
    const a0 = st.a - S.da / 2, a1 = st.a + S.da / 2, am = st.a, y = st.y, yb = y - thick, k = 0.92 + 0.12 * hsh(i);
    const o0 = P(rOct(a0), a0, y), om = P(rOct(am), am, y), o1 = P(rOct(a1), a1, y), n0 = P(newel, a0, y), n1 = P(newel, a1, y);
    const wm = P((newel + ai) * 0.55, am, y);                             // the worn walking line: paler, polished
    const top = v => { const L = shade(v), w = 1 - Math.min(1, Math.hypot(v[0] - wm[0], v[2] - wm[2]) / 0.45); return L.map(c => c * k * (1 + 0.25 * w)); };
    tri(inn, n0, o0, wm, top, [0, 1, 0], TI); tri(inn, o0, om, wm, top, [0, 1, 0], TI); tri(inn, om, o1, wm, top, [0, 1, 0], TI); tri(inn, o1, n1, wm, top, [0, 1, 0], TI); tri(inn, n1, n0, wm, top, [0, 1, 0], TI);
    const dn = v => [v[0], yb, v[2]], under = v => shade(v).map(c => c * 0.5 * k);
    tri(inn, dn(n0), dn(o0), dn(om), under, [0, -1, 0], TI); tri(inn, dn(n0), dn(om), dn(n1), under, [0, -1, 0], TI); tri(inn, dn(n1), dn(om), dn(o1), under, [0, -1, 0], TI);
    const fr = [-Math.sin(a0) * -1, 0, Math.cos(a0) * -1], bk = [-Math.sin(a1), 0, Math.cos(a1)];
    const riser = v => shade(v).map(c => c * 0.8 * k);
    quad(inn, dn(n0), n0, o0, dn(o0), riser, fr, TI); quad(inn, dn(n1), n1, o1, dn(o1), riser, bk, TI);
  });
  // ======================================================================== meshes
  const mk = (B, mat, shadow) => { const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = shadow; scene.add(m); return m; };
  const outer = mk(out, M.sandstone, true), cone = mk(rf, M.glaze, true), inner = mk(inn, M.i_ashlar, false);
  return { outer, cone, inner, S, tris: (out.p.length + rf.p.length + inn.p.length) / 9 };
}
