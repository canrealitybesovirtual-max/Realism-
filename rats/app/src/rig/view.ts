import * as THREE from 'three';
import type { Morph, QualityLevel, Rat, RatId, RatRuntime, RatView } from '../core/types';
import { hash32 } from '../core/rng';
import { Animator, type AnimatorOut } from './animator';
import { share, SPEC, type FurSpec, type LevelCost, type Share } from './budget';
import { spaceHairs } from './fur';
import { RatBody, type RatAssets } from './model';
import { ridge } from './ridge';

/** The coat grows out in this share of a second: done before a camera that leans in has arrived. */
const GROW = 3.5;
/** Pixels per model metre from which on limbs shade the body. */
const LIMBS_FROM = 700;
const larger = (a: View, b: View): number => b.score - a.score || a.order - b.order;
const size = new THREE.Vector2(),
  v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  camPos = new THREE.Vector3();
const q = new THREE.Quaternion(),
  m4 = new THREE.Matrix4(),
  frustum = new THREE.Frustum(),
  ball = new THREE.Sphere();

/** All live rats: shares out shells and detail between them. */
export class Views {
  private readonly list: View[] = [];
  spec: FurSpec;
  private stamp = 0;
  private last = 0;
  private readonly cost: LevelCost[] = [];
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

  create(rat: Rat, morph: Morph): RatView {
    const o = new View(this, this.assets, rat, morph);
    this.list.push(o);
    return o;
  }
  drop(o: View): void {
    const i = this.list.indexOf(o);
    if (i >= 0) this.list.splice(i, 1);
  }
  setQuality(q: QualityLevel): void {
    this.spec = SPEC[q];
  }

  /** Called by every view each frame; the first call of a frame ranks the rats by how large they stand on screen. */
  begin(o: View, camera: THREE.PerspectiveCamera): void {
    if (o.stamp !== this.stamp) {
      o.stamp = this.stamp;
      return;
    }
    o.stamp = ++this.stamp;
    const now = performance.now();
    this.since = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.renderer.getDrawingBufferSize(size);
    this.assets.shared.uPix.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom * Math.max(1, size.y));
    camera.updateWorldMatrix(true, false);
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, w4.copy(camera.matrixWorld).invert()));
    camPos.setFromMatrixPosition(camera.matrixWorld);
    const lens = camera.userData.lens as THREE.Vector3 | undefined;
    if (lens) this.assets.shared.uLens.value.copy(lens);
    else this.assets.shared.uLens.value.setScalar(0);
    for (const v of this.list) v.measure();
    this.list.sort(larger);
    for (let i = 0; i < 3; i++) this.cost[i] = this.assets.levels[i]!.cost;
    share(this.list, this.spec, this.cost, size.x * size.y);
  }

  /** Radius of the lens blur at a distance, pixels. */
  blurAt(d: number): number {
    const l = this.assets.shared.uLens.value;
    return Math.min(l.z, (l.y * Math.abs(d - l.x)) / d);
  }

  readonly camera = camPos;
  pixel(): number {
    return this.assets.shared.uPix.value;
  }
}
const w4 = new THREE.Matrix4();
let count = 0;
/** One number that changes when a body's proportions or coat condition do (they grow in place, so the object stays the same). */
const signature = (m: Morph): number =>
  m.scale + m.head * 1.7 + m.ears * 2.3 + m.legs * 3.1 + m.tail * 4.7 + m.fur * 5.9 + m.pink * 7.3 + m.grey * 8.9;

const PICK: readonly [string, number][] = [
  ['pelvis', 0.036],
  ['spine1', 0.038],
  ['spine3', 0.036],
  ['spine4', 0.03],
  ['neck', 0.026],
  ['head', 0.022],
  ['nose', 0.012],
  ['tail2', 0.012],
  ['tail5', 0.007],
  ['tail8', 0.007],
];

class View implements RatView, Share {
  readonly id: RatId;
  readonly root: THREE.Object3D;
  stamp = -1;
  score = 0;
  readonly order = count++;
  seen = true;
  ppm = 0;
  tall = 0;
  blur = 0;
  lod: 0 | 1 | 2 = 1;
  mesh = 0;
  count = 0;
  edge = false;
  private readonly body: RatBody;
  private readonly animator: Animator;
  private readonly out: AnimatorOut;
  private morph: Morph;
  private coat: Rat['coat'];
  private shape = 0;
  private readonly picks: { bone: THREE.Bone; r: number }[];
  private wait = 0;
  private skipped: number;
  private away = 1;
  /** Fur grown out 0..1, eased when the budget moves to another rat. */
  private fur = 0;
  private readonly last = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private fresh = true;
  private hand = 0;
  private handOn = false;
  private handR = 0.02;
  private readonly handAt = new THREE.Vector3();
  private readonly handDir = new THREE.Vector3(0, 0, -1);
  private ground = 1;

