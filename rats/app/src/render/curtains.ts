import * as THREE from 'three';
import { swap } from './chunks';

/** Same numbers as tools/room/drape.py (the bake hangs the curtain drawn aside). */
const SPLIT = 0.12,
  ASIDE = { left: -0.86, right: 1.155 };

const VERT_PARS = /* glsl */ `
attribute vec2 aSide;    // x: 1 left half, 0 right half
uniform vec4 uOpen;      // left top, left hem, right top, right hem: the hem trails the rail
uniform float uTime, uSway;
varying vec3 vClothPos; varying float vPress;
const float SPLIT = ${SPLIT.toFixed(2)};
// Horizontal position of a point of cloth and how hard the folds are pressed together there.
void drape( inout vec3 p, inout vec3 n ) {
  float hem = 1.0 - clamp( p.y / 3.0, 0.0, 1.0 ), left = aSide.x;
  float o = mix( mix( uOpen.z, uOpen.w, hem ), mix( uOpen.x, uOpen.y, hem ), left );
  vec2 a = mix( vec2( SPLIT, 1.53 ), vec2( -1.29, SPLIT ), left ), b = mix( vec2( 1.155, 1.53 ), vec2( -1.235, -0.86 ), left );
  float s = ( p.z - a.x ) / ( a.y - a.x );
  float gz = mix( 1.0, ( b.y - b.x ) / ( a.y - a.x ), o );
  p.z += ( b.x + s * ( b.y - b.x ) - p.z ) * o;
  p.x += 0.06 * o - ( p.x - 1.56 ) * 0.12 * o;
  // air in the room: long slow waves, strongest at the hem, less where the cloth is bunched
  float w = uSway * hem * hem * ( 1.0 - 0.6 * o );
  float q = p.z * 2.1 + uTime * 0.42;
  p.x -= w * ( 0.5 + 0.5 * sin( q ) * sin( uTime * 0.23 + p.z ) );
  p.z += w * 0.35 * sin( uTime * 0.31 + p.y * 1.3 );
  n = normalize( vec3( n.x / 0.95, n.y, n.z / max( gz, 0.12 ) ) );
  vPress = 1.0 - gz;
}`;

const FRAG_PARS = /* glsl */ `
uniform vec3 uBack; uniform vec3 uThrough;
varying vec3 vClothPos; varying float vPress;`;

export interface CurtainUniforms {
  uOpen: { value: THREE.Vector4 };
  uTime: { value: number };
  uSway: { value: number };
  uBack: { value: THREE.Color };
  uThrough: { value: THREE.Color };
}

