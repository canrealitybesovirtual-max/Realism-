// Wheel spray (gravel stones, dust clouds, mud, snow, water), impact bursts and tyre tracks.
// One Points mesh for all particles (ring buffer, CPU integration, fixed pool: no garbage),
// one dynamic ribbon mesh for tracks (ring buffer of quads laid on the ground).
import * as THREE from 'three';
import { BIOMES, surfaceOf } from '../gen/world.js';
import { height, deckY } from '../gen/terrain.js';
import { DS } from '../gen/road.js';
import { PRF, profScale, setRoadLine, LINE } from '../render/materials.js';

import { LOOK } from '../render/look.js';
import { Dust } from './dust.js';
import { conditions } from '../car/grip.js';
import { GRAV } from '../car/vehicle.js';
// tyre groove depth (m) and rim height factor per surface (soft ground pushes material out beside the tyre)
const TRACK = { gravel: [0.014, 0.5], sand: [0.035, 1], mud: [0.045, 1], snow: [0.055, 1], ice: [0.004, 0], asphalt: [0, 0], grass: [0.02, 0.6] };
const COL = { gravel: [0.42, 0.38, 0.33], sand: [0.72, 0.52, 0.36], mud: [0.25, 0.19, 0.13], snow: [0.92, 0.94, 0.98], ice: [0.85, 0.9, 0.95], asphalt: [0.5, 0.5, 0.5], grass: [0.3, 0.34, 0.2] };
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // effects only (not world gen)

