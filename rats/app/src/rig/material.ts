import * as THREE from 'three';
import { COAT_PARS, coatUniforms, type CoatUniforms } from './coat';
import { FUR_FRAG_PARS, FUR_LIGHT_PARS, FUR_VERT, FUR_VERT_PARS, furUniforms, type FurUniforms } from './fur';

/** Uniforms every rat shares. */
export interface SharedUniforms {
  [k: string]: THREE.IUniform;
  uDetail: THREE.IUniform<THREE.Texture | null>;
  uMasks: THREE.IUniform<THREE.Texture | null>;
  uOrm: THREE.IUniform<THREE.Texture | null>;
  uHash: THREE.IUniform<THREE.Texture>;
  uNoise3: THREE.IUniform<THREE.Data3DTexture>;
  /** Eye centre (left, model space) and ball radius. */
  uEyeAt: THREE.IUniform<THREE.Vector4>;
  /** World size of a pixel one metre away. */
  uPix: THREE.IUniform<number>;
  /** What the lens does to a speck: distance in focus, its opening and the widest blur, both in pixels. */
  uLens: THREE.IUniform<THREE.Vector3>;
}
export type RatUniforms = CoatUniforms & FurUniforms;
export interface RatMaterials {
  uniforms: RatUniforms;
  body: THREE.MeshStandardMaterial;
  shells: THREE.MeshStandardMaterial;
  eyes: THREE.MeshStandardMaterial;
  mouth: THREE.MeshStandardMaterial;
  whiskers: THREE.MeshStandardMaterial;
  depth: THREE.MeshDepthMaterial;
  all: THREE.Material[];
}

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
function patch(src: string, pairs: readonly (readonly [string, string])[]): string {
  for (const [from, to] of pairs) {
    if (!src.includes(from)) throw new Error(`rat shader: three changed "${from.slice(0, 60)}"`);
    src = src.replace(from, to);
  }
  return src;
}
const after = (chunk: string, code: string) => [`#include <${chunk}>`, `#include <${chunk}>\n${code}`] as const;
const instead = (chunk: string, code: string) => [`#include <${chunk}>`, code] as const;

const REST_NORMAL = 'vec3 restN = normalize( objectNormal );';
const BODY_VERT = [
  after('common', FUR_VERT_PARS),
  after('morphnormal_vertex', REST_NORMAL),
  instead('displacementmap_vertex', FUR_VERT),
  // A thin ear lit from behind must not lie in its own shadow.
  after(
    'shadowmap_vertex',
    /* glsl */ `
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) { vDirectionalShadowCoord[ i ].z -= region.x * 0.0012; }
    #pragma unroll_loop_end
  #endif`,
  ),
] as const;

/** Light from the ground is cut off close to it: the belly and the insides of the legs are dark. */
const GROUND = /* glsl */ `
  vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  float under_ = clamp( 0.55 - 0.65 * dot( normal, upV ), 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.0, 0.052, vShell.w ) ) * uGround;
  float nearGround = 1.0 - 0.72 * under_;
  gAt = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
  gOpen = limbOpen( transformNormalByInverseViewMatrix( normal, viewMatrix ) );`;
/** The light of the whole room round the spot, whichever way the skin faces. */
const AROUND = /* glsl */ `
  gAround = irradiance;
  #ifdef USE_LIGHT_PROBES_GRID
  {
    vec3 cell = ( clamp( ( probeWorldPos - probesMin ) / ( probesMax - probesMin ), 0.0, 1.0 ) * ( probesResolution - 1.0 ) + 0.5 ) / probesResolution;
    gAround = 0.886227 * textureLod( probesSH, vec3( cell.xy, ( cell.z * probesResolution.z + 1.0 ) / ( 7.0 * ( probesResolution.z + 2.0 ) ) ), 0.0 ).rgb;
  }
  #endif`;
const EXIT = /* glsl */ `
  #ifdef USE_LIGHT_PROBES_GRID
    if ( gThin > 0.02 ) irradiance += gThin * THROUGH * 0.6 * getLightProbeGridIrradiance( probeWorldPos, - probeWorldNormal );
  #endif`;

