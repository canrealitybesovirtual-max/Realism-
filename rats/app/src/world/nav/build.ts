import { Vector3 } from 'three';
import type { Housing, SurfaceKind, Where } from '../../core/types';
import type { Bedding } from '../bedding';
import type { Ground } from '../ground';
import { CAGE, CLIMB_DEPTH, D, DECK, DIVIDER_Z, HEADROOM, MAZE, MAZE_X0, MAZE_Z0, cageFloor, cageTop, deckTop } from '../kinds';
import { cageParts, perches, type Placed } from '../layout';
import { distXZ, lx, lz, nearer, type Box } from '../shapes';
import { hammockSag } from '../surfaces';
import { Graph, type Via } from './graph';
import { Patch } from './patch';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const X = V(1, 0, 0),
  Y = V(0, 1, 0),
  Z = V(0, 0, 1);
/** Tunnel variants: cardboard tube, fleece tunnel, drain pipe. */
const TUBE: SurfaceKind[] = ['card', 'fabric', 'plastic'];
const RAISED_EDGE = 0.014; // a body may overhang an open edge by this much more than a wall allows

/** Does this box stand in the way of a rat walking at height y? */
const inWay = (b: Box, y: number): boolean => b.y - b.hy < y + HEADROOM && b.y + b.hy > y + 0.006;
/** Those of the boxes that do, but for the thing it walks on. Sorted out once, not for every cell of a level place. */
const standing = (boxes: readonly Box[], y: number, skip = ''): Box[] => boxes.filter(b => (skip === '' || b.id !== skip) && inWay(b, y));
/** Free half-width among upright boxes. */
const around = (boxes: readonly Box[], x: number, z: number, start: number): number => {
  let d = start;
  for (const b of boxes) {
    const c = distXZ(b, x, z);
    if (c < d) d = c;
  }
  return d;
};

/** A level rectangle on top of something, turned about Y. */
function level(
  name: string,
  o: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    hx: number;
    hz: number;
    cell: number;
    surface: SurfaceKind;
    item?: string;
    cover?: number;
    rim?: number;
    gait?: 'walk' | 'squeeze';
    stand?: boolean;
    thin?: boolean;
    height?: (u: number, v: number) => number;
    clear: (x: number, z: number, u: number, v: number) => number;
  },
): Patch {
  const c = Math.cos(o.yaw),
    s = Math.sin(o.yaw),
    u = V(c, 0, -s),
    v = V(s, 0, c),
    origin = V(o.x, o.y, o.z).addScaledVector(u, -o.hx).addScaledVector(v, -o.hz);
  return new Patch({
    name,
    origin,
    u,
    v,
    lenU: o.hx * 2,
    lenV: o.hz * 2,
    cell: o.cell,
    surface: o.surface,
    gait: o.gait ?? 'walk',
    stand: o.stand ?? true,
    ...(o.item !== undefined && { item: o.item }),
    ...(o.cover !== undefined && { cover: o.cover }),
    ...(o.rim !== undefined && { rim: o.rim }),
    ...(o.thin && { thin: true }),
    ...(o.height && { height: o.height }),
    clear: (a, b) => o.clear(origin.x + u.x * a + v.x * b, origin.z + u.z * a + v.z * b, a, b),
  });
}

interface Build {
  g: Graph;
  floor: Patch | null;
  tops: Patch[];
  boxes: Box[];
  walls: Patch[];
  ceiling: Patch | null;
  later: (() => void)[];
}

export function buildZone(zone: Where, placed: readonly Placed[], h: Housing, ground: Ground | null, bedding: Bedding): Graph {
  const items = placed.filter(p => p.item.zone === zone),
    g = new Graph();
  const b: Build = { g, floor: null, tops: [], boxes: items.flatMap(p => p.boxes), walls: [], ceiling: null, later: [] };
  if (zone === 'cage') cage(b, h, bedding);
  else if (ground) open(b, zone, ground);
  for (const p of items) things(b, p);
  g.seal();
  for (const f of b.later) f();
  hops(b);
  if (b.floor) g.survey(b.floor, 120);
  // (A cell of the maze that is walled off is meant to be.)
  if (zone === 'cage') g.close();
  return g;
}

