// Rat body build, step 2 of 2: node tools/rig/pack.mjs <work dir> <out dir> [--ktx]   (KTX2 takes several minutes)
// Simplifies the skin for the lower levels, assembles skinned GLBs whose joints rest unrotated, and encodes the textures.
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';
import { squeezeKtx2 } from '../squeeze.mjs';

const [work, out] = process.argv.slice(2, 4).map(p => path.resolve(p));
fs.mkdirSync(out, { recursive: true });
const info = JSON.parse(fs.readFileSync(path.join(work, 'parts.json')));
const raw = fs.readFileSync(path.join(work, 'parts.bin'));
const KIND = { f32: Float32Array, u32: Uint32Array, u8: Uint8Array };
const get = name => {
  const a = info.arrays[name];
  if (!a) return null;
  const T = KIND[a.type], bytes = raw.subarray(a.at, a.at + a.n * T.BYTES_PER_ELEMENT);
  return new T(Uint8Array.from(bytes).buffer);
};
const TARGETS = [0, 12600, 3500];
const MATERIAL = {
  body: { name: 'fur', base: [.16, .11, .075, 1], rough: .85 }, eyes: { name: 'eye', base: [.012, .009, .008, 1], rough: .06 },
  mouth: { name: 'mouth', base: [1, 1, 1, 1], rough: .38 }, whiskers: { name: 'whisker', base: [.75, .72, .68, 1], rough: .5 },
};

/** One mesh part as named streams: { count, streams: { POSITION: {data, size}, ... }, index }. */
function part(name, morphs) {
  const s = { POSITION: [get(`${name}.position`), 3], NORMAL: [get(`${name}.normal`), 3], JOINTS_0: [get(`${name}.joints`), 4], WEIGHTS_0: [get(`${name}.weights`), 4] };
  const uv = get(`${name}.uv`), color = get(`${name}.color`), strand = get(`${name}.strand`);
  if (uv) s.TEXCOORD_0 = [uv, 2];
  if (color) s.COLOR_0 = [color, 3];
  if (strand) s._STRAND = [strand, 2];
  for (const m of morphs) { s[`${m}|POSITION`] = [get(`${name}.${m}.position`), 3]; s[`${m}|NORMAL`] = [get(`${name}.${m}.normal`), 3]; }
  return { count: s.POSITION[0].length / 3, streams: s, index: get(`${name}.index`) };
}

/** Keep only the vertices the index uses, in cache-friendly order. */
function compact(p) {
  const [remap, unique] = MeshoptEncoder.reorderMesh(p.index, true, true);
  const streams = {};
  for (const [k, [data, size]] of Object.entries(p.streams)) {
    const d = new data.constructor(unique * size);
    for (let i = 0; i < p.count; i++) if (remap[i] !== 0xffffffff) for (let c = 0; c < size; c++) d[remap[i] * size + c] = data[i * size + c];
    streams[k] = [d, size];
  }
  return { count: unique, streams, index: p.index };
}

function simplify(p, target, lock) {
  const n = p.count, uv = p.streams.TEXCOORD_0[0], nor = p.streams.NORMAL[0], w = p.streams.WEIGHTS_0[0], pos = p.streams.POSITION[0];
  const attr = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) attr.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1], w[i * 4]], i * 6);
  const [index, error] = MeshoptSimplifier.simplifyWithAttributes(p.index, pos, 3, attr, 6, [.35, .35, .35, 1.2, 1.2, .12], lock, target * 3, 1, ['Permissive'].slice(target > 5000 ? 1 : 0));
  console.log(`  simplified to ${index.length / 3} triangles, error ${error.toFixed(5)}`);
  return { ...p, index };
}

/** Lids share the skin's rim vertices, so they are linked in before the vertices are renumbered. */
function withLids(p, level, morphs) {
  const lids = part(`lids${level}`, morphs), link = get(`lids${level}.link`);
  const index = new Uint32Array(p.index.length + link.length);
  index.set(p.index);
  link.forEach((v, i) => { index[p.index.length + i] = v < 2 ** 20 ? 2 ** 20 - 1 - v : v - 2 ** 20 + p.count; });
  const streams = {};
  for (const [k, [a, size]] of Object.entries(p.streams)) {
    const b = lids.streams[k][0], d = new a.constructor(a.length + b.length);
    d.set(a); d.set(b, a.length); streams[k] = [d, size];
  }
  return { count: p.count + lids.count, streams, index };
}

// Fewer mantissa bits (8 um, 1/512, 1/8192 of a texture) leave the floats exact enough and let meshopt squeeze them.
const step = (d, s) => Float32Array.from(d, v => Math.round(v * s) / s);
const GRID = { POSITION: 131072, NORMAL: 512, TEXCOORD_0: 16384, COLOR_0: 512, _STRAND: 1024 };

