// Car lamps on the world (docs/VISUALS.md "Headlamps"). No three.js lights: a SpotLight / PointLight added to the
// scene changes every lit program (and recompiles them all mid-drive), and each one costs its full evaluation on
// every fragment of every lit material. Instead one global shader patch (installed with look.js's other patches,
// before anything compiles) evaluates the lamps analytically in lights_fragment_begin, so the road, terrain,
// trees, props, dust and other cars all get them with nothing to set up per material:
//  - a projected beam pattern per lamp in its own frame (x right, y up, z ahead; tx = x / z, ty = y / z):
//    ECE-style low beam: cutoff 0.5 deg down on the oncoming side and the 15 deg kick-up on the near side, soft over
//    ~1.4 deg (a razor line across every trunk is what a projector on a wall shows, not a dusty lens in a forest), the
//    hot spot right under it and the foreground held back with 1 / angle^2, so the road is lit evenly from 4 to 20 m and
//    falls off smoothly beyond; ~2 % stray light above; high beam: a flat hot spot (road readable to ~200 m) and a wide
//    skirt (~4 kcd) that lights the trunks and lower boughs along the road as one corridor (a skirt as narrow as the hot
//    spot left single trees glowing among black ones); the light bar (wide) or the four-lamp pod (two pencil + two
//    driving beams) from the lights upgrade
//  - candela / d^2 (inverse square, lux) times the surface's own N.L and BRDF (RE_Direct: diffuse and GGX, so a
//    wet road shows the lamps' specular streak; the lamp's specular lobe is widened to roughness 0.16, the
//    water's ripples / the macro texture under the film, which stretches it into the long streak at grazing angles)
//  - rough ground under grazing light: the lamps sit near the eye and 0.6 m up, so N.L on flat ground is 0.06 at 10 m
//    and 0.006 at 100 m, and a normal map's facets went from burnt out to black. Real gravel is lumps down to the grain:
//    from the lamp's side one sees their lit faces, with the shadows hidden behind them (the opposition effect, Oren-
//    Nayar for large slopes). So rough surfaces take a normal between the mapped and the geometric one, turned toward the
//    lamp when the eye is on the lamp's side: even light, soft relief, and a road that stays visible to ~150 m
//  - behind the car the tail / brake lamps: a wide red lobe from the lens on (the road glows red from the bumper back)
//  - the light thrown back (hlBounce): the lit patch of road ~8 m ahead is a lamp itself (~460 lm on main beam), and the
//    trees and air round it return part of that to surfaces facing away; so the car's back, the posts beside it and
//    the road behind it are dim shapes, not black. The red patch behind the bumper lights the bumper the same way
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
  lit: false,      // the player's head lamps light the world (night metering, look.js) ...
  high: false,     // ... on main beam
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
  float b = -.008 + clamp(tx * kick * .27, 0., .03) - ty, edge = smoothstep(-.016, .008, b), hx = tx - .04 * kick; b = max(b, 0.);
  return mix(.02 / (1. + 30. * max(ty, 0.)), 1. / (1. + 2000. * b * b), edge) * (.62 * exp(-hx * hx * 30.) + .38 * exp(-tx * tx * 2.2));
}
float hlHigh(float tx, float ty) {   // a flat hot spot on the far road + a wide skirt, held back on the ground in front of the car
  float x2 = tx * tx, v = (1. + (ty - .004) * (ty - .004) * 1500.) * (1. + 20. * x2);
  return .975 / (v * v) + .025 / (1. + (ty < 0. ? 30. : 8.) * ty * ty + x2 * (2. + 12. * x2));
}
float hlAux(float tx, float ty, float kind) {   // as flat as the main beam: more reach, no glare off the near road
  float v = 1. + (ty - .004) * (ty - .004) * 1500.;
  return (kind < 1.5 ? .5 * exp(-tx * tx * 12.) + .5 * exp(-tx * tx * 2.5)   // LED bar: the whole width of the road and its verges
                     : .5 * exp(-tx * tx * 300.) + .5 * exp(-tx * tx * 25.)) / (v * v);   // pod: pencil + driving
}
float hlRearLobe(float c) { float c2 = c * c, c4 = c2 * c2, c16 = c4 * c4 * c4 * c4; return .1 * c + .9 * c16 * c4; }   // tail / brake lens: c = cos of the angle off its axis (hlRear)
// candela x LUX of set b toward d (lamp -> point, world), z = distance ahead of the lamp; front lamps only
float hlFront(int b, vec3 d, float z) {
  vec3 F = hlU[b + 2].xyz, Up = hlU[b + 3].xyz; float iz = 1. / z;
  float tx = dot(d, cross(F, Up)) * iz, ty = dot(d, Up) * iz;
  float I = hlU[b].w * hlLow(tx, ty, hlU[b + 5].w);
  if (hlU[b + 1].w > 0.) I += hlU[b + 1].w * hlHigh(tx, ty);
  if (hlU[b + 2].w > 0.) I += hlU[b + 2].w * hlAux(tx, ty, hlU[b + 3].w);
  return I * smoothstep(.25, .8, z);   // nothing of the own car (bumper, pod) in front of the lens gets lit
}
// tail / brake: the lens's red lobe behind the tail lamp (zr: distance behind it), from the lens on: the car's own tail
// panel faces away from it, so nothing has to be kept dark and no gap opens behind the bumper. The optics send it straight
// back (ECE R7: half at ~15 deg, about a tenth from 30 deg on), so the road behind glows, not the trees beside the car
float hlRear(int b, vec3 dr, float zr) { return hlU[b + 4].w * hlRearLobe(zr / max(length(dr), 1e-3)) * smoothstep(0., .12, zr); }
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

