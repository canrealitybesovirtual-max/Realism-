import * as THREE from 'three';
import type { Morph, QualityLevel, Rat, RatId, RatRuntime, RatView } from '../core/types';
import { hash32 } from '../core/rng';
import { Animator, type AnimatorOut } from './animator';
import { RatBody, type RatAssets } from './model';

/** What each quality level can afford. Shell counts apply to the nearest rats in order. */
interface FurSpec {
  shells: readonly number[];
  hairLevel: 0 | 1;
  /** Screen pixels per model metre above which a level of detail is used. */
  lod0: number;
  lod1: number;
  whiskers: number;
  shadow: number;
}
const SPEC: Record<QualityLevel, FurSpec> = {
  low: { shells: [], hairLevel: 1, lod0: 1e9, lod1: 420, whiskers: 700, shadow: 260 },
  medium: { shells: [16, 12, 8, 8], hairLevel: 1, lod0: 1500, lod1: 420, whiskers: 550, shadow: 200 },
  high: { shells: [32, 24, 16, 12, 10, 10, 8, 8], hairLevel: 0, lod0: 1100, lod1: 360, whiskers: 420, shadow: 120 },
  ultra: { shells: [40, 32, 24, 20, 16, 14, 12, 12, 10, 10], hairLevel: 0, lod0: 800, lod1: 300, whiskers: 330, shadow: 0 },
};
/** Hair spacing at the skin when seen close, metres. */
const HAIR = 0.00026;
const size = new THREE.Vector2(), v = new THREE.Vector3(), w = new THREE.Vector3(), camPos = new THREE.Vector3();
const q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere();

/** All live rats: shares out shells and detail between them. */
export class Views {
  private readonly list: View[] = [];
  spec: FurSpec;
  private stamp = 0; private last = 0;
  /** Wall seconds since the last frame: the coat adapts to the camera even while the game is paused. */
  since = 0;
  constructor(
    private readonly assets: RatAssets,
    private readonly renderer: THREE.WebGLRenderer,
    quality: QualityLevel,
    readonly envMap: () => THREE.Texture | null,
  ) {
    this.spec = SPEC[quality];
  }

  create(rat: Rat, morph: Morph): RatView { const o = new View(this, this.assets, rat, morph); this.list.push(o); return o; }
  drop(o: View): void { const i = this.list.indexOf(o); if (i >= 0) this.list.splice(i, 1); }
  setQuality(q: QualityLevel): void { this.spec = SPEC[q]; }

  /** Called by every view each frame; the first call of a frame ranks the rats by how large they stand on screen. */
  begin(o: View, camera: THREE.PerspectiveCamera): void {
    if (o.stamp !== this.stamp) { o.stamp = this.stamp; return; }
    o.stamp = ++this.stamp;
    const now = performance.now(); this.since = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    this.renderer.getDrawingBufferSize(size);
    this.assets.shared.uPix.value = 2 * Math.tan(camera.fov * Math.PI / 360) / (camera.zoom * Math.max(1, size.y));
    camera.updateWorldMatrix(true, false);
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, w4.copy(camera.matrixWorld).invert()));
    camPos.setFromMatrixPosition(camera.matrixWorld);
    for (let i = 0; i < this.list.length; i++) this.list[i]!.measure();
    for (let i = 0; i < this.list.length; i++) this.list[i]!.rank = this.larger(this.list[i]!);
  }

  /** How many rats stand larger on screen than this one. */
  private larger(a: View): number {
    let n = 0;
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i]!;
      if (b !== a && (b.score > a.score || (b.score === a.score && b.order < a.order))) n++;
    }
    return n;
  }

  readonly camera = camPos;
  pixel(): number { return this.assets.shared.uPix.value; }
}
const w4 = new THREE.Matrix4();
let count = 0;
/** One number that changes when a body's proportions or coat condition do (they grow in place, so the object stays the same). */
const signature = (m: Morph): number => m.scale + m.head * 1.7 + m.ears * 2.3 + m.legs * 3.1 + m.tail * 4.7 + m.fur * 5.9 + m.pink * 7.3 + m.grey * 8.9;

const PICK: readonly [string, number][] = [
  ['pelvis', 0.036], ['spine1', 0.038], ['spine3', 0.036], ['spine4', 0.030], ['neck', 0.026],
  ['head', 0.022], ['nose', 0.012], ['tail2', 0.012], ['tail5', 0.007], ['tail8', 0.007],
];

