// Cendrevoir: the rugs of the houses, woven pixel by pixel into the picture atlas (shopart.mjs adds these cells). Eleven
// room rugs (3:2) and eight runners for the bedsides, in the faded wool, linen and cotton a house collects: knotted
// medallions, a Bokhara, kilims, a Berber, rag rugs, Kelsch linen, an Aubusson. Every weft has its own
// tone (the abrash of hand dyed wool), the middle is trodden paler, the short ends are fringed.
export const RUG_W = [128, 88], RUG_R = [128, 52];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
// a pattern: (x, y from the middle, half width, half height, distance from the edge) -> index into its colours
const step = (v, n) => Math.floor(v / n);
const band = (e, x, y, a, b, u) => e >= a && e < b ? ((x + y + u) & 3) < 2 : false;
function medallion(k) { return (x, y, W, H, e, ax, ay) => {
  if (e < 2) return 1; if (e < 4) return 2; if (e < 11) { const t = ax / W > ay / H ? ay : ax, m = (t + 400) % 9; return e === 4 || e === 10 ? 3 : m === 4 && e > 5 && e < 9 ? 2 : Math.abs(m - 4) + Math.abs(e - 7) < 3 ? 0 : 1; } if (e === 11) return 2;
  const cw = W - 12, ch = H - 12, q = Math.pow(ax / cw, 1.15) + Math.pow(ay / ch, 1.15), s = step(ax, 3) * 3 / (cw * 0.62) + step(ay, 3) * 3 / (ch * 0.78);
  if (q > 1.32 + 0.06 * Math.cos(ax * 0.9)) return q > 1.42 && ((ax * 3 + ay * 5) % 11 === 0) ? 2 : 1;
  if (s < 0.24) return s < 0.1 ? 2 : 3; if (s < 0.62) return ((ax + ay * k) % 7 === 0) ? 2 : 1; if (s < 0.7) return 2; if (s < 0.8) return 3;
  const f = (ax * 5 + ay * 3 * k) % 17, g = (ax * 2 + ay * 7) % 13; return f === 0 && g < 7 ? 2 : f < 2 && g > 9 ? 3 : 0; }; }
const herati = (x, y, W, H, e, ax, ay) => { if (e < 3) return 1; if (e < 9) return e === 3 || e === 8 ? 2 : (ax / W > ay / H ? ay : ax) % 6 < 3 ? 3 : 1; const u = ((ax + 5) % 14) - 7, v = ((ay + (step(ax + 5, 14) & 1) * 5) % 11) - 5, d = Math.abs(u) + Math.abs(v); return d === 0 ? 2 : d === 2 ? 3 : d === 5 ? 2 : d === 6 && (u ^ v) & 1 ? 1 : 0; };
const bokhara = (x, y, W, H, e, ax, ay) => { if (e < 2) return 1; if (e < 9) return e === 2 || e === 8 ? 2 : ((ax / W > ay / H ? ay : ax) + e) % 5 < 2 ? 1 : 3; const u = Math.abs(((ax + 10) % 20) - 10), v = Math.abs(((ay + 7) % 15) - 7), o = Math.max(u * 0.72, v, (u * 0.72 + v) * 0.72); return o < 1.3 ? 2 : o < 2.6 ? 1 : o < 3.6 ? ((x < 0) !== (y < 0) ? 2 : 3) : o < 4.6 ? 1 : 0; };
const kilim = (x, y, W, H, e, ax, ay) => { if (e < 5) return step(e, 1) % 2 && (ax / W > ay / H ? ay : ax) % 8 < 4 ? 2 : 1; const cw = 25, i = step(ax + cw / 2, cw), u = Math.abs(((ax + cw / 2) % cw) - cw / 2), d = step(u, 2) * 2 / (cw / 2) + step(ay, 2) * 2 / (H - 6); return d < 0.22 ? 2 : d < 0.46 ? 3 : d < 0.7 ? (i & 1 ? 1 : 2) : d < 0.88 ? 3 : d < 1 ? 2 : (step(u, 2) + step(ay, 2)) % 5 === 0 ? 3 : 0; };
const bands = (x, y, W, H, e, ax, ay) => { const t = step(ax, 1) % 30; if (e < 2) return 1; return t < 7 ? 0 : t < 9 ? 1 : t < 17 ? (Math.abs((ay % 8) - 4) + Math.abs(t - 13) < 4 ? 2 : 3) : t < 19 ? 1 : t < 25 ? 0 : ((ay + t) & 3) < 2 ? 3 : 0; };
const berber = (x, y, W, H, e, ax, ay) => { const u = ((x + 400) % 32) - 16, v = ((y + 400) % 28) - 14, d = Math.abs(u) / 16 + Math.abs(v) / 14; return Math.abs(d - 1) < 0.075 ? 1 : d < 0.18 ? 2 : (u * v) % 53 === 7 ? 3 : 0; };
const rag = s => (x, y) => { const k = step(x + 400, 3), h = (k * 2654435761 >>> 7) % 97 + s; return (k % 11 === 5) ? 2 : h % 5 === 0 ? 1 : h % 5 === 1 ? 3 : h % 7 === 2 ? 2 : 0; };
const kelsch = (x, y, W, H, e) => { if (e < 2) return 1; const a = ((x + 400) % 14) < 5, b = ((y + 400) % 14) < 5, c = ((x + 400) % 14) === 9 || ((y + 400) % 14) === 9; return a && b ? 1 : a || b ? 3 : c ? 2 : 0; };
const aubusson = (x, y, W, H, e, ax, ay) => { if (e < 5) return e === 4 ? 2 : 1; const q = Math.pow(ax / (W - 9), 2) + Math.pow(ay / (H - 9), 2), a = Math.atan2(y, x), w = 0.62 + 0.05 * Math.sin(a * 12); const rose = (u, v, r) => { const d = Math.hypot(x - u, y - v); return d < r * 0.45 ? 3 : d < r ? ((x + y) & 1 ? 3 : 4) : 0; };
  if (Math.abs(q - w) < 0.05) return (step(a * 8 + 40, 1) & 1) ? 5 : 2; let c = 0; for (const [u, v] of [[0, 0], [5, 3], [-5, 2], [1, -5], [W - 20, H - 17], [W - 20, 17 - H], [20 - W, H - 17], [20 - W, 17 - H]]) c = rose(u, v, Math.abs(u) > 9 ? 5 : 4) || c; if (c) return c; if (q < 0.09 && ((x * 3 + y) % 5 === 0)) return 5; return 0; };
