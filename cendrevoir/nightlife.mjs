// Cendrevoir: what comes out after sunset. Serotine bats (35 cm across the wings, the big ones that hunt round village lamps) hawking in erratic loops over
// the canal and the squares, 4-10 m up, from dusk until late; moths dancing round the lit lantern of every street lamp.
// Bats: one instanced mesh, the wings beat in the vertex shader (about 12 beats a second), paths worked out on the
// CPU (a few sines each, cheap). Moths: GPU points orbiting each lantern, faint warm specks; nothing at all by day.
export function makeNightLife(THREE, scene, P) {
  const hs = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  // ---- bats: body and two wings in one small geometry; aW = how far out along the wing (0 body .. 1 tip)
  const pos = [], aw = [];
  const tri = (a, b, c, w) => { pos.push(...a, ...b, ...c); aw.push(...w); };
  // a furry body with two ears, and hands for wings: the arm to the wrist, three long fingers, the skin hanging between them in scallops
  for (const [y, k] of [[0.009, 1], [-0.007, 1]]) { tri([0, 0, 0.034], [-0.012, 0, 0.004], [0, y, 0.004], [0, 0, 0]); tri([0, 0, 0.034], [0, y, 0.004], [0.012, 0, 0.004], [0, 0, 0]); tri([0, y, 0.004], [-0.012, 0, 0.004], [0, 0, -0.03], [0, 0, 0]); tri([0, y, 0.004], [0, 0, -0.03], [0.012, 0, 0.004], [0, 0, 0]); void k; }
  for (const s of [-1, 1]) { tri([s * 0.002, 0.004, 0.028], [s * 0.009, 0.004, 0.024], [s * 0.008, 0.018, 0.03], [0, 0, 0]);
    const S = [s * 0.006, 0, 0.016], W = [s * 0.05, 0.002, 0.03], T = [s * 0.112, 0, 0.004], F2 = [s * 0.09, 0, -0.03], F3 = [s * 0.054, 0, -0.04], R = [s * 0.006, 0, -0.024], m1 = [s * 0.093, 0, -0.012], m2 = [s * 0.068, 0, -0.024], m3 = [s * 0.03, 0, -0.022], w = p => Math.abs(p[0]) / 0.112, t = (...q) => tri(...q, q.map(w));
    t(S, W, m3); t(S, m3, R); t(W, F3, m3); t(W, m2, F3); t(W, F2, m2); t(W, m1, F2); t(W, T, m1); }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 1)); bg.computeVertexNormals();
  const U = { uT: { value: 0 }, uK: { value: 0 } };
  const batMat = new THREE.MeshBasicMaterial({ color: 0x1a1512, side: THREE.DoubleSide });
  batMat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U); sh.vertexShader = 'uniform float uT;\nattribute float aW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n float ph = uT * 75.0 + float(gl_InstanceID) * 1.7; transformed.y += sin(ph) * aW * 0.07; transformed.x *= 1.0 - 0.25 * aW * max(0.0, -sin(ph));'); };
  batMat.customProgramCacheKey = () => 'bat1';
  const N = 14, bats = new THREE.InstancedMesh(bg, batMat, N); bats.frustumCulled = false; bats.visible = false; scene.add(bats);
  const ways = [[-80, 0], [-40, 0], [0, 0], [40, 0], [75, 0], [-60, 0], [20, 0], [-20, 0], [60, -55], [6, -60], [-96, -56], [-100, 20], [50, 15], [-25, -40]];
  const B = ways.slice(0, N).map(([x, z], i) => ({ x, z, r: 4 + hs(i, 1) * 6, h: z === 0 ? -1.2 + hs(i, 2) * 3 : 3.5 + hs(i, 2) * 4, /* over the canal they hunt 2.7-5.7 m above the water */ f: [0.5 + hs(i, 3) * 0.5, 0.7 + hs(i, 4) * 0.6, 1.1 + hs(i, 5) * 0.8], p: [hs(i, 6) * 6.28, hs(i, 7) * 6.28, hs(i, 8) * 6.28] }));
  // a round that would take it through a house wall is drawn in until it does not; over the bridges it lifts above the parapets
  const PL = P.plots?.() ?? [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1.55, 1.55, 1.55), e = new THREE.Euler();
  const at0 = (b, t, o) => o.set(b.x + Math.sin(t * b.f[0] + b.p[0]) * b.r + Math.sin(t * b.f[2] * 2.3 + b.p[2]) * 0.8, b.h + Math.sin(t * b.f[1] + b.p[1]) * 1.4 + Math.sin(t * 3.1 + b.p[0]) * 0.25,
    b.z + Math.sin(t * b.f[1] * 0.83 + b.p[1]) * b.r * (b.z ? 0.9 : 0.45) + Math.cos(t * b.f[2] * 1.9 + b.p[0]) * 0.8);
  const at = (b, t, o) => { at0(b, t, o); if (!b.z) for (const B0 of P.BRIDGES ?? []) { const k = Math.max(0, 1 - Math.max(0, Math.abs(o.x - B0.x) - B0.w / 2 - 0.6) / 4), e = k * k * (3 - 2 * k); if (e > 0 && o.y < 2.6) o.y += (2.6 - o.y) * e; } return o; };
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
  for (const b of B) for (let n = 0; n < 14; n++) { let hit = false; for (let k = 0; k < 500 && !hit; k++) { at(b, k * 0.31, p0); hit = PL.some(pl => !pl.under && p0.y < (pl.eaves ?? 9) + 5 && P.inObb(pl, p0.x, p0.z, 0.35)); } if (!hit) break; b.r *= 0.82; }
  // ---- moths: points round each lantern (lantern centre 4.03 m over the ground)
  const lam = (P.LAMPS ?? []).map(l => [l.p[0], P.terrainY(l.p[0], l.p[1]) + 4.03, l.p[1]]), mp = [], ms = [];
  lam.forEach((c, i) => { for (let k = 0; k < 5; k++) { mp.push(...c); ms.push(hs(i, k) * 100, hs(k, i) * 6.28); } });
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setAttribute('aS', new THREE.Float32BufferAttribute(ms, 2));
  const mothMat = new THREE.ShaderMaterial({ uniforms: { ...U, uH: { value: 540 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uT, uK, uH; attribute vec2 aS; varying float vA;
      void main() { float t = uT * (0.6 + fract(aS.x) * 0.5) + aS.x;
        vec3 o = vec3(sin(t * 1.3 + aS.y) * 0.32 + sin(t * 4.7) * 0.06, sin(t * 0.9 + aS.y * 2.0) * 0.22 + sin(t * 6.1 + aS.x) * 0.05, cos(t * 1.1 + aS.y) * 0.32 + cos(t * 5.3) * 0.06);
        vec4 mv = modelViewMatrix * vec4(position + o, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.5, 0.018 * uH * projectionMatrix[1][1] / -mv.z); vA = uK * (0.55 + 0.45 * sin(t * 9.0)) * clamp(18.0 / -mv.z, 0.0, 1.0); }`,
    fragmentShader: `varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * vA, 1.0); }` });
  const moths = new THREE.Points(mg, mothMat); moths.frustumCulled = false; moths.visible = false; scene.add(moths);
  let T = 0;
  const update = (dt, night, halfH = 540) => {                  // night: 0 day .. 1 dark (DAY.night())
    T += dt; U.uT.value = T; U.uK.value = night; mothMat.uniforms.uH.value = halfH;
    moths.visible = night > 0.3 && mothK > 0.02; const batK = night > 0.15 && bats.count > 0;      // bats from dusk on
    bats.visible = batK; if (!batK) return;
    for (let i = 0; i < bats.count; i++) { const b = B[i]; at(b, T, p0); at(b, T + 0.05, p1); v.subVectors(p1, p0);
      e.set(Math.atan2(-v.y, Math.hypot(v.x, v.z)) * 0.6, Math.atan2(v.x, v.z), Math.sin(T * 2 + b.p[0]) * 0.4, 'YXZ'); q.setFromEuler(e);
      bats.setMatrixAt(i, m4.compose(p0, q, one)); }
    bats.instanceMatrix.needsUpdate = true;
  };
  // the year: bats hibernate from November to March, moths thin out in the cold
  let mothK = 1; const season = (bat, moth) => { bats.count = Math.round(N * bat); mothK = moth; mg.setDrawRange(0, Math.round(mp.length / 3 * Math.min(1, moth))); };
  return { update, season, at, B, bats: N, moths: mp.length / 3 };
}
