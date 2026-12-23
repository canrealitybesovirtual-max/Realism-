// Cendrevoir: snow, the shared shader (snow.mjs drives it). Snow lies on what faces the sky, not on a material: this puts
// it into three's own Lambert shader, so every wall top, sill, bench, boat, branch and hill in the game takes it without
// a word in its module, and nothing is recompiled when the first flake falls (the code is there from the start behind
// one test of uniforms that are all zero in the green half of the year).
//   installSnow(THREE) once, before any material is drawn. SNOW_U: the shared uniforms (one object for every material).
//   A material opts out with defines SN_OFF (animals, what you hold); SN_K scales it (grass blades), SN_GND marks ground
//   (drifts, trodden ways, swept doorsteps), SN_ROOF tiles (they shed their snow, house by house).
// snA: depth on open ground, powder 0..1, on roofs that still hold their snow, on roofs that have shed it (metres)
// snB: how far the roofs have shed 0..1, how trodden the ways are 0..1, slush 0..1, hoar frost 0..1
// snC: melted off the sunny side 0..1, sun direction x z, snow-blown walls 0..1;  snE: depth on the hills 400 m up, frozen ground 0..1, whether the map of the roofs is drawn, 0 (vectors only: three compares a lone float by reference and would never send it again)
export const F = (...v) => ({ value: Float32Array.from(v) });
export const SNOW_U = { snA: F(0, 0, 0, 0), snB: F(0, 0, 0, 0), snC: F(0, 0, 1, 0), snE: F(0, 0, 0, 0), snSB: F(0, 0, 1, 1), snRB: F(0, 0, 1, 1), snStair: F(0, 0, 0, 0), snSite: { value: null }, snRoof: { value: null } };
export const SNOW_GL = `
  uniform vec4 snA, snB, snC, snE, snSB, snRB, snStair; uniform sampler2D snSite, snRoof;
  float snh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float snv(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(snh(i), snh(i + vec2(1.0, 0.0)), f.x), mix(snh(i + vec2(0.0, 1.0)), snh(i + vec2(1.0, 1.0)), f.x), f.y); }
  float snTop(vec2 xz) { vec2 uv = (xz - snRB.xy) * snRB.zw; if (snE.z < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -50.0;
    vec4 c = textureLod(snRoof, vec2(uv.x, 1.0 - uv.y), 0.0); return (c.r * 255.0 + c.g) / 255.0 * 72.0 - 8.0; }
  float snOpen(vec3 p) {                    // open to the sky? A little blows in under an edge, most from the west-south-west
    if (p.y > snTop(p.xz) - 0.36) return 1.0;
    float o = 0.0, y = p.y + 0.36; o += 0.5 * step(snTop(p.xz + vec2(-0.45, 0.17)), y) + 0.22 * step(snTop(p.xz + vec2(0.17, 0.45)), y) + 0.22 * step(snTop(p.xz + vec2(-0.17, -0.45)), y) + 0.16 * step(snTop(p.xz + vec2(0.45, -0.17)), y);
    return min(o, 0.7); }
  vec4 snPlace(vec2 xz) {                   // drift (x 2.55), trodden, tree crowns overhead, swept (snowplan.mjs); the plain land outside
    vec2 uv = (xz - snSB.xy) * snSB.zw; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.392, 0.0, 0.0, 0.0);
    return textureLod(snSite, vec2(uv.x, uv.y * 0.5), 0.0); }
  float snGround(vec3 p, vec4 s) {          // how deep it lies here on the ground (without footprints)
    float d = snA.x * (s.r * 2.55) * (1.0 - 0.55 * s.b), t = smoothstep(0.1, 0.8, s.g) * snB.y;
    d *= 0.74 + 0.34 * snv(p.xz * 0.45) + 0.18 * snv(p.xz * 1.7 + 9.0);
    d *= 1.0 - t * (0.76 + 0.2 * snv(p.xz * 1.9 + 4.0)); d = max(0.0, d - snB.z * (0.004 + t * 0.05 * snv(p.xz * 0.8 + 2.0)));      // a thaw goes through to the wet setts where people walk
    return d * (1.0 - 0.94 * s.a * smoothstep(0.0, 0.3, snB.y)); }
  float snShed(vec2 xz, float soft) {       // 1 where the roof here has let its snow go: each house in its turn, the sheet leaving the ridge first
    if (snB.x < 0.001) return 0.0; vec2 uv = (xz - snSB.xy) * snSB.zw; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return step(0.5, snB.x);
    ivec2 sz = textureSize(snSite, 0); vec4 r = texelFetch(snSite, ivec2(uv * vec2(sz.x, sz.y / 2)) + ivec2(0, sz.y / 2), 0); if (r.b < 0.5) return 0.0;
    float q = (snB.x * 1.08 - r.r * 0.92) / 0.08; return soft > 0.5 ? step(1.0, q) : step(1.0 - r.g, q - 0.001); }
  vec3 snWhite(vec3 p, float dirt) {        // the snow's own colour: a coarse grain, a breath of blue; grey and brown where it is trodden
    float g = snv(floor(p.xz * 16.0) * 0.31) * 0.6 + snh(floor(p.xz * 16.0)) * 0.4; vec3 c = vec3(0.80, 0.83, 0.87) * (0.93 + 0.1 * g);
    return mix(c, vec3(0.45, 0.43, 0.40) * (0.75 + 0.45 * g), dirt); }`;
