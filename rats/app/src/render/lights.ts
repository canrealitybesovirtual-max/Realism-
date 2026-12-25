import * as THREE from 'three';
import { BEAM } from './chunks';
import { sound } from './finite';
import type { LightMaps } from './lightmaps';

/** Solid parts of the window in its plane: y from, to, z from, to; a few millimetres in from their edges. */
export const SASHES = [
  [0.0, 2.9, -1.258, -1.109],
  [0.0, 2.9, -0.43, -0.226],
  [0.0, 2.9, 0.503, 0.707],
  [0.0, 2.9, 1.387, 1.535],
  [0.0, 0.103, -1.2, 1.5],
  [2.748, 2.9, -1.2, 1.5],
] as const;

const WIN = { x: 1.8, y0: 0.0, y1: 2.86, z0: -1.21, z1: 1.49 };

/**
 * The picture a light draws its shadows into. three would pair the depth with four bytes of colour per point that nobody reads: here it is one.
 * Returns true when the size changed and it has to be drawn anew.
 */
function mapSize(s: THREE.DirectionalLightShadow, n: number): boolean {
  if (s.mapSize.x === n) return false;
  s.mapSize.set(n, n);
  s.map?.depthTexture?.dispose();
  s.map?.dispose();
  const depth = new THREE.DepthTexture(n, n, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  s.map = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, depthTexture: depth });
  s.camera.updateProjectionMatrix();
  s.needsUpdate = true;
  return true;
}

/** Draws a mesh into the shadow maps of these lights only. In every other picture it would cost its pixels and show nothing. */
export function shadowOnly(m: THREE.Mesh, ...lights: { readonly light: THREE.DirectionalLight }[]): void {
  m.intersectsFrustum = f => lights.some(l => l.light.shadow.getFrustum() === f);
  m.userData.shade = true;
}

const shade = new THREE.MeshDepthMaterial(),
  FAR_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;
/** A material like the one three draws the shadow of a mesh with (getDepthMaterial in its WebGLShadowMap), to make its shader ahead of time. */
export function shadeOf(m: THREE.Mesh): THREE.Material {
  const { side, shadowSide, map } = m.material as THREE.MeshStandardMaterial;
  return Object.assign(m.customDepthMaterial ?? shade, { side: shadowSide ?? FAR_SIDE[side], map });
}

/**
 * Direct sun or moon. Its shadow camera is fitted to the window as seen from the sun, so every texel lands in the beam;
 * a wall with a hole in it, drawn only into the shadow map, cuts the beam to the opening.
 */
export class Beam {
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  private centre = new THREE.Vector3(WIN.x, (WIN.y0 + WIN.y1) / 2, (WIN.z0 + WIN.z1) / 2);
  private last = new THREE.Vector3();
  private since = 0;
  private p = new THREE.Vector3();
  /** The wall round the window, for shadow maps only. */
  readonly wall = new THREE.Mesh(frameGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));

  constructor(scene: THREE.Scene) {
    const l = this.light;
    l.castShadow = true;
    l.shadow.autoUpdate = false;
    l.shadow.needsUpdate = true;
    l.shadow.bias = -0.00045;
    l.shadow.normalBias = 0.0035;
    l.shadow.camera.near = BEAM.near;
    l.shadow.camera.far = BEAM.far;
    l.target.position.copy(this.centre);
    scene.add(l, l.target);
    this.wall.castShadow = true;
    this.wall.name = 'window wall shadow';
    this.wall.matrixAutoUpdate = false;
    scene.add(this.wall);
  }
  /** Returns true when the map was thrown away and has to be drawn anew. */
  size(n: number): boolean {
    return mapSize(this.light.shadow, n);
  }
  /** soft: 1 for the sun; the moon's edges are drawn wider, as an eye that can hardly see them does. */
  aim(dir: THREE.Vector3, colour: THREE.Color, soft: number, force: boolean, dt: number, every: number): void {
    const l = this.light;
    this.since += dt;
    l.color.copy(colour);
    if (colour.g < 1e-5) return;
    // Half a tenth of a degree of travel, or the refresh interval (things in the beam move), or the curtain.
    if (!force && this.last.distanceToSquared(dir) < 1e-6 && this.since < every) return;
    this.since = 0;
    this.last.copy(dir);
    l.position.copy(this.centre).addScaledVector(dir, BEAM.off);
    l.updateMatrixWorld();
    l.target.updateMatrixWorld();
    const c = l.shadow.camera;
    c.position.copy(l.position);
    c.lookAt(this.centre);
    c.updateMatrixWorld();
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (let i = 0; i < 4; i++) {
      this.p.set(WIN.x, i & 1 ? WIN.y1 : WIN.y0, i & 2 ? WIN.z1 : WIN.z0).applyMatrix4(c.matrixWorldInverse);
      x0 = Math.min(x0, this.p.x);
      x1 = Math.max(x1, this.p.x);
      y0 = Math.min(y0, this.p.y);
      y1 = Math.max(y1, this.p.y);
    }
    c.left = x0 - 0.02;
    c.right = x1 + 0.02;
    c.bottom = y0 - 0.02;
    c.top = y1 + 0.02;
    c.updateProjectionMatrix();
    l.shadow.radius = (-2 * soft) / (x1 - x0 + y1 - y0); // read by beamShadow in chunks.ts
    l.shadow.needsUpdate = true;
  }
}

