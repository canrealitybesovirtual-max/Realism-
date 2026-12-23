// What a stage leaves on a car: one small tileable texture (made once, at load) and the shader that lays it where a
// rally car really gets dirty. docs/VISUALS.md "Dirt".
//   Texture (256 x 256, one tile = 0.8 m): R fine droplets of spray, G lumps (soft domes with frayed feet, the relief of caked mud and packed snow), B soft film (smooth
//   noise), A fine grain (flocking, suede, rubber). R, G and B are equalised (every value equally common), so
//   "value > 1 - a" covers exactly the fraction a of the surface: more dirt = more and bigger spots, never a wash.
//   Mipmaps pull every channel to 0.5; cover() widens its edge with the pixel size, so from afar the spots melt into
//   the film of the same average and nothing shimmers.
import * as THREE from 'three';

const N = 256;
let tex = null;
export function grimeTexture() {
  if (tex) return tex;
  let s = 0x2f6e2b1; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // tileable smooth noise: octaves of a random lattice [cells per tile, weight]
  const smooth = octaves => {
    const f = new Float32Array(N * N);
    for (const [n, w] of octaves) {
      const L = Float32Array.from({ length: n * n }, rnd), k = n / N;
      for (let y = 0; y < N; y++) { const v = y * k, j = v | 0, fy = v - j, ty = fy * fy * (3 - 2 * fy), a = j * n, b = ((j + 1) % n) * n;
        for (let x = 0; x < N; x++) { const u = x * k, i = u | 0, fx = u - i, tx = fx * fx * (3 - 2 * fx), i1 = (i + 1) % n;
          f[y * N + x] += w * ((L[a + i] * (1 - tx) + L[a + i1] * tx) * (1 - ty) + (L[b + i] * (1 - tx) + L[b + i1] * tx) * ty); } }
    }
    return f;
  };
  // spots: each has its own turn to appear (its height) and grows from its middle; `rag` frays the outline
  const spots = (n, r0, r1, rag, ragged) => {
    const f = new Float32Array(N * N);
    for (let i = 0; i < n; i++) {
      const cx = rnd() * N, cy = rnd() * N, t = rnd(), r = r0 + (r1 - r0) * t * t * t, h = rnd() + 0.2, R = Math.ceil(r * 1.6);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const o = ((Math.floor(cy + dy) + N) % N) * N + (Math.floor(cx + dx) + N) % N, d = Math.hypot(dx, dy) / r + (ragged[o] - 0.5) * rag;
        if (d < 1) f[o] = Math.max(f[o], h + (1 - d) * 0.5);
      }
    }
    for (let i = 0; i < f.length; i++) f[i] += ragged[i] * 0.02;   // the bare rest fills in last, unevenly
    return f;
  };
  // lumps: domes that rise from nothing, so what is cut out of them at any height has a soft rim
  const lumps = (n, r0, r1, ragged) => {
    const f = new Float32Array(N * N);
    for (let i = 0; i < n; i++) {
      const cx = rnd() * N, cy = rnd() * N, t = rnd(), r = r0 + (r1 - r0) * t * t, h = (.3 + .7 * rnd()) * (.5 + .5 * t), k = .6 + .8 * rnd(), an = rnd() * Math.PI, ca = Math.cos(an), sa = Math.sin(an), R = Math.ceil(r * 2);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const o = ((Math.floor(cy + dy) + N) % N) * N + (Math.floor(cx + dx) + N) % N, d = 1 - Math.hypot((dx * ca + dy * sa) * k, (dy * ca - dx * sa) / k) / r - (ragged[o] - .5) * 1.6;
        if (d > 0) f[o] += h * d * d * (3 - 2 * Math.min(d, 1));
      }
    }
    for (let i = 0; i < f.length; i++) f[i] += ragged[i] * .8;
    return f;
  };
  const bytes = f => {   // equalise: value -> its rank
    const B = 4096, H = new Uint32Array(B + 1); let lo = Infinity, hi = -Infinity; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = (B - 1) / (hi - lo), q = v => ((v - lo) * k) | 0; for (const v of f) H[q(v) + 1]++;
    for (let i = 1; i <= B; i++) H[i] += H[i - 1];
    return v => (H[q(v)] + H[q(v) + 1]) / 2 / f.length * 255;
  };
  const rag = smooth([[32, 0.5], [64, 0.5]]), fine = spots(2600, 1.1, 3.4, 0.3, rag), clods = lumps(700, 3, 15, rag), film = smooth([[4, 0.45], [9, 0.3], [20, 0.17], [48, 0.08]]);
  const bF = bytes(fine), bC = bytes(clods), bS = bytes(film), d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { d[i * 4] = bF(fine[i]); d[i * 4 + 1] = bC(clods[i]); d[i * 4 + 2] = bS(film[i]); d[i * 4 + 3] = rnd() * 255; }
  tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