const MAIN = `
  #ifndef SN_K
  #define SN_K 1.0
  #endif
  void snowOn(inout vec3 col, inout vec3 nv) {
    vec3 wn = nv * mat3(viewMatrix); float up = wn.y;
    #ifdef SN_UP
    up = max(up, SN_UP);                                       // needles and leaves: the snow sits on the bough, whichever way the card faces
    #elif defined(SN_STICK)
    up = max(up, 0.0) * 1.7;                                    // it clings along a branch steeper than it lies on a roof
    #endif
    #ifndef SN_LAND
    if (up < 0.16 && snA.x > 0.004 && cameraPosition.y < 60.0) { vec3 sp0 = cameraPosition - vViewPosition * mat3(viewMatrix); if (all(greaterThan(sp0.xz, snStair.xy)) && all(lessThan(sp0.xz, snStair.zw))) { col = mix(col, snWhite(sp0, 0.2), 0.78 * smoothstep(0.004, 0.05, snA.x)); return; } }        // the long stair up to the Belvedere: its risers are dusted too (and do not shimmer from afar)
    #endif
    if (up < 0.16 || dot(vViewPosition, vViewPosition) < 0.6) return;                                   // (what you hold before your eyes stays clear)
    vec3 p = cameraPosition - vViewPosition * mat3(viewMatrix); float far = distance(p.xz, cameraPosition.xz);
    #ifdef SN_LAND
    float d = mix(snA.x, max(snE.x, snA.x), clamp((p.y - 8.0) / 380.0, 0.0, 1.0)), op = 1.0; vec4 s = vec4(0.392, 0.0, 0.0, 0.0);
    #else
    float op = snOpen(p); if (op < 0.02) return; vec4 s = vec4(0.392, 0.0, 0.0, 0.0);
      #ifdef SN_GND
      s = snPlace(p.xz); float d = snGround(p, s) * op;
      #elif defined(SN_ROOF)
      float d = mix(snA.z, snA.w, snShed(p.xz, 0.0)) * op;
      #else
      float d = snA.x * 0.92 * op;
      #endif
    #endif
    d *= 1.0 - snC.x * clamp(dot(wn.xz, snC.yz) * 1.7, 0.0, 1.0);                                  // the sunny side goes first
    #ifdef SN_GND
    float slope = smoothstep(0.14, 0.42, up);                                                     // grass holds it on a bank no roof would
    #else
    float slope = smoothstep(0.2, 0.72, up);
    #endif
    vec2 q = floor(p.xz * 16.0 + p.y * 8.0) / 16.0;
    float n = snv(q * 1.3) * 0.45 + snv(q * 5.0 + 3.0) * 0.35 + snh(q * 7.0) * 0.2, lum = dot(col, vec3(0.3, 0.6, 0.1));
    float thr = (n * 0.02 + 0.004 - clamp(lum - 0.2, -0.2, 0.3) * 0.012) * (1.0 + 2.0 * (1.0 - slope));   // a thin fall lies in patches first, on the pale stones before the dark joints
    float k = smoothstep(thr - 0.002, thr + 0.006, d * slope) * SN_K;
    #ifdef SN_UP
    k *= 0.25 + 0.75 * smoothstep(0.42, 0.62, snv(p.xz * 2.1 + p.y * 1.3) * 0.7 + 0.3 * snh(floor(p.xz * 12.0 + p.y * 9.0)));
    k *= 1.0 - 0.85 * smoothstep(0.06, 0.5, -(vViewPosition * mat3(viewMatrix)).y / length(vViewPosition));      // from under the bough you see its dark side
    #endif
    #ifdef SN_FEW
    k *= smoothstep(0.5, 0.62, snv(p.xz * 2.6 + p.y * 1.9) * 0.6 + 0.4 * snh(floor(p.xz * 14.0 + p.y * 11.0)));                                  // ivy on a wall: a leaf here and there
    #endif
    float dirt = clamp(smoothstep(0.1, 0.8, s.g) * snB.y * 0.6 + snB.z * 0.35, 0.0, 0.85);
    #ifdef SN_ROOF
    dirt *= 0.3;
    #endif
    float hf = snB.w * op * smoothstep(0.16, 0.6, up) * (1.0 - 0.75 * s.g) * (0.5 + 0.34 * snv(p.xz * 2.3 + p.y) + 0.3 * (snh(floor(p.xz * 24.0) + floor(p.y * 24.0) * 1.7) - 0.4) * (1.0 - smoothstep(3.0, 16.0, far)));
    #ifdef SN_GND
    hf *= SN_GND;
    #endif
    if (k <= 0.0) { col = mix(col, vec3(0.66, 0.71, 0.76), hf * 0.62); return; }
    col *= 1.0 - 0.42 * smoothstep(0.0, 0.5, k) * (1.0 - snE.y * 0.6);                                                // the wet dark edge
    col = mix(mix(col, vec3(0.66, 0.71, 0.76), hf * 0.5), snWhite(p, dirt), k); snK = k;
    vec2 g = vec2(snv(p.xz * 3.1 + 0.35) - snv(p.xz * 3.1), snv(p.zx * 3.1 + 5.35) - snv(p.zx * 3.1 + 5.0)) * (0.5 * (1.0 - smoothstep(10.0, 40.0, far)));
    vec3 w2 = normalize(mix(wn, vec3(0.0, 1.0, 0.0), 0.35) + vec3(g.x, 0.0, g.y)); nv = normalize(mix(nv, (viewMatrix * vec4(w2, 0.0)).xyz, k)); }`;
