// Traffic cars on screen (src/stage/trafficSim.js drives them): one draw a type and level of detail. Models: tools/pack_traffic.mjs.
import * as THREE from 'three';
import { tex } from '../render/assets.js';
import { LOOK } from '../render/look.js';
import { U } from '../render/materials.js';
import { height } from '../gen/terrain.js';
import { deckAt } from '../gen/highway.js';
import { TrafficSim } from './trafficSim.js';

// paint, US fleet: white, black, greys and silver are three in four
const COL = [[0.26, 0xe9eae8], [0.22, 0x0e0f11], [0.18, 0x5b6065], [0.11, 0xa9adb0], [0.09, 0x1d3a63], [0.08, 0x7d1518], [0.03, 0x2f4a36], [0.03, 0x8a7a5f]].map(([p, c]) => [p, new THREE.Color(c)]);
const paintOf = u => { for (const [p, c] of COL) { if (u < p) return c; u -= p; } return COL[0][1]; };
const TYPE = ['suv', 'pickup', 'minivan', 'sedan', 'swift', 'truck'];

function material(map) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.4, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 }), glow = { value: 1 }, night = { value: LOOK.night ? 1 : 0 };
  m.userData.glow = glow;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uGl: glow, uNt: night, uWet: U.uWet });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aC; attribute float aK; attribute vec3 aX; attribute vec3 iCol; attribute vec4 iL; varying vec4 vC; varying float vK; varying vec4 vL; varying vec3 vI; varying vec3 vR; varying float vY;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float cs = cos(iL.w), sn = -sin(iL.w); mat2 rot = mat2(cs, sn, -sn, cs); if (aX.z > .5) objectNormal.xy = rot * objectNormal.xy;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vR = vec3((position.xy - aX.xy) / max(aX.y, .1), position.z); if (aX.z > .5) transformed.xy = rot * (position.xy - aX.xy) + aX.xy; vC = aC; vK = aK; vL = iL; vI = iCol; vY = transformed.y;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vC, vL; varying float vK, vY; varying vec3 vI, vR; uniform float uGl, uNt, uWet;')
      .replace('#include <color_fragment>', `float kd = floor(vK + .5), pt = diffuseColor.a * vC.a, film = (1. - smoothstep(.25, .8, vY)) * .3; diffuseColor.a = 1.; vec3 lens = diffuseColor.rgb;
      diffuseColor.rgb = mix(diffuseColor.rgb, pow(diffuseColor.rgb, vec3(.42)), pt);   // (the pack's paint maps hold baked shade: only its creases are wanted)
      diffuseColor.rgb *= vC.rgb * vC.rgb * mix(vec3(1.), vI, pt); bool tyre = kd == 4., rim = kd == 5., glass = kd == 1.;
      if (rim && vC.r > .6) { float r = length(vR.xy), a = atan(vR.y, vR.x), w = smoothstep(.22, .3, r) * (1. - smoothstep(.54, .58, r)); diffuseColor.rgb *= mix(1., .1, w * smoothstep(-.1, .25, cos(a * 5.))) * .8; }
      if (!glass) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .105, .085), film * (1. - .6 * uWet));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = glass ? .06 : tyre ? .92 : rim ? .38 : kd > 1.5 ? .14 : mix(.62, .34, pt) + film * .5; roughnessFactor *= 1. - .35 * uWet;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = rim && vC.r > .6 ? .7 : 0.;')
      .replace('#include <emissivemap_fragment>', `float lu = .25 + .75 * dot(lens, vec3(.333));
      if (kd == 2.) totalEmissiveRadiance += vec3(1., .93, .8) * lu * uGl * (.05 + 5. * uNt); else if (kd == 3.) totalEmissiveRadiance += vec3(1., .035, .015) * lu * uGl * (.5 * uNt + 1.8 * vL.x);
      if (kd == 6. || kd == 2. || kd == 3.) { float side = vR.z > 0. ? vL.z : vL.y; totalEmissiveRadiance += vec3(1., .36, .03) * side * uGl * (kd == 2. ? .5 : 1.6); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= pt * .9;'); };
  m.customProgramCacheKey = () => 'hwy-traffic'; return m;
}
// soft dark patch under a car; at night the pool of its head lamps on the road and the glow of its tail lamps
function patchMaterial(light) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: light ? THREE.AdditiveBlending : THREE.NormalBlending, color: light ? 0xffffff : 0, fog: true }), gl = { value: 1 }; m.userData.glow = gl;
  m.onBeforeCompile = s => { s.uniforms.uGl = gl; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; uniform float uGl;').replace('#include <color_fragment>', light
      ? 'float x = (vQ.x + .5), z = vQ.y * 2.; float a = smoothstep(0., .08, x) * pow(1. - x, 2.) * exp(-z * z * mix(26., 3.5, sqrt(x))); diffuseColor.rgb = vec3(1., .93, .8) * uGl * .16 * a; diffuseColor.a = 1.;'
      : 'vec2 q = smoothstep(vec2(.5), vec2(.28, .3), abs(vQ)); diffuseColor.a = q.x * q.y * .72;'); };
  m.customProgramCacheKey = () => 'hwy-patch' + (light ? 1 : 0); return m;
}