const stripes = (x, y, W, H, e) => { const t = (y + 400) % 16; return e < 2 ? 1 : t < 2 ? 1 : t === 4 || t === 13 ? 2 : t > 6 && t < 11 ? 3 : 0; };
// colours: field, dark, light, accent (wool that has seen thirty years of sun)
const SET = [
  [medallion(1), ['#98584a', '#4d5668', '#d9ccb0', '#a08a66']], [medallion(2), ['#5f6c80', '#7d4c44', '#d8cdb4', '#a98f66']], [herati, ['#8d6558', '#4c505c', '#cdbf9f', '#a47c5c']], [bokhara, ['#8f5248', '#463c40', '#d6c8ac', '#a8745a']],
  [kilim, ['#b09674', '#5d4a42', '#dccfb2', '#a4644c']], [bands, ['#8b928c', '#50565c', '#ddd3bc', '#a67e5e']], [berber, ['#ddd4c0', '#5f564e', '#a37a58', '#cfc4ac']], [rag(3), ['#b8ab98', '#7b8a96', '#dfd6c4', '#a87f72']],
  [kelsch, ['#ddd6c6', '#64789a', '#a9b2bf', '#a3aebf']], [aubusson, ['#d2c5a8', '#8b967e', '#b99c66', '#b57f78', '#c99a8e', '#7e8a68']], [stripes, ['#cfc4ac', '#7a8690', '#a08a6a', '#dcd3be']],
  // the runners
  [medallion(1), ['#8c5a54', '#58564c', '#d8cbb0', '#a48c68']], [kilim, ['#8a9292', '#5a4c48', '#dbd0b8', '#ab7a5e']], [rag(11), ['#a7a08e', '#a0665a', '#ddd4c0', '#6f7e8a']], [berber, ['#d9cfba', '#6e5c50', '#8f7a64', '#cbbfa6']],
  [stripes, ['#c2a98a', '#8a5a4c', '#6d7884', '#d8ccb2']], [kelsch, ['#dcd4c4', '#9c6058', '#c2a79c', '#c3aaa0']], [herati, ['#6c7566', '#463f3a', '#cdbf9f', '#a4785c']], [bands, ['#a88a6a', '#5a4a44', '#dbd0b6', '#7c8a84']],
];
const paint = ([f, cols]) => (g, r) => { const [w, h] = g.__s, im = g.createImageData(w, h), D = im.data, C = cols.map(hex), W = w / 2 - 3, H = h / 2; let ab = 1;
  const ro = Array.from({ length: w }, () => (ab = Math.max(0.93, Math.min(1.06, ab + (r() - 0.5) * 0.04))));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = i - w / 2 + 0.5, y = j - h / 2 + 0.5, xi = Math.floor(x), yi = Math.floor(y), ax = Math.floor(Math.abs(x)), ay = Math.floor(Math.abs(y)); let c;
    if (ax >= W) c = j % 3 === 2 ? [96, 76, 56] : [206, 196, 172];                                                    // the fringe, floor between its threads
    else { const e = Math.floor(Math.min(W - Math.abs(x), H - Math.abs(y))), k = f(xi, yi, W, H, e, ax, ay); c = C[Math.min(k, C.length - 1)] ?? C[0]; }
    const wear = 1 + 0.07 * Math.max(0, 1 - Math.hypot(x / W, y / H)), t = ro[i] * wear * (0.955 + r() * 0.07) * ((i + j) & 1 ? 1 : 0.975), o = (j * w + i) * 4; for (let q = 0; q < 3; q++) D[o + q] = Math.min(255, c[q] * t); D[o + 3] = 255; }
  g.putImageData(im, g.__x, g.__y); };
export const RUGCELLS = SET.map((s, i) => [`rug${i}`, ...(i < 11 ? RUG_W : RUG_R), paint(s)]);
// which rug lies here: by shape and by a seed of its own (no random draws)
export function rugOf(w, d, seed) { const run = Math.max(w, d) / Math.min(w, d) > 1.95, n = run ? 8 : 11; return `rug${(run ? 11 : 0) + (seed >>> 0) % n}`; }