// The texture on whichever plane of the box (x, y, z) the surface faces most, gradients explicit (no mip seam where
// the plane changes). p: metres, n: unit normal, same frame. Leaves the pixel's size (texels of the fine layer) in grimePx.
export const GRIME_GLSL = /* glsl */`
uniform sampler2D uGrime; float grimePx;
vec4 grimeAt(vec3 p, vec3 n) {
  vec3 a = abs(n), X = dFdx(p), Y = dFdy(p); vec2 q, dx, dy;
  if (a.x >= a.y && a.x >= a.z) { q = p.zy; dx = X.zy; dy = Y.zy; }
  else if (a.z >= a.y) { q = p.xy + .31; dx = X.xy; dy = Y.xy; }
  else { q = p.xz + .57; dx = X.xz; dy = Y.xz; }
  q *= 1.25; dx *= 1.25; dy *= 1.25;
  grimePx = max(length(dx), length(dy)) * 1075.;
  return vec4(textureGrad(uGrime, q * 4.2 + .17, dx * 4.2, dy * 4.2).r, textureGrad(uGrime, q, dx, dy).gba);
}
// the fraction a of the surface where the layer's value v is highest; e: edge width (0.5: the average, spots under a pixel)
float cover(float v, float a, float e) { return smoothstep(1. - a - e, 1. - a + e, v) * clamp(a * 12., 0., 1.); }
`;

