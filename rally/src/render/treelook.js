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

// hue: target colour at luminance 1; k: pull toward it; gain: brightness; trans: light let through; clump: value and
// hue drift; det: channel of the needle / leaf detail texture; tint: tree-to-tree spread (value, warm / cold hue, yellowing)
export const LEAF = {
  pine: { hue: [0.71, 1.2, 0.58], k: 0.95, gain: 1.72, trans: 0.22, clump: [0.2, 0.08], det: 0, tint: [0.22, 0.09, 0] },
  fir: { hue: [0.74, 1.22, 0.56], k: 0.65, gain: 1.2, trans: 0.2, clump: [0.2, 0.07], det: 1, tint: [0.24, 0.08, 0] },
  sapFir: { hue: [0.74, 1.22, 0.5], k: 0.65, gain: 0.75, trans: 0.3, clump: [0.1, 0.05], det: 1, tint: [0.2, 0.08, 0] },   // the other fir scan is ~1.6 x lighter
  birch: { hue: [0.77, 1.2, 0.46], k: 0.75, gain: 0.8, trans: 0.5, clump: [0.2, 0.1], det: 2, tint: [0.18, 0.09, 0.3] },
  snag: { hue: [1, 1, 1], k: 0, gain: 1, trans: 0, clump: [0, 0], det: 3, tint: [0.2, 0.06, 0] },
};
const mix = (a, b, t) => a + (b - a) * t, sat = x => Math.min(1, Math.max(0, x)), smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lum = c => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];

// ---------- leaf colour ----------
export const leafGradeGLSL = sp => { const g = LEAF[sp]; return `{ vec3 c_ = diffuseColor.rgb; float L_ = dot(c_, ${V(LUMA)}), tw_ = smoothstep(.16, .36, (c_.r - c_.g) / (c_.r + c_.g + 1e-4));
  diffuseColor.rgb = mix(c_, L_ * ${V(g.hue)}, ${g.k.toFixed(2)} * (1. - tw_)) * ${g.gain.toFixed(3)}; }`; };
export function leafGrade(sp, c) {
  const g = LEAF[sp], L = lum(c), k = g.k * (1 - smooth(0.16, 0.36, (c[0] - c[1]) / (c[0] + c[1] + 1e-4)));
  return c.map((x, i) => mix(x, L * g.hue[i], k) * g.gain);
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

// ---------- bark ----------
// plate: luminance of the bark texture's fissures and plates, whose contrast the scans' flat light lost.
// GLSL reads diffuseColor (the bark texture) and vTrH (m above the model's foot)
const BARK = {
  pine: { sat: 0.55, mul: [2.3, 2.2, 2.1], moss: 1.6, plate: [0.03, 0.055], upper: [4.5, 9] },
  fir: { sat: 0.45, mul: [1.9, 1.84, 1.8], moss: 1.6 },
  snag: { sat: 0.5, mul: [2.3, 2.3, 2.4], moss: 1.6, plate: [0.04, 0.072] },
  birch: { sat: 0.85, mul: [0.8, 0.8, 0.84], moss: 1.1 },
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

// The birch pack keeps the dark fissured bark of the trunk foot in the leaf atlas (a separate ring of triangles up to
// 1.9 m); it blends into the white trunk bark above instead of ending in a hard ring. isFoot: by its place in the atlas
export const isFoot = (u, v) => (u < 0.512 && v < 0.512) || (u > 0.436 && u < 0.96 && v > 0.512 && v < 0.96);
const WHITE = [0.5, 0.47, 0.38];
export const footGLSL = `diffuseColor.rgb = mix(diffuseColor.rgb, ${V(WHITE)} * (.55 + 1.6 * dot(diffuseColor.rgb, ${V(LUMA)})), smoothstep(.9, 1.7, vTrH) * .6);`;
export function footGrade(c, y) { const L = lum(c), k = smooth(0.9, 1.7, y) * 0.6; return c.map((x, i) => mix(x, WHITE[i] * (0.55 + 1.6 * L), k)); }

// The snow stages' birches: leafless in winter, their fine hanging twigs furred with hoar frost. The pack has only leaved
// sprays, so the leaves turn to frost and are cut to lace up close. lf_: 1 on a leaf
export const frostGLSL = 'if (uSnowCov > .5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .44, .48), .9 * lf_);';
const LACE = 'if (uSnowCov > .5) { vec2 q_ = vMapUv * 400.; diffuseColor.a *= 1. - .8 * lf_ * smoothstep(-.1, .25, sin(q_.x + 2. * sin(q_.y * .7)) * sin(q_.y * 1.1)) * (1. - smoothstep(.8, 2., fwidth(q_.x) + fwidth(q_.y))); }';

// ---------- rain and snow on trees ----------
// Rain: wet bark nearly black and glossy, wet leaves a little darker with a sheen. Snow lies in clumps on what faces the
// sky and is open to it, so dark needles show between and under the loads (never an even white coat).
//  U: { uSnowCov, uSnow, uWetV } uniforms; up: view-space normal the snow settles by; patch: clump noise -1..1; open: 0..1
export const SNOW_N = 'float treeSnowN(vec3 p) { return sin(p.x * 3.1 + p.y * 1.7 + 1.) * sin(p.z * 2.9 - p.y * 2.3) + .5 * sin(p.x * 6.3 - p.z * 5.1 + p.y * 4.7); }';
export function treeSnow(m, U, { bark = '0.', up = 'normal', patch = '0.', open = '1.' } = {}) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, U);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnowCov, uWetV;' + (/uniform float uSnow;/.test(s.fragmentShader) ? '' : ' uniform float uSnow;'))
      .replace('#include <lights_physical_fragment>', `{
        float cov = max(uSnowCov, uSnow), wv = uWetV * (1. - min(1., cov)), wb = ${bark};
        if (wv > .01) { diffuseColor.rgb *= 1. - wv * mix(.16, .5, wb); roughnessFactor = mix(roughnessFactor, mix(.5, .38, wb), wv * .6); }
        if (cov > .01) {
          float ud = dot(${up}, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)), sn = wb > .5 ? smoothstep(.25, .75, ud) * .92 : smoothstep(.1, .5, ud + .3 * (${patch})) * .85 * (${open});
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .85, .9), sn * cov);
        }
      }
      #include <lights_physical_fragment>`);
  };
  return m;
}

