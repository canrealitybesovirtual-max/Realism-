/**
 * The player's own arm: a skinned hand and a knitted sleeve. The file holds a right arm; the left one is its mirror image.
 * Hand space: fingers along -Z, back of the hand +Y, thumb on the inner side.
 */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DETAIL_LAYER } from '../../render/quality';
import { FINGER_JOINTS, POSE_SIZE } from './poses';

export type Side = 1 | -1; // 1 right, -1 left
/** Elbow to wrist, metres. */
export const FOREARM = 0.2173;
/** Sleeve beyond the elbow. */
const UPPER = 0.24;
const SWEATER = new THREE.Color(0.3, 0.345, 0.375);

export interface HandAssets {
  arm(side: Side): Arm;
  dispose(): void;
}

/** `small` keeps the textures at half size, for devices short of memory. */
export async function loadHand(small: boolean, base = `${import.meta.env.BASE_URL}assets/hand/`): Promise<HandAssets> {
  const tex = async (name: string, srgb: boolean, size: number): Promise<THREE.Texture> => {
    const r = await fetch(base + name);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    const o: ImageBitmapOptions = {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
      ...(small && { resizeWidth: size / 2, resizeHeight: size / 2, resizeQuality: 'high' }),
    };
    const t = new THREE.Texture((await createImageBitmap(await r.blob(), o)) as unknown as HTMLImageElement);
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const [gltf, colour, bumps, rough, stitch, knit] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}hand.glb`),
    tex('skin_c.webp', true, 2048),
    tex('skin_n.webp', false, 2048),
    tex('skin_r.webp', false, 1024),
    tex('knit_c.webp', true, 1024),
    tex('knit_n.webp', false, 1024),
  ]);
  const skin = new THREE.MeshPhysicalMaterial({
    name: 'skin',
    map: colour,
    normalMap: bumps,
    roughnessMap: rough,
    roughness: 1,
    ior: 1.4,
    sheen: 0.18,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(1, 0.78, 0.66),
  });
  underSkin(skin);
  const wool = new THREE.MeshPhysicalMaterial({
    name: 'jumper',
    map: stitch,
    normalMap: knit,
    color: SWEATER,
    roughness: 0.95,
    specularIntensity: 0.35,
    sheen: 0.55,
    sheenRoughness: 0.6,
    sheenColor: SWEATER.clone().lerp(new THREE.Color(1, 1, 1), 0.35),
  });
  return {
    arm: side => new Arm(clone(gltf.scene), side, skin, wool),
    dispose() {
      for (const t of [colour, bumps, rough, stitch, knit]) t.dispose();
      skin.dispose();
      wool.dispose();
      gltf.scene.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    },
  };
}

/** Light that enters living skin comes out again a little further on, red first: the edge of a shadow glows warm instead of going grey. */
function underSkin(m: THREE.MeshPhysicalMaterial): void {
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_physical_pars_fragment>',
      /* glsl */ `#include <lights_physical_pars_fragment>
void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  const vec3 spread = vec3( 0.34, 0.12, 0.07 );
  float d = dot( geometryNormal, directLight.direction );
  vec3 wrapped = saturate( ( d + spread ) / ( ( 1.0 + spread ) * ( 1.0 + spread ) ) );
  reflectedLight.directDiffuse += max( wrapped - saturate( d ), vec3( 0.0 ) ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin`,
    );
  };
  m.customProgramCacheKey = () => 'skin1';
}

const q = new THREE.Quaternion(),
  inv = new THREE.Quaternion(),
  qh = new THREE.Quaternion(),
  qf = new THREE.Quaternion(),
  M = new THREE.Matrix4(),
  e = new THREE.Euler(0, 0, 0, 'YXZ');
const X = new THREE.Vector3(),
  Y = new THREE.Vector3(),
  Z = new THREE.Vector3(),
  R = new THREE.Vector3(),
  W = new THREE.Vector3(),
  E = new THREE.Vector3(),
  S = new THREE.Vector3(),
  AXIS = new THREE.Vector3(0, 0, 1);
const basis = (y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion): void => {
  Y.copy(y).addScaledVector(z, -y.dot(z));
  if (Y.lengthSq() < 1e-8) Y.set(z.y, -z.x, 0.001);
  Y.normalize();
  X.crossVectors(Y, z);
  out.setFromRotationMatrix(M.makeBasis(X, Y, z));
};

/** Kept apart from still things: three looks a shadow material up again whenever a skinned mesh follows a plain one. */
const armDepth = new THREE.MeshDepthMaterial();

export class Arm {
  readonly root = new THREE.Group();
  /** Carries whatever the fingers hold: a frame in hand space (see `Grip`). */
  readonly palm = new THREE.Group();
  private readonly fingers: THREE.Object3D[];
  private readonly rest: THREE.Quaternion[];
  private readonly fore: THREE.Object3D;
  private readonly hand: THREE.Object3D;
  private readonly twist: THREE.Object3D[];
  private readonly upper: THREE.Object3D;
  private readonly wristAt = new THREE.Vector3();

  constructor(
    scene: THREE.Object3D,
    readonly side: Side,
    skin: THREE.Material,
    wool: THREE.Material,
  ) {
    const get = (n: string): THREE.Object3D => {
      const o = scene.getObjectByName(n);
      if (!o) throw new Error(`hand.glb: ${n} is missing`);
      return o;
    };
    this.root.add(scene);
    this.root.name = side > 0 ? 'right arm' : 'left arm';
    this.root.scale.x = side;
    this.root.visible = false;
    for (const [n, m] of [
      ['skin', skin],
      ['sleeve', wool],
    ] as const) {
      const o = get(n) as THREE.SkinnedMesh;
      o.material = m;
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = true;
      o.customDepthMaterial = armDepth;
    }
    this.fingers = FINGER_JOINTS.map(get);
    this.rest = this.fingers.map(f => f.quaternion.clone());
    this.fore = get('forearm');
    this.hand = get('hand');
    this.upper = get('upper');
    this.twist = ['elbow', 'fore1', 'fore2'].map(get);
    this.wristAt.copy(this.hand.position);
    this.hand.add(this.palm);
    // Neither the mirror wall nor the reflections should show a pair of arms without a body.
    this.root.traverse(o => o.layers.set(DETAIL_LAYER));
  }

  /** Bends the fingers: curl, spread and roll of every joint, radians. */
  bend(pose: Float32Array): void {
    for (let i = 0, k = 0; k < POSE_SIZE; i++, k += 3)
      this.fingers[i]!.quaternion.copy(this.rest[i]!).multiply(q.setFromEuler(e.set(-pose[k]!, pose[k + 1]!, pose[k + 2]!)));
  }

  /** Puts the arm into the world. `turn` is the hand's frame; the elbow only gives a direction, the forearm keeps its length. */
  place(wrist: THREE.Vector3, turn: THREE.Quaternion, elbow: THREE.Vector3, shoulder: THREE.Vector3): void {
    // A mirrored arm is worked out in the mirror.
    const s = this.side;
    W.copy(wrist);
    W.x *= s;
    E.copy(elbow);
    E.x *= s;
    S.copy(shoulder);
    S.x *= s;
    qh.copy(turn);
    if (s < 0) {
      qh.y = -qh.y;
      qh.z = -qh.z;
    }
    Z.subVectors(E, W).normalize();
    basis(R.set(0, 1, 0).applyQuaternion(qh), Z, qf);
    this.fore.quaternion.copy(qf);
    this.fore.position.copy(E.copy(W).sub(R.copy(this.wristAt).applyQuaternion(qf)));
    this.hand.quaternion.copy(inv.copy(qf).invert()).multiply(qh);
    // The two bones of the forearm roll over each other: the sleeve turns fully at the cuff and not at all at the elbow.
    Y.set(0, 1, 0).applyQuaternion(qf);
    R.set(0.5, 1, 0)
      .addScaledVector(Z, -(0.5 * Z.x + Z.y))
      .normalize();
    let turned = Math.atan2(sine(Y, R, Z), Y.dot(R));
    if (turned < -1.3) turned += Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const t = this.twist[i]!;
      t.quaternion.copy(qf).multiply(q.setFromAxisAngle(AXIS, turned * (1 - i / 3)));
      t.position.copy(E);
    }
    const far = Z.subVectors(S, E).length();
    basis(R, Z.multiplyScalar(1 / far), this.upper.quaternion);
    this.upper.position.copy(E);
    // Leaning in brings the shoulder closer than the camera shows; the sleeve always reaches to where it leaves the picture.
    this.upper.scale.z = Math.max(1, far / UPPER);
  }
}
/** Sine of the turn from a to b about n. */
const sine = (a: THREE.Vector3, b: THREE.Vector3, n: THREE.Vector3): number =>
  (a.y * b.z - a.z * b.y) * n.x + (a.z * b.x - a.x * b.z) * n.y + (a.x * b.y - a.y * b.x) * n.z;
