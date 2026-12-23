import {
  BufferAttribute,
  BufferGeometry,
  DataUtils,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  Quaternion,
  Vector3,
  type InstancedBufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { GameState, Housing, MazeRun, QualityLevel } from '../../core/types';
import { hash32 } from '../../core/rng';
import { CAGE, CAPACITY, D, MAZE } from '../kinds';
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
import { makeMaterials, type Materials } from './materials';
import { blankTextures, loadTextures } from './textures';
import { ballForm, bottleGlass, build, Buckets, hammockCloth, mazeBoard, nestLid, paddle, soil, treatForm, wheelRotor } from './things';

type Area = 'cage' | 'room' | 'maze';
/** Moving or draining parts of one item. */
interface Live {
  p: Placed;
  parts: Object3D[];
  tick(dt: number): void;
}
const LOOSE_SHARE: Record<QualityLevel, number> = { low: 0.16, medium: 0.5, high: 1, ultra: 1 };
const WEAR_STEP = 0.05,
  MAX_TREATS = 64;

type Forms = {
  rotor: BufferGeometry;
  glass: BufferGeometry;
  paddle: BufferGeometry;
  lid: BufferGeometry;
  ball: BufferGeometry;
  food: ReturnType<typeof foodHeap>;
};
const makeForms = (): Forms => ({ rotor: wheelRotor(), glass: bottleGlass(), paddle: paddle(), lid: nestLid(), ball: ballForm(), food: foodHeap() });
/** Moving parts that every item of a kind shares, not to be thrown away with one of them. */
const sharedForms = (f: Forms): Set<BufferGeometry> => new Set([f.rotor, f.glass, f.paddle, f.lid, f.ball]);

/** Builds and moves everything the world shows. Still parts are merged per material and place; only what moves is its own mesh. */
export class View {
  readonly root = new Group();
  doorAngle = 0;
  private readonly still: Record<Area, Mesh[]> = { cage: [], room: [], maze: [] };
  private readonly keys: Record<Area, string> = { cage: '', room: '', maze: '' };
  private readonly live = new Map<string, Live>();
  private seen = -1;
  private house = '';
  private bars: Group | null = null;
  private readonly door: Group;
  private bed: Mesh | null = null;
  private bedKind: Housing['bedding'] | '' = '';
  private strewn: Strewn | null = null;
  private bedVersion = 0;
  private readonly fluff: Fluff;
  private readonly treats: InstancedMesh;
  private runs: Mesh | null = null;
  private quality: QualityLevel = 'high';
  private forms = makeForms();
  private shared = sharedForms(this.forms);
  private readonly m4 = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly one = new Vector3(1, 1, 1);

  static async load(
    model: WorldModel,
    loadModel: (url: string) => Promise<Object3D>,
    litter: Exclude<Housing['bedding'], 'none'>,
  ): Promise<View> {
    const base = `${import.meta.env.BASE_URL}assets/cage/`,
      [cage, tex] = await Promise.all([
        loadModel(`${base}cage.glb`),
        typeof document === 'undefined' ? blankTextures() : loadTextures(base),
      ]);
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
    this.root.add(this.fluff.mesh);
    this.treats = new InstancedMesh(treatForm(), m.solid, MAX_TREATS);
    this.treats.count = 0;
    this.treats.castShadow = this.treats.receiveShadow = true;
    this.treats.customDepthMaterial = new MeshDepthMaterial(); // see barDepth in cage.ts
    this.treats.frustumCulled = false;
    this.root.add(this.treats);
  }

  samples(): Object3D {
    const g = new Group(),
      m = this.materials;
    g.add(this.mesh(soil(0), m.soil), this.mesh(this.forms.glass, m.glass), this.mesh(this.forms.ball, m.fabric), this.mesh(this.forms.ball, m.card));
    return g;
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
    for (const id of this.pieces.keys()) if (id !== 'cage' && !this.model.get(id)) this.pieces.delete(id);
  }
  private area(p: Placed): Area {
    return p.item.zone === 'cage' ? 'cage' : p.item.zone === 'maze' ? 'maze' : 'room';
  }
  /** Something still has been gnawed, carried off or opened far enough to look different. */
  private worn(): boolean {
    for (const p of this.model.placed)
      if ((p.kind === 'chewBlock' || p.kind === 'tunnel' || p.kind === 'nesting' || p.kind === 'nestBox') && this.stage(p) !== this.stages.get(p.item.id))
        return true;
    return false;
  }
  private readonly stages = new Map<string, number>();
  private stage(p: Placed): number {
    if (p.kind === 'nesting') return Math.round(p.item.amount) * 2 + (this.lit(p) ? 1 : 0);
    if (p.kind === 'nestBox') return this.lit(p) ? 1 : 0;
    return Math.floor(p.item.wear / WEAR_STEP);
  }
  /** Does light fall in from above: no roof over it, or one that is lifted? */
  private lit(p: Placed): boolean {
    if (p.kind === 'nestBox') return this.model.lidOf(p.item.id) > 0;
    for (const o of this.model.placed)
      if (o.kind === 'nestBox' && o.item.zone === p.item.zone && distXZ(o.boxes[0]!, p.x, p.z) < 0) return this.model.lidOf(o.item.id) > 0;
    return true;
  }
  /** What a still item's shape depends on. */
  private look(p: Placed): string {
    const i = p.item;
    return `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)},${p.yaw.toFixed(3)},${p.rise.toFixed(3)},${i.variant},${this.stage(p)}`;
  }

  private merge(area: Area, h: Housing): void {
    const here = this.model.placed.filter(p => this.area(p) === area && p.kind !== 'treat' && p.kind !== 'ball');
    let key = area === 'cage' ? this.house : area === 'maze' ? String(this.model.mazeOut) : '';
    for (const p of here) {
      this.stages.set(p.item.id, this.stage(p));
      key += `;${p.item.id}:${this.look(p)}`;
    }
    if (area === 'cage') key += h.bedding === 'none' ? 'bare' : '';
    if (key === this.keys[area]) return;
    this.keys[area] = key;
    for (const m of this.still[area]) this.drop(m);
    this.still[area] = [];
    const all: Buckets[] = [],
      m = this.materials;
    // Only what is new or moved is modelled again; the rest is joined as it was.
    if (area === 'cage') all.push(this.piece('cage', this.house + (h.bedding === 'none'), B => cageBody(this.cage, h, B)));
    if (area === 'maze' && this.model.mazeOut) {
      const B = new Buckets();
      mazeBoard(B, here);
      all.push(B);
    }
    for (const p of here) all.push(this.piece(p.item.id, this.look(p), B => build(p, B, this.lit(p), false)));
    for (const mat of ['wood', 'solid', 'fabric', 'card'] as const) {
      const b = all.map(B => B[mat]).filter(q => !q.empty);
      if (b.length) {
        const q = this.mesh(Bucket.join(b), m[mat]);
        this.still[area].push(q);
        this.root.add(q);
      }
    }
  }
  private readonly pieces = new Map<string, { look: string; made: Buckets }>();
  private piece(id: string, look: string, make: (B: Buckets) => void): Buckets {
    const old = this.pieces.get(id);
    if (old?.look === look) return old.made;
    const made = new Buckets();
    make(made);
    this.pieces.set(id, { look, made });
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
    const m = this.materials;
    if (kind !== this.bedKind) {
      this.bedKind = kind;
      if (kind === 'none' || m.laid() === kind) this.strew(h);
      else
        // What lay there stays until the new one can be shown.
        void m.setBedding(kind).then(() => {
          if (this.bedKind === kind) this.strew(h);
        });
    }
    this.spread(h);
    const t = m.u.uShade.value;
    contactShade(this.model.placed, h, t.image.data as unknown as Uint8Array);
    t.needsUpdate = true;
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
  /** The loose lumps that paper lies in. */
  private spread(h: Housing): void {
    const paper = this.bedKind === 'paper' && this.materials.laid() === 'paper';
    this.fluff.mesh.visible = paper;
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
    const weak = q === 'low',
      was = this.quality === 'low';
    this.quality = q;
    this.fluff.setQuality(q);
    this.thin();
    if (weak === was) return;
    if (this.bars) this.bars.children[1]!.visible = !weak;
    // Weak devices get coarser curves throughout, so everything is built once more.
    this.materials.setFine(!weak);
    setDetail(weak ? 0.5 : 1);
    for (const l of this.live.values()) this.retire(l);
    this.live.clear();
    for (const g of [...this.shared, this.forms.food.geometry]) g.dispose();
    this.forms = makeForms();
    this.shared = sharedForms(this.forms);
    this.pieces.clear();
    this.keys.cage = this.keys.room = this.keys.maze = '';
    this.merge('cage', this.model.housing);
    this.merge('room', this.model.housing);
    this.merge('maze', this.model.housing);
    this.moving();
  }

  /** One mesh per moving part, kept while its item stays. */
  private moving(): void {
    const now = new Set<string>();
    for (const p of this.model.placed) {
      const key = `${p.item.id}|${p.kind}|${p.item.variant}`;
      let l = this.live.get(key);
      if (!l) {
        const made = this.make(p);
        if (!made) continue;
        this.live.set(key, (l = made));
        for (const o of l.parts) this.root.add(o);
      }
      l.p = p;
      now.add(key);
      for (const o of l.parts) {
        o.position.set(p.x, p.y, p.z);
        o.rotation.set(0, p.yaw, 0);
        o.updateMatrix();
      }
      l.tick(0);
    }
    for (const [k, l] of this.live)
      if (!now.has(k)) {
        this.retire(l);
        this.live.delete(k);
      }
  }
  private retire(l: Live): void {
    for (const o of l.parts) {
      this.root.remove(o);
      const g = (o as Mesh).geometry;
      if (!this.shared.has(g)) g.dispose();
    }
  }
  private make(p: Placed): Live | null {
    const m = this.materials,
      F = this.forms,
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
        const q = this.mesh(hammockCloth(hash32(p.item.id)), m.fabric);
        q.morphTargetInfluences = [0];
        q.morphTargetDictionary = { load: 0 };
        return one(q, () => {
          q.morphTargetInfluences![0] = motion()?.load ?? 0;
        });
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
        for (const [n, a] of Object.entries(F.food.geometry.attributes)) g.setAttribute(n, a);
        g.setIndex(F.food.geometry.index);
        g.boundingSphere = F.food.geometry.boundingSphere;
        const q = this.mesh(g, m.solid);
        let shown = -1;
        return one(q, l => {
          const n = piecesFor(l.p.item.amount / CAPACITY.foodBowl!);
          if (n !== shown) {
            shown = n;
            g.setDrawRange(0, n ? F.food.ends[n - 1]! : 0);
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
    for (const l of this.live.values()) l.tick(dt);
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
  /** Soft coloured lines: early runs pale and cool, the latest warm and solid. */
  showRuns(runs: readonly MazeRun[] | null): void {
    if (this.runs) {
      this.drop(this.runs);
      (this.runs.material as Material).dispose();
      this.runs = null;
    }
    if (!runs?.length) return;
    const P: number[] = [],
      C: number[] = [],
      I: number[] = [],
      w = 0.0065,
      from = [0.36, 0.5, 0.62],
      to = [0.93, 0.5, 0.2];
    runs.forEach((r, k) => {
      const t = runs.length > 1 ? k / (runs.length - 1) : 1,
        a = 0.16 + 0.7 * t ** 2.2,
        c = from.map((f, i) => (f + (to[i]! - f) * t) ** 2.2),
        n = r.path.length / 2,
        y = MAZE.y + 0.0035 + 0.0008 * t;
      for (let i = 0; i < n; i++) {
        const x = r.path[i * 2]!,
          z = r.path[i * 2 + 1]!,
          p = Math.max(0, i - 1) * 2,
          q = Math.min(n - 1, i + 1) * 2,
          dx = r.path[q]! - r.path[p]!,
          dz = r.path[q + 1]! - r.path[p + 1]!,
          l = Math.hypot(dx, dz) || 1,
          base = P.length / 3,
          fade = Math.min(1, i / 2, (n - 1 - i) / 2 + 0.3);
        for (const [s, alpha] of [
          [-1, 0],
          [-0.45, a],
          [0.45, a],
          [1, 0],
        ] as const) {
          P.push(x - (dz / l) * s * w, y, z + (dx / l) * s * w);
          C.push(c[0]!, c[1]!, c[2]!, alpha * fade);
        }
        if (i)
          for (let s = 0; s < 3; s++) {
            const b = base - 4 + s,
              e = base + s;
            I.push(b, b + 1, e, b + 1, e + 1, e);
          }
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(C), 4));
    g.setIndex(I);
    this.runs = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2 }));
    this.runs.renderOrder = 3;
    this.root.add(this.runs);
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