const BODY_FRAG = [
  after(
    'normalmap_pars_fragment',
    `${FUR_FRAG_PARS}${COAT_PARS}
uniform sampler2D uDetail, uMasks, uOrm; uniform vec4 uEyeAt;
float segment( vec3 p, vec3 a, vec3 b ) { vec3 q = p - a, d = b - a; return length( q - d * clamp( dot( q, d ) / dot( d, d ), 0.0, 1.0 ) ); }
/** The comma-shaped nostrils and the cleft under the nose, 0..1. */
float nostrils( vec3 p ) {
  vec3 q = vec3( abs( p.x ), p.yz ) * 1000.0;
  float d = min( segment( q, vec3( 1.55, 28.4, 104.6 ), vec3( 2.2, 29.2, 104.9 ) ) - 0.02, segment( q, vec3( 2.2, 29.2, 104.9 ), vec3( 2.75, 29.05,
    103.7 ) ) - 0.20 );
  float cleft = segment( q, vec3( 0.0, 28.0, 105.6 ), vec3( 0.0, 25.4, 103.4 ) );
  return max( 1.0 - smoothstep( 0.05, 0.42, d ), 0.55 * ( 1.0 - smoothstep( 0.05, 0.32, cleft ) ) );
}`,
  ),
  after('lights_physical_pars_fragment', FUR_LIGHT_PARS),
  after(
    'map_fragment',
    /* glsl */ `
  vec4 m = texture2D( uMasks, vSkinUv );
  float bare = uAge.z;
  float skinK = max( m.r, 1.0 - smoothstep( 0.0, 0.03, m.a ) );
  // Short first fuzz and moulted patches let the skin through.
  float patchy = uFur.w < 1.0 ? thinness() : 0.0;
  float cover = clamp( uFur.w * uHair.w * 3.0 - 0.32 - patchy * 0.62 * ( 1.0 - uFur.w ), 0.0, 1.0 );
  gFur = ( 1.0 - skinK ) * cover;
  vec3 toEye = vec3( abs( vRest.x ), vRest.yz ) - uEyeAt.xyz;
  float offEye = length( toEye ) - uEyeAt.w;
  // The lids are a narrow rim that stretches over the ball when they close: any drawn hair would smear into stripes.
  float lids = 1.0 - smoothstep( 0.0005, 0.0012, offEye );
  float det = mix( texture2D( uDetail, vSkinUv ).r * 2.0, 1.0, lids );
  gLock = clamp( ( det - 1.0 ) * 1.7, - 1.0, 1.0 );
  float len = vShell.y;
  // Deep in a fold the skin can turn over between two points: no hair grows out of it there, and its normal points away from what one sees.
  // Between two pixels on the same point (a sliver at the edge of the picture) there is no facet: such a pixel once was not a number, came into
  // a reflection photograph, and the cage stayed black.
  vec3 facet = cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ); float wide = dot( facet, facet );
  facet = wide > 1e-30 ? facet * inversesqrt( wide ) : normalize( vNormal );
  float over = 1.0 - smoothstep( 0.0, 0.5, dot( facet, normalize( vNormal ) ) );
  // With shells on top this is the floor of the coat: roots in the dark. Without them it stands for the whole coat.
  float shells = ( 1.0 - 0.85 * uEdge ) * smoothstep( 0.45, 1.0, vRestLie.w ) * smoothstep( 0.02, 0.10, len ) * ( 1.0 - lids ) * ( 1.0 - over );
  float close = 1.0 - smoothstep( 0.0009, 0.0018, uHair.x * ( 1.0 + uHair.y ) );
  vec4 who = vec4( 0.5 ); vec3 fur_ = vec3( 0.0 ); gGloss = 1.0;
  coatNoise();
  if ( shells < 0.999 ) {
    float stroke = mix( coatStrokes( who ), 0.42, lids ); who = mix( who, vec4( 0.5 ), lids );
    gGloss = mix( 1.35, 0.80 + 2.7 * stroke * stroke, close );
    fur_ = hairColour( 0.8, mix( vec4( 0.5 ), who, 0.85 * close + 0.1 ), m, 1.0 );
    // White hairs pass light to each other: the gaps between them are shallow.
    float depth = 1.0 - 0.75 * smoothstep( 0.25, 0.70, lum3( fur_ ) );
    fur_ *= ( 1.0 + 0.26 * depth * gLock ) * mix( 1.02, mix( 0.56, 1.52, stroke ), ( 0.30 + 0.60 * close ) * depth );
  }
  if ( shells > 0.001 ) fur_ = mix( fur_, hairColour( mix( 0.10, 0.6, uSoft ), vec4( 0.5 ), m, 0.65 * uSoft ) * 0.9, shells );
  vec3 skin_ = skinColour( m, mix( 1.0, det, 0.75 * ( 1.0 - bare * ( 1.0 - m.r ) ) ) );
  // Where a grown coat is thin, stubble and pigment under the skin keep its colour.
  skin_ = mix( skin_, fur_, ( 1.0 - m.r ) * ( 1.0 - bare ) * ( 1.0 - cover ) * 0.55 );
  vec3 orm = texture2D( uOrm, vSkinUv ).rgb;
  float rough = mix( mix( 0.50, 0.58, bare ), 0.62, gFur );
  // Nose leather is wet; so is the lid margin, dark in every rat but the pink-eyed ones.
  float wet = vRegion.y;
  float lid = ( 1.0 - smoothstep( 0.0001, 0.0011, offEye ) ) * ( 1.0 - 0.88 * uPup.y ) * ( 1.0 - uPup.z );
  float shutEye = max( bare, uPup.z * 0.35 ) * uPup.z * ( 1.0 - smoothstep( - 0.0006, 0.0042, offEye ) );
  float lightEye = smoothstep( 0.02, 0.12, uEye.r );
  vec3 margin = mix( uBase * 0.35 + vec3( 0.004, 0.003, 0.003 ), vec3( 0.55, 0.22, 0.19 ), lightEye );
  float hole = vRest.z > 0.102 ? nostrils( vRest ) : 0.0;
  gFur *= 1.0 - lid;
  // Dark eyes sit in a dark ring; without shells the bare skin round them would show pink.
  skin_ = mix( skin_, mix( uBase * 0.6 + 0.004, skin_ * 0.8, lightEye ), ( 1.0 - 0.6 * lightEye ) * ( 1.0 - bare ) * ( 1.0 - smoothstep( 0.0022,
    0.0055, offEye ) ) );
  skin_ *= mix( vec3( 1.0 ), vec3( 0.16, 0.09, 0.08 ), hole );
  gFur *= 1.0 - hole * 0.8;
  diffuseColor.rgb = mix( skin_, fur_, gFur );
  diffuseColor.rgb = mix( diffuseColor.rgb, margin, lid * 0.9 );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * mix( vec3( 0.34, 0.37, 0.46 ), vec3( 0.86, 0.52, 0.52 ), lightEye ),
    shutEye * 0.85 );   // the closed eye shows dark through a newborn's lid
  rough = mix( mix( rough, 0.24, max( wet * 0.85, lid ) ), 0.7, hole );
  // Thick gristle at the root of the ear, a film at its edge.
  gThin = smoothstep( 0.35, 0.9, vRegion.x ) * ( 1.0 - gFur * 0.6 ) * smoothstep( 0.25, 0.95, vForm.z ) + bare * 0.35;
  diffuseColor.rgb *= 1.0 - 0.42 * lids * uPup.y * bare * ( 1.0 - lightEye ) * ( 1.0 - uPup.z );
  // A shut eye is a fold in the coat, not a bare patch.
  diffuseColor.rgb = mix( diffuseColor.rgb, fur_ * mix( 0.8, 0.94, uPup.z ), lids * uPup.y * ( 1.0 - bare ) * 0.8 );
  gCup = smoothstep( 0.3, 0.9, vRegion.x ) * sqrt( max( 0.0, 1.0 - 1.4 * orm.r ) );
  gHairAo = mix( orm.r, mix( 0.85, mix( 0.42, 0.66, uSoft ), smoothstep( 0.05, 0.6, len ) ), shells );
  gT = normalize( vHairT );`,
  ),
  instead('roughnessmap_fragment', 'float roughnessFactor = rough;'),
  after(
    'normal_fragment_maps',
    /* glsl */ `
  {
    // The scanned relief is fur; a naked pup has creases instead, and long shells hide it.
    float relief = mix( 1.0, 0.15, shells ) * ( 1.0 - bare * ( 1.0 - m.r ) );
    vec3 n0 = normalize( mix( nonPerturbedNormal, facet, over ) );
    normal = normalize( mix( n0, normal, ( 1.0 - over ) * relief * mix( 1.0, 0.85, gFur ) ) );
    if ( bare > 0.01 ) {
      vec3 grain = uneven( vRest * 260.0 ).xyz - 0.5;
      vec3 g = gT * wrinkles( vRest ).y * ( 1.0 - lids ) + ( viewMatrix * vec4( grain * 0.25, 0.0 ) ).xyz;
      normal = normalize( normal + ( g - n0 * dot( g, n0 ) ) * bare * ( 1.0 - m.r ) );
    }
    // Reflections off hair follow the hair, not the skin.
    vec3 vd = normalize( vViewPosition ), nh = vd - gT * dot( gT, vd );
    normal = normalize( mix( normal, normalize( nh + 1e-5 ), 0.28 * gFur ) );
  }
  ${GROUND}
  gHairAo *= nearGround;`,
  ),
  after('lights_fragment_begin', AROUND + EXIT),
  after(
    'lights_fragment_end',
    /* glsl */ `reflectedLight.indirectDiffuse *= mix( nearGround * orm.r, 1.0, gFur );
  reflectedLight.indirectSpecular *= mix( nearGround * mix( 0.4, 1.0, orm.r ), 1.0, gFur );`,
  ),
] as const;

