// Cendrevoir: rain in the air. Everything moves on the GPU; four draws in a downpour.
// - The roofs: a top-down map of the town (height and what is there: stone, grass, tiles), drawn once the first time it
//   rains and again when awnings or parasols open or shut (meshes tagged userData.town, or userData.cover: 1 or a test). Rain, splashes and squalls all ask it: nothing falls under a roof, a
//   vault, a bridge or an awning, and a wall keeps the ground in its lee dry of slanting rain.
// - Drops: streaks in a box that travels with you, leaning with the wind of the moment, as fast and as long as drops of
//   their size really fall (a drizzle 3-4 m/s, a downpour 9), more of them the harder it rains; lit by the lamps at night.
// - Splash crowns where drops burst on the paving, the wharves, copings and awnings near you: a crown of beads and a
//   spreading ring, each somewhere new; small ones on the canal; none on grass.
// - Sheets: curtains of rain 12-50 m off that sweep across the squares and the canal with the squalls.
export function makeRainfall(THREE, o) {
  const { scene, renderer, M, camera, P, lite, WU } = o;
  // ------------------------------------------------ the roof map
  const R = { tex: null, rt: null, b: new THREE.Vector4(0, 0, 1, 1) };
  const RU = { uRoof: WU.uRoof, uRoofB: WU.uRoofB, uRoofOn: WU.uRoofOn }; R.b = WU.uRoofB.value;   // shared: puddles mirror the town by it
  const T0 = P.TOWN, N0 = 1024;
  // the map covers the town, or up on the hill the castle or the village (redrawn as you go from one to the other): x0, z0, w, h, the height it starts from
  const ZONES = [[T0.x0 - 20, T0.z0 - 20, T0.x1 - T0.x0 + 40, T0.z1 - T0.z0 + 40, 0], [-20, -685, 140, 140, 150], [-680, -490, 190, 150, 42], [-200, -30, 61, 80, 0], [120, 120, 132, 90, 0]];   // (last two: the mill west of the walls, the farm)
  const zoneAt = c => { for (let i = 1; i < ZONES.length; i++) { const Z = ZONES[i]; if (c.y > Z[4] - 8 && c.x > Z[0] && c.x < Z[0] + Z[2] && c.z > Z[1] && c.z < Z[1] + Z[3]) return i; } return 0; }; let zone = 0; const _zp = new THREE.Vector3();
  function roofMap() {
    const [x0, z0, w, h, base] = ZONES[zone];
    const rt = R.rt ??= new THREE.WebGLRenderTarget(N0, N0, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    const cam = new THREE.OrthographicCamera(0, w, 0, -h, 1, 200);    // looking straight down: x right, z down the image
    cam.position.set(x0, base + 120, z0); cam.up.set(0, 0, -1); cam.lookAt(x0, base, z0); cam.updateMatrixWorld();
    const L = [5, 6, 7], on = [], put = (m, l) => { m.layers.enable(l); on.push([m, l]); };
    const soft = new Set([M.grass, M.garden]), tiles = new Set([M.roof, M.glaze]);
    scene.traverse(m => { const cv = m.userData.cover; if (cv && (cv === 1 || cv())) { put(m, 5); return; }      // small roofs that are not the town's own: the stair turret, the phone box, parasols, awnings
      if (!m.isMesh || !m.userData.town || m.material === M.water || m.material === M.hills || m.material === M.vines) return;
      put(m, 5); if (soft.has(m.material)) put(m, 6); if (tiles.has(m.material)) put(m, 7); });
    const hid = on.filter(([m]) => !m.visible).map(([m]) => m); for (const m of hid) m.visible = true;   // rooms culled just now still have their floors
    const mk = (k, c) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthFunc: THREE.LessEqualDepth, polygonOffset: k > 0, polygonOffsetFactor: -k, polygonOffsetUnits: -k,
      vertexShader: `varying float vY; void main() { vec4 w = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        w = modelMatrix * w; vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying float vY; void main() { float v = clamp((vY + ${(8 - base).toFixed(1)}) / 72.0, 0.0, 1.0) * 255.0; gl_FragColor = vec4(floor(v) / 255.0, fract(v), ${c}, 1.0); }` });
    const keep = { bg: scene.background, fog: scene.fog, om: scene.overrideMaterial, rt: renderer.getRenderTarget(), xr: renderer.xr.enabled, cc: renderer.getClearColor(new THREE.Color()), ca: renderer.getClearAlpha(), ac: renderer.autoClear, sh: renderer.shadowMap.enabled, nu: renderer.shadowMap.needsUpdate };
    scene.background = null; scene.fog = null; renderer.xr.enabled = false; renderer.autoClear = false; renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear();
    L.forEach((l, i) => { const om = mk(i, ['0.0', '1.0', '0.5'][i]); scene.overrideMaterial = om; cam.layers.set(l); renderer.render(scene, cam); om.dispose(); });
    renderer.setRenderTarget(keep.rt); renderer.setClearColor(keep.cc, keep.ca); renderer.autoClear = keep.ac; renderer.shadowMap.needsUpdate = keep.nu;
    scene.background = keep.bg; scene.fog = keep.fog; scene.overrideMaterial = keep.om; renderer.xr.enabled = keep.xr;
    for (const m of hid) m.visible = false; for (const [m, l] of on) m.layers.disable(l);
    R.tex = rt.texture; R.b.set(x0, z0, 1 / w, 1 / h); RU.uRoof.value = R.tex; RU.uRoofOn.value = 1 + base;   // (on, and the height it starts from)
  }
  const ROOF_GL = `uniform sampler2D uRoof; uniform vec4 uRoofB; uniform float uRoofOn;
    vec2 roofAt(vec2 xz) { vec2 uv = (xz - uRoofB.xy) * uRoofB.zw; if (uRoofOn < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(-50.0, 1.0);
      vec4 c = texture2D(uRoof, vec2(uv.x, 1.0 - uv.y)); return vec2((c.r * 255.0 + c.g) / 255.0 * 72.0 - 9.0 + uRoofOn, c.b); }
    float roofY(vec2 xz) { return roofAt(xz).x; }`;
  const LAMP_GL = `uniform vec3 uLmp[8]; uniform float uLmpK;
    float lampLit(vec3 p) { float s = 0.0; if (uLmpK > 0.02) for (int i = 0; i < 4; i++) { vec3 d = uLmp[i] - p; s += 1.0 / (1.0 + dot(d, d) * 0.3); } return s * uLmpK; }`;
  const BAND_GL = `uniform vec4 uGustB;
    float gustBand(vec2 p) { float a = dot(p, uGustB.xy) - uGustB.z, b = dot(p, vec2(-uGustB.y, uGustB.x));
      return mix(1.0, 0.45 + 0.75 * (0.5 + 0.5 * sin(a * 0.16 + sin(b * 0.07) * 1.6)) * (0.6 + 0.4 * sin(a * 0.071 + 2.0 + b * 0.03)), uGustB.w); }`;
  let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const seeds = (n, k) => { const a = new Float32Array(n * k); for (let i = 0; i < a.length; i++) a[i] = r(); return new THREE.InstancedBufferAttribute(a, k); };
  const quad = (v, idx) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.instanceCount = 0; return g; };
  const add = (g, m, ro) => { const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = ro; me.visible = false; scene.add(me); return me; };

  // ------------------------------------------------ the drops
  const N = lite ? 6000 : 20000, B = [22, 13, 22];
  const DU = { uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uK: { value: 0 }, uFar: { value: 900 }, uFall: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uVel: { value: new THREE.Vector3(0, -4, 0) }, uBig: { value: 0 }, uGustB: WU.uGustB, uLmp: WU.uLmp, uLmpK: WU.uLmpK, ...RU };
  const drops = add(quad([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]), new THREE.ShaderMaterial({ uniforms: DU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aS; uniform float uFar, uFall, uBig; uniform vec2 uDrift; uniform vec3 uCam, uVel; varying float vA, vS, vL;
      ${ROOF_GL}${LAMP_GL}${BAND_GL}
      void main() {
        vec3 B = vec3(${B.map(v => v.toFixed(1)).join(',')});
        float cl = (12.0 + floor(aS.w * 5.0)) / 16.0;                      // small drops fall slower (whole sixteenths, so the box wraps cleanly)
        vec3 vel = vec3(uVel.x, uVel.y * cl, uVel.z);
        vec3 w0 = aS.xyz * B + vec3(uDrift.x, -uFall * cl, uDrift.y);
        vec3 p = uCam + mod(w0 - uCam + 0.5 * B, B) - 0.5 * B;
        float len = length(vel), d0 = length(p - cameraPosition); vec3 dir = vel / len;
        vec3 tail = p - dir * len * (0.034 + 0.014 * uBig) * (0.8 + 0.5 * fract(aS.w * 7.3)) * position.x;      // the streak the eye keeps: about a 25th of a second of fall
        vec3 v = normalize(tail - cameraPosition), side = normalize(cross(dir, v)); float d = length(tail - cameraPosition);
        tail += side * position.y * (0.0012 + d * 0.0019) * (1.0 + 0.3 * uBig * aS.w);                       // about a pixel wide at any distance
        vA = smoothstep(0.7, 3.0, d) * (1.0 - smoothstep(6.5, 11.0, d)) * exp(-d / max(uFar * 0.35, 4.0)) * gustBand(p.xz);
        if (p.y < roofY(p.xz) + 0.05) vA = 0.0;                          // under a roof, an arcade or a bridge: no rain
        else { vec2 up = -vel.xz / max(-vel.y, 0.1);                       // in the lee of a wall: what fell here came from upwind
          for (int i = 0; i < ${lite ? 1 : 3}; i++) { float hh = ${lite ? '3.0' : '(i == 0 ? 1.2 : i == 1 ? 4.0 : 9.0)'}; if (p.y + hh < roofY(p.xz + up * hh) - 0.4) { vA = 0.0; break; } } }
        vS = position.x; vL = vA > 0.0 ? lampLit(p) : 0.0;
        gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(tail, 1.0);
      }`,
    fragmentShader: `uniform vec3 uCol; uniform float uK, uBig; varying float vA, vS, vL;
      void main() { gl_FragColor = vec4(uCol + vec3(1.0, 0.72, 0.42) * vL * 0.9, vA * uK * (0.21 + 0.05 * uBig - 0.14 * vS) * (1.0 + 1.2 * min(vL, 1.0))); }` }), 9);
  drops.geometry.setAttribute('aS', seeds(N, 4));

  // ------------------------------------------------ splash crowns: an upright card (the crown) and a flat one (its ring)
  const NS = lite ? 700 : 2600, SB = lite ? 17 : 24;
  const SU = { uCam: DU.uCam, uCol: { value: new THREE.Color() }, uT: { value: 0 }, uI: { value: 0 }, uYW: { value: P.CANAL.yWater }, uGustB: WU.uGustB, uLmp: WU.uLmp, uLmpK: WU.uLmpK, ...RU };
  const crowns = add(quad([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1], [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]), new THREE.ShaderMaterial({ uniforms: SU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `attribute vec4 aS; uniform vec3 uCam; uniform float uT, uI, uYW; varying vec2 vQ; varying float vP, vA, vR, vL, vH;
      ${ROOF_GL}${LAMP_GL}${BAND_GL}
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float T = uT * (2.6 + 1.6 * aS.w) + aS.z * 9.0, k = floor(T), ph = T - k; vec2 S = vec2(${SB.toFixed(1)});
        vec2 q = vec2(aS.x + hh(vec2(k, aS.y * 91.0)), aS.y + hh(vec2(aS.x * 77.0, k + 3.0))) * S;         // somewhere new each time
        q = uCam.xz + mod(q - uCam.xz + 0.5 * S, S) - 0.5 * S; q = floor(q * 8.0) / 8.0 + 0.06;
        vec2 rf = roofAt(q); float y = rf.x, big = 0.6 + 0.8 * aS.w, on = step(hh(vec2(k * 0.37, aS.w * 53.0)), clamp(uI * 1.15 * gustBand(q), 0.0, 1.0)); vA = 0.38;
        if (y < -4.05) { y = abs(q.y) < 5.0 && q.x < ${P.CANAL.lock.x0.toFixed(1)} ? uYW : -50.0; big *= 0.8; vA = 0.36; }     // the canal (the lock's chamber rises and falls: none there)
        if (rf.y > 0.75 || y > uCam.y + 0.02 || y < -20.0) on = 0.0;                                         // grass swallows them; roofs above your eyes are out of sight
        vec3 c = vec3(q.x, y + 0.012, q.y); float d = distance(c, cameraPosition); vA *= on * (1.0 - smoothstep(${(SB * 0.36).toFixed(1)}, ${(SB * 0.5).toFixed(1)}, d)) * smoothstep(0.3, 0.9, d);
        vQ = position.xy; vP = ph; vR = position.z; vH = fract(aS.w * 17.0 + k * 0.31);
        vec3 wp = c; vec2 side = normalize(vec2(-(c.z - cameraPosition.z), c.x - cameraPosition.x));
        float px = 1.0 + d * 0.1;                                                                        // kept to a couple of pixels far off
        if (position.z < 0.5) { wp.xz += side * position.x * 0.032 * big * px; wp.y += position.y * 0.052 * big * px; } else wp.xz += position.xy * 0.07 * big * (0.25 + 0.75 * ph);
        vL = vA > 0.0 ? lampLit(c) : 0.0;
        gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vQ; varying float vP, vA, vR, vL, vH;
      void main() {
        float a = 0.0;
        if (vR > 0.5) { float r = length(vQ); a = smoothstep(0.16, 0.0, abs(r - 0.82)) * (1.0 - vP) * 0.5; }
        else { float t = min(vP * 1.5, 1.0), up = 4.0 * t * (1.0 - t);                                    // five beads thrown out of the crown, then the jet that follows them
          for (int i = 0; i < 5; i++) { float f = float(i) - 2.0 + (vH - 0.5) * 0.7; vec2 b = vec2(f * 0.42 * (0.35 + 0.75 * t), up * (0.95 - 0.13 * f * f)); a = max(a, step(length((vQ - b) * vec2(1.0, 1.0)), 0.17)); }
          a = max(a, step(abs(vQ.x), 0.85 * (0.3 + t)) * step(vQ.y, 0.16) * (1.0 - t) * 0.8);
          float t2 = clamp((vP - 0.45) / 0.5, 0.0, 1.0); a = max(a, step(abs(vQ.x), 0.13) * step(vQ.y, 0.75 * sin(3.1416 * t2)) * step(0.001, t2) * 0.9); a *= 1.0 - 0.6 * vP; }
        if (a < 0.03) discard;
        gl_FragColor = vec4(uCol + vec3(1.0, 0.72, 0.42) * vL * 0.8, a * vA);
      }` }), 8);
  crowns.geometry.setAttribute('aS', seeds(NS, 4));

  // ------------------------------------------------ sheets of rain sweeping by
  const NC = lite ? 24 : 60, CB = 100;
  const CU = { uCam: DU.uCam, uCol: { value: new THREE.Color() }, uT: { value: 0 }, uK: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uLean: { value: new THREE.Vector2() }, uGustB: WU.uGustB, uFar: DU.uFar, ...RU };
  const sheets = add(quad([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]), new THREE.ShaderMaterial({ uniforms: CU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aS; uniform vec3 uCam; uniform vec2 uDrift, uLean; uniform float uK, uFar; varying vec2 vQ; varying float vA, vS; varying vec3 vW;
      ${BAND_GL}
      void main() {
        vec2 S = vec2(${CB.toFixed(1)}), q = uCam.xz + mod(aS.xy * S + uDrift - uCam.xz + 0.5 * S, S) - 0.5 * S; float d = distance(q, uCam.xz);
        vA = uK * smoothstep(11.0, 20.0, d) * (1.0 - smoothstep(34.0, 49.0, d)) * smoothstep(0.55, 1.15, gustBand(q)) * exp(-d / max(uFar * 0.6, 8.0));
        vec2 to = normalize(q - uCam.xz), side = vec2(-to.y, to.x); float H = 13.0, W = 5.0 + 3.0 * aS.z;
        vec3 p = vec3(q.x, uCam.y - 6.0, q.y); p.xz += side * position.x * W - uLean * position.y * H; p.y += position.y * H;
        vQ = vec2(position.x, position.y); vS = aS.w; vW = p;
        gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 uCol; uniform float uT; varying vec2 vQ; varying float vA, vS; varying vec3 vW;
      ${ROOF_GL}
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float col(float x, float y, float f, float sp) { float c = floor(x * f), h = hh(vec2(c, vS * 31.0)); float Y = y * (1.6 + h) + uT * sp * (0.8 + 0.4 * h) + h * 17.0, k = floor(Y); return step(0.52, hh(vec2(c, k))) * (1.0 - fract(Y)); }
      void main() {
        if (vW.y < roofY(vW.xz) + 0.1) discard;                             // no squall blows through a house
        float e = smoothstep(1.0, 0.35, abs(vQ.x)) * smoothstep(1.0, 0.55, vQ.y);
        float s = 0.4 + 0.75 * col(vQ.x + vS, vQ.y * 9.0, 46.0, 6.0) + 0.45 * col(vQ.x - vS, vQ.y * 13.0, 87.0, 7.5);
        gl_FragColor = vec4(uCol, vA * e * s * 0.17);
      }` }), 7);
  sheets.geometry.setAttribute('aS', seeds(NC, 4));

  // I: rain now 0..1; vx, vz: the wind (m/s); air: the colour of the light in the air; far: fog distance
  function update(dt, I, vx, vz, air, far) {
    const on = I > 0.008; drops.visible = on; crowns.visible = I > 0.05; sheets.visible = I > 0.3;
    if (!on) return;
    { const k = zoneAt(camera.getWorldPosition(_zp)); if (k !== zone) { zone = k; R.dirty = true; } }
    if (!R.tex || R.dirty) { R.dirty = false; roofMap(); }
    camera.getWorldPosition(DU.uCam.value);
    const sp = 3.6 + 5.6 * Math.min(1, I * 1.25), big = Math.min(1, I * 1.2);          // drops grow with the rain, and big ones fall faster
    DU.uVel.value.set(vx, -sp, vz); DU.uFall.value = (DU.uFall.value + sp * dt) % (B[1] * 16);
    const wrap = (v, m) => ((v % m) + m) % m;
    DU.uDrift.value.set(wrap(DU.uDrift.value.x + vx * dt, B[0]), wrap(DU.uDrift.value.y + vz * dt, B[2]));
    DU.uBig.value = big; DU.uK.value = Math.min(1, I * 9); DU.uFar.value = far; DU.uCol.value.copy(air);
    drops.geometry.instanceCount = Math.ceil(N * Math.min(1, 0.22 + 0.85 * I) * Math.min(1, I * 12));
    SU.uT.value = (SU.uT.value + dt) % 4096; SU.uI.value = Math.min(1, 0.04 + I); SU.uCol.value.copy(air).multiplyScalar(0.95); crowns.geometry.instanceCount = NS;
    CU.uT.value = SU.uT.value; CU.uK.value = Math.max(0, (I - 0.28) / 0.72); CU.uCol.value.copy(air); CU.uDrift.value.set(wrap(CU.uDrift.value.x + vx * dt * 1.1, CB), wrap(CU.uDrift.value.y + vz * dt * 1.1, CB)); CU.uLean.value.set(vx / sp, vz / sp); sheets.geometry.instanceCount = NC;
  }
  return { R, RU, roofMap, ROOF_GL, LAMP_GL, BAND_GL, drops, crowns, sheets, update, DU, SU, CU, counts: { drops: N, crowns: NS, sheets: NC } };
}
