// weeds.mjs: weed and grass tufts where the street meets the walls (the strip no broom reaches):
// along every building's foot, more on the shady north-facing walls, none at doors or against a
// neighbour. One instanced draw of three crossed alpha cards, swaying in the wind on the GPU.
export function makeWeeds(THREE, scene, P, T, uTime, WIND) {
  // four kinds of weed on one 4-cell canvas (32 px each, seen from the side or from above): a grass tuft of fine
  // blades with a few seed stems, a dandelion rosette (toothed leaves, from above), dandelion stalks with a flower and
  // a clock, a plantain / clover patch (from above). Each kind its own card layout, so no two tufts read alike.
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const g = cv.getContext('2d');
  let s = 7; const rn = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blade = (x0, y0, x1, y1, c, w = 1) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + (x1 - x0) * 0.2, y0 + (y1 - y0) * 0.6, x1, y1); g.stroke(); };
  const gr = () => `rgb(${Math.round(70 + rn() * 45)},${Math.round(92 + rn() * 45)},${Math.round(36 + rn() * 22)})`;
  for (let k = 0; k < 30; k++) { const x = 9 + rn() * 14, h = 6 + rn() * 18, lean = (rn() - 0.5) * 16; blade(x, 32, x + lean, 32 - h, rn() < 0.2 ? '#8c8a56' : gr()); }   // grass: fine blades, some dry
  for (let k = 0; k < 3; k++) { const x = 12 + rn() * 8, xt = x + (rn() - 0.5) * 8; blade(x, 32, xt, 2 + rn() * 5, '#9a9466'); g.fillStyle = '#b0a575'; g.fillRect(Math.round(xt) - 1, 2 + Math.round(rn() * 4), 2, 4); }
  for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283 + rn() * 0.3, L = 9 + rn() * 5;   // dandelion rosette from above: toothed leaves
    g.save(); g.translate(48, 16); g.rotate(a); g.fillStyle = k % 2 ? '#4f7d30' : '#5c8c38'; g.beginPath(); g.moveTo(0, 0);
    for (let t = 0; t <= 6; t++) { const xx = t / 6 * L, w = Math.sin(t / 6 * 3.1) * 3 + (t % 2) * 1.6; g.lineTo(xx, -w); } for (let t = 6; t >= 0; t--) { const xx = t / 6 * L, w = Math.sin(t / 6 * 3.1) * 3 + (t % 2) * 1.6; g.lineTo(xx, w); }
    g.fill(); g.strokeStyle = '#8fae5a'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke(); g.restore(); }
  blade(78, 32, 76, 6, '#6d8c3c'); blade(84, 32, 87, 10, '#6d8c3c'); blade(81, 32, 80, 14, '#6d8c3c');   // dandelion stalks: a flower, a clock, a bud
  g.fillStyle = '#e8b820'; g.beginPath(); g.arc(76, 6, 3, 0, 6.3); g.fill(); g.fillStyle = '#f2d050'; g.fillRect(75, 5, 2, 2);
  g.strokeStyle = 'rgba(235,235,225,0.95)'; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; g.beginPath(); g.moveTo(87, 10); g.lineTo(87 + Math.cos(a) * 4, 10 + Math.sin(a) * 4); g.stroke(); }
  g.fillStyle = '#5d7d32'; g.beginPath(); g.ellipse(80, 14, 1.5, 2.5, 0, 0, 6.3); g.fill();
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + rn(), L = 7 + rn() * 4;   // plantain: broad ribbed leaves from above, with clover beside
    g.save(); g.translate(106, 18); g.rotate(a); g.fillStyle = k % 2 ? '#47702c' : '#527d33'; g.beginPath(); g.ellipse(L * 0.55, 0, L * 0.55, 3.2, 0, 0, 6.3); g.fill();
    g.strokeStyle = '#6a9446'; g.lineWidth = 1; for (const o of [-1.4, 0, 1.4]) { g.beginPath(); g.moveTo(1, o * 0.4); g.lineTo(L, o); g.stroke(); } g.restore(); }
  for (let k = 0; k < 7; k++) { const x = 116 + rn() * 9, y = 4 + rn() * 9; g.fillStyle = '#5e8a3a'; for (let l = 0; l < 3; l++) { g.beginPath(); g.arc(x + Math.cos(l * 2.1) * 1.6, y + Math.sin(l * 2.1) * 1.6, 1.5, 0, 6.3); g.fill(); } }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapNearestFilter;
  const card = (w, h, c, flat) => { const q = new THREE.PlaneGeometry(w, h), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (c + uv.getX(i)) / 4);
    return flat ? q.rotateX(-Math.PI / 2).translate(0, 0.012, 0) : q.translate(0, h / 2, 0); };
  const cross = (w, h, c, n = 3) => [...Array(n)].map((_, j) => card(w, h, c).rotateY(j * Math.PI / n + 0.3));
  const KINDS = [
    mergeCards(THREE, cross(0.3, 0.3, 0)),                                                          // grass tuft
    mergeCards(THREE, [card(0.3, 0.3, 1, true), ...cross(0.16, 0.2, 0, 2).map(q => q.translate(0.03, 0, 0.02))]),   // dandelion rosette, a little grass
    mergeCards(THREE, [card(0.24, 0.24, 1, true), ...cross(0.22, 0.26, 2, 2)]),                      // rosette with its stalks, a flower and a clock
    mergeCards(THREE, [card(0.3, 0.3, 3, true), ...cross(0.14, 0.16, 0, 2).map(q => q.translate(-0.05, 0, 0))]),    // plantain and clover
  ];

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
    sh.uniforms.uTime = uTime; Object.assign(sh.uniforms, { uWind: WIND.U.uWind, uWi: WIND.U.uWi, uMe: WIND.U.uMe });
    sh.vertexShader = 'uniform float uTime;\n' + WIND.GLSL + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>\n float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
       vec3 ow = instanceMatrix[3].xyz; float li = windLift(windAt(ow.xz).x, 5.0), h2 = position.y * 3.0; vec3 br = brushAt(ow + vec3(0.0, 0.1, 0.0));                    // leaning before the gusts, trembling, trodden aside
       vec2 mv = uWi.zw * (li * 0.075 * h2) + vec2(0.8, -0.6) * (0.014 * (0.4 + li) * h2 * sin(uTime * 5.3 + ph)) + br.xz * (0.16 * h2);
       transformed.xz += (transpose(mat3(instanceMatrix)) * vec3(mv.x, 0.0, mv.y)).xz / max(dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), 1e-4) * length(instanceMatrix[1].xyz); transformed.y *= 1.0 - 0.35 * length(br.xz);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); nonPerturbedNormal = normal;');   // both faces lit like the ground (DoubleSide would flip the back face's normal down)
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const ims = [];
  KINDS.forEach((geo, kind) => {
    const list = pts.filter(t => Math.floor(((t[3] * 7.31) % 1) * 4) === kind); if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, r], k) => {
      const sz = 0.55 + ((r * 13.7) % 1) * 0.8; q.setFromAxisAngle(up, r * 40); p.set(x, y, z); sc.set(sz, sz * (0.75 + ((r * 5.3) % 1) * 0.5), sz);
      im.setMatrixAt(k, m4.compose(p, q, sc)); im.setColorAt(k, col.setRGB(0.78 + r * 0.25, 0.8 + r * 0.2, 0.72 + r * 0.2));
    });
    im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); ims.push(im);
  });
  return { count: pts.length, ims, mat, pts };
}
function mergeCards(THREE, gs) {                    // normals straight up: tufts lit like the ground they stand on
  const pos = [], uv = [];
  for (const g of gs) { const ng = g.toNonIndexed(); pos.push(...ng.attributes.position.array); uv.push(...ng.attributes.uv.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
