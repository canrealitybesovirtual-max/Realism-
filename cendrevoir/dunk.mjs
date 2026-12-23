// Cendrevoir: in the canal. The wharf's edge holds you while you walk; keep running at it for a second and you go over:
// down past the stone, under (green dark), up again gasping, and out onto the wharf by the nearest clear spot, soaked: water
// runs down your eyes for a while. Anything else that leaves you in the canal (a boat gone from under you, an old save) ends the
// same way instead of falling through the world. In a headset the ride is left out: it goes dark, and you stand on the wharf.
import { WATER } from './watersim.mjs';

export function makeDunk(THREE, o) {
  const { P, PL, LOCK, camera, POST, xr, freeSpot, place, say } = o, C = P.CANAL, S = { on: false, t: 0, push: 0, wet: 0, vr: false, from: new THREE.Vector3(), to: new THREE.Vector3(), out: [0, 0], n: 0 };
  // a veil in front of the eyes: the green dark under water (everywhere), and in a headset the drops at the rim of the view
  const U = { uUnder: { value: 0 }, uDark: { value: 0 }, uWet: { value: 0 }, uT: { value: 0 }, uSky: o.sky };
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: U, vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * 0.9, -0.35, 1.0); }',
    fragmentShader: `uniform float uUnder, uDark, uWet, uT; uniform vec3 uSky; varying vec2 vQ; float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      void main() { vec3 c = mix(vec3(0.012, 0.03, 0.022), uSky * vec3(0.08, 0.16, 0.11), smoothstep(-0.8, 1.2, vQ.y)); float a = uUnder * 0.93, b = 0.0;
        for (int k = 0; k < 2; k++) { vec2 q = vQ * (14.0 + 13.0 * float(k)) - vec2(sin(uT * 2.0 + vQ.y * 5.0) * 0.4, uT * (7.0 + 5.0 * float(k))), i = floor(q), d = fract(q) - 0.5 + 0.6 * (vec2(h(i + 2.0), h(i + 5.0)) - 0.5); float R = 0.06 + 0.13 * h(i + 11.0), r = length(d); if (h(i + float(k) * 9.0) < 0.3 * smoothstep(1.1, 0.0, abs(vQ.x + 0.3 * sin(uT + vQ.y * 2.0)))) b += smoothstep(R, R - 0.03, r) * (0.25 + 0.75 * smoothstep(R * 0.55, R, r)) + smoothstep(0.05, 0.0, length(d - vec2(-0.3, 0.35) * R)); }       // the bubbles you took down with you
        c += uSky * 0.35 * b * uUnder;
        if (uWet > 0.0) { vec2 q = vec2(vQ.x * 11.0, vQ.y * 7.0 + uT * 0.35 * (0.5 + h(vec2(floor(vQ.x * 11.0), 1.0)))), i = floor(q), f = fract(q) - 0.5; float s = smoothstep(0.45, 0.85, length(vQ)), r = length(f * vec2(1.0, 0.75)); if (h(i) < 0.4 * uWet * s && r < 0.3) { c = uSky * (0.25 + 0.6 * smoothstep(0.1, -0.25, f.y)); a = max(a, 0.4 * smoothstep(0.1, 0.3, r)); } }
        c = mix(c, vec3(0.0), uDark); gl_FragColor = vec4(c, max(a, uDark));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  veil.frustumCulled = false; veil.renderOrder = 999; veil.visible = false; camera.add(veil);
  const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // out of the water: straight across to the nearer wharf, clear of bollards, never under the lavoir's roof posts or past the wharf's ends
  function landing(x, z) { const sd = Math.sign(z) || 1; x = Math.max(C.wharfX[0] + 1.5, Math.min(C.wharfX[1] - 1.5, x)); const L = (P.FEATURES ?? []).find(f => f.kind === 'lavoir'); if (L && L.side === sd && Math.abs(x - L.x) < L.w / 2 + 0.6) x = L.x + (x < L.x ? -1 : 1) * (L.w / 2 + 1);
    const zz = sd * (C.water + 1.25); return [freeSpot(x, zz, C.yWharf + 0.05), zz]; }
  function start(dirX = 0, dirZ = 0) {
    if (S.on) return; S.on = true; S.t = 0; S.push = 0; S.n++; S.vr = xr(); S.from.copy(PL.pos); const lvl = LOCK.levelAt(PL.pos.x), z1 = Math.max(-C.water + 0.9, Math.min(C.water - 0.9, PL.pos.z + dirZ * 1.7));
    S.to.set(Math.max(-116, Math.min(116, PL.pos.x + dirX * 1.2)), lvl, z1); S.fell = PL.pos.y > lvl + 0.2; S.out = landing(S.to.x, S.from.z || z1); S.hit = false; PL.vy = 0; o.hush?.(); }
  // walking: is the edge being run at? (tick each frame on foot; grounded on a wharf, wish = where you want to go)
  function press(dt, wish, speed) {
    const p = PL.pos, az = Math.abs(p.z); if (S.on) return;
    if (p.y < LOCK.levelAt(p.x) - 0.7 && az < C.water && Math.abs(p.x) < 117) { start(); return; }                        // in it already, however it came about
    const at = p.y < C.yWharf + 0.3 && p.y > C.yWharf - 0.3 && az < C.water + 0.5 + 0.55 && az > C.water && p.x > C.wharfX[0] && p.x < C.wharfX[1], into = -Math.sign(p.z) * wish.z;
    if (at && speed > 4 && into > 0.75) { const was = S.push; S.push += dt; if (was < 0.35 && S.push >= 0.35) say('The edge: stop running or you are in'); if (S.push > 1.1) start(wish.x * 0.4, -Math.sign(p.z)); } else S.push = Math.max(0, S.push - dt * 2);
  }
  // the ride (PL.pos is the feet; the eye 1.65 m over them). Returns true while it has you
  function ride(dt) {
    if (!S.on) return false; S.t += dt; const t = S.t, p = PL.pos, lvl = S.to.y, eye = 1.65;
    if (S.vr) { U.uDark.value = ease(t / 0.25) * (1 - ease((t - 0.9) / 0.6)); if (t > 0.3 && !S.hit) splash(); if (t > 0.45 && !S.moved) { S.moved = true; place(S.out[0], S.out[1], C.yWharf + 0.05); } const m = S.moved; if (t > 1.5) done(); return !m; }
    const T0 = S.fell ? 0.62 : 0.05, u = Math.min(1, t / T0);
    if (t < T0) { p.lerpVectors(S.from, S.to, 1 - (1 - u) * (1 - u)); p.y = S.from.y - (S.from.y + eye - (lvl + 0.05)) * u * u; }
    else { if (!S.hit) splash(); const s = t - T0; p.x = S.to.x; p.z = S.to.z; const over = s < 1.15 ? 0.05 - 0.75 * Math.sin(Math.min(1, s / 1.15) * Math.PI) : 0.13 + 0.05 * Math.sin((s - 1.15) * 5) + WATER.h(p.x, p.z); p.y = lvl + over - eye;      // under, then treading water with your chin just out
      const c = ease((s - 2.1) / 1.0); if (c > 0) { p.x += (S.out[0] - p.x) * ease((s - 2.5) / 0.7); p.z += (S.out[1] - p.z) * ease((s - 2.5) / 0.7); p.y += (C.yWharf + 0.05 - p.y) * c; }
      if (s > 3.25) { place(S.out[0], S.out[1], C.yWharf + 0.05); done(); return false; } }
    const e = p.y + eye - lvl - WATER.h(p.x, p.z); U.uUnder.value = S.hit ? 1 - ease((e + 0.02) / 0.09) : 0; if (U.uUnder.value > 0.5) S.wet = 1; return true;
  }
  function splash() { S.hit = true; S.wet = 1; WATER.drop(S.to.x, S.to.z, 0.55, 0.26); WATER.drop(S.to.x, S.to.z, 0.3, 0.12); o.spray?.(S.to.x, LOCK.levelAt(S.to.x), S.to.z); }
  function done() { S.on = S.moved = false; U.uUnder.value = U.uDark.value = 0; S.wet = 1; say('Soaked: you climb out onto the wharf'); }
  function update(dt) { U.uT.value += dt; S.wet = Math.max(0, S.wet - dt / (S.on ? 99 : 9)); const vr = xr(); POST.U.uDrip.value = U.uUnder.value > 0.3 ? 0 : S.wet; U.uWet.value = vr ? S.wet : 0; veil.visible = U.uUnder.value > 0 || U.uDark.value > 0 || U.uWet.value > 0; }
  return { S, press, ride, update, start, landing };
}
