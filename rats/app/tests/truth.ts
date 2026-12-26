import * as THREE from 'three';
import type { GameState, Where } from '../src/core/types';
import { CAGE, cageTop, D, DECK, deckTop, DIVIDER_Z, MAZE } from '../src/world/kinds';
import type { WorldModel } from '../src/world/model';
import { type Doll, info, type Skin } from './bodykit';

export type Part = 'tail' | 'legs' | 'head' | 'body';
export const partOf = (bone: string): Part =>
  bone.startsWith('tail')
    ? 'tail'
    : /femur|tibia|foot|toes|humerus|radius|hand|fingers/.test(bone)
      ? 'legs'
      : /head|jaw|nose|ear|eye|whisk/.test(bone)
        ? 'head'
        : 'body';
/** Something went `depth` metres into `what`. */
export type Found = (what: string, part: Part, depth: number, bone: string) => void;

type P3 = [number, number, number];
interface Hole {
  lo: readonly [number, number];
  hi: readonly [number, number];
}
/** The other two axes of a panel, in the order its extents are given. */
const REST = [
  [1, 2],
  [0, 2],
  [0, 1],
] as const;

/** How far v is past the face of a thin panel that the way from b to v goes through (0: it does not). */
function panel(b: P3, v: P3, axis: 0 | 1 | 2, c: number, half: number, lo: readonly number[], hi: readonly number[], hole?: Hole): number {
  const side = b[axis] < c ? -1 : 1,
    face = c + side * half,
    past = (face - v[axis]) * side;
  if (past <= 0) return 0;
  const gap = (b[axis] - face) * side,
    k = gap <= 0 ? 0 : gap / (gap + past),
    [i, j] = REST[axis],
    p = b[i] + (v[i] - b[i]) * k,
    q = b[j] + (v[j] - b[j]) * k;
  if (p < lo[0]! || p > hi[0]! || q < lo[1]! || q > hi[1]!) return 0;
  if (hole && p > hole.lo[0] && p < hole.hi[0] && q > hole.lo[1] && q < hole.hi[1]) return 0;
  return past;
}
/** The same for a tube along z round (0, y): how deep v lies in its wall or beyond, seen from b. */
function tube(b: P3, v: P3, y: number, inner: number, outer: number, z0: number, z1: number): number {
  if (v[2] < z0 || v[2] > z1) return 0;
  const r = Math.hypot(v[0], v[1] - y);
  let x = b[0],
    h = b[1];
  if (b[2] < z0 || b[2] > z1) {
    // From in front of the mouth: what counts is where it enters.
    const k = ((b[2] < z0 ? z0 : z1) - b[2]) / (v[2] - b[2]);
    x += (v[0] - x) * k;
    h += (v[1] - h) * k;
  }
  const way = Math.hypot(x, h - y),
    out = Math.max(0, r - inner),
    into = Math.max(0, outer - r);
  // Over the very edge of the wall it may go on along either side.
  if (way > inner && way < outer && b[2] !== v[2] && (b[2] < z0 || b[2] > z1)) return Math.min(out, into);
  return way < (inner + outer) / 2 ? out : into;
}

const JOINT = new Map(info.joints.map(j => [j.name, j]));
const CHAIN = info.joints.filter(j => j.parent && j.parent !== 'root' && !/ear|eye|whisk|jaw/.test(j.name));

/** The things of the world as they are drawn, measured independently of what the animator believes. */
export class Truth {
  constructor(
    private readonly m: WorldModel,
    private readonly s: GameState,
    /** Drawn height of the cloth of the bed, when that is what is looked at. */
    private readonly bed: ((x: number, z: number) => number) | null = null,
  ) {}
  private readonly b: P3 = [0, 0, 0];
  private readonly v: P3 = [0, 0, 0];

  /** Everything that sticks through something, skin and bones. */
  look(d: Doll, skin: Skin, zone: Where, found: Found): void {
    skin.pose(d);
    const joints = skin.names.map(n => new THREE.Vector3().setFromMatrixPosition(d.bones[n]!.matrixWorld)),
      p = new THREE.Vector3(),
      at = skin.at;
    for (let i = 0; i < skin.count; i++) {
      const k = skin.bone[i]!;
      this.point(joints[k]!, p.set(at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!), zone, partOf(skin.names[k]!), skin.names[k]!, '', found);
    }
    for (const j of CHAIN) {
      const a = joints[skin.names.indexOf(j.parent!)]!,
        c = joints[skin.names.indexOf(j.name)]!;
      this.point(a, c, zone, partOf(j.name), j.name, 'cut ', found);
    }
    const last = d.bones.tail12!,
      tip = JOINT.get('tail12')!.at;
    p.set(info.tailTip[0] - tip[0], info.tailTip[1] - tip[1], info.tailTip[2] - tip[2]);
    this.point(joints[skin.names.indexOf('tail12')]!, last.localToWorld(p), zone, 'tail', 'tip', 'cut ', found);
  }

