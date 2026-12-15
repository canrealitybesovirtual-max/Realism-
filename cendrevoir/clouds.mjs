// Cendrevoir: drifting clouds and their shadows. One cloud layer 1500 m up (a sphere inside the sky dome, following
// the head): fair-weather cumulus broken by blue, thicker and greyer in drizzle, drifting on the WSW wind in real
// time; lit by the day, a darker underside and bright edges toward the sun. The same noise, projected along the sun,
// dims the direct sunlight on the town, the far hills, the valley and the trees, so cloud shadows slide over the land.
const NOISE = `
  uniform vec4 uCl; uniform vec3 uClSun;
  float clh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cln(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(clh(i), clh(i + vec2(1.0, 0.0)), f.x), mix(clh(i + vec2(0.0, 1.0)), clh(i + vec2(1.0, 1.0)), f.x), f.y); }
  float clf(vec2 p) { return 0.5 * cln(p) + 0.27 * cln(p * 2.1 + 3.7) + 0.15 * cln(p * 4.3 + 7.1) + 0.08 * cln(p * 8.9 + 1.3); }
  float clCover(vec2 q) { float n = clf(q * 0.0019 + uCl.xy); return smoothstep(0.98 - uCl.z, 1.2 - uCl.z, n); }
`;
export function makeClouds(THREE, rig, camera) {
  const U = { uCl: { value: new THREE.Vector4(0, 0, 0.45, 0.5) }, uClSun: { value: new THREE.Vector3(0, 1, 0) },
    uClLit: { value: new THREE.Color(1, 1, 1) }, uClDark: { value: new THREE.Color(0.6, 0.62, 0.66) }, uClA: { value: 1 }, uClCam: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: NOISE + `uniform vec3 uClLit, uClDark, uClCam; uniform float uClA; varying vec3 vD;
      void main() { vec3 d = normalize(vD); if (d.y < 0.015) discard;
        float t = (1500.0 - uClCam.y) / max(d.y, 0.03); vec2 q = uClCam.xz + d.xz * t;
        float c = clCover(q); if (c < 0.004) discard;
        float c2 = clCover(q + uClSun.xz * 260.0);                                   // toward the sun: a lit edge where the cloud thins
        float sunSide = clamp(0.55 + (c - c2) * 2.0, 0.0, 1.0), fw = pow(max(dot(d, uClSun), 0.0), 6.0);
        vec3 col = mix(uClDark, uClLit, sunSide) + uClLit * fw * (1.0 - c) * 0.6;
        gl_FragColor = vec4(col, c * smoothstep(0.015, 0.16, d.y) * uClA); }` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2150, 32, 12), mat); sky.renderOrder = -0.95; sky.frustumCulled = false; rig.add(sky);
  // the shadows: chained onto a lit (Lambert) material, dimming its direct light
  function shade(m) {
    if (!m) return;
    const prev = m.onBeforeCompile, k0 = m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
      sh.uniforms.uCl = U.uCl; sh.uniforms.uClSun = U.uClSun;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;')
        .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 cw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cw = instanceMatrix * cw;
        #endif
          vCW = (modelMatrix * cw).xyz; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;' + NOISE)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (uCl.w > 0.001) { vec2 q = vCW.xz + uClSun.xz * (1500.0 - vCW.y) / max(uClSun.y, 0.1); reflectedLight.directDiffuse *= 1.0 - uCl.w * clCover(q); }`);
    };
    m.customProgramCacheKey = () => k0 + '|cl'; m.needsUpdate = true;
  }
  const wind = new THREE.Vector2(0.93, -0.36);
  function update(dt, o) {          // o: sunDir, sunEl (deg), fog colour, sun colour, day 0..1, rain 0..1, mist 0..1, t (s)
    U.uCl.value.x += wind.x * dt * 9 * 0.0019; U.uCl.value.y += wind.y * dt * 9 * 0.0019;          // 9 m/s at cloud height
    const cover = U.force ?? Math.min(0.95, 0.36 + 0.14 * Math.sin(o.t * 0.0021) * Math.sin(o.t * 0.0013 + 1) + 0.55 * o.rain);
    U.uCl.value.z = cover; U.uCl.value.w = 0.75 * Math.max(0, Math.min(1, o.sunEl / 4)) * (1 - o.rain) * (1 - 0.8 * o.mist);
    const nk = 1 - o.day, ml = o.moon ? o.moon.light : 0;               // at night: lit by the moon if it is up, else dark over the town's glow
    U.uClSun.value.copy(nk > 0.5 && ml > 0.01 ? o.moon.dir : o.sunDir); camera.getWorldPosition(U.uClCam.value);
    U.uClLit.value.copy(o.fog).lerp(o.sunCol, 0.55).multiplyScalar((0.55 + 0.6 * o.day) * (o.day + nk * (0.2 + 1.1 * ml)));
    U.uClDark.value.copy(o.fog).multiplyScalar(0.62 + 0.12 * o.rain).multiplyScalar(o.day + nk * (0.55 + 0.6 * ml));
    U.uClLit.value.r += 0.010 * nk; U.uClLit.value.g += 0.0065 * nk; U.uClLit.value.b += 0.003 * nk;   // sodium-warm town lamps light the undersides
    U.uClDark.value.r += 0.008 * nk; U.uClDark.value.g += 0.005 * nk; U.uClDark.value.b += 0.0025 * nk;
    U.uClA.value = (0.25 + 0.75 * o.day) * (1 - 0.6 * o.mist);
  }
  return { shade, update, U, sky };
}
