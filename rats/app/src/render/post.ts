import * as THREE from 'three';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

/**
 * HDR picture chain: multisampled scene -> ambient occlusion from depth -> depth of field -> bloom -> grade, tone map, dither ->
 * edge filter for what multisampling cannot catch (glints on gold rods, wires against the window).
 * Low quality never comes here: it draws straight to the canvas.
 */
export interface PostOptions {
  samples: number;
  ao: 0 | 1 | 2;
  bloom: number;
  dof: 0 | 1 | 2;
}

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
const DEPTH = /* glsl */ `
uniform float uNear, uFar;
float viewZ( float d ) { return uNear * uFar / ( uFar - d * ( uFar - uNear ) ); }`;

const AO = /* glsl */ `
varying vec2 vUv; uniform highp sampler2D tDepth; uniform vec2 uTexel, uProj; uniform float uRadius;
${DEPTH}
vec3 pos( vec2 uv ) { float z = viewZ( texture2D( tDepth, uv ).r ); return vec3( ( uv * 2.0 - 1.0 ) * uProj * z, - z ); }
void main() {
  vec3 p = pos( vUv );
  if ( - p.z > 9.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  // Normal from whichever neighbour lies on the same surface.
  vec3 r = pos( vUv + vec2( uTexel.x, 0.0 ) ) - p, l = p - pos( vUv - vec2( uTexel.x, 0.0 ) ), u = pos( vUv + vec2( 0.0, uTexel.y ) ) - p, d = p - pos( vUv - vec2( 0.0, uTexel.y ) );
  vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( d.z ) ? u : d ) ), v = normalize( - p );
  vec2 px = gl_FragCoord.xy;
  float noise = fract( 52.9829189 * fract( dot( px, vec2( 0.06711056, 0.00583715 ) ) ) ), jit = fract( noise * 7.13 + 0.5 );
  float rad = min( uRadius / ( - p.z * uProj.y * 2.0 ), 0.22 );            // screen height units
  float sum = 0.0;
  for ( int s = 0; s < SLICES; s ++ ) {
    float a = ( float( s ) + noise ) * 3.14159265 / float( SLICES );
    vec2 dir = vec2( cos( a ) * uTexel.x / uTexel.y, sin( a ) );
    vec3 sd = vec3( cos( a ), sin( a ), 0.0 );
    vec3 od = sd - v * dot( sd, v ), ax = normalize( cross( sd, v ) ), pn = n - ax * dot( n, ax );
    float ln = length( pn ), g = sign( dot( od, pn ) ) * acos( clamp( dot( pn, v ) / max( ln, 1e-4 ), -1.0, 1.0 ) );
    float h1 = -1.0, h2 = -1.0;
    for ( int i = 0; i < STEPS; i ++ ) {
      float t = ( float( i ) + jit ) / float( STEPS ); t = t * t * rad + uTexel.y * 1.5;
      vec3 a1 = pos( vUv + dir * t ) - p, a2 = pos( vUv - dir * t ) - p;
      float l1 = length( a1 ), l2 = length( a2 );
      h1 = max( h1, mix( -1.0, dot( a1, v ) / l1, clamp( 1.6 - 1.6 * l1 / uRadius, 0.0, 1.0 ) ) );
      h2 = max( h2, mix( -1.0, dot( a2, v ) / l2, clamp( 1.6 - 1.6 * l2 / uRadius, 0.0, 1.0 ) ) );
    }
    float t1 = - acos( h2 ), t2 = acos( h1 );
    t1 = g + max( t1 - g, - 1.5707963 ); t2 = g + min( t2 - g, 1.5707963 );
    sum += ln * 0.25 * ( - cos( 2.0 * t1 - g ) + cos( g ) + 2.0 * t1 * sin( g ) - cos( 2.0 * t2 - g ) + cos( g ) + 2.0 * t2 * sin( g ) );
  }
  float ao = clamp( sum / float( SLICES ), 0.0, 1.0 );
  gl_FragColor = vec4( mix( ao, 1.0, smoothstep( 6.0, 9.0, - p.z ) ), - p.z, 0.0, 1.0 );
}`;

