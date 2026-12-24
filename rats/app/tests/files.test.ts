import { describe, expect, it } from 'vitest';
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
});
