import * as THREE from 'three';
import type { GameState, PlacedItem, RatRuntime, Surroundings, Where, World } from '../../core/types';
import { CAGE, cageFloor, cageTop, D, DECK, deckTop, DIVIDER_Z, MAZE } from '../../world/kinds';
import { PERCH_R, perches } from '../../world/layout';
import { backs } from './apart';
import { lerp, ss } from './math';
import { Block, Bowl, Field, H, type Hole, O, P, Panel, type Solid, T, Tube } from './solids';

/** One thing with its place, and how far its parts reach from there. */
interface Thing {
  zone: Where;
  x: number;
  y: number;
  z: number;
  cos: number;
  sin: number;
  reach: number;
  solids: Solid[];
  /** Those of them that can be stood on. */
  floors: Solid[];
  /** The space its walls enclose, when it is nothing but walls: whatever is well inside has nothing to do with it. */
  room?: THREE.Box3;
}
/** A round bar: perch or rope. */
interface Pole {
  zone: Where;
  a: THREE.Vector3;
  dir: THREE.Vector3;
  length: number;
  r: number;
  perch: boolean;
}
type Shape = Pick<Thing, 'reach' | 'solids' | 'room'>;
type Places = Pick<World, 'floorAt' | 'softAt' | 'version'>;

const v = new THREE.Vector3(),
  FOUND = new Float64Array(1);
/** Half the length over which a slope is felt (m). */
const PAW = 0.006;
/** The doorway of a nest box is cut this far above its foot (m). */
const SILL = 0.012;
const mid = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/** Four thin walls from the ground up, by their outer size. */
function walls(hx: number, hz: number, h: number, t: number, hole: Hole | null = null): Solid[] {
  const k = t / 2;
  return [
    new Panel(0, -hx + k, k, [-0.03, -hz], [h, hz]),
    new Panel(0, hx - k, k, [-0.03, -hz], [h, hz]),
    new Panel(2, -hz + k, k, [-hx, -0.03], [hx, h]),
    new Panel(2, hz - k, k, [-hx, -0.03], [hx, h], hole),
  ];
}

function shape(it: PlacedItem, world: Places): Shape | null {
  const soft = (at: Float64Array): number => world.softAt(it.id, at[0]!, at[2]!) - it.y;
  switch (it.kind) {
    case 'nestBox': {
      const n = D.nest,
        hx = n.x / 2,
        hz = n.z / 2,
        door: Hole = { lo: [n.holeX - n.holeW / 2, SILL], hi: [n.holeX + n.holeW / 2, SILL + n.holeH] };
      const solids = walls(hx, hz, n.h, n.t, door);
      if (!it.lid) solids.push(new Panel(1, n.h - n.t / 2, n.t / 2, [-hx, -hz], [hx, hz]));
      solids.push(new Field(() => n.t, hx - n.t, -hz + n.t, hz - n.t, n.t, true));
      solids.push(new Block(n.holeX, SILL / 2, hz - n.t / 2, n.holeW / 2, SILL / 2, n.t / 2));
      return { reach: 0.17, solids };
    }
    case 'digBox': {
      const d = D.dig,
        hx = d.x / 2,
        hz = d.z / 2;
      return { reach: 0.18, solids: [...walls(hx, hz, d.h, d.t), new Field(soft, hx - d.t, -hz + d.t, hz - d.t, d.fill, true)] };
    }
    case 'tunnel': {
      const t = D.tunnel;
      return { reach: 0.19, solids: [new Tube(t.r, t.inner, t.r, -t.len / 2, t.len / 2, true)] };
    }
    case 'wheel': {
      const w = D.wheel,
        z = w.w / 2;
      const back = new Panel(2, -z - 0.003, 0.003, [-w.r, w.hub - w.r], [w.r, w.hub + w.r], null, w.r),
        stand = new Block(0, w.hub / 2, -w.back + 0.008, 0.05, w.hub / 2, 0.006);
      return { reach: 0.2, solids: [new Tube(w.hub, w.r, w.r + 0.0045, -z, z, false), back, stand] };
    }
    case 'chewBlock': {
      const c = D.chew;
      return { reach: 0.06, solids: [new Block(0, c.y / 2, 0, c.x / 2, c.y / 2, c.z / 2)] };
    }
    case 'foodBowl':
      return { reach: 0.06, solids: [new Bowl(D.bowl.r, D.bowl.inner, D.bowl.h)] };
    case 'lever': {
      const l = D.lever;
      return { reach: 0.07, solids: [new Block(0, l.h / 2, 0, l.x / 2, l.h / 2, l.z / 2)] };
    }
    case 'shelf': {
      const s = D.shelf;
      return { reach: 0.225, solids: [new Panel(1, -s.t / 2, s.t / 2, [-s.x / 2, 0], [s.x / 2, s.z])] };
    }
    case 'gap': {
      const g = D.gap,
        d = (g.gaps[it.variant] ?? g.gaps[0]) / 2 + g.z / 2;
      return { reach: 0.295, solids: [-d, d].map(z => new Block(0, g.h / 2, z, g.x / 2, g.h / 2, g.z / 2)) };
    }
    case 'hammock': {
      const h = D.hammock;
      return { reach: 0.17, solids: [new Field(soft, h.x / 2, -h.z / 2, h.z / 2, 0.005)] };
    }
    case 'mazeWall': {
      const hx = MAZE.cell / 2 + MAZE.wallT / 2;
      return { reach: 0.08, solids: [new Panel(2, 0, MAZE.wallT / 2, [-hx, 0], [hx, MAZE.wallH])] };
    }
    default:
      return null;
  }
}
/** A board that climbs by `rise` over `run` along z, from its low end at -run / 2. */
const slope = (half: number, run: number, rise: number, lift: number): Field =>
  new Field(at => lift + rise * (at[2]! / run + 0.5), half, -run / 2, run / 2, D.ramp.t);

