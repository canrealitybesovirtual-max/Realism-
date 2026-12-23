// Step 3c: compress <work>/pack/room.glb -> public/assets/room/room.glb (KTX2 textures, meshopt geometry).
// Build tools are not part of the game: install them anywhere and point NODE_TOOLS at that folder:
//   npm i ktx2-encoder @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp
//   NODE_TOOLS=/path/to/folder node tools/room/pack.mjs <work dir>
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const tools = resolve(process.env.NODE_TOOLS), here = dirname(fileURLToPath(import.meta.url)), work = process.argv[2];
const req = createRequire(tools + '/'), imp = async n => import(pathToFileURL(req.resolve(n)).href);
const esm = async (n, f) => import(pathToFileURL(resolve(tools, 'node_modules', n, f)).href);   // packages without a CommonJS entry
const { NodeIO } = await imp('@gltf-transform/core'), ext = await imp('@gltf-transform/extensions'), fn = await imp('@gltf-transform/functions');
const { MeshoptEncoder } = await imp('meshoptimizer'), { encodeToKTX2 } = await esm('ktx2-encoder', 'dist/node/index.js'), sharp = (await imp('sharp')).default;
await MeshoptEncoder.ready;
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
const dst = resolve(here, '../../public/assets/room'); mkdirSync(`${dst}/basis`, { recursive: true });
await io.write(`${dst}/room.glb`, doc);
for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) copyFileSync(resolve(here, '../../node_modules/three/examples/jsm/libs/basis', f), `${dst}/basis/${f}`);
console.log('room.glb', (statSync(`${dst}/room.glb`).size / 1048576).toFixed(2), 'MB');
