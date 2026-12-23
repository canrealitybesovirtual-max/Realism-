import { BoxGeometry, BufferGeometry, Matrix4, Vector3 } from 'three';
import { D } from '../kinds';
import { at, Bucket, lin } from './bucket';
import { arc, outline, rbox, rod, sheet, steps, turned } from './forms';
import { type Buckets, DARK_STEEL, I4, OAK, PI, PLY, PLY_WARM, STEEL, ply } from './parts';

const { r: R, w: W } = D.wheel;
/** Points round the rim: a rat runs in it a hand's breadth from the eye. */
const ROUND = 120;

/** Back: one round of ply. Rim: bent ply. Track: a cork strip with thin battens a paw can push on. */
export function wheelRotor(): BufferGeometry {
  const b = new Bucket();
  const z0 = -W / 2;
  const z1 = W / 2;
  const wall = (p: Vector3): number => {
    const inside = Math.hypot(p.x, p.y) < R + 0.0005;
    return inside ? 0.55 + 0.45 * Math.min(1, Math.max(0, (p.z - z0) / W)) : 0.9;
  };
  const profile = [
    [0, -0.003],
    [R + 0.0045, -0.003],
    ...arc(R + 0.0057, -0.0015, 0.0015, -PI / 2, PI / 2, 5),
    [R + 0.0055, 0],
    [0.0002, 0.003],
    [0, 0.003],
  ] as [number, number][];
  ply(b, turned(profile, ROUND), at(0, 0, z0 - 0.003, 0, PI / 2), { thin: 'y', grain: 'x', ao: p => (p.y > 0 ? 0.62 : 0.8) });

  // Texture runs round the bent rim: metres along it and across it.
  const tube = (rad: number, out: boolean): BufferGeometry => {
    const g = sheet(steps(ROUND), 2, (u, t, o) => {
      const a = (out ? 1 : -1) * u * 2 * PI;
      o.set(Math.cos(a) * rad, Math.sin(a) * rad, z0 - 0.004 + t * (W + 0.004));
    });
    const U = g.attributes.uv!;
    for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * 2 * PI * rad, U.getY(i) * W + (out ? 0.2 : 0.43));
    return g;
  };
  b.add(tube(R + 0.0045, true), I4, { color: PLY, rough: 0.5, uv: 'keep', ao: 0.9 });
  b.add(tube(R, false), I4, { color: lin(0xcbb9a4), rough: 0.9, uv: 'keep', ao: wall });
  // The front edge of the rim is cut ply, rubbed round by paws.
  const lip = sheet(steps(ROUND), 6, (u, t, o) => {
    const a = -u * 2 * PI;
    const k = (t - 0.5) * PI;
    const q = R + 0.00225 + Math.sin(k) * 0.00225;
    o.set(Math.cos(a) * q, Math.sin(a) * q, z1 + Math.cos(k) * 0.0016);
  });
  const L = lip.attributes.uv!;
  for (let i = 0; i < L.count; i++) L.setXY(i, L.getX(i) * 2 * PI * R, L.getY(i) * 0.0045);
  b.add(lip, I4, { color: PLY_WARM, rough: 0.5, uv: 'keep', extra: 1 });

  const battens = 44;
  for (let i = 0; i < battens; i++) {
    const turn = new Matrix4().makeRotationZ((i / battens) * 2 * PI);
    const strip = new BoxGeometry(0.0034, 0.0022, W - 0.004);
    b.add(strip, turn.multiply(at(0, -R + 0.0006, 0)), { color: OAK, rough: 0.6, grain: 'z', ao: 0.8 });
  }
  return b.build();
}
export function wheelStand(B: Buckets, M: Matrix4): void {
  const { hub, back } = D.wheel,
    z = -back + 0.008;
  const plate = outline(
    [
      [-0.075, -0.0],
      [0.075, -0.0],
      ...Array.from({ length: 25 }, (_, i): [number, number] => {
        const a = (i / 24) * PI;
        return [Math.cos(a) * 0.026, hub + Math.sin(a) * 0.026];
      }),
    ],
    0.012,
  );
  ply(B.wood, plate, M.clone().multiply(at(0, 0.004, z)), { thin: 'z', grain: 'y' });
  ply(B.wood, rbox(0.2, 0.008, back + 0.045, 0.003), M.clone().multiply(at(0, 0.004, (0.045 - back) / 2)), {
    thin: 'y',
    ao: (_p, n) => (n.y > 0.5 ? 0.55 : 0.8),
  });
  // Axle, washers and a domed nut.
  const y = hub,
    s = (g: BufferGeometry, zz: number, k = STEEL): void => {
      B.solid.add(g, M.clone().multiply(at(0, y, zz, 0, PI / 2)), k);
    };
  s(rod(0.004, back - 0.03, 14), -(back + 0.03) / 2);
  s(rod(0.0105, 0.0016, 40), -0.0485);
  s(
    turned(
      [
        [0, 0.0062],
        [0.003, 0.0058],
        [0.0052, 0.004],
        [0.006, 0.0015],
        [0.006, 0],
      ]
        .reverse()
        .map(q => [q[0]!, q[1]!] as const),
      36,
    ),
    -0.0478,
    DARK_STEEL,
  );
  s(rod(0.0085, 0.0014, 24), z - 0.0068);
}
