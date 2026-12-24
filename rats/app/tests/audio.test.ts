import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { makeBus } from '../src/core/bus';
import { Footsteps } from '../src/game/footsteps';
import { bedWeights, isLoop, loopOf, OPEN, rainAt, shellAt, shotFor, volumeGain, type BedWeights, type Shot } from '../src/audio/mix';
import { DAY, HOUR, type PlacedItem, type RatRuntime, type RatView, type SoundEvent, type SurfaceKind } from '../src/core/types';

const IDS: SoundEvent['id'][] = [
  'step',
  'chew',
  'brux',
  'squeak',
  'squeal',
  'chirp',
  'sniff',
  'scratch',
  'lap',
  'bottle',
  'dig',
  'wheel',
  'land',
  'rustle',
  'sneeze',
  'lever',
  'door',
  'clicker',
  'treat',
  'pour',
  'footfall',
  'switch',
  'curtain',
  'key',
  'chime',
  'coin',
  'birth',
  'groom',
  'doorShut',
  'gnaw',
  'lidOpen',
  'lidShut',
  'tap',
  'water',
  'type',
  'place',
  'lift',
];
const SURFACES: (SurfaceKind | undefined)[] = [undefined, 'plastic', 'bedding', 'wood', 'wire', 'fabric', 'rug', 'floor', 'skin', 'metal', 'card'];

describe('sounds', () => {
  it('every event has recordings, and the short ones have variations', () => {
    const out: Shot = { takes: [], db: 0, rate: 1, vary: 0, priority: 0, gap: 0, delay: 0 };
    for (const id of IDS) {
      if (isLoop(id)) {
        expect(loopOf(id).at[1]).toBeGreaterThan(3);
        continue;
      }
      for (const s of SURFACES) {
        shotFor(id, 1, s, out);
        expect(out.takes.length).toBeGreaterThanOrEqual(2);
        expect(Number.isFinite(out.db)).toBe(true);
        for (const [at, dur] of out.takes) {
          expect(at).toBeGreaterThan(0.2);
          expect(dur).toBeGreaterThan(0.05);
        }
      }
    }
  });
  it('pups have their own voice', () => {
    const adult = shotFor('squeak', 1, undefined, { takes: [], db: 0, rate: 1, vary: 0, priority: 0, gap: 0, delay: 0 }),
      pup = shotFor('squeak', 1.5, undefined, { takes: [], db: 0, rate: 1, vary: 0, priority: 0, gap: 0, delay: 0 });
    expect(pup.takes).not.toBe(adult.takes);
    expect(pup.rate).toBeCloseTo(1.03, 1);
  });
  it('every thing one does has a recording of its own, whatever the pitch, and what falls shut is heard when it gets there', () => {
    const take = (id: Parameters<typeof shotFor>[0], surface?: SurfaceKind, pitch = 1) =>
      shotFor(id, pitch, surface, { takes: [], db: 0, rate: 1, vary: 0, priority: 0, gap: 0, delay: 0 });
    for (const [one, other] of [
      ['door', 'lidOpen'],
      ['lidOpen', 'lidShut'],
      ['lever', 'tap'],
      ['pour', 'water'],
      ['key', 'type'],
    ] as const) {
      expect(take(one).takes).not.toBe(take(other).takes);
      expect(take(one, undefined, 0.7).takes).toBe(take(one, undefined, 1.3).takes);
    }
    expect(take('door').takes).toBe(take('doorShut').takes);
    expect(take('door').delay).toBe(0);
    expect(take('doorShut').delay).toBeGreaterThan(0.3);
    expect(take('lidShut').delay).toBeGreaterThan(0.4);
    expect(take('land', 'bedding').takes).not.toBe(take('land', 'fabric').takes);
    expect(loopOf('gnaw')).not.toBe(loopOf('chew'));
  });
  it('a thing set down sounds like what it stands on', () => {
    const at = (id: 'place' | 'lift', s: SurfaceKind) =>
      shotFor(id, 1, s, { takes: [], db: 0, rate: 1, vary: 0, priority: 0, gap: 0, delay: 0 }).takes;
    expect(new Set((['bedding', 'fabric', 'wood', 'wire', 'metal'] as const).map(s => at('place', s))).size).toBe(5);
    expect(at('lift', 'wood')).not.toBe(at('place', 'wood'));
  });
  it('a rat in the nest box is heard through the wood, and not when it is on the roof or the lid is up', () => {
    const box = { id: 'n', kind: 'nestBox', zone: 'cage', x: 1, y: 0.8, z: 2, yaw: Math.PI / 2, wear: 0, amount: 1, variant: 0 } as PlacedItem;
    expect(shellAt([box], 1.02, 0.83, 2.1).cut).toBeLessThan(3000); // turned a quarter: its long side runs along z
    expect(shellAt([box], 1.12, 0.83, 2)).toBe(OPEN);
    expect(shellAt([box], 1, 0.96, 2)).toBe(OPEN);
    expect(shellAt([{ ...box, lid: true }], 1, 0.83, 2)).toBe(OPEN);
    expect(shellAt([{ ...box, kind: 'tunnel', yaw: 0 }], 1, 0.86, 2.15).cut).toBeLessThan(6000);
    expect(shellAt([], 0, 0, 0)).toBe(OPEN);
  });
  it('the slider is silent at 0, neutral at its default', () => {
    expect(volumeGain(0, false)).toBe(0);
    expect(volumeGain(0.8, false)).toBe(1);
    expect(volumeGain(1, true)).toBe(0);
  });
});