// indirect irradiance of the lamps at world point p, world normal N. Lumens: candela x solid angle of each pattern x 2 lamps
// x a road albedo of 0.22 (of the main beam and the extra lamps only what lands within ~40 m counts)
const BOUNCE_GLSL = /* glsl */`
vec3 hlBounce(vec3 p, vec3 N) {
  vec3 E = vec3(0.);
  for (int s = 0; s < HL_SETS; s++) {
    int b = s * 6; float lm = hlU[b].w * .0101 + hlU[b + 1].w * .0042 + hlU[b + 2].w * .0015, rear = hlU[b + 4].w; if (lm + rear <= 0.) continue;
    vec3 F = hlU[b + 2].xyz, Up = hlU[b + 3].xyz, m = (hlU[b].xyz + hlU[b + 1].xyz) * .5 - p, q = m + F * 8. - Up * .6; float r2 = dot(q, q);
    E += hlU[b + 5].rgb * (lm * (.3 + .7 * max(dot(N, q) * inversesqrt(r2), 0.)) / (3.1416 * (r2 + 30.)));
    q = m + hlU[b + 4].xyz - F * 1.2 - Up * .75; r2 = dot(q, q);
    E += HL_RED * (rear * .04 * (.1 + .9 * max(dot(N, q) * inversesqrt(r2), 0.)) / (r2 + 1.5));
  }
  #ifdef HL_INDOORS
  E *= 1. - .75 * HL_INDOORS;   // the cabin (1) gets what comes in through the windows (src/people/hands.js GLOW_GLSL defines it: cabin, wheel, gloves; the car's panes: carModel.js)
  #endif
  return E;
}
`;

// ---- the lights_fragment_begin patch ------------------------------------------------------------------------
function lightBlock(perSet) {
  return /* glsl */`
#if defined( RE_Direct ) && defined( HL_ON )
	{
	vec3 hlW = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );   // world position (the view matrix is rigid)
	#ifdef TL_LEAF
	tlSelf = tlBark > 0.5 ? 1.0 : 0.7;   // near and far crowns alike: a far one's own shadow (treelook.js) is the sun's or the moon's; from beside the eye a crown is lit all over, less what its leaves take from each other; bark takes the lamps whole
	#endif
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
${perSet === 1 ? `				// the pair as one line of light from lamp to lamp (its nearest point): from the midpoint alone every ridge along the
				// road was lit on its inner side only, and the red ended there in a straight line. + 0.8: the line's own width
				vec3 S = hlU[ b ].xyz - hlU[ b + 1 ].xyz; dr -= S * clamp( dot( dr, S ) / dot( S, S ), - 0.55, 0.55 );
				float d2 = dot( dr, dr ) + 0.8; if ( d2 > 900.0 ) continue;
` : `				float d2 = dot( dr, dr ); if ( d2 > 900.0 ) continue;
`}				Ld = - dr; col = HL_RED; I = hlRear( b, dr, zr ) / max( d2, 0.25 );
			}
			I *= ${perSet === 1 ? '2.0' : '1.0'};
			if ( I < 1e-9 ) continue;
			IncidentLight hlL; hlL.visible = true; hlL.color = col * I;
			hlL.direction = normalize( mat3( viewMatrix ) * Ld );
			hlE += hlL.color;
			#ifdef STANDARD
			float hlRo = material.roughness, hlS = smoothstep( 0.35, 0.8, hlRo ); material.roughness = max( hlRo, 0.16 );
			#else
			float hlS = 1.0;
			#endif
			#ifdef TL_LEAF
			hlS *= tlBark;   // a crown keeps its form: its sides turn away, and leaves take light a little past the edge
			#define HL_EDGE - 0.25
			#else
			#define HL_EDGE 0.0
			#endif
			vec3 hlN = normalize( mix( geometryNormal, nonPerturbedNormal, 0.5 * hlS ) + hlL.direction * ( 0.08 + 0.07 * dot( geometryViewDir, hlL.direction ) ) * hlS );   // rough ground: see above
			#ifdef HL_FILL
			hlN += hlL.direction * max( HL_FILL - dot( hlN, hlL.direction ), 0.0 );   // the far sides of stones: lit stones around them keep them off pure black, and the light ends in a slope, not a cut
			#endif
			if ( dot( hlN, hlL.direction ) > HL_EDGE ) RE_Direct( hlL, geometryPosition, hlN, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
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
  C.lights_pars_begin = `#define HL_ON\n#define HL_SETS ${LAMPS.sets}\nuniform vec4 hlU[ ${LAMPS.sets * V} ];\n${LAMP_GLSL}\n${BOUNCE_GLSL}\n` + C.lights_pars_begin;
  C.lights_fragment_begin = C.lights_fragment_begin.replace('IncidentLight directLight;', 'IncidentLight directLight;\nvec3 hlE = vec3( 0.0 );   // lamp light reaching this point (custom shaders: dust)')
    .replace(mark, lightBlock(LAMPS.perSet) + mark)
    .replace('getAmbientLightIrradiance( ambientLightColor );', 'getAmbientLightIrradiance( ambientLightColor ) + hlBounce( ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ), geometryNormal * mat3( viewMatrix ) );');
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
  LAMPS.lit = !!player?.head; LAMPS.high = LAMPS.lit && player.set[1].w > 0;
  sub.clear();
}
