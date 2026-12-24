// Cendrevoir: the town's broadleaf trees through the year (plane, lime, horse chestnut, oak, apple).
// - The leaves: one patch on the crowns' leaf material (M.leafp) and on their shadow. Per species (an instanced
//   attribute) a day's leaf amount, colours and blossom from season.mjs: leaves drop out cell by cell and cluster by
//   cluster, each tree a little early or late; what is left is recoloured keeping the photo's light and dark. On
//   2 October nothing is dropped and nothing recoloured.
// - Winter: what the leaves hid. Boughs from the limbs out to every leaf cluster, branchlets, and fans of fine twigs
//   (a drawn atlas, a cell a species: the planes' zigzag twigs with last year's seed balls, the chestnuts' stout upswept
//   ends with fat buds, oak and apple gnarled and dense); the avenue's limes are pollards: a sheaf of long straight
//   whips on every knuckle. Built once, the first time leaves start to thin; not drawn while the crowns are full.
// - The chestnuts' white candles in May. Apple blossom and the limes' pale flowers are cells of the leaf cards.
import { SPECIES } from './season.mjs';
export const twiggy = (S, k) => S.leaf[k] < 0.985 && (k !== 'apple' || S.leaf.apple + 0.6 * S.bloom.apple < 0.8);
const BLOOMC = [[0, 0, 0, 0], [0.62, 0.62, 0.3, 0.2], [0, 0, 0, 0], [0, 0, 0, 0], [0.92, 0.78, 0.78, 0.84]];   // blossom colour (linear), share of the cells in full flower
const TWIGC = { plane: 0x897e72, lime: 0x8a6250, chestnut: 0x7a6a5c, oak: 0x84786c, apple: 0x7c6c5e };
const BOUGHC = { plane: 0xf0ead2, lime: 0xd8c4b4, chestnut: 0xd2cabc, oak: 0xdcd6c6, apple: 0xd4c8ba };
const h1 = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