describe('outside', () => {
  const w = (h: number, speed = 1): BedWeights => bedWeights(3, h * HOUR, speed, { day: 0, evening: 0, street: 0, rain: 0 });
  it('has birds by day, crickets in the evening, and never jumps', () => {
    let dry = 0;
    while (rainAt(3, dry * DAY + 8 * HOUR) || rainAt(3, dry * DAY + 21 * HOUR)) dry++;
    expect(w(dry * 24 + 8).day).toBeGreaterThan(0.6);
    expect(w(dry * 24 + 8).evening).toBe(0);
    expect(w(dry * 24 + 21).evening).toBeGreaterThan(0.8);
    expect(w(dry * 24 + 21).day).toBe(0);
    let p = { ...w(0) };
    for (let h = 0.05; h < 24 * 30; h += 0.05) {
      const q = w(h);
      for (const k in q) expect(Math.abs(q[k as keyof BedWeights] - p[k as keyof BedWeights])).toBeLessThan(0.35);
      p = { ...q };
    }
  });
  it('rains now and then, the same for the same save', () => {
    let wet = 0,
      n = 0;
    for (let t = 0; t < 200 * DAY; t += 600) {
      const r = rainAt(9, t);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
      if (r > 0.05) wet++;
      n++;
    }
    expect(wet / n).toBeGreaterThan(0.015);
    expect(wet / n).toBeLessThan(0.1);
    expect(rainAt(9, 1234567)).toBe(rainAt(9, 1234567));
  });
  it('holds still when days fly past', () => {
    expect(w(3, 10080)).toEqual(w(15, 10080));
  });
});

describe('what a rat is heard doing', () => {
  const listen = (act: string, mode: string, speed: number, seconds = 6, away = 0.5) => {
    const bus = makeBus(),
      steps = new Footsteps(bus),
      heard: { id: string; surface?: string; gain: number }[] = [];
    bus.on('sound', e => heard.push({ id: e.id, surface: e.surface, gain: e.gain }));
    const paws = [false, false, false, false],
      body = { pos: new Vector3(), speed, turn: 0, mode, surface: 'bedding', vy: 0 };
    const rt = { rat: { weight: 0.3 }, act: { id: act, power: 0.6 }, body } as unknown as RatRuntime,
      view = { paws } as unknown as RatView;
    const camera = new PerspectiveCamera();
    camera.position.set(away, 0, 0);
    for (let i = 0; i < seconds * 60; i++) {
      for (let k = 0; k < 4; k++) paws[k] = (i + k * 6) % 24 < 14;
      steps.update(1 / 60, camera, new Map([['r', rt]]), new Map([['r', view]]));
    }
    return heard;
  };
  it('paws tick at the pace of the gait, and only when it walks on its own feet', () => {
    const n = listen('walk', 'ground', 0.3).filter(e => e.id === 'step').length;
    expect(n).toBeGreaterThan(45);
    expect(n).toBeLessThan(62);
    expect(listen('idle', 'ground', 0)).toHaveLength(0);
    expect(listen('held', 'held', 0.3).filter(e => e.id === 'step')).toHaveLength(0);
    expect(listen('wheel', 'wheel', 0.8).every(e => e.surface === 'plastic')).toBe(true);
    expect(listen('walk', 'ground', 0.3, 6, 4)).toHaveLength(0);
  });
  it('washing, drinking and nest making can be heard close by', () => {
    expect(listen('groomFace', 'ground', 0).filter(e => e.id === 'groom').length).toBeGreaterThan(15);
    expect(listen('drink', 'ground', 0).some(e => e.id === 'lap')).toBe(true);
    const nest = listen('nest', 'ground', 0, 20).filter(e => e.id === 'rustle');
    expect(nest.length).toBeGreaterThan(12);
    expect(nest.length).toBeLessThan(45);
    expect(listen('sleepCurl', 'ground', 0, 30)).toHaveLength(0);
  });
});
