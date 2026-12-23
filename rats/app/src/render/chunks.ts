import * as THREE from 'three';
import { BODY_GLSL, installBodies } from './contact';

/**
 * Changes to three's shader chunks that every lit material in the game needs. Applied once, before any material compiles.
 *  - A directional light only exists inside its shadow frustum: the sun comes in through the window or not at all.
 *  - With the probe grid in the scene the environment map gives reflections only; diffuse light comes from the grid,
 *    which knows that it is dark under the bed.
 *  - Rats take away light from what they touch (contact.ts).
 *  - Tone mapping: AgX with a little more contrast and colour than the neutral base ("Custom" slot).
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
  // PCF variant: five rotated taps on hardware comparison; outside the map there is no beam.
  must(
    'shadowmap_pars_fragment',
    `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			float shadow = 1.0;`,
    `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			// A negative radius marks a beam: dark outside its map.
			float shadow = shadowRadius < 0.0 ? 0.0 : 1.0;
			shadowRadius = abs( shadowRadius );`,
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
  // Grain against 8-bit steps belongs on the canvas only: in the linear pictures taken for the mirror and the probes it would be a blizzard.
  must('dithering_fragment', '#ifdef DITHERING', '#if defined( DITHERING ) && defined( TONE_MAPPING )');
  C.common += BODY_GLSL;
  installBodies();
  must(
    'tonemapping_pars_fragment',
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = max( vec3( 0.0 ), mix( vec3( l ), color, 1.12 ) );
  color = AgXToneMapping( color );
  l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = pow( color, vec3( 1.25 ) ) * 1.09;
  return clamp( mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.08 ), 0.0, 1.0 );
}`,
  );
}
