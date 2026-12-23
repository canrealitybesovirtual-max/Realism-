import {
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Housing } from '../../core/types';
import wires from '../data/wires.json';
import { CAGE, DECK, DIVIDER_Z, cageFloor, cageTop, deckTop } from '../kinds';
import { PERCH_R, perches } from '../layout';
import { at, lin } from './bucket';
import { metric, moved, rbox, rod, turned } from './forms';
import type { Materials } from './materials';
import { STEEL, type Buckets } from './parts';
import { deck, longRamp } from './wooden';

/** Bars as [x0,y0,z0, x1,y1,z1, radius] in the frame rat_cage.glb was modelled in. */
type Bar = [number, number, number, number, number, number, number];
const bars = (a: readonly number[]): Bar[] => {
  const out: Bar[] = [];
  for (let i = 0; i < a.length; i += 7) out.push(a.slice(i, i + 7) as Bar);
  return out;
};
export const CAGE_MATRIX = new Matrix4().makeRotationY(Math.PI / 2).setPosition(CAGE.x, CAGE.y, CAGE.z);

/** Heights of the stiffening bars that run round the outside, and how far out they lie from the uprights they are welded to. */
const BANDS = [0.1343, 0.2697];
const OUT = 0.0025;

const bar = (): BufferGeometry => new CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
/** Bead of metal where two bars were spot welded: a short swelling along the upright. */
const bead = (): BufferGeometry =>
  new LatheGeometry(
    BEAD.map(([r, y]) => new Vector2(r, y)),
    5,
  );
const BEAD = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
] as const;

/** Between the bars of a wall, and the thinnest bar that belongs to the frame rather than to the mesh. */
const PITCH = 0.0126;
const STOUT = 0.0015;
/**
 * How long a bar stays in the picture as the cage gets smaller: every second one goes first (0), then every fourth (1) and so on, while those
 * that stay take over their share of the metal. So a far cage still shows wires instead of an even grey pane. The frame (9) always stays.
 * With it, the way its neighbours lie, since a wall seen from the side is crowded much sooner than one seen from the front.
 */
function rank(b: Bar): [x: number, y: number, z: number, rank: number] {
  const rise = Math.abs(b[1] - b[4]);
  const upright = rise > 0.002;
  const front = Math.abs(b[2]) > 0.29 && Math.abs(b[2] - b[5]) < 0.02;
  const level = Math.abs(b[0] - b[3]) > 0.02;
  // Along x on the long walls, along z on the ends, and across whichever way a bar of the roof runs.
  const way = upright ? (front ? 0 : 2) : front ? 1 : level ? 2 : 0;
  // The beads of the welds go with the upright they sit on.
  if (b[6] > STOUT && (rise < 0.002 || rise > 0.02)) return [0, 0, 0, 9];
  const i = Math.abs(Math.round(b[way]! / PITCH)) % 8;
  return [+(way === 0), +(way === 1), +(way === 2), i === 0 ? 3 : i === 4 ? 2 : i % 2 === 0 ? 1 : 0];
}

/** The bars' own shadow material: shared with plain meshes, three would look its program up again at every change between the two. */
const barDepth = new MeshDepthMaterial();
function mesh(unit: BufferGeometry, list: readonly Bar[], m: Materials): InstancedMesh {
  const g = new InstancedMesh(unit, m.wire, list.length);
  g.name = 'wire';
  unit.setAttribute('aRank', new InstancedBufferAttribute(new Float32Array(list.flatMap(rank)), 4));
  const a = new Vector3();
  const d = new Vector3();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const M = new Matrix4();
  const s = new Vector3();
  list.forEach((b, i) => {
    a.set(b[0], b[1], b[2]);
    d.set(b[3], b[4], b[5]).sub(a);
    const l = d.length();
    q.setFromUnitVectors(up, d.normalize());
    g.setMatrixAt(i, M.compose(a, q, s.set(b[6], l, b[6])));
  });
  g.castShadow = g.receiveShadow = true;
  g.customDepthMaterial = barDepth;
  g.renderOrder = 6;
  g.computeBoundingSphere();
  g.frustumCulled = true;
  // The bar's least width depends on how many pixels tall the picture is.
  g.onBeforeRender = r => {
    m.u.uRes.value = r.getRenderTarget()?.viewport.w ?? r.domElement.height;
  };
  return g;
}

