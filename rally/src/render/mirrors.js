// Working mirrors: both door mirrors and the rear-view mirror show the road behind the car.
// One shared low-resolution render target (256 x 128 on Quest, 512 x 256 on PC) is drawn from one
// rear-facing camera on the car's roof (the car itself hidden, so the near plane needs no tricks);
// each mirror glass samples its own window of that image, mirrored left / right, sized by the angle
// the glass covers from the driver's eye (the passenger-side mirror is convex: a wider view). Cost
// control: every 3rd frame on Quest (every 8th outside the cockpit, where the glass is barely seen),
// no shadow-map pass, vegetation from the far impostor tier only (the near tiers are frustum-culled
// for the main camera, so behind the car they would be holes), on Quest trees within 120 m and the
// view to 260 m, no post-processing, and the main pass's shader variants (see the constructor).
// The glass positions are measured from the car model (CARS[id].mirrors in src/car/carModel.js).
import * as THREE from 'three';
import { mirrorParts, mirrorBody } from '../car/mirrorbody.js';
import { IMPREF } from './veg.js';

const HFOV = 56;                     // degrees: covers the passenger mirror's outward view
const _ref = new THREE.Vector3();
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;

export class Mirrors {
  constructor(renderer, scene, car, q, veg) {
    Object.assign(this, { renderer, scene, car, veg, frame: 0, glass: [] });
    const spec = car.mirrors; if (!spec?.length) return;
    const quest = /quest/i.test(q.name || ''), w = quest ? 256 : 512;
    this.every = quest ? 3 : 1;
    // Shader variants: three draws into a plain render target linear and without tone mapping, so every material
    // the mirror met first compiled a second program mid-drive (up to 200 ms on Quest). Without post (Quest) the
    // main pass draws to the screen / XR target tone-mapped and sRGB-encoded; flagging the mirror target like an XR
    // target gives its draws exactly those program parameters (shared programs, nothing new to compile). Its texture
    // is stored as plain RGBA8 (no hardware sRGB), so the glass shows the encoded, tone-mapped image as it is.
    // With post (PC) the main pass itself draws linear into a half-float target, which the mirror already matches.
    this.shared = !q.post;
    this.rt = new THREE.WebGLRenderTarget(w, w / 2, { type: this.shared ? THREE.UnsignedByteType : THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    if (this.shared) { this.rt.isXRRenderTarget = true; this.rt.texture.colorSpace = renderer.outputColorSpace; this.rt.texture.internalFormat = 'RGBA8'; }
    const vfov = 2 * Math.atan(Math.tan(HFOV * Math.PI / 360) / 2) * 180 / Math.PI;
    const cam = this.cam = new THREE.PerspectiveCamera(vfov, 2, 0.3, Math.min(q.view || 600, quest ? 260 : 600));   // Quest: fog hides the rest at mirror size
    cam.position.set(0, spec.camY ?? 1.42, spec.camZ ?? -0.6); cam.rotation.set(-0.035, 0, 0);   // roof, looking back (a camera looks along its -z: the car's rear), slightly down
    car.model.add(cam);
    // the glass: reflectance ~80 %, unlit (the image is already lit), tone-mapped with the frame
    const mat = new THREE.MeshBasicMaterial({ map: this.rt.texture, color: 0xcccccc, fog: false });
    if (this.shared) {   // the image is already tone-mapped and encoded: pass it through (0xe6 on encoded values ~ 80 % linear)
      mat.color.setHex(0xe6e6e6, THREE.LinearSRGBColorSpace); mat.toneMapped = false;
      mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <colorspace_fragment>', ''); };
      mat.customProgramCacheKey = () => 'mirrorRaw';
    }
    const eye = car.eye.clone().sub(car.model.position);   // the driver's eye in the model frame
    const tx = Math.tan(HFOV * Math.PI / 360), ty = tx / 2;
    const parts = mirrorParts(car.model, spec);   // glasses and bodies in the model frame (src/car/mirrorbody.js)
    this.body = mirrorBody(parts); car.model.add(this.body);
    parts.forEach((p, i) => {
      const m = spec[i], c = p.c, toEye = eye.clone().sub(c), dist = toEye.length();
      // the glass is set (as a driver sets it) so the eye sees along m.aim = [yaw, pitch] degrees from
      // straight back (yaw > 0 = to the car's left): its normal bisects the eye and that direction
      const [ay, ap] = (m.aim || [0, 0]).map(a => a * Math.PI / 180);
      const want = new THREE.Vector3(Math.sin(ay) * Math.cos(ap), Math.sin(ap), -Math.cos(ay) * Math.cos(ap));
      const toE = toEye.normalize(), n = toE.clone().add(want).normalize();
      // what the eye sees in the glass: the eye ray reflected about the glass normal (yaw > 0 = to
      // the car's left, pitch > 0 = up), and the angle the glass covers (convex glass: wider)
      const d = toE.negate(), rf = d.sub(n.clone().multiplyScalar(2 * d.dot(n)));
      const yaw = Math.atan2(rf.x, -rf.z), pitch = Math.atan2(rf.y, Math.hypot(rf.x, rf.z));
      const k = 1 + 2 * (m.convex || 0) * dist, halfW = Math.atan(p.w / 2 / dist) * k, halfH = Math.atan(p.h / 2 / dist) * k;
      // image u grows toward the car's left (the camera looks backward), as the glass's own does
      const uL = 0.5 + Math.tan(yaw + halfW) / (2 * tx), uR = 0.5 + Math.tan(yaw - halfW) / (2 * tx);
      const vB = 0.5 + Math.tan(pitch - halfH + 0.035) / (2 * ty), vT = 0.5 + Math.tan(pitch + halfH + 0.035) / (2 * ty);   // + the camera's down tilt
      const uv = p.geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) { const s = 0.5 + uv.getX(i) / p.w, t = 0.5 + uv.getY(i) / p.h; uv.setXY(i, clamp01(uR + (uL - uR) * s), clamp01(vB + (vT - vB) * t)); }
      const mesh = new THREE.Mesh(p.geo, mat); mesh.name = 'mirror-' + m.name;
      car.model.add(mesh); this.glass.push(mesh);
    });
    this.near = null; this.far = new THREE.Vector3(1e9, quest ? 120 : 0, 0);   // Quest: mirror trees within 120 m only (~3 px beyond)
  }
  // the near vegetation tiers (hidden while the mirror image is drawn); collected once the pool is built
  nearMeshes() {
    if (this.near) return this.near;
    const out = [], kinds = this.veg?.kinds || [];
    for (const K of kinds) if (K) for (const b of K.bands) if (b.near) for (const m of b.meshes) if (m) out.push(m);
    if (out.length) this.near = out;
    return out;
  }
  update(inCabin) {
    if (!this.rt) return;
    const every = inCabin ? this.every : 8;
    if ((this.frame++ % every) !== 0) return;
    const r = this.renderer, sm = r.shadowMap, xrOn = r.xr.enabled, auto = sm.autoUpdate, need = sm.needsUpdate, prevRT = r.getRenderTarget();
    const near = this.nearMeshes(), vis = this._vis || (this._vis = []);
    for (let i = 0; i < near.length; i++) { vis[i] = near[i].visible; near[i].visible = false; }
    _ref.copy(IMPREF.value); IMPREF.value.copy(this.far);        // the impostor tier draws every tree
    this.car.root.visible = false;
    r.xr.enabled = false; sm.autoUpdate = false; sm.needsUpdate = false;
    r.setRenderTarget(this.rt); r.clear();
    r.render(this.scene, this.cam);
    r.setRenderTarget(prevRT); r.xr.enabled = xrOn; sm.autoUpdate = auto; sm.needsUpdate = need;
    this.car.root.visible = true; IMPREF.value.copy(_ref);
    for (let i = 0; i < near.length; i++) near[i].visible = vis[i];
  }
  dispose() { this.rt?.dispose(); for (const g of this.glass) { g.geometry.dispose(); g.removeFromParent(); } this.body?.geometry.dispose(); this.body?.removeFromParent(); this.cam?.removeFromParent(); }
}
