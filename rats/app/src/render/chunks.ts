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

let done = false;
export function installChunks(): void {
  if (done) return;
  done = true;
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
		// perMetre: width of the map in shares per metre
		float beamShadow( sampler2DShadow map, vec3 c, float perMetre ) {
			float past = max( 0.0, c.z * ${(BEAM.far - BEAM.near).toFixed(3)} + ${(BEAM.near - BEAM.off).toFixed(3)} );
			float wide = ( 0.004 + 0.0052 * past ) * perMetre, fine = 0.0035 * perMetre, back = ${(0.55 / (BEAM.far - BEAM.near)).toFixed(4)};
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * 0.8, open = 0.0, near = 0.0;
			for ( int i = 0; i < 8; i ++ ) open += texture( map, vec3( c.xy + vogelDiskSample( i, 8, phi ) * wide, c.z - back ) );
			if ( open < 0.01 ) return 0.0;
			// Wires a hand away draw lines: taken without the noise, which on a pale coat would be a weave. Both looks count what is between half
			// a metre and three quarters away, or light would slip through where a curtain passes from the one to the other and scribble its folds.
			for ( int i = 0; i < 4; i ++ ) {
				vec2 p = vec2( float( i & 1 ), float( i >> 1 ) ) - 0.5;
				p = c.xy + ( p + vec2( 0.45, - 0.45 ) * p.yx ) * fine;
				near += texture( map, vec3( p, c.z - 1.36 * back ) ) - texture( map, vec3( p, c.z ) );
			}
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
  const looks = (n: number, whole: string, turn: string): string => `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * ${turn};
				shadow = ( ${Array.from({ length: n }, (_, i) => `texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, ${n}, phi ) * radius, shadowCoord.z ) )`).join(' + ')} ) * ${whole};`;
  must(
    'shadowmap_pars_fragment',
    `float radius = shadowRadius * texelSize.x; ${looks(5, '0.2', 'PI2')}`,
    `float radius = shadowRadius * texelSize.x; ${looks(8, '0.125', '0.8')}`,
  );
  must(
    'lights_fragment_maps',
    '#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )',
    '#if ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) ) && ! defined( USE_LIGHT_PROBES_GRID )',
  );
  // The stage's key light carries the directed part of the light on moving things; the grid keeps the rest, less what a rat close by takes.
  must(
    'lightprobes_pars_fragment',
    'return max( result, vec3( 0.0 ) );',
    'return max( result, vec3( 0.0 ) ) * ( 0.62 * bodyShade( worldPos, worldNormal ) );',
  );
  // The television's light is always there, so that no shader has to be made anew when somebody switches it on; dark, it costs nothing. It comes from
  // more than a metre of screen: what it draws on lacquer and window panes is wide and faint, not a spark.
  const shine = C.lights_fragment_begin.indexOf('getSpotLightInfo('),
    adds = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  if (shine < 0) throw new Error("three's shader text changed: spot lights");
  C.lights_fragment_begin =
    C.lights_fragment_begin.slice(0, shine) +
    swap(
      C.lights_fragment_begin.slice(shine),
      adds,
      `if ( directLight.color.g > 0.0 ) {
			#ifdef STANDARD
				float ownRough = material.roughness;
				material.roughness = max( ownRough, 0.45 );
			#endif
			#ifdef USE_CLEARCOAT
				float coatRough = material.clearcoatRoughness;
				material.clearcoatRoughness = max( coatRough, 0.45 );
			#endif
			${adds}
			#ifdef STANDARD
				material.roughness = ownRough;
			#endif
			#ifdef USE_CLEARCOAT
				material.clearcoatRoughness = coatRough;
			#endif
		}`,
    );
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
