// Where snow piles on a spray card: the alpha of the normal atlases, read by src/render/treelook.js (snowDepth). A smooth body
// over the twigs: their coverage blurred to about the width of one, lumpy.  A: coverage, w x h px at 1 / f of the full
// size; -> { H: 0 .. 1, wide: the coarse blur }
export function snowHeight(A, w, h, f) {
  const blur = (r, X) => { for (let n = 0; n < 2; n++) for (const [st, len, m] of [[1, w, h], [w, h, w]]) { const B = new Float32Array(w * h);
    for (let u = 0; u < m; u++) { const o = u * (st === 1 ? w : 1); let s = 0; for (let v = -r; v < len; v++) { if (v + r < len) s += X[o + (v + r) * st]; if (v - r - 1 >= 0) s -= X[o + (v - r - 1) * st]; if (v >= 0) B[o + v * st] = s / (2 * r + 1); } } X = B; } return X; };
  const wide = blur(Math.round(13 / f), A), fine = blur(Math.max(1, Math.round(4 / f)), A), H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x * f, Y = y * f, o = y * w + x, lump = Math.sin(X * 0.071 + Y * 0.043) * Math.sin(Y * 0.083 - X * 0.029 + 1.7) + 0.6 * Math.sin(X * 0.151 - Y * 0.117 + 0.6); H[o] = (0.6 * wide[o] + 0.3 * fine[o]) * (1 + 0.16 * lump); }
  return { H, wide };
}
