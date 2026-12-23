// Thins the cage's tiny over-detailed parts (corner clips, handle). Run after pack_cage.py: node tools/cage/simplify_cage.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready;
const path = new URL('../../public/assets/cage/cage.glb', import.meta.url),
  f = readFileSync(path),
  n = f.readUInt32LE(12),
  j = JSON.parse(f.subarray(20, 20 + n)),
  bin = f.subarray(28 + n);
const KEEP = { tray: 1, handle: 0.5, clips: 0.15 };
const view = i => {
  const a = j.accessors[i],
    v = j.bufferViews[a.bufferView],
    b = bin.buffer.slice(bin.byteOffset + v.byteOffset, bin.byteOffset + v.byteOffset + v.byteLength);
  return a.componentType === 5126 ? new Float32Array(b) : new Uint16Array(b);
};
const chunks = [],
  views = [],
  acc = [];
let at = 0,
  tris = 0;
const push = (d, type, comp, target) => {
  const b = Buffer.from(d.buffer, d.byteOffset, d.byteLength),
    pad = (4 - (at % 4)) % 4;
  chunks.push(Buffer.alloc(pad));
  at += pad;
  views.push({ buffer: 0, byteOffset: at, byteLength: b.length, target });
  chunks.push(b);
  at += b.length;
  const k = type === 'VEC3' ? 3 : 1,
    a = { bufferView: views.length - 1, componentType: comp, count: d.length / k, type };
  if (type === 'VEC3') {
    a.min = [0, 1, 2].map(c => {
      let m = Infinity;
      for (let i = c; i < d.length; i += 3) m = Math.min(m, d[i]);
      return m;
    });
    a.max = [0, 1, 2].map(c => {
      let m = -Infinity;
      for (let i = c; i < d.length; i += 3) m = Math.max(m, d[i]);
      return m;
    });
  }
  acc.push(a);
  return acc.length - 1;
};
for (const m of j.meshes) {
  const p = m.primitives[0],
    P = view(p.attributes.POSITION),
    N = view(p.attributes.NORMAL),
    I = new Uint32Array(view(p.indices)),
    k = KEEP[m.name];
  const [out, err] =
    k === 1
      ? [I, 0]
      : S.simplifyWithAttributes(I, P, 3, N, 3, [0.25, 0.25, 0.25], null, Math.floor((I.length * k) / 3) * 3, 0.02, [
          'Permissive',
          'Prune',
        ]);
  const map = new Map(),
    idx = new Uint16Array(out.length),
    pp = [],
    nn = [];
  out.forEach((v, i) => {
    let q = map.get(v);
    if (q === undefined) {
      q = map.size;
      map.set(v, q);
      pp.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      nn.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
    }
    idx[i] = q;
  });
  m.primitives = [
    {
      attributes: { POSITION: push(new Float32Array(pp), 'VEC3', 5126, 34962), NORMAL: push(new Float32Array(nn), 'VEC3', 5126, 34962) },
      indices: push(idx, 'SCALAR', 5123, 34963),
    },
  ];
  tris += out.length / 3;
  console.log(m.name, I.length / 3, '->', out.length / 3, 'error', err.toFixed(4));
}
j.bufferViews = views;
j.accessors = acc;
let blob = Buffer.concat(chunks);
blob = Buffer.concat([blob, Buffer.alloc((4 - (blob.length % 4)) % 4)]);
j.buffers = [{ byteLength: blob.length }];
let js = Buffer.from(JSON.stringify(j));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
const h = Buffer.alloc(20),
  c = Buffer.alloc(8);
h.writeUInt32LE(0x46546c67, 0);
h.writeUInt32LE(2, 4);
h.writeUInt32LE(28 + js.length + blob.length, 8);
h.writeUInt32LE(js.length, 12);
h.writeUInt32LE(0x4e4f534a, 16);
c.writeUInt32LE(blob.length, 0);
c.writeUInt32LE(0x004e4942, 4);
writeFileSync(path, Buffer.concat([h, js, c, blob]));
console.log(tris, 'triangles', 28 + js.length + blob.length, 'bytes');
