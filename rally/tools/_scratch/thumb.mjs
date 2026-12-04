import * as THREE from '../../node_modules/three/build/three.module.js';
import { render } from './raster.mjs';
import sharp from 'sharp';
import { frame } from './skinprev.mjs';
const imgs = [];
for (const [ax, sg] of [['x', 1], ['x', -1], ['y', 1], ['y', -1], ['z', 1], ['z', -1]]) {
  const axis = new THREE.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0);
  const { tris } = await frame(null, 0, (bones) => { for (let j = 1; j <= 3; j++) bones.get('mixamorig:LeftHandThumb' + j).quaternion.setFromAxisAngle(axis, sg * 0.7); });
  const t = tris.filter(t => t.p.every(p => p[0] > 0.6));
  imgs.push(await render(t, { view: 'top', size: 300 }).png().toBuffer(), await render(t, { view: 'front', size: 300 }).png().toBuffer());
}
await sharp({ create: { width: 1800, height: 600, channels: 3, background: '#000' } }).composite(imgs.map((b, i) => ({ input: b, left: Math.floor(i / 2) * 300, top: (i % 2) * 300 }))).png().toFile(process.argv[2]);
