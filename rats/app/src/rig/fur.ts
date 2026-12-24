import * as THREE from 'three';
import { BEND_VERT } from './folds';

/**
 * Fur geometry and light. The coat is a stack of shells grown out of the skinned, morphed body in the vertex shader. When fur is on,
 * the skin sinks by the same amount the outer shells rise, so the silhouette stays that of the scanned rat; `uFur.x` runs that
 * from 0 (plain body with a fur-like surface) to 1, which hands over between near and far without a jump.
 */
export interface FurUniforms {
  [k: string]: THREE.IUniform;
  /** x: 0..1 fur grown out, y: coat height m, z: how far a hair lies along the skin m, w: length factor of this rat */
  uFur: THREE.IUniform<THREE.Vector4>;
  /** x: hair spacing m, y: blend to the next coarser spacing, z: number of shells, w: density 0..1 */
  uHair: THREE.IUniform<THREE.Vector4>;
  /** Drag from motion plus gravity, in model space (unitless, about 0..1). */
  uSway: THREE.IUniform<THREE.Vector3>;
  /** Hand on the fur: xyz model space, w radius; direction of the stroke, w strength. */
  uTouch: THREE.IUniform<THREE.Vector4>;
  uTouchDir: THREE.IUniform<THREE.Vector4>;
  /** How much the ground below blocks the light: 1 standing, less when held. */
  uGround: THREE.IUniform<number>;
  /** 0 close .. 1 far: hairs merge into a soft pile once the coat is only a few pixels deep. */
  uSoft: THREE.IUniform<number>;
  /** Whisker length, short in pups. */
  uWhisk: THREE.IUniform<number>;
  /** 0: the whole coat has grown out, 1: only the hair along the outline. */
  uEdge: THREE.IUniform<number>;
  /** Limbs and head as rods in the room, two of these each: one end and the radius, the other end. They shade each other and the body. */
  uLimb: THREE.IUniform<Float32Array>;
}
/** Rods of uLimb. */
export const LIMBS = 13;
export function furUniforms(): FurUniforms {
  return {
    uFur: { value: new THREE.Vector4(0, 0.003, 0.0095, 1) },
    uHair: { value: new THREE.Vector4(0.0003, 0, 1, 1) },
    uSway: { value: new THREE.Vector3() },
    uTouch: { value: new THREE.Vector4(0, 0, 0, 0.01) },
    uTouchDir: { value: new THREE.Vector4(0, 0, -1, 0) },
    uGround: { value: 1 },
    uWhisk: { value: 1 },
    uSoft: { value: 0 },
    uEdge: { value: 0 },
    uLimb: { value: new Float32Array(LIMBS * 8) },
  };
}

/** Hair spacing at the skin when seen close, metres. */
const HAIR = 0.00016;
/** Hairs stand a good pixel apart whatever the distance: thicker ones look like bristles, finer ones would only shimmer. ppm = pixels per metre. */
export function spaceHairs(u: FurUniforms, ppm: number): void {
  const step = Math.max(0, Math.log2(1.3 / ppm / HAIR)),
    k = Math.floor(step);
  u.uHair.value.x = HAIR * 2 ** k;
  u.uHair.value.y = step - k;
}

