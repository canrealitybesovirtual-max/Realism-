import { Vector3 } from 'three';
import type { Affordance, Housing, NavHit, RatId, Where } from '../core/types';
import { CAGE, CAPACITY, D, DECK, DIVIDER_Z, MAZE, MAZE_GOAL, cageFloor, cageTop } from './kinds';
import { PERCH_R, perches, type Placed } from './layout';
import { mazeCell } from './nav/build';
import type { Graph } from './nav/graph';
import { lx, lz } from './shapes';

type Kind = Affordance['kind'];
/** Room for how many, how good, on the wire, how far it may be moved aside, and the only patch it may be on. */
interface Opt {
  cap?: number;
  value?: () => number;
  climb?: boolean;
  snap?: number;
  on?: string;
  /** Only where the hind part of the body has floor under it too. */
  whole?: boolean;
  room?: Affordance['room'];
}
/** Body centre to mouth when a 0.21 m rat leans to something low in front of it. Slightly under half its length. */
export const REACH = 0.092;
/** Behind the body centre the floor has to be free as far as this: the rump ends a clearance further on. */
const HIND = 0.062;

/** Works out where a rat stands to use each thing. Only spots it can stand on are kept. */
export function buildAffordances(zone: Where, placed: readonly Placed[], h: Housing, g: Graph, hides: readonly Vector3[]): Affordance[] {
  const out: Affordance[] = [],
    hit: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'floor' },
    uv = { u: 0, v: 0 },
    tail = { u: 0, v: 0 },
    rump = new Vector3();
  const add = (
    id: string,
    p: Placed | null,
    kind: Kind,
    x: number,
    y: number,
    z: number,
    yaw: number,
    focus: Vector3,
    o: Opt = {},
  ): boolean => {
    const want = new Vector3(x, y, z),
      q = g.find(want, uv, 0.03, o.climb ?? false, !o.climb, o.snap ?? 0.05);
    if (!q || (o.on && q.name !== o.on) || !g.open(q, uv.u, uv.v)) return false;
    g.hit(q, uv.u, uv.v, hit);
    const slid = Math.hypot(hit.pos.x - x, hit.pos.z - z);
    // Pushed aside by a neighbour: look at the thing from where it ended up.
    const face =
      !o.climb && slid > 0.012 && Math.hypot(focus.x - hit.pos.x, focus.z - hit.pos.z) > 0.03
        ? Math.atan2(focus.x - hit.pos.x, focus.z - hit.pos.z)
        : yaw;
    if (o.whole) {
      rump.set(hit.pos.x - Math.sin(face) * HIND, hit.pos.y, hit.pos.z - Math.cos(face) * HIND);
      if (g.find(rump, tail, 0.026, false, true, 0.012) !== q) return false;
    }
    const a: Affordance = {
      id,
      itemId: p?.item.id ?? null,
      zone,
      kind,
      pos: hit.pos.clone(),
      yaw: Math.atan2(Math.sin(face), Math.cos(face)),
      focus,
      capacity: o.cap ?? 1,
      users: new Set<RatId>(),
      value: o.value ?? (() => 1),
      ...(o.room && { room: o.room }),
    };
    out.push(a);
    return true;
  };
  const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  /** In front of an item: `w` along its front direction, `u` to its side, turned to face it. */
  const at = (p: Placed, id: string, kind: Kind, u: number, w: number, turn: number, focus: Vector3, o?: Opt): boolean =>
    add(`${p.item.id}:${id}`, p, kind, lx(p.x, p.yaw, u, w), p.y, lz(p.z, p.yaw, u, w), p.yaw + turn, focus, o);

  /** Something small lying about: stand over it, or beside it when it has got into a tight corner. */
  const loose = (p: Placed, id: string, kind: Kind, rise: number, o?: Opt): void => {
    const c = V(p.x, p.y + rise, p.z);
    if (add(`${p.item.id}:${id}`, p, kind, p.x, p.y, p.z, 0, c, { ...o, snap: 0.12 })) return;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * Math.PI;
      if (add(`${p.item.id}:${id}`, p, kind, p.x + Math.sin(a) * REACH, p.y, p.z + Math.cos(a) * REACH, a + Math.PI, c, o)) return;
    }
  };

  for (const p of placed) {
    if (p.item.zone !== zone) continue;
    const it = p.item,
      fill = (): number => Math.min(1, Math.max(0, it.amount / (CAPACITY[it.kind] ?? 1)));
    switch (p.kind) {
      case 'foodBowl': {
        const n = 15,
          r = D.bowl.r + REACH - 0.022,
          food = V(p.x, p.y + D.bowl.h * 0.8, p.z),
          kept: number[] = [];
        // All round it where a whole rat fits; in a tight corner where at least its front does.
        for (const whole of [true, false])
          for (let i = 0; i < n && kept.length < (whole ? 4 : 1); i++) {
            if (kept.some((k) => Math.min(Math.abs(i - k), n - Math.abs(i - k)) < 3)) continue;
            const a = (i / n) * 2 * Math.PI;
            if (at(p, `eat${i}`, 'food', Math.sin(a) * r, Math.cos(a) * r, a + Math.PI, food, { value: fill, whole })) kept.push(i);
          }
        break;
      }
      case 'waterBottle': {
        const tip = V(lx(p.x, p.yaw, 0, D.bottle.tip), p.y + D.bottle.tipY, lz(p.z, p.yaw, 0, D.bottle.tip));
        at(p, 'drink', 'water', 0, D.bottle.tip + REACH - 0.006, Math.PI, tip, { value: fill });
        break;
      }
      case 'wheel':
        at(p, 'run', 'wheel', 0, D.wheel.front + 0.075, Math.PI, V(p.x, p.y + D.wheel.hub - D.wheel.r, p.z));
        break;
      case 'tunnel': {
        const mid = V(p.x, p.y + D.tunnel.r, p.z);
        at(p, 'hide', 'hide', 0, 0, 0, mid);
        at(
          p,
          'play',
          'play',
          0,
          D.tunnel.len / 2 + 0.085,
          Math.PI,
          V(lx(p.x, p.yaw, 0, D.tunnel.len / 2), p.y + D.tunnel.r, lz(p.z, p.yaw, 0, D.tunnel.len / 2)),
        );
        break;
      }
      case 'hammock':
        add(`${it.id}:sleep`, p, 'sleep', p.x, p.y - D.hammock.sag, p.z, p.yaw + Math.PI / 2, V(p.x, p.y - D.hammock.sag, p.z), { cap: 3 });
        break;
      case 'nestBox': {
        const y = p.y + 0.012,
          c = V(p.x, y, p.z),
          room = { x: p.x, z: p.z, yaw: p.yaw, hx: D.nest.x / 2 - D.nest.t, hz: D.nest.z / 2 - D.nest.t };
        add(`${it.id}:sleep`, p, 'sleep', lx(p.x, p.yaw, -0.03, -0.005), y, lz(p.z, p.yaw, -0.03, -0.005), p.yaw + Math.PI / 2, c, {
          cap: 4,
          room,
        });
        add(
          `${it.id}:hide`,
          p,
          'hide',
          lx(p.x, p.yaw, 0.016, 0),
          y,
          lz(p.z, p.yaw, 0.016, 0),
          // Along the box (it is not deep enough to stand across), eyes on the hole.
          p.yaw + Math.PI / 2,
          V(lx(p.x, p.yaw, D.nest.holeX, D.nest.z / 2), y + 0.03, lz(p.z, p.yaw, D.nest.holeX, D.nest.z / 2)),
          { cap: 4, room },
        );
        add(`${it.id}:roof`, p, 'perch', p.x, p.y + D.nest.h, p.z, p.yaw, V(p.x, p.y + D.nest.h, p.z), { cap: 2 });
        break;
      }
      case 'chewBlock': {
        const side = (s: number, whole: boolean): boolean =>
          at(p, 'chew', 'chew', 0, s * (D.chew.z / 2 + REACH - 0.012), s > 0 ? Math.PI : 0, V(p.x, p.y + D.chew.y * 0.7, p.z), {
            value: () => 1 - it.wear,
            whole,
          });
        if (!side(1, true) && !side(-1, true) && !side(1, false)) side(-1, false);
        break;
      }
      case 'digBox':
        add(
          `${it.id}:dig`,
          p,
          'dig',
          p.x,
          p.y + D.dig.fill,
          p.z,
          p.yaw + Math.PI / 2,
          V(lx(p.x, p.yaw, 0.09, 0), p.y + D.dig.fill, lz(p.z, p.yaw, 0.09, 0)),
        );
        break;
      case 'shelf':
        add(
          `${it.id}:perch`,
          p,
          'perch',
          lx(p.x, p.yaw, 0, 0.09),
          p.y,
          lz(p.z, p.yaw, 0, 0.09),
          p.yaw + Math.PI / 2,
          V(lx(p.x, p.yaw, 0, 0.3), p.y + 0.05, lz(p.z, p.yaw, 0, 0.3)),
          { cap: 2 },
        );
        break;
      case 'rope':
        add(
          `${it.id}:climb`,
          p,
          'climb',
          p.x + Math.sin(p.yaw) * D.rope.r,
          Math.min(p.y + 0.2, p.top - 0.12),
          p.z + Math.cos(p.yaw) * D.rope.r,
          p.yaw + Math.PI,
          V(p.x, p.top, p.z),
          { climb: true },
        );
        break;
      case 'lever':
        at(
          p,
          'press',
          'lever',
          0,
          D.lever.z / 2 + REACH - 0.004,
          Math.PI,
          V(lx(p.x, p.yaw, 0, D.lever.z / 2 + 0.018), p.y + D.lever.paddleY, lz(p.z, p.yaw, 0, D.lever.z / 2 + 0.018)),
        );
        break;
      case 'gap':
        p.boxes.forEach((b, i) => {
          const o = p.boxes[1 - i]!;
          add(`${it.id}:side${i}`, p, 'perch', b.x, b.y + b.hy, b.z, Math.atan2(o.x - b.x, o.z - b.z), V(o.x, o.y + o.hy, o.z));
        });
        break;
      case 'ball':
        loose(p, 'push', 'play', D.ball.r);
        break;
      case 'treat':
        loose(p, 'take', 'treat', 0.005);
        break;
      case 'nesting':
        loose(p, 'take', 'nesting', 0.01, { value: fill });
        break;
      default:
        break;
    }
  }
  if (zone === 'cage') cage(add, h);
  if (zone === 'maze') {
    const goal = placed.find((p) => p.kind === 'mazeGoal'),
      c = goal ? V(goal.x, MAZE.y, goal.z) : mazeCell(MAZE_GOAL.i, MAZE_GOAL.j, V(0, 0, 0));
    add('maze:goal', goal ?? null, 'goal', c.x, c.y, c.z, 0, c.clone());
  }
  hides.forEach((p, i) => add(`${zone}:hide${i}`, null, 'hide', p.x, p.y, p.z, 0, p.clone(), { cap: 3 }));
  return out;
}

