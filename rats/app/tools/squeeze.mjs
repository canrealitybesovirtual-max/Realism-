// Packs the relief pictures harder: node tools/squeeze.mjs <file.ktx2 | file.glb>...
// The encoder puts its UASTC blocks into Zstandard frames at a middling level. The same blocks at the highest level come out 5 to 7 %
// smaller; the game unpacks both alike. Part of tools/rig/pack.mjs and tools/room/pack.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';

const ZSTD = 2;

/** A KTX2 file with the same blocks in tighter frames; one that is packed in another way comes back as it was. */
export function squeezeKtx2(file) {
  if (file.readUInt32LE(44) !== ZSTD) return file;
  // One entry per level (place, length packed, length unpacked), the sharpest first; in the file the smallest comes first.
  const levels = Array.from({ length: Math.max(1, file.readUInt32LE(40)) }, (_, i) => {
    const entry = 80 + i * 24,
      at = Number(file.readBigUInt64LE(entry));
    return { entry, at, packed: file.subarray(at, at + Number(file.readBigUInt64LE(entry + 8))) };
  }).sort((a, b) => a.at - b.at);
  const head = Buffer.from(file.subarray(0, levels[0].at)),
    parts = [head];
  let at = head.length;
  for (const { entry, packed } of levels) {
    const blocks = zstdDecompressSync(packed),
      again = zstdCompressSync(blocks, { pledgedSrcSize: blocks.length, params: { [constants.ZSTD_c_compressionLevel]: 19 } }),
      best = again.length < packed.length ? again : packed;
    head.writeBigUInt64LE(BigInt(at), entry);
    head.writeBigUInt64LE(BigInt(best.length), entry + 8);
    parts.push(best);
    at += best.length;
  }
  return Buffer.concat(parts);
}

/** The same for every picture inside a GLB. */
export function squeezeGlb(file) {
  const cut = 20 + file.readUInt32LE(12),
    gltf = JSON.parse(file.subarray(20, cut)),
    bin = file.subarray(cut + 8),
    pictures = new Set(gltf.images.filter(i => i.mimeType === 'image/ktx2').map(i => gltf.bufferViews[i.bufferView])),
    parts = [];
  // A packed view keeps its place in the extension; the outer one then points into a buffer that is not in the file.
  const views = gltf.bufferViews.map(v => v.extensions?.EXT_meshopt_compression ?? v).filter(v => v.buffer === 0);
  let at = 0;
  for (const v of views.sort((a, b) => (a.byteOffset ?? 0) - (b.byteOffset ?? 0))) {
    const from = v.byteOffset ?? 0;
    let data = bin.subarray(from, from + v.byteLength);
    if (pictures.has(v)) data = squeezeKtx2(data);
    v.byteOffset = at;
    v.byteLength = data.length;
    parts.push(data, Buffer.alloc(-data.length & 3));
    at += data.length + (-data.length & 3);
  }
  gltf.buffers[0].byteLength = at;
  const text = Buffer.from(JSON.stringify(gltf)),
    json = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')]),
    chunk = (type, data) => {
      const head = Buffer.alloc(8, type);
      head.writeUInt32LE(data.length);
      head.write(type, 4, 'latin1');
      return Buffer.concat([head, data]);
    },
    body = Buffer.concat([chunk('JSON', json), chunk('BIN\0', Buffer.concat(parts))]),
    start = Buffer.from(file.subarray(0, 12));
  start.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([start, body]);
}

/** In place; says what it saved. */
export function squeeze(path) {
  const file = readFileSync(path),
    out = path.endsWith('.glb') ? squeezeGlb(file) : squeezeKtx2(file);
  if (out.length >= file.length) return;
  writeFileSync(path, out);
  console.log(`${path}: ${file.length >> 10} -> ${out.length >> 10} KB`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.argv.slice(2).forEach(squeeze);