class View implements RatView {
  readonly id: RatId; readonly root: THREE.Object3D;
  stamp = -1; rank = 0; score = 0; readonly order = count++;
  private readonly body: RatBody; private readonly animator: Animator;
  private readonly out: AnimatorOut;
  private morph: Morph; private coat: Rat['coat']; private shape = 0;
  private readonly picks: { bone: THREE.Bone; r: number }[];
  private wait = 0; private skipped: number;
  private inView = true; private away = 1;
  /** Fur grown out 0..1, eased when the budget moves to another rat. */
  private fur = 0; private lodWish = 1;
  private readonly last = new THREE.Vector3(); private readonly speed = new THREE.Vector3(); private fresh = true;
  private hand = 0; private handOn = false; private handR = 0.02;
  private readonly handAt = new THREE.Vector3(); private readonly handDir = new THREE.Vector3(0, 0, -1);
  private ground = 1;

  constructor(private readonly all: Views, assets: RatAssets, rat: Rat, morph: Morph) {
    this.id = rat.id; this.coat = rat.coat; this.morph = morph;
    this.body = new RatBody(assets); this.root = this.body.root; this.root.name = `rat ${rat.id}`; this.root.userData.ratId = rat.id;
    this.animator = new Animator(this.body.bones, assets.rig, hash32(rat.id));
    this.out = { morphs: { blinkL: 0, blinkR: 0, breath: 0, lick: 0 }, root: this.root };
    this.picks = PICK.map(([n, r]) => ({ bone: this.body.bones[n]!, r }));
    this.skipped = this.order % 4;
    this.root.position.fromArray(rat.pos); this.root.scale.setScalar(morph.scale);
    this.dress(rat, morph);
  }

  private dress(rat: Rat, m: Morph): void { this.coat = rat.coat; this.morph = m; this.shape = signature(m); this.body.dress(rat.coat, m); }

  /** Distance to the camera and size on screen, from the last known place. */
  measure(): void {
    const s = this.root.scale.x; v.copy(this.root.position); v.y += 0.04 * s;
    this.away = Math.max(0.03, v.distanceTo(this.all.camera));
    ball.center.copy(v); ball.radius = 0.32 * s; this.inView = frustum.intersectsSphere(ball);
    this.score = s / this.away * (this.inView ? 1 : 0.02);
  }

  update(rt: RatRuntime, alpha: number, dt: number, camera: THREE.Camera, others: (id: RatId) => RatView | null): void {
    this.all.begin(this, camera as THREE.PerspectiveCamera);
    if (rt.rat.coat !== this.coat || signature(rt.morph) !== this.shape) this.dress(rt.rat, rt.morph);
    this.body.eye = camera;
    const s = rt.morph.scale, ppm = s / (this.all.pixel() * this.away);              // screen pixels per model metre

    // Rats that are far, asleep or out of sight are posed less often; the time they miss is made up at once.
    this.wait += dt;
    const mode = rt.body.mode, act = rt.act.id;
    const still = Math.abs(rt.body.speed) < 0.01 && mode !== 'air' && mode !== 'held' && mode !== 'ride';
    const asleep = act === 'sleepCurl' || act === 'sleepPile' || act === 'sleepFlat';
    const every = !this.inView ? (this.away < 0.8 ? 2 : 6) : ppm < 260 ? (still ? 4 : 2) : ppm < 900 && asleep ? 3 : 1;
    if (this.fresh || ++this.skipped >= every) {
      this.skipped = 0;
      const partner = rt.act.partner ? others(rt.act.partner) : null;
      this.animator.update(rt, alpha, Math.min(0.1, this.wait), this.out, partner);
      this.wait = 0;
      this.body.setMorphs(rt.morph, this.out.morphs.blinkL, this.out.morphs.blinkR, this.out.morphs.breath, this.out.morphs.lick ?? 0);
      this.root.updateWorldMatrix(true, true);
    }
    if (this.inView || this.fresh) { this.detail(ppm, Math.max(dt, this.all.since)); this.feel(rt, dt); }
    this.fresh = false;
  }