let done = false;
export function installSnow(THREE) {
  if (done) return; done = true; const C = THREE.ShaderChunk, UU = THREE.UniformsUtils, clone = UU.clone;
  const px = (r, g, b, a) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a, r, g, b, a]), 1, 2); t.needsUpdate = true; return t; };
  SNOW_U.snSite.value = px(100, 0, 0, 0); SNOW_U.snRoof.value = px(0, 0, 0, 255);
  const L = THREE.ShaderLib.lambert;
  UU.clone = src => { const u = clone(src); if (src === L.uniforms) Object.assign(u, SNOW_U); return u; };      // the same objects for every material: set once, seen by all
  C.common += '\nfloat snK = 0.0;';                                                                         // how much of this pixel is snow (tex.mjs asks: snow does not shine wet)
  C.lights_lambert_pars_fragment += SNOW_GL + MAIN;
  C.lights_lambert_fragment = '#ifndef SN_OFF\nif (snA.x + snA.z + snA.w + snE.x + snB.w > 0.0005) snowOn(diffuseColor.rgb, normal);\n#endif\n' + C.lights_lambert_fragment;
}
// everything a maker adds to the scene that must stay clear of snow: animals, what is in your hands
export function noSnow(scene, M, make) {
  const n = scene.children.length, r = make(), own = new Set(Object.values(M));
  for (const c of scene.children.slice(n)) offSnow(c, own); return r;
}
export function offSnow(root, own) { root.traverse(m => { for (const t of [].concat(m.material ?? [])) if (t.isMeshLambertMaterial && !own?.has(t) && !t.defines?.SN_OFF) t.defines = { ...(t.defines || {}), SN_OFF: 1 }; }); return root; }
// light laid flat on the ground (lamp pools): drifts rise above it, so its depth is that of the snow's highest top on the same line of sight
export function overSnow(m) { const was = m.onBeforeCompile, key = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : was.toString();
  m.onBeforeCompile = (sh, re) => { was.call(m, sh, re); sh.uniforms.snA = SNOW_U.snA; const v = sh.vertexShader, i = v.lastIndexOf('}');
    sh.vertexShader = 'uniform vec4 snA;\n' + v.slice(0, i) + '{ vec4 wq = modelMatrix * vec4(position, 1.0); float H = cameraPosition.y - wq.y; if (snA.x > 0.0004 && H > 0.05) { vec4 mq = viewMatrix * wq; mq.xyz *= 1.0 - min(snA.x * 2.2 / H, 0.9); vec4 cq = projectionMatrix * mq; gl_Position.z = cq.z / cq.w * gl_Position.w; } }\n}'; };
  m.customProgramCacheKey = () => key + '|oversnow'; return m; }
export function defSnow(m, d) { if (m) m.defines = { ...(m.defines || {}), ...d }; }