/** White noise (hair by hair) and a smooth tiling volume (clumps, mottling), made once. */
export function noiseTextures(): { hash: THREE.DataTexture; smooth: THREE.Data3DTexture } {
  let s = 0x9e3779b9;
  const rnd = () => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d);
    s = Math.imul(s ^ (s >>> 12), 0x297a2d39);
    s ^= s >>> 15;
    s = (s + 0x6d2b79f5) | 0;
    return (s >>> 0) / 4294967296;
  };
  const h = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < h.length; i++) h[i] = (rnd() * 256) | 0;
  const hash = new THREE.DataTexture(h, 256, 256, THREE.RGBAFormat);
  hash.minFilter = hash.magFilter = THREE.NearestFilter;
  hash.wrapS = hash.wrapT = THREE.RepeatWrapping;
  hash.needsUpdate = true;
  // Two octaves of value noise on a 32-cube, stretched to fill 0..1.
  const n = 32,
    d = new Uint8Array(n * n * n * 4),
    f = new Float32Array(n * n * n),
    low = new Uint8Array(n),
    high = new Uint8Array(n),
    way = new Float64Array(n);
  const ease = (t: number) => t * t * (3 - 2 * t),
    mix = (a: number, b: number, t: number) => a + (b - a) * t;
  for (let c = 0; c < 4; c++) {
    f.fill(0);
    for (const [g, amp] of [
      [8, 1],
      [16, 0.5],
    ] as const) {
      const lat = new Float32Array(g * g * g);
      for (let i = 0; i < lat.length; i++) lat[i] = rnd();
      // The same for every row: the lattice points on both sides, and how far it is from one to the other.
      for (let i = 0; i < n; i++) {
        const at = (i * g) / n;
        low[i] = at | 0;
        high[i] = (low[i] + 1) % g;
        way[i] = ease(at - low[i]);
      }
      for (let z = 0, i = 0; z < n; z++)
        for (let y = 0; y < n; y++) {
          const a = (low[z] * g + low[y]) * g,
            b = (low[z] * g + high[y]) * g,
            c = (high[z] * g + low[y]) * g,
            d = (high[z] * g + high[y]) * g;
          for (let x = 0; x < n; x++, i++) {
            const p = low[x],
              q = high[x],
              u = way[x];
            const near = mix(mix(lat[a + p], lat[a + q], u), mix(lat[b + p], lat[b + q], u), way[y]),
              far = mix(mix(lat[c + p], lat[c + q], u), mix(lat[d + p], lat[d + q], u), way[y]);
            f[i] += amp * mix(near, far, way[z]);
          }
        }
    }
    let lo = 9,
      hi = -9;
    for (const v of f) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (let i = 0; i < f.length; i++) d[i * 4 + c] = Math.round(((f[i] - lo) / (hi - lo)) * 255);
  }
  const smooth = new THREE.Data3DTexture(d, n, n, n);
  smooth.format = THREE.RGBAFormat;
  smooth.minFilter = smooth.magFilter = THREE.LinearFilter;
  smooth.wrapS = smooth.wrapT = smooth.wrapR = THREE.RepeatWrapping;
  smooth.unpackAlignment = 1;
  smooth.needsUpdate = true;
  return { hash, smooth };
}

