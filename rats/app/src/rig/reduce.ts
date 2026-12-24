import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

/** A run of the shared index. */
export interface Span {
  start: number;
  count: number;
}

/**
 * Coarser versions of a mesh that use its own vertices: only the index changes, so skin, coat and shadow of a rat share one set of
 * vertices, weights and morphs. Folds and the turn of the surface count as much as its place. So does the joint each point moves about
 * (its bones' joints, by their shares): a mesh that is true at rest but coarse where the bones change over tears the coat off the skin
 * in every fold.
 */
export async function reducer(
  g: THREE.BufferGeometry,
  joints: readonly { at: readonly [number, number, number] }[],
): Promise<(index: ArrayLike<number>, triangles: number, slack: number) => Uint32Array> {
  await MeshoptSimplifier.ready;
  const floats = (name: string): Float32Array => {
    const a = g.getAttribute(name),
      out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = a.getComponent(i, c);
    return out;
  };
  const at = floats('position'),
    normal = floats('normal'),
    bone = g.getAttribute('skinIndex'),
    share = g.getAttribute('skinWeight'),
    n = bone.count,
    more = new Float32Array(n * 6);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) more[i * 6 + c] = normal[i * 3 + c]!;
    for (let k = 0; k < 4; k++) {
      const j = joints[bone.getComponent(i, k)]!.at,
        w = share.getComponent(i, k);
      for (let c = 0; c < 3; c++) more[i * 6 + 3 + c]! += j[c]! * w;
    }
    lo = Math.min(lo, at[i * 3 + 2]!);
    hi = Math.max(hi, at[i * 3 + 2]!);
  }
  // The simplifier measures places against the longest side of the mesh, everything else as it is. A millimetre between joints moves the
  // skin far more in a fold than a millimetre of its own.
  const metre = 8 / (hi - lo);
  /** slack: how far the new surface may leave the old one, metres. Whichever limit is met first ends it. */
  return (index, triangles, slack) =>
    MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(index),
      at,
      3,
      more,
      6,
      [0.4, 0.4, 0.4, metre, metre, metre],
      null,
      Math.min(triangles * 3, index.length),
      slack,
      ['ErrorAbsolute'],
    )[0];
}

/** Lays several indices end to end into one buffer. */
export function join(parts: readonly ArrayLike<number>[], vertices: number): { index: THREE.BufferAttribute; spans: Span[] } {
  const total = parts.reduce((n, p) => n + p.length, 0),
    all = vertices > 65535 ? new Uint32Array(total) : new Uint16Array(total),
    spans: Span[] = [];
  let start = 0;
  for (const p of parts) {
    all.set(p, start);
    spans.push({ start, count: p.length });
    start += p.length;
  }
  return { index: new THREE.BufferAttribute(all, 1), spans };
}
