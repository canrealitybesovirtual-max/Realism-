// Per-vertex data the coat shader needs on top of the GLBs: node tools/look/bake.mjs [public/assets/rat]
// Writes look.bin + look.json. For each level of detail, in the GLB's vertex order:
//   lie     Int8 x4           direction the hair lies in (model space, welded across UV seams) and hair length 0..1
//   region  Uint8 x4          ear (thin, lit through), wet nose leather, himalayan points, paws
//   form    Uint8 x4          hollows of the body (128 flat, more = hollow), then for ears: rim 0..1, way from root to tip, angle about the root
//   index   Uint16/32         the triangles that are drawn, run after run: skin, shadow caster, and coat from fine to coarse (level 0 and 1)
// Run again whenever tools/rig/pack.mjs has written new GLBs or textures.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { reducer } from './reduce.mjs';

/** Triangles and slack (metres) of the meshes drawn at each level. The scan has far more than a picture can show: 20k of them stay
 *  within a tenth of a millimetre of all 55k. */
const MESH = [
  {
    skin: [20000, 0.00012],
    shade: [2600, 0.0008],
    fur: [
      [7000, 0.0003],
      [4200, 0.0005],
      [2600, 0.0008],
      [1800, 0.0012],
    ],
  },
  {
    skin: [9000, 0.0003],
    shade: [2600, 0.0008],
    fur: [
      [4200, 0.0005],
      [2600, 0.0008],
      [1800, 0.0012],
    ],
  },
  { skin: [3700, 0.0004], shade: [1800, 0.0016], fur: [] },
];

const dir = path.resolve(process.argv[2] ?? 'public/assets/rat');
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const image = async f => {
  const { data, info } = await sharp(path.join(dir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
};
const flow = await image('flow.webp'),
  masks = await image('masks.webp');
const rig = JSON.parse(fs.readFileSync(path.join(dir, 'rig.json')));
const st = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Bilinear texel, uv with flipY = false. */
function sample(im, u, v, out) {
  const x = u * im.w - 0.5,
    y = v * im.h - 0.5,
    x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  out.fill(0);
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      const X = Math.min(im.w - 1, Math.max(0, x0 + i)),
        Y = Math.min(im.h - 1, Math.max(0, y0 + j)),
        k = (i ? fx : 1 - fx) * (j ? fy : 1 - fy),
        o = (Y * im.w + X) * 4;
      for (let c = 0; c < 4; c++) out[c] += (im.data[o + c] / 255) * k;
    }
  return out;
}

/**
 * How hollow the body is round each vertex: the mean of the skin within reach against its own tangent plane, in units of the reach. Behind
 * the shoulder, before the haunch, at the neck and under the ear it is positive; on the spine, hips and cheeks negative.
 */
function hollows(P, N, I, weld, reach) {
  const n = P.length / 3,
    area = new Float64Array(n),
    grid = new Map(),
    out = new Float64Array(n);
  const cell = (x, y, z) => `${Math.floor(x / reach)},${Math.floor(y / reach)},${Math.floor(z / reach)}`;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    const e = [0, 1, 2].map(k => P[b + k] - P[a + k]),
      f = [0, 1, 2].map(k => P[c + k] - P[a + k]);
    const s = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 6;
    for (const i of [a, b, c]) area[weld[i / 3]] += s;
  }
  for (let i = 0; i < n; i++) {
    if (weld[i] !== i) continue;
    const id = cell(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    if (!grid.has(id)) grid.set(id, []);
    grid.get(id).push(i);
  }
  for (let i = 0; i < n; i++) {
    if (weld[i] !== i) continue;
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
      m = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    let sum = 0,
      all = 0;
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          for (const j of grid.get(cell(p[0] + x * reach, p[1] + y * reach, p[2] + z * reach)) ?? []) {
            const d = [P[j * 3] - p[0], P[j * 3 + 1] - p[1], P[j * 3 + 2] - p[2]],
              far = Math.hypot(...d) / reach;
            if (far >= 1 || N[j * 3] * m[0] + N[j * 3 + 1] * m[1] + N[j * 3 + 2] * m[2] < -0.3) continue;
            const w = (1 - far * far) * area[j];
            sum += (w * (d[0] * m[0] + d[1] * m[1] + d[2] * m[2])) / reach;
            all += w;
          }
        }
    out[i] = sum / all;
  }
  for (let i = 0; i < n; i++) out[i] = out[weld[i]];
  return out;
}

