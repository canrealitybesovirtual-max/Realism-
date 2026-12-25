import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { CoatLook, Morph, QualityLevel, RatFactory } from '../core/types';
import { remade } from '../render/pictures';
import { transcoder } from '../render/transcoder';
import type { RigInfo } from './animator';
import type { LevelCost } from './budget';
import { setCoat } from './coat';
import { bends } from './folds';
import { LIMBS, noiseTextures } from './fur';
import { ratMaterials, type RatMaterials, type SharedUniforms } from './material';
import { Studio } from './portrait';
import { Views } from './view';

/** A run of the shared index. */
export interface Span {
  start: number;
  count: number;
}
/** One level of detail. Skin, shadow caster and coat are runs of one index, so they share buffers and morph texture. */
export interface Level {
  body: THREE.InstancedBufferGeometry;
  skin: Span;
  shade: Span;
  /** The triangles that carry hair, finest first. */
  fur: readonly Span[];
  cost: LevelCost;
  eyes: THREE.BufferGeometry;
  mouth: THREE.BufferGeometry;
  whiskers: THREE.BufferGeometry;
}
export interface RatAssets {
  /** Finest first. Until `finest` has fetched the real one, the first entry is the second. */
  levels: Level[];
  rig: RigInfo;
  shared: SharedUniforms;
  normalMap: THREE.Texture;
  morphs: Record<string, number>;
  /** Fetches the finest level, which low quality never draws, once. */
  finest(): Promise<void>;
  dispose(): void;
}

/** Where in look.bin each level's data lie. `runs`: lengths of the runs of the index: skin, shade, then the coat. */
interface LookFile {
  levels: { vertices: number; lie: number; region: number; form: number; index: number; runs: number[] }[];
}

export interface RatFactoryOptions {
  renderer: THREE.WebGLRenderer;
  /** Reflections for the eyes when the scene has no environment of its own. */
  envMap?: () => THREE.Texture | null;
  quality?: QualityLevel;
  /** Folder of the rat assets, with a trailing slash. */
  base?: string;
  onProgress?: (share: number) => void;
}

export async function loadRatFactory(o: RatFactoryOptions): Promise<RatFactory> {
  const assets = await loadRatAssets(o.renderer, o.base, o.onProgress, o.quality === 'low');
  const views = new Views(assets, o.renderer, o.quality ?? 'high', o.envMap ?? (() => null));
  const studio = new Studio(assets, o.renderer);
  return {
    create: (rat, morph) => views.create(rat, morph),
    portrait: (rat, morph, size) => studio.portrait(rat, morph, size),
    setQuality: q => {
      views.setQuality(q);
      if (q !== 'low') void assets.finest();
    },
  };
}

const TEXTURES = ['detail', 'normal', 'orm', 'masks'] as const,
  BASE = `${import.meta.env.BASE_URL}assets/rat/`;
/** Low quality never draws the finest body. */
const bodies = (coarse: boolean): number[] => (coarse ? [1, 2] : [0, 1, 2]);
/** The files `loadRatFactory` will ask for. */
export const ratFiles = (q: QualityLevel): string[] =>
  ['rig.json', 'look.json', 'look.bin', ...bodies(q === 'low').map(i => `rat_lod${i}.glb`), ...TEXTURES.map(n => `${n}.ktx2`)].map(f => BASE + f);

