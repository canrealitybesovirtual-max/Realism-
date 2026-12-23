import { CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
import type { Housing } from '../../core/types';
import wires from '../data/wires.json';
import { CAGE, DECK, DIVIDER_Z, cageFloor, cageTop, deckTop } from '../kinds';
import { at, lin } from './bucket';
import { deck, longRamp, type Buckets } from './things';
import type { Materials } from './materials';

/** Bars as [x0,y0,z0, x1,y1,z1, radius] in the frame rat_cage.glb was modelled in. */
type Bar = [number, number, number, number, number, number, number];
const bars = (a: readonly number[]): Bar[] => { const out: Bar[] = []; for (let i = 0; i < a.length; i += 7) out.push(a.slice(i, i + 7) as Bar); return out; };
export const CAGE_MATRIX = new Matrix4().makeRotationY(Math.PI / 2).setPosition(CAGE.x, CAGE.y, CAGE.z);

const unit = (): BufferGeometry => new CylinderGeometry(1, 1, 1, 7, 1).translate(0, 0.5, 0);
function mesh(list: readonly Bar[], m: Materials): InstancedMesh {
  const g = new InstancedMesh(unit(), m.wire, list.length), a = new Vector3(), d = new Vector3(), q = new Quaternion(), up = new Vector3(0, 1, 0), M = new Matrix4(), s = new Vector3();
  list.forEach((b, i) => { a.set(b[0], b[1], b[2]); d.set(b[3], b[4], b[5]).sub(a); const l = d.length(); q.setFromUnitVectors(up, d.normalize()); g.setMatrixAt(i, M.compose(a, q, s.set(b[6], l, b[6]))); });
  g.castShadow = g.receiveShadow = true; g.renderOrder = 6; g.computeBoundingSphere(); g.frustumCulled = true;
  // The bar's least width depends on how many pixels tall the picture is.
  g.onBeforeRender = (r) => { m.u.uRes.value = r.getRenderTarget()?.height ?? r.domElement.height; };
  return g;
}

/** Every fixed bar for this housing: the measured cage, a second storey of the same mesh, and the divider. */
export function cageBars(h: Housing, m: Materials): InstancedMesh {
  const all = bars(wires.cage), list: Bar[] = [], S = CAGE.storey, roof = (b: Bar): boolean => b[1] > 0.39 && b[4] > 0.39 && Math.abs(b[1] - b[4]) < 0.01;
  if (h.cage !== 'tall') list.push(...all);
  else {
    for (const b of all) {
      const ring = roof(b) && ((Math.abs(b[2]) > 0.29 && Math.abs(b[5]) > 0.29 && Math.sign(b[2]) === Math.sign(b[5])) || (Math.abs(b[0]) > 0.495 && Math.abs(b[3]) > 0.495 && Math.sign(b[0]) === Math.sign(b[3])));
      if (!roof(b) || ring) list.push(b);
      // The upper storey has no door: bars cut short for it run through again.
      if (b[2] > 0.29 && b[4] - b[1] > 0.05 && b[4] - b[1] < 0.15) { if (b[1] < 0.05) list.push([b[0], S, b[2], b[3], S * 2, b[5], b[6]]); continue; }
      if (Math.abs(b[1] - 0.089) < 0.004 && Math.abs(b[4] - 0.089) < 0.004) continue; if (Math.abs(b[1] - 0.289) < 0.004 && Math.abs(b[4] - 0.289) < 0.004) continue;
      list.push([b[0], b[1] + S, b[2], b[3], b[4] + S, b[5], b[6]]);
    }
    for (const y of [0.1343, 0.2697]) list.push([-0.1122, y + S, 0.303, 0.1142, y + S, 0.303, 0.0018]);
  }
  if (h.divider) {
    const x = CAGE.z - DIVIDER_Z, top = cageTop(h) - CAGE.y - 0.004;
    for (let i = 0; i <= 47; i++) { const z = -0.297 + i * 0.01264; list.push([x, 0.012, z, x, top, z, 0.0011]); }
    for (const y of [0.012, 0.137, 0.272, top]) list.push([x, y, -0.299, x, y, 0.299, 0.0019]); for (const z of [-0.2995, 0.2995]) list.push([x, 0.01, z, x, top, z, 0.0019]);
  }
  const g = mesh(list, m); g.matrixAutoUpdate = false; g.matrix.copy(CAGE_MATRIX); return g;
}

/** Door leaf hung on its hinge edge, with its latch. Shut at rotation.y = DOOR_SHUT, opening as it gets less. */
export const DOOR_SHUT = Math.PI / 2;
export function cageDoor(m: Materials): Group {
  const D = CAGE.door, g = new Group(), list = bars(wires.door).map(b => [b[0] + 0.1162, b[1], b[2] - 0.307, b[3] + 0.1162, b[4], b[5] - 0.307, b[6]] as Bar);
  g.add(mesh(list, m)); g.name = 'cage_door'; g.position.set(D.hingeX, CAGE.y, D.hingeZ); g.rotation.y = DOOR_SHUT; return g;
}

/** Solid parts of the supplied cage, sorted into the shared materials. */
export function cageBody(model: Object3D, h: Housing, B: Buckets): void {
  const M = CAGE_MATRIX, tall = h.cage === 'tall', S = CAGE.storey, up = (y: number): Matrix4 => M.clone().multiply(at(0, y, 0)), metal = { color: lin(0xb4b7ba), rough: 0.34, metal: 1 };
  const geo = (name: string): BufferGeometry => { let g: BufferGeometry | null = null; model.traverse(o => { if (o.name === name && (o as Mesh).isMesh) g = (o as Mesh).geometry; }); if (!g) throw new Error(`cage.glb has no part ${name}`); return g; };
  const white = lin(0xdedcd6), floor = cageFloor(h) - CAGE.y;
  B.solid.add(geo('tray'), M, { color: white, rough: 0.38, ao: (p, n) => n.y > 0.5 && p.y < 0.016 ? 0.8 : p.y < 0.006 ? 0.5 : 0.92 });
  for (const c of ['cup0', 'cup1']) B.solid.add(geo(c), M, { color: white, rough: 0.27, ao: (p, n) => n.y < -0.3 ? 0.6 : 0.62 + 0.38 * Math.min(1, Math.max(0, (p.y + (p.y > 0.09 ? 0 : 0.139) - 0.12) / 0.05)) });
  for (const [name, lift] of [['perch0', 0], ['perch1', tall ? S : 0]] as const) {
    const g = geo(name), part = g.attributes._part ?? g.attributes._PART, I = g.index!, wood: number[] = [], caps: number[] = [];
    for (let i = 0; i < I.count; i += 3) ((part?.getX(I.getX(i)) ?? 0) > 0.5 ? wood : caps).push(I.getX(i), I.getX(i + 1), I.getX(i + 2));
    const w = g.clone().setIndex(wood), c = g.clone().setIndex(caps); B.wood.add(w, up(lift), { color: lin(0xe6d6c2), rough: 0.62, grain: 'z' }); B.solid.add(c, up(lift), { color: white, rough: 0.35 });
  }
  B.solid.add(geo('handle'), up(tall ? S : 0), metal); B.solid.add(geo('clips'), up(tall ? S : 0), metal); if (tall) B.solid.add(geo('clips'), M, metal); B.solid.add(geo('flaps'), M, metal);
  if (tall) { deck(B, CAGE.x0, CAGE.x1, DECK.z0, DECK.z1, deckTop, DECK.thick); longRamp(B, CAGE.x0 + DECK.ramp.w / 2 + 0.002, CAGE.y + floor + 0.004, DECK.ramp.z1, deckTop, DECK.ramp.z0, DECK.ramp.w); }
}
