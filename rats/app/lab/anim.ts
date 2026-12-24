/**
 * Every behaviour, driven by anim.drive.ts. Open it to watch one in a loop (?act=eat&stage=pup&view=side), or call
 * `await sheet({ act, t0, t1, n, views, stage, lod, w, h })` for a contact sheet, one row per view.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { RatRuntime, RatView } from '../src/core/types';
import { Animator, type AnimatorOut, type RigInfo } from '../src/rig/animator';
import { runtime, type Scenario, SCENARIOS, STAGES, STEP, step, view } from './anim.drive';

const query = new URLSearchParams(location.search),
  base = new URL('../assets/rat/', location.href).href;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.autoClear = false;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0.42, 0.41, 0.4);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.6;
const sun = new THREE.DirectionalLight(0xfff1dd, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 1.4 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.0008;
scene.add(sun, sun.target);
const tiles = document.createElement('canvas');
tiles.width = tiles.height = 128;
const pen = tiles.getContext('2d')!;
pen.fillStyle = '#a39d93';
pen.fillRect(0, 0, 128, 128);
pen.fillStyle = '#958f85';
pen.fillRect(0, 0, 64, 64);
pen.fillRect(64, 64, 64, 64);
const checker = new THREE.CanvasTexture(tiles);
checker.wrapS = checker.wrapT = THREE.RepeatWrapping;
checker.repeat.set(75, 75);
checker.anisotropy = 16;
checker.colorSpace = THREE.SRGBColorSpace; // 2 cm squares
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ map: checker, roughness: 0.9 }),
);
floor.receiveShadow = true;
scene.add(floor);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
  textures = new THREE.TextureLoader();
const tex = async (n: string) => {
  const t = await textures.loadAsync(`${base}${n}.webp`);
  t.flipY = false;
  return t;
};
const [info, detail, normal, orm, masks, ...lods] = await Promise.all([
  fetch(`${base}rig.json`).then((r) => r.json() as Promise<RigInfo>),
  tex('detail'),
  tex('normal'),
  tex('orm'),
  tex('masks'),
  loader.loadAsync(`${base}rat_lod0.glb`),
  loader.loadAsync(`${base}rat_lod1.glb`),
]);
const fur = (r: number, g: number, b: number): THREE.Material => {
  const m = new THREE.MeshPhysicalMaterial({
    normalMap: normal,
    roughnessMap: orm,
    aoMap: orm,
    roughness: 1,
    sheen: 0.35,
    sheenRoughness: 0.6,
  });
  m.map = detail;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uMasks: { value: masks }, uBase: { value: new THREE.Color(r, g, b) } });
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMasks; uniform vec3 uBase;')
      .replace(
        '#include <map_fragment>',
        'vec4 m = texture2D(uMasks, vMapUv); float d = texture2D(map, vMapUv).r * 2.; diffuseColor.rgb = mix(uBase, vec3(.60,.33,.27), m.r) * mix(d, 1., .15);',
      );
  };
  return m;
};
const coats = [fur(0.17, 0.105, 0.055), fur(0.62, 0.57, 0.48)];
const plain = (color: number, roughness = 0.6, metalness = 0): THREE.Material =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

class Actor {
  readonly root: THREE.Object3D;
  readonly bones: Record<string, THREE.Bone> = {};
  readonly meshes: THREE.SkinnedMesh[] = [];
  readonly anim: Animator;
  readonly view: RatView;
  readonly out: AnimatorOut;
  constructor(
    src: GLTF,
    coat: number,
    readonly rt: RatRuntime,
  ) {
    this.root = SkeletonUtils.clone(src.scene);
    this.root.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones[o.name] = o as THREE.Bone;
      const s = o as THREE.SkinnedMesh;
      if (s.isSkinnedMesh) {
        this.meshes.push(s);
        s.castShadow = s.receiveShadow = true;
        s.frustumCulled = false;
        if ((s.material as THREE.Material).name === 'fur') s.material = coats[coat]!;
      }
    });
    this.anim = new Animator(this.bones, info, 1234 + coat * 77);
    this.view = view(this.root, this.bones);
    this.out = { morphs: { blinkL: 0, blinkR: 0, breath: 0 }, root: this.root };
    scene.add(this.root);
  }
  update(dt: number, partner: RatView | null): void {
    this.anim.update(this.rt, 1, dt, this.out, partner);
    this.root.updateMatrixWorld(true);
    const m = this.out.morphs,
      r = this.rt.morph;
    const w: Record<string, number> = {
      blink_l: m.blinkL,
      blink_r: m.blinkR,
      lick: m.lick ?? 0,
      pup: r.pup,
      fat: Math.max(0, r.fat + 0.075 * m.breath + 0.5 * (m.bunch ?? 0)),
      thin: Math.max(0, -r.fat - 0.075 * m.breath - 0.5 * (m.bunch ?? 0)),
      belly: Math.min(1, r.belly + 0.35 * (m.bunch ?? 0)),
    };
    for (const s of this.meshes)
      for (const [k, i] of Object.entries(s.morphTargetDictionary ?? {})) s.morphTargetInfluences![i] = w[k] ?? 0;
  }
  dispose(): void {
    scene.remove(this.root);
  }
}

const props = new THREE.Group();
scene.add(props);
function prop(kind: Scenario['prop'], look: THREE.Vector3 | null): void {
  props.clear();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    props.add(o);
    return o;
  };
  const steel = plain(0xc8c8c8, 0.3, 1),
    l = look ?? new THREE.Vector3();
  if (kind === 'spout') {
    add(new THREE.CylinderGeometry(0.004, 0.004, 0.09), steel, l.x, l.y + 0.043, l.z + 0.02).rotation.x = 0.45;
    add(new THREE.SphereGeometry(0.0034, 16, 12), steel, l.x, l.y, l.z);
  }
  if (kind === 'lever') {
    add(new THREE.BoxGeometry(0.04, 0.004, 0.03), steel, l.x, l.y - 0.003, l.z + 0.008);
    add(new THREE.BoxGeometry(0.07, 0.12, 0.02), plain(0x6b6f74), l.x, 0.06, l.z + 0.035);
  }
  if (kind === 'wall') add(new THREE.BoxGeometry(0.3, 0.3, 0.02), plain(0xa58f74), 0, 0.15, l.z + 0.012);
  if (kind === 'bowl')
    add(new THREE.TorusGeometry(0.035, 0.006, 12, 40).rotateX(Math.PI / 2), plain(0xd9d4cb, 0.3), l.x, 0.014, l.z + 0.02);
  if (kind === 'wheel') {
    const r = add(
      new THREE.CylinderGeometry(0.1415, 0.1415, 0.1, 72, 1, true).rotateZ(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x8b8f94, side: THREE.BackSide }),
      0,
      0.1413,
      0,
    );
    r.castShadow = false;
  }
  if (kind === 'wire') {
    for (let i = -10; i <= 10; i++) {
      add(new THREE.CylinderGeometry(0.0009, 0.0009, 0.6), steel, i * 0.0125, 0.3, 0.2);
    }
    for (let i = 0; i < 24; i++) add(new THREE.CylinderGeometry(0.0009, 0.0009, 0.26).rotateZ(Math.PI / 2), steel, 0, i * 0.025, 0.2);
  }
}
const DIR: Record<string, [number, number]> = {
  left: [90, 7],
  right: [-90, 7],
  side: [90, 7],
  quarter: [38, 16],
  front: [0, 10],
  back: [160, 20],
  top: [90, 80],
  quarterR: [-38, 16],
};
interface SheetOptions {
  act: string;
  t0?: number;
  t1?: number;
  n?: number;
  views?: string[];
  stage?: string;
  lod?: number;
  w?: number;
  h?: number;
  span?: number;
  follow?: boolean;
  lift?: number;
  /** Joint to look at instead of the whole rat. */
  on?: string;
}
const cam = new THREE.PerspectiveCamera(24, 1, 0.02, 6),
  at = new THREE.Vector3();
