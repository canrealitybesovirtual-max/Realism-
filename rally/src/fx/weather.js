// Rain streaks / snowflakes in a box that travels with the camera, fog, and the shared
// wetness / snow uniforms the road, terrain and tyre model read. Changing weather only changes
// uniforms and particles, never the world.
//  Wetness follows src/car/grip.js (the same water film the tyres feel): it soaks in over the stage, and the
//  seeded puddles fill with it (materials.js uPudFill), so what you see is what you drive on.
//  Rain: each drop is a camera-facing quad stretched along its motion relative to the camera over a short
//  exposure (falling ~9 m/s, wind, the car's own speed: streaks slant toward you when driving). Real drops are
//  1-3 mm across: thousands of hair-thin, faint streaks close to the eye (past ~6 m they are only the haze the fog
//  already draws), so the box is small and dense. At least ~0.8 px wide with the alpha scaled down to keep its
//  energy, lit by the sky at about the sky's own radiance: they vanish against the sky and show against the dark
//  forest, as in photos; and by the car lamps (src/render/lamps.js hlIrr, per vertex): at night the rain and snow
//  show in the beams. None falls inside the car (U.uCarW).
//  Depth, as a lens sees it: a few drops pass close to the eye, out of focus (wide, soft, long, bright); the thousands of
//  sharp ones fill 1.5-7 m; beyond that no drop is resolved, so sheets of fine hatching (CARDS quads, 8-24 m) melt into
//  the rain's own haze, which is thicker than plain fog and grows with distance.
import * as THREE from 'three';
import { U } from '../render/materials.js';
import { LOOK } from '../render/look.js';
import { WEATHER } from '../gen/world.js';
import { LAMPS, LAMP_GLSL } from '../render/lamps.js';
const _p = new THREE.Vector3();
export class Weather {
  constructor(scene, camera, world, q) {
    this.W = { ...WEATHER[world.weather] }; this.q = q; this.scene = scene;
    U.uWet.value = this.W.wet; U.uRain.value = this.W.rain; U.uSnow.value = this.W.snowfall * 0.6;
    scene.fog.density = this.W.fog * q.fog * (this.W.rain ? 1.45 : 1);
    const n = Math.round(this.W.rain ? q.rain * (q.rain < 2500 ? 2.7 : 2.2) : this.W.snowfall ? q.rain * 1.2 : 0); this.n = n;
    const BX = this.W.rain ? 13 : 26, BY = this.W.rain ? 9 : 16;   // the box that travels with the camera
    this.camV = new THREE.Vector3(); this.lastC = null;
    if (!n) return;
    const snow = !this.W.rain, cards = snow ? 0 : q.rain < 2500 ? 36 : 90;   // aR > 1 marks a sheet, aR < 0 a drop close to the lens
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 12), c = new Float32Array(n * 8), r = new Float32Array(n * 4), idx = new Uint32Array(n * 6);
    let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const x = (rnd() - 0.5) * BX, y = rnd() * BY, z = (rnd() - 0.5) * BX, k = i < cards ? 1.5 + rnd() : !snow && i % 28 === 0 ? -rnd() : rnd();
      for (let j = 0; j < 4; j++) { p.set([x, y, z], (i * 4 + j) * 3); c.set([j & 1 ? 1 : -1, j >> 1], (i * 4 + j) * 2); r[i * 4 + j] = k; }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 2)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    // lit colour: a drop shows the bright sky around it (rain); a flake is a white diffuser under sky + sun
    const A = LOOK.atmo || { skyE: 1, sunE: [0, 0, 0], sunDir: { y: 0 } }, sunH = Math.max(...A.sunE) * Math.max(0, A.sunDir.y);
    const L = snow ? 0.85 * (A.skyE + sunH) / Math.PI : 1.15 * A.skyE / Math.PI, lamps = LAMPS.installed;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
      uniforms: { uT: U.uTime, uC: { value: new THREE.Vector3() }, uV: { value: this.camV }, uSnow: { value: snow ? 1 : 0 }, uWind: U.uWind, uCarW: U.uCarW, uCarOn: U.uCarOn, uPix: { value: 1 / 500 }, uCol: { value: new THREE.Vector3(L * 0.96, L, L * 1.04) },
        ...(lamps ? { hlU: LAMPS.uniform } : {}) },
      vertexShader: /* glsl */`const float BX = ${BX.toFixed(1)}, BY = ${BY.toFixed(1)};
        ${lamps ? `#define HL_SETS ${LAMPS.sets}\nuniform vec4 hlU[${LAMPS.sets * 6}];\n${LAMP_GLSL}` : ''}
        uniform float uT, uSnow, uPix, uCarOn; uniform mat4 uCarW; uniform vec3 uC, uV; uniform vec2 uWind; attribute vec2 aC; attribute float aR; varying float vA, vK, vS; varying vec2 vC; varying vec3 vL;
        void main(){ vec3 p = position; bool sn = uSnow > .5, card = aR > 1., close = aR < 0.; float k = card ? aR - 1.5 : abs(aR), sp = sn ? 1.3 : 8. + k * 2.;
          float bx = card ? BX * 3.6 : close ? BX * .35 : BX, by = card ? BY * 1.6 : BY;
          if (card) p *= vec3(3.6, 1.6, 3.6);
          p.y -= uT * sp; p.y = mod(p.y - uC.y + by * .5, by) + uC.y - by * .5;
          p.xz += uWind * uT * 1.4;   // the drops ride the same wind as the dust (src/fx/dust.js: 1.4 m/s per unit), and their streaks lean with it
          p.x = mod(p.x - uC.x + bx * .5 + (sn ? sin(uT + p.y) * .6 : 0.), bx) + uC.x - bx * .5; p.z = mod(p.z - uC.z + bx * .5, bx) + uC.z - bx * .5;
          // motion relative to the camera over the exposure: the streak runs from where the drop was to where it is
          vec3 vel = vec3(uWind.x * 1.4, -sp, uWind.y * 1.4) - uV;
          vec3 tail = p - (card ? normalize(vel) * 3.4 : vel * (sn ? .012 : close ? .034 : .02));
          vec3 P = mix(tail, p, aC.y), ax = p - tail; float La = length(ax); ax /= max(La, 1e-5);
          vec3 toC = cameraPosition - P; float d = length(toC);
          vec3 side = cross(ax, toC / max(d, 1e-4)); float sl = length(side); side = sl > 1e-4 ? side / sl : vec3(1., 0., 0.);
          float w0 = sn ? .003 + k * k * .006 : .0006 + k * k * .0009, w = card ? .8 + .5 * k : close ? .0012 + .001 * k + .0022 / max(d, .5) : max(w0, d * uPix * (sn ? .9 : .42));   // close: the blur circle of a lens focused on the road
          P += side * aC.x * w; vK = card ? w / max(d * uPix, 1e-5) * .055 : close ? -2. : -1.; vS = k * 61.;
          vA = card ? .26 * smoothstep(6., 11., d) * (1. - smoothstep(16., 24., d))
            : close ? .16 * smoothstep(.45, .8, d) * (1. - smoothstep(1.6, 2.3, d))
            : (sn ? .9 : .5) * clamp(w0 / w, .16, 1.) * (1. - smoothstep(sn ? 4. : 2.5, sn ? 13. : 7., d)) * smoothstep(sn ? .3 : .9, sn ? .8 : 1.8, d) * (.5 + .5 * k);
          if (uCarOn > .5) { vec3 o = (uCarW * vec4(P, 1.)).xyz; if (abs(o.x) < .95 && o.y > 0. && o.y < 1.45 && abs(o.z) < 2.1) vA = 0.; }
          // lamp light: a flake is a white diffuser (0.85 / pi); a drop sends the beam on mostly forward, back toward
          // the driver less (~0.6 / pi, the glints of its back surface)
          vL = vec3(0.); ${lamps ? 'vL = hlIrr(P) * (sn ? .27 : .19);' : ''}
          vC = aC; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }`,
      fragmentShader: /* glsl */`uniform vec3 uCol; uniform float uSnow; varying float vA, vK, vS; varying vec2 vC; varying vec3 vL;
        float h1(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
        void main(){   // bounded: MSAA shades a sub-pixel streak at pixel centres outside the quad, and a half-float target keeps negative light
          float x2 = min(vC.x * vC.x, 1.), y = clamp(vC.y, 0., 1.), a = max(vA, 0.);
          if (vK > 0.) {   // a sheet: 36 columns of drops, each its own streaks; a column narrower than a pixel (vK = its width in pixels) only greys it
            float c = clamp(vC.x, -1., 1.) * 18. + vS, id = floor(c), s = fract(y * (2. + 2. * h1(id + 3.)) + h1(id)), w = clamp(.12 / max(vK, .05), .12, .5);
            a *= (1. - x2) * sin(3.1416 * y) * smoothstep(w, 0., abs(fract(c) - .5)) * smoothstep(.45, .6, s) * smoothstep(1., .92, s) * (.3 + .7 * h1(id + 7.)) * mix(1., .55, smoothstep(.12, .5, w));
          } else a *= (vK < -1.5 ? (1. - x2) * (1. - x2) : 1. - .8 * x2) * (uSnow > .5 ? 1. - x2 : smoothstep(0., .3, y) * smoothstep(1., .8, y));
          if (a < .003) discard;
          gl_FragColor = vec4(uCol + vL, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; scene.add(this.mesh);
  }
  update(dt, veh, cam) {
    // wetness from the road conditions (grip.js stateAt, kept by the vehicle each step); snow keeps its slush look
    const st = veh?.cst;
    if (st && !this.W.snowfall) {
      U.uWet.value = st.water;
      U.uPudFill.value = veh.cond?.puddles ? Math.min(1, Math.max(0, (st.water - 0.3) / 0.6)) : 0;
    }
    if (!this.mesh) return;
    cam.getWorldPosition(_p);
    if (this.lastC && dt > 0) { const k = Math.min(1, dt * 8); this.camV.x += ((_p.x - this.lastC.x) / dt - this.camV.x) * k; this.camV.y += ((_p.y - this.lastC.y) / dt - this.camV.y) * k; this.camV.z += ((_p.z - this.lastC.z) / dt - this.camV.z) * k; }
    if (this.camV.lengthSq() > 2500) this.camV.setLength(50);   // teleports / resets
    this.lastC = (this.lastC || new THREE.Vector3()).copy(_p);
    const u = this.mesh.material.uniforms; u.uC.value.copy(_p);
    if (cam.isPerspectiveCamera) u.uPix.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / Math.max(400, innerHeight);
  }
}
