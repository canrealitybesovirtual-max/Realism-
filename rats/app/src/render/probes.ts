import * as THREE from 'three';

/**
 * Reflections taken from the room itself: a small cube photograph at the cage (for rats, wire, toys) and one in the middle
 * of the room (for lacquer, gold, glass), each filtered into a roughness pyramid. One cube face per frame, then the filter,
 * then the swap, so an update never costs a visible frame.
 */
interface Probe {
  pos: THREE.Vector3;
  cube: THREE.WebGLCubeRenderTarget;
  cams: THREE.PerspectiveCamera[];
  out: THREE.WebGLRenderTarget | null;
  use: (t: THREE.WebGLRenderTarget) => void;
  /** Mean light of the room when the picture in use, and the one in the making, were taken. */
  level: number;
  next: number;
}

const LOOK: [number, number, number, number, number, number][] = [
  [1, 0, 0, 0, 1, 0],
  [-1, 0, 0, 0, 1, 0],
  [0, 1, 0, 0, 0, -1],
  [0, -1, 0, 0, 0, 1],
  [0, 0, 1, 0, 1, 0],
  [0, 0, -1, 0, 1, 0],
];

/**
 * Stands in for the first picture of a set until that is taken: black, and never sent anywhere. Whether something reflects, and how large the
 * picture is, is written into its shader; with this in place from the start none is made twice.
 */
export function nothingYet(size: number): THREE.Texture {
  const t = new THREE.Texture({ height: 4 * size });
  t.mapping = THREE.CubeUVReflectionMapping;
  return t;
}

export class ReflectionProbes {
  private list: Probe[] = [];
  private pmrem: THREE.PMREMGenerator;
  private job = -1; // probe * 7 + step
  private done = -1;
  private since = 99;
  private worn = false;

  /**
   * `size`: pixels along the edge of a face. Shaders are made for one size, so another size is another set of probes.
   * `rounds`: how often all pictures have been taken, those of the set in use before counted in.
   */
  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private size: number,
    public rounds = 0,
  ) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  add(pos: THREE.Vector3, use: Probe['use']): void {
    const cams = LOOK.map(([x, y, z, ux, uy, uz]) => {
      const c = new THREE.PerspectiveCamera(-90, 1, 0.05, 30); // negative angle: cube faces are seen from outside
      c.up.set(ux, uy, uz);
      c.position.copy(pos);
      c.lookAt(pos.x + x, pos.y + y, pos.z + z);
      c.updateMatrixWorld();
      return c;
    });
    this.list.push({ pos, cube: this.target(this.size), cams, out: null, use, level: 1, next: 1 });
  }
  private target(n: number): THREE.WebGLCubeRenderTarget {
    return new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter });
  }
  /** Every picture has been taken once. */
  get ready(): boolean {
    return this.list.every(p => p.out);
  }
  /** Hands the pictures to the things that show them. Until then the set only takes them. */
  wear(): void {
    this.worn = true;
    for (const p of this.list) if (p.out) p.use(p.out);
  }
  dispose(): void {
    for (const p of this.list) {
      p.cube.dispose();
      p.out?.dispose();
    }
    this.pmrem.dispose();
  }
  /** The unfiltered photograph of the room (mirror fallback). */
  raw(i: number): THREE.CubeTexture {
    return this.list[i].cube.texture;
  }

  /** Factor that brings picture i to the light of now: a dusk of five seconds must not leave noon on the floorboards. */
  gain(i: number, level: number): number {
    return THREE.MathUtils.clamp(level / this.list[i].level, 0, 4);
  }

  private step(j: number, level: number): void {
    const p = this.list[Math.floor(j / 7)],
      f = j % 7,
      r = this.renderer;
    if (f === 0) p.next = level;
    if (f < 6) {
      const rt = r.getRenderTarget(),
        auto = r.shadowMap.autoUpdate,
        need = r.shadowMap.needsUpdate;
      r.shadowMap.autoUpdate = false;
      r.shadowMap.needsUpdate = false;
      r.setRenderTarget(p.cube, f);
      r.render(this.scene, p.cams[f]);
      r.setRenderTarget(rt);
      r.shadowMap.autoUpdate = auto;
      r.shadowMap.needsUpdate = need;
    } else {
      p.out = this.pmrem.fromCubemap(p.cube.texture, p.out);
      if (this.worn) p.use(p.out);
      p.level = p.next;
      if (p === this.list.at(-1)) this.rounds++;
    }
  }
  /** version: counter of the baked light; urgent: a lamp was switched, follow it closely; level: mean light of the room. */
  update(dt: number, version: number, urgent: boolean, level: number): void {
    this.since += dt;
    const g = this.gain(0, level);
    urgent ||= g < 0.7 || g > 1.4;
    if (this.job < 0) {
      // The gain keeps the pictures in step with the hour, so a new one is due only when the light has moved in earnest.
      const wait = urgent ? 0.05 : g < 0.94 || g > 1.06 ? 1.5 : 6;
      if (version === this.done || this.since < wait) return;
      this.done = version;
      this.job = 0;
      this.since = 0;
    }
    this.step(this.job, level);
    if (++this.job >= this.list.length * 7) this.job = -1;
  }
  /**
   * Both probes at once (loading). The shadow maps must exist by then. The pictures show things that mirror the pictures before: when all are
   * taken anew for a new graphics context, it is done as many times over as it had been, or the room would come back duller. Three times
   * looks like any number.
   */
  flush(version: number, level: number): void {
    this.done = version;
    this.job = -1;
    this.since = 0;
    for (let n = Math.min(3, this.rounds || 1); n > 0; n--) for (let j = 0; j < this.list.length * 7; j++) this.step(j, level);
  }
}
