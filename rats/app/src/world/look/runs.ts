import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from 'three';
import type { MazeRun } from '../../core/types';
import { MAZE } from '../kinds';
import { lin } from './bucket';

/** Half the width of a line, metres. */
const W = 0.006;
/** The first run is a thin wash of slate blue, the latest a full stroke of burnt orange. */
const FIRST = lin(0x4b6f8f);
const LAST = lin(0xc4500e);
const chalk = new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false });

/** The ways taken through the maze as chalk lines on its floor. They are lit like the board, so they keep their colours by day and by lamp. */
export function runLines(runs: readonly Pick<MazeRun, 'path'>[]): Mesh {
  const P: number[] = [];
  const C: number[] = [];
  const I: number[] = [];
  const c = FIRST.clone();
  runs.forEach((r, k) => {
    const t = runs.length > 1 ? k / (runs.length - 1) : 1;
    const solid = 0.46 + 0.48 * t ** 1.8;
    const n = r.path.length / 2;
    const y = MAZE.y + 0.0028 + 0.0008 * t;
    c.lerpColors(FIRST, LAST, t);
    for (let i = 0; i < n; i++) {
      const x = r.path[i * 2]!;
      const z = r.path[i * 2 + 1]!;
      const p = Math.max(0, i - 1) * 2;
      const q = Math.min(n - 1, i + 1) * 2;
      const dx = r.path[q]! - r.path[p]!;
      const dz = r.path[q + 1]! - r.path[p + 1]!;
      const l = Math.hypot(dx, dz) || 1;
      const base = P.length / 3;
      const fade = Math.min(1, i / 2, (n - 1 - i) / 2 + 0.3);
      for (const [s, a] of [
        [-1, 0],
        [-0.62, solid],
        [0.62, solid],
        [1, 0],
      ] as const) {
        P.push(x - (dz / l) * s * W, y, z + (dx / l) * s * W);
        C.push(c.r, c.g, c.b, a * fade);
      }
      if (i)
        for (let s = 0; s < 3; s++) {
          const b = base - 4 + s;
          const e = base + s;
          I.push(b, b + 1, e, b + 1, e + 1, e);
        }
    }
  });
  const g = new BufferGeometry();
  const up = new Float32Array(P.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('normal', new BufferAttribute(up, 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(C), 4));
  g.setIndex(I);
  const m = new Mesh(g, chalk);
  m.renderOrder = 3;
  m.receiveShadow = true;
  return m;
}