/** Bed, desk, room floor and maze board: one ground patch. */
function open(b: Build, zone: Where, ground: Ground): void {
  const cx = (ground.x0 + ground.x1) / 2,
    cz = (ground.z0 + ground.z1) / 2,
    base = ground.height(cx, cz),
    y = Number.isNaN(base) ? 0 : base,
    flat = zone === 'maze' || zone === 'floor';
  const y0 = zone === 'floor' ? ground.height(-1.6, 0.6) : zone === 'maze' ? MAZE.y : y,
    solid = standing(b.boxes, y0);
  b.floor = b.g.add(
    level(zone, {
      x: cx,
      y: y0,
      z: cz,
      yaw: 0,
      hx: (ground.x1 - ground.x0) / 2,
      hz: (ground.z1 - ground.z0) / 2,
      cell: zone === 'maze' ? 0.02 : 0.04,
      surface: zone === 'bed' ? 'fabric' : zone === 'floor' ? 'floor' : 'wood',
      ...(!flat && {
        height: (u: number, v: number) => {
          const q = ground.height(ground.x0 + u, ground.z0 + v);
          return Number.isNaN(q) ? 0 : q - y0;
        },
      }),
      clear: (x, z) => {
        const q = ground.height(x, z);
        return Number.isNaN(q) ? -1 : around(flat ? solid : standing(b.boxes, q), x, z, ground.clear(x, z));
      },
    }),
  );
}

