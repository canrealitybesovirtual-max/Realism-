import { describe, expect, it } from 'vitest';
import { CHANNELS, channelAt, zap } from '../src/core/channels';

describe('television', () => {
  it('goes round all channels and back, both ways', () => {
    for (const by of [1, -1]) {
      const seen = new Set<number>();
      let n = 9;
      for (let i = 0; i < CHANNELS.length; i++) seen.add((n = zap(n, by)));
      expect(n).toBe(9);
      expect(seen.size).toBe(CHANNELS.length);
    }
  });
  it('finds its feet when a save knows a channel that has gone', () => {
    expect(channelAt(99)).toBe(CHANNELS[0]);
    expect(zap(99, 1)).toBe(CHANNELS[1]!.num);
  });
  it('has a film for every channel, and no number twice', () => {
    expect(new Set(CHANNELS.map(c => c.num)).size).toBe(CHANNELS.length);
    const films = Object.keys(import.meta.glob('../public/assets/tv/*.mp4')).map(f => f.replace(/^.*\/|\.mp4$/g, ''));
    expect(films.sort()).toEqual(CHANNELS.map(c => c.file).sort());
  });
});
