// weeds.mjs: weed and grass tufts where the street meets the walls (the strip no broom reaches):
// along every building's foot, more on the shady north-facing walls, none at doors or against a
// neighbour. One instanced draw of three crossed alpha cards, swaying in the wind on the GPU.
export function makeWeeds(THREE, scene, P, T, uTime) {
  // a 32 px card of grass blades, a dandelion leaf rosette and a few seed heads (drawn once)
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32; const g = cv.getContext('2d');
  let s = 7; const rn = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 22; k++) {
    const x = 4 + rn() * 24, h = 10 + rn() * 20, lean = (rn() - 0.5) * 10, c = [74 + rn() * 40, 96 + rn() * 50, 40 + rn() * 20];
    g.strokeStyle = `rgb(${c.map(Math.round)})`; g.lineWidth = 1 + (rn() < 0.3 ? 1 : 0);
    g.beginPath(); g.moveTo(x, 32); g.quadraticCurveTo(x + lean * 0.3, 32 - h * 0.6, x + lean, 32 - h); g.stroke();
  }
  g.fillStyle = '#4f6b2a'; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(16 + (k - 2) * 4, 29, 4, 2, (k - 2) * 0.4, 0, 7); g.fill(); }
  g.fillStyle = '#c9b98c'; for (let k = 0; k < 3; k++) g.fillRect(6 + rn() * 20 | 0, 3 + rn() * 8 | 0, 2, 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapNearestFilter;

  const cards = [];
  for (let j = 0; j < 3; j++) { const c = new THREE.PlaneGeometry(0.34, 0.34).translate(0, 0.17, 0); c.rotateY(j * Math.PI / 3); cards.push(c); }
  const geo = mergeCards(THREE, cards);

  // places: walk each plot's four sides every 0.55 m; keep a point if it is open street just outside
  const pl = P.plots(), gates = P.LANDMARKS.filter(l => l.gate).map(l => [(l.box[0] + l.box[2]) / 2, l.box[1]]), doors = (T.doors ?? P.DOORS).filter(d => d.p), pts = [];
  const cell = 12, grid = new Map(), key = (i, j) => i * 4096 + j;
  for (const o of pl) { const r = Math.max(o.hw, o.hd) + 1, i0 = Math.floor((o.cx - r) / cell), i1 = Math.floor((o.cx + r) / cell), j0 = Math.floor((o.cz - r) / cell), j1 = Math.floor((o.cz + r) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); } }
  const covered = (x, z) => (grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []).some(o => P.inObb(o, x, z));
  let h = 1;
  const hr = () => { h = (h * 48271) % 2147483647; return h / 2147483647; };
  for (const o of pl) {
    const ux = o.ux, uz = o.uz, vx = -uz, vz = ux;
    for (const [ax, az, nx0, nz0, len, off] of [[ux, uz, vx, vz, o.hw, o.hd], [vx, vz, ux, uz, o.hd, o.hw]]) for (const sd of [-1, 1]) {
      const nx = nx0 * sd, nz = nz0 * sd, north = nz < -0.5 ? 1 : 0;   // shady north faces stay damp: more growth
      for (let t = -len + 0.3; t <= len - 0.3; t += 0.55) {
        if (hr() > 0.26 + 0.24 * north) continue;
        const x = o.cx + ax * t + nx * (off + 0.09), z = o.cz + az * t + nz * (off + 0.09);
        if (!P.insideWalls(x, z) || Math.abs(z) < P.CANAL.wharf + 0.2 || covered(x + nx * 0.15, z + nz * 0.15)) continue;
        if (doors.some(d => Math.hypot(d.p[0] - x, d.p[1] - z) < 1.2)) continue;
        if (gates.some(g => Math.abs(x - g[0]) < 3.4 && Math.abs(z - g[1]) < 1.6)) continue;   // land gates' carriage ways
        pts.push([x, P.terrainY(x, z), z, hr()]);
      }
    }
  }
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {                                     // tips sway a little; the root stays put
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>\n float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
       transformed.xz += vec2(0.035, 0.02) * position.y * 3.0 * sin(uTime * 2.1 + ph) ;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); nonPerturbedNormal = normal;');   // both faces lit like the ground (DoubleSide would flip the back face's normal down)
  };
  const im = new THREE.InstancedMesh(geo, mat, pts.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  pts.forEach(([x, y, z, r], k) => {
    const sz = 0.6 + r * 0.9; q.setFromAxisAngle(up, r * 40); p.set(x, y, z); sc.set(sz, sz * (0.8 + r * 0.5), sz);
    im.setMatrixAt(k, m4.compose(p, q, sc)); im.setColorAt(k, col.setRGB(0.6 + r * 0.3, 0.65 + r * 0.22, 0.52 + r * 0.16));
  });
  im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  return { count: pts.length };
}
function mergeCards(THREE, gs) {                    // normals straight up: tufts lit like the ground they stand on
  const pos = [], uv = [];
  for (const g of gs) { const ng = g.toNonIndexed(); pos.push(...ng.attributes.position.array); uv.push(...ng.attributes.uv.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
