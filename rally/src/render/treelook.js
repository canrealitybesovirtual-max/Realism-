// One look for every tier of a tree (near model, mid LOD, impostor), so a tree keeps its colour and light when its
// tier changes. The colour functions exist twice, as GLSL for the models and as JS for the impostor bake
// (tools/bake_impostors.mjs): the atlases hold the graded colours, so a change here needs a new bake.
//
//  leaf grade   scanned / pack foliage textures pulled toward the reflectance of the real species (the pine scan is
//               brown, the birch pack a saturated green); twigs keep their own brown
//  clump        slow colour drift over a crown (sunlit yellow-green clumps, bluer deep ones), a function of the
//               model-space position only, so the baked impostor has the same clumps in the same places
//  bark         per species; Scots pine: grey-brown plates below, flaking orange above
//  leaf light   direct light on a spray of thin leaves: wrapped diffuse, light through the leaf when it is lit from
//               behind, a soft wax sheen; replaces RE_Direct, so it is shadowed and works for the car lamps too
const V = a => `vec3(${a.map(x => x.toFixed(4)).join(', ')})`;
const LUMA = [0.3, 0.59, 0.11];

// tw: how red a texel is where it counts as twig ((r - g) / (r + g)); hue: target colour at luminance 1; k: pull toward it; gain: brightness; trans: light let through; clump: value and
// hue drift; airy: share of the crown's own shade that light from all sides fills in again (thin, open crowns); det: channel of the needle / leaf detail texture; tint: tree-to-tree spread (value, warm / cold hue, yellowing)
const TW = [0.16, 0.36];
export const LEAF = {
  pine: { hue: [0.76, 1.17, 0.48], k: 0.85, gain: 2, tw: [0.2, 0.42], trans: 0.4, clump: [0.2, 0.1], det: 0, tint: [0.24, 0.13, 0] },
  fir: { hue: [0.8, 1.18, 0.42], k: 0.7, gain: 1.35, trans: 0.36, clump: [0.2, 0.1], det: 1, tint: [0.26, 0.15, 0] },
  sapFir: { hue: [0.84, 1.17, 0.4], k: 0.65, gain: 0.95, trans: 0.4, clump: [0.1, 0.06], det: 1, tint: [0.2, 0.1, 0] },   // the other fir scan is ~1.6 x lighter
  birch: { hue: [0.86, 1.14, 0.5], k: 0.8, gain: 0.66, trans: 0.3, airy: 0.4, clump: [0.16, 0.08], det: 2, tint: [0.16, 0.08, 0.2] },
  bare: { hue: [1, 1, 1], k: 0, gain: 1, trans: 0, clump: [0, 0], det: 3, tint: [0.18, 0.05, 0] },   // birches in winter: twigs only
  snag: { hue: [1, 1, 1], k: 0, gain: 1, trans: 0, clump: [0, 0], det: 3, tint: [0.2, 0.06, 0] },
};
const mix = (a, b, t) => a + (b - a) * t, sat = x => Math.min(1, Math.max(0, x)), smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lum = c => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];

// ---------- leaf colour ----------
// a place inside the crown (s: 1 open to the sky .. 0.3 deep): darker and browner, the needles there are old and thin
export const depthGLSL = (s, sp) => `{ float s_ = mix(${s}, 1., ${(LEAF[sp].airy || 0).toFixed(2)}); diffuseColor.rgb *= s_ * (.38 + .66 * s_) * mix(vec3(1.3, .98, .72), vec3(1.), s_); }`;
export const depthGrade = (c, s0, sp) => { const s = mix(s0, 1, LEAF[sp].airy || 0); return c.map((x, i) => x * s * (0.38 + 0.66 * s) * mix([1.3, 0.98, 0.72][i], 1, s)); };
// twigs, cones and dead needles stay dark: the gain is for the needles (it turned the twigs of the pine scan into tan smears)
const twigGain = g => Math.min(g.gain, 0.8);
export const leafGradeGLSL = sp => { const g = LEAF[sp]; return `{ vec3 c_ = diffuseColor.rgb; float L_ = dot(c_, ${V(LUMA)}), tw_ = smoothstep(${(g.tw || TW).join(', ')}, (c_.r - c_.g) / (c_.r + c_.g + 1e-4));
  diffuseColor.rgb = mix(c_, L_ * ${V(g.hue)}, ${g.k.toFixed(2)} * (1. - tw_)) * mix(${g.gain.toFixed(3)}, ${twigGain(g).toFixed(3)}, tw_); }`; };
