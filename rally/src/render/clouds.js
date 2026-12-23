// Clouds, ray-marched once into a panorama (docs/VISUALS.md "Clouds").
// A cloud with form (sun-lit cauliflower top, flat shaded base, silver edge toward the sun, smaller and flatter toward
// the horizon) needs a volume and light rays through it: far too much per frame on a Quest, but the sky is seen from
// one place (clouds are kilometres away) under one sun. So the volume is marched once, on the GPU, while the stage
// loads, into an equirect panorama of the upper hemisphere, and the dome and the env capture (sky.js skyRadiance)
// read it with a single fetch: cheaper per pixel than the flat noise layer it replaced.
//  - Fair weather: cumulus between BASE and BASE + THICK on a curved earth: big Perlin-Worley heaps with a flat base, and
//    on their surface billows of 130, 50 and 20 m, each relief in proportion to its size (cauliflower). Beer-Lambert light
//    march toward the sun with three scattering orders (Wrenninge), sky light from above, ground bounce on the bases;
//    high cloud above, its wind, wave and kind (mares' tails or a mackerel sheet) from the seed.
//    A gap is kept in front of the sun: the stage is sun-lit.
//  - Overcast: a bright, softly mottled upper deck (its mean is the calibrated overcast radiance, brighter toward the
//    hidden sun), and below it the same volume as broken low cloud, lit from the deck: dark ragged bases, light gaps.
//    Rain: a deck with heavy folds, darker toward the horizon, and slate-grey scud under it.
//  - Edges: a real cumulus is as sharp as the trees in front of it. cloud() says how far a point is from the surface, so
//    the march strides through empty air, steps back when it has walked in and goes on in steps of about a texel. A crisp
//    density where the heap is thick, a thin one where only a billow sticks out: wisps, not crumbs; nothing finer than two
//    texels is marched. The dome frays the edges below the texel with one noise fetch (sky.js CLOUD_FRAY).
// Output: premultiplied rgb (radiance / K, sRGB-encoded 8 bit) and the cloud's opacity. u = azimuth, v = sqrt(elevation / 90 deg).
import * as THREE from 'three';

// 32^3 tileable noise, r: Perlin fbm, g: inverted Worley fbm (billows); both rank-equalised to a flat 0..1 histogram,
// so a threshold in the shader is a cover fraction. ~25 ms, made once.
let NOISE = null;
function noiseVolume() {
  if (NOISE) return NOISE;
  const N = 32, M = N * N * N; let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = new Uint8Array(M * 2), P = new Float32Array(M), W = new Float32Array(M), at = (x, y, z) => (z * N + y) * N + x;
  for (const [F, amp] of [[4, 1], [8, 0.55]]) {   // no finer: 2 voxels per cell cannot carry a smooth one
    const gr = Array.from({ length: F * F * F }, () => { const a = rnd() * 6.2832, z = rnd() * 2 - 1, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
    const pt = Array.from({ length: F * F * F }, () => [rnd(), rnd(), rnd()]);
    const id = (x, y, z) => (((z + F) % F) * F + ((y + F) % F)) * F + ((x + F) % F);
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const p = [(x + 0.5) / N * F, (y + 0.5) / N * F, (z + 0.5) / N * F], i = p.map(Math.floor), f = p.map((v, k) => v - i[k]), s = f.map(t => t * t * t * (t * (t * 6 - 15) + 10));
      let v = 0, d = 9;
      for (let c = 0; c < 8; c++) { const o = [c & 1, (c >> 1) & 1, c >> 2], g = gr[id(i[0] + o[0], i[1] + o[1], i[2] + o[2])];
        v += (g[0] * (f[0] - o[0]) + g[1] * (f[1] - o[1]) + g[2] * (f[2] - o[2])) * o.reduce((a, b, k) => a * (b ? s[k] : 1 - s[k]), 1); }
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const q = pt[id(i[0] + a, i[1] + b, i[2] + c)], dx = a + q[0] - f[0], dy = b + q[1] - f[1], dz = c + q[2] - f[2]; d = Math.min(d, dx * dx + dy * dy + dz * dz); }
      P[at(x, y, z)] += v * amp; W[at(x, y, z)] -= Math.sqrt(d) * amp;
    }
  }
  for (const [src, ch] of [[P, 0], [W, 1]]) { const o = Array.from(src.keys()).sort((a, b) => src[a] - src[b]); o.forEach((k, r) => { out[k * 2 + ch] = r / M * 256; }); }
  NOISE = new THREE.Data3DTexture(out, N, N, N); NOISE.format = THREE.RGFormat; NOISE.type = THREE.UnsignedByteType;
  NOISE.minFilter = NOISE.magFilter = THREE.LinearFilter; NOISE.wrapS = NOISE.wrapT = NOISE.wrapR = THREE.RepeatWrapping; NOISE.unpackAlignment = 1; NOISE.needsUpdate = true;
  return NOISE;
}