const SHELL_FRAG = [
  after(
    'normalmap_pars_fragment',
    `${FUR_FRAG_PARS}${COAT_PARS}
uniform sampler2D uDetail, uMasks; uniform vec4 uEyeAt;`,
  ),
  after('lights_physical_pars_fragment', FUR_LIGHT_PARS),
  instead(
    'clipping_planes_fragment',
    /* glsl */ `
  // Empty space between hairs first: most fragments end here.
  float h = vShell.x;
  if ( vShell.y < 0.012 || length( vec3( abs( vRest.x ), vRest.yz ) - uEyeAt.xyz ) < uEyeAt.w + 0.0008 ) discard;
  // The scan's own locks: some stand out and catch the light, between them one looks down into the coat.
  gLock = clamp( ( texture2D( uDetail, vSkinUv ).r * 2.0 - 1.0 ) * 1.7, - 1.0, 1.0 ) * ( 1.0 - 0.6 * uAge.x );
  // Toward bare skin (ears, paws, tail) the hairs grow shorter before they stop.
  float taper = mix( 0.25, 1.0, smoothstep( 0.012, 0.075, vShell.y / max( uFur.w, 0.3 ) ) );
  vec4 who; float a = coatStrands( clamp( h * ( 1.0 - 0.28 * gLock ), 0.0, 1.0 ) / taper, who );
  h = clamp( h + gOn, 0.0, 1.0 );
  a *= min( 1.0, vRestLie.w * 4.0 );          // hairs turn to haze as the coat hands over to the plain skin
  // Along the outline the eye looks through many shells at once. Equal alphas cover the same samples of a pixel, so what lies behind one
  // another does not add up there by itself and the edge of the coat would be a sieve.
  float rim = 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
  a = 1.0 - pow( 1.0 - a, 1.0 + 2.5 * rim * rim * ( 1.0 - h ) );
  if ( a < 0.10 ) discard;
  vec4 m = texture2D( uMasks, vSkinUv );
  if ( m.r > 0.75 + 0.2 * who.x ) discard;
  float patchy = uFur.w < 1.0 ? thinness() : 0.0;
  float cover = uFur.w * uHair.w * 3.0 - 0.32 - patchy * 0.62 * ( 1.0 - uFur.w );
  if ( cover < who.z * 0.45 * ( 1.0 - uAge.z ) ) discard;
  if ( uAge.z > 0.0 ) a *= smoothstep( 0.0, 0.7, cover );          // the first fuzz comes in as a haze, not hair by hair
  // As the coat thins out, its last hairs take on exactly the colour and light of the plain skin under them (BODY_FRAG).
  float near = smoothstep( 0.10, 0.85, vRestLie.w );
  coatNoise();
  diffuseColor = vec4( hairColour( h, mix( who, vec4( 0.5, 0.5, 0.5, 0.4 ), 0.6 * uSoft ), m, 0.65 * uSoft ), a );
  if ( near < 0.999 ) diffuseColor.rgb = mix( hairColour( 0.8, vec4( 0.5 ), m, 1.0 ) * 0.98, diffuseColor.rgb, near );
  diffuseColor.rgb *= 1.0 + mix( 0.42, 0.22, uSoft ) * gLock * near;
  gFur = 1.0; gThin = 0.0; gGloss = mix( 1.3, mix( 0.6 + 0.8 * who.y, 0.8, uSoft ) * ( 1.0 + 0.6 * gLock ), near );
  gHairAo = mix( mix( mix( 0.72, mix( 0.30, 0.66, uSoft ), smoothstep( 0.08, 0.6, vShell.y ) ), mix( 1.12, 1.0, uSoft ), pow( h, 0.8 ) ), 0.95,
    vShell.z * 0.5 );
  gHairAo = mix( 0.90, gHairAo, near );
  gT = normalize( vHairT );`,
  ),
  instead('roughnessmap_fragment', 'float roughnessFactor = 0.62;'),
  after(
    'normal_fragment_maps',
    /* glsl */ `
  {
    vec3 vd = normalize( vViewPosition ), nh = vd - gT * dot( gT, vd );
    // Deep in a fold a shell can turn over: it is lit as the hair it stands for, not as the dark inside of the coat.
    normal = normalize( normal - 2.0 * vd * min( 0.0, dot( normal, vd ) ) );
    normal = normalize( mix( normal, normalize( nh + 1e-5 ), 0.28 ) );
  }
  ${GROUND}
  gHairAo *= nearGround;`,
  ),
  after('lights_fragment_begin', AROUND),
] as const;