export class Traffic {
  constructor(scene, world, road, q, { walls, ground } = {}) {
    this.scene = scene; this.quest = /quest/i.test(q.name); this.group = new THREE.Group(); this.group.name = 'traffic'; scene.add(this.group); this.far = this.quest ? [20, 95] : [38, 170]; this.crashes = [];
    this.ready = (async () => {
      const at = f => new URL('../../assets/traffic/' + f, import.meta.url), [dims, bin] = await Promise.all([fetch(at('cars.json')).then(r => r.json()), fetch(at('cars.bin')).then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())]);
      const map = tex('traffic', { srgb: true, repeat: false }), N = this.n = this.quest ? 40 : 60; this.mat = material(map); this.sets = {};
      for (const id of TYPE) { const D = dims[id]; this.sets[id] = D.lod.map((L, k) => {
        const g = new THREE.BufferGeometry(), P = new Float32Array(new Int16Array(bin, L.p, L.n * 3)), W = new Uint8Array(bin, L.w, L.n), X = new Float32Array(L.n * 3), uv = Float32Array.from(new Uint16Array(bin, L.u, L.n * 2), v => v / 65535); for (let i = 0; i < P.length; i++) P[i] /= 5000;
        for (let i = 0; i < L.n; i++) { uv[i * 2 + 1] = 1 - uv[i * 2 + 1]; if (W[i]) X.set([D.ax[W[i] - 1], D.r, 1], i * 3); }
        const f = (n, a, s, z) => g.setAttribute(n, new THREE.BufferAttribute(a, s, z)); f('position', P, 3); f('normal', new Int8Array(bin, L.nr, L.n * 3), 3, true); f('uv', uv, 2); f('aC', new Uint8Array(bin, L.c, L.n * 4), 4, true); f('aK', new Uint8Array(bin, L.k, L.n), 1); f('aX', X, 3); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, L.i, L.t * 3), 1));
        const dyn = s => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute('iCol', dyn(3)); g.setAttribute('iL', dyn(4));
        const m = new THREE.InstancedMesh(g, this.mat, N); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = k < 2; m.receiveShadow = true; m.userData.ownShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false; m.name = `traffic-${id}-${k}`; this.group.add(m); return m; }); }
      const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flat = l => { const m = new THREE.InstancedMesh(quad, patchMaterial(l), N); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.renderOrder = 2; this.group.add(m); return m; }; this.shade = flat(false); this.beam = LOOK.night ? flat(true) : null;
      this.sim = new TrafficSim(world, road, dims, { count: this.quest ? 22 : 38, reach: this.quest ? 520 : 700, walls, ground: (x, z, y) => { const d = deckAt(road, x, z); return d === d && y > d - 2 ? d : height(world, road, x, z); } });
      this.sim.crash = (x, y, z, v) => this.crashes.push([x, y, z, v]);
    })();
  }
  start(p) { this.sim.cars.length = 0; this.sim.parked = 0; for (const o of this.sim.stalls) o.car = null; this.sim.fill(p.x, p.z); this.draw(p); }
  update(dt, veh, eye) { if (!this.sim) return; this.sim.update(dt, veh.p.x, veh.p.y, veh.p.z, veh.v.x, veh.v.z); this.sim.circles(veh.p); this.draw(eye); }
  draw(eye) {
    const S = this.sets, M = this._m ||= new THREE.Matrix4(), X = this._x ||= new THREE.Vector3(), Y = this._y ||= new THREE.Vector3(), Z = this._z ||= new THREE.Vector3(), on = this.sim.t % 0.75 < 0.4 ? 1 : 0; let n = 0, nb = 0;
    for (const id of TYPE) for (const m of S[id]) m.count = 0;
    for (const c of this.sim.cars) {
      const d = Math.hypot(c.x - eye.x, c.z - eye.z), k = d < this.far[0] ? 0 : d < this.far[1] ? 1 : 2, m = S[c.type][k], i = m.count; if (i >= this.n) continue; m.count++; const C = Math.cos(c.h), s = Math.sin(c.h);
      // on its springs: nose down when braking, leaning out of a bend
      const sf = c.sf + (c.loose ? 0 : -c.a * 0.004), sr = c.sr; X.set(C, sf, s).normalize(); Z.set(-s, sr, C); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y); M.makeBasis(X, Y, Z).setPosition(c.x, c.y, c.z); m.setMatrixAt(i, M);
      const g = m.geometry.attributes, q = c.type === 'truck' ? COL[0][1] : paintOf(c.col); g.iCol.setXYZ(i, q.r, q.g, q.b); g.iL.setXYZW(i, c.brake, (c.blink < 0 || c.blink === 2) ? on : 0, c.blink > 0 ? on : 0, c.spin);
      if (d < 220) { X.multiplyScalar(c.len * 1.12); Z.multiplyScalar(c.wid * 1.25); M.makeBasis(X, Y, Z).setPosition(c.x, c.y + 0.015, c.z); this.shade.setMatrixAt(n++, M); X.normalize(); Z.normalize(); }
      if (this.beam && !(c.loose && c.v < 0.5)) { const L = 34; M.makeBasis(X.multiplyScalar(L), Y, Z.multiplyScalar(11)).setPosition(c.x + C * (c.len / 2 + L / 2), c.y + 0.03 + c.sf * (c.len / 2 + L / 2), c.z + s * (c.len / 2 + L / 2)); this.beam.setMatrixAt(nb++, M); }
    }
    for (const id of TYPE) for (const m of S[id]) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = m.geometry.attributes.iCol.needsUpdate = m.geometry.attributes.iL.needsUpdate = true; } }
    this.shade.count = n; this.shade.visible = n > 0; this.shade.instanceMatrix.needsUpdate = true; if (this.beam) { this.beam.count = nb; this.beam.instanceMatrix.needsUpdate = true; this.beam.material.userData.glow.value = 1 / Math.max(LOOK.exposure || 1, 0.05); }
    this.mat.userData.glow.value = 1 / Math.max(LOOK.exposure || 1, 0.05);
  }
}
