import * as THREE from 'three';
import { BODY_GLSL, installBodies } from './contact';

/**
 * Changes to three's shader chunks that every lit material in the game needs. Applied once, before any material compiles.
 *  - A directional light only exists inside its shadow frustum: the sun comes in through the window or not at all.
 *  - With the probe grid in the scene the environment map gives reflections only; diffuse light comes from the grid,
 *    which knows that it is dark under the bed.
 *  - Rats take away light from what they touch (contact.ts).
 *  - Tone mapping ("Custom" slot): AgX, which keeps strong colours true, printed on harder paper: true blacks, a steep middle, soft lights.
 */
/** Replaces shader text, whatever the white space (three ships its shaders both indented and squeezed); a miss is an error. */
export function swap(src: string, from: string, to: string): string {
  const re = new RegExp(
    from
      .trim()
      .split(/\s+/)
      .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s*'),
  );
  if (!re.test(src)) throw new Error(`three's shader text changed: ${from.slice(0, 70)}`);
  return src.replace(re, () => to);
}

/** The sun's shadow camera: how far it stands off the window, and its depth range. */
export const BEAM = { off: 4, near: 0.5, far: 13 } as const;

/**
 * One look at a shadow map. Windows' own shader compiler takes a look out of the condition it stands in, and so always does it, unless it is told
 * how fast the place changes from pixel to pixel; elsewhere that is the slower kind of look. (The maps have one size: it makes no other difference.)
 */
let look = (map: string, place: string): string => `texture( ${map}, ${place} )`;
const lookDirect3d: typeof look = (map, place) => `textureGrad( ${map}, ${place}, vec2( 0.0 ), vec2( 0.0 ) )`;
/**
 * The sum of eight looks at a shadow map, spread over a disc (Vogel) that the matrix `turn` turns and sizes. Written out rather than looped over:
 * the places on the disc are then plain numbers instead of a sine and a cosine each.
 */
const looks = (map: string, at: string, depth: string): string =>
  Array.from({ length: 8 }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / 8),
      a = i * 2.399963229728653;
    return look(map, `vec3( ${at} + turn * vec2( ${(r * Math.cos(a)).toFixed(7)}, ${(r * Math.sin(a)).toFixed(7)} ), ${depth} )`);
  }).join(' + ');

/** Lines of three's lighting that are changed here and in roomMaterial.ts. */
const DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
export const GRID = 'irradiance += getLightProbeGridIrradiance( probeWorldPos, probeWorldNormal );';
/** Can light from all round do anything to a surface? Metal only mirrors. (What the corners of a triangle call 1 arrives as a hair less.) */
export const SOFT = 'material.metalness < 0.999';
/** Around what is done for one directional light: may it reach this spot at all, and is there anything left of it behind the shadow? */
export const MAY = 'if ( directLight.color != vec3( 0.0 ) && FACES( directLight.direction ) ) {';
export const DOES = `if ( directLight.color != vec3( 0.0 ) ) ${DIRECT} }`;
/** Can light from direction l do anything to this surface? Lacquer over a relief has two sides to ask. */
const FACES = `
#ifdef USE_CLEARCOAT
	#define FACES( l ) ( dot( geometryNormal, l ) > 0.0 || dot( geometryClearcoatNormal, l ) > 0.0 )
#else
	#define FACES( l ) ( dot( geometryNormal, l ) > 0.0 )
#endif
`;

