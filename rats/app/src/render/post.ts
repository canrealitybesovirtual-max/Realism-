import * as THREE from 'three';

/**
 * HDR picture chain: multisampled scene -> ambient occlusion from depth -> depth of field of the shaded picture at half size -> bloom -> grade, tone map,
 * dither -> dust -> edge filter for what multisampling cannot catch (glints on gold rods, wires against the window).
 * Low quality has none of this: it is drawn straight to the canvas, or to one picture as good as the canvas (`plain`).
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
varying vec2 vUv; uniform sampler2D tSrc; uniform highp sampler2D tDepth; uniform vec2 uTexel, uProj; uniform float uRadius;
${DEPTH}
vec3 pos( vec2 uv ) { float z = viewZ( texture2D( tDepth, uv ).r ); return vec3( ( uv * 2.0 - 1.0 ) * uProj * z, - z ); }
void main() {
  vec3 p = pos( vUv );
  // Cage wire (alpha above one, see wire.ts) stands free: shade between bars finer than these pixels would only be blots.
  if ( - p.z > 9.0 || texture2D( tSrc, vUv ).a > 1.25 ) { gl_FragColor = vec4( 1.0, - p.z, 0.0, 1.0 ); return; }
  // Normal from whichever neighbour lies on the same surface.
  vec3 r = pos( vUv + vec2( uTexel.x, 0.0 ) ) - p, l = p - pos( vUv - vec2( uTexel.x, 0.0 ) ),
    u = pos( vUv + vec2( 0.0, uTexel.y ) ) - p, d = p - pos( vUv - vec2( 0.0, uTexel.y ) );
  vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( d.z ) ? u : d ) ), v = normalize( - p );
  vec2 px = gl_FragCoord.xy;
  float noise = fract( 52.9829189 * fract( dot( px, vec2( 0.06711056, 0.00583715 ) ) ) ), jit = fract( noise * 7.13 + 0.5 );
  // Close by, things are small and stand free of what is behind them: a shorter reach, and what is far in front throws no shade.
  float reach = min( uRadius, - 0.32 * p.z ), thick = - 0.1 * p.z;
  float rad = min( reach / ( - p.z * uProj.y * 2.0 ), 0.22 );            // screen height units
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
      h1 = max( h1, mix( -1.0, dot( a1, v ) / l1, clamp( 1.6 - 1.6 * l1 / reach, 0.0, 1.0 ) * clamp( 2.0 - a1.z / thick, 0.0, 1.0 ) ) );
      h2 = max( h2, mix( -1.0, dot( a2, v ) / l2, clamp( 1.6 - 1.6 * l2 / reach, 0.0, 1.0 ) * clamp( 2.0 - a2.z / thick, 0.0, 1.0 ) ) );
    }
    float t1 = - acos( h2 ), t2 = acos( h1 );
    t1 = g + max( t1 - g, - 1.5707963 ); t2 = g + min( t2 - g, 1.5707963 );
    sum += ln * 0.25 * ( - cos( 2.0 * t1 - g ) + cos( g ) + 2.0 * t1 * sin( g ) - cos( 2.0 * t2 - g ) + cos( g ) + 2.0 * t2 * sin( g ) );
  }
  // A rat's coat has worked out its own shade and says so with alpha 0 (rig/material.ts): read from depth every hair is a wall, and the coat
  // would fill with soot.
  float ao = mix( 1.0, clamp( sum / float( SLICES ), 0.0, 1.0 ), smoothstep( 0.8, 1.0, texture2D( tSrc, vUv ).a ) );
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
  vec3 c = s( 0.0, 0.0 ) * 0.25 + ( s( -1.0, 0.0 ) + s( 1.0, 0.0 ) + s( 0.0, -1.0 ) + s( 0.0, 1.0 ) ) * 0.125
    + ( s( -1.0, -1.0 ) + s( 1.0, -1.0 ) + s( -1.0, 1.0 ) + s( 1.0, 1.0 ) ) * 0.0625;
  gl_FragColor = vec4( c, uMix );
}`;

/** What occlusion does to a colour. It belongs to the scene, so it is there before the lens blurs it: laid over the blurred picture it would draw
 *  every outline back in. */