export class Fx {
  constructor(scene, world, road, q) {
    this.world = world; this.road = road; this.dry = BIOMES[world.biome].dryness;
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
    // tracks: each segment is a groove the tyre pressed in, with the displaced material as low rims beside
    // it. Drawn as a multiplier on what is already there (blend: dst * (src.rgb + src.a)), so the road's
    // own texture, wetness and light show through: the wall facing the sun lights up, the far wall and the
    // groove floor go dark, deeper on soft surfaces (snow, mud, sand) than on gravel; tarmac gets a flat
    // rubber mark. Fades with distance instead of fog (a multiplier must tend to 1, not to the fog colour).
    const T = this.T = 3000;
    this.tp = new Float32Array(T * 4 * 3); this.ta = new Float32Array(T * 4); this.tx = new Float32Array(T * 4 * 4); const ti = [];
    for (let i = 0; i < T; i++) ti.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    const tg = new THREE.BufferGeometry(); this.tpA = new THREE.BufferAttribute(this.tp, 3).setUsage(THREE.DynamicDrawUsage); this.taA = new THREE.BufferAttribute(this.ta, 1).setUsage(THREE.DynamicDrawUsage);
    this.txA = new THREE.BufferAttribute(this.tx, 4).setUsage(THREE.DynamicDrawUsage);
    const tuv = new Float32Array(T * 8); for (let i = 0; i < T; i++) tuv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
    tg.setAttribute('position', this.tpA); tg.setAttribute('aA', this.taA); tg.setAttribute('aX', this.txA); tg.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); tg.setIndex(ti); tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const tc = document.createElement('canvas'); tc.width = 64; tc.height = 64; const x = tc.getContext('2d');
    for (let i = 0; i < 64; i += 8) for (let j = 0; j < 64; j += 4) { x.fillStyle = `rgba(0,0,0,${0.55 + ((i * 7 + j * 3) % 5) * 0.08})`; x.fillRect(j + (i % 16 ? 1 : 0), i, 3, 6); }
    const tt = new THREE.CanvasTexture(tc); tt.wrapT = THREE.RepeatWrapping;
    const tm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcAlphaFactor,
      uniforms: { t: { value: tt }, uSun: { value: LOOK.sunDir } },
      vertexShader: `attribute float aA; attribute vec4 aX; varying float vA; varying vec2 vU; varying vec4 vX; varying float vD;
        void main(){ vA = aA; vU = uv; vX = aX; vec4 mvPosition = modelViewMatrix * vec4(position,1.); vD = -mvPosition.z; gl_Position = projectionMatrix * mvPosition; }`,
      fragmentShader: `uniform sampler2D t; uniform vec3 uSun; varying float vA; varying vec2 vU; varying vec4 vX; varying float vD;
        void main(){
          // across the quad: x = -1..1 over 0.34 m; groove |x| < .65 (the tyre), rims beyond (pushed-out material)
          float x = vU.x * 2. - 1., ax = abs(x), depth = vX.z, soft = vX.w;
          float z, dz;   // profile (units of depth) and its slope per unit x
          if (ax < .65) { float q = x / .65; z = -(1. - q * q); dz = 2. * q / .65; }
          else { float r = (ax - .65) / .35; z = .35 * sin(3.1416 * r) * soft; dz = sign(x) * .35 * 3.1416 / .35 * cos(3.1416 * r) * soft; }
          float slope = dz * depth / .17;                                   // metres per metre across
          vec3 acr = vec3(vX.x, 0., vX.y), n = normalize(vec3(0., 1., 0.) - acr * slope);
          float lit = clamp(dot(n, uSun) / max(uSun.y, .15), 0., 1.7);      // relative to flat ground
          float tread = texture2D(t, vU).a;
          float floorK = smoothstep(-.3, -.9, z);                            // groove floor: compacted, tread printed
          vec3 g = vec3(lit) * (1. - .22 * floorK * min(depth / .03, 1.) - .25 * floorK * tread * (1. - soft * .6));
          g *= mix(vec3(1.), vec3(.86, .9, 1.), floorK * soft * step(.04, depth));   // packed snow: a little blue-grey
          if (depth < .002) g = vec3(1. - .55 * (.35 + .65 * tread) * smoothstep(1., .7, ax));   // tarmac: rubber only
          float k = vA * (1. - smoothstep(25., 70., vD)) * smoothstep(1., .9, ax);
          g = mix(vec3(1.), g, k);
          // dst * (src.rgb + src.a): gains above 1 go through alpha
          float a = max(max(g.r, g.g), g.b) > 1. ? 1. : 0.; gl_FragColor = vec4(clamp(g - a, 0., 1.), a);
        }` });
    this.tm = tm;
    setRoadLine(road, DS, conditions(world));   // racing line + corner cuts + grip.js puddles for the road shader (render only)
    this.bits = new RoadBits(scene, world, road);
    // dust plumes / snow powder / impact clouds: lit, shadowed soft puffs (src/fx/dust.js)
    this.quest = /quest/i.test(q.name); this.dust = new Dust(scene, Math.max(48, Math.round(q.particles * (this.quest ? 0.24 : 0.21))), this.quest); this.dAcc = [0, 0, 0, 0];
    this.tracks = new THREE.Mesh(tg, tm); this.tracks.frustumCulled = false; scene.add(this.tracks); this.tcur = 0; this.last = [null, null, null, null]; this.lastV = [];
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, a, kind = 0) {
    const i = this.cur; this.cur = (this.cur + 1) % this.N;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.kind[i] = kind;
    const C = this.aCol.array; C[i * 4] = r; C[i * 4 + 1] = g; C[i * 4 + 2] = b; C[i * 4 + 3] = a;   // no array literal per particle
  }
  impact(veh, h) {
    const p = h.local.clone().applyQuaternion(veh.q).add(veh.p);
    for (let i = 0; i < 20 * h.k + 5; i++) this.emit(p.x, p.y, p.z, (rnd() - 0.5) * 6, rnd() * 4, (rnd() - 0.5) * 6, 0.8 + rnd(), 0.05 + rnd() * 0.06, 0.6, 0.62, 0.66, 0.9, 1);
    const c = COL[veh.wheels[0]?.surf] || COL.gravel, snow = veh.wheels[0]?.surf === 'snow' || veh.wheels[0]?.layer > 0.3;   // a cloud of whatever the car hit / ploughed into
    for (let i = 0; i < 3 + 4 * Math.min(1, h.k); i++) this.dust.puff(p.x + (rnd() - 0.5), p.y + 0.2, p.z + (rnd() - 0.5), veh.v.x * 0.3 + (rnd() - 0.5) * 3, 0.5 + rnd() * 1.5, veh.v.z * 0.3 + (rnd() - 0.5) * 3, 0.9 + rnd() * 0.6, 4 + rnd() * 3, snow ? 0.9 : c[0] * 1.25, snow ? 0.92 : c[1] * 1.25, snow ? 0.96 : c[2] * 1.25, veh.cst?.water > 0.3 && !snow ? 0.2 : 0.5, 2.5);
  }
  update(dt, veh, cam) {
    this.bits.update(veh);
    const sp = Math.abs(veh.speed), wet = veh.cst && !veh.cond.snowfall ? veh.cst.water : 0;   // the film the tyres feel now (src/car/grip.js), not a fixed one per weather
    for (const wh of veh.wheels) {
      if (!wh.contact) { this.last[wh.i] = null; continue; }
      const s = wh.layer > 0.3 ? 'snow' : wh.surf, c = COL[s] || COL.gravel, loose = s === 'gravel' || s === 'sand' || s === 'mud' || s === 'snow' || s === 'grass';
      const slip = wh.slipV, cp = wh.cp;
      // rate: loose surfaces throw stuff whenever the tyre moves; sliding throws much more
      let n = (loose ? sp * 0.12 + slip * 0.9 : slip > 2 ? slip * 0.4 : 0) * dt * 30;
      if (wet > 0.1 && !loose) n += sp * 0.15 * wet * dt * 30;
      for (let k = 0; k < n; k++) {
        if (rnd() > Math.min(1, n - k)) break;
        const vx = veh.v.x * 0.4 + (rnd() - 0.5) * 2, vz = veh.v.z * 0.4 + (rnd() - 0.5) * 2, up = 0.8 + rnd() * 2.2 + slip * 0.2;
        if (wet > 0.1 && !loose) { this.emit(cp.x, cp.y + 0.05, cp.z, vx * 1.2, up * 0.8, vz * 1.2, 0.4 + rnd() * 0.3, 0.02, 0.55, 0.58, 0.6, 0.8, 1); continue; }   // droplets (the mist is a dust puff below)
        const stone = rnd() < 0.35 && s !== 'snow';
        if (stone) this.emit(cp.x, cp.y + 0.05, cp.z, vx * 1.3 - veh.v.x * 0.6, up, vz * 1.3 - veh.v.z * 0.6, 0.7 + rnd() * 0.5, 0.03 + rnd() * 0.04, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1, 1);
        else this.emit(cp.x, cp.y + 0.08, cp.z, vx * 1.1 - veh.v.x * 0.3, up * 0.9, vz * 1.1 - veh.v.z * 0.3, 0.6 + rnd() * 0.5, (s === 'mud' ? 0.05 : 0.035) + rnd() * 0.06, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 1, 1);   // roost: clods / snow lumps / grit (the cloud is src/fx/dust.js)
      }
      // dust plume: dry loose ground behind a moving car, rear wheels most (the classic rally cloud that hangs
      // over the road); snow: a lighter, short-lived powder cloud. Puffs per second by speed and slip.
      const dry = loose && s !== 'mud' && wet < 0.3 && sp > 3;
      if (dry) {
        const powder = s === 'snow', rear = wh.front ? 0.45 : 1, rate = (sp * 0.55 + slip * 2.2) * rear * (powder ? 0.8 : 0.35 + this.dry * 0.9) * (1 - 2.5 * wet) * (this.quest ? 0.55 : 1);
        let acc = this.dAcc[wh.i] + rate * dt;
        while (acc >= 1) { acc -= 1;
          const life = (powder ? 2.2 : 6 + this.dry * 5) * (this.quest ? 0.6 : 1) * (0.8 + rnd() * 0.4), sz = (powder ? 0.5 : 0.7) + rnd() * 0.4 + sp * 0.012;
          const k = powder ? 1 : 1.3, cr = powder ? 0.93 : Math.min(1, c[0] * k), cg = powder ? 0.95 : Math.min(1, c[1] * k), cb = powder ? 0.99 : Math.min(1, c[2] * k);
          this.dust.puff(cp.x - veh.v.x * dt * rnd(), cp.y + 0.25 + rnd() * 0.3, cp.z - veh.v.z * dt * rnd(), veh.v.x * 0.62 + (rnd() - 0.5) * 2.4, 0.6 + rnd() * 1.2 + slip * 0.08, veh.v.z * 0.62 + (rnd() - 0.5) * 2.4,
            sz, life, cr, cg, cb, (powder ? 0.55 : 0.32 + this.dry * 0.26) * Math.min(1, sp / 15 + slip * 0.1), powder ? 2 : 3.2);
        }
        this.dAcc[wh.i] = acc;
      } else if (wet > 0.1 && !loose && sp > 6) {   // wet tarmac: spray mist off the tyres, hangs briefly behind the car
        let acc = this.dAcc[wh.i] + sp * 0.3 * wet * (wh.front ? 0.4 : 1) * (this.quest ? 0.55 : 1) * dt;
        while (acc >= 1) { acc -= 1;
          this.dust.puff(cp.x, cp.y + 0.2 + rnd() * 0.2, cp.z, veh.v.x * 0.45 + (rnd() - 0.5) * 1.5, 0.5 + rnd() * 0.8, veh.v.z * 0.45 + (rnd() - 0.5) * 1.5, 0.45 + rnd() * 0.3, 1.2 + rnd() * 0.8, 0.82, 0.85, 0.88, 0.3 * Math.min(1, sp / 25), 2.2); }
        this.dAcc[wh.i] = acc;
      }
      // standing water (grip.js puddles, the same spots the road shader draws): a sheet thrown out to the wheel's side
      if (wh.puddle > 0.15 && sp > 4) {
        const side = wh.left ? 1 : -1, ox = wh.el.x * side, oz = wh.el.z * side, k = wh.puddle * Math.min(1, sp / 20), out = 1.5 + sp * 0.16, nd = k * dt * (this.quest ? 260 : 480);
        for (let j = 0; j < nd; j++) { if (rnd() > nd - j) break; const u = out * (0.5 + rnd() * 0.7); this.emit(cp.x, cp.y + 0.05, cp.z, veh.v.x * 0.5 + ox * u, 1 + rnd() * (1 + sp * 0.1), veh.v.z * 0.5 + oz * u, 0.5 + rnd() * 0.4, 0.03 + rnd() * 0.02, 0.6, 0.63, 0.65, 0.85, 1); }
        if (rnd() < k * dt * 22) this.dust.puff(cp.x + ox * 0.4, cp.y + 0.3, cp.z + oz * 0.4, veh.v.x * 0.45 + ox * out * 0.6, 1 + sp * 0.05, veh.v.z * 0.45 + oz * out * 0.6, 0.5 + rnd() * 0.4, 0.9 + rnd() * 0.5, 0.84, 0.86, 0.88, 0.4 * k, 2.4);
      }
      // tracks: soft surfaces always, hard ones when sliding
      const mark = loose ? 0.25 + Math.min(0.5, slip * 0.08) : slip > 3 ? Math.min(0.7, slip * 0.06) : 0;
      const L = this.last[wh.i];
      if (mark > 0.02) {
        const keep = this.lastV[wh.i] || (this.lastV[wh.i] = new THREE.Vector3());   // one vector per wheel, reused
        if (L && (cp.x - L.x) ** 2 + (cp.z - L.z) ** 2 > 0.16) { this.seg(L, cp, wh, mark); this.last[wh.i] = keep.copy(cp); }
        else if (!L) this.last[wh.i] = keep.copy(cp);
      } else this.last[wh.i] = null;
    }
    // integrate particles
    const P = this.P, V = this.V, col = this.aCol.array, sz = this.aSz.array;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { if (sz[i]) sz[i] = 0; continue; }
      this.life[i] -= dt; const k = this.kind[i], t = this.life[i] / this.max[i];
      const drag = k === 2 ? 0.6 : k === 0 ? 1.6 : 0.2, grav = k === 1 ? GRAV : k === 0 ? 0.6 : -0.15;
      V[i * 3] *= 1 - drag * dt; V[i * 3 + 2] *= 1 - drag * dt; V[i * 3 + 1] = V[i * 3 + 1] * (1 - drag * dt) - grav * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (k === 1 && V[i * 3 + 1] < 0 && (i & 7) === 0) { const gy = height(this.world, this.road, P[i * 3], P[i * 3 + 2]); if (P[i * 3 + 1] < gy) { P[i * 3 + 1] = gy; V[i * 3 + 1] *= -0.25; V[i * 3] *= 0.5; V[i * 3 + 2] *= 0.5; } }
      sz[i] = this.size[i] * (k === 2 ? 1 + (1 - t) * 2.5 : k === 0 ? 1 + (1 - t) * 1.5 : 1);
      if (k !== 1) col[i * 4 + 3] = Math.min(col[i * 4 + 3], t * (k === 2 ? 0.3 : 0.5));
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSz.needsUpdate = true;
    this.points.material.uniforms.uScale.value = innerHeight * 0.5;
    this.dust.update(dt, cam);
    // fade old tracks slowly
  }
  seg(a, b, wh, alpha) {
    const i = this.tcur; this.tcur = (this.tcur + 1) % this.T;
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, w = 0.17, ux = -dz / l, uz = dx / l, nx = ux * w, nz = uz * w;
    const P = this.tp, o = i * 12;
    P[o] = a.x + nx; P[o + 1] = a.y + 0.02; P[o + 2] = a.z + nz; P[o + 3] = a.x - nx; P[o + 4] = a.y + 0.02; P[o + 5] = a.z - nz;
    P[o + 6] = b.x + nx; P[o + 7] = b.y + 0.02; P[o + 8] = b.z + nz; P[o + 9] = b.x - nx; P[o + 10] = b.y + 0.02; P[o + 11] = b.z - nz;
    // groove depth (m) and rim softness per surface; the across vector points to the quad's u = 0 side
    const D = TRACK[wh.surf] || TRACK.gravel;
    for (let k = 0; k < 4; k++) { const v = (i * 4 + k) * 4; this.tx[v] = -ux; this.tx[v + 1] = -uz; this.tx[v + 2] = D[0]; this.tx[v + 3] = D[1]; }   // uv.x grows toward -n
    this.ta.fill(alpha, i * 4, i * 4 + 4);
    // upload only this quad (a whole-buffer upload per new segment was ~200 KB a frame on loose ground)
    for (const [A, sz] of [[this.tpA, 12], [this.taA, 4], [this.txA, 16]]) { A.addUpdateRange(i * sz, sz); A.needsUpdate = true; }
  }
}

