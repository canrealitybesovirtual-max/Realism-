/** Hands and rats with their real skins, posed on the processor: for tests that have to know what lies against what. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import handUrl from '../public/assets/hand/hand.glb?url&inline';
import ratUrl from '../public/assets/rat/rat_lod2.glb?url&inline';
import { Arm, type Side } from '../src/player/hand/model';
import { POSE_SIZE } from '../src/player/hand/poses';
import { Flesh, touch, type Touch } from '../tools/frames/flesh';
import { info, type Doll } from './bodykit';
import type { Bones } from './playkit';

async function read(url: string): Promise<THREE.Group> {
  await MeshoptDecoder.ready;
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0));
  return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer, '')).scene;
}
/** Arms with their real skin, for `play`. */
export interface Skins {
  arm(side: Side): Bones;
}
/** A rat as it is drawn from across the room, before any bone has moved. */
let fur: THREE.SkinnedMesh;
export async function skins(): Promise<Skins> {
  const [hand, rat] = await Promise.all([read(handUrl), read(ratUrl)]),
    plain = new THREE.MeshBasicMaterial();
  fur = rat.getObjectByName('body') as THREE.SkinnedMesh;
  return {
    arm(side) {
      const a = new Arm(clone(hand), side, plain, plain),
        place = a.place.bind(a),
        bend = a.bend.bind(a),
        at = {
          at: new THREE.Vector3(),
          turn: new THREE.Quaternion(),
          elbow: new THREE.Vector3(),
          shoulder: new THREE.Vector3(),
          bent: new Float32Array(POSE_SIZE),
        };
      a.root.userData.bones = a;
      return Object.assign(a, at, {
        place(wrist: THREE.Vector3, turn: THREE.Quaternion, elbow: THREE.Vector3, shoulder: THREE.Vector3) {
          at.at.copy(wrist);
          at.turn.copy(turn);
          at.elbow.copy(elbow);
          at.shoulder.copy(shoulder);
          place(wrist, turn, elbow, shoulder);
        },
        bend(p: Float32Array) {
          at.bent.set(p);
          bend(p);
        },
      });
    },
  };
}

const hands = new WeakMap<Bones, Flesh>();
/** The skin of a hand as it is now. */
export function handSkin(a: Bones): Flesh {
  let f = hands.get(a);
  a.root.updateMatrixWorld(true);
  if (!f) hands.set(a, (f = new Flesh(a.root.getObjectByName('skin') as THREE.SkinnedMesh)));
  f.pose();
  return f;
}
const furs = new WeakMap<Doll, Flesh>();
/** The skin of a rat as it is now. */
function ratSkin(d: Doll): Flesh {
  let f = furs.get(d);
  if (!f) {
    const own = new THREE.SkinnedMesh(fur.geometry),
      names = fur.skeleton.bones.map(b => b.name),
      { pup, fat, belly } = d.rt.morph;
    own.bind(
      new THREE.Skeleton(
        names.map(n => d.bones[n]!),
        names.map(n => {
          const [x, y, z] = info.joints.find(j => j.name === n)!.at;
          return new THREE.Matrix4().makeTranslation(-x, -y, -z);
        }),
      ),
      new THREE.Matrix4(),
    );
    // (Two for the eyelids come first.)
    f = new Flesh(own, { weights: [0, 0, pup, Math.max(0, fat), Math.max(0, -fat), belly, 0], names: { pup: 2, fat: 3, thin: 4, belly: 5 } });
    furs.set(d, f);
  }
  f.pose();
  return f;
}
/** How a hand lies against a rat (null: nowhere near). */
export const against = (a: Bones, d: Doll): Touch | null => touch(handSkin(a), ratSkin(d), d.rt.body.pos.y + 0.03 * d.root.scale.x);
