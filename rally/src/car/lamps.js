// The car's lamps (docs/VISUALS.md "Headlamps"): what you see of them on the car, and what they send into the world.
//  - Lamp glass: the GLB has no lamp nodes; the headlamp reflectors and the red tail-lamp mouldings are regions of
//    one textured material (fabia: mat_7, measured from the GLB: front |x| 0.41-0.77, y 0.54-0.73, z > 1.6; rear
//    |x| 0.52-0.77, y 0.67-0.91, z < -1.5). They glow (emissive): the red plastic red by texel; in the headlamp the
//    burner is the hot core (~1e6 cd/m2) and the reflector round it shows it the way a real bowl does: each facet
//    lights up only where it mirrors the burner toward the eye, on a glow that falls off with the distance from the
//    burner, so by day the lamp keeps its form. Tail lamps ~1500 cd/m2, brake lamps ~30 000 cd/m2 (bright red by day).
//    rallycar: its own headlights / taillight / fog_lights materials (emissive maps) are scaled instead.
//  - Glare: one additive quad per lamp (one draw per car), the eye's veiling glare 0.003 E / theta^2 (Stiles-
//    Holladay; E: the lamp's illuminance at the eye from its beam pattern toward the camera, theta in radians),
//    sized each vertex to where it drops below what the exposure can show, so a lamp facing away costs nothing.
//    Depth-tested (trees, crests and the car's own body hide it), so it also shows in the mirrors.
//  - Lights upgrade (src/car/setup.js lightRange): 1.5 = LED bar on the roof (wide beam), 2 = four-lamp pod on the
//    bonnet nose (two pencil + two driving beams). Their beam is added to the high beam (wired to it, as on rally
//    cars), aux intensity = (range^2 - 1) x the high beam, so the reach (inverse square) grows by `range`.
//  - The beam in the air (PC, rain / fog / snow): a soft volume in front of the lamps, single scattering integrated
//    along each view ray in angle space around each lamp (8 samples), cut at the road plane.
//  - The world light itself: src/render/lamps.js (this car's set of uniforms, submitted every frame).
import * as THREE from 'three';
import { LUX, LAMPS, submitLamps, lampVisibility, LAMP_GLSL } from '../render/lamps.js';
import { LOOK } from '../render/look.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// candela per lamp (peak of each pattern), lens luminance (scene radiance units)
export const LAMP = { low: 25000, high: 150000, tail: 4, brake: 80, colour: [1.04, 0.99, 0.92], kick: 1,
  lens: { low: 40, high: 60, tail: 0.07, brake: 1.4, aux: 50 } };
// lamp centres, model frame (x left, y up, z forward; ground at y 0): the left lamp, mirrored for the right
const SPEC = {
  fabia: { head: [0.6, 0.635, 1.93], tail: [0.66, 0.8, -1.72], mat: 'mat_7' },
  saloon97: { head: [.6, .7, 2.3], tail: [.68, .79, -2.40], mats: { lamp_head: 'head', lamp_tail: 'tail' } },
  patrol04: { head: [.68, .68, 2.16], tail: [.6, .94, -2.36], mats: { lamp_head: 'head', lamp_tail: 'tail', lamp_tail0: 'tail', bar_red: 'red', bar_blue: 'blue' }, bar: true },
  rallycar: { head: [0.6, 0.6, 1.92], tail: [0.66, 0.74, -1.96], mats: { headlights: 'head', taillight: 'tail', fog_lights: 'head' } },
};
// the upgrade's lamps (model frame): light bar on the roof's front edge, pod on the bonnet nose
const KIT = {
  1: { lamps: [[0, 1.475, 0.42]], bar: [1.02, 0.075, 0.085] },
  2: { lamps: [[0.5, 0.81, 1.86], [0.17, 0.825, 1.88], [-0.17, 0.825, 1.88], [-0.5, 0.81, 1.86]], r: 0.088 },   // low on the nose: less of the view from the seat
};