type Add = (id: string, p: Placed | null, kind: Kind, x: number, y: number, z: number, yaw: number, focus: Vector3, o?: Opt) => boolean;

/** What the cage itself offers: perches, corners to curl up or dig in, wire to climb. */
function cage(add: Add, h: Housing): void {
  const y = cageFloor(h),
    top = cageTop(h),
    V = (x: number, yy: number, z: number): Vector3 => new Vector3(x, yy, z),
    C = CAGE;
  perches(h).forEach((p, i) => {
    const x = (p.a[0] + p.b[0]) / 2,
      z = (p.a[2] + p.b[2]) / 2,
      a = Math.atan2(p.b[0] - p.a[0], p.b[2] - p.a[2]);
    add(`cage:perch${i}`, null, 'perch', x, p.a[1] + PERCH_R, z, a, V(x + Math.sin(a), p.a[1], z + Math.cos(a)));
  });
  const e = 0.1,
    corners: [number, number, number][] = [
      [C.x0 + e, C.z0 + e, -2.36],
      [C.x0 + e, C.z1 - e, -0.79],
      [C.x1 - e, C.z0 + e, 2.36],
      [C.x1 - e, C.z1 - e, 0.79],
    ];
  corners.forEach(([x, z, a], i) => {
    if (h.divider && Math.abs(z - DIVIDER_Z) < 0.05) return;
    add(`cage:corner${i}`, null, 'sleep', x, y, z, a, V(x, y, z), { cap: 3, value: () => 0.35, on: 'cage' });
    if (h.bedding !== 'none')
      add(
        `cage:dig${i}`,
        null,
        'dig',
        x - Math.sin(a) * 0.05,
        y,
        z - Math.cos(a) * 0.05,
        a,
        V(x + Math.sin(a) * 0.04, y, z + Math.cos(a) * 0.04),
        { value: () => 0.4, on: 'cage' },
      );
  });
  const wire: [number, number, number, number, number][] = [
    [C.x1, C.z - 0.31, 1, 0, 1],
    [C.x1, C.z + 0.31, 1, 0, 1],
    [C.x, C.z0, 0, -1, 1],
    [C.x, C.z1, 0, 1, 1],
    [C.x0, C.z, -1, 0, 1],
  ];
  wire.forEach(([x, z, nx, nz], i) => {
    const at = h.cage === 'tall' ? C.y + 0.3 : C.y + 0.22;
    add(`cage:climb${i}`, null, 'climb', x, at, z, Math.atan2(nx, nz), V(x, top, z), { climb: true, snap: 0.15 });
  });
  if (h.cage === 'tall')
    add('cage:deck', null, 'perch', C.x, C.y + C.storey + DECK.thick, (DECK.z0 + DECK.z1) / 2, 0, V(C.x, C.y + C.storey + 0.05, C.z + 0.55), {
      cap: 4,
    });
}
