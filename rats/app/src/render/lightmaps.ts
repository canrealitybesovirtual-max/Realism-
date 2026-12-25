import * as THREE from 'three';
import { BOUNCE_HOURS } from './daylight';
import { decoded, fetched, show } from './pictures';

/**
 * Baked light. Each layer (sky, three lamp groups, sun bounce at six hours) is stored apart; whenever a weight changes the
 * layers are summed on the GPU into one half-float light map per atlas, so room materials read a single texture.
 * The same weights sum the probe grid that lights everything that moves.
 */
export const LAYERS = ['day', 'pendant', 'ceiling', 'vanity', ...BOUNCE_HOURS.map(h => `sun_${Math.round(h * 10)}`)] as const;
const MAIN = 4;
/** Milliseconds until an hour of sun that could not be had is asked for once more. The room goes without its bounce so long. */
const AGAIN = 30_000;
/** Frames after which light that has not changed is taken to stand still. It hardly ever does while time runs fast. */
const LONG = 600;
/**
 * By day the boards, the rug and the cage table throw their brown on everything near them, and the eye takes most of that for granted: it sees
 * a white sheet, not a tan one. Share of the colour of bounced light that is kept, for the sky's layer and for the sun's. The walls' light map
 * has been through some of this already (encode.py); lamplight keeps all its colour.
 */
const KEEP = { walls: [1, 0.6], room: [0.6, 0.45], moving: [0.4, 0.35] } as const;

export interface LightMeta {
  /** Largest irradiance stored per layer and atlas. */
  scale: Record<string, [number, number]>;
  /** The same for the half-size set. */
  scale1k: Record<string, [number, number]>;
  /** Mean irradiance on room surfaces per layer: drives the eye adaptation. */
  mean: Record<string, number>;
  /** Radiance of the two kinds of lamp that share the pendant layer, per unit of that layer. */
  emit: { pendant: number; floor: number };
  probes: { min: [number, number, number]; max: [number, number, number]; n: [number, number, number] };
}

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
const FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMain[ 4 ]; uniform sampler2D tSun[ 2 ];
uniform vec3 wMain[ 4 ]; uniform vec3 wSun[ 2 ]; uniform vec2 uKeep;
// RGBM on square roots: smooth walls stay free of banding in 8 bits.
vec3 dec( vec4 t ) { return t.rgb * t.rgb * ( t.a * t.a ); }
vec3 pale( vec3 e, float keep ) { return mix( vec3( dot( e, vec3( 0.2126, 0.7152, 0.0722 ) ) ), e, keep ); }
void main() {
  vec3 e = pale( dec( texture2D( tMain[ 0 ], vUv ) ), uKeep.x ) * wMain[ 0 ];
  if ( wMain[ 1 ].r > 0.0 ) e += dec( texture2D( tMain[ 1 ], vUv ) ) * wMain[ 1 ];
  if ( wMain[ 2 ].r > 0.0 ) e += dec( texture2D( tMain[ 2 ], vUv ) ) * wMain[ 2 ];
  if ( wMain[ 3 ].r > 0.0 ) e += dec( texture2D( tMain[ 3 ], vUv ) ) * wMain[ 3 ];
  if ( wSun[ 0 ].r > 0.0 ) e += pale( dec( texture2D( tSun[ 0 ], vUv ) ), uKeep.y ) * wSun[ 0 ];
  if ( wSun[ 1 ].r > 0.0 ) e += pale( dec( texture2D( tSun[ 1 ], vUv ) ), uKeep.y ) * wSun[ 1 ];
  gl_FragColor = vec4( e, 1.0 );
}`;

/** Irons out the 8-bit steps and compression blocks of the stored layers: neighbours within a few percent are averaged, edges stay. */
const SMOOTH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSum; uniform float uTexel;
void main() {
  const vec3 Y = vec3( 0.2126, 0.7152, 0.0722 );
  vec3 c = texture2D( tSum, vUv ).rgb, s = c;
  float l = dot( c, Y ), w = 1.0, g = 1.0 / ( 0.035 * l + 1e-7 );
  for ( int k = 0; k < 2; k ++ ) for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
    if ( x == 0 && y == 0 ) continue;
    vec3 t = texture2D( tSum, vUv + vec2( float( x ), float( y ) ) * uTexel * ( k == 0 ? 1.0 : 3.0 ) ).rgb;
    float d = ( dot( t, Y ) - l ) * g, q = exp( - d * d );
    s += t * q; w += q;
  }
  gl_FragColor = vec4( s / w, 1.0 );
}`;

