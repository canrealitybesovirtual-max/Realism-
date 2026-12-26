import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ADULT, runtime, STEP, view } from '../lab/anim.drive';
import rigText from '../public/assets/rat/rig.json?raw';
import skinUrl from '../public/assets/rat/rat_lod2.glb?url&inline';
import type { GameState, Minds, Morph, RatId, RatRuntime, RatView, World } from '../src/core/types';
import { Around } from '../src/rig/anim/around';
import { Animator, type AnimatorOut, type RigInfo } from '../src/rig/animator';

export const info = JSON.parse(rigText) as RigInfo;

/** A skeleton with its animator and nothing to look at. */
export class Doll {
  readonly bones: Record<string, THREE.Bone> = {};
  readonly root = new THREE.Group();
  readonly anim: Animator;
  readonly out: AnimatorOut;
  readonly view: RatView;
  constructor(
    m: Morph = ADULT,
    seed = 5,
    readonly rt: RatRuntime = runtime(m),
  ) {
    for (const j of info.joints) {
      const b = new THREE.Bone();
      b.name = j.name;
      this.bones[j.name] = b;
      (j.parent ? this.bones[j.parent]! : this.root).add(b);
    }
    this.anim = new Animator(this.bones, info, seed);
    this.out = { morphs: { blinkL: 0, blinkR: 0, breath: 0 }, root: this.root };
    this.view = view(this.root, this.bones);
  }
  tick(partner: RatView | null = null, dt = STEP): void {
    this.anim.update(this.rt, 1, dt, this.out, partner);
  }
  world(bone: string, at?: [number, number, number]): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const j = info.joints.find(k => k.name === bone)!.at;
    return this.bones[bone]!.localToWorld(at ? new THREE.Vector3(at[0] - j[0], at[1] - j[1], at[2] - j[2]) : new THREE.Vector3());
  }
}

/** Where a pointer hits a rat: round its bones, metres (as `RatView.raycast` has it). */
const PICK: [string, number][] = [
  ['pelvis', 0.036],
  ['spine1', 0.038],
  ['spine3', 0.036],
  ['spine4', 0.03],
  ['neck', 0.026],
  ['head', 0.022],
  ['nose', 0.012],
  ['tail2', 0.012],
];
const v = new THREE.Vector3(),
  w = new THREE.Vector3();
function hit(d: Doll, { ray, near, far }: THREE.Raycaster): number | null {
  let best = Infinity;
  for (const [n, r] of PICK) {
    const along = w.copy(v.setFromMatrixPosition(d.bones[n]!.matrixWorld)).sub(ray.origin).dot(ray.direction),
      rad = Math.max(0.01, r * d.root.scale.x + 0.004) + along * 0.004,
      off = Math.max(0, w.lengthSq() - along * along);
    if (along >= near && along <= far && off < rad * rad) best = Math.min(best, along - Math.sqrt(rad * rad - off));
  }
  return best === Infinity ? null : Math.max(0, best);
}
/** The real bodies of all rats, moved by their minds: they bite, lean and are hit by a ray as in the game. */
export class Bodies {
  readonly dolls = new Map<RatId, Doll>();
  readonly views = new Map<RatId, RatView>();
  private readonly around: Around;
  constructor(
    s: GameState,
    world: World,
    private readonly minds: Minds,
  ) {
    this.around = new Around(s, world);
    this.sync();
  }
  sync(): void {
    const all = this.minds.runtimes;
    for (const id of [...this.dolls.keys()]) if (!all.has(id)) (this.dolls.delete(id), this.views.delete(id));
    for (const [id, rt] of all) {
      if (this.dolls.has(id)) continue;
      rt.around ??= this.around;
      const d = new Doll(rt.morph, 5, rt);
      this.dolls.set(id, d);
      this.views.set(
        id,
        Object.assign(d.view as object, {
          id,
          paws: d.anim.down,
          touch: () => undefined,
          given: (o: THREE.Object3D) => d.anim.given(o, d.root),
          raycast: (ray: THREE.Raycaster) => hit(d, ray),
        }) as unknown as RatView,
      );
      this.move(d);
    }
  }
  private move(d: Doll, dt?: number): void {
    d.tick(d.rt.act.partner ? (this.views.get(d.rt.act.partner) ?? null) : null, dt);
    d.root.updateMatrixWorld(true);
  }
  tick(dt = STEP): void {
    for (const d of this.dolls.values()) this.move(d, dt);
  }
}

