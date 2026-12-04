// Rally driver / co-driver character: the owner's "car racer driver, T pose" (Chenzoss, CC-BY 4.0), auto-rigged
// to the Mixamo skeleton by tools/rig_driver.mjs -> assets/characters/driver_rigged.glb (+ _1 far LOD).
//
//   const d = await loadDriver({ role: 'driver' });     // or 'codriver' (holds an open pacenote book)
//   seatGroup.add(d.root);                               // origin = seat cushion surface under the hips, faces +Z
//   d.setHands(leftWorld, rightWorld, { center, normal });   // keep the hands on the wheel rim (null = clip pose)
//   d.lookAt(worldPoint);                                // head turns toward a point (null = straight ahead)
//   d.update(dt);                                        // every frame, after the car / wheel moved
//
// The baked clips 'Drive' (hands at 9 and 3 on a 0.175 m wheel, right foot on the throttle) and 'CoDriver'
// (sitting, reading the book in both hands) are seated poses with a slow breath. Any clip of
// assets/characters/anim_library.glb plays on this rig too (same bone names): pass it through adaptClip().
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { twoBoneIK, setWorldQuat, handQuat } from './ik.js';

const BASE = new URL('../../assets/characters/', import.meta.url).href;
// Defaults in the pose space (metres, origin on the seat, +Z forward); the GLB's asset.extras.poseRef overrides.
export const POSE_REF = {
  Drive: { wheelCenter: [0, 0.455, 0.306], wheelRadius: 0.175, wheelTilt: 0.42, hips: [0, 0.16, 0] },
  CoDriver: { bookCenter: [0, 0.396, 0.237], bookTilt: 0.85, bookSize: [0.3, 0.2, 0.012], hips: [0, 0.161, 0] },
};
const LIB_HIPS_Y = 0.961;   // anim_library.glb rest hips height

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

// a pacenote book: two pages open in a shallow V on a dark spiral-bound cover (built in code, 0.3 x 0.2 m)
function makeBook([w, h, t]) {
  const g = new THREE.Group(); g.name = 'pacenote-book';
  const cover = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.7 });
  const c = document.createElement?.('canvas');
  let pageMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.95 });
  if (c) {   // ruled lines and handwritten-looking strokes, so it reads as a notebook
    c.width = 256; c.height = 192; const x = c.getContext('2d');
    x.fillStyle = '#f3f0e7'; x.fillRect(0, 0, 256, 192); x.strokeStyle = '#9bb3c9'; x.lineWidth = 1;
    for (let y = 18; y < 192; y += 14) { x.beginPath(); x.moveTo(6, y); x.lineTo(250, y); x.stroke(); }
    x.strokeStyle = '#223'; x.lineWidth = 1.6;
    for (let y = 16; y < 186; y += 14) { let px = 10 + Math.random() * 6; const end = 40 + Math.random() * 200; x.beginPath(); x.moveTo(px, y); while (px < end) { px += 3 + Math.random() * 5; x.lineTo(px, y - 2 - Math.random() * 6); } x.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; pageMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  }
  for (const s of [-1, 1]) {
    const half = new THREE.Group(); half.rotation.y = s * 0.08;   // pages slightly V around the spine
    const back = new THREE.Mesh(new THREE.BoxGeometry(w / 2, h, t * 0.3), cover); back.position.set(s * w / 4, 0, -t * 0.35);
    const page = new THREE.Mesh(new THREE.BoxGeometry(w / 2 - 0.006, h - 0.008, t * 0.6), pageMat); page.position.set(s * w / 4, 0, t * 0.1);
    half.add(back, page); g.add(half);
  }
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, h, 8), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.8, roughness: 0.35 }));
  g.add(spine);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// library clips: same bone names; scale the Hips translation to this body's proportions
export function adaptClip(clip, hipsRestY) {
  const c = clip.clone(), k = hipsRestY / LIB_HIPS_Y;
  for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= k;
  return c;
}

