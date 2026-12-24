import * as THREE from 'three';
import type { Daylight } from './daylight';

/**
 * Outside the window: a garden photographed under cloud (sky keyed out) on a wide curved screen, in front of a painted sky with
 * sun glow, moon and stars. Where the sun falls on lawn, trees and house was worked out for four hours of the day
 * (tools/room/gardenlight.py); at night the house has its windows lit. And the window panes themselves.
 */
/** Hours of the four pictures in sunlit.webp: top left, top right, bottom left, bottom right. */
const SUN_HOURS = [8, 12.3, 16, 18.8] as const;

const AZ = (88 * Math.PI) / 180,
  EL_TOP = (60 * Math.PI) / 180,
  EL_BOTTOM = (-56 * Math.PI) / 180;

const FRAG = /* glsl */ `
uniform sampler2D tView, tSunlit; uniform vec4 uHours;
uniform vec3 uZenith, uHorizon, uGarden, uGardenSun, uSunDir, uSunCol, uMoonDir, uLamp;
uniform float uNight, uDusk, uGain, uDrift, uBlend, uPale;
varying vec3 vDir;
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float box( vec2 p, vec4 r ) {
  vec2 a = smoothstep( r.xy - 0.0015, r.xy + 0.0015, p ) * ( 1.0 - smoothstep( r.zw - 0.0015, r.zw + 0.0015, p ) );
  return a.x * a.y;
}
// Sunlight on the garden, between the two pictures the hour lies between.
float sunlit( vec2 uv ) {
  vec2 q = clamp( uv, 0.002, 0.998 ) * 0.5;
  float a = texture2D( tSunlit, q + uHours.xy ).g, b = texture2D( tSunlit, q + uHours.zw ).g;
  return mix( a * a, b * b, uBlend );
}
void main() {
  vec3 d = normalize( vDir );
  float az = atan( d.z, d.x ), el = asin( clamp( d.y, -1.0, 1.0 ) );
  vec2 uv = vec2( az / ${(2 * AZ).toFixed(5)} + 0.5, ( ${EL_TOP.toFixed(5)} - el ) / ${(EL_TOP - EL_BOTTOM).toFixed(5)} );
  // sky
  float h = clamp( d.y, 0.0, 1.0 );
  vec3 sky = mix( uHorizon, uZenith, pow( h, 0.58 ) );
  vec2 cp = d.xz / ( d.y + 0.16 ) * 1.3 + vec2( uDrift, uDrift * 0.21 );
  float cl = vnoise( cp * 1.4 ) * 0.55 + vnoise( cp * 3.1 + 7.0 ) * 0.28 + vnoise( cp * 7.3 + 3.0 ) * 0.17;
  cl = smoothstep( 0.5 + 0.1 * sin( uDrift * 5.0 ), 0.86, cl ) * smoothstep( 0.0, 0.12, d.y ) * ( 1.0 - uNight );
  float s = max( dot( d, uSunDir ), 0.0 );
  vec3 cloudCol = uHorizon * 0.92 + uSunCol * ( 0.035 + 0.10 * pow( s, 6.0 ) );
  sky = mix( sky, cloudCol, cl * 0.62 );
  sky += uSunCol * ( 0.05 * pow( s, 24.0 ) + 0.30 * pow( s, 320.0 ) ) * ( 1.0 - 0.5 * cl );
  if ( uNight > 0.01 ) {
    vec2 g = vec2( az, el ) * 95.0, c = floor( g ); float r = hash( c );
    vec2 o = vec2( hash( c + 3.1 ), hash( c + 8.7 ) ) * 0.7 + 0.15;
    float st = smoothstep( 0.16, 0.0, length( fract( g ) - o ) ) * step( 0.93, r ) * ( r - 0.93 ) * 14.0;
    sky += vec3( 0.85, 0.92, 1.05 ) * st * 0.03 * uNight * ( 1.0 - cl ) * smoothstep( 0.05, 0.4, d.y );
    float m = dot( d, uMoonDir );
    float disc = smoothstep( 0.999940, 0.999965, m );
    sky += vec3( 0.95, 0.97, 1.0 ) * uNight * ( disc * 0.5 + 0.012 * pow( max( m, 0.0 ), 900.0 ) );
  }
  // garden
  vec4 t = texture2D( tView, uv, 0.35 );
  vec3 land = pow( t.rgb, vec3( 2.2 ) ) * 1.9;
  // The camera saw the lawn as poster green; grass is a duller, yellower colour. In reflections it is greyer still.
  float grey = dot( land, vec3( 0.25, 0.62, 0.13 ) );
  land = mix( land, vec3( grey ), 0.36 + uPale ) * vec3( 1.06, 0.94, 0.95 );
  // Failing light takes the colour with it, and the trees stand darker than the sky.
  land = mix( land, grey * vec3( 0.36, 0.42, 0.5 ), smoothstep( 0.0, 0.9, uDusk ) * 0.88 );
  vec3 lit = land * ( uGarden + uGardenSun * sunlit( uv ) );
  // haze over the far trees, in the colour of the horizon
  lit = mix( lit, uHorizon * 0.32, 0.10 * smoothstep( -0.12, -0.015, el ) * ( 1.0 - smoothstep( 0.02, 0.25, el ) ) );
  // lamps behind the panes of the house: panes are the dark parts of these three rectangles
  float pane = box( uv, vec4( 0.7475, 0.4630, 0.8325, 0.5030 ) ) + box( uv, vec4( 0.8465, 0.4540, 0.9430, 0.5180 ) ) * 0.55
    + box( uv, vec4( 0.9700, 0.4560, 1.0, 0.5140 ) );
  float dark = 1.0 - smoothstep( 0.05, 0.16, dot( land, vec3( 0.333 ) ) );
  lit += uLamp * pane * ( 0.12 + 0.88 * dark ) * ( 0.75 + 0.25 * vnoise( uv * 160.0 ) );
  // their light on the terrace wall and the lawn below
  vec2 q = ( uv - vec2( 0.845, 0.54 ) ) * vec2( 1.5, 3.4 );
  lit += land * uLamp * 0.16 * exp( - dot( q, q ) * 9.0 );
  gl_FragColor = vec4( mix( sky, lit, t.a ) * uGain, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class GardenView {
  readonly group = new THREE.Group();
  /** The view is held back against the room, the way a photographer balances a window. */
  held = 0.5;
  private mat: THREE.ShaderMaterial;
  private glass: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;

  /** photo: the garden under cloud; sunlit: the sun on it at SUN_HOURS. */
  constructor(photo: ImageBitmap, sunlit: ImageBitmap) {
    const texture = (image: ImageBitmap, mipmaps: boolean): THREE.Texture => {
      const t = new THREE.Texture(image as unknown as HTMLImageElement);
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = false;
      t.premultiplyAlpha = false;
      t.generateMipmaps = mipmaps;
      t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.anisotropy = mipmaps ? 2 : 1;
      t.needsUpdate = true;
      return t;
    };
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: FRAG,
      uniforms: {
        tView: { value: texture(photo, true) },
        tSunlit: { value: texture(sunlit, false) },
        uHours: { value: new THREE.Vector4() },
        uBlend: { value: 0 },
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uGarden: { value: new THREE.Color() },
        uGardenSun: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uSunCol: { value: new THREE.Color() },
        uMoonDir: { value: new THREE.Vector3(-1, 0, 0) },
        uLamp: { value: new THREE.Color() },
        uNight: { value: 0 },
        uDusk: { value: 0 },
        uGain: { value: 1 },
        uPale: { value: 0 },
        uDrift: { value: 0 },
      },
    });
    // Half a sphere 14 m out, centred just inside the window at eye height: leaning changes the view a little, as it should.
    const dome = new THREE.Mesh(new THREE.SphereGeometry(14, 48, 32, Math.PI / 2, Math.PI), this.mat);
    dome.position.set(0.6, 1.5, 0.1);
    dome.name = 'garden';
    dome.matrixAutoUpdate = false;
    dome.updateMatrix();
    // Reflections: between what the eye is shown and the window's real strength, or a glossy floor would outshine the garden itself.
    dome.onBeforeRender = (_r, _s, camera) => {
      const reflection = (camera as THREE.PerspectiveCamera).fov < 0;
      this.mat.uniforms.uGain.value = reflection ? Math.sqrt(this.held) : this.held;
      this.mat.uniforms.uPale.value = reflection ? 0.4 : 0;
      this.mat.uniformsNeedUpdate = true;
    };
    this.group.add(dome);

    // Panes: reflection only, added over the view.
    const g = new THREE.PlaneGeometry(2.62, 2.78);
    g.rotateY(-Math.PI / 2);
    this.glass = new THREE.Mesh(
      g,
      new THREE.MeshPhysicalMaterial({
        color: 0x000000,
        roughness: 0.02,
        metalness: 0,
        ior: 1.85, // the four faces of a double pane together
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        opacity: 0.06,
        depthWrite: false,
      }),
    );
    this.glass.position.set(1.803, 1.43, 0.14);
    this.glass.renderOrder = 1;
    this.glass.name = 'panes';
    this.group.add(this.glass);
  }
  get glassMaterial(): THREE.MeshPhysicalMaterial {
    return this.glass.material;
  }

  update(d: Daylight, time: number): void {
    const u = this.mat.uniforms;
    u.uZenith.value.copy(d.zenith);
    u.uHorizon.value.copy(d.horizon);
    u.uGarden.value.copy(d.garden);
    u.uGardenSun.value.copy(d.gardenSun);
    let i = 0;
    while (i < SUN_HOURS.length - 2 && d.hour > SUN_HOURS[i + 1]) i++;
    u.uHours.value.set((i % 2) * 0.5, (i >> 1) * 0.5, ((i + 1) % 2) * 0.5, ((i + 1) >> 1) * 0.5);
    u.uBlend.value = THREE.MathUtils.clamp((d.hour - SUN_HOURS[i]) / (SUN_HOURS[i + 1] - SUN_HOURS[i]), 0, 1);
    const sun = d.altitude > -3;
    if (sun) {
      u.uSunDir.value.copy(d.dir);
      u.uSunCol.value.copy(d.beam);
    } else {
      u.uMoonDir.value.copy(d.dir);
      u.uSunCol.value.setRGB(0, 0, 0);
    }
    u.uNight.value = d.night;
    u.uDusk.value = d.dusk;
    // Clouds travel with the clock as well as with the wind: another hour has another sky.
    u.uDrift.value = d.hour * 0.45 + time * 0.0012;
    // The neighbours go to bed around half past eleven.
    const late = d.hour > 12 ? 1 - THREE.MathUtils.smoothstep(d.hour, 23.3, 23.8) : THREE.MathUtils.smoothstep(d.hour, 4.6, 5.2) * 0.6;
    u.uLamp.value.setRGB(1, 0.6, 0.27).multiplyScalar(0.05 * THREE.MathUtils.smoothstep(d.night, 0.25, 0.8) * late);
  }
}
