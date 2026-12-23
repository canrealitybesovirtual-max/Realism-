import * as THREE from 'three';
import type { CoatLook, Morph } from '../core/types';

/**
 * Coat colour. Every rat has its own uniform set; the programs are shared. The colour of a hair is decided at its root
 * (rest position on the skin), so patterns ride the body without swimming, and coloured hairs overlap white ones at an edge.
 */
export interface CoatUniforms {
  [k: string]: THREE.IUniform;
  uBase: THREE.IUniform<THREE.Color>; uUnder: THREE.IUniform<THREE.Color>; uTickCol: THREE.IUniform<THREE.Color>; uSkin: THREE.IUniform<THREE.Color>; uEye: THREE.IUniform<THREE.Color>;
  /** tick, hooded, berkshire, points */
  uCoat: THREE.IUniform<THREE.Vector4>;
  /** rex, grey, pink, albino */
  uAge: THREE.IUniform<THREE.Vector4>;
  /** x: pigment showing through a pup's skin 0..1 (some days before the hair), y: lids shut 0..1 */
  uPup: THREE.IUniform<THREE.Vector2>;
  /** pattern offset in noise space (xyz), share of the spine stripe that is broken (w) */
  uSeed: THREE.IUniform<THREE.Vector4>;
}

export function coatUniforms(): CoatUniforms {
  return {
    uBase: { value: new THREE.Color() }, uUnder: { value: new THREE.Color() }, uTickCol: { value: new THREE.Color() }, uSkin: { value: new THREE.Color() }, uEye: { value: new THREE.Color() },
    uCoat: { value: new THREE.Vector4() }, uAge: { value: new THREE.Vector4() }, uPup: { value: new THREE.Vector2() }, uSeed: { value: new THREE.Vector4() },
  };
}

const fract = (x: number) => x - Math.floor(x);

export function setCoat(u: CoatUniforms, c: CoatLook, m: Morph): void {
  u.uBase.value.fromArray(c.base); u.uUnder.value.fromArray(c.under); u.uTickCol.value.fromArray(c.tickColor); u.uSkin.value.fromArray(c.skin); u.uEye.value.fromArray(c.eye);
  u.uCoat.value.set(c.tick, c.hooded, c.berkshire, c.points);
  u.uAge.value.set(c.rex, m.grey, m.pink, c.albino ? 1 : 0);
  u.uPup.value.x = Math.min(1, Math.max(0, (m.ears - 0.305) / 0.06));
  // Himalayan and siamese pups are born pale all over; the cool parts darken over the first five weeks.
  if (c.points > 0) u.uBase.value.lerp(u.uUnder.value, 0.92 * (1 - THREE.MathUtils.smoothstep(m.ears, 0.62, 1)));
  const s = c.seed;
  u.uSeed.value.set(fract(s * 17.31), fract(s * 41.77), fract(s * 89.13), Math.max(0, fract(s * 7.93) * 1.6 - 0.6));
}

