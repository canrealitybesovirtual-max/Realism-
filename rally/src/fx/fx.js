// Wheel spray (gravel stones, dust clouds, mud, snow, water), impact bursts and tyre tracks.
// One Points mesh for all particles (ring buffer, CPU integration, fixed pool: no garbage),
// one dynamic ribbon mesh for tracks (ring buffer of quads laid on the ground).
import * as THREE from 'three';
import { BIOMES, surfaceOf } from '../gen/world.js';
import { height, deckY } from '../gen/terrain.js';
import { DS } from '../gen/road.js';
import { U, PRF, WOB, profScale, setRoadLine, LINE, noiseTex, dirtOf, ROAD_BIAS } from '../render/materials.js';
import { LAMPS, LAMP_GLSL } from '../render/lamps.js';
import { LOOK } from '../render/look.js';
import { Dust } from './dust.js';
import { conditions } from '../car/grip.js';
import { GRAV } from '../car/vehicle.js';
const _eye = new THREE.Vector3();
// tyre groove depth (m) and rim height factor per surface (soft ground pushes material out beside the tyre)
const TRACK = { gravel: [0.024, 0.5], sand: [0.035, 1], mud: [0.045, 1], snow: [0.032, 0.9], ice: [0.004, 0], asphalt: [0, 0], grass: [0.02, 0.6] };
// how strongly a rolling tyre marks each loose surface (sliding adds to it)
const MARK = { gravel: 0.5, sand: 0.62, mud: 0.65, snow: 0.82, grass: 0.35 };
const COL = { gravel: [0.42, 0.38, 0.33], sand: [0.72, 0.52, 0.36], mud: [0.25, 0.19, 0.13], snow: [0.92, 0.94, 0.98], ice: [0.85, 0.9, 0.95], asphalt: [0.5, 0.5, 0.5], grass: [0.3, 0.34, 0.2] };
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // effects only (not world gen)

