// CPU-skinned preview of library clips on the auto-rigged driver: node skinprev.mjs out.png "Clip@t,Clip@t" view
import * as THREE from '../../node_modules/three/build/three.module.js';
import { render } from './raster.mjs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
const R = await import('../rig_driver.mjs');
const { buildSkeleton, libClip, JOI, WEI, V, N, idxA } = R;
const io = new NodeIO(); const src = await io.read('../../assets-src/owner/driver/source/model.glb');
const p = src.getRoot().listMeshes()[0].listPrimitives()[0];
const uv = p.getAttribute('TEXCOORD_0').getArray();
const { data: td, info } = await sharp(p.getMaterial().getBaseColorTexture().getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const tex = { data: td, w: info.width, h: info.height };
export async function frame(clipName, t, poseFn) {
  const { root, skeleton, bones } = buildSkeleton();
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(V, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(JOI, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(WEI, 4));
  const mesh = new THREE.SkinnedMesh(geo); root.add(mesh); mesh.bind(skeleton);
  if (clipName) { const mixer = new THREE.AnimationMixer(root); mixer.clipAction(libClip(clipName)).play(); mixer.update(t); }
  if (poseFn) poseFn(bones, root);
  root.updateMatrixWorld(true);
  const out = new Float32Array(N * 3), v = new THREE.Vector3();
  for (let i = 0; i < N; i++) { v.fromArray(V, i * 3); mesh.applyBoneTransform(i, v); v.toArray(out, i * 3); }
  const tris = [];
  for (let f = 0; f < idxA.length; f += 3) { const id = [idxA[f], idxA[f + 1], idxA[f + 2]]; tris.push({ p: id.map(i => [out[i * 3], out[i * 3 + 1], out[i * 3 + 2]]), uv: id.map(i => [uv[i * 2], uv[i * 2 + 1]]), tex, col: [1, 1, 1, 1] }); }
  return { tris, bones };
}
if (process.argv[1].endsWith('skinprev.mjs')) {
  const list = process.argv[3].split(','), views = (process.argv[4] || 'front').split(','), size = +(process.argv[5] || 360);
  const imgs = [];
  for (const it of list) { const [c, t] = it.split('@'); const { tris } = await frame(c === 'rest' ? null : c, +(t || 0)); for (const vw of views) imgs.push(await render(tris, { view: vw, size }).png().toBuffer()); }
  const cols = Math.min(imgs.length, 6), rows = Math.ceil(imgs.length / cols);
  await sharp({ create: { width: cols * size, height: rows * size, channels: 3, background: '#000' } }).composite(imgs.map((b, i) => ({ input: b, left: (i % cols) * size, top: Math.floor(i / cols) * size }))).png().toFile(process.argv[2]);
}