const SHADED = /* glsl */ `
uniform sampler2D tAo; uniform float uAoOn;
/** The share of a pixel, by the alpha of the scene, that takes no occlusion: wire adds to it (above 1), a coat leaves 0. */
float exempt( float a ) { return clamp( max( a - 1.0, 5.0 - 5.0 * a ), 0.0, 1.0 ); }
vec3 shaded( vec3 c, float a ) {
  // Bright things (lamps, sky) hide their own occlusion.
  a = mix( a, 1.0, smoothstep( 1.5, 5.0, dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ) );
  // In a crease between pale surfaces the light goes on bouncing: white plaster hardly darkens, wood and fur do (Jimenez 2016).
  vec3 k = clamp( c * toneMappingExposure * 0.85, 0.05, 0.88 );
  return c * max( vec3( a ), ( ( a * ( 2.0404 * k - 0.3324 ) - 4.7951 * k + 0.6417 ) * a + 2.7552 * k + 0.6903 ) * a );
}`;
const COC = /* glsl */ `
uniform float uAperture, uFocus, uMaxCoc;
float coc( float z ) { return clamp( uAperture * ( z - uFocus ) / max( z, 0.02 ), - uMaxCoc, uMaxCoc ); }`;
/** Half size: colour and blur radius (as a share of the widest, negative in front of the focus). Of four pixels only those on the same
 *  surface as the nearest are averaged, and bright specks count for less, or a glint would open into a ring of dots. */
const DOF_PRE = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform highp sampler2D tDepth; uniform vec2 uTexel; uniform float uMost;
uniform float toneMappingExposure;
${DEPTH}${COC}${SHADED}
void main() {
  vec4 s[ 4 ]; float least = 1e3, free = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    vec2 uv = vUv + ( vec2( float( i & 1 ), float( i >> 1 ) ) - 0.5 ) * uTexel; vec4 c = texture2D( tSrc, uv );
    s[ i ] = vec4( c.rgb, viewZ( texture2D( tDepth, uv ).r ) ); free += 0.25 * exempt( c.a );
    least = min( least, s[ i ].a );
  }
  vec4 sum = vec4( 0.0 );
  for ( int i = 0; i < 4; i ++ ) {
    float k = exp( - 30.0 * ( s[ i ].a / least - 1.0 ) ) / ( 1.0 + max( s[ i ].r, max( s[ i ].g, s[ i ].b ) ) );
    sum += vec4( s[ i ].rgb * k, k );
  }
  sum.rgb /= sum.a;
  if ( uAoOn > 0.5 ) sum.rgb = shaded( sum.rgb, mix( texture2D( tAo, vUv ).r, 1.0, free ) );
  // A lamp far beyond white opens into a disc of its own colour, not into a hole burnt in the picture.
  gl_FragColor = vec4( sum.rgb * min( 1.0, uMost / max( sum.r, max( sum.g, sum.b ) ) ), coc( least ) / uMaxCoc );
}`;
const DOF = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uMaxCoc;
// Is it blurred by more than a pixel for lying in front of the focus? What is sharp throws no veil: a white coat would wear a halo.
float ahead( float a, float edge ) { return smoothstep( 0.5 * edge, 1.5 * edge, a ); }
// Golden-angle disc over the half-size picture: its samples touch each other, so the disc is whole without any noise.
// Each sample counts where its own blur reaches this pixel, so sharp things never bleed outward.
void main() {
  vec4 c = texture2D( tSrc, vUv ); float c0 = abs( c.a ), edge = uTexel.y / uMaxCoc, least = 4.0 / float( TAPS );
  // How far this pixel itself lies in front of the focus. The rim of such a thing is see-through in a real lens: behind it goes whatever
  // of the background the disc still finds beside it, or the blur would stop dead at the outline.
  float front = smoothstep( edge, 3.0 * edge, - c.a );
  float wf = mix( 1.0, 1e-3, front ), wn = ahead( - c.a, edge ) / max( c.a * c.a, least );
  vec3 far = c.rgb * wf, near = c.rgb * wn;
  for ( int i = 1; i < TAPS; i ++ ) {
    float d = sqrt( float( i ) / float( TAPS ) ), a = float( i ) * 2.39996323;
    vec4 s = texture2D( tSrc, vUv + vec2( cos( a ) * uTexel.x / uTexel.y, sin( a ) ) * d * uMaxCoc );
    float reach = s.a > c.a ? min( c0, abs( s.a ) ) : abs( s.a );
    float k = mix( smoothstep( - edge, edge, reach - d ), smoothstep( 0.25, 0.7, ( s.a - c.a ) / max( c0, 1e-3 ) ), front );
    far += s.rgb * k; wf += k;
    // In front of the focus the light of a point is spread over its own disc: a wire becomes a faint veil, a paw stays solid.
    float kn = ahead( - s.a, edge ) * smoothstep( - edge, edge, - s.a - d ) / max( s.a * s.a, least );
    near += s.rgb * kn; wn += kn;
  }
  float cover = clamp( wn / float( TAPS ), 0.0, 1.0 );
  vec3 o = far / wf; if ( wn > 0.0 ) o = mix( o, near / wn, cover );
  gl_FragColor = vec4( o, cover );
}`;