/** Vertex side, shared by the skin (SHELLS undefined), the shells and the shadow caster (FUR_DEPTH). */
export const FUR_VERT_PARS = /* glsl */ `
attribute vec4 lie, along, beside;
uniform vec4 uFur, uHair, uTouch, uTouchDir, uAge;
uniform vec3 uSway; uniform float uEdge;
uniform vec4 uEyeAt;
#ifndef FUR_DEPTH
  uniform vec3 uPup;
  attribute vec4 region, form;
  uniform highp sampler3D uNoise3;
  varying vec3 vRest, vRestN, vHairT;
  varying vec4 vRestLie, vRegion, vForm, vShell;      // w of the lie: share grown out here; vShell: h, length 0..1, press, height above the ground
  varying vec2 vSkinUv;
#endif
`;
/** After three's skinning: `transformed` and `objectNormal` are in model space. */
export const FUR_VERT = /* glsl */ `
{
  ${BEND_VERT}
  float len = lie.w * uFur.w * part;
  vec3 toHand = transformed - uTouch.xyz;
  float press = uTouchDir.w * exp( - dot( toHand, toHand ) / ( uTouch.w * uTouch.w ) );
  float rexy = uAge.x;
  #ifndef FUR_DEPTH
    // Rex hair does not agree on a direction: tufts turn this way and that.
    vec3 tuft = texture( uNoise3, position * 60.0 ).xyz - 0.5;
    fD += tuft * ( 0.16 + 2.6 * rexy );
  #endif
  // Hands comb the hair their way and press it flat; motion drags it back.
  fD = mix( fD, uTouchDir.xyz, press * 0.85 ) + uSway * ( 1.0 - press );
  fD = fD - fN * dot( fD, fN );
  fD /= length( fD ) + 1e-4;
  #ifdef FUR_DEPTH
    float grown = uFur.x * ( 1.0 - uEdge );
  #else
    // With hair along the outline only, the side turned to the eye keeps its drawn-on coat and its place; there the shells lie below the skin.
    float facing = dot( normalize( normalMatrix * fN ), normalize( - ( modelViewMatrix * vec4( transformed, 1.0 ) ).xyz ) );
    float grown = uFur.x * ( 1.0 - uEdge * smoothstep( 0.22, 0.74, facing ) );
  #endif
  float H = len * uFur.y * ( 1.0 + 1.45 * rexy ) * ( 1.0 - 0.72 * press ) * grown;
  float T = len * uFur.z * ( 1.0 - 0.45 * rexy ) * grown;
  #ifdef SHELLS
    float h = 1.0 - ( float( gl_InstanceID ) + 0.5 ) / uHair.z;
    transformed += fN * H * ( h * ( 1.40 - 0.40 * h ) - 0.52 ) + fD * T * h * ( 0.55 + 0.45 * h );
    transformed -= fN * 0.0012 * uEdge * ( 1.0 - min( 1.0, grown * 3.0 ) );
  #else
    float h = 0.0;
    // Well under the lowest shell: that is a coarser mesh and would otherwise dip through the skin, in a fold or while the coat fades in.
    // Not beside the eye, or the ball would come through behind the lid.
    float deep = smoothstep( 0.0005, 0.0060, distance( vec3( abs( position.x ), position.yz ), uEyeAt.xyz ) - uEyeAt.w );
    transformed -= fN * ( H * mix( 0.45, 0.80, deep ) + 0.0008 * deep * min( 1.0, len * 6.0 ) * min( 1.0, grown * 6.0 ) );
    #ifdef FUR_DEPTH
      transformed -= fN * H * 0.30;
    #endif
  #endif
  #ifndef FUR_DEPTH
    transformedNormal = normalMatrix * fN; vNormal = normalize( transformedNormal );
    float lean = mix( T, uFur.z, 1.0 - grown ), up = mix( H, uFur.y, 1.0 - grown );
    vec3 hairT = normalize( fN * up * ( 1.40 - 0.80 * h ) * 0.8 + fD * lean * ( 0.55 + 0.9 * h ) + fN * 1e-6 );
    vHairT = normalize( normalMatrix * hairT );
    vRest = position; vRestN = normal; vRestLie = vec4( lie.xyz, grown ); vRegion = region; vForm = form; vSkinUv = uv;
    vShell = vec4( h, len, press, transformed.y );
    #if ! defined( SHELLS ) && defined( USE_SKINNING )
      // There is no hair in the ear: here this is the way its cup opens.
      vec3 opens = normalMatrix * mat3( skinMatrix ) * vec3( sign( position.x ) * 0.76, 0.0, 0.65 );
      vHairT = normalize( mix( vHairT, normalize( opens ), smoothstep( 0.4, 0.8, region.x ) ) );
      // Until a pup's eyes open its lids are one smooth skin over the ball, without a slit.
      vec3 eyeC = vec3( sign( position.x ) * uEyeAt.x, uEyeAt.yz );
      float sealed = uPup.z * ( 1.0 - smoothstep( 0.0003, 0.0034, distance( position, eyeC ) - uEyeAt.w ) );
      if ( sealed > 0.0 ) vNormal = normalize( mix( vNormal, normalMatrix * normalize( transformed - ( skinMatrix * vec4( eyeC, 1.0 ) ).xyz ), sealed ) );
    #endif
  #endif
}
`;