const AO_BLUR = /* glsl */ `
varying vec2 vUv; uniform sampler2D tAo; uniform vec2 uDir;
void main() {
  vec2 c = texture2D( tAo, vUv ).rg; float s = c.r, w = 1.0;
  for ( int i = -3; i <= 3; i ++ ) { if ( i == 0 ) continue;
    vec2 t = texture2D( tAo, vUv + uDir * float( i ) ).rg; float k = exp( - abs( t.g - c.g ) / ( 0.012 * c.g + 1e-4 ) ) * ( 1.0 - abs( float( i ) ) * 0.2 );
    s += t.r * k; w += k; }
  gl_FragColor = vec4( s / w, c.g, 0.0, 1.0 );
}`;

const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst, uKnee;
vec3 s( float x, float y ) { return texture2D( tSrc, vUv + vec2( x, y ) * uTexel ).rgb; }
vec3 soft( vec3 c ) { if ( uFirst < 0.5 ) return c; float l = max( c.r, max( c.g, c.b ) ); return c / ( 1.0 + l * uKnee * 0.12 ); }
void main() {
  vec3 c = soft( s( 0.0, 0.0 ) ) * 0.125;
  c += ( soft( s( -1.0, -1.0 ) ) + soft( s( 1.0, -1.0 ) ) + soft( s( -1.0, 1.0 ) ) + soft( s( 1.0, 1.0 ) ) ) * 0.125;
  c += ( soft( s( -2.0, 0.0 ) ) + soft( s( 2.0, 0.0 ) ) + soft( s( 0.0, -2.0 ) ) + soft( s( 0.0, 2.0 ) ) ) * 0.0625;
  c += ( soft( s( -2.0, -2.0 ) ) + soft( s( 2.0, -2.0 ) ) + soft( s( -2.0, 2.0 ) ) + soft( s( 2.0, 2.0 ) ) ) * 0.03125;
  gl_FragColor = vec4( min( c, vec3( 200.0 ) ), 1.0 );
}`;
const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uMix;
vec3 s( float x, float y ) { return texture2D( tSrc, vUv + vec2( x, y ) * uTexel ).rgb; }
void main() {
  vec3 c = s( 0.0, 0.0 ) * 0.25 + ( s( -1.0, 0.0 ) + s( 1.0, 0.0 ) + s( 0.0, -1.0 ) + s( 0.0, 1.0 ) ) * 0.125 + ( s( -1.0, -1.0 ) + s( 1.0, -1.0 ) + s( -1.0, 1.0 ) + s( 1.0, 1.0 ) ) * 0.0625;
  gl_FragColor = vec4( c, uMix );
}`;