function frameGeometry(): THREE.BufferGeometry {
  const X = WIN.x + 0.03,
    R = 6,
    q: number[] = [];
  const quad = (y0: number, y1: number, z0: number, z1: number) => q.push(X, y0, z0, X, y1, z0, X, y1, z1, X, y0, z0, X, y1, z1, X, y0, z1);
  quad(-R, WIN.y0, -R, R);
  quad(WIN.y1, R, -R, R);
  quad(WIN.y0, WIN.y1, -R, WIN.z0);
  quad(WIN.y0, WIN.y1, WIN.z1, R);
  // The sun must not find the hairlines between posts and rails either.
  for (const [y0, y1, z0, z1] of SASHES) quad(y0, y1, z0, z1);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
}

/**
 * Soft light from the strongest source in the room, only for moving things: it models them and gives them a soft shadow.
 * The room itself is lit by its light maps; its materials use this light's shadow to dim the baked light (roomMaterial.ts).
 */
export class KeyLight {
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  readonly dir = new THREE.Vector3(1, 0.4, 0);
  /** Share of the baked light at the focus that comes from this direction. */
  share = 0.5;
  private focus = new THREE.Vector3(1e3, 0, 0);
  private want = new THREE.Vector3();
  private s = new THREE.Vector3();
  private l = new THREE.Vector3();
  private all = new THREE.Color();
  private toward = new THREE.Color();
  private started = false;
  private turn = 0;
  private readonly wire = new WeakSet<THREE.Object3D>();

  constructor(scene: THREE.Scene, room: THREE.Object3D, alsoStill: readonly THREE.Object3D[]) {
    const l = this.light;
    l.castShadow = true;
    l.shadow.bias = -0.0008;
    l.shadow.normalBias = 0.002;
    l.shadow.radius = 9;
    l.shadow.autoUpdate = false;
    const c = l.shadow.camera;
    c.near = 0.1;
    c.far = 5;
    c.left = c.bottom = -0.78;
    c.right = c.top = 0.78;
    scene.add(l, l.target);
    // The room casts sun shadows but not key shadows: those are already in the light maps.
    room.traverse(this.spare);
    for (const o of alsoStill) o.traverse(this.spare);
  }
  /** Leaves a mesh out of this light's shadow map. */
  private readonly spare = (o: THREE.Object3D): void => {
    const m = o as THREE.Mesh,
      c = this.light.shadow.camera;
    if (!m.isMesh) return;
    let start = 0,
      count = Infinity;
    m.onBeforeShadow = (_r, _o, _c, sc, g) => {
      if (sc !== c) return;
      start = g.drawRange.start;
      count = g.drawRange.count;
      g.setDrawRange(0, 0);
    };
    m.onAfterShadow = (_r, _o, _c, sc, g) => {
      if (sc === c) g.setDrawRange(start, count);
    };
  };
  /** Cage wire is two millimetres thick: before a lampshade or a window it throws no shadow to speak of, only the sun draws it. */
  private readonly thin = (o: THREE.Object3D): void => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name !== 'wire' || this.wire.has(m)) return;
    this.wire.add(m);
    this.spare(m);
  };
  /** Looks through what has been put into the room since. */
  spareWire(scene: THREE.Scene): void {
    scene.traverse(this.thin);
  }

  size(n: number): boolean {
    this.light.shadow.radius = (9 * n) / 1024;
    return mapSize(this.light.shadow, n);
  }
  update(
    dt: number,
    cam: THREE.Vector3,
    fwd: THREE.Vector3,
    cage: THREE.Vector3,
    src: readonly THREE.Vector4[],
    maps: LightMaps,
    every: number,
  ): void {
    // Around the cage while it is close or in view; else in front of the player, wherever a rat has been let out.
    const to = this.s.subVectors(cage, cam),
      d = to.length();
    if (d < 1.7 || to.dot(fwd) / d > 0.8) this.want.copy(cage);
    else {
      this.want.copy(cam).addScaledVector(fwd, 1.1);
      this.want.y = Math.min(this.want.y, 0.55);
      this.want.multiplyScalar(4).round().multiplyScalar(0.25);
    }
    if (!this.focus.equals(this.want)) this.turn = 0;
    this.light.shadow.needsUpdate ||= this.turn++ % every === 0;
    this.focus.copy(this.want);
    this.l.set(0, 1e-5, 0);
    for (const q of src) {
      const v = this.s.set(q.x, q.y, q.z).sub(this.focus),
        r2 = v.lengthSq();
      this.l.addScaledVector(v, q.w / Math.sqrt(r2) / (r2 + 0.35));
    }
    this.l.normalize();
    if (this.l.y < 0.5) {
      this.l.y = 0.5;
      this.l.normalize();
    }
    if (!sound('key light', this.l.x, this.l.y, this.l.z)) this.l.copy(this.dir);
    // Glide between sources when a lamp goes on, so the shadow swings instead of jumping.
    if (this.started) this.dir.lerp(this.l, 1 - Math.exp(-dt * 7)).normalize();
    else {
      this.dir.copy(this.l);
      this.started = true;
    }
    maps.irradiance(this.focus, this.dir, this.toward);
    this.s.copy(this.dir).negate();
    maps.irradiance(this.focus, this.s, this.all);
    const t = this.toward.g + 1e-7,
      contrast = Math.max(0, 1 - this.all.g / t);
    this.share = 0.42 + 0.45 * contrast;
    const L = this.light;
    L.color.copy(this.toward).multiplyScalar(0.42 + 0.4 * contrast);
    L.intensity = 1;
    L.target.position.copy(this.focus);
    L.position.copy(this.focus).addScaledVector(this.dir, 2.2);
    L.target.updateMatrixWorld();
  }
}