/** Moves the bands that were modelled in the plane of the uprights to the outside, where they are welded on. */
function outside(b: Bar): Bar {
  const level = Math.abs(b[1] - b[4]) < 0.001 && BANDS.some(y => Math.abs(b[1] - y) < 0.001 || Math.abs(b[1] - y - CAGE.storey) < 0.001);
  if (!level) return b;
  const o = [...b] as Bar;
  const front = Math.abs(b[2]) > 0.29 && Math.abs(b[2] - b[5]) < 0.001;
  for (const k of [0, 3] as const) {
    // Across the band: outward. Along it: far enough to meet its neighbour at the corner.
    if (front) o[k + 2] = b[k + 2]! + Math.sign(b[k + 2]!) * OUT;
    if (!front || Math.abs(b[k]!) > 0.49) o[k] = b[k]! + Math.sign(b[k]!) * OUT;
    if (!front) o[k + 2] = b[k + 2]! + Math.sign(b[k + 2]!) * OUT;
  }
  return o;
}
/** A bead at every crossing of an upright and a band. */
function welds(list: readonly Bar[]): Bar[] {
  const out: Bar[] = [];
  const long = list.filter(b => b[6] > 0.0015 && Math.abs(b[1] - b[4]) < 0.001);
  for (const u of list) {
    if (u[6] > 0.0015 || Math.abs(u[0] - u[3]) + Math.abs(u[2] - u[5]) > 0.001) continue;
    for (const b of long) {
      if (b[1] < u[1] + 0.004 || b[1] > u[4] - 0.004) continue;
      const alongX = Math.abs(b[2] - b[5]) < 0.001;
      const off = alongX ? b[2] - u[2] : b[0] - u[0];
      const at = alongX ? u[0] : u[2];
      const [lo, hi] = alongX ? [b[0], b[3]] : [b[2], b[5]];
      if (Math.abs(off) > 0.004 || at < Math.min(lo, hi) || at > Math.max(lo, hi)) continue;
      const x = u[0] + (alongX ? 0 : off / 2);
      const z = u[2] + (alongX ? off / 2 : 0);
      out.push([x, b[1] - 0.0026, z, x, b[1] + 0.0026, z, 0.0016]);
    }
  }
  return out;
}

/** Every fixed bar for this housing: the measured cage, a second storey of the same mesh, and the divider. */
export function cageBars(h: Housing, m: Materials): Group {
  const all = bars(wires.cage),
    list: Bar[] = [],
    S = CAGE.storey,
    roof = (b: Bar): boolean => b[1] > 0.39 && b[4] > 0.39 && Math.abs(b[1] - b[4]) < 0.01;
  if (h.cage !== 'tall') list.push(...all);
  else {
    for (const b of all) {
      const ring =
        roof(b) &&
        ((Math.abs(b[2]) > 0.29 && Math.abs(b[5]) > 0.29 && Math.sign(b[2]) === Math.sign(b[5])) ||
          (Math.abs(b[0]) > 0.495 && Math.abs(b[3]) > 0.495 && Math.sign(b[0]) === Math.sign(b[3])));
      if (!roof(b) || ring) list.push(b);
      // The upper storey has no door: bars cut short for it run through again.
      if (b[2] > 0.29 && b[4] - b[1] > 0.05 && b[4] - b[1] < 0.15) {
        if (b[1] < 0.05) list.push([b[0], S, b[2], b[3], S * 2, b[5], b[6]]);
        continue;
      }
      if (Math.abs(b[1] - 0.089) < 0.004 && Math.abs(b[4] - 0.089) < 0.004) continue;
      if (Math.abs(b[1] - 0.289) < 0.004 && Math.abs(b[4] - 0.289) < 0.004) continue;
      list.push([b[0], b[1] + S, b[2], b[3], b[4] + S, b[5], b[6]]);
    }
    for (const y of BANDS) list.push([-0.1122, y + S, 0.303, 0.1142, y + S, 0.303, 0.0018]);
  }
  if (h.divider) {
    const x = CAGE.z - DIVIDER_Z,
      top = cageTop(h) - CAGE.y - 0.004;
    for (let i = 0; i <= 47; i++) {
      const z = -0.297 + i * 0.01264;
      list.push([x, 0.012, z, x, top, z, 0.0011]);
    }
    for (const y of [0.012, 0.137, 0.272, top]) list.push([x, y, -0.299, x, y, 0.299, 0.0019]);
    for (const z of [-0.2995, 0.2995]) list.push([x, 0.01, z, x, top, z, 0.0019]);
  }
  const placed = list.map(outside);
  const g = new Group();
  const beads = mesh(bead(), welds(placed), m);
  beads.castShadow = false;
  g.add(mesh(bar(), placed, m), beads);
  g.matrixAutoUpdate = false;
  g.matrix.copy(CAGE_MATRIX);
  return g;
}

