import * as THREE from 'three';

/**
 * Reflections taken from the room itself: a small cube photograph at the cage (for rats, wire, toys) and one in the middle
 * of the room (for lacquer, gold, glass), each filtered into a roughness pyramid. One cube face per frame, then the filter,
 * then the swap, so an update never costs a visible frame.
 */
interface Probe { pos: THREE.Vector3; cube: THREE.WebGLCubeRenderTarget; cams: THREE.PerspectiveCamera[]; out: THREE.WebGLRenderTarget | null; old: THREE.WebGLRenderTarget | null; use: (t: THREE.WebGLRenderTarget) => void }

const LOOK: [number, number, number, number, number, number][] = [
  [1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, -1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]];

export class ReflectionProbes {
  private list: Probe[] = [];
  private pmrem: THREE.PMREMGenerator;
  private job = -1;                       // probe * 7 + step
  private done = -1;
  private since = 99;
  private size = 128;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private hide: THREE.Object3D[]) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  add(pos: THREE.Vector3, use: Probe['use']): void {
    const cams = LOOK.map(([x, y, z, ux, uy, uz]) => {
      const c = new THREE.PerspectiveCamera(-90, 1, 0.05, 30);     // negative angle: cube faces are seen from outside
      c.up.set(ux, uy, uz); c.position.copy(pos); c.lookAt(pos.x + x, pos.y + y, pos.z + z); c.updateMatrixWorld();
      return c;
    });
    this.list.push({ pos, cube: this.target(this.size), cams, out: null, old: null, use });
  }
  private target(n: number): THREE.WebGLCubeRenderTarget {
    return new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter });
  }
  resize(n: number): void {
    if (n === this.size) return;
    this.size = n;
    for (const p of this.list) { p.cube.dispose(); p.cube = this.target(n); p.old ??= p.out; p.out = null; }      // the old picture stays up until the new one is taken
    this.done = -1; this.job = -1; this.since = 99;
  }
  /** The unfiltered photograph of the room (mirror fallback). */
  raw(i: number): THREE.CubeTexture { return this.list[i].cube.texture; }

  private step(j: number): void {
    const p = this.list[Math.floor(j / 7)], f = j % 7, r = this.renderer;
    if (f < 6) {
      for (const o of this.hide) o.visible = false;
      const rt = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate;
      r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
      r.setRenderTarget(p.cube, f); r.render(this.scene, p.cams[f]); r.setRenderTarget(rt);
      r.shadowMap.autoUpdate = auto; r.shadowMap.needsUpdate = need;
      for (const o of this.hide) o.visible = true;
    } else {
      p.out = this.pmrem.fromCubemap(p.cube.texture, p.out);
      p.use(p.out);
      p.old?.dispose(); p.old = null;
    }
  }
  /** version: counter of the baked light; urgent: a lamp was switched, follow it closely. */
  update(dt: number, version: number, urgent: boolean): void {
    this.since += dt;
    if (this.job < 0) {
      if (version === this.done || this.since < (urgent ? 0.05 : 1.5)) return;
      this.done = version; this.job = 0; this.since = 0;
    }
    this.step(this.job);
    if (++this.job >= this.list.length * 7) this.job = -1;
  }
  /** Both probes at once (loading). The shadow maps must exist by then. */
  flush(version: number): void { this.done = version; this.job = -1; this.since = 0; for (let j = 0; j < this.list.length * 7; j++) this.step(j); }
}