// ---- loose material on the road near the car -------------------------------------------------------
// Real stones / clumps, not texture: gravel stones (2-7 cm) on the windrows and berms, packed-snow clumps
// along the snow banks and between the ruts, mud clods on mud, a few chippings at tarmac edges. Placed per
// road sample from a hash (same every run, render only), sitting on the road shader's cross-section
// relief (the same profile, evaluated here), from 10 m behind to 34 m ahead; rebuilt every 2 m of travel
// (a few hundred matrices). One instanced draw, one program, compiled with the start area.
const hs = (x, y) => { x = (x * 123.34) % 1; y = (y * 456.21) % 1; if (x < 0) x += 1; if (y < 0) y += 1; const d = x * (x + 45.32) + y * (y + 45.32); x += d; y += d; const r = (x * y) % 1; return r < 0 ? r + 1 : r; };
const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hs(ix, iy), b = hs(ix + 1, iy), c = hs(ix, iy + 1), d = hs(ix + 1, iy + 1); return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy; };
const fbm = (x, y) => vn(x, y) * 0.5 + vn(x * 2.03 + 7.1, y * 2.03 + 7.1) * 0.3 + vn(x * 4.1 - 3.3, y * 4.1 - 3.3) * 0.2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lineOff = v => { const o = LINE.off; if (!o) return 0; const f = Math.min(o.length - 1.001, Math.max(0, v / LINE.DS)), i = Math.floor(f); return o[i] + (o[i + 1] - o[i]) * (f - i); };   // = materials.js lineAt().x
function lanes(u, v, hw) {
  u -= lineOff(v);
  const au = Math.abs(u), wide = smooth(2.6, 3.3, hw), c1 = 0.8 + (hw * 0.5 - 0.78 - 0.8) * wide, c2 = hw * 0.5 + 0.78, wob = (fbm(v * 0.05, 1.7) - 0.5) * 0.5, x = au + wob * Math.sign(u);
  const r1 = Math.max(Math.exp(-(((x - c1) / 0.36) ** 2)), Math.exp(-(((x - c2) / 0.36) ** 2)) * wide);
  return Math.min(1, Math.max(0, r1 * (0.85 + 0.3 * fbm(v * 0.3, u))));
}
function prof(P, u, v, hw) {   // = materials.js PROFILE prof()
  const au = Math.abs(u), wide = smooth(2.6, 3.3, hw), r1 = lanes(u, v, hw), nv = fbm(v * 0.17, u * 1.3), edgeN = (fbm(v * 0.35, u * 0.2) - 0.5) * 0.7;
  const wc = (1 - smooth(0.15, 0.7, Math.abs(Math.abs(u - lineOff(v)) - hw * 0.5 * wide))) * (1 - r1);
  const xb = au + edgeN * 0.6 - (hw - 0.35), wb = Math.exp(-xb * xb / 0.18);
  const xk = au + edgeN * 0.8 - (hw + 0.28), bank = Math.exp(-xk * xk / 0.1) * (1 - smooth(hw + 0.6, hw + 0.88, au));
  const off = 1 - smooth(0.2, 0.65, r1);
  return { h: (P[0] * wc * (0.6 + 0.8 * nv) + P[1] * wb * (0.55 + 0.9 * nv) + P[2] * off * (0.75 + 0.5 * nv)) * (1 - smooth(hw + 0.1, hw + 0.6, au)) + P[3] * bank * (0.65 + 0.7 * fbm(v * 0.06, Math.sign(u) * 3)), r1, wc, wb, bank };
}
// per surface code (gen/road.js SURF): stones per 2 m sample, size range (m), colour, roughness, flatten
const BITS = { 0: { n: 30, s: [0.02, 0.075], c: [0.4, 0.35, 0.29], r: 0.82, f: 0.6 }, 1: { n: 3, s: [0.012, 0.03], c: [0.3, 0.29, 0.28], r: 0.8, f: 0.6 },
  2: { n: 12, s: [0.03, 0.09], c: [0.13, 0.1, 0.075], r: 0.35, f: 0.45 }, 3: { n: 16, s: [0.03, 0.12], c: [0.8, 0.82, 0.86], r: 0.6, f: 0.55 },
  4: { n: 4, s: [0.02, 0.06], c: [0.75, 0.8, 0.86], r: 0.4, f: 0.5 }, 5: { n: 10, s: [0.015, 0.05], c: [0.5, 0.33, 0.2], r: 0.9, f: 0.6 } };
