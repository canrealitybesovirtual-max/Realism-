// Car lamps on the world (docs/VISUALS.md "Headlamps"). No three.js lights: a SpotLight / PointLight added to the
// scene changes every lit program (and recompiles them all mid-drive), and each one costs its full evaluation on
// every fragment of every lit material. Instead one global shader patch (installed with look.js's other patches,
// before anything compiles) evaluates the lamps analytically in lights_fragment_begin, so the road, terrain,
// trees, props, dust and other cars all get them with nothing to set up per material:
//  - a projected beam pattern per lamp in its own frame (x right, y up, z ahead; tx = x / z, ty = y / z):
//    ECE-style low beam with a sharp cutoff 0.57 deg down on the oncoming side and the 15 deg kick-up on the near
//    side, the hot spot ~1.3 deg under the cutoff, a foreground tail and ~1 % stray light above; high beam;
//    the light bar (wide flood) or the four-lamp pod (two pencil + two driving beams) from the lights upgrade
//  - candela / d^2 (inverse square, lux) times the surface's own N.L and BRDF (RE_Direct: diffuse and GGX, so a
//    wet road shows the lamps' specular streak; the lamp's specular lobe is widened to roughness 0.16, the
//    water's ripples / the macro texture under the film, which stretches it into the long streak at grazing angles)
//  - behind the car the tail / brake lamps: a wide red lobe (the road behind glows red when braking)
//  - the light direction from the lamp positions, passed as uniforms each frame (world space: the XR eyes share them)
// Units: scene irradiance (sky.js: E0 = 6 is the solar constant, ~128 klx), so 1 lux = LUX. A low-beam hot spot
// of 25 000 cd gives 250 lux at 10 m: invisible against daylight (~70 klx), the main light at night.
// Cost: a uniform branch when no lamp is lit (daylight, lamps off: nothing). Lit: per fragment ~20 ALU to get the
// world position / lamp frame, then per lamp (PC 2, Quest 1 at the midpoint, doubled) the pattern (4-9 exp) and
// one RE_Direct, skipped behind the lamp's plane, past the reach, on back faces and below 0.1 % of the peak.
// PC also lights the world with the nearest other car's lamps (HL_SETS 2).
import * as THREE from 'three';

export const LUX = 6 / 128000;
const V = 6;   // vec4 per lamp set
export const LAMPS = {
  installed: false, sets: 1, perSet: 2,
  // what the world sees: hlU (shared Vector4 elements: every material's cloned uniform reads these objects)
  vec: [], submitted: new Set(), ambient: 3.2, night: false,
  autoOn: false,   // the conditions call for lamps (src/car/lights.js): other players' cars follow it
  lit: false,      // the player's head lamps light the world (night metering, look.js)
  eye: new THREE.Vector3(),
  uniform: null,
};

