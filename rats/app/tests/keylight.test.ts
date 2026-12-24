import { Color, DataUtils, Object3D, Scene, Vector3, Vector4, type WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ContactShade, seenBodies } from '../src/render/contact';
import { bounceWeights, daylightAt, makeDaylight } from '../src/render/daylight';
import { closeFit, lightOn } from '../src/render/exposure';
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
      for (const [x, z] of [
        [-0.3, 0.6],
        [0.9, 1.2],
        [-1.4, 0.3],
        [-1.6, -0.9],
        [1.3, -0.3],
      ] as const)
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

describe('the eye that leans in by lamplight', () => {
  // A rat in the wheel was once nearly black at half past eight, its best hour.
  it('opens for a rat in the shade by nearly a stop, and leaves one in the light alone', () => {
    const maps = lit(21),
      key = new KeyLight(new Scene(), new Object3D(), []),
      up = new Vector3(0, 1, 0),
      grey = (c: Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722,
      src = [new Vector4(1.8, 1.45, 0.14, 0), new Vector4(-2.58, 1.31, -0.82, 1)];
    key.update(1, new Vector3(-1.7, 1.1, 0), new Vector3(-1, 0, 0), new Vector3(-2.5, 1.02, 0), src, maps, 1);
    const on = (z: number, free: number): number =>
        lightOn(grey(maps.irradiance(new Vector3(-2.5, 0.95, z), up, new Color())), grey(key.light.color), free),
      // The room's exposure puts the open middle of the cage where the stage puts it: a little above five.
      e = 5.3 / on(0, 1);
    const open = closeFit(on(0, 1) * e),
      wheel = closeFit(on(0.35, 0) * e),
      near = closeFit(on(-0.4, 1) * e);
    expect(open).toBeGreaterThan(0.9);
    expect(open).toBeLessThan(1.05);
    expect(wheel).toBeGreaterThan(1.6);
    expect(wheel).toBeLessThanOrEqual(1.8);
    expect(near).toBeGreaterThan(0.75);
    // What was dark stays the darker one.
    expect(on(0.35, 0) * wheel).toBeLessThan(on(0, 1) * open);
  });
  it('settles without a jump, whatever the light', () => {
    for (let x = 0.05; x < 40; x *= 1.05) expect(Math.abs(Math.log2(closeFit(x * 1.05) / closeFit(x)))).toBeLessThan(0.05);
  });
});

describe('a value that is not a number', () => {
  it('never stays in the light, and is named once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      maps = lit(21),
      key = new KeyLight(new Scene(), new Object3D(), []),
      src = [new Vector4(-2.58, 1.31, -0.82, 1)],
      go = (x: number): void => key.update(0.1, new Vector3(x, 1.1, 2.6), new Vector3(1, 0, 0), new Vector3(-2.5, 1.02, 0), src, maps, 1);
    go(-1.6);
    for (let i = 0; i < 3; i++) go(NaN);
    go(-1.6);
    expect(key.dir.toArray().every(Number.isFinite)).toBe(true);
    expect(key.light.color.g).toBeGreaterThan(0);
    // A rat with one bad joint: the others keep their shade, and the sphere round them all stays a sphere.
    const scene = new Scene();
    for (const x of [0, NaN]) {
      const rat = new Object3D();
      rat.userData.ratId = `r${x}`;
      for (const name of ['pelvis', 'spine3', 'head']) {
        const j = new Object3D();
        j.name = name;
        j.position.set(x, 1, 0);
        rat.add(j);
      }
      scene.add(rat);
    }
    scene.updateMatrixWorld();
    new ContactShade(scene).update(new Vector3());
    expect(seenBodies.every(Number.isFinite)).toBe(true);
    expect(seenBodies[3]).toBeGreaterThan(0.1);
    const said = warn.mock.calls.map(c => String(c[0])).filter(t => t.startsWith('Not a number'));
    expect(said.map(t => t.split(' (')[0])).toEqual(['Not a number: key light', ...['pelvis', 'spine3', 'head'].map(n => `Not a number: ${n}`)]);
    warn.mockRestore();
  });
  it('is not let into a picture by any lit surface', async () => {
    const { installChunks } = await import('../src/render/chunks'),
      { ShaderChunk } = await import('three');
    installChunks();
    expect((ShaderChunk as Record<string, string>).opaque_fragment).toMatch(/isnan\( outgoingLight \)[^;]+isinf\( outgoingLight \)/);
  });
});