class RoadBits {
  constructor(scene, world, road) {
    this.road = road; this.surface = surfaceOf(world); this.P = PRF[this.surface] || PRF.gravel; this.at = -1e9; this.q = {};
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;   // a lumpy stone: icosphere, vertices pushed in / out
    for (let i = 0; i < p.count; i++) { const k = 0.72 + 0.5 * hs(i * 1.7, 3.1); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    g.computeVertexNormals();
    const MAX = this.MAX = 1400;
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 }), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.setColorAt(0, new THREE.Color()); this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; scene.add(this.mesh);
    this.m = new THREE.Matrix4(); this.qt = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
  }
  update(veh) {
    const r = this.road; if (!r || Math.abs(veh.s - this.at) < 2) return;
    this.at = veh.s;
    const n0 = Math.max(0, Math.floor((veh.s - 10) / DS)), n1 = Math.min(r.N - 2, Math.ceil((veh.s + 34) / DS));
    let k = 0; const M = this.mesh, q = this.q;
    for (let n = n0; n <= n1 && k < this.MAX; n++) {
      const B = BITS[r.surf[n]] || BITS[0], hw = r.width[n] * 0.5, h = r.heading[n], lx = -Math.sin(h), lz = Math.cos(h), fx = Math.cos(h), fz = Math.sin(h);
      q.i = n;
      for (let j = 0; j < B.n && k < this.MAX; j++) {
        const a = hs(n * 0.013 + j * 0.71, 2.3), b = hs(n * 0.017 + 1.9, j * 0.37 + 0.5), c = hs(j * 0.29 + 4.1, n * 0.011 + 0.7), e = hs(n * 0.019 + j * 0.13, 6.1);
        // where: edge berms / bank, centre windrow, anywhere off the lanes
        let u = a < 0.45 ? Math.sign(b - 0.5) * (hw - 0.75 + c * 0.95) : a < 0.7 ? (b - 0.5) * 0.9 : (b * 2 - 1) * (hw + 0.2);
        if (r.surf[n] === 1) u = Math.sign(b - 0.5) * (hw - 0.15 + c * 0.35);   // tarmac: chippings at the edge only
        const v = n * DS + e * DS, pr = prof(this.P, u, v, hw);
        if (pr.r1 > 0.55 && a >= 0.45) continue;   // the lanes are swept clean by the tyres
        q.t = e;   // the deck height where the stone lies along the road (grade over 2 m is up to ~20 cm)
        const sz = B.s[0] + (B.s[1] - B.s[0]) * c * c, y = deckY(r, q, u) + 0.015 - 0.06 * Math.max(0, Math.abs(u) - hw) / 0.9 + pr.h * profScale(this.surface, r.surf[n]) - sz * 0.35;   // mixed: the tarmac stretches are flat (shader uAltK)   // = the ribbon (gen/chunk.js) + relief
        this.v.set(r.x[n] + lx * u + fx * e * DS, y, r.z[n] + lz * u + fz * e * DS);
        this.e.set((a - 0.5) * 0.6, b * 6.283, (c - 0.5) * 0.6); this.qt.setFromEuler(this.e);
        this.s.set(sz * (0.8 + 0.5 * e), sz * B.f, sz * (0.8 + 0.5 * a)); M.setMatrixAt(k, this.m.compose(this.v, this.qt, this.s));
        const t = 0.75 + 0.5 * hs(j + 0.3, n * 0.007); M.setColorAt(k, this.c.setRGB(B.c[0] * t, B.c[1] * t, B.c[2] * t)); k++;
      }
    }
    M.count = k; M.material.roughness = (BITS[r.surf[n0]] || BITS[0]).r;
    M.instanceMatrix.clearUpdateRanges(); M.instanceMatrix.addUpdateRange(0, k * 16); M.instanceMatrix.needsUpdate = true;
    M.instanceColor.clearUpdateRanges(); M.instanceColor.addUpdateRange(0, k * 3); M.instanceColor.needsUpdate = true;
  }
}