// ---- shared GLSL: beam patterns (lamp frame), the per-set accessors ------------------------------------------
// hlU per set s (base b = s * 6): [b] left lamp (xyz), low-beam cd x LUX; [b+1] right lamp, high-beam cd x LUX;
// [b+2] forward axis, aux (bar / pod) cd x LUX; [b+3] up axis, aux kind (1 bar, 2 pod);
// [b+4] head lamp -> tail lamp offset (world), tail / brake cd x LUX; [b+5] lamp colour, kick-up side (+1 right)
export const LAMP_GLSL = /* glsl */`
#ifndef HL_FN
#define HL_FN
float hlLow(float tx, float ty, float kick) {
  float cut = -.010 + clamp(tx * kick * .27, 0., .03);
  float b = cut - ty, edge = smoothstep(-.0035, .0035, b), hb = (b - .022) * 22.;
  float v = edge * (.78 * exp(-hb * hb) + .22 * exp(-max(b, 0.) * 4.)) + (1. - edge) * .012;
  float hx = tx - .04 * kick;
  return v * (.62 * exp(-hx * hx * 30.) + .38 * exp(-tx * tx * 2.2));
}
float hlHigh(float tx, float ty) {
  float hv = (ty - .004) * 28.;
  return (exp(-hv * hv) + .08 * exp(min(ty, 0.) * 6.)) * (.7 * exp(-tx * tx * 90.) + .3 * exp(-tx * tx * 8.));
}
float hlAux(float tx, float ty, float kind) {
  if (kind < 1.5) { float v = (ty + .012) * 16.; return exp(-v * v) * (.5 * exp(-tx * tx * 12.) + .5 * exp(-tx * tx * 2.5)); }   // LED bar: wide flood
  float v = ty * 30.; return exp(-v * v) * (.5 * exp(-tx * tx * 300.) + .5 * exp(-tx * tx * 25.));                                // pod: pencil + driving
}
// candela x LUX of set b toward d (lamp -> point, world), z = distance ahead of the lamp; front lamps only
float hlFront(int b, vec3 d, float z) {
  vec3 F = hlU[b + 2].xyz, Up = hlU[b + 3].xyz; float iz = 1. / z;
  float tx = dot(d, cross(F, Up)) * iz, ty = dot(d, Up) * iz;
  float I = hlU[b].w * hlLow(tx, ty, hlU[b + 5].w);
  if (hlU[b + 1].w > 0.) I += hlU[b + 1].w * hlHigh(tx, ty);
  if (hlU[b + 2].w > 0.) I += hlU[b + 2].w * hlAux(tx, ty, hlU[b + 3].w);
  return I * smoothstep(.25, .8, z);   // nothing of the own car (bumper, pod) in front of the lens gets lit
}
// tail / brake: a wide red lobe behind the tail lamp (zr: distance behind it)
float hlRear(int b, vec3 dr, float zr) { float c = zr / max(length(dr), 1e-3); return hlU[b + 4].w * c * sqrt(c) * smoothstep(.25, .8, zr); }
const vec3 HL_RED = vec3(1., .03, .015);
// incident light (irradiance at normal incidence, rgb) from every lamp of every set at world point p: for things
// without a surface (rain drops, snow flakes, the beam in the air)
vec3 hlIrr(vec3 p) {
  vec3 E = vec3(0.);
  for (int s = 0; s < HL_SETS; s++) {
    int b = s * 6; if (hlU[b].w + hlU[b + 4].w <= 0.) continue;
    for (int i = 0; i < 2; i++) {
      vec3 P = hlU[b + i].xyz, d = p - P; float z = dot(d, hlU[b + 2].xyz), d2 = max(dot(d, d), .25);
      if (z > 0.) E += hlU[b + 5].rgb * (hlFront(b, d, z) / d2);
      else { vec3 dr = d - hlU[b + 4].xyz; float zr = -dot(dr, hlU[b + 2].xyz); if (zr > 0.) E += HL_RED * (hlRear(b, dr, zr) / max(dot(dr, dr), .25)); }
    }
  }
  return E;
}
#endif
`;

// ---- the lights_fragment_begin patch ------------------------------------------------------------------------
function lightBlock(perSet) {
  return /* glsl */`
#if defined( RE_Direct ) && defined( HL_ON )
	{
	vec3 hlW = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );   // world position (the view matrix is rigid)
	for ( int s = 0; s < HL_SETS; s ++ ) {
		int b = s * 6;
		if ( hlU[ b ].w + hlU[ b + 4 ].w <= 0.0 ) continue;   // this set dark (uniform: no divergence)
		vec3 F = hlU[ b + 2 ].xyz;
		for ( int i = 0; i < ${perSet}; i ++ ) {
			vec3 P = ${perSet === 1 ? '( hlU[ b ].xyz + hlU[ b + 1 ].xyz ) * 0.5' : 'hlU[ b + i ].xyz'}, d = hlW - P;
			float z = dot( d, F ), I; vec3 Ld, col;
			if ( z > 0.0 ) {
				float d2 = dot( d, d ); if ( d2 > 3.6e5 ) continue;   // past 600 m
				Ld = - d; col = hlU[ b + 5 ].rgb;
				I = hlFront( b, d, z ) / max( d2, 0.25 );
			} else {
				if ( hlU[ b + 4 ].w <= 0.0 ) continue;
				vec3 dr = d - hlU[ b + 4 ].xyz; float zr = - dot( dr, F ); if ( zr <= 0.0 ) continue;
				float d2 = dot( dr, dr ); if ( d2 > 900.0 ) continue;
				Ld = - dr; col = HL_RED; I = hlRear( b, dr, zr ) / max( d2, 0.25 );
			}
			I *= ${perSet === 1 ? '2.0' : '1.0'};
			if ( I < 1e-9 ) continue;
			IncidentLight hlL; hlL.visible = true; hlL.color = col * I;
			hlL.direction = normalize( mat3( viewMatrix ) * Ld );
			hlE += hlL.color;
			if ( dot( geometryNormal, hlL.direction ) <= 0.0 ) continue;
			#ifdef STANDARD
			float hlRo = material.roughness; material.roughness = max( hlRo, 0.16 );
			#endif
			RE_Direct( hlL, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
			#ifdef STANDARD
			material.roughness = hlRo;
			#endif
		}
	}
	}
#endif
`;
}

