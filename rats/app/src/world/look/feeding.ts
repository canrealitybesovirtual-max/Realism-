import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, SphereGeometry, Vector3 } from 'three';
import { CAPACITY, D } from '../kinds';
import { at, lin, type Bucket } from './bucket';
import { arc, moved, pipe, shaped, steps, turned } from './forms';
import { CLAY, FLEECE, GLAZE, PI, STEEL, pick, type Buckets } from './parts';

/** Stoneware crock: unglazed foot, glazed wall with a thicker glaze line above it, rolled rim, smooth well. */
export function bowl(B: Buckets, M: Matrix4, variant: number): void {
  const { r, h, inner, depth } = D.bowl;
  const well = h - depth;
  const profile = [
    [0, 0.0022],
    [r * 0.78, 0.0022],
    ...arc(r * 0.86, 0.0018, 0.0018, -PI / 2, 0, 3),
    [r * 0.915, 0.0062],
    [r * 0.918, 0.0066],
    // The glaze stops short of the foot in a rounded edge.
    [r * 0.932, 0.0069],
    [r * 0.94, 0.0078],
    [r * 0.949, h * 0.4],
    [r * 0.962, h * 0.62],
    [r * 0.985, h - 0.007],
    ...arc(r - 0.0042, h - 0.0038, 0.0042, -0.3, PI * 0.98, 12),
    [inner - 0.0015, h - 0.009],
    ...arc(inner - 0.014, well + 0.0125, 0.0125, 0.1, -PI / 2, 9),
    [inner * 0.4, well + 0.0002],
    [0, well + 0.0002],
  ] as [number, number][];
  const glaze = pick(GLAZE, variant);
  const thin = glaze.clone().lerp(CLAY, 0.3);
  const colour = (p: Vector3) => {
    if (p.y < 0.0067 && Math.hypot(p.x, p.z) > 0.03) return CLAY;
    // Glaze runs thin over the crest of the rim, so the clay shows through.
    return p.y > h - 0.0007 ? thin : glaze;
  };
  const shade = (p: Vector3, n: Vector3): number => {
    const q = Math.hypot(p.x, p.z);
    if (q < inner && p.y > well - 0.001 && n.y > -0.2) return 0.5 + 0.5 * Math.min(1, (p.y - well) / depth);
    return p.y < 0.004 ? 0.35 : 0.75 + 0.25 * Math.min(1, p.y / 0.02);
  };
  B.solid.add(turned(profile, 64), M, { color: colour, rough: 0.2, extra: 1, ao: shade });
}

/** Radius of the wire clip round the bottle, and where on the bottle its two rings sit. */
const CLIP = 0.0011;
const CLIPS = [0.152, 0.226];

export function bottle(B: Buckets, M: Matrix4): void {
  const { r, tip, tipY } = D.bottle;
  const z = -r - 0.008;
  // Screw cap with a ribbed skirt, steel spout through the bars, spring clips round the bottle.
  const cap = { color: pick(FLEECE, 0).clone().multiplyScalar(0.7), rough: 0.42 };
  const ribs = 30;
  const skirt = shaped(new CylinderGeometry(0.0205, 0.0205, 0.021, steps(ribs * 6), 3), q => {
    const out = Math.hypot(q.x, q.z);
    if (out < 0.01) return;
    const rib = 0.05 * Math.max(0, Math.cos(Math.atan2(q.x, q.z) * ribs)) * Math.min(1, Math.max(0, 0.0085 - Math.abs(q.y)) / 0.002);
    const round = Math.abs(q.y) > 0.0104 ? 0.965 : 1;
    q.x *= round + rib - 0.03;
    q.z *= round + rib - 0.03;
  });
  B.solid.add(moved(skirt, 0, 0.1155, z), M, { ...cap, ao: 0.88 });
  const crown = [
    [0.0062, -0.006],
    [0.0085, -0.0044],
    [0.0092, -0.0012],
    [0.0098, 0],
    [0.0175, 0.0009],
    [0.0194, 0.0018],
    [0.0199, 0.0032],
  ] as const;
  B.solid.add(moved(turned(crown, 64), 0, 0.104, z), M, { ...cap, ao: 0.7 });

  const spout = [
    [0, 0.112, z],
    [0, 0.1, z + 0.001],
    [0, 0.0935, z + 0.012],
    [0, 0.0915, -0.008],
    [0, tipY + 0.001, tip - 0.002],
  ] as const;
  B.solid.add(pipe(spout, 0.0041, 30, 16), M, STEEL);
  // The tube is rolled in at its end to hold the ball, and looks slightly down.
  const down = Math.atan2(0.0045, 0.03);
  const lip = [
    [0.0041, 0],
    [0.0045, 0.0004],
    [0.0047, 0.001],
    [0.0047, 0.0028],
    [0.0044, 0.004],
    [0.0038, 0.0048],
    [0.0032, 0.005],
    [0.0028, 0.0046],
  ] as const;
  B.solid.add(turned(lip, 32), M.clone().multiply(at(0, tipY + 0.0014, tip - 0.0042, 0, PI / 2 + down)), STEEL);
  const ball = new SphereGeometry(0.0031, steps(24), steps(16, 8));
  B.solid.add(ball, M.clone().multiply(at(0, tipY + 0.0007, tip + 0.0004)), { color: lin(0xe6e8ea), rough: 0.12, metal: 1 });

  scale(B.solid, M);
  for (const y of CLIPS) {
    const ring: [number, number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const a = 0.08 * PI + (i / 40) * 1.84 * PI;
      ring.push([Math.cos(a) * (r + CLIP), y, z + Math.sin(a) * (r + CLIP)]);
    }
    const [x0] = ring[0]!;
    const [x1] = ring[ring.length - 1]!;
    const hook = (x: number): [number, number, number][] => [
      [x * 0.95, y - 0.001, 0.001],
      [x * 0.9, y - 0.004, 0.0035],
    ];
    B.solid.add(pipe([...hook(x0).reverse(), ...ring, ...hook(x1)], CLIP, 60, 7), M, STEEL);
  }
}

