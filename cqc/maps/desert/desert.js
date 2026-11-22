/* DESERT ARENA: the outdoor map, its own module (loaded only when the map is chosen). Draws from the worker's bake:
 *  - terrain: one instanced draw (CDLOD: a 32 x 32 patch drawn per quadtree node, heights fetched in the vertex shader,
 *    vertices morphed toward the coarser grid with distance, so there are no cracks and no pops), colour / normal /
 *    baked sun shadow + sky occlusion from 1 m textures, 4 tiling detail layers (sand ripples, gravel, sandstone, clay)
 *    up close, aerial perspective (haze, warm toward the sun);
 *  - far ring: hills and mountains to ~12 km, one draw, hazed;
 *  - sky: one draw (gradient, sun, glow);
 *  - scatter: boulders (4 shapes), creosote bushes (2), grass tufts, each an InstancedMesh filled with what is near and
 *    in view (refilled 4 times a second), plus their sun shadows as soft decals conforming to the ground (one draw).
 * Lighting is baked (sun shadows of the land, sky occlusion); the sun and sky colours are uniforms shared by every part.
 * Frame: x east, z south, metres; the map's own group (place it anywhere). */
import { bake as bakeLocal, DESERT_VER } from './desert-bake.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const DESERT_DEFAULTS = {
  seed: 1337, sunEl: 24, sunAz: 235,                 // late afternoon: long shadows across the arena
  pads: [{ x: -250, z: 0, r: 22, hx: 16, hz: 12, blend: 35 }, { x: 250, z: 0, r: 22, hx: 16, hz: 12, blend: 35 }]
};

