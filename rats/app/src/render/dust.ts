import * as THREE from 'three';

/**
 * Motes that show only where the beam from the window passes: every point looks itself up in the sun's shadow map.
 * They are drawn by themselves over the finished picture. The blur of the background knows depth only of solid things, so a mote put
 * through it would come out as a cluster of dots; here each one is its own soft disc, as wide and as faint as its distance from focus asks.
 */
export class Dust {
  readonly scene = new THREE.Scene();
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  constructor(
    count: number,
    private sun: THREE.DirectionalLight,
    pixelScale: { value: number },
  ) {
    const g = new THREE.BufferGeometry(),
      p = new Float32Array(count * 3),
      r = new Float32Array(count * 4);
    let s = 12345;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      p[i * 3] = -2.85 + 4.4 * Math.pow(rnd(), 0.8);
      p[i * 3 + 1] = 0.05 + 2.8 * rnd();
      p[i * 3 + 2] = -1.9 + 3.4 * rnd();
      for (let k = 0; k < 4; k++) r[i * 4 + k] = rnd();
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(r, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uExposure: { value: 1 },
        uFocus: { value: new THREE.Vector3() },
        tDepth: { value: null },
        uRange: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uCol: { value: new THREE.Color() },
        uDir: { value: new THREE.Vector3() },
        uMap: { value: null },
        uMat: { value: new THREE.Matrix4() },
        uPx: pixelScale,
      },
      vertexShader: /* glsl */ `
uniform float uTime, uPx; uniform vec3 uCol, uDir, uFocus; uniform mat4 uMat; uniform highp sampler2DShadow uMap;
attribute vec4 aRand; varying vec3 vCol; varying float vZ;
void main() {
  vec3 p = position; float t = uTime;
  // slow convection: up along the sunny side, down along the wall, with a wander of its own per mote
  vec3 k = 0.6 + aRand.xyz * 1.7;
  p += 0.11 * vec3(
    sin( t * 0.071 * k.x + aRand.x * 40.0 ) + 0.5 * sin( t * 0.19 * k.y + p.y * 2.0 ),
    sin( t * 0.083 * k.y + aRand.y * 40.0 ) + 0.4 * sin( t * 0.23 * k.z + p.x * 2.2 ),
    sin( t * 0.067 * k.z + aRand.z * 40.0 ) );
  p.y = mod( p.y - t * ( 0.0012 + 0.004 * aRand.w ), 2.85 ) + 0.03;
  vec4 c = uMat * vec4( p, 1.0 ); c.xyz /= c.w;
  float lit = c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 ? texture( uMap, vec3( c.xy, c.z - 0.001 ) ) : 0.0;
  vec4 v = viewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * v;
  float d = - v.z, own = ( 0.0008 + 0.0012 * aRand.w * aRand.w ) * uPx / max( d, 0.12 );
  // uFocus: distance, aperture, widest blur in pixels (post.ts)
  float size = max( 2.0, own + 2.0 * min( uFocus.z, uFocus.y * abs( d - uFocus.x ) / max( d, 0.12 ) ) );
  // forward scattering: bright when looking toward the window
  float cs = dot( normalize( p - cameraPosition ), uDir ), ph = 0.22 + 0.78 * pow( 0.5 + 0.5 * cs, 5.0 );
  // The light of a mote is spread over the disc it makes; tumbling flakes glint.
  float glint = 0.65 + 0.35 * sin( t * ( 0.8 + 2.4 * aRand.z ) + aRand.x * 60.0 );
  vCol = uCol * lit * ph * glint * smoothstep( 0.15, 0.5, d ) * min( 1.0, own * own * 1.6 / ( size * size ) );
  vZ = d; gl_PointSize = min( size, 24.0 );
  if ( lit <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`,
      fragmentShader: /* glsl */ `
uniform highp sampler2D tDepth; uniform vec3 uRange; uniform float uExposure;
varying vec3 vCol; varying float vZ;
void main() {
  if ( uRange.z > 0.0 ) {
    float z = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r;
    if ( uRange.x * uRange.y / ( uRange.y - z * ( uRange.y - uRange.x ) ) < vZ ) discard;
  }
  float r = length( gl_PointCoord - 0.5 ) * 2.0;
  vec3 c = vCol * uExposure * smoothstep( 1.0, 0.45, r );
  // A speck in a sunbeam is a hint, never a lamp.
  gl_FragColor = vec4( 0.34 * c / ( 1.0 + max( c.r, max( c.g, c.b ) ) ), 1.0 );
}`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.name = 'dust';
    this.scene.add(this.points);
  }
  count(n: number): void {
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0;
  }
  /** Blur of the picture the motes are drawn over, and the depth of what may stand before them (null: the canvas has it). */
  over(focus: THREE.Vector3, depth: THREE.Texture | null, camera: THREE.PerspectiveCamera): void {
    const u = this.points.material.uniforms;
    u.uFocus.value.copy(focus);
    u.tDepth.value = depth;
    u.uRange.value.set(camera.near, camera.far, depth ? 1 : 0);
  }
  update(time: number, beam: THREE.Color, exposure: number): void {
    const u = this.points.material.uniforms,
      sh = this.sun.shadow;
    u.uTime.value = time;
    u.uCol.value.copy(beam);
    u.uExposure.value = exposure;
    u.uDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();
    u.uMap.value = sh.map?.depthTexture ?? null;
    u.uMat.value.copy(sh.matrix);
    this.points.material.visible = !!u.uMap.value && beam.g > 0.002;
  }
}
