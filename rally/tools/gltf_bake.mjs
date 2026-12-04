// Load a GLB and bake every mesh node into world space, then a car-frame matrix (tools/build_cars.mjs).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { transformPrimitive, getBounds } from '@gltf-transform/functions';
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
export async function bake(file, M) {   // M: column-major 4x4 applied after world
  const doc = await io.read(file), root = doc.getRoot(), scene = root.listScenes()[0];
  const items = [];
  scene.traverse(n => { const m = n.getMesh(); if (m) items.push({ n, m, wm: n.getWorldMatrix() }); });
  for (const it of items) {
    const mat = mul(M, it.wm);
    for (const p of it.m.listPrimitives()) transformPrimitive(p, mat);
  }
  return { doc, items };
}
export function mul(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
export const T = (x, y, z, s = 1) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1];
export function primBounds(p) { const a = p.getAttribute('POSITION'), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], v = [0, 0, 0]; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); } } return { mn, mx }; }
export const tris = p => (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3;
