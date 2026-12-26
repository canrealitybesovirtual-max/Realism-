import { Group, Raycaster, Vector3, type Object3D, type Quaternion } from 'three';
import type {
  Affordance,
  Bus,
  GameState,
  Housing,
  ItemKind,
  MazeRun,
  NavHit,
  NavOptions,
  PathStep,
  PlacedItem,
  QualityLevel,
  RatId,
  Rng,
  RoomMap,
  Where,
  World,
} from '../core/types';
import { CAGE, cageTop } from './kinds';
import type { Placed } from './layout';
import { WorldModel } from './model';
import { box, type Box } from './shapes';
import type { Materials } from './look/materials';
import type { Litter } from './look/textures';
import { View, viewFiles } from './look/view';

export interface WorldOptions {
  map: RoomMap;
  bus: Bus;
  rng: Rng;
  loadModel(url: string): Promise<Object3D>;
  /** Bedding in the save, so that its textures are there from the first frame. */ bedding?: Housing['bedding'];
}
/** What the maze mode, the quality setting and the placing preview need beyond the shared contract. */
export interface WorldExtras {
  /** Lay out the maze board even while no piece stands on it. */
  showMaze(on: boolean): void;
  /** Draw the paths of past runs on the board, oldest faintest; null clears them. */
  showRuns(runs: readonly MazeRun[] | null): void;
  /** Where an item would come to rest if put down here, or null when it does not fit. `moving` leaves that item out of the check. */
  preview(kind: ItemKind, zone: Where, p: Vector3, yaw: number, state: GameState, variant?: number, moving?: string | null): Placed | null;
  /** Where a thing stands now, to the millimetre. */
  standing(itemId: string): Placed | null;
  /**
   * Takes a thing of the cage in the hand: where it stood counts as free from then on. What comes back is drawn where its pose says, and that
   * is the caller's to change until `letGo`; then it stands where the state has it, which until it is moved there is its old place.
   */
  take(itemId: string, state: GameState): Placed | null;
  letGo(state: GameState): void;
  /**
   * Asks whoever is on a thing or in it to get off, by a tap on the wood, or `who` to make room where it is to stand. They are sent clear of where
   * it `goes`, too. Ask again after a while; until `letGo` nobody new settles on it.
   */
  ask(p: Placed, state: GameState, o?: { goes?: Placed; who?: RatId }): void;
  setQuality(q: QualityLevel): void;
  /** Work for a level to come, to be done a little at a time before `setQuality`. */
  prepare(q: QualityLevel): Iterator<void>;
  /** The brush of whoever cleans the cage is on the bedding there, and so much of the work is done, 0..1; null: it is put away. */
  brush(at: Vector3 | null, share?: number): void;
  /** How far the leaf of the cage door stands open just now, radians. */
  readonly doorAt: number;
  /** A hand moves the leaf to an angle within `dt` seconds; null: it lets go, and the leaf swings on to where `setDoor` wants it. */
  leadDoor(angle: number | null, dt?: number): void;
  /** The same for the roof of a nest box: 0 shut .. 1 open. */
  leadLid(id: string, share: number | null): void;
  /** So much (g) of what a food bowl holds by the rules is still in the hand over it, and not seen in the bowl until it has fallen there: `spill` lets some of it go. null: the hand is empty. */
  pour(id: string, grams: number | null): void;
  spill(id: string, from: Vector3, grams: number): void;
  readonly materials: Materials;
  /** One small thing of each make that no item in the cage has yet: drawn once behind the loading screen, its shader is ready when one is bought. */
  samples(): Object3D;
  dispose(): void;
}

const litter = (bedding?: Housing['bedding']): Litter => (bedding && bedding !== 'none' ? bedding : 'paper');
/** The files `createWorld` will ask for. */
export const worldFiles = (bedding: Housing['bedding']): string[] => viewFiles(litter(bedding));

export async function createWorld(o: WorldOptions): Promise<World & WorldExtras> {
  const model = new WorldModel(o.map, o.bus, o.rng),
    view = await View.load(model, o.loadModel, litter(o.bedding));
  return new LiveWorld(model, view);
}

/** Joins the rules of the world (`WorldModel`) to its picture (`View`). */
class LiveWorld implements World, WorldExtras {
  readonly root: Group;
  private clean = 1;
  private readonly spare = box(0, 0, 0, 0, 0, 0);
  constructor(
    private readonly m: WorldModel,
    private readonly view: View,
  ) {
    this.root = view.root;
  }
  get version(): number {
    return this.m.version;
  }
  get materials(): Materials {
    return this.view.materials;
  }
  samples(): Object3D {
    return this.view.samples();
  }