  private detail(ppm: number, dt: number): void {
    const b = this.body, spec = this.all.spec, u = b.mats.uniforms, m = this.morph;
    // Level of detail with some slack, so a rat on the border does not flicker between two.
    const up = this.lodWish === 0 ? 0.85 : 1, down = this.lodWish <= 1 ? 0.85 : 1;
    const lod = ppm > spec.lod0 * up ? 0 : ppm > spec.lod1 * down ? 1 : 2; this.lodWish = lod;
    const budget = spec.shells[this.rank] ?? 0, tall = u.uFur.value.y * Math.min(1, u.uFur.value.w * 1.4) * ppm;
    const want = budget > 0 && m.fur > 0.03 ? THREE.MathUtils.smoothstep(tall, 1.4, 4.5) : 0;
    this.fur = this.fresh ? want : this.fur + THREE.MathUtils.clamp(want - this.fur, -dt * 2.2, dt * 2.2);
    const on = this.fur > 0.004;
    b.setLevel(on ? Math.min(lod, spec.hairLevel === 0 && this.rank < 3 && ppm > spec.lod0 * 0.5 ? 0 : 1) : lod);
    b.shells.visible = on; u.uFur.value.x = on ? this.fur : 0;
    if (on) { b.shellCount = Math.max(6, Math.min(budget || spec.shells[spec.shells.length - 1]!, Math.ceil(tall * 1.7 / 2) * 2)); }
    u.uSoft.value = 1 - THREE.MathUtils.smoothstep(tall, 4.5, 16);
    // Hairs stay a little over two pixels apart whatever the distance: finer ones would only shimmer.
    const step = Math.max(0, Math.log2(2.3 / ppm / HAIR)), k = Math.floor(step);
    u.uHair.value.x = HAIR * 2 ** k; u.uHair.value.y = step - k;
    b.whiskers.visible = ppm > spec.whiskers; b.skin.castShadow = ppm > spec.shadow || this.away < 1.2;
    const env = this.all.envMap(); if (b.mats.eyes.envMap !== env) { b.mats.eyes.envMap = env; b.mats.eyes.needsUpdate = true; }
  }

  /** Fur answers to movement, gravity and hands. */
  private feel(rt: RatRuntime, dt: number): void {
    const u = this.body.mats.uniforms, p = this.root.position, s = this.root.scale.x;
    q.copy(this.root.quaternion).invert();
    if (this.fresh || dt <= 0) { this.last.copy(p); this.speed.set(0, 0, 0); }
    else {
      v.copy(p).sub(this.last).multiplyScalar(1 / dt);
      if (v.lengthSq() > 9) v.set(0, 0, 0);
      this.speed.lerp(v, 1 - Math.exp(-dt * 9));
      this.last.copy(p);
    }
    const sway = u.uSway.value.copy(this.speed).multiplyScalar(-0.34).applyQuaternion(q); if (sway.length() > 0.55) sway.setLength(0.55);
    sway.add(w.set(0, -0.16, 0).applyQuaternion(q));
    const g = rt.body.mode === 'ground' || rt.body.mode === 'climb' || rt.body.mode === 'wheel' ? 1 : 0.3;
    this.ground += (g - this.ground) * Math.min(1, dt * 6);
    u.uGround.value = this.ground;
    this.hand += ((this.handOn ? 1 : 0) - this.hand) * (1 - Math.exp(-dt * (this.handOn ? 14 : 3)));
    if (this.hand < 0.003) this.hand = 0;
    if (this.hand > 0) {
      v.copy(this.handAt).sub(p).applyQuaternion(q).multiplyScalar(1 / s); u.uTouch.value.set(v.x, v.y, v.z, Math.max(0.004, this.handR / s));
      w.copy(this.handDir).applyQuaternion(q); u.uTouchDir.value.set(w.x, w.y, w.z, this.hand);
    } else u.uTouchDir.value.w = 0;
  }

  touch(p: THREE.Vector3 | null, radius: number, dir: THREE.Vector3 | null): void {
    this.handOn = !!p; if (!p) return;
    this.handAt.copy(p); this.handR = radius;
    if (dir && dir.lengthSq() > 1e-8) this.handDir.lerp(v.copy(dir).normalize(), 0.35).normalize();
  }

  private point(bone: string, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const j = this.body.joint(bone); return out.set(x - j.x, y - j.y, z - j.z).applyMatrix4(this.body.bones[bone]!.matrixWorld);
  }
  get paws(): readonly [boolean, boolean, boolean, boolean] { return this.animator.down; }
  headPos(out: THREE.Vector3): THREE.Vector3 { return this.point('head', 0, 0.045, 0.068, out); }
  mouthPos(out: THREE.Vector3): THREE.Vector3 { return this.point('head', 0, 0.0243, 0.0966, out); }
  backPos(out: THREE.Vector3): THREE.Vector3 { return this.point('spine2', 0, 0.0862, -0.02, out); }

  raycast(ray: THREE.Raycaster): number | null {
    const s = this.root.scale.x, r = ray.ray; let best = Infinity;
    // Small animals are hard to hit: at least a centimetre of target, a little more for each metre away.
    for (const p of this.picks) {
      v.setFromMatrixPosition(p.bone.matrixWorld); const along = w.copy(v).sub(r.origin).dot(r.direction);
      if (along < ray.near || along > ray.far) continue;
      const rad = Math.max(0.010, p.r * s + 0.004) + along * 0.004, off2 = Math.max(0, w.lengthSq() - along * along);
      if (off2 < rad * rad) best = Math.min(best, along - Math.sqrt(rad * rad - off2));
    }
    return best === Infinity ? null : Math.max(0, best);
  }

  dispose(): void { this.all.drop(this); this.body.dispose(); }
}
