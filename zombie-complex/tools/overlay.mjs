// Draw a level from levels.mjs over its rectified scan (SVG over PNG) for checking the trace.
// node overlay.mjs <rect dir> <key>  -> <dir>/<key>_check.svg
import { FLOORS, CORE, doorsOf, W } from '../levels.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
const [dir, key] = process.argv.slice(2), F = FLOORS.find(f => f.key === key);
const LO = -1.5, PPM = 20, S = 30, N = 970;
const png = readFileSync(`${dir}/${key}_rect.png`).toString('base64');
const p = m => ((m - LO) * S).toFixed(1);
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${N / PPM * S}" height="${N / PPM * S}"><image href="data:image/png;base64,${png}" width="${N / PPM * S}" height="${N / PPM * S}" opacity="0.55"/>`;
const O = F.out || { corr: [], rooms: [] };
for (const c of [...F.corr, ...O.corr]) s += `<rect x="${p(c[0])}" y="${p(c[1])}" width="${c[2] * S}" height="${c[3] * S}" fill="#4aa3ff" fill-opacity=".18" stroke="#1d6fd0" stroke-width="2"/>`;
for (const r of [...F.rooms, ...O.rooms, ...CORE.stairs, CORE.lift]) {
  s += `<rect x="${p(r.x)}" y="${p(r.y)}" width="${r.w * S}" height="${r.h * S}" fill="${r.t === 'stair' ? '#f0c040' : '#ff6a3d'}" fill-opacity=".12" stroke="#d0301a" stroke-width="2"/>`;
  s += `<text x="${p(r.x + r.w / 2)}" y="${p(r.y + r.h / 2)}" font-size="13" text-anchor="middle" fill="#900" font-family="sans-serif">${r.n.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`;
  for (const d of doorsOf(r)) s += `<circle cx="${p(d.x)}" cy="${p(d.y)}" r="${d.dbl ? 9 : 6}" fill="${d.lock ? '#c00' : '#0a0'}"/>`;
}
writeFileSync(`${dir}/${key}_check.svg`, s + '</svg>');
