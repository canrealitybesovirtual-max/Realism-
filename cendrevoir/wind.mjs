// Cendrevoir: wind in the trees. A vertex sway chained onto the foliage materials: the crown leans downwind with the
// gusts (more the higher up), each tree in its own phase, the leaves and boughs flutter. Instanced trees take their
// phase from their place; the offset is added in view space after three's projection chunk (no CPU work, no new draws).
export function makeWind(THREE) {
  const U = { uW: { value: new THREE.Vector4(0, 0.93, -0.36, 0.7) } };     // time, wind direction x / z (WSW wind blowing ENE), gust 0..1
  function add(mat, h0, H, flutter, sway, key) {
    if (!mat) return;
    const prev = mat.onBeforeCompile, k0 = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : mat.customProgramCacheKey();
    const uWH = { value: new THREE.Vector4(h0, H, flutter, sway) };
    mat.onBeforeCompile = (sh, r) => {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
      sh.uniforms.uW = U.uW; sh.uniforms.uWH = uWH;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uW, uWH;')
        .replace('#include <project_vertex>', `#include <project_vertex>
        {
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 ip = vec2(0.0);
        #endif
          float hh = clamp((transformed.y - uWH.x) / uWH.y, 0.0, 1.3), ph = dot(ip, vec2(0.13, 0.17));
          float sway = (0.55 + 0.45 * sin(uW.x * 1.1 + ph)) * uW.w + 0.25 * sin(uW.x * 2.6 + ph * 1.7);
          float fl = sin(uW.x * 6.3 + dot(transformed, vec3(3.1, 2.3, 4.7)) + ph) * uWH.z * (0.4 + uW.w);
          vec3 off = vec3(uW.y, 0.0, uW.z) * (sway * hh * hh * uWH.w) + vec3(fl, fl * 0.6, -fl) * hh;
        #ifdef USE_INSTANCING
          mvPosition.xyz += (viewMatrix * vec4(off, 0.0)).xyz; gl_Position = projectionMatrix * mvPosition;
        #endif
        }`);
    };
    mat.customProgramCacheKey = () => k0 + '|wind-' + key; mat.needsUpdate = true;
  }
  U.uW.phase = { value: 0 }; U.uW.fold = { value: 0 };      // the flags' wave clocks: they run faster in a blow (summed, so a gust never makes them jump)
  let t = 0, gu = 0.5, sw = 0;
  const blow = { v: 2, x: 1.9, z: -0.7 };                     // the wind at street level (m/s): what slants the rain
  function update(dt, storm = 0) {                          // storm 0 (a breeze) .. 1 (a thunderstorm's squalls)
    t += dt; const g = 0.45 + 0.35 * Math.sin(t * 0.11) * Math.sin(t * 0.047 + 1.3) + 0.2 * Math.max(0, Math.sin(t * 0.31 + Math.sin(t * 0.07) * 3));   // slow swells and gusts
    const sq = Math.pow(Math.max(0, 0.5 + 0.5 * Math.sin(t * 0.52 + 2.2 * Math.sin(t * 0.19))), 2) * 0.75 + 0.25 * Math.max(0, Math.sin(t * 1.3 + Math.sin(t * 0.4) * 2));   // squalls: a few seconds each, the strongest pressing everything over
    const want = Math.max(0.1, g) * (1 - 0.35 * storm) + storm * (0.45 + 1.05 * sq); gu += (want - gu) * Math.min(1, dt * 2.5);
    sw = 0.32 * storm * Math.sin(t * 0.23) * Math.sin(t * 0.11 + 1);                                           // it veers and backs as they pass
    const a = Math.atan2(-0.36, 0.93) + sw, w = U.uW.value; w.x = t; w.y = Math.cos(a); w.z = Math.sin(a); w.w = gu; const g1 = Math.min(1.4, gu);
    U.uW.phase.value = (U.uW.phase.value + dt * (6 + 7 * g1)) % 6283.1853; U.uW.fold.value = (U.uW.fold.value + dt * (2.5 + 3 * g1)) % 6283.1853;
    blow.v = 0.9 + 1.2 * Math.min(1, gu) + storm * (1.6 + 4.4 * Math.min(1.3, gu)); blow.x = w.y * blow.v; blow.z = w.z * blow.v;
  }
  return { add, update, U, blow };
}
