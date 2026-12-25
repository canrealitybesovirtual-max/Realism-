import { BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { D } from '../kinds';
import { LID } from '../lid';
import { at, Bucket, lin } from './bucket';
import { board, moved, noise3, once, outline, rbox, rod, shaped, sheet, steps, turned } from './forms';
import { BRASS, type Buckets, FLEECE, I4, OAK, PI, PLY, PLY_WARM, STEEL, glue, pick, ply, saw } from './parts';

/** The panels of the nest box and what holds them together. They are needed again whenever its roof is lifted or shut: that changes the light in it. */
const nestParts = once(() => {
  const { x: X, z: Z, h, t, holeW, holeH, holeX } = D.nest;
  const H = h - t;
  const turnY = new Matrix4().makeRotationY(PI / 2);
  const side = (s: number): BufferGeometry => moved(board(Z - 2 * t + 0.0006, H, t, 0.001, undefined, 0.0006), s * (X / 2 - t / 2), H / 2, 0, turnY);
  const door = { x: holeX, w: holeW, h: holeH, y: 0.012 };
  const panels = [
    { shape: moved(board(X, H, t, 0.002, door), 0, H / 2, Z / 2 - t / 2), thin: 'z', grain: 'x', color: PLY },
    { shape: moved(board(X, H, t, 0.002), 0, H / 2, -Z / 2 + t / 2), thin: 'z', grain: 'x', color: PLY },
    { shape: side(-1), thin: 'x', grain: 'z', color: PLY },
    { shape: side(1), thin: 'x', grain: 'z', color: PLY },
    { shape: moved(rbox(X - 2 * t + 0.001, t, Z - 2 * t + 0.001, 0.0008, 1), 0, t / 2, 0), thin: 'y', grain: 'x', color: PLY_WARM },
  ] as const;
  // Beech dowels where the panels are pinned, two brass hinges along the back.
  const pins = [-1, 1].flatMap(s =>
    [0.022, 0.065, 0.108].map(y => moved(rod(0.0032, 0.0012, 28), s * (X / 2 - t / 2), y, Z / 2 + 0.0002, new Matrix4().makeRotationX(PI / 2))),
  );
  const hinges = [-0.075, 0.075].flatMap(s => [
    moved(rod(0.0026, 0.028, 20), s, LID.y, LID.z - 0.0008, new Matrix4().makeRotationZ(PI / 2)),
    moved(rbox(0.026, 0.02, 0.0012, 0.0005, 1), s, LID.y - 0.0115, LID.z - 0.0004),
  ]);
  return { panels: panels.map(({ shape, ...look }) => ({ ...look, cut: saw(shape, look) })), pins, hinges };
});
/** Birch ply box with a doorway. Its roof is a part of its own (`nestLid`); `open` tells how the light gets in. */
export function nest(B: Buckets, M: Matrix4, open: boolean): void {
  const { x: X, z: Z, h, t, holeX } = D.nest;
  const ix = X / 2 - t;
  const iz = Z / 2 - t;
  const H = h - t;
  // Under its roof light only reaches in through the doorway; without it the walls shade the floor a little.
  const dark = (p: Vector3, n: Vector3): number => {
    const inside = Math.abs(p.x) < ix + 0.0012 && Math.abs(p.z) < iz + 0.0012 && p.y < H + 0.0012 && p.y > t - 0.0012;
    if (!inside) return p.y < 0.012 ? 0.6 : n.y < -0.5 ? 0.5 : 0.95;
    const door = 0.55 * Math.exp(-Math.hypot(p.x - holeX, (p.z - iz) * 0.8, (p.y - 0.04) * 0.8) / 0.085);
    if (!open) return Math.max(0.1, door);
    const corner = Math.min(1, 0.55 + Math.min(ix - Math.abs(p.x), iz - Math.abs(p.z)) / 0.05);
    return Math.min(0.95, (n.y > 0.5 ? 0.78 * corner : 0.5 + (0.45 * p.y) / H) + 0.2 * door);
  };
  const { panels, pins, hinges } = nestParts();
  for (const { cut, ...look } of panels) glue(B.wood, cut, M, { ...look, ao: dark });
  for (const g of pins) B.wood.add(g, M, { color: OAK, rough: 0.5, grain: 'z' });
  for (const g of hinges) B.solid.add(g, M, BRASS);
}
/** The roof, in the frame of its hinge: X along the hinge, +Z toward its front edge, shut when level. */
export function nestLid(): BufferGeometry {
  const { t } = D.nest;
  const b = new Bucket();
  const shade = (_p: Vector3, n: Vector3): number => (n.y < -0.5 ? 0.72 : 0.95);
  ply(b, moved(rbox(LID.half * 2, t, LID.deep, 0.003, 3), 0, -t / 2, LID.deep / 2), I4, { thin: 'y', grain: 'x', ao: shade });
  const knob = [
    [0.0052, 0],
    [0.0046, 0.0022],
    [0.0062, 0.0046],
    [0.0086, 0.0066],
    [0.0088, 0.0082],
    [0.0072, 0.0102],
    [0.0036, 0.0113],
    [0, 0.0115],
  ] as const;
  b.add(moved(turned(knob, 32), 0, 0, LID.deep - 0.018), I4, { color: OAK, rough: 0.45, grain: 'y', ao: 0.9 });
  return b.build();
}

export function chew(B: Buckets, M: Matrix4, wear: number, seed: number): void {
  // Length of apple branch: bark, pale cut ends with rings, and gnawed hollows that grow with use.
  const { x: L, y: H } = D.chew,
    r = H / 2,
    k = seed % 53,
    bark = lin(0x7d6a5c),
    bark2 = lin(0xa8998c),
    fresh = lin(0xf6e6cd),
    heart = lin(0xb98a66),
    nu = steps(60),
    nw = steps(40),
    c = new Color(),
    gone = new Float32Array((nu + 1) * (nw + 1));
  const eat = (q: number, a: number): number => {
    const n = noise3(q * 38 + k, Math.cos(a) * 1.7 + 3, Math.sin(a) * 1.7) * 0.75 + 0.25 * noise3(q * 120, Math.cos(a) * 6, Math.sin(a) * 6 + k),
      rim = 0.5 + 0.5 * Math.abs((q * 2) / L);
    return Math.min(1, Math.max(0, n * rim - 0.4 + wear * 0.9) * (0.5 + wear));
  };
  const radius = (x: number, a: number, e: number): number =>
    r * (0.93 + 0.05 * noise3(x * 12, Math.cos(a), Math.sin(a) + k)) +
    0.004 * Math.exp(-((x - 0.018) ** 2) / 0.00008) * Math.max(0, Math.cos(a - 1)) +
    (0.0012 * noise3(x * 150, Math.cos(a) * 7, Math.sin(a) * 7 + k) + 0.0009 * noise3(x * 60, a * 5, k)) * (1 - Math.min(1, e * 5)) -
    e * r * 0.6 +
    0.00045 * Math.sin(x * 2300 + Math.sin(a * 5) * 3) * Math.min(1, e * 6);
  const bend = (x: number): number => 0.0035 * Math.sin((x / L + 0.5) * 3);
  const g = sheet(
    nu,
    nw,
    (u, w, o) => {
      const a = w * 2 * PI,
        s = u * 2 - 1,
        x = (s * L) / 2,
        e = eat(x, a),
        q = radius(x, a, e) - (Math.max(0, Math.abs(s) - 0.965) / 0.035) * 0.0014;
      gone[Math.round(w * nw) * (nu + 1) + Math.round(u * nu)] = e;
      o.set(x, r * 0.95 + Math.sin(a) * q + bend(x), Math.cos(a) * q * 1.04);
    },
    true,
  );
  B.wood.add(g, M, {
    rough: 0.84,
    grain: 'x',
    color: (p, _n, i) => {
      const n = noise3(p.x * 70, p.y * 160, p.z * 160),
        f = noise3(p.x * 420, p.y * 300, p.z * 300),
        lent = Math.max(0, noise3(p.x * 520 + k, p.y * 90, p.z * 90) - 0.55) * 1.6;
      return c
        .copy(bark)
        .lerp(bark2, Math.min(1, Math.max(0, 0.45 + 0.5 * n + lent)))
        .multiplyScalar(0.9 + 0.22 * f)
        .lerp(fresh, Math.min(1, Math.max(0, gone[i]! * 7)));
    },
    ao: p => (p.y < 0.01 ? 0.55 : 0.95),
  });
  for (const s of [-1, 1]) {
    let full = 0;
    B.wood.add(
      sheet(
        6,
        nw,
        (u, w, o) => {
          const a = -s * w * 2 * PI,
            x = (s * L) / 2;
          // Row by row from the middle out: the rim is the same for all of one row.
          if (!u) full = radius(x, a, eat(x, a)) - 0.0014;
          const q = u * full;
          o.set(x, r * 0.95 + Math.sin(a) * q + bend(x), Math.cos(a) * q * 1.04);
        },
        true,
      ),
      M,
      {
        rough: 0.72,
        grain: 'y',
        color: p => {
          const q = Math.hypot(p.y - r * 0.95 - bend(p.x), p.z) / r,
            ring = 0.5 + 0.5 * Math.sin(q * 42 + 2 * noise3(p.y * 120, p.z * 120, k));
          return c.copy(heart).lerp(fresh, Math.min(1, q * 1.4) * (0.76 + 0.24 * ring));
        },
      },
    );
  }
}

export function digBox(B: Buckets, M: Matrix4): void {
  const { x: X, z: Z, h, t, fill } = D.dig,
    ao = (p: Vector3): number =>
      Math.abs(p.x) < X / 2 - t + 0.001 && Math.abs(p.z) < Z / 2 - t + 0.001
        ? 0.45 + 0.5 * Math.min(1, Math.max(0, (p.y - fill) / 0.025))
        : p.y < 0.01
          ? 0.6
          : 0.95;
  for (const s of [-1, 1]) {
    ply(B.wood, moved(rbox(X, h, t, 0.0025), 0, h / 2, s * (Z / 2 - t / 2)), M, { thin: 'z', grain: 'x', ao });
    ply(B.wood, moved(rbox(t, h - 0.002, Z - 2 * t + 0.001, 0.0022), s * (X / 2 - t / 2), h / 2 - 0.001, 0), M, {
      thin: 'x',
      grain: 'z',
      ao,
    });
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (const y of [0.018, 0.052])
        B.solid.add(
          moved(
            turned(
              [
                [0.0026, 0],
                [0.0024, 0.0006],
                [0.0012, 0.0009],
                [0, 0.0009],
              ],
              24,
            ),
            sx * (X / 2 - t / 2),
            y,
            sz * (Z / 2 + 0.0001),
            new Matrix4().makeRotationX((sz * PI) / 2),
          ),
          M,
          BRASS,
        );
}
/** Soil surface of the dig box in its own frame; `hole` 0..1 is how far it has been dug out. */
export function soil(hole: number, old?: BufferGeometry): BufferGeometry {
  const { x: X, z: Z, t, fill } = D.dig,
    w = X - 2 * t,
    d = Z - 2 * t,
    y = (x: number, z: number): number =>
      fill +
      0.0035 * noise3(x * 40, z * 40, 2) +
      0.0022 * noise3(x * 110, z * 110, 5) +
      0.0016 * Math.abs(noise3(x * 260, z * 260, 8)) -
      hole * 0.03 * Math.exp(-((x - 0.05) ** 2 + z ** 2) / 0.0024) +
      hole * 0.022 * Math.exp(-((x + 0.085) ** 2 + (z * 0.7) ** 2) / 0.002);
  if (old) {
    const P = old.attributes.position!;
    for (let i = 0; i < P.count; i++) P.setY(i, y(P.getX(i), P.getZ(i)));
    P.needsUpdate = true;
    old.computeVertexNormals();
    return old;
  }
  const b = new Bucket();
  b.add(
    sheet(steps(80), steps(60), (u, v, o) => {
      const x = (0.5 - u) * w,
        z = (v - 0.5) * d;
      o.set(x, y(x, z), z);
    }),
    I4,
    { ao: p => 0.6 + 0.4 * Math.min(1, Math.min(w / 2 - Math.abs(p.x), d / 2 - Math.abs(p.z)) / 0.02) },
  );
  return b.build();
}

export function shelf(B: Buckets, M: Matrix4): void {
  const { x: X, z: Z, t } = D.shelf,
    top = outline(
      [
        [-X / 2, 0.004],
        [X / 2, 0.004],
        [X / 2, Z * 0.62],
        ...Array.from({ length: 19 }, (_, i): [number, number] => {
          const a = (i / 18) * (PI / 2);
          return [X / 2 - 0.045 + Math.cos(a) * 0.045, Z - 0.045 + Math.sin(a) * 0.045];
        }),
        ...Array.from({ length: 19 }, (_, i): [number, number] => {
          const a = PI / 2 + (i / 18) * (PI / 2);
          return [-X / 2 + 0.045 + Math.cos(a) * 0.045, Z - 0.045 + Math.sin(a) * 0.045];
        }),
      ],
      t,
      0.002,
    );
  ply(B.wood, moved(top, 0, -t / 2, 0, new Matrix4().makeRotationX(PI / 2)), M, { thin: 'y', grain: 'x' });
  for (const s of [-1, 1]) {
    // Folded steel bracket under the board, hooked over the bars with a wing nut outside.
    const x = s * 0.09;
    B.solid.add(moved(rbox(0.014, 0.002, 0.1, 0.0006, 1), x, -t - 0.001, 0.054), M, STEEL);
    B.solid.add(moved(rbox(0.014, 0.05, 0.002, 0.0006, 1), x, -t - 0.026, 0.0045), M, STEEL);
    B.solid.add(moved(rod(0.0022, 0.022, 10), x, -t - 0.036, -0.002, new Matrix4().makeRotationX(PI / 2)), M, STEEL);
    B.solid.add(moved(rod(0.0062, 0.0014, 32), x, -t - 0.036, -0.0055, new Matrix4().makeRotationX(PI / 2)), M, STEEL);
    B.solid.add(moved(rbox(0.017, 0.0065, 0.0032, 0.0014, 2), x, -t - 0.036, -0.0085, new Matrix4().makeRotationZ(0.5 * s)), M, STEEL);
    for (const z of [0.03, 0.08])
      B.solid.add(
        moved(
          turned(
            [
              [0, -0.0014],
              [0.002, -0.0012],
              [0.0034, 0],
            ],
            24,
          ),
          x,
          -t - 0.002,
          z,
        ),
        M,
        STEEL,
      );
  }
}

function treadBoard(B: Buckets, M: Matrix4, w: number, len: number, battens: number): void {
  ply(B.wood, rbox(w, D.ramp.t, len, 0.0028), M, { thin: 'y', grain: 'z' });
  for (let i = 0; i < battens; i++)
    B.wood.add(moved(rbox(w - 0.016, 0.0042, 0.006, 0.0018, 2), 0, D.ramp.t / 2 + 0.0016, -len / 2 + ((i + 0.7) * len) / (battens + 0.4)), M, {
      color: OAK,
      rough: 0.55,
      grain: 'x',
    });
}
export function ramp(B: Buckets, M: Matrix4, rise: number): void {
  const { w, run, t } = D.ramp,
    len = Math.hypot(rise, run),
    a = Math.atan2(rise, run),
    T = M.clone().multiply(at(0, rise / 2 - t / 2 + 0.001, 0, 0, -a));
  treadBoard(B, T, w, len, Math.round(len / 0.03));
  // Two splayed legs carry the high end.
  const lz = run / 2 - 0.045,
    ly = rise * (0.5 + lz / run) - t - 0.002;
  if (ly < 0.03) return;
  for (const s of [-1, 1])
    ply(B.wood, moved(rbox(0.012, ly, 0.02, 0.002), s * (w / 2 - 0.012), ly / 2, lz), M, {
      thin: 'x',
      grain: 'y',
      ao: p => 0.6 + 0.4 * Math.min(1, p.y / 0.03),
    });
  B.wood.add(moved(rod(0.0042, w - 0.03, 20), 0, ly * 0.45, lz, new Matrix4().makeRotationZ(PI / 2)), M, {
    color: OAK,
    rough: 0.5,
    grain: 'y',
  });
}
/** Ramp of the tall cage's deck, from the bedding to the upper floor. */
export function longRamp(B: Buckets, x: number, y0: number, z0: number, y1: number, z1: number, w: number): void {
  const run = Math.abs(z1 - z0),
    rise = y1 - y0,
    len = Math.hypot(run, rise),
    a = Math.atan2(rise, run),
    M = at(x, (y0 + y1) / 2 - D.ramp.t / 2, (z0 + z1) / 2, z1 < z0 ? PI : 0).multiply(at(0, 0, 0, 0, -a));
  treadBoard(B, M, w - 0.004, len, Math.round(len / 0.03));
}
export function deck(B: Buckets, x0: number, x1: number, z0: number, z1: number, y: number, t: number): void {
  const M = at((x0 + x1) / 2, y - t / 2, (z0 + z1) / 2);
  ply(B.wood, rbox(x1 - x0 - 0.006, t, z1 - z0 - 0.004, 0.003), M, { thin: 'y', grain: 'x' });
  B.wood.add(moved(rbox(x1 - x0 - 0.13, 0.009, 0.008, 0.0025, 2), 0.05, t / 2 + 0.0035, (z1 - z0) / 2 - 0.006), M, {
    color: OAK,
    rough: 0.55,
    grain: 'x',
  });
}

export function gap(B: Buckets, M: Matrix4, v: number): void {
  const { x: X, z: Z, h, gaps } = D.gap,
    d = (gaps[v] ?? gaps[0]) / 2 + Z / 2,
    pad = 0.014,
    col = pick(FLEECE, 1);
  for (const s of [-1, 1]) {
    ply(B.wood, moved(rbox(X, h - pad + 0.004, Z, 0.005, 3), 0, (h - pad + 0.004) / 2, s * d), M, {
      thin: 'y',
      grain: 'x',
      block: true,
      ao: p => (p.y < 0.012 ? 0.6 : 0.95),
    });
    B.fabric.add(
      moved(
        shaped(rbox(X - 0.004, pad + 0.002, Z - 0.004, 0.0065, 5), q => {
          if (q.y > 0) q.y -= 0.0014 * Math.max(0, noise3(q.x * 50, q.z * 50, s) + 0.2);
        }),
        0,
        h - pad / 2 - 0.001,
        s * d,
      ),
      M,
      { color: col, rough: 0.95 },
    );
  }
}