const BAKE = /* glsl */`
uniform sampler3D uN; uniform vec3 uSun, uKey, uKeyE, uAmb, uGnd, uOvL; uniform vec2 uOff, uEdge; uniform vec3 uHigh; uniform float uK, uCover, uCirrus, uOvW, uOvGlow, uOvK, uFold, uLow, uBase;
varying vec2 vUv;
const float RE = 6.36e6, THICK = 900., PI = 3.14159265;
float shell(float s, float h){ return sqrt(RE * RE * s * s + 2. * RE * h + h * h) - RE * s; }   // distance to height h along elevation sine s
float P(vec3 p){ return texture(uN, p).r; }
float B(vec3 p){ return texture(uN, p).g; }
// how deep p (metres; p.y height) lies inside the low cloud, > 0 inside, ~1 / 300 m near its surface; px: the panorama's
// texel there (m): billows below ~2 texels are left out, they would alias into crumbs
float gBody;   // 1 inside the big shape .. 0 where only a billow sticks out of it: a thin wisp, no crumb
float cloud(vec3 p, float px){
  float h = (p.y - uBase) / THICK; if (h <= 0. || h >= 1.) return -1.;
  float gap = uOvW > 0. ? 0. : smoothstep(.9, .99, dot(normalize(p), uSun)); p.xz += uOff;   // the sun is out: the cover thins toward it
  float m = P(vec3(p.x / 15100., .37, p.z / 15100.)) * .5 + P(vec3(p.z / 5300., .71, p.x / 5300.)) * .5 - .45 * gap;
  float c = smoothstep(.86 - uCover * .8, 1.3 - uCover * .55, m); c = sqrt(c);   // rounded crowns, no plateaus
  if (c <= 0.) return -1.;
  float prof = c * smoothstep(0., .07, h) * (1. - smoothstep(.2 + .3 * c, .4 + .6 * c, h));   // flat base, dome-shaped top, taller where the cover is thick
  float d = prof * 1.5 - (1. - B(p / 2700.) * .5 - B(p / 1130. + .3) * .5) * 1.1 - .05;
  if (d < -.4) return d;
  // cauliflower: billows of 130, 50 and 20 m on the surface of the big ones, each relief in proportion to its size; the base stays flat
  vec2 w = smoothstep(vec2(1.2), vec2(2.8), vec2(26., 10.) / px);
  gBody = smoothstep(-.07, .2, d);
  return d + ((B(p / 530. + vec3(.1, .6, .2)) - .6) * .36 + (B(p / 210. + .4) - .6) * .17 * w.x + (B(p / 80. + .7) - .5) * .08 * w.y) * mix(.3, 1., smoothstep(.02, .2, h));
}
float hg(float c, float g){ return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5); }   // x 4 pi: 1 = isotropic
vec4 lowCloud(vec3 d){
  float s0 = d.y + .012, t0 = shell(s0, uBase), t1 = min(shell(s0, uBase + THICK), t0 + 16000.); if (t0 > 6e4) return vec4(0.);
  float px = t0 * TEXEL, fine = max(px * 1.3, 11.), st = fine, t = t0, T = 1., c = dot(d, uKey);
  // forward lobe (silver lining), a weak back lobe, and the broad light of the higher orders
  float ph = .6 + .28 * min(hg(c, .75), 6.) + .12 * hg(c, -.25);
  vec3 L = vec3(0.);
  for (int i = 0; i < STEPS && t < t1; i++) {
    vec3 p = d * t; p.y += dot(p.xz, p.xz) / (2. * RE);
    float r = cloud(p, px), body = gBody;
    if (r <= 0.) { st = clamp(-r * 260., fine * 2., 170.); t += st; continue; }   // empty air: strides
    if (st > fine * 1.5) { st *= .5; t -= st; continue; }   // strode in: back to the surface
    float tl = 0., s = 20.;
    for (int j = 0; j < 6; j++) { tl += smoothstep(-.06, .3, cloud(p + uKey * s, j < 2 ? px : 1e3)) * s; s *= 1.75; }
    tl *= .022;
    float h = (p.y - uBase) / THICK, ms = .6 * exp(-tl) + .27 * exp(-tl * .3) + .13 * exp(-tl * .06);
    float sky = 1. - .5 * smoothstep(-.15, .35, cloud(p + vec3(0., 60., 0.), 1e3));   // the sky a fold still sees
    vec3 S = uKeyE / PI * ms * ph + uAmb * mix(.7, 1.3, smoothstep(0., .7, h)) * sky + uGnd * .6 * (1. - h);
    float dt = fine * (1. + 2. * (1. - T)), a = 1. - exp(-smoothstep(0., uEdge.x, r) * mix(.003, uEdge.y, body) * dt);
    L += T * a * S; T *= 1. - a; st = fine; t += dt; if (T < .01) break;
  }
  // far clouds sink into the air (the clear-sky table behind already holds that air's light)
  float air = exp(-t0 / 38000.) * smoothstep(.0, .04, d.y);
  return vec4(L, 1. - T) * air;
}
// high cloud, uHigh: wind direction, wave phase, kind (0 mares' tails .. 1 mackerel sky)
vec4 cirrus(vec3 d){
  float t = shell(d.y + .02, 8500.), cs = cos(uHigh.x), sn = sin(uHigh.x), w = uHigh.y, k; vec2 p = mat2(cs, -sn, sn, cs) * (d.xz * t) + uOff * 3.;
  float big = P(vec3(p.x / 71000., p.y / 59000., .55)), tuft = P(vec3(p.x / 21000., p.y / 16000., .31));
  if (uHigh.z < .5) {
    // mares' tails: thin tufts combed into threads by the wind, which bend and fan out from place to place and fray to lace
    float y = p.y + 2600. * sin(p.x / 14000. + w) + 900. * sin(p.x / 5600. + p.y / 15000. + w * 2.3), l = P(vec3(p / 2900., .12));
    float z = y + p.x * .2 + 3600. * (P(vec3(p / 91000., .25)) - .5) + 50. * (l - .5);
    float f = P(vec3(p.x / 52000., z / 3900., .8)) * .34 + P(vec3(p.x / 21000., z / 1500., .15)) * .3 + P(vec3(p.x / 8000., z / 640., .55)) * .2 + P(vec3(p.x / 3600., z / 290., .3)) * .16;
    float s = big * .42 + tuft * .3 + P(vec3(p.x / 24000., y / 11000., .4)) * .28, m = smoothstep(.42, .85, s);
    k = m * (.12 + .75 * smoothstep(.12, 1.08, f * .72 + l * .2 + (m - .5) * .4));
  } else {
    // a sheet of small cells, in places lined up in waves across the wind. Where the sheet is thick they are only its
    // relief, toward its edges gaps open between them, then it frays out: patches, not one dab strewn over the sky
    vec2 q = p + 1500. * (vec2(P(vec3(p / 23000., .12)), P(vec3(p / 23000., .62))) - .5);
    float cell = B(vec3(q.x / 2300., q.y / 3500., .23)) * .55 + B(vec3(q.y / 1300., q.x / 900., .61)) * .3 + P(vec3(p / 700., .71)) * .15;
    float wave = sin(q.x / 95. + 5. * cell), s = big * .45 + tuft * .35 + P(vec3(p / 7900., .44)) * .2;
    k = .7 * smoothstep(-.15, .85, (s - .58) * 2.4 + (cell - .5) * .75 + wave * .13 * smoothstep(.35, .75, P(vec3(p / 14000., .9)))) * smoothstep(.45, .62, s);
  }
  k *= uCirrus * .8 * exp(-t / 120000.) * smoothstep(.02, .15, d.y);
  return vec4((uKeyE / PI * (.55 + .12 * min(hg(dot(d, uSun), .7), 8.)) + uAmb * .4) * k, k);
}
// the upper deck: soft mottling (rolls a few km across, uFold deep), thin and light toward the hidden sun
vec3 deck(vec3 d){
  float t = 2300. / (d.y + .1), sd = max(dot(d, uSun), 0.); vec2 p = d.xz * t + uOff;
  float m = .5 * P(vec3(p / 21000., .2)) + .3 * P(vec3(p.x / 7600. + .3, p.y / 9800., .31)) + .2 * B(vec3(p / 4300., .67));
  float st = 1. + (.5 - m) * uFold * smoothstep(-.02, .16, d.y);
  return uOvL * (uOvK + (1. - uOvK) * d.y) * (1. + uOvGlow * sd * sd * sd) * st;
}
void main(){
  float e = vUv.y * vUv.y * PI * .5, az = (vUv.x - .5) * 2. * PI; vec3 d = vec3(cos(e) * cos(az), sin(e), cos(e) * sin(az));
  vec4 C = vec4(0.);
  if (uOvW > 0.) {
    vec3 D = deck(d); vec4 F = lowCloud(d) * uLow;
    C = vec4(D * (1. - F.a) + F.rgb, 1.) * uOvW;
  } else {
    float s = dot(d, uSun); vec4 F = lowCloud(d) * (1. - smoothstep(.985, .996, s)); C = cirrus(d) * (1. - .6 * smoothstep(.95, .995, s));
    C = vec4(F.rgb + C.rgb * (1. - F.a), F.a + C.a * (1. - F.a));
  }
  gl_FragColor = vec4(C.rgb / uK, C.a);
}`;

