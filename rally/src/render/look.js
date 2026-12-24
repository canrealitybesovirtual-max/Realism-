// Lighting / atmosphere / post (docs/VISUALS.md). Everything here is about depth and light.
//
//  Sun shadows: hand-rolled cascaded shadow maps (3 x 2048 to 240 m on PC, 2 x 1024 to 70 m on
//    Quest), plus a small map around the player's car (6.6 m square; see SunCascades). Each cascade is a bounding sphere of a slice of the view frustum (desktop camera or
//    the XR union frustum), so its size never changes with camera rotation, and its centre snaps
//    to whole shadow texels in light space: no shimmer when driving or turning. Cascade lights
//    1..n are dark (intensity 0); only light 0 (the sun) lights, and the shader picks, per
//    fragment, the finest cascade that contains it (blending across a band at cascade borders).
//    This is a global lights_fragment_begin patch: every lit material (including instanced,
//    onBeforeCompile and newly added ones) gets it, nothing has to be "prepared".
//    (Why not three's CSM addon: it lit every material that missed setupMaterial with all the
//    cascade lights at once, depended on a per-material uniform set, and was fitted to the
//    camera projection at construction. The real reason shadows looked absent was the light
//    balance: the misty HDRI IBL at 0.38 gave as much light as the sun, see sky.js.)
//  Atmosphere: aerial perspective (part Rayleigh, so distance goes a little blue first) + exponential height fog, both handing
//    over to one haze colour: the sky just above the horizon in that direction (an even part plus a lobe toward the
//    sun, sky.js), installed as three's fog chunks so every material gets it; the sky dome ends in the same colour,
//    so the last ridge melts into the sky without a line.
//  Tone mapping: a camera's response (installToneCurve): white balance for the light of the day, a filmic curve
//    with a real white point; exposure set from the scene's actual horizontal irradiance (like a camera's metering).
//  Specular anti-aliasing: roughness widened by the screen-space variance of the shading normal
//    (normal maps included; Tokuyoshi & Kaplanyan 2019), so gravel and wet roads do not sparkle.
//  Desktop only: GTAO (from the main pass's depth, so alpha-tested foliage is right and there is
//    no second geometry pass), subtle bloom, SMAA. In VR the post chain is skipped.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { installLamps, flushLamps, LAMPS, LUX } from './lamps.js';
import { noiseTex } from './materials.js';

const f4 = n => (+n).toFixed(6), v3 = a => `vec3(${a.map(f4).join(',')})`;
export const LOOK = {
  sunDir: new THREE.Vector3(-0.45, 0.62, 0.35).normalize(),
  night: false,   // the 'Night' time of day: LOOK.sunDir is the moon (sky.js, main.js)
  shadows: null, focus: null, near: null, casterLod: new Map(), shadowOnly: new Set(), composer: null, ao: null, prepped: new WeakSet(), atmo: null, skyInfo: null, falloff: 0.01,
  // called by sky.js once the sky is known: fog / aerial perspective colours
  setAtmosphere(a) { this.atmo = a; installAtmosphere(); },
  atmoGLSL() { return atmoGLSL(this.atmo); },
};

// ---- atmosphere --------------------------------------------------------------------------------
function atmoGLSL(a) {
  // clear air x 3.3 in all (scenery is compressed: a few km should read like tens of km of air), but less than half of it
  // as Rayleigh: real distance is as much fine dust and moisture, which dims every colour alike, so a far wood turns pale
  // grey-blue and not turquoise (blue : red 2.4, not 5.7). Less when the air is already grey with cloud
  const br = [5.8e-6, 13.6e-6, 33.1e-6].map(x => (x * 1.6 + 23e-6) * (1 - 0.5 * a.ovW));
  return /* glsl */`
  #ifndef ATMO_FN
  #define ATMO_FN
  const vec3 AT_SUN = ${v3([a.sunDir.x, a.sunDir.y, a.sunDir.z])}, AT_BR = ${v3(br)}, AT_FISO = ${v3(a.fiso)}, AT_FSUN = ${v3(a.fsun)};
  const float AT_B = ${f4(LOOK.falloff)}, AT_FAR = ${(2.2 / (a.far || 9000)).toExponential(4)};
  float atHG(float c){ float k = 1.36 - 1.2 * c; return .050931 / (k * sqrt(k)); }   // Henyey-Greenstein, g = .6
  vec3 atHaze(vec3 rd){ return AT_FISO + AT_FSUN * atHG(dot(rd, AT_SUN)); }   // the sky just above the horizon that way (sky.js)
  // col seen at distance dist along unit ray rd from height h0, through haze of density dens
  vec3 atmoApply(vec3 col, vec3 rd, float dist, float h0, float dens){
    float ry = abs(rd.y) < 1e-4 ? 1e-4 : rd.y;
    // light haze (clear / overcast) is thinned for scenery so it builds up in steps with distance: near ridges stay
    // dark, each farther one bluer and paler; real fog / rain keeps its full density. The land ends at the far field's
    // edge (4 - 9 km) where a real horizon is tens of km away: the air thickens with distance to stand in for the rest
    dens *= mix(.4, 1., smoothstep(.0012, .004, dens));
    float tauM = max(dens * exp(-AT_B * h0) * (1. - exp(-ry * dist * AT_B)) / (ry * AT_B), 0.);
    vec3 T = exp(-(AT_BR * dist + tauM) * (1. + dist * AT_FAR));
    return mix(atHaze(rd), col, T);
  }
  #endif
  `;
}
const TONE_CHUNK = THREE.ShaderChunk.tonemapping_fragment;   // three's own (the atmosphere is installed again for every sky)
function installAtmosphere() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogW;\n#endif';
  // world position from the view-space position without a per-vertex matrix inverse (V is rigid)
  C.fog_vertex = '#ifdef USE_FOG\n vFogW = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying vec3 vFogW;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
    ${atmoGLSL(LOOK.atmo)}
  #endif`;
  // Haze is light: it belongs in front of the camera curve. three applies fog last, which on materials that tone-map
  // themselves (Quest and every VR frame; the PC post chain does it at the end) laid scene light over finished display
  // colours, and the farthest hills never met the sky. So the tone mapping chunk applies it first, once per shader.
  const fog = `#if defined( USE_FOG ) && ! defined( ATMO_DONE )
    #define ATMO_DONE
    {
      vec3 rd = vFogW - cameraPosition; float dist = length(rd); rd /= max(dist, 1e-4);
      #ifdef FOG_EXP2
        float dens = fogDensity;
      #else
        float dens = 1.5 / fogFar;
      #endif
      gl_FragColor.rgb = atmoApply(gl_FragColor.rgb, rd, dist, cameraPosition.y, dens);
    }
  #endif\n`;
  C.fog_fragment = fog; C.tonemapping_fragment = fog + TONE_CHUNK;
}

