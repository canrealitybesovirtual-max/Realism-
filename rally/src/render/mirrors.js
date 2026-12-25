// Working mirrors: the rear-view mirror and both door mirrors, as real mirrors do it: every pixel of a glass follows the
// ray from the eye that sees it (each eye of the headset its own) through the glass and looks up what that ray meets.
//   The glass. Its outline lies in the housing's opening (src/car/mirrorbody.js), its optical plane is what the driver
// set: turned so that from the seat its middle shows the direction `aim` (CARS[id].mirrors in src/car/carModel.js), and
// bent when it is convex (curvature 1/m: the normal leans by curvature x the distance from the middle).
//   Two pictures are looked up along the reflected ray:
//   World: one rear camera between the glasses, one pass for all three (every 3rd frame on Quest), with its depth (one more
// triangle makes it ready for the search: NEARER). The ray is followed through that depth to the first thing it meets,
// which goes through the matrix its picture was taken with. So a picture two frames old still has road and trees where they
// are now, at the full frame rate, and the posts beside the road stand upright and in their places in every glass although
// the camera stands in the middle. The camera's frustum is fitted before each pass to what the glasses show from where the
// eyes are: ~45 x 12 degrees from the seat, so all of its pixels land in the glasses.
//   Car: what the glass sees of the car itself (roof lining, cage, seats, frame and tint of the tail window; the flank in
// the door mirrors), one small picture per mirror with alpha, taken from the eye mirrored at the optical plane. The ray
// is followed to the inside of a box (the cabin; the flank), which puts it at the right depth for both eyes and keeps it
// there while the head moves, so it is drawn again only when the eye has moved by a centimetre or two, when the light on
// the car has changed (it turns, drives on through shadows), or once a second: one mirror at a time and, on Quest, never
// in the frame of the world pass.
//   Rays that pass the picture's edge see the edge go on; far past it (a glass seen from outside at odd angles) they end in
// the environment map: sky, trees, ground.
//   Both are drawn in the shade of a shadow map of their own round and behind the car (look.js placeRear), and the world
// with a verge of its own (vegpool.js rear): the main view's maps and plants follow the driver's head. Both are sorted
// and drawn again every few metres, in the frames that have no other mirror picture.
// Cost control of the world pass: trees from the far impostor tier only, all else that grows or lies there in its plainest
// shape and for a few dozen metres, no rain or snow in the air, no post-processing, the main pass's shader variants (see
// target()), nothing at all while no glass is in view.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mirrorParts, mirrorBody } from '../car/mirrorbody.js';
import { RUNS } from '../car/carModel.js';
import { GRIME_GLSL } from '../car/grime.js';
import { LOOK, NO_AO, shadeBehind } from './look.js';
import { U } from './materials.js';
import { LAMPS } from './lamps.js';
import { IMPREF } from './veg.js';
import { VIEWU } from '../world/viewcone.js';

const RAD = Math.PI / 180, LAYER = 5;             // the car's parts for mirror i are drawn on layer LAYER + i only
const NEAR = 7, FAR = 200;                        // m: where the search along a ray starts and ends
const GRAZE = 0.12;                               // the least cosine to the optical normal the shader works with
const TAN = [1.3, 0.7];                           // the widest world picture (tangents): eyes far off the seat
const TILE = 2300;                                // px per metre of glass: the headset's 25 px per degree at 0.65 m
// The box whose inside the car's picture lies on, model frame: the cabin; for a door mirror the flank (x), the rear
// arch and tail (z)
const CABIN = [new THREE.Vector3(-0.6, 0.6, -1), new THREE.Vector3(0.6, 1.3, 3)];
const FLANK = { x: 0.74, z: -1.35 };   // (x: inside the glass's inner edge)

const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3(), _e = new THREE.Vector3();
const _m = new THREE.Matrix4(), _ref = new THREE.Vector3(), _hand = new THREE.Vector4(), _clear = new THREE.Color();

// ---- the ray (the shader's reflectRay, for fitting the cameras): from the eye e (model frame) through the point (a, b)
// of the opening of mirror m onto the optical plane (_p) and off it (_r)
function reflectRay(m, e, a, b) {
  _d.copy(m.c).addScaledVector(m.u, a).addScaledVector(m.v, b).sub(e).normalize();
  const t = (m.N.dot(m.c) - m.N.dot(e)) / Math.min(m.N.dot(_d), -GRAZE);
  _p.copy(e).addScaledVector(_d, t); _q.copy(_p).sub(m.c);
  _n.copy(m.N).addScaledVector(m.u, _q.dot(m.u) * m.k).addScaledVector(m.v, _q.dot(m.v) * m.k).normalize();
  _r.copy(_d).addScaledVector(_n, -2 * Math.min(_d.dot(_n), 0));
}
const axisT = (lo, hi, p, r) => { const t = ((r > 0 ? hi : lo) - p) / (Math.abs(r) < 1e-5 ? (r > 0 ? 1e-5 : -1e-5) : r); return t > 0 ? t : 1e9; };
const boxT = (m, p, r) => Math.min(axisT(m.lo.x, m.hi.x, p.x, r.x), axisT(m.lo.y, m.hi.y, p.y, r.y), axisT(m.lo.z, m.hi.z, p.z, r.z));

