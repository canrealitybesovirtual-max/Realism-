import * as THREE from 'three';
import type { Morph, Rat } from '../core/types';
import { allThere } from '../render/pictures';
import { spaceHairs } from './fur';
import { RatBody, type RatAssets } from './model';

const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0),
  Z = new THREE.Vector3(0, 0, 1);
const MAX_CACHED = 80;

/** Fixed uniforms of the last step: exposure, a neutral film curve and sRGB, straight to 8 bits. */
const DEVELOP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tShot; uniform float uExposure;
void main() {
  vec3 c = texture2D( tShot, vUv ).rgb * uExposure;
  vec2 d = vUv - 0.5; c *= 1.0 - 0.42 * dot( d, d );
  c = max( vec3( 0.0 ), c - 0.004 );
  c = ( c * ( 6.2 * c + 0.5 ) ) / ( c * ( 6.2 * c + 1.7 ) + 0.06 );       // filmic curve that already ends in display gamma
  gl_FragColor = vec4( c, 1.0 );
}`;

/**
 * A small photo studio beside the game world: soft key, fill, rim, warm backdrop. Pictures are taken one at a time and read back
 * without blocking; the main renderer's state is put back exactly. After the last one the plates go: thirty megabytes on the graphics chip.
 */
export class Studio {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(17, 1, 0.05, 4);
  private body: RatBody | null = null;
  private shot: THREE.WebGLRenderTarget | null = null;
  private out: THREE.WebGLRenderTarget | null = null;
  private readonly film: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private key!: THREE.DirectionalLight;
  private queue: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  /** What three knows of the graphics context the surroundings were pictured in. A new context has forgotten them. */
  private known: unknown = null;
  private readonly cache = new Map<string, Promise<string>>();

  constructor(
    private readonly assets: RatAssets,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.film = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
        fragmentShader: DEVELOP,
        uniforms: { tShot: { value: null }, uExposure: { value: 1 } },
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.film.frustumCulled = false;
  }

  portrait(rat: Rat, m: Morph, size: number): Promise<string> {
    const shape = [m.head, m.ears, m.pup, m.fat, m.belly, m.fur, m.pink, m.grey, m.eyesOpen].map(v => Math.round(v * 8));
    const key = `${JSON.stringify(rat.coat)}|${m.stage}|${size}|${shape.join()}`;
    const have = this.cache.get(key);
    if (have) return have;
    this.waiting++;
    const p = this.queue.then(() => this.surely(rat, m, size));
    this.queue = p
      .catch(() => undefined)
      .then(() => {
        if (--this.waiting === 0) for (const t of [this.shot, this.out, this.key?.shadow.map]) t?.dispose(); // made again when next drawn into
      });
    this.cache.set(key, p);
    p.catch(() => this.cache.delete(key));
    if (this.cache.size > MAX_CACHED) this.cache.delete(this.cache.keys().next().value!);
    return p;
  }

  /** What the coat and the eyes mirror: a large soft lamp, a window behind, the floor. */
  private surround(): void {
    const env = new THREE.Scene(),
      panel = (w: number, h: number, x: number, y: number, z: number, c: number, k: number) => {
        const o = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }),
        );
        o.position.set(x, y, z);
        o.lookAt(0, 0, 0);
        env.add(o);
      };
    env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.MeshBasicMaterial({ color: 0x4a4440, side: THREE.BackSide })));
    panel(5, 4, 4.5, 4.5, 4, 0xfff4e6, 7);
    panel(3, 5, -6, 2, 2, 0xe8eeff, 1.4);
    panel(8, 8, 0, -5, 0, 0xa8947e, 0.8);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(env, 0.02).texture;
    pm.dispose();
    env.traverse(o => {
      const q = o as THREE.Mesh;
      if (q.isMesh) {
        q.geometry.dispose();
        (q.material as THREE.Material).dispose();
      }
    });
  }

  private build(): RatBody {
    const s = this.scene,
      body = new RatBody(this.assets);
    const lamp = (c: number, k: number, x: number, y: number, z: number): THREE.DirectionalLight => {
      const l = new THREE.DirectionalLight(c, k);
      l.position.set(x, y, z);
      l.target.position.set(0, 0.045, 0.05);
      s.add(l, l.target);
      return l;
    };
    // The key light comes last: the eyes take their highlight from the last lamp (material.ts).
    lamp(0xdfe8ff, 0.9, -0.8, 0.5, -0.6);
    const key = (this.key = lamp(0xfff1de, 2.3, 0.7, 0.85, 0.75));
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -0.2, right: 0.2, top: 0.2, bottom: -0.2, near: 0.4, far: 2.2 });
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.0012;
    key.shadow.radius = 6;
    // A paper sweep: floor running up into the wall.
    const g = new THREE.PlaneGeometry(3, 3, 1, 40),
      p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) + 1.5,
        bend = Math.max(0, t - 1.35),
        a = Math.min(bend / 0.35, Math.PI / 2);
      p.setXYZ(
        i,
        p.getX(i),
        a < Math.PI / 2 ? 0.35 * (1 - Math.cos(a)) : 0.35 + (bend - (0.35 * Math.PI) / 2),
        1.1 - Math.min(t, 1.35) - 0.35 * Math.sin(a),
      );
    }
    g.computeVertexNormals();
    const paper = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb09a84, roughness: 0.95, side: THREE.DoubleSide }));
    paper.receiveShadow = true;
    body.mouth.removeFromParent(); // (stays shut)
    s.add(paper, body.root);
    return body;
  }

  /** A relaxed stance with the head turned to the lens. */
  private pose(b: RatBody, m: Morph, dumbo: boolean): void {
    const turn = (n: string, x: number, y: number, z = 0) =>
      b.bones[n]!.quaternion.setFromAxisAngle(X, x)
        .multiply(new THREE.Quaternion().setFromAxisAngle(Y, y))
        .multiply(new THREE.Quaternion().setFromAxisAngle(Z, z));
    turn('spine3', -0.04, 0.05);
    turn('spine4', -0.06, 0.06);
    turn('neck', -0.16, 0.1);
    turn('head', 0.1, 0.12, -0.05);
    b.bones.head!.scale.setScalar(m.head);
    const k = (m.ears / Math.sqrt(m.head)) * (dumbo ? 1.22 : 1);
    for (const [s, d] of [
      ['l', 1],
      ['r', -1],
    ] as const) {
      const e = b.bones[`ear_${s}`]!,
        at = b.joint(`ear_${s}`),
        h = b.joint('head');
      e.scale.setScalar(k);
      e.position.copy(at).sub(h);
      turn(`ear_${s}`, -0.04, d * 0.1, dumbo ? -d * 0.36 : 0);
      if (dumbo) {
        e.position.x += d * 0.0032;
        e.position.y -= 0.0068;
        e.position.z -= 0.001;
      }
    }
    for (const s of ['l', 'r'])
      for (const [n, up, f] of [
        ['radius', 'humerus', m.legs],
        ['hand', 'radius', m.legs],
        ['tibia', 'femur', m.legs],
        ['foot', 'tibia', m.legs],
      ] as const)
        b.bones[`${n}_${s}`]!.position.copy(b.joint(`${n}_${s}`))
          .sub(b.joint(`${up}_${s}`))
          .multiplyScalar(f);
    for (let i = 2; i <= 12; i++)
      b.bones[`tail${i}`]!.position.copy(b.joint(`tail${i}`))
        .sub(b.joint(`tail${i - 1}`))
        .multiplyScalar(m.tail);
  }

  private lost(): boolean {
    return this.known !== this.renderer.properties || this.renderer.getContext().isContextLost();
  }
  /** Waits until there are graphics to take pictures with, and everything in them. */
  private async ready(): Promise<void> {
    const r = this.renderer;
    if (r.getContext().isContextLost()) await new Promise(f => r.domElement.addEventListener('webglcontextrestored', f, { once: true }));
    await allThere();
    if (!this.lost()) return;
    this.known = r.properties;
    this.surround();
  }
  /** A picture that the graphics were lost under is taken again when they are back. */
  private async surely(rat: Rat, m: Morph, size: number): Promise<string> {
    for (;;) {
      await this.ready();
      try {
        const p = await this.take(rat, m, size);
        if (!this.lost()) return p;
      } catch (e) {
        if (!this.lost()) throw e;
      }
    }
  }

  private async take(rat: Rat, m: Morph, size: number): Promise<string> {
    const r = this.renderer,
      b = (this.body ??= this.build()),
      u = b.mats.uniforms,
      px = size * 2;
    // Pictures all show the animal the same size: a pup is held closer to the lens.
    b.setLevel(0);
    b.dress(rat.coat, m);
    b.setMorphs(m, 1 - m.eyesOpen, 1 - m.eyesOpen, 0.4, 0, 0);
    this.pose(b, m, rat.coat.dumbo);
    b.place();
    b.setLimbs(true);
    const grown = THREE.MathUtils.smoothstep(m.ears, 0.4, 1),
      wide = THREE.MathUtils.lerp(0.138, 0.104, grown);
    const at = new THREE.Vector3(0.012, THREE.MathUtils.lerp(0.05, 0.053, grown), THREE.MathUtils.lerp(0.066, 0.058, grown));
    this.camera.position
      .set(Math.sin(0.72) * Math.cos(0.2), Math.sin(0.2), Math.cos(0.72) * Math.cos(0.2))
      .multiplyScalar(wide / 2 / Math.tan((this.camera.fov * Math.PI) / 360))
      .add(at);
    this.camera.lookAt(at);
    this.camera.updateMatrixWorld();
    b.shellCount = 32;
    b.furMesh = 0;
    u.uSoft.value = 0;
    b.eye = this.camera;
    b.shells.visible = m.fur > 0.03;
    u.uFur.value.x = b.shells.visible ? 1 : 0;
    spaceHairs(u, px / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.distanceTo(at)));
    u.uSway.value.set(0, -0.16, 0);
    const half = { type: THREE.HalfFloatType, samples: 4 };
    if (!this.shot || this.shot.width !== px) {
      this.shot?.dispose();
      this.shot = new THREE.WebGLRenderTarget(px, px, { ...half, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    }
    if (!this.out || this.out.width !== size) {
      this.out?.dispose();
      this.out = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
    }
    // (Where a picture goes is part of its shader.)
    const before = r.getRenderTarget();
    r.setRenderTarget(this.shot);
    const made = Promise.all([r.compileAsync(this.scene, this.camera), r.compileAsync(this.film, this.flat)]);
    r.setRenderTarget(before);
    await made;

    const was = {
      rt: r.getRenderTarget(),
      auto: r.shadowMap.autoUpdate,
      need: r.shadowMap.needsUpdate,
      on: r.shadowMap.enabled,
      clear: r.autoClear,
      tone: r.toneMapping,
      pix: this.assets.shared.uPix.value,
      lens: this.assets.shared.uLens.value.clone(),
      xr: r.xr.enabled,
    };
    r.shadowMap.enabled = true;
    r.shadowMap.autoUpdate = true;
    r.autoClear = true;
    r.toneMapping = THREE.NoToneMapping;
    r.xr.enabled = false;
    this.assets.shared.uLens.value.setScalar(0);
    this.assets.shared.uPix.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / px;
    r.setRenderTarget(this.shot);
    r.render(this.scene, this.camera);
    this.film.material.uniforms.tShot!.value = this.shot.texture;
    r.setRenderTarget(this.out);
    r.render(this.film, this.flat);
    r.setRenderTarget(was.rt);
    r.shadowMap.enabled = was.on;
    r.shadowMap.autoUpdate = was.auto;
    r.shadowMap.needsUpdate = was.need;
    r.autoClear = was.clear;
    r.toneMapping = was.tone;
    r.xr.enabled = was.xr;
    this.assets.shared.uPix.value = was.pix;
    this.assets.shared.uLens.value.copy(was.lens);

    const raw = new Uint8Array(size * size * 4);
    await r.readRenderTargetPixelsAsync(this.out, 0, 0, size, size, raw);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!,
      img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(raw.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/webp', 0.88);
  }
}
