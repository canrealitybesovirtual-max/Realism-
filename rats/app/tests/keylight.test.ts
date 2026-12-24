import { Color, DataUtils, Object3D, Scene, Vector3, Vector4, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { bounceWeights, daylightAt, makeDaylight } from '../src/render/daylight';
import { LightMaps, type LightMeta } from '../src/render/lightmaps';
import { KeyLight } from '../src/render/lights';
import meta from '../public/assets/room/light.json';
import grid from '../public/assets/room/probes.bin?url&inline';

const raw = Uint8Array.from(atob(grid.slice(grid.indexOf(',') + 1)), c => c.charCodeAt(0));

/** The room's own light grid at an hour, summed as the stage does it; the pictures of the walls stay out of it. */
function lit(hour: number): LightMaps {
  const half = new Uint16Array(raw.buffer),
    shadowMap = { autoUpdate: false, needsUpdate: false },
    nothing = (): null => null,
    renderer = { shadowMap, getRenderTarget: nothing, setRenderTarget: nothing, render: nothing } as unknown as WebGLRenderer,
    maps = new LightMaps(renderer, meta as unknown as LightMeta, Float32Array.from(half, DataUtils.fromHalfFloat), '');
  (maps as unknown as { compose: () => void }).compose = () => undefined;
  const day = daylightAt(hour, makeDaylight()),
    lamp = new Color(1, 0.8, 0.6);
  maps.set(0, day.sky);
  maps.set(1, lamp, hour > 19 ? 1 : 0);
  bounceWeights(day.beamHour, new Float32Array(6)).forEach((w, i) => maps.set(4 + i, day.beam, w));
  maps.flush();
  return maps;
}

describe('the light that throws the shadows of moving things', () => {
  // It once stood in the mattress, found no light there, and the whole bed went black at one tilt of the head.
  it('is there wherever one stands and looks, at any hour', () => {
    const cage = new Vector3(-2.5, 1, 0),
      eye = new Vector3(),
      ahead = new Vector3(),
      src = [new Vector4(1.8, 1.45, 0.14, 2.4), new Vector4(-2.62, 1.4, -0.92, 0)];
    for (const hour of [9, 12.5, 17, 21]) {
      const maps = lit(hour),
        seen: { g: number; share: number; where: string }[] = [];
      src[1]!.w = hour > 19 ? 1 : 0;
      for (const [x, z] of [[-0.3, 0.6], [0.9, 1.2], [-1.4, 0.3], [-1.6, -0.9], [1.3, -0.3]] as const)
        for (let turn = 0; turn < 8; turn++)
          for (const pitch of [0, -0.3, -0.42, -0.55, -0.9]) {
            const key = new KeyLight(new Scene(), new Object3D(), []),
              a = (turn * Math.PI) / 4;
            ahead.set(Math.sin(a) * Math.cos(pitch), Math.sin(pitch), Math.cos(a) * Math.cos(pitch));
            key.update(1, eye.set(x, 1.63, z), ahead, cage, src, maps, 1);
            seen.push({ g: key.light.color.g, share: key.share, where: `${hour} h from ${x} ${z}, ${a.toFixed(1)} ${pitch}` });
          }
      const usual = seen.map(s => s.g).sort((p, q) => p - q)[seen.length >> 1]!;
      for (const s of seen) {
        // By day the sky fills every corner; the far end of a room with one lamp is truly dark, but never without light.
        expect(s.g / usual, s.where).toBeGreaterThan(hour > 19 ? 0.004 : 0.12);
        expect(s.share, s.where).toBeLessThanOrEqual(0.87);
      }
    }
  });
});
