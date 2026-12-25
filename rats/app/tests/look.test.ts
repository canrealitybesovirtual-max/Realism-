import { BoxGeometry, Matrix4, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, type InstancedMesh, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { at, Bucket } from '../src/world/look/bucket';
import { bar, EYE, wires, type Bar } from '../src/world/look/wire';
import type { Live } from '../src/world/look/glsl';
import { CAGE } from '../src/world/kinds';
import { setup } from './worldkit';

describe('bedding as it was heaped in', () => {
  const bed = setup().m.bedding;
  /** Mean height over the level round the cage, so far from the wire, clear of the door. */
  const ring = (off: number): number => {
    let sum = 0,
      n = 0;
    for (let x = CAGE.x0 + off; x <= CAGE.x1 - off; x += 0.01, n += 2) sum += bed.offset(x, CAGE.z0 + off) + bed.offset(x, CAGE.z1 - off);
    return sum / n;
  };
  it('is banked up along the wire, highest in the corners, and slopes off to the lip of the tray', () => {
    expect(ring(0.028)).toBeGreaterThan(ring(0.12) + 0.004);
    expect(ring(0.028)).toBeGreaterThan(ring(0.001) + 0.003);
    const corner = [CAGE.z0 + 0.03, CAGE.z1 - 0.03].flatMap(z => [CAGE.x0 + 0.03, CAGE.x1 - 0.03].map(x => bed.offset(x, z)));
    expect(Math.max(...corner)).toBeGreaterThan(ring(0.028) + 0.004); // what stands in a corner presses it down
  });
  it('rolls by some millimetres over a hand’s breadth, and nowhere too steep to walk on', () => {
    let steep = 0,
      square = 0,
      n = 0;
    for (let x = CAGE.x0 + 0.06; x < CAGE.x1 - 0.06; x += 0.0125)
      for (let z = CAGE.z0 + 0.06; z < CAGE.z1 - 0.06; z += 0.0125, n++) {
        const y = bed.offset(x, z);
        steep = Math.max(steep, Math.hypot(bed.offset(x + 0.0125, z) - y, bed.offset(x, z + 0.0125) - y) / 0.0125);
        square += (bed.offset(x + 0.08, z) - y) ** 2;
      }
    expect(Math.sqrt(square / n)).toBeGreaterThan(0.004);
    expect(steep).toBeLessThan(1.5);
  });
});

describe('pieces of a furnished cage', () => {
  const piece = (k: number): Bucket => new Bucket().add(new BoxGeometry(0.1 * k, 0.2, 0.3), at(k, 0, 0.1), { rough: k / 10 });
  const corners = (b: readonly Bucket[]): number[] => {
    const { index, attributes } = Bucket.join(b);
    return Array.from(index!.array).flatMap(i => [attributes.position!.getX(i), attributes.uv!.getY(i), attributes.aSurf!.getX(i)]);
  };
  it('are the same in every joining, whoever else came and went', () => {
    const [a, b, c] = [piece(1), piece(2), piece(3)];
    corners([a, b, c]);
    corners([c, a]);
    expect(corners([b, c, a])).toEqual(corners([piece(2), piece(3), piece(1)]));
  });
});

describe('cage wire', () => {
  const list: Bar[] = Array.from({ length: 24 }, (_, i) => [
    (i % 6) * 0.1,
    0,
    Math.floor(i / 6) * 0.1,
    (i % 6) * 0.1,
    0.4,
    Math.floor(i / 6) * 0.1,
    0.001,
  ]);
  const renderer = { getRenderTarget: () => null, domElement: { height: 700 } } as unknown as WebGLRenderer;
  const drawn = (g: InstancedMesh, from: PerspectiveCamera): Vector3[] => {
    from.updateMatrixWorld();
    g.onBeforeRender(renderer, new Scene(), from, g.geometry, new MeshStandardMaterial(), null as never);
    const M = new Matrix4();
    return list.map((_, i) => (g.getMatrixAt(i, M), new Vector3().setFromMatrixPosition(M)));
  };
  it('is drawn from the farthest bar to the nearest, each bar once, and only the eye decides', () => {
    const g = wires(bar(), list, new MeshStandardMaterial(), { uRes: { value: 0 } } as unknown as Live),
      eye = new PerspectiveCamera();
    eye.name = EYE;
    for (const at of [new Vector3(-1, 0.2, -1), new Vector3(0.9, 0.2, 0.1)]) {
      eye.position.copy(at);
      const away = drawn(g, eye).map(p => Math.hypot(p.x - at.x, p.z - at.z));
      for (let i = 1; i < away.length; i++) expect(away[i]).toBeLessThanOrEqual(away[i - 1]! + 1e-6);
    }
    const order = drawn(g, eye).map(p => `${p.x.toFixed(2)} ${p.z.toFixed(2)}`),
      mirror = new PerspectiveCamera();
    expect(new Set(order).size).toBe(list.length);
    mirror.position.set(-3, 0, 2);
    expect(drawn(g, mirror).map(p => `${p.x.toFixed(2)} ${p.z.toFixed(2)}`)).toEqual(order);
  });
});