const VERT = /* glsl */`
attribute float aM; attribute vec3 aO; flat varying int vM; varying vec3 vO, vV; flat varying vec3 vE;
void main() {
  vM = int(aM + .5); vO = aO;
  vE = -(transpose(mat3(modelViewMatrix)) * modelViewMatrix[3].xyz);   // this eye in the car's frame, from the matrix three works out in double precision: cameraPosition is good to half a millimetre a few km from the origin, and the picture shook
  vV = position - vE;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;
const FRAG = /* glsl */`
#include <common>
#include <cube_uv_reflection_fragment>
flat varying int vM; varying vec3 vO, vV; flat varying vec3 vE;
uniform vec3 uC[MIRRORS], uN[MIRRORS], uU[MIRRORS], uW[MIRRORS], uLo[MIRRORS], uHi[MIRRORS]; uniform vec2 uK[MIRRORS];   // middle, optical normal, axes, box; curvature, door mirror
uniform mat4 uTile[MIRRORS], uWorld; uniform sampler2D tWorld, tNear, tCar0, tCar1, tCar2, tEnv;
uniform mat4 modelMatrix; uniform vec3 uDirtCol, uRoadA; uniform float uDirt, uRainC, uTimeC, uGroundE;
float dHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
${GRIME_GLSL}
${RUNS}
// scene light -> what this target holds (screen and headset: tone-mapped and encoded; the post chain's: linear)
vec3 shown(vec3 L) {
  #ifdef TONE_MAPPING
  L = toneMapping(L);
  #endif
  return linearToOutputTexel(vec4(L, 1.)).rgb;
}
// the shared pictures are tone-mapped and encoded already: what is added to them goes the same way first
// (MARK: the alpha by which the ambient occlusion of the post chain knows a glass, look.js)
#ifdef SHARED
#define ADDED(L) shown(L)
#define DONE(L) (L)
#define MARK 1.
#else
#define ADDED(L) (L)
#define DONE(L) shown(L)
#define MARK ${NO_AO.toFixed(1)}
#endif
vec4 carPic(int i, vec2 s) { return i == 0 ? texture2D(tCar0, s) : i == 1 ? texture2D(tCar1, s) : texture2D(tCar2, s); }
void main() {
  int i = vM; vec3 N = uN[i], V = normalize(vV), C = uC[i];
  // the point of the glass this pixel sees, and the ray off it
  vec3 P = vE + V * (dot(C - vE, N) / min(dot(V, N), -${GRAZE}));
  vec2 o = vec2(dot(P - C, uU[i]), dot(P - C, uW[i]));
  vec3 n = normalize(N + (uU[i] * o.x + uW[i] * o.y) * uK[i].x), R = V - 2. * min(dot(V, n), 0.) * n;
  float plain = 1., rim = 0., door = uK[i].y;
  if (uRainC > .01) {   // rain on the door mirrors: a drop is a lens with the whole surroundings in it, upside down, more and more bent toward its dark edge. (Half as big as on the car's panes: seen from close by)
    vec4 q = dropsAt(vO.xy * 2., uRainC * .7, 1.) * door; float b = dot(q.xy, q.xy); R = normalize(R - (uU[i] * q.x + uW[i] * q.y) * q.w * (.6 + .9 * b)); rim = b * b * q.w; plain = 1. - smoothstep(.1, .5, q.w); }
  R += (1. - step(1e-5, abs(R))) * 1e-5;
  // the car: where the ray meets the inside of its box
  vec3 t = (mix(uLo[i], uHi[i], step(0., R)) - P) / R; t += step(t, vec3(0.)) * 1e3;   // (behind: never)
  vec4 c = uTile[i] * vec4(P + R * min(t.x, min(t.y, t.z)), 1.);
  vec4 car = carPic(i, clamp(c.xy / c.w, 0., 1.)) * step(0., c.w) * plain;
  // the world: along the ray, in steps of 1 / distance (q), until it is behind something in the picture's depth.
  // What stands there is met if the ray at its distance finds it again (a post, a slope close by), or if the ray, halving
  // the last step, comes up to it. Otherwise it only passes behind it, and what it meets there the camera could not see:
  // the picture just before the thing's edge fills it. The search starts where the nearest post can stand, or a
  // little above the ground. Steps of 3 pixels of the Quest's picture, the least width of anything in tNear: a few in the
  // rear-view mirror, whose eye is close to the camera, ~45 in the door mirrors, ~15 on the road close by
  float q1 = 1. / ${FAR.toFixed(1)}, q = max(1. / ${NEAR.toFixed(1)}, -1.4 * R.y / max(P.y, .1));
  vec4 A = uWorld * vec4(P, 1.), D = uWorld * vec4(R, 0.); vec4 c0 = D + A * q, c1 = D + A * q1;
  float steps = clamp(ceil(length((c0.xy / c0.w - c1.xy / c1.w) * vec2(512., 128.)) / 3.), 2., 64.), dq = (q - q1) / steps;
  #define SEEN texture2D(tNear, c.xy / c.w * .5 + .5).r * c.w   /* q of what the picture shows there */
  float edge = -1.; bool behind = false;
  for (float k = 0.; k <= steps; k++) {
    c = D + A * q; float hit = SEEN;
    if (q > hit) {
      behind = false;
      if (q - hit < dq) { c = D + A * hit; if (abs(SEEN - hit) < .0006 + .02 * hit) { q = hit; break; } }
    } else if (k == 0.) { c = D + A * hit; q = SEEN; break;
    } else if (!behind) {
      float a = q + dq, b = q;
      for (int j = 0; j < 4; j++) { float m = .5 * (a + b); c = D + A * m; if (m > SEEN) a = m; else b = m; }
      c = D + A * b; if (SEEN - b < .0012 + .04 * b) { q = b; break; }
      behind = true; edge = a;
    }
    q -= dq;
  }
  q = max(behind ? edge : q, q1);
  // past the picture's edge (the car has turned or driven on since) the edge goes on: the road just behind is still road,
  // the sky's tone there flashed as a pale strip along the bottom of the glass
  c = D + A * q; vec2 s = c.xy / c.w; vec2 e = abs(s); float in_ = c.w > 0. ? smoothstep(4., 2., max(e.x, e.y)) * plain : 0.; s = clamp(s, -.99, .99);
  vec3 L = in_ > 0. ? texture2D(tWorld, s * .5 + .5).rgb : vec3(0.);
  if (in_ < 1.) { vec3 W = mat3(modelMatrix) * R;   // (in a drop the ground is the road the car stands on)
    L = mix(ADDED(mix(uRoadA * uGroundE, textureCubeUV(tEnv, W, mix(.4, .15, plain)).rgb, max(plain, smoothstep(-.35, .15, W.y)))), L, in_); }
  L = (car.rgb + L * (1. - car.a)) * REFLECT * (1. - .6 * rim);
  // the road's dust on the door mirrors, washed off by the rain
  if (door * uDirt > .01) { vec4 g = grimeAt(vec3(vO.xy, 0.), vec3(0., 0., 1.)); float a = min(uDirt, .4) * (1. - .85 * uRainC) * door;   // .4: wiped before the start, still usable at the end of a long stage
    float dust = clamp(.45 * a * (.35 + .9 * g.b) + .5 * cover(g.r, a * .16, .12), 0., .6); L = mix(L, ADDED(uDirtCol * uGroundE * .55), dust); }
  L *= mix(.45, 1., smoothstep(.0, 1., vO.z));   // the ground edge
  gl_FragColor = vec4(DONE(L), MARK);
}`;

// The world picture's depth as 1 / distance, with everything that stands before something else a pixel wider: the pixel on
// an edge shows both but has the depth of one, and left where the farther one is, a post had a dotted ghost of itself
// beside it. At 3 pixels or more the search's steps cannot miss it either (thin trunks were dashed). Where the depth jumps
// only: a slope (the road) keeps its own
const NEARER = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uZ;   // 1 / distance = x - y * depth
float at(int x, int y) { return uZ.x - uZ.y * texelFetch(tDepth, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), textureSize(tDepth, 0) - 1), 0).r; }
void main() {
  float q = at(0, 0); vec2 a = vec2(at(-1, 0), at(0, -1)), b = vec2(at(1, 0), at(0, 1)), hi = max(a, b), lo = min(a, b);
  hi = mix(vec2(q), hi, step(2. * max(q - lo, 0.) + 2e-4, hi - q));
  gl_FragColor = vec4(max(q, max(hi.x, hi.y)));
}`;

