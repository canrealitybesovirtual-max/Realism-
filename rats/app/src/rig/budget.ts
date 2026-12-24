import type { QualityLevel } from '../core/types';

/** What the rats of one picture may cost at a quality level. */
export interface FurSpec {
  /** Triangles of all rats together. */
  triangles: number;
  /** Pixels the shells of all rats may touch together. */
  fill: number;
  /** Shells of the nearest rat, seen close. */
  shells: number;
  /** How many rats may wear a whole coat. The next ones get hair along their outline only. */
  whole: number;
  outline: number;
  /** How many rats may have the finest skin. */
  finest: number;
  /** Screen pixels per model metre above which a level of detail is used. */
  lod0: number;
  lod1: number;
  whiskers: number;
  shadow: number;
}
export const SPEC: Record<QualityLevel, FurSpec> = {
  low: { triangles: 6e4, fill: 2e6, shells: 0, whole: 0, outline: 2, finest: 0, lod0: 1e9, lod1: 420, whiskers: 700, shadow: 260 },
  medium: { triangles: 12e4, fill: 10e6, shells: 18, whole: 2, outline: 2, finest: 1, lod0: 1500, lod1: 420, whiskers: 550, shadow: 200 },
  high: { triangles: 22e4, fill: 32e6, shells: 30, whole: 3, outline: 2, finest: 1, lod0: 1100, lod1: 360, whiskers: 420, shadow: 120 },
  ultra: { triangles: 42e4, fill: 60e6, shells: 40, whole: 5, outline: 3, finest: 3, lod0: 800, lod1: 300, whiskers: 330, shadow: 0 },
};

/** Shells of a rat that has hair along its outline only, and the fewest that still make a coat. */
const OUTLINE = 8,
  LEAST = 6;
/** Height of the coat in pixels from which on hair shows. */
const HAIRY = 1.4;
/** Fur of an adult that faces the eye from the side, square metres at model scale, and the part of it near the outline (measured on the mesh). */
const SIDE = 0.0115,
  EDGE = 0.35;

/** What the shapes of one level of detail cost. */
export interface LevelCost {
  /** Skin, eyes, mouth and whiskers. */
  skin: number;
  /** The coat's meshes, finest first; none on a level without hair. */
  fur: readonly number[];
}

/** One rat: how it stands in the picture, and what it is given. */
export interface Share {
  readonly seen: boolean;
  /** Screen pixels per model metre. */
  readonly ppm: number;
  /** Height of the coat in pixels. */
  readonly tall: number;
  /** Radius of the lens blur where the rat is, pixels. */
  readonly blur: number;
  lod: 0 | 1 | 2;
  /** Which of the level's coat meshes. */
  mesh: number;
  /** Shells to draw; 0 = plain skin with a drawn-on coat. */
  count: number;
  /** Hair along the outline only. */
  edge: boolean;
}

const even = (n: number): number => Math.floor(n / 2) * 2;

/**
 * Shares triangles and shaded pixels between the rats, largest on screen first. Shells are what a rat costs: every one shades the whole
 * coat again. So first as many rats as the budget carries get a skin that can wear hair and hair along its outline; what is left turns the
 * nearest of them, one after the other, into whole coats, with as many shells as their hair is pixels tall.
 */
export function share(rats: readonly Share[], s: FurSpec, cost: readonly LevelCost[], screen: number): void {
  const plain = cost[2]!.skin,
    fine = cost[1]!.skin - plain,
    wisp = OUTLINE * cost[1]!.fur[cost[1]!.fur.length - 1]!;
  let pool = s.triangles,
    fill = s.fill,
    place = 0;
  for (const r of rats) if (r.seen) pool -= plain;
  for (const r of rats) {
    // With some slack, so a rat on the border does not flicker between two.
    const near = r.ppm > s.lod1 * (r.lod <= 1 ? 0.85 : 1),
      finest = r.lod === 0;
    r.count = r.mesh = 0;
    r.edge = false;
    r.lod = near ? 1 : 2;
    if (!r.seen) continue;
    const rank = place++,
      edge = Math.min(screen * 0.7, SIDE * r.ppm * r.ppm) * OUTLINE * EDGE;
    if (near && fine <= pool) pool -= fine;
    else r.lod = 2;
    if (r.lod === 1 && r.tall >= HAIRY && rank < s.whole + s.outline && wisp <= pool && edge <= fill) {
      r.count = OUTLINE;
      r.mesh = cost[1]!.fur.length - 1;
      r.edge = true;
      pool -= wisp;
      fill -= edge;
    }
    // Remembered for the second round, where the finest skin is given out.
    if (rank < s.finest && r.lod === 1 && r.ppm > s.lod0 * (finest ? 0.85 : 1)) r.lod = 0;
  }
  place = 0;
  for (const r of rats) {
    if (!r.seen) continue;
    const rank = place++,
      area = Math.min(screen * 0.7, SIDE * r.ppm * r.ppm),
      part = rank + 1 < s.whole && place < rats.length ? 0.72 : 1;
    // Under a wide blur single hairs are gone: a few shells carry the soft edge.
    const want = Math.max(LEAST, Math.min(s.shells, Math.ceil((r.tall * 1.7) / 2) * 2) / (1 + r.blur / 6));
    if (r.lod === 0) {
      // Better a whole coat on the second skin than a thin one on the finest.
      const more = cost[0]!.skin - cost[1]!.skin;
      if (more <= pool && (!r.edge || rank >= s.whole || pool * part - more > want * 0.5 * cost[0]!.fur[2]!)) pool -= more;
      else r.lod = 1;
    }
    if (!r.edge || rank >= s.whole) continue;
    const meshes = cost[r.lod]!.fur,
      tris = pool * part + wisp,
      pixels = fill * part + OUTLINE * area * EDGE,
      layers = even(Math.min(want, pixels / area));
    // The coat may leave its place by most of a pixel; hair hides the rest.
    let mesh = r.ppm > 1500 ? 0 : meshes.length - 2;
    while (mesh < meshes.length - 1 && layers * meshes[mesh]! > tris) mesh++;
    const n = Math.min(layers, even(tris / meshes[mesh]!));
    if (n < Math.max(LEAST, want * 0.35)) continue;
    r.count = n;
    r.mesh = mesh;
    r.edge = false;
    pool -= n * meshes[mesh]! - wisp;
    fill -= n * area - OUTLINE * area * EDGE;
  }
}
