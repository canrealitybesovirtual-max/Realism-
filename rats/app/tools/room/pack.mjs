// Step 3c: compress <work>/pack/room.glb -> public/assets/room/room.glb (KTX2 textures, meshopt geometry).
// Build tools are not part of the game: install them anywhere and point NODE_TOOLS at that folder:
//   npm i ktx2-encoder @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp
//   NODE_TOOLS=/path/to/folder node tools/room/pack.mjs <work dir>
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { squeeze } from '../squeeze.mjs';
const tools = resolve(process.env.NODE_TOOLS), here = dirname(fileURLToPath(import.meta.url)), work = process.argv[2];
const req = createRequire(tools + '/'), imp = async n => import(pathToFileURL(req.resolve(n)).href);
const esm = async (n, f) => import(pathToFileURL(resolve(tools, 'node_modules', n, f)).href);   // packages without a CommonJS entry
const { NodeIO } = await imp('@gltf-transform/core'), ext = await imp('@gltf-transform/extensions'), fn = await imp('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptSimplifier } = await imp('meshoptimizer'), { encodeToKTX2 } = await esm('ktx2-encoder', 'dist/node/index.js'), sharp = (await imp('sharp')).default;
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ext.ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(`${work}/pack/room.glb`);

// name -> longest side, kind. Relief needs UASTC; colour and roughness survive ETC1S.
const SIZE = { floor_b: 1024, floor_n: 1024, floor_r: 512, linen_b: 512, linen_n: 512, velvet_n: 512, wood_b: 1024, wood_r: 512, marble_b: 1024, rug_b: 512, rug_n: 512, table_b: 1024, table_n: 1024, table_r: 1024, print_b: 1024, laptop_b: 2048, laptop_n: 1024, laptop_r: 1024 };
const imageDecoder = async b => { const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
for (const t of doc.getRoot().listTextures()) {
  const n = t.getName(), s = SIZE[n]; if (!s) throw new Error('no size for ' + n);
  const normal = n.endsWith('_n'), rough = n.endsWith('_r');
  const png = await sharp(t.getImage()).resize({ width: s, height: s, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  // Encoding is slow; unchanged pictures come from the work folder.
  const kept = `${work}/pack/${n}_${createHash('sha1').update(png).digest('hex').slice(0, 12)}.ktx2`;
  const out = existsSync(kept) ? new Uint8Array(readFileSync(kept)) : await encodeToKTX2(new Uint8Array(png), { isUASTC: normal, generateMipmap: true, isPerceptual: !normal && !rough, isSetKTX2SRGBTransferFunc: !normal && !rough, isNormalMap: normal,
    ...(normal ? { needSupercompression: true, uastcLDRQualityLevel: 2, enableRDO: true, rdoQualityLevel: 1.5 } : { qualityLevel: 220, compressionLevel: 3 }), imageDecoder });
  writeFileSync(kept, out); t.setImage(out).setMimeType('image/ktx2');
  console.log(n, s, normal ? 'uastc' : 'etc1s', (out.length / 1024).toFixed(0) + ' KB');
}
doc.createExtension(ext.KHRTextureBasisu).setRequired(true);
await doc.transform(fn.prune({ keepAttributes: true, keepLeaves: true }),
  fn.meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 16, quantizeColor: 8, quantizationVolume: 'mesh' }));
// Cloth, plaster and gold hold most of the triangles. A second, sparser set over the same points follows the full one in the index:
// mirrors, shadows and weak devices draw that (render/room.ts). Share of the triangles to keep at least, how far a point may move (as a share of
// the piece's size), and how far a normal, a place in the light map and one in the cloth's own picture may.
const SPARSE = { linen: [.25, 1.2e-3], sheet: [.2, 1.6e-3], moulding: [.3, 2.2e-4], metal: [.4, 6e-5] }, TURN = { NORMAL: .3, TEXCOORD_1: .0008, TEXCOORD_0: .02 };
for (const mesh of doc.getRoot().listMeshes()) {
  const want = SPARSE[mesh.getName()] ?? SPARSE[mesh.listPrimitives()[0].getMaterial()?.getName()]; if (!want) continue;
  const [prim] = mesh.listPrimitives(), index = prim.getIndices(), full = new Uint32Array(index.getArray()), at = prim.getAttribute('POSITION'), n = at.getCount();
  const place = new Float32Array(n * 3), rest = Object.keys(TURN).filter(k => prim.getAttribute(k)).map(k => [prim.getAttribute(k), want[1] / TURN[k]]), wide = rest.reduce((a, [r]) => a + r.getElementSize(), 0), side = new Float32Array(n * wide), e = [];
  for (let i = 0; i < n; i++) {
    at.getElement(i, e); place.set(e.slice(0, 3), i * 3); let o = i * wide;
    for (const [r] of rest) { r.getElement(i, e); for (let c = 0; c < r.getElementSize(); c++) side[o++] = e[c]; }
  }
  // Points that meet another at the same place but lie elsewhere in the light map: those borders must stay (2 = protect), or a triangle
  // reaches over the gap between two pieces of the map and draws a black slit.
  const lit = prim.getAttribute('TEXCOORD_1'), met = new Map(), keep = new Uint8Array(n), apart = (i, j) => { const u = lit.getElement(i, []), v = lit.getElement(j, []); return Math.hypot(u[0] - v[0], u[1] - v[1]) > 1e-4; };
  for (let i = 0; lit && i < n; i++) { const k = place.subarray(i * 3, i * 3 + 3).join(), j = met.get(k); if (j === undefined) met.set(k, i); else if (apart(i, j)) keep[i] = keep[j] = 2; }
  const weight = rest.flatMap(([r, w]) => Array(r.getElementSize()).fill(w));
  const [sparse, error] = MeshoptSimplifier.simplifyWithAttributes(full, place, 3, side, wide, weight, keep, Math.floor(full.length * want[0] / 3) * 3, want[1], ['Permissive', 'Prune']);
  const both = new (n > 65535 ? Uint32Array : Uint16Array)(full.length + sparse.length); both.set(full); both.set(sparse, full.length);
  index.setArray(both); prim.setExtras({ full: full.length });
  console.log(mesh.getName(), full.length / 3, '->', sparse.length / 3, 'triangles, error', error.toExponential(1));
}
const dst = resolve(here, '../../public/assets/room');
await io.write(`${dst}/room.glb`, doc);
squeeze(`${dst}/room.glb`);
await import('../transcoder.mjs');      // the texture transcoder, changed to run without 'unsafe-eval'
console.log('room.glb', (statSync(`${dst}/room.glb`).size / 1048576).toFixed(2), 'MB');