function cage(b: Build, h: Housing, bedding: Bedding): void {
  const { g } = b,
    C = CAGE,
    top = cageTop(h),
    y0 = cageFloor(h),
    tall = h.cage === 'tall',
    mx = (C.x0 + C.x1) / 2,
    mz = (C.z0 + C.z1) / 2,
    hx = (C.x1 - C.x0) / 2,
    hz = (C.z1 - C.z0) / 2;
  b.boxes.push(...cageParts(h));
  const split = (z: number): number => (h.divider ? Math.abs(z - DIVIDER_Z) - 0.003 : 9),
    low = standing(b.boxes, y0);
  b.floor = g.add(
    level('cage', {
      x: mx,
      y: C.y,
      z: mz,
      yaw: 0,
      hx,
      hz,
      cell: 0.015,
      surface: h.bedding === 'none' ? 'plastic' : 'bedding',
      height: (u, v) => bedding.height(C.x0 + u, C.z0 + v),
      clear: (x, z) => around(low, x, z, Math.min(hx - Math.abs(x - mx), hz - Math.abs(z - mz), split(z))),
    }),
  );
  if (tall) {
    const d = DECK,
      onIt = standing(b.boxes, deckTop, 'deck'),
      deck = g.add(
        level('deck', {
          x: mx,
          y: deckTop,
          z: (d.z0 + d.z1) / 2,
          yaw: 0,
          hx,
          hz: (d.z1 - d.z0) / 2,
          cell: 0.015,
          surface: 'wood',
          item: 'deck',
          clear: (x, z) => around(onIt, x, z, Math.min(hx - Math.abs(x - mx), z - d.z0, d.z1 - z + RAISED_EDGE, split(z))),
        }),
      );
    b.tops.push(deck);
    const rise = deckTop - y0,
      run = d.ramp.z1 - d.ramp.z0,
      L = Math.hypot(rise, run),
      v = V(0, rise / L, -run / L),
      ramp = g.add(
        new Patch({
          name: 'deck ramp',
          origin: V(C.x0 + d.ramp.w / 2 - 0.01, y0, d.ramp.z1),
          u: X.clone(),
          v,
          lenU: 0.02,
          lenV: L,
          cell: 0.02,
          surface: 'wood',
          gait: 'walk',
          stand: false,
          thin: true,
          clear: () => 1,
        }),
      );
    flip(ramp);
    b.later.push(() => {
      g.link(b.floor!, d.ramp.w / 2, d.ramp.z1 + 0.05 - C.z0, ramp, 0.01, 0.02, 'walk', { slack: 0.05 });
      g.link(deck, d.ramp.w / 2, d.z1 - 0.03 - d.z0, ramp, 0.01, L - 0.01, 'walk', { slack: 0.04 });
    });
  }
  // Wire walls and ceiling. v runs up a wall; u is chosen so that the normal points into the cage.
  const yb = y0 + 0.07,
    wall = (name: string, o: Vector3, u: Vector3, len: number, door: boolean): Patch => {
      const n = new Vector3().crossVectors(Y, u).normalize(),
        dr = CAGE.door,
        near = covers(b.boxes, o, n);
      return g.add(
        new Patch({
          name,
          origin: o,
          u,
          v: Y.clone(),
          lenU: len,
          lenV: top - 0.02 - yb,
          cell: 0.02,
          surface: 'wire',
          gait: 'climb',
          stand: false,
          clear: (a, v) => {
            const x = o.x + u.x * a,
              y = o.y + v,
              z = o.z + u.z * a,
              at = u.x === 0 ? z : x;
            let d = Math.min(a, len - a, v, top - 0.02 - yb - v) + 0.024;
            if (h.divider && name !== 'left' && name !== 'right') d = Math.min(d, split(z));
            for (const q of near) {
              const da = Math.abs(at - q.at) - q.half,
                dy = Math.abs(y - q.y) - q.hy;
              if (da < d && dy < d) d = Math.min(d, da <= 0 && dy <= 0 ? Math.max(da, dy) : Math.hypot(Math.max(da, 0), Math.max(dy, 0)));
            }
            if (door && h.doorOpen)
              d = Math.min(
                d,
                Math.max(Math.abs(z - (dr.z0 + dr.z1) / 2) - (dr.z1 - dr.z0) / 2, Math.abs(y - (dr.y0 + dr.y1) / 2) - (dr.y1 - dr.y0) / 2),
              );
            return d;
          },
        }),
      );
    };
  const front = wall('front', V(C.x1, yb, C.z1), V(0, 0, -1), hz * 2, true),
    back = wall('back', V(C.x0, yb, C.z0), Z.clone(), hz * 2, false);
  const left = wall('left', V(C.x1, yb, C.z0), V(-1, 0, 0), hx * 2, false),
    right = wall('right', V(C.x0, yb, C.z1), X.clone(), hx * 2, false);
  b.walls.push(front, back, left, right);
  const high = b.boxes.filter(q => q.y + q.hy > top - CLIMB_DEPTH);
  const ceil = (b.ceiling = g.add(
    new Patch({
      name: 'ceiling',
      origin: V(C.x0, top - 0.003, C.z1),
      u: X.clone(),
      v: V(0, 0, -1),
      lenU: hx * 2,
      lenV: hz * 2,
      cell: 0.02,
      surface: 'wire',
      gait: 'climb',
      stand: false,
      clear: (u, v) => {
        const x = C.x0 + u,
          z = C.z1 - v;
        return around(high, x, z, Math.min(u, hx * 2 - u, v, hz * 2 - v, split(z)));
      },
    }),
  ));
  b.later.push(() => {
    const at = (p: Patch, x: number, y: number, z: number): { u: number; v: number } => {
      const o = { u: 0, v: 0 };
      p.locate(V(x, y, z), o);
      return o;
    };
    for (const w of b.walls)
      for (let a = 0.05; a < w.lenU - 0.03; a += 0.045) {
        const p = w.world(a, 0, V(0, 0, 0)),
          n = w.n,
          grounds = [b.floor!, ...b.tops.filter(t => t.name === 'deck')];
        for (const f of grounds) {
          const y = f === b.floor ? y0 : f.o.y,
            q = at(f, p.x + n.x * 0.07, y, p.z + n.z * 0.07);
          if (Math.abs(f.o.x + q.u - p.x - n.x * 0.07) + Math.abs(f.o.z + q.v - p.z - n.z * 0.07) > 0.001) continue;
          g.link(f, q.u, q.v, w, a, y + 0.1 - yb, 'climb', { climb: true });
        }
        const c = at(ceil, p.x + n.x * 0.06, top, p.z + n.z * 0.06);
        g.link(w, a, top - 0.07 - yb, ceil, c.u, c.v, 'climb', { climb: true });
      }
    const corner = (p: Patch, pu: number, q: Patch, qu: number): void => {
      for (let v = 0.03; v < p.lenV - 0.02; v += 0.05) g.link(p, pu, v, q, qu, v, 'climb', { climb: true, room: 0.02 });
    };
    const e = 0.045,
      U = hz * 2 - e,
      W = hx * 2 - e;
    corner(front, U, left, e);
    corner(left, W, back, e);
    corner(back, U, right, e);
    corner(right, W, front, e);
  });
  perches(h).forEach((p, i) => {
    const id = `perch${i + 2}`,
      a = V(...p.a),
      d = V(...p.b).sub(a),
      len = d.length(),
      v = d.normalize(),
      u = V(v.z, 0, -v.x);
    b.tops.push(
      g.add(
        new Patch({
          name: 'perch',
          item: id,
          origin: a
            .clone()
            .addScaledVector(u, -0.01)
            .setY(a.y + 0.0052),
          u,
          v,
          lenU: 0.02,
          lenV: len,
          cell: 0.02,
          surface: 'wood',
          gait: 'walk',
          thin: true,
          stand: true,
          clear: (_u, w) => {
            const x = a.x + v.x * w,
              z = a.z + v.z * w;
            let c = Math.min(w, len - w);
            for (const q of b.boxes)
              if (q.y > a.y + 0.012 && q.y - q.hy < a.y + 0.075) c = Math.min(c, distXZ(q, x, z));
              else if (q.id !== id && nearer(q, x, a.y, z, 0.004)) c = -1;
            return Math.min(c, split(z));
          },
        }),
      ),
    );
  });
  // Ledge of the table round the cage: a narrow ring, joined to the cage only through the open door.
  const T = CAGE.table,
    xs = [(T.x1 + C.x1) / 2 + 0.002, (T.x0 + C.x0) / 2],
    zs = [(T.z0 + C.z0) / 2, (T.z1 + C.z1) / 2],
    ring: Patch[] = [];
  const ledge = (name: string, o: Vector3, v: Vector3, len: number): void => {
    const u = V(v.z, 0, -v.x);
    ring.push(
      g.add(
        new Patch({
          name,
          origin: o.addScaledVector(u, -0.01),
          u,
          v,
          lenU: 0.02,
          lenV: len,
          cell: 0.02,
          surface: 'wood',
          gait: 'walk',
          thin: true,
          stand: false,
          clear: () => 1,
        }),
      ),
    );
  };
  ledge('ledge front', V(xs[0]!, C.y, zs[0]!), Z.clone(), zs[1]! - zs[0]!);
  ledge('ledge back', V(xs[1]!, C.y, zs[0]!), Z.clone(), zs[1]! - zs[0]!);
  ledge('ledge left', V(xs[1]!, C.y, zs[0]!), X.clone(), xs[0]! - xs[1]!);
  ledge('ledge right', V(xs[1]!, C.y, zs[1]!), X.clone(), xs[0]! - xs[1]!);
  b.later.push(() => {
    const [f, k, l, r] = ring as [Patch, Patch, Patch, Patch],
      m = 0.01;
    g.link(f, m, 0, l, m, l.lenV, 'walk');
    g.link(f, m, f.lenV, r, m, r.lenV, 'walk');
    g.link(k, m, 0, l, m, 0, 'walk');
    g.link(k, m, k.lenV, r, m, 0, 'walk');
    if (!h.doorOpen) return;
    const dr = CAGE.door;
    for (const z of [dr.z0 + 0.05, (dr.z0 + dr.z1) / 2, dr.z1 - 0.05]) {
      const sill: Via = { pos: V(C.x1, dr.y0 + 0.004, z), normal: Y.clone(), surface: 'wire', how: 'jump', back: 'jump' };
      g.link(b.floor!, hx * 2 - 0.1, z - C.z0, f, m, z - zs[0]!, 'drop', { via: [sill], back: 'drop', slack: 0.03 });
    }
  });
}

