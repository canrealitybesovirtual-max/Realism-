/** The scoop for the food bowl: enamelled tin on a beech handle, and a helping of pellets in it. */
import { LatheGeometry, Matrix4, Vector2, Vector3, type BufferGeometry } from 'three';
import { makeRng } from '../../core/rng';
import { at, Bucket, lin } from '../../world/look/bucket';
import { pelletForm } from '../../world/look/things';

/** Its cup hangs from the handle at this angle, so that it is level while the thumb is on top; radius, depth and tin of the cup. */
export const SLOPE = 0.96;
const R = 0.024,
  H = 0.03,
  TIN = 0.0009,
  /** Where the handle ends and the rim begins, on the axis of the fist. */ END = -0.052;
/** Turns what is level in the cup into the axes of the fist. */
const cup = new Matrix4()
  .makeTranslation(END, 0, 0)
  .multiply(new Matrix4().makeRotationZ(SLOPE))
  .multiply(new Matrix4().makeTranslation(-R, -H, 0));
/** The far side of its rim, where it pours, in the axes of the fist. */
export const LIP = new Vector3(-R, H, 0).applyMatrix4(cup);

export function scoopTin(): BufferGeometry {
  const enamel = lin(0xe9e2d2),
    rim = lin(0x3d5260),
    p: Vector2[] = [];
  for (const [r, y] of [
    [0, 0],
    [R * 0.8, 0],
    [R * 0.93, 0.0022],
    [R, 0.007],
    [R, H - 0.0024],
    [R, H - 0.0022],
    [R, H],
    [R - TIN, H],
    [R - TIN, H - 0.0022],
    [R - TIN, H - 0.0024],
    [R - TIN, 0.0072],
    [R * 0.92 - TIN, 0.003],
    [R * 0.78, TIN],
    [0, TIN],
  ] as const)
    p.push(new Vector2(r, y));
  return new Bucket().add(new LatheGeometry(p, 36), cup, { color: q => (q.y > H - 0.0023 ? rim : enamel), rough: 0.34 }).build();
}
export function scoopHandle(): BufferGeometry {
  const p: Vector2[] = [new Vector2(0, 0.052)];
  for (let i = 0; i <= 12; i++) {
    const x = 0.052 - (i / 12) * (0.052 - END);
    p.push(new Vector2(i ? 0.0074 + 0.0022 * Math.sin((x + 0.05) * 26) : 0.0055, x));
  }
  p.push(new Vector2(0, END));
  return new Bucket()
    .add(new LatheGeometry(p.reverse(), 18), at(0, 0, 0, 0, 0, Math.PI / 2), { color: lin(0xc79a66), rough: 0.46, grain: 'y' })
    .build();
}
/** What lies in the cup, and how much of it is drawn with each pellet. */
export const HELPING = 34;
export function helping(): { geometry: BufferGeometry; each: number } {
  const b = new Bucket(),
    rng = makeRng(31),
    one = pelletForm(),
    m = new Matrix4();
  for (let i = 0; i < HELPING; i++) {
    // Layer upon layer, the last ones heaped in the middle.
    const k = i / HELPING,
      r = Math.sqrt(rng()) * (R - 0.0085) * (k > 0.7 ? 0.75 : 1),
      a = rng() * 6.283;
    m.makeRotationY(rng() * 6.283)
      .premultiply(new Matrix4().makeRotationX(rng.gauss(0, 0.3)))
      .setPosition(Math.cos(a) * r, 0.006 + k * (H - 0.002), Math.sin(a) * r)
      .premultiply(cup);
    b.add(one, m, { color: lin(0x857562).multiplyScalar(rng.range(0.74, 1.22)), rough: 0.93, ao: 0.6 + 0.4 * k });
  }
  one.dispose();
  return { geometry: b.build(), each: (b.triangles * 3) / HELPING };
}