export async function loadRatAssets(
  renderer: THREE.WebGLRenderer,
  base = BASE,
  onProgress?: (share: number) => void,
  coarse = false,
): Promise<RatAssets> {
  let done = 0;
  const total = (coarse ? 5 : 6) + TEXTURES.length;
  const step = <T>(p: Promise<T>): Promise<T> =>
    p.then(v => {
      onProgress?.(++done / total);
      return v;
    });
  const get = (f: string) =>
    fetch(base + f).then(r => {
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      return r;
    });
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // Compressed textures keep video memory at a quarter.
  const texture = async (name: string): Promise<THREE.Texture> => {
    const load = () => transcoder(renderer).loadAsync(`${base}${name}.ktx2`),
      t: THREE.Texture = await load();
    remade([t], async () => [await load()]);
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  const model = (i: number) => gltf.loadAsync(`${base}rat_lod${i}.glb`);
  const [rig, look, bin, models, maps] = await Promise.all([
    step(get('rig.json').then(r => r.json() as Promise<RigInfo>)),
    step(get('look.json').then(r => r.json() as Promise<LookFile>)),
    step(get('look.bin').then(r => r.arrayBuffer())),
    Promise.all(bodies(coarse).map(i => step(model(i)))),
    Promise.all(TEXTURES.map(n => step(texture(n)))),
  ]);

  let morphs: Record<string, number> = {};
  const build = (m: { scene: THREE.Group }, i: number): Level => {
    const part = (n: string): THREE.SkinnedMesh => {
      const o = m.scene.getObjectByName(n) as THREE.SkinnedMesh | undefined;
      if (!o?.isSkinnedMesh) throw new Error(`rat_lod${i}: mesh ${n} is missing`);
      return o;
    };
    const skin = part('body'),
      src = skin.geometry,
      extra = look.levels[i]!,
      n = src.getAttribute('position').count;
    if (extra.vertices !== n) throw new Error('look.bin does not match the GLBs: run tools/look/bake.mjs');
    if (i === 1) morphs = { ...part('mouth').morphTargetDictionary! };
    const g = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
    g.morphAttributes = src.morphAttributes;
    g.morphTargetsRelative = src.morphTargetsRelative;
    g.instanceCount = 1;
    g.setAttribute('lie', new THREE.BufferAttribute(new Int8Array(bin, extra.lie, n * 4), 4, true));
    g.setAttribute('region', new THREE.BufferAttribute(new Uint8Array(bin, extra.region, n * 4), 4, true));
    g.setAttribute('form', new THREE.BufferAttribute(new Uint8Array(bin, extra.form, n * 4), 4, true));
    bends(g, src.index!.array);
    const spans: Span[] = [];
    let end = 0;
    for (const count of extra.runs) {
      spans.push({ start: end, count });
      end += count;
    }
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(bin, extra.index, end) : new Uint16Array(bin, extra.index, end), 1));
    const eyes = part('eyes').geometry,
      mouth = part('mouth').geometry,
      whiskers = part('whiskers').geometry,
      fur = spans.slice(2);
    return {
      body: g,
      skin: spans[0]!,
      shade: spans[1]!,
      fur,
      cost: {
        skin: (spans[0]!.count + eyes.index!.count + mouth.index!.count + whiskers.index!.count) / 3,
        fur: fur.map(f => f.count / 3),
      },
      eyes,
      mouth,
      whiskers,
    };
  };
  const levels = models.map((m, i) => build(m, coarse ? i + 1 : i));
  if (coarse) levels.unshift(levels[0]!);
  let fetching: Promise<void> | null = null;
  const finest = (): Promise<void> => {
    if (levels[0] !== levels[1]) return Promise.resolve();
    // Without a connection the rats simply stay as they are, and the next change of quality tries again.
    fetching ??= model(0).then(
      m => {
        levels[0] = build(m, 0);
      },
      () => {
        fetching = null;
      },
    );
    return fetching;
  };
  const noise = noiseTextures(),
    eye = rig.joints.find(j => j.name === 'eye_l')!.at;
  const shared: SharedUniforms = {
    uDetail: { value: maps[0]! },
    uOrm: { value: maps[2]! },
    uMasks: { value: maps[3]! },
    uHash: { value: noise.hash },
    uNoise3: { value: noise.smooth },
    uEyeAt: { value: new THREE.Vector4(eye[0], eye[1], eye[2], rig.eye.radius) },
    uPix: { value: 0.001 },
    uLens: { value: new THREE.Vector3() },
  };
  return {
    levels,
    rig,
    shared,
    normalMap: maps[1]!,
    morphs,
    finest,
    dispose() {
      for (const l of levels) for (const g of [l.body, l.eyes, l.mouth, l.whiskers]) g.dispose();
      for (const t of maps) t.dispose();
      noise.hash.dispose();
      noise.smooth.dispose();
    },
  };
}

