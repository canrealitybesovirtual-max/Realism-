// Cendrevoir: lights in the dusk (step 6a). As the day goes, the town lights up:
// - windows: each of the town's 3800 house windows has its own moment (people come home and switch on as it gets dark,
//   most between sunset and an hour after, the odd one already at teatime), its own light (tungsten warm, a cooler
//   fluorescent kitchen, the blue flicker of a television), a glow brightest low in the room and darker at the curtains,
//   and goes dark again late in the evening. One mesh, its glow drawn additively over the glass;
// - the street lamps: a halo round each lantern (seen across the town), a warm pool of light on the ground under it,
//   and the three lamps nearest you as real point lights, so walls, trees and passers-by beside you are lit by them.
// uNight (0 by day, 1 in the dark) and the clock come from daytime.mjs.

export function makeNight(THREE, scene, P, T, M = null) {
  const U = { uKit: { value: M?.kit?.map ?? null }, uNight: { value: 0 }, uMin: { value: 390 }, uTime: { value: 0 }, uHalfH: { value: 300 }, uFog: { value: 0 }, uFogFar: { value: 900 } };   // uFog / uFogFar from weather.mjs (step 6b)
  // ------------------------------------------------ the windows
  {
    const pos = [], uv = [], at = [], ku = [];
    let sd = 41; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (const w of T.windows) {
      const kind = r(), thr = Math.pow(r(), 1.6), off = 22.2 * 60 + r() * 150 + (w.attic ? -60 : 0), hue = kind < 0.07 ? 2 : kind < 0.2 ? 1 : 0;   // 2 TV, 1 fluorescent, 0 tungsten
      const lit = r() < (w.attic ? 0.35 : 0.62) ? 1 : 0;                                                                                    // some rooms stay dark all evening
      const [a, b, c, d] = w.q, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const inward = (e1[1] * e2[2] - e1[2] * e2[1]) * w.n[0] + (e1[0] * e2[1] - e1[1] * e2[0]) * w.n[2] < 0;   // mirrored facade frames: wind it to face the street
      const [cx, cy, cw, ch] = w.cell ?? [0, 0, 0, 0];
      for (const [p, u] of inward ? [[a, [0, 0]], [d, [1, 0]], [c, [1, 1]], [a, [0, 0]], [c, [1, 1]], [b, [0, 1]]] : [[a, [0, 0]], [b, [0, 1]], [c, [1, 1]], [a, [0, 0]], [c, [1, 1]], [d, [1, 0]]]) { pos.push(...p); uv.push(...u); ku.push(cx + u[0] * cw, 1 - cy - ch + u[1] * ch); at.push(thr, off, hue + lit * 4, r()); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aW', new THREE.Float32BufferAttribute(at, 4)); g.setAttribute('aK', new THREE.Float32BufferAttribute(ku, 2));
    const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aW; attribute vec2 aK; uniform float uNight, uMin, uTime, uFogFar; varying vec2 vUv, vK2; varying vec3 vC; varying float vK;
        void main() { vUv = uv; vK2 = aK; float hue = mod(aW.z, 4.0), lit = step(3.5, aW.z);
          float wake = 345.0 + aW.w * 130.0;                     // up between 05:45 and 08:00; to bed at aW.y (22:12 to 00:42)
          float tOn = uMin >= 720.0 ? 1.0 - smoothstep(aW.y, aW.y + 4.0, uMin) : max(1.0 - smoothstep(aW.y, aW.y + 4.0, uMin + 1440.0), smoothstep(wake, wake + 4.0, uMin));
          float on = smoothstep(aW.x * 0.85, aW.x * 0.85 + 0.08, uNight) * tOn * lit;
          vec3 c = hue > 1.5 ? vec3(0.45, 0.6, 1.0) * (0.6 + 0.4 * sin(uTime * 7.0 + aW.w * 40.0) * sin(uTime * 2.3 + aW.w * 9.0)) : hue > 0.5 ? vec3(0.85, 0.92, 0.95) : vec3(1.0, 0.68, 0.32);
          vC = c; vK = on * (0.7 + 0.3 * aW.w);
          vec4 mv = modelViewMatrix * vec4(position, 1.0); vK *= exp(-max(-mv.z - 25.0, 0.0) / (uFogFar * 0.45));   // swallowed by the mist far off
          gl_Position = projectionMatrix * mv; if (vK < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `uniform sampler2D uKit; varying vec2 vUv, vK2; varying vec3 vC; varying float vK;
        void main() { float ka = texture2D(uKit, vK2).a, glass = step(0.95, ka) * (1.0 - step(0.995, ka));   // only the glass glows: the frame and glazing bars stay dark against it
          if (glass < 0.5) discard; float curt = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x), low = 1.0 - 0.45 * vUv.y;
          gl_FragColor = vec4(vC * vK * (0.25 + 0.75 * curt) * low * 0.85, 1.0); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
  }
  // ------------------------------------------------ the street lamps: pools on the ground, halos round the lanterns
  const lamps = P.LAMPS.map(l => [l.p[0], P.terrainY(l.p[0], l.p[1]), l.p[1]]);
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(cv);
    const pm = new THREE.MeshBasicMaterial({ map: t, color: 0xffc27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    pm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n  gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);\n#endif'); };   // added light fades into the fog (to black, not to grey)
    pm.customProgramCacheKey = () => 'pool6b';
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pm, lamps.length), M4 = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(11, 1, 11);
    lamps.forEach(([x, y, z], i) => pools.setMatrixAt(i, M4.compose(V.set(x, y + 0.03, z), Q, S)));
    pools.renderOrder = 2; scene.add(pools); U.pools = pm;
    // halos: points at the lanterns, a soft glow a metre and a half across, more than a little haze in the October night
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(([x, y, z]) => [x, y + 4.03, z]), 3));
    const hm = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uNight, uHalfH, uFog, uFogFar; varying float vK; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = (2.4 + 4.5 * uFog) * projectionMatrix[1][1] * uHalfH / -mv.z;              // the mist swells the halos
        vK = uNight * (1.0 + 0.5 * uFog) * exp(-max(-mv.z - 10.0, 0.0) / (uFogFar * 0.4)); }`,
      fragmentShader: `varying float vK; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = pow(1.0 - r, 2.5) * 0.9 + smoothstep(0.25, 0.0, r) * 0.8;
        gl_FragColor = vec4(vec3(1.0, 0.78, 0.48) * a * vK, 1.0); }` });
    const halos = new THREE.Points(hg, hm); halos.frustumCulled = false; halos.renderOrder = 8; scene.add(halos);
  }
  // the three nearest lamps light their surroundings for real (the count never changes, so nothing recompiles)
  const real = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffc68a, 0, 16, 1.6); scene.add(l); return l; });
  let near = [];
  function update(dt, pos, night, min, halfH) {
    U.uNight.value = night; U.uMin.value = min; U.uTime.value += dt; U.uHalfH.value = halfH;
    U.pools.opacity = night * 0.55;
    if ((U.t = (U.t || 0) + dt) > 0.5 || !near.length) { U.t = 0; near = lamps.map((l, i) => [Math.hypot(l[0] - pos.x, l[2] - pos.z), i]).sort((a, b) => a[0] - b[0]).slice(0, 3); }
    near.forEach(([d, i], k) => { const [x, y, z] = lamps[i]; real[k].position.set(x, y + 3.9, z); real[k].intensity = night * 14; });
  }
  function setFog(k, far) { U.uFog.value = k; U.uFogFar.value = far; }
  return { update, setFog };
}
