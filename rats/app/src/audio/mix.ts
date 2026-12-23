import { DAY, HOUR, type SoundEvent, type SurfaceKind } from '../core/types';
import { hash32 } from '../core/rng';
import sprite from './sprite.json';

/**
 * How loud everything is. Levels are the A-weighted level (dB full scale) of the loudest 50 ms at one metre with the volume slider at its default,
 * before the last lift in graph.ts. The quiet room sits near -50, and voices are held well below what real rats reach: nothing here may make you jump.
 */
type Take = keyof typeof sprite.takes;
export type LoopName = keyof typeof sprite.loops;
export type BedName = keyof typeof sprite.beds;
type OneShot = Exclude<SoundEvent['id'], LoopName>;

interface Level {
  level: number; priority: number;
  /** Seconds before the same sound may start again. */ gap: number;
  /** How much the playing speed wanders. */ vary: number;
}
const SHOT: Record<OneShot, Level> = {
  step: { level: -40, priority: 0, gap: 0.012, vary: 0.24 },
  footfall: { level: -36, priority: 1, gap: 0.12, vary: 0.1 },
  land: { level: -33, priority: 1, gap: 0.05, vary: 0.16 },
  rustle: { level: -38, priority: 1, gap: 0.12, vary: 0.16 },
  bottle: { level: -40, priority: 1, gap: 0.05, vary: 0.08 },
  treat: { level: -34, priority: 2, gap: 0.05, vary: 0.1 },
  sneeze: { level: -33, priority: 2, gap: 0.1, vary: 0.08 },
  chirp: { level: -32, priority: 3, gap: 0.06, vary: 0.1 },
  squeak: { level: -29, priority: 4, gap: 0.08, vary: 0.1 },
  squeal: { level: -25, priority: 5, gap: 0.25, vary: 0.06 },
  lever: { level: -33, priority: 2, gap: 0.08, vary: 0.08 },
  door: { level: -30, priority: 4, gap: 0.15, vary: 0.06 },
  clicker: { level: -25, priority: 5, gap: 0.05, vary: 0.04 },
  pour: { level: -30, priority: 3, gap: 0.3, vary: 0.06 },
  switch: { level: -31, priority: 4, gap: 0.05, vary: 0.06 },
  curtain: { level: -32, priority: 3, gap: 0.4, vary: 0.06 },
  // Interface: soft, and tuned, so these never wander.
  key: { level: -44, priority: 3, gap: 0.03, vary: 0.06 },
  chime: { level: -37, priority: 5, gap: 0.2, vary: 0 },
  coin: { level: -40, priority: 4, gap: 0.1, vary: 0 },
  birth: { level: -32, priority: 5, gap: 2, vary: 0 },
};
export const LOOP_LEVEL: Record<LoopName, number> = { wheel: -41, brux: -39, chew: -32, lap: -40, scratch: -39, dig: -37, sniff: -44, groom: -41 };

const PAW: Record<SurfaceKind, { take: Take; db: number }> = {
  wire: { take: 'step.wire', db: 1 }, metal: { take: 'step.metal', db: 0 }, plastic: { take: 'step.plastic', db: 1 }, wood: { take: 'step.wood', db: 1 },
  floor: { take: 'step.floor', db: 1 }, card: { take: 'step.card', db: -1 }, bedding: { take: 'step.bedding', db: -1 }, fabric: { take: 'step.fabric', db: -5 },
  rug: { take: 'step.fabric', db: -5 }, skin: { take: 'step.fabric', db: -12 },
};
const SOFT = new Set<SurfaceKind | undefined>(['bedding', 'fabric', 'rug', 'skin']);

/** One playable choice, reused by the caller. */
export interface Shot { takes: readonly (readonly number[])[]; db: number; rate: number; vary: number; priority: number; gap: number; }