interface Acc {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
}
/** The skin the player sees from across the room (level of detail 2), posed on the processor: every vertex in the world. */
export class Skin {
  readonly count: number;
  /** World positions, three numbers a vertex, after `pose`. */
  readonly at: Float64Array;
  /** The joint each vertex follows most. */
  readonly bone: Uint8Array;
  readonly names: string[];
  private constructor(
    private readonly pos: Float32Array,
    private readonly joint: Uint8Array,
    private readonly weight: Float32Array,
    names: string[],
  ) {
    this.names = names;
    this.count = pos.length / 3;
    this.at = new Float64Array(pos.length);
    this.bone = new Uint8Array(this.count);
    for (let i = 0; i < this.count; i++) {
      let k = 0;
      for (let j = 1; j < 4; j++) if (weight[i * 4 + j]! > weight[i * 4 + k]!) k = j;
      this.bone[i] = joint[i * 4 + k]!;
    }
  }
  static async load(): Promise<Skin> {
    await MeshoptDecoder.ready;
    const f = Uint8Array.from(atob(skinUrl.slice(skinUrl.indexOf(',') + 1)), c => c.charCodeAt(0)),
      n = new DataView(f.buffer).getUint32(12, true),
      j = JSON.parse(new TextDecoder().decode(f.subarray(20, 20 + n))),
      bin = f.subarray(28 + n),
      read = (id: number): Uint8Array => {
        const a = j.accessors[id] as Acc,
          v = j.bufferViews[a.bufferView],
          e = v.extensions.EXT_meshopt_compression,
          o = e.byteOffset ?? 0,
          out = new Uint8Array(e.count * e.byteStride);
        MeshoptDecoder.decodeGltfBuffer(out, e.count, e.byteStride, bin.subarray(o, o + e.byteLength), e.mode, e.filter);
        return out;
      };
    const A = j.meshes.find((m: { name: string }) => m.name === 'body').primitives[0].attributes,
      p = new Float32Array(read(A.POSITION).buffer),
      w16 = new Uint16Array(read(A.WEIGHTS_0).buffer),
      names = j.skins[0].joints.map((k: number) => j.nodes[k].name as string);
    return new Skin(
      p,
      read(A.JOINTS_0),
      Float32Array.from(w16, x => x / 65535),
      names,
    );
  }
  private readonly mats: THREE.Matrix4[] = [];
  private readonly back = new THREE.Matrix4();
  pose(d: Doll): void {
    d.root.updateMatrixWorld(true);
    this.names.forEach((name, i) => {
      const at = info.joints.find(k => k.name === name)!.at;
      (this.mats[i] ??= new THREE.Matrix4()).copy(d.bones[name]!.matrixWorld).multiply(this.back.makeTranslation(-at[0], -at[1], -at[2]));
    });
    const { pos, joint, weight, at, mats } = this;
    for (let i = 0; i < this.count; i++) {
      const x = pos[i * 3]!,
        y = pos[i * 3 + 1]!,
        z = pos[i * 3 + 2]!;
      let a = 0,
        b = 0,
        c = 0;
      for (let k = 0; k < 4; k++) {
        const w = weight[i * 4 + k]!;
        if (w === 0) continue;
        const e = mats[joint[i * 4 + k]!]!.elements;
        a += w * (e[0]! * x + e[4]! * y + e[8]! * z + e[12]!);
        b += w * (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!);
        c += w * (e[2]! * x + e[6]! * y + e[10]! * z + e[14]!);
      }
      at[i * 3] = a;
      at[i * 3 + 1] = b;
      at[i * 3 + 2] = c;
    }
  }
}