const EYE_FRAG = [
  after(
    'common',
    /* glsl */ `
varying vec2 vBall; varying vec3 vGaze; uniform vec3 uEye;
/** Reflection of the window or a lamp on the ball: a soft-cornered patch round the direction h, 0..1. */
float glint( vec3 n, vec3 h, vec3 up, vec2 halfSize ) {
  vec3 x = normalize( cross( up, h ) ), d = n - h;
  vec2 q = vec2( dot( d, x ), dot( d, cross( h, x ) ) );
  float soft = max( 0.05, length( fwidth( n ) ) * 0.6 );
  float away = length( max( abs( q ) - halfSize + 0.05, 0.0 ) ) - 0.05;
  return ( 1.0 - smoothstep( - soft, soft, away ) ) * step( 0.0, dot( n, h ) );
}`,
  ),
  after(
    'map_fragment',
    /* glsl */ `
  float ring = vBall.y, dark = 1.0 - smoothstep( 0.02, 0.12, uEye.r );
  float pupil = 1.0 - smoothstep( 0.14, 0.26, ring );
  // Black eyes: an iris barely lighter than the pupil. Pink and ruby ones glow with the blood behind them.
  vec3 blood = mix( uEye, vec3( 0.32, 0.15, 0.15 ), 0.55 );
  vec3 iris = mix( blood * 0.42, uEye * ( 1.55 + 0.25 * cos( vBall.x * 6.2832 * 40.0 ) ), dark );
  diffuseColor.rgb = mix( iris, uEye * mix( 0.15, 0.35, dark ), pupil );
  diffuseColor.rgb *= 1.0 - 0.55 * smoothstep( 0.45, 0.95, ring );`,
  ),
  after(
    'lights_fragment_end',
    /* glsl */ `
  {
    // Light that entered the ball comes back out around the reflection.
    float nv = clamp( dot( normal, geometryViewDir ), 0.0, 1.0 );
    reflectedLight.indirectDiffuse += irradiance * blood * ( 1.0 - dark ) * RECIPROCAL_PI * ( 0.06 + 0.16 * nv * nv );
    // Lids and lashes shade the edge of the ball.
    reflectedLight.indirectSpecular *= mix( 0.65, 0.22, smoothstep( 0.30, 0.95, ring ) );
    #if NUM_DIR_LIGHTS > 0
      // A wet eye always holds a highlight. The room's brightest side is mirrored where the ball would show it; when that lies
      // behind the lids it slides to the nearest part of the eye that can be seen, as the glow of the walls does in life.
      DirectionalLight lamp_ = directionalLights[ NUM_DIR_LIGHTS - 1 ];
      vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), gaze = normalize( vGaze );
      vec3 seen = normalize( gaze + geometryViewDir * 0.9 );
      vec3 h = normalize( normalize( lamp_.direction + geometryViewDir + upV * 0.25 ) * 0.5 + seen * 0.75 + upV * 0.12 );
      vec3 glow = ( lamp_.color * 0.6 + irradiance ) * RECIPROCAL_PI;
      reflectedLight.directSpecular += glow * ( 4.4 * glint( normal, h, upV, vec2( 0.10, 0.13 ) )
        + 0.16 * glint( normal, normalize( seen * 1.1 - h * 0.5 - upV * 0.35 ), upV, vec2( 0.17, 0.09 ) ) );
    #endif
  }`,
  ),
] as const;

