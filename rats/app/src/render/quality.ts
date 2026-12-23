import type { QualityLevel } from '../core/types';

/** Things on this layer show to the player but not in the mirror wall or the reflection probes: costly extras such as fur shells. */
export const DETAIL_LAYER = 2;

export interface LevelSpec {
  /** Upper bound on device pixel ratio. */
  dpr: number;
  post: boolean; samples: number; ao: 0 | 1 | 2; dof: 0 | 1 | 2; bloom: number;
  /** Resolution of the mirror wall's picture (drawn only while it is in view), as a share of the frame; 0 = the room's cube photograph. */
  mirror: number;
  lightmap: 1024 | 2048; sun: number; key: number; cube: number; dust: number;
  /** Seconds between refreshes of the sun's shadow map while nothing forces one. */
  sunEvery: number;
  anisotropy: number;
}
export const LEVELS: Record<QualityLevel, LevelSpec> = {
  low: { dpr: 1.25, post: false, samples: 0, ao: 0, dof: 0, bloom: 0, mirror: 0.3, lightmap: 1024, sun: 1024, key: 1024, cube: 128, dust: 400, sunEvery: 0.5, anisotropy: 2 },
  medium: { dpr: 1.5, post: true, samples: 4, ao: 0, dof: 1, bloom: 0.05, mirror: 0.45, lightmap: 1024, sun: 1024, key: 1024, cube: 128, dust: 900, sunEvery: 0.1, anisotropy: 4 },
  high: { dpr: 1.5, post: true, samples: 4, ao: 1, dof: 1, bloom: 0.055, mirror: 0.6, lightmap: 2048, sun: 2048, key: 2048, cube: 128, dust: 2000, sunEvery: 0, anisotropy: 8 },
  ultra: { dpr: 2, post: true, samples: 4, ao: 2, dof: 2, bloom: 0.055, mirror: 1, lightmap: 2048, sun: 4096, key: 2048, cube: 256, dust: 3000, sunEvery: 0, anisotropy: 16 },
};
const ORDER: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

/** First guess from what the browser tells about the device. */
export function guessLevel(gl: WebGLRenderingContext | WebGL2RenderingContext): QualityLevel {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
  const touch = matchMedia('(pointer: coarse)').matches, mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (touch) return mem >= 6 && !/adreno \(tm\) [3-6][01]\d|mali-g[3-6]\d|powervr/.test(name) ? 'medium' : 'low';
  if (/rtx|radeon rx [67-9]\d{3}|apple m[1-9] (pro|max|ultra)/.test(name)) return 'ultra';
  if (/intel|uhd|iris|vega \d\b|mx\d{3}/.test(name)) return 'medium';
  return 'high';
}

/**
 * Automatic quality. Within a level the render resolution gives way first (down to 70 %), then the level drops. It climbs only
 * after a long calm stretch, and never back to a level that has already failed twice.
 */
export class AutoQuality {
  /** Render resolution factor on top of the level's pixel ratio. */
  scale = 1;
  level: QualityLevel;
  private avg = 16; private bad = 0; private good = 0; private hold = 2;
  private fails: Record<string, number> = {};
  private readonly budget: number;
  constructor(first: QualityLevel, touch: boolean) { this.level = first; this.budget = touch ? 1000 / 34 : 1000 / 54; }

  /** Returns true when scale or level changed. */
  frame(ms: number): boolean {
    if (ms > 250) return false;                       // tab switch, load hitch
    this.avg += (ms - this.avg) * 0.06;
    const s = ms / 1000;
    if ((this.hold -= s) > 0) return false;
    this.bad = this.avg > this.budget * 1.08 ? this.bad + s : 0;
    this.good = this.avg < this.budget * 0.98 ? this.good + s : 0;
    const i = ORDER.indexOf(this.level);
    if (this.bad > 1.2) {
      this.bad = 0; this.hold = 1.5;
      const far = this.avg > this.budget * 1.7;
      if (this.scale > 0.72 && !far) { this.scale = Math.max(0.7, this.scale - 0.15); return true; }
      if (i > 0) { this.fails[this.level] = (this.fails[this.level] ?? 0) + 1; this.level = ORDER[i - 1]; this.scale = 1; this.hold = 4; return true; }
      if (this.scale > 0.55) { this.scale = Math.max(0.55, this.scale - 0.15); return true; }
    }
    if (this.good > (this.scale < 1 ? 8 : 20)) {
      this.good = 0; this.hold = 3;
      if (this.scale < 1) { this.scale = Math.min(1, this.scale + 0.15); return true; }
      const up = ORDER[i + 1];
      if (up && (this.fails[up] ?? 0) < 2) { this.level = up; this.hold = 5; return true; }
    }
    return false;
  }
}
