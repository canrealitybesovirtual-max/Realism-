// Cendrevoir: what shows through the water gates from far along the wharf. The land outside the walls is only drawn when
// you come near an opening (outside.mjs); before that you saw bare sky through the arch and the wharf's passage. Now a
// painted sheet stands 70 m beyond each gate: the canal running away between its banks, poplars, hedges and the ridge,
// in the scene's own light and fog. It steps aside as soon as the real land is there. Two quads, one small canvas.
export function makeFarBank(THREE, scene, P) {
  const W = 256, H = 72, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), h = (a, b) => { const q = Math.sin(a * 91.7 + b * 47.13) * 43758.5453; return q - Math.floor(q); };
  const X = z => (z + 32) * 4, Y = y => (12 - y) * 4, hy = Y(-1.5);                    // 4 px a metre; the horizon at the height of your eyes on the wharf
  const col = (r, gg, b, k) => `rgb(${r * k | 0},${gg * k | 0},${b * k | 0})`;
  for (let x = 0; x < W; x++) { const r = 13 + 6 * Math.sin(x * 0.021 + 1) + 3 * Math.sin(x * 0.06) + 1.2 * h(x >> 1, 2); g.fillStyle = col(122, 134, 138, 0.96 + 0.05 * h(x, 1)); g.fillRect(x, hy - r, 1, r); }            // the ridge, blue with distance
  for (let x = 0; x < W; x++) { const r = 5 + 2.4 * h(x >> 2, 5) + 1.4 * h(x, 6); g.fillStyle = col(94, 104, 62, 0.8 + 0.3 * h(x, 7)); g.fillRect(x, hy - r, 1, r + 1); }                                   // hedges and woods on the plain
  for (let y = 0; y < H - hy; y++) for (let x = 0; x < W; x++) { const t = (y + 0.5) / (Y(-3.9) - hy), z = x / 4 - 32, w = 5 * t; if (Math.abs(z) < w) g.fillStyle = col(104, 116, 118, 0.62 + 0.3 * (1 - Math.min(1, t)) + 0.1 * h(y, x >> 3)); else if (Math.abs(z) < w * 1.55) g.fillStyle = col(150, 140, 116, 0.8 + 0.2 * h(x, y)); else g.fillStyle = col(98, 112, 58, 0.78 + 0.3 * h(x, y) + 0.1 * (y % 3 === 0 ? -1 : 0)); g.fillRect(x, hy + y, 1, 1); }      // water, towpaths, meadows
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const q = 1 / (1 + i * 0.55), z = s * 9.5 * q, w = 1.15 * q * 4, t = 15 * q * 4 * (0.85 + 0.25 * h(i, s)), x0 = X(z), yb = hy + 2.4 * q * 4; for (let y = 0; y < t; y++) { const f = y / t, ww = w * (f < 0.12 ? 0.18 : Math.sin(Math.min(1, (f - 0.1) / 0.9 * 1.02) * 3.0) ** 0.6) || 0.5; g.fillStyle = col(118, 116, 48, 0.62 + 0.45 * h(y, i + s * 5)); g.fillRect(Math.round(x0 - ww), Math.round(yb - y), Math.max(1, Math.round(ww * 2)), 1); } }      // poplars down both towpaths
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), geo = new THREE.PlaneGeometry(64, H / 4); { const n = geo.attributes.normal; for (let i = 0; i < 4; i++) n.setXYZ(i, 0, 1, 0); }
  const M = [-1, 1].map(s => { const m = new THREE.Mesh(geo, mat); m.position.set(s < 0 ? P.CANAL.gates[0][0] - 70 : P.CANAL.gates[1][1] + 70, 12 - H / 8, 0); m.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2; if (s > 0) m.position.y -= 1.2; m.name = 'far bank'; m.userData.far = 1; m.visible = false; scene.add(m); return m; });
  // landOn: the real land is drawn (outside.mjs)
  return { M, update(eye, landOn) { const on = !landOn && eye.y < 2.2 && Math.abs(eye.z) < 12 && eye.x > P.CANAL.gates[0][0] && eye.x < P.CANAL.gates[1][1]; if (M[0].visible !== on) M[0].visible = M[1].visible = on; } };
}
