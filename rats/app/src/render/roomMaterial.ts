import * as THREE from 'three';
import { DOES, GRID, MAY, SOFT, swap } from './chunks';

/** Uniforms shared by every light-mapped surface. */
export interface RoomUniforms {
  /** Reflection probe position and the room box its reflections are projected on. */
  uProbe: { value: THREE.Vector3 };
  uBoxMin: { value: THREE.Vector3 };
  uBoxMax: { value: THREE.Vector3 };
  /** Light sources (xyz) and their share of the light (w): lets normal maps answer to baked light. */
  uSrc: { value: THREE.Vector4[] };
  /** Part of the baked light that a moving object near the cage can block. */
  uKeyShare: { value: number };
  /** Irradiance where the reflection probe was taken: reflections fade where the light map says it is darker. */
  uEnvE: { value: number };
  /** One over the irradiance that shows as bright white paint: light pooled above it (a desk right under a lamp) is compressed, as the eye does. */
  uKnee: { value: number };
}

export function makeRoomUniforms(): RoomUniforms {
  return {
    uProbe: { value: new THREE.Vector3() },
    uBoxMin: { value: new THREE.Vector3(-3.0, 0, -1.96) },
    uBoxMax: { value: new THREE.Vector3(1.8, 3.4, 1.54) },
    uSrc: { value: [new THREE.Vector4(1.8, 1.5, 0.1, 1), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uKeyShare: { value: 0 },
    uEnvE: { value: 1 },
    uKnee: { value: 0.1 },
  };
}

const PARS = /* glsl */ `
varying vec3 vRoomPos;
uniform vec3 uProbe, uBoxMin, uBoxMax; uniform vec4 uSrc[ 5 ]; uniform float uKeyShare, uEnvE, uKnee;
// Reflections come from the walls, not from infinity.
vec3 roomDir( vec3 d ) {
  vec3 p = clamp( vRoomPos, uBoxMin + 0.01, uBoxMax - 0.01 );
  vec3 t = max( ( uBoxMax - p ) / d, ( uBoxMin - p ) / d );
  return p + d * min( min( t.x, t.y ), t.z ) - uProbe;
}
vec3 mainLightDir() {
  vec3 l = vec3( 0.0 );
  for ( int i = 0; i < 5; i ++ ) if ( uSrc[ i ].w > 0.0 ) {
    vec3 v = uSrc[ i ].xyz - vRoomPos; float q = dot( v, v ); l += v * inversesqrt( q ) * uSrc[ i ].w / ( q + 0.35 );
  }
  return normalize( l + vec3( 0.0, 1e-5, 0.0 ) );
}
// The picture of the room knows nothing of what stands between a floor board and the lamp it mirrors: at full strength lamps and window lie on
// the boards as loose bright planks, before the stool and under the desk as well. So what is far brighter than the walls is held back.
vec3 dulled( vec3 c ) { return c * 1.3 / ( 1.0 + dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) / uEnvE ); }
`;

/** Profiles finer than a pixel would break up into dashes: from afar they melt into the wall, as they do for the eye. */
const FAR = 'vec3 foot = fwidth( vRoomPos ); turned = mix( 1.0, turned, 1.0 / ( 1.0 + dot( foot, foot ) * 5.0e3 ) );';

/**
 * Turns a standard / physical material into a light-mapped room material: baked irradiance (with normal-map response and
 * soft shadows from moving things), live sun through the shadow map, box-projected reflections that die out in dark corners.
 * relief: the light was gathered for the wall behind the geometry (attribute _base), so mouldings are shaded per pixel.
 */
export function roomMaterial<T extends THREE.MeshStandardMaterial>(m: T, u: RoomUniforms, map: THREE.Texture, relief: boolean): T {
  m.lightMap = map;
  m.lightMapIntensity = 1;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    const base = relief ? 'varying vec3 vBase;' : '';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRoomPos; ${relief ? 'attribute vec4 _base;' : ''} ${base}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>\nvRoomPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; ${relief ? 'vBase = _base.xyz;' : ''}`,
      );
    const C = THREE.ShaderChunk as Record<string, string>;
    const env = C.envmap_physical_pars_fragment.replaceAll('envMapRotation * reflectVec', 'roomDir( reflectVec )');
    let begin = swap(C.lights_fragment_begin, GRID, '');
    // Light 0 is the sun; light 1 only throws the shadows of moving things onto the baked light. It is a big soft source: the shadow melts away
    // with the distance behind the thing that throws it, and before the map ends.
    const dir = begin.search(/getDirectionalLightInfo\(/);
    begin =
      begin.slice(0, dir) +
      swap(
        swap(
          begin.slice(dir),
          MAY,
          `
		#if UNROLLED_LOOP_INDEX == 0
		${MAY}
		#else
		vec3 kc = vDirectionalShadowCoord[ i ].xyz / vDirectionalShadowCoord[ i ].w;
		float faces = saturate( dot( nonPerturbedNormal, directLight.direction ) * 6.0 );
		float gone = max( smoothstep( 0.49, 0.62, kc.z ), smoothstep( 0.38, 0.5, max( abs( kc.x - 0.5 ), abs( kc.y - 0.5 ) ) ) );
		if ( directLight.color.g > 1e-6 && faces > 0.0 && gone < 1.0 ) {
		#endif
`,
        ),
        DOES,
        `
		#if UNROLLED_LOOP_INDEX == 0
		${DOES}
		#else
		keyShadow = mix( mix( 1.0, directLight.color.g / directionalLight.color.g, faces ), 1.0, gone ); }
		#endif
`,
      );
    let maps = swap(
      C.lights_fragment_maps,
      'irradiance += lightMapIrradiance;',
      `
		vec3 ngW = ${relief ? 'normalize( vBase )' : 'normalize( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz )'};
		float turned = 1.0;
		#if defined( USE_NORMALMAP ) || ${relief ? 1 : 0}
			vec3 npW = normalize( ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz ), lW = mainLightDir();
			float g0 = dot( ngW, lW ) * 0.5 + 0.5, g1 = dot( npW, lW ) * 0.5 + 0.5;
			turned = clamp( ( 0.22 + g1 * g1 ) / ( 0.22 + g0 * g0 ), 0.45, 1.8 );
			${relief ? FAR : ''}
		#endif
		lightMapIrradiance *= turned * mix( 1.0, keyShadow, uKeyShare ) * bodyShade( vRoomPos, ngW );
		roomOcc = clamp( dot( lightMapIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) / uEnvE, 0.0, 1.0 );
		float pool = max( 1.0, dot( lightMapIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * uKnee );
		irradiance += lightMapIrradiance * ( 1.0 + 0.6 * log( pool ) ) / pool;`,
    );
    maps = swap(maps, 'iblIrradiance += getIBLIrradiance( geometryNormal );', '');
    maps = swap(
      maps,
      'radiance += iblRadiance;',
      'float specOcc = mix( 1.0, sqrt( roomOcc ), mix( 0.9, 0.75, material.roughness ) );\n\tradiance += dulled( iblRadiance ) * specOcc;',
    );
    maps = swap(
      maps,
      'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );',
      'clearcoatRadiance += dulled( getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) ) * specOcc;',
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${base}\n${PARS}`)
      .replace('#include <envmap_physical_pars_fragment>', env)
      .replace('#include <lights_fragment_begin>', 'float keyShadow = 1.0, roomOcc = 1.0;\n' + begin)
      .replace('#include <lights_fragment_maps>', maps);
  };
  m.customProgramCacheKey = () => (relief ? 'room1r' : 'room1');
  return m;
}

/** Box-projected room reflections for things that are not light-mapped (screens, panes). */
export function reflective<T extends THREE.MeshStandardMaterial>(m: T, u: RoomUniforms): T {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoomPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRoomPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS)
      // Window panes are black but for what they mirror.
      .replace('#include <lights_fragment_begin>', swap(THREE.ShaderChunk.lights_fragment_begin, SOFT, 'max3( material.diffuseContribution ) > 1e-5'))
      .replace(
        '#include <envmap_physical_pars_fragment>',
        (THREE.ShaderChunk as Record<string, string>).envmap_physical_pars_fragment.replaceAll(
          'envMapRotation * reflectVec',
          'roomDir( reflectVec )',
        ),
      );
  };
  m.customProgramCacheKey = () => 'reflective1';
  return m;
}
