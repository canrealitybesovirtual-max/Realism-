import { BufferGeometry, Matrix4, Vector3 } from 'three';
import { D } from '../kinds';
import { at, Bucket, lin } from './bucket';
import { arc, blob, board, moved, noise3, outline, rbox, shaped, sheet, steps, turned } from './forms';
import { type Buckets, DARK_STEEL, GLAZE, I4, PI, STEEL, pick, ply } from './parts';

export function lever(B: Buckets, M: Matrix4): void {
  const { x: X, z: Z, h, paddleY } = D.lever;
  ply(B.wood, moved(rbox(X, h, Z, 0.006, 3), 0, h / 2, 0), M, { thin: 'z', grain: 'x', block: true, ao: p => (p.y < 0.012 ? 0.6 : 0.95) });
  // Brushed face plate with the lever's slot, and a small dish for the reward.
  B.solid.add(moved(board(X * 0.74, h * 0.62, 0.0018, 0.005, undefined, 0.0005), 0, h * 0.5, Z / 2 + 0.0008), M, {
    color: lin(0xb9bcbf),
    rough: 0.38,
    metal: 1,
  });
  B.solid.add(moved(rbox(0.036, 0.013, 0.0012, 0.0005, 1), 0, paddleY + 0.001, Z / 2 + 0.0014), M, { color: lin(0x0d0d0e), rough: 0.9 });
  for (const sx of [-1, 1])
    for (const y of [0.026, 0.084])
      B.solid.add(
        moved(
          turned(
            [
              [0.0032, 0],
              [0.003, 0.0008],
              [0.0016, 0.0013],
              [0, 0.0014],
            ],
            28,
          ),
          sx * X * 0.31,
          y,
          Z / 2 + 0.0016,
          new Matrix4().makeRotationX(PI / 2),
        ),
        M,
        DARK_STEEL,
      );
  B.solid.add(
    moved(
      turned(
        [
          [0, 0.0015],
          [0.012, 0.0015],
          [0.0145, 0.004],
          [0.0155, 0.0085],
          ...arc(0.0148, 0.0088, 0.001, 0, PI, 4),
          [0.0135, 0.006],
          [0.0105, 0.0032],
          [0, 0.003],
        ],
        56,
      ),
      0.031,
      0,
      Z / 2 + 0.018,
    ),
    M,
    { color: pick(GLAZE, 0), rough: 0.22, extra: 1 },
  );
}
/** The lever itself: hinge line at the origin, sticking out along +Z. */
export function paddle(): BufferGeometry {
  const b = new Bucket();
  b.add(
    moved(
      outline(
        [
          [-0.014, -0.012],
          [0.014, -0.012],
          ...Array.from({ length: 25 }, (_, i): [number, number] => {
            const a = (i / 24) * PI;
            return [Math.cos(a) * 0.014, 0.018 + Math.sin(a) * 0.009];
          }),
        ],
        0.0034,
        0.0009,
      ),
      0,
      0,
      0,
      new Matrix4().makeRotationX(PI / 2),
    ),
    I4,
    STEEL,
  );
  return b.build();
}

/** Hearts of sunflower seed: the treat. One size wherever it is: between fingers, in a mouth, on the bedding. */
export const SEED = 0.0156;
/** Its size when a share of it is left: the last crumb goes into the mouth whole. */
export const bitten = (left: number): number => 0.22 + 0.78 * Math.min(1, left);
export function treatForm(): BufferGeometry {
  const b = new Bucket();
  b.add(
    shaped(blob(1, 3), p => {
      const t = (p.x + 1) / 2;
      p.set(p.x * 0.5 * SEED, p.y * 0.00255 * (1.1 - 0.35 * t), p.z * 0.00435 * (1.15 - 0.62 * t * t));
      p.y += 0.00018 * Math.sin(p.z * 3500);
    }),
    at(0, 0.0021, 0),
    { color: p => lin(0xd8cdb4).multiplyScalar(0.9 + 0.16 * noise3(p.x * 470, p.y * 470, p.z * 470)), rough: 0.55 },
  );
  return b.build();
}

/** Willow rods woven round nothing: how many bands, and how many flat rods lie side by side in each. */
const BANDS = 9;
const RODS = 3;
const ROD = 0.0017;

/** Hollow ball woven from split willow. */
export function ballForm(): BufferGeometry {
  const R = D.ball.r;
  const b = new Bucket();
  const up = new Vector3(0, 1, 0);
  const dir = new Vector3();
  const tones = [lin(0xc9ac80), lin(0xdcc6a2), lin(0xad8d62), lin(0xc09a68)];
  for (let i = 0; i < BANDS; i++) {
    // Band axes spread evenly over half the sphere.
    const y = 1 - (i + 0.5) / BANDS;
    const a = i * 2.39996;
    const flat = Math.sqrt(1 - y * y);
    dir.set(flat * Math.cos(a), y, flat * Math.sin(a));
    const turn = new Matrix4().lookAt(new Vector3(), dir, up);
    for (let k = 0; k < RODS; k++) {
      const off = (k - (RODS - 1) / 2) * ROD * 2.15 + ((i % 3) - 1) * R * 0.2;
      const phase = i * 2.1;
      const rod = sheet(
        steps(34, 28),
        5,
        (u, v, o) => {
          const s = u * 2 * PI;
          const t = v * 2 * PI;
          // Over one band, under the next.
          const weave = 0.0011 * Math.sin(s * 7 + phase) + 0.0003 * noise3(u * 30, i, k);
          const rr = Math.sqrt(R * R - off * off) - ROD - 0.0008 + weave + Math.cos(t) * ROD * 0.62;
          o.set(Math.cos(s) * rr, Math.sin(s) * rr, off + Math.sin(t) * ROD * (0.94 + 0.1 * noise3(u * 14, k, i)));
        },
        true,
      );
      const U = rod.attributes.uv!;
      for (let q = 0; q < U.count; q++) U.setXY(q, U.getX(q) * 2 * PI * R + i * 0.13, U.getY(q) * 0.011 + k * 0.07);
      const inside = (p: Vector3): number => 0.42 + 0.58 * Math.min(1, Math.max(0, (p.length() - (R - 0.0042)) / 0.0036));
      b.add(rod, turn, { color: tones[(i + k * 2) % tones.length]!, rough: 0.55, uv: 'keep', ao: inside });
    }
  }
  return b.build();
}
