import * as THREE from 'three';
import { sound } from './finite';

/**
 * The dark a body leaves where it rests: every rat in the scene is a few spheres that take away part of the sky and room light
 * from whatever is close to them, bedding, bed linen, floor or another rat. Worked out per pixel, so it needs no extra picture,
 * is the same on every quality level and never lags behind the animal.
 */
const MOST = 24;
/** Skeleton joints (names fixed in docs/ARCHITECTURE.md) and the radius of body and coat round them for an adult, metres. */
const PARTS = [
  ['pelvis', 0.045],
  ['spine3', 0.043],
  ['head', 0.027],
] as const;

/** x, y, z, radius each. The first is a sphere round them all (radius 0 = nobody about). A plain array: three copies uniform vectors
 *  for every material, but passes numbers like these on by reference, so all materials read this one. */
const bodies = new Float32Array((MOST + 1) * 4);
/** For the tests. */
export const seenBodies: Readonly<Float32Array> = bodies;
const put = (i: number, x: number, y: number, z: number, r: number): void => {
  bodies[i * 4] = x;
  bodies[i * 4 + 1] = y;
  bodies[i * 4 + 2] = z;
  bodies[i * 4 + 3] = r;
};

export const BODY_GLSL = /* glsl */ `
uniform vec4 uBody[ ${MOST + 1} ];
// Share of the surrounding light that still reaches a surface point.
float bodyShade( vec3 p, vec3 n ) {
  vec3 a = p - uBody[ 0 ].xyz;
  if ( dot( a, a ) > uBody[ 0 ].w * uBody[ 0 ].w ) return 1.0;
  float open = 1.0;
  for ( int i = 1; i <= ${MOST}; i ++ ) {
    vec4 b = uBody[ i ];
    if ( b.w <= 0.0 ) break;
    vec3 v = b.xyz - p; float q = dot( v, v ), r = b.w * b.w;
    if ( q > r * 40.0 ) continue;
    open *= 1.0 - 0.92 * min( 1.0, max( 0.0, dot( n, v ) ) * inversesqrt( q ) * r / max( q, r * 0.6 ) );
  }
  // Never quite black: the coat itself throws some light on what it lies against.
  return 0.14 + 0.86 * open;
}
`;

/** Every built-in lit material gets the list; called once, before any material is compiled. */
export function installBodies(): void {
  const L = THREE.ShaderLib as unknown as Record<string, { uniforms: Record<string, THREE.IUniform> }>;
  for (const k of ['standard', 'physical', 'lambert', 'phong']) L[k].uniforms.uBody = { value: bodies };
}

interface Seen {
  root: THREE.Object3D;
  joints: THREE.Object3D[];
  far: number;
}
const nearest = (a: Seen, b: Seen): number => a.far - b.far;

export class ContactShade {
  private readonly rats: Seen[] = [];
  private children = -1;
  private readonly box = new THREE.Box3();
  private readonly at = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {}

  private look(): void {
    this.rats.length = 0;
    for (const root of this.scene.children) {
      if (root.userData.ratId === undefined) continue;
      const joints = PARTS.map(([n]) => root.getObjectByName(n)).filter(o => o !== undefined);
      if (joints.length === PARTS.length) this.rats.push({ root, joints, far: 0 });
    }
    this.children = this.scene.children.length;
  }

  /** The rats nearest to the camera first; more than a handful in one picture are too small to matter. */
  update(camera: THREE.Vector3): void {
    let known = this.scene.children.length === this.children;
    for (const r of this.rats) {
      known &&= r.root.parent === this.scene;
      r.far = r.root.position.distanceToSquared(camera);
    }
    if (!known) this.look();
    if (this.rats.length * PARTS.length > MOST) this.rats.sort(nearest);
    this.box.makeEmpty();
    let n = 0,
      reach = 0;
    for (const { root, joints } of this.rats) {
      if (n >= MOST) break;
      if (!root.visible) continue;
      for (let i = 0; i < PARTS.length; i++) {
        const e = joints[i].matrixWorld.elements,
          r = PARTS[i][1] * root.scale.x;
        // One bad joint would reach every surface in the room through the sphere round them all.
        if (!sound(PARTS[i][0], e[12], e[13], e[14], r)) continue;
        put(++n, e[12], e[13], e[14], r);
        this.box.expandByPoint(this.at.set(e[12], e[13], e[14]));
        reach = Math.max(reach, r);
      }
    }
    if (n < MOST) put(n + 1, 0, 0, 0, 0);
    if (n === 0) {
      put(0, 0, 0, 0, 0);
      return;
    }
    this.box.getCenter(this.at);
    put(0, this.at.x, this.at.y, this.at.z, this.box.max.distanceTo(this.at) + reach * 6.4);
  }
}
