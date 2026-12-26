/** The player's real arm, bones and skin, posed on the processor: where its fingertips are, and every corner of hand and sleeve. */
import { SkinnedMesh, Vector3, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import handUrl from '../public/assets/hand/hand.glb?url&inline';
import { Arm, type Side } from '../src/player/hand/model';
import type { Bones } from './playkit';

export type Tip = 'index' | 'middle' | 'ring' | 'pinky' | 'thumb';
export const TIPS: readonly Tip[] = ['index', 'middle', 'ring', 'pinky', 'thumb'];

/** One of its two meshes: world positions, three numbers a corner, after `pose`. */
export class Hide {
  readonly at: Float32Array;
  readonly count: number;
  /** The joint each corner follows most. */
  readonly bone: string[] = [];
  constructor(readonly mesh: SkinnedMesh) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes,
      { bones } = mesh.skeleton;
    this.count = position!.count;
    this.at = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      let k = 0;
      for (let j = 1; j < 4; j++) if (skinWeight!.getComponent(i, j) > skinWeight!.getComponent(i, k)) k = j;
      this.bone.push(bones[skinIndex!.getComponent(i, k)]!.name);
    }
  }
  pose(): void {
    const v = new Vector3();
    for (let i = 0; i < this.count; i++)
      this.mesh
        .applyBoneTransform(i, v.fromBufferAttribute(this.mesh.geometry.attributes.position!, i))
        .applyMatrix4(this.mesh.matrixWorld)
        .toArray(this.at, i * 3);
  }
}

export class RealArm {
  readonly skin: Hide;
  readonly sleeve: Hide;
  private readonly ends: number[];
  private constructor(
    readonly arm: Arm,
    readonly side: Side,
  ) {
    const get = (n: string): Hide => new Hide(arm.root.getObjectByName(n) as SkinnedMesh);
    this.skin = get('skin');
    this.sleeve = get('sleeve');
    // The corner of each last bone that lies farthest from where that bone begins.
    this.skin.pose();
    this.ends = TIPS.map(t => {
      const from = arm.root.getObjectByName(`${t}_3`)!.getWorldPosition(new Vector3()),
        v = new Vector3();
      let best = 0,
        d = -1;
      this.skin.bone.forEach((b, i) => {
        const e = b === `${t}_3` ? v.fromArray(this.skin.at, i * 3).distanceTo(from) : -1;
        if (e > d) [d, best] = [e, i];
      });
      return best;
    });
  }
  private static scene: Promise<Object3D> | null = null;
  static async load(side: Side): Promise<RealArm> {
    const scene = await (RealArm.scene ??= new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(Uint8Array.from(atob(handUrl.slice(handUrl.indexOf(',') + 1)), c => c.charCodeAt(0)).buffer, '')
        .then(g => g.scene)),
      none = undefined as never;
    return new RealArm(new Arm(clone(scene), side, none, none), side);
  }
  /** As the player's arm stands at this moment. */
  like(b: Bones): this {
    this.arm.bend(b.bent);
    this.arm.place(b.at, b.turn, b.elbow, b.shoulder);
    this.arm.root.updateMatrixWorld(true);
    return this;
  }
  /** Works out all of the skin, and gives one fingertip. */
  tip(t: Tip, out = new Vector3()): Vector3 {
    const { mesh } = this.skin,
      i = this.ends[TIPS.indexOf(t)]!;
    return mesh.applyBoneTransform(i, out.fromBufferAttribute(mesh.geometry.attributes.position!, i)).applyMatrix4(mesh.matrixWorld);
  }
}