// the sun's share of the light on flat open ground: 0 under a closed sky, about .8 on a clear day
const sunShare = () => { const A = LOOK.atmo, s = A ? Math.max(...A.sunE) * Math.max(0, LOOK.sunDir.y) : 1; return s / Math.max(1e-3, s + (A?.skyE || 0)); };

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
    // aCol is an albedo as the eye sees it (squared to linear light): lit once per particle by the sky, half the sun (much of a stage is in the trees' shade) and the car
    // lamps, then through the same camera curve as the scene (on Quest and in VR the material does that itself). Each one is
    // a clod of its own shape (seeded by its size), lighter on top, with a hard edge.
    const A = LOOK.atmo, E = A ? (A.skyE + 0.5 * Math.max(...A.sunE) * Math.max(0, A.sunDir.y)) / Math.PI : 0.3, lamps = LAMPS.installed;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uScale: { value: innerHeight / 2 }, uE: { value: E }, ...(lamps ? { hlU: LAMPS.uniform } : {}) },
      vertexShader: `attribute vec4 aCol; attribute float aSize; uniform float uScale, uE; varying vec4 vC; varying vec4 vR;
        ${lamps ? `#define HL_SETS ${LAMPS.sets}\nuniform vec4 hlU[${LAMPS.sets * 6}];\n${LAMP_GLSL}` : ''}
        #include <fog_pars_vertex>
        void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
          float px = aSize * uScale * projectionMatrix[1][1] / max(-mvPosition.z, .05), h = fract(aSize * 7919.) * 6.2832;
          gl_PointSize = max(px, 1.); vR = vec4(cos(h), sin(h), .55 + .45 * fract(aSize * 3571.), 1.5 / max(px, 1.5));
          vC = vec4(aCol.rgb * aCol.rgb * (uE ${lamps ? '+ hlIrr(position) * .3' : ''}), aSize > 0. ? aCol.a * min(px * px, 1.) : 0.);   // below a pixel: fainter, not bigger
        #include <fog_vertex>
        }`,
      fragmentShader: `varying vec4 vC; varying vec4 vR;
        #include <fog_pars_fragment>
        void main(){ vec2 d = gl_PointCoord * 2. - 1., q = vec2(dot(d, vR.xy), dot(d, vec2(-vR.y, vR.x)) / vR.z);
          float r = max(max(abs(q.x * .8 + q.y * .55), abs(q.x * .75 - q.y * .7)), length(q) * .92) * 1.12, a = vC.a * smoothstep(1., 1. - 2. * vR.w, r); if (a < .02) discard;
          gl_FragColor = vec4(vC.rgb * (.92 - .42 * d.y), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        }`,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; scene.add(this.points);
    // pixels per unit of clip space in the target being drawn (screen, headset eye, mirror)
    this.points.onBeforeRender = rd => { m.uniforms.uScale.value = (rd.getRenderTarget()?.height || rd.domElement.height) / 2; }; this.cur = 0;
    // tracks: each segment is a groove the tyre pressed in, with the displaced material as low rims beside
    // it. Drawn as a multiplier on what is already there (blend: dst * (src.rgb + src.a)), so the road's
    // own texture, wetness and light show through: the wall facing the sun lights up, the far wall and the
    // groove floor go dark, deeper on soft surfaces (snow, mud, sand) than on gravel; tarmac gets a flat
    // rubber mark. Fades with distance instead of fog (a multiplier must tend to 1, not to the fog colour).
    // Consecutive segments share their edge and lie on the road's relief (seg), and noise in world space frays the
    // outline and breaks the print up (gravel keeps a tyre's mark only in its patches of fines).
    const T = this.T = 3000;
    this.tp = new Float32Array(T * 4 * 3); this.ta = new Float32Array(T * 4); this.tx = new Float32Array(T * 4 * 4); this.tv = new Float32Array(T * 4 * 2); const ti = [];
    for (let i = 0; i < T; i++) { ti.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3); this.tv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); }
    const tg = new THREE.BufferGeometry(), dyn = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    this.tpA = dyn(this.tp, 3); this.taA = dyn(this.ta, 1); this.txA = dyn(this.tx, 4); this.tvA = dyn(this.tv, 2);
    tg.setAttribute('position', this.tpA); tg.setAttribute('aA', this.taA); tg.setAttribute('aX', this.txA); tg.setAttribute('uv', this.tvA); tg.setIndex(ti); tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const tm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: ROAD_BIAS - 8, fog: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,   // the canvas keeps its own alpha, or the page shows through
      uniforms: { tNz: { value: noiseTex() }, uSun: { value: LOOK.sunDir }, uK: { value: sunShare() } },
      vertexShader: `attribute float aA; attribute vec4 aX; varying float vA; varying vec2 vU; varying vec4 vX; varying float vD; varying vec2 vP;
        void main(){ vA = aA; vU = uv; vX = aX; vP = position.xz; vec4 mvPosition = modelViewMatrix * vec4(position,1.); vD = -mvPosition.z; gl_Position = projectionMatrix * mvPosition; }`,
      fragmentShader: `uniform sampler2D tNz; uniform vec3 uSun; uniform float uK; varying float vA; varying vec2 vU; varying vec4 vX; varying float vD; varying vec2 vP;
        void main(){
          // across the quad: x = -1..1 over 0.4 m; groove |x| < .55 (the tyre), rims beyond (pushed-out material)
          vec4 n1 = texture2D(tNz, vP * 1.9), n2 = texture2D(tNz, vP * .37);
          float depth = vX.z, soft = vX.w, x = vU.x * 2. - 1. + (n1.r - .5) * .24 + (n2.g - .5) * .12, ax = abs(x);
          float z, dz;   // profile (units of depth) and its slope per unit x
          if (ax < .55) { float q = x / .55; z = -(1. - q * q); dz = 2. * q / .55; }
          else { float r = min((ax - .55) / .35, 1.); z = .35 * sin(3.1416 * r) * soft; dz = sign(x) * 3.1416 * cos(3.1416 * r) * soft * step(r, .999); }
          vec3 n = normalize(vec3(0., 1., 0.) - vec3(vX.x, 0., vX.y) * (dz * depth / .2));
          float lit = mix(1., clamp(dot(n, uSun) / max(uSun.y, .15), .6, 1.3), uK);      // relative to flat ground; no lit and shaded walls under a grey sky
          // tread: staggered blocks along the tyre, printed only where the ground took it
          float row = floor(vU.y * 26.), tread = smoothstep(.16, .3, abs(fract(vU.y * 26.) - .5)) * smoothstep(.1, .2, abs(fract(x * 2.6 + .5 * mod(row, 2.)) - .5));
          float floorK = smoothstep(-.3, -.9, z), print = floorK * smoothstep(.35, .75, n2.b * .6 + n1.b * .4) * (1. - smoothstep(6., 18., vD));
          bool snow = soft > .8 && soft < .95; if (snow) lit = mix(1., min(lit, 1.2), .8);   // snow scatters light into its own shade
          vec3 g = vec3(lit) * (1. - (snow ? .26 : .3) * floorK * min(depth / .03, 1.) - (snow ? .16 : .34) * print * (1. - tread) * soft - .12 * floorK * step(soft, .7));   // gravel: the tyre bares darker, damp fines
          if (snow) g *= mix(vec3(1.), vec3(.84, .9, 1.), floorK * soft * step(.05, depth));   // packed snow: a little blue-grey
          if (depth < .002) g = vec3(1. - .5 * (.5 + .5 * n1.g) * smoothstep(.75, .5, ax));   // tarmac: rubber only
          float k = vA * (1. - smoothstep(25., 70., vD)) * smoothstep(1., .72, ax + (n1.g - .5) * .3) * smoothstep(1., .8, abs(vU.x * 2. - 1.)) * mix(.35 + .65 * smoothstep(.2, .6, n2.r * .6 + n1.a * .4), 1., smoothstep(.5, .9, soft));
          g = mix(vec3(1.), g, k);
          #ifdef TONE_MAPPING
          g = sqrt(g);   // Quest and VR blend onto the finished picture (sRGB), where the same factor would darken twice as much
          #endif
          // dst * (src.rgb + src.a): gains above 1 go through alpha
          float a = max(max(g.r, g.g), g.b) > 1. ? 1. : 0.; gl_FragColor = vec4(clamp(g - a, 0., 1.), a);
        }` });
    this.tm = tm;
    setRoadLine(road, DS, conditions(world));   // racing line + corner cuts + grip.js puddles for the road shader (render only)
    this.quest = /quest/i.test(q.name); this.bits = new RoadBits(scene, world, road, this.quest);
    // dust plumes / snow powder / impact clouds: lit, shadowed soft puffs (src/fx/dust.js)
    this.dust = new Dust(scene, Math.max(48, Math.round(q.particles * (this.quest ? 0.24 : 0.21))), this.quest); this.dAcc = [0, 0, 0, 0];
    this.tracks = new THREE.Mesh(tg, tm); this.tracks.frustumCulled = false; scene.add(this.tracks); this.tcur = 0;
    this.trk = [0, 1, 2, 3].map(() => ({ on: false, x: 0, z: 0, len: 0, seg: -1, live: -1, e: new Float32Array(6), e2: new Float32Array(6) }));   // per wheel: where its last segment ended (point, edge, metres laid), the segment still under the tyre
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, a, kind = 0) {
    const i = this.cur; this.cur = (this.cur + 1) % this.N;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.kind[i] = kind;
    const C = this.aCol.array; C[i * 4] = r; C[i * 4 + 1] = g; C[i * 4 + 2] = b; C[i * 4 + 3] = a;   // no array literal per particle
  }
  impact(veh, h) {
    const p = h.local.clone().applyQuaternion(veh.q).add(veh.p);
    for (let i = 0; i < 20 * h.k + 5; i++) this.emit(p.x, p.y, p.z, (rnd() - 0.5) * 6, rnd() * 4, (rnd() - 0.5) * 6, 0.8 + rnd(), 0.05 + rnd() * 0.06, 0.75, 0.77, 0.8, 0.9, 1);
    const c = COL[veh.wheels[0]?.surf] || COL.gravel, snow = veh.wheels[0]?.surf === 'snow' || veh.wheels[0]?.layer > 0.3;   // a cloud of whatever the car hit / ploughed into
    for (let i = 0; i < 3 + 4 * Math.min(1, h.k); i++) this.dust.puff(p.x + (rnd() - 0.5), p.y + 0.2, p.z + (rnd() - 0.5), veh.v.x * 0.3 + (rnd() - 0.5) * 3, 0.5 + rnd() * 1.5, veh.v.z * 0.3 + (rnd() - 0.5) * 3, 0.9 + rnd() * 0.6, 4 + rnd() * 3, snow ? 0.9 : c[0] * 1.25, snow ? 0.92 : c[1] * 1.25, snow ? 0.96 : c[2] * 1.25, veh.cst?.water > 0.3 && !snow ? 0.2 : 0.5, 2.5, Math.min(p.y, veh.wheels[0].cp.y));
  }
  update(dt, veh, cam) {
    this.bits.update(veh); if (this.road) this.bits.lip(veh, this);
    const sp = Math.abs(veh.speed), wet = veh.cst && !veh.cond.snowfall ? veh.cst.water : 0;   // the film the tyres feel now (src/car/grip.js), not a fixed one per weather
    let ao = 0; for (const wh of veh.wheels) if (wh.contact && wh.onRoad) ao += 0.25; U.uCarAO.value = ao;   // main.js: the contact plane covers the wheels off the road
    for (const wh of veh.wheels) {
      if (!wh.contact) { this.endTrack(wh.i); continue; }
      const s = wh.layer > 0.3 ? 'snow' : wh.surf, c = COL[s] || COL.gravel, loose = s === 'gravel' || s === 'sand' || s === 'mud' || s === 'snow' || s === 'grass';
      const slip = wh.slipV, cp = wh.cp;
      // rate: loose surfaces throw stuff whenever the tyre moves; sliding throws much more. Mostly specks, a few big pieces (the cubes below)
      let n = (loose ? (sp * 0.12 + slip * 0.9) * (s === 'mud' ? 2 : 1.4) : slip > 2 ? slip * 0.4 : 0) * dt * 30;
      if (wet > 0.1 && !loose) n += sp * 0.15 * wet * dt * 30;
      for (let k = 0; k < n; k++) {
        if (rnd() > Math.min(1, n - k)) break;
        const vx = veh.v.x * 0.4 + (rnd() - 0.5) * 2, vz = veh.v.z * 0.4 + (rnd() - 0.5) * 2, up = 0.8 + rnd() * 2.2 + slip * 0.2;
        if (wet > 0.1 && !loose) { this.emit(cp.x, cp.y + 0.05, cp.z, vx * 1.2, up * 0.8, vz * 1.2, 0.4 + rnd() * 0.3, 0.02, 0.8, 0.83, 0.85, 0.8, 1); continue; }   // droplets (the mist is a dust puff below)
        const stone = rnd() < (s === 'mud' ? 0.1 : 0.35) && s !== 'snow';
        if (stone) this.emit(cp.x, cp.y + 0.05, cp.z, vx * 1.3 - veh.v.x * 0.6, up, vz * 1.3 - veh.v.z * 0.6, 0.7 + rnd() * 0.5, 0.008 + 0.045 * rnd() ** 3, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1, 1);
        else this.emit(cp.x, cp.y + 0.08, cp.z, vx * 1.1 - veh.v.x * 0.3, up * 0.9, vz * 1.1 - veh.v.z * 0.3, 0.6 + rnd() * 0.5, 0.012 + (s === 'mud' ? 0.08 : s === 'snow' ? 0.09 : 0.05) * rnd() ** 3, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 1, 1);   // roost: clods / snow lumps / grit (the cloud is src/fx/dust.js)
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
            sz, life, cr, cg, cb, (powder ? 0.55 : 0.32 + this.dry * 0.26) * Math.min(1, sp / 15 + slip * 0.1), powder ? 2 : 3.2, cp.y, wh.n);
        }
        this.dAcc[wh.i] = acc;
      } else if ((wet > 0.1 || s === 'mud') && sp > 5) {   // wet road or mud: spray torn off the tyres, water-white on tarmac, the ground's colour where it carries earth
        const W = Math.max(wet, s === 'mud' ? 0.6 : 0), g = loose ? 1.15 : 0;
        let acc = this.dAcc[wh.i] + (sp * 0.6 + slip) * W * (wh.front ? 0.4 : 1) * (this.quest ? 0.55 : 1) * dt;
        while (acc >= 1) { acc -= 1;
          this.dust.puff(cp.x, cp.y + 0.15 + rnd() * 0.25, cp.z, veh.v.x * 0.5 + (rnd() - 0.5) * 2, 0.7 + rnd() * 1.1, veh.v.z * 0.5 + (rnd() - 0.5) * 2, 0.35 + rnd() * 0.35, (loose ? 0.7 : 1.3) + rnd() * 0.8,
            g ? c[0] * g : 0.82, g ? c[1] * g : 0.85, g ? c[2] * g : 0.88, (loose ? 0.55 : 0.34) * Math.min(1, sp / (loose ? 15 : 22)), loose ? 1.8 : 2.6, cp.y, wh.n); }
        this.dAcc[wh.i] = acc;
      }
      // standing water (grip.js puddles, the same spots the road shader draws): a sheet thrown out to the wheel's side
      if (wh.puddle > 0.15 && sp > 4) {
        const side = wh.left ? 1 : -1, ox = wh.el.x * side, oz = wh.el.z * side, k = wh.puddle * Math.min(1, sp / 20), out = 1.5 + sp * 0.16, nd = k * dt * (this.quest ? 260 : 480);
        for (let j = 0; j < nd; j++) { if (rnd() > nd - j) break; const u = out * (0.5 + rnd() * 0.7); this.emit(cp.x, cp.y + 0.05, cp.z, veh.v.x * 0.5 + ox * u, 1 + rnd() * (1 + sp * 0.1), veh.v.z * 0.5 + oz * u, 0.5 + rnd() * 0.4, 0.03 + rnd() * 0.02, 0.8, 0.83, 0.85, 0.85, 1); }
        if (rnd() < k * dt * 22) this.dust.puff(cp.x + ox * 0.4, cp.y + 0.3, cp.z + oz * 0.4, veh.v.x * 0.45 + ox * out * 0.6, 1 + sp * 0.05, veh.v.z * 0.45 + oz * out * 0.6, 0.5 + rnd() * 0.4, 0.9 + rnd() * 0.5, 0.84, 0.86, 0.88, 0.4 * k, 2.4, cp.y, wh.n);
      }
      // tracks: soft surfaces always, hard ones when sliding (no rubber through a film of water)
      const mark = loose ? Math.min(1, (MARK[s] ?? 0.5) + slip * 0.06) : slip > 3 && wet < 0.2 ? Math.min(0.7, slip * 0.06) : 0;
      const K = this.trk[wh.i], d2 = (cp.x - K.x) ** 2 + (cp.z - K.z) ** 2;
      if (mark <= 0.02) this.endTrack(wh.i);
      else if (!K.on || d2 > 4) { const put = d2 > 100; K.on = true; K.x = cp.x; K.z = cp.z; K.seg = K.live = -1; if (put && loose && wh.onRoad) this.arrive(K, cp, wh, mark, veh.s); }   // a new track; put on the road (start, reset): the tracks it came on
      else if (d2 > 0.003) this.seg(K, cp, wh, mark, veh.s, d2 > 0.16);   // the last piece grows with the tyre, so the print runs right up to it
    }
    // integrate particles
    const P = this.P, V = this.V, col = this.aCol.array, sz = this.aSz.array;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { if (sz[i]) sz[i] = 0; continue; }
      this.life[i] -= dt; const k = this.kind[i], t = this.life[i] / this.max[i];
      const drag = k === 2 ? 0.6 : k === 0 ? 1.6 : 0.2, grav = k === 1 ? GRAV : k === 0 ? 0.6 : -0.15;
      V[i * 3] *= 1 - drag * dt; V[i * 3 + 2] *= 1 - drag * dt; V[i * 3 + 1] = V[i * 3 + 1] * (1 - drag * dt) - grav * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (k === 1 && V[i * 3 + 1] < 0 && (i & 7) === 0) { const gy = veh.gc.node(Math.round(P[i * 3] * veh.gc.inv), Math.round(P[i * 3 + 2] * veh.gc.inv));   // the car's 0.5 m height grid: a full terrain query per falling clump took 0.4 ms a frame
        if (P[i * 3 + 1] < gy) { P[i * 3 + 1] = gy; V[i * 3 + 1] *= -0.25; V[i * 3] *= 0.5; V[i * 3 + 2] *= 0.5; } }
      sz[i] = this.size[i] * (k === 2 ? 1 + (1 - t) * 2.5 : k === 0 ? 1 + (1 - t) * 1.5 : 1);
      if (k !== 1) col[i * 4 + 3] = Math.min(col[i * 4 + 3], t * (k === 2 ? 0.3 : 0.5));
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSz.needsUpdate = true;
    this.dust.update(dt, cam, cam.getWorldPosition(_eye).distanceToSquared(veh.p) > 9 ? veh.p : null);   // > 3 m away: a chase view
    // fade old tracks slowly
  }
  // the end of a track fades out over its last segment (no cut edge where the tyre lifts or grips again)
  endTrack(i) {
    const K = this.trk[i], q = K.live >= 0 ? K.live : K.seg; K.on = false; K.live = K.seg = -1; if (q < 0) return;
    this.ta[q * 4 + 2] = this.ta[q * 4 + 3] = 0; this.taA.addUpdateRange(q * 4, 4); this.taA.needsUpdate = true;
  }
  // a car put on the road drove there: 24 m of track behind the wheel, along the road at its offset, drifting a little
  arrive(K, cp, wh, mark, s) {
    const r = this.road, p = { x: 0, z: 0 }, at = (d, out) => { const f = Math.min(r.N - 1.001, Math.max(0, d / DS)), i = Math.floor(f), t = f - i, h = r.heading[i]; out.x = r.x[i] + (r.x[i + 1] - r.x[i]) * t; out.z = r.z[i] + (r.z[i + 1] - r.z[i]) * t; out.c = Math.cos(h); out.s = Math.sin(h); return out; };
    if (!r?.N) return;
    const q = {}; at(s, q); let s0 = s + (cp.x - q.x) * q.c + (cp.z - q.z) * q.s; at(s0, q); const u = (cp.z - q.z) * q.c - (cp.x - q.x) * q.s;   // the wheel's own place along and across the road
    for (let k = 60; k >= 0; k--) { if (s0 - k * 0.4 < 0) continue;
      at(s0 - k * 0.4, q); const o = u + 0.1 * (Math.sin(k * 0.13 + 1) - Math.sin(1)); p.x = q.x - q.s * o; p.z = q.z + q.c * o;
      if (K.seg < 0 && k > 0 && K.x === cp.x && K.z === cp.z) { K.x = p.x; K.z = p.z; } else this.seg(K, p, wh, mark, s0 - k * 0.4, true); }
  }
  // one edge of a track at (x, z), across (ux, uz), half the track's width w to either side: on the road it lies on the drawn relief (deck + profile), off it on the ground
  edge(e, x, z, ux, uz, wh, s, wd = 0.2) {
    const r = this.road, N = r?.N || 0; let n = -1; this.lane = 0;   // lane: how far the edge lies in the wheel lanes
    if (wh.onRoad && N) { let best = 1e9; for (let i = Math.max(0, Math.round(s / DS) - 3), i1 = Math.min(N - 2, i + 6); i <= i1; i++) { const d = (x - r.x[i]) ** 2 + (z - r.z[i]) ** 2; if (d < best) { best = d; n = i; } } }
    for (let k = 0; k < 2; k++) {
      const w = k ? -wd : wd, px = x + ux * w, pz = z + uz * w; let y;
      if (n >= 0) {
        const h = r.heading[n], dx = px - r.x[n], dz = pz - r.z[n], al = dx * Math.cos(h) + dz * Math.sin(h), u = dz * Math.cos(h) - dx * Math.sin(h), hw = r.width[n] * 0.5, q = this._q || (this._q = {});
        q.i = al < 0 && n > 0 ? n - 1 : n; q.t = al < 0 && n > 0 ? 1 + al / DS : Math.min(1, al / DS);
        y = deckY(r, q, u) + 0.015 - 0.06 * Math.max(0, Math.abs(u) - hw) / 0.9 + relief(this.bits.P, r, q.i, Math.max(0, q.t), u) * profScale(this.bits.surface, r.surf[n]);
        this.lane += 0.5 * lanes(u, n * DS + al, hw);
      } else y = height(this.world, r, px, pz);
      e[k * 3] = px; e[k * 3 + 1] = y + 0.012; e[k * 3 + 2] = pz;
    }
  }
  seg(K, b, wh, alpha, s, done) {
    const dx = b.x - K.x, dz = b.z - K.z, l = Math.hypot(dx, dz) || 1, ux = -dz / l, uz = dx / l, P = this.tp, first = K.seg < 0;
    if (K.live < 0) { K.live = this.tcur; this.tcur = (this.tcur + 1) % this.T; if (first) this.edge(K.e, K.x, K.z, ux, uz, wh, s); }
    const i = K.live, o = i * 12;
    P.set(K.e, o); this.edge(K.e2, b.x, b.z, ux, uz, wh, s); P.set(K.e2, o + 6);   // starts on the edge the last one ended on
    if (wh.surf === 'mud') alpha *= 1 - 0.95 * this.lane;   // the lanes of a mud road stand in water: no print stays there, and its straight edges would split the pool lengthwise
    // groove depth (m) and rim softness per surface; the across vector points to the quad's u = 0 side
    const D = TRACK[wh.surf] || TRACK.gravel, X = this.tx, V = this.tv;
    for (let k = 0; k < 4; k++) { const v = (i * 4 + k) * 4; X[v] = -ux; X[v + 1] = -uz; X[v + 2] = D[0]; X[v + 3] = D[1]; V[i * 8 + k * 2 + 1] = K.len + (k > 1 ? l : 0); }   // uv: x grows toward -n, y = metres along
    this.ta[i * 4] = this.ta[i * 4 + 1] = first ? 0 : K.a; this.ta[i * 4 + 2] = this.ta[i * 4 + 3] = alpha;
    if (done) { K.a = alpha; K.len = (K.len + l) % 512; K.x = b.x; K.z = b.z; K.seg = i; K.live = -1; K.e.set(K.e2); }
    // upload only this quad (a whole-buffer upload per new segment was ~200 KB a frame on loose ground)
    for (const [A, sz] of [[this.tpA, 12], [this.taA, 4], [this.txA, 16], [this.tvA, 8]]) { A.addUpdateRange(i * sz, sz); A.needsUpdate = true; }
  }
}

// ---- loose material on the road near the car -------------------------------------------------------
// Real stones / clumps, not texture: crushed stones (1-7 cm, mostly small, as a grading curve) on the windrows and
// berms, snow crumbs at the foot of the banks, mud clods on mud, a few chippings at tarmac edges; and turf that creeps
// in over the road's edge. Placed per road sample from a hash (same every run, render only), sitting on the road
// shader's cross-section relief (the same profile, evaluated here), from 10 m behind to 44 m ahead. Every road sample
// owns a block of instances in a ring, so 2 m of travel fills one block. Three instanced draws: stones, the shade
// under them (sky occlusion + the short sun shadow no shadow map resolves), turf.
const hs = (x, y) => { x = (x * 123.34) % 1; y = (y * 456.21) % 1; if (x < 0) x += 1; if (y < 0) y += 1; const d = x * (x + 45.32) + y * (y + 45.32); x += d; y += d; const r = (x * y) % 1; return r < 0 ? r + 1 : r; };
const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hs(ix, iy), b = hs(ix + 1, iy), c = hs(ix, iy + 1), d = hs(ix + 1, iy + 1); return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy; };
const fbm = (x, y) => vn(x, y) * 0.5 + vn(x * 2.03 + 7.1, y * 2.03 + 7.1) * 0.3 + vn(x * 4.1 - 3.3, y * 4.1 - 3.3) * 0.2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lineOff = v => { const o = LINE.off; if (!o) return 0; const f = Math.min(o.length - 1.001, Math.max(0, v / LINE.DS)), i = Math.floor(f); return o[i] + (o[i + 1] - o[i]) * (f - i); };   // = materials.js lineAt().x
let wobK = 0;   // materials.js uWob of the stage's surface
function lanes(u, v, hw) {
  u -= lineOff(v);
  const au = Math.abs(u), wide = smooth(2.6, 3.3, hw), c1 = 0.8 + (hw * 0.5 - 0.78 - 0.8) * wide, c2 = hw * 0.5 + 0.78, wob = ((fbm(v * 0.05, 1.7) - 0.5) * 0.5 + wobK * (vn(v * 0.19, 5.3 + Math.sign(u) * 2) - 0.5)) * smooth(0, 0.5, au), x = au + wob * Math.sign(u);
  const r1 = Math.max(Math.exp(-(((x - c1) / 0.36) ** 2)), Math.exp(-(((x - c2) / 0.36) ** 2)) * wide);
  return Math.min(1, Math.max(0, r1 * (0.85 + 0.3 * fbm(v * 0.3, u))));
}
function prof(P, u, v, hw) {   // = materials.js PROFILE prof(), its height
  const au = Math.abs(u), wide = smooth(2.6, 3.3, hw), r1 = lanes(u, v, hw), nv = fbm(v * 0.17, u * 1.3), edgeN = (fbm(v * 0.35, u * 0.2) - 0.5) * 0.7;
  const wc = (1 - smooth(0.15, 0.7, Math.abs(Math.abs(u - lineOff(v)) - hw * 0.5 * wide))) * (1 - r1);
  const xb = au + edgeN * 0.6 - (hw - 0.35), wb = Math.exp(-xb * xb / 0.18), off = 1 - smooth(0.2, 0.65, r1);
  const h = (P[0] * wc * (0.6 + 0.8 * nv) + P[1] * wb * (0.55 + 0.9 * nv) + P[2] * off * (0.75 + 0.5 * nv)) * (1 - smooth(hw + 0.1, hw + 0.6, au)); if (!P[3]) return h;   // no snow banks
  const xk = au + edgeN * 0.8 + (fbm(v * 0.23, Math.sign(u) * 11) - 0.3) * 0.5 - (hw + 0.28), bank = Math.exp(-xk * xk / 0.1) * (1 - smooth(hw + 0.6, hw + 0.88, au));
  return h + P[3] * bank * (0.3 + 0.7 * fbm(v * 0.06, Math.sign(u) * 3) + 0.75 * fbm(v * 0.31, Math.sign(u) * 7));
}
// the relief as the ribbon draws it: linear over the mesh's triangles (a row per road sample, COLS columns, gen/chunk.js
// roadRibbon LOD 0), so nothing laid on the road hovers or sinks between two rows
// (its corners are kept, 32 rows of the road round the car: the stones of one row and the tyre tracks ask for the same few dozen over and over)
const RR = { P: null, r: null, n: new Int32Array(32), h: Array.from({ length: 32 }, () => new Float64Array(41)) };
function corner(P, r, k, i) {
  if (RR.P !== P || RR.r !== r) { RR.P = P; RR.r = r; RR.n.fill(-1); }
  const s = i & 31, H = RR.h[s]; if (RR.n[s] !== i) { RR.n[s] = i; H.fill(NaN); }
  const h = H[k + 20]; if (h === h) return h;
  const hw = r.width[i] * 0.5; return (H[k + 20] = prof(P, k * (hw + 0.9) / 20, i * DS, hw));
}
function relief(P, r, n, t, u) {
  const m = Math.min(r.N - 1, n + 1), hw = r.width[n] * 0.5, W = (hw + 0.9) / 20, f = Math.min(19.999, Math.max(-20, u / W)), c = Math.floor(f), x = f - c;
  const a = (k, i) => corner(P, r, k, i), h1 = a(c + 1, n), h2 = a(c, m);
  if (x + t <= 1) { const h0 = a(c, n); return h0 + (h1 - h0) * x + (h2 - h0) * t; }
  const h3 = a(c + 1, m); return h3 + (h2 - h3) * (1 - x) + (h1 - h3) * (1 - t);
}
// per surface code (gen/road.js SURF): stones per 2 m sample, radius range (m), roughness, height / width, softness
// (0 broken rock, 1 rounded crumb); colour: 0 rock of the biome, 1 snow, 2 the biome's wet earth
const BITS = { 0: { n: 34, s: [0.009, 0.04], r: 0.92, f: 0.72, soft: 0.1, c: 0 }, 1: { n: 6, s: [0.005, 0.016], r: 0.88, f: 0.75, soft: 0.25, c: 0 },
  2: { n: 22, s: [0.01, 0.042], r: 0.6, f: 0.6, soft: 0.35, c: 2 }, 3: { n: 34, s: [0.006, 0.032], r: 0.95, f: 0.62, soft: 0.6, c: 1 },
  4: { n: 10, s: [0.006, 0.025], r: 0.7, f: 0.7, soft: 0.6, c: 1 }, 5: { n: 18, s: [0.008, 0.032], r: 0.9, f: 0.7, soft: 0.25, c: 0 } };
const SNOW = [0.88, 0.89, 0.91], NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const LIP = 16;   // lumps around each tyre
const BACK = 10, AHEAD = 44, WIN = Math.ceil((BACK + AHEAD) / DS) + 2, BURY = 0.5, TURF = 10;
// random numbers of one road sample (any order of visits gives the same stones)
const sampleRnd = n => { let z = Math.imul(n + 1, 2654435761) >>> 0; return () => { z = (z + 0x6d2b79f5) >>> 0; let t = Math.imul(z ^ (z >>> 15), z | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// a unit sphere mesh with shared corners (three's polyhedra repeat them per face)
function ball(g) {
  const p = g.attributes.position, at = new Map(), pos = [], idx = [];
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)], id = k.map(x => Math.round(x * 1e4)).join(); if (!at.has(id)) { at.set(id, pos.length / 3); pos.push(...k); } idx.push(at.get(id)); }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3)); b.setIndex(idx); return b;
}
// a tuft of grass: sixteen thin blades bent over by the wind of the cars, some broken off short or lying on the ground
// (5 vertices each), 1 m high (scaled per instance); uv.y = height along the blade, uv.x < 0: a dead one
function tuft() {
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i < 16; i++) {
    const flat = i % 5 === 4, a = i * 2.4 + hs(i, 3.3), r = 0.02 + 0.2 * hs(i, 1.7), H = (0.3 + 0.7 * hs(i, 5.1)) * (flat ? 0.8 : 1), lean = flat ? 1.1 : 0.2 + 0.85 * hs(i, 7.7), w = 0.007 + 0.007 * hs(i, 9.2), cx = Math.cos(a), cz = Math.sin(a), tw = a + 1.3 * hs(i, 2.9), sx = -Math.sin(tw) * w, sz = Math.cos(tw) * w, o = pos.length / 3, dead = flat || hs(i, 4.4) < 0.3;
    for (const [t, k] of [[0, 1], [0.55, 0.85], [1, 0]]) for (const sd of k ? [-1, 1] : [0]) {
      const d = r + lean * t * t * H; pos.push(cx * d + sx * k * sd, flat ? 0.03 + 0.1 * t * (1 - t) : H * t * (1 - 0.42 * lean * t), cz * d + sz * k * sd); nor.push(cx * 0.35, 1, cz * 0.35); uv.push(dead ? -1 : 1, t);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
class RoadBits {
  constructor(scene, world, road, quest) {
    this.road = road; this.surface = surfaceOf(world); this.P = PRF[this.surface] || PRF.gravel; wobK = WOB[this.surface] ?? 0; this.q = {};
    // each biome its own stones: not the same one at the same spot in every stage
    this.salt = [...world.biome].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) & 0xffff; this.have = new Int32Array(WIN).fill(-1);
    const codes = road ? [...new Set(road.surf)] : [0], dirt = this.dirt = dirtOf(world.biome), B = BITS[codes[0]] || BITS[0];
    this.per = Math.max(...codes.map(c => (BITS[c] || BITS[0]).n)); this.turf = dirt.turf[3] > 0 ? TURF : 0;
    const stone = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    stone.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tNz: { value: noiseTex() }, uWet: U.uWet, uSoft: { value: B.soft }, uRg: { value: B.r }, uFine: { value: new THREE.Vector3(...dirt.fine) }, uDust: { value: B.c === 0 ? 1 : 0 }, uSoak: { value: B.c === 1 ? 0 : 1 } });
      // broken rock: the ball is cut by five planes of its own (seeded by where it lies), so no two stones match; snow lumps are only dented by them
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vO; varying float vSd; uniform float uSoft; vec3 h31(float n) { return fract(sin(vec3(n, n + 11.7, n + 27.1) * 12.9898) * 43758.5453); }`)
        .replace('#include <begin_vertex>', `vec3 transformed = position; vSd = fract(dot(instanceMatrix[3].xz, vec2(7.13, 5.37)));
          for (int i = 0; i < 5; i++) { vec3 r = h31(vSd * 91. + float(i) * 3.1), n = normalize(r - .5 + vec3(0., .12, 0.)); transformed -= n * max(dot(transformed, n) - mix(.44, .8, r.x) - uSoft * .1, 0.) * mix(1., .75, uSoft) * (1. - .7 * smoothstep(.5, .85, uSoft)); }
          vO = transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#define HL_FILL .06\n#include <common>\nvarying vec3 vO; varying float vSd; uniform sampler2D tNz; uniform float uWet, uSoft, uRg, uDust, uSoak; uniform vec3 uFine; float gGr;')
        .replace('#include <map_fragment>', `{ vec4 g1 = texture2D(tNz, vO.xy * .11 + vSd * 7.), g2 = texture2D(tNz, vO.zy * .23 + vSd * 3.); gGr = g1.r * .5 + g2.g * .5;
          diffuseColor.rgb *= mix(.92 + .12 * gGr, .72 + .56 * gGr, uSoak);
          float up = vO.y + (g2.b - .5) * .5; diffuseColor.rgb = mix(diffuseColor.rgb, uFine, uDust * max(1. - smoothstep(-.1, .35, up), .3 * smoothstep(.35, .7, up)) * .75);   // the foot sits in the road's fines, dust lies on top
          diffuseColor.rgb *= mix(mix(.88, .7, uSoak), 1., smoothstep(-.35, .3, vO.y)) * (1. - .45 * smoothstep(0., .5, uWet) * uSoak); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(uRg, .4, smoothstep(0., .6, uWet) * uSoak);')
        .replace('#include <normal_fragment_maps>', '{ vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(fn, normal, uSoft) + (viewMatrix * vec4(0., mix(.4, 1.5, 1. - uSoak), 0., 0.)).xyz + (vec3(gGr, texture2D(tNz, vO.xz * mix(.9, .3, uSoak) + vSd).ba) - .5) * mix(1.6, .4, uSoak)); }');
    };
    stone.customProgramCacheKey = () => 'road-stone4';
    this.ring = WIN * this.per; this.lipOn = 0; this.lipAt = new THREE.Vector3(0, -1e9, 0);
    const M = this.ring + LIP * 4, mesh = this.mesh = new THREE.InstancedMesh(ball(quest ? new THREE.OctahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, 1)), stone, M);
    // shade: a soft dark footprint under each stone, drawn out away from the sun (a multiplier on the road)
    const sk = sunShare();
    const shade = this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: ROAD_BIAS - 2, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uSun: { value: LOOK.sunDir }, uK: { value: sk }, uTint: { value: B.c === 1 ? new THREE.Vector3(0.7, 0.75, 0.83) : new THREE.Vector3(0.55, 0.53, 0.5) } },
      vertexShader: `uniform vec3 uSun; uniform float uK; varying vec2 vQ; varying float vK;
        void main() { vec3 c = instanceMatrix[3].xyz; float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz), r = sx * .8, hl = max(length(uSun.xz), .02);
          vec2 L = -uSun.xz / hl; float ext = min(sy * .75 * hl / max(uSun.y, .1), sx * 2.2) * uK; vQ = position.xz;
          vec2 p = L * (position.x * (r * 1.25 + ext * .5) + ext * .45) + vec2(-L.y, L.x) * position.z * r * 1.25;
          vec3 w = vec3(c.x + p.x, c.y + sy * ${BURY.toFixed(2)} + .004, c.z + p.y); float d = distance(w, cameraPosition); vK = mix(.75, 1., uK) * smoothstep(.007, .02, sx) * (1. - smoothstep(8., 22., d)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `uniform vec3 uTint; varying vec2 vQ; varying float vK; void main() { gl_FragColor = vec4(mix(vec3(1.), uTint, vK * (1. - smoothstep(.3, 1., length(vQ)))), 1.);
        #ifdef TONE_MAPPING
        gl_FragColor.rgb = sqrt(gl_FragColor.rgb);   // on the finished picture (Quest, VR), as the tracks
        #endif
      }` }), M);
    shade.instanceMatrix = mesh.instanceMatrix; shade.renderOrder = 1; mesh.renderOrder = 2;   // in the opaque pass: over the road, under the stones
    this.all = [mesh, shade];
    if (this.turf) {
      const grass = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
      grass.onBeforeCompile = s => {
        Object.assign(s.uniforms, { uTime: U.uTime, uWind: U.uWind });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH, vDead; uniform float uTime; uniform vec2 uWind;')
          .replace('#include <begin_vertex>', `vec3 transformed = position; vH = uv.y; vDead = uv.x < 0. ? 1. : 0.; { vec2 c = instanceMatrix[3].xz; float ph = c.x * 1.7 + c.y * 2.3;
            transformed.xz += (uWind * .05 + vec2(sin(uTime * 2.1 + ph), cos(uTime * 1.7 + ph)) * .035 * length(uWind)) * vH * vH;
            transformed *= 1. - smoothstep(30., 43., distance(instanceMatrix[3].xyz, cameraPosition)); }`);   // shrinks away before the end of the ring
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH, vDead;')
          .replace('#include <map_fragment>', `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${[0.3, 0.245, 0.15]}) , vDead * .8);
            diffuseColor.rgb *= mix(vec3(.34, .33, .28), mix(vec3(1.), vec3(1.45, 1.25, 1.), smoothstep(.6, 1., vH)), smoothstep(0., .75, vH)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${dirt.fine}) * .8, .4 * (1. - smoothstep(.1, .8, vH)));`)   // road dust and shade at the root, bleached tips, dead stalks between
          .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; float faceDirection = 1.;');   // both sides of a blade take the light of the ground it stands on
      };
      grass.customProgramCacheKey = () => 'road-turf2' + world.biome;
      this.all.push(this.tufts = new THREE.InstancedMesh(tuft(), grass, WIN * TURF));
    }
    for (const o of this.all) {
      if (o !== shade) { o.setColorAt(0, new THREE.Color()); o.instanceColor.setUsage(THREE.DynamicDrawUsage); o.receiveShadow = true; }
      o.instanceMatrix.array.fill(0); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; scene.add(o);
    }
    this.m = new THREE.Matrix4(); this.qt = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
  }
  // the drawn road's height at (u across, t of the way to the next sample): the ribbon (gen/chunk.js) + the shader's relief
  y(n, u, t, hw) { const r = this.road, q = this.q; q.i = n; q.t = t; return deckY(r, q, u) + 0.015 - 0.06 * Math.max(0, Math.abs(u) - hw) / 0.9 + relief(this.P, r, n, t, u) * profScale(this.surface, r.surf[n]); }
  put(M, k, n, u, t, y, sx, sy, sz, a, b, c, col, l) {
    const r = this.road, h = r.heading[n]; this.v.set(r.x[n] - Math.sin(h) * u + Math.cos(h) * t * DS, y, r.z[n] + Math.cos(h) * u + Math.sin(h) * t * DS);
    this.e.set(a, b, c); this.qt.setFromEuler(this.e); this.s.set(sx, sy, sz); M.setMatrixAt(k, this.m.compose(this.v, this.qt, this.s)); M.setColorAt(k, this.c.setRGB(col[0] * l[0], col[1] * l[1], col[2] * l[2]));
  }
  fill(n) {
    const r = this.road, B = BITS[r.surf[n]] || BITS[0], hw = r.width[n] * 0.5, M = this.mesh, D = this.dirt, LUM = [0, 0, 0], R = sampleRnd(n + this.salt); let k = (n % WIN) * this.per; const end = k + this.per;
    for (let j = 0; j < B.n; j++) {
      const a = R(), b = R(), c = R(), e = R(), g = R(), t = R(), w = R() - 0.5;
      // where: edge berms / foot of the bank, centre windrow, anywhere off the lanes
      let u = a < 0.5 ? Math.sign(b - 0.5) * (hw - 0.75 + c * 1.05) : a < 0.7 ? (b - 0.5) * 1.1 + lineOff(n * DS) : (b * 2 - 1) * (hw + 0.2);
      if (r.surf[n] === 1) u = Math.sign(b - 0.5) * (hw - 0.2 + c * 0.45);   // tarmac: chippings at the edge only
      const r1 = lanes(u, n * DS + e * DS, hw); if (r1 > 0.5 && a >= 0.5 && c > 0.25) continue;   // the lanes are swept by the tyres, a few small ones lie there
      const rad = (B.s[0] + (B.s[1] - B.s[0]) * g * g * (r1 > 0.5 ? 0.4 : 1)) * (B.c === 1 && Math.abs(u) > hw - 0.25 ? 1 + 1.3 * e * e : 1),   // clods on the ploughed bank
        sy = rad * B.f * (0.8 + 0.4 * c), y = this.y(n, u, e, hw) - sy * BURY;
      // rock: greys from dark to pale, some tan, some bluish; snow; wet earth
      const L = B.c === 1 ? 0.92 + 0.08 * t : B.c === 2 ? 0.3 + 0.2 * t : 0.27 + 0.2 * t * (0.4 + 0.6 * c);
      if (B.c) LUM[0] = LUM[1] = LUM[2] = L;
      else for (let i = 0; i < 3; i++) LUM[i] = 0.55 * L * (1 + (i - 1) * -0.09 * w) + 0.45 * D.fine[i] / D.stone[i] * (0.75 + 0.7 * t);   // rock dulled by the road's own dust: a lone near-black or blue pebble catches the eye
      this.put(M, k++, n, u, e, y, rad * (0.9 + 0.5 * e), sy, rad * (0.8 + 0.4 * a), (a - 0.5) * 0.7, b * 6.283, (c - 0.5) * 0.7, B.c === 1 ? SNOW : B.c === 2 ? D.fine : D.stone, LUM);
    }
    for (; k < end; k++) M.setMatrixAt(k, NONE);
    if (!this.turf) return;
    // turf: in clumps along both edges, thinner on the inside of corners the cars cut
    const G = this.tufts, cut = LINE.cut ? LINE.cut[Math.min(LINE.cut.length - 1, n)] : 0; k = (n % WIN) * TURF; const e1 = k + TURF;
    for (let j = 0; j < TURF; j++) {
      const a = R(), b = R(), c = R(), t = R(), sd = j & 1 ? 1 : -1;
      const cl = vn(n * 0.45 + t * 0.9, sd * 7.3); if (cl < 0.3 + (cut * sd > 0 ? 0.35 * Math.abs(cut) : 0)) continue;
      const u = sd * (hw - 0.16 + b * 0.9 - 0.3 * Math.max(0, cl - 0.6)), H = 0.07 + 0.2 * a * a * (0.4 + cl), dry = c * c;
      LUM[0] = 1.05 + 2 * dry; LUM[1] = 1.25 + 1.1 * dry; LUM[2] = 1 + 1.2 * dry;   // green to straw
      this.put(G, k++, n, u, t, this.y(n, u, t, hw) - 0.006, H * 1.1, H, H * 1.1, 0, a * 6.283, 0, D.turf, LUM);
    }
    for (; k < e1; k++) G.setMatrixAt(k, NONE);
  }
  // The ground a standing or slow tyre has pushed out: small lumps leaning against both sides of its foot and piled behind it,
  // half buried. They sink away as the car gathers speed (the tyre throws them instead).
  lip(veh, fx) {
    const k = 1 - Math.min(1, Math.abs(veh.speed) / 2), M = this.mesh, L = this.lipAt;
    if (k === this.lipOn && (k === 0 || L.distanceToSquared(veh.p) < 1e-4)) return;
    this.lipOn = k; L.copy(veh.p); let i = this.ring; const e = this._e || (this._e = new Float32Array(6));
    for (const wh of veh.wheels) {
      const n = Math.min(this.road.N - 1, Math.max(0, Math.round(veh.s / DS))), B = BITS[this.road.surf[n]] || BITS[0], h = (TRACK[wh.surf] || TRACK.gravel)[0] / 0.045, on = k > 0 && wh.contact && h > 0.2, R = sampleRnd(wh.i + 1);
      for (let j = 0; j < LIP; j++, i++) {
        const a = R(), b = R(), c = R(), t = R(); if (!on) { M.setMatrixAt(i, NONE); continue; }
        // eight long ones overlap into a ridge along both sidewalls and three into the bank it pushes ahead (they hide its lower edge, so it reads as sunk in); the rest are crumbs
        const ridge = j < 8, bow = j >= 8 && j < 11, sd = j & 1 ? 1 : -1;
        const al = ridge ? ((j >> 1) - 1.2) * 0.09 + (a - 0.5) * 0.04 : bow ? 0.15 + 0.03 * a : (a - 0.62) * 0.5, ac = ridge ? sd * (0.116 + 0.014 * b) : bow ? (j - 9) * 0.075 + (b - 0.5) * 0.03 : sd * (0.13 + 0.1 * b * b);
        const snow = B.c === 1, rad = (ridge || bow ? (snow ? 0.018 + 0.006 * c : 0.03 + 0.012 * c) : (snow ? 0.004 + 0.006 * c * c : 0.008 + 0.018 * c * c)) * (0.4 + 0.6 * h) * k;   // packed snow gives little: a low crumbly rim, long pieces that run into each other, sunk in to their widest part
        const x = wh.cp.x + wh.ef.x * al + wh.el.x * ac, z = wh.cp.z + wh.ef.z * al + wh.el.z * ac; fx.edge(e, x, z, 1, 0, wh, veh.s, 0.001);
        this.v.set(x, e[1] - 0.012 - rad * (snow ? -0.1 : 0.1), z); this.e.set((a - 0.5) * (ridge ? 0.3 : 1), ridge ? Math.atan2(wh.ef.x, wh.ef.z) + (b - 0.5) * 0.5 : b * 6.283, (c - 0.5) * 0.6); this.qt.setFromEuler(this.e); this.s.set(rad * (ridge ? 0.85 : 1 + a), rad * (ridge ? 1.1 : 0.85), rad * (ridge ? (snow ? 3.4 : 1.7) + 0.7 * t : 1 + b * 0.6));
        // darker than loose ground in the open: damp from below, and the tyre and the sill hide half the sky (most of it on the inner side)
        const D = B.c === 1 ? SNOW : this.dirt.fine, l = (B.c === 1 ? 0.42 : B.c === 2 ? 0.3 : 0.5) * (0.85 + 0.3 * t) * (ac * (wh.left ? 1 : -1) < 0 ? 0.55 : 1); M.setMatrixAt(i, this.m.compose(this.v, this.qt, this.s)); M.setColorAt(i, this.c.setRGB(D[0] * l, D[1] * l, D[2] * l));
      }
    }
    for (const [A, w] of [[M.instanceMatrix, 16], [M.instanceColor, 3]]) { A.addUpdateRange(this.ring * w, LIP * 4 * w); A.needsUpdate = true; }
  }
  update(veh) {
    const r = this.road; if (!r) return;
    const n0 = Math.max(0, Math.floor((veh.s - BACK) / DS)), n1 = Math.min(r.N - 2, n0 + WIN - 1);
    for (let n = n0; n <= n1; n++) {
      const i = n % WIN; if (this.have[i] === n) continue; this.have[i] = n; this.fill(n);
      for (const o of this.all) { if (o === this.shade) continue; const per = o === this.mesh ? this.per : TURF; for (const [A, w] of [[o.instanceMatrix, 16], [o.instanceColor, 3]]) { A.addUpdateRange(i * per * w, per * w); A.needsUpdate = true; } }
    }
  }
}
