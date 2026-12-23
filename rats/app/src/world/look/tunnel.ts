import { BufferGeometry, type Matrix4, Vector3 } from 'three';
import { D } from '../kinds';
import { at, lin } from './bucket';
import { arc, loop, metric, noise3, sheet, steps, stitches, turned } from './forms';
import { CREAM, FLEECE, PI, PLY, pick, type Buckets } from './parts';
import { CARD_STRIP } from './textures';

const { r: R, inner: INNER, len: LEN } = D.tunnel;
const HALF = LEN / 2;
/** Points round the tube: its mouth is looked at from a hand's breadth away. */
const ROUND = 112;

export function tunnel(B: Buckets, M: Matrix4, variant: number, wear: number, seed: number): void {
  if (variant === 1) fleeceTube(B, M, seed);
  else if (variant === 2) drainPipe(B, M);
  else cardTube(B, M, wear, seed);
}

/** Light inside a tube falls off from its mouths. */
const depthShade = (dark: number, light: number) => (p: Vector3) => dark + light * (Math.abs(p.z) / HALF) ** 3;

/** Quilted fleece tube on three hoops, lined in cream. */
function fleeceTube(B: Buckets, M: Matrix4, seed: number): void {
  const colour = pick(FLEECE, seed);
  const radius = (t: number, a: number): number => {
    const quilt = 0.0022 * Math.cos(t * 12 * PI) + 0.0016 * noise3(t * 14, Math.cos(a) * 2.4 + 9, Math.sin(a) * 2.4);
    const slump = Math.sin(a) > 0 ? 0.003 * Math.sin(a) * (0.5 - 0.5 * Math.cos(t * 4 * PI)) : 0;
    return R - 0.0025 + quilt - slump;
  };
  const point = (t: number, a: number, inward: number, o: Vector3): Vector3 => {
    const q = radius(t, a) - inward;
    return o.set(Math.cos(a) * q, R - 0.001 + Math.sin(a) * q, -HALF + t * LEN);
  };
  const skin = (inward: number, dir: number): BufferGeometry =>
    metric(
      sheet(steps(40), steps(64), (t, u, o) => void point(t, dir * u * 2 * PI, inward, o), true),
      LEN,
      2 * PI * R,
    );
  B.fabric.add(skin(0, 1), M, { color: colour, rough: 0.95, uv: 'keep', ao: (p, n) => (p.y < 0.02 ? 0.55 : 0.82 + 0.18 * n.y) });
  B.fabric.add(skin(0.0035, -1), M, { color: CREAM, rough: 0.95, uv: 'keep', ao: depthShade(0.2, 0.6) });
  for (const t of [0, 0.5, 1]) {
    const hoop = Array.from({ length: 30 }, (_, i) => point(t, (i / 30) * 2 * PI, t === 0.5 ? 0.0005 : 0.0018, new Vector3()));
    const thick = t === 0.5 ? 0.0022 : 0.0044;
    B.fabric.add(metric(loop(hoop, thick, 10), 2 * PI * R, 2 * PI * thick), M, {
      color: t === 0.5 ? colour.clone().multiplyScalar(0.8) : CREAM,
      rough: 0.95,
      uv: 'keep',
      extra: 0.7,
    });
  }
  // The hems are sewn down with a row of thread.
  for (const t of [0.03, 0.97]) {
    const line = (u: number, o: Vector3): Vector3 => point(t, u * 2 * PI, -0.0002, o);
    B.fabric.add(stitches(line, 2 * PI * R, 0.0046), M, { color: colour.clone().multiplyScalar(0.62), rough: 0.7 });
  }
}

/** Length of drain pipe with a push-fit collar. */
function drainPipe(B: Buckets, M: Matrix4): void {
  const colour = lin(0xd3d2cc);
  const profile: [number, number][] = [
    [INNER, -HALF + 0.001],
    [INNER + 0.0012, -HALF],
    [R - 0.0032, -HALF],
    [R - 0.0022, -HALF + 0.001],
    [R - 0.0022, HALF - 0.062],
    [R - 0.0002, HALF - 0.056],
    [R - 0.0002, HALF - 0.02],
    ...arc(R - 0.002, HALF - 0.014, 0.0022, -1.2, 1.2, 6),
    [R - 0.0002, HALF - 0.008],
    [R - 0.0002, HALF - 0.0008],
    [R - 0.0014, HALF],
    [INNER + 0.0016, HALF],
    [INNER, HALF - 0.001],
  ];
  B.solid.add(turned(profile, ROUND), M.clone().multiply(at(0, R, 0, 0, PI / 2)), { color: colour, rough: 0.36, ao: 0.9 });
  const lining = sheet(steps(ROUND), 10, (u, t, o) => {
    const a = u * 2 * PI;
    o.set(Math.cos(a) * INNER, R + Math.sin(a) * INNER, -HALF + 0.001 + t * (LEN - 0.002));
  });
  B.solid.add(lining, M, { color: colour, rough: 0.4, ao: depthShade(0.22, 0.65) });
}

