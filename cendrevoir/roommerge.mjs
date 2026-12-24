// Cendrevoir: a ground-floor room in one draw. Each room was up to nine meshes (plain, oak, plaster, tiles, boards ...), each with
// its own copy of a material: five to seven rooms seen through their windows cost fifty draws. Their small canvases are the
// layers of one array texture here, the layer rides with every corner, and the room is one indexed mesh: same texels, same
// baked light, same sun patches and lamps (sunpatch.mjs and homelight.mjs patch the copies first, this takes their shader on).
// Left as they are: pictures and mirrors (their own shaders), menu boards (a large canvas), the rooms other modules hold on to.
// The corners that two triangles share are kept once, the normals (nothing lights these) not at all, and colours and texture
// places live on the GPU only: only the places are still in memory, for whoever asks where a table top is.
const PX = 64, KEEP = new Set(['moulin', 'hv-eglise', 'grange']), NOT = new Set(['i_mirror', 'i_art', 'i_menu', 'i_stain']);

// triangles a b c, a c d (whichever corner they turn on) as four corners and six indices; pure, for the tests.
// L = [{ p, u, c, l }]: places, texture places, colours of loose triangles, and their layer
export function weld(L, half) {
  let n = 0; for (const b of L) n += b.p.length / 3; const P = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Uint16Array(n * 4), I = new Uint32Array(n); let v = 0, k = 0;
  const M = [-1, -1, -1];
  for (const { p, u, c, l } of L) { const N = p.length / 3, ly = half(l);
    const same = (i, j) => p[i * 3] === p[j * 3] && p[i * 3 + 1] === p[j * 3 + 1] && p[i * 3 + 2] === p[j * 3 + 2] && u[i * 2] === u[j * 2] && u[i * 2 + 1] === u[j * 2 + 1] && c[i * 3] === c[j * 3] && c[i * 3 + 1] === c[j * 3 + 1] && c[i * 3 + 2] === c[j * 3 + 2];
    const put = i => { P[v * 3] = p[i * 3]; P[v * 3 + 1] = p[i * 3 + 1]; P[v * 3 + 2] = p[i * 3 + 2]; U[v * 2] = u[i * 2]; U[v * 2 + 1] = u[i * 2 + 1]; C[v * 4] = half(c[i * 3]); C[v * 4 + 1] = half(c[i * 3 + 1]); C[v * 4 + 2] = half(c[i * 3 + 2]); C[v * 4 + 3] = ly; return v++; };
    for (let i = 0; i < N; i += 3) { const near = i > 0;   // a corner of the triangle before is not made again
      const a = [0, 0, 0]; for (let j = 0; j < 3; j++) { let f = -1; if (near) for (let q = 0; q < 3; q++) if (same(i + j, i - 3 + q)) { f = M[q]; break; } a[j] = f < 0 ? put(i + j) : f; }
      M[0] = I[k++] = a[0]; M[1] = I[k++] = a[1]; M[2] = I[k++] = a[2]; } }
  return { P: P.slice(0, v * 3), U: U.slice(0, v * 2), C: C.slice(0, v * 4), I: v < 65536 ? Uint16Array.from(I) : I, n: v };
}
export function mergeRooms(THREE, scene, { M, T, SHOPLIT, ICULL }) {
  const t0 = performance.now(), maps = [], layer = m => { let i = maps.indexOf(m); if (i < 0) { i = maps.length; maps.push(m); } return i + 1; }, oak = M.i_oak.map, half = THREE.DataUtils.toHalfFloat, byM = new Map(SHOPLIT.map(e => [e.m, e])), uRoom = { value: null }, S = { rooms: 0, was: 0, tris: 0, corners: 0, ms: 0 }, gone = new Set(); layer(oak);                     // oak is layer 1: sunpatch.mjs asks for it
  const free = a => a.onUpload(function () { this.array = null; });
  for (const [chunk, e] of ICULL) { const id = chunk.slice(3); if (KEEP.has(id)) continue;
    const L = e.m.filter(m => { const q = byM.get(m.material), t = m.material.map; return q && !NOT.has(q.mat) && m.material.isMeshBasicMaterial && !m.material.transparent && (!t || t.image.width === t.image.height && t.image.width <= PX && PX % t.image.width === 0) && !m.geometry.index; }); if (L.length < 2) continue;
    const w = weld(L.map(m => { const a = m.geometry.attributes; return { p: a.position.array, u: a.uv.array, c: a.color.array, l: m.material.map ? layer(m.material.map) : 0 }; }), half);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(w.P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(w.U, 2)); g.setAttribute('aCL', new THREE.Float16BufferAttribute(w.C, 4)); g.setIndex(new THREE.BufferAttribute(w.I, 1)); g.computeBoundingSphere(); free(g.attributes.uv); free(g.attributes.aCL);
    // the plain copy leads: its colour is the room's light, whoever dims it dims the room
    const lead = byM.get((L.find(m => !m.material.map) ?? L[0]).material), mat = roomMat(THREE, lead.m, oak, uRoom);
    const m = new THREE.Mesh(g, mat); m.userData.town = 1; m.userData.chunk = chunk; m.castShadow = m.receiveShadow = false; m.matrixAutoUpdate = false; m.updateMatrix(); m.name = 'room';
    const out = new Set(L); e.m = [m, ...e.m.filter(q => !out.has(q))]; scene.add(m); S.rooms++; S.was += L.length; S.tris += w.I.length / 3; S.corners += w.n;
    for (const q of L) { scene.remove(q); const l = byM.get(q.material); T.parts.delete(l.mat + '|' + chunk); q.geometry.dispose(); if (l !== lead) gone.add(l); } }
  { const N = maps.length + 1, D = new Uint8Array(PX * PX * 4 * N); D.fill(255, 0, PX * PX * 4);                     // layer 0 is white: painted things
    maps.forEach((t, i) => { const s = t.image.width, d = t.image.getContext('2d').getImageData(0, 0, s, s).data, f = PX / s, o = (i + 1) * PX * PX * 4; for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) { const a = (((PX - 1 - y) / f | 0) * s + (x / f | 0)) * 4, b = o + (y * PX + x) * 4; D[b] = d[a]; D[b + 1] = d[a + 1]; D[b + 2] = d[a + 2]; D[b + 3] = 255; } });
    const t = new THREE.DataArrayTexture(D, PX, PX, N); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = oak.anisotropy; t.needsUpdate = true; uRoom.value = t; }
  for (let i = SHOPLIT.length; i--;) if (gone.has(SHOPLIT[i])) SHOPLIT.splice(i, 1);
  S.ms = performance.now() - t0; return S;
}
// (a function of its own: a closure made beside the lists of old meshes would keep them all in memory)
function roomMat(THREE, src, oak, uRoom) {
  const mat = new THREE.MeshBasicMaterial({ map: oak, vertexColors: true }), own = Object.prototype.hasOwnProperty.call(src, 'onBeforeCompile'); mat.color = src.color; mat.name = 'room';
    mat.onBeforeCompile = (sh, r) => { if (own) src.onBeforeCompile(sh, r); sh.uniforms.uRoom = uRoom;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCL; flat varying float vLy;').replace('#include <color_vertex>', 'vColor = aCL.rgb; vLy = aCL.a;');
      sh.fragmentShader = '#define ROOMS\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uRoom; flat varying float vLy;').replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = texture(uRoom, vec3(vMapUv, vLy)); diffuseColor *= sampledDiffuseColor;'); };
    const key = 'room1' + (own ? src.customProgramCacheKey() : ''); mat.customProgramCacheKey = () => key; return mat;
}