// ---- global shader patches (before anything compiles) ------------------------------------------
let patched = false;
function patchChunks(nCascades) {
  if (patched) return; patched = true;
  const C = THREE.ShaderChunk;
  // 1. cascaded sun shadow: light 0 is the sun; shadow from the finest cascade containing the point
  const orig = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )\n\tDirectionalLight directionalLight;';
  const a = C.lights_fragment_begin.indexOf(orig), b = C.lights_fragment_begin.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )', a);
  if (a < 0 || b < 0) { console.warn('look: lights_fragment_begin layout changed; cascades disabled'); return; }
  const dirBlock = C.lights_fragment_begin.slice(a, b);
  const casc = /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS == SUN_CASCADES )
	DirectionalLight directionalLight;
	DirectionalLightShadow directionalLightShadow;
	{
		directionalLight = directionalLights[ 0 ];
		getDirectionalLightInfo( directionalLight, directLight );
		// no sun under a closed deck (a uniform branch), and none on the sides that face away from it, about half of all that
		// stands: every term is zero there, so no lookups and no shading. SUN_SEES: a material that takes the light from behind
		// too, or reads directLight or sunOpen afterwards, defines its own
		#ifndef SUN_SEES
			#ifdef USE_CLEARCOAT
				#define SUN_SEES max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0
			#else
				#define SUN_SEES dot( geometryNormal, directLight.direction ) > 0.0
			#endif
		#endif
		if ( directLight.color.g > 0.0 && ( SUN_SEES ) ) {
		float sunSh = 0.0, sunRem = 1.0, sunCar = 1.0;
		if ( directLight.visible && receiveShadow ) {
			#pragma unroll_loop_start
			for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
				#if ( UNROLLED_LOOP_INDEX < SUN_FOCUS )
				{	// the car's own square (it holds only the car): multiplied onto whichever cascade shades the rest
					vec4 scw = vDirectionalShadowCoord[ i ];
					vec3 sc = scw.xyz / scw.w;
					vec2 e2 = min( sc.xy, 1.0 - sc.xy );
					float edge = min( e2.x, e2.y );
					if ( edge > 0.0 && sc.z <= 1.0 ) {
						directionalLightShadow = directionalLightShadows[ i ];
						sunCar = mix( 1.0, getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, scw ), smoothstep( 0.0, 0.04, edge ) );
					}
				}
				#else
				if ( sunRem > 0.001 && sunCar > 0.0 ) {   // (in the car's own full shade, most of the cabin, the trees' cannot matter)
					vec4 scw = vDirectionalShadowCoord[ i ];
					vec3 sc = scw.xyz / scw.w;
					vec2 e2 = min( sc.xy, 1.0 - sc.xy );
					float edge = min( e2.x, e2.y );
					if ( edge > 0.0 && sc.z <= 1.0 ) {
						directionalLightShadow = directionalLightShadows[ i ];
						float s = getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize / directionalLightShadow.shadowRadius, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, scw );
						#if ( UNROLLED_LOOP_INDEX == SUN_CASCADES - 1 )
							float w = smoothstep( 0.0, 0.2, edge );   // the last map: its shadows thin out over a fifth of it, no line across the ground
						#else
							float w = smoothstep( 0.0, 0.06, edge );
						#endif
						sunSh += sunRem * w * s; sunRem *= 1.0 - w;
					}
				}
				#endif
			}
			#pragma unroll_loop_end
		}
		sunOpen = sunCar > 0.0 ? sunRem : 0.0;   // (the maps were not asked)
		directLight.color *= ( sunSh + sunRem ) * sunCar;
		if ( directLight.color.g > 0.0 ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
	}
	#if ( NUM_DIR_LIGHTS > NUM_DIR_LIGHT_SHADOWS )
	#pragma unroll_loop_start
	for ( int i = NUM_DIR_LIGHT_SHADOWS; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
	#endif
#else
sunOpen = 1.0;
${dirBlock}
#endif
`;
  C.lights_fragment_begin = C.lights_fragment_begin.slice(0, a) + casc + C.lights_fragment_begin.slice(b);
  C.lights_pars_begin = `#ifndef SUN_CASCADES\n#define SUN_CASCADES ${nCascades}\n#define SUN_FOCUS 0\n#endif\nfloat sunOpen = 0.0;   // share of the sun no shadow map answers for here (materials.js FAR_SHADE)\n` + C.lights_pars_begin;
  // 2. specular AA: widen roughness by the screen-space variance of the (normal-mapped) normal
  const rOld = 'material.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;';
  if (C.lights_physical_fragment.includes(rOld)) C.lights_physical_fragment = C.lights_physical_fragment.replace(rOld, /* glsl */`
    float rAA = max( roughnessFactor, 0.0525 );
    { vec3 dnx = dFdx( normal ), dny = dFdy( normal );
      float nVar = 0.25 * ( dot( dnx, dnx ) + dot( dny, dny ) );
      float a2 = rAA * rAA * rAA * rAA + min( 2.0 * nVar, 0.18 );
      rAA = sqrt( sqrt( min( a2, 1.0 ) ) ); }
    material.roughness = max( rAA, max( roughnessFactor, 0.0525 ) + geometryRoughness * 0.5 );`);
}

// kept for main.js: installs the global patches; the fog colours come from sky.js
export function installFog(sunDir, falloff = 0.01, nCascades = 3) {
  if (sunDir && sunDir !== LOOK.sunDir) LOOK.sunDir.copy(sunDir);
  LOOK.falloff = falloff; patchChunks(nCascades);
  if (!LOOK.atmo) LOOK.setAtmosphere({ sunDir: LOOK.sunDir, sunE: [4, 3.9, 3.7], skyE: 0.8, fiso: [0.5, 0.58, 0.66], fsun: [0.6, 0.5, 0.35], ovW: 0 });
}