const COC = /* glsl */ `
float coc( float z ) { return clamp( uAperture * ( z - uFocus ) / max( z, 0.02 ), - uMaxCoc, uMaxCoc ); }`;
const DOF = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform highp sampler2D tDepth; uniform vec2 uTexel; uniform float uAperture, uFocus, uMaxCoc;
${DEPTH}${COC}
// Golden-angle disc. Each sample counts where its own blur reaches this pixel, so sharp things never bleed outward.
void main() {
  float z = viewZ( texture2D( tDepth, vUv ).r ), c0 = coc( z );
  float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
  vec3 far = min( texture2D( tSrc, vUv ).rgb, vec3( 30.0 ) ) , near = vec3( 0.0 ); float wf = 1.0, wn = 0.0;
  for ( int i = 1; i < TAPS; i ++ ) {
    float r = sqrt( float( i ) / float( TAPS ) ), a = float( i ) * 2.39996323 + noise;
    vec2 o = vec2( cos( a ), sin( a ) ) * r * uMaxCoc;                       // in screen heights
    vec2 uv = vUv + o * vec2( uTexel.x / uTexel.y, 1.0 );
    float zs = viewZ( texture2D( tDepth, uv ).r ), cs = coc( zs ), d = r * uMaxCoc;
    vec3 s = min( texture2D( tSrc, uv ).rgb, vec3( 30.0 ) );
    float reach = zs > z ? min( abs( c0 ), abs( cs ) ) : abs( cs );
    float k = smoothstep( 0.0, uTexel.y * 1.5, reach - d + uTexel.y * 0.75 );
    far += s * k; wf += k;
    if ( cs < 0.0 ) { float kn = smoothstep( 0.0, uTexel.y * 1.5, - cs - d + uTexel.y * 0.75 ); near += s * kn; wn += kn; }
  }
  float cover = clamp( wn / float( TAPS ) * 3.0, 0.0, 1.0 );
  vec3 c = far / wf; if ( wn > 0.0 ) c = mix( c, near / wn, cover );
  float blur = max( smoothstep( uTexel.y * 0.35, uTexel.y * 1.6, abs( c0 ) ), cover );
  gl_FragColor = vec4( c, blur );
}`;

const FINAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc, tAo, tBloom, tDof; uniform highp sampler2D tDepth; uniform vec2 uTexel, uAoTexel; uniform float uAoOn, uBloom, uDofOn, uTime, uVignette;
#include <tonemapping_pars_fragment>
${DEPTH}
float aoAt( vec2 uv ) {
  // Joint upsample of the half-size occlusion.
  float z = viewZ( texture2D( tDepth, uv ).r ), s = 0.0, w = 1e-4;
  for ( int y = 0; y < 2; y ++ ) for ( int x = 0; x < 2; x ++ ) {
    vec2 q = ( floor( uv / uAoTexel - 0.5 ) + vec2( float( x ), float( y ) ) + 0.5 ) * uAoTexel; vec2 t = texture2D( tAo, q ).rg;
    float k = exp( - abs( t.g - z ) / ( 0.02 * z + 1e-4 ) ) + 1e-3; s += t.r * k; w += k; }
  return s / w;
}
void main() {
  vec3 c = texture2D( tSrc, vUv ).rgb;
  if ( uDofOn > 0.5 ) { vec4 d = texture2D( tDof, vUv ); c = mix( c, d.rgb, d.a ); }
  if ( uAoOn > 0.5 ) {
    float a = aoAt( vUv ), l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Bright things (lamps, sky) hide their own occlusion; coloured surfaces bounce light into the crease.
    a = mix( a, 1.0, smoothstep( 1.5, 5.0, l ) );
    vec3 tint = clamp( c / max( l, 1e-4 ), 0.0, 1.6 );
    c *= mix( vec3( a ), vec3( 1.0 ), ( 1.0 - a ) * 0.28 * tint );
  }
  if ( uBloom > 0.0 ) c = mix( c, texture2D( tBloom, vUv ).rgb, uBloom );
  vec2 q = ( vUv - 0.5 ) * vec2( 1.0, 0.82 ); c *= 1.0 - uVignette * smoothstep( 0.12, 0.55, dot( q, q ) );
  gl_FragColor = sRGBTransferOETF( vec4( CustomToneMapping( max( c, vec3( 0.0 ) ) ), 1.0 ) );
  // Triangular noise of one 8-bit step: no bands on smooth walls.
  vec3 n = vec3( gl_FragCoord.xy, uTime ); n = fract( n.xyx * vec3( 0.1031, 0.1030, 0.0973 ) ); n += dot( n, n.yxz + 33.33 );
  gl_FragColor.rgb += ( fract( ( n.xxy + n.yxx ) * n.zyx ) + fract( ( n.yyx + n.zxy ) * n.xzy ) - 1.0 ) / 255.0;
}`;

const LEVELS = 6;
const NEEDS_DEPTH = ['ao', 'dof', 'final'] as const;

