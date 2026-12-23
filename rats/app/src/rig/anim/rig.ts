import * as THREE from 'three';

type V3 = [number, number, number];
type Range = [number, number];

/** The parts of `public/assets/rat/rig.json` the animator reads (metres and radians in model space, identity rest rotations). */
export interface RigInfo {
  joints: { name: string; parent: string | null; at: V3 }[];
  tailTip: V3;
  tailRadius: number[];
  limits: Record<string, { x: Range; y: Range; z: Range }>;
  points: Record<string, { bone: string; at: V3 }>;
  eye: { radius: number; axis_l: V3; axis_r: V3 };
  body: { bone: string; z: number; halfWidth: number; top: number; bottom: number }[];
}

/** Bone order: parents always come before their children. */
export const BONES = [
  'root',
  'pelvis',
  'spine1',
  'spine2',
  'spine3',
  'spine4',
  'neck',
  'head',
  'jaw',
  'nose',
  'ear_l',
  'ear_r',
  'eye_l',
  'eye_r',
  'whisk_l',
  'whisk_r',
  'scapula_l',
  'humerus_l',
  'radius_l',
  'hand_l',
  'fingers_l',
  'scapula_r',
  'humerus_r',
  'radius_r',
  'hand_r',
  'fingers_r',
  'femur_l',
  'tibia_l',
  'foot_l',
  'toes_l',
  'femur_r',
  'tibia_r',
  'foot_r',
  'toes_r',
  'tail1',
  'tail2',
  'tail3',
  'tail4',
  'tail5',
  'tail6',
  'tail7',
  'tail8',
  'tail9',
  'tail10',
  'tail11',
  'tail12',
] as const;
export const TAIL = 12;

/** Rest geometry and joint limits, indexed like BONES. */
export class Rig {
  readonly at: THREE.Vector3[] = [];
  /** Offset from the parent joint. */
  readonly off: THREE.Vector3[] = [];
  readonly lim: Float64Array[] = [];
  readonly tailLen: number[] = [];
  readonly tailDir: THREE.Vector3[] = [];
  readonly eyeAxis: THREE.Vector3[];
  readonly bite: THREE.Vector3;
  readonly nose: THREE.Vector3;
  constructor(readonly info: RigInfo) {
    const by = new Map(info.joints.map((j) => [j.name, j]));
    for (const name of BONES) {
      const j = by.get(name);
      if (!j) throw new Error(`rig: joint ${name} is missing`);
      const p = new THREE.Vector3(...j.at),
        up = j.parent ? by.get(j.parent)! : null;
      this.at.push(p);
      this.off.push(up ? p.clone().sub(new THREE.Vector3(...up.at)) : p.clone());
      const l = info.limits[name];
      this.lim.push(new Float64Array(l ? [...l.x, ...l.y, ...l.z] : [-9, 9, -9, 9, -9, 9]));
    }
    const t1 = BONES.indexOf('tail1');
    for (let i = 0; i < TAIL; i++) {
      const next = i + 1 < TAIL ? this.at[t1 + i + 1]! : new THREE.Vector3(...info.tailTip),
        d = next.clone().sub(this.at[t1 + i]!);
      this.tailLen.push(d.length());
      this.tailDir.push(d.normalize());
    }
    this.eyeAxis = [new THREE.Vector3(...info.eye.axis_l), new THREE.Vector3(...info.eye.axis_r)];
    const pt = (n: string) => new THREE.Vector3(...info.points[n]!.at);
    this.bite = pt('bite');
    this.nose = pt('nose');
  }
}
export const bone = (n: (typeof BONES)[number]): number => BONES.indexOf(n);
