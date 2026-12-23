import * as THREE from 'three';

/** Where the channels of the headboard are sewn (x, metres), measured on the model. */
const SEAMS = [-0.988, -0.444, -0.104, 0.124, 0.548, 0.788, 1.148];

/**
 * Makes a room material (roomMaterial.ts) look like velvet: a short pile that lies this way and that where hands and heads have brushed it,
 * fine grain up close, and channels drawn in by a stitched seam.
 */
export function velvet(m: THREE.MeshStandardMaterial): void {
  const base = m.onBeforeCompile,
    key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        /* glsl */ `
float napHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1130, 0.1377 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
float napNoise( vec3 p ) {
  vec3 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f );
  vec4 a = vec4( napHash( i ), napHash( i + vec3( 1, 0, 0 ) ), napHash( i + vec3( 0, 1, 0 ) ), napHash( i + vec3( 1, 1, 0 ) ) );
  vec4 b = vec4( napHash( i + vec3( 0, 0, 1 ) ), napHash( i + vec3( 1, 0, 1 ) ), napHash( i + vec3( 0, 1, 1 ) ), napHash( i + vec3( 1, 1, 1 ) ) );
  a = mix( a, b, f.z ); a.xy = mix( a.xy, a.zw, f.y ); return mix( a.x, a.y, f.x );
}
void main() {
  // Brush marks: long strokes, wider than high, with a finer ruffle in them.
  vec3 np = vRoomPos * vec3( 7.0, 4.0, 7.0 ); np.xz += 0.9 * napNoise( vRoomPos * 3.1 + 5.0 );
  float nap = smoothstep( 0.18, 0.82, 0.66 * napNoise( np ) + 0.34 * napNoise( np * 3.7 + 9.0 ) );
  vec3 footV = fwidth( vRoomPos ); float closeUp = 1.0 / ( 1.0 + dot( footV, footV ) * 1.5e6 );
  float grain = ( napNoise( vRoomPos * 1100.0 ) - 0.5 ) * closeUp;
  float seam = 1.0, side = 0.0;
  if ( vRoomPos.z < -1.6 ) {
    ${SEAMS.map(x => `{ float d = vRoomPos.x - ${x.toFixed(3)}; if ( abs( d ) < seam ) { seam = abs( d ); side = sign( d ); } }`).join('\n    ')}
  }
  // The thread pulls the pile under: a dark line a few millimetres wide, dimpled by the stitches.
  float stitch = 0.5 + 0.5 * cos( vRoomPos.y * 785.0 );
  float drawn = 1.0 - smoothstep( 0.0006, 0.0034 + 0.0012 * stitch, seam ), pinch = exp( - seam * 90.0 );`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  diffuseColor.rgb *= mix( 0.7, 1.32, nap ) * ( 1.0 + 0.5 * grain ) * ( 1.0 - 0.75 * drawn );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
  normal = normalize( normal + ( viewMatrix * vec4( 0.55 * pinch * - side + 0.5 * grain, 0.34 * ( nap - 0.5 ) + 0.5 * grain, 0.0, 0.0 ) ).xyz );`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
  material.sheenColor *= mix( 0.45, 1.6, nap ) * ( 1.0 - 0.8 * drawn );`,
      );
  };
  m.customProgramCacheKey = () => `${key} velvet`;
}