/** Strokes of the figures on the scale, in a box 1 wide and 2 tall. */
const FIGURES: Record<string, readonly (readonly [number, number])[]> = {
  0: [
    [0.15, 0.3],
    [0.15, 1.7],
    [0.45, 2],
    [0.7, 1.7],
    [0.7, 0.3],
    [0.45, 0],
    [0.15, 0.3],
  ],
  1: [
    [0.2, 1.6],
    [0.55, 2],
    [0.55, 0],
  ],
  2: [
    [0.1, 1.6],
    [0.4, 2],
    [0.75, 1.6],
    [0.7, 1.15],
    [0.1, 0],
    [0.8, 0],
  ],
  5: [
    [0.75, 2],
    [0.2, 2],
    [0.15, 1.15],
    [0.55, 1.2],
    [0.8, 0.65],
    [0.5, 0],
    [0.1, 0.2],
  ],
};
/** Millilitres printed up both sides of the bottle, a line every 25 and a figure every 50: how much is left can be read off. */
function scale(b: Bucket, M: Matrix4): void {
  const r = D.bottle.r + 0.0002;
  const z = -D.bottle.r - 0.008;
  const P: number[] = [];
  const N: number[] = [];
  const I: number[] = [];
  // A stroke from (u, y) to (v, w): u and v are metres round the glass from the middle of one side.
  const stroke = (side: number, u: number, y: number, v: number, w: number, thick: number): void => {
    const l = Math.hypot(v - u, w - y);
    const [ox, oy] = [(-(w - y) / l) * thick, ((v - u) / l) * thick];
    const k = P.length / 3;
    const cuts = Math.max(1, Math.ceil(Math.abs(v - u) / 0.004));
    for (let i = 0; i <= cuts; i++)
      for (const s of [-1, 1]) {
        const a = (side * PI) / 2 + (u + ((v - u) * i) / cuts + ox * s) / r;
        const h = y + ((w - y) * i) / cuts + oy * s;
        P.push(Math.sin(a) * r, h, z + Math.cos(a) * r);
        N.push(Math.sin(a), 0, Math.cos(a));
        if (s > 0 && i < cuts) I.push(k + i * 2, k + i * 2 + 2, k + i * 2 + 1, k + i * 2 + 1, k + i * 2 + 2, k + i * 2 + 3);
      }
  };
  for (const side of [-1, 1])
    for (let ml = 25; ml < CAPACITY.waterBottle!; ml += 25) {
      const y = BOTTLE_EMPTY + ((BOTTLE_FULL - BOTTLE_EMPTY) * ml) / CAPACITY.waterBottle!;
      if (y < 0.15) continue;
      const long = ml % 50 === 0;
      stroke(side, -0.012, y, long ? -0.004 : -0.0075, y, 0.00022);
      if (!long) continue;
      [...String(ml)].forEach((f, i) => {
        const at = (p: readonly [number, number]): [number, number] => [-0.0018 + i * 0.0032 + p[0] * 0.0026, y - 0.0026 + p[1] * 0.0026];
        const line = FIGURES[f]!;
        for (let k = 1; k < line.length; k++) stroke(side, ...at(line[k - 1]!), ...at(line[k]!), 0.0002);
      });
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2));
  g.setIndex(I);
  b.add(g, M, { color: lin(0x5b7480), rough: 0.6 });
}

/** Glass of the bottle in its own frame (drawn with its own see-through material): outside and inside skins. */
export function bottleGlass(): BufferGeometry {
  const { r } = D.bottle;
  const profile = [
    [0.0165, 0.125],
    [0.0168, 0.129],
    [0.0185, 0.133],
    [r - 0.0035, 0.1405],
    ...arc(r - 0.006, 0.1475, 0.006, -0.6, 0, 6),
    [r, 0.18],
    [r, 0.245],
    ...arc(r - 0.009, 0.262, 0.009, 0, PI / 2, 10),
    [0.012, 0.2712],
    [0.0002, 0.269],
  ] as [number, number][];
  return moved(turned(profile, 56), 0, 0, -r - 0.008);
}
export const BOTTLE_FULL = 0.246;
export const BOTTLE_EMPTY = 0.128;
