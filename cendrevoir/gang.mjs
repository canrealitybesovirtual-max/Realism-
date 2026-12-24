// Cendrevoir: small fixtures drawn together (part of sight.mjs). Two hundred kinds of small still things (gutters, cowls, pots,
// cigarette ends, nest boxes, bell pushes, trunks of nine kinds of plane tree ...) were a draw each, most of them under a hundred
// triangles, though all of a dozen looks between them. Whatever is plain (no shader of its own, or one that only asks where in the
// world it is) and stands still is copied out here, corner by corner in its place in the world, into one mesh a look: one draw,
// of the runs of triangles in sight. The things themselves stay in the scene as they were, for rays, seasons and shadows; one that
// changes (a kicked apple, the pots taken in for the winter) is drawn by itself again at once and copied anew when it has been
// still for a while. One that keeps changing is left alone for good.
const PLAIN = /^(\|wet[\d.]+(true|false))?(\|cl)?$/, CAP = 40e3;

// one source's corners in the world: normals as the shader makes them (inverse transpose for a stretched copy), colour x material x copy
export function copyOut(THREE, o, out) {
  const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, K = o.material.vertexColors ? g.attributes.color : null, n = P.count, m = new THREE.Matrix4(), e = m.elements, one = o.isInstancedMesh ? o.instanceMatrix.count : 1, mc = o.material.color;
  for (let i = 0, v = 0; i < one; i++) { const on = !o.isInstancedMesh || i < o.count; if (o.isInstancedMesh) { m.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
    const s0 = e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1, s1 = e[4] * e[4] + e[5] * e[5] + e[6] * e[6] || 1, s2 = e[8] * e[8] + e[9] * e[9] + e[10] * e[10] || 1, C = o.instanceColor && on ? o.instanceColor.array : null, r = mc.r * (C ? C[i * 3] : 1), G = mc.g * (C ? C[i * 3 + 1] : 1), b = mc.b * (C ? C[i * 3 + 2] : 1);
    for (let j = 0; j < n; j++, v++) { const x = P.getX(j), y = P.getY(j), z = P.getZ(j), k = v * 3, q = v * 4; if (!on) { out.p[k] = out.p[k + 1] = out.p[k + 2] = 0; continue; }
      out.p[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; out.p[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; out.p[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = N.getX(j) / s0, ny = N.getY(j) / s1, nz = N.getZ(j) / s2, X = e[0] * nx + e[4] * ny + e[8] * nz, Y = e[1] * nx + e[5] * ny + e[9] * nz, Z = e[2] * nx + e[6] * ny + e[10] * nz, l = 32767 / (Math.hypot(X, Y, Z) || 1); out.n[q] = X * l; out.n[q + 1] = Y * l; out.n[q + 2] = Z * l;
      out.c[q] = THREE.DataUtils.toHalfFloat(r * (K ? K.getX(j) : 1)); out.c[q + 1] = THREE.DataUtils.toHalfFloat(G * (K ? K.getY(j) : 1)); out.c[q + 2] = THREE.DataUtils.toHalfFloat(b * (K ? K.getZ(j) : 1)); out.c[q + 3] = 15360;
      if (out.u) { out.u[v * 2] = U.getX(j); out.u[v * 2 + 1] = U.getY(j); } } }
}
// S = sight.mjs's own: { ents, drop, bounds, version, moved, split, unseen, gl, multi }
export function makeGangs(THREE, scene, S) {
  const A = { list: [], n: 0, tris: 0, ms: 0, dirty: 0 }, H = [], own = THREE.Material.prototype.customProgramCacheKey, keyOf = m => m.customProgramCacheKey === own && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile ? '' : String(m.customProgramCacheKey());
  let turn = 0;
  // what two things must share to be drawn as one (null: not for here)
  function look(o) {
    const m = o.material, g = o.geometry, a = g?.attributes; if (!o.isMesh || Array.isArray(m) || !(m.isMeshLambertMaterial || m.isMeshPhongMaterial) || !a?.position || !a.normal || o.isSkinnedMesh || g.isInstancedBufferGeometry || o.children.length || o.userData.steady || o.userData.leaf || o.renderOrder || !o.frustumCulled || o.matrixWorld.determinant() <= 0) return null;
    if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || g.groups.length || g.drawRange.start || g.drawRange.count !== Infinity || g.morphAttributes.position || a.position.count * (o.isInstancedMesh ? o.instanceMatrix.count : 1) > CAP) return null;
    if (m.transparent || m.alphaTest || !m.depthWrite || !m.depthTest || !m.visible || !m.fog || m.blending !== THREE.NormalBlending || m.polygonOffset || m.wireframe || m.opacity < 1 || m.emissiveMap || m.normalMap || m.bumpMap || m.aoMap || m.lightMap || m.envMap || m.alphaMap || m.specularMap || (m.vertexColors && a.color?.itemSize !== 3) || (m.map && !a.uv)) return null; const k = keyOf(m); if (!PLAIN.test(k)) return null;
    for (const q in a) if (a[q].isInstancedBufferAttribute) return null;
    return [m.type, m.map?.id ?? '-', m.side, m.flatShading, o.receiveShadow, m.emissive.getHex(), m.emissiveIntensity, m.toneMapped, m.isMeshPhongMaterial ? m.specular.getHex() + ',' + m.shininess : '', JSON.stringify(m.defines ?? 0), k].join('|');
  }
  function build(ents) {
    const t0 = performance.now(), by = new Map(); for (const [o, e] of ents) { if (e.how !== 'box' || e.gang) continue; const k = look(o); if (k === null) continue; let L = by.get(k); if (!L) by.set(k, L = []); L.push(e); }
    for (const [key, L] of by) { if (L.length < 3) continue; const m0 = L[0].o.material; let nv = 0, ni = 0; const G = { key, src: [], px: null };
      for (const e of L) { const o = e.o, g = o.geometry, one = o.isInstancedMesh ? o.instanceMatrix.count : 1, s = { e, o, G, m: o.material, col: 0, v0: nv, i0: ni, nv: g.attributes.position.count * one, ni: (g.index ? g.index.count : g.attributes.position.count) * one, cells: null, in: false, late: true, ver: 0, calm: 0, bad: 0 }; nv += s.nv; ni += s.ni; G.src.push(s); e.gang = s; }
      const g = new THREE.BufferGeometry(); G.p = new Float32Array(nv * 3); G.n = new Int16Array(nv * 4); G.c = nv * 4; G.u = m0.map ? new Float32Array(nv * 2) : null; G.i = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
      g.setAttribute('position', new THREE.BufferAttribute(G.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(G.n, 4, true)); g.setAttribute('color', new THREE.Float16BufferAttribute(G.c, 4)); G.c = g.attributes.color.array; if (G.u) g.setAttribute('uv', new THREE.BufferAttribute(G.u, 2)); g.setIndex(new THREE.BufferAttribute(G.i, 1)); G.g = g;
      const m = m0.clone(); m.color.setRGB(1, 1, 1); m.vertexColors = true; m.onBeforeCompile = m0.onBeforeCompile; if (keyOf(m0)) { const k = keyOf(m0); m.customProgramCacheKey = () => k; } m.name = 'gang';
      const px = G.px = new THREE.Mesh(g, m); px.name = 'gang'; px.userData.proxy = 1; px.frustumCulled = false; px.visible = false; px.matrixAutoUpdate = px.matrixWorldAutoUpdate = false; px.receiveShadow = L[0].o.receiveShadow; px.castShadow = false; for (const s of G.src) fill(s, true);
      const n = G.src.reduce((q, s) => q + s.cells.length, 0) * 2 + 64; G.R = px.userData.R = { a: new Int32Array(n), b: new Int32Array(n), o: new Int32Array(n), n: 0 }; px.onAfterRender = S.rest; scene.add(px); A.list.push(G); A.n += L.length; A.tris += ni / 3; }
    A.ms = performance.now() - t0;
  }
  // (again) into its own stretch of the buffers, the triangles side by side by 16 m cell
  function fill(s, first) {
    const { e, o, G } = s, g = o.geometry, sub = (a, k) => a && a.subarray(s.v0 * k, (s.v0 + s.nv) * k); if (!first) S.bounds(e); if (!e.cells && !e.o.userData.chunk) S.split(e);
    copyOut(THREE, o, { p: sub(G.p, 3), n: sub(G.n, 4), c: sub(G.c, 4), u: sub(G.u, 2) });
    const n = g.attributes.position.count, ix = g.index, per = ix ? ix.count : n, src = e.cells, from = src && !o.isInstancedMesh ? e.px.geometry.index.array : null; let w = s.i0; s.cells = [];
    const cell = (c, inst) => ({ x0: c.x0, y0: c.y0, z0: c.z0, x1: c.x1, y1: c.y1, z1: c.z1, sz: c.sz, inst, on: false, i0: w, n: 0 });
    if (src) for (const c of src) { const q = cell(c, true); if (from) for (let i = c.i0; i < c.i0 + c.n; i++) G.i[w++] = s.v0 + from[i]; else for (const id of c.ids) for (let j = 0; j < per; j++) G.i[w++] = s.v0 + id * n + (ix ? ix.getX(j) : j); q.n = w - q.i0; s.cells.push(q); }
    else { const q = cell(e, !!o.isInstancedMesh); for (let i = 0, one = o.isInstancedMesh ? o.count : 1; i < one; i++) for (let j = 0; j < per; j++) G.i[w++] = s.v0 + i * n + (ix ? ix.getX(j) : j); q.n = w - q.i0; s.cells.push(q); }
    if (!first) for (const [a, k] of [[G.g.attributes.position, 3], [G.g.attributes.normal, 4], [G.g.attributes.color, 4], [G.g.attributes.uv, 2]]) if (a) { a.addUpdateRange(s.v0 * k, s.nv * k); a.needsUpdate = true; } if (!first) { G.g.index.addUpdateRange(s.i0, w - s.i0); G.g.index.needsUpdate = true; }
    S.drop(e); e.how = 'ghost'; e.hide = true; e.late = false; s.in = s.late = true; s.ver = S.version(o); s.col = tone(s); s.t = performance.now();
  }
  const tone = s => { const c = s.m.color, q = s.m.emissive; return c.r + c.g * 7 + c.b * 53 + (q.r + q.g * 3 + q.b * 5) * s.m.emissiveIntensity * 101; };
  function loose(s, now) { const e = s.e; s.in = false; if (now - s.t > 20e3) s.bad = 0; s.bad++; s.calm = now + 2500; e.how = 'box'; e.late = true; e.ver = S.version(s.o); S.bounds(e); e.live = 2; A.dirty++; }
  // every frame, before the look round: has any of them changed? One a frame is taken back in
  function check(now) { let done = turn++ % 8 !== 0;
    for (const G of A.list) for (const s of G.src) { if (s.bad > 4) continue; if (s.in) { if (s.o.material !== s.m || S.version(s.o) !== s.ver || S.moved(s.e) || tone(s) !== s.col) loose(s, now); }
      else if (S.version(s.o) !== s.e.ver || S.moved(s.e)) { s.calm = now + 2500; s.e.ver = S.version(s.o); S.bounds(s.e); s.e.live = 90; } else if (now > s.calm && !done) { done = true; if (look(s.o) === G.key && s.nv === s.o.geometry.attributes.position.count * (s.o.isInstancedMesh ? s.o.instanceMatrix.count : 1)) { s.m = s.o.material; fill(s, false); } else s.bad = 9; } } }
  return Object.assign(A, { build, check, look });
}
