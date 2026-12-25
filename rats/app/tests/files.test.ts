import { afterEach, describe, expect, it, vi } from 'vitest';
import { ahead, patientFetch } from '../src/core/net';
import { LEVELS } from '../src/render/quality';
import { lightFiles } from '../src/render/lightmaps';
import { handFiles } from '../src/player/hand/model';
import { ratFiles } from '../src/rig/model';
import { worldFiles } from '../src/world/world';
import type { Housing, QualityLevel } from '../src/core/types';

const there = new Set(Object.keys(import.meta.glob('../public/assets/**/*')).map(f => f.replace('../public', '')));

describe('files fetched ahead of time', () => {
  it('are all there, and none is asked for twice', () => {
    for (const q of Object.keys(LEVELS) as QualityLevel[])
      for (const bedding of ['paper', 'aspen', 'hemp', 'none'] satisfies Housing['bedding'][]) {
        const files = [...lightFiles('/assets/room/', LEVELS[q].lightmap, [5, 6]), ...worldFiles(bedding), ...ratFiles(q), ...handFiles()];
        expect(files.filter(f => !there.has(f))).toEqual([]);
        expect(new Set(files).size).toBe(files.length);
      }
  });

  describe('over a bad line', () => {
    const real = globalThis.fetch;
    afterEach(() => {
      globalThis.fetch = real;
      vi.useRealTimers();
    });
    it('are asked for anew when all tries failed before anybody needed them', async () => {
      vi.useFakeTimers();
      let up = false,
        asked = 0;
      globalThis.fetch = async () => {
        asked++;
        if (!up) throw new Error('no net');
        return new Response('here');
      };
      // The browser's own way to wait for the net to come back.
      vi.stubGlobal('addEventListener', () => undefined);
      vi.stubGlobal('removeEventListener', () => undefined);
      patientFetch(() => undefined);
      ahead(['./a.bin']);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked).toBe(5);
      up = true;
      expect(await (await fetch('./a.bin')).text()).toBe('here');
      expect(asked).toBe(6);
      vi.unstubAllGlobals();
    });
  });
});