/** The disc has fewer samples than pixels: each result is mixed with those round it, as far off as the samples lie apart. */
const DOF_FILL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDof, tPre; uniform vec2 uTexel; uniform float uMaxCoc;
void main() {
  vec4 c = texture2D( tDof, vUv ); float own = texture2D( tPre, vUv ).a, wide = 1.15 * uMaxCoc * max( abs( own ), c.a ) / sqrt( float( TAPS ) );
  vec3 sum = c.rgb; float w = 1.0, cover = c.a;
  for ( int i = 0; i < 8; i ++ ) {
    float a = float( i ) * 0.7853982 + 0.39, d = ( i & 1 ) == 0 ? 1.0 : 1.7;
    vec2 uv = vUv + vec2( cos( a ) * uTexel.x / uTexel.y, sin( a ) ) * wide * d;
    vec4 s = texture2D( tDof, uv ); float k = exp( - 9.0 * abs( texture2D( tPre, uv ).a - own ) ) + s.a;
    sum += s.rgb * k; w += k; cover += s.a;
  }
  gl_FragColor = vec4( sum / w, cover / 9.0 );
}`;

const FINAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc, tBloom, tDof, tPre; uniform highp sampler2D tDepth;
uniform vec2 uTexel, uAoTexel, uLens; uniform float uMaxCoc, uBloom, uDofOn, uTime, uVignette;
#include <tonemapping_pars_fragment>
${DEPTH}${SHADED}
// Blur radius from depth as stored: both go with one over the distance, so it is a straight line.
float coc( float d ) { return clamp( uLens.x * d + uLens.y, - uMaxCoc, uMaxCoc ); }
float blurred( float d ) { return smoothstep( uTexel.y * 0.4, uTexel.y * 1.8, abs( coc( d ) ) ); }
// The blurred half-size picture laid over the sharp one: near an outline only blur of the pixel's own side is taken.
vec3 focused( vec3 sharp, float depth ) {
  float own = coc( depth ) / uMaxCoc;
  vec2 t = uTexel * 2.0, p = vUv / t - 0.5, i = floor( p ), f = p - i;
  vec4 sum = vec4( 0.0 ); float w = 1e-4;
  for ( int k = 0; k < 4; k ++ ) {
    vec2 o = vec2( float( k & 1 ), float( k >> 1 ) ), uv = ( i + o + 0.5 ) * t, b = mix( 1.0 - f, f, o );
    vec4 d = texture2D( tDof, uv ); float q = b.x * b.y * ( exp( - 14.0 * abs( texture2D( tPre, uv ).a - own ) ) + d.a + 0.002 );
    sum += d * q; w += q;
  }
  sum /= w;
  // Hair covers only part of a pixel, but its depth is all its own or all that of what lies behind: taken alone it would cut the outline of a
  // sharp coat into steps. So the change from sharp to blurred is that of the pixel and those round it.
  float soft = blurred( depth );
  for ( int i = 0; i < 9; i ++ ) if ( i != 4 ) soft += blurred( texture2D( tDepth, vUv + vec2( float( i % 3 - 1 ), float( i / 3 - 1 ) ) * uTexel ).r );
  // Under the veil of something in front the half-size picture is background and veil in one already.
  return mix( sharp, sum.rgb, max( soft / 9.0, smoothstep( 0.0, 0.3, sum.a ) ) );
}
float aoAt( vec2 uv, float depth ) {
  // Joint upsample of the half-size occlusion. A pixel whose own surface none of the four saw takes the darkest: along an outline that is
  // the shade beside it, where a mean would leave a string of bright dots.
  float z = viewZ( depth ), s = 0.0, w = 1e-4, least = 1.0;
  for ( int y = 0; y < 2; y ++ ) for ( int x = 0; x < 2; x ++ ) {
    vec2 q = ( floor( uv / uAoTexel - 0.5 ) + vec2( float( x ), float( y ) ) + 0.5 ) * uAoTexel; vec2 t = texture2D( tAo, q ).rg;
    float k = exp( - abs( t.g - z ) / ( 0.02 * z + 1e-4 ) ) ; s += t.r * k; w += k; least = min( least, t.r ); }
  return mix( least, s / w, smoothstep( 0.0, 0.12, w ) );
}
void main() {
  vec4 lit = texture2D( tSrc, vUv ); vec3 c = lit.rgb;
  float depth = uAoOn + uDofOn > 0.5 ? texture2D( tDepth, vUv ).r : 1.0;
  if ( uAoOn > 0.5 ) c = shaded( c, mix( aoAt( vUv, depth ), 1.0, exempt( lit.a ) ) );
  if ( uDofOn > 0.5 ) c = focused( c, depth );
  // Glow comes from what is brighter than white: spread from every pale wall it would lie as milk over a black coat and the darks.
  if ( uBloom > 0.0 ) { vec3 g = texture2D( tBloom, vUv ).rgb; c = mix( c, g, uBloom * smoothstep( 1.8, 6.0, toneMappingExposure * dot( g, vec3( 0.2126, 0.7152, 0.0722 ) ) ) ); }
  vec2 q = ( vUv - 0.5 ) * vec2( 1.0, 0.82 ); c *= 1.0 - uVignette * smoothstep( 0.12, 0.55, dot( q, q ) );
  gl_FragColor = sRGBTransferOETF( vec4( CustomToneMapping( max( c, vec3( 0.0 ) ) ), 1.0 ) );
  // Triangular noise of one 8-bit step: no bands on smooth walls.
  vec3 n = vec3( gl_FragCoord.xy, uTime ); n = fract( n.xyx * vec3( 0.1031, 0.1030, 0.0973 ) ); n += dot( n, n.yxz + 33.33 );
  gl_FragColor.rgb += ( fract( ( n.xxy + n.yxx ) * n.zyx ) + fract( ( n.yyx + n.zxy ) * n.xzy ) - 1.0 ) / 255.0;
}`;

