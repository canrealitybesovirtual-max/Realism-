// Cendrevoir: what grows at the water's edge outside the walls. The mill's leat and the brook ended against mown-looking
// grass in a ruled line. Now tussocks of sedge, soft rush and sweet-grass lean out over both banks, thick in some reaches,
// missing where cattle or the miller's boots keep them down (the yard, the plank bridges, the path side is kept lower).
// Four plants on one canvas, one instanced mesh per 45 m of bank (culled, and not drawn beyond 90 m), one program.
import { LEAT, leatX, leatY, YARD, FOOT, BRIDGE } from './moulinplan.mjs';
import { brookZ, brookY } from './outland.mjs';
const H = (a, b) => { const h = Math.sin(a * 91.7 + b * 47.3) * 43758.5453; return h - Math.floor(h); };
export function makeBanks(THREE, scene, WIND) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
  const PAL = [[[62, 82, 46], [80, 97, 54], [112, 112, 72]], [[52, 74, 50], [66, 87, 57], [92, 92, 58]], [[72, 88, 48], [92, 102, 60], [126, 120, 84]], [[66, 80, 42], [86, 90, 52], [110, 100, 66]]];
  for (let k = 0; k < 4; k++) for (let i = 0; i < 46; i++) { const x0 = k * 64 + 20 + H(i, k) * 24, sp = (H(i, k + 7) - 0.5) * (k === 1 ? 26 : 54), top = 6 + H(i, k + 11) * 34, c = PAL[k][Math.floor(H(i, k + 13) ** 1.8 * 2.99)], m = 0.72 + H(i, k + 17) * 0.4;
    g.strokeStyle = `rgb(${c.map(v => Math.round(v * m)).join()})`; g.lineWidth = k === 2 ? 1.5 : 1.05; g.beginPath(); g.moveTo(x0, 64); g.quadraticCurveTo(x0 + sp * 0.25, top + 14, Math.max(k * 64 + 2, Math.min(k * 64 + 62, x0 + sp)), top + Math.abs(sp) * 0.35); g.stroke();
    if (k === 1 && i % 4 === 0) { g.fillStyle = '#6b5434'; g.fillRect(x0 + sp * 0.8, top + 9, 3, 4); } }                    // the rush's brown tufts
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const U = { value: 0 }, mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.35, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => { sh.uniforms.uStraw = U; sh.vertexShader = 'attribute float aK;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = vMapUv.x * 0.25 + aK * 0.25;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    sh.fragmentShader = 'uniform float uStraw;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.6, 1.26, 0.78) * (0.03 + dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), uStraw);').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };   // (both faces light as the bank does)
  mat.customProgramCacheKey = () => 'sedge1'; WIND?.add(mat, 0.15, 0.7, 0.012, 0.14, 'sedge');
  const cards = [], pl = new THREE.PlaneGeometry(0.95, 0.72).translate(0, 0.36, 0); for (const a of [0.3, 1.9]) cards.push(pl.clone().rotateY(a).toNonIndexed());
  const pos = [], nor = [], uv = []; for (const c of cards) { pos.push(...c.attributes.position.array); uv.push(...c.attributes.uv.array); for (let i = 0; i < c.attributes.position.count; i++) nor.push(0, 1, 0); }
  const cells = new Map(), put = (key, x, y, z, s, lean, dir, n) => { let c = cells.get(key); if (!c) cells.set(key, c = []); c.push([x, y, z, s, lean, dir, n]); };
  for (const sd of [-1, 1]) for (let i = 0, z = LEAT.z0 + 5; z < LEAT.z1 - 1; z += 0.3, i++) {
    const thick = 0.5 + 0.5 * Math.sin(z * 0.19 + sd) * Math.sin(z * 0.053 + 1.3 * sd); if (H(i, sd + 3) > 0.3 + 0.66 * thick) continue;
    if (Math.abs(z - FOOT.z) < 1.1 || Math.abs(z - BRIDGE.z) < BRIDGE.w / 2 + 0.6 || (z < YARD[3] && H(i, 5) < 0.7)) continue;
    const s = (0.6 + 0.6 * H(i, sd + 9)) * (sd > 0 ? 0.72 : 1); put('l' + Math.floor(z / 45), leatX(z) + sd * (1.16 + 0.3 * H(i, sd + 13)), leatY(z) - 0.03, z + (H(i, 21) - 0.5) * 0.2, s, sd * -0.22 * H(i, 23), H(i, 25) * 6.28, Math.floor(H(i, 27) * 3.99)); }
  for (const sd of [-1, 1]) for (let i = 0, x = -250; x < 250; x += 0.42, i++) { const thick = 0.5 + 0.5 * Math.sin(x * 0.11 + sd * 2) * Math.sin(x * 0.037); if (H(i, sd + 31) > 0.3 + 0.62 * thick) continue;
    put('b' + Math.floor(x / 45), x, brookY(x) - 0.04, brookZ(x) + sd * (2.72 + 0.5 * H(i, sd + 33)), 0.7 + 0.75 * H(i, sd + 35), 0, H(i, 37) * 6.28, Math.floor(H(i, 39) * 3.99)); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), ims = [];
  for (const L of cells.values()) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(L.map(d => d[6])), 1));
    const im = new THREE.InstancedMesh(geo, mat, L.length); L.forEach((d, i) => im.setMatrixAt(i, m4.compose(v.set(d[0], d[1], d[2]), q.setFromEuler(e.set(0, d[5], d[4])), sc.set(d[3], d[3] * (0.85 + 0.3 * H(i, 41)), d[3])))); im.receiveShadow = true; im.name = 'bank sedge'; im.computeBoundingSphere(); im.visible = false; scene.add(im); ims.push(im); }
  return { ims, season: w => { U.value = w; }, update(eye) { for (const im of ims) { const b = im.boundingSphere; im.visible = Math.hypot(eye.x - b.center.x, eye.z - b.center.z) < 75 + b.radius; } } };
}
