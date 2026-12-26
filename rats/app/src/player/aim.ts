/** What the pointer, the finger or the middle of the view rests on. Generous: rats and small things may be missed by a little. */
import { Mesh, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import type { GameState, HeightGrid, LampId, Minds, PlacedItem, RatId, RatView, Stage, Where, World } from '../core/types';
import { CAGE, MAZE, MAZE_X0, MAZE_Z0, cageFloor, cageTop, ownsMaze } from '../world/kinds';
import { insideOutline, type Plan } from './collide';

export type AimKind = 'rat' | 'door' | 'item' | 'cage' | 'laptop' | 'bed' | 'stool' | 'lamp' | 'tv' | 'curtains' | 'maze' | 'ground' | null;
/** One is walked there and seated, so the two places the game is played from can be chosen from anywhere in the room. */
const ANYWHERE = 6,
  /** What is only touched or picked up has to be within a step or two. */
  NEAR = 2.4;
const OPEN_ZONES = ['floor', 'bed', 'desk'] as const;
/** Through the doorway of the cage, or the wire under its sill. */
const inDoorway = ({ x, y, z }: Vector3): boolean => {
  const { z0, z1, y1 } = CAGE.door;
  return x > CAGE.x1 - 1e-3 && z > z0 && z < z1 && y < y1;
};

export class Aim {
  kind: AimKind = null;
  rat: RatId | null = null;
  item: PlacedItem | null = null;
  lamp: LampId | null = null;
  distance = 0;
  readonly point = new Vector3();
  /** Where something could be put down: a spot on floor, bed or desk, or on the cage floor when leaning in. */
  zone: Where | null = null;
  readonly spot = new Vector3();
  readonly ray = new Raycaster();
  /** Where on the screen it was cast, -1..1. */
  readonly ndc = new Vector2();
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private readonly things: { o: Object3D; kind: AimKind; lamp: LampId | null; far: number }[] = [];
  private readonly walls: { min: Vector3; max: Vector3; soft: boolean }[];
  private readonly hits: { distance: number }[] = [];

  constructor(
    private readonly stage: Stage,
    private readonly world: World,
    private readonly plan: Plan,
  ) {
    const f = stage.fixtures,
      add = (o: Object3D | null, kind: AimKind, far: number, lamp: LampId | null = null): void => {
        if (o) this.things.push({ o, kind, lamp, far });
      };
    add(f.laptop, 'laptop', ANYWHERE);
    add(f.stool, 'stool', 2.2);
    add(f.tv, 'tv', ANYWHERE); // there is a remote
    for (const o of f.bed) add(o, 'bed', 2.2);
    for (const o of f.curtains) add(o, 'curtains', 2.6);
    for (const id of ['pendant', 'ceiling', 'vanity'] as const) for (const o of f.lamps[id]) add(o, 'lamp', id === 'ceiling' ? 2.2 : 2.8, id);
    // Rats behind the bed or under the desk cannot be pointed at through it.
    this.walls = stage.map.boxes
      .filter(b => b.solid && !/cage/i.test(b.name))
      .map(b => ({ min: new Vector3(...b.min).addScalar(0.03), max: new Vector3(...b.max).addScalar(-0.03), soft: b.name === 'bed' }));
  }

  /** Whether no furniture stands between two points. */
  open(from: Vector3, to: Vector3): boolean {
    const d = this.v.subVectors(to, from);
    for (const b of this.walls) if (enter(from, d, b.min, b.max) < 1) return false;
    return true;
  }
  /** `slack` widens the target for rats, radians. */
  cast(
    x: number,
    y: number,
    state: GameState,
    minds: Minds,
    views: ReadonlyMap<RatId, RatView>,
    close: boolean,
    slack: number,
    skip: RatId | null,
    skip2: RatId | null,
    /** Empty hands touch only what they see; a treat or a click is meant for the rat behind the boards. */
    boards = false,
  ): void {
    const { ray } = this,
      cam = this.stage.camera;
    ray.setFromCamera(this.ndc.set(x, y), cam);
    ray.near = 0;
    ray.far = close ? 3 : ANYWHERE;
    this.kind = null;
    this.rat = null;
    this.item = null;
    this.lamp = null;
    this.distance = ray.far;
    this.zone = null;
    const o = ray.ray.origin,
      d = ray.ray.direction;
    let hit = this.world.pick(ray);
    if (hit?.kind === 'door' && state.housing.doorOpen) {
      ray.near = hit.distance + 0.02;
      const behind = this.world.pick(ray);
      // Through the wire of the open leaf one points at what stands behind it, and at the bedding behind the doorway.
      if (behind?.item || (behind?.kind === 'cage' && inDoorway(behind.point))) hit = behind;
      ray.near = 0;
    }
    // (Whoever lies on the bed lies in a hollow of it: the box round the bed does not hide them.)
    let wall = Infinity,
      hard = Infinity;
    if (!close)
      for (const b of this.walls) {
        const to = enter(o, d, b.min, b.max);
        wall = Math.min(wall, to);
        if (!b.soft) hard = Math.min(hard, to);
      }
    if (hit && (close || hit.distance < NEAR || (hit.distance < wall && (hit.kind !== 'item' || hit.item?.zone === 'cage')))) {
      this.kind = hit.kind;
      this.item = hit.item;
      this.distance = hit.distance;
      this.point.copy(hit.point);
      if (!close && hit.item?.zone === 'cage') this.kind = 'cage';
    }
    if (!close)
      for (const t of this.things) {
        const n = this.hits as unknown as { distance: number; point: Vector3 }[];
        n.length = 0;
        (t.o as Mesh).raycast(ray, n as never);
        let best: { distance: number; point: Vector3 } | null = null;
        for (const h of n) if (!best || h.distance < best.distance) best = h;
        if (
          best &&
          best.distance < t.far &&
          (t.far < ANYWHERE || best.distance < wall) &&
          best.distance < this.distance + (t.kind === 'bed' ? 0 : 0.05)
        ) {
          this.kind = t.kind;
          this.lamp = t.lamp;
          this.item = null;
          this.distance = best.distance;
          this.point.copy(best.point);
        }
      }
    // Nobody is seen through the boards of a shut nest box: a press on it means the box, or its lid could not be reached while they are at home.
    if (boards && close && this.item?.kind === 'nestBox' && !this.item.lid) wall = hard = this.distance;
    // Rats last: they win over whatever they sit on, in or in front of.
    let found: RatId | null = null,
      away = ray.far,
      miss = slack;
    for (const [id, view] of views) {
      const rt = minds.runtimes.get(id);
      if (!rt || id === skip || id === skip2 || (close && rt.rat.where !== 'cage')) continue;
      const stop = rt.rat.where === 'bed' ? hard : wall,
        exact = view.raycast(ray);
      if (exact !== null && exact < stop) {
        if (exact < away || miss > 0) {
          found = id;
          away = exact;
          miss = 0;
        }
        continue;
      }
      if (miss <= 0) continue;
      view.backPos(this.v);
      const along = this.w.copy(this.v).sub(o).dot(d);
      if (along < 0.05 || along > ray.far || along > stop) continue;
      const off = Math.sqrt(Math.max(0, this.w.lengthSq() - along * along)) / along;
      if (off < miss) {
        found = id;
        miss = off;
        away = along;
      }
    }
    if (found && (close || away < 2.6)) {
      this.kind = 'rat';
      this.rat = found;
      this.item = null;
      this.distance = away;
      this.point.copy(d).multiplyScalar(away).add(o);
    }
    this.ground(o, d, state, close);
    if (!this.kind && this.zone === 'floor' && this.distance > 3) {
      const p = this.spot;
      if (p.x > MAZE_X0 && p.x < MAZE_X0 + MAZE.size && p.z > MAZE_Z0 && p.z < MAZE_Z0 + MAZE.size && p.distanceTo(o) < 2.6 && ownsMaze(state)) {
        this.kind = 'maze';
        this.point.copy(p);
        this.distance = p.distanceTo(o);
      }
    }
    if (!this.kind && this.zone) {
      this.kind = 'ground';
      this.point.copy(this.spot);
      this.distance = this.spot.distanceTo(o);
    }
  }

  private ground(o: Vector3, d: Vector3, state: GameState, close: boolean): void {
    const p = this.v;
    let best = 4;
    if (close) {
      // Inside the cage: the floor, or the foot of whatever wall the pointer is on.
      const y = cageFloor(state.housing),
        into = enter(o, d, LOW.set(CAGE.x0, CAGE.y, CAGE.z0), HIGH.set(CAGE.x1, cageTop(state.housing), CAGE.z1));
      if (into === Infinity) return;
      let t = d.y < -1e-4 ? (y - o.y) / d.y : Infinity;
      p.copy(d).multiplyScalar(Math.min(t, 9)).add(o);
      if (t === Infinity || p.x < CAGE.x0) {
        t = (CAGE.x0 + 0.05 - o.x) / d.x;
        p.copy(d).multiplyScalar(t).add(o);
      }
      p.set(clamp(p.x, CAGE.x0 + 0.05, CAGE.x1 - 0.05), y, clamp(p.z, CAGE.z0 + 0.05, CAGE.z1 - 0.05));
      this.spot.copy(p);
      this.zone = 'cage';
      return;
    }
    if (d.y > -0.02) return;
    for (const zone of OPEN_ZONES) {
      const map = this.stage.map,
        grid = zone === 'floor' ? null : map[zone];
      let y = zone === 'floor' ? map.floorY : zone === 'bed' ? 0.55 : 0.74,
        ok = true;
      for (let i = 0; i < (grid ? 4 : 1); i++) {
        const t = (y - o.y) / d.y;
        if (t < 0) {
          ok = false;
          break;
        }
        p.copy(d).multiplyScalar(t).add(o);
        if (grid) {
          const h = heightAt(grid, p.x, p.z);
          if (h === null) {
            ok = false;
            break;
          }
          y = h;
        }
      }
      if (!ok || (zone === 'floor' && !insideOutline(this.plan, p.x, p.z))) continue;
      const t = p.distanceTo(o);
      if (t < best) {
        best = t;
        this.spot.copy(p);
        this.spot.y = y;
        this.zone = zone;
      }
    }
    // The floor cannot be reached through the bed.
    if (this.zone === 'floor')
      for (const b of this.walls)
        if (enter(o, d, b.min, b.max) < best - 0.02) {
          this.zone = null;
          break;
        }
  }
}
const LOW = new Vector3(),
  HIGH = new Vector3(),
  clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));

/** Distance along a ray to where it enters a box, 0 from inside, Infinity when it misses. */
export function enter(o: Vector3, d: Vector3, min: Vector3, max: Vector3): number {
  let near = 0,
    far = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] < min[k] || o[k] > max[k]) return Infinity;
      continue;
    }
    let a = (min[k] - o[k]) / d[k],
      b = (max[k] - o[k]) / d[k];
    if (a > b) [a, b] = [b, a];
    near = Math.max(near, a);
    far = Math.min(far, b);
    if (near > far) return Infinity;
  }
  return near;
}
export function heightAt(g: HeightGrid, x: number, z: number): number | null {
  const i = Math.round((x - g.x0) / g.step),
    j = Math.round((z - g.z0) / g.step);
  return i < 0 || j < 0 || i >= g.nx || j >= g.nz ? null : (g.h[j * g.nx + i] ?? null);
}