/** Declarations shared by skin and shells. Needs vRest, vRestN, vRegion, uNoise3. */
export const COAT_PARS = /* glsl */`
uniform vec3 uBase, uUnder, uTickCol, uSkin, uEye;
uniform vec4 uCoat; uniform vec2 uPup;
/** This spot's share of the light and dark locks of the coat, -1..1. */
float gLock = 0.0;
const vec3 WHITE_HAIR = vec3( 0.80, 0.765, 0.70 );
float lum3( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }

/**
 * Colour of a hair. h: 0 root .. 1 tip of the coat, r: four random numbers of this hair, m: the masks texel.
 * whole: 1 = the mean of the whole coat as seen from far away (no shells drawn).
 */
vec3 hairColour( float h, vec4 r, vec4 m, float whole ) {
  vec3 q = vRest + uSeed.xyz * 0.37;
  vec4 n1 = texture( uNoise3, q * 11.0 ), n2 = texture( uNoise3, q * 37.0 );
  float ragged = ( n2.x - 0.5 ) * 7.0 + ( r.x - 0.5 ) * 3.0;
  // ── pigment by place
  float belly = ( m.b - 0.5 ) * 40.0;                                   // mm inside the belly
  float pale = smoothstep( -9.0, 7.0, belly + ( n1.y - 0.5 ) * 8.0 );
  vec3 top = uBase, band = uTickCol;
  // Agouti: slate root, warm band, black tip; long guard hairs are dark all along.
  float dorsal = smoothstep( 0.2, 0.95, vRestN.y );
  float guard = step( 0.66 - 0.16 * dorsal, r.w );
  float tip = smoothstep( 0.70, 0.86, h + ( r.y - 0.5 ) * 0.22 );
  float bandAt = smoothstep( 0.30, 0.52, h + ( r.y - 0.5 ) * 0.15 ) * ( 1.0 - tip ) * ( 1.0 - guard );
  // Where a lock parts, the warm bands show; where it lies closed one sees the dark tips.
  float t = mix( bandAt * 0.95, 0.24 + 0.9 * ( r.y - 0.5 ), whole ) * ( 1.0 - 0.35 * dorsal ) + 0.44 * gLock;
  vec3 c = mix( top * mix( 1.0, 0.72, tip * uCoat.x * ( 1.0 - whole ) ), band, clamp( t, 0.0, 1.0 ) * min( 1.0, uCoat.x * 1.55 ) );
  c = mix( c, uUnder, pale * ( 1.0 - 0.10 * tip ) );
  // Roots are a shade greyer and, in pale coats, lighter than the tips.
  vec3 root = mix( c, vec3( lum3( c ) ), 0.45 ) * mix( 0.80, 1.0, lum3( uBase ) );
  c = mix( root, c, mix( smoothstep( 0.05, 0.6, h ), 1.0, whole ) );
  // Between the banded tips of an agouti coat the slate undercoat greys the whole.
  c = mix( c, vec3( lum3( c ) ), mix( 0.25, 0.42, whole ) * uCoat.x );
  // ── himalayan and siamese: pigment only where the skin is cool
  if ( uCoat.w > 0.0 ) {
    float p = smoothstep( 0.08, 1.0, vRegion.z + ( n2.y - 0.5 ) * 0.20 );
    float rump = ( 1.0 - uCoat.w ) * smoothstep( 0.03, -0.085, vRest.z + ( n1.x - 0.5 ) * 0.03 ) * smoothstep( -0.5, 0.7, vRestN.y );
    c = mix( uUnder, uBase, clamp( p * ( 0.9 + 0.1 * uCoat.w ) + rump, 0.0, 1.0 ) );
  }
  // ── white spotting
  float white = 0.0, soft = mix( 0.8, 1.8, whole ) + 3.5 * uAge.z;        // in bare skin the edge is a blur
  if ( uCoat.y > 0.0 ) {
    float hood = ( m.g - 0.5 ) * 40.0 + ( n1.x - 0.5 ) * 16.0 + ragged;
    // The stripe narrows, wanders and breaks behind the shoulders, differently in each rat.
    float along = texture( uNoise3, vec3( vRest.z * 7.0 + uSeed.x, uSeed.y, uSeed.z ) ).z;
    hood -= smoothstep( 0.0, -0.022, vRest.z ) * smoothstep( 0.66 - 0.22 * uSeed.w, 0.76 - 0.20 * uSeed.w, along ) * ( 2.0 + 15.0 * uSeed.w );
    white = uCoat.y * ( 1.0 - smoothstep( - soft, soft, hood ) );
  }
  if ( uCoat.z > 0.0 ) {
    // From a spot on the chest to the whole belly.
    float chest = 1.0 - smoothstep( 0.012, 0.034, distance( vRest, vec3( 0.0, 0.020, 0.032 ) ) );
    float b = belly + ( n1.x - 0.5 ) * 9.0 + ragged - mix( 24.0, 2.0, uCoat.z ) * ( 1.0 - 0.75 * chest );
    white = max( white, smoothstep( - soft, soft, b ) );
  }
  white = max( white, max( uCoat.y, step( 0.001, uCoat.z ) ) * smoothstep( 0.30, 0.62, vRegion.w + ( r.x - 0.5 ) * 0.3 ) );
  c = mix( c, WHITE_HAIR, white );
  // ── one hair is never quite the colour of the next, and a coat is mottled at the centimetre
  c *= 1.0 + ( r.z - 0.5 ) * 0.20 + ( n2.z - 0.5 ) * 0.16;
  // ── age: dark coats rust toward brown, grey hairs come in
  float g = uAge.y;
  c = mix( c, c * mix( vec3( 1.25, 1.0, 0.80 ), vec3( 1.06, 1.0, 0.92 ), min( 1.0, uCoat.x * 1.6 ) ) + vec3( 0.020, 0.013, 0.007 ), g * 0.85 );
  float grizzle = smoothstep( 0.10, 0.60, vShell.y );                     // on the short hair of the face only a shimmer
  c = mix( c, mix( c, vec3( 0.36, 0.34, 0.31 ), 0.32 + 0.22 * grizzle ), g * mix( step( 0.965 - 0.04 * grizzle, r.x ), 0.09, whole ) );
  return c;
}

/** Bare skin: ears, paws, tail, nose leather, and the whole body of a newborn. */
vec3 skinColour( vec4 m, float tone ) {
  float bare = uAge.z;
  vec3 pink = vec3( 0.80, 0.375, 0.315 );
  vec3 c = uSkin;
  c = mix( c, mix( pink, uSkin, 0.45 ), vRegion.x * 0.55 );              // blood shows through the thin ear
  c = mix( c, mix( vec3( 0.74, 0.33, 0.29 ), uSkin, 0.40 ), vRegion.y );
  if ( bare > 0.0 ) {
    // Newborns are red-pink and glassy; pigment gathers under the skin of the back some days before the hair is through.
    vec3 q = vRest + uSeed.xyz * 0.37;
    float flush = texture( uNoise3, q * 14.0 ).y;
    // Thin skin: blood gathers in the limbs, the muzzle and the folds; fine vessels run over the flanks.
    vec4 fold = texture( uNoise3, q * vec3( 20.0, 20.0, 78.0 ) );
    float vein = 1.0 - smoothstep( 0.0, 0.055, abs( texture( uNoise3, q * vec3( 31.0, 44.0, 31.0 ) ).z - 0.5 ) );
    vec3 raw = mix( vec3( 0.70, 0.245, 0.205 ), vec3( 0.80, 0.425, 0.355 ), flush * 0.65 + fold.w * 0.35 );
    raw = mix( raw, vec3( 0.66, 0.150, 0.135 ), 0.45 * max( vRegion.w, vRegion.z * 0.7 ) );
    raw = mix( raw, vec3( 0.60, 0.17, 0.20 ), 0.22 * vein );
    // The band of milk in the stomach of a well-fed pup.
    float milk = 1.0 - smoothstep( 0.006, 0.020, distance( vec3( vRest.x, vRest.y, vRest.z * 0.8 ), vec3( 0.022, 0.030, 0.002 ) ) );
    raw = mix( raw, vec3( 0.88, 0.74, 0.60 ), milk * 0.42 * smoothstep( 0.35, 1.0, bare ) );
    c = mix( c, raw, bare );
  }
  // The pattern is written in the skin before the hair is through.
  float early = uPup.x * ( 1.0 - smoothstep( 0.35, 0.9, uFur.w ) ) * ( 1.0 - m.r ) * ( 1.0 - vRegion.w );
  if ( early > 0.0 ) {
    vec3 ink = hairColour( 0.6, vec4( 0.5 ), m, 1.0 );
    float dark = 1.0 - smoothstep( 0.05, 0.75, lum3( ink ) );
    c = mix( c, mix( ink * 1.25 + 0.01, c, 0.22 * bare ), dark * early * ( 0.62 + 0.33 * smoothstep( -0.4, 0.6, vRestN.y ) ) );
  }
  return c * tone;
}
`;