export class Mirrors {
  // camera: the main camera (its rig is where the headset's eyes hang)
  constructor(renderer, scene, car, q, veg, camera) {
    Object.assign(this, { renderer, scene, car, veg, camera, frame: 0, glass: [], list: [], eye: [new THREE.Vector3(), new THREE.Vector3()], eyes: 0, mid: new THREE.Vector3(), look: new THREE.Vector3(), post: !!q.post });
    const spec = car.mirrors; if (!spec?.length) return;
    const quest = /quest/i.test(q.name || '');
    this.every = quest ? 3 : 1; this.size = quest ? [1024, 256] : [1536, 384];
    const parts = mirrorParts(car.model, spec), side = m => Math.sign(m.c.x) * (Math.abs(m.c.x) > 0.4);
    for (const [i, p] of parts.entries()) {
      const s = spec.find(x => x.name === p.name), door = side(p), w = Math.ceil(p.w * TILE / 8) * 8, h = Math.ceil(p.h * TILE / 8) * 8;
      const lo = door ? new THREE.Vector3(door > 0 ? FLANK.x : -9, 0, FLANK.z) : CABIN[0], hi = door ? new THREE.Vector3(door > 0 ? 9 : -FLANK.x, 9, 9) : CABIN[1];
      this.list.push({ ...p, door, k: +s.convex || 0, aim: s.aim || [0, 0], lo, hi, N: new THREE.Vector3(), size: [w, h], tile: new THREE.Matrix4(),
        seen: false, fresh: false, ref: new THREE.Vector3(), fwd: new THREE.Vector3(), where: new THREE.Vector3(), exp: 0, lamps: false, at: 0 });
    }
    this.cam = new THREE.PerspectiveCamera(45, 4, 0.3, camera.far);   // as far as the horizon mesh: without it the road's gap in the trees showed the bare sky down to the ground
    this.reach = quest ? 260 : 600;   // m: the start's gantry and clock (12 draws) are left out past it; all else but the horizon is streamed to 200-300 m behind the car
    this.nearer = new THREE.WebGLRenderTarget(...this.size, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.sheet = new THREE.Scene(); this.sheetCam = new THREE.Camera(); this.sheetCam.name = 'mirror-depth';
    const tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.ShaderMaterial({ name: 'mirror-depth', vertexShader: 'void main() { gl_Position = vec4(position, 1.); }', fragmentShader: NEARER, depthTest: false, depthWrite: false,
      uniforms: { tDepth: { value: null }, uZ: { value: new THREE.Vector2(1 / this.cam.near, 1 / this.cam.near - 1 / this.cam.far) } } }));
    tri.frustumCulled = false; this.sheet.add(tri);
    this.car1 = new THREE.PerspectiveCamera(20, 2, 0.5, 6);
    for (const c of [this.cam, this.car1]) c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false;
    this.cam.name = 'mirror-world'; this.car1.name = 'mirror-car';
    this.verge = new THREE.Vector3(1e9); this.toward = new THREE.Vector3();   // where the verge was last sorted
    this.pos = new THREE.Vector3();   // the world camera, model frame: see aim()
    this.VP = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.box = new Float64Array(4);
    this.build(parts); this.seat = car.eye.clone(); this.aimed = new THREE.Vector3(1e9); this.aim();
    this.falling = scene.getObjectByName('weather');   // rain streaks, snowflakes
    this.near = []; this.far = new THREE.Vector3(1e9, 0, 0);   // every tree: with a limit (120 m on Quest) the wall of trees along the road ended in a straight vertical edge before the fog
  }
  // Shader variants: three draws into a plain render target linear and without tone mapping, so every material the
  // mirror met first compiled a second program mid-drive (up to 200 ms on Quest). Without post (Quest) the main pass draws
  // to the screen / XR target tone-mapped and sRGB-encoded; flagging the mirrors' targets like an XR target gives their
  // draws exactly those program parameters (shared programs, nothing new to compile). Their textures are stored as plain
  // RGBA8 (no hardware sRGB), so the glass shows the encoded, tone-mapped picture as it is.
  // With post (PC) the main pass itself draws linear into a half-float target, which the mirrors already match; in a PC's
  // headset it does as on Quest (look.js render), and so do they (pictures()).
  // 4 samples: no program depends on them, and the leaves' alpha-to-coverage needs them. They are resolved by a copy, which
  // every device does alike, not in the headset's tile memory, where what becomes of the depth is up to the driver.
  // depth: readable afterwards
  target(w, h, depth = false) {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: this.shared ? THREE.UnsignedByteType : THREE.HalfFloatType, samples: 4, resolveDepthBuffer: depth, depthTexture: depth ? new THREE.DepthTexture(w, h) : null });
    this.renderer.properties.get(rt).__useRenderToTexture = false;
    if (this.shared) { rt.isXRRenderTarget = true; rt.texture.colorSpace = this.renderer.outputColorSpace; rt.texture.internalFormat = 'RGBA8'; }
    return rt;
  }
  // all the pictures, of the kind the main pass draws now: at the start, and when a PC's headset takes over from its screen or gives back
  pictures() {
    const { list, mat } = this, u = mat.uniforms, on = this.shared = !this.post || this.renderer.xr.isPresenting;
    this.rt?.dispose(); this.rt = this.target(...this.size, true); u.tWorld.value = this.rt.texture; this.sheet.children[0].material.uniforms.tDepth.value = this.rt.depthTexture;
    for (const m of list) { m.rt?.dispose(); m.rt = this.target(...m.size); m.fresh = false; }
    for (let i = 0; i < 3; i++) u['tCar' + i].value = list[Math.min(i, list.length - 1)].rt.texture;
    mat.defines.REFLECT = on ? '.904' : '.8'; if (on) mat.defines.SHARED = ''; else delete mat.defines.SHARED;   // .8 of the light: .904 of an encoded value
    mat.needsUpdate = true; this.frame = 0;
  }
  build(parts) {
    const { car, scene, list } = this, model = car.model, n = list.length, arr = f => ({ value: list.map(f) }), env = scene.environment, L = car.look;
    const mip = Math.log2(env.image.height) - 2;   // as three sizes its own env map lookups
    const mat = this.mat = new THREE.ShaderMaterial({ name: 'mirror', vertexShader: VERT, fragmentShader: FRAG,
      defines: { MIRRORS: n, ENVMAP_TYPE_CUBE_UV: '', CUBEUV_TEXEL_WIDTH: 1 / (3 * Math.max(2 ** mip, 112)), CUBEUV_TEXEL_HEIGHT: 1 / env.image.height, CUBEUV_MAX_MIP: mip.toFixed(1) },
      uniforms: { uC: arr(m => m.c), uN: arr(m => m.N), uU: arr(m => m.u), uW: arr(m => m.v), uLo: arr(m => m.lo), uHi: arr(m => m.hi), uK: arr(m => new THREE.Vector2(m.k, m.door ? 1 : 0)), uTile: arr(m => m.tile),
        uWorld: { value: new THREE.Matrix4() }, tWorld: { value: null }, tCar0: { value: null }, tCar1: { value: null }, tCar2: { value: null }, tNear: { value: this.nearer.texture }, tEnv: { value: env },
        uDirt: L.uDirt, uDirtCol: L.uDirtCol, uGrime: L.uGrime, uRainC: L.uRainC, uTimeC: L.uTimeC, uGroundE: L.uGroundE, uRoadA: L.uRoadA } });
    this.pictures();
    const mesh = this.mesh = new THREE.Mesh(mergeGeometries(parts.map(pane)), mat); mesh.name = 'mirror-glass'; mesh.castShadow = false;
    model.add(mesh); this.glass.push(mesh);
    const body = mirrorBody(parts.filter(p => p.body)); model.add(body); this.glass.push(body);
    // what each glass can show of the car: the triangles behind it that turn toward it. Index lists over the car's own
    // vertices (dents included): a tenth of the model. (Made before the car's first setView, which on Quest puts in
    // meshes cut down to what the seat sees.) The lights shine on those layers too, or their number would change and with
    // it every program.
    scene.traverse(o => { if (o.isLight) for (let i = 0; i < n; i++) o.layers.enable(LAYER + i); });
    model.updateWorldMatrix(true, true); const inv = model.matrixWorld.clone().invert(), src = [];
    model.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o !== mesh && o !== body && o.name !== 'instruments' && !/^lamp|^shadow/.test(o.name) && o.material.isMeshStandardMaterial && o.visible) src.push(o); });
    for (const [i, m] of list.entries()) for (const o of src) {
      const M = inv.clone().multiply(o.matrixWorld), g = facing(o, M, m); if (!g) continue;
      const x = new THREE.Mesh(g, o.material); x.name = 'mirrored-' + o.name; x.matrixAutoUpdate = false; x.matrix.copy(M); x.renderOrder = o.renderOrder; x.receiveShadow = true; x.layers.set(LAYER + i); model.add(x);
    }
  }
  // the driver sets the glasses from the seat (this.seat: its eye, model frame + the car's origin): the normal halves the angle between the eye and the direction to be seen in
  // the middle. aim: [yaw, pitch] degrees from straight back (yaw > 0: to the car's left)
  aim() {
    this.aimed.copy(this.seat); const e = _e.copy(this.seat).sub(this.car.model.position);
    for (const m of this.list) { const ay = m.aim[0] * RAD, ap = m.aim[1] * RAD;
      m.N.copy(e).sub(m.c).normalize(); _n.set(Math.sin(ay) * Math.cos(ap), Math.sin(ap), -Math.cos(ay) * Math.cos(ap)); m.N.add(_n).normalize(); m.fresh = false; }
    this.pos.set(0, 0, 0); for (const m of this.list) this.pos.addScaledVector(this.behind(m, e), 1 / this.list.length);   // the world camera: the middle of the mirrored eyes
  }
  // the eye e behind glass m: mirrored at the optical plane, nearer when the glass is convex
  behind(m, e) { const d = m.c.distanceTo(e); reflectRay(m, e, 0, 0); return _p.addScaledVector(_r, -d / (1 + 2 * m.k * d)); }
  // the near vegetation tiers (culled for the main camera: hidden while the world picture is drawn); collected again when the pool has made new meshes
  nearMeshes() {
    const { veg, near } = this; if (!veg || this.nearV === veg.meshVer) return near;
    this.nearV = veg.meshVer; near.length = 0;
    for (const K of veg.kinds) for (const b of K.bands) if (b.near) near.push(...b.meshes);
    return near;
  }
  // where the eyes are now, in the model frame. In the headset each eye's own pose of this frame hangs on the rig, which
  // rides in the car; three puts the two together only when it draws
  findEyes() {
    const { renderer: { xr }, camera, eye, mid, look } = this, cams = xr.isPresenting ? xr.getCamera().cameras : null, n = this.eyes = Math.min(cams?.length || 1, 2);
    this.inv.copy(this.car.model.matrixWorld).invert(); camera.updateWorldMatrix(true, false); mid.set(0, 0, 0); look.set(0, 0, 0);
    for (let i = 0; i < n; i++) {
      if (cams?.length) _m.copy(cams[i].matrix).premultiply(camera.parent.matrixWorld); else _m.copy(camera.matrixWorld);
      _m.premultiply(this.inv); const a = _m.elements;
      mid.add(eye[i].set(a[12], a[13], a[14])); look.x -= a[8]; look.y -= a[9]; look.z -= a[10];
    }
    mid.divideScalar(n); look.normalize();
    for (const m of this.list) { _d.copy(m.c).sub(mid); m.dist = _d.length(); m.seen = _d.dot(m.n) < 0 && _d.dot(look) > 0.2 * m.dist; }   // in front of its glass, the glass within 78 degrees of where the head points: the headset shows ~55, the rest is what a head turns in three frames
  }
  // the smallest frame (tangents, this.box: left, right, bottom, top) round what the eyes see in mirror m: f gives _x, a
  // ray's end in the camera's frame (x, y, distance ahead)
  bound(m, f) {
    const B = this.box;
    for (let e = 0; e < this.eyes; e++) for (let k = 0; k < 9; k++) {
      if (k === 4) continue; reflectRay(m, this.eye[e], (k % 3 - 1) * m.w / 2, ((k / 3 | 0) - 1) * m.h / 2); f(m);
      const z = Math.max(_x.z, 0.05), x = _x.x / z, y = _x.y / z;
      if (x < B[0]) B[0] = x; if (x > B[1]) B[1] = x; if (y < B[2]) B[2] = y; if (y > B[3]) B[3] = y;
    }
  }
  // _x: where the search along the ray starts (see the shader) and where it ends, from the world camera
  worldNear = () => this.worldFar(0, Math.max(1 / NEAR, -_r.y / Math.max(_p.y, 0.1)));
  worldFar = (m, q = 1 / FAR) => { _x.copy(_p).addScaledVector(_r, 1 / q).sub(this.pos); _x.z *= -1; };
  // _x: the end of the ray on the car, from the mirrored eye
  carEnd = m => { _q.copy(_p).addScaledVector(_r, Math.min(boxT(m, _p, _r), 50)).sub(this.car1.position); _x.set(_q.dot(this.ax), _q.dot(this.ay), _q.dot(m.N)); };

  drawWorld(margin) {
    const { list, cam, box: B, pos, car } = this, first = !list.some(m => m.seen);
    B[0] = B[2] = Infinity; B[1] = B[3] = -Infinity;
    for (const m of list) if (m.seen || first) { this.bound(m, this.worldNear); this.bound(m, this.worldFar); }
    // room for the head's way until the next picture, in steps, so that a still head keeps the same texels
    const st = 0.02; for (let i = 0; i < 4; i++) { const hi = i & 1, T = TAN[i >> 1]; B[i] = Math.min(T, Math.max(-T, hi ? Math.ceil((B[i] + margin) / st) * st : Math.floor((B[i] - margin) / st) * st)); }
    if (!(B[1] - B[0] > 0.05)) { B[0] = -0.4; B[1] = 0.4; } if (!(B[3] - B[2] > 0.02)) { B[2] = -0.1; B[3] = 0.1; }
    const n = cam.near; cam.projectionMatrix.makePerspective(B[0] * n, B[1] * n, B[3] * n, B[2] * n, n, cam.far); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.matrixWorld.copy(car.model.matrixWorld).multiply(_m.makeTranslation(pos)); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();   // looks along -z: the car's rear
    this.world(this.rt, cam); this.draw(this.nearer, this.sheetCam, this.sheet);
    this.VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
  // the world without the car, as cheap as a mirror may show it
  world(rt, cam) {
    const { car, falling } = this, rears = this.veg?.rears || [];
    const near = this.nearMeshes(), vis = this._vis || (this._vis = []), marks = this.marks ??= ['gantry', 'start-clock'].flatMap(n => this.scene.getObjectsByProperty('name', n));   // (src/stage/dressing.js, there before the first frame)
    for (let i = 0; i < near.length; i++) { vis[i] = near[i].visible; near[i].visible = false; }
    _z.setFromMatrixPosition(cam.matrixWorld); for (const o of marks) o.visible = _d.setFromMatrixPosition(o.matrixWorld).distanceTo(_z) < this.reach;
    _ref.copy(IMPREF.value); IMPREF.value.copy(this.far);        // the impostor tier draws every tree
    // and out to the end of what is streamed behind the car (200 m), the canopy of the horizon mesh behind it: for the main
    // view the trees there begin to sink into it at 125 m
    _hand.copy(VIEWU.uViewH.value); VIEWU.uViewH.value.set(0.93, 0.99, 0.99, 1.28);
    for (const r of rears) for (const m of r.b.meshes) m.visible = m.count > 0;
    U.uGrain.value = 0.5; car.root.visible = false; if (falling) falling.visible = false;   // (a streak leaves no depth: looked up at what stands behind it, it came out bent)
    this.draw(rt, cam);
    for (const r of rears) for (const m of r.b.meshes) m.visible = false;
    U.uGrain.value = 1; car.root.visible = true; if (falling) falling.visible = true; IMPREF.value.copy(_ref); VIEWU.uViewH.value.copy(_hand);
    for (let i = 0; i < near.length; i++) near[i].visible = vis[i]; for (const o of marks) o.visible = true;
  }
  // the parts of the car that mirror m shows, on nothing (alpha 0)
  own(rt, cam, m) {
    const r = this.renderer, inner = this.car.look.uInner, a = r.getClearAlpha(); r.getClearColor(_clear);
    cam.layers.set(LAYER + this.list.indexOf(m)); r.setClearColor(0x000000, 0); inner.value = m.door ? 0 : 1;
    this.draw(rt, cam);
    r.setClearColor(_clear, a); inner.value = 0;
  }
  drawCar(m) {
    const { car1: cam, box: B, car, mid } = this;
    cam.position.copy(this.behind(m, mid));
    const ax = this.ax ??= new THREE.Vector3(), ay = this.ay ??= new THREE.Vector3(); ax.crossVectors(m.N, m.v).normalize(); ay.crossVectors(ax, m.N);
    B[0] = B[2] = Infinity; B[1] = B[3] = -Infinity; this.bound(m, this.carEnd);
    const room = 0.02 / _q.copy(m.c).sub(cam.position).length(), n = Math.max(_q.copy(m.c).sub(cam.position).dot(m.N) + 0.012, 0.05);   // (past the glass: its housing's rim stays out)
    for (let k = 0; k < 4; k++) B[k] = Math.min(4, Math.max(-4, B[k] + (k & 1 ? room : -room)));
    cam.near = n; cam.far = n + 5; cam.projectionMatrix.makePerspective(B[0] * n, B[1] * n, B[3] * n, B[2] * n, n, cam.far); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    _m.makeBasis(ax, ay, _z.copy(m.N).negate()).setPosition(cam.position);
    m.tile.copy(_m).invert().premultiply(cam.projectionMatrix); const T = m.tile.elements; for (let c = 0; c < 4; c++) for (let k = 0; k < 2; k++) T[c * 4 + k] = 0.5 * (T[c * 4 + k] + T[c * 4 + 3]);   // -> 0..1
    cam.matrixWorld.copy(car.model.matrixWorld).multiply(_m); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    this.own(m.rt, cam, m);
    m.fresh = true; m.ref.copy(mid); m.fwd.setFromMatrixColumn(car.model.matrixWorld, 2); m.where.setFromMatrixPosition(car.model.matrixWorld); m.exp = LOOK.exposure; m.lamps = LAMPS.lit; m.at = this.frame;
  }
  draw(rt, cam, scene = this.scene) {
    const r = this.renderer, sm = r.shadowMap, xrOn = r.xr.enabled, auto = sm.autoUpdate, need = sm.needsUpdate, prevRT = r.getRenderTarget();
    r.xr.enabled = false; sm.autoUpdate = false; sm.needsUpdate = false; LOOK.shadows?.asRear(true);
    r.setRenderTarget(rt); r.render(scene, cam);
    LOOK.shadows?.asRear(false); r.setRenderTarget(prevRT); r.xr.enabled = xrOn; sm.autoUpdate = auto; sm.needsUpdate = need;
  }
  // how stale mirror m's picture of the car is (1: draw it again): the eye has moved by 1/50 of its distance, the car has
  // turned 3 degrees in the light or driven 2 m through the shadows, the exposure has changed by 5 %, the lamps went on
  // or off, a second has gone by
  stale(m) {
    if (!m.fresh) return 1e3; if (!m.seen) return 0;
    _d.setFromMatrixColumn(this.car.model.matrixWorld, 2);
    return Math.max(m.ref.distanceTo(this.mid) / m.dist * 50, _d.distanceTo(m.fwd) / 0.05, _q.setFromMatrixPosition(this.car.model.matrixWorld).distanceTo(m.where) / 2, this.shared ? Math.abs(LOOK.exposure / m.exp - 1) * 20 : 0, m.lamps !== LAMPS.lit ? 9 : 0, (this.frame - m.at) / 80);
  }
  // shift: the headset's own seat setting, { seatY, seatZ } (src/xr/vr.js place): the glasses are set for that seat
  update(inCabin, shift) {
    if (!this.mesh) return;
    if (this.post && this.shared !== this.renderer.xr.isPresenting) this.pictures();
    const f = this.frame++, every = inCabin ? this.every : 8, quest = this.every > 1, { seat, car } = this;
    seat.copy(car.eye); if (shift) { seat.y += shift.seatY || 0; seat.z += shift.seatZ || 0; }
    this.findEyes(); if (this.aimed.distanceToSquared(seat) > 1e-8) this.aim();
    if (f === 0 || f % every === 2 % every) this.behindCar(f);
    if (f === 0) for (const m of this.list) this.drawCar(m);   // behind the loading screen: every variant compiles now
    if (f % every === 0 && (f < 9 || this.list.some(m => m.seen))) this.drawWorld(inCabin ? (quest ? 0.035 : 0.012) : 0.06);
    if (!quest || f % (inCabin ? 6 : 8) === 1) {
      let best = null, s = 1; for (const m of this.list) { const k = this.stale(m); if (k >= s) { s = k; best = m; } }
      if (best) this.drawCar(best);
    }
    this.mat.uniforms.uWorld.value.multiplyMatrices(this.VP, this.car.model.matrixWorld);
  }
  // the shade and the verge behind the car, one of them in a frame (both in the first): when it has gone a few metres or
  // turned, or trees have come or fallen since (looked at every 120 frames, more often at the start, while they stream in)
  behindCar(f) {
    const { veg, verge, toward } = this, M = this.car.model.matrixWorld; if (f && !this.list.some(m => m.seen)) return;
    const again = !f || (veg?.ver !== this.vegV && f - this.vegF > Math.min(120, f / 4)); if (again) { this.vegV = veg?.ver; this.vegF = f; verge.setScalar(1e9); }
    _p.setFromMatrixPosition(M); _d.setFromMatrixColumn(M, 2);
    if ((shadeBehind(_p, _d, again) && f) || !veg || (_p.distanceToSquared(verge) < 16 && _d.dot(toward) > 0.97)) return;
    verge.copy(_p); toward.copy(_d); const l = Math.hypot(_d.x, _d.z) || 1; veg.rear(_p.x, _p.z, _d.x / l, _d.z / l);
  }
  dispose() { this.rt?.dispose(); this.nearer?.dispose(); this.sheet?.children[0].geometry.dispose(); this.sheet?.children[0].material.dispose(); for (const m of this.list) m.rt.dispose(); for (const g of this.glass) { g.geometry.dispose(); g.material.dispose(); g.removeFromParent(); } }
}

