// Runtime asset loading: texture sets (hi = PC, lo = Quest), models (LOD0/LOD1), HDR for IBL.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const BASE = new URL('../../assets/', import.meta.url).href;
export const ASSET = { q: 'hi', maxAniso: 8, tex: new Map(), models: new Map(), bytes: 0 };
const tl = new THREE.TextureLoader(), gl = new GLTFLoader();

export function tex(name, { srgb = false, repeat = true } = {}) {
  const key = name + (srgb ? '#s' : '');
  if (ASSET.tex.has(key)) return ASSET.tex.get(key);
  const t = tl.load(`${BASE}tex/${ASSET.q}/${name}.webp`);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ASSET.maxAniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  ASSET.tex.set(key, t); return t;
}
// {diff, nor, arm} for a Poly Haven set
export const set = id => ({ diff: tex(`${id}_diff`, { srgb: true }), nor: tex(`${id}_nor`), arm: tex(`${id}_arm`) });

export async function model(id, lod = 0) {
  const key = `${id}_${lod}`;
  if (!ASSET.models.has(key)) ASSET.models.set(key, gl.loadAsync(`${BASE}models/${key}.glb`).then(g => {
    // collapse to one geometry + one material (all these models are single-material after the build)
    const meshes = []; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
    const m = meshes[0], geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    geo.computeBoundingBox(); const bb = geo.boundingBox;
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);   // origin at the base
    geo.computeBoundingSphere();
    const mat = m.material; if (mat.map) mat.map.anisotropy = ASSET.maxAniso;
    return { geo, mat, size: new THREE.Vector3().subVectors(bb.max, bb.min) };
  }));
  return ASSET.models.get(key);
}
export function hdr(id) { return new RGBELoader().loadAsync(`${BASE}hdri/${id}.hdr`); }