let done = false;
export function installChunks(direct3d = false): void {
  if (done) return;
  done = true;
  if (direct3d) look = lookDirect3d;
  const C = THREE.ShaderChunk as Record<string, string>;
  const must = (k: string, from: string, to: string): void => {
    C[k] = swap(C[k], from, to);
  };
  // Multisampled edges: values are taken inside the triangle, not extrapolated past it into the next light map chart.
  for (const k of ['uv_pars_vertex', 'uv_pars_fragment']) must(k, 'varying vec2 vLightMapUv;', 'centroid varying vec2 vLightMapUv;');
  for (const k of ['normal_pars_vertex', 'normal_pars_fragment']) must(k, 'varying vec3 vNormal;', 'centroid varying vec3 vNormal;');
  // The beam through the window: dark outside its map, and as soft as half a degree of sun makes it. What stands more than half a metre
  // off throws a wide penumbra, what is close a crisp one, so the window frame melts on the far wall while cage wire still draws lines.
  must(
    'shadowmap_pars_fragment',
    `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			float shadow = 1.0;`,
    `
		mat2 turnBy( float phi, float radius ) { float c = cos( phi ) * radius, s = sin( phi ) * radius; return mat2( c, s, - s, c ); }
		// perMetre: width of the map in shares per metre
		float beamShadow( sampler2DShadow map, vec3 c, float perMetre ) {
			float past = max( 0.0, c.z * ${(BEAM.far - BEAM.near).toFixed(3)} + ${(BEAM.near - BEAM.off).toFixed(3)} );
			float wide = ( 0.004 + 0.0052 * past ) * perMetre, fine = 0.0035 * perMetre, back = ${(0.55 / (BEAM.far - BEAM.near)).toFixed(4)};
			mat2 turn = turnBy( interleavedGradientNoise( gl_FragCoord.xy ) * 0.8, wide );
			float open = ${looks('map', 'c.xy', 'c.z - back')};
			if ( open < 0.01 ) return 0.0;
			// Wires a hand away draw lines: taken without the noise, which on a pale coat would be a weave. Both looks count what is between half
			// a metre and three quarters away, or light would slip through where a curtain passes from the one to the other and scribble its folds.
			float near = ${[0, 1, 2, 3]
        .map(i => {
          const [x, y] = [(i & 1) - 0.5, (i >> 1) - 0.5],
            p = `c.xy + vec2( ${(x + 0.45 * y).toFixed(3)}, ${(y - 0.45 * x).toFixed(3)} ) * fine`;
          return `${look('map', `vec3( ${p}, c.z - 1.36 * back )`)} - ${look('map', `vec3( ${p}, c.z )`)}`;
        })
        .join(' + ')};
			return open / 8.0 * ( 1.0 - near / 4.0 );
		}
		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			// A negative radius marks the beam.
			if ( shadowRadius < 0.0 ) {
				vec3 c = shadowCoord.xyz / shadowCoord.w;
				bool seen = c.x >= 0.0 && c.x <= 1.0 && c.y >= 0.0 && c.y <= 1.0 && c.z <= 1.0;
				return seen ? beamShadow( shadowMap, vec3( c.xy, c.z + shadowBias ), - shadowRadius ) : 0.0;
			}
			float shadow = 1.0;`,
  );
  // The soft shadow of moving things: eight looks at the map, not five, and turned by one gap between them instead of all the way round. That
  // still hides the steps, and leaves no weave on a pale coat or a food pellet.
  must(
    'shadowmap_pars_fragment',
    `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				shadow = ( ${Array.from({ length: 5 }, (_, i) => `texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, 5, phi ) * radius, shadowCoord.z ) )`).join(' + ')} ) * 0.2;`,
    `mat2 turn = turnBy( interleavedGradientNoise( gl_FragCoord.xy ) * 0.8, radius );
				shadow = ( ${looks('shadowMap', 'shadowCoord.xy', 'shadowCoord.z')} ) * 0.125;`,
  );
  must(
    'lights_fragment_maps',
    '#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )',
    '#if ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) ) && ! defined( USE_LIGHT_PROBES_GRID )',
  );
  // The stage's key light carries the directed part of the light on moving things; the grid keeps the rest, less what a rat close by takes. Its
  // pictures have one size only, which is said out loud here: a look whose size has to be found out cannot be left out inside a condition on Windows.
  must(
    'lightprobes_pars_fragment',
    'return max( result, vec3( 0.0 ) );',
    'return max( result, vec3( 0.0 ) ) * ( 0.62 * bodyShade( worldPos, worldNormal ) );',
  );
  C.lightprobes_pars_fragment = C.lightprobes_pars_fragment.replace(/texture\( (probesSH, vec3\(.*\)) \);/g, 'textureLod( $1, 0.0 );');
  must(
    'lights_fragment_begin',
    GRID,
    `
#ifdef STANDARD
		if ( ${SOFT} )
#endif
		{ ${GRID} }`,
  );
  // The environment map gives reflections only, and not to everything: what three works out here for its diffuse light would be nothing times much.
  must('lights_fragment_end', '#if defined( RE_IndirectSpecular )', '#if defined( RE_IndirectSpecular ) && defined( USE_ENVMAP )');
  must(
    'lights_physical_pars_fragment',
    `#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness ) * RECIPROCAL_PI;
 	#endif
	vec3 singleScatteringDielectric`,
    `#ifdef USE_LIGHT_PROBES_GRID
		vec3 mirrored = radiance * ( material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y );
		#ifdef USE_SHEEN
			mirrored *= 1.0 - max3( material.sheenColor ) * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		#endif
		reflectedLight.indirectSpecular += mirrored;
		return;
	#elif defined( USE_SHEEN )
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness ) * RECIPROCAL_PI;
	#endif
	vec3 singleScatteringDielectric`,
  );
  // Light that is out, comes from behind the surface or is held back by the shadow is not worked out: most of the room, most of the time.
  // What passes light on or round its edges has its own FACES (rig/fur.ts, the player's hand).
  C.lights_physical_pars_fragment += FACES;
  C.lights_lambert_pars_fragment += FACES;
  must(
    'lights_fragment_begin',
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );
		${MAY}`,
  );
  const sun = C.lights_fragment_begin.indexOf('getDirectionalLightInfo(');
  C.lights_fragment_begin = C.lights_fragment_begin.slice(0, sun) + swap(C.lights_fragment_begin.slice(sun), DIRECT, DOES);
  // The television's light is always there, so that no shader has to be made anew when somebody switches it on; dark, it costs nothing. It comes from
  // more than a metre of screen: what it draws on lacquer and window panes is wide and faint, not a spark.
  const shine = C.lights_fragment_begin.indexOf('getSpotLightInfo(');
  if (shine < 0) throw new Error("three's shader text changed: spot lights");
  C.lights_fragment_begin =
    C.lights_fragment_begin.slice(0, shine) +
    swap(
      swap(
        C.lights_fragment_begin.slice(shine),
        'getSpotLightInfo( spotLight, geometryPosition, directLight );',
        `directLight.color = vec3( 0.0 );
		if ( spotLight.color.g > 0.0 ) getSpotLightInfo( spotLight, geometryPosition, directLight );`,
      ),
      DIRECT,
      `if ( directLight.color.g > 0.0 && FACES( directLight.direction ) ) {
			#ifdef STANDARD
				float ownRough = material.roughness;
				material.roughness = max( ownRough, 0.45 );
			#endif
			#ifdef USE_CLEARCOAT
				float coatRough = material.clearcoatRoughness;
				material.clearcoatRoughness = max( coatRough, 0.45 );
			#endif
			${DIRECT}
			#ifdef STANDARD
				material.roughness = ownRough;
			#endif
			#ifdef USE_CLEARCOAT
				material.clearcoatRoughness = coatRough;
			#endif
		}`,
    );
  // A reflection is looked up in two sizes of one picture. Which side of the cube it lies on, and where, is the same for both; and the pictures
  // have no smaller copies to choose from, so the slow kind of look that says how fast the place changes is not needed.
  must(
    'cube_uv_reflection_fragment',
    'vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) { float face = getFace( direction );',
    'vec3 cubeSide( sampler2D envMap, float face, vec2 place, float mipInt ) {',
  );
  must('cube_uv_reflection_fragment', 'getUV( direction, face ) * ( faceSize - 2.0 )', 'place * ( faceSize - 2.0 )');
  must('cube_uv_reflection_fragment', 'texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) )', 'texture2DLodEXT( envMap, uv, 0.0 )');
  must(
    'cube_uv_reflection_fragment',
    'vec4 textureCubeUV(',
    `vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
		float face = getFace( direction );
		return cubeSide( envMap, face, getUV( direction, face ), mipInt );
	}
	vec4 textureCubeUV(`,
  );
  must(
    'cube_uv_reflection_fragment',
    'vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );',
    `float face = getFace( sampleDir );
		vec2 place = getUV( sampleDir, face );
		vec3 color0 = cubeSide( envMap, face, place, mipInt );`,
  );
  must('cube_uv_reflection_fragment', 'bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 )', 'cubeSide( envMap, face, place, mipInt + 1.0 )');
  // Grain against 8-bit steps belongs on the canvas only: in the linear pictures taken for the mirror and the probes it would be a blizzard.
  must('dithering_fragment', '#ifdef DITHERING', '#if defined( DITHERING ) && defined( TONE_MAPPING )');
  // A surface that works out something that is not a number shows black for that frame, and no more: taken up by a reflection photograph it
  // would come back from every wire and pellet of the cage, into the next photograph as well, and the cage would stay black for good.
  must(
    'opaque_fragment',
    'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
    'gl_FragColor = vec4( any( isnan( outgoingLight ) ) || any( isinf( outgoingLight ) ) ? vec3( 0.0 ) : min( outgoingLight, vec3( 3.0e4 ) ), diffuseColor.a );',
  );
  C.common += BODY_GLSL;
  installBodies();
  must(
    'tonemapping_pars_fragment',
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = max( vec3( 0.0 ), mix( vec3( l ), color, 1.1 ) );
  color = AgXToneMapping( color );
  // Harder paper deepens colour as well as shade. In the darks only the shade is wanted: a dim corner is dark, not navy blue or brown.
  l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = mix( color * pow( l, 0.52 ), pow( color, vec3( 1.52 ) ), 0.25 + 0.75 * smoothstep( 0.02, 0.3, l ) ) * 1.13;
  // The print: lights a breath warmer than shadows.
  l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color *= mix( vec3( 1.0 ), vec3( 1.012, 1.0, 0.965 ), smoothstep( 0.0, 0.35, l ) );
  return clamp( color, 0.0, 1.0 );
}`,
  );
}