const whiskerVert = (s: string) =>
  patch(s, [
    after('common', 'attribute vec2 _strand; uniform float uPix, uWhisk; uniform vec3 uLens; uniform vec4 uAge; varying vec2 vStrand;'),
    after(
      'begin_vertex',
      /* glsl */ `
  { vec3 pad = vec3( sign( position.x ) * 0.0098, 0.030, 0.0925 ); transformed = pad + ( transformed - pad ) * uWhisk; }
  // Rex rats have curled whiskers.
  transformed += uAge.x * _strand.x * vec3( sin( position.z * 420.0 + position.y * 160.0 ),
    cos( position.x * 380.0 + position.y * 210.0 ), sin( position.x * 330.0 + 1.0 ) ) * 0.0026;`,
    ),
    instead(
      'displacementmap_vertex',
      /* glsl */ `
  {
    // Never thinner than most of a pixel; what is added in width is taken off the opacity.
    float r0 = _strand.y * 0.0001, scale_ = length( modelMatrix[ 0 ].xyz );
    float away = max( 0.02, - ( modelViewMatrix * vec4( transformed, 1.0 ) ).z ), px = uPix * away / scale_, r1 = max( r0, 0.42 * px );
    // It leaves no depth, so the blur laid over the picture cannot know how far off it is: out of focus it is spread here, over the disc
    // the lens makes of each of its points; not by the pixel or so that the picture itself lets pass for sharp (post.ts, focused), or beside a
    // crisp cheek it would look like a brush stroke. (A bright thread is seen long after it is thinner than a pixel, hence the root.)
    float disc = min( uLens.z, uLens.y * abs( away - uLens.x ) / away ), wide = r1 + px * disc * smoothstep( 0.4, 1.8, disc );
    transformed += normalize( objectNormal ) * ( wide - r0 );
    vStrand = vec2( _strand.x, pow( clamp( r0 / r1, 0.0, 1.0 ), 0.6 ) * r1 / wide );
  }`,
    ),
  ]);