export const FUR_FRAG_PARS = /* glsl */ `
uniform vec4 uFur, uHair, uAge, uSeed;
uniform float uGround, uSoft, uEdge;
uniform highp sampler2D uHash;
uniform highp sampler3D uNoise3;
varying vec3 vRest, vRestN, vHairT;
varying vec4 vRestLie, vRegion, vForm, vShell;
varying vec2 vSkinUv;

/** The smooth noise at p. It has one size only, and is asked for it: a look whose size has to be found out is always done on Windows, whatever
 *  condition it stands in. */
vec4 uneven( vec3 p ) { return textureLod( uNoise3, p, 0.0 ); }
/** Where a moulting or double rex coat is thin: patches a centimetre or two wide with frayed edges, 0..1. */
float thinness() {
  return uneven( vRest * 9.0 + uSeed.xyz ).w * 0.75 + uneven( vRest * 41.0 + uSeed.yzx ).w * 0.25;
}
/** How much farther out on its hair than the shell this grain of the picture was taken. */
float gOn;
/** Hair roots on one grid: returns the coverage of this fragment at height h, and the four numbers of the hair that covers it. */
float strand( vec2 q, vec2 dir, float cell, float h, float slide, float keep, float footprint, float seed, inout vec4 who, inout float best ) {
  vec2 g = q / cell + seed * 17.0;
  vec4 r = texelFetch( uHash, ivec2( floor( g ) ) & 255, 0 );
  vec2 d = fract( g ) - 0.5 - ( r.xy - 0.5 ) * 0.56;
  // A hair that leans is cut by the shell in a long ellipse, long enough to meet the cut of the next shell: gaps would turn it into dots.
  float a = dot( d, dir ), b = dot( d, vec2( - dir.y, dir.x ) );
  float reach = ( r.w > 0.80 ? mix( 0.82, 1.0, r.z ) : mix( 0.40, 0.86, r.z ) ) * keep;
  float thin = 1.0 - h / max( reach, 1e-3 );
  if ( thin <= 0.0 ) return 0.0;
  float w = ( 0.225 + 0.10 * uSoft ) * sqrt( min( 1.0, thin * 1.6 ) );
  float e = length( vec2( a * min( 0.34, w * cell / slide ), b ) );
  float cover = clamp( ( w - e ) / footprint + 0.5, 0.0, 1.0 );
  if ( cover > best ) { best = cover; who = r; }
  return cover;
}
/** Coverage of the coat at this fragment, 0..1. Three spacings overlap; the finest fades as the rat gets farther away. */
float coatStrands( float h, out vec4 who ) {
  who = vec4( 0.5 ); float best = 0.0;
  vec3 an = abs( vRestN );
  vec3 clump = uneven( vRest * 34.0 ).xyz - 0.5, fine = uneven( vRest * 130.0 ).yzx - 0.5;
  vec3 p = vRest + ( clump * mix( 0.0016, 0.0034, uAge.x ) + fine * 0.00034 ) * h;
  // Rex hair is waved: neighbouring hairs swing together, a full turn and more from root to tip.
  if ( uAge.x > 0.0 ) p += ( uneven( vRest * 75.0 + vec3( 0.0, 0.0, h * 0.55 ) ).zxy - 0.5 ) * 0.0034 * uAge.x * h;
  vec2 q, d;
  if ( an.y > an.x && an.y > an.z ) { q = p.xz; d = vRestLie.xz; } else if ( an.x > an.z ) { q = p.zy; d = vRestLie.zy; } else { q = p.xy; d = vRestLie.xy; }
  d /= length( d ) + 1e-4;
  float c = uHair.x, f = uHair.y, k = uHair.w;
  // Short hair (face, legs) is fine hair: the wide spacings are for the long coat only.
  float coarse = smoothstep( 0.16, 0.62, vShell.y );
  // Each spacing is turned its own way, so no rows of roots show where hair points at the eye.
  const mat2 R1 = mat2( 0.921, 0.389, -0.389, 0.921 ), R2 = mat2( 0.565, 0.825, -0.825, 0.565 ), R3 = mat2( 0.208, 0.978, -0.978, 0.208 );
  // Half the way the hair goes sideways from one shell to the next, and some more.
  float slide = 0.62 * uFur.z * vShell.y * ( 0.55 + 0.9 * h ) / uHair.z + 1e-6;
  // Every grain of the picture looks a little before or behind its shell, or a hair would be a string of beads.
  float grain = texelFetch( uHash, ivec2( floor( q / ( c * 0.41 ) ) ) & 255, 0 ).z - 0.5;
  gOn = grain / uHair.z; h += gOn; q += d * grain * slide * 1.6;
  float a = strand( R2 * q, R2 * d, c * 2.0, h, slide, k * mix( f, 1.0, coarse ), 0.30, 1.37, who, best ), wide = f * coarse;
  if ( wide < 0.98 ) a = max( a, strand( R1 * q, R1 * d, c, h, slide, k * ( 1.0 - wide ), 0.40, 0.0, who, best ) );
  if ( wide > 0.02 ) a = max( a, strand( R3 * q, R3 * d, c * 4.0, h, slide, k * wide, 0.28, 2.71, who, best ) );
  return a;
}
/**
 * The same coat without shells: noise smeared along the lie of the hair (so it follows every turn of the coat), 0..1 light and dark.
 * who: four such numbers, as every hair of the shells has them.
 */
float coatStrokes( out vec4 who ) {
  // Turned out of the axes of the body, or the grid of the noise would show as knitting.
  const mat3 A = mat3( 0.36, 0.48, - 0.8, - 0.8, 0.6, 0.0, 0.48, 0.64, 0.6 );
  float cell = uHair.x * 1.1;
  // Steps no longer than the grain of the noise, or its dashes would repeat along the hair like corduroy.
  vec3 at = A * vRest, along = A * vRestLie.xyz * cell * 0.9;
  vec4 a = vec4( 0.0 ), b = vec4( 0.0 );
  for ( int i = 0; i < 7; i ++ ) {
    float way = float( i ) - 3.0;
    a += uneven( ( at + along * way ) / ( 9.0 * cell ) );
    b += uneven( ( at + along * 2.0 * way ).yzx / ( 18.0 * cell ) );
  }
  // The fine strokes give way to the wider ones as they shrink below a pixel. Averages crowd round the middle: spread them again.
  who = clamp( ( mix( a, b, uHair.y ) / 7.0 - 0.5 ) * 3.0 + 0.5, 0.0, 1.0 );
  return who.z * 0.84;
}
`;