// Installs the patch and the shared uniform (once, before any lit program compiles: look.js setupLook).
// q.lampSets: lamp sets lighting the world (1 = the player's car; 2 = also the nearest other car);
// q.lampPer: emitters per set evaluated per fragment (2: both lamps; 1: one at the midpoint, doubled).
export function installLamps(q) {
  if (LAMPS.installed) return;
  const C = THREE.ShaderChunk, mark = '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )';
  if (!C.lights_fragment_begin.includes(mark) || !C.lights_fragment_begin.includes('IncidentLight directLight;')) { console.warn('lamps: lights_fragment_begin layout changed; lamps off'); return; }
  LAMPS.installed = true;
  LAMPS.sets = Math.max(1, q.lampSets || 1); LAMPS.perSet = q.lampPer === 1 ? 1 : 2;
  LAMPS.vec = Array.from({ length: LAMPS.sets * V }, () => new THREE.Vector4());
  LAMPS.uniform = { value: LAMPS.vec };
  C.lights_pars_begin = `#define HL_ON\n#define HL_SETS ${LAMPS.sets}\nuniform vec4 hlU[ ${LAMPS.sets * V} ];\n${LAMP_GLSL}\n` + C.lights_pars_begin;
  C.lights_fragment_begin = C.lights_fragment_begin.replace('IncidentLight directLight;', 'IncidentLight directLight;\nvec3 hlE = vec3( 0.0 );   // lamp light reaching this point (custom shaders: dust)')
    .replace(mark, lightBlock(LAMPS.perSet) + mark);
  // every built-in lit material clones these uniforms; arrays are sliced, so the Vector4s stay shared
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) if (THREE.ShaderLib[k]) THREE.ShaderLib[k].uniforms.hlU = { value: LAMPS.vec };
}

// ---- per frame: cars submit their lamps (src/car/lamps.js), the world takes the player's and the nearest other
const _a = new THREE.Vector3();
export function submitLamps(e) { if (LAMPS.installed) LAMPS.submitted.add(e); }
// How much the lamps can show against the ambient light: 0 = invisible (the world pass is skipped), 1 = full.
// Reference: 250 lux (a low-beam hot spot at 10 m) against the scene's horizontal irradiance.
export function lampVisibility(ambient = LAMPS.ambient) { const r = 250 * LUX / Math.max(1e-6, ambient); return THREE.MathUtils.smoothstep(r, 0.02, 0.04); }
export function flushLamps(camera) {
  if (!LAMPS.installed) return;
  const sub = LAMPS.submitted;
  camera.getWorldPosition(LAMPS.eye);
  let player = null, other = null, best = Infinity;
  for (const e of sub) { if (!e.lit) continue; if (e.player) { player = e; continue; } const dd = _a.copy(e.p[0]).sub(LAMPS.eye).lengthSq(); if (dd < best) { best = dd; other = e; } }
  const pick = player ? [player, other] : [other, null];   // spectating / co-driving: the nearest car takes the first set
  for (let s = 0; s < LAMPS.sets; s++) {
    const e = pick[s], b = s * V, v = LAMPS.vec;
    if (!e) { v[b].w = v[b + 1].w = v[b + 2].w = v[b + 4].w = 0; continue; }
    for (let k = 0; k < V; k++) v[b + k].copy(e.set[k]);
  }
  LAMPS.lit = !!player?.head;
  sub.clear();
}
