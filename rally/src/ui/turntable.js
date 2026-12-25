// Car screen turntable (pre-race flow, src/ui/flow.js): the real car GLB slowly turning on a lit podium.
// Its own small renderer and scene, lit by the physical sky (src/render/sky.js makeSky: the same sky
// model the stage uses, here as the image-based light only) plus a key light with a soft shadow and the
// car's contact shadow. Drag to orbit, wheel / pinch to zoom, the camera drifts gently on its own.
// Live customisation: paint colour and finish, rim colour (applyLook, also used by main.js on the stage
// car), ride height (body height), camber (wheel tilt), tyre compound (tyre look).
// dispose() frees everything (renderer, context, geometry, textures) before the stage loads.
import * as THREE from 'three';
import { buildCar, CARS } from '../car/carModel.js';
import { garageGlass } from '../car/mirrorbody.js';
import { CAR, ROADCAR, useCar } from '../car/vehicle.js';
import { makeSky } from '../render/sky.js';
import { LOOK, makeContactShadow } from '../render/look.js';
import { BIOMES } from '../gen/world.js';
import { U } from '../render/materials.js';

const DEG = Math.PI / 180;
export const CAMBER_SHOW = 2.5;   // camber is drawn 2.5x on the turntable so a few degrees read at a glance (the menu says so)
// Paint finishes: clear-coat physical paint (src/car/carModel.js) with different roughness / metal flake.
export const FINISHES = {
  gloss:    { label: 'Gloss', roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035 },
  metallic: { label: 'Metallic', roughness: 0.38, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.05 },
  satin:    { label: 'Satin', roughness: 0.55, metalness: 0.1, clearcoat: 0.35, clearcoatRoughness: 0.4 },
  matte:    { label: 'Matte', roughness: 0.85, metalness: 0, clearcoat: 0, clearcoatRoughness: 1 },
};
// Tyre look per compound: tread rubber colour / sheen (slicks and wets read darker and shinier, studs lighter)
const TYRE_LOOK = {
  gravelSoft: { c: 0x0b0b0b, r: 0.92 }, gravelHard: { c: 0x151515, r: 0.95 }, tarmacSoft: { c: 0x050505, r: 0.5 },
  tarmacHard: { c: 0x080808, r: 0.62 }, wet: { c: 0x06080b, r: 0.42 }, mud: { c: 0x18130e, r: 0.97 }, snowStuds: { c: 0x222324, r: 0.7, m: 0.35 },
};
export const DEFAULT_LOOK = { paint: '#ffffff', finish: 'gloss', rim: '', livery: true };

// The car's own materials, found by name (carModel.js keeps the GLB's material names).
function carMats(car) {
  const out = { paint: new Set(), tyre: null, rim: null, ims: [] };
  car.root.traverse(o => {
    if (!o.isMesh) return;
    if (o.material?.name === 'paint') out.paint.add(o.material);
    if (o.isInstancedMesh && o.userData.ownShadow && o.visible !== false && o.name !== 'shadow-tyres') out.ims.push(o);
  });
  // instanced wheel parts are created tyre, rim, disc (when each is a single mesh per wheel)
  const [t, r] = out.ims; out.tyre = t?.material || null;
  out.rim = r && r.material !== out.tyre ? r.material : null;   // the Rally Car has one wheel atlas (no separate rim)
  return out;
}
// Paint colour (multiplies the livery, or replaces it: livery false), finish, rim colour. Remembers the
// originals so it can be applied again with other values.
export function applyLook(car, look = {}, own = true) {   // own: the car this player drives (another player's is not what the road under this one mirrors)
  const L = { ...DEFAULT_LOOK, ...look }, M = car._lookMats || (car._lookMats = carMats(car)), F = FINISHES[L.finish] || FINISHES.gloss;
  for (const m of M.paint) {
    m.userData.map0 ??= m.map;
    m.color.set(car.ownPaint && L.paint === DEFAULT_LOOK.paint ? car.ownPaint : L.paint);   // a road car leaves the works in its own colour m.map = L.livery === false ? null : m.userData.map0;
    m.roughness = F.roughness; m.metalness = F.metalness; m.clearcoat = F.clearcoat; m.clearcoatRoughness = F.clearcoatRoughness; m.needsUpdate = true;
  }
  if (own && M.paint.length) { const c = M.paint[0].color, k = L.livery === false ? [0.8, 0.8, 0.8] : [0.36, 0.45, 0.33]; U.uCarC.value.set(c.r * k[0], c.g * k[1], c.b * k[2]); }   // what the wet road mirrors of it (materials.js roadIBL)
  if (M.rim) { M.rim.userData.c0 ??= M.rim.color.getHex(); if (L.rim) M.rim.color.set(L.rim); else M.rim.color.setHex(M.rim.userData.c0); }
  return !!M.rim;
}
export const hasRimColour = car => !!(car._lookMats || (car._lookMats = carMats(car))).rim;

