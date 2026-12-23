// Clouds, ray-marched once into a panorama (docs/VISUALS.md "Clouds").
// A cloud with form (sun-lit cauliflower top, flat shaded base, silver edge toward the sun, smaller and flatter toward
// the horizon) needs a volume and light rays through it: far too much per frame on a Quest, but the sky is seen from
// one place (clouds are kilometres away) under one sun. So the volume is marched once, on the GPU, while the stage
// loads, into an equirect panorama of the upper hemisphere, and the dome and the env capture (sky.js skyRadiance)
// read it with a single fetch: cheaper per pixel than the flat noise layer it replaced.
//  - Fair weather: cumulus between BASE and BASE + THICK on a curved earth (Perlin-Worley shape, billowy erosion),
//    Beer-Lambert light march toward the sun with three scattering orders (Wrenninge), sky light from above, ground
//    bounce on the bases; a thin sheet of cirrus above. A gap is kept in front of the sun: the stage is sun-lit.
//  - Overcast: a bright, softly mottled upper deck (its mean is the calibrated overcast radiance, brighter toward the
//    hidden sun), and below it the same volume as broken low cloud, lit from the deck: dark ragged bases, light gaps.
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
  for (const [F, amp] of [[4, 1], [8, 0.5], [16, 0.25]]) {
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
uniform sampler3D uN; uniform vec3 uSun, uKey, uKeyE, uAmb, uGnd, uOvL; uniform vec2 uOff; uniform float uK, uCover, uCirrus, uOvW, uOvGlow, uOvK, uLow, uBase;
varying vec2 vUv;
const float RE = 6.36e6, THICK = 800., PI = 3.14159265;
float shell(float s, float h){ return sqrt(RE * RE * s * s + 2. * RE * h + h * h) - RE * s; }   // distance to height h along elevation sine s
float P(vec3 p){ return texture(uN, p).r; }
float B(vec3 p){ return texture(uN, p).g; }
// low cloud density 0..1 at p (metres; p.y height); lod x, y: the 250 m and 100 m billows (1 near .. 0 where they would alias)
float cloud(vec3 p, vec2 lod){
  float h = (p.y - uBase) / THICK; if (h <= 0. || h >= 1.) return 0.;
  p.xz += uOff;
  float m = P(vec3(p.x / 15100., .37, p.z / 15100.)) * .5 + P(vec3(p.z / 5300., .71, p.x / 5300.)) * .5;
  float c = smoothstep(.86 - uCover * .8, 1.3 - uCover * .55, m); c = sqrt(c);   // rounded crowns, no plateaus
  if (c <= 0.) return 0.;
  float prof = c * smoothstep(0., .07, h) * (1. - smoothstep(.2 + .3 * c, .4 + .6 * c, h));   // flat base, dome-shaped top, taller where the cover is thick
  float n = B(p / 2300.) * .42 + B(p / 930. + .3) * .33 + B(p / 410. + .6) * .25;
  float d = (prof * 1.5 - (1. - n) * 1.25) * 2.1;
  if (d <= 0.) return 0.;
  d -= (1. - min(d, 1.)) * (lod.x * .75 * B(p / 223.) + lod.y * .55 * B(p / 91.));   // cauliflower edges
  return clamp(d, 0., 1.);
}
float hg(float c, float g){ return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5); }   // x 4 pi: 1 = isotropic
vec4 lowCloud(vec3 d){
  float s0 = d.y + .012, t0 = shell(s0, uBase), t1 = min(shell(s0, uBase + THICK), t0 + 16000.); if (t0 > 6e4) return vec4(0.);
  float dt = (t1 - t0) / float(STEPS), T = 1., c = dot(d, uKey), t = t0 + dt * (.25 + .5 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))));   // dithered start: no slices
  vec2 lod = clamp(vec2(170., 80.) / dt - .4, 0., 1.) * (1. - smoothstep(5000., 30000., t0));
  // forward lobe (silver lining), a weak back lobe, and the broad light of the higher orders
  float ph = .6 + .28 * min(hg(c, .75), 6.) + .12 * hg(c, -.25);
  vec3 L = vec3(0.);
  for (int i = 0; i < STEPS; i++, t += dt) {
    vec3 p = d * t; p.y += dot(p.xz, p.xz) / (2. * RE);
    float r = cloud(p, lod); if (r <= 0.) continue;
    float tl = 0., s = 30.;
    for (int j = 0; j < 5; j++) { tl += cloud(p + uKey * s, lod) * s; s *= 1.9; }
    tl *= .02;
    float h = (p.y - uBase) / THICK, ms = .6 * exp(-tl) + .27 * exp(-tl * .3) + .13 * exp(-tl * .06);
    vec3 S = uKeyE / PI * ms * ph + uAmb * mix(.7, 1.2, smoothstep(0., .7, h)) + uGnd * .6 * (1. - h);
    float a = 1. - exp(-r * .024 * dt);
    L += T * a * S; T *= 1. - a; if (T < .01) break;
  }
  // far clouds sink into the air (the clear-sky table behind already holds that air's light)
  float air = exp(-t0 / 38000.) * smoothstep(.0, .04, d.y);
  return vec4(L, 1. - T) * air;
}
vec4 cirrus(vec3 d){
  float t = shell(d.y + .02, 8500.); vec2 p = d.xz * t + uOff * 3.; p = mat2(.82, .57, -.57, .82) * p;
  float w = P(vec3(p / 52000., .13)), a = P(vec3(p.x / 9000. + w * .5, p.y / 47000., .4 + w * .5)) * .6 + P(vec3(p.x / 2600. + w, p.y / 21000., .8)) * .4;
  float k = smoothstep(.42, 1., a) * smoothstep(.45, .95, P(vec3(p / 97000., .55))) * uCirrus * .7 * exp(-t / 120000.) * smoothstep(.02, .15, d.y);
  return vec4((uKeyE / PI * (.55 + .12 * min(hg(dot(d, uSun), .7), 8.)) + uAmb * .4) * k, k);
}
// the upper deck: soft mottling (rolls a few km across), thin and light toward the hidden sun
vec3 deck(vec3 d){
  float t = 2600. / (d.y + .13), sd = max(dot(d, uSun), 0.); vec2 p = d.xz * t + uOff;
  float m = .45 * P(vec3(p / 17000., .2)) + .35 * B(vec3(p.x / 7600., p.y / 11000., .31)) + .2 * B(vec3(p / 3300., .67));
  float st = 1. + (.5 - m) * .75 * smoothstep(.0, .2, d.y);
  return uOvL * (uOvK + (1. - uOvK) * d.y) * (1. + uOvGlow * sd * sd * sd) * st;
}
void main(){
  float e = vUv.y * vUv.y * PI * .5, az = (vUv.x - .5) * 2. * PI; vec3 d = vec3(cos(e) * cos(az), sin(e), cos(e) * sin(az));
  vec4 C = vec4(0.);
  if (uOvW > 0.) {
    vec3 D = deck(d); vec4 F = lowCloud(d) * uLow;
    C = vec4(D * (1. - F.a) + F.rgb, 1.) * uOvW;
  } else {
    C = cirrus(d); vec4 F = lowCloud(d);
    C = vec4(F.rgb + C.rgb * (1. - F.a), F.a + C.a * (1. - F.a)) * (1. - .96 * smoothstep(.955, .993, dot(d, uSun)));   // the sun is out: nothing drifts across it
  }
  gl_FragColor = vec4(C.rgb / uK, C.a);
}`;

// o: { sunDir, sunE [rgb], amb [sky radiance rgb], gnd [ground radiance rgb], cover, cirrus, base [m], low [opacity of the
//   low cloud under an overcast deck], ovL [deck zenith radiance rgb], ovW, ovGlow, ovK, seed, lo }
export function bakeClouds(renderer, o) {
  const W = o.lo ? 3072 : 4096, H = o.lo ? 512 : 768, V = a => new THREE.Vector3(...a);
  // 8 bits hold up to K: the brightest cloud edge (~2 x a white surface facing the sun), or the deck's glow
  const K = Math.max(1e-9, o.ovW > 0 ? 0 : Math.max(...o.sunE) * 0.75, Math.max(...o.ovL) * o.ovW * (1 + o.ovGlow) * 1.4);
  const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  // overcast: the low cloud's key light is the deck above it, a little from the hidden sun's side
  const key = o.ovW > 0 ? new THREE.Vector3(o.sunDir.x * 0.7, 1, o.sunDir.z * 0.7).normalize() : o.sunDir, keyE = o.ovW > 0 ? o.ovL.map(x => x * 1.4) : o.sunE, amb = o.ovW > 0 ? o.ovL.map((x, k) => x * [0.24, 0.245, 0.27][k]) : o.amb;
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, defines: { STEPS: o.lo ? 36 : 52 },
    uniforms: { uN: { value: noiseVolume() }, uSun: { value: o.sunDir }, uKey: { value: key }, uKeyE: { value: V(keyE) }, uAmb: { value: V(amb) }, uGnd: { value: V(o.gnd) }, uOvL: { value: V(o.ovL) }, uK: { value: K },
      uOff: { value: new THREE.Vector2(o.seed * 91000, (o.seed * 7.31 % 1) * 91000) }, uCover: { value: o.cover }, uCirrus: { value: o.cirrus }, uBase: { value: o.base }, uLow: { value: o.low }, uOvW: { value: o.ovW }, uOvGlow: { value: o.ovGlow }, uOvK: { value: o.ovK } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: BAKE });
  const scene = new THREE.Scene(), cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false; scene.add(quad);
  const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
  rt.scissorTest = true;   // in strips: no single long GPU job on a mobile driver
  for (let i = 0; i < 16; i++) { rt.scissor.set(0, i * H / 16, W, H / 16); renderer.setRenderTarget(rt); renderer.render(scene, cam); }
  renderer.setRenderTarget(prev); renderer.autoClear = ac; m.dispose(); quad.geometry.dispose();
  return { texture: rt.texture, K, dispose: () => rt.dispose() };
}
