// Cendrevoir: voile curtains at the French doors of the balconies (perches.mjs doors): a gathered panel each side of the
// opening on a thin brass rod, just inside the wall. While the doors stand open the wind of that moment comes in and
// they fill, swing into the room and sink back; shut, they hang still. One mesh for the town, moved on the GPU.
export function makeVoile(THREE, scene, T, doors, WIND) {
  const D = doors.filter(q => q.kind === 'french' && q.o && q.y1 - q.y > 1.8), N = Math.max(1, D.length); if (!D.length || !WIND) return { update() { } };
  const p = [], n = [], aV = [], aT = [], c = [], idx = [], CO = 7, RO = 9, W = 0.34, rod = [];
  D.forEach((q, i) => { const top = q.y1 + 0.13, bot = q.y + 0.03, dp = 0.475, P = (s, y, d) => [q.o[0] + q.r[0] * s - q.n[0] * d, y, q.o[1] + q.r[1] * s - q.n[1] * d];
    for (const sg of [-1, 1]) { const base = p.length / 3, e = sg < 0 ? q.u0 : q.u1; for (let r = 0; r <= RO; r++) for (let k = 0; k <= CO; k++) { const f = r / RO, u = k / CO, fold = (k % 2 ? 1 : -1) * 0.022 * (0.6 + 0.6 * f); p.push(...P(e + sg * (0.02 + W * u * (1 - 0.12 * f)), top + (bot - top) * f, dp + fold)); n.push(-q.n[0], 0.15, -q.n[1]); aV.push(f, 1 - u, i, sg * 0.5 + u); aT.push(-sg * q.r[0], -sg * q.r[1]); const v = 0.66 + 0.1 * (k % 2); c.push(v, v * 0.97, v * 0.9); }
      for (let r = 0; r < RO; r++) for (let k = 0; k < CO; k++) { const a = base + r * (CO + 1) + k; idx.push(a, a + CO + 1, a + 1, a + 1, a + CO + 1, a + CO + 2); } }
    { const a = P(q.u0 - W - 0.08, top + 0.008, dp), b = P(q.u1 + W + 0.08, top + 0.008, dp), g = new THREE.CylinderGeometry(0.008, 0.008, Math.hypot(b[0] - a[0], b[2] - a[2]), 5).rotateZ(Math.PI / 2).rotateY(Math.atan2(-(b[2] - a[2]), b[0] - a[0])).translate((a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2); rod.push(g.toNonIndexed()); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aV', new THREE.Float32BufferAttribute(aV, 4)); g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 2)); g.setIndex(idx); g.computeBoundingSphere();
  const uO = { value: new Float32Array(N) }, mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.86, emissive: 0xffffff, emissiveIntensity: 0 });
  // f down the cloth, how near the opening: the wind's push across the front (in or out through the door) times how far the leaves are open
  WIND.hook(mat, 'voile', `{ vec4 W = windAt(wp.xz); float o = uVo[int(aV.z + 0.5)]; vec2 inw = normalize(normal.xz); float li = windLift(W.x, 1.8), fc = dot(uWi.zw, inw), f = aV.x * aV.x, a = o * li * (0.55 + 0.45 * aV.y);
    float bl = (0.62 + 0.5 * abs(fc)) * (0.75 + 0.25 * sin(uWi.y * 1.7 + aV.z * 2.3 - aV.x * 2.2)) + 0.18 * sin(uWi.y * 4.3 + aV.w * 3.0 - aV.x * 5.0);
    wo += vec3(inw.x, 0.0, inw.y) * bl * a * 0.75 * f; wo.y += abs(bl) * a * 0.34 * f * aV.x;
    wo += vec3(aT.x, 0.0, aT.y) * a * f * (0.2 + 0.3 * sin(uWi.y * 1.1 + aV.z * 1.7 - aV.x * 1.4) + 0.05 * sin(uWi.y * 3.7 + aV.x * 6.0));      // and swings across the doorway: straight on you would not see it move otherwise
    vec3 br = brushAt(wp); wo += vec3(br.x, 0.0, br.z) * 0.16 * f; }`, { uVo: uO }, `attribute vec4 aV; attribute vec2 aT; uniform float uVo[${N}];`);
  const m = new THREE.Mesh(g, mat); m.name = 'voile'; m.receiveShadow = true; m.userData.steady = true; scene.add(m);
  let R = null; { const L = rod.reduce((a, q) => a + q.attributes.position.count, 0), rp = new Float32Array(L * 3), rn = new Float32Array(L * 3); let k = 0; for (const q of rod) { rp.set(q.attributes.position.array, k); rn.set(q.attributes.normal.array, k); k += q.attributes.position.count * 3; } const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('normal', new THREE.BufferAttribute(rn, 3)); R = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: 0x8a6a34 })); R.name = 'voile rods'; scene.add(R); }
  function update(eye, night) { let near = false; for (let i = 0; i < N; i++) { const q = D[i]; uO.value[i] = q.ang / 1.52; if (Math.abs(eye.x - q.mid[0]) < 32 && Math.abs(eye.z - q.mid[1]) < 32) near = true; } m.visible = R.visible = near; mat.emissiveIntensity = 0.06 + 0.16 * night; }
  return { update, mesh: m, doors: D };
}
