// Cendrevoir: a little graffiti where it really turns up in a tidy old town: spray-can tags on the quay walls of the
// wharves beside the bridge arches (out of sight from the street), nothing on the church or the good facades. Tags are
// drawn on one canvas (bubble letters with an outline and drips, quick marker tags).
export function makeGraffiti(THREE, scene, P) {
  const H = (a, b) => { const h = Math.sin(a * 23.7 + b * 61.3) * 43758.5453; return h - Math.floor(h); };
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const g = cv.getContext('2d');
  const tag = (ox, oy, w, h, word, fill, line, bubble, seed) => {
    g.save(); g.translate(ox + w / 2, oy + h / 2); g.rotate((H(seed, 1) - 0.5) * 0.2); g.font = `${bubble ? 'bold' : 'italic'} ${h * (bubble ? 0.62 : 0.5)}px ${bubble ? 'Impact, sans-serif' : 'cursive, sans-serif'}`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (bubble) { g.lineWidth = h * 0.12; g.strokeStyle = line; g.strokeText(word, 0, 0, w * 0.92); g.fillStyle = fill; g.fillText(word, 0, 0, w * 0.92); }
    else { g.lineWidth = 5; g.strokeStyle = fill; g.strokeText(word, 0, 0, w * 0.9); }
    g.restore();
    g.fillStyle = bubble ? line : fill; for (let k = 0; k < (bubble ? 6 : 3); k++) { const x = ox + w * (0.15 + 0.7 * H(seed, k + 3)), y0 = oy + h * (0.62 + 0.15 * H(seed, k + 9)); g.fillRect(x, y0, 2, h * (0.12 + 0.25 * H(seed, k + 13))); }   // drips
  };
  tag(0, 0, 256, 128, 'KROM', '#c8ccd0', '#1a1a1e', true, 1);              // a silver piece with a black outline
  tag(256, 0, 256, 128, 'ZEPH', '#d8433a', '#20202a', true, 2);            // red on black
  tag(0, 128, 256, 128, 'ruz 67', '#e8e6e0', '', false, 3);                // marker tags (67: Bas-Rhin)
  tag(256, 128, 256, 128, 'NOE', '#2f5fb0', '#e8e4da', true, 4);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const out = [], add = (x, y, z, nx, nz, w, h, cell) => {
    const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, ((cell % 2) + uv.getX(k)) / 2, (uv.getY(k) + 1 - Math.floor(cell / 2)) / 2);
    geo.rotateY(Math.atan2(nx, nz)).translate(x + nx * 0.006, y, z + nz * 0.006); out.push(geo.toNonIndexed());
  };
  // the wharf walls (the quay wall face below the street, z = +-wharf, facing the canal) a few metres beside each bridge
  const zw = P.CANAL.wharf, yw = P.CANAL.yWharf;
  // west of each bridge (the wharf stairs are on the east side), one or both walls
  P.BRIDGES.forEach((b, i) => {
    for (const side of [-1, 1]) for (let j = 0; j < 2; j++) { if (H(i * 3 + j, side + 5) < 0.3) continue;
      const x = b.x - b.w / 2 - 2.4 - j * 7 - H(i + j, side) * 2.4, cell = Math.floor(H(i * 3 + j, side + 11) * 4), m = cell === 2;
      add(x, yw + 1.3 + H(i + j, side + 2) * 0.35, side * zw, 0, -side, m ? 1.3 : 2.3, m ? 0.65 : 1.15, cell); }
  });
  if (!out.length) return { n: 0 };
  const pos = [], nor = [], uvs = []; for (const g2 of out) { pos.push(...g2.attributes.position.array); nor.push(...g2.attributes.normal.array); uvs.push(...g2.attributes.uv.array); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m);
  return { n: out.length };
}