// Overhead a texel is several times taller than wide: a round spot of its height (k texels across) is averaged, or the
// edges there would come out as combs of upright streaks.
const SMOOTH = /* glsl */`
uniform sampler2D tC; uniform vec2 uT; varying vec2 vUv;
void main(){
  float k = clamp(vUv.y * uT.y / (2. * uT.x * cos(vUv.y * vUv.y * 1.5707963)), 1., 14.) - .4; vec4 c = vec4(0.);
  for (int i = 0; i < 12; i++) c += texture2D(tC, vUv + uT * vec2((float(i) - 5.5) / 12. * k, (i & 1) == 0 ? .3 : -.3));
  gl_FragColor = c / 12.;
}`;

// o: { sunDir, sunE [rgb], amb [sky radiance rgb], gnd [ground radiance rgb], cover, cirrus, base [m], low [opacity of the
//   low cloud under an overcast deck], dim [its brightness against plain stratocumulus], fold [relief of the deck], ovL [deck
//   zenith radiance rgb], ovW, ovGlow, ovK, seed 0..1, lo }
export function bakeClouds(renderer, o) {
  const W = 4096, H = o.lo ? 768 : 1024, V = a => new THREE.Vector3(...a), over = o.ovW > 0, dim = o.dim ?? 1, fold = o.fold ?? 0.95, fr = x => x - Math.floor(x);
  // 8 bits hold up to K: the brightest cloud edge (~2 x a white surface facing the sun), or the deck's glow
  const K = Math.max(1e-9, over ? 0 : Math.max(...o.sunE) * 0.75, Math.max(...o.ovL) * o.ovW * (1 + o.ovGlow) * (1 + fold / 2));
  const target = () => new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  // overcast: the low cloud's key light is the deck above it, a little from the hidden sun's side
  const key = over ? new THREE.Vector3(o.sunDir.x * 0.7, 1, o.sunDir.z * 0.7).normalize() : o.sunDir, keyE = over ? o.ovL.map(x => x * 1.4 * dim) : o.sunE, amb = over ? o.ovL.map((x, k) => x * [0.24, 0.245, 0.27][k] * dim) : o.amb;
  const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', opts = { depthTest: false, depthWrite: false, vertexShader };
  const m = new THREE.ShaderMaterial({ ...opts, defines: { STEPS: o.lo ? 110 : 130, TEXEL: (2 * Math.PI / W).toFixed(6) }, fragmentShader: BAKE,
    uniforms: { uN: { value: noiseVolume() }, uSun: { value: o.sunDir }, uKey: { value: key }, uKeyE: { value: V(keyE) }, uAmb: { value: V(amb) }, uGnd: { value: V(o.gnd) }, uOvL: { value: V(o.ovL) }, uK: { value: K },
      uOff: { value: new THREE.Vector2(o.seed * 91000, fr(o.seed * 7.31) * 91000) }, uHigh: { value: new THREE.Vector3(fr(o.seed * 3.7) * 2 * Math.PI, fr(o.seed * 5.3) * 19, fr(o.seed * 11.3) > 0.65 ? 1 : 0) },
      uCover: { value: o.cover }, uCirrus: { value: o.cirrus }, uBase: { value: o.base }, uLow: { value: o.low }, uFold: { value: fold }, uEdge: { value: over ? new THREE.Vector2(0.35, 0.014) : new THREE.Vector2(0.07, 0.06) },   // how the density sets in, extinction (1 / m): crisp heaps in the sun, soft rags under a deck
      uOvW: { value: o.ovW }, uOvGlow: { value: o.ovGlow }, uOvK: { value: o.ovK } } });
  const raw = target(), out = target(), soft = new THREE.ShaderMaterial({ ...opts, fragmentShader: SMOOTH, uniforms: { tC: { value: raw.texture }, uT: { value: new THREE.Vector2(1 / W, 1 / H) } } });
  const scene = new THREE.Scene(), cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false; scene.add(quad);
  const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
  raw.scissorTest = true;   // in strips: no single long GPU job on a mobile driver
  for (let i = 0; i < 32; i++) { raw.scissor.set(0, i * H / 32, W, H / 32); renderer.setRenderTarget(raw); renderer.render(scene, cam); }
  quad.material = soft; renderer.setRenderTarget(out); renderer.render(scene, cam);
  renderer.setRenderTarget(prev); renderer.autoClear = ac; m.dispose(); soft.dispose(); raw.dispose(); quad.geometry.dispose();
  return { texture: out.texture, K, fray: [2.4 / W, 2.4 / H], dispose: () => out.dispose() };
}
