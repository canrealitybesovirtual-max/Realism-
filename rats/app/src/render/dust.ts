import * as THREE from 'three';

/** Motes that show only where the beam from the window passes: every point looks itself up in the sun's shadow map. */
export class Dust {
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
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uCol: { value: new THREE.Color() },
        uDir: { value: new THREE.Vector3() },
        uMap: { value: null },
        uMat: { value: new THREE.Matrix4() },
        uPx: pixelScale,
      },
      vertexShader: /* glsl */ `
uniform float uTime, uPx; uniform vec3 uCol, uDir; uniform mat4 uMat; uniform highp sampler2DShadow uMap;
attribute vec4 aRand; varying vec3 vCol; varying float vSoft;
void main() {
  vec3 p = position; float t = uTime;
  // slow convection: up along the sunny side, down along the wall, with a wander of its own per mote
  vec3 k = 0.6 + aRand.xyz * 1.7;
  p += 0.11 * vec3( sin( t * 0.071 * k.x + aRand.x * 40.0 ) + 0.5 * sin( t * 0.19 * k.y + p.y * 2.0 ), sin( t * 0.083 * k.y + aRand.y * 40.0 ) + 0.4 * sin( t * 0.23 * k.z + p.x * 2.2 ), sin( t * 0.067 * k.z + aRand.z * 40.0 ) );
  p.y = mod( p.y - t * ( 0.0012 + 0.004 * aRand.w ), 2.85 ) + 0.03;
  vec4 c = uMat * vec4( p, 1.0 ); c.xyz /= c.w;
  float lit = c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 ? texture( uMap, vec3( c.xy, c.z - 0.001 ) ) : 0.0;
  vec4 v = viewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * v;
  float d = - v.z, size = ( 0.0012 + 0.0022 * aRand.w * aRand.w ) * uPx / max( d, 0.12 );
  // forward scattering: bright when looking toward the window
  float cs = dot( normalize( p - cameraPosition ), uDir ), ph = 0.28 + 0.72 * pow( 0.5 + 0.5 * cs, 5.0 );
  // sub-pixel motes keep one pixel and lose light instead; tumbling flakes glint
  float vis = min( 1.0, size * size / 2.2 ), glint = 0.65 + 0.35 * sin( t * ( 0.8 + 2.4 * aRand.z ) + aRand.x * 60.0 );
  vCol = uCol * lit * ph * vis * glint * smoothstep( 0.1, 0.35, d ) * 3.2;
  vSoft = size; gl_PointSize = clamp( size, 1.5, 9.0 );
  if ( lit <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`,
      fragmentShader: /* glsl */ `
varying vec3 vCol; varying float vSoft;
void main() {
  float r = length( gl_PointCoord - 0.5 ) * 2.0;
  gl_FragColor = vec4( min( vCol * smoothstep( 1.0, 0.15, r ), vec3( 6.0 ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.name = 'dust';
  }
  count(n: number): void {
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0;
  }
  update(time: number, beam: THREE.Color): void {
    const u = this.points.material.uniforms,
      sh = this.sun.shadow;
    u.uTime.value = time;
    u.uCol.value.copy(beam);
    u.uDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();
    u.uMap.value = sh.map?.depthTexture ?? null;
    u.uMat.value.copy(sh.matrix);
    this.points.material.visible = !!u.uMap.value && beam.g > 0.002;
  }
}
