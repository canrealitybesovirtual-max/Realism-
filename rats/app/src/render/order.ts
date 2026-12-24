/**
 * The order solid things are drawn in: near ones first, so that what they hide costs nothing.
 *
 * three sorts solid things by material, which saves a little switching but shades most pixels several times over:
 * leaning into the cage that was 4.5 layers of lit surfaces per pixel, and is 2 this way.
 */
import type { BufferGeometry, Object3D, Sphere } from 'three';

/** One entry of three's list of things to draw. */
interface Item {
  id: number;
  object: Object3D & { boundingSphere?: Sphere | null };
  geometry: BufferGeometry;
  groupOrder: number;
  renderOrder: number;
  /** Depth of its middle. */
  z: number;
}

/** Distance to the far side: walls, whose middle may be right beside the eye, come after what stands before them. */
function farSide(item: Item): number {
  const ball = item.object.boundingSphere ?? item.geometry.boundingSphere;
  if (!ball) return item.z;
  const e = item.object.matrixWorld.elements;
  return item.z + ball.radius * Math.sqrt(e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2);
}

export const nearFirst = (a: Item, b: Item): number =>
  a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || farSide(a) - farSide(b) || a.id - b.id;

/**
 * What is mostly hidden by things as large as itself, so that near and far cannot tell: a sheet under the covers, window frames behind the
 * curtain, walls behind their mouldings, what closes the gaps behind those, and the garden outside. These come after everything else, in this order.
 */
const LAST = { sheet: 1, joinery: 1, wall: 2, backing: 3, garden: 4 };
export function hiddenLast(scene: Object3D): void {
  for (const [name, place] of Object.entries(LAST)) scene.getObjectByName(name)!.renderOrder = place;
}