  sync(state: GameState): void {
    this.m.sync(state);
    this.view.sync();
  }
  get prize(): boolean {
    return this.m.prize;
  }
  set prize(on: boolean) {
    this.m.prize = on;
    this.view.scatter();
  }
  turnOf(id: string): Quaternion | null {
    return this.m.turnOf(id);
  }
  update(dt: number, state: GameState): void {
    const c = state.housing.beddingClean;
    if (c > this.clean + 0.3) this.m.bedding.smooth();
    this.clean = c;
    this.m.update(dt, state);
    this.view.update(dt, state);
    if (this.view.swingDoor(dt, state.housing.doorOpen)) this.m.doorFell();
  }
  affordances(zone: Where): readonly Affordance[] {
    return this.m.affordances(zone);
  }
  project(p: Vector3, zone: Where, out: NavHit, maxDist?: number): boolean {
    return this.m.project(p, zone, out, maxDist);
  }
  path(from: Vector3, to: Vector3, zone: Where, opt: NavOptions): PathStep[] | null {
    return this.m.path(from, to, zone, opt);
  }
  randomPoint(zone: Where, rng: Rng, out: NavHit): boolean {
    return this.m.randomPoint(zone, rng, out);
  }
  cover(p: Vector3, zone: Where): number {
    return this.m.cover(p, zone);
  }
  floorAt(zone: Where, x: number, z: number): number {
    return this.m.floorAt(zone, x, z);
  }
  softAt(itemId: string, x: number, z: number): number {
    return this.m.softAt(itemId, x, z);
  }
  use(a: Affordance, by: RatId, dt: number, state: GameState): number {
    const n = this.m.use(a, by, dt, state);
    this.view.sync();
    return n;
  }
  setDoor(open: boolean, state: GameState): void {
    this.m.setDoor(open, state);
    this.view.sync();
  }
  setLid(id: string, open: boolean, state: GameState): string | null {
    const why = this.m.setLid(id, open, state);
    this.view.sync();
    return why;
  }
  get doorAt(): number {
    return this.view.doorAngle;
  }
  leadDoor(angle: number | null, dt = 0): void {
    this.view.leadDoor(angle, dt);
  }
  lidOf(id: string): number {
    return this.m.lidOf(id);
  }
  leadLid(id: string, share: number | null): void {
    this.m.leadLid(id, share);
  }
  pour(id: string, grams: number | null): void {
    this.m.pour(id, grams);
  }
  spill(id: string, from: Vector3, grams: number): void {
    this.m.spill(id, from, grams);
  }
  nestView(id: string, at: Vector3, from: Vector3): boolean {
    return this.m.nestView(id, at, from);
  }
  standing(id: string): Placed | null {
    return this.m.get(id) ?? null;
  }
  take(id: string, state: GameState): Placed | null {
    const p = this.m.take(id, state);
    this.view.sync();
    return p;
  }
  letGo(state: GameState): void {
    this.m.letGo(state);
    this.view.sync();
  }
  ask(p: Placed, state: GameState, o: { goes?: Placed; who?: RatId } = {}): void {
    this.m.ask(p, state, o);
  }
  spawn(kind: ItemKind, zone: Where, p: Vector3, state: GameState, variant?: number, share?: number, from?: Vector3): PlacedItem {
    const it = this.m.spawn(kind, zone, p, state, variant, share, from);
    this.view.sync();
    return it;
  }
  remove(id: string, state: GameState): void {
    this.m.remove(id, state);
    this.view.sync();
  }
  wheelPose(id: string, p: Vector3, f: Vector3, u: Vector3): void {
    this.m.wheelPose(id, p, f, u);
  }
  setWheelSpeed(id: string, v: number): void {
    this.m.setWheelSpeed(id, v);
  }

  showMaze(on: boolean): void {
    this.m.showBoard(on);
  }
  showRuns(runs: readonly MazeRun[] | null): void {
    this.view.showRuns(runs);
  }
  preview(kind: ItemKind, zone: Where, p: Vector3, yaw: number, state: GameState, variant = 0, moving: string | null = null): Placed | null {
    return this.m.preview(kind, zone, p.x, p.y, p.z, yaw, variant, state, moving);
  }
  prepare(q: QualityLevel): Iterator<void> {
    return this.view.prepare(q);
  }
  setQuality(q: QualityLevel): void {
    this.view.setQuality(q);
  }
  brush(at: Vector3 | null, share = 0): void {
    if (at) this.m.bedding.even(at.x, at.z);
    this.view.swept = at ? share : 0;
  }
  dispose(): void {
    this.view.dispose();
  }