// ---- what is behind the headlamp's cover: the GLB has a crumpled bowl and an orange ball. A projector as on the real
// car goes in front of it: a glass lens in a turned chrome ring on a dark cone, a second small reflector inboard, a row of
// daylight LEDs along the lower edge. Added to the lamp moulding's own mesh (no draw call); chrome and black are two
// texels of its texture. The indicator's bulb is folded into a point.
const LENS = [.585, .634, 1.782], CHROME = [.147, .09], BLACK = [.313, .502];
export function addProjectors(o) {
  o.updateWorldMatrix(true, false);
  const g = o.geometry, inv = o.matrixWorld.clone().invert(), parts = [], v = new THREE.Vector3(), n0 = g.attributes.position.count;
  const add = (q, uv) => { if (q.index) q = q.toNonIndexed(); q.userData.uv = uv; parts.push(q); };
  for (const s of [1, -1]) {
    const at = (q, x, y, z, uv) => add(q.translate(s * x, y, z), uv), [x, y, z] = LENS;
    at(new THREE.SphereGeometry(.052, 18, 5, 0, Math.PI * 2, 0, .72).rotateX(Math.PI / 2).translate(0, 0, -.034), x, y, z, BLACK);   // the lens's front
    at(new THREE.TorusGeometry(.0375, .0045, 6, 24), x, y, z + .002, CHROME);
    at(new THREE.CylinderGeometry(.041, .058, .034, 24, 1, true).rotateX(-Math.PI / 2).scale(-1, 1, 1), x, y, z - .012, BLACK);
    at(new THREE.SphereGeometry(.03, 14, 4, 0, Math.PI * 2, 0, 1.2).rotateX(-Math.PI / 2).scale(-1, 1, 1).translate(0, 0, .012), .497, .628, 1.864, CHROME);   // the small bowl, seen from inside
    at(new THREE.SphereGeometry(.007, 8, 4).translate(0, 0, .0), .497, .628, 1.852, CHROME);
    at(new THREE.TorusGeometry(.0305, .003, 5, 18), .497, .628, 1.875, BLACK);
    for (let i = 0; i < 9; i++) { const k = i / 8, lx = .455 + k * .245; at(new THREE.BoxGeometry(.017, .0075, .006), lx, .583 + .012 * k, 1.955 - .02 - .10 * k - .10 * k * k, CHROME); }   // follows the cover's curve
  }
  const extra = parts.reduce((a, q) => a + q.attributes.position.count, 0), N = n0 + extra, P = new Float32Array(N * 3), M = new Float32Array(N * 3), U = new Float32Array(N * 2);
  const nm = new THREE.Matrix3().getNormalMatrix(inv), a = g.attributes; let bulb = null;
  for (let i = 0; i < n0; i++) {
    v.fromBufferAttribute(a.position, i).applyMatrix4(o.matrixWorld);
    if (Math.abs(Math.abs(v.x) - .4665) < .0185 && Math.abs(v.y - .6265) < .0185 && v.z > 1.807 && v.z < 1.857) { bulb ??= [a.position.getX(i), a.position.getY(i), a.position.getZ(i)]; P.set(bulb, i * 3); } else P.set([a.position.getX(i), a.position.getY(i), a.position.getZ(i)], i * 3);
    M.set([a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)], i * 3); U.set([a.uv.getX(i), a.uv.getY(i)], i * 2);
  }
  let i = n0; for (const q of parts) for (let k = 0; k < q.attributes.position.count; k++, i++) { v.fromBufferAttribute(q.attributes.position, k).applyMatrix4(inv).toArray(P, i * 3); v.fromBufferAttribute(q.attributes.normal, k).applyMatrix3(nm).normalize().toArray(M, i * 3); U.set(q.userData.uv, i * 2); }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(M, 3)); r.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  r.userData.added = extra / 3; r.computeBoundingSphere(); r.computeBoundingBox(); o.geometry = r;   // added: triangles after the GLB's own (carModel.js cockpit masks count those only)
}