/** Where a point of the ear lies: how near its edge (there the skin bends round sharply), how far from root to tip, and its angle about the root. */
function earPlace(p, root, bend) {
  const x = Math.abs(p[0]) - root[0],
    y = p[1] - root[1],
    z = p[2] - root[2],
    along = Math.min(1, Math.hypot(x, y, z) / 0.0175);
  return [st(0.14, 0.34, -bend) * st(0.3, 0.5, along), along, 0.5 + Math.atan2(z, Math.hypot(x, y)) / 3.1];
}

const chunks = [],
  meta = { note: 'written by tools/look/bake.mjs', levels: [] };
let at = 0;
const put = a => {
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength),
    pad = (4 - (b.length % 4)) % 4,
    o = at;
  chunks.push(b, Buffer.alloc(pad));
  at += b.length + pad;
  return o;
};

for (const level of [0, 1, 2]) {
  const doc = await io.read(path.join(dir, `rat_lod${level}.glb`)),
    node = doc
      .getRoot()
      .listNodes()
      .find(n => n.getName() === 'body');
  const prim = node.getMesh().listPrimitives()[0],
    arr = s => prim.getAttribute(s).getArray(),
    names = node
      .getSkin()
      .listJoints()
      .map(j => j.getName());
  const P = arr('POSITION'),
    N = arr('NORMAL'),
    UV = arr('TEXCOORD_0'),
    J = arr('JOINTS_0'),
    W = arr('WEIGHTS_0'),
    wmax = W instanceof Uint16Array ? 65535 : W instanceof Uint8Array ? 255 : 1;
  const I = prim.getIndices().getArray(),
    n = P.length / 3;
  // dP/du and dP/dv averaged over each vertex's triangles.
  const U = new Float64Array(n * 3),
    V = new Float64Array(n * 3);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    const e = [0, 1, 2].map(k => P[b * 3 + k] - P[a * 3 + k]),
      f = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k]);
    const u1 = UV[b * 2] - UV[a * 2],
      v1 = UV[b * 2 + 1] - UV[a * 2 + 1],
      u2 = UV[c * 2] - UV[a * 2],
      v2 = UV[c * 2 + 1] - UV[a * 2 + 1],
      d = u1 * v2 - u2 * v1;
    if (Math.abs(d) < 1e-14) continue;
    const du = e.map((_, k) => (e[k] * v2 - f[k] * v1) / d),
      dv = e.map((_, k) => (f[k] * u1 - e[k] * u2) / d);
    const area = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]),
      lu = Math.hypot(...du) || 1,
      lv = Math.hypot(...dv) || 1;
    for (const i of [a, b, c])
      for (let k = 0; k < 3; k++) {
        U[i * 3 + k] += (du[k] / lu) * area;
        V[i * 3 + k] += (dv[k] / lv) * area;
      }
  }
  const D = new Float64Array(n * 3),
    len = new Float64Array(n),
    skin = new Float64Array(n),
    s = [0, 0, 0, 0],
    key = new Map(),
    weld = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    sample(flow, UV[i * 2], UV[i * 2 + 1], s);
    const lu = Math.hypot(U[i * 3], U[i * 3 + 1], U[i * 3 + 2]) || 1,
      lv = Math.hypot(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) D[i * 3 + k] = ((2 * s[0] - 1) * U[i * 3 + k]) / lu + ((2 * s[1] - 1) * V[i * 3 + k]) / lv;
    sample(masks, UV[i * 2], UV[i * 2 + 1], s);
    len[i] = s[3];
    skin[i] = s[0];
    const id = `${Math.round(P[i * 3] * 5e4)},${Math.round(P[i * 3 + 1] * 5e4)},${Math.round(P[i * 3 + 2] * 5e4)}`;
    if (!key.has(id)) key.set(id, i);
    weld[i] = key.get(id);
  }
  const near = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = weld[I[t + k]],
        b = weld[I[t + ((k + 1) % 3)]];
      near[a].add(b);
      near[b].add(a);
    }
  // Weld, then smooth the lie a little so neighbouring shells never shear apart.
  const share = (A, size) => {
    const sum = new Float64Array(n * size),
      cnt = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const w = weld[i];
      cnt[w]++;
      for (let k = 0; k < size; k++) sum[w * size + k] += A[i * size + k];
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) A[i * size + k] = sum[weld[i] * size + k] / cnt[weld[i]];
  };
  share(D, 3);
  share(len, 1);
  share(skin, 1);
  for (let pass = 0; pass < (level === 0 ? 3 : 1); pass++) {
    const E = D.slice();
    for (let i = 0; i < n; i++)
      if (weld[i] === i)
        for (let k = 0; k < 3; k++) {
          let q = D[i * 3 + k] * 2;
          for (const o of near[i]) q += D[o * 3 + k];
          E[i * 3 + k] = q / (near[i].size + 2);
        }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) D[i * 3 + k] = E[weld[i] * 3 + k];
  }
  const lie = new Int8Array(n * 4),
    region = new Uint8Array(n * 4),
    form = new Uint8Array(n * 4);
  const hollow = hollows(P, N, I, weld, 0.011),
    bend = hollows(P, N, I, weld, 0.0045),
    root = rig.joints.find(j => j.name === 'ear_l').at;
  const nose = rig.points.nose.at;
  for (let i = 0; i < n; i++) {
    const nn = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]],
      d = [D[i * 3], D[i * 3 + 1], D[i * 3 + 2]],
      k0 = d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2];
    for (let k = 0; k < 3; k++) d[k] -= nn[k] * k0;
    const l = Math.hypot(...d) || 1;
    for (let k = 0; k < 3; k++) lie[i * 4 + k] = Math.round((d[k] / l) * 127);
    lie[i * 4 + 3] = Math.round(Math.min(1, len[i]) * 127);
    let ear = 0,
      paw = 0,
      shin = 0,
      tail = 0;
    for (let k = 0; k < 4; k++) {
      const name = names[J[i * 4 + k]],
        w = W[i * 4 + k] / wmax;
      if (/^ear/.test(name)) ear += w;
      else if (/^(hand|fingers|foot|toes)/.test(name)) paw += w;
      else if (/^(radius|tibia)/.test(name)) shin += w;
      else if (/^tail/.test(name)) tail += w;
    }
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
      toNose = Math.hypot(p[0] - nose[0], p[1] - nose[1], p[2] - nose[2]);
    const low = 1 - st(0.004, 0.03, p[1]);
    const point = Math.max(
      ear,
      1 - st(0.008, 0.042, toNose + Math.max(0, p[1] - 0.035) * 0.5),
      Math.min(1, paw + shin * low),
      1 - st(-0.112, -0.078, p[2]),
    );
    region.set(
      [ear, 1 - st(0.0028, 0.0062, toNose), point, Math.min(1, paw + shin * low * low)].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)),
      i * 4,
    );
    form.set(
      [0.5 + hollow[i] * 1.6, ...earPlace(p, root, bend[i])].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)),
      i * 4,
    );
  }
  const hair = [];
  for (let t = 0; t < I.length; t += 3)
    if (Math.max(len[I[t]], len[I[t + 1]], len[I[t + 2]]) > 0.025 && Math.min(skin[I[t]], skin[I[t + 1]], skin[I[t + 2]]) < 0.9)
      hair.push(I[t], I[t + 1], I[t + 2]);
  const { skin: whole, shade, fur } = MESH[level],
    reduce = await reducer(
      P,
      N,
      J,
      Float64Array.from(W, w => w / wmax),
      rig.joints,
    ),
    runs = [reduce(I, ...whole), reduce(I, ...shade), ...fur.map(f => reduce(hair, ...f))],
    all = runs.flatMap(r => [...r]);
  const L = {
    vertices: n,
    lie: put(lie),
    region: put(region),
    form: put(form),
    index: put(n > 65535 ? new Uint32Array(all) : new Uint16Array(all)),
    runs: runs.map(r => r.length),
  };
  meta.levels.push(L);
  const hist = new Array(10).fill(0);
  for (let i = 0; i < n; i++) hist[Math.min(9, Math.floor(len[i] * 10))]++;
  console.log(
    `lod${level}: ${n} vertices, ${I.length / 3} triangles, ${hair.length / 3} with hair, drawn as ${L.runs.map(r => r / 3).join(' + ')}; length histogram ${hist.join(' ')}`,
  );
}
fs.writeFileSync(path.join(dir, 'look.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(dir, 'look.json'), JSON.stringify(meta));
console.log(`look.bin ${at >> 10} KB`);