/**
 * What a rat's body can feel of the place it is in: the ground under each paw, walls beside it, a perch in its grip.
 * Built from the furniture list and rebuilt when that changes; one is shared by all rats, `enter` points it at the next.
 */
export class Around implements Surroundings {
  private things: Thing[] = [];
  private poles: Pole[] = [];
  private version = -1;
  private readonly near: Thing[] = [];
  private readonly bars: Pole[] = [];
  private zone: Where = 'cage';
  private pole: Pole | null = null;
  private rat: RatRuntime | null = null;
  /** What `height` found last: its thing, or null for the ground of the zone. */
  private on: Thing | null = null;
  constructor(
    private readonly state: GameState,
    private readonly world: Places,
  ) {}

  private build(): void {
    const { items, housing } = this.state;
    this.version = this.world.version;
    this.things = [];
    this.poles = [];
    const add = (zone: Where, x: number, y: number, z: number, yaw: number, s: Shape): void => {
      this.things.push({ zone, x, y, z, cos: Math.cos(yaw), sin: Math.sin(yaw), ...s, floors: s.solids.filter(q => q.floor) });
    };
    const top = cageTop(housing);
    for (const it of items) {
      const s = shape(it, this.world);
      if (s) add(it.zone, it.x, it.y, it.z, it.yaw, s);
      if (it.kind === 'ramp') add(it.zone, it.x, it.y, it.z, it.yaw, { reach: 0.2, solids: [this.ramp(it)] });
      if (it.kind === 'rope') this.bar(it.zone, [it.x, it.y + 0.034, it.z], [it.x, top, it.z], D.rope.r, false);
    }
    const c = CAGE,
      t = 0.002,
      d = c.door,
      z: [number, number] = [c.z0, c.z1],
      x: [number, number] = [c.x0, c.x1];
    const way: Hole | null = housing.doorOpen ? { lo: [d.y0, d.z0], hi: [d.y1, d.z1] } : null;
    const solids: Solid[] = [
      new Panel(0, x[0] - t, t, [c.y - 0.05, z[0]], [top, z[1]]),
      new Panel(0, x[1] + t, t, [c.y - 0.05, z[0]], [top, z[1]], way),
      new Panel(2, z[0] - t, t, [x[0], c.y - 0.05], [x[1], top]),
      new Panel(2, z[1] + t, t, [x[0], c.y - 0.05], [x[1], top]),
      new Panel(1, top + t, t, [x[0], z[0]], [x[1], z[1]]),
    ];
    const inner: Solid[] = [];
    if (housing.divider) inner.push(new Panel(2, DIVIDER_Z, 0.003, [x[0], c.y], [x[1], top]));
    if (housing.cage === 'tall') {
      const r = DECK.ramp,
        foot = cageFloor(housing);
      inner.push(new Panel(1, deckTop - DECK.thick / 2, DECK.thick / 2, [x[0], DECK.z0], [x[1], DECK.z1]));
      add('cage', x[0] + r.w / 2, foot, (r.z0 + r.z1) / 2, Math.PI, { reach: 0.3, solids: [slope(r.w / 2, r.z1 - r.z0, deckTop - foot, 0)] });
    }
    add('cage', 0, 0, 0, 0, {
      reach: Infinity,
      solids,
      room: new THREE.Box3(new THREE.Vector3(x[0], -Infinity, z[0]), new THREE.Vector3(x[1], top, z[1])),
    });
    if (inner.length) add('cage', 0, 0, 0, 0, { reach: Infinity, solids: inner });
    for (const p of perches(housing)) this.bar('cage', p.a, p.b, PERCH_R, true);
  }
  /** A ramp leans on whatever stands at its high end: its rise shows in how high that is. */
  private ramp(it: PlacedItem): Field {
    const r = D.ramp;
    v.set(it.x + (Math.sin(it.yaw) * r.run) / 2, 0, it.z + (Math.cos(it.yaw) * r.run) / 2);
    let rise: number = r.rise,
      best = 0.05;
    for (const o of this.state.items) {
      if (o.zone !== it.zone || (o.kind !== 'shelf' && o.kind !== 'nestBox' && o.kind !== 'gap')) continue;
      const top = o.y - it.y + (o.kind === 'shelf' ? 0 : o.kind === 'gap' ? D.gap.h : D.nest.h),
        dx = v.x - o.x,
        dz = v.z - o.z,
        a = Math.abs(dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw)),
        b = Math.abs(dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw));
      const far = Math.min(Math.abs(b - D.shelf.z), Math.abs(b - D.nest.z / 2), Math.abs(a - D.nest.x / 2), Math.abs(a - D.shelf.x / 2));
      if (top < 0.08 || top > 0.24 || far > best || a > 0.3 || b > 0.3) continue;
      best = far;
      rise = top;
    }
    return slope(r.w / 2, r.run, rise, 0.004);
  }
  private bar(zone: Where, a: readonly [number, number, number], b: readonly [number, number, number], r: number, perch: boolean): void {
    const from = new THREE.Vector3(...a),
      dir = new THREE.Vector3(...b).sub(from),
      length = dir.length();
    this.poles.push({ zone, a: from, dir: dir.normalize(), length, r, perch });
  }

  enter(rt: RatRuntime): void {
    if (this.world.version !== this.version) this.build();
    this.rat = rt;
    const b = rt.body,
      z = (this.zone = rt.rat.where),
      far = 0.3 * rt.morph.scale,
      { near, bars } = this;
    // (Cut to length only at the end: a list that is emptied first grows from nothing again.)
    let things = 0,
      poles = 0;
    this.pole = null;
    for (const s of this.things) {
      const dx = b.pos.x - s.x,
        dz = b.pos.z - s.z,
        r = s.reach + far;
      if (s.zone === z && dx * dx + dz * dz < r * r) near[things++] = s;
    }
    near.length = things;
    // One too big for the tube it stands in is squeezed, not turned inside out.
    for (const s of near) for (const t of s.solids) if (t instanceof Tube) t.within = this.inside(s, t, b.pos);
    for (const p of this.poles) {
      if (p.zone !== z) continue;
      const k = v.subVectors(b.pos, p.a).dot(p.dir),
        d = v.addScaledVector(p.dir, -mid(k, 0, p.length)).length();
      if (d < far) bars[poles++] = p;
      if (p.perch && b.mode === 'ground' && k > -0.02 && k < p.length + 0.02 && d < p.r + 0.012) this.pole = p;
    }
    bars.length = poles;
  }

  private inside(s: Thing, t: Tube, p: THREE.Vector3): boolean {
    const dx = p.x - s.x,
      dz = p.z - s.z,
      w = dx * s.sin + dz * s.cos,
      u = dx * s.cos - dz * s.sin,
      y = p.y + 0.01 - s.y - t.y,
      r = t.outer + 0.004;
    return w > t.z0 - 0.06 && w < t.z1 + 0.06 && u * u + y * y < r * r;
  }

  snug(pos: THREE.Vector3, fwd: THREE.Vector3, was: THREE.Vector3, scale: number): void {
    for (const s of this.near)
      for (const t of s.solids) {
        if (!(t instanceof Tube) || !t.within || !t.narrow) continue;
        const dx = pos.x - s.x,
          dz = pos.z - s.z,
          along = dx * s.sin + dz * s.cos,
          off = dx * s.cos - dz * s.sin;
        const deep = Math.min(along - t.z0, t.z1 - along),
          k = ss(deep, -0.03, 0.03),
          spare = t.inner - 0.028 * scale;
        if (k <= 0) continue;
        const over = (off - mid(off, -0.5 * spare, 0.5 * spare)) * k;
        pos.x -= over * s.cos;
        pos.z += over * s.sin;
        // Half its length has to fit beside the axis; which way round it lies changes only when it means to.
        const most = lerp(Math.PI / 2, Math.asin(Math.min(1, spare / (0.085 * scale))), k);
        const a = fwd.x * s.sin + fwd.z * s.cos,
          b = fwd.x * s.cos - fwd.z * s.sin,
          way = a + 0.35 * Math.sign(was.x * s.sin + was.z * s.cos) < 0 ? -1 : 1;
        const turn = Math.atan2(b, a * way),
          to = mid(turn, -most, most);
        if (to === turn) continue;
        const u = Math.sin(to),
          w = Math.cos(to) * way;
        fwd.x = u * s.cos + w * s.sin;
        fwd.z = w * s.cos - u * s.sin;
      }
  }

  height(p: THREE.Vector3): number {
    this.find(p);
    return FOUND[0]!;
  }
  /** Leaves the height in FOUND. (Asked for hundreds of times a frame: a number that is handed back is garbage a moment later.) */
  private find(p: THREE.Vector3): void {
    const { x, y, z } = p;
    const floor = this.world.floorAt(this.zone, x, z);
    let best = floor === floor ? floor : -Infinity;
    this.on = null;
    for (const s of this.near) {
      const dx = x - s.x,
        dz = z - s.z;
      if (!s.floors.length || dx * dx + dz * dz > s.reach * s.reach) continue;
      T[0] = dx * s.cos - dz * s.sin;
      T[1] = y - s.y;
      T[2] = dx * s.sin + dz * s.cos;
      H[0] = best - s.y;
      let higher = false;
      for (const q of s.floors) if (q.top()) higher = true;
      if (!higher) continue;
      best = H[0]! + s.y;
      this.on = s;
    }
    FOUND[0] = best;
  }
  ground(p: THREE.Vector3, normal: THREE.Vector3): number {
    const y = this.height(p);
    normal.set(0, 1, 0);
    if (y === -Infinity) return this.rat ? backs(this.rat, p, NaN, normal) : y;
    // The slope over a paw's length, on whatever it stands on; at an edge the side that is there speaks for both.
    const on = this.on;
    normal.x = -tilt(this.step(p, -PAW, 0, y, on), this.step(p, PAW, 0, y, on));
    normal.z = -tilt(this.step(p, 0, -PAW, y, on), this.step(p, 0, PAW, y, on));
    normal.normalize();
    return this.rat ? backs(this.rat, p, y, normal) : y;
  }
  /** How much higher the same surface is a little to one side, NaN when it ends before. (The ground of a zone may be as steep as it likes, but a bed has an edge.) */
  private step(p: THREE.Vector3, dx: number, dz: number, y: number, on: Thing | null): number {
    const h = this.height(v.set(p.x + dx, p.y + PAW, p.z + dz));
    return this.on === on && (on ? Math.abs(h - y) < 2 * PAW : h > -Infinity) ? h - y : NaN;
  }

  grip(at: THREE.Vector3, out: number, normal: THREE.Vector3): boolean {
    const p = this.pole;
    if (!p) return false;
    const k = Math.max(0.004, Math.min(p.length - 0.004, v.subVectors(at, p.a).dot(p.dir)));
    // Sideways across the pole, toward the side the paw belongs to.
    v.set(p.dir.z, 0, -p.dir.x).normalize();
    const a = out * (Math.sign(v.dot(normal)) || 1);
    at.copy(p.a).addScaledVector(p.dir, k);
    at.addScaledVector(v, Math.sin(a) * p.r);
    at.y += Math.cos(a) * p.r;
    normal.copy(v).multiplyScalar(Math.sin(a));
    normal.y = Math.cos(a);
    normal.normalize();
    return true;
  }
  get rough(): boolean {
    return this.zone === 'bed';
  }
  get onPole(): boolean {
    return this.pole !== null;
  }

  push(p: THREE.Vector3, from: THREE.Vector3, r: number): boolean {
    let moved = false;
    for (const s of this.near) {
      if (s.room && within(s.room, p, r) && within(s.room, from, r)) continue;
      const dx = p.x - s.x,
        dz = p.z - s.z,
        ex = from.x - s.x,
        ez = from.z - s.z,
        far = Math.sqrt(dx * dx + dz * dz) - s.reach - r;
      // Out of reach, and so is the whole way from there.
      if (far > 0 && far * far > (dx - ex) * (dx - ex) + (dz - ez) * (dz - ez)) continue;
      P[0] = dx * s.cos - dz * s.sin;
      P[1] = p.y - s.y;
      P[2] = dx * s.sin + dz * s.cos;
      O[0] = ex * s.cos - ez * s.sin;
      O[1] = from.y - s.y;
      O[2] = ex * s.sin + ez * s.cos;
      let hit = false;
      for (const q of s.solids) if (q.push(r)) hit = true;
      if (!hit) continue;
      moved = true;
      p.x = s.x + P[0] * s.cos + P[2] * s.sin;
      p.y = s.y + P[1];
      p.z = s.z - P[0] * s.sin + P[2] * s.cos;
    }
    for (const { a, dir, length, r: thick } of this.bars) {
      let x = p.x - a.x,
        y = p.y - a.y,
        z = p.z - a.z;
      const k = x * dir.x + y * dir.y + z * dir.z;
      if (k < 0 || k > length) continue;
      x -= dir.x * k;
      y -= dir.y * k;
      z -= dir.z * k;
      const d = Math.sqrt(x * x + y * y + z * z);
      if (d >= thick + r) continue;
      moved = true;
      if (d < 1e-5) p.y += thick + r;
      else {
        const g = (thick + r) / d - 1;
        p.x += x * g;
        p.y += y * g;
        p.z += z * g;
      }
    }
    return moved;
  }
}
/** Is a ball of radius r inside, and touching no side? (With a hair to spare, for one that has just been put against a wall.) */
const within = (b: THREE.Box3, p: THREE.Vector3, r: number): boolean => {
  const { min, max } = b,
    d = r + 1e-6;
  return p.x - min.x > d && max.x - p.x > d && p.z - min.z > d && max.z - p.z > d && max.y - p.y > d;
};
/** Slope from the heights a step before and after (NaN: nothing there). */
const tilt = (a: number, b: number): number => (a !== a ? (b !== b ? 0 : b / PAW) : b !== b ? -a / PAW : (b - a) / (2 * PAW));
