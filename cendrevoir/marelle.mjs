// Cendrevoir: a hopscotch grid (marelle) the children chalked on the flags of Cour Est: terre, 1 to 8, ciel, each box drawn by
// hand and gone over, a few boxes scuffed. Rain washes it off (uW, the town's wetness); it is chalked again once the court has
// dried and lies under any snow. One draw, 6 mm over the paving.
export function makeMarelle(THREE, scene) {
  const C = document.createElement('canvas'); C.width = 128; C.height = 448; const g = C.getContext('2d'), h = n => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  const U = 52, line = (x0, y0, x1, y1, c, n) => { g.strokeStyle = c; for (let p = 0; p < 2; p++) { g.globalAlpha = 0.5 + 0.3 * p; g.lineWidth = 3.4 - p * 1.6; g.beginPath(); for (let k = 0; k <= 6; k++) { const t = k / 6, j = q => (h(n * 13 + k * 3 + q + p * 57) - 0.5) * 2.6; g[k ? 'lineTo' : 'moveTo'](x0 + (x1 - x0) * t + j(0), y0 + (y1 - y0) * t + j(1)); } g.stroke(); } g.globalAlpha = 1; };
  let n = 1; const box = (x, y, w, t, c, big) => { line(x, y, x + w, y, c, n++); line(x + w, y, x + w, y + U, c, n++); line(x + w, y + U, x, y + U, c, n++); line(x, y + U, x, y, c, n++); g.save(); g.translate(x + w / 2, y + U / 2); g.rotate((h(n) - 0.5) * 0.25); g.fillStyle = c; g.font = `${big ? 20 : 30}px "Comic Sans MS", cursive, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = 0.85; g.fillText(t, 0, 1); g.restore(); };
  const W = '#e9e6dc', B = '#a9c0d6', P = '#dcaeb6', Y = '#e0d3a0'; let y = 448 - U - 4;
  box(26, y, 76, 'TERRE', Y, 1); for (const [a, b] of [['1'], ['2'], ['3'], ['4', '5'], ['6'], ['7', '8']]) { y -= U + 1; if (b) { box(11, y, 52, a, P); box(65, y, 52, b, B); } else box(38, y, 52, a, W); } y -= U + 1; box(26, y, 76, 'CIEL', B, 1);
  g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 1500; k++) { g.globalAlpha = 0.25 + h(k) * 0.6; g.fillRect(h(k + 0.3) * 128, h(k + 0.6) * 448, 1 + h(k + 0.7) * 2, 1 + h(k + 0.1) * 2); }      // the stone's grain shows through the chalk
  for (const [x, yy, r] of [[60, 300, 20], [90, 180, 16], [44, 410, 14]]) { const q = g.createRadialGradient(x, yy, 0, x, yy, r); q.addColorStop(0, 'rgba(0,0,0,.6)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 1; g.fillStyle = q; g.fillRect(x - r, yy - r, 2 * r, 2 * r); }
  const t = new THREE.CanvasTexture(C); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.anisotropy = 4;
  const mat = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, opacity: 1 }), m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.85).rotateX(-Math.PI / 2), mat);
  m.position.set(37.2, 0.006, 42.3); m.rotation.y = 0.14; m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; scene.add(m); let k = 1;
  return { m, update(dt, wet, snow = 0) { const want = wet > 0.12 || snow > 0.02 ? 0 : 1; k = want ? Math.min(1, k + dt / 40) : Math.max(0, k - dt / 25); mat.opacity = k; m.visible = k > 0.01; } };
}
