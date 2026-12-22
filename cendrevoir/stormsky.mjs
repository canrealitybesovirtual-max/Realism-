// Cendrevoir: a thunderstorm's sky. The cell comes up in the west-south-west as a cumulonimbus over the ridges, its anvil
// spreading ahead of it and its rain shaft underneath; then its base slides over the town: a low dark ragged deck with a
// paler gap along the horizon, moving fast; when it has gone its back stands lit in the east. Lightning (climate.mjs
// makeStrikes: few, soft, never two within four seconds) lights the clouds from inside, now and then with a forked bolt
// down to a ridge, and throws one swell of blue-white light over the land, the streets and in through the windows.
// "Lightning flashes" in the settings turns all of it off. No sound.
import { makeStrikes } from './climate.mjs';
// The rain-filled air between you and anything far, as a share of the fog's colour, by direction: darker the higher you look,
// with the deck's folds dim behind it; mist evens it out to 1. The deck low down (sky below) and the far hills (weather.mjs) both
// end in fog colour x this, so a hill can only sink into the sky behind it, never stand out pale against the dark cloud.
export const SAIR = { value: null };
export const STORM_AIR = `uniform vec4 uSAir;        // the folds' drift x, z, how much storm, how much mist
  float sah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float san(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sah(i), sah(i + vec2(1.0, 0.0)), f.x), mix(sah(i + vec2(0.0, 1.0)), sah(i + vec2(1.0, 1.0)), f.x), f.y); }
  float mistAir(vec3 d) { return clamp(uSAir.w * mix(1.7, 0.95, sqrt(max(d.y, 0.0))), 0.0, 1.0); }
  float stormTone(vec3 d) { vec2 q = d.xz / (max(d.y, 0.0) + 0.16) * 1.15; float n = 0.62 * san(q - uSAir.xy) + 0.38 * san(q * 2.3 - uSAir.xy * 1.7 + 5.0);
    return 1.0 - uSAir.z * smoothstep(0.03, 0.4, d.y) * mix(0.52, 0.14, smoothstep(0.25, 0.75, n)); }
  float stormAir(vec3 d) { return uSAir.z < 0.004 ? 1.0 : mix(stormTone(d), 1.0, mistAir(d)); }`;