// ---- one glass from its face: the outline (its edges that belong to one triangle), a ring 1.5 mm wide inside it that
// carries the ground edge (aO.z: 0 on the outline, 1 inside), and the rest as a fan round the middle
function pane(part, i) {
  const { position: P, uv: O } = part.geo.attributes, ix = part.geo.index, count = (ix || O).count, at = k => ix ? ix.getX(k) : k, key = k => Math.round(O.getX(k) * 2e5) + ' ' + Math.round(O.getY(k) * 2e5);
  const next = new Map();   // edge a -> b, by place: the triangles may or may not share their vertices
  for (let t = 0; t < count; t += 3) for (let k = 0; k < 3; k++) { const a = at(t + k), b = at(t + (k + 1) % 3), ka = key(a), kb = key(b); if (ka === kb) continue; if (!next.delete(kb + '|' + ka)) next.set(ka + '|' + kb, [a, kb]); }
  const from = new Map([...next].map(([k, v]) => [k.split('|')[0], v])), loop = [], start = from.keys().next().value;
  for (let k = start; loop.length < from.size;) { const e = from.get(k); loop.push(e[0]); k = e[1]; if (k === start) break; }
  const n = loop.length, pos = [], o = [], id = [], EDGE = 0.0015, mid = [0, 0], v = new THREE.Vector3();
  const add = (a, b, z, p) => { pos.push(p.x, p.y, p.z); o.push(a, b, z); };
  loop.forEach((c, j) => {
    const p = loop[(j + n - 1) % n], q = loop[(j + 1) % n], tx = O.getX(q) - O.getX(p), ty = O.getY(q) - O.getY(p), L = Math.hypot(tx, ty) || 1, a = O.getX(c), b = O.getY(c);
    let nx = -ty / L * EDGE, ny = tx / L * EDGE; if (nx * a + ny * b > 0) { nx = -nx; ny = -ny; }   // inward: toward the middle
    v.fromBufferAttribute(P, c); add(a, b, 0, v); add(a + nx, b + ny, 1, v.addScaledVector(part.u, nx).addScaledVector(part.v, ny)); mid[0] += (a + nx) / n; mid[1] += (b + ny) / n;
    const k = (j + 1) % n; id.push(2 * j, 2 * k, 2 * k + 1, 2 * j, 2 * k + 1, 2 * j + 1, 2 * j + 1, 2 * k + 1, 2 * n);
  });
  v.set(0, 0, 0); for (let j = 0; j < n; j++) { v.x += pos[j * 6 + 3] / n; v.y += pos[j * 6 + 4] / n; v.z += pos[j * 6 + 5] / n; } add(mid[0], mid[1], 1, v);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aO', new THREE.Float32BufferAttribute(o, 3));
  g.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(2 * n + 1).fill(i), 1)); g.setIndex(id); return g;
}