// ---- cascaded sun shadows ------------------------------------------------------------------------
const NOWHERE = new THREE.Matrix4().makeTranslation(9, 9, 9);   // a shadow matrix that puts every point off the map
const _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _c = new THREE.Vector3(), _X = new THREE.Vector3(), _Y = new THREE.Vector3();
// Car square (q.carShadow > 0): light 0 renders only the player's car (LOOK.focus: hull proxy, tyres, crew) into a
// small fixed square around it (half-size q.carShadowR), every frame. In light space a caster's shadow keeps its
// (x, y), so the car's whole shadow, on the road at any distance below, lies inside the car's own footprint. The
// shader multiplies this map onto whichever frustum cascade shades the fragment (those leave the car out,
// CasterSets.skipFocus): the car's shadow on the road and in the cabin comes at ~6 mm (Quest, 1024) / ~3 mm (PC,
// 2048) texels instead of the near cascade's 3-4 cm, with no seam (the trees still come from the cascades), and
// the car's ~25k-triangle hull and the crew go into one small map instead of every cascade.
// Light index i: the car square first (i < F), then the frustum cascades j = i - F (splits / near-to-far).
// Penumbra: the sun is half a degree wide, so a crown 10 m up throws an edge ~9 cm soft. Where the texels are finer than
// that the 3 x 3 filter steps over two of them (light.shadow.radius, unused by three's soft PCF: getShadow gets the map
// size divided by it), at the same number of lookups; the coarser cascades are that soft, and softer, by themselves.
// dark: no sun (closed deck, fog, snowfall). The lights stay (same programs), the maps are never drawn again.
export class SunCascades {
  constructor(scene, sun, q) {
    this.F = q.carShadow > 0 ? 1 : 0; this.nf = q.cascades; this.n = this.nf + this.F;
    this.size = q.shadows; this.sun = sun; this.frame = 0; this.dir = LOOK.sunDir; this.focusR = q.carShadowR || 3.3;
    const far = q.shadowFar, nearS = 0.5, lam = 0.78, nf = this.nf; this.splits = [0.05];
    for (let i = 1; i < nf; i++) { const lg = nearS * (far / nearS) ** (i / nf), un = nearS + (far - nearS) * i / nf; this.splits.push(lam * lg + (1 - lam) * un); }
    this.splits.push(far);
    // reach toward the sun for casters above the cascade: tallest trees (~40 m) for the near ones, ridges for the
    // last; kept short because every chunk the column touches is drawn into the map (the car's square: the car only)
    const sinE = Math.max(0.2, this.dir.y);
    const upF = this.splits.slice(1).map((_, j) => Math.min(420, (j === nf - 1 && nf > 2 ? 140 : j === 0 ? 38 : 60) / sinE));
    this.up = [...(this.F ? [2] : []), ...upF];
    this.period = [...(this.F ? [1] : []), ...(q.shadowLazy || upF.map(() => 1))];   // re-render every k frames per cascade
    this.lights = []; this.r = [];
    for (let i = 0; i < this.n; i++) {
      const l = i === 0 ? sun : new THREE.DirectionalLight(sun.color, 0), sz = i < this.F ? q.carShadow : this.size;
      l.castShadow = true; l.shadow.mapSize.set(sz, sz); l.shadow.autoUpdate = false; l.shadow.needsUpdate = true;
      l.shadow.radius = 1; l.shadow.blurSamples = 8;
      if (i > 0) scene.add(l, l.target);
      this.lights.push(l); this.r.push(0);
    }
    _X.crossVectors(new THREE.Vector3(0, 1, 0), this.dir); if (_X.lengthSq() < 1e-6) _X.set(1, 0, 0); _X.normalize(); _Y.crossVectors(this.dir, _X).normalize();
    this.X = _X.clone(); this.Y = _Y.clone();
    this.unit = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.box = this.lights.map(() => new Float64Array(6)); this.fwd = new THREE.Vector3(0, 0, -1);
    this.cheap = q.texQ === 'lo';     // Quest: coarser cascades draw the cheapest geometric LOD
    this.dark = !(sun.intensity > 0);
    this.focus = null;                // the player's car root (addShadowOnly)
    // The mirrors' map, index n: a light no scene holds, so no program counts it. The cascades lie where the head looks:
    // in the glasses the trees' shade on the road came and went as it turned. This one lies round the car and the road
    // behind it (placeRear) and stands in for the last cascade while the mirrors draw (asRear)
    const rear = new THREE.DirectionalLight(sun.color, 0); rear.castShadow = true; rear.shadow.mapSize.set(this.size, this.size); rear.shadow.autoUpdate = false; rear.shadow.radius = 1; rear.shadow.blurSamples = 8;
    this.lights.push(rear); this.r.push(0); this.box.push(new Float64Array(6)); this.up.push(upF[nf - 1]); this.rearAt = new THREE.Vector3(1e9); this.kept = [];
  }
  // unit-depth frustum corner rays of the (possibly XR union) projection
  corners(cam) {
    _inv.copy(cam.projectionMatrix).invert();
    const u = this.unit, ndc = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { u[k].set(ndc[k][0], ndc[k][1], -1).applyMatrix4(_inv); u[k].multiplyScalar(1 / -u[k].z); }
    return u;
  }
  update(cam) {
    if (this.dark) return;
    if (!cam.isArrayCamera) cam.updateWorldMatrix(true, false);   // XR cameras are posed by WebXRManager
    const u = this.corners(cam); this.frame++;
    if (!u.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) return;   // XR camera before its first pose
    let cx = 0, cy = 0; for (const p of u) { cx += p.x / 4; cy += p.y / 4; }
    // light-space footprint (x, y, depth) of each slice: a caster can only shadow a receiver with
    // the same light-space x, y, so this bounds what each cascade needs to draw
    const mw = cam.matrixWorld; this.fwd.set(-mw.elements[8], -mw.elements[9], -mw.elements[10]).normalize();
    (this.eye || (this.eye = new THREE.Vector3())).setFromMatrixPosition(mw);
    for (let j = 0; j < this.nf; j++) { const bx = this.box[j + this.F]; bx.fill(0); bx[0] = bx[2] = bx[4] = 1e9; bx[1] = bx[3] = bx[5] = -1e9;
      for (const d of [this.splits[j], this.splits[j + 1]]) for (const p of u) { _v.set(p.x * d, p.y * d, -d).applyMatrix4(mw);
        const x = _v.dot(this.X), y = _v.dot(this.Y), z = _v.dot(this.dir); bx[0] = Math.min(bx[0], x); bx[1] = Math.max(bx[1], x); bx[2] = Math.min(bx[2], y); bx[3] = Math.max(bx[3], y); bx[4] = Math.min(bx[4], z); bx[5] = Math.max(bx[5], z); } }
    if (this.F) this.updateFocus();
    let k2 = 0; for (const p of u) k2 = Math.max(k2, (p.x - cx) ** 2 + (p.y - cy) ** 2);
    for (let i = this.F; i < this.n; i++) {
      if ((this.frame + i) % this.period[i] !== 0 && this.r[i] > 0) continue;
      const d0 = this.splits[i - this.F], d1 = this.splits[i - this.F + 1];
      const dc = Math.min(d1, (d0 + d1) * (1 + k2) / 2);
      let r = 0; _c.set(cx * dc, cy * dc, -dc);
      for (const d of [d0, d1]) for (const p of u) r = Math.max(r, _v.set(p.x * d, p.y * d, -d).distanceTo(_c));
      // hysteresis: the cascade only grows / shrinks in steps (chase-cam FOV breathes with speed)
      const L = this.lights[i], sh = L.shadow, cam2 = sh.camera;
      if (r > this.r[i] || r < this.r[i] * 0.82) { this.r[i] = r * 1.06; const R = this.r[i];
        Object.assign(cam2, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 2 * R + this.up[i] + 6 }); cam2.updateProjectionMatrix(); }
      const R = this.r[i], soft = sh.radius = Math.min(2, Math.max(1, Math.round(0.055 * this.size / (2 * R)))), texel = 2 * R / this.size * soft;   // the filter's step: also what the centre snaps to
      _c.applyMatrix4(cam.matrixWorld);
      let x = _c.dot(this.X), y = _c.dot(this.Y); const z = _c.dot(this.dir);
      x = Math.round(x / texel) * texel; y = Math.round(y / texel) * texel;
      L.target.position.copy(this.X).multiplyScalar(x).addScaledVector(this.Y, y).addScaledVector(this.dir, z);
      L.position.copy(L.target.position).addScaledVector(this.dir, R + this.up[i]);
      sh.bias = -0.6 * texel / (cam2.far - cam2.near); sh.normalBias = 1.6 * texel;
      sh.needsUpdate = true;
    }
  }
  // the mirrors' map round the car at p (heading f): placed again when the car has gone a quarter of it, the trees stand
  // still meanwhile (again: they do not). True: placed
  placeRear(p, f, again) {
    const R = 32, BACK = 16, { X, Y, dir, n } = this, L = this.lights[n], sh = L.shadow, cam = sh.camera;
    if (this.dark || (!again && p.distanceToSquared(this.rearAt) < 64)) return false;
    this.rearAt.copy(p); this.r[n] = R; Object.assign(cam, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 2 * R + this.up[n] + 6 }); cam.updateProjectionMatrix();
    const texel = 2 * R / this.size, x = Math.round((p.dot(X) - f.dot(X) * BACK) / texel) * texel, y = Math.round((p.dot(Y) - f.dot(Y) * BACK) / texel) * texel, z = p.dot(dir) - f.dot(dir) * BACK, b = this.box[n];
    L.target.position.copy(X).multiplyScalar(x).addScaledVector(Y, y).addScaledVector(dir, z); L.position.copy(L.target.position).addScaledVector(dir, R + this.up[n]); L.updateMatrixWorld(); L.target.updateMatrixWorld();
    b[0] = x - R; b[1] = x + R; b[2] = y - R; b[3] = y + R; b[4] = z - R; b[5] = z + R;
    sh.bias = -0.6 * texel / (cam.far - cam.near); sh.normalBias = 1.6 * texel; return sh.needsUpdate = true;
  }
  // while a mirror is drawn (on): the map behind the car answers in the last cascade's place, the others for nothing
  asRear(on) {
    const { lights: L, kept: K, F, n } = this, rear = L[n].shadow; if (this.dark || !rear.map) return;
    for (let i = F; i < n; i++) { const last = i === n - 1; if (on) { K[i] = last ? L[i].shadow : L[i].shadow.matrix; if (last) L[i].shadow = rear; else L[i].shadow.matrix = NOWHERE; } else if (last) L[i].shadow = K[i]; else L[i].shadow.matrix = K[i]; }
  }
  // the car's square: centred on the car (the camera until it exists), snapped to whole texels like the others; its
  // depth range reaches DEEP m below the car so a shadow thrown down a slope / off a crest is still inside it
  updateFocus() {
    const L = this.lights[0], sh = L.shadow, cam2 = sh.camera, R = this.focusR, DEEP = 40;
    if (this.r[0] !== R) { this.r[0] = R; Object.assign(cam2, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 2 * R + this.up[0] + 6 + DEEP }); cam2.updateProjectionMatrix(); }
    if (this.focus?.parent) { this.focus.updateWorldMatrix(true, false); _c.setFromMatrixPosition(this.focus.matrixWorld); } else _c.copy(this.eye);
    const texel = 2 * R / sh.mapSize.x;
    let x = _c.dot(this.X), y = _c.dot(this.Y); const z = _c.dot(this.dir);
    x = Math.round(x / texel) * texel; y = Math.round(y / texel) * texel;
    L.target.position.copy(this.X).multiplyScalar(x).addScaledVector(this.Y, y).addScaledVector(this.dir, z);
    L.position.copy(L.target.position).addScaledVector(this.dir, R + this.up[0]);
    sh.bias = -0.6 * texel / (cam2.far - cam2.near); sh.normalBias = 1.6 * texel;
    sh.needsUpdate = true;
  }
}