// ---------- leaf light ----------
// tlBark: 1 on bark (plain RE_Direct_Physical); tlSelf: share of the sun a crown lets through to this point where no
// shadow map can say so (impostors); tlTrans: see LEAF.trans
const PARS = 'float tlBark = 0., tlSelf = 1., tlTrans = 0.;\n';
const LIGHT = /* glsl */`
void RE_Direct_Leaf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  if ( tlBark > .5 ) { RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); return; }
  vec3 E = directLight.color * tlSelf;
  float nl = dot( geometryNormal, directLight.direction ), away = max( - dot( geometryViewDir, directLight.direction ), 0. );
  float front = max( ( nl + .25 ) / 1.25, 0. ), back = max( ( .35 - nl ) / 1.35, 0. );   // a spray holds leaves at many angles round its mean normal
  vec3 thru = material.diffuseColor * vec3( 1.2, 1.2, .6 ) * tlTrans * back * ( .5 + 2.2 * away * away * away );   // light through the leaf: yellower, strongest looking into the sun
  reflectedLight.directDiffuse += E * RECIPROCAL_PI * ( material.diffuseColor * front + thru );
  float nh = saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) ); nh *= nh; nh *= nh;
  reflectedLight.directSpecular += E * front * .012 * nh * nh * nh * nh;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
`;
// Adds the leaf light to a shader. The caller sets tlBark (and tlSelf) before the lights.
//  needles shade each other from the sky's reflection, which on dark needles read as grey dust: envSpec keeps a little
export function leafLight(s, trans, envSpec = 0.25) {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS)
    .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT)
    .replace('#include <lights_physical_fragment>', `tlTrans = ${trans} * (1. - .8 * min(uSnowCov, 1.));   // frosted twigs and loaded needles let little through\n#include <lights_physical_fragment>`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nif (tlBark < .5) reflectedLight.indirectSpecular *= ${envSpec.toFixed(2)};`);
}
// The leaf look of a model tier: clump drift (carried by the instance colour varying), species grade, leaf light.
// bark: vertex expression, 1 on bark (its instance tint is brightness only)
export function leafLook(s, sp, bark = '0.') {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSnowN;\n' + SNOW_N + clumpGLSL(sp))
    .replace('#include <color_vertex>', `#include <color_vertex>
      vSnowN = treeSnowN(position);
      #ifdef USE_INSTANCING_COLOR
      vColor = ${bark} > .5 ? vec3(dot(vColor, vec3(.333))) : vColor * treeClump(position);
      #endif`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSnowN;')
    .replace('#include <color_fragment>', `if (tlBark < .5) { ${sp === 'birch' ? 'float lf_ = 1. - smoothstep(.0, .2, (diffuseColor.r - diffuseColor.g) / (diffuseColor.r + diffuseColor.g + 1e-4));' : ''} ${leafGradeGLSL(sp)} ${sp === 'birch' ? frostGLSL + LACE : ''} }\n#include <color_fragment>`);
  leafLight(s, LEAF[sp].trans.toFixed(2));
}
