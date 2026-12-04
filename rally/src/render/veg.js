// Vegetation library: per KIND, the parts (geometry + material) drawn at each tier.
// tier 0 = near chunks (LOD0), 1 = mid chunks (LOD1), 2 = far chunks (impostors / nothing).
import * as THREE from 'three';
import { pineGeometry, PINE } from './pine.js';
import { foliageMaterial, barkMaterial, needles, U } from './materials.js';
import { model } from './assets.js';
import { KIND } from '../gen/chunk.js';

const MODEL = { rock: 'rock_07', mossRock: 'rock_moss_set_01', stump: 'tree_stump_01', log: 'dead_tree_trunk', fern: 'fern_02', shrub: 'shrub_03', branches: 'dry_branches_medium_01', roadStone: 'rock_09' };
const MODEL_SIZE = { rock: 1.0, mossRock: 1.4, stump: 1.0, log: 1.0, fern: 1.0, shrub: 1.0, branches: 1.0, roadStone: 1.0 };
function addWind(m, k) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { prev?.(s, r); Object.assign(s.uniforms, U, { uWindK: { value: k } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWindK; uniform vec2 uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(0.);
        #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
        #endif
        transformed.xz += uWind * uWindK * transformed.y * transformed.y * sin(uTime * 2.1 + ip.x * .3 + ip.z * .2 + transformed.y * 2.);`); };
  m.customProgramCacheKey = () => 'wind' + k;
}
function grassClump() {
  // 14 curved blades, vertex colours from base (dark) to tip (straw-green)
  const p = [], c = [], n = [], idx = []; const base = new THREE.Color(0x2e3a1c), tip = new THREE.Color(0x8c9a55);
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < 14; b++) {
    const a = rnd() * 6.28, r = rnd() * 0.18, h = 0.25 + rnd() * 0.45, lean = 0.1 + rnd() * 0.3, w = 0.012 + rnd() * 0.01;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, dx = Math.cos(a), dz = Math.sin(a), k0 = p.length / 3;
    for (let i = 0; i <= 3; i++) {
      const t = i / 3, y = h * t, off = lean * t * t, ww = w * (1 - t * 0.9);
      p.push(bx + dx * off - dz * ww, y, bz + dz * off + dx * ww, bx + dx * off + dz * ww, y, bz + dz * off - dx * ww);
      const col = base.clone().lerp(tip, t); c.push(col.r, col.g, col.b, col.r, col.g, col.b); n.push(dx * 0.3, 1, dz * 0.3, dx * 0.3, 1, dz * 0.3);
    }
    for (let i = 0; i < 3; i++) { const q = k0 + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
// Bake a side view of a tree into an RGBA texture for the impostor.
function bakeImpostor(renderer, wood, leaves, H, R, bark, fol) {
  const W = 256, Hh = 512, rt = new THREE.WebGLRenderTarget(W, Hh, { samples: 4 });
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-R * 1.15, R * 1.15, H * 1.05, -0.05 * H, 0.1, 100);
  cam.position.set(0, 0, 50); cam.lookAt(0, 0, 0);
  sc.add(new THREE.AmbientLight(0xffffff, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(0.3, 1, 1); sc.add(d);
  const bm = new THREE.MeshLambertMaterial({ map: bark.map }), fm = new THREE.MeshLambertMaterial({ map: fol.map, alphaTest: 0.42, side: THREE.DoubleSide });
  sc.add(new THREE.Mesh(wood, bm)); if (leaves) sc.add(new THREE.Mesh(leaves, fm));
  const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), xr = renderer.xr.enabled;
  renderer.xr.enabled = false; renderer.setRenderTarget(rt); renderer.setClearColor(0x2a3320, 0); renderer.clear(); renderer.render(sc, cam);
  renderer.setRenderTarget(prevT); renderer.setClearColor(prevC, prevA); renderer.xr.enabled = xr; bm.dispose(); fm.dispose();
  // two crossed quads
  const q = (rot) => { const g = new THREE.PlaneGeometry(R * 2.3, H * 1.1, 1, 1); g.translate(0, H * 0.5 - 0.05 * H + 0.05 * H, 0); g.rotateY(rot);
    const nm = g.attributes.normal; for (let i = 0; i < nm.count; i++) nm.setXYZ(i, nm.getX(i) * 0.5, 0.85, nm.getZ(i) * 0.5); return g; };
  const geo = mergeTwo(q(0), q(Math.PI / 2));
  const mat = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
  addWind(mat, 0.0006);
  return { geo, mat };
}
function mergeTwo(a, b) { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const A = a.attributes[k].array, Bb = b.attributes[k].array, o = new Float32Array(A.length + Bb.length); o.set(A); o.set(Bb, A.length); g.setAttribute(k, new THREE.BufferAttribute(o, a.attributes[k].itemSize)); } const ia = a.index.array, ib = b.index.array, off = a.attributes.position.count; g.setIndex([...ia, ...Array.from(ib, v => v + off)]); g.computeBoundingSphere(); return g; }

export async function buildVegLib(renderer, q) {
  const bark = barkMaterial(), fol = foliageMaterial(needles(), { alphaToCoverage: q.msaa > 0 });
  const lib = {};
  for (const k of ['pineA', 'pineB', 'pineC', 'deadPine']) {
    const g0 = pineGeometry(k, 0), g1 = pineGeometry(k, 1);
    const imp = bakeImpostor(renderer, g0.wood, g0.leaves, g0.height, PINE[k].r + 0.4, bark, fol);
    const parts = g => [{ geo: g.wood, mat: bark, shadow: true }, ...(g.leaves ? [{ geo: g.leaves, mat: fol, shadow: true }] : [])];
    lib[k] = [parts(g0), parts(g1), [{ geo: imp.geo, mat: imp.mat, shadow: false }]];
    lib[k].trunkR = 0.28 * PINE[k].taper;
  }
  await Promise.all(Object.entries(MODEL).map(async ([k, id]) => {
    const [m0, m1] = await Promise.all([model(id, 0), model(id, 1)]);
    if (k === 'fern' || k === 'shrub') for (const m of [m0, m1]) { m.mat.side = THREE.DoubleSide; addWind(m.mat, 0.25); m.mat.alphaToCoverage = q.msaa > 0; }
    const s = MODEL_SIZE[k];
    const t = g => { const c = g.clone(); c.scale(s, s, s); c.computeBoundingSphere(); return c; };
    const near = (k === 'fern' || k === 'shrub') ? m1 : m0;   // alpha-card plants: the LOD1 mesh already reads full at 40 m
    lib[k] = [[{ geo: t(near.geo), mat: near.mat, shadow: k !== 'roadStone' && k !== 'branches' && k !== 'fern' }], [{ geo: t(m1.geo), mat: m1.mat, shadow: false }], []];
    lib[k].size = m0.size.clone().multiplyScalar(s);
  }));
  const gm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }); addWind(gm, 0.9);
  lib.grass = [[{ geo: grassClump(), mat: gm, shadow: false }], [], []];
  for (const k of KIND) if (!lib[k]) lib[k] = [[], [], []];
  return lib;
}