type Pair = [THREE.Texture, THREE.Texture];
async function picture(file: Blob): Promise<THREE.Texture> {
  const t = new THREE.Texture();
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  show(t, await decoded(file));
  return t;
}

const folder = (size: 1024 | 2048): string => (size === 2048 ? 'lm2k' : 'lm1k');
/** The files `LightMaps.load` will ask for. */
export const lightFiles = (base: string, size: 1024 | 2048, sun: readonly number[]): string[] =>
  [...LAYERS.slice(0, MAIN).map(l => `${folder(size)}/${l}`), ...sun.map(i => `lm1k/${LAYERS[i]}`)].flatMap(l =>
    [0, 1].map(a => `${base}${l}_${a}.webp`),
  );

/** An Object3D the renderer recognises as a light probe volume (three's own shader reads it). */
export class ProbeGrid extends THREE.Object3D {
  readonly isLightProbeGrid = true;
  readonly boundingBox = new THREE.Box3();
  readonly resolution = new THREE.Vector3();
  texture: THREE.Data3DTexture;
  constructor(meta: LightMeta['probes']) {
    super();
    this.boundingBox.min.fromArray(meta.min);
    this.boundingBox.max.fromArray(meta.max);
    this.resolution.fromArray(meta.n);
    const [nx, ny, nz] = meta.n,
      depth = 7 * (nz + 2);
    const t = (this.texture = new THREE.Data3DTexture(new Uint16Array(nx * ny * depth * 4), nx, ny, depth));
    t.type = THREE.HalfFloatType;
    t.format = THREE.RGBAFormat;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
  }
}

export class LightMaps {
  /** The two summed light maps (0 shell, 1 floor and furniture). */
  readonly maps: [THREE.Texture, THREE.Texture];
  readonly grid: ProbeGrid;
  /** Bumps whenever the light changed: the reflection probes watch it. */
  version = 0;
  private targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private tex: Record<string, Pair> = {};
  /** The files of the sun's hours. Unpacked they take fifteen times the room, and no more than two of the six light it at a time. */
  private files: Record<string, readonly [Blob, Blob]> = {};
  private unpacking: Record<string, Promise<void>> = {};
  /** When an hour that failed may be fetched again. */
  private later: Record<string, number> = {};
  /** Counts the graphics contexts: what was made for one that is lost holds nothing in the next. */
  private era = 0;
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly sum: THREE.ShaderMaterial;
  private readonly smooth: THREE.ShaderMaterial;
  private readonly draft: THREE.WebGLRenderTarget;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private want = new Float32Array(LAYERS.length * 3);
  private have = new Float32Array(LAYERS.length * 3).fill(-1);
  private pending = 0;
  private still = 0;
  private turn = 0;
  private fresh = true;
  private scale: Record<string, [number, number]> = {};
  private sh = new Float32Array(0);
  private black = new THREE.DataTexture(new Uint8Array(4), 1, 1);