/** Cloth lit from both sides: what falls on its window side glows through, weighted by the weave's transmission. */
function clothMaterial(m: THREE.MeshStandardMaterial, u: CurtainUniforms, through: THREE.Color, moves: boolean): THREE.MeshStandardMaterial {
  const own = { uThrough: { value: through } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, own);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace(
        '#include <beginnormal_vertex>',
        moves
          ? 'vec3 objectNormal = normal; vec3 clothP = position; drape( clothP, objectNormal );'
          : /* glsl */ `
  vec3 objectNormal = normal, clothP = position; vPress = 0.0; float hemS = 1.0 - clamp( position.y / 3.0, 0.0, 1.0 );
  clothP.x -= uSway * 1.6 * hemS * hemS * ( 0.5 + 0.5 * sin( uTime * 0.6 + position.z * 3.0 ) );
  clothP.z += uSway * hemS * sin( uTime * 0.37 + position.y );`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = clothP; vClothPos = clothP;');
    // Slivers of cloth just round the crest of a fold keep the crest's light; only a real look at the back turns the normal.
    const begin = swap(
      THREE.ShaderChunk.normal_fragment_begin,
      'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;',
      'float faceDirection = dot( normalize( vNormal ), normalize( vViewPosition ) ) < -0.25 ? - 1.0 : 1.0;',
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <normal_fragment_begin>', begin)
      // The light grid's last column stands behind the cloth; the room side is lit by the room.
      .replace(
        '#include <lights_fragment_begin>',
        swap(
          THREE.ShaderChunk.lights_fragment_begin,
          'getLightProbeGridIrradiance( probeWorldPos, probeWorldNormal )',
          'getLightProbeGridIrradiance( probeWorldPos - vec3( 0.32, 0.0, 0.0 ), probeWorldNormal )',
        ),
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
  // Window side: sky plus sun on the back of the cloth. The deeper the fold and the harder it is pressed, the less gets through.
  float open = mix( 1.0, 0.45, vPress ) * mix( 0.72, 1.0, smoothstep( 1.47, 1.64, vClothPos.x ) );
  vec3 back = uBack;
  #if NUM_DIR_LIGHTS > 0
    if ( directionalLights[ 0 ].color != vec3( 0.0 ) )
      back += directionalLights[ 0 ].color * abs( dot( normal, directionalLights[ 0 ].direction ) ) * getShadowSun();
  #endif
  reflectedLight.indirectDiffuse += back * uThrough * open * RECIPROCAL_PI;`,
      )
      .replace(
        'void main() {',
        /* glsl */ `
#if NUM_DIR_LIGHTS > 0
float getShadowSun() {
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    // The cloth itself is the first thing the sun meets: look a hand's breadth toward the window.
    vec4 c = vDirectionalShadowCoord[ 0 ];
    c.z -= 0.012 * c.w;
    return getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1.0,
      directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, c );
  #else
    return 1.0;
  #endif
}
#endif
void main() {`,
      );
  };
  m.customProgramCacheKey = () => (moves ? 'cloth1' : 'sheer1');
  return m;
}

/** The heavy curtain (two halves that draw aside) and the sheer strip. */
export class Curtains {
  readonly uniforms: CurtainUniforms = {
    uOpen: { value: new THREE.Vector4() },
    uTime: { value: 0 },
    uSway: { value: 0.012 },
    uBack: { value: new THREE.Color() },
    uThrough: { value: new THREE.Color() },
  };
  /** Eased opening 0..1 as it stands now. */
  open = -1;
  private vel = 0;
  private hem = 0;
  private hemVel = 0;

  constructor(
    readonly heavy: THREE.Mesh,
    readonly sheer: THREE.Mesh,
    weave: THREE.Texture | null,
  ) {
    heavy.geometry.setAttribute('aSide', heavy.geometry.getAttribute('uv1'));
    heavy.geometry.deleteAttribute('uv1');
    const cloth = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0.63, 0.575, 0.505),
      roughness: 0.92,
      side: THREE.DoubleSide,
      sheen: 0.35,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color(0.5, 0.46, 0.4),
    });
    heavy.material = clothMaterial(cloth, this.uniforms, new THREE.Color(0.115, 0.082, 0.052), true);
    heavy.castShadow = heavy.receiveShadow = true;
    heavy.frustumCulled = false;
    heavy.customDepthMaterial = this.depthMaterial();
    const net = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.86, 0.85, 0.83),
      roughness: 0.9,
      side: THREE.DoubleSide,
      transparent: true,
      forceSinglePass: true,
      opacity: 0.58,
      depthWrite: false,
    });
    if (weave) {
      net.normalMap = weave;
      net.normalScale.set(0.4, 0.4);
    }
    sheer.material = clothMaterial(net, this.uniforms, new THREE.Color(0.42, 0.41, 0.39), false);
    sheer.receiveShadow = true;
    sheer.castShadow = false;
    sheer.frustumCulled = false;
    sheer.renderOrder = 3;
  }

  private depthMaterial(): THREE.MeshDepthMaterial {
    const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    d.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace(
        '#include <begin_vertex>',
        // Its hem reaches through the floor here, or the sun slips under it and scribbles the folds on the boards.
        `vec3 transformed = position; vec3 unusedN = vec3( 1.0, 0.0, 0.0 ); drape( transformed, unusedN ); vClothPos = transformed;
  if ( position.y < 0.05 ) transformed.y -= 0.1;`,
      );
    };
    d.customProgramCacheKey = () => 'clothdepth1';
    return d;
  }

  edge(side: 1 | -1, y: number, out: THREE.Vector3): THREE.Vector3 {
    const o = this.open + (this.hem - this.open) * (1 - y / 3);
    return out.set(1.5, y, SPLIT + ((side > 0 ? ASIDE.right : ASIDE.left) - SPLIT) * o);
  }
  /** Returns true while the cloth is moving enough to change the sun's shadow. */
  update(dt: number, target: number, calm: boolean): boolean {
    const u = this.uniforms;
    if (this.open < 0) {
      this.open = this.hem = target;
    }
    // Critically damped pull on the rail; the hem follows and swings once past.
    const h = Math.min(dt, 0.05);
    this.vel += ((target - this.open) * 9 - this.vel * 6) * h;
    this.open += this.vel * h;
    this.hemVel += ((this.open - this.hem) * 26 - this.hemVel * 4.6) * h;
    this.hem += this.hemVel * h;
    u.uOpen.value.set(this.open, this.hem, this.open, this.hem);
    u.uTime.value += h;
    u.uSway.value = calm ? 0.004 : 0.014;
    return Math.abs(this.vel) + Math.abs(this.hemVel) > 0.002;
  }
}
