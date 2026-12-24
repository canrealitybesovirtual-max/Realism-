// Icons for the Home Screen, the Dock and the tab, cut from a picture taken in the game: Pip beside the wheel, evening, high quality.
//   node tools/icons.mjs
// tools/icon.webp was made with tools/play.mjs: g.near('r12', 0.3, 0.28, 0.1, 17) at 1024 x 1024.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const here = f => fileURLToPath(new URL(f, import.meta.url)),
  N = 832;
mkdirSync(here('../public/icons'), { recursive: true });
// The eyes and nose in the middle: some phones cut a circle out of it. The night of the start screen closes in from the edges.
const night = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}"><defs><radialGradient id="g" cx=".5" cy=".46" r=".74">
  <stop offset=".56" stop-color="#1d1930" stop-opacity="0"/><stop offset="1" stop-color="#1d1930" stop-opacity=".62"/></radialGradient></defs>
  <rect width="${N}" height="${N}" fill="url(#g)"/></svg>`);
const face = await sharp(here('icon.webp'))
  .extract({ left: 10, top: 34, width: N, height: N })
  .modulate({ brightness: 1.32, saturation: 1.12 })
  .composite([{ input: night }])
  .png()
  .toBuffer();
for (const n of [64, 180, 192, 512])
  await sharp(face)
    .resize(n, n, { kernel: 'lanczos3' })
    .sharpen({ sigma: 0.5 })
    .png({ palette: n > 200, quality: 92, effort: 10 })
    .toFile(here(`../public/icons/${n}.png`));