  constructor(
    private renderer: THREE.WebGLRenderer,
    readonly meta: LightMeta,
    private probes: Float32Array,
    private base: string,
  ) {
    this.black.needsUpdate = true;
    this.grid = new ProbeGrid(meta.probes);
    const size = (this.sh = new Float32Array(meta.probes.n[0] * meta.probes.n[1] * meta.probes.n[2] * 27)).length;
    for (let l = 0; l < LAYERS.length; l++) {
      if (l > 0 && l < MAIN) continue;
      const keep = KEEP.moving[l ? 1 : 0];
      for (let i = l * size; i < (l + 1) * size; i += 3) {
        const y = probes[i] * 0.2126 + probes[i + 1] * 0.7152 + probes[i + 2] * 0.0722;
        for (let c = 0; c < 3; c++) probes[i + c] = y + (probes[i + c] - y) * keep;
      }
    }
    const mk = () => {
      const rt = new THREE.WebGLRenderTarget(4, 4, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
      rt.texture.channel = 1;
      return rt;
    };
    this.targets = [mk(), mk()];
    this.draft = mk();
    this.maps = [this.targets[0].texture, this.targets[1].texture];
    this.sum = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tMain: { value: [this.black, this.black, this.black, this.black] },
        tSun: { value: [this.black, this.black] },
        wMain: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
        wSun: { value: [new THREE.Vector3(), new THREE.Vector3()] },
        uKeep: { value: new THREE.Vector2(1, 1) },
      },
    });
    this.smooth = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: SMOOTH,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { tSum: { value: this.draft.texture }, uTexel: { value: 1 / 1024 } },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sum);
    this.quad.frustumCulled = false;
  }

  /**
   * Loads the sky and lamp layers for a resolution (2048 or 1024); the running set stays in use until the new one is complete.
   * Of the sun's hours only those in `sun` are waited for (places in LAYERS): at any time at most two are in use.
   */
  async load(size: 1024 | 2048, sun: readonly number[] = []): Promise<void> {
    const turn = ++this.turn,
      dir = folder(size);
    const [next] = await Promise.all([Promise.all(LAYERS.slice(0, MAIN).map(l => this.pair(dir, l))), ...sun.map(i => this.sun(i))]);
    await this.send(next.flat());
    // Quality changed again while these were on their way: the later call decides.
    if (turn !== this.turn) {
      for (const pair of next) for (const t of pair) t.dispose();
      return;
    }
    next.forEach((pair, i) => {
      for (const t of this.tex[LAYERS[i]] ?? []) t.dispose();
      this.tex[LAYERS[i]] = pair;
    });
    for (const l of LAYERS) this.scale[l] = (size === 2048 ? this.meta.scale : this.meta.scale1k)[l];
    for (const t of [...this.targets, this.draft]) t.setSize(size, size);
    this.smooth.uniforms.uTexel.value = 1 / size;
    this.fresh = true;
  }
  /** One hour of sun bounce. It joins the light as soon as it is there. */
  private sun(i: number): Promise<void> {
    const l = LAYERS[i];
    if (this.tex[l] || (!this.files[l] && performance.now() < (this.later[l] ?? 0))) return Promise.resolve();
    return (this.unpacking[l] ??= this.open(i));
  }
  private async open(i: number): Promise<void> {
    const l = LAYERS[i],
      era = this.era;
    try {
      const [a, b] = await this.file(l),
        pair = await Promise.all([picture(a), picture(b)]);
      await this.send(pair);
      if (era !== this.era) {
        for (const t of pair) t.dispose();
        return;
      }
      this.tex[l] = pair;
      if (this.want[i * 3]) this.have[i * 3] = -1;
    } catch (e) {
      // Perhaps the file is no picture at all. Without it nobody waits for this hour, and the next to ask fetches it anew.
      delete this.files[l];
      this.later[l] = performance.now() + AGAIN;
      throw e;
    } finally {
      if (era === this.era) delete this.unpacking[l];
    }
  }
  private async file(l: string): Promise<readonly [Blob, Blob]> {
    return (this.files[l] ??= await Promise.all([fetched(`${this.base}lm1k/${l}_0.webp`), fetched(`${this.base}lm1k/${l}_1.webp`)]));
  }
  /** Fetches the hours that are not there yet, one after the other, while the game runs. */
  async rest(): Promise<void> {
    for (const l of LAYERS.slice(MAIN)) await this.file(l).catch(() => undefined);
  }
  /** Hands pictures to the graphics chip one at a time while the game runs: at four megabytes and more each, together they would hold up a frame. */
  private async send(pictures: readonly THREE.Texture[]): Promise<void> {
    if (this.fresh) return; // nothing is drawn yet that could be held up
    for (const t of pictures) {
      this.renderer.initTexture(t);
      await new Promise(f => setTimeout(f, 16));
    }
  }
  /** The graphics context was lost, and with it every picture whose source was let go. */
  forget(): void {
    this.era++;
    this.tex = {};
    this.unpacking = {};
    this.later = {};
  }
  private pair(dir: string, layer: string): Promise<Pair> {
    return Promise.all([0, 1].map(async a => picture(await fetched(`${this.base}${dir}/${layer}_${a}.webp`)))) as Promise<Pair>;
  }

  /** Light added evenly to everything that moves, as a share of the mean on the room's surfaces. */
  fill = 0;

  /** Radiance-unit weight of a layer. */
  set(i: number, c: THREE.Color, k = 1): void {
    this.want[i * 3] = c.r * k;
    this.want[i * 3 + 1] = c.g * k;
    this.want[i * 3 + 2] = c.b * k;
  }
  /** Mean irradiance on the room's surfaces for the wanted weights. */
  level(): number {
    let s = 0;
    for (let i = 0; i < LAYERS.length; i++)
      s += this.meta.mean[LAYERS[i]] * (this.want[i * 3] * 0.2126 + this.want[i * 3 + 1] * 0.7152 + this.want[i * 3 + 2] * 0.0722);
    return s;
  }

  /** Sums the layers again if a weight moved by more than a hair. One atlas per call, so a frame never pays for both. */
  update(): void {
    if (this.fresh) {
      this.flush();
      return;
    } // new, empty targets: fill both before anything is drawn
    if (!this.pending) {
      const lum = this.level() + 1e-6;
      let worst = 0;
      for (let i = 0; i < this.want.length; i++)
        worst = Math.max(worst, (Math.abs(this.want[i] - this.have[i]) * this.meta.mean[LAYERS[(i / 3) | 0]]) / lum);
      if (worst < 0.003) {
        if (++this.still === LONG) this.rested();
        return;
      }
      this.still = 0;
      if (this.unpack()) return;
      this.begin();
    }
    this.next();
  }
  /** Everything at once (loading, tests). */
  flush(): void {
    this.fresh = false;
    this.begin();
    this.next();
    this.next();
  }
  private begin(): void {
    this.have.set(this.want);
    this.pending = 2;
    this.sumProbes();
  }
  private next(): void {
    this.compose(this.pending === 2 ? 0 : 1);
    if (--this.pending === 0) this.version++;
  }
  /** Lets go of what only light on the move needs: the draft, which is made again when next drawn into, and the hours that have gone by. */
  private rested(): void {
    this.draft.dispose();
    for (let i = MAIN; i < LAYERS.length; i++)
      if (!this.want[i * 3] && this.have[i * 3] <= 0) {
        for (const t of this.tex[LAYERS[i]] ?? []) t.dispose();
        delete this.tex[LAYERS[i]];
      }
  }
  /** Is an hour that is wanted now still being unpacked? The light of a moment ago stays until it is done, a tenth of a second. */
  private unpack(): boolean {
    let busy = false;
    for (let i = MAIN; i < LAYERS.length; i++)
      if (this.want[i * 3] && this.files[LAYERS[i]] && !this.tex[LAYERS[i]]) {
        void this.sun(i).catch(() => undefined);
        busy = true;
      }
    return busy;
  }

  private compose(a: 0 | 1): void {
    const u = this.sum.uniforms,
      w = this.have;
    for (let i = 0; i < MAIN; i++) {
      u.tMain.value[i] = this.tex[LAYERS[i]][a];
      (u.wMain.value[i] as THREE.Vector3).fromArray(w, i * 3).multiplyScalar(this.scale[LAYERS[i]][a]);
    }
    let s = 0;
    for (let i = MAIN; i < LAYERS.length && s < 2; i++)
      if (w[i * 3] + w[i * 3 + 1] + w[i * 3 + 2] > 0) {
        const hour = this.tex[LAYERS[i]];
        if (!hour) {
          void this.sun(i).catch(() => undefined);
          continue;
        }
        u.tSun.value[s] = hour[a];
        (u.wSun.value[s++] as THREE.Vector3).fromArray(w, i * 3).multiplyScalar(this.scale[LAYERS[i]][a]);
      }
    for (; s < 2; s++) {
      u.tSun.value[s] = this.black;
      (u.wSun.value[s] as THREE.Vector3).setScalar(0);
    }
    const r = this.renderer,
      rt = r.getRenderTarget();
    (u.uKeep.value as THREE.Vector2).fromArray(a ? KEEP.room : KEEP.walls);
    this.quad.material = this.sum;
    r.setRenderTarget(this.draft);
    r.render(this.quad, this.cam);
    this.quad.material = this.smooth;
    r.setRenderTarget(this.targets[a]);
    r.render(this.quad, this.cam);
    r.setRenderTarget(rt);
  }

  private sumProbes(): void {
    const { sh, probes, have } = this,
      n = sh.length;
    sh.fill(0);
    for (let l = 0; l < LAYERS.length; l++) {
      const r = have[l * 3],
        g = have[l * 3 + 1],
        b = have[l * 3 + 2];
      if (r + g + b <= 0) continue;
      for (let i = 0, o = l * n; i < n; i += 3) {
        sh[i] += probes[o + i] * r;
        sh[i + 1] += probes[o + i + 1] * g;
        sh[i + 2] += probes[o + i + 2] * b;
      }
    }
    // Eyes used to the dark make out what stands in shadow.
    if (this.fill > 0) {
      const k = (3 * this.fill * this.level()) / (0.886227 * (have[0] + have[1] + have[2] + 1e-9));
      for (let i = 0; i < n; i += 27) for (let c = 0; c < 3; c++) sh[i + c] += k * have[c];
    }
    // Pack nine coefficients into the seven stacked sub-volumes three's shader reads, with one padding slice at each end.
    const g = this.grid,
      d = g.texture.image.data as Uint16Array,
      nx = g.resolution.x,
      ny = g.resolution.y,
      nz = g.resolution.z,
      H = THREE.DataUtils.toHalfFloat;
    for (let t = 0; t < 7; t++)
      for (let s = 0; s < nz + 2; s++) {
        const z = Math.min(nz - 1, Math.max(0, s - 1)),
          out = (t * (nz + 2) + s) * nx * ny * 4,
          src = z * nx * ny * 27;
        for (let k = 0; k < nx * ny; k++)
          for (let c = 0; c < 4; c++) {
            const q = t * 4 + c;
            d[out + k * 4 + c] = q < 27 ? H(sh[src + k * 27 + q]) : 0;
          }
      }
    g.texture.needsUpdate = true;
  }

  /**
   * Irradiance at a point on a surface facing n, from the summed grid (nearest probe). A reading taken inside a mattress or under a table top
   * is dark and stands for nobody: the first one in the open above it is meant.
   */
  irradiance(p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color): THREE.Color {
    const g = this.grid,
      b = g.boundingBox,
      r = g.resolution,
      sh = this.sh;
    const ix = Math.round(THREE.MathUtils.clamp((p.x - b.min.x) / (b.max.x - b.min.x), 0, 1) * (r.x - 1));
    let iy = Math.round(THREE.MathUtils.clamp((p.y - b.min.y) / (b.max.y - b.min.y), 0, 1) * (r.y - 1));
    const iz = Math.round(THREE.MathUtils.clamp((p.z - b.min.z) / (b.max.z - b.min.z), 0, 1) * (r.z - 1));
    const row = r.x * 27;
    let o = (iz * r.y * r.x + iy * r.x + ix) * 27;
    for (; iy < r.y - 1 && sh[o + 1] < 0.2 * sh[o + row + 1]; iy++) o += row;
    return out.setRGB(this.channel(o, n), this.channel(o + 1, n), this.channel(o + 2, n));
  }
  private channel(o: number, { x, y, z }: THREE.Vector3): number {
    const s = this.sh;
    return Math.max(
      0,
      s[o] * 0.886227 +
        1.023328 * (s[o + 3] * y + s[o + 6] * z + s[o + 9] * x) +
        0.858086 * (s[o + 12] * x * y + s[o + 15] * y * z + s[o + 21] * x * z) +
        s[o + 18] * (0.743125 * z * z - 0.247708) +
        s[o + 24] * 0.429043 * (x * x - y * y),
    );
  }
}