/** Door leaf hung on its hinge edge, with its latch. Shut at rotation.y = DOOR_SHUT, opening as it gets less. */
export const DOOR_SHUT = Math.PI / 2;
export function cageDoor(m: Materials): Group {
  const D = CAGE.door,
    g = new Group(),
    list = bars(wires.door).map(b => [b[0] + 0.1162, b[1], b[2] - 0.307, b[3] + 0.1162, b[4], b[5] - 0.307, b[6]] as Bar);
  g.add(mesh(bar(), list, m));
  g.name = 'cage_door';
  g.position.set(D.hingeX, CAGE.y, D.hingeZ);
  g.rotation.y = DOOR_SHUT;
  return g;
}

/** Solid parts of the supplied cage, sorted into the shared materials. */
export function cageBody(model: Object3D, h: Housing, B: Buckets): void {
  const M = CAGE_MATRIX,
    tall = h.cage === 'tall',
    S = CAGE.storey,
    up = (y: number): Matrix4 => M.clone().multiply(at(0, y, 0)),
    metal = { color: lin(0xb4b7ba), rough: 0.34, metal: 1 };
  const geo = (name: string): BufferGeometry => {
    let g: BufferGeometry | null = null;
    model.traverse(o => {
      if (o.name === name && (o as Mesh).isMesh) g = (o as Mesh).geometry;
    });
    if (!g) throw new Error(`cage.glb has no part ${name}`);
    return g;
  };
  const white = lin(0xdedcd6),
    floor = cageFloor(h) - CAGE.y;
  B.solid.add(geo('tray'), M, { color: white, rough: 0.38, ao: (p, n) => (n.y > 0.5 && p.y < 0.016 ? 0.8 : p.y < 0.006 ? 0.5 : 0.92) });
  for (const p of perches(h)) perch(B, new Vector3(...p.a), new Vector3(...p.b));
  B.solid.add(geo('handle'), up(tall ? S : 0), metal);
  B.solid.add(geo('clips'), up(tall ? S : 0), metal);
  if (tall) B.solid.add(geo('clips'), M, metal);
  if (tall) {
    deck(B, CAGE.x0, CAGE.x1, DECK.z0, DECK.z1, deckTop, DECK.thick);
    longRamp(B, CAGE.x0 + DECK.ramp.w / 2 + 0.002, CAGE.y + floor + 0.004, DECK.ramp.z1, deckTop, DECK.ramp.z0, DECK.ramp.w);
  }
}

/** Beech dowel held between the walls: each end sits against the wire and is bolted through a gap, with a washer and wing nut outside. */
function perch(B: Buckets, a: Vector3, b: Vector3): void {
  const along = b.clone().sub(a);
  const len = along.length();
  const R = PERCH_R;
  const M = new Matrix4().compose(a, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()), new Vector3(1, 1, 1));
  const dowel = turned(
    [
      [0, 0],
      [R - 0.0009, 0],
      [R - 0.0003, 0.0003],
      [R, 0.001],
      ...[0.25, 0.5, 0.75].map((t): [number, number] => [R, len * t]),
      [R, len - 0.001],
      [R - 0.0003, len - 0.0003],
      [R - 0.0009, len],
      [0, len],
    ],
    28,
  );
  B.wood.add(metric(dowel, 2 * Math.PI * R, len, true), M, { color: lin(0xecd9bf), rough: 0.55, uv: 'keep' });
  for (const [end, s] of [
    [a, -1],
    [b, 1],
  ] as const) {
    // The hardware stands square to the wall.
    const T = at(end.x, end.y, end.z, 0, 0, (-Math.PI / 2) * s);
    B.solid.add(moved(rod(0.0022, 0.02, 10), 0, 0.007, 0), T, STEEL);
    B.solid.add(moved(turned(WASHER, 28), 0, 0.0052, 0), T, STEEL);
    B.solid.add(moved(turned(NUT, 18), 0, 0.0064, 0), T, STEEL);
    for (const w of [-1, 1]) {
      const wing = rbox(0.0078, 0.0074, 0.0016, 0.0008, 2);
      B.solid.add(wing, T.clone().multiply(at(w * 0.0062, 0.0122, 0, 0, 0, w * -0.5)), STEEL);
    }
  }
}
const WASHER = [
  [0, 0],
  [0.0088, 0],
  [0.0092, 0.0004],
  [0.0092, 0.0009],
  [0.0088, 0.0012],
  [0, 0.0012],
] as const;
const NUT = [
  [0.0046, 0],
  [0.0046, 0.0012],
  [0.0038, 0.0044],
  [0.003, 0.0052],
  [0, 0.0052],
] as const;
