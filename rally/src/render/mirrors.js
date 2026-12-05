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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
    for (const m of spec) {
      const c = new THREE.Vector3(...m.c), toEye = eye.clone().sub(c), dist = toEye.length();
      // the glass is set (as a driver sets it) so the eye sees along m.aim = [yaw, pitch] degrees from
      // straight back (yaw > 0 = to the car's left): its normal bisects the eye and that direction
      const [ay, ap] = (m.aim || [0, 0]).map(a => a * Math.PI / 180);
      const want = new THREE.Vector3(Math.sin(ay) * Math.cos(ap), Math.sin(ap), -Math.cos(ay) * Math.cos(ap));
      const toE = toEye.normalize(), n = toE.clone().add(want).normalize();
      // what the eye sees in the glass: the eye ray reflected about the glass normal (yaw > 0 = to
      // the car's left, pitch > 0 = up), and the angle the glass covers (convex glass: 1.7 x wider)
      const d = toE.negate(), rf = d.sub(n.clone().multiplyScalar(2 * d.dot(n)));
      const yaw = Math.atan2(rf.x, -rf.z), pitch = Math.atan2(rf.y, Math.hypot(rf.x, rf.z));
      const k = m.convex ? 1.7 : 1, halfW = Math.atan(m.w / 2 / dist) * k, halfH = Math.atan(m.h / 2 / dist) * k;
      // image u grows toward the car's left (the camera looks backward); the mirror's own u grows to
      // the driver's right: u runs from the image's car-left edge to its car-right edge (the flip)
      const uL = 0.5 + Math.tan(yaw + halfW) / (2 * tx), uR = 0.5 + Math.tan(yaw - halfW) / (2 * tx);
      const vB = 0.5 + Math.tan(pitch - halfH + 0.035) / (2 * ty), vT = 0.5 + Math.tan(pitch + halfH + 0.035) / (2 * ty);   // + the camera's down tilt
      const geo = roundedGlass(m.w, m.h, m.r ?? Math.min(m.w, m.h) * 0.3), uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) { const s = uv.getX(i), t = uv.getY(i); uv.setXY(i, clamp01(uL + (uR - uL) * s), clamp01(vB + (vT - vB) * t)); }
      const mesh = new THREE.Mesh(geo, mat); mesh.name = 'mirror-' + m.name; mesh.position.copy(c);
      mesh.lookAt(c.clone().add(n)); mesh.matrixAutoUpdate = true; mesh.castShadow = false; mesh.receiveShadow = false;
      if (m.housing) {   // rear-view mirror body and its stem to the roof (one draw call), behind the glass
        const box = new THREE.BoxGeometry(m.w + 0.014, m.h + 0.014, 0.024).translate(0, 0, -0.0125);
        const stem = new THREE.BoxGeometry(0.018, 0.06, 0.018).translate(0, m.h / 2 + 0.03, -0.03);
        const body = new THREE.Mesh(mergeGeometries([box, stem]), new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.6, metalness: 0 }));
        body.name = 'mirror-housing'; body.castShadow = false; mesh.add(body);
      }
      car.model.add(mesh); this.glass.push(mesh);
    }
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
  dispose() { this.rt?.dispose(); for (const g of this.glass) { g.geometry.dispose(); g.removeFromParent(); } this.cam?.removeFromParent(); }
}

// rounded-rectangle glass in the xy plane (facing +z), uv 0..1 over its bounds
function roundedGlass(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(s, 4), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x) / w, (p.getY(i) - y) / h);
  return g;
}