export function makeStormSky(THREE, o) {
  const { rig, WU, wu, hemi, scene, sunpatch, stained, shoplit, clouds } = o;
  const FL = new THREE.Color(0.74, 0.82, 1), U = { uS: { value: 0 }, uCell: { value: 0 }, uGone: { value: 0 }, uT: { value: 0 }, uFrom: { value: new THREE.Vector2(-0.93, 0.36) }, uFog: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uFlash: { value: new THREE.Vector4(0, 0.3, -1, 0) }, uDay: { value: 1 }, uMurk: { value: 0 }, uSAir: SAIR, uAir: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2090, 48, 20, 0, Math.PI * 2, 0, Math.PI * 0.54), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: STORM_AIR + `uniform float uS, uCell, uGone, uT, uDay, uMurk; uniform vec2 uFrom; uniform vec3 uFog, uLit, uAir; uniform vec4 uFlash; varying vec3 vD;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fb(vec2 p) { return 0.52 * vn(p) + 0.27 * vn(p * 2.1 + 3.7) + 0.14 * vn(p * 4.4 + 7.1) + 0.07 * vn(p * 9.1 + 1.9); }
      // a cumulonimbus seen side on, on the bearing b (unit xz): x along the horizon, y elevation (rad). returns colour, alpha
      vec4 tower(vec3 d, vec2 b, float k, float lit) {
        vec2 h = normalize(d.xz + 1e-5); float c = dot(h, b); if (c < 0.25) return vec4(0.0);
        float x = atan(h.x * b.y - h.y * b.x, c), y = asin(clamp(d.y, -1.0, 1.0)); vec2 p = vec2(x, y);
        float n = fb(p * vec2(9.0, 11.0) + vec2(uT * 0.004, 2.0)), n2 = fb(p * vec2(26.0, 30.0) + 5.0), e = (n - 0.5) * 0.17 + (n2 - 0.5) * 0.06;
        float top = 0.44 * k, w = mix(0.34, 0.2, smoothstep(0.03, top * 0.8, y)) * (0.6 + 0.4 * k);
        float body = smoothstep(0.02, -0.02, abs(x + 0.02) - w - e) * smoothstep(top + 0.015, top - 0.02, y + e * 0.4);
        float thick = 0.075 * k, aw = 0.86 * k * (x > 0.0 ? 1.0 : 0.72);                                         // the anvil: flat on top, thinning to fibres at its tips
        float anv = smoothstep(aw, aw * 0.45, abs(x) - e * 1.5) * smoothstep(top + 0.02, top - 0.005, y + e * 0.12) * smoothstep(top - thick * (1.25 - 0.8 * abs(x) / max(aw, 0.01)) - 0.02, top - thick * 0.5, y + (n2 - 0.5) * 0.05);
        float fib = 0.65 + 0.35 * vn(vec2(x * 7.0, y * 90.0)); float a = max(body, anv * mix(1.0, fib, smoothstep(0.25, 0.8, abs(x))));
        float sh = smoothstep(0.02, 0.0, abs(x + 0.015) - w * 0.72) * smoothstep(0.11, 0.0, y) * (0.55 + 0.45 * vn(vec2(x * 60.0 + y * 14.0, 1.0))) * 0.75;    // the rain under it
        float bulge = clamp(0.5 + (n - fb(p * vec2(9.0, 11.0) + vec2(uT * 0.004 - 0.16, 2.22))) * 3.2, 0.0, 1.0);                                   // billows lit from one side
        float hi = smoothstep(0.03, top, y); vec3 col = mix(uFog * 0.34, mix(uFog * 0.52, uLit * 1.1, lit * bulge), hi * 0.85 + 0.15 * bulge * hi);
        col = mix(col, uFog * 0.5, sh * (1.0 - hi)); a = max(a, sh) * smoothstep(0.0, 0.03, y + 0.02);
        return vec4(mix(col, uFog, smoothstep(0.1, 0.0, y) * 0.35), a * smoothstep(0.02, 0.35, k)); }
      void main() {
        vec3 d = normalize(vD); if (d.y < -0.03) discard; vec4 o = vec4(0.0); float fg = 0.0;
        float ca = clamp(dot(d, uFlash.xyz), 0.0, 1.0);
        if (uCell > 0.004) { o = tower(d, uFrom, uCell, 0.75); fg = o.a * uFlash.w * pow(ca, 14.0) * 1.3; }
        if (uGone > 0.004) { vec4 t = tower(d, -uFrom, 0.85 * uGone, 1.0); o = mix(o, vec4(t.rgb, 1.0), t.a); o.a = max(o.a, t.a); }
        if (uS > 0.004) {
          vec2 q = d.xz / (max(d.y, 0.0) + 0.13), h = normalize(d.xz + 1e-5), m = -uFrom * uT * 0.045;
          float w = fb(q * 0.55 - m * 0.6), n = fb(q * vec2(1.05, 1.05) + w * 1.5 - m), n2 = fb(q * 2.7 + w * 2.0 - m * 1.6 + 9.0);
          float a = smoothstep(0.0, 0.4, uS * 2.75 - (1.0 - dot(h, uFrom) * (1.0 - d.y * 0.8)) + (n - 0.5) * 0.7 - 0.2);                // it slides over from the west
          float bell = smoothstep(0.38, 0.72, n) * 0.6 + n2 * 0.4;                                                                    // hanging folds of the base
          vec3 col = mix(uFog * vec3(0.3, 0.325, 0.36), uFog * vec3(0.66, 0.68, 0.69), bell);
          float shelf = smoothstep(0.05, 0.12, d.y) * smoothstep(0.34, 0.16, d.y) * smoothstep(-0.1, 0.8, dot(h, uFrom)); col *= 1.0 - 0.35 * shelf * smoothstep(0.35, 0.6, fb(vec2(atan(h.x, h.y) * 5.0, d.y * 16.0) - m.x));   // the rolled front of it, low in the west
          col = mix(col, uFog * vec3(0.95, 0.97, 0.93), smoothstep(0.13, 0.015, d.y) * 0.75);      // the pale gap along the horizon
          float g = uFlash.w * (0.1 + 1.25 * pow(ca, 5.0)) * (0.25 + 1.15 * (1.0 - bell)) * a;                                            // lit from within: the thin places glow, the folds stay dark
          o.rgb = mix(o.rgb, col, max(a, step(o.a, 0.001))); o.a = max(o.a, a * 0.985); fg = max(fg, g); }
        // the air in front of all that: rain is a wall as high as the ridges stand (the castle hill is 21 degrees up from the
        // square), and mist takes the whole sky just as weather.mjs's veil does. Both end in the colour the hills fade to (STORM_AIR).
        // The glow of a flash comes through the rain, so for a moment the hills are dark against it.
        o.rgb = mix(o.rgb, uAir * stormTone(d), uMurk * smoothstep(0.72, 0.42, d.y));
        o.rgb = mix(o.rgb + vec3(0.74, 0.82, 1.0) * fg * mix(0.34, 0.4, uDay), uAir, mistAir(d));
        if (o.a < 0.004) discard; gl_FragColor = o;
      }` }));
  sky.renderOrder = -0.87; sky.frustumCulled = false; sky.visible = false; rig.add(sky);

  // ------------------------------------------------ the bolt: a branching line in the sky's own angles, drawn as ribbons (a bright core in a soft glow)
  const MAXS = 170, bp = new Float32Array(MAXS * 4 * 3), bs = new Float32Array(MAXS * 4 * 2), bi = []; for (let i = 0; i < MAXS; i++) { const a = i * 4; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg.setAttribute('aS', new THREE.BufferAttribute(bs, 2)); bg.setIndex(bi); bg.setDrawRange(0, 0);
  const BU = { uK: { value: 0 } };
  const bolt = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms: BU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec2 aS; varying vec2 vS; void main() { vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uK; varying vec2 vS; void main() { float e = abs(vS.x), a = smoothstep(0.2, 0.08, e) * 2.2 + 0.2 * (1.0 - e) * (1.0 - e); gl_FragColor = vec4(vec3(0.78, 0.84, 1.0) * a * vS.y * uK, 1.0); }' }));
  bolt.frustumCulled = false; bolt.renderOrder = -0.8; bolt.visible = false; rig.add(bolt);
  let bn = 0;
  const dirAt = (az, el, r) => [Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, -Math.cos(az) * Math.cos(el) * r];
  function seg(a0, e0, a1, e1, w, b0, b1) { if (bn >= MAXS) return; const R = 1700, da = (a1 - a0) * Math.cos(e0), de = e1 - e0, l = Math.hypot(da, de) || 1, ox = -de / l * w / Math.cos(e0), oy = da / l * w, k = bn++ * 4;
    bp.set(dirAt(a0 - ox, e0 - oy, R), k * 3); bp.set(dirAt(a0 + ox, e0 + oy, R), k * 3 + 3); bp.set(dirAt(a1 - ox, e1 - oy, R), k * 3 + 6); bp.set(dirAt(a1 + ox, e1 + oy, R), k * 3 + 9); bs.set([-1, b0, 1, b0, -1, b1, 1, b1], k * 2); }
  function strike(S) {                       // a new path each time (only on the frame a flash begins)
    bn = 0; let s = S.seed % 2147483646 + 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, far = 1 / (0.55 + S.dist * 0.16), top = Math.min(0.62, 0.17 + 0.42 * far), W = 0.0045 + 0.004 * far;
    const run = (az, el, el1, lean, w, b, depth) => { const n = Math.max(5, Math.round((el - el1) / 0.017)); let a = az, e = el, dir = 0; for (let i = 0; i < n; i++) { dir = dir * 0.45 + (r() - 0.5) * 1.6; const e1 = el + (el1 - el) * (i + 1) / n, a1 = a + (el - el1) / n * (dir + lean), bb = depth ? b * (1 - (i + 1) / n * 0.9) : b;
        seg(a, e, a1, e1, w, depth ? b * (1 - i / n * 0.9) : b, bb); if (r() < (depth ? 0.07 : 0.17) && i > 1 && i < n - 2 && depth < 2) run(a1, e1, e1 - (e1 - el1) * (0.25 + r() * 0.5), (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.9), w * 0.6, b * 0.42, depth + 1); a = a1; e = e1; } };
    run(S.az, top, 0.03, (r() - 0.5) * 0.5, W, 1, 0); if (S.dist < 5 && r() < 0.5) run(S.az + 0.02, top, top - 0.05 - r() * 0.05, (r() < 0.5 ? -1 : 1) * 3.2, W * 0.7, 0.5, 1);   // sometimes one crawls along the base as well
    bg.attributes.position.needsUpdate = bg.attributes.aS.needsUpdate = true; bg.setDrawRange(0, bn * 6); }

  const S = makeStrikes(41), tmp = new THREE.Vector3(); let k = 0, vis = true;
  // storm, cell, gone 0..1 (weather.mjs); after it has set the light for this frame
  function update(dt, w) {                   // w: { storm, cell, gone, fog, sun, nightK, flashes, from: [x, z], auto }
    const began = S.step(dt, w.storm > 0.12 ? w.storm : w.cell > 0.5 ? 0.13 : 0); if (began && w.cell > 0.3 && w.storm < 0.4) { S.az = Math.atan2(w.from[0], -w.from[1]) + (((S.seed % 100) / 100) - 0.5) * 0.4; S.dist = 7; }   // while it is still over the ridges it flickers there
    if (began && S.bolt) strike(S);
    k = w.flashes === false ? 0 : S.k * (0.45 + 0.55 / (0.6 + S.dist * 0.12));
    U.uS.value = w.storm; U.uCell.value = w.cell; U.uGone.value = w.gone; U.uT.value += dt * (0.6 + w.storm); U.uFrom.value.set(w.from[0], w.from[1]); U.uFog.value.copy(w.fog); U.uLit.value.copy(w.fog).multiplyScalar(0.8).lerp(w.sun, 0.35 * (1 - w.nightK)); U.uDay.value = 1 - w.nightK; U.uMurk.value = w.murk ?? 0; { const A = SAIR.value; A.x += (0.93 * dt) * 0.045 * (0.6 + w.storm); A.y -= (0.36 * dt) * 0.045 * (0.6 + w.storm); A.z = w.storm; A.w = w.mist ?? 0; } U.uAir.value.copy(w.fog);
    const el = 0.16 + 0.5 / (0.6 + S.dist * 0.4); tmp.set(Math.sin(S.az) * Math.cos(el), Math.sin(el), -Math.cos(S.az) * Math.cos(el)); U.uFlash.value.set(tmp.x, tmp.y, tmp.z, k);
    sky.visible = w.storm > 0.004 || w.cell > 0.004 || w.gone > 0.004; if (clouds) { const v = w.storm < 0.985; if (v !== vis) { vis = v; clouds.visible = v; } }   // the deck hides the fair-weather layer: not drawn under it
    bolt.visible = k > 0.01 && S.bolt; BU.uK.value = Math.min(1.8, k * 2.4) * (1 - 0.92 * Math.min(1, w.mist ?? 0));      // in fog a bolt is only a glow
    if (k < 0.004) return k;
    // the light of it: the whole sky for half a second, bluish; the water and wet stone mirror it; rooms get it through the windows
    const n = w.nightK; hemi.color.lerp(FL, 0.65 * k); hemi.groundColor.lerp(FL, 0.25 * k); hemi.intensity *= 1 + k * (0.45 + 1.5 * n);
    const a = k * (0.055 + 0.035 * (1 - n));                                      // soft: a third brighter by day, the night's streets shown for a moment
     for (const c of [scene.fog.color, wu.uSkyHor.value, wu.uSkyTop.value, WU.uWetSky.value, WU.uMir.value, U.uAir.value]) { c.r += FL.r * a; c.g += FL.g * a; c.b += FL.b * a; }
    for (const q of [sunpatch && [sunpatch.uPSun, sunpatch.uPK, sunpatch.uPCol, 0.9], stained && [stained.uSSun, stained.uSK, stained.uSCol, 0.55]]) if (q && q[1].value < k * q[3]) { q[0].value.set(tmp.x, Math.max(tmp.y, 0.34), tmp.z).normalize(); q[1].value = k * q[3]; q[2].value.copy(FL); }   // window-shaped, from where it struck
    for (const e of shoplit ?? []) e.m.color.multiplyScalar(1 + 0.3 * k * (0.4 + 0.6 * n));
    return k; }
  return { S, U, sky, bolt, update, get k() { return k; } };
}