export function leafGrade(sp, c) {
  const g = LEAF[sp], L = lum(c), tw = smooth(...(g.tw || TW), (c[0] - c[1]) / (c[0] + c[1] + 1e-4)), k = g.k * (1 - tw), q = mix(g.gain, twigGain(g), tw);
  return c.map((x, i) => mix(x, L * g.hue[i], k) * q);
}
const clumpGLSL = sp => { const [a, b] = LEAF[sp].clump; return `vec3 treeClump(vec3 p) {
  float n1 = sin(p.x * 1.9 + p.y * 2.6 + .7) * sin(p.z * 2.1 - p.y * 1.3 + 2.1), n2 = sin(p.x * .9 - p.y * 1.1 + 4.) * sin(p.z * 1.1 + p.y * .8 + 1.);
  float v = 1. + ${a.toFixed(3)} * n1, h = ${b.toFixed(3)} * n2; return v * vec3(1. + h, 1. + .35 * h, 1. - .8 * h); }`; };
export function clump(sp, x, y, z) {
  const [a, b] = LEAF[sp].clump, n1 = Math.sin(x * 1.9 + y * 2.6 + 0.7) * Math.sin(z * 2.1 - y * 1.3 + 2.1), n2 = Math.sin(x * 0.9 - y * 1.1 + 4) * Math.sin(z * 1.1 + y * 0.8 + 1);
  const v = 1 + a * n1, h = b * n2; return [v * (1 + h), v * (1 + 0.35 * h), v * (1 - 0.8 * h)];
}
// tree-to-tree tint (instance colour of every tier): from the position, so a tree keeps it in every chunk LOD
export function treeTint(sp, x, z, t, out, o) {
  const [v, h, y] = LEAF[sp].tint, H = Math.imul(Math.round(x * 4) ^ 0x3c6e, 73856093) ^ Math.imul(Math.round(z * 4) ^ 0x1b87, 19349663);
  const a = ((H >>> 3) & 1023) / 1023 * 2 - 1, b = ((H >>> 13) & 1023) / 1023 * 2 - 1, w = Math.max(0, ((H >>> 22) & 1023) / 1023 - 0.6) / 0.4 * y;   // some birches already turning
  const k = t * (1 + v * a);
  out[o] = k * (1 + h * b) * (1 + 0.75 * w); out[o + 1] = k * (1 + 0.25 * h * b) * (1 + 0.12 * w); out[o + 2] = k * (1 - h * b) * (1 - 0.55 * w);
}

// Shape: two trees of one model must not share an outline on the skyline, so above bumper height every tree is up to 15 %
// slimmer or broader and leans up to 3 % its own way (the trunk where a car can reach it keeps its place and radius).
// crownShape: lean (m per m of height, model xz), width; from the tree's place, as the tint
export const SHAPE_GLSL = 'vec3 crownShape(vec2 p) { p = mod(floor(p * 4. + .5), 289.); vec3 h = fract(sin(vec3(dot(p, vec2(12.9898, 78.233)), dot(p, vec2(39.346, 11.135)), dot(p, vec2(73.156, 52.235)))) * 4375.8545); return vec3((h.xy - .5) * .06, .85 + .3 * h.z); }';
export const SHAPE_VERT = `
  #ifdef USE_INSTANCING
  { vec3 cs = crownShape((modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xz); transformed.xz = transformed.xz * mix(1., cs.z, smoothstep(2., 5., transformed.y)) + cs.xy * max(transformed.y - 2., 0.); }
  #endif
`;

