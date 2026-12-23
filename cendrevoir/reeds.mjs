// Cendrevoir: reeds and water lilies in the quiet west end of the canal, where silt collects by the water gate. Common
// reed (Phragmites) in clumps against both wharf walls, 1.6-2.4 m, the October plumes brown-purple, swaying in the
// wind (wind.mjs); water-lily pads in rafts on the still water between the reeds and the boats' lane (they lie on the
// water and lift and fall a little with it), a few late white flowers among them. Crossed alpha cards for the reeds,
// flat cards for the pads; one draw each.
import { WATER, WAVE_GLSL } from './watersim.mjs';
export function makeReeds(THREE, scene, P, WIND) {
  const H = (a, b) => { const h = Math.sin(a * 77.3 + b * 157.9) * 43758.5453; return h - Math.floor(h); };
  const C = P.CANAL, Y = C.yWater, W = C.water, x0 = C.gates[0][1] + 0.8;                    // from the water gate's inner face
  // reed card: blades and stems rising from the water, plumes at the top
  const rc = document.createElement('canvas'); rc.width = 64; rc.height = 128; const g = rc.getContext('2d');
  for (let k = 0; k < 26; k++) { const x = 4 + H(k, 1) * 56, top = 14 + H(k, 2) * 40, bend = (H(k, 3) - 0.5) * 14, c = 70 + H(k, 4) * 60;
    g.strokeStyle = `rgb(${c * 0.75 + 30},${c + 20},${c * 0.45})`; g.lineWidth = 1 + H(k, 5); g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + bend * 0.3, 70, x + bend, top); g.stroke();
    if (k % 3 === 0) { g.fillStyle = `rgba(${110 + H(k, 6) * 30},${78 + H(k, 7) * 20},${80 + H(k, 8) * 20},0.95)`; for (let j = 0; j < 14; j++) g.fillRect(x + bend - 3 + H(k, 9 + j) * 7, top - 12 + j, 2, 2); }   // the plume
    else { g.strokeStyle = `rgb(${c * 0.7 + 40},${c + 30},${c * 0.4})`; g.lineWidth = 2; g.beginPath(); g.moveTo(x + bend * 0.5, 80 - H(k, 12) * 30); g.lineTo(x + bend * 0.5 + (H(k, 13) - 0.5) * 30, 60 - H(k, 14) * 30); g.stroke(); }   // a leaf
  }
  const rtex = new THREE.CanvasTexture(rc); rtex.colorSpace = THREE.SRGBColorSpace; rtex.magFilter = THREE.NearestFilter;
  const rmat = new THREE.MeshLambertMaterial({ map: rtex, alphaTest: 0.4, side: THREE.DoubleSide });
  const card = new THREE.PlaneGeometry(0.8, 2.2).translate(0, 1.1 - 0.25, 0), cards = [];
  for (let j = 0; j < 3; j++) cards.push(card.clone().rotateY(j * Math.PI / 3).toNonIndexed());
  const rgeo = new THREE.BufferGeometry(); { const pos = [], nor = [], uv = []; for (const c of cards) { pos.push(...c.attributes.position.array); uv.push(...c.attributes.uv.array); for (let i = 0; i < c.attributes.position.count; i++) nor.push(0, 1, 0); }
    rgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rgeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); rgeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
  const reeds = [];
  for (const sd of [-1, 1]) for (let x = x0; x < x0 + 15; x += 0.55) {
    const den = 1 - (x - x0) / 15; if (H(x, sd) > 0.35 + 0.6 * den) continue;                   // thickest by the gate, thinning out
    reeds.push({ x: x + (H(x, sd + 3) - 0.5) * 0.3, z: sd * (W - 0.5 - H(x, sd + 5) * 0.45), s: 0.8 + H(x, sd + 7) * 0.35, r: H(x, sd + 9) * 6.28 });
  }
  for (const [xc, zc] of [[C.gates[0][1] + 0.6, -W + 0.4], [C.gates[0][1] + 0.6, W - 0.4]]) for (let k = 0; k < 5; k++) reeds.push({ x: xc + H(k, 31) * 0.8, z: zc + (H(k, 32) - 0.5) * 0.8, s: 1 + H(k, 33) * 0.2, r: H(k, 34) * 6.28 });   // the corners by the gate
  const uStraw = { value: 0 };                                                                     // 1: the winter's dead reeds, every green bleached to straw
  rmat.onBeforeCompile = sh => { sh.uniforms.uStraw = uStraw; sh.fragmentShader = 'uniform float uStraw;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.75, 1.34, 0.78) * (0.035 + dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), uStraw);'); };
  rmat.customProgramCacheKey = () => 'reedstraw';
  WIND?.add(rmat, 0.5, 1.6, 0.02, 0.22, 'reed');
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const rim = new THREE.InstancedMesh(rgeo, rmat, reeds.length);
  reeds.forEach((d, i) => rim.setMatrixAt(i, m4.compose(new THREE.Vector3(d.x, Y, d.z), q.setFromAxisAngle(up, d.r), new THREE.Vector3(d.s, d.s * (0.85 + H(i, 41) * 0.3), d.s))));
  rim.receiveShadow = true; rim.computeBoundingSphere(); scene.add(rim);
  // lily pads: a round pad with its notch, veins; some pads yellowing; flowers as separate small cards
  const lc = document.createElement('canvas'); lc.width = 128; lc.height = 64; const l = lc.getContext('2d');
  for (const [ox, col, vein] of [[32, '#53853a', '#74a24e'], [96, '#8a8a3a', '#a8a050']]) {
    l.fillStyle = col; l.beginPath(); l.moveTo(ox, 32); l.arc(ox, 32, 28, 0.25, Math.PI * 2 - 0.1); l.closePath(); l.fill();
    l.strokeStyle = vein; l.lineWidth = 1; for (let k = 0; k < 12; k++) { const a = 0.4 + k * 0.48; l.beginPath(); l.moveTo(ox, 32); l.lineTo(ox + Math.cos(a) * 26, 32 + Math.sin(a) * 26); l.stroke(); }
  }
  const ltex = new THREE.CanvasTexture(lc); ltex.colorSpace = THREE.SRGBColorSpace; ltex.magFilter = THREE.NearestFilter;
  const lmat = new THREE.MeshLambertMaterial({ map: ltex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const pads = [], flowers = [];
  for (let r = 0; r < 4; r++) {                                                                   // rafts of pads, clear of the boats' lane (|z| > 2.6)
    const sd = r % 2 ? 1 : -1, cx = x0 + 1.5 + r * 3.1 + H(r, 51) * 1.5, cz = sd * (3.3 + H(r, 52) * 0.6), n = 14 + Math.floor(H(r, 53) * 10);
    for (let k = 0; k < n; k++) { const a = H(r * 40 + k, 54) * 6.28, d = Math.sqrt(H(k, r + 55)) * 1.4, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.6;
      if (Math.abs(z) < 2.6 || Math.abs(z) > W - 0.2) continue;
      pads.push({ x, z, s: 0.18 + H(k, r + 56) * 0.14, r: H(k, r + 57) * 6.28, c: H(k, r + 58) < 0.25 ? 1 : 0 });
      const fl = H(k, r + 59); if (fl < 0.42) flowers.push({ x: x + 0.05, z: z + 0.04, s: 0.7 + H(k, 60) * 0.4, late: fl < 0.07 }); }   // seven in a hundred pads still flower in October, six times as many in July
  }
  const pgeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), aC = new Float32Array(pads.length); pads.forEach((d, i) => aC[i] = d.c);
  pgeo.setAttribute('aC', new THREE.InstancedBufferAttribute(aC, 1));
  const uT = { value: 0 };
  lmat.onBeforeCompile = sh => { sh.uniforms.uT = uT; Object.assign(sh.uniforms, WATER.U); sh.vertexShader = 'attribute float aC; uniform float uT;\n' + WAVE_GLSL + '\n' + sh.vertexShader
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv.x = (vMapUv.x + aC) / 2.0;\n#endif')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]); transformed.y += (0.012 * sin(uT * 1.3 + ip.x * 0.7) + 0.006 * sin(uT * 2.1 + ip.y * 1.9)) + 0.6 * wvH(ip + (modelMatrix * instanceMatrix * vec4(position, 0.0)).xz); }'); };
  lmat.customProgramCacheKey = () => 'lily2';
  const pim = new THREE.InstancedMesh(pgeo, lmat, pads.length);
  pads.forEach((d, i) => pim.setMatrixAt(i, m4.compose(new THREE.Vector3(d.x, Y + 0.006, d.z), q.setFromAxisAngle(up, d.r), new THREE.Vector3(d.s, 1, d.s))));
  pim.receiveShadow = true; pim.computeBoundingSphere(); scene.add(pim);
  // late flowers: a cup of white petals (two crossed rings of cards) with a yellow heart
  const fp = []; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28, p = new THREE.ConeGeometry(0.018, 0.06, 3).rotateZ(-0.9).rotateY(-a).translate(Math.cos(a) * 0.025, 0.03, -Math.sin(a) * 0.025); fp.push(p.toNonIndexed()); }
  const fpos = []; for (const p of fp) fpos.push(...p.attributes.position.array);
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3)); fg.computeVertexNormals();
  const fim = new THREE.InstancedMesh(fg, new THREE.MeshLambertMaterial({ color: 0xf2efe6, emissive: 0x222222 }), Math.max(1, flowers.length));
  flowers.forEach((d, i) => fim.setMatrixAt(i, m4.compose(new THREE.Vector3(d.x, Y + 0.01, d.z), q.identity(), new THREE.Vector3(d.s, d.s, d.s))));
  fim.count = flowers.length; fim.computeBoundingSphere(); scene.add(fim);
  // the year (seasonlooks.mjs): green reeds shoot up from April among the cut-down straw and are straw again by October
  const season = (S, sift) => { const x = S.sd, s = x < 50 || x >= 163 ? 1 : x < 95 ? 1 - 0.7 * (x - 50) / 45 : Math.max(0.3, 0.3 + 0.7 * (x - 105) / 58),       // the dead stems break down in March, the new ones are up by June
      g = S.amt.reedgreen; uStraw.value = S.amt.straw;
    rim.scale.y = s; rim.position.y = Y * (1 - s); rim.updateMatrixWorld(); rmat.color.setRGB(1 - 0.42 * g, 1 + 0.12 * g, 1 - 0.35 * g);
    sift(pim, (i, h) => h < S.amt.pad); lmat.color.setRGB(1, 1, 1).lerp(new THREE.Color(0.75, 0.72, 0.62), 1 - S.amt.pad);
    sift(fim, i => S.amt.lily <= 1 ? flowers[i].late && H(i, 77) < S.amt.lily : flowers[i].late || H(i, 78) < (S.amt.lily - 1) / 5); };
  return { update: dt => { uT.value += dt; }, reeds: reeds.length, pads: pads.length, flowers: flowers.length, padList: pads, Y, season };
}