export async function loadDriver({ role = 'driver', lod = 0, url } = {}) {
  const gltf = await new GLTFLoader().loadAsync(url || BASE + (lod ? 'driver_rigged_1.glb' : 'driver_rigged.glb'));
  const ref = { ...POSE_REF, ...(gltf.asset?.extras?.poseRef || {}) };
  const model = gltf.scene, root = new THREE.Group(); root.name = 'driver-' + role; root.add(model);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  const bone = n => model.getObjectByName('mixamorig' + n);
  const B = { hips: bone('Hips'), neck: bone('Neck'), head: bone('Head') };
  for (const S of ['Left', 'Right']) B[S] = { arm: bone(S + 'Arm'), fore: bone(S + 'ForeArm'), hand: bone(S + 'Hand') };
  const hipsRestY = B.hips.position.y;
  const mixer = new THREE.AnimationMixer(model), clips = Object.fromEntries(gltf.animations.map(a => [a.name, a]));
  let action = null, pose = null;
  const setPose = name => {
    const clip = clips[name]; if (!clip) throw new Error('driver: no clip ' + name);
    const next = mixer.clipAction(clip); next.reset().play();
    if (action && action !== next) action.crossFadeTo(next, 0.4, false);
    action = next; pose = name; book.visible = name === 'CoDriver';
  };
  // pacenote book, fixed in the pose space where the CoDriver clip holds it
  const book = makeBook(ref.CoDriver.bookSize);
  book.position.fromArray(ref.CoDriver.bookCenter); book.rotation.x = -(Math.PI / 2 + ref.CoDriver.bookTilt);   // pages (local +Z) toward the eyes book.visible = false;
  root.add(book);

  const hands = { Left: null, Right: null }, wheel = { center: new THREE.Vector3(), normal: new THREE.Vector3(), has: false };
  let look = null, lookW = 0;
  const yaw = { v: 0, p: 0 };
  const api = {
    root, model, mixer, clips, book, poseRef: ref, hipsRestY,
    get pose() { return pose; },
    setPose,
    // play any library clip (e.g. from anim_library.glb) on this rig
    playClip(clip, { loop = true, fade = 0.4 } = {}) {
      const a = mixer.clipAction(adaptClip(clip, hipsRestY)); a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop; a.play();
      if (action && action !== a) action.crossFadeTo(a, fade, false); action = a; pose = clip.name; book.visible = false; return a;
    },
    // world targets on the rim (Vector3 or null); opts.center / opts.normal (wheel axis, away from the driver) orient the grip
    setHands(left, right, opts = {}) {
      hands.Left = left ? (hands.Left || new THREE.Vector3()).copy(left) : null;
      hands.Right = right ? (hands.Right || new THREE.Vector3()).copy(right) : null;
      wheel.has = !!(opts.center && opts.normal);
      if (wheel.has) { wheel.center.copy(opts.center); wheel.normal.copy(opts.normal).normalize(); }
    },
    // the default rim point at a clock angle (rad, 0 = 12 o'clock, +pi/2 = 9 o'clock on the driver's left) in world space
    rimPoint(angle, steer = 0, out = new THREE.Vector3()) {
      const d = ref.Drive, t = d.wheelTilt, a = angle + steer;
      out.set(Math.sin(a) * d.wheelRadius, Math.cos(a) * d.wheelRadius * Math.cos(t), -Math.cos(a) * d.wheelRadius * Math.sin(t)).add(_v.fromArray(d.wheelCenter));
      return root.localToWorld(out);
    },
    wheelFrame() {   // default wheel centre + axis in world space (for setHands opts)
      const d = ref.Drive, t = d.wheelTilt;
      return { center: root.localToWorld(new THREE.Vector3().fromArray(d.wheelCenter)), normal: new THREE.Vector3(0, Math.sin(t), Math.cos(t)).applyQuaternion(root.getWorldQuaternion(_q)) };
    },
    lookAt(p) { look = p ? (look || new THREE.Vector3()).copy(p) : null; },
    update(dt) {
      mixer.update(dt);
      root.updateMatrixWorld(true);
      const rq = root.getWorldQuaternion(_rq);
      for (const S of ['Left', 'Right']) {
        const tgt = hands[S]; if (!tgt) continue;
        const side = S === 'Left' ? 1 : -1, b = B[S];
        // grip frame: fingers forward around the rim and in, thumb along the rim toward 12 o'clock
        let fingers, thumb;
        if (wheel.has) {
          const radial = _v.subVectors(tgt, wheel.center); radial.addScaledVector(wheel.normal, -radial.dot(wheel.normal)).normalize();
          fingers = wheel.normal.clone().multiplyScalar(0.92).addScaledVector(radial, -0.4).normalize();
          thumb = new THREE.Vector3().crossVectors(wheel.normal, radial).multiplyScalar(side);
        } else {
          fingers = new THREE.Vector3(-side * 0.4, 0.35, 0.85).normalize().applyQuaternion(rq);
          thumb = new THREE.Vector3(0, 1, 0).applyQuaternion(rq);
        }
        const hq = handQuat(side, fingers, thumb);
        const off = new THREE.Vector3(side * 0.095, -0.028, 0).applyQuaternion(hq);   // palm centre relative to the wrist
        const wrist = tgt.clone().sub(off);
        const pole = b.arm.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(side * 0.35, -0.45, -0.2).applyQuaternion(rq));
        twoBoneIK(b.arm, b.fore, b.hand, wrist, pole);
        setWorldQuat(b.hand, hq);
      }
      // head look: yaw / pitch toward the target in the character's frame, clamped, eased
      lookW += ((look ? 1 : 0) - lookW) * Math.min(1, dt * 6);
      if (look) {
        const hp = B.head.getWorldPosition(_w), d = _v.subVectors(look, hp).applyQuaternion(_q.copy(rq).invert());
        yaw.v += (THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -1.2, 1.2) - yaw.v) * Math.min(1, dt * 8);
        yaw.p += (THREE.MathUtils.clamp(Math.atan2(-d.y, Math.hypot(d.x, d.z)), -0.6, 0.7) - yaw.p) * Math.min(1, dt * 8);
      }
      if (lookW > 0.001) {
        for (const [bn, k] of [[B.neck, 0.35], [B.head, 1]]) {
          const target = _q.copy(rq).multiply(_q2.setFromEuler(_e.set(yaw.p * k, yaw.v * k, 0)));
          const cur = bn.getWorldQuaternion(new THREE.Quaternion());
          setWorldQuat(bn, cur.slerp(target, lookW));
        }
      }
    },
  };
  setPose(role === 'codriver' ? 'CoDriver' : 'Drive');
  mixer.update(0);
  return api;
}