/**
 * Light. Hair: a wide wrapped body colour, a white highlight shifted toward the root, a second coloured one toward the tip, and light
 * passing through toward the eye at the rim. Skin: GGX with a red-bleeding wrap; thin ears let the light behind them through.
 */
export const FUR_LIGHT_PARS = /* glsl */ `
#define LIMBS ${LIMBS}
float gFur, gThin, gHairAo, gGloss, gCup = 0.0; vec3 gT, gAround;
uniform vec4 uLimb[ LIMBS * 2 ];
/** The fragment in the room, and the share of the room's light its own limbs and head leave it. */
vec3 gAt; float gOpen;
float limbOpen( vec3 n ) {
  float open = 1.0;
  for ( int i = 0; i < LIMBS; i ++ ) {
    vec4 a = uLimb[ i * 2 ]; if ( a.w <= 0.0 ) break;
    vec3 along = uLimb[ i * 2 + 1 ].xyz - a.xyz, p = a.xyz - gAt;
    float s = dot( along, along ); vec3 v = p + along * clamp( - dot( p, along ) / s, 0.0, 1.0 );
    float q = dot( v, v ); if ( q > a.w * a.w * 36.0 ) continue;
    // A rod: its share of the sky falls with the distance, beyond its own length with the square of it.
    float far = max( sqrt( q ), a.w );
    open *= 1.0 - 0.86 * clamp( dot( n, v ) * inversesqrt( q ) * a.w / far, 0.0, 1.0 ) * sqrt( s / ( s + 3.0 * q ) );
  }
  return open;
}
/** The same rods before a wide lamp in direction l: the shadow is dark where it starts and gone a few widths on. */
float limbShadow( vec3 l ) {
  float lit = 1.0;
  for ( int i = 0; i < LIMBS; i ++ ) {
    vec4 a = uLimb[ i * 2 ]; if ( a.w <= 0.0 ) break;
    vec3 along = uLimb[ i * 2 + 1 ].xyz - a.xyz, o = gAt - a.xyz;
    float al = dot( along, l ), ol = dot( o, l );
    float s = clamp( ( dot( o, along ) - ol * al ) / max( dot( along, along ) - al * al, 1e-8 ), 0.0, 1.0 ), t = s * al - ol;
    if ( t <= 0.0 ) continue;
    vec3 off = o + l * t - along * s; float d = dot( off, off ), r = a.w, edge = r * 0.35 + t * 0.4;
    if ( d >= ( r * 0.8 + edge ) * ( r * 0.8 + edge ) ) continue;
    float dark = 1.0 - smoothstep( - 1.0, 1.0, ( sqrt( d ) - r * 0.8 ) / edge );
    lit *= 1.0 - 0.8 * dark * smoothstep( 0.2 * r, r, t ) * r / ( r + 0.35 * t );
  }
  return lit;
}
/** Share of the light that comes through a thin ear: warm, but a rat's ear is no lampshade. */
const vec3 THROUGH = vec3( 0.20, 0.115, 0.095 );
/**
 * How light a coat is, as far as its shine goes. Between dark hairs what is mirrored inward is swallowed, so a black coat has narrow glints
 * and stays black beside them; between pale hairs it finds its way out again as a soft sheen.
 */
float paleness( vec3 a ) { return smoothstep( 0.02, 0.16, a.g ); }
float lobe( float x, float b ) { return exp( - x * x / ( 2.0 * b * b ) ) / ( 2.5066 * b ); }
/** Light bounces on between pale hairs: the gaps of a white coat are hardly darker than its tips, those of a black one stay dark (Jimenez 2016). */
vec3 hairFill( vec3 a ) {
  float o = min( gHairAo, 1.0 );
  vec3 many = ( ( o * ( 2.0404 * a - 0.3324 ) - 4.7951 * a + 0.6417 ) * o + 2.7552 * a + 0.6903 ) * o;
  return max( vec3( o ), many ) * max( gHairAo, 1.0 );
}

void RE_Direct_Rat(
  const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir,
  const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction, V = geometryViewDir, C = directLight.color;
  if ( C.g <= 0.0 && C.r <= 0.0 ) return;
  C *= limbShadow( transformNormalByInverseViewMatrix( L, viewMatrix ) );
  float nl = dot( geometryNormal, L );
  vec3 albedo = max( material.diffuseContribution, vec3( 0.0 ) );
  if ( gFur > 0.001 ) {
    float tl = dot( gT, L ), tv = dot( gT, V ), sl = sqrt( max( 1e-4, 1.0 - tl * tl ) ), sv = sqrt( max( 1e-4, 1.0 - tv * tv ) );
    float turn = 0.30 + 0.20 * albedo.g, wrap = clamp( ( nl + turn ) / ( 1.0 + turn ), 0.0, 1.0 );
    wrap *= wrap * 0.4 + 0.6;
    reflectedLight.directDiffuse += gFur * hairFill( albedo ) * C * albedo * RECIPROCAL_PI * wrap * mix( 1.0, sl, 0.55 ) * 1.05;
    float cp = clamp( ( dot( L, V ) - tl * tv ) / ( sl * sv ), - 1.0, 1.0 ), half_ = sqrt( 0.5 + 0.5 * cp ), th = 0.5 * ( tl + tv );
    float fr = 0.046 + 0.954 * pow( 1.0 - clamp( sl * half_, 0.0, 1.0 ), 5.0 );
    float gate = smoothstep( - 0.25, 0.35, nl );
    float pale = paleness( albedo );
    vec3 tint = pow( albedo + 1e-4, vec3( 0.62 ) );
    vec3 s = mix( vec3( 1.0 ), tint / ( max( tint.r, max( tint.g, tint.b ) ) + 1e-4 ), 0.45 ) * lobe( th + 0.07, mix( 0.08, 0.13, pale ) ) * mix( 0.4, 1.0, pale ) * half_ * fr * 0.19;
    s += tint * lobe( th - 0.14, 0.24 ) * ( 0.35 + 0.65 * half_ ) * 0.015;
    float rim = 1.0 - clamp( dot( geometryNormal, V ), 0.0, 1.0 );
    vec3 through = tint * pow( clamp( 0.5 - 0.5 * dot( L, V ), 0.0, 1.0 ), 5.0 ) * rim * rim * 0.42;
    reflectedLight.directSpecular += gFur * C * sl * ( s * gGloss * gate * mix( 0.35, 1.0, gHairAo ) + through );
  }
  if ( gFur < 0.999 ) {
    float k = 1.0 - gFur;
    vec3 w = mix( vec3( 0.30, 0.10, 0.07 ), vec3( 0.22, 0.13, 0.11 ), gThin );   // blood reddens the edge of the shade; a thin ear has no depth for it
    vec3 soft = max( vec3( 0.0 ), ( nl + w ) / ( ( 1.0 + w ) * ( 1.0 + w ) ) );
    // Down in the cup of the ear only light from in front of it arrives; the shadow of the room's lamps is too soft to know that.
    float cup = gCup > 0.0 ? mix( 1.0, smoothstep( gCup - 0.6, gCup, dot( gT, L ) ), min( 1.0, gCup * 4.0 ) ) : 1.0;
    soft *= cup;
    soft += gThin * THROUGH * clamp( 0.15 - nl, 0.0, 1.0 );
    reflectedLight.directDiffuse += k * C * albedo * RECIPROCAL_PI * soft;
    reflectedLight.directSpecular += k * C * cup * max( nl, 0.0 ) * BRDF_GGX( L, V, geometryNormal, material );
  }
}
/**
 * Hair mirrors the whole ring of the room round it, faintly, and strongly at its edge: without that a black coat is a hole in the picture.
 * What it mirrors comes from all sides, so the side turned from the lamp has nearly as much of it.
 */
float ringSheen( vec3 n, vec3 v, float pale ) {
  float tv = dot( gT, v ), rim = 1.0 - clamp( dot( n, v ), 0.0, 1.0 );
  return sqrt( max( 0.0, 1.0 - tv * tv ) ) * ( mix( 0.015, 0.065, pale ) + 0.13 * rim * rim * rim ) * gGloss * sqrt( max( gHairAo, 0.0 ) );
}
void RE_IndirectDiffuse_Rat(
  const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir,
  const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float rim = 1.0 - clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
  vec3 a = max( material.diffuseContribution, vec3( 0.0 ) );
  // Seen along the skin the lit tips stack up: fur is lighter at its edge.
  a += gFur * ( sqrt( a ) * 0.07 + 0.002 ) * rim * rim * rim;
  // The down on an ear does the same.
  a += gThin * 0.10 * rim * rim * rim;
  reflectedLight.indirectDiffuse += gOpen * irradiance * a * RECIPROCAL_PI * mix( vec3( 1.0 ), hairFill( a ), gFur );
  reflectedLight.indirectSpecular += gOpen * gFur * 0.80 * gAround * RECIPROCAL_PI * ringSheen( geometryNormal, geometryViewDir, paleness( material.diffuseContribution ) );
}
void RE_IndirectSpecular_Rat(
  const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition,
  const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material,
  inout ReflectedLight reflectedLight ) {
  vec3 f = material.specularColor * material.dfg.x + material.specularF90 * material.dfg.y;
  reflectedLight.indirectSpecular += gOpen * radiance * mix( f, vec3( 0.55 * ringSheen( geometryNormal, geometryViewDir, paleness( material.diffuseContribution ) ) ), gFur );
  // Only without the room's probe grid (portraits): diffuse light from the environment map.
  reflectedLight.indirectDiffuse += gOpen * irradiance * material.diffuseContribution * RECIPROCAL_PI * mix( vec3( 1.0 ),
    hairFill( material.diffuseContribution ), gFur );
}
// Light wraps round hair and shines through ears: it counts from behind as well.
#undef FACES
#define FACES( l ) true
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Rat
#define RE_IndirectDiffuse RE_IndirectDiffuse_Rat
#define RE_IndirectSpecular RE_IndirectSpecular_Rat
`;