export class Turntable {
  constructor(host) {
    this.host = host; this.alive = true; this.running = false;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(1.5, globalThis.devicePixelRatio || 1)); r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.className = 'tt-canvas'; r.domElement.setAttribute('aria-label', 'Car preview: drag to turn, scroll or pinch to zoom');
    host.appendChild(r.domElement);
    const s = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
    // studio sky: a high sun from the front left (the key light), the physical sky as the IBL
    LOOK.sunDir.set(-0.55, 0.62, 0.56).normalize();
    const sky = makeSky(s, r, BIOMES.forest, 'clear', { texQ: 'hi', fog: 1 }, 'desert');
    s.remove(sky.dome); sky.dome.geometry.dispose(); sky.dome.material.dispose(); s.fog = null;
    s.background = new THREE.Color(0x07090c); s.environmentIntensity = 0.9;
    r.toneMappingExposure = (Math.PI / 3.2) * 1.15 * Math.pow(3.2 / Math.max(0.2, sky.eTotal), 0.62) * 1.05;
    const sun = this.sun = sky.sun; sun.intensity *= 0.85; sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 30 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
    sun.position.copy(LOOK.sunDir).multiplyScalar(12); sun.target.position.set(0, 0, 0);
    // rim light from behind (accent edge on the roof line)
    const rim = new THREE.DirectionalLight(0xffd9a0, sun.intensity * 0.35); rim.position.set(4, 3, -6); s.add(rim);
    // podium: a dark disc with a lit amber edge on a floor that fades into the background
    this.spin = new THREE.Group(); s.add(this.spin);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.15, 0.14, 96, 1), new THREE.MeshStandardMaterial({ color: 0x1a1f25, roughness: 0.42, metalness: 0.4 }));
    ped.position.y = -0.07; ped.receiveShadow = true; this.spin.add(ped);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.018, 8, 160), new THREE.MeshBasicMaterial({ color: 0xffc21a, toneMapped: false }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.002; this.spin.add(ring);
    const ticks = new THREE.Mesh(new THREE.RingGeometry(2.86, 2.9, 96, 1), new THREE.MeshBasicMaterial({ color: 0x3a4652, toneMapped: false }));
    ticks.rotation.x = -Math.PI / 2; ticks.position.y = 0.001; this.spin.add(ticks);
    const fc = document.createElement('canvas'); fc.width = fc.height = 256; const fx = fc.getContext('2d');
    const g = fx.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, '#1b232cff'); g.addColorStop(0.45, '#10161cff'); g.addColorStop(1, '#07090c00');
    fx.fillStyle = g; fx.fillRect(0, 0, 256, 256); const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, toneMapped: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.14; floor.renderOrder = -1; s.add(floor);
    // orbit state: yaw / pitch / distance, eased toward targets; the turntable turns on its own
    this.o = { yaw: 0.65, pitch: 0.2, dist: 8.6, ty: 0.55 }; this.t = { ...this.o }; this.auto = 0; this.idle = 0; this.clock = 0;
    this.setup = { rideH: 0, camberF: -1.2, camberR: -0.8, tyre: 'gravelSoft' }; this.look = { ...DEFAULT_LOOK };
    this._input();
    this._resize = () => this.resize(); addEventListener('resize', this._resize); this.resize();
    this._loop = () => { if (!this.alive) return; if (this.running) this._frame(); this.raf = requestAnimationFrame(this._loop); };
    this.raf = requestAnimationFrame(this._loop);
  }
  resize() {
    const w = this.host.clientWidth || 640, h = this.host.clientHeight || 400;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.o.distMin = w / h < 1.2 ? 7.5 : 4.2;
  }
  // car id from CARS; resolves when it is on the podium
  async setCar(id) {
    if (this.carId === id && this.car) return this.car;
    this.carId = id; const tok = this.tok = (this.tok || 0) + 1;
    useCar(id); const car = await buildCar('1977', { id: CARS[id] ? id : undefined, crew: false, shadowProxy: false });
    if (!this.alive || tok !== this.tok) return null;
    if (this.car) { this.spin.remove(this.car.root); }
    garageGlass(car.model, car.mirrors);   // (the stage's mirrors, src/render/mirrors.js, need its rear view)
    this.car = car; car.setView?.('pre'); car.setDirt?.(0.04);   // showroom clean (the stage starts dusty)
    car.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const cs = this.contact = makeContactShadow(); car.root.add(cs);
    // a resting stand-in for the vehicle state (car.sync places the wheels and the instanced tyres / rims)
    const V = v => new THREE.Vector3(...v);
    this.fake = { p: new THREE.Vector3(), q: new THREE.Quaternion(), steer: 0, speed: 0, gear: 1, auto: true, clutch: 1, rpm: 900, in: { throttle: 0, brake: 0, handbrake: 0, clutch: 1 },
      wheels: [0, 1, 2, 3].map(i => ({ mount: V([(i % 2 === 0 ? 1 : -1) * CAR.track / 2, CAR.wheelR - CAR.cogH, i < 2 ? CAR.front : -CAR.rear]), L: 0, angle: 0, spin: 0, contact: true, surf: 'gravel' })) };
    this.spin.add(car.root);
    applyLook(car, this.look); this._pose(); this.running = true;
    return car;
  }
  setLook(look) { this.look = { ...this.look, ...look }; if (this.car) applyLook(this.car, this.look); }
  // live setup: rideH (mm), camberF / camberR (deg), tyre (compound id)
  setSetup(s) { Object.assign(this.setup, s); if (this.car) this._pose(); }
  // camera presets the controls ask for while they change something: 'side' (ride height), 'front'
  // (camber), 'wheel' (tyres, rims), 'hero' (default)
  focus(view) {
    const V = { hero: { yaw: 0.65, pitch: 0.2, dist: 8.6, ty: 0.55 }, side: { yaw: Math.PI / 2, pitch: 0.06, dist: 7.2, ty: 0.45 }, front: { yaw: 0.02, pitch: 0.05, dist: 6.4, ty: 0.45 }, camber: { yaw: 0.55, pitch: 0.02, dist: 5.6, ty: 0.4 }, wheel: { yaw: 0.95, pitch: 0.12, dist: 4.8, ty: 0.35 } }[view] || null;
    if (!V) return; Object.assign(this.t, V); this.t.yaw -= this.spin.rotation.y; this.idle = 0; this.held = view !== 'hero';
  }
  _pose() {
    const car = this.car, S = ROADCAR ? { rideH: 0, camberF: -.4, camberR: -.8 } : this.setup, rh = (+S.rideH || 0) / 1000;
    this.fake.p.set(0, CAR.cogH + rh, 0);   // sync() places the root at the stand-in's position
    for (const w of this.fake.wheels) w.L = rh;
    car.sync(this.fake);
    // camber: tilt each wheel about its own forward axis (negative camber: the top leans in). The
    // instanced tyres / rims were written by sync from the untilted wheel; turn them the same way.
    const M = car._lookMats || (car._lookMats = carMats(car)), W = new THREE.Matrix4(), Wi = new THREE.Matrix4(), R = new THREE.Matrix4(), T = new THREE.Matrix4(), m = new THREE.Matrix4();
    car.wheels.forEach((w, i) => {
      const c = (i < 2 ? +S.camberF : +S.camberR) || 0, side = i % 2 === 0 ? 1 : -1, a = -c * CAMBER_SHOW * DEG * side;
      w.rotation.z = 0; w.updateMatrix(); W.copy(w.matrix); Wi.copy(W).invert(); R.makeRotationZ(a); T.multiplyMatrices(W, R).multiply(Wi);
      for (const im of M.ims) { im.getMatrixAt(i, m); im.setMatrixAt(i, m.premultiply(T)); im.instanceMatrix.needsUpdate = true; }
      w.rotation.z = a;
    });
    if (ROADCAR) { this.contact.position.set(0, -CAR.cogH + 0.012, 0); return; }
    const tl = TYRE_LOOK[S.tyre] || TYRE_LOOK.gravelSoft;
    if (M.tyre && M.tyre !== M.rim && this.carId === 'fabia') { M.tyre.color.setHex(tl.c); M.tyre.roughness = tl.r; M.tyre.metalness = tl.m || 0; }
    this.contact.position.set(0, -CAR.cogH - rh + 0.012, 0);
  }
  _input() {
    const el = this.renderer.domElement, pts = new Map(); let pinch = 0;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.idle = 0; this.held = false; });
    el.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY; const d1 = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) this.zoom(d0 / Math.max(1, d1)); pinch = 1; return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      this.t.yaw -= dx * 0.008; this.t.pitch = Math.max(0.02, Math.min(0.9, this.t.pitch + dy * 0.005)); this.idle = 0;
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  }
  zoom(k) { this.t.dist = Math.max(this.o.distMin || 4.2, Math.min(13, this.t.dist * k)); this.idle = 0; }
  orbit(dyaw, dpitch = 0) { this.t.yaw += dyaw; this.t.pitch = Math.max(0.02, Math.min(0.9, this.t.pitch + dpitch)); this.idle = 0; this.held = false; }
  _frame() {
    const now = performance.now(), dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016); this.last = now; this.clock += dt; this.idle += dt;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // the podium turns slowly unless the player is looking at something (drag, a focused view)
    if (!this.held && this.idle > 1.5 && !reduce) this.spin.rotation.y += dt * 0.16;
    if (this.held && this.idle > 6) { this.held = false; }   // a focused view lets go after a while
    const k = 1 - Math.exp(-dt * 4.5);
    for (const key of ['yaw', 'pitch', 'dist', 'ty']) this.o[key] += (this.t[key] - this.o[key]) * k;
    const drift = reduce ? 0 : 1, yaw = this.o.yaw + Math.sin(this.clock * 0.23) * 0.05 * drift, pitch = this.o.pitch + Math.sin(this.clock * 0.31 + 1) * 0.025 * drift;
    const c = this.camera, d = this.o.dist;
    c.position.set(Math.sin(yaw) * Math.cos(pitch) * d, this.o.ty + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
    c.lookAt(0, this.o.ty, 0);
    this.renderer.render(this.scene, c);
  }
  // a picture of the car (Drive summary): rendered and read in the same task, so no preserved buffer is needed
  snapshot() {
    const o = { ...this.o }, t = { ...this.t };
    try { Object.assign(this.o, { yaw: 0.65 - this.spin.rotation.y, pitch: 0.2, dist: 8.6, ty: 0.55 }); Object.assign(this.t, this.o); this._frame(); return this.renderer.domElement.toDataURL('image/webp', 0.85); }
    catch { return null; } finally { Object.assign(this.o, o); Object.assign(this.t, t); }
  }
  dispose() {
    if (!this.alive) return; this.alive = false; this.running = false; cancelAnimationFrame(this.raf); removeEventListener('resize', this._resize);
    // free every GPU resource the turntable used (the car's GLB geometry and textures stay cached in JS:
    // disposing them here only drops this renderer's copies and listeners; the stage uploads its own)
    const seen = new Set(), free = x => { if (x && !seen.has(x)) { seen.add(x); x.dispose?.(); } };
    this.scene.traverse(o => {
      free(o.geometry);
      for (const m of [o.material].flat()) if (m && !seen.has(m)) { for (const v of Object.values(m)) if (v?.isTexture) free(v); free(m); }
    });
    this.scene.environment?.dispose?.(); this.sun?.shadow?.map?.dispose?.();
    this.renderer.dispose(); this.renderer.forceContextLoss?.(); this.renderer.domElement.remove();
    this.car = null; this.scene = null;
  }
}