/** One rat's materials. All rats run the same few programs: only uniforms differ. */
export function ratMaterials(shared: SharedUniforms, normalMap: THREE.Texture | null): RatMaterials {
  const uniforms: RatUniforms = { ...coatUniforms(), ...furUniforms() };
  const link = (m: THREE.Material, key: string, f: (s: Shader) => void) => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, shared, uniforms);
      f(s);
    };
    m.customProgramCacheKey = () => key;
    return m;
  };
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ metalness: 0, ...o });

  const body = std({ normalMap, normalScale: new THREE.Vector2(1, 1) });
  link(body, 'rat-body', s => {
    s.vertexShader = patch(s.vertexShader, BODY_VERT);
    s.fragmentShader = patch(s.fragmentShader, BODY_FRAG);
  });
  // The coat leaves alpha 0 in the picture: "shaded already". Occlusion read from depth takes every hair for a wall and fills the coat with
  // soot (render/post.ts).
  const shells = std({
    alphaToCoverage: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.ZeroFactor,
  });
  link(shells, 'rat-shells', s => {
    s.vertexShader = '#define SHELLS\n' + patch(s.vertexShader, BODY_VERT);
    s.fragmentShader = patch(s.fragmentShader, SHELL_FRAG);
  });
  const eyes = std({ roughness: 0.11 });
  link(eyes, 'rat-eyes', s => {
    s.vertexShader = patch(s.vertexShader, [
      after('common', 'varying vec2 vBall; varying vec3 vGaze;'),
      after('begin_vertex', 'vBall = uv;'),
      // Where the eye points: a rigid ball, so the same for all of it.
      after('skinning_vertex', 'vGaze = normalMatrix * ( skinMatrix * vec4( 0.807 * sign( position.x ), 0.2236, 0.5467, 0.0 ) ).xyz;'),
    ]);
    s.fragmentShader = patch(s.fragmentShader, EYE_FRAG);
  });
  const mouth = std({ vertexColors: true, roughness: 0.34 });
  const whiskers = std({ transparent: true, forceSinglePass: true, depthWrite: false, roughness: 0.38, side: THREE.DoubleSide });
  link(whiskers, 'rat-whiskers', s => {
    s.vertexShader = whiskerVert(s.vertexShader);
    s.fragmentShader = patch(s.fragmentShader, [
      after('common', 'varying vec2 vStrand; uniform vec3 uBase; uniform vec4 uAge;'),
      after(
        'map_fragment',
        /* glsl */ `
  float tone = dot( uBase, vec3( 0.2126, 0.7152, 0.0722 ) );
  // Horn, not chalk: paler than bedding and wood, darker than a white wall, so it draws a line before either.
  vec3 root = mix( mix( uBase, vec3( tone ), 0.5 ) * 1.4 + 0.02, vec3( 0.62, 0.59, 0.53 ), max( smoothstep( 0.05, 0.4, tone ), max( uAge.y * 0.5, uAge.z ) ) );
  diffuseColor.rgb = mix( root, vec3( 0.62, 0.59, 0.53 ), smoothstep( 0.15, 0.95, vStrand.x ) * 0.8 );
  diffuseColor.a = vStrand.y * mix( 1.0, 0.75, vStrand.x ) * ( 1.0 - 0.6 * uAge.z );`,
      ),
      // A whisker is a clear bristle: it takes light from all round, not from one side of a tube.
      after('normal_fragment_maps', 'normal = normalize( normalize( vViewPosition ) + 0.8 * ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );'),
    ]);
  });
  const depth = new THREE.MeshDepthMaterial();
  link(depth, 'rat-depth', s => {
    s.vertexShader =
      '#define FUR_DEPTH\n' +
      patch(s.vertexShader, [
        after('common', FUR_VERT_PARS),
        ['#ifdef USE_DISPLACEMENTMAP', '#if 1'],
        after('morphnormal_vertex', REST_NORMAL),
        instead('displacementmap_vertex', FUR_VERT),
      ]);
  });
  return { uniforms, body, shells, eyes, mouth, whiskers, depth, all: [body, shells, eyes, mouth, whiskers, depth] };
}
