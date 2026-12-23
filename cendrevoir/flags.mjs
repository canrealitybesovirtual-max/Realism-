// flags.mjs: three flags on white poles in the Villa Jaune's garden by the parvis (the town museum): the tricolour,
// the European flag and Alsace's red and white (Rot un Wiss). Each flag hangs from its pole's top and streams
// downwind, drooping when the wind drops and flying out in the gusts, with waves running down it to a fluttering
// fly end. Shared wind (wind.mjs: the record at the pole's own place); cloth bent in the vertex shader, one draw for the cloth.
import { WINDGLSL } from './wind.mjs';
export function makeFlags(THREE, scene, P, uW) {
  const list = P.FLAGS ?? []; if (!list.length) return null;
  const KIND = { fr: 0, eu: 1, als: 2 };
  // the cloth: one 96 x 64 cell per flag on a canvas
  const cv = document.createElement('canvas'); cv.width = 288; cv.height = 64; const g = cv.getContext('2d');
  [['#0055a4', '#ffffff', '#ef4135']].forEach(c => c.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 32, 0, 32, 64); }));
  g.fillStyle = '#003399'; g.fillRect(96, 0, 96, 64); g.fillStyle = '#ffcc00';
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832, x = 144 + Math.sin(a) * 21, y = 32 - Math.cos(a) * 21;
    g.beginPath(); for (let j = 0; j < 10; j++) { const r = j % 2 ? 1.6 : 3.8, b = j / 10 * 6.2832 - Math.PI / 2; g.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r); } g.fill(); }
  g.fillStyle = '#d2232a'; g.fillRect(192, 0, 96, 32); g.fillStyle = '#ffffff'; g.fillRect(192, 32, 96, 32);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;

  const FL = 1.5, FH = 1.0, NU = 18, NV = 8;
  const pos = [], uv = [], aF = [], idx = [];
  list.forEach((f, fi) => {
    const top = (f.y ?? P.terrainY(f.p[0], f.p[1])) + f.h - 0.12, base = pos.length / 3, cell = KIND[f.flag] ?? 0;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const u = i / NU, v = j / NV;
      pos.push(f.p[0], top, f.p[1]); uv.push((cell * 96 + u * 96) / 288, 1 - v); aF.push(u, v, fi * 1.7, 0);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = base + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('aF', new THREE.Float32BufferAttribute(aF, 4));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
  const flagGLSL = WINDGLSL + `uniform vec4 uW; uniform float uWP; attribute vec4 aF;
    vec3 flagAt(float u, float v, float ph, out vec3 nrm) {
      float t = uW.x, q = max(windAt(position.xz).y, 0.0), g = 1.4 * q / (q + 3.2);                          // the gust that has reached this pole; a storm holds it straight out
      vec2 dir = normalize(vec2(uW.y, uW.z) + vec2(sin(t * 0.21 + ph), cos(t * 0.17 + ph * 1.3)) * 0.18);   // swings a little round the wind
      float droop = mix(1.2, 0.1, smoothstep(0.1, 1.0, g)) + 0.08 * sin(t * 0.9 + ph);                      // hangs in a lull, flies in a gust
      float L = ${FL.toFixed(2)} * u, w = (0.6 + 1.8 * g), k = 5.2;
      float amp = (0.03 + 0.11 * g) * u, wave = amp * sin(k * L - uWP + ph) + 0.02 * u * u * sin(17.0 * L - t * 15.0 + ph) * g;
      float slope = amp * k * cos(k * L - uWP + ph);
      vec3 fly = vec3(dir.x * cos(droop), -sin(droop), dir.y * cos(droop)), side = vec3(-dir.y, 0.0, dir.x);
      float lift = 0.035 * u * sin(9.0 * L - t * 9.0 + v * 3.0 + ph) * g;                                    // the fly end ripples up and down too
      nrm = normalize(side - fly * slope);
      return fly * L * (1.0 - 0.05 * u * (1.0 - g)) + side * wave + vec3(0.0, -${FH.toFixed(2)} * v * cos(droop * 0.25) + lift, 0.0); }`;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uW = uW; sh.uniforms.uWind = uW.rec.uWind; sh.uniforms.uWi = uW.rec.uWi; sh.uniforms.uWP = uW.phase;
    sh.vertexShader = flagGLSL + '\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 fN; vec3 fO = flagAt(aF.x, aF.y, aF.z, fN); vec3 objectNormal = fN;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + fO;');
  };
  mat.customProgramCacheKey = () => 'flags3';
  const cloth = new THREE.Mesh(geo, mat); cloth.frustumCulled = false; cloth.receiveShadow = true; cloth.name = 'flags'; scene.add(cloth);

  // the poles: white aluminium, a base plate, a gilt ball on top, a halyard cleat
  const parts = [], white = new THREE.Color(0.86, 0.86, 0.84), gilt = new THREE.Color(0.75, 0.58, 0.2), grey = new THREE.Color(0.35, 0.35, 0.36);
  const add = (geom, x, y, z, c) => { geom.translate(x, y, z); const n = geom.attributes.position.count, cl = new Float32Array(n * 3); for (let i = 0; i < n; i++) cl.set([c.r, c.g, c.b], i * 3); geom.setAttribute('color', new THREE.BufferAttribute(cl, 3)); parts.push(geom.index ? geom.toNonIndexed() : geom); };
  for (const f of list) {
    const gy = f.y ?? P.terrainY(f.p[0], f.p[1]), [x, z] = f.p;
    add(new THREE.CylinderGeometry(0.028, 0.05, f.h, 10, 1), x, gy + f.h / 2, z, white);
    add(new THREE.CylinderGeometry(0.16, 0.18, 0.06, 12, 1), x, gy + 0.03, z, grey);
    add(new THREE.SphereGeometry(0.055, 10, 6), x, gy + f.h + 0.05, z, gilt);
    add(new THREE.BoxGeometry(0.03, 0.12, 0.03), x + 0.05, gy + 1.2, z, grey);
  }
  const pg = mergeGeos(THREE, parts), pm = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ vertexColors: true }));
  pm.castShadow = pm.receiveShadow = true; pm.name = 'flagpoles'; scene.add(pm);
  return { cloth, poles: pm, count: list.length };
}
function mergeGeos(THREE, gs) {
  const pos = [], nrm = [], col = [];
  for (const g of gs) { pos.push(...g.attributes.position.array); nrm.push(...g.attributes.normal.array); col.push(...g.attributes.color.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