/**
 * FXAA as in three's FXAAShader (NVIDIA's white paper, after Jasper Flick), pixel for pixel. Nearly every pixel has no edge: those are done after the
 * five looks that tell, where three's takes ten.
 */
const EDGES = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
float lum( vec3 c ) { return dot( c, vec3( 0.3, 0.59, 0.11 ) ); }
float at( vec2 uv ) { return lum( textureLod( tSrc, uv, 0.0 ).rgb ); }
float near( float x, float y ) { return at( vUv + uTexel * vec2( x, y ) ); }
/** Walks along an edge until its brightness changes or it is far enough. Returns where, and by how much. */
vec3 walk( vec2 uv, vec2 dir, float edge, float enough ) {
  float d = 0.0;
  for ( int i = 0; i < 6; i ++ ) {
    uv += dir * ( i == 0 ? 1.0 : i == 1 ? 1.5 : i == 5 ? 4.0 : 2.0 );
    d = at( uv ) - edge;
    if ( abs( d ) >= enough ) return vec3( uv, d );
  }
  return vec3( uv + dir * 8.0, d );
}
void main() {
  gl_FragColor = texture2D( tSrc, vUv );
  float m = lum( gl_FragColor.rgb ), n = near( 0.0, 1.0 ), e = near( 1.0, 0.0 ), s = near( 0.0, -1.0 ), w = near( -1.0, 0.0 ),
    most = max( max( max( max( n, e ), s ), w ), m ), contrast = most - min( min( min( min( n, e ), s ), w ), m );
  if ( contrast < max( 0.0312, 0.063 * most ) ) return;
  float ne = near( 1.0, 1.0 ), nw = near( -1.0, 1.0 ), se = near( 1.0, -1.0 ), sw = near( -1.0, -1.0 );
  // A lone speck is mixed with what is round it.
  float speck = smoothstep( 0.0, 1.0, clamp( abs( ( 2.0 * ( n + e + s + w ) + ne + nw + se + sw ) * ( 1.0 / 12.0 ) - m ) / contrast, 0.0, 1.0 ) );
  speck *= speck;
  // Along a longer edge the step goes where the edge is on its way.
  bool level = abs( n + s - 2.0 * m ) * 2.0 + abs( ne + se - 2.0 * e ) + abs( nw + sw - 2.0 * w )
    >= abs( e + w - 2.0 * m ) * 2.0 + abs( ne + nw - 2.0 * n ) + abs( se + sw - 2.0 * s );
  float up = level ? n : e, down = level ? s : w, rise = abs( up - m ), fall = abs( down - m );
  vec2 across = level ? vec2( 0.0, uTexel.y ) : vec2( uTexel.x, 0.0 ), along = level ? vec2( uTexel.x, 0.0 ) : vec2( 0.0, uTexel.y );
  if ( rise < fall ) across = - across;
  float edge = ( m + ( rise < fall ? down : up ) ) * 0.5, enough = max( rise, fall ) * 0.25;
  vec3 a = walk( vUv + across * 0.5, along, edge, enough ), b = walk( vUv + across * 0.5, - along, edge, enough );
  float da = level ? a.x - vUv.x : a.y - vUv.y, db = level ? vUv.x - b.x : vUv.y - b.y;
  bool brighter = ( da <= db ? a.z : b.z ) >= 0.0;
  float slide = brighter == ( m - edge >= 0.0 ) ? 0.0 : 0.5 - min( da, db ) / ( da + db );
  gl_FragColor = texture2D( tSrc, vUv + across * max( speck, slide ) );
}`;

const COPY = /* glsl */ `uniform sampler2D tSrc; void main() { gl_FragColor = texelFetch( tSrc, ivec2( gl_FragCoord.xy ), 0 ); }`;

const LEVELS = 6;
const NEEDS_DEPTH = ['ao', 'pre', 'final'] as const;
/** Widest blur radius, in picture heights. */
const MAX_COC = 0.016;
/** Exposed light at which a blurred lamp stops growing brighter: near white, its colour still showing. */
const BRIGHTEST = 5;

export class Post {
  private scene!: THREE.WebGLRenderTarget;
  private ao: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private pre: THREE.WebGLRenderTarget;
  private dof: THREE.WebGLRenderTarget;
  private filled: THREE.WebGLRenderTarget;
  private graded: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  /** Low quality on a canvas that does not smooth edges by itself: takes its place. Marked like this, three tone maps and encodes as for the canvas. */
  private plain = Object.assign(
    new THREE.WebGLRenderTarget(4, 4, { samples: 4, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', resolveDepthBuffer: false }),
    { isXRRenderTarget: true },
  );
  private mats: Record<'ao' | 'blur' | 'down' | 'up' | 'pre' | 'dof' | 'fill' | 'final' | 'edges' | 'copy', THREE.ShaderMaterial>;
  private quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2));
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private w = 4;
  private h = 4;
  private o: PostOptions = { samples: 4, ao: 1, bloom: 0.05, dof: 1 };
  private focus = 1;
  private strength = 0;
  private frame = 0;
  /** The canvas does not smooth edges by itself. */
  private readonly bare: boolean;
  /** Share of the glow round bright things. In a white room by day a full one would lay a veil over every dark. */
  glow = 1;

  constructor(private r: THREE.WebGLRenderer) {
    this.bare = !r.getContextAttributes().antialias;
    const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.ao = [rt({ format: THREE.RGFormat }), rt({ format: THREE.RGFormat })];
    this.pre = rt();
    this.dof = rt();
    this.filled = rt();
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
      ao: mk(AO, { tSrc: null, tDepth: null, uProj: new THREE.Vector2(), uRadius: 0.16 }, { defines: { SLICES: 2, STEPS: 4 } }),
      blur: mk(AO_BLUR, { tAo: null, uDir: new THREE.Vector2() }),
      down: mk(DOWN, { tSrc: null, uFirst: 0, uKnee: 1 }),
      up: mk(
        UP,
        { tSrc: null, uMix: 0.6 },
        { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true },
      ),
      pre: mk(DOF_PRE, {
        tSrc: null,
        tDepth: null,
        tAo: this.ao[0].texture,
        uAoOn: 0,
        toneMappingExposure: 1,
        uAperture: 0,
        uFocus: 1,
        uMaxCoc: MAX_COC,
        uMost: 1,
      }),
      dof: mk(DOF, { tSrc: this.pre.texture, uMaxCoc: MAX_COC }, { defines: { TAPS: 32 } }),
      fill: mk(DOF_FILL, { tDof: this.dof.texture, tPre: this.pre.texture, uMaxCoc: MAX_COC }, { defines: { TAPS: 32 } }),
      final: mk(FINAL, {
        tPre: this.pre.texture,
        uLens: new THREE.Vector2(),
        uMaxCoc: MAX_COC,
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
      edges: mk(EDGES, { tSrc: this.graded.texture }),
      copy: mk(COPY, { tSrc: this.plain.texture }),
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
    this.define(o);
    if (rebuild) this.build();
  }
  /** The switches that make another shader. */
  define(o: Pick<PostOptions, 'ao' | 'dof'>): void {
    const a = this.mats.ao,
      slices = o.ao === 2 ? 3 : 2,
      steps = o.ao === 2 ? 6 : 4;
    if (a.defines!.SLICES !== slices) {
      a.defines!.SLICES = slices;
      a.defines!.STEPS = steps;
      a.needsUpdate = true;
    }
    const taps = o.dof === 2 ? 56 : 32;
    for (const d of [this.mats.dof, this.mats.fill])
      if (d.defines!.TAPS !== taps) {
        d.defines!.TAPS = taps;
        d.needsUpdate = true;
      }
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
    this.pre.setSize(hw, hh);
    this.dof.setSize(hw, hh);
    this.filled.setSize(hw, hh);
    this.graded.setSize(w, h);
    this.plain.setSize(w, h);
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }
  /** Lets go of the pictures a level does not draw. They are made again when next drawn into. */
  spare(post: boolean, ao: boolean): void {
    if (post) this.plain.dispose();
    else for (const t of [this.scene, this.pre, this.dof, this.filled, this.graded, ...this.chain]) t.dispose();
    if (!post || !ao) for (const t of this.ao) t.dispose();
  }
  /** Focus distance and how much of the effect to show (0..1, eased by the stage). */
  setFocus(metres: number, strength: number): void {
    this.focus = metres;
    this.strength = strength;
  }

  /** A 40 mm lens at f/4 on the eye's behalf, eased off for things far away. Close up it is stopped down, as one does for animals: a rat
   *  from nose to rump stays readable, the room behind it does not. */
  private get aperture(): number {
    return this.strength * Math.min(0.0125, 0.0085 / this.focus);
  }
  /** What the lens does to a speck of light: distance of focus, aperture in pixels, widest blur in pixels. */
  lens(out: THREE.Vector3): THREE.Vector3 {
    const on = this.o.dof > 0 ? this.h : 0;
    return out.set(this.focus, this.aperture * on, MAX_COC * this.strength * on);
  }
  /** Depth of the picture as drawn. */
  get depth(): THREE.DepthTexture {
    return this.scene.depthTexture!;
  }
  /** The picture the scene is drawn into. */
  get target(): THREE.WebGLRenderTarget {
    return this.scene;
  }
  /** Makes the shaders of the chain ready, and of what is drawn over the finished picture. */
  warm(over: THREE.Scene, post: boolean, occluded: boolean): void {
    const { edges, copy, ao, blur, ...rest } = this.mats,
      make = (m: THREE.Object3D, to: THREE.WebGLRenderTarget | null): void => {
        this.r.setRenderTarget(to);
        this.r.compile(m, this.cam);
      };
    for (const m of post ? [...Object.values(rest), ...(occluded ? [ao, blur] : []), edges] : this.bare ? [copy] : []) {
      this.quad.material = m;
      make(this.quad, m === edges || m === copy ? null : this.graded);
    }
    make(over, post ? this.graded : null);
    this.r.setRenderTarget(null);
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.r.setRenderTarget(to);
    this.r.render(this.quad, this.cam);
  }

  /** Low quality: the scene, and over it what goes onto the finished picture. */
  direct(world: THREE.Scene, cam: THREE.PerspectiveCamera, over: THREE.Scene): void {
    const r = this.r;
    r.setRenderTarget(this.bare ? this.plain : null);
    r.render(world, cam);
    r.autoClear = false;
    if (over.visible) r.render(over, cam);
    if (this.bare) this.pass(this.mats.copy, null);
    r.autoClear = true;
  }

  /** over: drawn onto the finished picture, before its edges are smoothed. */
  render(world: THREE.Scene, cam: THREE.PerspectiveCamera, over: THREE.Scene): void {
    const r = this.r,
      M = this.mats,
      tx = 1 / this.w,
      ty = 1 / this.h,
      depth = this.scene.depthTexture!,
      dof = this.o.dof > 0 && this.strength > 0.01;
    this.scene.resolveDepthBuffer = this.o.ao > 0 || dof || over.visible; // who reads the depth below
    r.setRenderTarget(this.scene);
    r.render(world, cam);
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
      u.tSrc.value = this.scene.texture;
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
    const f = M.final.uniforms;
    if (dof) {
      const u = M.pre.uniforms,
        wide = MAX_COC * this.strength,
        bend = (this.aperture * this.focus) / cam.near;
      u.tSrc.value = this.scene.texture;
      u.uTexel.value.set(tx, ty);
      u.uFocus.value = this.focus;
      u.uAperture.value = this.aperture;
      f.uLens.value.set(bend * (1 - cam.near / cam.far), this.aperture - bend);
      u.uMaxCoc.value = f.uMaxCoc.value = M.dof.uniforms.uMaxCoc.value = M.fill.uniforms.uMaxCoc.value = wide;
      u.uMost.value = BRIGHTEST / r.toneMappingExposure;
      u.uAoOn.value = this.o.ao ? 1 : 0;
      u.toneMappingExposure.value = r.toneMappingExposure;
      this.pass(M.pre, this.pre);
      M.dof.uniforms.uTexel.value.set(1 / this.dof.width, 1 / this.dof.height);
      M.fill.uniforms.uTexel.value.copy(M.dof.uniforms.uTexel.value);
      this.pass(M.dof, this.dof);
      this.pass(M.fill, this.filled);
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
    f.tSrc.value = this.scene.texture;
    f.tAo.value = this.ao[0].texture;
    f.tBloom.value = this.chain[0].texture;
    f.tDof.value = this.filled.texture;
    f.uTexel.value.set(tx, ty);
    f.uAoTexel.value.set(1 / this.ao[0].width, 1 / this.ao[0].height);
    f.uAoOn.value = this.o.ao ? 1 : 0;
    f.uBloom.value = this.o.bloom * this.glow;
    f.uDofOn.value = dof ? 1 : 0;
    f.uTime.value = this.frame = (this.frame + 1) % 251;
    f.toneMappingExposure.value = r.toneMappingExposure;
    this.pass(M.final, this.graded);
    if (over.visible) r.render(over, cam);
    M.edges.uniforms.uTexel.value.set(tx, ty);
    this.pass(M.edges, null);
    r.autoClear = true;
  }
}