// ---- lamp glass: emission by region and texel (fabia) or the GLB's lamp materials (rallycar) ------------------
function lampGlass(mat, uK) {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r); sh.uniforms.uLampK = uK;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uLampK;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_MAP
        { vec3 p = vDirtP; float hx = abs(p.x);
          vec3 tc = texture2D(map, vMapUv).rgb;
          float head = step(1.55, p.z) * step(.38, hx) * step(hx, .8) * step(.5, p.y) * step(p.y, .76);
          float tail = step(p.z, -1.45) * step(.5, hx) * step(hx, .8) * step(.64, p.y) * step(p.y, .93);
          float red = clamp((tc.r - max(tc.g, tc.b)) * 3., 0., 1.);
          totalEmissiveRadiance += tail * red * uLampK.y * vec3(1., .05, .02) * (1. - dirtM * .6);
          if (head * uLampK.x > 0.) {
            vec3 b = vec3(sign(p.x) * .585, .634, 1.775), q = p - b;   // the light source: the projector (addProjectors)
            vec3 V = normalize((uCarInv * vec4(cameraPosition, 1.)).xyz - p), N = normalize((uCarInv * vec4(inverseTransformDirection(normal, viewMatrix), 0.)).xyz);
            float r2 = dot(q, q), chrome = smoothstep(.35, .75, dot(tc, vec3(.3, .59, .11)));
            float facet = pow(max(dot(reflect(normalize(q), N), V), 0.), 12.);
            float on = 1.5 * exp(-r2 / 3.5e-4) + chrome * ((.03 + .9 * facet) / (1. + r2 / 1.6e-3) + .003);
            totalEmissiveRadiance += on * uLampK.x * vec3(1., .96, .9) * (1. - dirtM * .6);
          }
        }
        #endif`)
      // inside the lamp: polished chrome, and the projector's glass lens (black with a sharp highlight)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef USE_MAP
        float inLamp = step(1.55, vDirtP.z) * step(.38, abs(vDirtP.x)) * step(abs(vDirtP.x), .8) * step(.5, vDirtP.y) * step(vDirtP.y, .76), glassy = inLamp * (1. - smoothstep(.036, .038, length(vec3(abs(vDirtP.x) - .585, vDirtP.y - .634, (vDirtP.z - 1.782) * .5))));
        roughnessFactor = mix(roughnessFactor, mix(.14, .04, glassy), inLamp * (1. - dirtM));
        #endif`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        #ifdef USE_MAP
        metalnessFactor = mix(metalnessFactor, .95 * (1. - glassy), inLamp); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), glassy);
        #endif`);
  };
  mat.customProgramCacheKey = () => (key ? key() : '') + 'lampglass3';
}
// The number plate's two small lamps, on with the head lamps: white light from its top edge, ~2 cd/m2 on the plate (ECE R4:
// at least 2.5 there); so the decal sheet's plate (src/car/decals.js, px 644-1024 x 0-80 of 1024 x 512) reads at night.
export function plateLamp(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); s.uniforms.uPlate = PLATE;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPlate;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (uPlate > 0. && vMapUv.x > .629 && vMapUv.y > .9) totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .95, .86) * uPlate * (.35 + .65 * smoothstep(.9, 1., vMapUv.y));');
  };
  m.customProgramCacheKey = () => (key ? key() : '') + 'plate1';
}
const PLATE = { value: 0 };
function lampMaterial(mat, uK, kind, uBar) {   // rallycar: the GLB's own lamp material, its emissive map scaled
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey?.bind(mat);
  if (mat.emissiveMap) mat.emissive.setRGB(1, 1, 1);   // (without a map: the lens's own colour)
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r); sh.uniforms.uLampK = uK; sh.uniforms.uBar = uBar;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uLampK; uniform vec2 uBar;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance *= ${{ tail: 'uLampK.y', head: 'uLampK.x', red: 'uBar.x', blue: 'uBar.y' }[kind]};`);
  };
  mat.customProgramCacheKey = () => (key ? key() : '') + 'lampmat' + kind;
}

// ---- glare quads -------------------------------------------------------------------------------------------
const GLARE_VS = /* glsl */`
${LAMP_GLSL.replace(/float hlFront[\s\S]*#endif/, '#endif')}
attribute vec3 aP; attribute vec2 aC; attribute float aK;
uniform vec4 uLvl; uniform vec2 uAux; uniform float uExp, uFog, uKick;
varying vec2 vC; varying float vE, vTh; varying vec3 vCol;
void main() {
  vec3 camM = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz, d = camM - aP;   // eye in the model frame
  float dist = length(d), I = 0.;
  if (aK < .5) { if (d.z > .05) { float tx = -d.x / d.z, ty = d.y / d.z; I = uLvl.x * hlLow(tx, ty, uKick) + uLvl.y * hlHigh(tx, ty); } }
  else if (aK < 1.5) { if (d.z < -.05) { I = uLvl.w * hlRearLobe(-d.z / dist); } }
  else if (d.z > .05) { float tx = -d.x / d.z, ty = d.y / d.z; I = uLvl.z * hlAux(tx, ty, uAux.x); }
  float E = I * ${LUX.toExponential(6)} / max(dist * dist, .04) * exp(-uFog * dist);
  float th = sqrt(.003 * E * uExp / .002);   // radius (rad) where the veil drops under what the exposure shows
  vE = E; vTh = th; vC = aC * th; vCol = aK > .5 && aK < 1.5 ? vec3(1., .05, .02) : vec3(1., .96, .9);
  if (th < 4e-4) { gl_Position = vec4(2., 2., 2., 1.); return; }   // dark: off screen, no fill
  th = min(th, .5); vTh = th; vC = aC * th;   // <= ~29 deg: bounded fill (only a lamp aimed at the eye gets this big)
  vec4 c = modelViewMatrix * vec4(aP, 1.);
  c.xyz += normalize(-c.xyz) * min(.3, length(c.xyz) * .5);   // in front of the lens and the body round it
  c.xy += aC * tan(th) * length(c.xyz);
  gl_Position = projectionMatrix * c;
  // its lower edge counts as nearer (on the same view ray): the road in front of the lamp would cut the veil off
  vec4 n = projectionMatrix * vec4(c.xyz * (aC.y < 0. ? max(1. - 2. * tan(th), .3) : 1.), 1.); gl_Position.z = n.z / n.w * gl_Position.w;
}`;
const GLARE_FS = /* glsl */`
varying vec2 vC; varying float vE, vTh; varying vec3 vCol;
void main() {
  float t2 = dot(vC, vC), e = 1. - t2 / (vTh * vTh); if (e <= 0.) discard;
  // the veil 0.003 E / theta^2 (core: the lens's own ~0.25 deg), faded to 0 at the quad's edge without a visible rim
  gl_FragColor = vec4(vCol * (.003 * vE / (t2 + 2e-5)) * e * e * e, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function glareMesh(points) {   // points: [[x, y, z, kind]]
  const n = points.length, P = new Float32Array(n * 12), C = new Float32Array(n * 8), K = new Float32Array(n * 4), I = [];
  points.forEach(([x, y, z, k], i) => { for (let j = 0; j < 4; j++) { P.set([x, y, z], (i * 4 + j) * 3); C.set([j & 1 ? 1 : -1, j & 2 ? 1 : -1], (i * 4 + j) * 2); K[i * 4 + j] = k; } I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aP', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aC', new THREE.BufferAttribute(C, 2)); g.setAttribute('aK', new THREE.BufferAttribute(K, 1)); g.setIndex(I);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 3);
  const m = new THREE.ShaderMaterial({ vertexShader: GLARE_VS, fragmentShader: GLARE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uLvl: { value: new THREE.Vector4() }, uAux: { value: new THREE.Vector2() }, uExp: { value: 1 }, uFog: { value: 0 }, uKick: { value: LAMP.kick } } });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.frustumCulled = true; mesh.castShadow = mesh.receiveShadow = false; mesh.name = 'lamp-glare';
  return mesh;
}

// ---- the upgrade's lamps: one draw (housing + lenses, vertex colour; the lenses glow with the high beam) -------
function kitMesh(kit, uK) {
  const K = KIT[kit]; if (!K) return null;
  const parts = [], lens = [];
  const add = (g, isLens) => { g = g.toNonIndexed(); const n = g.attributes.position.count; g.setAttribute('aLens', new THREE.BufferAttribute(new Float32Array(n).fill(isLens ? 1 : 0), 1)); g.deleteAttribute('uv'); parts.push(g); if (isLens) lens.push(g); };
  if (K.bar) {
    const [w, h, dpt] = K.bar, [x, y, z] = K.lamps[0];
    add(new THREE.BoxGeometry(w, h, dpt).translate(x, y, z), false);
    add(new THREE.PlaneGeometry(w * 0.94, h * 0.62).translate(x, y, z + dpt / 2 + 0.002), true);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.06, 0.03).translate(x + s * w * 0.4, y - 0.06, z), false);   // feet on the roof
  } else {
    const r = K.r, xs = K.lamps.map(p => p[0]), y0 = Math.min(...K.lamps.map(p => p[1])) - r * 1.05, y1 = Math.max(...K.lamps.map(p => p[1])) + r * 1.05;
    add(new THREE.BoxGeometry(Math.max(...xs) - Math.min(...xs) + r * 2.5, y1 - y0, 0.07).translate(0, (y0 + y1) / 2, 1.83), false);   // the pod's back plate
    for (const [x, y, z] of K.lamps) {
      add(new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.1, 20, 1, true).rotateX(Math.PI / 2).translate(x, y, z - 0.03), false);   // lamp bowl
      add(new THREE.CircleGeometry(r, 20).translate(x, y, z + 0.021), true);
    }
  }
  const g = mergeGeometries(parts);
  const col = new Float32Array(g.attributes.position.count * 3), lf = g.attributes.aLens.array;
  for (let i = 0; i < lf.length; i++) { const c = lf[i] ? [0.75, 0.76, 0.78] : [0.025, 0.026, 0.028]; col.set(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uLampK = uK;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLens; varying float vLens;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLens = aLens;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uLampK; varying float vLens;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1., .97, .93) * uLampK.w * vLens;');
  };
  m.customProgramCacheKey = () => 'lampkit1';
  const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'lamp-kit';
  return mesh;
}