  constructor(
    private readonly all: Views,
    assets: RatAssets,
    rat: Rat,
    morph: Morph,
  ) {
    this.id = rat.id;
    this.coat = rat.coat;
    this.morph = morph;
    this.body = new RatBody(assets);
    this.root = this.body.root;
    this.root.name = `rat ${rat.id}`;
    this.root.userData.ratId = rat.id;
    this.animator = new Animator(this.body.bones, assets.rig, hash32(rat.id));
    this.out = { morphs: { blinkL: 0, blinkR: 0, breath: 0, lick: 0 }, root: this.root };
    this.picks = PICK.map(([n, r]) => ({ bone: this.body.bones[n]!, r }));
    this.skipped = this.order % 4;
    this.root.position.fromArray(rat.pos);
    this.root.scale.setScalar(morph.scale);
    this.body.place();
    this.dress(rat, morph);
  }

  private dress(rat: Rat, m: Morph): void {
    this.coat = rat.coat;
    this.morph = m;
    this.shape = signature(m);
    this.body.dress(rat.coat, m);
  }

  /** Distance to the camera and size on screen, from the last known place. */
  measure(): void {
    const s = this.root.scale.x;
    v.copy(this.root.position);
    v.y += 0.04 * s;
    this.away = Math.max(0.03, v.distanceTo(this.all.camera));
    ball.center.copy(v);
    ball.radius = 0.32 * s;
    this.seen = frustum.intersectsSphere(ball);
    this.score = (s / this.away) * (this.seen ? 1 : 0.02);
    this.ppm = s / (this.all.pixel() * this.away);
    const fur = this.body.mats.uniforms.uFur.value;
    this.tall = this.morph.fur > 0.03 ? 0.45 * fur.z * Math.min(1, fur.w * 1.4) * this.ppm : 0;
    this.blur = this.all.blurAt(this.away);
  }

  update(rt: RatRuntime, alpha: number, dt: number, camera: THREE.Camera, others: (id: RatId) => RatView | null): void {
    this.all.begin(this, camera as THREE.PerspectiveCamera);
    if (rt.rat.coat !== this.coat || signature(rt.morph) !== this.shape) this.dress(rt.rat, rt.morph);
    this.body.eye = camera;
    const { ppm } = this;

    // Rats that are far, asleep or out of sight are posed less often; the time they miss is made up at once.
    this.wait += dt;
    const mode = rt.body.mode,
      act = rt.act.id;
    const still = Math.abs(rt.body.speed) < 0.01 && mode !== 'air' && mode !== 'held' && mode !== 'ride';
    const asleep = act === 'sleepCurl' || act === 'sleepPile' || act === 'sleepFlat';
    const every = !this.seen ? (this.away < 0.8 ? 2 : 6) : ppm < 260 ? (still ? 4 : 2) : ppm < 900 && asleep ? 3 : 1;
    if (this.fresh || ++this.skipped >= every) {
      this.skipped = 0;
      const partner = rt.act.partner ? others(rt.act.partner) : null;
      this.animator.update(rt, alpha, Math.min(0.1, this.wait), this.out, partner);
      this.wait = 0;
      this.body.setMorphs(
        rt.morph,
        this.out.morphs.blinkL,
        this.out.morphs.blinkR,
        this.out.morphs.breath,
        this.out.morphs.lick ?? 0,
        this.out.morphs.bunch ?? 0,
      );
      this.body.place();
      this.body.setLimbs(ppm > LIMBS_FROM);
    }
    if (this.seen || this.fresh) {
      this.detail(ppm, Math.max(dt, this.all.since));
      this.feel(rt, dt);
    }
    this.fresh = false;
  }

  private detail(ppm: number, dt: number): void {
    const b = this.body,
      { spec } = this.all,
      u = b.mats.uniforms,
      { tall } = this;
    const want = this.count ? THREE.MathUtils.smoothstep(tall, 1.4, 4.5) : 0,
      edge = this.edge ? 1 : 0;
    this.fur = this.fresh ? want : this.fur + THREE.MathUtils.clamp(want - this.fur, -dt * GROW, dt * GROW);
    u.uEdge.value = this.fresh || !this.count ? edge : u.uEdge.value + THREE.MathUtils.clamp(edge - u.uEdge.value, -dt * GROW, dt * GROW);
    const on = this.fur > 0.004;
    b.setLevel(on && this.lod === 2 ? 1 : this.lod);
    b.shells.visible = on;
    u.uFur.value.x = on ? this.fur : 0;
    if (this.count) {
      b.shellCount = this.count;
      b.furMesh = this.mesh;
    }
    u.uSoft.value = 1 - THREE.MathUtils.smoothstep(tall, 4.5, 16);
    spaceHairs(u, ppm);
    b.whiskers.visible = ppm > spec.whiskers;
    b.skin.castShadow = ppm > spec.shadow || this.away < 1.2;
    const env = this.all.envMap();
    if (b.mats.eyes.envMap !== env) {
      b.mats.eyes.envMap = env;
      b.mats.eyes.needsUpdate = true;
    }
  }

