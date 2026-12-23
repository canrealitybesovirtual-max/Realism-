// Cendrevoir: fog lying in the valley. On October nights cold air pools on the valley floor and by dawn the fields,
// the lake and the canal outside the walls lie under banks of mist, the vineyards and the castle hill standing out of
// it; the sun burns it off by mid-morning. Three thin layers 2, 6 and 11 m up (the valley floor is 0-11 m), patchy
// by slow drifting noise, lit by the low sun from above, faded near you so you never see a sheet's edge, never inside
// the walls (the town's own mist is weather.mjs). The hills above the layers hide them (depth), so the fog follows
// the lie of the land.
export function makeValleyFog(THREE, scene) {
  const U = { uK: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uCam: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uK, uT; uniform vec3 uCol, uLit, uCam; varying vec3 vW;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float ob = max(abs(vW.x) - 128.0, abs(vW.z) - 134.0); if (ob < 0.0) discard;   // the walled town: none inside, thickening over 70 m outside
        vec2 q = vW.xz / 260.0 + vec2(uT * 0.004, uT * 0.0016) + vW.y * 0.37;
        float m = 0.55 * n(q) + 0.3 * n(q * 2.3 + 4.1) + 0.15 * n(q * 5.1 + 8.3);
        float d = distance(vW.xz, uCam.xz);
        float a = uK * smoothstep(0.38, 0.72, m) * smoothstep(25.0, 140.0, d) * (1.0 - smoothstep(1700.0, 2300.0, d)) * smoothstep(0.0, 70.0, ob) * (1.0 - 0.45 * smoothstep(15.0, 90.0, uCam.y - vW.y));   // (from the hills you look down through it: fields and trees show, it is no snow)
        if (a < 0.004) discard;
        gl_FragColor = vec4(mix(uCol, uLit, 0.5 + 0.5 * m), a * 0.42);
      }` });
  const geo = new THREE.PlaneGeometry(4800, 4800, 1, 1).rotateX(-Math.PI / 2);
  const layers = [2, 6, 11].map((y, i) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.renderOrder = 3 + i * 0.01; m.frustumCulled = false; m.visible = false; scene.add(m); return m; });
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const F = { U, layers, force: null, k: 1, late: 0 };                         // k, late: the season's share of October's fog, hours the sun rises later (seasonlooks.mjs)
  // min: local minutes; mode: the mist setting (1 = Clear: none); rain 0..1; fog, sun: colours; sunUp 0..1
  F.update = (dt, cam, min, mode, rain, fog, sunCol, sunUp) => {
    const t = (min + 1440 - 120 - F.late * 60) % 1440;                      // from 02:00
    const k = F.force ?? (sm(0, 180, t) * (1 - sm(390, 525, t)) * (mode === 1 ? 0 : 1) * (1 - 0.6 * rain) * F.k);   // forms after 02:00, thickest at dawn, gone by 10:45
    U.uK.value = k; const on = k > 0.01; for (const l of layers) l.visible = on; if (!on) return;
    U.uT.value += dt; cam.getWorldPosition(U.uCam.value);
    U.uCol.value.copy(fog).multiplyScalar(0.9);
    U.uLit.value.copy(fog).lerp(sunCol, 0.35 * sunUp).multiplyScalar(1 + 0.25 * sunUp);
  };
  return F;
}

// Dew on the grass at dawn: tiny glints that come and go as you move (each droplet catches the sun only from some
// angles), the grass a shade darker and bluer while it is wet; dried off by about ten. Chained onto the grass material
// (before the cloud shadows); one uniform, a hash per 5 cm cell.
export function addDew(THREE, mat) {
  const U = { uDew: { value: 0 }, uDewSun: { value: 0 } };
  const prev = mat.onBeforeCompile, k0 = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
    sh.uniforms.uDew = U.uDew; sh.uniforms.uDewSun = U.uDewSun;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDewW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDewW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDewW; uniform float uDew, uDewSun;\nfloat dwh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vec3(0.88, 0.92, 0.98), uDew);')
      .replace('#include <fog_fragment>', `if (uDew * uDewSun > 0.01) { vec3 c = floor(vDewW * 20.0);
          float g = step(0.982, dwh(c)) * step(0.72, dwh(c + floor(cameraPosition * 3.0) * 0.37));   // which drops glint depends on where you stand
          float fade = 1.0 - smoothstep(6.0, 22.0, distance(vDewW, cameraPosition));
          float sunlit = clamp(dot(reflectedLight.directDiffuse, vec3(0.33)) * 4.0, 0.0, 1.0);   // only drops in the sun glint
          gl_FragColor.rgb += vec3(1.0, 0.98, 0.92) * g * fade * sunlit * uDew * uDewSun * 1.6; }
        #include <fog_fragment>`);
  };
  mat.customProgramCacheKey = () => k0 + '|dew'; mat.needsUpdate = true;
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return { U, k: 1, late: 0, update(min, sunEl, rain, sunK) {          // dew from 03:00, gone by about 10:00 (sooner in full sun); glints need the sun
    const m = min - this.late * 60; U.uDew.value = Math.max(rain * 0.5, sm(180, 300, m) * (1 - sm(540, 610, m)) * this.k);
    U.uDewSun.value = sm(0.5, 4, sunEl) * sunK;
  } };
}
