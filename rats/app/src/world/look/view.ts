import {
  BufferGeometry,
  DataUtils,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  Quaternion,
  Vector3,
  type InstancedBufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { GameState, Housing, MazeRun, QualityLevel } from '../../core/types';
import { hash32 } from '../../core/rng';
import { CAGE, CAPACITY, D } from '../kinds';
import type { Placed } from '../layout';
import type { WorldModel } from '../model';
import { distXZ } from '../shapes';
import { LID } from '../lid';
import { beddingMesh, contactShade, SHOWS, type Strewn } from './bedding-mesh';
import { cageBars, cageBody, cageDoor, DOOR_SHUT } from './cage';
import { Bucket } from './bucket';
import { Fluff } from './fluff';
import { foodHeap, piecesFor } from './food';
import { setDetail } from './forms';
import { bubbles, WaterColumn } from './water';
import { Webbing } from './webbing';
import { runLines } from './runs';
import { makeMaterials, type Materials } from './materials';
import { blankTextures, loadTextures, textureFiles, type Litter } from './textures';
import { ballForm, bottleGlass, build, Buckets, hammockCloth, mazeFloor, mazeFrame, nestLid, paddle, soil, treatForm, wheelRotor } from './things';

const BASE = `${import.meta.env.BASE_URL}assets/cage/`;
/** The files `View.load` will ask for. */
export const viewFiles = (litter: Litter): string[] => [`${BASE}cage.glb`, ...textureFiles(BASE, litter)];

type Area = 'cage' | 'room' | 'maze';
/** Moving or draining parts of one item. */
interface Live {
  p: Placed;
  parts: Object3D[];
  tick(dt: number, state?: GameState): void;
}
const LOOSE_SHARE: Record<QualityLevel, number> = { low: 0.16, medium: 0.5, high: 1, ultra: 1 };
const WEAR_STEP = 0.05,
  MAX_TREATS = 64,
  /** Milliseconds until a bedding that could not be fetched is asked for once more. */
  AGAIN = 10_000;

/** Moving parts that every item of a kind shares. */
type Form = 'rotor' | 'glass' | 'paddle' | 'lid' | 'ball' | 'food';
/** All that is modelled with curves of one fineness. */
class Models {
  forms: Record<Form, BufferGeometry> | null = null;
  /** Where each piece in a bowl of food ends. */
  ends: number[] = [];
  /** The still parts of each item, ready to be joined. */
  readonly pieces = new Map<string, { look: string; made: Buckets }>();
  readonly live = new Map<string, Live>();
}
/** Weak devices get coarser curves throughout. */
const fineness = (q: QualityLevel): number => (q === 'low' ? 0.5 : 1);
const isStill = (p: Placed): boolean => p.kind !== 'treat' && p.kind !== 'ball';
/** What the shape of the cage's own parts depends on. */
const shell = (h: Housing): string => h.cage + (h.bedding === 'none' ? 'bare' : '');

/** Builds and moves everything the world shows. Still parts are merged per material and place; only what moves is its own mesh. */
export class View {
  readonly root = new Group();
  doorAngle = 0;
  /** The still parts in each place, one mesh per material, and what each was joined from. */
  private readonly still: Record<Area, Map<Material, { from: Bucket[]; mesh: Mesh }>> = { cage: new Map(), room: new Map(), maze: new Map() };
  private readonly keys: Record<Area, string> = { cage: '', room: '', maze: '' };
  private models = new Models();
  /** The same for a level to come, once they are made. */
  private next: Models | null = null;
  private seen = -1;
  private house = '';
  private bars: Group | null = null;
  private readonly door: Group;
  private bed: Mesh | null = null;
  private bedKind: Housing['bedding'] | '' = '';
  /** Counts how often another bedding was wanted. */
  private wanted = 0;
  /** What the bedding was last heaped round. */
  private heaped = '';
  private strewn: Strewn | null = null;
  private bedVersion = 0;
  private readonly fluff: Fluff;
  private readonly treats: InstancedMesh;
  private readonly saggingDepth = new MeshDepthMaterial();
  private runs: Mesh | null = null;
  private quality: QualityLevel = 'high';
  private readonly m4 = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly one = new Vector3(1, 1, 1);

  static async load(model: WorldModel, loadModel: (url: string) => Promise<Object3D>, litter: Litter): Promise<View> {
    const [cage, tex] = await Promise.all([loadModel(`${BASE}cage.glb`), typeof document === 'undefined' ? blankTextures() : loadTextures(BASE)]);
    const m = makeMaterials(tex, model.bedding);
    await m.setBedding(litter);
    return new View(model, cage, m);
  }
  private constructor(
    private readonly model: WorldModel,
    private readonly cage: Object3D,
    readonly materials: Materials,
  ) {
    this.root.name = 'world';
    const m = materials;
    this.door = cageDoor(m);
    this.root.add(this.door);
    this.fluff = new Fluff(m.fluff, m.u, model.bedding);
    this.root.add(this.fluff.root);
    this.treats = new InstancedMesh(treatForm(), m.solid, MAX_TREATS);
    this.treats.count = 0;
    this.treats.castShadow = this.treats.receiveShadow = true;
    this.treats.customDepthMaterial = new MeshDepthMaterial(); // see barDepth in wire.ts
    this.treats.frustumCulled = false;
    this.root.add(this.treats);
  }

  private sampled: Group | null = null;
  samples(): Object3D {
    const m = this.materials,
      { ball, glass } = this.forms();
    return (this.sampled ??= new Group().add(
      this.mesh(soil(0), m.soil),
      this.mesh(glass, m.glass),
      this.mesh(ball, m.fabric),
      this.mesh(ball, m.card),
      runLines([{ path: [0, 0, 0, 0.1] }]),
    ));
  }

  // ─────────────────────────────── following the state
  sync(): void {
    const M = this.model,
      h = M.housing;
    if (this.seen === M.version && !this.worn()) return;
    this.seen = M.version;
    const house = `${h.cage}|${h.divider}`;
    if (house !== this.house) {
      this.house = house;
      if (this.bars) this.drop(this.bars);
      this.bars = cageBars(h, this.materials);
      this.root.add(this.bars);
      this.bars.children[1]!.visible = this.quality !== 'low';
    }
    this.bedding(h);
    for (const area of ['cage', 'room', 'maze'] as const) this.merge(area, h);
    this.moving();
    this.scatter();
    const { pieces } = this.models;
    for (const id of pieces.keys()) if (id !== 'cage' && id !== 'maze' && !this.model.get(id)) pieces.delete(id);
  }
  private area(p: Placed): Area {
    return p.item.zone === 'cage' ? 'cage' : p.item.zone === 'maze' ? 'maze' : 'room';
  }
  /** Something still has been gnawed, carried off or opened far enough to look different. */
  private worn(): boolean {
    for (const p of this.model.placed)
      if (
        (p.kind === 'chewBlock' || p.kind === 'tunnel' || p.kind === 'nesting' || p.kind === 'nestBox') &&
        this.stage(p) !== this.stages.get(p.item.id)
      )
        return true;
    return false;
  }
  private readonly stages = new Map<string, number>();
  private stage(p: Placed): number {
    if (p.kind === 'nesting') return Math.round(p.item.amount) * 2 + (this.lit(p) ? 1 : 0);
    if (p.kind === 'nestBox') return this.lit(p) ? 1 : 0;
    return Math.floor(p.item.wear / WEAR_STEP);
  }
  /** The nest box something lies in. */
  private home(p: Placed): Placed | null {
    for (const o of this.model.placed)
      if (o.kind === 'nestBox' && o !== p && o.item.zone === p.item.zone && distXZ(o.boxes[0]!, p.x, p.z) < 0) return o;
    return null;
  }
  /** Does light fall in from above: no roof over it, or one that is lifted? */
  private lit(p: Placed): boolean {
    const box = p.kind === 'nestBox' ? p : this.home(p);
    return !box || this.model.lidOf(box.item.id) > 0;
  }
  /** What a still item's shape depends on. (A rope is as long as the cage is high.) */
  private look(p: Placed): string {
    const i = p.item;
    const home = i.kind === 'nesting' ? (this.home(p)?.item.id ?? '') : '';
    return `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)},${p.yaw.toFixed(3)},${p.rise.toFixed(3)},${p.kind === 'rope' ? p.top.toFixed(3) : ''},${i.variant},${this.stage(p)}${home}`;
  }

  private merge(area: Area, h: Housing): void {
    const here = this.model.placed.filter(p => this.area(p) === area && isStill(p));
    let key = area === 'cage' ? shell(h) : area === 'maze' ? String(this.model.mazeOut) : '';
    for (const p of here) {
      this.stages.set(p.item.id, this.stage(p));
      key += `;${p.item.id}:${this.look(p)}`;
    }
    if (key === this.keys[area]) return;
    this.keys[area] = key;
    const all: Buckets[] = [],
      still = this.still[area];
    // Only what is new or moved is modelled again; the rest is joined as it was, or stays joined.
    if (area === 'cage') all.push(this.body(h));
    if (area === 'maze' && this.model.mazeOut) {
      const floor = new Buckets();
      mazeFloor(floor, here);
      all.push(floor, this.frame());
    }
    for (const p of here) all.push(this.standing(p));
    for (const mat of ['wood', 'solid', 'fabric', 'card'] as const) {
      const m = this.materials[mat],
        from = all.map(B => B[mat]).filter(b => !b.empty),
        was = still.get(m);
      if (was?.from.length === from.length && from.every((b, i) => b === was.from[i])) continue;
      if (was) this.drop(was.mesh);
      still.delete(m);
      if (!from.length) continue;
      const mesh = this.mesh(Bucket.join(from), m);
      // The tray is part of this and all but its rim lies under the bedding: drawn after that, it costs little (render/order.ts).
      if (area === 'cage' && mat === 'solid' && h.bedding !== 'none') mesh.renderOrder = 1;
      still.set(m, { from, mesh });
      this.root.add(mesh);
    }
  }
  private body(h: Housing): Buckets {
    return this.piece('cage', shell(h), B => cageBody(this.cage, h, B));
  }
  private frame(): Buckets {
    return this.piece('maze', '', mazeFrame);
  }
  private standing(p: Placed): Buckets {
    return this.piece(p.item.id, this.look(p), B => build(p, B, this.lit(p), false, p.kind === 'nesting' ? this.home(p) : null));
  }
  private piece(id: string, look: string, make: (B: Buckets) => void): Buckets {
    const { pieces } = this.models;
    const old = pieces.get(id);
    if (old?.look === look) return old.made;
    const made = new Buckets();
    make(made);
    pieces.set(id, { look, made });
    return made;
  }
  private mesh(g: BufferGeometry, m: Material): Mesh {
    const q = new Mesh(g, m);
    q.castShadow = q.receiveShadow = true;
    q.matrixAutoUpdate = false;
    return q;
  }

  private bedding(h: Housing): void {
    const kind = h.bedding;
    // Only what stands in it matters here: the door and a treat, which come and go most, leave all of this as it is.
    const standing = this.model.placed.filter(p => p.item.zone === 'cage' && p.boxes.length);
    const heaped = [this.house, kind, ...standing.map(p => [p.item.id, p.item.variant, p.x, p.y, p.z, p.yaw, p.rise].join())].join(';');
    if (heaped === this.heaped) return;
    this.heaped = heaped;
    const m = this.materials;
    if (kind !== this.bedKind) {
      this.bedKind = kind;
      const here = kind === 'none' || m.laid() === kind;
      if (here) this.strew(h);
      // What lay there stays until the new one can be shown. Asked for even if it is here: another may still be on its way.
      const turn = ++this.wanted;
      if (kind !== 'none') void this.fetch(kind, turn, !here);
    }
    this.spread(h);
    const t = m.u.uShade.value;
    contactShade(this.model.placed, h, t.image.data as unknown as Uint8Array);
    t.needsUpdate = true;
  }
  /** Without the net it goes on trying until the bedding is here or another is wanted. */
  private async fetch(kind: Litter, turn: number, strew: boolean): Promise<void> {
    while (turn === this.wanted)
      try {
        if ((await this.materials.setBedding(kind)) && strew && turn === this.wanted) this.strew(this.model.housing);
        return;
      } catch {
        await new Promise(f => setTimeout(f, AGAIN));
      }
  }
  /** Puts the bedding in that is wanted now, in place of the last. */
  private strew(h: Housing): void {
    if (this.bed) this.drop(this.bed);
    this.bed = null;
    if (this.bedKind && this.bedKind !== 'none') {
      const b = beddingMesh(this.bedKind, h, this.model.bedding);
      this.strewn = b;
      this.bed = this.mesh(b.geometry, this.materials.bedding);
      this.bed.castShadow = false;
      this.root.add(this.bed);
      this.thin();
    }
    this.spread(h);
  }
  /** The loose crumbs and flakes that paper lies in. */
  private spread(h: Housing): void {
    const paper = this.bedKind === 'paper' && this.materials.laid() === 'paper';
    this.fluff.root.visible = paper;
    if (paper) {
      this.fluff.level(h);
      this.fluff.furnish(this.model.placed);
    } else this.materials.u.uReach.value = 0;
  }
  private thin(): void {
    if (!this.bed) return;
    const g = this.bed.geometry,
      { bare, fixed } = this.strewn!,
      loose = g.index!.count - fixed;
    // Clean bedding does without the droppings, where they come last.
    const seen = Math.min(1, Math.max(0, (this.materials.u.uSoil.value - SHOWS[0]) / (SHOWS[1] - SHOWS[0]) + 0.02));
    g.setDrawRange(0, loose ? fixed + Math.floor((loose * LOOSE_SHARE[this.quality]) / 3) * 3 : bare + Math.ceil(((fixed - bare) * seen) / 3) * 3);
  }
  setQuality(q: QualityLevel): void {
    if (q === this.quality) return;
    const other = fineness(q) !== fineness(this.quality);
    if (other && !this.next) for (const work = this.prepare(q); !work.next().done; );
    this.quality = q;
    this.fluff.setQuality(q);
    this.thin();
    if (!other) return;
    if (this.bars) this.bars.children[1]!.visible = q !== 'low';
    this.materials.setFine(q !== 'low');
    setDetail(fineness(q));
    const { live, forms } = this.models;
    for (const l of live.values()) this.retire(l);
    for (const g of Object.values(forms ?? {})) g.dispose();
    this.models = this.next!;
    this.next = null;
    this.keys.cage = this.keys.room = this.keys.maze = '';
    this.merge('cage', this.model.housing);
    this.merge('room', this.model.housing);
    this.merge('maze', this.model.housing);
    this.moving();
  }
  /** Models everything for a level with coarser or finer curves, a thing at a time, while the present one goes on being drawn. */
  *prepare(q: QualityLevel): Generator<void> {
    const now = fineness(this.quality);
    if (fineness(q) === now) return;
    const models = new Models();
    const work = this.everything();
    for (let done = false; !done; ) {
      // In between, whatever is put down belongs to the level that is still shown.
      const shown = this.models;
      this.models = models;
      setDetail(fineness(q));
      done = !!work.next().done;
      setDetail(now);
      this.models = shown;
      yield;
    }
    this.next = models;
  }
  private *everything(): Generator<void> {
    yield* this.shapes();
    this.body(this.model.housing);
    yield;
    if (this.model.mazeOut) this.frame();
    for (const p of this.model.placed) {
      yield;
      if (isStill(p)) this.standing(p);
      yield;
      this.alive(p);
    }
  }
  private *shapes(): Generator<void> {
    const rotor = wheelRotor();
    yield;
    const lid = nestLid();
    yield;
    const ball = ballForm();
    yield;
    const { geometry: food, ends } = yield* foodHeap();
    this.models.forms = { rotor, lid, ball, food, glass: bottleGlass(), paddle: paddle() };
    this.models.ends = ends;
  }
  private forms(): Record<Form, BufferGeometry> {
    if (!this.models.forms) for (const work = this.shapes(); !work.next().done; );
    return this.models.forms!;
  }

  /** One mesh per moving part, kept while its item stays. */
  private moving(): void {
    const now = new Set<Live>();
    for (const p of this.model.placed) {
      const l = this.alive(p);
      if (!l) continue;
      l.p = p;
      now.add(l);
      for (const o of l.parts) {
        if (!o.parent) this.root.add(o);
        o.position.set(p.x, p.y, p.z);
        o.rotation.set(0, p.yaw, 0);
        o.updateMatrix();
      }
      l.tick(0);
    }
    const { live } = this.models;
    for (const [k, l] of live)
      if (!now.has(l)) {
        this.retire(l);
        live.delete(k);
      }
  }
  private alive(p: Placed): Live | null {
    const { live } = this.models;
    const key = `${p.item.id}|${p.kind}|${p.item.variant}`;
    const made = live.get(key) ?? this.make(p);
    if (made) live.set(key, made);
    return made;
  }
  private retire(l: Live): void {
    const shared = Object.values(this.models.forms ?? {});
    for (const o of l.parts) {
      this.root.remove(o);
      const g = (o as Mesh).geometry;
      if (!shared.includes(g)) g.dispose();
    }
  }
  private make(p: Placed): Live | null {
    const m = this.materials,
      F = this.forms(),
      motion = () => this.model.motion.get(p.item.id),
      one = (o: Mesh, tick: (l: Live, dt: number) => void): Live => {
        const l: Live = { p, parts: [o], tick: dt => tick(l, dt) };
        return l;
      };
    switch (p.kind) {
      case 'wheel': {
        const q = this.mesh(F.rotor, m.wood),
          t = new Matrix4(),
          a = new Matrix4();
        return one(q, () => {
          q.updateMatrix();
          q.matrix.multiply(t.makeTranslation(0, D.wheel.hub, 0)).multiply(a.makeRotationZ(motion()?.angle ?? 0));
          q.matrixWorldNeedsUpdate = true;
        });
      }
      case 'nestBox': {
        const q = this.mesh(F.lid, m.wood),
          t = new Matrix4(),
          a = new Matrix4();
        return one(q, l => {
          q.updateMatrix();
          q.matrix.multiply(t.makeTranslation(0, LID.y, LID.z)).multiply(a.makeRotationX(-this.model.lidAngle(l.p)));
          q.matrixWorldNeedsUpdate = true;
        });
      }
      case 'lever': {
        const q = this.mesh(F.paddle, m.solid),
          t = new Matrix4(),
          a = new Matrix4();
        return one(q, () => {
          q.updateMatrix();
          q.matrix
            .multiply(t.makeTranslation(0, D.lever.paddleY, D.lever.z / 2 + 0.001))
            .multiply(a.makeRotationX(-0.1 + 0.42 * (motion()?.press ?? 0)));
          q.matrixWorldNeedsUpdate = true;
        });
      }
      case 'hammock': {
        const q = this.mesh(hammockCloth(hash32(p.item.id)), m.sling);
        q.customDepthMaterial = this.saggingDepth;
        q.morphTargetInfluences = [0];
        q.morphTargetDictionary = { load: 0 };
        const webs = new Webbing(p.item.id);
        const l: Live = {
          p,
          parts: [q, this.mesh(webs.geometry, m.fabric)],
          tick: (dt, state) => {
            q.morphTargetInfluences![0] = motion()?.load ?? 0;
            if (state) webs.yield(l.p, state, dt);
          },
        };
        return l;
      }
      case 'digBox': {
        const q = this.mesh(soil(0), m.soil);
        let at = 0;
        return one(q, () => {
          const h = motion()?.load ?? 0;
          if (Math.abs(h - at) > 0.015) {
            at = h;
            soil(h, q.geometry);
          }
        });
      }
      case 'foodBowl': {
        // Shares the heap; only how much of it is drawn differs.
        const g = new BufferGeometry();
        for (const [n, a] of Object.entries(F.food.attributes)) g.setAttribute(n, a);
        g.setIndex(F.food.index);
        g.boundingSphere = F.food.boundingSphere;
        const { ends } = this.models;
        const q = this.mesh(g, m.solid);
        let shown = -1;
        return one(q, l => {
          const n = piecesFor(l.p.item.amount / CAPACITY.foodBowl!);
          if (n !== shown) {
            shown = n;
            g.setDrawRange(0, n ? ends[n - 1]! : 0);
            q.visible = n > 0;
          }
        });
      }
      case 'waterBottle': {
        const glass = this.mesh(F.glass, m.glass),
          w = new WaterColumn(m.water),
          b = bubbles(m.glass);
        glass.renderOrder = 5;
        glass.castShadow = false;
        w.mesh.renderOrder = 4;
        b.renderOrder = 4;
        const l: Live = {
          p,
          parts: [glass, w.mesh, b],
          tick: () => {
            const s = l.p.item.amount / CAPACITY.waterBottle!;
            w.set(s);
            b.visible = w.rise(b, motion()?.bubble ?? 0);
          },
        };
        return l;
      }
      case 'ball': {
        const q = this.mesh(F.ball, m.wood),
          t = new Matrix4(),
          a = new Matrix4();
        return one(q, l => {
          const k = motion();
          q.matrix
            .makeTranslation(l.p.x, l.p.y + D.ball.r, l.p.z)
            .multiply(t.makeRotationZ(k?.rz ?? 0))
            .multiply(a.makeRotationX(k?.rx ?? 0));
          q.matrixWorldNeedsUpdate = true;
        });
      }
      default:
        return null;
    }
  }
  private scatter(): void {
    let n = 0;
    for (const p of this.model.placed)
      if (p.kind === 'treat' && n < MAX_TREATS) {
        this.q.setFromAxisAngle(this.v.set(0, 1, 0), p.yaw);
        this.treats.setMatrixAt(n++, this.m4.compose(this.v.set(p.x, p.y, p.z), this.q, this.one));
      }
    this.treats.count = n;
    this.treats.instanceMatrix.needsUpdate = true;
    this.treats.visible = n > 0;
  }

  // ─────────────────────────────── every step
  update(dt: number, state: GameState): void {
    if (this.seen !== this.model.version || this.worn()) this.sync();
    // The door swings on its hinge with a soft start and stop.
    const want = state.housing.doorOpen ? CAGE.door.swing : 0;
    if (Math.abs(want - this.doorAngle) > 1e-4) {
      const v = (want - this.doorAngle) * 7;
      this.swing += (v - this.swing) * Math.min(1, dt * 9);
      this.doorAngle += this.swing * dt;
      this.door.rotation.y = DOOR_SHUT - this.doorAngle;
    } else this.swing = 0;
    for (const l of this.models.live.values()) l.tick(dt, state);
    const u = this.materials.u,
      b = this.model.bedding;
    const soiled = 1 - state.housing.beddingClean - u.uSoil.value;
    if (Math.abs(soiled) > 1e-4) {
      u.uSoil.value += soiled * Math.min(1, dt * 1.5);
      this.thin();
    }
    if (b.version !== this.bedVersion) {
      this.bedVersion = b.version;
      const d = u.uDug.value.image.data as unknown as Uint16Array;
      for (let i = 0; i < d.length; i++) d[i] = DataUtils.toHalfFloat(b.field[i]!);
      u.uDug.value.needsUpdate = true;
    }
  }
  private swing = 0;

  // ─────────────────────────────── maze runs
  showRuns(runs: readonly MazeRun[] | null): void {
    if (this.runs) {
      this.drop(this.runs);
      this.runs = null;
    }
    if (runs?.length) this.root.add((this.runs = runLines(runs)));
  }

  private drop(o: Object3D): void {
    this.root.remove(o);
    o.traverse(q => {
      (q as Mesh).geometry?.dispose();
      if ((q as InstancedMesh).isInstancedMesh) (q as InstancedMesh).dispose();
    });
  }
  dispose(): void {
    const seen = new Set<BufferGeometry | InstancedBufferGeometry>();
    this.root.traverse(o => {
      const g = (o as Mesh).geometry;
      if (g && !seen.has(g)) {
        seen.add(g);
        g.dispose();
      }
    });
    const m = this.materials;
    for (const k of [m.wood, m.solid, m.fabric, m.card, m.soil, m.bedding, m.fluff, m.glass, m.water, m.wire]) k.dispose();
    this.root.removeFromParent();
  }
}