// ---- the triangles of mesh o (M: into the model frame) that mirror m can show: behind the glass, within 84 degrees of
// straight back, their faces turned toward it (panes: either side). An index over the same vertices; null: none
const MIN = 0.15;   // steradian: a mesh that fills less of the view from the glass is not worth a draw
function facing(o, M, m) {
  const g = o.geometry, p = g.attributes.position, ix = g.index, n = (ix || p).count, both = o.material.side === THREE.DoubleSide, list = [], P = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(M).toArray(P, i * 3);
  let sr = 0; const c = m.c, a = [0, 0, 0], x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  for (let t = 0; t < n; t += 3) {
    let ahead = false;
    for (let k = 0; k < 3; k++) { a[k] = ix ? ix.getX(t + k) : t + k; v.fromArray(P, a[k] * 3).sub(c); if (-v.z > 0.1 * v.length() && v.z < -0.03) ahead = true; }
    if (!ahead) continue;
    x.fromArray(P, a[0] * 3); y.fromArray(P, a[1] * 3).sub(x); z.fromArray(P, a[2] * 3).sub(x); y.cross(z);
    const s = y.dot(v.copy(c).sub(x)), d = v.length(); if (!both && s < -0.12 * y.length() * d) continue;   // turned away, with room for the head's movement
    list.push(a[0], a[1], a[2]); sr += Math.abs(s) / d ** 3 / 2;
  }
  if (sr < MIN) return null;
  const s = new THREE.BufferGeometry(); for (const [k, b] of Object.entries(g.attributes)) s.setAttribute(k, b);
  s.setIndex(list); s.boundingSphere = g.boundingSphere || (g.computeBoundingSphere(), g.boundingSphere); return s;
}