  private point(b: THREE.Vector3, v: THREE.Vector3, zone: Where, part: Part, bone: string, pre: string, found: Found): void {
    const tell = (what: string, depth: number): void => {
      if (depth > 0) found(pre + what, part, depth, bone);
    };
    const { b: B, v: V } = this;
    if (zone === 'cage') {
      const top = cageTop(this.s.housing),
        c = CAGE,
        door = c.door,
        h = this.s.housing;
      const out = Math.max(c.x0 - v.x, c.z0 - v.z, v.z - c.z1, v.y - top);
      tell('wire', out);
      const front = v.x - c.x1;
      if (front > 0 && !(h.doorOpen && v.z > door.z0 && v.z < door.z1 && v.y > door.y0 && v.y < door.y1)) tell('wire', front);
      if (out <= 0 && front <= 0) tell('bedding', c.y + this.m.bedding.height(v.x, v.z) - v.y);
      if (h.divider) tell('divider', panel([b.x, b.y, b.z], [v.x, v.y, v.z], 2, DIVIDER_Z, 0.003, [c.x0, c.y], [c.x1, top]));
      if (h.cage === 'tall')
        tell('deck', panel([b.x, b.y, b.z], [v.x, v.y, v.z], 1, deckTop - DECK.thick / 2, DECK.thick / 2, [c.x0, DECK.z0], [c.x1, DECK.z1]));
    } else if (zone === 'maze') {
      const e = MAZE.size / 2 - 0.001,
        out = Math.max(Math.abs(v.x - MAZE.x), Math.abs(v.z - MAZE.z)) - e;
      if (v.y < MAZE.y + MAZE.wallH) tell('maze rim', out);
      if (out <= 0) tell('maze floor', MAZE.y - v.y);
    } else if (zone === 'bed' && this.bed) tell('cloth', this.bed(v.x, v.z) - v.y);
    else tell('ground', (this.m.ground(zone)?.height(v.x, v.z) ?? NaN) - v.y);
    for (const q of this.m.placed) {
      if (q.item.zone !== zone) continue;
      const dx = v.x - q.x,
        dz = v.z - q.z;
      if (dx * dx + dz * dz > 0.09) continue;
      const cos = Math.cos(q.yaw),
        sin = Math.sin(q.yaw),
        ex = b.x - q.x,
        ez = b.z - q.z;
      V[0] = dx * cos - dz * sin;
      V[1] = v.y - q.y;
      V[2] = dx * sin + dz * cos;
      B[0] = ex * cos - ez * sin;
      B[1] = b.y - q.y;
      B[2] = ex * sin + ez * cos;
      switch (q.kind) {
        case 'nestBox': {
          const n = D.nest,
            t = n.t / 2,
            hx = n.x / 2,
            hz = n.z / 2;
          const hole = { lo: [n.holeX - n.holeW / 2, 0.012], hi: [n.holeX + n.holeW / 2, n.holeH + 0.012] } as const;
          tell(
            'nest wall',
            Math.max(
              panel(B, V, 0, -hx + t, t, [0, -hz], [n.h, hz]),
              panel(B, V, 0, hx - t, t, [0, -hz], [n.h, hz]),
              panel(B, V, 2, -hz + t, t, [-hx, 0], [hx, n.h]),
              panel(B, V, 2, hz - t, t, [-hx, 0], [hx, n.h], hole),
            ),
          );
          tell('nest roof', panel(B, V, 1, n.h - t, t, [-hx, -hz], [hx, hz]));
          if (Math.abs(V[0]) < hx - n.t && Math.abs(V[2]) < hz - n.t && B[1] < n.h) tell('nest floor', n.t - V[1]);
          break;
        }
        case 'digBox': {
          const n = D.dig,
            t = n.t / 2,
            hx = n.x / 2,
            hz = n.z / 2;
          tell(
            'dig wall',
            Math.max(
              panel(B, V, 0, -hx + t, t, [0, -hz], [n.h, hz]),
              panel(B, V, 0, hx - t, t, [0, -hz], [n.h, hz]),
              panel(B, V, 2, -hz + t, t, [-hx, 0], [hx, n.h]),
              panel(B, V, 2, hz - t, t, [-hx, 0], [hx, n.h]),
            ),
          );
          break;
        }
        case 'tunnel': {
          const n = D.tunnel;
          tell('tunnel', tube(B, V, n.r, n.inner, n.r, -n.len / 2, n.len / 2));
          break;
        }
        case 'wheel': {
          const n = D.wheel,
            z = n.w / 2;
          tell('wheel rim', tube(B, V, n.hub, n.r, n.r + 0.0045, -z, z));
          const back = panel(B, V, 2, -z - 0.003, 0.003, [-n.r, n.hub - n.r], [n.r, n.hub + n.r]);
          if (back && Math.hypot(V[0], V[1] - n.hub) < n.r) tell('wheel back', back);
          break;
        }
        case 'hammock': {
          const n = D.hammock,
            s = V[0] / n.x + 0.5,
            t = V[2] / n.z + 0.5;
          if (s < 0.02 || s > 0.98 || t < 0.02 || t > 0.98) break;
          const mid = (x: number, h: number): number => Math.min(h, Math.max(-h, x)),
            top = this.m.softAt(q.item.id, V[0], V[2]) - q.y,
            from = this.m.softAt(q.item.id, mid(B[0], n.x / 2), mid(B[2], n.z / 2)) - q.y;
          if (B[1] > from - 0.0025) tell('hammock', top - V[1]);
          else tell('hammock under', V[1] - top + 0.005);
          break;
        }
        case 'mazeWall':
          tell('maze wall', panel(B, V, 2, 0, MAZE.wallT / 2, [-MAZE.cell / 2, 0], [MAZE.cell / 2, MAZE.wallH]));
          break;
        case 'shelf': {
          const n = D.shelf;
          tell('shelf', panel(B, V, 1, -n.t / 2, n.t / 2, [-n.x / 2, 0], [n.x / 2, n.z]));
          break;
        }
        default:
          break;
      }
    }
  }
}