/** What a box covers of a wall whose climbing depth it takes up: a stretch along it and one up it. */
interface Cover {
  at: number;
  half: number;
  y: number;
  hy: number;
}
/** All that stands against the wall through o with normal n. */
function covers(boxes: readonly Box[], o: Vector3, n: Vector3): Cover[] {
  const side = Math.abs(n.x) > 0.5,
    out: Cover[] = [];
  for (const q of boxes) {
    const ex = Math.abs(q.c) * q.hx + Math.abs(q.s) * q.hz,
      ez = Math.abs(q.s) * q.hx + Math.abs(q.c) * q.hz,
      off = side ? (q.x - o.x) * n.x : (q.z - o.z) * n.z,
      deep = side ? ex : ez;
    if (off - deep <= CLIMB_DEPTH && off + deep >= 0) out.push({ at: side ? q.z : q.x, half: side ? ez : ex, y: q.y, hy: q.hy });
  }
  return out;
}
/** Patches whose axes were given the other way round get their normal turned up. */
const flip = (p: Patch): void => {
  if (p.n.y < 0) p.n.negate();
};

// ───────────────────────────────────────────── things
function things(b: Build, p: Placed): void {
  const { g } = b,
    id = p.item.id,
    main = p.boxes[0];
  const top = (name: string, q: Box, surface: SurfaceKind, inset = 0): Patch => {
    const y = q.y + q.hy,
      round = standing(b.boxes, y, id),
      t = g.add(
        level(name, {
          x: q.x,
          y,
          z: q.z,
          yaw: q.yaw,
          hx: q.hx - inset,
          hz: q.hz - inset,
          cell: 0.015,
          surface,
          item: id,
          clear: (x, z, u, v) => around(round, x, z, Math.min(u, 2 * (q.hx - inset) - u, v, 2 * (q.hz - inset) - v) + RAISED_EDGE),
        }),
      );
    b.tops.push(t);
    return t;
  };
  /** A mouth of something hollow: outside spot, middle of the opening, inside spot. */
  const mouth = (inside: Patch, iu: number, iv: number, u: number, w: number, out: number, y: number): void => {
    const f = b.floor!;
    b.later.push(() => {
      const s = Math.sign(w) || 1,
        ox = lx(p.x, p.yaw, u, w + s * out),
        oz = lz(p.z, p.yaw, u, w + s * out),
        q = { u: 0, v: 0 };
      f.locate(V(ox, p.y, oz), q);
      const via: Via = {
        pos: V(lx(p.x, p.yaw, u, w), y, lz(p.z, p.yaw, u, w)),
        normal: Y.clone(),
        surface: inside.surface,
        how: 'squeeze',
        back: 'squeeze',
      };
      g.link(f, q.u, q.v, inside, iu, iv, 'squeeze', { via: [via], room: 0.024, slack: 0.045 });
    });
  };
  switch (p.kind) {
    case 'nestBox': {
      const n = D.nest,
        ix = n.x / 2 - n.t,
        iz = n.z / 2 - n.t,
        y = p.y + 0.012;
      const room = g.add(
        level('nest', {
          x: p.x,
          y,
          z: p.z,
          yaw: p.yaw,
          hx: ix,
          hz: iz,
          cell: 0.015,
          surface: 'bedding',
          item: id,
          cover: 1,
          clear: (_x, _z, u, v) => Math.min(u, 2 * ix - u, v, 2 * iz - v),
        }),
      );
      mouth(room, ix + n.holeX, 2 * iz - 0.045, n.holeX, n.z / 2, 0.075, y + 0.004);
      top('nest roof', main!, 'wood');
      break;
    }
    case 'tunnel': {
      const t = D.tunnel,
        y = p.y + t.r - t.inner,
        tube = g.add(
          level('tunnel', {
            x: p.x,
            y,
            z: p.z,
            yaw: p.yaw,
            hx: 0.01,
            hz: t.len / 2 - 0.02,
            cell: 0.02,
            surface: TUBE[p.item.variant] ?? 'card',
            item: id,
            cover: 1,
            gait: 'squeeze',
            thin: true,
            clear: () => 1,
          }),
        );
      mouth(tube, 0.01, tube.lenV - 0.03, 0, t.len / 2, 0.075, y);
      mouth(tube, 0.01, 0.03, 0, -t.len / 2, 0.075, y);
      break;
    }
    case 'digBox': {
      const d = D.dig,
        ix = d.x / 2 - d.t,
        iz = d.z / 2 - d.t,
        y = p.y + d.fill,
        round = standing(b.boxes, y, id),
        pit = g.add(
          level('dig box', {
            x: p.x,
            y,
            z: p.z,
            yaw: p.yaw,
            hx: ix,
            hz: iz,
            cell: 0.015,
            surface: 'bedding',
            item: id,
            cover: 0.3,
            rim: p.y + d.h,
            clear: (x, z, u, v) => around(round, x, z, Math.min(u, 2 * ix - u, v, 2 * iz - v)),
          }),
        );
      b.tops.push(pit);
      break;
    }
    case 'shelf':
      top('shelf', main!, 'wood');
      break;
    case 'gap':
      for (const q of p.boxes) top('platform', q, 'wood');
      break;
    case 'hammock': {
      const m = D.hammock,
        y = p.y,
        hx = m.x / 2,
        hz = m.z / 2,
        round = standing(b.boxes, y, id);
      b.tops.push(
        g.add(
          level('hammock', {
            x: p.x,
            y,
            z: p.z,
            yaw: p.yaw,
            hx,
            hz,
            cell: 0.015,
            surface: 'fabric',
            item: id,
            cover: 0.55,
            height: (u, v) => -hammockSag(u / m.x, v / m.z),
            clear: (x, z, u, v) => around(round, x, z, Math.min(u, m.x - u, v, m.z - v) + 0.006),
          }),
        ),
      );
      break;
    }
    case 'ramp': {
      const r = D.ramp,
        L = Math.hypot(r.run, p.rise),
        s = Math.sin(p.yaw),
        c = Math.cos(p.yaw),
        v = V((s * r.run) / L, p.rise / L, (c * r.run) / L),
        u = V(c, 0, -s);
      const slope = g.add(
        new Patch({
          name: 'ramp',
          item: id,
          origin: V(lx(p.x, p.yaw, 0, -r.run / 2), p.y + 0.004, lz(p.z, p.yaw, 0, -r.run / 2)).addScaledVector(u, -0.01),
          u,
          v,
          lenU: 0.02,
          lenV: L,
          cell: 0.02,
          surface: 'wood',
          gait: 'walk',
          stand: false,
          thin: true,
          clear: () => 1,
        }),
      );
      flip(slope);
      b.later.push(() => {
        const q = { u: 0, v: 0 },
          f = b.floor!;
        f.locate(V(lx(p.x, p.yaw, 0, -r.run / 2 - 0.06), p.y, lz(p.z, p.yaw, 0, -r.run / 2 - 0.06)), q);
        g.link(f, q.u, q.v, slope, 0.01, 0.02, 'walk', { slack: 0.05 });
        const e = V(lx(p.x, p.yaw, 0, r.run / 2 + 0.04), p.y + p.rise, lz(p.z, p.yaw, 0, r.run / 2 + 0.04));
        for (const t of b.tops) if (t.item !== id && t.locate(e, q) < 0.035) g.link(slope, 0.01, L - 0.01, t, q.u, q.v, 'walk', { slack: 0.05 });
      });
      break;
    }
    case 'rope': {
      const len = p.top - 0.08 - (p.y + 0.09),
        n = V(Math.sin(p.yaw), 0, Math.cos(p.yaw)),
        u = V(n.z, 0, -n.x),
        o = V(p.x, p.y + 0.09, p.z)
          .addScaledVector(n, D.rope.r)
          .addScaledVector(u, -0.01);
      const strip = g.add(
        new Patch({
          name: 'rope',
          item: id,
          origin: o,
          u,
          v: Y.clone(),
          lenU: 0.02,
          lenV: len,
          cell: 0.02,
          surface: 'fabric',
          gait: 'climb',
          stand: false,
          thin: true,
          clear: () => 1,
        }),
      );
      if (strip.n.dot(n) < 0) strip.n.negate();
      b.later.push(() => {
        const q = { u: 0, v: 0 },
          f = b.floor!;
        // Head first down it a rat gets its hands on the floor well off its foot, and its rump comes after them clear of the rope.
        const down = (yaw: number, far: number): boolean => {
          const x = Math.sin(yaw),
            z = Math.cos(yaw),
            lean: Via = {
              pos: V(p.x + 0.66 * far * x, p.y + 0.07, p.z + 0.66 * far * z),
              normal: V(x, 1, z).normalize(),
              surface: 'fabric',
              how: 'climb',
              back: 'climb',
            };
          f.locate(V(p.x + far * x, p.y, p.z + far * z), q);
          return g.link(f, q.u, q.v, strip, 0.01, 0.02, 'climb', { climb: true, slack: 0.03, via: [lean] });
        };
        [BACK, 0.075].some(far => [0, 1, -1, 2].some(a => down(p.yaw + (a * Math.PI) / 2, far)));
        if (b.ceiling && p.top > b.ceiling.o.y - 0.02) {
          b.ceiling.locate(V(p.x + n.x * 0.05, p.top, p.z + n.z * 0.05), q);
          g.link(strip, 0.01, len - 0.01, b.ceiling, q.u, q.v, 'climb', { climb: true, slack: 0.05 });
        }
      });
      break;
    }
  }
}

