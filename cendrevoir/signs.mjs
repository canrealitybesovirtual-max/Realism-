// Cendrevoir: a small kit for painted things (hotelfront.mjs, kiosk.mjs): one canvas atlas and boxes, cylinders and panels
// merged into as few meshes as there are kinds of light on them. cell(w, h, draw) paints a cell and gives its uv rect.
export function signKit(THREE, merge, W = 1024, H = 1024) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8);
  let x = 0, y = 10, rowH = 0; const WHITE = [4 / W, 1 - 4 / H, 4 / W, 1 - 4 / H];
  function cell(w, h, draw) { if (x + w + 2 > W) { x = 0; y += rowH + 2; rowH = 0; } if (y + h > H) console.warn('sign atlas full', w, h); g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore(); const r = [(x + 0.5) / W, 1 - (y + h - 0.5) / H, (x + w - 0.5) / W, 1 - (y + 0.5) / H]; x += w + 2; rowH = Math.max(rowH, h); return r; }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const lists = new Map(), _c = new THREE.Color();
  // a geometry with its colour and its picture (a uv rect; none: plain paint), into the list of one material
  function add(list, geo, color, m, uv = null, face = null) {
    let q = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); if (m) q.applyMatrix4(m);
    const n = q.attributes.position.count, c = new Float32Array(n * 3), U = q.attributes.uv, R = uv ?? WHITE; _c.set(color);
    for (let i = 0; i < n; i++) { const on = uv && (face === null || (i / 6 | 0) === face), r = on ? R : WHITE; U.setXY(i, r[0] + (r[2] - r[0]) * U.getX(i), r[1] + (r[3] - r[1]) * U.getY(i)); if (on) c.set([1, 1, 1], i * 3); else c.set([_c.r, _c.g, _c.b], i * 3); }
    q.setAttribute('color', new THREE.BufferAttribute(c, 3)); (lists.get(list) ?? lists.set(list, []).get(list)).push(q); }
  const mesh = (list, mat) => { const L = lists.get(list); if (!L) return null; lists.delete(list); const m = new THREE.Mesh(merge(L), mat); return m; };
  const geo = list => { const L = lists.get(list); lists.delete(list); return merge(L); };
  return { cell, add, mesh, geo, tex, g, done: () => { tex.needsUpdate = true; } };
}
// letters with room round them: the largest size that fits
export function fit(g, t, x, y, w, px, font = 'bold $px Georgia, serif') { let s = px; do { g.font = font.replace('$', s); s -= 1; } while (g.measureText(t).width > w && s > 5); g.fillText(t, x, y); }
export const wear = (g, w, h, n, seed = 1, a = 0.12) => { let s = seed * 7919 % 2147483647 || 1; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(30,24,16,${a * r()})` : `rgba(255,250,235,${a * r()})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 3); } };
