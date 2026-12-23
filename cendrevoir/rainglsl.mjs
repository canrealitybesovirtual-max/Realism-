// Cendrevoir: the rain's shared shader pieces (tex.mjs ground and canal, puddles.mjs). Rings where drops land, the wake
// of your own steps in standing water, the white flecks of drops bouncing off stone and water, and the low spots of the
// paving (a map baked by runoff.mjs: R = how low a spot is, G = open to the sky at street level, B = the same down on
// the wharves), so the passages, the bridges' arches and the bandstand keep dry feet.
export const rainUniforms = THREE => ({
  uMir: { value: new THREE.Color(0.6, 0.65, 0.7) },                            // the sky as standing water shows it: never brighter than the sky itself
  uRainI: { value: 0 }, uRT: { value: 0 }, uPudL: { value: 0 }, uGustB: { value: new THREE.Vector4(0.93, -0.36, 0, 0) },   // rain now 0..1, clock, puddle level 0..1; gust bands: direction, travel, strength
  uPud: { value: (() => { const t = new THREE.DataTexture(new Uint8Array([0, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })() },
  uRoof: { value: (() => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; })() }, uRoofB: { value: new THREE.Vector4(0, 0, 1, 1) }, uRoofOn: { value: 0 },   // the top-down map of the town (rainfall.mjs)
  uStep: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -999, -99, 0)) } });                                // your last six steps in water: x, z, when, how hard