// ───────────────────────────────────────────── hops between levels
/** How far off the foot of something high it stands to leap up on it (m): its nose needs the room. */
const BACK = 0.1;
/** How far inside a rim it comes down: its hind feet have to be over it too (m). */
const INSIDE = 0.05;
/** How far its rump trails behind its middle on the way up (m). */
const TRAIL = 0.05;
/** Jumps up, drops down and climbs between raised places, the floor and the wire. */
function hops(b: Build): void {
  const { g, tops, boxes } = b,
    A = V(0, 0, 0),
    B = V(0, 0, 0),
    q = { u: 0, v: 0 };
  /** Nothing solid between two spots for a body going up (or down) at `x, z` and then across to the edge, nor in the way of what trails behind it. */
  const open = (x: number, y0: number, z: number, x1: number, y1: number, z1: number, own: string): boolean => {
    const back = TRAIL / (Math.hypot(x1 - x, z1 - z) || 1);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8,
        y = y0 + 0.03 + (y1 + 0.03 - y0 - 0.03) * Math.min(t * 1.6, 1),
        s = Math.max(0, (t - 0.4) / 0.6);
      for (const k of [0, back]) {
        const px = x + (x1 - x) * (s - k),
          pz = z + (z1 - z) * (s - k);
        for (const o of boxes) if (nearer(o, px, y, pz, own !== '' && o.id === own ? 0.004 : 0.016)) return false;
      }
    }
    return true;
  };
  const lower = [b.floor!, ...tops];
  for (const t of tops) {
    // Spots along the edge, each with the direction out of it.
    const edge: { u: number; v: number; ou: number; ov: number }[] = [],
      n = (len: number): number => Math.max(1, Math.round(len / 0.06)),
      inset = t.rim > 0 ? INSIDE : 0.035,
      inU = Math.min(inset, t.lenU / 2),
      inV = Math.min(inset, t.lenV / 2);
    if (t.thin) for (let i = 1, k = n(t.lenV); i < k; i++) for (const s of [-1, 1]) edge.push({ u: t.lenU / 2, v: (t.lenV * i) / k, ou: s, ov: 0 });
    else {
      for (let i = 0, k = n(t.lenU); i < k; i++) {
        const u = (t.lenU * (i + 0.5)) / k;
        edge.push({ u, v: inV, ou: 0, ov: -1 }, { u, v: t.lenV - inV, ou: 0, ov: 1 });
      }
      for (let i = 0, k = n(t.lenV); i < k; i++) {
        const v = (t.lenV * (i + 0.5)) / k;
        edge.push({ u: inU, v, ou: -1, ov: 0 }, { u: t.lenU - inU, v, ou: 1, ov: 0 });
      }
    }
    for (const e of edge) {
      if (t.clear(e.u, e.v) < t.room(0.026)) continue;
      t.world(e.u, e.v, A);
      const side = t.thin ? 0 : e.ou ? inU : inV,
        dx = t.u.x * e.ou + t.v.x * e.ov,
        dz = t.u.z * e.ou + t.v.z * e.ov;
      // Straight down to the highest thing below the edge.
      let best: Patch | null = null,
        by = -Infinity,
        bu = 0,
        bv = 0,
        bx = 0,
        bz = 0;
      for (const reach of [BACK, 0.06, 0.09]) {
        const x = A.x + dx * (side + reach),
          z = A.z + dz * (side + reach);
        for (const f of lower) {
          if (f === t || (f.item && f.item === t.item && f.name !== 'platform')) continue;
          B.set(x, A.y, z);
          f.locate(B, q);
          f.world(q.u, q.v, B);
          if (
            Math.hypot(B.x - x, B.z - z) > (f.thin ? 0.03 : 0.004) ||
            B.y > A.y - (reach === BACK && !(t.rim > 0) ? 0.07 : 0.015) ||
            B.y <= by ||
            f.clear(q.u, q.v) < f.room(0.028)
          )
            continue;
          if (!open(B.x, B.y, B.z, A.x, A.y, A.z, t.item)) continue;
          best = f;
          by = B.y;
          bu = q.u;
          bv = q.v;
          bx = B.x;
          bz = B.z;
        }
        if (best) break;
      }
      if (best && A.y - by < 0.45) g.link(best, bu, bv, t, e.u, e.v, 'jump', { back: 'drop', slack: 0.012, over: t.rim });
      // Across to a neighbour of about the same height.
      for (const f of tops) {
        if (f === t || (f.item === t.item && f.name !== 'platform' && f.item !== '')) continue;
        f.locate(A, q);
        if (!f.thin) {
          q.u = Math.min(Math.max(q.u, 0.03), f.lenU - 0.03);
          q.v = Math.min(Math.max(q.v, 0.03), f.lenV - 0.03);
        }
        f.world(q.u, q.v, B);
        const gx = B.x - A.x,
          gz = B.z - A.z,
          gap = Math.hypot(gx, gz);
        if (
          gap < 0.02 ||
          gap > 0.42 ||
          Math.abs(B.y - A.y) > 0.2 ||
          f === best ||
          (gx * dx + gz * dz) / gap < 0.8 ||
          f.clear(q.u, q.v) < f.room(0.026)
        )
          continue;
        if (A.y > B.y + 0.001 && Math.hypot(bx - B.x, bz - B.z) < 0.01) continue;
        let clear = true;
        for (let i = 1; i < 10 && clear; i++) {
          const s = i / 10,
            y = A.y + (B.y - A.y) * s + 0.035 + 0.05 * Math.sin(Math.PI * s);
          for (const o of boxes)
            if (nearer(o, A.x + gx * s, y, A.z + gz * s, 0.012)) {
              clear = false;
              break;
            }
        }
        if (clear) g.link(t, e.u, e.v, f, q.u, q.v, 'jump', { slack: 0.012, over: t.rim > 0 ? t.rim : f.rim });
      }
    }
    // Off the wire onto it, and back.
    for (const w of b.walls) {
      const pick = (u: number, v: number, up: number): void => {
        if (t.clear(u, v) < t.need(0.024)) return;
        t.world(u, v, A);
        B.set(A.x, A.y + up, A.z);
        w.locate(B, q);
        w.world(q.u, q.v, B);
        if (Math.hypot(B.x - A.x, B.z - A.z) < 0.115 && Math.abs(B.y - A.y - up) < 0.03)
          g.link(t, u, v, w, q.u, q.v, 'climb', { climb: true, room: 0.022, slack: 0.03 });
      };
      if (t.name === 'deck') continue;
      if (t.thin) {
        pick(t.lenU / 2, 0.05, 0.05);
        pick(t.lenU / 2, t.lenV - 0.05, 0.05);
      } else
        for (let a = 0.04; a < Math.max(t.lenU, t.lenV); a += 0.06)
          for (const k of [0.045, 0.08]) {
            if (a < t.lenU) {
              pick(a, k, 0.09);
              pick(a, t.lenV - k, 0.09);
            }
            if (a < t.lenV) {
              pick(k, a, 0.09);
              pick(t.lenU - k, a, 0.09);
            }
          }
    }
    // A rope beside it.
    for (const r of g.patches)
      if (r.name === 'rope')
        for (const e of edge) {
          t.world(e.u, e.v, A);
          B.copy(A);
          B.y += 0.06;
          if (r.locate(B, q) < 0.13) {
            r.world(q.u, q.v, B);
            if (A.distanceTo(B) < 0.16 && t.clear(e.u, e.v) >= t.room(0.026)) {
              g.link(t, e.u, e.v, r, q.u, q.v, 'jump', { climb: true, slack: 0.012 });
              break;
            }
          }
        }
  }
}

/** Middle of a maze cell. */
export const mazeCell = (i: number, j: number, out: Vector3): Vector3 =>
  out.set(MAZE_X0 + (i + 0.5) * MAZE.cell, MAZE.y, MAZE_Z0 + (j + 0.5) * MAZE.cell);
