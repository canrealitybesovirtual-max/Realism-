// Cendrevoir: rain darkens the stone, sand and soil that the weathering pass in tex.mjs does not cover (hydrant beds, covers,
// corner stones, graves, the boules court, door steps, cigarette papers). One shared wetness (WET, set by weather.mjs through
// M.weatherU.uWet) multiplies the albedo; faces that look down or stand under something stay as they are only roughly (n.y).
export const WET = { value: 0 };
export function wets(mat, k = 0.42, flat = false) {
  const prev = mat.onBeforeCompile, old = mat.customProgramCacheKey?.bind(mat), own = Object.hasOwn(mat, 'customProgramCacheKey');
  mat.onBeforeCompile = (s, r) => { prev?.call(mat, s, r); s.uniforms.uWetAll = WET;
    s.vertexShader = 'varying float vWetN;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 { vec3 wn = normal;
#ifdef USE_INSTANCING
 wn = mat3(instanceMatrix) * wn;
#endif
 vWetN = ${flat ? '1.0' : 'smoothstep(-0.45, 0.35, (modelMatrix * vec4(wn, 0.0)).y)'}; }`);
    s.fragmentShader = 'uniform float uWetAll; varying float vWetN;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= 1.0 - ${k.toFixed(2)} * uWetAll * vWetN;`); };
  mat.customProgramCacheKey = () => (own ? old() : '') + '|wet' + k + flat; return mat;
}
