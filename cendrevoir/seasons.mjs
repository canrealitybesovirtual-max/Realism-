// Cendrevoir: the seasons in the scene. One place that hears the day change (midnight, the calendar, a loaded save) and
// tells every module that follows the year; season.mjs has the dates and the curves, the modules their own looks.
//   SEAS.on(fn): fn(S, day) now and at every change (S: the season of that day); SEAS.set with a day; SEAS.S the season now.
//   sift(im, keep, extra): show only some of an InstancedMesh's instances (stable per instance: keep(i, h) with h a hash
//   0..1), by packing the kept matrices and colours to the front: what is out of season costs nothing to draw.
import { seasonOf } from './season.mjs';
export const h1 = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const HOLD = new WeakMap();
export function sift(im, keep) {
  let H = HOLD.get(im);
  if (!H) { H = { n: im.count, m: im.instanceMatrix.array.slice(), c: im.instanceColor?.array.slice(), a: [] };
    for (const [k, at] of Object.entries(im.geometry.attributes)) if (at.isInstancedBufferAttribute) H.a.push([at, at.array.slice()]); HOLD.set(im, H); }
  let n = 0, all = true; const M = im.instanceMatrix.array, C = im.instanceColor?.array;
  for (let i = 0; i < H.n; i++) { if (!(keep === 1 || (keep !== 0 && keep(i, h1(i))))) { all = false; continue; }
    if (n !== i || H.packed) { M.set(H.m.subarray(i * 16, i * 16 + 16), n * 16); if (C) C.set(H.c.subarray(i * 3, i * 3 + 3), n * 3); for (const [at, s] of H.a) at.array.set(s.subarray(i * at.itemSize, (i + 1) * at.itemSize), n * at.itemSize); } n++; }
  if (H.packed || !all) { im.instanceMatrix.needsUpdate = true; if (C) im.instanceColor.needsUpdate = true; for (const [at] of H.a) at.needsUpdate = true; }
  H.packed = !all; im.count = n; im.visible = n > 0; return n;
}
// packed back in full: for whoever reads the matrices by index
export const base = im => HOLD.get(im);
export function makeSeasons(o = {}) {
  const L = [], Z = { S: seasonOf(0), day: 0, sift };
  Z.on = fn => { L.push(fn); fn(Z.S, Z.day); return fn; };
  Z.set = day => { if (day === Z.day && Z.done) return; Z.day = day; Z.S = seasonOf(day); Z.done = true; for (const f of L) f(Z.S, day); o.changed?.(Z.S, day); };
  Z.update = (dt, day) => { if (day !== Z.day) Z.set(day); };
  return Z;
}
