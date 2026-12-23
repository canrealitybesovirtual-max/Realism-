// Cendrevoir: one wind for the whole town. A gust is a front that crosses it downwind (WSW to ENE at 6 m/s): what it does is
// worked out once, upwind of the walls, and remembered for the last 48 seconds; everything reads the moment that has reached its
// own place. So a gust is seen coming: the trees lean one after another, the washing lifts, then the sign beside it.
//   The record (256 samples, one small float texture for the shaders, at() for the scripts) keeps how three plain pendulums take
//   the wind's push, in (m/s)^2: x something light (a towel, a trailing stem), y something heavier (a sheet, a hanging basket),
//   z a tree's crown (slow, it swings past and back); w the wind's speed itself (m/s).
// WIND.add: foliage materials (trunk stiff, boughs slow, twigs quick). WIND.hook: any other material (GLSL below).
//   windAt(xz): the record at a place; uWi.zw the way it blows; brushAt(p): pushed aside by someone passing (uMe).
const N = 256, STEP = 0.1875, SPAN = 46, LEAD = 24, SX = 0.93 / 6, SZ = -0.36 / 6;
export const WINDGLSL = `
uniform sampler2D uWind; uniform vec4 uWi, uMe;
vec4 windAt(vec2 p) { float i = uWi.x - mod(${LEAD.toFixed(1)} + dot(p, vec2(${SX.toFixed(4)}, ${SZ.toFixed(4)})), ${SPAN.toFixed(1)}) / ${STEP}, f = floor(i);
  return mix(texelFetch(uWind, ivec2(int(mod(f, ${N}.0)), 0), 0), texelFetch(uWind, ivec2(int(mod(f + 1.0, ${N}.0)), 0), 0), i - f); }
float windLift(float q, float half_) { return q / (abs(q) + half_); }            // how far a push q moves a thing that is half way over at half_
vec3 brushAt(vec3 w) { vec2 d = w.xz - uMe.xz; float l = length(d), h = w.y - uMe.y, k = smoothstep(0.62, 0.18, l) * smoothstep(-0.25, 0.0, h) * smoothstep(1.95, 1.6, h) * uMe.w; return vec3(d / max(l, 0.05) * k, -0.25 * k); }
`;
export function makeWind(THREE) {
  const REC = new Float32Array(N * 4), GU = new Float32Array(N), VX = new Float32Array(N), tex = new THREE.DataTexture(REC, N, 1, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const U = { uW: { value: new THREE.Vector4(0, 0.93, -0.36, 0.7) },         // time, wind direction x / z (WSW wind blowing ENE), gust 0..1 where you are
    uWind: { value: tex }, uWi: { value: new THREE.Vector4(0, 0, 0.93, -0.36) }, uMe: { value: new THREE.Vector4(0, -99, 0, 0) } };       // the record; its newest sample, time, direction; you (x, y, z of your feet, how briskly you go by)
  U.uW.rec = U; U.uW.at = (x, z, o) => at(x, z, o); U.uShk = { value: new THREE.Vector4(0, -999, 0, 0) };          // (what is given only uW finds its own place's wind through it); the tree somebody or something has just shaken: where, how hard
  const chain = m => { const p = m.onBeforeCompile, k = m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : m.customProgramCacheKey(); return [p && p !== THREE.Material.prototype.onBeforeCompile ? p : null, k]; };
  // any material: `body` moves `transformed` (its own space) just before it is projected; `wp` is the point in the world, `W` the wind there
  function hook(mat, key, body, uniforms = {}, decl = '') {
    if (!mat) return; const [prev, k0] = chain(mat);
    mat.onBeforeCompile = (sh, r) => { prev?.call(mat, sh, r); Object.assign(sh.uniforms, { uWind: U.uWind, uWi: U.uWi, uMe: U.uMe }, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (sh.vertexShader.includes('windAt(') ? '' : WINDGLSL) + decl).replace('#include <project_vertex>', `{
        #ifdef USE_INSTANCING
          mat4 wM = modelMatrix * instanceMatrix;
        #else
          mat4 wM = modelMatrix;
        #endif
        vec3 wp = (wM * vec4(transformed, 1.0)).xyz, wo = vec3(0.0); ${body}
        transformed += transpose(mat3(wM)) * wo / max(dot(wM[1].xyz, wM[1].xyz), 1e-6); }
        #include <project_vertex>`); };       // wo: what the body adds, in world metres
    mat.customProgramCacheKey = () => k0 + '|wk-' + key; mat.needsUpdate = true;
  }
  function add(mat, h0, H, flutter, sway, key) {
    if (!mat) return; const [prev, k0] = chain(mat), uWH = { value: new THREE.Vector4(h0, H, flutter, sway) };
    mat.onBeforeCompile = (sh, r) => {
      prev?.call(mat, sh, r); sh.uniforms.uWind = U.uWind; sh.uniforms.uWi = U.uWi; sh.uniforms.uMe = U.uMe; sh.uniforms.uShk = U.uShk; sh.uniforms.uWH = uWH;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + WINDGLSL + 'uniform vec4 uWH, uShk;')
        .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
        {
          vec2 ip = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz; vec4 W = windAt(ip); float T = uWi.y, ph = dot(ip, vec2(0.71, 1.13));
          float hh = clamp((transformed.y - uWH.x) / uWH.y, 0.0, 1.3), lean = 2.4 * windLift(W.z, 14.0), airy = 0.35 + 0.65 * windLift(W.w * W.w, 5.0) * 1.6;
          vec2 dw = uWi.zw, cw = vec2(-dw.y, dw.x);
          float bough = sin(T * 2.3 + ph + dot(transformed, vec3(0.83, 0.61, 0.97))) * 0.16 * lean, across = sin(T * 1.27 + ph) * 0.13 * lean;     // the boughs each in their own time, the crown a narrow oval
          float fl = sin(T * 7.1 + dot(transformed, vec3(3.1, 2.3, 4.7)) + ph) * 0.62 + sin(T * 11.3 + dot(transformed, vec3(-4.9, 3.7, 2.9))) * 0.38;
          vec3 off = vec3(dw.x, 0.0, dw.y) * ((lean + bough) * hh * hh * uWH.w) + vec3(cw.x, 0.0, cw.y) * (across * hh * hh * uWH.w); off.y -= 0.12 * lean * hh * hh * uWH.w;
          float sk = uShk.z * smoothstep(1.6, 0.8, distance(ip, uShk.xy)); if (sk > 0.001) off += (vec3(sin(uShk.w), 0.0, cos(uShk.w * 0.83)) * 0.05 * hh * uWH.w + vec3(sin(T * 19.0 + dot(transformed, vec3(5.3, 3.1, 4.7))), sin(T * 23.0 + transformed.x * 6.0), cos(T * 17.0 + dot(transformed, vec3(-4.1, 3.9, 5.9)))) * 0.05 * hh) * sk;
          off += vec3(fl, fl * 0.6, -fl) * (hh * uWH.z * airy);
          mvPosition.xyz += (viewMatrix * vec4(off, 0.0)).xyz; gl_Position = projectionMatrix * mvPosition;
        }
        #endif`);
    };
    mat.customProgramCacheKey = () => k0 + '|wind3-' + key; mat.needsUpdate = true;
  }
  U.uW.phase = { value: 0 }; U.uW.fold = { value: 0 };      // the flags' wave clocks: they run faster in a blow (summed, so a gust never makes them jump)
  let t = 0, gu = 0.5, sw = 0, st = 0, head = 0, acc = 0;
  const L = [[1.1, 0.3, 0, 0], [1.75, 0.2, 0, 0], [3.4, 0.17, 0, 0]];      // period (s), damping, where it hangs, how fast it goes
  const blow = { v: 2, x: 1.9, z: -0.7 };                     // the wind at street level where you are (m/s): what slants the rain
  // the wind upwind of the walls, a moment further on
  function blowOn(dt, storm) {
    t += dt; const g = 0.45 + 0.35 * Math.sin(t * 0.11) * Math.sin(t * 0.047 + 1.3) + 0.2 * Math.max(0, Math.sin(t * 0.31 + Math.sin(t * 0.07) * 3));   // slow swells and gusts
    const sq = Math.pow(Math.max(0, 0.5 + 0.5 * Math.sin(t * 0.52 + 2.2 * Math.sin(t * 0.19))), 2) * 0.75 + 0.25 * Math.max(0, Math.sin(t * 1.3 + Math.sin(t * 0.4) * 2));   // squalls: a few seconds each
    const want = Math.max(0.1, g) * (1 - 0.35 * storm) + storm * (0.45 + 1.05 * sq); gu += (want - gu) * Math.min(1, dt * 2.5);
    const e = 0.55 * Math.sin(t * 0.83 + 1.9 * Math.sin(t * 0.29)) + 0.3 * Math.sin(t * 1.71 + 1.3 * Math.sin(t * 0.61)) + 0.15 * Math.sin(t * 3.37), v = (0.9 + 1.2 * Math.min(1, gu) + storm * (1.6 + 4.4 * Math.min(1.3, gu))) * (1 + 0.3 * e), q = v * v;       // the unsteadiness within a gust
    for (const p of L) { const w = 6.2832 / p[0], n = Math.ceil(dt * w / 0.25), h = dt / n; for (let i = 0; i < n; i++) { p[3] += (-w * w * (p[2] - q) - 2 * p[1] * w * p[3]) * h; p[2] += p[3] * h; } }
    acc += dt; while (acc >= STEP) { acc -= STEP; head = (head + 1) % N; const k = head * 4; REC[k] = L[0][2]; REC[k + 1] = L[1][2]; REC[k + 2] = L[2][2]; REC[k + 3] = v; GU[head] = gu; VX[head] = v / (1 + 0.3 * e); tex.needsUpdate = true; }
  }
  const O = [0, 0, 0, 0, 0, 0]; let hd = 0;
  // the record at a place: [light, heavier, tree, speed, gust 0..1.5, steady speed]
  function at(x, z, o = O) { let d = (LEAD + x * SX + z * SZ) % SPAN; if (d < 0) d += SPAN; const i = hd - d / STEP + N, f = Math.floor(i), k = i - f, a = f % N, b = (f + 1) % N; for (let c = 0; c < 4; c++) o[c] = REC[a * 4 + c] * (1 - k) + REC[b * 4 + c] * k; o[4] = GU[a] * (1 - k) + GU[b] * k; o[5] = VX[a] * (1 - k) + VX[b] * k; return o; }
  const here = [0, 0, 0, 0, 0, 0], last = { x: 0, z: 0, ok: false }; let mv = 0;
  function update(dt, storm = 0, pos = null) {              // storm 0 (a breeze) .. 1 (a thunderstorm's squalls)
    if (Math.abs(storm - st) > 0.25 || !last.ok) { for (let i = 0; i < 1100; i++) blowOn(0.05, storm); }       // the weather was changed by hand, or a day was skipped: as if it had blown like this all along
    else if (storm !== st) {                                 // the weather itself rises and falls over the whole valley at once: only its gusts come one after another
      const k = (1.6 + 4.7 * storm) / (1.6 + 4.7 * st), kk = k * k, d = 0.6 * (storm - st); for (let i = 0; i < N; i++) { const j = i * 4; REC[j] *= kk; REC[j + 1] *= kk; REC[j + 2] *= kk; REC[j + 3] *= k; VX[i] *= k; GU[i] = Math.max(0.1, GU[i] + d); } for (const p of L) { p[2] *= kk; p[3] *= kk; } tex.needsUpdate = true; }
    st = storm; if (dt > 0) blowOn(Math.min(dt, 0.1), storm); hd = head + acc / STEP - 1; if (hd < 0) hd += N;
    sw = 0.32 * storm * Math.sin(t * 0.23) * Math.sin(t * 0.11 + 1);                                           // it veers and backs as the squalls pass
    const px = pos ? pos.x : 0, pz = pos ? pos.z : 0; at(px, pz, here); const g = here[4], a = Math.atan2(-0.36, 0.93) + sw, w = U.uW.value, i = U.uWi.value; w.x = t; w.y = Math.cos(a); w.z = Math.sin(a); w.w = g; i.x = hd; i.y = t; i.z = w.y; i.w = w.z; const g1 = Math.min(1.4, g);
    U.uW.phase.value = (U.uW.phase.value + dt * (6 + 7 * g1)) % 6283.1853; U.uW.fold.value = (U.uW.fold.value + dt * (2.5 + 3 * g1)) % 6283.1853;
    blow.v = here[5]; blow.x = w.y * blow.v; blow.z = w.z * blow.v;
    { const k = U.uShk.value; if (k.z > 0) { k.z = Math.max(0, k.z * (1 - dt * 1.6) - dt * 0.03); k.w += dt * 9; } }
    if (pos) { const m = U.uMe.value, s = last.ok && dt > 0 ? Math.min(6, Math.hypot(px - last.x, pz - last.z) / dt) : 0; mv += (Math.min(1, 0.45 + s * 0.2) - mv) * Math.min(1, dt * 6); m.set(px, pos.y, pz, mv); last.x = px; last.z = pz; } last.ok = true;
  }
  // a bird leaves the crown, a ball strikes the trunk: its twigs shiver and are still again in a couple of seconds
  const shake = (x, z, k) => { const s = U.uShk.value; if (k < s.z && Math.hypot(s.x - x, s.y - z) > 1) return; s.set(x, z, Math.min(1, k), 0); };
  return { add, hook, at, shake, update, U, blow, REC, GLSL: WINDGLSL };
}
