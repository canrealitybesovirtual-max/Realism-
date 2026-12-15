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
  let t = 0;
  function update(dt) {
    t += dt; const g = 0.45 + 0.35 * Math.sin(t * 0.11) * Math.sin(t * 0.047 + 1.3) + 0.2 * Math.max(0, Math.sin(t * 0.31 + Math.sin(t * 0.07) * 3));   // slow swells and gusts
    U.uW.value.x = t; U.uW.value.w = Math.max(0.1, g);
  }
  return { add, update, U };
}