// ---------- bark ----------
// plate: luminance of the bark texture's fissures and plates, whose contrast the scans' flat light lost.
// GLSL reads diffuseColor (the bark texture) and vTrH (m above the model's foot)
const BARK = {
  pine: { sat: 0.55, mul: [2.3, 2.2, 2.1], moss: 1.6, plate: [0.03, 0.055], upper: [4.5, 9] },
  fir: { sat: 0.5, mul: [1.65, 1.6, 1.55], moss: 1.6 },
  snag: { sat: 0.5, mul: [2.3, 2.3, 2.4], moss: 1.6, plate: [0.04, 0.072] },
  birch: { sat: 0.4, mul: [1.22, 1.16, 1.07], moss: 0.12 },   // the pack's bark has yellow-green blotches: nearly all of that goes
};
const PLATE_LO = [0.13, 0.055, 0.024], PLATE_HI = [0.42, 0.19, 0.085], MOSS = [0.075, 0.085, 0.045];
export const barkGLSL = sp => { const b = BARK[sp]; return `{ float L = dot(diffuseColor.rgb, ${V(LUMA)}); vec3 b_ = mix(vec3(L), diffuseColor.rgb, ${b.sat.toFixed(2)}) * ${V(b.mul)}${b.plate ? ` * mix(.55, 1.4, smoothstep(${b.plate[0]}, ${b.plate[1]}, L))` : ''};
  ${b.upper ? `b_ = mix(b_, mix(${V(PLATE_LO)}, ${V(PLATE_HI)}, smoothstep(.02, .068, L)), .85 * smoothstep(${b.upper[0].toFixed(1)}, ${b.upper[1].toFixed(1)}, vTrH));   // thin flaking bark of the upper trunk and boughs` : ''}
  float moss = smoothstep(${b.moss.toFixed(1)}, .1, vTrH);   // foot of the trunk: moss, damp soil splash, darker
  diffuseColor.rgb = mix(b_, ${V(MOSS)} + L * .25, moss * .55) * mix(1., .7, moss); }`; };
export function barkGrade(sp, c, y) {
  const b = BARK[sp], L = lum(c), pl = b.plate ? mix(0.55, 1.4, smooth(b.plate[0], b.plate[1], L)) : 1, up = b.upper ? 0.85 * smooth(b.upper[0], b.upper[1], y) : 0, p = smooth(0.02, 0.068, L), moss = 1 - smooth(0.1, b.moss, y);
  return c.map((x, i) => mix(mix(mix(L, x, b.sat) * b.mul[i] * pl, mix(PLATE_LO[i], PLATE_HI[i], p), up), MOSS[i] + L * 0.25, moss * 0.55) * mix(1, 0.7, moss));
}

// Old birches are dark and rough at the foot. The pack keeps a picture of that bark in the leaf atlas (isFoot: by its place;
// its geometry is replaced by treetrunk.js birchFeet). It breaks up into the white bark plate by plate, fissures reaching
// highest, in uneven tongues. diffuseColor: the white bark; f_: the picture; u_, h_: place in it (h_ 0 at the ground, .49 at
// the top of the foot)
export const isFoot = (u, v) => (u < 0.512 && v < 0.512) || (u > 0.436 && u < 0.96 && v > 0.512 && v < 0.96);
const CRACK = [0.055, 0.05, 0.045], PLATE = [0.27, 0.255, 0.23];
export const footGLSL = `{ float L_ = dot(f_, ${V(LUMA)}), t_ = .05 * sin(25.13 * u_ + 1.) + .035 * sin(62.83 * u_ + 4.) + .02 * sin(138.2 * u_), m_ = smoothstep(0., .07, .17 + t_ - h_ + .42 * (.42 - smoothstep(.04, .4, L_)) + .25 * smoothstep(.1, .02, h_)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(${V(CRACK)}, ${V(PLATE)}, smoothstep(.02, .42, L_)), m_); }`;
export function footGrade(c, f, u, h) { const L = lum(f), t = 0.05 * Math.sin(25.13 * u + 1) + 0.035 * Math.sin(62.83 * u + 4) + 0.02 * Math.sin(138.2 * u), m = smooth(0, 0.07, 0.17 + t - h + 0.42 * (0.42 - smooth(0.04, 0.4, L)) + 0.25 * (1 - smooth(0.02, 0.1, h))), k = smooth(0.02, 0.42, L); return c.map((x, i) => mix(x, mix(CRACK[i], PLATE[i], k), m)); }

// ---------- rain and snow on trees ----------
// Rain: wet bark nearly black and glossy, wet leaves a little darker with a sheen.
// Snow on needles lies on whole boughs, never on single needles. Two things say how thick: `load`, per vertex (skyLoad: 1
// open to the sky, less with needle mass above it), and the height map in the alpha of the card's normal atlas (thick along
// the stem, lumpy, gone at the tips of the twigs). Their sum is the depth of a cushion: it fills the gaps between the
// needles, curves down to its rim (normal from the slope of the depth), is white on top and blue-grey in its own shade at the
// rim, where the needles stand out of it. From below nothing of it shows, and the needles that carry it are darker and greyer
// than in summer.
//  U: { uSnowCov, uSnow, uWetV } uniforms; bark: 1 on wood
export const SNOW_N = 'float treeSnowN(vec3 p) { return sin(p.x * 3.1 + p.y * 1.7 + 1.) * sin(p.z * 2.9 - p.y * 2.3) + .5 * sin(p.x * 6.3 - p.z * 5.1 + p.y * 4.7); }';
export const snowNoise = (x, y, z) => Math.sin(x * 3.1 + y * 1.7 + 1) * Math.sin(z * 2.9 - y * 2.3) + 0.5 * Math.sin(x * 6.3 - z * 5.1 + y * 4.7);
const PAD_LO = [0.42, 0.49, 0.62], PAD_HI = [0.86, 0.88, 0.91], COLD = [0.8, 0.82, 0.86];
// depth of the snow at a point of a card, 0 at its rim .. 1: load and noise of the place, height map h, ud: up component of
// the card's side that is seen
export const snowGLSL = 'float snowDepth(float load, float n, float h, float ud, float cov) { return (h + .5 * load + .1 * n - .76 - .6 * (1. - cov) + .3 * min(ud - .35, 0.) + min(ud, 0.)) / .42; }';
export const snowDepth = (load, n, h, ud) => (h + 0.5 * load + 0.1 * n - 0.82 + 0.3 * Math.min(ud - 0.35, 0) + Math.min(ud, 0)) / 0.42;   // snow stages: uSnowCov 0.9
export const snowCover = t => smooth(-0.12, 0.1, t);
// colour under a depth t of snow; a: coverage of the needles there (between them the snow reaches a little further)
export const snowGrade = (c, t, a) => { const l = lum(c), w = smooth(0, 1.3, t), k = snowOver(t, a); return c.map((x, i) => mix(mix(x, l, 0.31) * mix(1, COLD[i], 0.9), mix(PAD_LO[i], PAD_HI[i], w), k)); };
export const snowOver = (t, a) => smooth(0, 0.28, t + 0.25 * (1 - a));
// after the leaf's own colour is in diffuseColor
const PAD_FRAG = `if (tlBark < .5) pad_ = 0.;
  { float cov_ = min(1., max(uSnowCov, uSnow)); if (cov_ > .02) {
    vec3 w_ = cameraPosition - vViewPosition * mat3(viewMatrix);   // lumps of 20 to 40 cm: snow slides off and breaks, a bough carries a row of cushions, not a sheet
    float tN_ = texture2D(normalMap, vMapUv).a, la_ = w_.x * 9. + w_.z * 4. + 2. * sin(w_.z * 5.3 + w_.y * 3.), lump_ = sin(la_) * sin(w_.z * 10. - w_.x * 3. + 2. * sin(w_.x * 4.7 - w_.y * 2.)) + .4 * sin(w_.x * 23. - w_.z * 19. + w_.y * 9. + 2. * sin(la_));   // bent waves: straight ones cross to a net
   
    padT_ = .5 * lump_ - .08 + snowDepth(vLoad, vSnowN, tN_, dot(normalize(vNormal) * (dot(vNormal, vViewPosition) < 0. ? -1. : 1.), normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)), cov_);
    float t_ = .09 * (1. - exp(-1.4 * max(padT_ + (.62 - tN_) / .42, 0.))); padG_ = vec2(dFdx(t_), dFdy(t_));   // a cushion of 7 cm, its shape from the lumps alone: close by, the texels of the height map were a weave in the snow
    if (tlBark < .5) { pad_ = smoothstep(-.12, .1, padT_); padK_ = smoothstep(0., .28, padT_ + .25 * (1. - min(diffuseColor.a, 1.)));
      diffuseColor = vec4(mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, ${V(LUMA)})), .34 * cov_) * mix(vec3(1.), ${V(COLD)}, cov_), max(diffuseColor.a, pad_)); } } }`;
// load per vertex: needle area above it, from 0.2 to 2.5 m up and within ~0.4 m sideways, as light left over
export function skyLoad(pos, idx) {
  const C = 0.25, n = pos.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  const [NX, NY, NZ] = lo.map((l, k) => Math.floor((hi[k] - l) / C) + 3), F = new Float32Array(NX * NY * NZ), out = new Float32Array(n);   // columns with a border cell; F: area below each level
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], P = (k, i, j) => (pos[a + k] + (pos[b + k] - pos[a + k]) * i + (pos[c + k] - pos[a + k]) * j - lo[k]) / C;
    const area = Math.abs((pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) - (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a])) / 8;   // as seen from above, on 4 points
    for (const [i, j] of [[1 / 3, 1 / 3], [0.15, 0.15], [0.7, 0.15], [0.15, 0.7]]) F[((Math.floor(P(0, i, j)) + 1) * NZ + Math.floor(P(2, i, j)) + 1) * NY + Math.floor(P(1, i, j)) + 1] += area;
  }
  for (let i = 0; i < F.length; i++) if (i % NY) F[i] += F[i - 1];
  const at = (col, y) => { const Y = Math.min(NY - 1.001, y), y0 = Math.floor(Y); return F[col + y0] + (F[col + y0 + 1] - F[col + y0]) * (Y - y0); };
  for (let i = 0; i < n; i++) {
    const x = Math.floor((pos[i * 3] - lo[0]) / C) + 1, y = (pos[i * 3 + 1] - lo[1]) / C, z = Math.floor((pos[i * 3 + 2] - lo[2]) / C) + 1; let s = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = ((x + a) * NZ + z + b) * NY; if (q >= 0 && q < F.length) s += at(q, y + 10) - at(q, y + 0.8); }
    out[i] = s / (9 * C * C);
  }
  // cards count whole, gaps and overlaps too, and a near model has several times the card area of a far one: scaled so that
  // half of every model's needles keep 0.75 or more of the light, a bough carries the same snow at every distance
  const k = Math.min(0.5, 0.288 / Math.max(1e-3, Float32Array.from(out).sort()[n >> 1]));
  for (let i = 0; i < n; i++) out[i] = Math.exp(-k * out[i]);
  return out;
}
//  open: how much of the snow leaves without pads take; baked: the snow stage's cover is already in the colour (winter impostors)
export function treeSnow(m, U, { bark = '0.', up = 'normal', open = '1.', baked = false } = {}) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, U);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnowCov, uWetV; float pad_ = -1., padT_ = 0., padK_ = 0.; vec2 padG_ = vec2(0.);' + (/uniform float uSnow;/.test(s.fragmentShader) ? '' : ' uniform float uSnow;'))
      .replace('#include <lights_physical_fragment>', `{
        float cov = ${baked ? 'uSnow * (1. - min(1., uSnowCov))' : 'max(uSnowCov, uSnow)'}, wv = uWetV * (1. - min(1., max(uSnowCov, uSnow))), wb = ${bark};
        if (wv > .01) { diffuseColor.rgb *= 1. - wv * mix(.16, .5, wb); roughnessFactor = mix(roughnessFactor, mix(.5, .38, wb), wv * .6); }
        if (cov > .01) {
          vec3 up_ = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float ud = dot(mix(${up}, normalize(vNormal), .8 * wb), up_);   // on wood by its shape: the relief of the bark alone would only speckle it
          if (pad_ < -.5) diffuseColor.rgb = mix(diffuseColor.rgb, ${V(PAD_HI)}, smoothstep(.25, .75, ud) * mix(.75 * (${open}), .92, wb) * cov);
          #ifdef TREE_PADS
          vec3 dx_ = dFdx(vViewPosition), dy_ = dFdy(vViewPosition);
          if (padK_ > 0.) {   // the cushion's own normal: the card's, bent up, less the slope of the snow
            vec3 n_ = normalize(mix(normalize(vNormal) * faceDirection, up_, .65)), a_ = cross(dy_, n_), b_ = cross(n_, dx_); float d_ = dot(dx_, a_);
            n_ = normalize(abs(d_) * n_ + sign(d_) * (padG_.x * a_ + padG_.y * b_));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(${V(PAD_LO)}, ${V(PAD_HI)}, smoothstep(0., 1.3, padT_)), padK_); normal = normalize(mix(normal, n_, padK_));
          }
          #endif
        }
      }
      #include <lights_physical_fragment>`);
  };
  return m;
}