// ---- the beam in the air (PC; rain / fog / snow) ------------------------------------------------------------
const BEAM_Z = 75, BEAM_TX = 1.0, BEAM_TY = [-0.45, 0.12];
function beamMesh(set) {
  // a truncated pyramid in the lamp frame (model: x left), from 0.3 m to BEAM_Z ahead of the lamps' midpoint
  const z0 = 0.3, z1 = BEAM_Z, c = [];
  for (const z of [z0, z1]) for (const [sx, ty] of [[-1, BEAM_TY[0]], [1, BEAM_TY[0]], [1, BEAM_TY[1]], [-1, BEAM_TY[1]]]) c.push([sx * BEAM_TX * z + sx * 0.9, ty * z, z]);
  const pos = new Float32Array(c.flat()), idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.FrontSide,
    uniforms: { hlU: { value: set }, uSig: { value: 0 }, uInside: { value: 0 }, uGround: { value: new THREE.Vector4(0, 1, 0, 0) } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`#define HL_SETS 1
      uniform vec4 hlU[6]; uniform float uSig, uInside; uniform vec4 uGround; varying vec3 vW;
      ${LAMP_GLSL}
      void main() {
        vec3 C = cameraPosition, rd = vW - C; float sE = length(rd); rd /= sE;
        float s0 = uInside > .5 ? 0. : sE, dn = dot(rd, uGround.xyz);
        float s1 = min(dn < -1e-4 ? (uGround.w - dot(C, uGround.xyz)) / dn : 1e9, s0 + ${BEAM_Z.toFixed(1)});
        if (s1 <= s0) discard;
        vec3 F = hlU[2].xyz, acc = vec3(0.);
        for (int i = 0; i < 2; i++) {
          vec3 P = hlU[i].xyz; float sc = dot(P - C, rd), h = max(length(C + rd * sc - P), .3);   // .3: the lamp is a ~20 cm source, not a point
          float a0 = atan((s0 - sc) / h), a1 = atan((s1 - sc) / h), da = (a1 - a0) / 8., I = 0.;
          for (int k = 0; k < 8; k++) {
            float a = a0 + da * (float(k) + .5); vec3 d = C + rd * (sc + h * tan(a)) - P; float z = dot(d, F);
            if (z <= .3) continue;
            float c = dot(normalize(d), -rd), g = .5;   // scattering angle toward the eye; Henyey-Greenstein, mostly forward
            I += hlFront(0, d, z) * (1. - g * g) / (12.566 * pow(1. + g * g - 2. * g * c, 1.5));
          }
          acc += hlU[5].rgb * I * abs(da) / h;
        }
        gl_FragColor = vec4(acc * uSig, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.name = 'lamp-beam';
  return mesh;
}

// ---- per car ------------------------------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
// ctx: { id, model (the car's model group: model frame), root, groups (body parts to search for lamp materials) }
export function carLamps({ id, model, groups }) {
  const S = SPEC[id] || SPEC.fabia;
  const uK = { value: new THREE.Vector4() };   // lens emission: head, tail (+ brake), -, aux
  const uBar = { value: new THREE.Vector2() };   // the light bar: its red and its blue half
  const seen = new Set();
  for (const g of groups) g?.traverse(o => {
    if (!o.isMesh || seen.has(o.material)) return; const m = o.material; seen.add(m);
    if (S.mat && m.name === S.mat) lampGlass(m, uK);
    else if (S.mats?.[m.name]) lampMaterial(m, uK, S.mats[m.name], uBar);
  });
  const hl = S.head, tl = S.tail;
  const glare = glareMesh([[hl[0], hl[1], hl[2], 0], [-hl[0], hl[1], hl[2], 0], [tl[0], tl[1], tl[2], 1], [-tl[0], tl[1], tl[2], 1]]);
  model.add(glare);
  const set = Array.from({ length: 6 }, () => new THREE.Vector4());
  const entry = { player: false, lit: false, head: false, p: [new THREE.Vector3(), new THREE.Vector3()], set };
  const st = { on: false, high: false, brake: 0, kit: 0, beam: false, beamK: 1 };
  let kitObj = null, kitGlare = null, beam = null, lastT = 0;
  const api = {
    state: st, glare, set, bar: !!S.bar,
    // the lights upgrade: 0 none, 1 bar, 2 pod (from veh.lightRange: the garage can fit one before the start)
    setKit(k) {
      if (k === st.kit) return; st.kit = k;
      for (const o of [kitObj, kitGlare]) if (o) { o.parent?.remove(o); o.geometry.dispose(); o.material.dispose(); }
      kitObj = kitMesh(k, uK); kitGlare = null;
      if (kitObj) { model.add(kitObj); kitGlare = glareMesh(KIT[k].lamps.map(p => [p[0], p[1], p[2] + (KIT[k].bar ? 0.05 : 0.03), 2])); kitGlare.material.uniforms.uAux.value.set(KIT[k].bar ? 1 : 2, 0); model.add(kitGlare); }
    },
    // the beam in the air: on with the lamps in rain / fog / snow (PC)
    setBeam(on, k = 1) { st.beam = on; st.beamK = k; if (on && !beam) { beam = beamMesh(set); model.add(beam); } if (beam) beam.visible = false; },
    // per frame (car.sync): levels from the state, world positions, uniforms; player: this car lights the world first
    update(veh, player) {
      const now = performance.now(), dt = Math.min(0.1, (now - (lastT || now)) / 1000); lastT = now;
      const range = veh.lightRange || 1; this.setKit(range >= 1.9 ? 2 : range > 1.2 ? 1 : 0);
      // brake lamps: on with the pedal (a switch, not proportional), ~60 ms rise / fall (LED behind a diffuser)
      st.brake += ((veh.in?.brake > 0.04 ? 1 : 0) - st.brake) * Math.min(1, dt * 16);
      const on = st.on, hi = on && st.high, br = st.brake > 0.01 ? st.brake : 0;
      const aux = hi && st.kit ? (range * range - 1) * LAMP.high : 0;
      // a lens far past display white only feeds the bloom, which at night's exposure turned it into a box of light half
      // the screen wide: held at 60 x white (red 25 x); the veil round a lamp is the glare quad's
      const exp = LOOK.exposure || 1, white = 60 / exp;
      uK.value.set(on ? Math.min(hi ? LAMP.lens.high : LAMP.lens.low, white) : 0, Math.min((on ? LAMP.lens.tail : 0) + br * LAMP.lens.brake, 25 / exp), 0, aux > 0 ? Math.min(LAMP.lens.aux, white) : 0);
      if (player) PLATE.value = on ? 2.5 * LUX * lampVisibility() : 0;
      // the bar: three quick flashes red, three blue, ~1.4 rounds a second
      if (S.bar) { const p = (now / 700) % 1, f = p * 2 % 1, lit = st.bar && f < .72 && f * 25 % 6 < 3.4 ? white * .13 : 0; uBar.value.set(p < .5 ? lit : 0, p < .5 ? 0 : lit); }
      const tail = (on ? LAMP.tail : 0) + br * LAMP.brake, fog = (model.parent?.parent?.fog?.density ?? 0);
      for (const gm of [glare, kitGlare]) if (gm) { const u = gm.material.uniforms; u.uLvl.value.set(on ? LAMP.low : 0, hi ? LAMP.high : 0, aux * (KIT[st.kit]?.bar ? 2 : 0.5), tail); u.uExp.value = exp; u.uFog.value = fog; gm.visible = on || br > 0; }
      // world set: lamp centres, axes, levels (cd x LUX is applied in src/render/lamps.js)
      model.updateWorldMatrix(true, false); const M = model.matrixWorld;
      entry.p[0].set(hl[0], hl[1], hl[2]).applyMatrix4(M); entry.p[1].set(-hl[0], hl[1], hl[2]).applyMatrix4(M);
      M.decompose(_v, _q, _c);
      const F = _v.set(0, 0, 1).applyQuaternion(_q), Up = _c.set(0, 1, 0).applyQuaternion(_q);
      const vis = lampVisibility(), k = LUX * vis;
      set[0].set(entry.p[0].x, entry.p[0].y, entry.p[0].z, on ? LAMP.low * k : 0);
      set[1].set(entry.p[1].x, entry.p[1].y, entry.p[1].z, hi ? LAMP.high * k : 0);
      set[2].set(F.x, F.y, F.z, aux * k); set[3].set(Up.x, Up.y, Up.z, st.kit === 1 ? 1 : 2);
      const rz = tl[2] - hl[2], ry = tl[1] - hl[1];
      set[4].set(F.x * rz + Up.x * ry, F.y * rz + Up.y * ry, F.z * rz + Up.z * ry, tail * k);
      set[5].set(LAMP.colour[0], LAMP.colour[1], LAMP.colour[2], LAMP.kick);
      entry.player = !!player; entry.lit = vis > 0 && (on || br > 0); entry.head = vis > 0 && on;
      submitLamps(entry);
      if (beam) {
        beam.visible = st.beam && on && vis > 0;
        if (beam.visible) {
          const u = beam.material.uniforms, sc = model.parent?.parent;   // the scene (model > root > scene)
          beam.position.set(0, hl[1], hl[2]);
          u.uSig.value = (sc?.fog?.density ?? 0.002) * st.beamK;
          // the road plane under the car: through the wheels' ground (model y = 0), the car's up
          _v.set(0, 0, 0).applyMatrix4(M); u.uGround.value.set(Up.x, Up.y, Up.z, Up.dot(_v) + 0.02);
          // camera inside the pyramid: back faces, integrate from the eye
          const cam = LAMPS.eye; { _m.copy(M).invert(); _v.copy(cam).applyMatrix4(_m); const z = _v.z - hl[2], ty = (_v.y - hl[1]) / Math.max(z, 1e-3);
            const inside = z > 0.3 && z < BEAM_Z && Math.abs(_v.x) < BEAM_TX * z + 0.9 && ty > BEAM_TY[0] && ty < BEAM_TY[1];
            u.uInside.value = inside ? 1 : 0; const side = inside ? THREE.BackSide : THREE.FrontSide; if (beam.material.side !== side) { beam.material.side = side; beam.material.needsUpdate = true; } }
        }
      }
    },
  };
  return api;
}