// Where the dirt lands on the body (car's model frame, ground at y 0, wheels at |z| 1.24): the wheels throw it back
// and up in fans that climb along the flanks; the wake lays it on the tail up to the wing; arches' lips, sills and the
// lower bumpers get the spray of the road; the bonnet, the roof and the glass line only get the dust that settles.
export const BODY_GRIME_GLSL = /* glsl */`
float grimeTone;
float thrown(vec3 p) {
  float low = 1. - smoothstep(.12, .6, p.y), side = smoothstep(.5, .72, abs(p.x));
  float tail = smoothstep(-1.2, -1.85, p.z) * (1. - smoothstep(.35, 1.5, p.y)), nose = smoothstep(1.6, 2., p.z) * (1. - smoothstep(.2, .75, p.y));
  vec2 b = vec2(1.24, -1.24) - p.z, top = .3 + .3 * b;   // metres behind the front / rear axle, the fan's upper edge there
  vec2 fan = smoothstep(vec2(.12), vec2(.4), b) * (1. - smoothstep(vec2(.6), vec2(1.8), b)) * (1. - smoothstep(top - .22, top + .24, vec2(p.y)));
  float lip = 1. - smoothstep(.34, .47, length(vec2(abs(p.z) - 1.24, p.y - .32)));
  float liner = (1. - smoothstep(.40, .47, length(vec2(abs(p.z) - 1.24, p.y - .32)))) * (1. - smoothstep(.70, .77, abs(p.x)));   // inside the arch: everything the wheel throws
  float mouth = smoothstep(1.9, 1.96, p.z) * (1. - smoothstep(.40, .52, abs(p.x) + .35 * (.5 - p.y))) * smoothstep(.19, .22, p.y) * (1. - smoothstep(.47, .5, p.y));   // the air intake is a hole behind a mesh: spray goes in
  return (low * .5 + tail * .85 + side * (max(fan.x, fan.y) * .75 + lip * .55) + nose * .35 + liner * 1.1) * (1. - mouth) - .03 * mouth;
}
// where it packs: in the arches and round their lips, along the sill, on the flank and bumper behind the wheels, on every
// ledge there
float packs(vec3 p, vec3 n) {
  float d = length(vec2(abs(p.z) - 1.24, p.y - .32)), side = smoothstep(.6, .74, abs(p.x)), up = smoothstep(.18, .4, p.y);
  vec2 b = vec2(1.24, -1.24) - p.z; vec2 behind = smoothstep(vec2(.3), vec2(.4), b) * (1. - smoothstep(vec2(.45), vec2(1.), b)) * (1. - smoothstep(vec2(.3), vec2(.62), vec2(p.y)));
  float lip = (1. - smoothstep(.39, .455, d)) * up, sill = side * (1. - smoothstep(.2, .33, p.y)), tail = smoothstep(-1.62, -1.86, p.z) * (1. - smoothstep(.3, .8, p.y));
  return lip * .85 + sill * .7 + side * max(behind.x, behind.y) * .75 + tail * (.4 + .5 * max(n.y, 0.));
}
// amount of dirt at p (0..1) for the car's overall uDirt. What a stage leaves is one continuous film, thin and see-through at
// the shoulder, nearly closed at the sill, drawn out along the car by the airflow (a stretched copy of the noise); fine
// droplets thicken its rim; thick matt cake lies only where it packs, higher in the middle than at its soft edge.
// grimeTone: the colour against uDirtCol (film to cake), with the light on the cake's relief: its slope along the car's height
// (its upper edges see the sky, the lower ones the ground), from the screen derivatives of the height.
float bodyGrime(vec3 p, vec3 n, float dirt) {
  vec4 g = grimeAt(p, n);
  float air = texture2D(uGrime, vec2((p.z + abs(p.x) * .8) * .17, p.y * .8 - abs(p.z) * .13)).b, snow = smoothstep(1.2, 1.5, uDirtW), far = smoothstep(.8, 4., grimePx);
  float a = dirt * max(thrown(p) * (.35 + 1.3 * air) + .04 + .12 * max(n.y, 0.) * n.y, .004) * (.85 + .3 * g.z) * (1. - .45 * snow);
  float film = 1. - exp(-3.2 * a);
  film += .7 * film * (1. - film) * (g.x - .5) * (1. - far);   // it is made of droplets
  float spray = cover(g.x, .38 * sqrt(a) * (1. - film) - .02, mix(.05, .5, far)) * .75;
  float h = -1.; if (p.y < .82) h = packs(p, n) * smoothstep(.02, .45, dirt) * (.65 + .7 * air) + ((g.y - .5) * .4 + (g.z - .5) * .15) * (1. - .7 * far) - .14 * (1. - snow);   // (nothing packs above the arches)
  float cake = smoothstep(.3, .62, h);
  vec2 dh = vec2(dFdx(h), dFdy(h)), dy = vec2(dFdx(p.y), dFdy(p.y));
  float slope = clamp(dot(dh, dy) / max(dot(dy, dy), 1e-8) * .01, -.35, .35) * cake * (1. - far);
  float dry = .94 + .16 * g.z, damp = uDirtW * (.8 + .3 * smoothstep(.3, .9, h) + .1 * g.a * (1. - far));
  grimeTone = mix(mix(dry, uDirtW * .85, (1. - snow) * spray * (1. - film)), damp, cake) * (1. - slope);
  return min(1. - (1. - film) * (1. - spray) * (1. - cake), .97);
}`;