// ---------- leaf light ----------
// tlBark: 1 on bark (plain RE_Direct_Physical); tlSelf: share of the sun a crown lets through to this point where no
// shadow map can say so (impostors, the trunk of a fir among its boughs), reset before the car's lamps (lamps.js, TL_LEAF);
// tlTrans: see LEAF.trans
const PARS = '#define TL_LEAF\nfloat tlBark = 0., tlSelf = 1., tlTrans = 0.;\n';
const LIGHT = /* glsl */`
void RE_Direct_Leaf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  if ( tlBark > .5 ) { IncidentLight l = directLight; l.color *= tlSelf; RE_Direct_Physical( l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); return; }
  vec3 E = directLight.color * tlSelf;
  float nl = dot( geometryNormal, directLight.direction ), away = max( - dot( geometryViewDir, directLight.direction ), 0. );
  float front = max( ( nl + .25 ) / 1.25, 0. ), back = max( ( .35 - nl ) / 1.35, 0. );   // a spray holds leaves at many angles round its mean normal
  vec3 thru = material.diffuseColor * vec3( 1.12, 1.15, .65 ) * tlTrans * back * ( .6 + 1.3 * away * away * away );   // light through the leaf: yellower, strongest looking into the sun
  reflectedLight.directDiffuse += E * RECIPROCAL_PI * ( material.diffuseColor * front + thru );
  float nh = saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) ); nh *= nh; nh *= nh;
  reflectedLight.directSpecular += E * front * .012 * nh * nh * nh * nh;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
#define SUN_SEES tlBark < 0.5 || dot( geometryNormal, directLight.direction ) > 0.0   // (look.js) leaves take the sun from behind too
`;
// Adds the leaf light to a shader. The caller sets tlBark (and tlSelf) before the lights.
//  needles shade each other from the sky's reflection, which on dark needles read as grey dust: envSpec keeps a little
export function leafLight(s, trans, envSpec = 0.25) {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS)
    .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT)
    .replace('#include <lights_physical_fragment>', `tlTrans = ${trans} * (1. - .8 * min(uSnowCov, 1.)) * (1. - max(pad_, 0.));   // loaded needles let little through\n#include <lights_physical_fragment>`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nif (tlBark < .5) reflectedLight.indirectSpecular *= ${envSpec.toFixed(2)};`);
}
// The leaf look of a model tier: clump drift (carried by the instance colour varying), species grade, leaf light.
// bark: vertex expression, 1 on bark (its instance tint is brightness only)
// pads: snow lies in cushions on the needles (height map in the normal atlas); not on leaves and bare twigs
export function leafLook(s, sp, bark = '0.', pads = true) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float load; varying float vSnowN, vLoad;\n' + SNOW_N + clumpGLSL(sp))
    .replace('#include <color_vertex>', `#include <color_vertex>
      vSnowN = treeSnowN(position); vLoad = load;
      #ifdef USE_INSTANCING_COLOR
      vColor = ${bark} > .5 ? vec3(dot(vColor, vec3(.333))) : vColor * treeClump(position);
      #endif`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSnowN, vLoad;\n' + (pads ? '#define TREE_PADS\n' + snowGLSL : ''))
    .replace('#include <color_fragment>', `if (tlBark < .5) { ${leafGradeGLSL(sp)} }\n#include <color_fragment>\n${pads ? PAD_FRAG : ''}`);
  leafLight(s, LEAF[sp].trans.toFixed(2));
}