export function makeTreeYear(THREE, o) {
  const { scene, M, merge, WIND } = o, crowns = [];
  const V4 = () => SPECIES.map(() => new THREE.Vector4()), V3 = () => SPECIES.map(() => new THREE.Vector3());
  const U = { uSA: { value: V4() }, uS0: { value: V3() }, uS1: { value: V3() }, uSB: { value: BLOOMC.map(b => new THREE.Vector4(...b)) } };
  SPECIES.forEach((s, i) => U.uSA.value[i].set(1, 0, 0.4, 0));                    // leaf, recoloured, share of the second colour, blossom
  const VS0 = `#include <common>
    attribute float aSp; uniform vec4 uSA[5]; uniform vec3 uS0[5], uS1[5]; uniform vec4 uSB[5];
    flat varying vec4 vSA, vSB; flat varying vec3 vS0, vS1; flat varying vec2 vCard;`;
  const VS1 = `#include <begin_vertex>
    { int k = int(aSp + 0.5); vSA = uSA[k]; vS0 = uS0[k]; vS1 = uS1[k]; vSB = uSB[k];
    #ifdef USE_INSTANCING
      float hi = fract(sin(dot(vec2(instanceMatrix[3][0], instanceMatrix[3][2]), vec2(12.9898, 78.233))) * 43758.5453);
    #else
      float hi = 0.5;
    #endif
      vSA.x = clamp(vSA.x + (hi - 0.5) * 1.1 * vSA.x * (1.0 - vSA.x), 0.0, 1.0);          // some trees are early, some late
      float cd = floor(float(gl_VertexID) * 0.25); vCard = vec2(cd + hi * 61.0, floor(cd / 3.0) + hi * 23.0); }`;
  const FS0 = `#include <common>
    flat varying vec4 vSA, vSB; flat varying vec3 vS0, vS1; flat varying vec2 vCard;
    float lH(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 43758.5453); }`;
  // every card is a ragged clump, not a square: the cells out in its corners are gone, the rim broken
  const FSC = `{ vec2 lc = floor(vMapUv * 16.0); if (length((lc + 0.5) / 16.0 - 0.5) > 0.43 + 0.17 * lH(floor(lc * 0.5) + vCard.x * vec2(2.9, 1.3))) discard; float ln = lH(lc + vCard.x * vec2(1.7, 3.1)) * 0.78 + lH(vec2(vCard.y, 7.7)) * 0.22;
      bool fl = vSA.w > 0.002 && lH(floor(vMapUv * 32.0) + vCard.x * 5.3) < vSB.w * vSA.w; if (ln > vSA.x && !fl) discard;`;
  const chain = (mat, key, vs, fs) => { const prev = mat.onBeforeCompile, k0 = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, r) => { if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r); Object.assign(sh.uniforms, U); sh.vertexShader = vs(sh.vertexShader); sh.fragmentShader = fs(sh.fragmentShader); };
    mat.customProgramCacheKey = () => k0 + '|' + key; mat.needsUpdate = true; };
  const vs = s => s.replace('#include <common>', VS0).replace('#include <begin_vertex>', VS1);
  // A leaf lets light through and a clump is round: a card lying flat was lit as a slab, bright above and black beneath, and
  // every crown in town showed dark planks among its leaves. All cards take the crown's light, mostly from above; seen from below they glow a little less.
  chain(M.leafp, 'year3', vs, s => s.replace('#include <common>', FS0).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
    { vec3 lu = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); float ld = dot(normal, lu); normal = normalize(mix(ld < 0.0 ? normal - 2.0 * ld * lu : normal, lu, 0.4)); if (ld < -0.5) diffuseColor.rgb *= 0.8; }`).replace('#include <color_fragment>', `#include <color_fragment>
    ${FSC}
      if (length(vViewPosition) < 0.3 + 0.75 * lH(lc * 1.3 + vCard.y)) discard;                                  /* leaves right in your face thin out: you look past them, not at a wall of pixels */
      if (vSA.y > 0.001) { float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.125, pick = lH(lc * 0.5 + vCard.x * 2.3) * 0.6 + lH(vec2(vCard.y, 3.3)) * 0.4;   /* the photo's light and dark on the season's colour */
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vS0, vS1, smoothstep(0.58, 0.42, pick + (0.5 - vSA.z))) * clamp(0.35 + 0.65 * l, 0.4, 1.7), vSA.y); }
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.8);                             /* the scan is a studio photograph: out of doors its green shouted */
      if (fl) diffuseColor.rgb = vSB.rgb * (0.62 + 0.38 * lH(floor(vMapUv * 64.0) + vCard.y)); }`));
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: M.leafp.map, alphaTest: 0.5, side: THREE.DoubleSide });
  chain(depth, 'yeard2', vs, s => s.replace('#include <common>', FS0).replace('#include <alphatest_fragment>', `${FSC} }
    #include <alphatest_fragment>`));

  // ---------------------------------------------------------------- the twig atlas: four fans of fine twigs growing up from the middle of the foot, 128 px = about 1.7 m
  const CW = 128;
  function atlas() {
    const cv = document.createElement('canvas'); cv.width = CW * 4; cv.height = CW; const g = cv.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round';
    let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const line = (x0, y0, x1, y1, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const tone = k => { const v = Math.round(150 + 80 * k); return `rgb(${v},${v},${v})`; };
    function grow(cell, x, y, a, L, w, lv, p) {                    // one twig: short zigzag steps, side twigs off alternate nodes
      const n = Math.max(2, Math.round(L / p.step)); let sd = r() < 0.5 ? 1 : -1;
      for (let i = 0; i < n; i++) { const st = L / n, a1 = a + (r() - 0.5) * p.zig + sd * p.zag, x1 = x + Math.sin(a1) * st, y1 = y - Math.cos(a1) * st;
        if (x1 < cell * CW + 2 || x1 > cell * CW + CW - 3 || y1 < 2 || y1 > CW - 1) return; line(x, y, x1, y1, Math.max(1, w * (1 - i / n * 0.55)), tone(r() * (lv ? 0.8 : 0.5))); x = x1; y = y1; a += (p.up - a) * p.lift; sd = -sd;
        if (lv < p.lv && i > 0 && r() < p.fork) grow(cell, x, y, a + sd * (p.open + r() * 0.35), L * (0.42 + r() * 0.22), w * 0.62, lv + 1, p); }
      if (p.ball && lv > 0 && r() < 0.3) { const yb = y + 7 + r() * 4; line(x, y, x + 1, yb, 1, tone(0.2)); g.fillStyle = tone(0.12); g.beginPath(); g.arc(x + 1, yb + 2, 2.3, 0, 7); g.fill(); }   // a plane's seed ball hanging on its thread
      if (p.bud) { g.fillStyle = tone(0.05); g.beginPath(); g.ellipse(x, y - 1, 1.4, 2.4, a, 0, 7); g.fill(); }
    }
    const K = [{ step: 10, zig: 0.5, zag: 0.16, up: 0, lift: 0.02, lv: 2, fork: 0.62, open: 0.62, ball: 1 }, { step: 26, zig: 0.08, zag: 0.02, up: 0, lift: 0.12, lv: 1, fork: 0.1, open: 0.25 }, { step: 14, zig: 0.2, zag: 0.05, up: 0, lift: 0.22, lv: 2, fork: 0.6, open: 0.85, bud: 1 }, { step: 7, zig: 0.95, zag: 0.12, up: 0, lift: 0.01, lv: 3, fork: 0.5, open: 0.75 }];
    K.forEach((p, c) => { const n = c === 1 ? 13 : 5; for (let i = 0; i < n; i++) { const f = n > 1 ? i / (n - 1) - 0.5 : 0; grow(c, c * CW + CW / 2 + f * (c === 1 ? 26 : 8), CW - 2, f * (c === 1 ? 0.55 : 1.5) + (r() - 0.5) * 0.14, CW * (c === 1 ? 0.72 + r() * 0.22 : 0.62 + r() * 0.24) * (1 - Math.abs(f) * 0.3), c === 1 ? 1.5 : 2.4, 0, p); } });
    // cut the alpha, then mipmaps that keep each level's share of covered pixels: fine twigs thin into a haze, they do not vanish
    const im = g.getImageData(0, 0, CW * 4, CW).data, lev = []; let w = CW * 4, h = CW, A = new Float32Array(w * h), C = new Float32Array(w * h), cov = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, a = im[i + 3] / 255; A[y * w + x] = a > 0.42 ? 1 : 0; C[y * w + x] = a > 0.05 ? im[i] / 255 : 0.72; cov += A[y * w + x]; } cov /= w * h;
    for (let L = 0; ; L++) {
      let k = 1; if (L) { const v = [...A].sort((a, b) => b - a), t = v[Math.min(v.length - 1, Math.max(0, Math.floor(v.length * Math.min(0.6, cov * Math.max(0.2, Math.pow(0.66, L))))))]; k = t > 0.001 ? 0.5 / t : 4; }
      const d = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { const c = Math.round(C[i] * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = c; d[i * 4 + 3] = Math.min(255, Math.round(A[i] * k * 255)); }
      lev.push({ data: d, width: w, height: h }); if (w === 1 && h === 1) break;
      const w2 = Math.max(1, w >> 1), h2 = Math.max(1, h >> 1), A2 = new Float32Array(w2 * h2), C2 = new Float32Array(w2 * h2);
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { let a = 0, c = 0, n = 0; for (let j = 0; j < (h > 1 ? 2 : 1); j++) for (let i = 0; i < (w > 1 ? 2 : 1); i++) { const q = Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i); a += A[q]; c += C[q]; n++; } A2[y * w2 + x] = a / n; C2[y * w2 + x] = c / n; }
      A = A2; C = C2; w = w2; h = h2; }
    const t = new THREE.DataTexture(lev[0].data, CW * 4, CW); t.mipmaps = lev; t.generateMipmaps = false; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  }
  M.twig = new THREE.MeshLambertMaterial({ alphaTest: 0.5, side: THREE.DoubleSide });
  M.twig.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };   // both sides of a fan of twigs catch the same light
  M.twig.customProgramCacheKey = () => 'twig1'; WIND?.add(M.twig, 3.0, 5.0, 0.012, 0.2, 'twig');
  M.bough = M.bark.clone(); WIND?.add(M.bough, 3.0, 5.0, 0, 0.2, 'bough');      // boughs sway with their twigs

  // ---------------------------------------------------------------- winter wood for one crown variant
  const V = (x, y, z) => new THREE.Vector3(x, y, z), yUp = V(0, 1, 0);
  function tube(out, pts, r0, r1, sides = 4) {                      // a bent tapering bough
    const n = pts.length, P0 = [], N0 = [], T0 = [], I = []; let u = V(1, 0, 0);
    pts.forEach((p, i) => { const t = (pts[Math.min(n - 1, i + 1)]).clone().sub(pts[Math.max(0, i - 1)]).normalize(); u = u.clone().sub(t.clone().multiplyScalar(u.dot(t))); if (u.lengthSq() < 1e-4) u = V(0, 0, 1).cross(t); u.normalize(); const v = t.clone().cross(u), r = r0 + (r1 - r0) * i / (n - 1);
      for (let k = 0; k <= sides; k++) { const a = k / sides * 6.2832, d = u.clone().multiplyScalar(Math.cos(a)).add(v.clone().multiplyScalar(Math.sin(a))); P0.push(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r); N0.push(d.x, d.y, d.z); T0.push(k / sides, i * 0.6); } });
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = i * (sides + 1) + k, b = a + sides + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P0, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N0, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T0, 2)); g.setIndex(I); out.push(g);
  }
  const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
  function fan(out, at, dir, w, h, cell, spin, flip) {               // a card of twigs from its foot along dir
    const g = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0); Q.setFromUnitVectors(yUp, dir); Q2.setFromAxisAngle(yUp, spin); g.applyQuaternion(Q2).applyQuaternion(Q).translate(at.x, at.y, at.z);
    const uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < 4; i++) { uv.setX(i, (cell + 0.01 + 0.98 * (flip ? 1 - uv.getX(i) : uv.getX(i))) / 4); const nx = dir.x * 0.55, ny = 0.75 + dir.y * 0.3, nz = dir.z * 0.55, l = Math.hypot(nx, ny, nz); n.setXYZ(i, nx / l, ny / l, nz / l); }
    out.push(g);
  }
  function winterOf(kind, v, G) {
    const wood = [], tw = [], cell = { plane: 0, lime: 1, chestnut: 2, oak: 3, apple: 3 }[kind], R = (a, b) => h1(a * 1.31 + v * 17.7 + cell * 5.1, b), top = V(0, G.th + 0.1, 0);
    if (kind === 'lime') {                                           // pollards: whips off every knuckle and off the head
      [...G.limbs.map(l => l.tip), top].forEach((p, i) => { const last = i === G.limbs.length, H = last ? 2.7 : 2.0 + R(i, 1) * 0.6; const k = new THREE.IcosahedronGeometry(last ? 0.24 : 0.15 + R(i, 2) * 0.05, 0).translate(p.x, p.y, p.z); k.setIndex([...Array(k.attributes.position.count).keys()]); wood.push(k);
        const out = V(p.x, 0, p.z); if (out.lengthSq() > 0.01) out.normalize(); const d0 = out.clone().multiplyScalar(0.3).add(yUp).normalize();
        for (let c = 0; c < 3; c++) fan(tw, p, d0.clone().add(V((R(i, 10 + c) - 0.5) * 0.35, 0, (R(i, 20 + c) - 0.5) * 0.35)).normalize(), H * 0.72, H, cell, c * 1.05 + R(i, 3), R(i, 30 + c) < 0.5);
        for (let c = 0; c < 4; c++) { const a = R(i, 40 + c) * 6.28, L = H * (0.75 + R(i, 50 + c) * 0.3); tube(wood, [p, p.clone().add(V(Math.cos(a) * 0.12, L * 0.5, Math.sin(a) * 0.12).addScaledVector(out, 0.12)), p.clone().add(V(Math.cos(a) * 0.3, L, Math.sin(a) * 0.3).addScaledVector(out, 0.35))], 0.016, 0.005, 3); } });   // a few nearer whips with a thickness of their own
    } else {
      const cen = V(0, G.cy, 0), used = G.limbs.map(() => 0);
      G.clusters.forEach((c, i) => {
        const p = V(c[0], c[1], c[2]), cs = c[3]; let bi = -1, bd = 1e9; G.limbs.forEach((l, k) => { const d = l.tip.distanceTo(p) + used[k] * 0.35; if (d < bd) { bd = d; bi = k; } }); used[bi]++;
        const l = G.limbs[bi], f = 0.62 + 0.36 * R(i, 1), a = l.base.clone().lerp(l.tip, f), mid = a.clone().lerp(p, 0.5).addScaledVector(l.tip.clone().sub(l.base).normalize(), a.distanceTo(p) * 0.22).add(V((R(i, 2) - 0.5) * 0.3, 0.1, (R(i, 3) - 0.5) * 0.3));
        const r0 = kind === 'apple' ? 0.028 : 0.05, q1 = a.clone().lerp(mid, 0.55).addScaledVector(V(0, 1, 0), 0.05), e = mid.clone().lerp(p, 0.75);
        tube(wood, [a, q1, mid, e], r0, r0 * 0.42, 4);
        // branchlets off the bough's outer half, each ending in fans of twigs that point out of the crown and up
        const out = p.clone().sub(cen).normalize(), nb = kind === 'oak' ? 5 : 4;
        for (let b = 0; b < nb; b++) { const s = mid.clone().lerp(e, 0.15 + 0.85 * (b + R(i, 60 + b) * 0.6) / nb), ang = b * 2.4 + R(i, 70 + b) * 1.2, side = out.clone().cross(yUp); if (side.lengthSq() < 0.01) side.set(1, 0, 0); side.normalize(); const up2 = side.clone().cross(out);
          const d = out.clone().multiplyScalar(0.75).addScaledVector(side, Math.cos(ang) * 0.8).addScaledVector(up2, Math.sin(ang) * 0.8).add(V(0, kind === 'chestnut' ? 0.5 : 0.22, 0)).normalize(), L = cs * (0.24 + 0.16 * R(i, 80 + b)), t = s.clone().addScaledVector(d, L);
          tube(wood, [s, s.clone().addScaledVector(d, L * 0.5).add(V(0, L * 0.06, 0)), t], r0 * 0.36, r0 * 0.14, 3);
          for (let c = 0; c < 2; c++) fan(tw, s.clone().addScaledVector(d, L * (0.35 + 0.5 * c)), d.clone().add(V((R(i + c, 90 + b) - 0.5) * 0.4, 0.1, (R(i + c, 95 + b) - 0.5) * 0.4)).normalize(), cs * 0.58, cs * (0.56 + 0.14 * R(b, i)), cell, ang + c * 1.57, R(i, 99 + b + c) < 0.5); }
      });
      G.limbs.forEach((l, i) => { const d = l.tip.clone().sub(l.base).normalize(); for (let c = 0; c < 2; c++) fan(tw, l.tip.clone().addScaledVector(d, -0.25), d, 1.3 * (kind === 'apple' ? 0.6 : 1), 1.4 * (kind === 'apple' ? 0.6 : 1), cell, c * 1.57 + R(i, 5), c > 0); });
    }
    return { wood: merge(wood), twigs: merge(tw) };
  }
  function candles(G, v) {                                       // the chestnuts' flower candles, standing up on the crown's skin
    const L = []; G.clusters.forEach((c, i) => { const n = 9; for (let k = 0; k < n; k++) { const a = h1(i + v * 9, k) * 6.28, e = h1(i, k + 20 + v) * 1.35 + 0.05, r = c[3] * 0.46, h = 0.24 + 0.1 * h1(k, i); L.push(new THREE.ConeGeometry(0.055, h, 5).translate(c[0] + Math.cos(a) * Math.cos(e) * r, c[1] + Math.sin(e) * r + h * 0.4, c[2] + Math.sin(a) * Math.cos(e) * r)); } }); return merge(L); }

  // ---------------------------------------------------------------- the crowns register here (index.html, as they are planted)
  // im: the InstancedMesh of leaf cards; G: { th, cy, clusters: [[x, y, z, size]], limbs: [{ base, tip }] }
  function crown(im, kind, v, G) {
    const k = SPECIES.indexOf(kind); im.geometry.setAttribute('aSp', new THREE.InstancedBufferAttribute(new Float32Array(im.count).fill(k), 1)); im.customDepthMaterial = depth; crowns.push({ im, kind, v, G, win: null, can: null });
  }
  const inst = (geo, mat, im, col) => { const n = new THREE.InstancedMesh(geo, mat, im.count); n.instanceMatrix.array.set(im.instanceMatrix.array); if (col != null) { const c = new THREE.Color(), b = new THREE.Color(col); for (let i = 0; i < im.count; i++) n.setColorAt(i, c.copy(b).multiplyScalar(0.88 + 0.24 * h1(i, 5.5))); } n.computeBoundingSphere(); n.castShadow = n.receiveShadow = true; scene.add(n); return n; };
  function set(S) {
    { const b = Math.max(0, 1 - Math.abs(S.sd - 108) / 22); M.twig.color.setRGB(1 - 0.12 * b, 1 + 0.06 * b, 1 - 0.3 * b); }   // the buds break: a haze of green over the twigs in the middle of April
    SPECIES.forEach((s, i) => { const c = S.leafc[s]; U.uSA.value[i].set(S.leaf[s], c.w, c.m, S.bloom[s] ?? 0); U.uS0.value[i].set(...c.A); U.uS1.value[i].set(...c.B); });
    for (const c of crowns) {
      const lf = S.leaf[c.kind], bare = lf < 0.985; c.im.visible = lf > 0.003 || (S.bloom[c.kind] ?? 0) > 0.01;
      if (bare && !c.win) { M.twig.map ??= (M.twig.needsUpdate = true, atlas()); const g = winterOf(c.kind, c.v, c.G); c.win = [inst(g.wood, M.bough, c.im, BOUGHC[c.kind]), inst(g.twigs, M.twig, c.im, TWIGC[c.kind])]; }
      if (c.win) { c.win[0].visible = bare; c.win[1].visible = twiggy(S, c.kind); }   // in full flower the fine twigs are hidden under the blossom
      if (c.kind === 'chestnut') { const b = S.bloom.chestnut; if (b > 0.02 && !c.can) c.can = inst(candles(c.G, c.v), new THREE.MeshLambertMaterial({ color: 0xe9e2d2 }), c.im); if (c.can) { c.can.visible = b > 0.02; } }
    }
  }
  // for the trees outside the walls (outside.mjs): the species' number, the crowns' shadow material, the twig atlas when it is first wanted
  return { crown, set, U, crowns, twigs: M.twig, depth, species: k => SPECIES.indexOf(k), wantTwigs: () => { if (!M.twig.map) { M.twig.map = atlas(); M.twig.needsUpdate = true; } } };
}
