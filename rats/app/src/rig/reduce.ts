import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

/** A run of the shared index. */
export interface Span {
  start: number;
  count: number;
}

/**
 * Coarser versions of a mesh that use its own vertices: only the index changes, so skin, coat and shadow of a rat share one set of
 * vertices, weights and morphs. Folds and the turn of the surface count as much as its place.
 */
export async function reducer(g: THREE.BufferGeometry): Promise<(index: ArrayLike<number>, triangles: number, slack: number) => Uint32Array> {
  await MeshoptSimplifier.ready;
  const floats = (name: string): Float32Array => {
    const a = g.getAttribute(name),
      out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = a.getComponent(i, c);
    return out;
  };
  const at = floats('position'),
    normal = floats('normal');
  /** slack: how far the new surface may leave the old one, metres. Whichever limit is met first ends it. */
  return (index, triangles, slack) =>
    MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(index),
      at,
      3,
      normal,
      3,
      [0.4, 0.4, 0.4],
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