// ---- caster sets per cascade ---------------------------------------------------------------------
// Vegetation is instanced per 128 m chunk, and three culls shadow casters per object, so a small
// cascade would draw every instance of every chunk it touches (millions of triangles on Quest).
// Each cascade instead renders compact copies holding only the instances whose light-space
// position falls in its column (rebuilt after the cascade moves by a tenth of its size, with that
// much extra margin). Cascades past the first use the cheaper LOD of each caster when one is
// registered in LOOK.casterLod (geometry -> { geo, mat }), because their texels are coarse anyway.
// Crowns let light through (porous): a crown is a few dozen cards of whole twigs, or one picture on a quad, and its
// shadow came out as a solid blob with a few crisp slots, one of which looked like a lamp beside the car. A real crown is
// a cloud of leaves with gaps of every size, and only what gets through all of it along the sun's ray is a sun fleck. So
// the depth material of every foliage part cuts the same gaps through the whole tree: noise in light space (the shadow
// camera's own axes, fixed for the stage), shifted per tree, so neighbours overlap at random and a dense stand stays dark.
// Half of the noise has blobs of about a metre (openings between boughs), half of 40 cm and less (between twigs): with the
// first alone the shade on the road was a few large solid islands.
const PORE = 0.424;   // 36 % of the sun comes through one crown (the sum of two fields is not evenly distributed)
const _pored = new WeakMap();
function porous(geo, mat, depthMat) {
  const bark = !!geo.attributes.aBark, leaf = bark || !!geo.attributes.crown;
  if (!(mat.alphaTest > 0) || !(leaf || depthMat)) return depthMat;   // solid casters, and fences / signs with cut-out maps
  const key = depthMat || mat; let d = _pored.get(key); if (d) return d;
  d = depthMat || new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); _pored.set(key, d);
  const base = d.onBeforeCompile, id = depthMat ? d.customProgramCacheKey() : 'card';
  d.onBeforeCompile = (s, r) => {
    base.call(d, s, r); s.uniforms.tPore = { value: noiseTex() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPore;').replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
      vPore = ( mvPosition.xy - viewMatrix[ 3 ].xy ) / 6.5;
      #ifdef USE_INSTANCING
      vPore += instanceMatrix[ 3 ].xz * .137;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPore; uniform sampler2D tPore;')
      .replace('#include <logdepthbuf_fragment>', `if ( ${bark ? 'vBark < .5 && ' : ''}dot( texture2D( tPore, vPore ).rb, vec2( .5 ) ) < ${PORE} ) discard;\n#include <logdepthbuf_fragment>`);
  };
  d.customProgramCacheKey = () => id + 'pore';
  return d;
}
const _m4 = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Sphere();
const casting = b => b.casting ??= b.parts.filter(x => x.shadow);   // the parts of a band that cast
// slots lo..hi of an instance buffer to the GPU, with what it has not fetched yet (a map drawn every few frames)
function send(a, lo, hi) {
  const sz = a.itemSize, r = a.updateRanges[0]; let o = lo * sz, e = (hi + 1) * sz;
  if (r) { o = Math.min(o, r.start); e = Math.max(e, r.start + r.count); r.start = o; r.count = e - o; } else a.addUpdateRange(o, e - o);
  a.needsUpdate = true;
}
class CasterSets {
  constructor(scene, n) { this.scene = scene; this.src = new Set(); this.pools = []; this.ver = 0; this.vis = new Map(); this.sets = Array.from({ length: n }, () => ({ proxy: new Map(), of: new Map(), c: [1e9, 1e9, 1e9], R: 0, ver: -1, fwd: new THREE.Vector3() })); }
  add(obj) { obj.traverse(o => { if (o.isInstancedMesh && o.castShadow && !o.userData.ownShadow) { this.src.add(o); this.ver++; } }); }   // ownShadow: moving instances (car wheels) cast as they are
  // a vegetation pool (world/vegpool.js): its drawn meshes are frustum-culled for the camera, so
  // shadows are built from its unculled band lists instead (trees behind you still shade the road)
  // (its first meshes were made before anyone listened to its onAdd: left out of src they were also drawn into the maps
  // themselves. Besides the double work, three uploads a geometry once per frame number and counts that number up between
  // the main list and the shadow pass: a mesh drawn in both misses the upload of a buffer grown in between, and the new
  // per-instance attribute stays unbound, all zero, for good: every bush near the car became the same one)
  addPool(pool) { this.pools.push(pool); for (const K of pool.kinds) for (const b of K.bands) for (const m of b.meshes) this.add(m); this.ver++; }
  proxyFor(set, geo, mat, depthMat) {
    const k = geo.uuid + mat.uuid; let p = set.proxy.get(k);
    if (!p) {
      depthMat = porous(geo, mat, depthMat);
      // own copies of per-instance attributes (aInst ...), everything else shared with the source
      const g = new THREE.BufferGeometry(); g.index = geo.index; g.inst = [];
      for (const [name, at] of Object.entries(geo.attributes)) {
        if (at.isInstancedBufferAttribute) { const c = new THREE.InstancedBufferAttribute(new Float32Array(256 * at.itemSize), at.itemSize); c.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, c); g.inst.push(name); }
        else g.setAttribute(name, at);
      }
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
      p = new THREE.InstancedMesh(g, mat, 256); p.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (depthMat) p.customDepthMaterial = depthMat;
      p.castShadow = true; p.receiveShadow = false; p.visible = false; p.frustumCulled = false; p.count = 0; p.matrixAutoUpdate = false; p.aInst = g.attributes.aInst; p.lo = 1e9; p.hi = -1; this.scene.add(p); set.proxy.set(k, p);
    }
    return p;
  }
  // the copies of a band's casting parts, one a part
  proxiesFor(set, parts) { let a = set.of.get(parts); if (!a) set.of.set(parts, a = parts.map(x => this.proxyFor(set, x.geo, x.mat, x.depthMat))); return a; }
  // one instance more: its matrix (M from mo on) and, of a vegetation pool, its aInst (G from g on). Many are where they were
  // at the last build: lo, hi are the first and the last slot that changed
  push(p, M, mo, G, g) {
    if (p.count >= p.instanceMatrix.count) this.grow(p);
    const k = p.count++, A = p.instanceMatrix.array, o = k * 16; let same = true;
    for (let j = 0; j < 16; j++) if (A[o + j] !== M[mo + j]) { A[o + j] = M[mo + j]; same = false; }
    if (G && p.aInst) { const I = p.aInst.array; if (I[k * 2] !== G[g] || I[k * 2 + 1] !== G[g + 1]) { I[k * 2] = G[g]; I[k * 2 + 1] = G[g + 1]; same = false; } }
    if (!same) { if (k < p.lo) p.lo = k; p.hi = k; }
  }
  grow(p) {
    const n = p.instanceMatrix.count * 2, b = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16); b.array.set(p.instanceMatrix.array); b.setUsage(THREE.DynamicDrawUsage); p.instanceMatrix = b;
    for (const name of p.geometry.inst) { const at = p.geometry.attributes[name], c = new THREE.InstancedBufferAttribute(new Float32Array(n * at.itemSize), at.itemSize); c.array.set(at.array); c.setUsage(THREE.DynamicDrawUsage); p.geometry.setAttribute(name, c); }
    p.aInst = p.geometry.attributes.aInst;
  }
  // warm-up (while the stage loads): a proxy for every caster part of every cascade, drawn (count 0) for a
  // few frames, so each shadow-depth program compiles now and not when that kind first casts mid-stage
  warmUp() {
    const F = LOOK.shadows?.F || 0;
    for (const set of this.sets.slice(F)) for (const P of this.pools) for (const K of P.kinds || []) for (const b of K.bands) for (const x of b.parts) if (x.shadow) this.proxyFor(set, x.geo, x.mat, x.depthMat);
    const pm = new Set(); for (const P of this.pools) for (const K of P.kinds || []) for (const b of K.bands) for (const m of b.meshes || []) pm.add(m);
    this.sets.forEach((set, i) => { if (i < F) return; for (const o of this.src) if (!pm.has(o)) { const lw = i - F > 0 ? LOOK.casterLod.get(o.geometry) : null; this.proxyFor(set, lw ? lw.geo : o.geometry, lw ? lw.mat : o.material, o.customDepthMaterial); } });   // other instanced casters (stage dressing)
    this.warmN = 4;
  }
  update(S) {
    if (this.warmN === undefined && this.pools.some(P => P.warmFrames > 0)) this.warmUp();
    else if (this.warmN > 0) this.warmN--;
    // the plain (non-instanced, front-sided, alpha-tested map) shadow-depth program, which the car's paint otherwise
    // first needs mid-drive: a tiny caster far below the ground, in the scene until drawn into a shadow map twice
    if (this.warmMesh === undefined) {
      const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); tex.needsUpdate = true;
      const wm = this.warmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, colorWrite: false, depthWrite: false }));
      wm.castShadow = true; wm.frustumCulled = false; wm.position.y = -1e4; wm.seen = 0; wm.onBeforeShadow = () => { wm.seen++; }; this.scene.add(wm);
    } else if (this.warmMesh && this.warmMesh.seen >= 2) { this.scene.remove(this.warmMesh); this.warmMesh = null; }   // material kept: disposing it would release the shared depth program
    for (const o of this.src) { let r = o; while (r.parent) r = r.parent; if (r !== this.scene || !o.castShadow) { this.src.delete(o); this.ver++; } }
    const poolMeshes = this._pm || (this._pm = new Set()); let pv = 0, mv = 0; for (const P of this.pools) mv += P.meshVer || 0;
    const fresh = mv !== this._mv; if (fresh) { this._mv = mv; poolMeshes.clear(); }
    // rebuild on chunk arrival / removal (P.ver), not on every near-band reclassification (every 4 m): a proxy
    // keeps the LOD it was built with until its cascade moves, which shades the same; all cascades rebuilding
    // together on each reclassification was the main caster-update spike
    for (const P of this.pools) { pv += P.ver || 0; if (fresh) for (const K of P.kinds || []) for (const b of K.bands) for (const m of b.meshes || []) poolMeshes.add(m); }
    let rebuilt = false;
    this.pv = pv;
    for (let i = S.F; i < S.n; i++) {   // the car's square draws the car alone (no proxies)
      const set = this.sets[i], R = S.r[i], c = S.lights[i].target.position;
      const mv = Math.max(Math.abs(c.dot(S.X) - set.c[0]), Math.abs(c.dot(S.Y) - set.c[1]), Math.abs(c.dot(S.dir) - set.c[2]));
      if (mv < R * 0.1 && R === set.R && set.ver === this.ver + pv && S.fwd.dot(set.fwd) > 0.985) continue;
      if (rebuilt && set.R) continue;   // one cascade per frame (the others' margins cover a frame's travel)
      rebuilt = true;
      // widened by what the camera may still move / turn before the next rebuild (a tenth of the cascade, ~10 deg)
      this.build(S, i, R * 0.22 + 6);
    }
  }
  // the caster copies of map i: its footprint in light space, mg m wider
  build(S, i, mg) {
    const set = this.sets[i], poolMeshes = this._pm, c = S.lights[i].target.position, lvl = i - S.F;   // frustum cascade index
    set.c[0] = c.dot(S.X); set.c[1] = c.dot(S.Y); set.c[2] = c.dot(S.dir); set.R = S.r[i]; set.ver = this.ver + this.pv; set.fwd.copy(S.fwd);
    const bx = S.box[i], x0 = bx[0] - mg, x1 = bx[1] + mg, y0 = bx[2] - mg, y1 = bx[3] + mg, lo = bx[4] - mg, hi = bx[5] + mg + S.up[i], lod = lvl > 0 ? LOOK.casterLod : null;
    const { x: Xx, y: Xy, z: Xz } = S.X, { x: Yx, y: Yy, z: Yz } = S.Y, { x: Dx, y: Dy, z: Dz } = S.dir;
    const inCol = (x, y, z, rad) => { const u = x * Xx + y * Xy + z * Xz, v = x * Yx + y * Yy + z * Yz, w = x * Dx + y * Dy + z * Dz;
      return u > x0 - rad && u < x1 + rad && v > y0 - rad && v < y1 + rad && w > lo - rad && w < hi + rad; };
    for (const p of set.proxy.values()) p.count = 0;
    // plain instanced casters
    for (const o of this.src) {
      if (poolMeshes.has(o)) continue;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      _s.copy(o.boundingSphere || o.geometry.boundingSphere).applyMatrix4(o.matrixWorld); if (!o.boundingSphere) _s.radius += 200;
      if (!inCol(_s.center.x, _s.center.y, _s.center.z, _s.radius)) continue;
      const lw = lod?.get(o.geometry), p = this.proxyFor(set, lw ? lw.geo : o.geometry, lw ? lw.mat : o.material, o.customDepthMaterial), a = o.instanceMatrix.array, mw = o.matrixWorld;
      for (let k = 0; k < o.count; k++) {
        _p.set(a[k * 16 + 12], a[k * 16 + 13], a[k * 16 + 14]).applyMatrix4(mw);
        if (!inCol(_p.x, _p.y, _p.z, 0)) continue;
        _m4.fromArray(a, k * 16).premultiply(mw); _m4.toArray(_tmp16); this.push(p, _tmp16, 0, null, 0);
      }
    }
    // vegetation pools: every instance of every band (not frustum-culled); coarser cascades use
    // the next band's (cheaper) parts
    for (const P of this.pools) for (const K of P.kinds || []) {
      const lastGeo = K.lastGeo ??= K.bands.reduce((a, b, bi) => (b.parts.some(x => x.imp) ? a : bi), 0), rad = (K.r || 3) * 2;
      for (let bi = 0; bi < K.bands.length; bi++) {
        const b = K.bands[bi];
        // Quest (S.cheap): every cascade, the near one too, draws the cheapest geometric LOD (a 1024 map cannot show
        // the difference); kinds whose cheap LOD casts nothing (rocks, shrubs: LOD0 only) keep their own band
        const ub = (lvl === 0 && !S.cheap) || bi > lastGeo ? bi : S.cheap ? lastGeo : Math.min(bi + lvl, lastGeo);
        let parts = casting(K.bands[ub] || b); if (!parts.length && ub !== bi) parts = casting(b);
        if (!parts.length) continue;
        if (b.near) { const L = b.cand; if (!L || !L.n) continue; const prox = this.proxiesFor(set, parts);
          for (let j = 0; j < L.n; j++) { const e = L.e[j], k = L.i[j], Q = e.P; if (L.c[j] > 0) continue;   // a copy fading out: its next band casts
            if (!inCol(Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2], rad)) continue;
            for (let n = 0; n < prox.length; n++) this.push(prox[n], e.M, k * 16, e.G, k * 2); } }
        else if (b.mat && b.fill) { const M = b.mat.array, G = b.inst?.array, prox = this.proxiesFor(set, parts);
          const scan = (k0, k1) => { for (let k = k0; k < k1; k++) { if (!inCol(M[k * 16 + 12], M[k * 16 + 13], M[k * 16 + 14], rad)) continue;
            for (let n = 0; n < prox.length; n++) this.push(prox[n], M, k * 16, G, k * 2); } };
          // far band in per-chunk blocks (world/vegpool.js): whole chunks outside the footprint are skipped
          if (b.blocks) { for (const B of b.blocks.values()) if (inCol(B.x, B.y, B.z, B.r + rad)) scan(B.o, B.o + B.n); }
          else scan(0, b.fill); }
      }
    }
    for (const p of set.proxy.values()) { if (p.hi >= 0) { send(p.instanceMatrix, p.lo, p.hi); for (const n of p.geometry.inst) send(p.geometry.attributes[n], p.lo, p.hi); } p.lo = 1e9; p.hi = -1; }
  }
  // while cascade i renders its map: chunk / pool meshes hidden, its compact copies shown
  swap(i, on, S) {
    if (on) { for (const o of this.src) { this.vis.set(o, o.visible); o.visible = false; }
      const j = i - (S?.F || 0);
      if (j >= 0 && S?.F) this.skipFocus(S);   // frustum cascades: the car casts into its own square only
      if (j > 0 && i < S.n && S.eye) this.skipNear(S.splits[j], S); }
    else { for (const [o, v] of this.vis) o.visible = v; this.vis.clear(); }
    for (const p of this.sets[i].proxy.values()) p.visible = on && (p.count > 0 || this.warmN > 0);
  }
  // the focus (the player's car, its shadow-only hull and tyres, the crew) left out of a frustum cascade's map:
  // its shadow is wholly inside the car's square (see SunCascades), which the shader multiplies on
  skipFocus(S) {
    const f = S.focus; if (!f) return;
    if (this.fRoot !== f || !this.fList || ++this.fF > 60) { this.fRoot = f; this.fF = 0; this.fList = []; f.traverse(o => { if ((o.isMesh || o.isSkinnedMesh) && o.castShadow) this.fList.push(o); }); }
    for (const o of this.fList) if (o.visible) { this.vis.set(o, true); o.visible = false; }
  }
  // a cascade past the first skips single (non-instanced) casters, the car, the driver, props, whose whole shadow
  // lies nearer than the cascade's split: a receiver nearer than splits[i] never reads map i (distance >= view
  // depth, so this is conservative). Saves the car's ~27 draws / 150k tris in Quest's lazy far cascade. The list
  // is refreshed every 60 frames; a caster added in between is simply drawn.
  skipNear(lim, S) {
    if (!this.solo || ++this.soloF > 60) { this.soloF = 0; this.solo = []; this.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.castShadow) this.solo.push(o); }); }
    const tanE = Math.max(0.2, S.dir.y) / Math.max(0.2, Math.hypot(S.dir.x, S.dir.z));
    for (const o of this.solo) {
      if (!o.visible || !o.parent) continue;
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      _sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      // shadow throw: the top can be up to a diameter above the ground it shades
      if (_sph.center.distanceTo(S.eye) + _sph.radius * (1 + 2 / tanE) < lim) { this.vis.set(o, true); o.visible = false; }
    }
  }
}
const _tmp16 = new Float32Array(16); const _sph = new THREE.Sphere();
const FOCUS_NONE = new THREE.Group();   // the car's square before the car exists: an empty map