/** Limbs and head as rods: from joint, to joint, radius with the short hair on them, metres. Measured on the scan. */
const RODS: readonly (readonly [string, string, number])[] = [
  ['head', 'nose', 0.0145],
  ...(['l', 'r'] as const).flatMap(
    s =>
      [
        [`radius_${s}`, `hand_${s}`, 0.0065],
        [`hand_${s}`, `fingers_${s}`, 0.0035],
        [`humerus_${s}`, `radius_${s}`, 0.0085],
        [`femur_${s}`, `tibia_${s}`, 0.017],
        [`tibia_${s}`, `foot_${s}`, 0.007],
        [`foot_${s}`, `toes_${s}`, 0.0037],
      ] as const,
  ),
];

/** The coarsest level wears no hair. Behind the loading screen its shells are asked for all the same. */
const BALD: Span = { start: 0, count: 0 };
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.05, -0.06), 0.3);
const noRay = (): void => {
  /* picking goes through RatView.raycast */
};
const toJoint = new THREE.Matrix4(),
  DIR = new THREE.Vector3();

/** Three goes over a whole scene before every picture. There is nothing left to do under a rat: `RatBody.place` has done it, once per pose. */
class Root extends THREE.Group {
  override updateMatrixWorld(): void {}
}
/** Worked out and sent to the graphics chip when the joints have moved, not anew for each picture, mirror and shadow they are drawn in. */
class Joints extends THREE.Skeleton {
  moved = true;
  override update(): void {
    if (this.moved) super.update();
    this.moved = false;
  }
}

/** The visible body of one rat: skeleton, meshes and materials. Knows how it looks, not what it does. */
export class RatBody {
  readonly root = new Root();
  readonly bones: Record<string, THREE.Bone> = {};
  readonly mats: RatMaterials;
  readonly skin: THREE.SkinnedMesh;
  readonly shells: THREE.SkinnedMesh;
  readonly eyes: THREE.SkinnedMesh;
  readonly mouth: THREE.SkinnedMesh;
  readonly whiskers: THREE.SkinnedMesh;
  /** Weights shared by all meshes, by name in assets.morphs. */
  readonly weights: number[];
  level = 0;
  /** Shells to draw, and which of the level's coat meshes. */
  shellCount = 0;
  furMesh = 0;
  private shown: Level;
  /** The camera the picture is made for; others get a thinner coat. */
  eye: THREE.Camera | null = null;
  private readonly skeleton: Joints;
  /** From the world back to the rat, for all meshes; and how many children of the root are its own (what it carries is hung there as well). */
  private readonly back = new THREE.Matrix4();
  private readonly own: number;
  private readonly at = new Map<string, THREE.Vector3>();
  private readonly parts: THREE.SkinnedMesh[];
  private readonly rods: readonly (readonly [THREE.Bone, THREE.Bone, number])[];

