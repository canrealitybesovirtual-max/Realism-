// Rally car model: GLB built by tools/build_cars.mjs (assets/cars/<id>.glb + <id>.json), driven by the
// vehicle state. Car frame: x = left, y = up, z = forward, origin at the centre of gravity (veh.p).
//   fabia    Skoda Fabia R5 by SenturyUK (CC-BY-4.0): exterior and its own full cockpit (dash, wheel,
//            seats, harnesses, roll cage, door cards), Skoda Motorsport livery.  (default)
//   rallycar "Rally Car" by SpatialNeglect (CC-BY-NC-4.0: NON-COMMERCIAL, development only), with driver.
// Wheels spin / steer / follow the suspension, the steering wheel turns with the rack, the dash displays
// (shift lights, gear, LCD) are live canvases, clear-coat paint with a dirt layer that builds up with the
// distance driven on loose surfaces, dents on impacts. LOD0 for the player, LOD1 (about 25k triangles)
// for other players' cars.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CAR } from './vehicle.js';
import { loadDriver } from '../people/driver.js';

const BASE = new URL('../../assets/cars/', import.meta.url).href;
export const CARS = {
  fabia: { name: 'Skoda Fabia R5', eye: [0, 0.33, -0.5] },          // eye: offset from the steering hub (driver's head)
  rallycar: { name: 'Rally Car (NC, dev only)', eye: [0, 0.29, -0.62] },
};
export const DEFAULT_CAR = 'fabia';
const cache = new Map();
const loader = new GLTFLoader();
function load(id, lod) {
  const key = id + lod;
  if (!cache.has(key)) cache.set(key, Promise.all([
    loader.loadAsync(`${BASE}${id}${lod ? '_lod1' : ''}.glb`),
    fetch(`${BASE}${id}.json`).then(r => r.json()),
  ]));
  return cache.get(key);
}
export const preloadCar = (id = DEFAULT_CAR, lod = 0) => load(CARS[id] ? id : DEFAULT_CAR, lod);