function build(level) {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('rat');
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const bones = info.joints.map(j => doc.createNode(j.name));
  info.joints.forEach((j, i) => {
    const up = j.parent < 0 ? [0, 0, 0] : info.joints[j.parent].at;
    bones[i].setTranslation(j.at.map((v, k) => v - up[k]));
    if (j.parent >= 0) bones[j.parent].addChild(bones[i]); else scene.addChild(bones[i]);
  });
  const ibm = new Float32Array(bones.length * 16);
  info.joints.forEach((j, i) => ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.at[0], -j.at[1], -j.at[2], 1], i * 16));
  const skin = doc.createSkin('rat').setSkeleton(bones[0]).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer));
  bones.forEach(b => skin.addJoint(b));

  let tris = 0;
  for (const kind of ['body', 'eyes', 'mouth', 'whiskers']) {
    const morphs = kind === 'mouth' ? [...info.morphs, 'lick'] : info.morphs;
    let p = part(kind === 'body' ? 'body' : `${kind}${level}`, morphs);
    if (kind === 'body') {
      if (TARGETS[level]) p = simplify(p, TARGETS[level], get('body.lock'));
      p = withLids(p, level, morphs);
    }
    p = compact(p); tris += p.index.length / 3;
    const acc = (d, size, key) => doc.createAccessor().setType(size === 4 ? 'VEC4' : size === 3 ? 'VEC3' : 'VEC2').setArray(GRID[key] ? step(d, GRID[key]) : d).setBuffer(buffer);
    const prim = doc.createPrimitive().setIndices(doc.createAccessor().setType('SCALAR').setArray(p.count < 65535 ? new Uint16Array(p.index) : p.index).setBuffer(buffer));
    for (const [k, [d, size]] of Object.entries(p.streams)) {
      if (k.includes('|')) continue;
      if (k === 'WEIGHTS_0') prim.setAttribute(k, doc.createAccessor().setType('VEC4').setArray(weights16(d)).setNormalized(true).setBuffer(buffer));
      else prim.setAttribute(k, acc(d, size, k));
    }
    for (const m of morphs) {
      const t = doc.createPrimitiveTarget(m);
      for (const a of ['POSITION', 'NORMAL']) t.setAttribute(a, acc(p.streams[`${m}|${a}`][0], 3, a));
      prim.addTarget(t);
    }
    const look = MATERIAL[kind];
    prim.setMaterial(doc.createMaterial(look.name).setBaseColorFactor(look.base).setRoughnessFactor(look.rough).setMetallicFactor(0).setDoubleSided(kind === 'whiskers'));
    const mesh = doc.createMesh(kind).addPrimitive(prim).setWeights(morphs.map(() => 0)).setExtras({ targetNames: morphs });
    scene.addChild(doc.createNode(kind).setMesh(mesh).setSkin(skin));
    console.log(`lod${level} ${kind}: ${p.count} vertices, ${p.index.length / 3} triangles`);
  }
  console.log(`lod${level} total ${tris} triangles`);
  return doc;
}

/** 16-bit weights that sum to exactly one. */
function weights16(w) {
  const d = new Uint16Array(w.length);
  for (let i = 0; i < w.length; i += 4) {
    let sum = 0, top = 0;
    for (let k = 0; k < 4; k++) { d[i + k] = Math.round(w[i + k] * 65535); sum += d[i + k]; if (w[i + k] > w[i + top]) top = k; }
    d[i + top] += 65535 - sum;
  }
  return d;
}

await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const level of [0, 1, 2]) fs.writeFileSync(path.join(out, `rat_lod${level}.glb`), await io.writeBinary(build(level)));
fs.copyFileSync(path.join(work, 'rig.json'), path.join(out, 'rig.json'));

const decode = async b => { const { data, info: i } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: i.width, height: i.height }; };
for (const [name, o] of Object.entries({ detail: { quality: 82 }, normal: { quality: 88 }, orm: { quality: 80 }, masks: { lossless: true }, flow: { nearLossless: true, quality: 60 } })) {
  const src = path.join(work, `${name}.png`);
  fs.writeFileSync(path.join(out, `${name}.webp`), await sharp(src).webp({ ...o, effort: 6, smartSubsample: true, exact: true }).toBuffer());
  if (!process.argv.includes('--ktx')) continue;
  // colour-space-free data: UASTC where error shows (normal, masks, flow), ETC1S for the rest
  const uastc = name === 'normal' || name === 'masks' || name === 'flow';
  const ktx = squeezeKtx2(Buffer.from(await encodeToKTX2(new Uint8Array(fs.readFileSync(src)), {
    isUASTC: uastc, generateMipmap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false, needSupercompression: uastc,
    isNormalMap: name === 'normal', qualityLevel: 200, compressionLevel: 2, enableRDO: uastc, rdoQualityLevel: 1.5, uastcLDRQualityLevel: 1, imageDecoder: decode,
  })));
  fs.writeFileSync(path.join(out, `${name}.ktx2`), ktx);
  console.log(name, 'webp', fs.statSync(path.join(out, `${name}.webp`)).size >> 10, 'KB, ktx2', ktx.length >> 10, 'KB');
}