// ------------------------------------------------------------------ bake (worker, cached in IndexedDB)
function idb() {
  return new Promise((res) => {
    try { const r = indexedDB.open('cqc-desert', 1); r.onupgradeneeded = () => r.result.createObjectStore('bake'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }
    catch (e) { res(null); }
  });
}
async function cacheGet(key) {
  const db = await idb(); if (!db) return null;
  return new Promise((res) => { try { const q = db.transaction('bake').objectStore('bake').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } });
}
async function cachePut(key, val) {
  const db = await idb(); if (!db) return;
  try { const tx = db.transaction('bake', 'readwrite'); tx.objectStore('bake').clear(); tx.objectStore('bake').put(val, key); } catch (e) { /* no cache: baked again next time */ }
}
export async function desertBake(opts, onStep) {
  const el = opts.sunEl * Math.PI / 180, az = opts.sunAz * Math.PI / 180;
  const P = { seed: opts.seed, tex: opts.tex, sun: [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)], pads: JSON.parse(JSON.stringify(opts.pads || [])), drops: opts.drops };
  const key = `v${DESERT_VER}:${P.seed}:${P.tex}:${opts.sunEl}:${opts.sunAz}:${JSON.stringify(P.pads)}`;
  if (!opts.noCache) { const c = await cacheGet(key); if (c && c.ver === DESERT_VER) { onStep && onStep('cached'); return c; } }
  onStep && onStep('baking');
  let R = null;
  try {
    R = await new Promise((res, rej) => {
      const w = new Worker(new URL('./desert-bake.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { w.terminate(); if (e.data && e.data.error) rej(new Error(e.data.error)); else res(e.data); };
      w.onerror = (e) => { w.terminate(); rej(e); };
      w.postMessage(P);
    });
  } catch (e) { console.warn('[desert] worker bake failed, baking here', e); R = bakeLocal(P); }
  if (!opts.noCache) cachePut(key, R);
  return R;
}

// ------------------------------------------------------------------ shared GLSL
const HEIGHT_GLSL = `
uniform highp sampler2D uH;
uniform vec4 uHm;                     // N, cell, half size, 0
float hAt(vec2 xz) {
  vec2 g = clamp((xz + uHm.z) / uHm.y, vec2(0.0), vec2(uHm.x - 1.001));
  ivec2 i = ivec2(floor(g)); vec2 f = g - vec2(i);
  float a = texelFetch(uH, i, 0).r, b = texelFetch(uH, i + ivec2(1, 0), 0).r, c = texelFetch(uH, i + ivec2(0, 1), 0).r, d = texelFetch(uH, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;
// light + haze, shared by terrain, scatter, ring (all in the map's local frame: uCam is the camera in it)
const LIGHT_GLSL = `
uniform vec3 uSun, uSunCol, uSkyCol, uGndCol, uFogCol, uGlowCol, uCam;
uniform vec4 uFog;                    // density, height falloff, max, glow power
uniform float uZoom;                  // the view's magnification (1 = no zoom; a scope: its power): LOD and detail reach scale with it
vec3 dsLight(vec3 alb, vec3 n, float shadow, float ao, float wrap) {
  float nl = clamp((dot(n, uSun) + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 sky = mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5);
  return alb * (uSunCol * nl * shadow + sky * ao);
}
vec3 dsHaze(vec3 col, vec3 wp) {
  vec3 v = wp - uCam; float d = length(v); vec3 dir = v / max(d, 1e-3);
  float hk = exp(-max(0.0, (wp.y + uCam.y) * 0.5) * uFog.y);
  float f = min(uFog.z, 1.0 - exp(-d * uFog.x * hk));
  vec3 fc = mix(uFogCol, uGlowCol, pow(max(dot(dir, uSun), 0.0), uFog.w));
  return mix(col, fc, f);
}`;

// ------------------------------------------------------------------ the map
export async function createDesert(THREE, renderer, o = {}) {
  const opts = Object.assign({}, DESERT_DEFAULTS, o);
  const lowMem = !!opts.lowMem, xr = !!opts.headset;
  opts.tex = opts.tex || (lowMem || xr ? 1024 : 2048);
  const B = await desertBake(opts, opts.onStep);
  const N = B.N, CELL = B.C, HALF = B.SIZE / 2, TX = B.TX;
  const sun = new THREE.Vector3().fromArray(B.sun).normalize();
  const group = new THREE.Group(); group.name = 'desert';

  // ---------------- textures
  const tH = new THREE.DataTexture(B.H, N, N, THREE.RedFormat, THREE.FloatType);
  tH.minFilter = tH.magFilter = THREE.NearestFilter; tH.generateMipmaps = false; tH.needsUpdate = true;
  const aniso = Math.min(opts.aniso || 8, renderer.capabilities.getMaxAnisotropy());
  const tex8 = (data, size, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
  };
  const tAlb = tex8(B.ALB, TX, true), tSpl = tex8(B.SPL, TX, false), tNL = tex8(B.NLT, TX, false);
  const tDet = new THREE.DataArrayTexture(B.DET, 512, 512, 4);
  tDet.format = THREE.RGBAFormat; tDet.type = THREE.UnsignedByteType; tDet.wrapS = tDet.wrapT = THREE.RepeatWrapping;
  tDet.minFilter = THREE.LinearMipmapLinearFilter; tDet.magFilter = THREE.LinearFilter; tDet.generateMipmaps = true; tDet.anisotropy = aniso; tDet.needsUpdate = true;

  // ---------------- shared uniforms (the sun, the sky, the haze)
  const U = {
    uH: { value: tH }, uHm: { value: new THREE.Vector4(N, CELL, HALF, 0) },
    uSun: { value: sun }, uSunCol: { value: new THREE.Color(1.0, 0.9, 0.76).multiplyScalar(opts.sunI || 3.1) },
    uSkyCol: { value: new THREE.Color(0.36, 0.48, 0.68).multiplyScalar(opts.skyI || 1.05) }, uGndCol: { value: new THREE.Color(0.5, 0.39, 0.29).multiplyScalar(0.75) },
    uFogCol: { value: new THREE.Color(0.66, 0.68, 0.70) }, uGlowCol: { value: new THREE.Color(1.0, 0.82, 0.62) },
    uFog: { value: new THREE.Vector4(1 / 5200, 1 / 900, 0.92, 7) }, uCam: { value: new THREE.Vector3() }, uZoom: { value: 1 }
  };
  const share = (extra) => Object.assign({}, U, extra);   // the same uniform objects everywhere (one update)

  // ---------------- terrain: CDLOD
  const G = 32, LEVELS = 6, LEAF = 64;                     // patch 32 x 32 quads; leaf node 64 m (2 m spacing); root 2048 m
  const R0 = opts.lod0 || (xr ? 80 : 110);                 // level 0 range; doubles per level
  const range = []; for (let l = 0; l < LEVELS; l++) range.push(R0 * Math.pow(2, l));
  const pg = new THREE.InstancedBufferGeometry();
  { const pos = new Float32Array((G + 1) * (G + 1) * 3), idx = [];
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const k = (j * (G + 1) + i) * 3; pos[k] = i / G; pos[k + 1] = 0; pos[k + 2] = j / G; }
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setIndex(idx); }
  const MAXN = 600, nodeAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4); nodeAttr.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('aNode', nodeAttr); pg.instanceCount = 0;
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); pg.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
  const morph = new Float32Array(LEVELS * 2); for (let l = 0; l < LEVELS; l++) { morph[l * 2] = range[l] * 0.72; morph[l * 2 + 1] = range[l] * 0.98; }
  const terrMat = new THREE.ShaderMaterial({
    uniforms: share({ uAlb: { value: tAlb }, uSpl: { value: tSpl }, uNL: { value: tNL }, uDet: { value: tDet }, uMorph: { value: morph }, uDetK: { value: xr ? 0.6 : 1 },
      uWind: { value: new THREE.Vector2(0.93, -0.36) } }),
    vertexShader: `
      precision highp float;
      ${HEIGHT_GLSL}
      attribute vec4 aNode;           // x0, z0, size, level
      uniform float uMorph[${LEVELS * 2}];
      uniform vec3 uCam; uniform float uZoom;
      varying vec3 vW; varying float vD;
      void main() {
        vec2 p = aNode.xy + position.xz * aNode.z;
        int l = int(aNode.w + 0.5);
        float h = hAt(p);
        float d = distance(vec3(p.x, h, p.y), uCam);
        float k = clamp((d - uMorph[l * 2] * uZoom) / ((uMorph[l * 2 + 1] - uMorph[l * 2]) * uZoom), 0.0, 1.0);
        vec2 f = fract(position.xz * ${G}.0 * 0.5) * 2.0;     // odd vertices: 1
        p -= f * (aNode.z / ${G}.0) * k;
        h = hAt(p);
        vW = vec3(p.x, h, p.y); vD = distance(vW, uCam);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `
      precision highp float;
      precision highp sampler2DArray;
      uniform sampler2D uAlb, uSpl, uNL; uniform sampler2DArray uDet; uniform float uDetK; uniform vec2 uWind;
      ${LIGHT_GLSL}
      varying vec3 vW; varying float vD;
      float h21(vec2 p) { uvec2 q = uvec2(ivec2(p) + 32768); uint h = q.x * 1597334677u ^ q.y * 3812015801u; h = (h ^ (h >> 16)) * 2246822519u; h ^= h >> 13; return float(h) * (1.0 / 4294967296.0); }   // integer hash (no sin per call)
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      vec3 detN(vec4 t) { vec2 xy = t.xy * 2.0 - 1.0; return vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy)))); }
      void main() {
        vec2 uv = (vW.xz + ${HALF}.0) / ${B.SIZE}.0;
        vec4 alb = texture(uAlb, uv), spl = texture(uSpl, uv), nl = texture(uNL, uv);
        vec2 nxz = nl.rg * 2.0 - 1.0;
        vec3 n = normalize(vec3(nxz.x, sqrt(max(0.0, 1.0 - dot(nxz, nxz))), nxz.y));
        vec3 col = alb.rgb;
        float dk = uDetK * (1.0 - smoothstep(45.0 * uZoom, 160.0 * uZoom, vD));
        if (dk > 0.01) {
          // tangent frame on the macro normal (x along +x, z along +z)
          vec3 t = normalize(vec3(n.y, -n.x, 0.0)), b = normalize(cross(t, n));
          float rock = alb.a;
          vec2 wr = vec2(uWind.x * vW.x + uWind.y * vW.z, -uWind.y * vW.x + uWind.x * vW.z);
          vec3 dn = vec3(0.0); float da = 0.0, wsum = 0.0;
          if (spl.r > 0.02) {             // sand: ripples across the wind (stronger on dunes), two scales
            float rw = spl.r * mix(0.55, 1.0, spl.a);
            vec4 s1 = texture(uDet, vec3(wr / 1.6, 0.0)), s2 = texture(uDet, vec3(wr / 4.7 + 0.37, 0.0));
            dn += (detN(s1) * 0.6 + detN(s2) * 0.4) * rw; da += (s1.b * 0.6 + s2.b * 0.4) * rw; wsum += rw;
          }
          if (spl.g > 0.02) { vec4 g1 = texture(uDet, vec3(vW.xz / 1.2, 1.0)), g2 = texture(uDet, vec3(vW.zx / 2.9 + 0.5, 1.0)); dn += (detN(g1) * 0.65 + detN(g2) * 0.35) * spl.g; da += (g1.b * 0.65 + g2.b * 0.35) * spl.g; wsum += spl.g; }
          if (rock > 0.02) {              // sandstone: projected on the two planes the face is closest to
            vec3 an = abs(n); vec2 pu = an.x > an.z ? vW.zy : vW.xy;
            vec4 r1 = texture(uDet, vec3(vW.xz / 3.0, 2.0)), r2 = texture(uDet, vec3(pu / 3.0, 2.0));
            float side = smoothstep(0.55, 0.85, 1.0 - n.y);
            vec4 r = mix(r1, r2, side);
            dn += detN(r) * rock * 1.2; da += r.b * rock; wsum += rock;
          }
          if (spl.b > 0.02) { vec4 c1 = texture(uDet, vec3(vW.xz / 4.0, 3.0)); dn += detN(c1) * spl.b; da += c1.b * spl.b; wsum += spl.b; }
          if (wsum > 0.0) {
            dn /= wsum; da /= wsum;
            vec3 nd = normalize(t * dn.x + b * dn.y + n * dn.z);
            n = normalize(mix(n, nd, dk));
            col *= mix(1.0, da * 2.0, dk * 0.7);
          }
        }
        // cliffs: the top-down colour stretches on steep faces, so they take sandstone from the side at every distance:
        // horizontal strata (by height, wavy), ledges catching light, varnish streaks running down, side-projected grain
        float steep = smoothstep(0.5, 0.82, 1.0 - n.y) * alb.a;
        if (steep > 0.01) {
          vec3 an = abs(n); vec2 pu = an.x > an.z ? vW.zy : vW.xy;
          float big = texture(uDet, vec3(pu / 23.0, 2.0)).a, mid = texture(uDet, vec3(pu / 6.5 + 0.21, 2.0)).a;
          float y = vW.y + (big - 0.5) * 3.0;
          float band = 0.5 + 0.5 * sin(y * 1.7), band2 = 0.5 + 0.5 * sin(y * 4.9 + mid * 2.0);
          vec3 strata = mix(vec3(0.24, 0.115, 0.06), vec3(0.47, 0.29, 0.17), band * 0.7 + band2 * 0.3);
          float streak = smoothstep(0.55, 0.85, texture(uDet, vec3(vec2(pu.x / 9.0, pu.y / 60.0), 2.0)).a);
          strata = mix(strata, vec3(0.07, 0.05, 0.04), streak * 0.55);
          strata *= 0.8 + 0.4 * mid;
          col = mix(col, strata, steep);
          // a ledge every few metres: the strata's soft layers recess (darker underside), hard ones stand out
          float ledge = smoothstep(0.82, 0.98, band2);
          n = normalize(mix(n, vec3(n.x * 0.4, 1.0, n.z * 0.4), ledge * steep * 0.6));
        }
        // mid-scale mottling (patches 1-6 m) from the detail layers' heights at large scales: the ground is never even
        { float mk = 1.0 - smoothstep(80.0 * uZoom, 500.0 * uZoom, vD);
          if (mk > 0.002) { float m1 = vnoise(vW.xz / 5.3) * 0.6 + vnoise(vW.zx / 1.9 + 7.1) * 0.4; col *= 0.92 + 0.16 * m1 * mk; }
          else col *= 0.92; }
        vec3 c = dsLight(col, n, nl.b, nl.a * (0.75 + 0.25 * nl.a), 0.0);
        // dry dust sheen at a grazing view toward the sun
        vec3 v = normalize(uCam - vW);
        c += uSunCol * col * 0.06 * pow(1.0 - max(dot(n, v), 0.0), 4.0) * nl.b;
        gl_FragColor = vec4(dsHaze(c, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const terrain = new THREE.Mesh(pg, terrMat); terrain.frustumCulled = false; terrain.name = 'desertTerrain'; terrain.renderOrder = -1; group.add(terrain);   // drawn after the scatter, before the ring and the sky (early depth rejects what is hidden)
  // quadtree with min / max heights (for culling and range tests)
  const mm = [];   // per level: Float32Array of min,max per node
  for (let l = 0; l < LEVELS; l++) {
    const n = Math.pow(2, LEVELS - 1 - l), sz = LEAF * Math.pow(2, l), a = new Float32Array(n * n * 2), step = sz / CELL;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let lo = 1e9, hi = -1e9;
      if (l === 0) { for (let jj = 0; jj <= step; jj++) for (let ii = 0; ii <= step; ii++) { const v = B.H[(j * step + jj) * N + i * step + ii]; if (v < lo) lo = v; if (v > hi) hi = v; } }
      else { const p = mm[l - 1], pn = n * 2; for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = ((j * 2 + dj) * pn + i * 2 + di) * 2; lo = Math.min(lo, p[q]); hi = Math.max(hi, p[q + 1]); } }
      a[(j * n + i) * 2] = lo; a[(j * n + i) * 2 + 1] = hi;
    }
    mm.push(a);
  }
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _box = new THREE.Box3(), _inv = new THREE.Matrix4(), _cl = new THREE.Vector3(), _q = new THREE.Vector3();
  let nCount = 0, zoomK = 1;
  const na = nodeAttr.array;
  const boxDist = (x0, z0, sz, lo, hi, c) => { const dx = Math.max(x0 - c.x, 0, c.x - (x0 + sz)), dy = Math.max(lo - c.y, 0, c.y - hi), dz = Math.max(z0 - c.z, 0, c.z - (z0 + sz)); return Math.hypot(dx, dy, dz); };
  const select = (l, i, j, c) => {
    const n = Math.pow(2, LEVELS - 1 - l), sz = LEAF * Math.pow(2, l), x0 = -HALF + i * sz, z0 = -HALF + j * sz, a = mm[l], lo = a[(j * n + i) * 2], hi = a[(j * n + i) * 2 + 1];
    _box.min.set(x0, lo - 1, z0); _box.max.set(x0 + sz, hi + 1, z0 + sz); _box.applyMatrix4(group.matrixWorld);
    if (!_fr.intersectsBox(_box)) return;
    if (l === 0 || boxDist(x0, z0, sz, lo, hi, c) > range[l - 1] * zoomK) {
      if (nCount < MAXN) { const o = nCount * 4; na[o] = x0; na[o + 1] = z0; na[o + 2] = sz; na[o + 3] = l; nCount++; }
      return;
    }
    // children nearest the camera first: the patches go to the GPU front to back, so hills hide what is behind them early
    const h = sz / 2, cx = x0 + h, cz = z0 + h, first = (c.x >= cx ? 1 : 0) | (c.z >= cz ? 2 : 0);
    for (let q = 0; q < 4; q++) { const k = q === 0 ? first : q === 3 ? first ^ 3 : q === 1 ? first ^ 1 : first ^ 2; select(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1), c); }
  };

  // ---------------- far ring
  const ringMat = new THREE.ShaderMaterial({
    uniforms: share({}),
    vertexShader: `attribute float aFar; varying vec3 vW; varying vec3 vN; varying float vF;
      void main() { vW = position; vN = normal; vF = aFar; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; ${LIGHT_GLSL} varying vec3 vW; varying vec3 vN; varying float vF;
      void main() {
        vec3 n = normalize(vN);
        float slope = 1.0 - n.y, band = 0.5 + 0.5 * sin(vW.y * 0.045 + vW.x * 0.0009);
        vec3 alb = mix(vec3(0.62, 0.50, 0.40), vec3(0.46, 0.34, 0.27), smoothstep(0.2, 0.6, slope));
        alb = mix(alb, alb * vec3(1.08, 1.0, 0.92), band * 0.4);
        alb = pow(alb, vec3(2.2));
        vec3 c = dsLight(alb, n, 1.0, 0.85, 0.15);
        gl_FragColor = vec4(dsHaze(c, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  { const RA = B.RA, RR = B.RR, pos = new Float32Array(RA * RR * 3), far = new Float32Array(RA * RR), idx = [];
    for (let b = 0; b < RR; b++) for (let a = 0; a < RA; a++) { const s = (b * RA + a) * 4, d = b * RA + a; pos[d * 3] = B.ring[s]; pos[d * 3 + 1] = B.ring[s + 1]; pos[d * 3 + 2] = B.ring[s + 2]; far[d] = B.ring[s + 3]; }
    for (let b = 0; b < RR - 1; b++) for (let a = 0; a < RA; a++) { const a1 = (a + 1) % RA, p = b * RA + a, q = b * RA + a1, r = (b + 1) * RA + a, s = (b + 1) * RA + a1; idx.push(p, r, q, q, r, s); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aFar', new THREE.BufferAttribute(far, 1)); g.setIndex(idx); g.computeVertexNormals();
    const ring = new THREE.Mesh(g, ringMat); ring.name = 'desertRing'; ring.frustumCulled = false; ring.renderOrder = 2; group.add(ring); }

  // ---------------- sky
  const skyMat = new THREE.ShaderMaterial({
    uniforms: share({ uZen: { value: new THREE.Color(0.17, 0.33, 0.62) }, uHor: { value: new THREE.Color(0.70, 0.74, 0.79) } }),
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `precision highp float; uniform vec3 uZen, uHor; ${LIGHT_GLSL} varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y, s = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHor, uZen, pow(clamp(y, 0.0, 1.0), 0.45));
        c = mix(c, uFogCol * 1.05, smoothstep(0.08, -0.02, y));               // the haze band at the horizon
        c += uGlowCol * (0.55 * pow(s, 8.0) + 0.25 * pow(s, 2.5) * smoothstep(0.35, 0.0, y));
        c += uSunCol * 8.0 * smoothstep(0.999955, 0.99998, s);              // the disc, ~0.5 deg (bloom does the rest)
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthWrite: false, depthTest: true, side: THREE.BackSide
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat); sky.name = 'desertSky'; sky.frustumCulled = false; sky.renderOrder = 20; group.add(sky);   // last of the opaque: its far-plane depth (1.0) passes only where nothing else drew

  // ---------------- scatter
  const rnd = (() => { let s = 99991; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  // rocks: displaced icosahedra, flattened base, chipped faces
  const rockGeo = (seed, det, pl) => {                                 // det / pl: a coarser copy of a shape (same chip planes, no new random draws)
    const g = new THREE.IcosahedronGeometry(1, det !== undefined ? det : seed > 8 ? 1 : 2), p = g.attributes.position, sh = 0.5 + 0.4 * ((seed * 0.37) % 1);
    const planes = pl || []; if (!pl) for (let i = 0; i < 7; i++) { const a = rnd() * 6.283, b = Math.acos(rnd() * 1.4 - 0.4); planes.push([Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b), 0.62 + rnd() * 0.3]); }
    g.userData.planes = planes;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 0.85 + 0.25 * Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 - seed) * Math.sin(z * 3.3 + seed * 2);
      x *= n * (1.15 + 0.2 * seed % 1); y *= n * sh; z *= n;
      for (const [a, b, c, d] of planes) { const t = x * a + y * b + z * c - d; if (t > 0) { x -= a * t; y -= b * t; z -= c * t; } }   // chipped faces
      if (y < -0.25) y = -0.25 - (y + 0.25) * 0.15;                                                       // a flattish base (sits in the ground)
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  };
  const scatterMat = (kind, map) => new THREE.ShaderMaterial({
    uniforms: share({ uNL: { value: tNL }, uDet: { value: tDet }, uMap: { value: map || null }, uKind: { value: kind } }),
    vertexShader: `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vY; varying float vId; varying vec3 vB;
      void main() {
        vec4 lp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mat4 im = instanceMatrix;
        #else
          mat4 im = mat4(1.0);
        #endif
        vec4 w = im * lp; vW = w.xyz; vB = im[3].xyz;
        vN = normalize(mat3(im) * normal); vUv = uv; vY = position.y; vId = float(gl_InstanceID);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * w;
      }`,
    fragmentShader: `
      precision highp float; precision highp sampler2DArray;
      uniform sampler2D uNL, uMap; uniform sampler2DArray uDet; uniform int uKind;
      ${LIGHT_GLSL}
      varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vY; varying float vId; varying vec3 vB;
      float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      void main() {
        vec2 uv = (vB.xz + ${HALF}.0) / ${B.SIZE}.0;
        vec4 nl = texture(uNL, uv);                                   // the ground's baked shadow where it stands
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 c;
        if (uKind == 0) {                                             // boulder: sandstone, varnished top, dusty base
          float h = hash(vId), h2 = hash(vId + 11.0);
          vec3 alb = h2 < 0.35 ? mix(vec3(0.58, 0.40, 0.29), vec3(0.50, 0.40, 0.33), h)
                   : h2 < 0.62 ? mix(vec3(0.42, 0.40, 0.37), vec3(0.33, 0.31, 0.29), h)
                   : h2 < 0.85 ? mix(vec3(0.30, 0.25, 0.21), vec3(0.24, 0.20, 0.17), h)
                   : mix(vec3(0.70, 0.64, 0.55), vec3(0.62, 0.56, 0.48), h);
          alb = mix(alb, vec3(0.30, 0.22, 0.17), smoothstep(0.3, 0.9, n.y) * 0.45 * hash(vId + 3.0));
          vec3 an = abs(n); vec2 pu = an.y > max(an.x, an.z) ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
          vec4 d = texture(uDet, vec3(pu / 1.4, 2.0));
          alb *= d.b * 2.0;
          alb = mix(alb, vec3(0.75, 0.63, 0.48), (1.0 - smoothstep(-0.25, 0.05, vY)) * 0.6);   // dust settled at the foot
          alb = pow(alb, vec3(2.2));
          float ao = mix(0.45, 1.0, smoothstep(-0.3, 0.6, vY));
          c = dsLight(alb, n, mix(nl.b, 1.0, 0.25 * smoothstep(0.2, 1.0, vY)), ao * nl.a, 0.0);
        } else {                                                      // cards: creosote / grass, alpha cut, light through the leaves
          vec4 t = texture(uMap, vUv);
          float a = (t.a - 0.4) / max(fwidth(t.a), 1e-4) + 0.5;            // keeps thin twigs from vanishing in the mips
          if (a < 0.5) discard;
          vec3 alb = pow(t.rgb, vec3(2.2));
          float ao = mix(0.55, 1.0, smoothstep(0.0, 0.9, vUv.y));
          vec3 vd = normalize(vW - uCam);
          float trans = pow(max(dot(vd, uSun), 0.0), 3.0) * 0.5;
          c = dsLight(alb, vec3(0.0, 1.0, 0.0), nl.b, ao * nl.a, 0.0) * 0.5 + alb * uSunCol * (0.2 + trans) * nl.b * ao;
        }
        gl_FragColor = vec4(dsHaze(c, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: kind ? THREE.DoubleSide : THREE.FrontSide,
    alphaToCoverage: !!kind && !!opts.msaa
  });
  // card textures: creosote (twiggy, small dark olive leaves) and dry grass, drawn once on a canvas
  const cardTex = (kind) => {
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
    x.clearRect(0, 0, S, S);
    if (kind === 1) {
      // creosote: many thin grey-brown stems fanning up from the base (a vase), small olive leaf clusters on their outer two thirds
      const stems = [];
      for (let i = 0; i < 46; i++) {
        let px = S / 2 + (rnd() - 0.5) * 22, py = S - 3, a = -Math.PI / 2 + (rnd() - 0.5) * 1.55, w = 2.4 + rnd();
        const pts = [[px, py, w]];
        for (let st = 0; st < 22; st++) { px += Math.cos(a) * 9.5; py += Math.sin(a) * 9.5; a += (rnd() - 0.5) * 0.32 + (a > -Math.PI / 2 ? 0.01 : -0.01); w *= 0.9; pts.push([px, py, w]); if (py < 14 || px < 8 || px > S - 8) break; }
        stems.push(pts);
      }
      for (const pts of stems) {
        x.strokeStyle = `rgb(${88 + rnd() * 26},${78 + rnd() * 18},${66 + rnd() * 14})`; x.lineCap = 'round';
        for (let i = 1; i < pts.length; i++) { x.lineWidth = Math.max(0.9, pts[i][2]); x.beginPath(); x.moveTo(pts[i - 1][0], pts[i - 1][1]); x.lineTo(pts[i][0], pts[i][1]); x.stroke(); }
      }
      for (const pts of stems) for (let i = Math.floor(pts.length * 0.35); i < pts.length; i++) {
        for (let q = 0; q < 5; q++) {
          const lx = pts[i][0] + (rnd() - 0.5) * 16, ly = pts[i][1] + (rnd() - 0.5) * 12, g = rnd();
          x.fillStyle = g < 0.18 ? `rgb(${118 + rnd() * 20},${116 + rnd() * 16},${86 + rnd() * 12})` : `rgb(${64 + g * 26},${72 + g * 24},${42 + g * 16})`;
          x.beginPath(); x.ellipse(lx, ly, 1.8 + rnd() * 1.8, 1.0 + rnd() * 0.9, rnd() * 3, 0, 7); x.fill();
        }
      }
    } else {
      for (let i = 0; i < 140; i++) {                                    // dry blades, pale gold, a few grey
        const bx = S / 2 + (rnd() - 0.5) * 70, len = 90 + rnd() * 150, a = -Math.PI / 2 + (rnd() - 0.5) * 0.9, cv2 = (rnd() - 0.5) * 0.9;
        const g = rnd(); x.strokeStyle = g < 0.15 ? `rgb(${150 + rnd() * 30},${145 + rnd() * 25},${125 + rnd() * 20})` : `rgb(${195 + rnd() * 40},${165 + rnd() * 35},${105 + rnd() * 35})`;
        x.lineWidth = 1.2 + rnd() * 1.6; x.beginPath(); x.moveTo(bx, S - 1);
        x.quadraticCurveTo(bx + Math.cos(a) * len * 0.5, S - 1 + Math.sin(a) * len * 0.5, bx + Math.cos(a + cv2) * len, S - 1 + Math.sin(a + cv2) * len); x.stroke();
      }
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  };
  const cardGeo = (n, w, h) => {                                        // n crossed cards, base at y 0
    const gs = []; for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); g.rotateY(i * Math.PI / n); gs.push(g); }
    const out = new THREE.BufferGeometry(), pos = [], nor = [], uv = [], idx = []; let off = 0;
    for (const g of gs) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); for (const i of g.index.array) idx.push(i + off); off += g.attributes.position.count; }
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(idx);
    return out;
  };
  const types = [];
  const addType = (name, geo, mat, src, stride, filter, far, sizeOf) => {
    const list = []; for (let i = 0; i < src.length; i += stride) if (filter(src, i)) list.push(i);
    const max = Math.min(list.length, opts.maxInst || 6000) * (name === 'bush' ? 2 : 1);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, max)); mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'desert:' + name;
    mesh.renderOrder = name === 'grass' || name === 'bush' ? -2 : -3;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh);
    // the matrices, once
    const M = new Float32Array(list.length * 16), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    list.forEach((i, k) => {
      const sc = src[i + 3], tilt = name.startsWith('rock') ? src[i + 5] : 0; p.set(src[i], src[i + 1], src[i + 2]); e.set(tilt, src[i + 4], tilt * 0.6); q.setFromEuler(e);
      sizeOf(s, sc, src, i); if (name.startsWith('rock')) p.y -= sc * 0.18; m.compose(p, q, s); m.toArray(M, k * 16);
    });
    // buckets of GC m cells (list order inside each): fill() visits only the cells in reach and in view
    const nc = Math.ceil(B.SIZE / GC), cnt = new Int32Array(nc * nc + 1), cyLo = new Float32Array(nc * nc).fill(1e9), cyHi = new Float32Array(nc * nc).fill(-1e9), cr = new Float32Array(nc * nc);
    const cellOf = (i) => clamp(Math.floor((src[i + 2] + HALF) / GC), 0, nc - 1) * nc + clamp(Math.floor((src[i] + HALF) / GC), 0, nc - 1);
    for (const i of list) cnt[cellOf(i) + 1]++;
    for (let c = 0; c < nc * nc; c++) cnt[c + 1] += cnt[c];
    const at = cnt.slice(0, nc * nc), ord = new Int32Array(list.length);
    list.forEach((i, k) => { const c = cellOf(i); ord[at[c]++] = k; const y = src[i + 1], sc = src[i + 3]; if (y - sc < cyLo[c]) cyLo[c] = y - sc; if (y + sc * 2 > cyHi[c]) cyHi[c] = y + sc * 2; if (sc > cr[c]) cr[c] = sc; });
    types.push({ name, mesh, list, src, M, far: far * (xr ? 0.7 : 1), max, nc, cnt, ord, cyLo, cyHi, cr, isRock: name.startsWith('rock'), isGrass: name === 'grass' });
  };
  const GC = 64;
  const rocks = B.rocks, bushes = B.bushes, grass = B.grass;
  for (let sh = 0; sh < 4; sh++) addType('rock' + sh, rockGeo(sh + 1), scatterMat(0), rocks, 8, (a, i) => a[i + 6] === sh, 900, (s, sc) => s.setScalar(sc));
  const tBush = cardTex(1), tGrass = cardTex(2);
  addType('bush', cardGeo(3, 2.2, 1.7), scatterMat(1, tBush), bushes, 8, (a, i) => a[i + 5] === 0 || a[i + 5] === 1, opts.bushFar || 340, (s, sc, a, i) => s.set(sc, sc * (0.85 + 0.3 * ((a[i] * 7.31) % 1)), sc));   // both variants were the same cards: one draw
  addType('grass', cardGeo(2, 1.1, 0.75), scatterMat(1, tGrass), grass, 8, () => true, opts.grassFar || 130, (s, sc) => s.setScalar(sc));
  // pebbles: small stones round the camera, from a hash per 3 m cell (nothing stored), refilled as you move
  // two meshes: pebbles over ~22 px keep 80 faces, smaller ones 20 (the same shape and chips; a quarter of the vertices)
  const pebMax = xr ? 450 : 1000, pebGeo = rockGeo(9), pebMat = scatterMat(0), pebMesh = new THREE.InstancedMesh(pebGeo, pebMat, pebMax), pebFar = new THREE.InstancedMesh(rockGeo(9, 0, pebGeo.userData.planes), pebMat, pebMax);
  for (const m of [pebMesh, pebFar]) { m.count = 0; m.frustumCulled = false; m.renderOrder = -3; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  pebMesh.name = 'desert:pebbles'; pebFar.name = 'desert:pebblesFar';
  const pebAt = { x: 1e9, z: 1e9 }, _pm2 = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _ps = new THREE.Vector3(), _pp = new THREE.Vector3();
  const hash2 = (i, j, k) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function pebFill(c) {
    const CS = 3, R = xr ? 26 : 38, ci = Math.floor(c.x / CS), cj = Math.floor(c.z / CS), rc = Math.ceil(R / CS); let n = 0;
    const arr = pebMesh.instanceMatrix.array, arf = pebFar.instanceMatrix.array, st = B.SIZE / TX, pxK = 771 * zoomK * 2; let nf = 0;
    for (let j = -rc; j <= rc && n < pebMax; j++) for (let i = -rc; i <= rc && n < pebMax; i++) {
      const gi = ci + i, gj = cj + j, cx = (gi + 0.5) * CS, cz = (gj + 0.5) * CS; if ((cx - c.x) ** 2 + (cz - c.z) ** 2 > R * R) continue;
      const ti = clamp(Math.floor((cx + HALF) / st), 0, TX - 1), tj = clamp(Math.floor((cz + HALF) / st), 0, TX - 1), o = (tj * TX + ti) * 4;
      const grav = B.SPL[o + 1] / 255, rock = B.ALB[o + 3] / 255, sand = B.SPL[o] / 255, k = Math.round(1 + grav * 7 + rock * 5 + sand * 0.5 - B.SPL[o + 3] / 255 * 2);
      for (let q = 0; q < k && n < pebMax; q++) {
        const x = gi * CS + hash2(gi, gj, q * 3) * CS, z = gj * CS + hash2(gi, gj, q * 3 + 1) * CS, sc = 0.035 + Math.pow(hash2(gi, gj, q * 3 + 2), 3) * (0.12 + rock * 0.25);
        _pp.set(x, heightAt(x, z) - sc * 0.15, z); _pe.set((hash2(gi, q, 7) - 0.5) * 0.8, hash2(gj, q, 9) * 6.28, 0); _pq.setFromEuler(_pe); _ps.set(sc * (0.8 + 0.5 * hash2(q, gi, 11)), sc, sc);
        _pm2.compose(_pp, _pq, _ps);
        const near = sc * pxK > 22 * Math.hypot(x - c.x, z - c.z);       // its size on screen (1080 lines; scaled by the zoom)
        if (near) _pm2.toArray(arr, (n - nf) * 16); else { _pm2.toArray(arf, nf * 16); nf++; }
        n++;
      }
    }
    for (const [m, k] of [[pebMesh, n - nf], [pebFar, nf]]) { m.count = k; if (k) { const im = m.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, k * 16); im.needsUpdate = true; } }
  }
  // shadow decals for what is near: a soft dark ellipse stretched away from the sun, laid on the ground (vertex heights)
  const decN = 3000;
  const decGeo = new THREE.InstancedBufferGeometry();
  { const g = new THREE.PlaneGeometry(1, 1, 4, 4); g.rotateX(-Math.PI / 2); decGeo.setIndex(g.index); decGeo.setAttribute('position', g.attributes.position); decGeo.setAttribute('uv', g.attributes.uv); }
  const decAttr = new THREE.InstancedBufferAttribute(new Float32Array(decN * 4), 4); decAttr.setUsage(THREE.DynamicDrawUsage); decGeo.setAttribute('aDec', decAttr); decGeo.instanceCount = 0;
  const sunAz = Math.atan2(sun.x, sun.z), tanEl = sun.y / Math.hypot(sun.x, sun.z);
  const decMat = new THREE.ShaderMaterial({
    uniforms: share({ uNL: { value: tNL }, uAz: { value: new THREE.Vector2(-Math.sin(sunAz), -Math.cos(sunAz)) } }),
    vertexShader: `precision highp float; ${HEIGHT_GLSL}
      attribute vec4 aDec; uniform vec2 uAz; uniform vec3 uCam; varying vec2 vUv; varying vec3 vW; varying float vK;
      void main() {
        // aDec: x, z, width, length (m); the long axis points away from the sun; it starts a little behind the object
        vec2 ax = uAz, sd = vec2(-ax.y, ax.x);
        vec2 p = aDec.xy + sd * position.x * aDec.z + ax * (position.z + 0.5) * aDec.w - ax * aDec.z * 0.35;
        float h = hAt(p) + 0.03;
        vW = vec3(p.x, h, p.y); vUv = uv; vK = 1.0 - smoothstep(60.0, 130.0, distance(vW, uCam));
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `precision highp float; uniform sampler2D uNL; varying vec2 vUv; varying vec3 vW; varying float vK;
      void main() {
        vec2 q = vUv * 2.0 - 1.0; q.y = q.y * 1.0;
        float e = 1.0 - smoothstep(0.35, 1.0, length(q));
        float lit = texture(uNL, (vW.xz + ${HALF}.0) / ${B.SIZE}.0).b;        // no extra shadow where the land already shades
        float a = e * 0.55 * lit * vK;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vec3(1.0 - a), 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4
  });
  const decals = new THREE.Mesh(decGeo, decMat); decals.frustumCulled = false; decals.renderOrder = 1; decals.name = 'desertShadows'; group.add(decals);

  // ---------------- per frame
  const _c = new THREE.Vector3(), _s = new THREE.Sphere(), lastFill = { t: -1, x: 1e9, z: 1e9, qx: 0, qz: 0 };
  const _dir = new THREE.Vector3();
  function fill(c) {                                                       // scatter near the camera and in view
    let dn = 0; const da = decAttr.array;
    const mw = group.matrixWorld.elements, ox = mw[12], oy = mw[13], oz = mw[14];   // the map is only moved (never turned or scaled)
    for (const T of types) {
      let n = 0; const far = T.far * zoomK, far2 = far * far, arr = T.mesh.instanceMatrix.array, isRock = T.isRock, isGrass = T.isGrass, nc = T.nc, src = T.src;
      const reach = isRock ? Math.min(far, (140 + 6 * 420) * zoomK) : far;
      const c0 = clamp(Math.floor((c.x - reach + HALF) / GC), 0, nc - 1), c1 = clamp(Math.floor((c.x + reach + HALF) / GC), 0, nc - 1);
      const r0 = clamp(Math.floor((c.z - reach + HALF) / GC), 0, nc - 1), r1 = clamp(Math.floor((c.z + reach + HALF) / GC), 0, nc - 1);
      for (let r = r0; r <= r1 && n < T.max; r++) for (let q = c0; q <= c1 && n < T.max; q++) {
        const ci = r * nc + q, a = T.cnt[ci], b = T.cnt[ci + 1]; if (a === b) continue;
        const x0 = -HALF + q * GC, z0 = -HALF + r * GC, ex = Math.max(x0 - c.x, 0, c.x - x0 - GC), ez = Math.max(z0 - c.z, 0, c.z - z0 - GC);
        if (ex * ex + ez * ez > far2) continue;                         // the whole cell out of reach
        const pad = T.cr[ci] * 2.6;
        _box.min.set(x0 - pad + ox, T.cyLo[ci] - pad + oy, z0 - pad + oz); _box.max.set(x0 + GC + pad + ox, T.cyHi[ci] + pad + oy, z0 + GC + pad + oz);
        if (!_fr.intersectsBox(_box)) continue;                         // the whole cell out of view
        for (let o2 = a; o2 < b && n < T.max; o2++) {
          const k = T.ord[o2], i = T.list[k], x = src[i], z = src[i + 2], sc = src[i + 3], dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz;
          const lim = isRock ? Math.min(far2, Math.pow((140 + sc * 420) * zoomK, 2)) : far2;
          if (d2 > lim) continue;
          _s.center.set(x + ox, src[i + 1] + sc + oy, z + oz); _s.radius = sc * 2.6;
          if (!_fr.intersectsSphere(_s)) continue;
          { const Mm = T.M, s0 = k * 16, d0 = n * 16; for (let e = 0; e < 16; e++) arr[d0 + e] = Mm[s0 + e]; } n++;   // (no view object per instance)
          if (dn < decN && d2 < 130 * 130 && !isGrass) {
            const hgt = isRock ? sc * 0.9 : sc * 1.5, wd = isRock ? sc * 1.9 : sc * 1.6, ln = Math.min(hgt / tanEl, 12) + wd * 0.5;
            const o = dn * 4; da[o] = x; da[o + 1] = z; da[o + 2] = wd; da[o + 3] = ln; dn++;
          }
        }
      }
      const im = T.mesh.instanceMatrix; T.mesh.count = n;
      if (n) { im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true; }   // only the part in use goes to the GPU
    }
    decGeo.instanceCount = dn; if (dn) { decAttr.clearUpdateRanges(); decAttr.addUpdateRange(0, dn * 4); decAttr.needsUpdate = true; }
  }
  function update(camera) {
    group.updateMatrixWorld();
    _inv.copy(group.matrixWorld).invert();
    camera.getWorldPosition(_c); _cl.copy(_c).applyMatrix4(_inv);       // camera in the map's frame
    U.uCam.value.copy(_cl);
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    zoomK = clamp(camera.projectionMatrix.elements[5] / 1.428, 1, 14);   // cot(fov / 2) against a 70 degree view
    U.uZoom.value = zoomK;
    nCount = 0; select(LEVELS - 1, 0, 0, _cl);
    pg.instanceCount = nCount; nodeAttr.needsUpdate = true; nodeAttr.clearUpdateRanges(); nodeAttr.addUpdateRange(0, nCount * 4);
    camera.getWorldDirection(_dir);
    const now = performance.now();
    if (zoomK !== lastFill.k || now - lastFill.t > 250 || Math.hypot(_cl.x - lastFill.x, _cl.z - lastFill.z) > 8 || Math.abs(_dir.x - lastFill.qx) + Math.abs(_dir.z - lastFill.qz) > 0.25) {
      lastFill.k = zoomK; lastFill.t = now; lastFill.x = _cl.x; lastFill.z = _cl.z; lastFill.qx = _dir.x; lastFill.qz = _dir.z;
      fill(_cl);
    }
    if (Math.hypot(_cl.x - pebAt.x, _cl.z - pebAt.z) > 2.5 || zoomK !== pebAt.k) { pebAt.x = _cl.x; pebAt.z = _cl.z; pebAt.k = zoomK; pebFill(_cl); }
    return nCount;
  }
  // ---------------- queries (the map's own frame)
  const heightAt = (x, z) => {                                             // the same triangles as the near terrain mesh
    const fx = clamp((x + HALF) / CELL, 0, N - 1.0001), fz = clamp((z + HALF) / CELL, 0, N - 1.0001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const a = B.H[k], b = B.H[k + 1], c = B.H[k + N], d = B.H[k + N + 1];
    if ((i + j) & 1) return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    return u > v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u;
  };
  function dispose() {
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const k in o.material.uniforms || {}) { const v = o.material.uniforms[k].value; if (v && v.isTexture) v.dispose(); } o.material.dispose(); } });
    for (const t of [tH, tAlb, tSpl, tNL, tDet, tBush, tGrass]) t.dispose();
  }
  return { group, update, heightAt, uniforms: U, bake: B, sun, pads: B.pads, terrain, dispose, stats: () => ({ nodes: nCount, tris: nCount * G * G * 2, inst: types.map((t) => [t.name, t.mesh.count]), dec: decGeo.instanceCount }) };
}
