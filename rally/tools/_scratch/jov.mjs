import { loadTris, render, dots, line } from './raster.mjs';
import sharp from 'sharp'; import { readFileSync } from 'node:fs';
const J = JSON.parse(readFileSync('joints.json')); const S = 0.9010244812371779;
let tris = await loadTris('../../assets-src/owner/driver/source/model.glb');
let mn = Infinity; for (const t of tris) for (const p of t.p) mn = Math.min(mn, p[1]);
tris = tris.map(t => ({ ...t, p: t.p.map(p => [p[0] * S, (p[1] - mn) * S, p[2] * S]) }));
const filt = process.argv[3] ? eval(process.argv[3]) : () => true;
const tt = tris.filter(t => t.p.every(filt));
const parents = {}; // rebuild parent map from names
const names = Object.keys(J);
const par = n => { const b = n.replace('mixamorig:', ''); const m = b.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/); if (m) return m[3] === '1' ? `mixamorig:${m[1]}Hand` : `mixamorig:${m[1]}Hand${m[2]}${m[3] - 1}`;
  const map = { Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck', HeadTop_End: 'Head', LeftShoulder: 'Spine2', RightShoulder: 'Spine2', LeftArm: 'LeftShoulder', RightArm: 'RightShoulder', LeftForeArm: 'LeftArm', RightForeArm: 'RightArm', LeftHand: 'LeftForeArm', RightHand: 'RightForeArm', LeftUpLeg: 'Hips', RightUpLeg: 'Hips', LeftLeg: 'LeftUpLeg', RightLeg: 'RightUpLeg', LeftFoot: 'LeftLeg', RightFoot: 'RightLeg', LeftToeBase: 'LeftFoot', RightToeBase: 'RightFoot', LeftToe_End: 'LeftToeBase', RightToe_End: 'RightToeBase' }; return map[b] ? 'mixamorig:' + map[b] : null; };
const out = [];
for (const v of (process.argv[4] || 'front,side,top').split(',')) { const r = render(tt, { view: v, size: 600 });
  for (const n of names) { const p = par(n); if (p && J[p] && filt(J[n])) line(r, J[p], J[n], [255, 255, 0]); }
  dots(r, names.filter(n => filt(J[n])).map(n => J[n]), [255, 40, 40], 3);
  out.push(await sharp(r.raw, { raw: { width: 600, height: 600, channels: 3 } }).png().toBuffer()); }
await sharp({ create: { width: 600 * out.length, height: 600, channels: 3, background: '#000' } }).composite(out.map((b, i) => ({ input: b, left: i * 600, top: 0 }))).png().toFile(process.argv[2]);
