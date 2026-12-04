// Wheel spray (gravel stones, dust clouds, mud, snow, water), impact bursts and tyre tracks.
// One Points mesh for all particles (ring buffer, CPU integration, fixed pool: no garbage),
// one dynamic ribbon mesh for tracks (ring buffer of quads laid on the ground).
import * as THREE from 'three';
import { BIOMES, WEATHER } from '../gen/world.js';
import { height } from '../gen/terrain.js';

const COL = { gravel: [0.42, 0.38, 0.33], sand: [0.72, 0.52, 0.36], mud: [0.25, 0.19, 0.13], snow: [0.92, 0.94, 0.98], ice: [0.85, 0.9, 0.95], asphalt: [0.5, 0.5, 0.5], grass: [0.3, 0.34, 0.2] };
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // effects only (not world gen)

export class Fx {
  constructor(scene, world, road, q) {
    this.world = world; this.road = road; this.wet = WEATHER[world.weather].wet; this.dry = BIOMES[world.biome].dryness;
    const N = this.N = q.particles;
    this.P = new Float32Array(N * 3); this.V = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.size = new Float32Array(N); this.kind = new Uint8Array(N);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSz = new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aCol', this.aCol); g.setAttribute('aSize', this.aSz);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: innerHeight } }]),
      vertexShader: `attribute vec4 aCol; attribute float aSize; uniform float uScale; varying vec4 vC;
        #include <fog_pars_vertex>
        void main(){ vC = aCol; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition; gl_PointSize = aSize * uScale / -mvPosition.z; 
        #include <fog_vertex>
        }`,
      fragmentShader: `varying vec4 vC;
        #include <fog_pars_fragment>
        void main(){ vec2 d = gl_PointCoord - .5; float r = dot(d, d) * 4.; if (r > 1.) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1. - r)); 
        #include <fog_fragment>
        }`,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; scene.add(this.points); this.cur = 0;
    // tracks
    const T = this.T = 3000;
    this.tp = new Float32Array(T * 4 * 3); this.ta = new Float32Array(T * 4); const ti = [];
    for (let i = 0; i < T; i++) ti.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    const tg = new THREE.BufferGeometry(); this.tpA = new THREE.BufferAttribute(this.tp, 3).setUsage(THREE.DynamicDrawUsage); this.taA = new THREE.BufferAttribute(this.ta, 1).setUsage(THREE.DynamicDrawUsage);
    const tuv = new Float32Array(T * 8); for (let i = 0; i < T; i++) tuv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
    tg.setAttribute('position', this.tpA); tg.setAttribute('aA', this.taA); tg.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); tg.setIndex(ti); tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const tc = document.createElement('canvas'); tc.width = 64; tc.height = 64; const x = tc.getContext('2d');
    for (let i = 0; i < 64; i += 8) for (let j = 0; j < 64; j += 4) { x.fillStyle = `rgba(0,0,0,${0.55 + ((i * 7 + j * 3) % 5) * 0.08})`; x.fillRect(j + (i % 16 ? 1 : 0), i, 3, 6); }
    const tt = new THREE.CanvasTexture(tc); tt.wrapT = THREE.RepeatWrapping;
    const tm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: tt } }]),
      vertexShader: `attribute float aA; varying float vA; varying vec2 vU;
        #include <fog_pars_vertex>
        void main(){ vA = aA; vU = uv; vec4 mvPosition = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D t; varying float vA; varying vec2 vU;
        #include <fog_pars_fragment>
        void main(){ float a = texture2D(t, vec2(vU.x, vU.y)).a; float edge = smoothstep(0., .15, vU.x) * smoothstep(1., .85, vU.x); gl_FragColor = vec4(vec3(.05,.04,.03), vA * (.35 + .65 * a) * edge);
        #include <fog_fragment>
        }` });
    this.tracks = new THREE.Mesh(tg, tm); this.tracks.frustumCulled = false; scene.add(this.tracks); this.tcur = 0; this.last = [null, null, null, null];
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, a, kind = 0) {
    const i = this.cur; this.cur = (this.cur + 1) % this.N;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.kind[i] = kind;
    this.aCol.array.set([r, g, b, a], i * 4);
  }
  impact(veh, h) {
    const p = h.local.clone().applyQuaternion(veh.q).add(veh.p);
    for (let i = 0; i < 20 * h.k + 5; i++) this.emit(p.x, p.y, p.z, (rnd() - 0.5) * 6, rnd() * 4, (rnd() - 0.5) * 6, 0.8 + rnd(), 0.05 + rnd() * 0.06, 0.6, 0.62, 0.66, 0.9, 1);
    for (let i = 0; i < 6; i++) this.emit(p.x, p.y, p.z, (rnd() - 0.5) * 2, rnd() * 1.5, (rnd() - 0.5) * 2, 2.5, 1.4, 0.45, 0.42, 0.38, 0.25, 0);
  }
  update(dt, veh, cam) {
    const sp = Math.abs(veh.speed);
    for (const wh of veh.wheels) {
      if (!wh.contact) { this.last[wh.i] = null; continue; }
      const s = wh.surf, c = COL[s] || COL.gravel, loose = s === 'gravel' || s === 'sand' || s === 'mud' || s === 'snow' || s === 'grass';
      const slip = wh.slipV, cp = wh.cp;
      // rate: loose surfaces throw stuff whenever the tyre moves; sliding throws much more
      let n = (loose ? sp * 0.12 + slip * 0.9 : slip > 2 ? slip * 0.4 : 0) * dt * 30;
      if (this.wet > 0.3 && !loose) n += sp * 0.15 * this.wet * dt * 30;
      for (let k = 0; k < n; k++) {
        if (rnd() > Math.min(1, n - k)) break;
        const vx = veh.v.x * 0.4 + (rnd() - 0.5) * 2, vz = veh.v.z * 0.4 + (rnd() - 0.5) * 2, up = 0.8 + rnd() * 2.2 + slip * 0.2;
        if (this.wet > 0.3 && !loose) { this.emit(cp.x, cp.y + 0.05, cp.z, vx, up * 0.6, vz, 0.5 + rnd() * 0.4, 0.18, 0.8, 0.82, 0.85, 0.22, 0); continue; }
        const stone = rnd() < 0.35 && s !== 'snow';
        if (stone) this.emit(cp.x, cp.y + 0.05, cp.z, vx * 1.3 - veh.v.x * 0.6, up, vz * 1.3 - veh.v.z * 0.6, 0.7 + rnd() * 0.5, 0.03 + rnd() * 0.04, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1, 1);
        else this.emit(cp.x, cp.y + 0.1, cp.z, vx * 0.5, up * 0.5, vz * 0.5, 1 + rnd() * 1.5, 0.35 + rnd() * 0.3, c[0], c[1], c[2], s === 'mud' ? 0.6 : 0.35, s === 'mud' ? 1 : 0);
      }
      // dust cloud: dry loose ground behind a fast car (the classic rally plume)
      if (loose && s !== 'mud' && this.wet < 0.4 && sp > 8 && rnd() < dt * (sp * 0.25 + slip) * (0.5 + this.dry)) {
        this.emit(cp.x, cp.y + 0.4, cp.z, veh.v.x * 0.15 + (rnd() - 0.5), 0.4 + rnd() * 0.6, veh.v.z * 0.15 + (rnd() - 0.5), 4 + rnd() * 3, 2.5 + rnd() * 2, c[0] * 1.15, c[1] * 1.12, c[2] * 1.1, 0.18 + this.dry * 0.12, 2);
      }
      // tracks: soft surfaces always, hard ones when sliding
      const mark = loose ? 0.25 + Math.min(0.5, slip * 0.08) : slip > 3 ? Math.min(0.7, slip * 0.06) : 0;
      const L = this.last[wh.i];
      if (mark > 0.02) {
        if (L && (cp.x - L.x) ** 2 + (cp.z - L.z) ** 2 > 0.16) { this.seg(L, cp, wh, mark); this.last[wh.i] = cp.clone(); }
        else if (!L) this.last[wh.i] = cp.clone();
      } else this.last[wh.i] = null;
    }
    // integrate particles
    const P = this.P, V = this.V, col = this.aCol.array, sz = this.aSz.array;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { if (sz[i]) sz[i] = 0; continue; }
      this.life[i] -= dt; const k = this.kind[i], t = this.life[i] / this.max[i];
      const drag = k === 2 ? 0.6 : k === 0 ? 1.6 : 0.2, grav = k === 1 ? 9.8 : k === 0 ? 0.6 : -0.15;
      V[i * 3] *= 1 - drag * dt; V[i * 3 + 2] *= 1 - drag * dt; V[i * 3 + 1] = V[i * 3 + 1] * (1 - drag * dt) - grav * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (k === 1 && V[i * 3 + 1] < 0 && (i & 7) === 0) { const gy = height(this.world, this.road, P[i * 3], P[i * 3 + 2]); if (P[i * 3 + 1] < gy) { P[i * 3 + 1] = gy; V[i * 3 + 1] *= -0.25; V[i * 3] *= 0.5; V[i * 3 + 2] *= 0.5; } }
      sz[i] = this.size[i] * (k === 2 ? 1 + (1 - t) * 2.5 : k === 0 ? 1 + (1 - t) * 1.5 : 1);
      if (k !== 1) col[i * 4 + 3] = Math.min(col[i * 4 + 3], t * (k === 2 ? 0.3 : 0.5));
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSz.needsUpdate = true;
    this.points.material.uniforms.uScale.value = innerHeight * 0.5;
    // fade old tracks slowly
  }
  seg(a, b, wh, alpha) {
    const i = this.tcur; this.tcur = (this.tcur + 1) % this.T;
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, w = 0.11, nx = -dz / l * w, nz = dx / l * w;
    this.tp.set([a.x + nx, a.y + 0.02, a.z + nz, a.x - nx, a.y + 0.02, a.z - nz, b.x + nx, b.y + 0.02, b.z + nz, b.x - nx, b.y + 0.02, b.z - nz], i * 12);
    this.ta.fill(alpha, i * 4, i * 4 + 4);
    this.tpA.needsUpdate = true; this.taA.needsUpdate = true;
  }
}