// ---- dirt: mixes a surface colour into paint / trim / tyres, heavy low on the body and at the back,
// broken up by noise; kills the clear coat and raises roughness where it lies. Positions in the car's
// model frame (metres, ground at y = 0) through uCarInv, so quantized meshes work.
const DIRT_PARS = /* glsl */`
uniform float uDirt; uniform vec3 uDirtCol; uniform mat4 uCarInv; varying vec3 vDirtP;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float dirtMask(vec3 p, float k) {
  float n = dNoise(p * 4.3) * 0.55 + dNoise(p * 16.0) * 0.3 + dNoise(p * 47.0) * 0.15;
  float low = 1.0 - smoothstep(0.08, 0.75 + 0.45 * n, p.y);            // sills, bumpers, arches
  float rear = smoothstep(-0.6, -2.0, p.z) * 0.55;                      // rear end catches the wake
  float arch = (1.0 - smoothstep(0.0, 0.55, min(length(p.xz - vec2(sign(p.x) * 0.78, 1.24)), length(p.xz - vec2(sign(p.x) * 0.78, -1.24))))) * 0.5;
  // tyre throw: speckled spray fanning up and back behind each wheel, along the sills to the rear bumper
  float behind = max(smoothstep(1.24, 0.6, p.z) * smoothstep(-0.2, 0.9, p.z), smoothstep(-1.24, -1.7, p.z) + smoothstep(-0.9, -1.24, p.z) * 0.6);
  float spray = behind * (1.0 - smoothstep(0.15, 0.9, p.y)) * smoothstep(0.55, 0.85, dNoise(p * vec3(9.0, 22.0, 3.0)) + n * 0.3);
  return clamp(uDirt * (low * 1.25 + rear + arch + spray * 0.9 + 0.12) * (0.45 + 0.85 * n) * k, 0.0, 0.92);
}`;
function addDirt(mat, U, k = 1) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv; varying vec3 vDirtP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDirtP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DIRT_PARS + '\nfloat dirtM;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n dirtM = dirtMask(vDirtP, ${k.toFixed(2)}); diffuseColor.rgb = mix(diffuseColor.rgb, uDirtCol * (0.8 + 0.4 * dNoise(vDirtP * 31.0)), dirtM);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.97, dirtM);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= 1.0 - dirtM * 1.05; material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.7, dirtM);\n#endif');
  };
  mat.customProgramCacheKey = () => 'cardirt' + k;
}
// ---- cabin: matte powder-coat / padded finishes instead of showroom gloss, and a cockpit occlusion
// term (no GTAO in VR): the footwell, under the dash and the seat bottoms see little of the sky, the
// upper cage and dash top see the windows. Bounce light from the bright outside lifts the upper half.
function cabinLook(m, U) {
  m.roughness = Math.max(m.roughness ?? 0.5, m.metalness > 0.5 ? 0.42 : 0.62);
  m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.55);
  if ('clearcoat' in m) m.clearcoat = 0;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv; varying vec3 vCabP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCabP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCabP;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float h = smoothstep(.25, 1.15, vCabP.y), side = smoothstep(.72, .5, abs(vCabP.x));
          float cav = mix(.28, 1., h) * mix(1., .8, side * (1. - h));
          reflectedLight.indirectDiffuse *= cav * 1.35; reflectedLight.indirectSpecular *= cav * cav; reflectedLight.directDiffuse *= mix(.6, 1., h); }`);
  };
  m.customProgramCacheKey = () => 'cabin1';
}
// dirt rates: metres of driving to fully coat, and the colour each surface leaves
const DIRT = {
  gravel: { m: 9000, c: [0.47, 0.39, 0.30] }, mud: { m: 2600, c: [0.20, 0.15, 0.10] }, sand: { m: 6000, c: [0.62, 0.46, 0.32] },
  snow: { m: 16000, c: [0.52, 0.52, 0.53] }, grass: { m: 7000, c: [0.25, 0.22, 0.15] },
};

// ---- live displays
function canvasTex(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { c, x: c.getContext('2d'), t }; }
// the display quad's UVs pointed into a sprite sheet: stretch them over the whole canvas
function displayMesh(node, cv) {
  node.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry = o.geometry.clone(), uv = g.attributes.uv; if (!uv) return;
    let a = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < uv.count; i++) { a[0] = Math.min(a[0], uv.getX(i)); a[1] = Math.min(a[1], uv.getY(i)); a[2] = Math.max(a[2], uv.getX(i)); a[3] = Math.max(a[3], uv.getY(i)); }
    const f = new Float32Array(uv.count * 2); for (let i = 0; i < uv.count; i++) { f[i * 2] = (uv.getX(i) - a[0]) / (a[2] - a[0] || 1); f[i * 2 + 1] = (uv.getY(i) - a[1]) / (a[3] - a[1] || 1); }
    g.setAttribute('uv', new THREE.BufferAttribute(f, 2));
    o.material = new THREE.MeshBasicMaterial({ map: cv.t, toneMapped: false });
  });
}
// quantized (KHR_mesh_quantization) geometry -> float in the model frame (dents edit positions)
function toFloat(o, m) {
  const g = o.geometry.clone();
  for (const k of ['position', 'normal']) { const a = g.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(f, 3)); }
  g.applyMatrix4(m); g.computeBoundingSphere(); g.computeBoundingBox(); o.geometry = g; o.matrix.identity(); o.matrix.decompose(o.position, o.quaternion, o.scale);
}

export async function buildCar(seedText = '1977', opts = {}) {
  const id = CARS[opts.id] ? opts.id : DEFAULT_CAR;
  const lod = opts.lod ?? (String(seedText).startsWith('ghost') ? 1 : 0);   // other players' cars (src/net/net.js) get LOD1
  const [gltf, info] = await load(id, lod);
  const src = gltf.scene.clone(true);   // shares geometry and textures with other instances
  const part = name => src.getObjectByName(name);
  const root = new THREE.Group(); root.name = 'car-' + id;
  // model frame (ground, axle midpoint) -> cog frame
  const wf = (info.wheels[0].c[2] + info.wheels[1].c[2]) / 2;
  const model = new THREE.Group(); model.position.set(0, -CAR.cogH, CAR.front - wf); root.add(model);
  const U = { uDirt: { value: 0 }, uDirtCol: { value: new THREE.Color(0.47, 0.39, 0.30) }, uCarInv: { value: new THREE.Matrix4() } };
  const mats = new Map(), once = (m, f) => { if (!mats.has(m)) mats.set(m, f(m)); return mats.get(m); };
  // ---- paint: clear coat over the livery, dirt; own float geometry per car (dents)
  const paint = new THREE.Group(), deformables = [], srcPaint = part('paint'); paint.name = 'paint';
  if (srcPaint) {
    src.updateMatrixWorld(true); const ms = []; srcPaint.traverse(o => { if (o.isMesh) ms.push(o); });
    for (const o of ms) {
      o.material = once(o.material, m => { const p = new THREE.MeshPhysicalMaterial({ map: m.map, normalMap: m.normalMap, roughness: 0.3, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.0 }); p.name = 'paint'; addDirt(p, U, 1); return p; });
      const mw = o.matrixWorld.clone(); toFloat(o, mw); paint.add(o);   // own float geometry per car (dents)
      if (lod === 0) deformables.push({ m: o, rest: o.geometry.attributes.position.array.slice() });
    }
    model.add(paint);
  }
  // ---- glass: reflective tinted glass, no transmission pass (Quest)
  const glass = part('glass');
  if (glass) { glass.traverse(o => { if (o.isMesh) { o.material = once(o.material, () => new THREE.MeshPhysicalMaterial({ color: 0x1c2328, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.3, envMapIntensity: 1.7, specularIntensity: 1, depthWrite: false, side: THREE.FrontSide })); o.renderOrder = 2; o.castShadow = false; } }); model.add(glass); }
  // ---- body trim, interior, driver
  const body = part('body'), interior = part('interior'), driver = part('driver');
  const tweak = (k) => o => { if (!o.isMesh) return; o.material = once(o.material, m => { const c = m.clone(); if (c.transmission) c.transmission = 0; if (k) addDirt(c, U, k); return c; }); };
  if (body) { body.traverse(tweak(0.9)); model.add(body); }
  if (interior) { interior.traverse(o => { if (!o.isMesh) return; o.material = once(o.material, m => { const c = m.clone(); if (c.transmission) c.transmission = 0; cabinLook(c, U); return c; }); }); model.add(interior); }
  if (driver) model.add(driver);
  for (const o of [paint, body, glass, interior, driver]) o?.traverse(m => { if (m.isMesh) { m.castShadow = o !== glass; m.receiveShadow = true; } });
  // ---- wheels: wrapper (suspension + steer, cog frame) > spinner > offset (model frame -> wheel centre)
  const wheels = [];
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Group(), spinner = new THREE.Group(), c = info.wheels[i].c;
    const off = new THREE.Group(); off.position.set(-c[0], -c[1], -c[2]); spinner.add(off);
    const hubOff = new THREE.Group(); hubOff.position.copy(off.position);
    for (const n of ['tyre', 'rim', 'disc']) { const p = part(n + i); if (p) { p.traverse(tweak(n === 'disc' ? 0 : 0.8)); off.add(p); } }
    const hub = part('hub' + i); if (hub) { hub.traverse(tweak(0.8)); hubOff.add(hub); }
    w.add(spinner, hubOff); w.userData.spinner = spinner;
    w.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    w.position.set((i % 2 === 0 ? 1 : -1) * CAR.track / 2, CAR.wheelR - CAR.cogH, i < 2 ? CAR.front : -CAR.rear);
    root.add(w); wheels.push(w);
  }
  // ---- steering wheel: sw (cog frame, at the hub, local z along the column toward the dash) turns about z
  const S = info.sw, sw = new THREE.Group(); sw.name = 'steering';
  sw.position.set(S.hub[0], S.hub[1], S.hub[2]).add(model.position); sw.rotation.x = S.tilt;
  const swa = new THREE.Group(); swa.rotation.x = -S.tilt; const swb = new THREE.Group(); swb.position.set(-S.hub[0], -S.hub[1], -S.hub[2]); swa.add(swb); sw.add(swa);
  const swNode = part('sw'); if (swNode) { swNode.traverse(tweak(0)); swb.add(swNode); }
  root.add(sw);
  // ---- eye: the driver's head, from the steering hub
  const e = CARS[id].eye, eye = new THREE.Vector3(S.hub[0] + e[0], S.hub[1] + e[1], S.hub[2] + e[2]).add(model.position);
  // ---- live displays: shift lights + gear (fabia), LCD (rallycar)
  const cockpit = new THREE.Group(); model.add(cockpit);
  const disp = {};
  for (const [n, w, h] of [['disp_shift', 256, 64], ['disp_gear', 64, 128], ['disp_lcd', 512, 256]]) { const p = part(n); if (!p) continue; disp[n] = canvasTex(w, h); displayMesh(p, disp[n]); cockpit.add(p); }
  let lastDraw = '';
  const drawGauges = (s) => {
    const rpm = s.rpm, f = Math.min(1, Math.max(0, (rpm - 4200) / (7400 - 4200))), gear = String(s.gear), key = gear + Math.round(f * 12) + Math.round(s.kmh);
    if (key === lastDraw) return; lastDraw = key;
    if (disp.disp_shift) { const { x, c, t } = disp.disp_shift; x.fillStyle = '#050505'; x.fillRect(0, 0, c.width, c.height); const n = 10; for (let i = 0; i < n; i++) { const on = f * n > i + 0.5, col = i < 4 ? '#2bff4a' : i < 7 ? '#ffb000' : '#ff2020'; x.fillStyle = on ? col : '#1a1d1f'; x.beginPath(); x.arc(14 + i * 25.5, 32, 10, 0, 7); x.fill(); } t.needsUpdate = true; }
    if (disp.disp_gear) { const { x, c, t } = disp.disp_gear; x.fillStyle = '#050505'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = f > 0.95 ? '#ff2a20' : '#ff7a10'; x.font = 'bold 118px ui-monospace,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(gear, 32, 68); t.needsUpdate = true; }
    if (disp.disp_lcd) {
      const { x, c, t } = disp.disp_lcd; x.fillStyle = '#05070a'; x.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < 20; i++) { x.fillStyle = i / 20 < Math.min(1, rpm / 8000) ? (i > 16 ? '#ff3030' : i > 13 ? '#ffc400' : '#3ccf5a') : '#1c2228'; x.fillRect(16 + i * 24, 16, 20, 36); }
      x.fillStyle = '#e8eaed'; x.font = 'bold 120px ui-monospace,monospace'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(gear, 120, 200);
      x.font = 'bold 72px ui-monospace,monospace'; x.fillText(Math.round(s.kmh), 340, 170); x.font = '28px system-ui'; x.fillStyle = '#8d99a6'; x.fillText('km/h', 340, 215); x.fillText(Math.round(rpm) + ' rpm', 340, 248);
      t.needsUpdate = true;
    }
  };
  // ---- crew: driver (hands on the real rim, head toward the road) and co-driver (reading the book)
  const crew = opts.crew !== false && lod === 0 ? await makeCrew(root, sw, eye, !!driver, opts) : null;
  // ---- dents: push paint vertices near the impact toward the car's centre
  const _d = new THREE.Vector3(), centre = new THREE.Vector3(0, 0.65, 0);
  const DIRT0 = 0.3;   // start of a stage: dust from the liaison and the stages before (never showroom clean)
  let lastT = 0, dirt = DIRT0; U.uDirt.value = DIRT0;
  const col = U.uDirtCol.value, tmpC = new THREE.Color();
  return {
    id, info, root, model, wheels, sw, eye, cockpit, crew, exterior: [paint, body, glass].filter(Boolean), drawGauges,
    dent(local, k) {
      if (!deformables.length) return;
      const lx = local.x - model.position.x, ly = local.y - model.position.y, lz = local.z - model.position.z;
      _d.set(centre.x - lx, centre.y - ly, centre.z - lz).normalize();
      for (const d of deformables) {
        const p = d.m.geometry.attributes.position, a = p.array;
        for (let i = 0; i < a.length; i += 3) {
          const dx = a[i] - lx, dy = a[i + 1] - ly, dz = a[i + 2] - lz, dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dd > 0.55) continue; const f = (1 - dd / 0.55) ** 1.5 * Math.min(1.5, k) * 0.07;
          a[i] += _d.x * f; a[i + 1] += _d.y * f * 0.5; a[i + 2] += _d.z * f;
        }
        p.needsUpdate = true; d.m.geometry.computeVertexNormals();
      }
    },
    repair() { for (const d of deformables) { d.m.geometry.attributes.position.array.set(d.rest); d.m.geometry.attributes.position.needsUpdate = true; d.m.geometry.computeVertexNormals(); } dirt = DIRT0; U.uDirt.value = DIRT0; },
    setDirt(v) { dirt = v; U.uDirt.value = v; },
    setView(mode) { if (driver) driver.visible = mode !== 'cockpit'; if (crew) crew.view = mode; },
    sync(veh) {
      root.position.copy(veh.p); root.quaternion.copy(veh.q);
      veh.wheels.forEach((wh, i) => {
        const w = wheels[i]; w.position.set(wh.mount.x, wh.mount.y - wh.L, wh.mount.z);
        w.rotation.set(0, wh.angle, 0); w.userData.spinner.rotation.x = wh.spin;
      });
      sw.rotation.z = -veh.steer / CAR.maxSteer * 2.4;
      // dirt from distance driven on loose surfaces (wheels in contact), colour drifts to the surface's
      const now = performance.now(), dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0; lastT = now;
      const sp = Math.abs(veh.speed || 0);
      if (dt && sp > 0.5) {
        let rate = 0, n = 0;
        for (const wh of veh.wheels) { const D = wh.contact !== false && DIRT[wh.surf]; if (!D) continue; rate += 1 / D.m; tmpC.setRGB(D.c[0], D.c[1], D.c[2]); col.lerp(tmpC, Math.min(1, sp * dt / 400)); n++; }
        if (n) { dirt = Math.min(1, dirt + rate / 4 * sp * dt * (0.6 + Math.min(1, sp / 25))); U.uDirt.value = dirt; }
      }
      model.updateWorldMatrix(true, false); U.uCarInv.value.copy(model.matrixWorld).invert();
    },
  };
}

// ---- crew ---------------------------------------------------------------------------------------------
// The rigged driver / co-driver (src/people/driver.js) are seated so their own eyes are at the car's eye
// point (the camera in the cockpit view and the VR seat): the seat is lowered until the character's eyes
// are there. Hands follow the rim of the turning wheel (or the VR gloves while they hold it); in the
// cockpit / VR the head of the seat the camera is in is hidden (it would fill the view). The co-driver
// plays the CoDriver clip (book in both hands) and glances up at the road now and then.
async function makeCrew(root, sw, eye, hasModelDriver, opts) {
  const [d, c] = await Promise.all([hasModelDriver ? null : loadDriver({ role: 'driver' }), loadDriver({ role: 'codriver', lod: opts.crewLod || 0 })]).catch(e => { console.warn('crew', e); return [null, null]; });
  if (!d && !c) return null;
  // rim radius (outermost point of the wheel, less the grip tube), wheel frame at rest
  sw.updateMatrixWorld(true); let R = 0; { const inv = new THREE.Matrix4().copy(sw.matrixWorld).invert(), m = new THREE.Matrix4(), p = new THREE.Vector3(); sw.traverse(o => { const pos = o.geometry?.attributes?.position; if (!pos) return; m.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < pos.count; i += 3) { p.fromBufferAttribute(pos, i).applyMatrix4(m); if (Math.abs(p.z) < 0.08) R = Math.max(R, Math.hypot(p.x, p.y)); } }); }
  R = R > 0.1 && R < 0.26 ? R * 0.92 : 0.17;
  // Seat: the character's own eyes go where the camera eye is (cockpit view / VR seat), i.e. the
  // seat is lowered until a 1.8 m driver's eyes are at the car's eye point; the hands reach up to the
  // real rim by IK (rally seats are low, the wheel high and close).
  const head = x => x?.model.getObjectByName('mixamorigHead'), top = x => x?.model.getObjectByName('mixamorigHeadTop_End');
  const eyeOf = x => { x.root.position.set(0, 0, 0); x.mixer.update(0); x.root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(x.root.matrixWorld).invert(), h = head(x).getWorldPosition(new THREE.Vector3()).applyMatrix4(inv), tp = top(x).getWorldPosition(new THREE.Vector3()).applyMatrix4(inv); return h.lerp(tp, 0.42).add(new THREE.Vector3(0, 0, 0.085)); };
  for (const [x, sx] of [[d, 1], [c, -1]]) {
    if (!x) continue;
    const e = eyeOf(x); root.add(x.root);
    x.root.position.set(eye.x * sx - e.x, eye.y - e.y - (sx < 0 ? 0.02 : 0), eye.z - e.z - (sx < 0 ? 0.04 : 0));
    x.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }
  const L = new THREE.Vector3(), Rt = new THREE.Vector3(), C = new THREE.Vector3(), Nn = new THREE.Vector3(), look = new THREE.Vector3(), q = new THREE.Quaternion(), tiny = new THREE.Vector3(1e-4, 1e-4, 1e-4), one = new THREE.Vector3(1, 1, 1);
  let glance = 0, glanceT = 3;
  const api = {
    driver: d, codriver: c, rimR: R, view: 'chase',
    // gloves: { left, right } world positions of the VR hands on the rim (null = rim at 9 and 3)
    update(dt, veh, gloves) {
      sw.updateMatrixWorld(true);
      if (d) {
        L.set(R, 0, 0).applyMatrix4(sw.matrixWorld); Rt.set(-R, 0, 0).applyMatrix4(sw.matrixWorld);
        C.setFromMatrixPosition(sw.matrixWorld); Nn.set(0, 0, 1).applyQuaternion(sw.getWorldQuaternion(q));
        d.setHands(gloves?.left || L, gloves?.right || Rt, { center: C, normal: Nn });
        // eyes on the road: 20-35 m ahead, into the turn
        const f = veh.forward || look.set(0, 0, 1).applyQuaternion(veh.q);
        look.copy(veh.p).addScaledVector(f, 22 + Math.min(14, Math.abs(veh.speed) * 0.3));
        const lft = new THREE.Vector3(1, 0, 0).applyQuaternion(veh.q); look.addScaledVector(lft, veh.steer / 0.6 * 9); look.y += 0.4;
        d.lookAt(look); d.update(dt);
      }
      if (c) {
        glanceT -= dt; if (glanceT < 0) { glance = glance ? 0 : 1; glanceT = glance ? 0.8 + Math.random() * 0.8 : 2.5 + Math.random() * 4; }
        if (glance) { const f = look.set(0, 0, 1).applyQuaternion(veh.q).multiplyScalar(30).add(veh.p); c.lookAt(f); } else c.lookAt(null);
        c.update(dt);
      }
      // hide the head of the seat the camera is in (cockpit / VR); the Head bone scale is not animated
      const inCar = this.view === 'cockpit', camLeft = eye.x > 0;
      for (const [x, left] of [[d, true], [c, false]]) { const h = head(x); if (h) h.scale.copy(inCar && left === camLeft ? tiny : one); }
    },
  };
  return api;
}