  constructor(private readonly assets: RatAssets) {
    this.root.name = 'rat';
    const { rig } = assets,
      list: THREE.Bone[] = [];
    for (const j of rig.joints) {
      const b = new THREE.Bone(),
        p = new THREE.Vector3(...j.at);
      b.name = j.name;
      // Nobody asks a joint for its angles: three would keep them in step with every turn.
      b.quaternion._onChange(() => {});
      this.bones[j.name] = b;
      this.at.set(j.name, p);
      list.push(b);
      const up = j.parent ? this.at.get(j.parent)! : null;
      b.position.copy(p);
      if (up) b.position.sub(up);
      (j.parent ? this.bones[j.parent]! : this.root).add(b);
      // Nothing to be drawn hangs from a joint: three passes them all by, for every picture and every shadow map.
      b.visible = !!j.parent;
    }
    this.rods = RODS.map(([a, b, r]) => [this.bones[a]!, this.bones[b]!, r] as const);
    this.skeleton = new Joints(
      list,
      list.map(b => new THREE.Matrix4().setPosition(this.at.get(b.name)!.clone().negate())),
    );
    this.mats = ratMaterials(assets.shared, assets.normalMap);
    this.weights = new Array<number>(Object.keys(assets.morphs).length).fill(0);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, name: string, order = 0): THREE.SkinnedMesh => {
      const o = new THREE.SkinnedMesh(g, m);
      o.name = name;
      o.bind(this.skeleton, new THREE.Matrix4());
      o.matrixWorld = this.root.matrixWorld;
      o.bindMatrixInverse = this.back;
      o.boundingSphere = BOUNDS;
      o.receiveShadow = true;
      o.renderOrder = order;
      o.morphTargetInfluences = this.weights;
      o.raycast = noRay;
      this.root.add(o);
      return o;
    };
    const L = (this.shown = assets.levels[0]!);
    this.skin = mk(L.body, this.mats.body, 'skin');
    this.skin.castShadow = true;
    this.skin.customDepthMaterial = this.mats.depth;
    this.eyes = mk(L.eyes, this.mats.eyes, 'eyes');
    this.mouth = mk(L.mouth, this.mats.mouth, 'mouth');
    this.shells = mk(L.body, this.mats.shells, 'fur');
    this.whiskers = mk(L.whiskers, this.mats.whiskers, 'whiskers', 2);
    this.shells.visible = this.mouth.visible = false;
    // Choose the run of the shared index just before each draw.
    const run = (s: Span, copies: number): void => {
      const g = this.shown.body;
      g.setDrawRange(s.start, s.count);
      g.instanceCount = copies;
    };
    this.skin.onBeforeRender = () => run(this.shown.skin, 1);
    this.skin.onBeforeShadow = () => run(this.shown.shade, 1);
    // Mirrors and reflection probes see a thin coat: they are small, and there are many of them.
    this.shells.onBeforeRender = (_r, _s, camera) => {
      const { fur } = this.shown,
        main = camera === this.eye,
        n = main ? this.shellCount : Math.min(8, this.shellCount);
      run(fur[Math.min(main ? this.furMesh : 9, fur.length - 1)] ?? BALD, n);
      this.mats.uniforms.uHair.value.z = n;
    };
    this.parts = [this.skin, this.shells, this.eyes, this.mouth, this.whiskers];
    this.own = this.root.children.length;
  }

  /** Works out where everything is in the world, once root and joints have been moved. (Parents come before their children.) */
  place(): void {
    const { root, skeleton } = this;
    root.updateWorldMatrix(true, false);
    this.back.copy(root.matrixWorld).invert();
    for (const b of skeleton.bones) {
      b.updateMatrix();
      b.matrixWorld.multiplyMatrices(b.parent!.matrixWorld, b.matrix);
    }
    for (let i = this.own; i < root.children.length; i++) root.children[i]!.updateWorldMatrix(false, true);
    skeleton.moved = true;
  }

  setLevel(i: number): void {
    this.level = i;
    const l = this.assets.levels[i]!;
    if (l === this.shown) return;
    this.shown = l;
    this.skin.geometry = this.shells.geometry = l.body;
    this.eyes.geometry = l.eyes;
    this.mouth.geometry = l.mouth;
    this.whiskers.geometry = l.whiskers;
  }

  /** Coat and body proportions. The animator moves the joints together for short legs and tails; the skin between them shrinks here, in the bind matrices. */
  dress(coat: CoatLook, m: Morph): void {
    const u = this.mats.uniforms;
    setCoat(u, coat, m);
    // Hair length: rex is short and stands off, old coats are thinner.
    u.uFur.value.w = Math.max(0, m.fur) * (1 - 0.12 * coat.rex) * (1 - 0.08 * m.grey);
    u.uHair.value.w = 1 - 0.26 * m.grey;
    u.uWhisk.value = 0.14 + 0.86 * Math.min(1, Math.max(0, 1 - m.pink) * 0.6 + m.ears * 0.4);
    const inv = (name: string, sx: number, sy: number, sz: number) => {
      const i = this.skeleton.bones.indexOf(this.bones[name]!),
        p = this.at.get(name)!;
      this.skeleton.boneInverses[i]!.makeScale(sx, sy, sz).multiply(toJoint.makeTranslation(-p.x, -p.y, -p.z));
    };
    for (let i = 1; i <= 12; i++) {
      const thick = THREE.MathUtils.lerp(1, m.tail, Math.min(1, (i - 1) / 3) * 0.55);
      inv(`tail${i}`, thick, thick, m.tail);
    }
    for (const s of ['l', 'r']) {
      this.limb(`humerus_${s}`, `radius_${s}`, m.legs);
      this.limb(`radius_${s}`, `hand_${s}`, m.legs);
      this.limb(`femur_${s}`, `tibia_${s}`, m.legs);
      this.limb(`tibia_${s}`, `foot_${s}`, m.legs);
      if (coat.dumbo) inv(`ear_${s}`, 1.12, 1.0, 1.06);
      else inv(`ear_${s}`, 1, 1, 1);
    }
    this.skeleton.moved = true;
  }
  private limb(name: string, next: string, k: number): void {
    const p = this.at.get(name)!,
      i = this.skeleton.bones.indexOf(this.bones[name]!),
      t = THREE.MathUtils.lerp(1, k, 0.45),
      s = k - t;
    DIR.copy(this.at.get(next)!).sub(p).normalize();
    const { x, y, z } = DIR;
    this.skeleton.boneInverses[i]!.set(
      t + s * x * x,
      s * x * y,
      s * x * z,
      0,
      s * x * y,
      t + s * y * y,
      s * y * z,
      0,
      s * x * z,
      s * y * z,
      t + s * z * z,
      0,
      0,
      0,
      0,
      1,
    ).multiply(toJoint.makeTranslation(-p.x, -p.y, -p.z));
  }

  /** breath swells the chest a little; lids and tongue come from the animator. bunch: a trunk that is folded up spreads at the belly and the neck. */
  setMorphs(m: Morph, blinkL: number, blinkR: number, breath: number, lick: number, bunch: number): void {
    const w = this.weights,
      k = this.assets.morphs,
      f = m.fat + breath * 0.075 + bunch * (0.8 - 0.4 * Math.max(0, m.fat));
    w[k.blink_l!] = blinkL;
    w[k.blink_r!] = blinkR;
    w[k.pup!] = m.pup;
    w[k.newborn!] = m.pink;
    w[k.fat!] = Math.max(0, f);
    w[k.thin!] = Math.max(0, -f);
    w[k.belly!] = Math.min(1, m.belly + breath * 0.03 + bunch * 0.55);
    w[k.lick!] = lick;
    this.mats.uniforms.uPup.value.y = 0.5 * (blinkL + blinkR);
    this.mats.uniforms.uPup.value.z = 1 - m.eyesOpen;
    this.eyes.visible = Math.min(blinkL, blinkR) < 0.97;
    const jaw = this.bones.jaw!.quaternion;
    this.mouth.visible = this.level < 2 && (lick > 0.01 || Math.abs(jaw.x) > 0.008);
  }

  /** Tells the materials where the limbs are, once the joints have moved. */
  setLimbs(on: boolean): void {
    const out = this.mats.uniforms.uLimb.value,
      s = this.root.scale.x;
    if (!on) {
      out[3] = 0;
      return;
    }
    for (let i = 0; i < LIMBS; i++) {
      const [a, b, r] = this.rods[i]!,
        A = a.matrixWorld.elements,
        B = b.matrixWorld.elements;
      for (let c = 0; c < 3; c++) {
        out[i * 8 + c] = A[12 + c]!;
        out[i * 8 + 4 + c] = B[12 + c]!;
      }
      out[i * 8 + 3] = r * s;
    }
  }

  /** Rest position of a named joint in model space. */
  joint(name: string): THREE.Vector3 {
    return this.at.get(name)!;
  }
  dispose(): void {
    this.root.removeFromParent();
    this.skeleton.dispose();
    for (const m of this.mats.all) m.dispose();
    for (const p of this.parts) p.removeFromParent();
  }
}
