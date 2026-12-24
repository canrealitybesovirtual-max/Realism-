// Cendrevoir: the looking glasses in the homes and the hotel (the 'glace' cell of shopart.mjs, laid by mirrorQ). It was one
// painted picture in every one of them. Now the reflected ray is traced per pixel through a plain furnished room (wall,
// floor, a window with its curtains, a door, a wardrobe), so it moves as you do; the size of the room and its curtains go
// by the house, its walls have the colour of the room the glass hangs in (the quad's vertex colour, divided out again). No second render, no uniforms per mirror (the shops' larger ones: mirror.mjs).
import { artUV } from './shopart.mjs';
const [u0, v0, u1, v1] = artUV('glace').map(v => v.toFixed(5));
export const GLACE = `
    bool isGlace(vec2 t) { return t.x > ${u0} && t.x < ${u1} && t.y > ${v0} && t.y < ${v1}; }
    vec3 glaceSee(vec2 uvA, vec3 p, float s, float day, vec3 tint) {
      vec2 g = (uvA - vec2(${u0}, ${v0})) / vec2(${u1} - ${u0}, ${v1} - ${v0}); vec3 n = normalize(cross(dFdx(p), dFdy(p))), v = normalize(p - cameraPosition); if (dot(v, n) > 0.0) n = -n;
      vec3 r = reflect(v, n), t = normalize(cross(vec3(0.0, 1.0, 0.0), n)), d = vec3(dot(r, t), r.y, max(dot(r, n), 0.02)); d += vec3(equal(d, vec3(0.0))) * 1e-4;
      vec3 q = vec3((g.x - 0.5) * 0.44, 1.2 + g.y * 0.6, 0.0), hi = vec3(d.x > 0.0 ? 1.5 + 0.6 * fract(s * 3.7) : -1.6 - 0.6 * fract(s * 7.1), d.y > 0.0 ? 2.55 : 0.0, 2.9 + fract(s * 5.3)), tt = (hi - q) / d; float k = min(tt.x, min(tt.y, tt.z)); vec3 h = q + d * k, c;
      vec3 W = max(tint / max(max(tint.r, tint.g), max(tint.b, 1e-3)), vec3(0.04)), wall = W * (0.5 + 0.14 * fract(s * 17.9)), wood = vec3(0.2, 0.118, 0.06);
      if (tt.y <= k) c = d.y > 0.0 ? vec3(0.66, 0.63, 0.56) : vec3(0.22, 0.14, 0.08) * (fract(h.x * 7.0) < 0.07 ? 0.6 : 1.0);
      else if (tt.z <= k) { vec2 w = h.xy - vec2(0.62 - 0.4 * fract(s * 2.3), 1.5); c = wall;
        if (abs(w.x) < 0.45 && abs(w.y) < 0.66) { c = vec3(0.92, 0.98, 1.04) * 1.35 * max(day, 0.03); if (abs(w.x) < 0.03 || abs(w.x) > 0.41 || abs(abs(w.y) - 0.22) < 0.018 || abs(w.y) > 0.62) c = vec3(0.62, 0.6, 0.55); }
        else if (abs(w.x) < 0.7 && h.y > 0.05 && h.y < 2.3) c = mix(vec3(0.42, 0.24, 0.18), vec3(0.36, 0.38, 0.3), step(0.5, fract(s * 23.1))) * (0.8 + 0.25 * sin(h.x * 58.0));
        else if (h.x < -0.5 && h.x > -1.55 && h.y < 1.95) c = wood * (abs(fract((h.x + 0.5) * 1.9) - 0.5) > 0.46 || abs(h.y - 1.05) < 0.03 ? 0.55 : 1.0); }
      else { c = wall * 0.82; if (abs(h.z - 1.5) < 0.42 && h.y < 2.02) c = vec3(0.4, 0.34, 0.26) * (abs(h.z - 1.5) > 0.37 || abs(h.y - 1.0) < 0.04 ? 0.6 : 1.0); else if (abs(h.z - 2.45) < 0.24 && abs(h.y - 1.55) < 0.18) c = abs(h.z - 2.45) > 0.205 || abs(h.y - 1.55) > 0.145 ? wood : vec3(0.4, 0.42, 0.34); }
      if (tt.y > k && h.y < 0.1) c *= 0.45; return c / W * (1.0 - 0.06 * k) * vec3(0.84, 0.87, 0.85); }`;
// the ground floors' picture material (one clone a room: SHOPLIT); sky: the day's light at the horizon
export function makeHomeMirrors(THREE, SHOPLIT, sky) {
  let n = 0; for (const e of SHOPLIT) { if (e.mat !== 'i_art') continue; n++; let s = 0; for (const ch of String(e.id)) s = (s * 31 + ch.charCodeAt(0)) % 997; const m = e.m, prev = m.onBeforeCompile, pk = m.customProgramCacheKey?.bind(m), seed = { value: s / 997 };
    m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.uniforms.uGlS = seed; sh.uniforms.uGlK = sky;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlP;').replace('#include <project_vertex>', '#include <project_vertex>\n vGlP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlP; uniform float uGlS; uniform vec3 uGlK;' + GLACE).replace('#include <map_fragment>', '#include <map_fragment>\n { vec3 gl = glaceSee(vMapUv, vGlP, uGlS, clamp(dot(uGlK, vec3(0.5, 0.9, 0.25)), 0.03, 1.0), vColor.rgb); if (isGlace(vMapUv)) diffuseColor.rgb = gl; }'); };
    m.customProgramCacheKey = () => (pk?.() ?? '') + '|glace1'; m.needsUpdate = true; }
  return n;
}
