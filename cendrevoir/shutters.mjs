// shutters.mjs: two houses in five close their shutters at dusk and open them in the morning. Each leaf hangs on a
// vertical hinge between its folded-back place on the wall and the window: at its house's closing time (19:20-21:30,
// opening 07:15-09:00) it swings out and across over the opening (half a turn about the hinge), one leaf a moment
// after the other. All on the GPU from the game clock; one draw. kit.mjs leaves these shutters out of the house mesh
// and records them in T.shutters (frame, leaf span, hinge, times).
export function makeShutters(THREE, scene, T, map) {
  const list = T.shutters ?? []; if (!list.length) return null;
  const AT = 256, CELL0 = [160, 0, 32, 96];                                   // kit.mjs's 'shutter' atlas cell (32 px a metre)
  const pos = [], nrm = [], uv = [], col = [], aH = [], aR = [], aT = [];
  const push = (p, n, u, L, c) => { pos.push(...p); nrm.push(...n); uv.push(...u); col.push(...c); aH.push(L.hx, L.hz, L.rx, L.rz); aR.push(L.nx, L.nz, L.sg, L.dh); aT.push(L.tc, L.to); };
  for (const S of list) {
    const W = (s, y, d) => [S.o[0] + S.r[0] * s + S.n[0] * d, y, S.o[1] + S.r[1] * s + S.n[1] * d];
    const hp = W(S.sh, 0, S.dh), L = { hx: hp[0], hz: hp[2], rx: S.r[0], rz: S.r[1], nx: S.n[0], nz: S.n[1], sg: S.sg, dh: 0, tc: S.tc + (S.sg > 0 ? 0.35 : 0), to: S.to + (S.sg > 0 ? 0.3 : 0) };
    const CELL = S.cell ?? CELL0, w = S.s1 - S.s0, h = S.y1 - S.y0, u0 = CELL[0] / AT, mi = Math.sign(CELL[2]), u1 = (CELL[0] + mi * Math.min(w * 32, Math.abs(CELL[2]))) / AT, v0 = 1 - (CELL[1] + CELL[3]) / AT, v1 = v0 + Math.min(h * 32, CELL[3]) / AT;
    const N = [S.n[0], 0, S.n[1]], Nb = [-S.n[0], 0, -S.n[1]], R = [S.r[0], 0, S.r[1]], Rb = [-S.r[0], 0, -S.r[1]], c = S.col;
    const quad = (a, b, cc, e, n, uvq) => { for (const [p, u] of [[a, uvq[0]], [b, uvq[1]], [cc, uvq[2]], [a, uvq[0]], [cc, uvq[2]], [e, uvq[3]]]) push(p, n, u, L, c); };
    const U = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]], E = [[u0, v0], [u0, v1], [u0 + mi / AT, v1], [u0 + mi / AT, v0]];
    const orient = (a, b, cc, e, n, uvq) => {            // wind each face so it faces along its normal (mirrored frames flip the winding)
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
      const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
      if (cx * n[0] + cy * n[1] + cz * n[2] < 0) quad(a, e, cc, b, n, [uvq[0], uvq[3], uvq[2], uvq[1]]); else quad(a, b, cc, e, n, uvq);
    };
    orient(W(S.s0, S.y0, S.d1), W(S.s0, S.y1, S.d1), W(S.s1, S.y1, S.d1), W(S.s1, S.y0, S.d1), N, U);      // the painted outer face
    orient(W(S.s1, S.y0, S.d0), W(S.s1, S.y1, S.d0), W(S.s0, S.y1, S.d0), W(S.s0, S.y0, S.d0), Nb, U);     // the face toward the wall (seen when shut)
    orient(W(S.s0, S.y0, S.d0), W(S.s0, S.y1, S.d0), W(S.s0, S.y1, S.d1), W(S.s0, S.y0, S.d1), Rb, E);     // the two edges
    orient(W(S.s1, S.y0, S.d1), W(S.s1, S.y1, S.d1), W(S.s1, S.y1, S.d0), W(S.s1, S.y0, S.d0), R, E);
  }
  const g = new THREE.BufferGeometry(), F = a => new THREE.Float32BufferAttribute(a, a === aT ? 2 : a === uv ? 2 : a === aH || a === aR ? 4 : 3);
  g.setAttribute('position', F(pos)); g.setAttribute('normal', F(nrm)); g.setAttribute('uv', F(uv)); g.setAttribute('color', F(col)); g.setAttribute('aH', F(aH)); g.setAttribute('aR', F(aR)); g.setAttribute('aT', F(aT));
  g.computeBoundingSphere();
  const U = { uMin: { value: 720 } };
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uMin = U.uMin;
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (sampledDiffuseColor.a > 0.6 && sampledDiffuseColor.a < 0.825) diffuseColor.rgb = sampledDiffuseColor.rgb;   // bare wood: not tinted');
    const rot = `float m = uMin, c = max(smoothstep(aT.x, aT.x + 1.0, m), 1.0 - smoothstep(aT.y, aT.y + 1.0, m)); float ph = aR.z * 3.14159265 * c, cs = cos(ph), sn = sin(ph);
      vec2 rr = aH.zw, nn = aR.xy;`;
    sh.vertexShader = 'uniform float uMin; attribute vec4 aH, aR; attribute vec2 aT;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      { ${rot} float a = dot(objectNormal.xz, rr), b = dot(objectNormal.xz, nn); objectNormal.xz = rr * (a * cs - b * sn) + nn * (a * sn + b * cs); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { ${rot} vec2 d = transformed.xz - aH.xy; float a = dot(d, rr), b = dot(d, nn); transformed.xz = aH.xy + rr * (a * cs - b * sn) + nn * (a * sn + b * cs); }`);
  };
  mat.customProgramCacheKey = () => 'shutters3';
  const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'shutters'; scene.add(mesh);
  return { mesh, U, count: list.length, update(min, up = 0, down = 0) {                    // up / down: how much later (minutes) than on 2 October the sun rises and sets: people close them when it gets dark, and hardly open them later on a dark winter morning
    U.uMin.value = min > 720 ? min - Math.max(-155, Math.min(95, down * 0.85)) : min - Math.max(-50, Math.min(25, up * 0.4)); } };
}
