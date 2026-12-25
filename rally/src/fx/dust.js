// Dust and powder clouds: the plume a rally car leaves on a dry stage, snow powder, impact clouds.
// Soft billboards (one instanced draw, sorted back to front) that grow, thin out and drift with the wind
// for several seconds, so the plume hangs over the road behind the car. Lit like the rest of the scene:
// the material is a MeshStandardMaterial whose vertex stage builds camera-facing quads in world space, so
// the cascaded sun shadow (src/render/look.js patch) and the sky IBL apply. Dust crossing the shade of the
// trees goes dark and the sunlit gaps light it up (light shafts in the dust for free); looking toward the
// sun it glows (Henyey-Greenstein forward scattering). Fog / aerial perspective as everything else.
// CPU side: fixed pools, no garbage per frame.
import * as THREE from 'three';
import { U } from '../render/materials.js';

// puff atlas (2 x 2 cells): RG = a lumpy sphere normal (view space, xy), A = density. A DataTexture,
// not a canvas: a canvas premultiplies alpha and loses the normal in the thin edges.
function puffAtlas() {
  const S = 128, W = S * 2, data = new Uint8Array(W * W * 4);
  const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
  const fbm = (x, y) => vn(x, y) * 0.5 + vn(x * 2.1 + 3.7, y * 2.1 + 1.3) * 0.28 + vn(x * 4.3 + 9.1, y * 4.3 + 5.2) * 0.14 + vn(x * 8.7, y * 8.7) * 0.08;
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell & 1) * S, oy = (cell >> 1) * S, sd = cell * 17.3;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = (i + 0.5) / S * 2 - 1, y = (j + 0.5) / S * 2 - 1, r = Math.hypot(x, y);
      const n = fbm(x * 2.2 + sd, y * 2.2 - sd), base = Math.max(0, 1 - r * r);
      let dens = Math.max(0, base * (0.45 + 1.1 * n) - 0.18 - 0.25 * r); dens = Math.min(1, dens * 1.6);
      // normal: sphere bulged by the noise (lumps catch the sun on one side)
      const e = 0.04, gx = (fbm((x + e) * 2.2 + sd, y * 2.2 - sd) - n) / e, gy = (fbm(x * 2.2 + sd, (y + e) * 2.2 - sd) - n) / e;
      let nx = x * 0.9 - gx * 0.25, ny = y * 0.9 - gy * 0.25; const l = Math.hypot(nx, ny); if (l > 0.98) { nx *= 0.98 / l; ny *= 0.98 / l; }
      const k = ((oy + j) * W + ox + i) * 4;
      data[k] = (nx * 0.5 + 0.5) * 255; data[k + 1] = (ny * 0.5 + 0.5) * 255; data[k + 2] = n * 255; data[k + 3] = dens * 255;
    }
  }
  const t = new THREE.DataTexture(data, W, W, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export class Dust {
  // n: pool size; quest: shorter life, fewer puffs
  constructor(scene, n, quest) {
    this.N = n; this.quest = quest;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.age = new Float32Array(n); this.life = new Float32Array(n); this.cov = new Float32Array(n);
    this.s0 = new Float32Array(n); this.grow = new Float32Array(n); this.a0 = new Float32Array(n); this.c = new Float32Array(n * 3); this.rot = new Float32Array(n); this.var = new Float32Array(n);
    this.gy = new Float32Array(n); this.gs = new Float32Array(n * 2);   // the ground under each puff: height, slope along x and z
    this.cur = 0; this.alive = 0; this.order = new Uint16Array(n); this.depth = new Float32Array(n);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPS = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);   // xyz, size
    this.iCA = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);   // rgb, alpha
    this.iRV = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);   // rotation, atlas cell, ground height
    g.setAttribute('iPS', this.iPS); g.setAttribute('iCA', this.iCA); g.setAttribute('iRV', this.iRV);
    g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1 });
    const atlas = puffAtlas();
    m.onBeforeCompile = sh => {
      sh.uniforms.tPuff = { value: atlas };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 iPS, iCA; attribute vec3 iRV; varying vec4 vCA; varying vec2 vPuv; varying float vNear, vUp; varying vec2 vRot;`)
        // world-space camera-facing corner (modelMatrix is identity): the standard chunks (shadow coords, fog) then just work
        .replace('#include <begin_vertex>', `
          vec3 cR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), cU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float cr = cos(iRV.x), sr = sin(iRV.x); vec2 q = vec2(cr * position.x - sr * position.y, sr * position.x + cr * position.y);
          vec3 transformed = iPS.xyz + (cR * q.x + cU * q.y) * iPS.w;
          vRot = vec2(cr, sr); vCA = iCA; vPuv = (uv + vec2(mod(iRV.y, 2.), floor(iRV.y * .5))) * .5;
          vUp = (transformed.y - iRV.z) / (iPS.w * .3);   // 0 where the quad runs into the ground
          { float dc = length(iPS.xyz - cameraPosition); vNear = smoothstep(iPS.w * .35, iPS.w * 1.1 + 1.2, dc); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(cameraPosition - iPS.xyz);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        #define SUN_SEES true   // (src/render/look.js) dust is lit from every side
        uniform sampler2D tPuff; varying vec4 vCA; varying vec2 vPuv; varying float vNear, vUp; varying vec2 vRot; vec3 puffN;`)
        .replace('#include <map_fragment>', `vec4 pf = texture2D(tPuff, vPuv);
          diffuseColor = vec4(vCA.rgb, pf.a * vCA.a * vNear * smoothstep(0., 1., vUp));   // thins out toward the ground: the road would cut the quad off in a straight line
          if (diffuseColor.a < .004) discard;
          { vec2 t2 = pf.rg * 2. - 1.; puffN = vec3(vRot.x * t2.x - vRot.y * t2.y, vRot.y * t2.x + vRot.x * t2.y, 0.); } puffN.z = sqrt(max(.04, 1. - dot(puffN.xy, puffN.xy)));`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = puffN; nonPerturbedNormal = puffN;')
        // sun: wrapped diffuse on the lumpy normal + forward scattering; directLight.color carries the cascade shadow
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          #if NUM_DIR_LIGHTS > 0
          { float c = dot(-geometryViewDir, directLight.direction), g = .55;
            float hg = (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5);   // x 4 pi: 1 = isotropic
            float wrap = clamp(dot(normal, directLight.direction) * .5 + .5, 0., 1.);
            // the glow comes through the thin rims only: inside, the plume stands in its own light (without this a plume against a
            // low sun burned out to one flat blob, brighter than the sky round the sun)
            float glow = min(hg * .3, 1.1) * exp(-3. * pf.a);
            reflectedLight.directDiffuse = diffuseColor.rgb * directLight.color * (wrap * .55 + glow) * RECIPROCAL_PI; }
          #endif
          #ifdef HL_ON
          reflectedLight.directDiffuse += diffuseColor.rgb * hlE * .6 * RECIPROCAL_PI;   // the car lamps (src/render/lamps.js): dust in the beams, red behind
          #endif
          reflectedLight.indirectDiffuse *= 1.25; reflectedLight.directSpecular = vec3(0.); reflectedLight.indirectSpecular = vec3(0.);`);
    };
    m.customProgramCacheKey = () => 'dust3';
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.castShadow = false; this.mesh.renderOrder = 3;
    scene.add(this.mesh);
    this.geo = g; this.cam = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.seed = 7;
  }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  // one puff: position, velocity, start size (m), life (s), colour (albedo), peak opacity, growth (size gain factor),
  // the ground under it: height and normal (it follows the slope of the road as it drifts)
  puff(x, y, z, vx, vy, vz, size, life, r, g, b, a, grow = 3, gy = y - 0.3, n = null) {
    const i = this.cur; this.cur = (this.cur + 1) % this.N;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = size; this.grow[i] = grow; this.a0[i] = a;
    this.gy[i] = gy; this.gs[i * 2] = n ? -n.x / n.y : 0; this.gs[i * 2 + 1] = n ? -n.z / n.y : 0;
    this.c[i * 3] = r; this.c[i * 3 + 1] = g; this.c[i * 3 + 2] = b; this.rot[i] = this.rnd() * 6.283; this.var[i] = Math.floor(this.rnd() * 4);
  }
  // car: where the player's car is, when the camera follows it from outside (else null). The dust it throws stands between
  // the two: whatever lies in the way of the look at the car is drawn as a thin veil, or the plume hides the car and the road
  // ahead within half a second of driving. Beside the car and behind the camera's line it hangs as thick as ever.
  update(dt, camera, car = null) {
    const N = this.N, P = this.p, V = this.v, wx = U.uWind.value.x * 1.4, wz = U.uWind.value.y * 1.4;
    camera.getWorldPosition(this.cam); camera.getWorldDirection(this.fwd);
    const cx = this.cam.x, cy = this.cam.y, cz = this.cam.z, fx = this.fwd.x, fy = this.fwd.y, fz = this.fwd.z;
    const lx = car ? car.x - cx : 0, ly = car ? car.y + 0.4 - cy : 0, lz = car ? car.z - cz : 0, ll = lx * lx + ly * ly + lz * lz;   // the look at the car
    let n = 0; const ord = this.order, dep = this.depth;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue;
      const a = (this.age[i] += dt); if (a >= this.life[i]) { this.life[i] = 0; continue; }
      // air drag pulls the puff to the wind; the heavy part settles at first, then the fines hang / rise a little
      const k = Math.min(1, dt * (a < 0.8 ? 1.1 : 0.6));   // the car's wake carries a fresh puff along at first (initial speed ~0.6 x the car's)
      V[i * 3] += (wx - V[i * 3]) * k; V[i * 3 + 2] += (wz - V[i * 3 + 2]) * k; V[i * 3 + 1] += (0.12 - V[i * 3 + 1]) * k;
      const up = (V[i * 3] * this.gs[i * 2] + V[i * 3 + 2] * this.gs[i * 2 + 1]) * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt + up; P[i * 3 + 2] += V[i * 3 + 2] * dt; this.gy[i] += up;
      const d = (P[i * 3] - cx) * fx + (P[i * 3 + 1] - cy) * fy + (P[i * 3 + 2] - cz) * fz;
      if (d < -2) continue;   // behind the camera: not drawn (still simulated)
      ord[n] = i; dep[i] = d; n++;
    }
    // back to front (insertion sort: the order barely changes between frames, a few hundred items)
    for (let j = 1; j < n; j++) { const v = ord[j], dv = dep[v]; let k = j - 1; while (k >= 0 && dep[ord[k]] < dv) { ord[k + 1] = ord[k]; k--; } ord[k + 1] = v; }
    const ps = this.iPS.array, ca = this.iCA.array, rv = this.iRV.array;
    const cov = this.cov; let thick = 0;   // per puff: how much it stands before the car; all of them together
    for (let j = 0; j < n; j++) {
      const i = ord[j], t = this.age[i] / this.life[i], gr = this.grow[i];
      const s = this.s0[i] * (1 + gr * (1 - Math.exp(-this.age[i] / 0.8))) + 0.22 * this.age[i];
      // opacity: quick fade in, thins as it spreads (the same dust over a bigger area), fades out at the end
      const al = this.a0[i] * Math.min(1, this.age[i] / 0.25) * (1 - smooth(0.45, 1, t)) * Math.pow(this.s0[i] / s, 0.6);
      if (car) {
        const qx = P[i * 3] - cx, qy = P[i * 3 + 1] - cy, qz = P[i * 3 + 2] - cz, w = Math.max(0, Math.min(1, (qx * lx + qy * ly + qz * lz) / ll));
        const off = Math.hypot(qx - lx * w, qy - ly * w, qz - lz * w) / (s * 0.7 + 1);   // 1: it just touches the car's outline
        const cv = cov[j] = 1 - Math.max(smooth(0.55, 1.15, off), smooth(0.95, 1, w)); thick += al * cv;
      }
      ps[j * 4] = P[i * 3]; ps[j * 4 + 1] = P[i * 3 + 1]; ps[j * 4 + 2] = P[i * 3 + 2]; ps[j * 4 + 3] = s;
      ca[j * 4] = this.c[i * 3]; ca[j * 4 + 1] = this.c[i * 3 + 1]; ca[j * 4 + 2] = this.c[i * 3 + 2]; ca[j * 4 + 3] = al;
      rv[j * 3] = this.rot[i] + this.age[i] * 0.08; rv[j * 3 + 1] = this.var[i]; rv[j * 3 + 2] = this.gy[i];
    }
    if (thick > VEIL) for (let j = 0, k = 1 - VEIL / thick; j < n; j++) ca[j * 4 + 3] *= 1 - cov[j] * k;
    this.alive = n; this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) for (const [A, w] of [[this.iPS, 4], [this.iCA, 4], [this.iRV, 3]]) { A.clearUpdateRanges(); A.addUpdateRange(0, n * w); A.needsUpdate = true; }
  }
}
const VEIL = 0.6;   // the most dust before the car, as the sum of its puffs' opacities: the same veil at any speed and quality
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