let actors: Actor[] = [];
function begin(o: SheetOptions): Scenario {
  const sc = SCENARIOS[o.act]!;
  for (const a of actors) a.dispose();
  const src = lods[o.lod ?? 1]!;
  actors = [new Actor(src, 0, runtime(STAGES[o.stage ?? 'adult']!))];
  if (sc.partner) actors.push(new Actor(src, 1, runtime(STAGES[o.stage ?? 'adult']!)));
  prop(undefined, null);
  return sc;
}
const sim = { t: 0, begun: false };
function advance(sc: Scenario): void {
  const s = { a: actors[0]!.rt, b: actors[1]?.rt ?? null };
  if (!sim.begun && sim.t >= -1e-6) {
    sc.start(s);
    sim.begun = true;
    prop(sc.prop, s.a.act.look);
  }
  if (sim.begun && sc.run) sc.run(s, sim.t);
  else step(s.a, 0, 0);
  if (s.b) step(s.b, 0, 0);
  sim.t += STEP;
  actors.forEach((a, i) => a.update(STEP, actors[1 - i]?.view ?? null));
}
function shoot(dir: string, span: number, x: number, y: number, w: number, h: number, lift: number, on?: string): void {
  const [yaw, pitch] = DIR[dir]!.map((d) => (d * Math.PI) / 180) as [number, number],
    b = actors[0]!.rt.body,
    dist = span / 2 / Math.tan((12 * Math.PI) / 180) / (w / h);
  at.copy(b.pos).addScaledVector(b.up, 0.042 * lift);
  if (on) actors[0]!.bones[on]!.getWorldPosition(at);
  else if (actors[1]) at.lerp(actors[1].rt.body.pos, 0.45);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  cam.position
    .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(dist)
    .add(at);
  cam.lookAt(at);
  sun.position.copy(at).add(sunAt);
  sun.target.position.copy(at);
  sun.target.updateMatrixWorld();
  renderer.setViewport(x, y, w, h);
  renderer.setScissor(x, y, w, h);
  renderer.clear();
  renderer.render(scene, cam);
}
const lowV = new THREE.Vector3();
/** Lowest point (mm over the floor) of the head, trunk and limbs of the first rat: negative = sunk in. */
function lowest(): string {
  const low: Record<string, number> = { head: 99, trunk: 99, limb: 99 };
  for (const s of actors[0]!.meshes) {
    const g = s.geometry,
      si = g.getAttribute('skinIndex'),
      sw = g.getAttribute('skinWeight');
    for (let i = 0; i < g.getAttribute('position').count; i += 5) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
      const b = s.skeleton.bones[si.getComponent(i, best)]!.name,
        part = /head|jaw|nose|ear|eye|neck/.test(b)
          ? 'head'
          : /spine|pelvis|scapula/.test(b)
            ? 'trunk'
            : /whisk|tail/.test(b)
              ? ''
              : 'limb';
      if (!part) continue;
      low[part] = Math.min(low[part]!, s.getVertexPosition(i, lowV).applyMatrix4(s.matrixWorld).y * 1000);
    }
  }
  return Object.values(low)
    .map((x) => x.toFixed(0))
    .join('/');
}
const lows: string[] = [];
const sunAt = new THREE.Vector3(0.25, 0.5, 0.3);
async function sheet(o: SheetOptions): Promise<string> {
  const sc = begin(o),
    n = o.n ?? 8,
    t0 = o.t0 ?? 0,
    t1 = o.t1 ?? sc.dur,
    views = o.views ?? ['side', 'quarter'],
    w = o.w ?? 240,
    h = o.h ?? 170,
    scale = STAGES[o.stage ?? 'adult']!.scale;
  renderer.setPixelRatio(1);
  renderer.setSize(w * n, h * views.length);
  renderer.setScissorTest(true);
  sim.t = -1;
  sim.begun = false;
  lows.length = 0;
  for (let i = 0; i < n; i++) {
    const to = t0 + ((t1 - t0) * i) / Math.max(1, n - 1);
    while (sim.t < to) advance(sc);
    views.forEach((d, j) => shoot(d, (o.span ?? 0.3) * scale, i * w, (views.length - 1 - j) * h, w, h, (o.lift ?? 1) * scale, o.on));
    lows.push(lowest());
  }
  return renderer.domElement.toDataURL('image/png');
}
Object.assign(window, { sheet, labReady: true, labActors: () => actors, lows });

if (!query.has('sheet')) {
  const pick = document.querySelector<HTMLSelectElement>('#act')!;
  pick.append(...Object.keys(SCENARIOS).map((k) => new Option(k, k)));
  pick.value = query.get('act') ?? 'idle';
  let sc = begin({ act: pick.value, stage: query.get('stage') ?? 'adult', lod: 0 });
  sim.t = -1;
  pick.onchange = () => {
    sc = begin({ act: pick.value, stage: query.get('stage') ?? 'adult', lod: 0 });
    sim.t = -1;
    sim.begun = false;
  };
  let last = 0,
    left = 0;
  renderer.setAnimationLoop((now) => {
    renderer.setSize(innerWidth, innerHeight, true);
    left += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (left > STEP) {
      advance(sc);
      left -= STEP;
      if (sim.t > sc.dur + 1) {
        sim.t = -1;
        sim.begun = false;
        sc = begin({ act: pick.value, stage: query.get('stage') ?? 'adult', lod: 0 });
      }
    }
    shoot(query.get('view') ?? 'quarter', 0.34, 0, 0, innerWidth, innerHeight, 1);
  });
}