export const NO_AO = 64;   // alpha a surface writes to stay out of the ambient occlusion (setupLook)
// ---- setup ---------------------------------------------------------------------------------------
export function setupLook(renderer, scene, camera, q, sky) {
  renderer.toneMapping = THREE.AgXToneMapping;   // the slot installToneCurve fills
  // hand-tuned absolute light terms (foliage translucency: veg.js, lolipop.js, materials.js) follow the scene's light
  // level: 1 by day (where they were tuned), the moon's share of the sun at night
  if (!THREE.ShaderChunk.lights_pars_begin.includes('uLightK')) {
    THREE.ShaderChunk.lights_pars_begin = 'uniform float uLightK;\n' + THREE.ShaderChunk.lights_pars_begin;
    for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) if (THREE.ShaderLib[k]) THREE.ShaderLib[k].uniforms.uLightK = { value: sky.lightK ?? 1 };
  }
  installLamps(q);   // the car lamps' light on the world (src/render/lamps.js): a lights patch, before anything lit compiles
  LAMPS.ambient = sky.eTotal ?? 3.2; LAMPS.night = !!LOOK.night;
  // metering: a mid-grey (0.18) surface under the scene's horizontal irradiance maps to ~mid grey
  const P = new URLSearchParams(location.search);
  // partial adaptation: the eye / camera opens up under cloud but a rainy day still reads darker (0.75: rain about
  // -0.3 EV against a clear day, not -0.5: the darker ground then reads as wet, not as murk). Night: the eye adapts
  // down to ~0.05 lux at most (an overcast night stays black), and to the road in its own lamps (lookUpdate)
  LOOK.meterE = LOOK.night ? Math.max(NIGHT_FLOOR * LUX, sky.eTotal) : Math.max(0.2, sky.eMeter ?? 3.2); LOOK.expK = sky.exposureK ?? 1;
  installToneCurve(sky);
  LOOK.exposure = meter(LOOK.meterE); LOOK.expUrl = P.has('exp') ? +P.get('exp') : 1; LOOK.renderer = renderer;
  renderer.toneMappingExposure = LOOK.exposure * LOOK.expUrl;
  if (q.shadows > 0) {
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const S0 = LOOK.shadows = new SunCascades(scene, sky.sun, q); S0.focus = LOOK.focus;
    // the cascade-pick patch is keyed to the number of shadow lights (frustum cascades + the car's square); nothing lit
    // has compiled yet (installFog ran with the frustum count only)
    THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace(/#define SUN_CASCADES \d+/, `#define SUN_CASCADES ${S0.n}`).replace(/#define SUN_FOCUS \d+/, `#define SUN_FOCUS ${S0.F}`);
    // each cascade renders its own compact caster set (see CasterSets)
    const near = LOOK.near = new CasterSets(scene, S0.n + 1), S = S0, sm = renderer.shadowMap, orig = sm.render.bind(sm);
    sm.render = (lights, sc, cam) => {
      for (const o of LOOK.shadowOnly) o.visible = true;   // shadow-map-only casters (the car's LOD1 hull)
      if (sc !== scene || (!near.src.size && !near.pools.length)) { orig(lights, sc, cam); for (const o of LOOK.shadowOnly) o.visible = false; return; }
      const other = [];
      for (const l of lights) { const i = S.lights.indexOf(l); if (i < 0) { other.push(l); continue; } if (!l.shadow.needsUpdate) continue;
        if (i < S.F) { orig([l], S.focus?.parent ? S.focus : FOCUS_NONE, cam); continue; }   // the car's square: only the car's own casters
        near.swap(i, true, S); orig([l], sc, cam); near.swap(i, false); }
      const rear = S.lights[S.n]; if (rear.shadow.needsUpdate && sm.autoUpdate) { near.swap(S.n, true, S); orig([rear], sc, cam); near.swap(S.n, false); }   // (not from within a mirror's own pass)
      if (other.length) orig(other, sc, cam);
      for (const o of LOOK.shadowOnly) o.visible = false;
    };
  }
  if (sky.sun.intensity > 0 && !LOOK.night) scene.add(sunGlare(sky, q));
  if (!q.post) return;
  const w = innerWidth, h = innerHeight, pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h) });
  const comp = new EffectComposer(renderer, rt);
  comp.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, w, h);
  ao.setGBuffer(rt.depthTexture, null);                 // depth of the main pass, normals from depth
  ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.8, scale: 1.7, samples: 16, distanceFallOff: 1.0 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  ao.blendIntensity = 0.9;
  // The occlusion is multiplied over the finished, already hazed picture and read from a depth buffer whose steps grow
  // with the square of the distance (0.6 m at 1 km, 5 m at 3 km against a 1.6 m radius): far off it was only noise, black
  // and white dots over every distant forest, ridge and cactus. Contact shade is a near thing: fade it out, then skip it.
  const gm = ao.gtaoMaterial, kEnd = 'ao = pow(ao, scale);', kStart = 'vec3 viewNormal = getViewNormal(vUv);';
  if (gm.fragmentShader.includes(kEnd) && gm.fragmentShader.includes(kStart)) {
    gm.fragmentShader = gm.fragmentShader.replace(kStart, 'if (viewPos.z < -170.) discard;   // the target is cleared to white\n' + kStart)
      .replace(kEnd, kEnd + '\nao = mix(ao, 1., smoothstep(45., 150., -viewPos.z));');
  } else console.warn('look: GTAO shader layout changed');
  // The mirrors' glasses lie deep in their housings: the occlusion took them for hollows and took away up to two thirds of
  // what they show, which is far away and has its own shade. They write NO_AO as their alpha (panes drawn over them leave most of it)
  const bm = ao.blendMaterial, bEnd = 'gl_FragColor = vec4(mix(vec3(1.), texel.rgb, intensity), texel.a);'; bm.uniforms.tScene = { value: null };
  if (bm.fragmentShader.includes(bEnd)) bm.fragmentShader = 'uniform sampler2D tScene;\n' + bm.fragmentShader.replace(bEnd, `gl_FragColor = vec4(mix(vec3(1.), texel.rgb, intensity * (1. - smoothstep(${f4(NO_AO * .1)}, ${f4(NO_AO * .4)}, texture2D(tScene, vUv).a))), texel.a);`);
  else console.warn('look: GTAO blend shader layout changed');
  const aoRender = ao.render.bind(ao);   // the composer ping-pongs: read the depth of this frame's buffer
  ao.render = (r, wb, rb, ...x) => { bm.uniforms.tScene.value = rb.texture; ao.gtaoMaterial.uniforms.tDepth.value = ao.pdMaterial.uniforms.tDepth.value = rb.depthTexture; aoRender(r, wb, rb, ...x); };
  if (P.has('aoview')) ao.output = GTAOPass.OUTPUT.Denoise;     // debug: show the AO term alone
  comp.addPass(ao); LOOK.ao = ao;
  comp.addPass(softBloom(new UnrealBloomPass(new THREE.Vector2(w, h), 0.12, 0.6, 2.2)));   // only real highlights (sun, glints)
  comp.addPass(new OutputPass());
  comp.addPass(new SMAAPass(w * pr, h * pr));
  comp.setSize(w, h);
  addEventListener('resize', () => comp.setSize(innerWidth, innerHeight));
  LOOK.composer = comp;
}
// Bloom as a lens does it. three's blur kernels stop at one sigma, so anything far brighter than white (the sun)
// spreads as a square: use a kernel that has died out at its edge, and cap what a pixel can feed into the blur.
function softBloom(b) {
  for (const m of b.separableBlurMaterials) {
    const c = m.uniforms.gaussianCoefficients.value, n = c.length, sg = n / 2.6; let sum = 0;
    for (let i = 0; i < n; i++) { c[i] = Math.exp(-0.5 * (i / sg) ** 2); sum += c[i] * (i ? 2 : 1); }
    for (let i = 0; i < n; i++) c[i] /= sum;
  }
  const h = b.materialHighPassFilter, k = 'gl_FragColor = mix( outputColor, texel, alpha );';
  if (h.fragmentShader.includes(k)) h.fragmentShader = h.fragmentShader.replace(k, 'texel.rgb *= min( 1.0, 14.0 / max( v, 1e-4 ) );\n' + k); else console.warn('look: bloom high-pass layout changed');
  return b;
}
// The glare of the sun in the lens (and the eye): one additive quad round it, drawn last and over everything, because
// that is where glare is: it burns the core out to ~2.5 deg and lays a warm veil over the leaves and trunks within ~13 deg,
// which is what makes a sun behind trees read as too bright to look at. How much of it: the share of the sun this eye
// gets, looked up in the vertex shader in the maps the shadows come from (12 points of the nearest cascade over 1 m, so it
// swells and fades and does not blink as trunks pass; 4 of the car's own square for the cabin). No sun in view, or the
// eye in full shade: the quad collapses and costs nothing. On the PC's linear buffer it adds; where materials tone-map
// themselves (Quest, any headset) the finished colours are screened, which is what adding light before the curve comes to.
function sunGlare(sky, q) {
  const S = LOOK.shadows, i0 = S?.F ?? 0, HALF = Math.tan(13 * Math.PI / 180), u = { uDir: { value: LOOK.sunDir }, uE: { value: new THREE.Vector3(...sky.sunE).multiply(new THREE.Vector3(1, 0.93, 0.8)) } };
  const defs = {}; if (S) { defs.MAPS = 1; Object.assign(u, { tN: { value: null }, mN: { value: S.lights[i0].shadow.matrix }, uN: { value: 0 } }); if (S.F) { defs.CAR = 1; Object.assign(u, { tC: { value: null }, mC: { value: S.lights[0].shadow.matrix }, uC: { value: 0 } }); } }
  const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, defines: defs, uniforms: u, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `uniform vec3 uDir; varying vec2 vQ; varying float vVis;
      #include <packing>
      #ifdef MAPS
      uniform sampler2D tN; uniform mat4 mN; uniform float uN;
      #ifdef CAR
      uniform sampler2D tC; uniform mat4 mC; uniform float uC;
      #endif
      float lit(sampler2D t, vec3 p, vec2 o) { p.xy += o; vec2 e = abs(p.xy - .5); return e.x > .5 || e.y > .5 || p.z > 1. ? 1. : step(p.z, unpackRGBAToDepth(texture2D(t, p.xy))); }
      #endif
      void main() {
        vQ = position.xy; vVis = 1.; vec3 v = mat3(viewMatrix) * uDir;
        #ifdef MAPS
        if (v.z < 0.) {
          vec3 p = cameraPosition + uDir * .4, c = (mN * vec4(p, 1.)).xyz; vVis = 0.;
          for (int i = 0; i < 12; i++) { float a = float(i) * 2.4; vVis += lit(tN, c, vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 12.) * uN) / 12.; }
          #ifdef CAR
          p = cameraPosition + uDir * .1; c = (mC * vec4(p, 1.)).xyz; float k = 0.;
          for (int i = 0; i < 4; i++) k += lit(tC, c, vec2(i & 1, i >> 1) * uC * 2. - uC) * .25;
          vVis *= k;
          #endif
        }
        #endif
        vec3 X = normalize(vec3(-v.z, 0., v.x)), Y = cross(X, v);
        gl_Position = v.z > 0. || vVis < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * vec4((v + (X * position.x + Y * position.y) * ${f4(HALF)}) * 10., 1.);
      }`,
    fragmentShader: `uniform vec3 uE; varying vec2 vQ; varying float vVis;
      void main() {
        float r = length(vQ); if (r > 1.) discard;
        float t = r * ${f4(HALF)}, k = 1. + t * t * 3900.;
        gl_FragColor = vec4(uE * vVis * (3.3 / (k * sqrt(k)) + .05 * exp(-t * 11.5) * smoothstep(1., .55, r)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); mesh.name = 'sunGlare'; mesh.frustumCulled = false; mesh.renderOrder = 900;
  mesh.onBeforeRender = r => {
    const rt = r.getRenderTarget(); m.blendDst = !rt || rt.isXRRenderTarget ? THREE.OneMinusSrcColorFactor : THREE.OneFactor;
    if (!S) return;
    u.tN.value = S.lights[i0].shadow.map?.texture || null; u.uN.value = 0.5 / Math.max(S.r[i0], 1);
    if (S.F) { u.tC.value = S.lights[0].shadow.map?.texture || null; u.uC.value = 0.05 / S.focusR; }
  };
  return mesh;
}
// Contact shadow under the car: the sky cannot reach the ground under the floor pan, which the sun shadow (offset by
// the sun angle) does not cover. Computed, not painted: how much of the sky dome the floor (a slab hc above the ground)
// and the car's sides hide from each point. So it is darkest under the middle, already half gone at the sills, and
// melts away within ~0.6 m of the body, with no outline of its own; and each tyre sits in its own small dark patch.
// It takes sky light only: in sunshine, where most light is the sun's, the part beside the car is weaker. Multiplied by
// how many wheels touch the ground, so it fades when the car is in the air. Works on Quest (no GTAO there). Parent it to
// the car root. width, length: the floor pan; wheels (the car's wheel groups): follow steering and suspension.
export function makeContactShadow(width = 1.72, length = 3.8, wheels = null) {
  const A = LOOK.atmo, sunH = A ? Math.max(...A.sunE) * Math.max(0, A.sunDir.y) : 0, skyShare = A ? A.skyE / (A.skyE + sunH) : 1;
  const track = [0.79, 1.24], uWh = { value: [0, 1, 2, 3].map(i => new THREE.Vector2(i % 2 ? -track[0] : track[0], i < 2 ? track[1] : -track[1])) };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { opacity: { value: 1 }, uHalf: { value: new THREE.Vector2(width / 2, length / 2) }, uSide: { value: 0.18 + 0.3 * skyShare }, uWh },
    // drawn as if a little nearer to the eye (the depth of a point further up the view ray): the road under a car is
    // never the flat plane this is, and its bumps cut straight-edged wedges out of the shadow. 14 cm at the wheels
    // (more would darken the tyres' feet), 36 cm between them, where snow and gravel lie heaped between the ruts
    vertexShader: `varying vec2 vP; void main() { vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
      vec4 n = projectionMatrix * vec4(mv.xyz * (1. - min((abs(position.x) < .55 ? .36 : .14) / length(mv.xyz), .5)), 1.); gl_Position.z = n.z / n.w * gl_Position.w; }`,
    fragmentShader: `uniform float opacity, uSide; uniform vec2 uHalf, uWh[4]; varying vec2 vP;
      void main() {
        const float hc = .2; vec2 a = (uHalf - vP) / hc, b = (uHalf + vP) / hc;
        vec2 g = .5 * (a / sqrt(1. + a * a) + b / sqrt(1. + b * b));   // share of the sky the floor pan hides, per axis
        vec2 q = abs(vP) - uHalf + .15; float d = max(length(max(q, 0.)) - .15, 0.);   // metres outside the body
        float open = (1. - g.x * g.y) * (1. - uSide * (1. - d / sqrt(d * d + .16)) * smoothstep(.75, .1, d));
        for (int i = 0; i < 4; i++) { vec2 w = (vP - uWh[i]) / vec2(.15, .17); open *= 1. - .85 * exp(-dot(w, w)); }
        float k = (1. - open) * opacity;
        // blended after the display's gamma (Quest) the same light takes a smaller step
        if (linearToOutputTexel(vec4(.5)).r > .6) k = 1. - pow(1. - k, .4545);
        gl_FragColor = vec4(0., 0., 0., k);
      }` });
  Object.defineProperty(m, 'opacity', { get: () => m.uniforms.opacity.value, set: v => { m.uniforms.opacity.value = v; } });   // set by main.js as on any material
  const geo = new THREE.PlaneGeometry(width + 1.5, length + 1.5, 5, 1).rotateX(-Math.PI / 2), gx = geo.attributes.position;
  for (let i = 0; i < gx.count; i++) { const c = i % 6; if (c > 0 && c < 5) gx.setX(i, [-0.62, -0.5, 0.5, 0.62][c - 1]); }   // columns between the wheels
  const mesh = new THREE.Mesh(geo, m);
  mesh.renderOrder = 1; mesh.castShadow = mesh.receiveShadow = false; mesh.userData.base = 0.94; m.opacity = 0.94;
  if (wheels?.length === 4) { const p = new THREE.Vector3(); mesh.onBeforeRender = () => { for (let i = 0; i < 4; i++) { wheels[i].getWorldPosition(p); mesh.worldToLocal(p); uWh.value[i].set(p.x, p.z); } }; }
  return mesh;
}
// Kept for callers (chunks.onAdd, car): the shadow / fog patches are global, so nothing per material.
export function prepObject(obj) { if (LOOK.near && obj) LOOK.near.add(obj); }
// Casters drawn into the shadow maps only (never in the main pass): visible just while the maps render.
// Used for low-poly stand-ins of detailed models (src/car/carModel.js shadowOnly: the car's LOD1 hull).
// focus: the player's car root; its casters go into the car's own shadow square (SunCascades) only.
export function addShadowOnly(list, focus) {
  for (const o of list || []) { o.visible = false; LOOK.shadowOnly.add(o); }
  if (focus) { LOOK.focus = focus; if (LOOK.shadows) LOOK.shadows.focus = focus; }
}
// the mirrors' shadow map (src/render/mirrors.js), for the car at p heading f: drawn with the next frame. True: due
export function shadeBehind(p, f, again) { const S = LOOK.shadows; if (!S?.placeRear(p, f, again)) return false; LOOK.near.build(S, S.n, 3); return true; }
export function lookUpdate(camera) {
  if (LOOK.shadows && !LOOK.shadows.dark) { LOOK.shadows.update(camera); LOOK.near?.update(LOOK.shadows); }
  flushLamps(camera);
  if (LOOK.night && LOOK.renderer) adaptNight();
}
// ---- night: metering, adaptation to the own lamps, mesopic / scotopic vision ---------------------------------
// Exposure from a metered horizontal irradiance E: a mid-grey surface maps to ~mid grey, with partial adaptation.
// Night: the eye adapts further than a day's partial adaptation (0.85). In the own lamps it meters on the road they
// light 10-40 m ahead, of which the bright near part counts little: gravel on main beam lands at ~205 of 255 at 10 m,
// 160 at 25 m, 110 at 100 m, 65 at 150 m and is just readable at 200 m; trees and sky beside the beam stay at 10-25.
const NIGHT_FLOOR = 0.05, NIGHT_LAMP = [1.3, 2.4];   // lux: the darkest the eye adapts to; what the lamp-lit road adds [low, main beam]
function meter(E) { const Eref = 3.2; return (Math.PI / Eref) * 1.26 * Math.pow(Eref / E, LOOK.night ? 0.85 : 0.75) * LOOK.expK; }
// The eye meters on the road in the lamps when they are on (light adaptation ~0.5 s), and opens up again slowly
// in the dark (~4 s): switching the lamps off at night shows the moonlit landscape fading in.
let nightT = 0;
function adaptNight() {
  const now = performance.now(), dt = nightT ? Math.min(0.1, (now - nightT) / 1000) : 0; nightT = now;
  const tgt = meter(LOOK.meterE + (LAMPS.lit ? NIGHT_LAMP[+LAMPS.high] * LUX : 0)), tau = tgt < LOOK.exposure ? 0.5 : 4;
  LOOK.exposure = Math.exp(Math.log(LOOK.exposure) + (Math.log(tgt) - Math.log(LOOK.exposure)) * Math.min(1, dt / tau));
  LOOK.renderer.toneMappingExposure = LOOK.exposure * LOOK.expUrl;
}
// ---- the camera's response ------------------------------------------------------------------------------------
// Replaces three's AgX body (every material's own tone mapping and the PC OutputPass: no extra pass). AgX rolls off
// over 16 x white: a sunlit white panel came out at ~195 of 255 and the whole picture grey. This is a camera curve:
//   y = W g / (g + b),  g = x^C + T x     (x: exposed scene light, 0.18 -> 0.18)
// slope ~1.4 at mid grey, white paint in the sun ~230, snow facing the sun ~240, the sky around the sun rolling into
// white by ~6 x white; the linear term T keeps the toe open (deep shade stays readable: no crushed blacks in VR).
// Around it a small channel mix (in, and most of it back out), so strong colours go lighter, then white, near the top
// instead of clipping to a primary; the camera's white balance is folded into the same matrix. Cheaper than AgX
// (one pow instead of a log, a 6th-order polynomial and two pows), which matters per fragment on Quest.
const CURVE = { C: 1.55, T: 0.1, W: 1.03, mid: 0.18, mixIn: 0.12, mixOut: 0.11 };
function installToneCurve(sky) {
  const C = THREE.ShaderChunk, src = C.tonemapping_pars_fragment, a = src.indexOf('vec3 AgXToneMapping( vec3 color ) {'), e = src.indexOf('vec3 NeutralToneMapping', a);
  if (a < 0 || e < 0) { console.warn('look: tone mapping chunk layout changed'); return; }
  const c = CURVE, g = x => x ** c.C + c.T * x, b = g(c.mid) * (c.W / c.mid - 1);
  const mixM = k => [0, 1, 2].map(i => [0, 1, 2].map(j => (i === j ? 1 - k : 0) + k / 3)), wb = whiteBalance(sky);
  const min = mixM(c.mixIn).map(r => r.map((x, j) => x * wb[j])), k = c.mixOut / (1 - c.mixOut), mout = [0, 1, 2].map(i => [0, 1, 2].map(j => (i === j ? 1 + k : 0) - k / 3));
  const m3 = m => `mat3(${[0, 1, 2].flatMap(j => [0, 1, 2].map(i => f4(m[i][j]))).join(', ')})`;   // GLSL is column-major
  C.tonemapping_pars_fragment = src.slice(0, a) + `vec3 AgXToneMapping( vec3 color ) {${LOOK.night ? NIGHT_VISION(1 / meter(LOOK.meterE)) : ''}
	color = max( ${m3(min)} * ( color * toneMappingExposure ), vec3( 1e-6 ) );
	color = pow( color, vec3( ${f4(c.C)} ) ) + ${f4(c.T)} * color;
	color = ${f4(c.W)} * color / ( color + ${f4(b)} );
	return clamp( ${m3(mout)} * color, 0.0, 1.0 );
}
` + src.slice(e);
}
// White balance: the light on open ground (sun + sky) mostly neutral, as a camera set for the day would render it, so
// snow and white paint are clean and the shade is blue; a low sun keeps most of its warmth, an overcast day some of its
// coolness. Night keeps its colours.
function whiteBalance(sky) {
  if (LOOK.night || !sky.sunE) return [1, 1, 1];
  const y = Math.max(0, LOOK.sunDir.y), E = sky.sunE.map((x, k) => x * y + sky.skyRGB[k]), Y = 0.2126 * E[0] + 0.7152 * E[1] + 0.0722 * E[2];
  const amt = (0.25 + 0.65 * THREE.MathUtils.smoothstep(y, 0.12, 0.4)) * (1 - 0.5 * LOOK.atmo.ovW), g = E.map(x => (Y / x) ** amt), n = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
  return g.map(x => x / n);
}
// Night vision, ahead of the curve. Below ~3 cd/m2 the cones give way to the rods: colour fades into a blue-grey (the
// Purkinje shift; rods peak at 507 nm) and is gone below ~0.003 cd/m2. The lamp-lit road keeps its colours, the
// moonlit forest beside it does not. The rods also adapt on their own: while the lamps hold the exposure down (adaptNight)
// they keep part of what they gain in the dark (up to ~2.7 x), so sky, trees and the far road beside the beam stay readable.
const NIGHT_VISION = k => `
	{   // scene radiance -> cd/m2 (E0 = 6 is ~128 klx)
		float Yp = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) * ${(128000 / 6).toFixed(0)}.0;
		float Ys = dot( color, vec3( 0.02, 0.52, 0.46 ) );   // rod (scotopic) response of the linear sRGB primaries
		float m = smoothstep( - 2.5, 0.5, log2( max( Yp, 1e-6 ) ) * 0.30103 );
		color = mix( Ys * vec3( 0.78, 0.9, 1.12 ) * max( 1.0, pow( toneMappingExposure * ${k.toExponential(4)}, - 0.35 ) ), color, m );   // k: 1 / the exposure without lamps
	}`;
export function render(renderer, scene, camera) {
  if (LOOK.composer && !renderer.xr.isPresenting) LOOK.composer.render(); else renderer.render(scene, camera);
  if (SDBG.on && !renderer.xr.isPresenting) shadowDebug(renderer);
}
// ?shadowdebug: the cascade maps (unpacked depth, near = dark) along the bottom of the screen
const SDBG = { on: typeof location !== 'undefined' && new URLSearchParams(location.search).has('shadowdebug'), scene: null, cam: null, quads: [] };
function shadowDebug(renderer) {
  const S = LOOK.shadows; if (!S) return;
  if (!SDBG.scene) {
    SDBG.scene = new THREE.Scene(); SDBG.cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    S.lights.forEach((l, i) => {
      const m = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: '#include <packing>\nuniform sampler2D t; varying vec2 vUv; void main(){ float d = unpackRGBAToDepth(texture2D(t, vUv)); gl_FragColor = vec4(vec3(d * d), 1.); }' });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); SDBG.scene.add(q); SDBG.quads.push(q);
    });
  }
  const w = renderer.domElement.width, h = renderer.domElement.height, sz = Math.min(0.3, 0.9 / S.n) * h / w;
  SDBG.quads.forEach((q, i) => { q.material.uniforms.t.value = S.lights[i].shadow.map?.texture || null; q.visible = !!q.material.uniforms.t.value; q.scale.set(sz, sz * w / h, 1); q.position.set(0.01 + sz / 2 + i * (sz + 0.01), 0.01 + sz * w / h / 2, 0); });
  const ac = renderer.autoClear, tm = renderer.toneMapping; renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping;
  renderer.render(SDBG.scene, SDBG.cam); renderer.autoClear = ac; renderer.toneMapping = tm;
}
if (typeof window !== 'undefined') window.__look = LOOK;   // debug / tools