export class Post {
  private scene!: THREE.WebGLRenderTarget;
  private ao: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private dof: THREE.WebGLRenderTarget;
  private graded: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private mats: Record<'ao' | 'blur' | 'down' | 'up' | 'dof' | 'final' | 'edges', THREE.ShaderMaterial>;
  private quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2));
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private w = 4;
  private h = 4;
  private o: PostOptions = { samples: 4, ao: 1, bloom: 0.05, dof: 1 };
  private focus = 1;
  private strength = 0;
  private frame = 0;

  constructor(private r: THREE.WebGLRenderer) {
    const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.ao = [rt({ format: THREE.RGFormat }), rt({ format: THREE.RGFormat })];
    this.dof = rt();
    this.graded = rt({ type: THREE.UnsignedByteType });
    for (let i = 0; i < LEVELS; i++) this.chain.push(rt());
    this.quad.frustumCulled = false;
    const mk = (fragmentShader: string, uniforms: Record<string, unknown>, extra: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.NoBlending,
        uniforms: Object.fromEntries(
          Object.entries({ uNear: 0.02, uFar: 40, uTexel: new THREE.Vector2(), ...uniforms }).map(([k, v]) => [k, { value: v }]),
        ),
        ...extra,
      });
    this.mats = {
      ao: mk(AO, { tDepth: null, uProj: new THREE.Vector2(), uRadius: 0.16 }, { defines: { SLICES: 2, STEPS: 4 } }),
      blur: mk(AO_BLUR, { tAo: null, uDir: new THREE.Vector2() }),
      down: mk(DOWN, { tSrc: null, uFirst: 0, uKnee: 1 }),
      up: mk(
        UP,
        { tSrc: null, uMix: 0.6 },
        { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true },
      ),
      dof: mk(DOF, { tSrc: null, tDepth: null, uAperture: 0, uFocus: 1, uMaxCoc: 0.012 }, { defines: { TAPS: 28 } }),
      final: mk(FINAL, {
        tSrc: null,
        tAo: null,
        tBloom: null,
        tDof: null,
        tDepth: null,
        uAoTexel: new THREE.Vector2(),
        uAoOn: 0,
        uBloom: 0,
        uDofOn: 0,
        uTime: 0,
        uVignette: 0.16,
        toneMappingExposure: 1,
      }),
      edges: mk(FXAAShader.fragmentShader, { tDiffuse: this.graded.texture, resolution: new THREE.Vector2() }),
    };
    this.build();
  }

  private build(): void {
    this.scene?.depthTexture?.dispose();
    this.scene?.dispose();
    this.scene = new THREE.WebGLRenderTarget(this.w, this.h, {
      type: THREE.HalfFloatType,
      samples: this.o.samples,
      depthTexture: new THREE.DepthTexture(this.w, this.h, THREE.UnsignedIntType),
    });
  }
  configure(o: PostOptions): void {
    const rebuild = o.samples !== this.o.samples;
    this.o = { ...o };
    const a = this.mats.ao,
      slices = o.ao === 2 ? 3 : 2,
      steps = o.ao === 2 ? 6 : 4;
    if (a.defines!.SLICES !== slices) {
      a.defines!.SLICES = slices;
      a.defines!.STEPS = steps;
      a.needsUpdate = true;
    }
    const d = this.mats.dof,
      taps = o.dof === 2 ? 48 : 28;
    if (d.defines!.TAPS !== taps) {
      d.defines!.TAPS = taps;
      d.needsUpdate = true;
    }
    if (rebuild) this.build();
  }
  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.scene.setSize(w, h);
    const hw = Math.max(2, w >> 1),
      hh = Math.max(2, h >> 1);
    this.ao[0].setSize(hw, hh);
    this.ao[1].setSize(hw, hh);
    this.dof.setSize(w, h);
    this.graded.setSize(w, h);
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }
  /** Focus distance and how much of the effect to show (0..1, eased by the stage). */
  setFocus(metres: number, strength: number): void {
    this.focus = metres;
    this.strength = strength;
  }

  /** The picture the scene is drawn into. */
  get target(): THREE.WebGLRenderTarget {
    return this.scene;
  }
  /** Makes the shaders of the chain ready. */
  async warm(): Promise<void> {
    const wait = Object.values(this.mats).map(m => {
      this.quad.material = m;
      this.r.setRenderTarget(m === this.mats.edges ? null : this.graded);
      return this.r.compileAsync(this.quad, this.cam);
    });
    this.r.setRenderTarget(null);
    await Promise.all(wait);
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.r.setRenderTarget(to);
    this.r.render(this.quad, this.cam);
  }

  render(world: THREE.Scene, cam: THREE.PerspectiveCamera): void {
    const r = this.r,
      M = this.mats,
      tx = 1 / this.w,
      ty = 1 / this.h,
      depth = this.scene.depthTexture!;
    r.setRenderTarget(this.scene);
    r.render(world, cam);
    const auto = r.shadowMap.autoUpdate,
      need = r.shadowMap.needsUpdate,
      clear = r.autoClear;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = false;
    r.autoClear = false;
    for (const k of NEEDS_DEPTH) {
      M[k].uniforms.uNear.value = cam.near;
      M[k].uniforms.uFar.value = cam.far;
      M[k].uniforms.tDepth.value = depth;
    }

    if (this.o.ao) {
      const u = M.ao.uniforms,
        b = M.blur.uniforms,
        ax = 1 / this.ao[0].width,
        ay = 1 / this.ao[0].height,
        t = Math.tan((cam.fov * Math.PI) / 360);
      u.uTexel.value.set(ax, ay);
      u.uProj.value.set(t * cam.aspect, t);
      this.pass(M.ao, this.ao[0]);
      b.tAo.value = this.ao[0].texture;
      b.uDir.value.set(ax, 0);
      this.pass(M.blur, this.ao[1]);
      b.tAo.value = this.ao[1].texture;
      b.uDir.value.set(0, ay);
      this.pass(M.blur, this.ao[0]);
    }
    const dof = this.o.dof > 0 && this.strength > 0.01;
    if (dof) {
      const u = M.dof.uniforms;
      u.tSrc.value = this.scene.texture;
      u.uTexel.value.set(tx, ty);
      u.uFocus.value = this.focus;
      // A 40 mm lens at f/4 on the eye's behalf, eased off for things far away.
      u.uAperture.value = ((0.0155 * this.strength) / Math.max(0.25, this.focus)) * 0.55;
      u.uMaxCoc.value = 0.016 * this.strength;
      this.pass(M.dof, this.dof);
    }
    if (this.o.bloom > 0) {
      const d = M.down.uniforms,
        u = M.up.uniforms;
      let src: THREE.WebGLRenderTarget = this.scene;
      for (let i = 0; i < LEVELS; i++) {
        d.tSrc.value = src.texture;
        d.uTexel.value.set(1 / src.width, 1 / src.height);
        d.uFirst.value = i ? 0 : 1;
        this.pass(M.down, this.chain[i]);
        src = this.chain[i];
      }
      for (let i = LEVELS - 1; i > 0; i--) {
        u.tSrc.value = this.chain[i].texture;
        u.uTexel.value.set(1 / this.chain[i].width, 1 / this.chain[i].height);
        this.pass(M.up, this.chain[i - 1]);
      }
    }
    const f = M.final.uniforms;
    f.tSrc.value = this.scene.texture;
    f.tAo.value = this.ao[0].texture;
    f.tBloom.value = this.chain[0].texture;
    f.tDof.value = this.dof.texture;
    f.uTexel.value.set(tx, ty);
    f.uAoTexel.value.set(1 / this.ao[0].width, 1 / this.ao[0].height);
    f.uAoOn.value = this.o.ao ? 1 : 0;
    f.uBloom.value = this.o.bloom;
    f.uDofOn.value = dof ? 1 : 0;
    f.uTime.value = this.frame = (this.frame + 1) % 251;
    f.toneMappingExposure.value = r.toneMappingExposure;
    this.pass(M.final, this.graded);
    M.edges.uniforms.resolution.value.set(tx, ty);
    this.pass(M.edges, null);
    r.shadowMap.autoUpdate = auto;
    r.shadowMap.needsUpdate = need;
    r.autoClear = clear;
  }
}