/** Strips per turn of the winding, and the slant that makes them meet. */
const STARTS = 3;
const SLANT = Math.asin((CARD_STRIP * STARTS) / (2 * PI * R));

/** Cardboard tube wound from kraft strips; the ends get ragged where they are chewed. */
function cardTube(B: Buckets, M: Matrix4, wear: number, seed: number): void {
  const bite = (a: number, end: number): number => {
    const big = noise3(Math.cos(a) * 3.1 + end * 7 + (seed % 97), Math.sin(a) * 3.1, 3);
    const small = noise3(Math.cos(a) * 11 + end * 3, Math.sin(a) * 11, (seed % 31) + 5);
    const nibble = noise3(Math.cos(a) * 34, Math.sin(a) * 34 + end * 5, (seed % 17) + 2);
    const gnawed = (0.012 + 0.05 * wear) * Math.max(0, big - 0.42 + wear * 0.5);
    return 0.0006 + gnawed + 0.0016 * Math.max(0, small) * (0.4 + wear * 3) + 0.0009 * wear * Math.max(0, nibble);
  };
  const thick = 0.0038;
  const outer = R - 0.0006;
  const zAt = (s: number, a: number): number => s * (HALF - bite(a, s > 0 ? 1 : 0));
  // The join of the texture runs along the underside, out of sight.
  const angle = (w: number, dir: number): number => dir * w * 2 * PI - PI / 2;
  const wound = (g: BufferGeometry, dir: number): BufferGeometry => {
    const P = g.attributes.position!;
    const U = g.attributes.uv!;
    for (let i = 0; i < P.count; i++) {
      const round = dir * U.getY(i) * 2 * PI * R;
      const z = P.getZ(i) + 0.5;
      U.setXY(i, round * Math.cos(SLANT) - z * Math.sin(SLANT), round * Math.sin(SLANT) + z * Math.cos(SLANT));
    }
    return g;
  };
  const shell = (rad: number, dir: number): BufferGeometry =>
    sheet(
      steps(10, 6),
      steps(ROUND),
      (u, w, o) => {
        const a = angle(w, dir);
        o.set(Math.cos(a) * rad, R + Math.sin(a) * rad, zAt(u * 2 - 1, a));
      },
      true,
    );
  B.card.add(wound(shell(outer, 1), 1), M, {
    color: PLY,
    rough: 0.88,
    uv: 'keep',
    extra: 1,
    ao: (q, n) => (q.y < 0.02 ? 0.5 : 0.85 + 0.15 * n.y),
  });
  B.card.add(wound(shell(outer - thick, -1), -1), M, { color: PLY, rough: 0.93, uv: 'keep', extra: 0.7, ao: depthShade(0.2, 0.62) });
  // The cut ends show the layers of paper.
  const layer = [lin(0xf3e6d4), lin(0xc9b698), lin(0xefe0cb), lin(0xc2ad8d), lin(0xf0e2cd), lin(0xd6c5a9)];
  const rings = 6;
  for (const s of [-1, 1]) {
    const face = sheet(
      rings,
      steps(ROUND),
      (u, w, o) => {
        const a = angle(w, s);
        const q = outer - u * thick;
        const frayed = 0.0005 * noise3(Math.cos(a) * 40, Math.sin(a) * 40, u * 9);
        o.set(Math.cos(a) * q, R + Math.sin(a) * q, zAt(s, a) + frayed * Math.sin(u * PI));
      },
      true,
    );
    const tint = (_p: Vector3, _n: Vector3, i: number) => layer[(i % (rings + 1)) % layer.length]!;
    B.card.add(face, M, { color: tint, rough: 1 });
  }
}
