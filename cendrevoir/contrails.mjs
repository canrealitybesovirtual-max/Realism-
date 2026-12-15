// Cendrevoir: airliners and their contrails. The town lies under the busy airways between Basel-Mulhouse, Frankfurt and
// Zurich: every few minutes a jet crosses at 10-11.5 km at about 240 m/s, a glinting speck by day drawing a white line
// that widens, frays and drifts on the high wind for a few minutes before it fades. A straight track at height projects
// to a great circle on the sky, so the trails converge toward the horizon as real ones do. The jets are lit by the sun
// after it has set on the ground (the trails turn pink at dusk); at night only the white strobe and the red and green
// navigation lights show. No trails through drizzle, mist or low cloud. Real seconds drive them (time speed only sets
// the light). A handful of triangles, one draw for the trails, one for the lights.
export function makeContrails(THREE, rig) {
  const MAXP = 3, SEG = 70, EMIT = 3.2;                                  // planes, trail samples, seconds between samples
  const pos = new Float32Array(MAXP * SEG * 2 * 3), al = new Float32Array(MAXP * SEG * 2), idx = [];
  for (let p = 0; p < MAXP; p++) for (let i = 0; i < SEG - 1; i++) { const a = (p * SEG + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  G.setAttribute('aA', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage)); G.setIndex(idx);
  const TU = { uCol: { value: new THREE.Color(1, 1, 1) } };
  const trails = new THREE.Mesh(G, new THREE.ShaderMaterial({ uniforms: TU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    vertexShader: `attribute float aA; varying float vA; void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main() { gl_FragColor = vec4(uCol, vA); }` }));
  trails.renderOrder = -0.94; trails.frustumCulled = false; rig.add(trails);          // just over the cloud layer
  const lp = new Float32Array(MAXP * 3 * 3), lc = new Float32Array(MAXP * 3 * 4);
  const LG = new THREE.BufferGeometry();
  LG.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage)); LG.setAttribute('aC', new THREE.BufferAttribute(lc, 4).setUsage(THREE.DynamicDrawUsage));
  const lights = new THREE.Points(LG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aC; varying vec4 vC; void main() { vC = aC; gl_PointSize = 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec4 vC; void main() { gl_FragColor = vec4(vC.rgb * vC.a, 1.0); }` }));
  lights.renderOrder = -0.93; lights.frustumCulled = false; rig.add(lights);
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const planes = [], R = 1800, WIND = [24, 0, 9];                        // the high wind (m/s): west-south-westerly jet stream
  let wait = 8, T = 0;
  function launch() {                                                      // a straight track crossing within ~45 km of the town
    const ang = r() * Math.PI * 2, off = (r() * 2 - 1) * 45000, H = 10000 + r() * 1500, sp = 220 + r() * 40;
    const dx = Math.cos(ang), dz = Math.sin(ang), L = 95000;
    planes.push({ x0: -dz * off - dx * L, z0: dx * off - dz * L, dx, dz, H, sp, t: 0, life: 2 * L / sp, pts: [], next: 0, persist: 90 + r() * 260 });
  }
  const WHITE = new THREE.Color(1, 1, 1), DUSK = new THREE.Color(1, 0.62, 0.5), dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const C = { trails, lights, planes, force: false };
  // dt: real seconds; o: { sunEl (deg), sunCol, night 0..1, mist 0..1, rain 0..1, cloud cover 0..1 }
  C.update = (dt, o) => {
    T += dt; wait -= dt;
    const clearK = (1 - o.rain) * (1 - Math.min(1, o.mist * 2.5));
    if (wait <= 0 && planes.length < MAXP) { launch(); wait = 70 + r() * 150; }
    if (C.force && !planes.length) launch();
    // light at 10 km: the sun is still up there until it is ~3.2 degrees below the ground horizon
    const lit = Math.max(0, Math.min(1, (o.sunEl + 3.2) / 3));
    TU.uCol.value.copy(DUSK).lerp(WHITE, Math.max(0, Math.min(1, (o.sunEl + 1) / 12))).multiplyScalar(0.35 + 0.65 * lit);   // white by day, pink-orange when the sun is low
    al.fill(0); lc.fill(0);
    for (let k = planes.length - 1; k >= 0; k--) {
      const pl = planes[k]; pl.t += dt;
      const px = pl.x0 + pl.dx * pl.sp * pl.t, pz = pl.z0 + pl.dz * pl.sp * pl.t;
      pl.next -= dt; if (pl.next <= 0 && pl.t < pl.life) { pl.pts.push({ x: px, z: pz, b: T }); pl.next = EMIT; if (pl.pts.length > SEG) pl.pts.shift(); }
      while (pl.pts.length && T - pl.pts[0].b > pl.persist) pl.pts.shift();
      if (pl.t > pl.life + pl.persist) { planes.splice(k, 1); continue; }
    }
    for (let k = 0; k < MAXP; k++) {
      const pl = planes[k], base = k * SEG * 2;
      if (!pl) continue;
      const n = pl.pts.length;
      for (let i = 0; i < n; i++) {
        const q = pl.pts[i], age = T - q.b;
        // the trail drifts on the wind and spreads; just behind the engines it has not formed yet (a short gap)
        const x = q.x + WIND[0] * age, z = q.z + WIND[2] * age;
        const dist = Math.hypot(x, pl.H, z); dir.set(x / dist, pl.H / dist, z / dist);
        const w = (14 + 3.2 * age) * R / dist;                              // half width, scaled to the sky sphere
        side.set(pl.dx, 0, pl.dz).cross(dir).normalize().multiplyScalar(w);
        const j = (base + i * 2) * 3;
        pos[j] = dir.x * R + side.x; pos[j + 1] = dir.y * R + side.y; pos[j + 2] = dir.z * R + side.z;
        pos[j + 3] = dir.x * R - side.x; pos[j + 4] = dir.y * R - side.y; pos[j + 5] = dir.z * R - side.z;
        const form = Math.min(1, age / 6), fade = Math.max(0, 1 - age / pl.persist);
        const a = 0.62 * form * Math.sqrt(fade) * (1 - 0.45 * Math.min(1, age / 150)) * clearK * lit * Math.min(1, (dir.y - 0.02) / 0.08);
        al[base + i * 2] = al[base + i * 2 + 1] = Math.max(0, a);
      }
      for (let i = n; i < SEG; i++) { const j = (base + i * 2) * 3, l = (base + Math.max(0, n - 1) * 2) * 3; for (let c = 0; c < 6; c++) pos[j + c] = pos[l + c]; }   // unused samples collapse onto the last
      // the plane: a sunlit glint by day, its lights by night
      if (pl.t < pl.life) {
        const x = pl.x0 + pl.dx * pl.sp * pl.t, z = pl.z0 + pl.dz * pl.sp * pl.t, dist = Math.hypot(x, pl.H, z);
        dir.set(x / dist, pl.H / dist, z / dist);
        const vis = Math.min(1, (dir.y - 0.02) / 0.06) * clearK, li = k * 3;
        for (let m = 0; m < 3; m++) { lp[(li + m) * 3] = dir.x * R; lp[(li + m) * 3 + 1] = dir.y * R; lp[(li + m) * 3 + 2] = dir.z * R; }
        const glint = 0.8 * lit * (1 - o.night);
        lc.set([1, 0.97, 0.9, vis * glint], li * 4);
        const strobe = (pl.t % 1.3) < 0.08 ? 1 : 0;
        lc.set([1, 1, 1, vis * o.night * strobe * 1.2], (li + 1) * 4);
        lc.set([(Math.floor(T * 2) % 2) ? 1 : 0.2, (Math.floor(T * 2) % 2) ? 0.15 : 1, 0.15, vis * o.night * 0.55], (li + 2) * 4);   // red / green
      }
    }
    G.attributes.position.needsUpdate = true; G.attributes.aA.needsUpdate = true;
    LG.attributes.position.needsUpdate = true; LG.attributes.aC.needsUpdate = true;
  };
  return C;
}
