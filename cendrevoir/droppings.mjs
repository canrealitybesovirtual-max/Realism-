// Cendrevoir: bird droppings where birds really sit. A spatter on the paving under some lamp lanterns (pigeons perch on
// the caps), along the quay parapet copings (pigeons and the odd gull sit there), on a few bench seats under the plane
// trees and on wharf bollards (the herons' posts), and a sprinkle on the squares where the pigeon flocks feed. Every
// spot is laid on the drawn surface (a ray down onto the town mesh, flat faces only). One instanced draw; a small
// atlas of four splats (chalky white, a grey-green core, the odd drip).
export function makeDroppings(THREE, scene, P) {
  const H = (a, b) => { const h = Math.sin(a * 127.13 + b * 311.71) * 43758.5453; return h - Math.floor(h); };
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const g = cv.getContext('2d');
  for (let c = 0; c < 4; c++) {
    const ox = c * 32 + 16, oy = 16, r = 6 + c;
    for (let k = 0; k < 14; k++) { const a = H(c, k) * 6.28, d = H(c, k + 50) * r, s = 1.5 + H(c, k + 90) * 3.2;   // chalky lobes
      g.fillStyle = `rgba(${236 - k},${234 - k},${226 - k},0.95)`; g.beginPath(); g.arc(ox + Math.cos(a) * d, oy + Math.sin(a) * d * 0.8, s, 0, 7); g.fill(); }
    for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? 'rgba(48,52,38,0.95)' : 'rgba(78,84,58,0.95)'; g.beginPath(); g.arc(ox + 1 + (H(c, k + 120) - 0.5) * 4, oy - 1 + (H(k, c + 120) - 0.5) * 3, 1.6 + c * 0.35, 0, 7); g.fill(); }                     // the dark core
    if (c === 1 || c === 3) for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(232,230,222,0.9)'; g.fillRect(ox + (k - 2) * 4 + H(c, k) * 2, oy + 8 + H(k, c) * 4, 1.5, 1.5); }   // splashes
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // the drawn surfaces: the town's merged meshes (instanced things skipped), a ray straight down
  const meshes = []; scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry?.attributes.position.count > 24 && !o.material?.transparent && o.visible) meshes.push(o); });
  const ray = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const surf = (x, z, top) => { o.set(x, top, z); ray.set(o, dn); ray.far = 6; const h = ray.intersectObjects(meshes, false)[0];
    if (!h || !h.face) return null; const ny = h.face.normal.clone().transformDirection(h.object.matrixWorld).y; return ny > 0.92 ? h.point.y : null; };
  const out = [], put = (x, y, z, s, seed) => out.push({ x, y: y + 0.004, z, s, rot: H(seed, 3) * 6.28, c: Math.floor(H(seed, 7) * 4) });
  // under lamp lanterns: some lamps, a few splats within 40 cm of the post
  P.LAMPS.forEach((l, i) => {
    if (l.kind === 'console' || l.kind === 'wall' || H(i, 1) > 0.42) return;
    const base = P.terrainY(l.p[0], l.p[1]), n = 3 + Math.floor(H(i, 2) * 5);
    for (let k = 0; k < n; k++) { const a = H(i, 10 + k) * 6.28, d = 0.16 + H(i, 20 + k) * 0.32, x = l.p[0] + Math.cos(a) * d, z = l.p[1] + Math.sin(a) * d, y = surf(x, z, base + 1.6);
      if (y != null && Math.abs(y - base) < 0.4) put(x, y, z, 0.05 + H(i, 30 + k) * 0.05, i * 13 + k); }
  });
  // the quay parapets: copings at |z| = wharf + half the parapet, a few per 10 m where they run
  const zc = P.CANAL.wharf + P.CANAL.parapetT / 2;
  for (const sd of [-1, 1]) for (let x = -108; x < 94; x += 2.3) {
    if (H(x, sd) > 0.3) continue;
    const xx = x + H(x, sd + 5) * 1.4, z = sd * (zc + (H(x, sd + 9) - 0.5) * 0.16), y = P.CANAL.parapetH;
    if (P.parapetRuns(sd).some(([a, b]) => xx > a + 0.1 && xx < b - 0.1)) put(xx, y, z, 0.045 + H(x, sd + 3) * 0.05, x * 7 + sd);
  }
  // bench seats (the middle slat, 0.4675 m up) and wharf bollard tops
  P.BENCHES.forEach((b, i) => {
    if (H(i, 41) > 0.24) return;
    const yaw = Math.atan2(-b.face[0], -b.face[1]), c = Math.cos(yaw), s = Math.sin(yaw), y0 = (b.y ?? 0) + 0.4675;
    for (let k = 0; k < 1 + Math.floor(H(i, 42) * 2); k++) { const lx = (H(i, 43 + k) - 0.5) * 1.4, lz = -0.02 + (H(i, 47 + k) - 0.5) * 0.06;
      put(b.p[0] + c * lx + s * lz, y0, b.p[1] - s * lx + c * lz, 0.04 + H(i, 49 + k) * 0.03, i * 17 + k); }
  });
  P.BOLLARDS.forEach((b, i) => { if (H(i, 61) < 0.3) put(b.p[0], b.y + 0.505, b.p[1], 0.06 + H(i, 62) * 0.03, i * 19); });
  // where the pigeon flocks feed (life.mjs): a sprinkle over each square
  for (const [id, n] of [['place-petrin', 26], ['place-marche', 22], ['cour-fontaine', 10]]) {
    const r = P.SPACES.find(q => q.id === id)?.rect; if (!r) continue;
    for (let k = 0; k < n; k++) { const x = r[0] + 2 + H(k, id.length) * (r[2] - r[0] - 4), z = r[1] + 2 + H(id.length, k) * (r[3] - r[1] - 4), y = surf(x, z, P.terrainY(x, z) + 1.8);
      if (y != null && Math.abs(y - P.terrainY(x, z)) < 0.3) put(x, y, z, 0.05 + H(k, 3) * 0.05, k * 31 + id.length); }
  }
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), aC = new Float32Array(out.length);
  out.forEach((d, i) => aC[i] = d.c);
  geo.setAttribute('aC', new THREE.InstancedBufferAttribute(aC, 1));
  mat.onBeforeCompile = sh => { sh.vertexShader = 'attribute float aC;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv.x = (vMapUv.x + aC) / 4.0;\n#endif'); };
  mat.customProgramCacheKey = () => 'dropp1';
  const im = new THREE.InstancedMesh(geo, mat, out.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  out.forEach((d, i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(d.x, d.y, d.z), q.setFromAxisAngle(up, d.rot), new THREE.Vector3(d.s, 1, d.s))));
  im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  meshes.length = 0;   // (a list of every mesh, kept alive by the functions above, holds on to what is taken out of the scene later)
  return { n: out.length, at: out.slice(0, 8).map(d => [+d.x.toFixed(2), +d.y.toFixed(3), +d.z.toFixed(2)]) };
}
