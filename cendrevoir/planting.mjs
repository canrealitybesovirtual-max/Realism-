// Cendrevoir: what grows in the town's pots, baskets, boxes and beds through the year. The plants are clutter.mjs's own
// instanced card plants; a season swaps the picture on the cards (an atlas of the same five cells: clipped box, a leafy
// clump, its flowers, lavender, a fern) and the flowers' colours:
// - pots, lamp-post baskets, bridge and window boxes: geraniums from mid-May (after the Ice Saints) to the end of October,
//   winter heather until mid-March, then pansies and primroses;
// - the Belvedere parterre: asters in autumn, violas over the winter (few flowers till March), tulips from mid-April, summer bedding from late May;
// - lavender flowers from mid-June to August (and still on 2 October, as drawn), grey-green in the cold months.
const h1 = (i, k = 0) => { const x = Math.sin(i * 127.1 + k * 311.7 + 3.7) * 43758.5453; return x - Math.floor(x); };
const HEATHER = ['#c8789e', '#efe6ea', '#a65a92', '#d89ab8'], PANSY = ['#e6bc2e', '#6a4cb4', '#f0ece2', '#d06a24', '#3e4fa8', '#e8d070'], TULIP = ['#cf3226', '#e6b42e', '#e2688c', '#f2ece2', '#5e2650', '#e07a2a'], BED = ['#d8322a', '#ea86a4', '#f4efe8', '#e85a3a'], MUMS = ['#c84a6a', '#e8d8c8', '#d8902a', '#8a5ab8', '#b8282a'];
export function makePlanting(THREE, o) {
  const { mat, canvas, list, M } = o, mats = { base: mat };
  // ---------------------------------------------------------------- the season cards
  function sheet(kind) {
    const cv = document.createElement('canvas'); cv.width = canvas.width; cv.height = canvas.height; const g = cv.getContext('2d'); g.drawImage(canvas, 0, 0); g.clearRect(64, 0, 192, 64);
    let s = kind.length * 977 + 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const leaf = (x, y, rx, ry, a, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 6.283); g.fill(); g.restore(); }, stem = (x0, y0, x1, y1, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (r() - 0.5) * 6, (y0 + y1) / 2, x1, y1); g.stroke(); };
    const grey = v => { const c = Math.floor(150 + 105 * v); return `rgb(${c},${c},${c})`; };
    if (kind === 'winter') {                                          // heather: a brush of fine upright sprigs set with tiny leaves; the bells packed along the tops
      for (let i = 0; i < 46; i++) { const x = 68 + r() * 56, y = 8 + r() * 22; stem(96 + (x - 96) * 0.35, 63, x, y, 1, '#4c5438'); for (let k = 0; k < 11; k++) { const t = k / 11; leaf(x + (96 + (x - 96) * 0.35 - x) * t, y + (63 - y) * t, 1.2, 1.2, 0, r() < 0.5 ? '#5e7048' : '#4a5c3a'); } }
      for (let i = 0; i < 26; i++) { const x = 132 + r() * 56, y = 6 + r() * 18, x0 = 160 + (x - 160) * 0.4; for (let k = 0; k < 13; k++) { const t = k / 13 * 0.62; leaf(x + (x0 - x) * t + (r() - 0.5) * 2.4, y + (60 - y) * t, 1.3, 1.1, 0, grey(0.45 + r() * 0.55)); } }
    } else if (kind === 'spring') {                                    // pansies: a low mound of scalloped leaves; round faces with a dark mask and a yellow eye
      for (let i = 0; i < 34; i++) { const a = r() * 6.283, q = 4 + r() * 21; leaf(96 + Math.cos(a) * q, 38 + Math.sin(a) * q * 0.9, 5.4, 3.4, r() * 3, ['#4c7434', '#5a8840', '#406430'][i % 3]); }
      for (let i = 0; i < 9; i++) { const x = 140 + (i % 3) * 20 + (r() - 0.5) * 9, y = 12 + Math.floor(i / 3) * 19 + (r() - 0.5) * 9; for (let k = 0; k < 5; k++) leaf(x + Math.cos(k * 1.257 - 1.57) * 3.4, y + Math.sin(k * 1.257 - 1.57) * 3.4, 3.7, 3.3, 0, grey(k < 2 ? 0.95 : 0.72)); leaf(x - 1.8, y + 0.6, 1.6, 1.1, 0.5, '#2a2030'); leaf(x + 1.8, y + 0.6, 1.6, 1.1, -0.5, '#2a2030'); leaf(x, y + 2.4, 1.4, 1.7, 0, '#2a2030'); leaf(x, y + 0.6, 0.8, 0.8, 0, '#f0c020'); }
    } else {                                                          // tulips: grey-green strap leaves; cups on straight stems
      for (let i = 0; i < 22; i++) { const x = 70 + r() * 52, y = 12 + r() * 22; stem(96 + (x - 96) * 0.45, 63, x, y, 3.4 - r() * 1.2, ['#64885a', '#567a4c', '#739666'][i % 3]); }
      for (let i = 0; i < 9; i++) { const x = 136 + (i % 5) * 12 + r() * 4, y = 9 + (i % 3) * 8 + r() * 4; stem(160 + (x - 160) * 0.7, 63, x, y + 6, 1.4, '#6f8f5e'); leaf(x, y + 2, 3.7, 5.2, 0, grey(0.8)); leaf(x - 2, y + 1, 1.9, 5, 0.12, grey(1)); leaf(x + 2.1, y + 1, 1.8, 5, -0.12, grey(0.62)); }
    }
    // lavender out of flower: a grey-green cushion of narrow leaves
    for (let i = 0; i < 44; i++) { const x = 196 + r() * 56, y = 18 + r() * 24; stem(224 + (x - 224) * 0.3, 63, x, y, 1.2, ['#7f8f70', '#93a184', '#6e7e60'][i % 3]); }
    const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; const m = mat.clone(); m.map = t; return m;
  }
  const matOf = k => mats[k] ??= sheet(k);
  // ---------------------------------------------------------------- phases
  const boxPhase = x => x >= 138 && x < 303 ? 'base' : x >= 303 || x < 75 ? 'winter' : 'spring', bedPhase = x => x >= 245 && x < 320 ? 'base' : x >= 320 || x < 62 ? 'viola' : x < 100 ? 'spring' : x < 131 ? 'tulip' : x < 143 ? 'bare' : 'bed';
  // violas hold a flower here and there through the frosts: a third of the bed's flower cards
  const FULL = new Map(), FEW = new Map(), few = g => { const o = g.clone(), n = Math.floor((g.index ? g.index.count : g.attributes.position.count) / 18) * 6; o.setDrawRange(0, n); return o; };
  const KEEP = new Map(), cc = new THREE.Color();
  function dress(e, phase, i0) {
    const im = e.im; if (!im) return; im.material = matOf(phase === 'bed' || phase === 'bare' ? 'base' : phase === 'viola' ? 'spring' : phase);
    if (e.role === 'bed') im.geometry = phase === 'viola' ? FEW.get(im) ?? FEW.set(im, few(im.geometry)).get(im) : FULL.get(im) ?? FULL.set(im, im.geometry).get(im);
    if (e.role === 'leaf') { im.visible = im.userData.show = phase !== 'bare'; return; }
    im.visible = im.userData.show = phase !== 'bare' && !(e.trail && phase !== 'base');
    if (phase === 'bare' || !im.instanceColor) return; if (!KEEP.has(im)) KEEP.set(im, im.instanceColor.array.slice());
    if (phase === 'base') im.instanceColor.array.set(KEEP.get(im));
    else { const pal = { winter: HEATHER, spring: PANSY, viola: PANSY, tulip: TULIP, bed: BED }[phase], n = im.count; for (let i = 0; i < n; i++) { const k = e.role === 'bed' ? Math.floor(h1(Math.floor(i / 7), i0) * pal.length) : Math.floor(h1(i, i0) * pal.length); cc.set(pal[k]).multiplyScalar(0.88 + 0.2 * h1(i, 9)).toArray(im.instanceColor.array, i * 3); } }
    im.instanceColor.needsUpdate = true;
  }
  // the kit atlas's flower box (window boxes and balconies): the cell painted again
  const K = M.kit?.map, KB = K && { x: 192, y: 48, w: 64, h: 32 }; let kept = null;                      // (its flowers are the red and pink texels; the leaves the green ones)
  function windowBoxes(phase) {
    const g = K?.image?.getContext?.('2d', { willReadFrequently: true }); if (!g) return; const im = g.getImageData(KB.x, KB.y, KB.w, KB.h), D = im.data; kept ??= D.slice();
    let s = 91; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, P = phase === 'winter' ? [[200, 122, 158], [236, 226, 230], [160, 92, 144]] : [[226, 186, 50], [106, 78, 178], [238, 234, 224], [204, 104, 40]], G = phase === 'winter' ? [[74, 90, 58], [60, 76, 50]] : null;
    for (let y = 0; y < KB.h; y++) for (let x = 0; x < KB.w; x++) { const i = (y * KB.w + x) * 4, j = i; let a = kept[i], b = kept[i + 1], c = kept[i + 2]; const bloom = a > b * 1.25 && a > 90;
      if (phase !== 'base') { if (bloom) { const p = P[Math.floor(h1(Math.floor(x / 5), Math.floor(y / 6)) * P.length)], k = 0.75 + 0.35 * r(); a = p[0] * k; b = p[1] * k; c = p[2] * k; } else if (G && b > a * 1.1) { const p = G[Math.floor(r() * 2)]; a = p[0]; b = p[1]; c = p[2]; } }
      D[j] = a; D[j + 1] = b; D[j + 2] = c; }
    g.putImageData(im, KB.x, KB.y); K.needsUpdate = true;
  }
  let was = {};
  function set(S) {
    const x = S.sd, b = boxPhase(x), p = bedPhase(x), lav = (x >= 162 && x < 300) ? 'base' : 'spring', mk = x >= 262 && x < 331 ? 'base' : x >= 331 || x < 45 ? 'winter' : x < 125 ? 'spring' : 'bed';
    if (b !== was.b) { list.filter(e => !e.group).forEach((e, i) => dress(e, b, i)); windowBoxes(b); }
    if (p !== was.p) list.filter(e => e.group === 'bed').forEach((e, i) => dress(e, p, i));
    if (o.uBed) o.uBed.value = { base: 1, viola: 0.55, spring: 0.75, tulip: 0.8, bare: 0.1, bed: 1 }[p];
    if (lav !== was.l) list.filter(e => e.group === 'lav').forEach(e => { e.im && (e.im.material = matOf(lav)); });
    if (mk !== was.m) list.filter(e => e.group === 'market').forEach((e, i) => dress(e, mk, i));
    was = { b, p, l: lav, m: mk };
  }
  return { set, mats };
}
