import * as THREE from '../../node_modules/three/build/three.module.js';
import { render, dots, line } from './raster.mjs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
const R = await import('../rig_driver.mjs');
const { V, N, idxA, poses, POSE_REF } = R;
const io = new NodeIO(); const src = await io.read('../../assets-src/owner/driver/source/model.glb');
const p = src.getRoot().listMeshes()[0].listPrimitives()[0]; const uv = p.getAttribute('TEXCOORD_0').getArray();
const { data: td, info } = await sharp(p.getMaterial().getBaseColorTexture().getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const tex = { data: td, w: info.width, h: info.height };
const views = (process.argv[3] || 'front,side,iso').split(','), size = +(process.argv[4] || 450), filt = process.argv[5] ? eval(process.argv[5]) : null;
const imgs = [];
for (const name of ['Drive', 'CoDriver']) {
  const sk = poses[name](); sk.root.updateMatrixWorld(true);
  const out = new Float32Array(N * 3), v = new THREE.Vector3();
  for (let i = 0; i < N; i++) { v.fromArray(V, i * 3); sk.mesh.applyBoneTransform(i, v); v.toArray(out, i * 3); }
  const tris = [];
  for (let f = 0; f < idxA.length; f += 3) { const id = [idxA[f], idxA[f + 1], idxA[f + 2]]; const t = { p: id.map(i => [out[i * 3], out[i * 3 + 1], out[i * 3 + 2]]), uv: id.map(i => [uv[i * 2], uv[i * 2 + 1]]), tex, col: [1, 1, 1, 1] }; if (!filt || t.p.every(filt)) tris.push(t); }
  // reference props as triangles: seat plane, wheel ring / book
  const ref = POSE_REF[name];
  const grey = { tex: null, uv: null, col: [0.35, 0.35, 0.38, 1] };
  const quad = (a, b, c, d, col) => { tris.push({ ...grey, col, p: [a, b, c] }, { ...grey, col, p: [a, c, d] }); };
  if (!filt) quad([-0.25, -0.005, -0.25], [0.25, -0.005, -0.25], [0.25, -0.005, 0.25], [-0.25, -0.005, 0.25], [0.2, 0.2, 0.22, 1]);
  if (ref.wheelCenter) { const c = new THREE.Vector3(...ref.wheelCenter), t = ref.wheelTilt, u = new THREE.Vector3(0, Math.cos(t), -Math.sin(t)), x = new THREE.Vector3(1, 0, 0);
    for (let k = 0; k < 40; k++) { const a0 = k / 40 * Math.PI * 2, a1 = (k + 1) / 40 * Math.PI * 2; const P = (a, r) => c.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(u, Math.sin(a) * r).toArray(); quad(P(a0, ref.wheelRadius - 0.012), P(a1, ref.wheelRadius - 0.012), P(a1, ref.wheelRadius + 0.012), P(a0, ref.wheelRadius + 0.012), [0.1, 0.1, 0.1, 1]); } }
  if (ref.bookCenter) { const c = new THREE.Vector3(...ref.bookCenter), t = ref.bookTilt, ub = new THREE.Vector3(0, Math.sin(t), Math.cos(t)), x = new THREE.Vector3(0.075, 0, 0), y = ub.clone().multiplyScalar(0.105);
    const P = (a, b) => c.clone().addScaledVector(x, a).addScaledVector(y, b).toArray(); quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), [0.9, 0.85, 0.6, 1]); }
  for (const vw of views) imgs.push(await render(tris, { view: vw, size }).png().toBuffer());
  console.log(name, JSON.stringify(ref));
}
const cols = views.length;
await sharp({ create: { width: cols * size, height: 2 * size, channels: 3, background: '#000' } }).composite(imgs.map((b, i) => ({ input: b, left: (i % cols) * size, top: Math.floor(i / cols) * size }))).png().toFile(process.argv[2]);
