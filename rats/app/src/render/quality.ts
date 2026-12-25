import type { QualityLevel } from '../core/types';

/** Things on this layer show to the player but not in the mirror wall or the reflection probes: costly extras such as fur shells. */
export const DETAIL_LAYER = 2;

export interface LevelSpec {
  /** Upper bound on device pixel ratio. */
  dpr: number;
  post: boolean;
  samples: number;
  ao: 0 | 1 | 2;
  dof: 0 | 1 | 2;
  bloom: number;
  /** Resolution of the mirror wall's picture (drawn only while it is in view), as a share of the frame; 0 = the room's cube photograph. */
  mirror: number;
  /** The mirror's picture is drawn anew every so many frames while the player stands still. */
  mirrorEvery: number;
  lightmap: 1024 | 2048;
  sun: number;
  key: number;
  /** The soft shadow of moving things is drawn anew every so many frames. */
  keyEvery: number;
  cube: number;
  dust: number;
  /** Seconds between refreshes of the sun's shadow map while nothing forces one. */
  sunEvery: number;
  anisotropy: number;
  /** Metres within which cloth, plaster and gold show all their triangles; farther off, in mirrors and in shadows they do with a third. */
  whole: number;
}
export const LEVELS: Record<QualityLevel, LevelSpec> = {
  low: {
    dpr: 1.25,
    post: false,
    samples: 0,
    ao: 0,
    dof: 0,
    bloom: 0,
    mirror: 0.4,
    mirrorEvery: 3,
    lightmap: 1024,
    sun: 1024,
    key: 1024,
    keyEvery: 2,
    cube: 128,
    dust: 300,
    sunEvery: 0.5,
    anisotropy: 4,
    whole: 0,
  },
  medium: {
    dpr: 1.5,
    post: true,
    samples: 4,
    ao: 0,
    dof: 1,
    bloom: 0.05,
    mirror: 0.45,
    mirrorEvery: 2,
    lightmap: 1024,
    sun: 1024,
    key: 1024,
    keyEvery: 2,
    cube: 128,
    dust: 700,
    sunEvery: 0.1,
    anisotropy: 4,
    whole: 1.2,
  },
  high: {
    dpr: 1.5,
    post: true,
    samples: 4,
    ao: 1,
    dof: 1,
    bloom: 0.055,
    mirror: 0.6,
    mirrorEvery: 2,
    lightmap: 2048,
    sun: 2048,
    key: 2048,
    keyEvery: 1,
    cube: 128,
    dust: 1300,
    sunEvery: 0.03,
    anisotropy: 8,
    whole: 4,
  },
  ultra: {
    dpr: 2,
    post: true,
    samples: 4,
    ao: 2,
    dof: 2,
    bloom: 0.055,
    mirror: 1,
    mirrorEvery: 1,
    lightmap: 2048,
    sun: 4096,
    key: 2048,
    keyEvery: 1,
    cube: 256,
    dust: 1800,
    sunEvery: 0,
    anisotropy: 16,
    whole: 9,
  },
};
const ORDER: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

/** What the browser calls the graphics card and the way to it, in small letters. */
export function cardName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
}

/** First guess from what the browser tells about the device. */
export function guessLevel(gl: WebGLRenderingContext | WebGL2RenderingContext): QualityLevel {
  const name = cardName(gl);
  const touch = matchMedia('(pointer: coarse)').matches,
    mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (touch) return mem >= 6 && !/adreno \(tm\) [3-6][01]\d|mali-g[3-6]\d|powervr/.test(name) ? 'medium' : 'low';
  if (/rtx|radeon rx [67-9]\d{3}|apple m[1-9] (pro|max|ultra)/.test(name)) return 'ultra';
  if (/hd graphics (\d|family)|hd graphics, or similar/.test(name)) return 'low'; // before Iris and the unnumbered UHD of 2020
  if (/intel|uhd|iris|vega \d\b|mx\d{3}/.test(name)) return 'medium';
  return 'high';
}

/** The same before there is a canvas to draw on: how that one is made depends on the level. Asked of the same card, where a computer has two. */
export function firstLevel(): QualityLevel {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return 'low';
  const level = guessLevel(gl);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return level;
}

const STEP = 0.15,
  LEAST = 0.55;

/**
 * Automatic quality. Within a level the render resolution gives way first (down to 70 %), then the level drops. It climbs only
 * after a long calm stretch, and not to a setting that has already failed twice. When giving way three times over changes nothing, the
 * picture is not what holds the frames back (a phone saving power shows 30 a second whatever is drawn): it goes back to where it began.
 */
export class AutoQuality {
  /** Render resolution factor on top of the level's pixel ratio. */
  scale = 1;
  level: QualityLevel;
  private avg = 16;
  private bad = 0;
  private good = 0;
  private hold = 2;
  private budget: number;
  private readonly fails = new Map<string, number>();
  /** The setting and frame time before the first of a row of steps down, and how many of them did not help. */
  private from: { level: QualityLevel; scale: number; ms: number } | null = null;
  private vain = 0;
  constructor(first: QualityLevel, touch: boolean) {
    this.level = first;
    this.budget = touch ? 1000 / 34 : 1000 / 54;
  }

  /** Returns true when scale or level changed. */
  frame(ms: number): boolean {
    if (ms > 250) return false; // tab switch, load hitch, or nothing drawn
    this.avg += (ms - this.avg) * 0.06;
    const s = ms / 1000;
    if ((this.hold -= s) > 0) return false;
    this.bad = this.avg > this.budget * 1.08 ? this.bad + s : 0;
    this.good = this.avg < this.budget * 0.98 ? this.good + s : 0;
    if (this.bad > 1.2) return this.down();
    if (this.good > (this.scale < 1 ? 8 : 20)) return this.up();
    return false;
  }

  private down(): boolean {
    this.bad = 0;
    this.hold = 1.5;
    if (this.from && this.avg > this.from.ms * 0.94) this.vain++;
    else {
      this.vain = 0;
      this.from = { level: this.level, scale: this.scale, ms: this.avg };
    }
    if (this.from && this.vain >= 3) {
      this.level = this.from.level;
      this.scale = this.from.scale;
      this.budget = this.avg;
      this.from = null;
      this.vain = 0;
      return true;
    }
    const i = ORDER.indexOf(this.level),
      far = this.avg > this.budget * 1.7;
    this.fails.set(this.key(this.level, this.scale), this.failed(this.level, this.scale) + 1);
    if (this.scale > 0.72 && !(far && i > 0)) this.scale = Math.max(0.7, this.scale - STEP);
    else if (i > 0) {
      this.level = ORDER[i - 1];
      this.scale = 1;
      this.hold = 4;
    } else if (this.scale > LEAST) this.scale = Math.max(LEAST, this.scale - STEP);
    else return false;
    return true;
  }

  private up(): boolean {
    this.good = 0;
    this.hold = 3;
    this.from = null;
    this.vain = 0;
    const next = ORDER[ORDER.indexOf(this.level) + 1],
      finer = Math.min(1, this.scale + STEP);
    if (this.scale < 1) {
      if (this.failed(this.level, finer) > 1) return false;
      this.scale = finer;
      return true;
    }
    if (!next || this.failed(next, 1) > 1) return false;
    this.level = next;
    this.hold = 5;
    return true;
  }

  private key(level: QualityLevel, scale: number): string {
    return `${level} ${Math.round(scale * 100)}`;
  }
  private failed(level: QualityLevel, scale: number): number {
    return this.fails.get(this.key(level, scale)) ?? 0;
  }
}
