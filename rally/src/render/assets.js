// Runtime asset loading: texture sets (hi = PC, lo = Quest), models (LOD0/LOD1), HDR for IBL.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const BASE = new URL('../../assets/', import.meta.url).href;
export const ASSET = { q: 'hi', maxAniso: 8, tex: new Map(), models: new Map(), bytes: 0, up: null };   // up: puts a texture on the GPU (src/main.js: the stage's renderer)
const gl = new GLTFLoader(), bitmaps = [false, true].map(flip => new THREE.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(flip && { imageOrientation: 'flipY' }) }));

// resolves when every file asked for so far through three's loaders is in: the start waits for them, nothing appears on the stage later
let busy = Promise.resolve(); const M = THREE.DefaultLoadingManager; M.onStart = () => { busy = new Promise(r => { M.onLoad = r; }); };
export const assetsIn = () => busy;

export const bitmap = (url, flip = false) => bitmaps[+flip].loadAsync(url);
// Textures whose pixels are in: on the GPU now, the decoded copies freed (a bitmap closed, an array's data dropped).
export function put(T) {
  if (!ASSET.up) return;
  for (const t of T) ASSET.up(t); for (const t of T) if (t.image.close) t.image.close(); else t.image.data = null;   // all first: two textures may share a picture
}
// With no copy kept, a context that was lost (GPU process gone, driver reset) and comes back has nothing to send again. So for every
// texture put this way [textures, how to read their file once more] is noted here; until it is in again it is empty (version 0).
export const files = [];
export const resend = () => { for (const [T, read] of files) { for (const t of T) t.version = 0; read(); } };

// A picture file as a texture: decoded off the main thread, on the GPU as soon as it is in, no copy kept. (An <img> is decoded on
// the main thread by the first frame that shows it: two hundred of them stood between the loading screen and the stage.) The same
// pixels: no colour conversion, alpha not multiplied in; WebGL does not turn a bitmap over, so the decoder does (flip).
export function image(url, flip = true) {
  const t = new THREE.Texture(); t.flipY = flip;
  const read = () => bitmaps[+flip].load(url, b => { t.image = b; t.needsUpdate = true; put([t]); }, undefined, () => console.warn('texture', url));
  read(); files.push([[t], read]); return t;
}

export function tex(name, { srgb = false, repeat = true } = {}) {
  const key = name + (srgb ? '#s' : '');
  if (ASSET.tex.has(key)) return ASSET.tex.get(key);
  const t = image(`${BASE}tex/${ASSET.q}/${name}.webp`);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ASSET.maxAniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  ASSET.tex.set(key, t); return t;
}
// The pictures of a loaded model (GLB at url): on the GPU now, their decoded copies freed (three of 1024 px: 12 MB a prop)
const pictures = g => { const T = new Set(); g.scene.traverse(o => { if (o.isMesh) for (const t of Object.values(o.material)) if (t?.isTexture && t.image?.close) T.add(t); }); return [...T]; };
export function send(g, url) {
  if (!ASSET.up) return;
  const T = pictures(g); put(T);
  const read = () => gl.loadAsync(url).then(g => { const N = pictures(g); T.forEach((t, i) => { t.image = N[i].image; t.needsUpdate = true; }); put(T); }).catch(() => console.warn('model', url));   // the same file: the same pictures in the same order
  files.push([T, read]);
}
// {diff, nor, arm} for a Poly Haven set
export const set = id => ({ diff: tex(`${id}_diff`, { srgb: true }), nor: tex(`${id}_nor`), arm: tex(`${id}_arm`) });

export async function model(id, lod = 0) {
  const key = `${id}_${lod}`, url = `${BASE}models/${key}.glb`;
  if (!ASSET.models.has(key)) ASSET.models.set(key, gl.loadAsync(url).then(g => {
    // collapse to one geometry + one material (all these models are single-material after the build)
    const meshes = []; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
    const m = meshes[0], geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    geo.computeBoundingBox(); const bb = geo.boundingBox;
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);   // origin at the base
    geo.computeBoundingSphere();
    const mat = m.material; if (mat.map) mat.map.anisotropy = ASSET.maxAniso; send(g, url);
    return { geo, mat, size: new THREE.Vector3().subVectors(bb.max, bb.min) };
  }));
  return ASSET.models.get(key);
}
export function hdr(id) { return new RGBELoader().loadAsync(`${BASE}hdri/${id}.hdr`); }