export const RAIN_DECL = `
  uniform float uRainI, uRT, uPudL; uniform vec4 uGustB; uniform vec4 uStep[6]; uniform sampler2D uPud, uRoof; uniform vec4 uRoofB; uniform float uRoofOn;
  float rrh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;
// surface slope (gradient) of the rings. Each cell of a few layers gets a drop now and then, somewhere new every time;
// more cells and bigger drops the harder it rains.
export const RINGS = `
  vec2 rainRings(vec2 p, float t, float I) {
    vec2 g = vec2(0.0);
    for (int l = 0; l < 3; l++) {
      float fl = float(l), cs = 0.62 - 0.17 * fl; vec2 q = p / cs + fl * vec2(0.37, 0.71), c = floor(q), f = fract(q) - 0.5;
      float h = rrh(c + fl * 13.1), T = t * (0.75 + 0.6 * h) + h * 7.0, k = floor(T), ph = T - k;
      if (rrh(c + k * 0.618 + 5.3) > clamp(0.3 + I * 1.5 - fl * 0.28, 0.0, 1.0)) continue;
      vec2 o = vec2(rrh(c + k * 1.37 + 3.7), rrh(c + k * 2.11 + 8.1)) * 0.5 - 0.25, dd = f - o; float r = length(dd), R = ph * 0.5;
      float qq = (r - R) * 24.0, w = exp(-qq * qq) * (1.0 - ph) * (1.0 - ph);   // qq * qq: pow() of a negative base is undefined on Apple GPUs
      g += (r > 1e-3 ? dd / r : vec2(0.0)) * sin((r - R) * 52.0) * w * (0.75 + 0.7 * I);
    }
    return g; }
  vec2 stepRings(vec2 p, float t) {           // three rings running out from where you trod
    vec2 g = vec2(0.0);
    for (int i = 0; i < 6; i++) { float a = t - uStep[i].z; if (a < 0.0 || a > 1.7) continue;
      vec2 dd = p - uStep[i].xy; float r = length(dd), R = 0.1 + a * 0.95; if (r > R + 0.3) continue;
      float e = (r - R) * 5.0, w = exp(-e * e) * exp(-a * 2.0) * uStep[i].w;
      g += (r > 1e-3 ? dd / r : vec2(0.0)) * sin((r - R) * 34.0) * w * 1.25; }
    return g; }
  float bounce(vec2 p, float t, float I, float d) {   // drops bursting on a hard surface: a fleck of white, a frame or two long, a hand's breadth across
    if (I < 0.1 || d > 20.0) return 0.0;
    float s = 0.0;
    for (int l = 0; l < 2; l++) { vec2 q = p / (0.09 + 0.05 * float(l)) + float(l) * 7.7, c = floor(q), f = fract(q) - 0.5; float h = rrh(c + 3.3 * float(l)), T = t * (5.0 + 3.0 * h) + h * 9.0, k = floor(T), ph = T - k;
      if (rrh(c + k * 0.713) > I * I * 0.26 + 0.004) continue;
      vec2 o = vec2(rrh(c + k * 1.9 + 1.1), rrh(c + k * 1.3 + 6.1)) * 0.6 - 0.3; float r = length(f - o), R = 0.08 + 0.26 * ph;
      s += (1.0 - ph) * (smoothstep(0.1, 0.03, abs(r - R)) * 0.6 + smoothstep(0.12, 0.05, r) * (1.0 - ph)); }
    return s * (1.0 - smoothstep(8.0, 20.0, d)); }
  vec2 townAt(vec2 xz) { vec2 uv = (xz - uRoofB.xy) * uRoofB.zw; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(-50.0, 0.0);
    vec4 c = texture2D(uRoof, vec2(uv.x, 1.0 - uv.y)); return vec2((c.r * 255.0 + c.g) / 255.0 * 72.0 - 9.0 + uRoofOn, c.b); }
  vec3 townMirror(vec3 P, vec3 R, vec3 sky, float lamps) {   // what standing water mirrors: the reflected ray walked through the map of the town, so the roofs' own skyline stands on its head in it
    float h = max(length(R.xz), 0.04), sl = R.y / h; vec2 dir = R.xz / h; float s0 = 0.0, s = 1.2; bool hit = false; vec2 t = vec2(0.0);
    if (uRoofOn < 0.5 || sl > 4.0) return uRoofOn < 0.5 ? mix(sky * 0.3, sky, smoothstep(0.1, 0.42, R.y)) : sky;
    for (int i = 0; i < 9; i++) { t = townAt(P.xz + dir * s); if (P.y + s * sl < t.x - 0.1) { hit = true; break; } s0 = s; s = s * 1.45 + 0.6; }
    if (!hit) return sky;
    for (int i = 0; i < 4; i++) { float m = 0.5 * (s0 + s); vec2 q = townAt(P.xz + dir * m); if (P.y + m * sl < q.x - 0.1) { s = m; t = q; } else s0 = m; }
    vec2 w = P.xz + dir * s; float y = P.y + s * sl, id = rrh(floor(w / 7.0));
    if (t.y > 0.3 && t.y < 0.7 && y > t.x - 0.9) return sky * vec3(0.2, 0.13, 0.11);                       // tiles
    vec3 c = sky * mix(vec3(0.3, 0.27, 0.22), vec3(0.17, 0.13, 0.11), id); float u = (abs(dir.x) > abs(dir.y) ? w.y : w.x) / 2.3;
    if (y > 0.9 && abs(fract(u) - 0.5) < 0.22 && abs(fract((y - 0.6) / 3.1) - 0.5) < 0.27) { c = sky * 0.09; if (rrh(floor(vec2(u, (y - 0.6) / 3.1)) + id) < 0.4) c += vec3(1.0, 0.62, 0.3) * 0.5 * lamps; }
    return c; }
  float gustBand(vec2 p) {                   // squalls: bands of heavier rain sweeping over the ground with the wind
    float a = dot(p, uGustB.xy) - uGustB.z, b = dot(p, vec2(-uGustB.y, uGustB.x));
    return mix(1.0, 0.45 + 0.75 * (0.5 + 0.5 * sin(a * 0.16 + sin(b * 0.07) * 1.6)) * (0.6 + 0.4 * sin(a * 0.071 + 2.0 + b * 0.03)), uGustB.w); }`;
