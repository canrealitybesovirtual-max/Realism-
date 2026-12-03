// Encode the prop textures (models/ph/*.jpg|png and the half-size models/ph/q/) to KTX2 (Basis ETC1S, mipmaps) next to
// them: the GPU keeps them compressed (ASTC / ETC2 on Quest, BC on PC), about 4-6x less memory than RGBA8, so the Quest
// can use full size. The JPEG / PNG copies stay as the fallback (no KTX2 support, ?ktx2=off).
// Needs ktx2-encoder 0.6 and sharp: `npm i ktx2-encoder sharp` somewhere, then
//   KTX_MODULES=<that>/node_modules node tools/ktx2_props.mjs [worker i] [workers n]
// Only files whose .ktx2 is missing or older are encoded.
import fs from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
const MODS = process.env.KTX_MODULES || 'node_modules';
const { encodeToKTX2 } = await import(pathToFileURL(join(MODS, 'ktx2-encoder/dist/node/index.js')).href);
const sharp = createRequire(join(MODS, 'x.js'))('sharp');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'models', 'ph');
const [wi = 0, wn = 1] = process.argv.slice(2).map(Number);
const dec = async b => { const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
const files = [];
for (const d of [ROOT, join(ROOT, 'q')]) for (const f of fs.readdirSync(d).sort()) if (/\.(jpg|png)$/.test(f)) files.push(join(d, f));
const log = console.log; let n = 0;
for (let i = wi; i < files.length; i += wn) {
  const f = files[i], out = f.replace(/\.(jpg|png)$/, '.ktx2');
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(f).mtimeMs) continue;
  const kind = f.match(/_(\w)\.(jpg|png)$/)?.[1] || 'd';   // _d base colour (sRGB), _n normal, _a ARM, _e emissive
  const o = kind === 'n' ? { isNormalMap: true, qualityLevel: 230 } : { qualityLevel: 200, isSetKTX2SRGBTransferFunc: kind === 'd' || kind === 'e' };
  console.log = () => {};                                // the encoder prints every slice
  const k = await encodeToKTX2(fs.readFileSync(f), Object.assign({ isUASTC: false, compressionLevel: 2, generateMipmap: true, imageDecoder: dec }, o));
  console.log = log; fs.writeFileSync(out, k); n++;
}
log('worker', wi, 'encoded', n);