  /** Fur answers to movement, gravity and hands. */
  private feel(rt: RatRuntime, dt: number): void {
    const u = this.body.mats.uniforms,
      p = this.root.position,
      s = this.root.scale.x;
    q.copy(this.root.quaternion).invert();
    if (this.fresh || dt <= 0) {
      this.last.copy(p);
      this.speed.set(0, 0, 0);
    } else {
      v.copy(p)
        .sub(this.last)
        .multiplyScalar(1 / dt);
      if (!(v.lengthSq() < 9)) v.set(0, 0, 0); // a leap across the room, or no number at all, would stay in the smoothed speed
      this.speed.lerp(v, 1 - Math.exp(-dt * 9));
      this.last.copy(p);
    }
    const sway = u.uSway.value.copy(this.speed).multiplyScalar(-0.34).applyQuaternion(q);
    if (sway.length() > 0.55) sway.setLength(0.55);
    sway.add(w.set(0, -0.16, 0).applyQuaternion(q));
    const g = rt.body.mode === 'ground' || rt.body.mode === 'climb' || rt.body.mode === 'wheel' ? 1 : 0.3;
    this.ground += (g - this.ground) * Math.min(1, dt * 6);
    u.uGround.value = this.ground;
    this.hand += ((this.handOn ? 1 : 0) - this.hand) * (1 - Math.exp(-dt * (this.handOn ? 14 : 3)));
    if (this.hand < 0.003) this.hand = 0;
    if (this.hand > 0) {
      v.copy(this.handAt)
        .sub(p)
        .applyQuaternion(q)
        .multiplyScalar(1 / s);
      u.uTouch.value.set(v.x, v.y, v.z, Math.max(0.004, this.handR / s));
      w.copy(this.handDir).applyQuaternion(q);
      u.uTouchDir.value.set(w.x, w.y, w.z, this.hand);
    } else u.uTouchDir.value.w = 0;
  }

  touch(p: THREE.Vector3 | null, radius: number, dir: THREE.Vector3 | null): void {
    this.handOn = !!p;
    if (!p) return;
    this.handAt.copy(p);
    this.handR = radius;
    if (dir && dir.lengthSq() > 1e-8) this.handDir.lerp(v.copy(dir).normalize(), 0.35).normalize();
  }

  given(o: THREE.Object3D): void {
    this.animator.given(o, this.root);
  }

  private point(bone: string, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const j = this.body.joint(bone);
    return out.set(x - j.x, y - j.y, z - j.z).applyMatrix4(this.body.bones[bone]!.matrixWorld);
  }
  get paws(): readonly [boolean, boolean, boolean, boolean] {
    return this.animator.down;
  }
  headPos(out: THREE.Vector3): THREE.Vector3 {
    return this.point('head', 0, 0.045, 0.068, out);
  }
  mouthPos(out: THREE.Vector3): THREE.Vector3 {
    return this.point('head', 0, 0.0243, 0.0966, out);
  }
  backPos(out: THREE.Vector3): THREE.Vector3 {
    return this.point('spine2', 0, 0.0862, -0.02, out);
  }
  private readonly carried = (bone: string, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 => this.point(bone, x, y, z, out);
  ridge(along: number, out: THREE.Vector3): THREE.Vector3 {
    return ridge(along, this.carried, out);
  }

  raycast(ray: THREE.Raycaster): number | null {
    const s = this.root.scale.x,
      r = ray.ray;
    let best = Infinity;
    // Small animals are hard to hit: at least a centimetre of target, a little more for each metre away.
    for (const p of this.picks) {
      v.setFromMatrixPosition(p.bone.matrixWorld);
      const along = w.copy(v).sub(r.origin).dot(r.direction);
      if (along < ray.near || along > ray.far) continue;
      const rad = Math.max(0.01, p.r * s + 0.004) + along * 0.004,
        off2 = Math.max(0, w.lengthSq() - along * along);
      if (off2 < rad * rad) best = Math.min(best, along - Math.sqrt(rad * rad - off2));
    }
    return best === Infinity ? null : Math.max(0, best);
  }

  dispose(): void {
    this.all.drop(this);
    this.body.dispose();
  }
}