  /** Nearest thing under the pointer. Items are tested by their solid parts, a little larger so small ones are easy to hit. */
  pick(ray: Raycaster): { kind: 'door' | 'item' | 'cage'; item: PlacedItem | null; point: Vector3; distance: number } | null {
    let best = ray.far,
      item: PlacedItem | null = null,
      kind: 'door' | 'item' | 'cage' | null = null;
    const R = ray.ray;
    for (const p of this.m.placed) {
      for (const b of p.boxes) {
        const d = hitBox(R.origin, R.direction, b, 0.008);
        if (d >= ray.near && d < best) {
          best = d;
          item = p.item;
          kind = 'item';
        }
      }
      if (!p.boxes.length || p.kind === 'waterBottle' || p.kind === 'hammock') {
        // Small loose things and what hangs outside the bars get a box of their own.
        const [y, r, h, out] =
          p.kind === 'waterBottle' ? GRIP.waterBottle : p.kind === 'hammock' ? GRIP.hammock : p.kind === 'nesting' ? GRIP.nesting : GRIP.small;
        const d = hitBox(
          R.origin,
          R.direction,
          put(this.spare, p.x + Math.sin(p.yaw) * out, p.y + y, p.z + Math.cos(p.yaw) * out, r, h, r, p.yaw),
          0,
        );
        if (d >= ray.near && d < best) {
          best = d;
          item = p.item;
          kind = 'item';
        }
      }
    }
    const D = CAGE.door,
      h = this.m.housing,
      dir = this.view.doorAngle,
      len = D.z1 - D.z0 + 0.01;
    // The leaf runs from its hinge toward -Z when shut and swings out toward +X.
    const leaf = put(
      this.spare,
      D.hingeX + (Math.sin(dir) * len) / 2,
      (D.y0 + D.y1) / 2,
      D.hingeZ - (Math.cos(dir) * len) / 2,
      0.006,
      (D.y1 - D.y0) / 2,
      len / 2,
      -dir,
    );
    const d = hitBox(R.origin, R.direction, leaf, 0.006);
    if (d >= ray.near && d < best) {
      best = d;
      item = null;
      kind = 'door';
    }
    if (!kind) {
      const c = hitBox(
        R.origin,
        R.direction,
        put(
          this.spare,
          (CAGE.x0 + CAGE.x1) / 2,
          (CAGE.y + cageTop(h)) / 2,
          (CAGE.z0 + CAGE.z1) / 2,
          (CAGE.x1 - CAGE.x0) / 2,
          (cageTop(h) - CAGE.y) / 2,
          (CAGE.z1 - CAGE.z0) / 2,
          0,
        ),
        0,
      );
      if (c >= ray.near && c < best) {
        best = c;
        kind = 'cage';
      }
    }
    return kind ? { kind, item, point: new Vector3().copy(R.direction).multiplyScalar(best).add(R.origin), distance: best } : null;
  }
}

/** Boxes to grab things by that have no solid part there: height, half width, half height, distance in front of the origin. */
const GRIP = {
  waterBottle: [0.18, 0.034, 0.1, -0.04],
  hammock: [-0.03, 0.11, 0.05, 0],
  nesting: [0.012, 0.05, 0.02, 0],
  small: [0.012, 0.022, 0.018, 0],
} as const;
function put(b: Box, x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw: number): Box {
  b.x = x;
  b.y = y;
  b.z = z;
  b.hx = hx;
  b.hy = hy;
  b.hz = hz;
  b.yaw = yaw;
  b.c = Math.cos(yaw);
  b.s = Math.sin(yaw);
  return b;
}

let near = 0,
  far = 0;
/** Narrows near..far to where a ray is between two planes h either side of the origin; false when it never is. */
function slab(o: number, v: number, h: number): boolean {
  if (Math.abs(v) < 1e-9) return Math.abs(o) <= h;
  const a = (-h - o) / v,
    c = (h - o) / v;
  near = Math.max(near, Math.min(a, c));
  far = Math.min(far, Math.max(a, c));
  return near <= far;
}
/** Distance along a unit ray to a turned box grown by `pad`, or -1. */
function hitBox(o: Vector3, d: Vector3, b: Box, pad: number): number {
  const x = o.x - b.x,
    z = o.z - b.z;
  near = 0;
  far = Infinity;
  return slab(x * b.c - z * b.s, d.x * b.c - d.z * b.s, b.hx + pad) &&
    slab(o.y - b.y, d.y, b.hy + pad) &&
    slab(x * b.s + z * b.c, d.x * b.s + d.z * b.c, b.hz + pad)
    ? near
    : -1;
}