/** Which recordings, how loud (dB at 1 m to apply to the sprite) and how fast for an event. */
export function shotFor(id: OneShot, pitch: number, surface: SurfaceKind | undefined, out: Shot): Shot {
  const s = SHOT[id];
  let take: Take, db = 0;
  out.rate = pitch;
  switch (id) {
    case 'step': take = PAW[surface ?? 'plastic'].take; db = PAW[surface ?? 'plastic'].db; break;
    case 'land': take = SOFT.has(surface) ? 'land.soft' : 'land.hard'; db = SOFT.has(surface) ? -5 : 0; break;
    case 'footfall': take = SOFT.has(surface) ? 'footfall.rug' : 'footfall.wood'; db = SOFT.has(surface) ? -4 : 0; break;
    case 'rustle': take = surface === 'fabric' || surface === 'rug' ? 'rustle.cloth' : surface === 'bedding' ? 'rustle.bedding' : 'rustle.paper'; break;
    case 'squeak': case 'chirp':
      // Pups have voices of their own, not sped-up adults.
      if (pitch > 1.25) { take = 'pup'; out.rate = pitch / 1.45; db = -2; } else take = id;
      break;
    default: take = id;
  }
  const t = sprite.takes[take];
  out.takes = t.at; out.db = s.level + db - t.db; out.priority = s.priority; out.gap = s.gap; out.vary = s.vary;
  return out;
}
export const isLoop = (id: SoundEvent['id']): id is LoopName => id in LOOP_LEVEL;
export const loopOf = (name: LoopName) => sprite.loops[name];
export const bedOf = (name: BedName) => sprite.beds[name];
export const dbGain = (db: number): number => 10 ** (db / 20);

// ───────────────────────────────────────────── outside
/** Hour marks and how much of each bed is heard then (linear in between). Birds from first light, crickets after sunset, then little but the street. */
const HOURS = [0, 4.5, 6, 9, 17, 19.5, 21, 22.5, 24] as const;
const DAYBED = [0, 0, 1, 0.75, 0.7, 0.45, 0, 0, 0] as const;
const EVENING = [0.35, 0.1, 0, 0, 0, 0.15, 0.9, 0.8, 0.35] as const;
const STREET = [0.35, 0.35, 0.6, 1, 1, 0.9, 0.7, 0.5, 0.35] as const;
const at = (tab: readonly number[], h: number): number => {
  let i = 0;
  while (h > HOURS[i + 1]!) i++;
  const k = (h - HOURS[i]!) / (HOURS[i + 1]! - HOURS[i]!);
  return tab[i]! + (tab[i + 1]! - tab[i]!) * k;
};
export type BedWeights = Record<BedName, number>;

/** 0 dry .. 1 steady rain. Showers of one to three hours, on roughly one part-day in eight; the same save always gets the same weather. */
export function rainAt(seed: number, bio: number): number {
  const span = 6 * HOUR, block = Math.floor(bio / span), r = hash32(`${seed}:rain:${block}`);
  if ((r & 7) !== 0) return 0;
  const len = HOUR * (1 + ((r >>> 3) & 255) / 128), start = block * span + 0.5 * HOUR + ((r >>> 11) & 255) / 255 * (span - len - HOUR), t = bio - start;
  if (t <= 0 || t >= len) return 0;
  const edge = Math.min(1, t / 900, (len - t) / 1200);
  return edge * edge * (3 - 2 * edge) * (0.55 + 0.45 * (((r >>> 19) & 255) / 255));
}

export function bedWeights(seed: number, bio: number, speed: number, out: BedWeights): BedWeights {
  // When days fly past in minutes the outside would strobe: hold an even daytime murmur instead.
  if (speed >= 1440) { out.day = 0.5; out.evening = 0; out.street = 0.7; out.rain = 0; return out; }
  const h = ((bio % DAY) + DAY) % DAY / HOUR, rain = rainAt(seed, bio);
  out.rain = rain;
  out.day = at(DAYBED, h) * (1 - 0.8 * rain);     // birds and crickets fall quiet in the rain
  out.evening = at(EVENING, h) * (1 - 0.95 * rain);
  out.street = at(STREET, h);
  return out;
}
/** Slider position to gain: even steps sound even, 1 at the default 0.8. */
export const volumeGain = (v: number, muted: boolean): number => (muted || v <= 0 ? 0 : (Math.min(1, v) / 0.8) ** 2);
