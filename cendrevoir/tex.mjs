// Cendrevoir pixel textures: drawn once per load on small canvases, pixel by pixel, 32 texels per metre
// (TILE in build.mjs gives metres per repeat). Hand-pixel shading: every stone, brick, slab and slate has a
// light top-left edge and a dark bottom-right edge, a few speckles, and its own tone. Wall and roof
// textures are near-neutral so the per-building colour (vertex colour) tints them.
// Palette from the chat: desaturated slate blues and greys, warm ambers, brick reds.
import { boughArt, grainTex } from './squares.mjs';
import { artTexture } from './shopart.mjs';
import { WET } from './wet.mjs';
import { TILE } from './build.mjs';
import { LEAF, BARK } from './photo.mjs';
import { SIGNS } from './plan.mjs';
import { rainUniforms, RAIN_DECL, RINGS } from './rainglsl.mjs';
import { WATER, WAVE_GLSL } from './watersim.mjs';
import { PROP_ATLAS, propAtlasRGBA } from './props.mjs';

const PX = 32;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mul = (c, k) => c.map(v => Math.max(0, Math.min(255, Math.round(v * k))));

class Px {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); }
  set(x, y, c, a = 255) { x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h; const k = (y * this.w + x) * 4; this.d[k] = c[0]; this.d[k + 1] = c[1]; this.d[k + 2] = c[2]; this.d[k + 3] = a; }
  fill(c) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.set(x, y, c); }
  // a shaded block: light top / left, dark bottom / right, speckles; wraps across the tile edges
  block(x0, y0, w, h, c, r, speck = 0.06) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let k = 1;
      if (y === 0 || x === 0) k = 1.13; if (y === h - 1 || x === w - 1) k = 0.8;
      if (r() < speck) k *= r() < 0.5 ? 0.88 : 1.1;
      this.set(x0 + x, y0 + y, mul(c, k));
    }
  }
}
const pick = (r, list) => list[Math.floor(r() * list.length)];

// brickwork at 60 px a metre (SIZE): 23.5 x 6.7 cm bricks with 1.6 cm joints, running bond, now and then a pair of headers.
// At 32 px the thinnest joint was 3 cm wide and the walls looked built of toy bricks
function bond(p, r, mortar, tones, burnt, kb, lo, span) {
  const mt = hex(mortar), T = tones.map(hex), B = hex(burnt); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(mt, 0.88 + r() * 0.2));
  for (let y = 0, row = 0; y < p.h; y += 5, row++) for (let x = row % 2 ? 7 : 0, e = x + p.w; x < e - 0.5; x += 15) {
    const one = () => mul(r() < kb ? B : pick(r, T), lo + r() * span); if (r() < 0.06) { p.block(x, y, 7, 4, one(), r, 0.12); p.block(x + 8, y, 6, 4, one(), r, 0.12); } else p.block(x, y, 14, 4, one(), r, 0.12); }
}
const GEN = {
  setts(p, r) {           // granite setts ~10 x 16 cm in rows, offset
    p.fill(hex('#6b665d'));                                    // sandy grit in the joints, never black
    const tones = ['#8f8a81', '#9a958c', '#a49d92', '#85807a', '#968b80', '#8f8077', '#a3978a'].map(hex);   // grey, buff and a few rosy granites, as in Colmar
    for (let y = 0; y < p.h; y += 4) { let x = Math.floor(r() * 6); while (x < p.w + 6) { const w = 4 + Math.floor(r() * 3); p.block(x, y, w - 1, 3, mul(pick(r, tones), 0.92 + r() * 0.16), r); x += w; } }
  },
  wharf(p, r) {           // wharf setts: darker, damp
    p.fill(hex('#504d47'));
    const tones = ['#75726a', '#807c73', '#6c6a64', '#88837a', '#7a7068'].map(hex);
    for (let y = 0; y < p.h; y += 4) { let x = Math.floor(r() * 6); while (x < p.w + 6) { const w = 4 + Math.floor(r() * 3); p.block(x, y, w - 1, 3, mul(pick(r, tones), 0.9 + r() * 0.15), r); x += w; } }
  },
  flags(p, r) {           // 50 cm stone flags with offset rows
    p.fill(hex('#6f685d'));
    const tones = ['#968d80', '#a1978a', '#8f8679', '#a89d8e', '#9a8a7e'].map(hex);     // Vosges sandstone and granite: warm greys (under a blue sky a neutral grey reads as slate)
    for (let y = 0; y < p.h; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < p.w + 16; x += 16) p.block(x, y, 15, 15, mul(pick(r, tones), 0.94 + r() * 0.1), r, 0.08);
  },
  grass(p, r) {
    const tones = ['#55663f', '#5f7046', '#4b5a37', '#66784a', '#59693f'].map(hex);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, pick(r, tones));
    for (let k = 0; k < p.w * p.h / 18; k++) { const x = Math.floor(r() * p.w), y = Math.floor(r() * p.h); p.set(x, y, hex('#768a52')); p.set(x, y - 1, hex('#6c7f4b')); }
    for (let k = 0; k < p.w * p.h / 400; k++) p.set(Math.floor(r() * p.w), Math.floor(r() * p.h), pick(r, ['#c9b56a', '#b9a3c4', '#d8d2c0'].map(hex)));
  },
  straw(p, r) {           // hay and straw: stalks lying across one another, light over dark
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const v = 96 + 34 * r(); p.set(x, y, [v * 1.06, v * 0.9, v * 0.52]); }
    for (let k = 0; k < 230; k++) { let x = r() * 64, y = r() * 64; const a = (r() < 0.62 ? 0.25 : 1.3) * (r() - 0.5) * 2.4 + (r() < 0.25 ? 1.5 : 0), n = 7 + r() * 17, v = 116 + 118 * (k / 230) * (0.55 + 0.6 * r()), g = r() * 0.08; for (let i = 0; i < n; i++) { const X = Math.floor(x) & 63, Y = Math.floor(y) & 63; p.set(X, Y, [v * 1.05, v * (0.9 + g), v * (0.52 + g)]); if (i % 3) p.set(X, (Y + 1) & 63, [v * 0.55, v * 0.45, v * 0.25]); x += Math.cos(a); y += Math.sin(a); } }
  },
  garden(p, r) {          // a kitchen garden: dug soil, darker clods and crumbs, a few stones (the crops are plants: crops.mjs)
    const soil = ['#3b3024', '#45382a', '#342a20', '#4a3c2c'].map(hex);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(pick(r, soil), 0.9 + r() * 0.2));
    for (let i = 0; i < p.w * p.h / 18; i++) { const x = Math.floor(r() * p.w), y = Math.floor(r() * p.h); p.set(x, y, mul(soil[2], 0.7)); p.set((x + 1) % p.w, y, mul(soil[3], 1.15)); }   // clods: a shadowed and a lit side
    for (let i = 0; i < p.w * p.h / 300; i++) p.set(Math.floor(r() * p.w), Math.floor(r() * p.h), hex('#8a8170'));   // small stones
  },
  brick(p, r) { bond(p, r, '#cbc6bb', ['#aea39b', '#bcada3', '#a0968e', '#c3b5aa', '#ada49d'], '#7c706a', 0.06, 0.92, 0.14); },   // nearly grey: each house's own colour is multiplied in (red on red gave crimson fronts)
  quay(p, r) { bond(p, r, '#91887b', ['#8a5d4d', '#956856', '#7f5547', '#7e6153', '#9a7561'], '#634539', 0.07, 0.88, 0.18); },   // quay brick: darker, damp (the green comes as slime and moss in the weathering pass, not whole green bricks)
  stone(p, r) {           // ashlar, neutral (tinted per building)
    // lime mortar joints a little darker than the stone, never black; every block its own grey, buff or rosy tone; worn, not bevelled.
    // 64 px a metre: the joints are 1.5 cm wide (at 32 px they were 3 to 4, and the parapets looked laid of loose blocks)
    p.fill(hex('#aea798'));
    for (let y = 0; y < p.h; y += 20) { let x = Math.floor(r() * 20); while (x < p.w + 36) { const w = 20 + Math.floor(r() * 18), g = 196 + Math.floor(r() * 44), t = r(), C = t < 0.2 ? [g + 5, g - 4, g - 14] : t < 0.3 ? [g + 4, g - 7, g - 10] : t < 0.42 ? [g - 8, g - 6, g - 4] : [g, g - 3, g - 9], f = r() * 6;
      for (let yy = 0; yy < 19; yy++) for (let xx = 0; xx < w - 1; xx++) { if ((xx === 0 || xx === w - 2) && (yy === 0 || yy === 18) && r() < 0.7) continue;
        const v = 1 + 0.018 * Math.sin(xx * 0.5 + f + Math.sin(yy * 0.4 + f)) + 0.014 * Math.sin(yy * 0.7 + xx * 0.13 + f * 2);      // the bed of the stone, barely seen
        p.set(x + xx, y + yy, mul(C, v * (yy === 0 ? 1.04 : yy === 18 ? 0.88 : xx === w - 2 ? 0.94 : 1) * (0.97 + r() * 0.06) * (r() < 0.03 ? 0.9 : 1))); } x += w; } }
  },
  plaster(p, r) {         // lime render: soft blotches and speckle
    const base = 222;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const b = Math.sin(x * 0.37 + Math.sin(y * 0.21) * 2) * 4 + Math.sin(y * 0.29 + x * 0.11) * 4, g = base + b + (r() - 0.5) * 10;
      p.set(x, y, [g, g - 2, g - 6]);
    }
  },
  roof(p, r) {            // slates: 20 cm courses, staggered, neutral (tinted per roof)
    p.fill(hex('#5a5a5a'));
    for (let y = 0, row = 0; y < p.h; y += 6, row++) for (let x = row % 2 ? 4 : 0; x < p.w + 9; x += 8 + (r() < 0.3 ? 1 : 0)) {
      const g = 175 + Math.floor(r() * 50);
      for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 8; xx++) { const k = yy === 5 ? (xx < 1 || xx > 6 ? 0.42 : 0.66) : yy === 4 && (xx < 1 || xx > 6) ? 0.72 : yy === 0 ? 0.86 : xx === 7 ? 0.84 : 1; p.set(x + xx, y + yy, mul([g, g, g + 4], k * (0.97 + r() * 0.06))); }
    }
  },
  door(p, r) {            // painted timber planks, deep green-blue
    const c = hex('#2f4a4f');
    for (let x = 0; x < p.w; x++) for (let y = 0; y < p.h; y++) p.set(x, y, mul(c, (x % 5 === 0 ? 0.6 : 1) * (0.92 + r() * 0.12)));
  },
  wood(p, r) {
    const c = hex('#4a3527');
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(c, (y % 6 === 0 ? 0.6 : 1) * (0.88 + r() * 0.2)));
  },
  iwood(p, r) {           // interior oak: a light neutral grain; each piece's own colour (oak, dark oak, painted) sets the shade
    const lines = []; for (let y = 0; y < p.h; y++) lines.push(0.9 + r() * 0.12);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const g = lines[y] * (1 + 0.05 * Math.sin(x * 0.21 + y * 0.9) * Math.sin(x * 0.047 + y)) * (0.96 + r() * 0.06), v = Math.min(255, 228 * g);
      p.set(x, y, [v, v * 0.97, v * 0.93]);
    }
    for (let k = 0; k < p.w / 10; k++) { const y = Math.floor(r() * p.h), x0 = Math.floor(r() * p.w); for (let x = 0; x < 3 + r() * 8; x++) p.set((x0 + x) % p.w, y, [176, 166, 154]); }   // pores and short dark streaks
  },
  metal(p, r) { const c = hex('#2b2e31'); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(c, 0.9 + r() * 0.2)); },
  galva(p, r) {           // galvanised and weathered iron: a light spangle, each piece's own colour sets the shade
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul([226, 230, 232], 0.9 + r() * 0.1 - ((x * 5 + y * 3) % 23 < 3 ? 0.07 : 0)));
  },
  bed(p, r) { const t = ['#2c2a22', '#33302a', '#26241d'].map(hex); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, pick(r, t)); },
  water(p, r) {           // dark canal water with pixel ripples (scrolled by the game)
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const w = (Math.sin(x * 0.4 + Math.sin(y * 0.31) * 2.3 + Math.sin(y * 0.09 + x * 0.05) * 3) * 0.5 + 0.5) * (0.75 + 0.25 * Math.sin(x * 0.13 + y * 0.21)), c = w > 0.9 ? hex('#30463f') : w > 0.55 ? hex('#293c38') : hex('#22332f');
      p.set(x, y, mul(c, 0.94 + r() * 0.1));
    }
  },
  far(p, r) {             // fields beyond the walls (8 m tile, 8 px per metre)
    const t = ['#58683f', '#61704a', '#6d6f45', '#525f3c'].map(hex);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, pick(r, t));
  },
  hills(p, r) { const t = ['#5f6b62', '#66726a', '#59655d'].map(hex); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, pick(r, t)); },
  bark(p, r) { const c = hex('#4b4239'); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(c, (x % 3 === 0 ? 0.75 : 1) * (0.85 + r() * 0.3))); },
  leaf(p, r) {            // plane trees in early October: green turning amber
    const t = ['#6b7a3c', '#7d8040', '#8f7a35', '#a07a2e', '#5e6e36'].map(hex);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(pick(r, t), 0.85 + r() * 0.3));
  },
  sandstone(p, r) {      // Alsace church ashlar: yellow Rouffach sandstone with pink Vosges blocks mixed in; courses 0.31-0.5 m
    p.fill(hex('#8c7860'));
    const tones = ['#cdb08a', '#c4a57e', '#d6bb94', '#bd9f78', '#c9a985', '#cdb08a', '#c4a57e', '#b98a7c', '#ad7d70', '#c2927f'].map(hex);
    for (let y = 0, row = 0; y < p.h; row++) {
      const hgt = [13, 10, 16, 13, 10, 13, 16, 10, 13, 14][row % 10];   // ten courses = 128 px = one 4 m tile
      let x = Math.floor(r() * 30);
      const x0 = x;
      while (x < x0 + p.w) { const w = Math.min(20 + Math.floor(r() * 25), x0 + p.w - x); p.block(x, y, w - 1, hgt - 1, mul(pick(r, tones), 0.9 + r() * 0.18), r, 0.07); x += w; }
      y += hgt;
    }
    for (let k = 0; k < p.w * p.h / 60; k++) { const x = Math.floor(r() * p.w), y = Math.floor(r() * p.h); p.set(x, y, mul(hex('#a08a6c'), 0.8 + r() * 0.3)); }
  },
  gres(p, r) {           // the castle's ashlar: pink-grey Vosges sandstone, bossed blocks with a dressed margin, lichen and soot; ten courses in 3.4 m
    p.fill(hex('#978174')); const tones = ['#a98476', '#a27c6f', '#b08c7d', '#9a776c', '#a58073', '#ab887a', '#96756b', '#a88a7e'].map(hex), lich = ['#b9b19c', '#8f8b74', '#a8a28c'].map(hex);
    for (let y = 0, row = 0; y < p.h; row++) { const hgt = [13, 12, 14, 13, 11, 13, 14, 12, 13, 13][row % 10]; let x = Math.floor(r() * 24); const x0 = x;
      while (x < x0 + p.w) { let w = 16 + Math.floor(r() * 15); if (x0 + p.w - x - w < 12) w = x0 + p.w - x; const c = mul(pick(r, tones), 0.92 + r() * 0.14); for (let v = 0; v < hgt - 1; v++) for (let u = 0; u < w - 1; u++) { if ((u < 1 || u > w - 3) && (v < 1 || v > hgt - 3) && r() < 0.6) continue; p.set((x + u) % p.w, y + v, mul(c, (v === 0 ? 1.05 : v === hgt - 2 ? 0.87 : 0.97) * (0.95 + r() * 0.09))); }   // worn arrises, lime mortar in the joints: no black outline
        for (let v = 2; v < hgt - 3; v++) for (let u = 2; u < w - 3; u++) p.set((x + u) % p.w, y + v, mul(c, (v < 4 ? 1.07 : v > hgt - 6 ? 0.93 : 1.02) * (0.92 + r() * 0.15)));   // the rough boss catches the light above, shades below
        if (r() < 0.16) { const px = x + 5 + Math.floor(r() * 8), py = y + (hgt >> 1); p.set(px % p.w, py, hex('#5a463e')); p.set((px + 1) % p.w, py, hex('#5a463e')); }   // the lewis hole of the lifting tongs
        x += w; } y += hgt; }
    for (let k = 0; k < 46; k++) { const cx = r() * p.w, cy = r() * p.h, R = 1 + r() * 4, c = pick(r, lich); for (let i = 0; i < R * R * 2.2; i++) { const a = r() * 6.28, q = R * Math.sqrt(r()); p.set(Math.floor(cx + q * Math.cos(a) + p.w) % p.w, Math.floor(cy + q * Math.sin(a) + p.h) % p.h, mul(c, 0.8 + r() * 0.3)); } }
  },
  glaze(p, r) {          // glazed beaver-tail tiles (6 x 6 px, 15.6 cm), the Thann pattern: green lozenge bands two tiles wide on a russet field, an ochre lozenge in the middle of each
    const field = ['#7a4836', '#844d38', '#6f4231'].map(hex), green = ['#56764a', '#4c6a42'].map(hex), ochre = ['#a88a4e', '#9c7f46'].map(hex), N = 24;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = i * 2 + (j % 2), a = (h - j + 48) % 24, b = (h + j) % 24, m = Math.max(Math.abs(a - 13), Math.abs(b - 13));      // the bands step half a tile a course, so they run clean
      const c = a < 3 || b < 3 ? pick(r, green) : m <= 3 ? pick(r, m <= 1 ? green : ochre) : pick(r, field), kt = 0.93 + r() * 0.14, x0 = i * 6 + (j % 2) * 3;
      for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 6; xx++) {
        const k = yy === 5 && (xx === 0 || xx === 5) ? 0.5 : yy === 5 ? 0.68 : xx === 5 ? 0.82 : yy === 0 ? 1.08 : 1;            // rounded tail, the shadow under it, the joint
        p.set((x0 + xx) % p.w, j * 6 + yy, mul(c, k * kt));
      }
    }
  },
  glass(p, r) {          // the church glass from outside by day: grey-black, the lead lattice, a dull breath of colour (the light is behind you)
    const pale = ['#4c514c', '#454a47', '#51544c', '#40464a'].map(hex), col = ['#4a262a', '#28344e', '#544626', '#2c4236', '#3c2f48'].map(hex), lead = hex('#1b1d1f');
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {                        // the same quarries as from inside (stain)
      const u = (x + y) / 8, v = (x - y + p.h) / 8, iu = Math.floor(u), iv = Math.floor(v), cell = (iu * 7 + iv * 13) % 11, band = y % 32 < 3 || y % 32 > 29;
      let c = cell === 0 || cell === 5 ? col[(iu * 3 + iv * 5) % col.length] : pale[(iu * 5 + iv * 3) % pale.length]; if (band) c = (x >> 2) % 2 ? col[0] : col[1];
      p.set(x, y, ((u - iu < 0.13 || v - iv < 0.13) && !band) || y % 32 === 3 || y % 32 === 29 ? lead : mul(c, 0.86 + ((iu * 31 + iv * 17) % 7) * 0.05 + r() * 0.08));
    }
  },
  openwork(p, r) {       // the pierced stone spire (Thann, Freiburg): stone ribs round quatrefoil holes in 0.5 m cells
    const st = ['#cdb08a', '#c4a57e', '#bd9f78'].map(hex), n = 16;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const cx = (x % n) - n / 2 + 0.5, cy = (y % n) - n / 2 + 0.5, rr = Math.hypot(cx, cy), a = Math.atan2(cy, cx);
      const lobe = 4.4 + 1.6 * Math.abs(Math.cos(2 * a));                 // quatrefoil outline
      const hole = rr < lobe && Math.abs(cx) < 6.5 && Math.abs(cy) < 6.5;
      if (hole) p.set(x, y, [0, 0, 0], 0);
      else { const edge = rr < lobe + 1.2 ? 0.78 : 1; p.set(x, y, mul(pick(r, st), edge * (0.9 + r() * 0.15))); }
    }
  },
  louvre(p, r) {          // belfry louvres: slanted timber boards in shadow
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const t = y % 4; p.set(x, y, mul(hex('#3a2e26'), (t === 0 ? 1.25 : t === 3 ? 0.45 : 0.8) * (0.9 + r() * 0.15))); }
  },
  kit(p, r) {             // house-kit atlas, 256 px at 32 px per metre (cells: kit.mjs CELL); neutral where tinted per house
    const cell = (x0, y0, w, h, f) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [c, a] = f(x, y); p.set(x0 + x, y0 + y, c, a ?? 255); } };
    // window glass: dark panes holding a dim reflection of the misty sky, glints, a curtain shadow
    const g = ['#27313a', '#2c3741', '#313c46', '#2a343e'].map(hex);
    cell(0, 0, 64, 96, (x, y) => { const band = (x + y * 0.55) % 37; let c = pick(r, g); if (band < 5) c = mul(hex('#556572'), 0.9 + r() * 0.2); else if (band < 7) c = mul(c, 1.25); if (y < 10) c = mul(c, 1.12); return [c, 250]; });   // alpha 250 marks glass (sky reflection in the shader)
    // door planks: 12.5 cm boards with dark joints and grain (tinted per house)
    cell(64, 0, 64, 96, (x, y) => { const j = x % 4 === 0; return [mul(hex('#d4cec4'), j ? 0.62 : (0.92 + 0.08 * Math.sin(y * 0.7 + x * 3) + r() * 0.06))]; });
    // smooth paint (frames, shopfronts, fascias)
    cell(128, 0, 32, 96, () => [mul(hex('#e6e2d8'), 0.95 + r() * 0.06)]);
    // shutter louvres: 3 px slats, lit edge, slat, shadow
    cell(160, 0, 32, 96, (x, y) => { const t = y % 3; return [mul(hex('#dcd8cf'), (t === 0 ? 1.06 : t === 1 ? 0.92 : 0.7) * (0.96 + r() * 0.06))]; });
    // wrought iron: bars every 12.5 cm, rails, a scroll between bars (alpha cut)
    cell(192, 0, 64, 48, (x, y) => {
      const rail = y < 2 || y >= 46 || y === 23 || y === 24, bar = x % 4 === 1, dx = (x % 8) - 4.5, dy = (y % 16) - 11.5, ring = Math.abs(Math.hypot(dx, dy) - 2.2) < 0.7 && y < 22;
      return rail || bar || ring ? [mul(hex('#2b2e31'), 0.9 + r() * 0.2)] : [[0, 0, 0], 0];
    });
    // geraniums: red and pink heads over dark leaves
    const leaf = ['#3d5a2a', '#4a6a30', '#567a38', '#34502a'].map(hex), red = ['#c8302a', '#d94a3a', '#a82222', '#e05a48'].map(hex);
    cell(192, 48, 64, 32, (x, y) => { const h = (x * 7 + y * 13 + Math.floor(x / 3) * 5) % 11; return [y > 4 && h < 3 && r() < 0.8 ? (r() < 0.15 ? hex('#d86a8a') : pick(r, red)) : mul(pick(r, leaf), 0.85 + r() * 0.3)]; });
    // terracotta
    cell(192, 80, 64, 16, (x, y) => [mul(hex('#a65a3a'), (y % 8 === 0 ? 0.8 : 1) * (0.9 + r() * 0.15))]);
    // whole windows: a 2 px frame, the leaves' meeting stile, 1 px glazing bars (white paint; tinted per house)
    const FR = hex('#ecebe4'), glassAt = (x, y) => { const band = (x + y * 0.55) % 37; const c = pick(r, g); return band < 4 ? mul(hex('#556572'), 0.9 + r() * 0.2) : band < 6 ? mul(c, 1.25) : c; };
    const frame = (x, y, w, h) => mul(FR, (y >= h - 2 || x >= w - 2 ? 0.78 : 1) * (0.95 + r() * 0.05));
    const win = (x0, y0, w, h, cols, rows, sash = false) => cell(x0, y0, w, h, (x, y) => {
      const mid = Math.floor(w / 2), inner = h - 4;
      if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2) return [frame(x, y, w, h)];
      if (sash) {
        if (Math.abs(y - h / 2) < 1.01) return [frame(x, y, w, h)];                                  // meeting rail
        if (x === Math.round(w / 3) || x === Math.round(2 * w / 3)) return [mul(FR, 0.9)];
        if (y === Math.round(h / 4) || y === Math.round(3 * h / 4)) return [mul(FR, 0.9)];
        return [glassAt(x0 + x, y0 + y), 250];
      }
      if (cols === 2 && (x === mid || x === mid - 1)) return [frame(x, y, w, h)];                  // meeting stiles
      for (let k = 1; k < rows; k++) if (y === Math.round(2 + inner * k / rows)) return [mul(FR, 0.9)];
      return [glassAt(x0 + x, y0 + y), 250];
    });
    win(0, 96, 36, 64, 2, 3); win(36, 96, 38, 74, 2, 4); win(74, 96, 34, 66, 1, 1, true); win(148, 96, 26, 37, 2, 2);
    // Cotswold leaded lights: diamond quarries in iron casements (either side of the stone mullion)
    cell(108, 96, 40, 34, (x, y) => {
      if (x < 2 || x >= 38 || y < 2 || y >= 32) return [mul(hex('#4a4a48'), 0.9 + r() * 0.1)];
      const q = Math.floor((x + y) / 7) * 31 + Math.floor((x - y + 42) / 7) * 17, k = 0.95 + ((q * 2654435761) >>> 0) % 1000 / 1000 * 0.3;   // each quarry its own crown glass
      return [mul(glassAt(x, y), 1.2 * k), 250];
    });
    // panelled door with a fanlight: stiles and rails, four raised panels (bevel lit top-left), neutral to tint
    const D = hex('#d4cec4');
    cell(174, 96, 36, 88, (x, y) => {
      if (y < 16) { if (x < 2 || x >= 34 || y < 2 || x === 12 || x === 23) return [mul(FR, 0.95)]; return [glassAt(x, y), 250]; }
      if (y < 18) return [mul(D, 0.7)];                                                                   // transom
      const yy = y - 18, H2 = 70, pc = x < 18 ? 0 : 1, px = x - (pc ? 18 : 0), pr = yy < H2 * 0.42 ? 0 : 1, py = pr ? yy - H2 * 0.42 : yy, ph = pr ? H2 * 0.58 : H2 * 0.42;
      const inPanel = px >= 4 && px < 15 && py >= 4 && py < ph - 4;
      if (!inPanel) return [mul(D, (x % 18 === 17 || y === 87 ? 0.7 : 1) * (0.95 + r() * 0.05))];
      const edge = px === 4 || py === 4 ? 1.15 : px === 14 || py >= ph - 5 ? 0.72 : 0.92;
      return [mul(D, edge * (0.95 + r() * 0.05))];
    });
    // ledged and braced plank door (cottages)
    cell(210, 96, 32, 68, (x, y) => {
      const ledge = (y >= 12 && y < 16) || (y >= 50 && y < 54), brace = Math.abs((x - 2) - (54 - y) * (28 / 38)) < 2 && y >= 16 && y < 50;
      return [mul(D, (ledge || brace ? 1.05 : x % 4 === 0 ? 0.62 : 0.9 + 0.08 * Math.sin(y * 0.7 + x * 3)) * (0.95 + r() * 0.05))];
    });
    // eight shutter leaves (32 x 72: 1 m x 2.25 m) in light neutral paint (alpha 222, tinted per house) over weathered wood; alpha 200 = bare
    // wood where the paint has gone (left untinted in the shader); both far below the glass marker (250), so mipmaps never mix into it.
    {
      const vn = (x, y, s) => { const xi = Math.floor(x / s), yi = Math.floor(y / s), fx = x / s - xi, fy = y / s - yi, hh = (a, b) => { const t = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return t - Math.floor(t); };
        const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return (hh(xi, yi) * (1 - u) + hh(xi + 1, yi) * u) * (1 - v) + (hh(xi, yi + 1) * (1 - u) + hh(xi + 1, yi + 1) * u) * v; };
      const PAINT = hex('#dedad0'), WOOD = hex('#8b8374');
      const wood = (x, y, k) => mul(WOOD, (0.9 + 0.16 * vn(x * 3, y * 0.25, 1) + (x % 4 === 0 ? -0.07 : 0)) * k);   // silvered grain
      const leaf = (i, kind, peel) => cell(i * 32, 184, 32, 72, (x, y) => {
        // the paint: louvres (3 px slats) or boards (8 px, joints) or half-panel (louvres above, a fielded panel below)
        let k = 1, lou = kind === 'lou' || (kind === 'half' && y < 36);
        if (x < 2 || x > 29 || y < 2 || y > 69 || (kind === 'half' && y >= 35 && y <= 37)) k = 1.04;                 // stiles and rails
        else if (lou) { const t = y % 3; k = t === 0 ? 1.06 : t === 1 ? 0.92 : 0.68; }
        else if (kind === 'plank') { k = x % 8 === 0 ? 0.6 : 0.92 + 0.06 * Math.sin(y * 0.6 + x); }
        else { k = (x < 5 || x > 26 || y < 41 || y > 65) ? 0.96 : 1.02; if (x === 5 || y === 41) k = 0.75; }           // the fielded panel's edges
        // where it peels: noise against a threshold that rises toward the bottom rail and the edges (rain, sun, hands)
        const lowEdge = Math.max(0, (y - 44) / 28) * 0.4 + (x < 3 || x > 28 ? 0.15 : 0) + (lou && y % 3 === 2 ? 0.08 : 0);
        const bd = kind === 'plank' ? Math.floor(x / 8) * 5.3 : 0, nz = lou ? vn(x * 1.6, y * 0.3, 3) * 0.55 + vn(x * 2, y * 0.6, 2) * 0.45 : vn(x * 0.95 + bd, y * 0.2, 3) * 0.74 + vn(x * 0.8 + bd, y * 0.34 + 9, 2) * 0.26,      /* boards shed their paint in long flakes down the grain, not in specks */ bare = peel > 0 && nz + lowEdge > 1.05 - peel;
        const rim = peel > 0 && !bare && nz + lowEdge > 1.0 - peel;                                                     // the lifted edge of the paint
        if (bare) return [wood(x, y, lou ? (y % 3 === 2 ? 0.7 : 1) : (x % 8 === 0 && kind === 'plank' ? 0.65 : 1)), 200];
        const dirt = 1 - 0.1 * Math.max(0, (y - 56) / 16) - 0.05 * vn(x, y, 7);
        return [mul(PAINT, k * (rim ? (lou ? 0.72 : 0.88) : 1) * dirt * (0.97 + r() * 0.04)), 222];
      });
      leaf(0, 'lou', 0); leaf(1, 'lou', 0.1); leaf(2, 'lou', 0.24); leaf(3, 'plank', 0); leaf(4, 'plank', 0.12); leaf(5, 'half', 0); leaf(6, 'half', 0.18); leaf(7, 'plank', 0.3);
    }
  },
  needles(p, r) { boughArt(p, r, hex, mul); },                                 // a fir bough seen from above, alpha cut (squares.mjs)
  // ---- interiors (step 9)
  ctile(p, r) {           // carreaux de ciment, 25 cm (8 px): four tiles make a rosette (grey ring, terracotta heart, cream field)
    const cream = hex('#cfc4ab'), grey = hex('#7d858a'), terra = hex('#9a6450'), ink = hex('#4a4844');   // worn, muted
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const cx = (x % 16) - 7.5, cy = (y % 16) - 7.5, d = Math.hypot(cx, cy), m = Math.max(Math.abs(cx), Math.abs(cy));
      let c = cream;
      if (d < 2.6) c = terra; else if (d > 4.3 && d < 5.6) c = grey; else if (m > 6.6 && Math.min(Math.abs(cx), Math.abs(cy)) < 1.1) c = ink;
      if (Math.abs(cx) + Math.abs(cy) > 10.2 && m > 6.2) c = grey;
      const g = (x % 8 === 0 || y % 8 === 0) ? 0.86 : 1;                     // fine grout
      p.set(x, y, mul(c, g * (0.93 + r() * 0.1)));
    }
  },
  panel(p, r) {           // oak wainscot: two raised panels a metre (u), the whole dado height (v), stiles and rails, bevels lit from above
    const oak = hex('#9c7650');
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const px = x % 16, frame = px < 2 || px > 13 || y < 4 || y > 28, edge = !frame && (px === 2 || px === 13 || y === 4 || y === 28);
      let k = frame ? 1 : 0.9;
      if (edge) k = (y === 28 || px === 2) ? 1.12 : 0.72;
      if (frame && (px === 1 || y === 3)) k = 0.8;
      p.set(x, y, mul(oak, k * (0.92 + 0.08 * Math.sin(x * 2.1 + y * 0.35) + r() * 0.06)));
    }
  },
  zinc(p, r) {            // a zinc bar top and polished steel: soft grey with patina blotches and scratches
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const b = Math.sin(x * 0.21 + Math.sin(y * 0.17) * 2) * 6 + Math.sin(y * 0.13 - x * 0.07) * 5, g = 150 + b + (r() - 0.5) * 10;
      p.set(x, y, [g, g + 2, g + 5]);
    }
    for (let i = 0; i < 30; i++) { let x = Math.floor(r() * p.w), y = Math.floor(r() * p.h); const dx = r() < 0.5 ? 1 : -1; for (let k = 0; k < 6; k++) { p.set(x, y, [182, 184, 188]); x += dx; if (r() < 0.4) y++; } }
  },
  menu(p, r) {            // the shops' chalk boards, a 4 x 4 atlas of 64 px boards (1 m): a 3x5 chalk font, name left, price right
    const slate = hex('#25302b'), chalk = hex('#e8e6dc');
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(slate, 0.9 + r() * 0.2 + (Math.sin(x * 0.3 + y * 0.11) > 0.8 ? 0.1 : 0)));
    const F = { A: 0x2bed, B: 0x6bae, C: 0x3923, D: 0x6b6e, E: 0x79a7, F: 0x79a4, G: 0x396b, H: 0x5bed, I: 0x7497, J: 0x126a, K: 0x5bad, L: 0x4927, M: 0x5fed, N: 0x6b6d, O: 0x2b6a, P: 0x6ba4, Q: 0x2b73, R: 0x6bad, S: 0x388e, T: 0x7492, U: 0x5b6f, V: 0x5b6a, W: 0x5b7d, X: 0x5aad, Y: 0x5a92, Z: 0x72a7, 0: 0x7b6f, 1: 0x2c97, 2: 0x62a7, 3: 0x628e, 4: 0x5bc9, 5: 0x798e, 6: 0x39ef, 7: 0x7292, 8: 0x7bef, 9: 0x7bce, ',': 0x0014, '.': 0x0002, '-': 0x01c0 };
    const put = (str, x0, y0, k = 1) => { let x = x0; for (const ch of str) { const g = F[ch]; if (g != null) for (let i = 0; i < 15; i++) if (g >> (14 - i) & 1) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) if (r() < 0.9) p.set(x + (i % 3) * k + a, y0 + Math.floor(i / 3) * k + b, mul(chalk, 0.85 + r() * 0.2)); x += 4 * k; } };
    SIGNS.forEach((B, cell) => {
      const ox = (cell % 4) * 64, oy = Math.floor(cell / 4) * 64;
      const k = B.title.length * 8 <= 60 ? 2 : 1;
      put(B.title, ox + Math.round((64 - B.title.length * 4 * k + k) / 2), oy + 3 + (k === 1 ? 2 : 0), k);
      for (let x = 6; x < 58; x++) if (r() < 0.8) p.set(ox + x, oy + 15, mul(chalk, 0.75));
      B.list.forEach(([n, pr], i) => { const y = oy + 19 + i * 5.6; put(n, ox + 3, Math.round(y)); put(pr, ox + 64 - 3 - pr.length * 4 + 1, Math.round(y)); });
    });
  },
  terra(p, r) {           // tomettes: six-sided terracotta floor tiles 12.5 cm across (8 px), pale lime joints, waxed; each its own firing
    const tones = ['#b08a70', '#a88067', '#b5927a', '#a37a62', '#ad8468', '#9d765f'].map(hex), grout = hex('#a39483'), N = p.w / 8, M = p.h / 8, seen = Array.from({ length: N * M }, () => mul(pick(r, tones), 0.94 + r() * 0.12));
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { let a = 99, b = 99, id = 0;
      for (let j = Math.floor(y / 8) - 1; j <= Math.floor(y / 8) + 1; j++) for (let i = Math.floor(x / 8) - 1; i <= Math.floor(x / 8) + 2; i++) { const cx = i * 8 + (j & 1 ? 4 : 0) + 0.5, d = Math.hypot(x - cx, y - j * 8 - 3.5); if (d < a) { b = a; a = d; id = ((j + M) % M) * N + (i + N) % N; } else if (d < b) b = d; }
      p.set(x, y, b - a < 1.05 ? mul(grout, 0.96 + r() * 0.08) : mul(seen[id], 0.965 + r() * 0.06)); }
  },
  iplaster(p, r) {        // plaster indoors: brushed limewash, soft clouds without a visible repeat or waves
    const V = Array.from({ length: 64 }, () => r() * 2 - 1), n = (x, y, q) => { const s = p.w / q, u = x / s, v = y / s, i = Math.floor(u), j = Math.floor(v), f = t => t * t * (3 - 2 * t), a = f(u - i), b = f(v - j), h = (i, j) => V[(((i % q) + q) % q * 13 + ((j % q) + q) % q * 29 + q) & 63]; return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const g = 223 + n(x, y, 4) * 2.2 + n(x, y, 8) * 1.8 + (r() - 0.5) * 6; p.set(x, y, [g, g - 2, g - 6]); }
  },
  tile(p, r) {            // glazed faience wall tiles, 12.5 cm squares (4 px), near-white (tinted per room), fine pale grout
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const lx = x % 4, ly = y % 4, g = lx === 3 || ly === 3;
      p.set(x, y, g ? [224, 221, 214] : mul([248, 246, 241], (lx === 0 || ly === 0 ? 1.02 : 1) * (0.97 + r() * 0.03)));
    }
  },
  mosaic(p, r) {          // brasserie floor: small white marble tesserae (2 px), grey joints, a small slate-grey lozenge every metre
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const j = x % 2 === 1 && y % 2 === 1, cx = (x % 32) - 15.5, cy = (y % 32) - 15.5, m = Math.abs(cx) + Math.abs(cy);
      const base = m < 2.5 ? [104, 108, 116] : m > 4.4 && m < 5.6 ? [138, 142, 148] : [226, 222, 212];      // (a grey lozenge in a thin grey frame)
      p.set(x, y, mul(base, (j ? 0.9 : 1) * (0.95 + r() * 0.07)));
    }
  },
  damier(p, r) {          // black and white marble squares, 33 cm (16 px), faint veins
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const dark = (Math.floor(x / 16) + Math.floor(y / 16)) % 2 === 1, v = Math.sin(x * 0.45 + y * 0.2 + Math.sin(y * 0.3) * 2) > 0.93;
      const base = dark ? [44, 46, 48] : [226, 222, 212], k = (x % 16 === 0 || y % 16 === 0) ? 0.88 : 1;
      p.set(x, y, mul(v ? (dark ? [80, 82, 84] : [196, 194, 188]) : base, k * (0.96 + r() * 0.06)));
    }
  },
  boards(p, r) {          // oak floorboards 12.5 cm (4 px) wide and one to two metres long (the tile is 2 m), thin grey-brown joints, waxed (neutral: tinted per room)
    const B = Array.from({ length: p.w / 4 }, (_, b) => ({ cut: Math.floor(((b * 0.382) % 1) * p.h), two: b % 5 === 2, t: [0.93 + r() * 0.15, 0.93 + r() * 0.15], w: r() * 0.08 - 0.04, f: r() * 6 }));
    for (let x = 0; x < p.w; x++) { const b = B[x >> 2], e = x & 3;
      for (let y = 0; y < p.h; y++) { const v = (y - b.cut + p.h) % p.h, half = b.two && v >= p.h * 0.55, joint = v === 0 || (b.two && v === Math.floor(p.h * 0.55));
        const fig = 0.965 + 0.05 * Math.sin(y * 0.21 + b.f + Math.sin(y * 0.07 + e * 1.3) * 1.6 + e * 1.1), k = b.t[half ? 1 : 0] * fig * (0.965 + r() * 0.06);
        p.set(x, y, joint ? [142, 117, 91] : e === 3 ? mul([152, 126, 97], 0.95 + r() * 0.08) : mul([178 + b.w * 120, 147, 113 - b.w * 120], k)); } }
  },
  stain(p, r) {           // church glass seen from inside: leaded diamond quarries of pale grisaille, coloured lozenges, a ruby and blue border band
    const lead = [34, 30, 28], pale = ['#d8dcc4', '#cfd6c0', '#e0dfc8', '#c8d2c4'].map(hex), col = ['#b8242c', '#2f4fa8', '#d8a43a', '#3c8a52', '#7a3c8c', '#9c2a26', '#28468e'].map(hex);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const u = (x + y) / 8, v = (x - y + p.h) / 8, iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
      const onLead = fu < 0.13 || fv < 0.13, band = y % 32 < 3 || y % 32 > 29;
      const cell = (iu * 7 + iv * 13) % 11;
      let c = cell === 0 || cell === 5 ? col[(iu * 3 + iv * 5) % col.length] : pale[(iu * 5 + iv * 3) % pale.length];
      if (band) c = (x >> 2) % 2 ? col[0] : col[1];
      const k = (onLead && !band) || y % 32 === 3 || y % 32 === 29 ? 0 : 0.9 + r() * 0.14;
      p.set(x, y, k ? mul(c, k) : lead);
    }
  },
  pine(p, r) { const t = ['#2f4a36', '#355240', '#28402f'].map(hex); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, mul(pick(r, t), 0.85 + r() * 0.3)); },
};
const SIZE = { straw: 64, stone: 256, brick: 120, quay: 120, far: 64, hills: 64, bark: 32, leaf: 32, pine: 32, kit: 256, needles: 64, ctile: 32, panel: 32, zinc: 64, menu: 256, terra: 64, tile: 32, boards: 64, damier: 32, mosaic: 32, stain: 64, glaze: 144 };

// The cottages' leaded lights: 14 mm cames between quarries of 15 cm, drawn per pixel over the window's cell in the house-kit atlas
// (108, 96, 40 x 34). As texels they were 3 cm wide and stepped: from inside a room the window read as a chessboard. f = fwidth(uv).
export const LEADS = `float leadIn(vec2 uv, vec2 f) { vec2 p = fract(vec2(uv.x, 1.0 - uv.y)) * 256.0 - vec2(108.0, 96.0); if (p.x < 0.0 || p.y < 0.0 || p.x > 40.0 || p.y > 34.0) return 0.0;
  float w = max((f.x + f.y) * 256.0 / 7.0, 0.004); vec2 d = abs(fract(vec2(p.x + p.y, p.x - p.y) / 7.0 + 0.5) - 0.5), k = min(clamp((0.045 + 0.5 * w - d) / w, 0.0, 1.0), 0.09 / w); return max(k.x, k.y); }`;
export function makeMaterials(THREE, renderer, P = null) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = {};
  for (const [name, gen] of Object.entries(GEN)) {
    const n = SIZE[name] || Math.round((TILE[name] || 2) * PX), p = new Px(n, n);
    gen(p, rng(0x51ed ^ name.length * 7919 ^ name.charCodeAt(0) * 104729));
    const cv = document.createElement('canvas'); cv.width = cv.height = n;
    cv.getContext('2d').putImageData(new ImageData(p.d, n, n), 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso;
    tex[name] = t;
  }
  // photo textures (CC0 scans cut down to PS1 size in photo.mjs): leaf sprigs with alpha, bark
  for (const [name, P0] of [['leafp', LEAF], ['barkp', BARK]]) {
    const bin = atob(P0.rgba), d = new Uint8ClampedArray(bin.length); for (let i = 0; i < bin.length; i++) d[i] = bin.charCodeAt(i);
    const cv = document.createElement('canvas'); cv.width = P0.w; cv.height = P0.h; cv.getContext('2d').putImageData(new ImageData(d, P0.w, P0.h), 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; tex[name] = t;
  }
  // the PS1 props' shared atlas (props.mjs: CC0 scans converted to low-poly, 15-bit colour)
  {
    const cv = document.createElement('canvas'); cv.width = PROP_ATLAS.w; cv.height = PROP_ATLAS.h; cv.getContext('2d').putImageData(new ImageData(propAtlasRGBA(), PROP_ATLAS.w, PROP_ATLAS.h), 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; tex.props = t;
  }
  const lam = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra });
  const M = {};
  for (const k of ['setts', 'wharf', 'flags', 'grass', 'brick', 'quay', 'stone', 'plaster', 'roof', 'door', 'wood', 'metal', 'bed', 'garden', 'straw', 'far', 'sandstone', 'gres', 'glaze', 'glass', 'louvre']) M[k] = lam(tex[k]);
  M.dressed = lam(tex.dressed = grainTex(THREE)); M.oakdoor = lam(tex.wood);          // stone cut from one block; the church's south door (it stands in the floodlight, so it takes the walls' shader)
  M.timber = lam(tex.iwood); M.steel = lam(tex.galva);                         // weathered oak boards and galvanised iron out of doors: light textures, each piece's own colour sets the shade
  M.openwork = lam(tex.openwork, { alphaTest: 0.5, side: THREE.DoubleSide });
  M.kit = lam(tex.kit, { alphaTest: 0.5 });
  M.castleFar = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }); M.hills = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });      // the valley: haze baked into its colours
  // vineyards (October): the rows drawn per pixel: most parcels run their rows straight down the slope, some are
  // terraced along the contour; leaves gold to rust per parcel; the rows fade into the parcel's mean colour with
  // distance (no shimmer in the pixel view)
  M.vines = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }); M.vines.name = 'vines';
  M.vines.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 pc = floor(vWP.xz / vec2(58.0, 42.0)); float h = fract(sin(dot(pc, vec2(12.9898, 78.233))) * 43758.5453);
        float rc = h < 0.72 ? vWP.x / 1.9 : vWP.y / 1.3;
        float s = abs(fract(rc) - 0.5) * 2.0, gap = smoothstep(0.42, 0.62, s);
        float d = length(vViewPosition), aa = clamp(1.0 - fwidth(rc) * 1.6, 0.0, 1.0) * clamp(1.0 - (d - 300.0) / 1600.0, 0.15, 1.0);
        vec3 leaf = mix(vec3(1.06, 0.98, 0.72), vec3(1.12, 0.78, 0.55), step(0.82, fract(h * 7.31)));
        diffuseColor.rgb *= mix(vec3(1.0), mix(leaf, vec3(0.62, 0.55, 0.48), gap), aa * 0.8) * mix(0.92, 1.08, fract(h * 3.7)); }`);
  };
  M.vines.customProgramCacheKey = () => 'vines1';
  // the valley's own things (woods, hedges, poplars, villages, farms): their haze is worked out per pixel by distance (air.mjs)
  M.valley = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }); M.valley.name = 'valley';
  for (const [k, key] of [['hills', 'hills2'], ['vines', 'vines2']]) { const m = M[k], prev = k === 'vines' ? m.onBeforeCompile : null;   // (their haze: air.mjs, added by weather.mjs)
    m.onBeforeCompile = sh => { prev?.(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        { float d = length(vViewPosition);
          if (d < 220.0) { vec2 w = (vec4(-vViewPosition, 0.0) * viewMatrix).xz + cameraPosition.xz, a = floor(w * 12.0), b = floor(w * 1.7); float g = fract(sin(dot(a, vec2(127.1, 311.7))) * 43758.5453), h = fract(sin(dot(b, vec2(12.99, 78.23))) * 43758.5453);
            diffuseColor.rgb *= 1.0 + ((g - 0.5) * 0.42 * (1.0 - smoothstep(12.0, 70.0, d)) + (h - 0.5) * 0.16) * (1.0 - smoothstep(110.0, 220.0, d)); }   // near a barrier you look at it from a few metres: grit and tufts, not a flat sheet
        }`); };
    m.customProgramCacheKey = () => key + 'o'; }
  M.valley.customProgramCacheKey = () => 'valley2';
  if (P) weathering(THREE, M, P);
  M.water = new THREE.MeshPhongMaterial({ map: tex.water, vertexColors: true, shininess: 90, specular: 0x2a3438, transparent: true, opacity: 0.94 });
  // moving water (step 8a): the surface is bent by six travelling wave trains (long swell along the canal, short
  // wind ripples, a cross chop off the walls) so the sun's glints run and break; seen at a slant it mirrors the sky
  // (Fresnel), looking down it shows its dark green depth; sparkles where the waves face the sun. uTime / uSun from the game.
  const WU = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.4, 0.5, -0.3) }, uSkyTop: { value: new THREE.Color(0x6f88a3) }, uSkyHor: { value: new THREE.Color(0xc4ccd0) }, uSunCol: { value: new THREE.Color(0xffe3c4) }, uQuay: { value: new THREE.Vector3(8.6, 21, 15) }, uRain: { value: 0 }, uCrA: { value: new THREE.Vector3(0.16, 0.17, 0.07) }, uCrB: { value: new THREE.Vector3(0.42, 0.32, 0.1) }, uCrL: { value: 1 } };
  // a room behind every pane (interior mapping, no geometry): the fragment's place in its window from the atlas cell,
  // a 2.8 m high room 4 m deep and at least 3.2 m wide behind it, the view ray traced to its walls, floor or ceiling;
  // each window its own wallpaper or paint (hashed from where the window is), plank floor, white ceiling, daylight
  // falling off into the room, curtains drawn to the sides (net curtains on some), a blind half down on some, a picture
  // or a dresser on the back wall. Dark at night (the lit windows' glow comes on top: nightlights.mjs).
  const KIT_ROOM = `
    float krh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    vec3 kitRoom(vec3 V, vec3 N, vec3 VP) {
      vec2 ip = fract(vec2(vMapUv.x, 1.0 - vMapUv.y)) * 256.0; vec4 c = vec4(0.0, 0.0, 64.0, 96.0); bool shop = ip.y < 96.0;
      if (ip.y >= 96.0) { if (ip.x < 36.0) c = vec4(0.0, 96.0, 36.0, 64.0); else if (ip.x < 74.0) c = vec4(36.0, 96.0, 38.0, 74.0); else if (ip.x < 108.0) c = vec4(74.0, 96.0, 34.0, 66.0);
        else if (ip.x < 148.0) c = vec4(108.0, 96.0, 40.0, 34.0); else if (ip.x < 174.0) c = vec4(148.0, 96.0, 26.0, 37.0); else c = vec4(174.0, 96.0, 36.0, 16.0); }
      vec2 st = (ip - c.xy) / c.zw, wm = c.zw / 32.0;                             // 32 px a metre
      vec2 q = vec2((st.x - 0.5) * wm.x, (0.5 - st.y) * wm.y);
      vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), B = normalize(up - N * dot(up, N)), T = cross(B, N);
      vec3 d = -V, rd = vec3(dot(d, T), dot(d, B), -dot(d, N));
      mat3 R = mat3(viewMatrix); vec3 vp = -VP, wp = transpose(R) * (vp - viewMatrix[3].xyz);
      vec3 ctr = wp - transpose(R) * (T * q.x + B * q.y);
      float h0 = krh(floor(ctr * 1.7) + 0.31), h1 = krh(floor(ctr * 1.7) + 5.17), h2 = krh(floor(ctr * 1.7) + 9.4);
      float RW = max(wm.x * 2.4, 3.2), fl = -wm.y * 0.5 - 0.85, ce = max(fl + 2.8, wm.y * 0.5 + 0.2), D = 4.0;
      vec3 o = vec3(q, 0.0); rd.z = max(rd.z, 0.02);
      float sx = ((rd.x > 0.0 ? RW : -RW) * 0.5 - o.x) / rd.x, sy = ((rd.y > 0.0 ? ce : fl) - o.y) / rd.y, sz = D / rd.z;
      float sm = min(sz, min(sx, sy)); vec3 h = o + rd * sm;
      vec3 pal[6]; pal[0] = vec3(0.78, 0.72, 0.6); pal[1] = vec3(0.62, 0.68, 0.7); pal[2] = vec3(0.6, 0.66, 0.54); pal[3] = vec3(0.74, 0.6, 0.56); pal[4] = vec3(0.8, 0.76, 0.66); pal[5] = vec3(0.7, 0.58, 0.42);
      vec3 wall = pal[int(h0 * 5.99)], col;
      if (sm == sy) col = rd.y > 0.0 ? vec3(0.86, 0.84, 0.8) : vec3(0.34, 0.24, 0.16) * (0.85 + 0.15 * step(0.5, fract(h.x * 5.0 + floor(h.z * 0.8) * 0.5)));   // ceiling / boards
      else {
        float u = sm == sx ? h.z : h.x, v = h.y - fl;
        col = wall * (sm == sx ? 0.82 : 1.0);
        if (h1 < 0.4) col *= 0.92 + 0.08 * step(0.5, fract(u * 6.0));                                 // striped paper
        col *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.12, v));                                          // skirting shade
        if (sm == sz) {
          if (shop) { float sh = step(0.5, fract(v * 2.6)), gd = krh(floor(vec3(h.x * 5.0, v * 2.6, h0 * 9.0)));      // shop shelving: goods in rows
            col = v < 2.1 ? mix(vec3(0.3, 0.22, 0.15), vec3(0.7, 0.4 + 0.3 * gd, 0.25 + 0.4 * fract(gd * 7.0)), sh * step(0.3, gd)) : col; }
          else if (h2 < 0.45 && abs(h.x - (h1 - 0.5) * 1.2) < 0.38 && abs(v - 1.6) < 0.28) col = mix(vec3(0.3, 0.22, 0.14), vec3(0.5, 0.56, 0.48) * (0.8 + 0.3 * h1), step(0.05, min(0.38 - abs(h.x - (h1 - 0.5) * 1.2), 0.28 - abs(v - 1.6))));   // a picture
          else if (h2 > 0.6 && abs(h.x + (h0 - 0.5)) < 0.7 && v < 0.85) col = vec3(0.36, 0.26, 0.18) * (v > 0.8 ? 1.25 : 0.95);   // a dresser
        }
      }
      col *= mix(1.0, 0.3, h.z / D) * (0.9 + 0.2 * h2);                                               // daylight falls off into the room
      // curtains at the sides, net curtains low on some, a blind half down on some (just behind the glass)
      vec2 g = o.xy + rd.xy * (0.12 / rd.z); float cw = 0.14 + 0.2 * h1, hw = wm.x * 0.5;
      if (shop) {}
      else if (abs(g.x) > hw - cw && abs(g.y) < wm.y * 0.5 + 0.1) col = mix(vec3(0.62, 0.3, 0.24), vec3(0.78, 0.74, 0.62), step(0.5, h2)) * (0.6 + 0.4 * abs(sin(g.x * 38.0)));
      else if (h0 > 0.7 && g.y < wm.y * 0.05) col = mix(col, vec3(0.86, 0.85, 0.8), 0.7);
      if (!shop && h2 < 0.22 && g.y > wm.y * (0.5 - 0.25 - 0.4 * h1)) col = vec3(0.82, 0.78, 0.66) * 0.75;
      float day = clamp(dot(uSkyHor, vec3(0.3, 0.55, 0.15)) * 1.5, 0.03, 1.0);
      return col * day * 0.16;
    }`;
  // house-kit glass (atlas alpha 250) reflects the sky: lit only as a matte surface it went black in shade
  // the windows with a real room behind them (upstairs.mjs): one texel each, how far it is there; u carries the window's number in whole units
  { const t = new THREE.DataTexture(new Uint8Array(64 * 64), 64, 64, THREE.RedFormat); t.needsUpdate = true; M.kit.userData.uOpen = { value: t }; }
  M.kit.onBeforeCompile = sh => {
    sh.uniforms.uOpen = M.kit.userData.uOpen; sh.uniforms.uSkyTop = WU.uSkyTop; sh.uniforms.uSkyHor = WU.uSkyHor;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uOpen; uniform vec3 uSkyTop, uSkyHor; float gGlass = 0.0, gLead = 0.0;\n' + LEADS)
      .replace('#include <map_fragment>', `#include <map_fragment>
gGlass = step(0.95, sampledDiffuseColor.a) * (1.0 - step(0.995, sampledDiffuseColor.a)); { vec2 lf = fwidth(vMapUv); gLead = gGlass * leadIn(vMapUv, lf); }
if (gGlass > 0.5 && vMapUv.x >= 1.0) { int wc = int(floor(vMapUv.x)); float dn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (texelFetch(uOpen, ivec2(wc & 63, wc >> 6), 0).r > 0.004 + 0.99 * dn) { if (gLead > 0.02 + 0.96 * dn) gLead = 1.0; else discard; } }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (sampledDiffuseColor.a > 0.6 && sampledDiffuseColor.a < 0.825) diffuseColor.rgb = sampledDiffuseColor.rgb;   // bare wood under peeled paint: not tinted')
      .replace('#include <opaque_fragment>', `{ vec3 V = normalize(vViewPosition); float nv = clamp(abs(dot(normal, V)), 0.0, 1.0), fr = pow(1.0 - nv, 4.0);
        if (gGlass > 0.5) outgoingLight = mix(outgoingLight, kitRoom(V, normal, vViewPosition), 0.88 * (1.0 - fr));        // a room behind the pane (step: windows)
        if (gGlass > 0.5 && snB.w > 0.02) { vec3 wp = cameraPosition - vViewPosition * mat3(viewMatrix); vec2 q = floor(vec2(dot(wp.xz, vec2(1.0, 0.83)), wp.y) * 48.0) / 48.0; float cold = step(0.55, snh(floor(vec2(q.x / 3.4, q.y / 3.1))));      // frost flowers on the panes of unheated rooms
          float fl = snv(q * 5.0) * 0.5 + snv(q * vec2(17.0, 9.0) + 3.0) * 0.3 + snv(q * 31.0) * 0.2; outgoingLight = mix(outgoingLight, uSkyHor * (0.55 + 0.35 * fl), cold * smoothstep(0.62 - 0.22 * snB.w, 0.7, fl) * 0.75); }
        outgoingLight += gGlass * mix(uSkyHor, uSkyTop, 0.45) * (0.05 + 0.45 * fr);
        if (gLead > 0.0) outgoingLight = mix(outgoingLight, (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.02)) * vec3(0.13, 0.135, 0.14), gLead); }
      #include <opaque_fragment>`)
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + KIT_ROOM);
  };
  M.kit.customProgramCacheKey = () => 'kitglass7';
  // the canal's mirror: the real skyline of the two quay fronts (canal.front), baked once into a strip, 0.25 m a texel:
  // rows 0 / 1 north wall colour + eaves, roof colour + ridge; rows 2 / 3 the south side. The water traces its
  // reflected ray to the front and reads the facade, roof or sky there (no extra render, Quest-cheap).
  if (P?.plots) {
    const NX = 960, st = new Uint8Array(NX * 6 * 4), front = P.CANAL.front, ps = P.plots(), C3 = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
    for (let i = 0; i < NX; i++) for (const [row, sd] of [[0, -1], [2, 1]]) {
      const x = -120 + (i + 0.5) * 0.25, pl = ps.find(q => !q.church && P.inObb(q, x, sd * (front + 1.2)));
      if (!pl) continue;
      const wc = C3(pl.col || (pl.wall === 'brick' ? '#9a5a44' : '#c9bfa8')), rc = C3(pl.roofCol || '#4a5560');
      const ridge = pl.eaves + (pl.roof === 'flat' ? 0.5 : Math.min(pl.hd, 7) * Math.tan((pl.pitch || 45) * Math.PI / 180) * (pl.roof === 'gableFront' ? 1 : 0.85));
      st.set([...wc.map(v => v * 255), pl.eaves / 64 * 255], (row * NX + i) * 4); st.set([...rc.map(v => v * 255), Math.min(64, ridge) / 64 * 255], ((row + 1) * NX + i) * 4);
    }
    // rows 4 / 5: the quay trees' crowns (centre height / 16, half height / 8, present), north and south of the water
    const qt = (P.TREES || []).filter(t => Math.abs(Math.abs(t.p[1]) - 10.4) < 1.5);
    for (let i = 0; i < NX; i++) { const x = -120 + (i + 0.5) * 0.25;
      for (const [row, sd] of [[4, -1], [5, 1]]) { let best = 0;
        for (const t of qt) { if (Math.sign(t.p[1]) !== sd) continue; const dx = Math.abs(t.p[0] - x), rr = t.kind === 'lime' ? 2.8 : 3.6; if (dx < rr) best = Math.max(best, Math.sqrt(rr * rr - dx * dx)); }
        if (best > 0) st.set([6.2 / 16 * 255, best / 8 * 255, 255, 255], (row * NX + i) * 4); } }
    const skyT = new THREE.DataTexture(st, NX, 6); skyT.magFilter = THREE.NearestFilter; skyT.minFilter = THREE.LinearFilter; skyT.needsUpdate = true;
    WU.uLine = { value: skyT };
  }
  WU.uIce = { value: new THREE.Vector4() }; WU.uDuck = { value: new THREE.Vector4(0, 0, 0, 0) };        // the canal's ice (snow.mjs): along the edges, right across, snow lying on it, rime; where the ducks keep it open
  WU.uBr = { value: (P?.BRIDGES || []).map(b => new THREE.Vector2(b.x, b.w)).concat(Array(3).fill(0).map(() => new THREE.Vector2(0, 0))).slice(0, 3) };
  WU.uBoat = { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) };    // centre x, z, half length, half beam (boats.mjs fills them)
  WU.uBoatC = { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) };   // height over the water, colour
  M.water.userData.u = WU;
  M.water.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, WU, WATER.U);
    if (M.weatherU) { sh.uniforms.uLmp = M.weatherU.uLmp; sh.uniforms.uLmpK = M.weatherU.uLmpK; for (const k of ['uRainI', 'uRT', 'uPudL', 'uGustB', 'uPud', 'uStep', 'uRoof', 'uRoofB', 'uRoofOn', 'uFw', 'uFwC', 'uFwK']) sh.uniforms[k] = M.weatherU[k]; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;
      #ifdef WV_PATCH
      ${WAVE_GLSL}
      #endif`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef WV_PATCH
      { vec2 wq = (modelMatrix * vec4(position, 1.0)).xz; vMapUv = (mapTransform * vec3(wq / ${TILE.water.toFixed(1)}, 1.0)).xy; }
      #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef WV_PATCH
      transformed.y += wvH((modelMatrix * vec4(position, 1.0)).xz);        // the live surface near you (watersurf.mjs)
      #endif`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWPos; uniform float uTime, uRain; uniform vec3 uSun, uSkyTop, uSkyHor, uSunCol, uQuay, uCrA, uCrB; uniform float uCrL; uniform sampler2D uLine;
      uniform vec3 uLmp[8]; uniform vec4 uFw[3]; uniform vec3 uFwC[3]; uniform float uFwK; uniform float uLmpK; uniform vec2 uBr[3]; uniform vec4 uBoat[8], uBoatC[8], uIce, uDuck;
      ${WAVE_GLSL}
      float gSt = 0.0, gLt = 0.0;                      // how steep the live waves are here
      float fh(vec2 p) { return fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453); }
      vec2 fish(vec2 p, float t) {          // now and then a fish rises: a ring spreading slowly from where it took a fly
        vec2 q = p / 3.2, c = floor(q), f = fract(q) - 0.5; float h = fh(c + 21.7), cyc = t / 11.0 + h * 17.0, k = floor(cyc), ph = fract(cyc);
        if (fh(c + k * 0.37 + 4.1) > 0.07) return vec2(0.0);
        vec2 o = vec2(fh(c + k + 1.3), fh(c + k + 2.9)) * 0.5 - 0.25, dd = f - o; float r = length(dd) * 3.2, R = ph * 1.5;
        float w = exp(-(r - R) * (r - R) * 30.0) * (1.0 - ph) * (1.0 - ph);
        return (r > 1e-3 ? dd / length(dd) : vec2(0.0)) * sin((r - R) * 24.0) * w * 0.5; }
      float archOpen(float z, float y) {     // the bridges' arches (build.mjs shape): is (z, y) in an opening?
        float az = abs(z);
        if (az < 4.4) { if (y < -3.45) return 1.0; return step(y, -5.338 + sqrt(max(0.0, 22.92 - az * az))); }
        if (az > 5.0 && az < 8.6) return step(-3.2, y) * step(y, -2.2 + sqrt(max(0.0, 3.24 - (az - 6.8) * (az - 6.8))));
        return 0.0; }
      float rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      ${RAIN_DECL}${RINGS}
      float icrack(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), r = o + vec2(rh(i + o), rh(i + o + 37.0)) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return sqrt(b) - sqrt(a); }   // straight cracks that meet: the sides between scattered points
      float icn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rh(i), rh(i + vec2(1.0, 0.0)), f.x), mix(rh(i + vec2(0.0, 1.0)), rh(i + vec2(1.0, 1.0)), f.x), f.y); }
      float iceAt(vec2 p) {                 // how thick: it grows out from the walls and the reeds, over the still end first, and across the middle only in a hard frost
        float e = 5.0 - abs(p.y), q = 0.55 * icn(p * 0.7) + 0.3 * icn(p * 2.3 + 5.0) + 0.15 * icn(p * 7.0), still = smoothstep(-86.0, -104.0, p.x);
        float t = uIce.x * (1.25 + 1.6 * still) * (0.55 + 0.9 * q) - e * (0.62 - 0.4 * still); t = max(t, (uIce.y * 1.5 - 0.62 * q - 0.18) * step(0.001, uIce.y));
        for (int i = 0; i < 3; i++) if (uBr[i].y > 0.1) t -= 0.4 * (1.0 - smoothstep(uBr[i].y * 0.5, uBr[i].y * 0.5 + 1.5, abs(p.x - uBr[i].x)));      // kept off under the bridges
        return t - 1.6 * (1.0 - smoothstep(uDuck.z, uDuck.z + 1.6, distance(p, uDuck.xy) + 1.4 * (icn(p * 1.1) - 0.5))) * step(0.1, uDuck.z); }
      float wetHere(vec3 p) {               // no rain on the water under a bridge
        for (int i = 0; i < 3; i++) if (uBr[i].y > 0.1 && abs(p.x - uBr[i].x) < uBr[i].y * 0.5 - 0.3) return 0.0; return 1.0; }
      vec3 wN(vec2 p, float t) {            // sum of wave trains: returns the world normal
        vec2 g = vec2(0.0);
        vec4 W[6]; W[0] = vec4(1.0, 0.08, 0.55, 0.020); W[1] = vec4(0.9, 0.4, 1.3, 0.016); W[2] = vec4(0.6, -0.8, 2.3, 0.011);
        W[3] = vec4(-0.3, 1.0, 3.7, 0.008); W[4] = vec4(0.95, -0.3, 6.1, 0.006); W[5] = vec4(-0.7, -0.7, 9.3, 0.004);
        for (int i = 0; i < 6; i++) { vec2 d = normalize(W[i].xy); float k = W[i].z, sp = sqrt(9.81 / k) * 0.35;
          g += d * k * W[i].w * cos(dot(d, p) * k - t * sp * k + float(i) * 1.7); }
        if (uRain > 0.01) { float wh0 = wetHere(vec3(p.x, 0.0, p.y)); if (wh0 > 0.0) { float bd = gustBand(p); g += rainRings(p, t, uRain * bd) * (0.9 + 0.5 * uRain * bd) * (1.0 - smoothstep(14.0, 45.0, distance(cameraPosition.xz, p))); } }
        if (uGustB.w > 0.01) { float gb = gustBand(p) * uGustB.w; g += vec2(sin(p.x * 7.0 + p.y * 3.0 - t * 6.0), cos(p.y * 8.0 - p.x * 4.0 - t * 5.0)) * 0.05 * gb; }   // cat's-paws under the squalls
        if (abs(p.y) < 4.6 && uRain < 0.3) g += fish(p, t);
        float wf = wvF(p.x); if (wf > 0.001 && abs(vWPos.y - uWvW.z) < 0.35) { vec2 s = wvS(p).yz * wf; gSt = length(s); g += s * 1.15; vec2 lw = normalize(uSun.xz + vec2(1e-3)); gLt = -dot(s, lw); }
        return normalize(vec3(-g.x, 1.0, -g.y)); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (vWPos.x < uWvC.x || vWPos.x > uWvC.y || uWvW.w <= 0.0) {
        #ifdef WV_PATCH
        discard;
        #endif
      } else {
        #ifndef WV_PATCH
        if (abs(vWPos.z) < 5.01 && abs(vWPos.y - uWvW.z) < 0.02) discard;       // the patch lies here
        #endif
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 nW = wN(vWPos.xz, uTime); normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { vec3 V = normalize(cameraPosition - vWPos), R = reflect(-V, normalize(mix(nW, vec3(0.0, 1.0, 0.0), 0.55))), Rg; float near = 1.0 - smoothstep(6.0, 26.0, distance(cameraPosition, vWPos));
        { vec2 q = vWPos.xz, f = vec2(cos(q.x * 23.0 + q.y * 9.0 - uTime * 5.1) + cos(q.x * 41.0 - q.y * 17.0 + uTime * 7.3), cos(q.y * 29.0 - q.x * 11.0 - uTime * 6.2) + cos(q.y * 47.0 + q.x * 19.0 + uTime * 8.1)) * 0.03 * near; Rg = reflect(-V, normalize(nW + vec3(f.x, 0.0, f.y))); }   // the sparks come off a chop finer than the waves
        // a calmer mirror for the town, the full waves for the sun's glints
        float fr = 0.03 + 0.97 * pow(1.0 - max(dot(nW, V), 0.0), 5.0);
        vec3 sky = mix(uSkyHor * 0.8, uSkyTop, pow(max(R.y, 0.0), 0.45)) * 0.72;
        // what the slanting ray meets first: the quay wall (to street level), then the house fronts, else the sky
        if (abs(R.z) > 1e-3 && R.y > 0.0) { float sd = sign(R.z), t1 = (sd * uQuay.x - vWPos.z) / R.z, y1 = vWPos.y + R.y * t1;
          if (t1 > 0.0 && y1 < 0.0) sky = vec3(0.17, 0.12, 0.103) * dot(uSkyHor, vec3(0.3, 0.55, 0.15)) * (0.9 + 0.2 * rh(floor(vec2((vWPos.x + R.x * t1) * 2.0, y1 * 6.0)))) + vec3(1.0, 0.6, 0.34) * 0.008 * uLmpK; else { float t2 = (sd * uQuay.y - vWPos.z) / R.z; float y2 = vWPos.y + R.y * t2, x2 = vWPos.x + R.x * t2;
            if (t2 > 0.0 && abs(x2) < 120.0) { float row = sd < 0.0 ? 0.0 : 2.0, u = (x2 + 120.0) / 240.0;
              vec4 wl = texture2D(uLine, vec2(u, (row + 0.5) / 6.0)), rf = texture2D(uLine, vec2(u, (row + 1.5) / 6.0));
              float ev = wl.a * 64.0, rg = rf.a * 64.0, lit = dot(uSkyHor, vec3(0.3, 0.55, 0.15));
              if (y2 < ev) { float win = step(0.55, fract(x2 / 1.7)) * step(0.45, fract(y2 / 3.1)) * step(1.2, y2);         // window rows
                sky = wl.rgb * lit * 0.62 * (1.0 - 0.6 * win);
                sky += wl.rgb * lampE(vec3(x2, y2, sd * uQuay.y), vec3(0.0, 0.0, -sd)) * 0.2 * (1.0 - 0.6 * win);   // the lit fronts
                sky += win * step(rh(floor(vec2(x2 / 1.7, y2 / 3.1)) + sd), 0.5) * vec3(1.0, 0.68, 0.32) * 0.5 * uLmpK; }       // lit windows at night
              else if (y2 < rg) sky = rf.rgb * lit * 0.55;
              // the quay trees stand in front of the houses (rows 4 / 5: crown centre height, half height)
              float t3 = (sd * 10.4 - vWPos.z) / R.z, x3 = vWPos.x + R.x * t3, y3 = vWPos.y + R.y * t3;
              if (t3 > 0.0 && t3 < t2) { vec4 tr = texture2D(uLine, vec2((x3 + 120.0) / 240.0, ((sd < 0.0 ? 4.0 : 5.0) + 0.5) / 6.0));
                if (tr.b > 0.5 && abs(y3 - tr.r * 16.0) < tr.g * 8.0 * (0.8 + 0.4 * rh(floor(vec2(x3, y3) * 1.5))) && rh(floor(vec2(x3, y3) * 3.0) + 5.0) <= uCrL) sky = mix(uCrA, uCrB, rh(floor(vec2(x3, y3) * 2.0))) * (lit * 0.6 + lampE(vec3(x3, y3, sd * 10.0), vec3(0.0, 0.0, -sd)) * 0.25); } } } }       // (their colours and how full they are: landyear.mjs)
        // the bridges: the near face of each in the ray's way, stone except where the arches open
        if (abs(R.x) > 1e-3 && R.y > -0.2) { float best = 1e9;
          for (int i = 0; i < 3; i++) { if (uBr[i].y < 0.1) continue; float xf = uBr[i].x - sign(R.x) * uBr[i].y * 0.5, tb = (xf - vWPos.x) / R.x;
            if (tb <= 0.0 || tb > best) continue; float zb = vWPos.z + R.z * tb, yb = vWPos.y + R.y * tb;
            if (abs(zb) < 8.6 && yb < 1.2 && archOpen(zb, yb) < 0.5) { best = tb; sky = (yb > 0.05 ? vec3(0.44, 0.41, 0.36) : vec3(0.21, 0.13, 0.11)) * dot(uSkyHor, vec3(0.3, 0.55, 0.15)) * 0.62 + vec3(1.0, 0.7, 0.4) * (yb > 0.05 ? 0.04 : 0.008) * uLmpK; } }
          // the boats moored or rowed on the canal: hull boxes
          for (int i = 0; i < 8; i++) { if (uBoat[i].z < 0.1) continue; vec3 lo = vec3(uBoat[i].x - uBoat[i].z, (-3.9), uBoat[i].y - uBoat[i].w), hi = vec3(uBoat[i].x + uBoat[i].z, (-3.9) + uBoatC[i].x, uBoat[i].y + uBoat[i].w);
            vec3 t0 = (lo - vWPos) / R, t1 = (hi - vWPos) / R, tn = min(t0, t1), tx = max(t0, t1); float a0 = max(max(tn.x, tn.y), tn.z), a1 = min(min(tx.x, tx.y), tx.z);
            if (a1 > max(a0, 0.0) && a0 < best) { best = a0; sky = uBoatC[i].yzw * dot(uSkyHor, vec3(0.3, 0.55, 0.15)) * 0.5; } } }
        // the street lamps glitter on the water at night, broken into streaks by the waves
        if (uLmpK > 0.01) { vec3 S = vec3(0.0); float ne = smoothstep(2.0, 24.0, distance(cameraPosition, vWPos)), ex = mix(3200.0, 90.0, sqrt(ne));      // close by the lamp's own small image, far off a long smear
          for (int i = 0; i < 8; i++) { vec3 l = normalize(uLmp[i] - vWPos); float dd = distance(uLmp[i], vWPos);
            S += pow(max(dot(Rg, l), 0.0), ex) / (1.0 + dd * dd * 0.0025); }
          gl_FragColor.rgb += vec3(1.0, 0.72, 0.42) * S * (1.1 + 4.0 * clamp(fr, 0.0, 0.65)) * uLmpK; }
        // fireworks in the water: each burst a broad shaking glow with sparks in it, where no house stands in the way
        if (uFwK > 0.001) for (int i = 0; i < 3; i++) { vec3 q = uFw[i].xyz - vWPos, S = normalize(q); float open = 1.0; if (abs(S.z) > 0.02) { float sd = sign(S.z), t2 = (sd * uQuay.y - vWPos.z) / S.z, x2 = vWPos.x + S.x * t2; open = smoothstep(0.2, 1.4, vWPos.y + S.y * (sd * uQuay.x - vWPos.z) / S.z); if (abs(x2) < 120.0) { float row = sd < 0.0 ? 0.0 : 2.0; open *= smoothstep(-0.6, 0.6, vWPos.y + S.y * t2 - max(texture2D(uLine, vec2((x2 + 120.0) / 240.0, (row + 0.5) / 6.0)).a, texture2D(uLine, vec2((x2 + 120.0) / 240.0, (row + 1.5) / 6.0)).a) * 64.0); } }
          float w = uFw[i].w / length(q), c = max(dot(Rg, S), 0.0), a = acos(min(c, 1.0)) / (w + 0.02); vec2 cell = floor(vWPos.xz * 7.0) + floor(uTime * 9.0);
          gl_FragColor.rgb += uFwC[i] * uFwK * open * (0.16 + 1.5 * clamp(fr, 0.0, 0.6)) * (0.5 * exp(-a * a * 1.1) + 1.7 * exp(-a * a * 0.7) * step(0.86, rh(cell + float(i) * 3.1))); }
        // the sun's (or moon's) glitter: only where its light comes down past the quay wall, the houses and the bridges, and in
        // small sparks off a chop finer than the waves, not in white pools
        float glint = 0.0; { vec3 S = normalize(uSun); if (S.y > 0.0) { float open = 1.0;
          if (abs(S.z) > 0.02) { float sd = sign(S.z), t1 = (sd * uQuay.x - vWPos.z) / S.z, t2 = (sd * uQuay.y - vWPos.z) / S.z, x2 = vWPos.x + S.x * t2; open = smoothstep(0.7, 1.1, vWPos.y + S.y * t1);
            if (abs(x2) < 120.0) { float u = (x2 + 120.0) / 240.0, row = sd < 0.0 ? 0.0 : 2.0, top = max(texture2D(uLine, vec2(u, (row + 0.5) / 6.0)).a, texture2D(uLine, vec2(u, (row + 1.5) / 6.0)).a) * 64.0; open *= smoothstep(top - 0.6, top + 0.4, vWPos.y + S.y * t2); } }
          if (abs(S.x) > 0.02) for (int i = 0; i < 3; i++) { if (uBr[i].y < 0.1) continue; float tb = (uBr[i].x - sign(S.x) * uBr[i].y * 0.5 - vWPos.x) / S.x, zb = vWPos.z + S.z * tb, yb = vWPos.y + S.y * tb; if (tb > -uBr[i].y / abs(S.x) && abs(zb) < 8.6 && yb < 1.2 && (tb < 0.0 || archOpen(zb, yb) < 0.5)) open = 0.0; }
          if (open > 0.0) glint = pow(max(dot(Rg, S), 0.0), mix(520.0, 1500.0, near)) * open; } }
        if (uRain > 0.05) sky = mix(sky, uSkyHor * 0.5, clamp(uRain * gustBand(vWPos.xz) * 0.62, 0.0, 0.75) * wetHere(vWPos));                       // a beaten surface no longer mirrors the town: it goes grey and matt
        gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.85, sky, clamp(fr * 0.85, 0.0, 0.62)) + uSunCol * glint * 2.2;
        gl_FragColor.rgb *= 1.0 + clamp(gLt * 5.0, -0.55, 1.6); gl_FragColor.rgb += uSkyHor * 0.16 * max(gLt - 0.015, 0.0) * 5.0;       // faces of the live waves turned to the bright side of the sky catch it, their backs go dark: seen from above too
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uSkyHor * 0.55, 0.55 * smoothstep(0.2, 0.5, gSt) * step(0.45, rh(floor(vWPos.xz * 14.0) + floor(uTime * 5.0))));       // broken water: flecks of white where it is steep
        if (uRain > 0.08) { float wd = distance(cameraPosition, vWPos), bd = gustBand(vWPos.xz) * wetHere(vWPos);
          gl_FragColor.rgb += uSkyHor * bounce(vWPos.xz, uTime, uRain * bd, wd) * 0.42;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uSkyHor * 0.72, uRain * uRain * bd * 0.4 * pow(1.0 - max(V.y, 0.0), 5.0)); }       // spray over the water, seen edge-on
        gl_FragColor.a = mix(opacity, 1.0, fr);
        if (uIce.x > 0.002 && abs(vWPos.z) < 5.02) { vec2 q = floor(vWPos.xz * 24.0) / 24.0; float t = iceAt(q), k = smoothstep(0.0, 0.035, t);
          if (k > 0.0) { float lit = dot(uSkyHor, vec3(0.3, 0.55, 0.15)), th = clamp(t * 1.4, 0.0, 1.0), ck = icrack(q * vec2(0.24, 0.34) + 0.25 * icn(q * 0.6)) * 0.55 + 0.05 * smoothstep(0.42, 0.62, icn(q * 0.45 + 20.0)), bub = smoothstep(0.6, 0.85, icn(q * 9.0) * 0.6 + icn(q * 23.0) * 0.4); vec3 Rf = reflect(-V, vec3(0.0, 1.0, 0.0));
            float f0 = 0.03 + 0.97 * pow(1.0 - max(V.y, 0.0), 5.0); vec3 ice = mix(vec3(0.07, 0.095, 0.09), vec3(0.42, 0.48, 0.5), 0.25 * th + 0.35 * bub * th) * lit;                         // black ice at the edge of it, greyer and full of bubbles where it is older
            ice += uSkyHor * 0.42 * (1.0 - smoothstep(0.004, 0.02, ck)) * th + uSkyHor * 0.3 * (1.0 - smoothstep(0.0, 0.05, t)); ice = mix(ice, mix(uSkyHor, uSkyTop, max(Rf.y, 0.0)) * 0.7, clamp(f0, 0.0, 0.5));
            float sn = smoothstep(0.0, 0.25, uIce.z * wetHere(vWPos) * 0.92 - 0.6 * icn(q * 0.8 + 2.0) - 0.3 * icn(q * 3.1) - 0.02) * smoothstep(0.05, 0.3, t); ice = mix(ice, vec3(0.60, 0.63, 0.67) * lit * (0.86 + 0.12 * rh(q)), max(sn, uIce.w * 0.35 * step(0.5, rh(q + 3.0))));   // the snow that has fallen on it since, rime
            for (int i = 0; i < 8; i++) { vec3 l = uLmp[i] - vWPos; float dd = dot(l, l); ice += vec3(1.0, 0.72, 0.42) * uLmpK * (0.05 + 0.35 * sn) * l.y / sqrt(dd) / (1.0 + dd * 0.05); }
            gl_FragColor.rgb = mix(gl_FragColor.rgb, ice, k); gl_FragColor.a = mix(gl_FragColor.a, 1.0, k * 0.8); } } }`);
  };
  M.water.customProgramCacheKey = () => 'water9icf' + (WU.uLine ? 'l' : '');
  M.bark = new THREE.MeshLambertMaterial({ map: tex.barkp });
  M.leafp = new THREE.MeshLambertMaterial({ map: tex.leafp, alphaTest: 0.5, side: THREE.DoubleSide });
  M.leaf = new THREE.MeshLambertMaterial({ map: tex.leaf });
  M.pine = new THREE.MeshLambertMaterial({ map: tex.pine });
  M.needles = new THREE.MeshLambertMaterial({ map: tex.needles, alphaTest: 0.5, side: THREE.DoubleSide });
  // far off the smaller copies of the bough card average their gaps in and fall under the cut: a fir stood as a black spike over the wall. The card fills up with distance instead
  M.needles.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `{ vec2 q = vMapUv * vec2(textureSize(map, 0)); float lod = 0.5 * log2(max(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q))), 1.0)); diffuseColor.a *= 1.0 + 0.55 * lod; q = floor(q * 0.25); if (length(vViewPosition) < 0.45 + 1.0 * fract(sin(dot(q, vec2(41.31, 289.17))) * 43758.5453)) discard; }
    #include <alphatest_fragment>`); }; M.needles.customProgramCacheKey = () => 'needles3';
  M.lamp = new THREE.MeshLambertMaterial({ map: tex.metal, color: new THREE.Color(2.1, 2.2, 1.75) });   // weathered dark green paint: the bare 'metal' texture is near black, and every lamp post stood as a hole in the picture
  // interiors: unlit, the light is baked into the vertex colours (interior.mjs); shop glass is see-through
  const basic = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, vertexColors: true, ...extra });
  for (const [k, t] of [['i_floor', 'ctile'], ['i_wall', 'iplaster'], ['i_wood', 'wood'], ['i_oak', 'iwood'], ['i_panel', 'panel'], ['i_zinc', 'zinc'], ['i_menu', 'menu'], ['i_terra', 'terra'], ['i_tile', 'tile'], ['i_boards', 'boards'], ['i_damier', 'damier'], ['i_mosaic', 'mosaic'], ['i_straw', 'straw']]) M[k] = basic(tex[t]);
  M.i_plain = basic(null);
  M.i_mirror = new THREE.MeshBasicMaterial({ vertexColors: true });          // mirrors indoors: mirror.mjs traces the room in them
  M.i_art = basic(artTexture(THREE));                                   // pictures, posters, enamel plates and notices on the walls (shopart.mjs)
  M.i_flags = basic(tex.flags);
  M.i_ashlar = basic(tex.sandstone);                                   // the church inside: bare sandstone, its light baked
  M.i_stain = basic(tex.stain);                                        // stained glass seen from inside: it glows
  M.glazing = new THREE.MeshLambertMaterial({ color: 0xaebbc2, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  M.props = new THREE.MeshLambertMaterial({ map: tex.props });
  return { M, tex };
}

// ------------------------------------------------ weathering (look pass): grime, soot, rain streaks, moss, the water line
// A pixel-snapped (16 per metre, as the textures) world-space layer on the outside materials, so every wall and roof is
// weathered without any extra geometry or texture: walls darken and green toward the ground (rain splash), dark rain
// streaks run down them, the canal walls carry a slimy green-black band at the water line and a tide mark; parapets and
// wall tops gather moss; roofs gather moss on their north slopes and soot and lichen elsewhere; the paving is dirtier
// in patches. Heights over the ground come from a terrain map (the Belvedere, the wharves).
function weathering(THREE, M, P) {
  const N = 128, T0 = P.TOWN, w = T0.x1 - T0.x0 + 40, h = T0.z1 - T0.z0 + 40, data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = T0.x0 - 20 + (i + 0.5) / N * w, z = T0.z0 - 20 + (j + 0.5) / N * h; const v = Math.max(0, Math.min(255, Math.round((P.terrainY(x, z) + 8) / 24 * 255))); data.set([v, v, v, 255], (j * N + i) * 4); }
  const ter = new THREE.DataTexture(data, N, N); ter.magFilter = ter.minFilter = THREE.LinearFilter; ter.needsUpdate = true;
  // contact shading: the buildings' footprints (and the town wall) on a 0.5 m grid, blurred ~1.5 m: ground darkens
  // along the walls and most in the inside corners, walls darken at the foot and in their corners
  const C = 0.5, ON = Math.round(w / C), OM = Math.round(h / C), occ = new Float32Array(ON * OM), X0 = T0.x0 - 20, Z0 = T0.z0 - 20;
  for (const pl of P.plots?.() ?? []) {
    const ex = Math.abs(pl.ux) * pl.hw + Math.abs(pl.uz) * pl.hd, ez = Math.abs(pl.uz) * pl.hw + Math.abs(pl.ux) * pl.hd;
    for (let j = Math.max(0, Math.floor((pl.cz - ez - Z0) / C)); j <= Math.min(OM - 1, Math.ceil((pl.cz + ez - Z0) / C)); j++)
      for (let i = Math.max(0, Math.floor((pl.cx - ex - X0) / C)); i <= Math.min(ON - 1, Math.ceil((pl.cx + ex - X0) / C)); i++)
        if (P.inObb(pl, X0 + (i + 0.5) * C, Z0 + (j + 0.5) * C)) occ[j * ON + i] = 1;
  }
  for (let j = 0; j < OM; j++) for (let i = 0; i < ON; i++) { const x = X0 + (i + 0.5) * C, z = Z0 + (j + 0.5) * C;
    if (x < -T0.wallIn || x > T0.wallIn || z < -T0.wallInN || z > T0.wallInS) occ[j * ON + i] = 1; }
  const blur = (a, R) => { const b = new Float32Array(a.length);
    for (let j = 0; j < OM; j++) for (let i = 0; i < ON; i++) { let sum = 0, n = 0; for (let k = -R; k <= R; k++) { const ii = i + k; if (ii >= 0 && ii < ON) { sum += a[j * ON + ii]; n++; } } b[j * ON + i] = sum / n; }
    for (let j = 0; j < OM; j++) for (let i = 0; i < ON; i++) { let sum = 0, n = 0; for (let k = -R; k <= R; k++) { const jj = j + k; if (jj >= 0 && jj < OM) { sum += b[jj * ON + i]; n++; } } a[j * ON + i] = sum / n; }
  };
  blur(occ, 3); blur(occ, 3);
  const od = new Uint8Array(ON * OM * 4); for (let k = 0; k < ON * OM; k++) { const v = Math.round(occ[k] * 255); od[k * 4] = od[k * 4 + 1] = od[k * 4 + 2] = v; od[k * 4 + 3] = 255; }
  // the streets' wear: R = how central in its way (1 on the centre line), G = the gutter at the carriageway's edge
  const wd = new Uint8Array(ON * OM * 4);
  for (const wy of P.WAYS ?? []) { if (wy.kind === 'passage' || wy.kind === 'path') continue;
    const r = wy.w / 2, pts = wy.pts;
    for (let s = 0; s + 1 < pts.length; s++) { const [ax, az] = pts[s], [bx, bz] = pts[s + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - X0) / C)), i1 = Math.min(ON - 1, Math.ceil((Math.max(ax, bx) + r - X0) / C));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - Z0) / C)), j1 = Math.min(OM - 1, Math.ceil((Math.max(az, bz) + r - Z0) / C));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + (i + 0.5) * C - ax, z = Z0 + (j + 0.5) * C - az, al = x * ux + z * uz, ac = Math.abs(-x * uz + z * ux);
        if (al < -0.5 || al > L + 0.5 || ac > r) continue; const k4 = (j * ON + i) * 4;
        wd[k4] = Math.max(wd[k4], Math.round(255 * (1 - ac / r))); if (ac > r - 0.7 && ac < r - 0.2) wd[k4 + 1] = 255; } } }
  const wayT = new THREE.DataTexture(wd, ON, OM); wayT.magFilter = wayT.minFilter = THREE.LinearFilter; wayT.needsUpdate = true;
  const occT = new THREE.DataTexture(od, ON, OM); occT.magFilter = occT.minFilter = THREE.LinearFilter; occT.needsUpdate = true;
  const U = { uWay: { value: wayT }, uOcc: { value: occT }, uTer: { value: ter }, uTerB: { value: new THREE.Vector4(T0.x0 - 20, T0.z0 - 20, 1 / w, 1 / h) }, uCanal: { value: new THREE.Vector4(P.CANAL.water, P.CANAL.wharf + 0.5, P.CANAL.yWharf, P.CANAL.yWater) },
    uIcy: { value: 0 }, uWet: WET, uWetSky: { value: new THREE.Color(0xa9b5be) }, ...rainUniforms(THREE),            // rain wets the town (weather.mjs, runoff.mjs)
    uFL: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, uFD: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
    uFlood: { value: 0 }, uFB: { value: new THREE.Vector4(66, -89, 30, 13) }, uFBox: { value: new THREE.Vector4(24, -112, 104, -64) },   // the church's floodlights (night.mjs sets them)
    uLmp: { value: Array.from({ length: 8 }, () => new THREE.Vector3(0, -999, 0)) }, uLmpK: { value: 0 },   // the lamps nearest you, mirrored in wet ground
    uFw: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, -999, 0, 1)) }, uFwC: { value: Array.from({ length: 3 }, () => new THREE.Color(0, 0, 0)) }, uFwK: { value: 0 } };   // the brightest fireworks (fireworks.mjs): where, how wide, their light
  M.weatherU = U;
  const GL = `
    uniform float uIcy; uniform sampler2D uTer, uOcc, uWay; uniform vec4 uTerB, uCanal; uniform float uWet; uniform vec3 uWetSky, uMir; varying vec3 vWW, vWN;
    uniform vec4 uFL[12], uFD[12], uFBox; uniform vec4 uFB; uniform float uFlood, uLmpK; uniform vec3 uLmp[8]; uniform vec4 uFw[3]; uniform vec3 uFwC[3]; uniform float uFwK;
    float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1.0, 0.0)), f.x), mix(wh(i + vec2(0.0, 1.0)), wh(i + vec2(1.0, 1.0)), f.x), f.y); }
    ${RAIN_DECL}${RINGS}
    float gOpen = 1.0, gPud = 0.0, gWet = 0.0, gSun = 0.0, gRim = 0.0; uniform vec3 uSunD, uSunC;             // this spot: open to the sky (rain reaches it), under standing water
    #ifdef SETTS
    // the two squares' paving plan: fields of setts between bands of pale granite 9 m apart, and broad flagged walks along
    // the ways people really take (quay to the Belvedere stair, to the church door, down the market, on from the side streets)
    float slabJ(float d, float w) { return smoothstep(0.004, 0.004 + w, d); }
    vec3 squarePave(vec3 c) {
      vec2 q = vWW.xz; if (vWW.y > 0.4 || vWW.y < -0.3 || q.x < -16.0 || q.x > 104.0 || q.y > -35.0 || q.y < -103.9 || (q.x > 36.0 && q.y < -73.9)) return c;
      float along = 0.0, across = 9.0, hw = 0.0;                                      // the slab run this spot is in: metres along it, off its middle, its half width
      if (abs(q.x) < 1.5 && q.y > -85.2) { along = q.y; across = q.x; hw = 1.5; }
      else if (abs(q.y + 72.5) < 1.5 && q.x > 0.0 && q.x < 36.0) { along = q.x; across = q.y + 72.5; hw = 1.5; }
      else if (abs(q.y + 54.5) < 1.5 && q.x > 0.0 && q.x < 85.0) { along = q.x; across = q.y + 54.5; hw = 1.5; }
      else if (abs(q.x - 33.0) < 1.2 && q.y > -71.0) { along = q.y; across = q.x - 33.0; hw = 1.2; }
      else if (abs(q.x - 78.0) < 1.2 && q.y > -44.7) { along = q.y; across = q.x - 78.0; hw = 1.2; }
      else { float gx = mod(q.x + 4.5, 9.0) - 4.5, gz = q.y > -54.0 ? q.y + 44.5 : q.y > -72.75 ? q.y + 63.5 : q.y + 82.0;
        if (abs(gz) < 0.2) { along = q.x; across = gz; hw = 0.2; } else if (abs(gx) < 0.2) { along = q.y; across = gx; hw = 0.2; } }
      if (hw == 0.0) return c;
      float n = hw > 0.5 ? floor(hw * 2.0 / 0.6) : 1.0, cw = hw * 2.0 / n, row = floor((across + hw) / cw), L = hw > 0.5 ? 0.9 : 0.8;
      float a = along / L + wh(vec2(row, 5.0)) * (n > 1.0 ? 1.0 : 0.0) + row * 0.43, id = floor(a), px = length(fwidth(vWW.xz));
      float dj = min(min(fract(a), 1.0 - fract(a)) * L, min(fract((across + hw) / cw), 1.0 - fract((across + hw) / cw)) * cw);
      vec2 g = floor(vWW.xz * 32.0); float v = wh(vec2(id, row + floor(q.x / 50.0))), gr = mix(wh(g), 0.5, clamp(px * 12.0, 0.0, 1.0));
      vec3 s = mix(vec3(0.225, 0.215, 0.2), vec3(0.3, 0.288, 0.268), v) * (0.86 + 0.28 * gr); if (v > 0.93) s *= vec3(1.04, 0.95, 0.88);       // Vosges granite, each slab its own grey, the odd pinkish one
      return mix(c * 0.55, s, max(slabJ(dj - 0.008, 0.012), clamp(px * 22.0 - 0.6, 0.0, 0.85)));
    }
    #endif
    vec3 weather(vec3 c) {
      vec3 p = floor(vWW * 16.0) / 16.0, n = normalize(vWN); gWet = uWet;
    #if WK != 1
      if (uWet > 0.005 || uPudL > 0.005) {
        vec4 pt = texture2D(uPud, (vWW.xz + n.xz * 0.45 - uTerB.xy) * uTerB.zw);
        gOpen = vWW.y < -1.0 ? pt.b : (vWW.y < 4.3 ? pt.g : 1.0); 
    #if WK == 2
        if (vWW.z < -300.0 && uRoofOn > 0.5) gOpen = step(townAt(vWW.xz).x, vWW.y + 1.2);     // up on the hill the roof map says it: dry under the chapel's tiles
    #endif
        gOpen = smoothstep(0.3, 0.62, gOpen + (wn(p.xz * 1.7 + p.y) - 0.5) * 0.3);   // rain blows a ragged half metre in under an arch
      #if WK == 2
        if (n.y > 0.9 && pt.r > 0.004) { float th = 1.0 - 0.62 * uPudL; gPud = smoothstep(th - 0.01, th + 0.05, pt.r + (wn(vWW.xz * 5.0) - 0.5) * 0.1 - 0.02) * gOpen; }
        if (n.y > 0.9 && uPudL > 0.03 && pt.r > 0.004) { float th = 1.0 - 0.62 * uPudL; gRim = smoothstep(th - 0.16, th - 0.02, pt.r + (wn(vWW.xz * 5.0) - 0.5) * 0.1); }   // soaked stone round standing water
        if (uWet < 0.995 && n.y > 0.9) {                                                       // it does not dry all at once: the sunny, open and trodden stones first, then the shade; the joints, the gutters and the rims of the puddles last
          float lum = dot(c, vec3(0.3, 0.5, 0.2)), st = smoothstep(0.05, 0.3, lum), tl = 0.27 + 0.36 * pt.a + 0.3 * (wn(vWW.xz * 0.55 + 11.0) - 0.5) + 0.16 * (wn(vWW.xz * 4.7) - 0.5) + 0.1 * (st - 0.5);
          tl -= 0.26 * texture2D(uWay, (vWW.xz - uTerB.xy) * uTerB.zw).g * step(-1.0, vWW.y) + 0.45 * smoothstep(0.0, 0.5, pt.r) * smoothstep(1.0 - 0.62 * uPudL - 0.3, 1.0 - 0.62 * uPudL, pt.r) * step(0.03, uPudL);
          tl = clamp(tl, 0.13, 0.8); gWet = smoothstep(tl - 0.13, tl + 0.13, uWet) * (0.55 + 0.45 * uWet); }
      #endif
      }
    #endif
      float gnd = p.z < -300.0 ? (p.y > 120.0 ? 173.9 : 49.0) : texture2D(uTer, (p.xz - uTerB.xy) * uTerB.zw).r * 24.0 - 8.0;   // (up at the castle, in Haut-Val)
      bool canal = abs(p.z) < uCanal.y && p.x > -118.0 && p.x < 118.0 && p.y < -0.25;
      if (canal) gnd = (abs(p.z) < uCanal.x + 0.05) ? uCanal.w : uCanal.z;
      float up = p.y - gnd, t = abs(n.x) > abs(n.z) ? p.z : p.x, wall = 1.0 - abs(n.y);
      float k = 0.9 + 0.18 * wn(vec2(t, p.y) * 0.35 + 7.0);
    #if WK == 0
      float sp = (1.0 - smoothstep(0.12, 0.7 + 0.45 * wn(vec2(t * 2.0, 3.1)), up)) * wall;          // rain splash at the foot
      c = mix(c, c * vec3(0.78, 0.84, 0.7), sp * 0.6); k *= 1.0 - 0.18 * sp;
      float st = smoothstep(0.58, 0.95, wn(vec2(t * 4.5, p.y * 0.22))) * wall * smoothstep(0.6, 3.0, up);   // streaks down the wall
      k *= 1.0 - 0.2 * st;
      if (canal) { float wl = 1.0 - smoothstep(uCanal.w + 0.05, uCanal.w + 0.55 + 0.25 * wn(vec2(t * 1.5, 1.0)), p.y);   // slime and the tide mark
        c = mix(c, vec3(0.1, 0.13, 0.08), wl * 0.8 * wall); float tide = smoothstep(0.06, 0.0, abs(p.y - uCanal.w - 0.75 - 0.08 * wn(vec2(t * 3.0, 2.0)))); c = mix(c, c * 0.72, tide * wall); }
      float oc = vWW.z < -300.0 ? 0.0 : texture2D(uOcc, (vWW.xz + n.xz * 0.35 - uTerB.xy) * uTerB.zw).r, corner = smoothstep(0.55, 0.85, oc) * wall;   // contact shading
      k *= 1.0 - (0.3 * (1.0 - smoothstep(0.0, 1.4, up)) * (0.6 + corner) + 0.2 * corner * (1.0 - smoothstep(0.0, 7.0, up))) * wall;
    #ifdef PLASTER
      // old render: paint peeling in patches low down and at the corners (an older, paler coat under it, a dark lifted
      // rim), the render itself fallen off near the ground in places (rubble stone behind), hairline cracks
      vec3 q = floor(vWW * 32.0) / 32.0; float tq = abs(n.x) > abs(n.z) ? q.z : q.x;
      const vec3 vci = vec3(1.0);                                          // weathered after the paint colour (see the injection below)
      float age = wn(vec2(t * 0.11, 9.0)) * (p.z < -300.0 ? 0.5 : 1.0), low = 1.0 - smoothstep(0.4, 3.2, up), pm = wn(vec2(tq, q.y) * 2.6 + 31.0) + 0.3 * wn(vec2(tq, q.y) * 11.0 + 5.0) - 0.15 + 0.18 * low + 0.15 * corner - 0.4 * (1.0 - age);
      float peel = smoothstep(0.7, 0.71, pm) * wall, rim = (smoothstep(0.69, 0.7, pm) - smoothstep(0.7, 0.71, pm)) * wall;
      c = mix(c, mix(c, vec3(0.8, 0.77, 0.7), 0.5) * (0.92 + 0.1 * wn(vec2(tq, q.y) * 6.0)), peel * 0.8); c = mix(c, c * 0.78, rim * 0.6);
      float sm = wn(vec2(tq, q.y) * 2.3 + 57.0) + 0.5 * (1.0 - smoothstep(0.1, 1.1, up)) - 0.32 * (1.0 - age);   // spalled render at the foot
      if (sm > 0.86 && up < 1.3 && wall > 0.5) { vec2 bl = floor(vec2(tq * 3.2 + floor(q.y * 5.0) * 0.5, q.y * 5.0)); float bv = wh(bl + 3.3);
        c = (fract(q.y * 5.0) < 0.12 || fract(tq * 3.2 + floor(q.y * 5.0) * 0.5) < 0.08 ? vec3(0.66, 0.62, 0.54) : mix(vec3(0.42, 0.38, 0.33), vec3(0.6, 0.54, 0.45), bv)) * vci; }
      else if (sm > 0.82 && up < 1.35 && wall > 0.5) c *= 0.7;                                          // the broken edge of the render
      float ck = abs(wn(vec2(tq, q.y) * vec2(1.6, 1.1) + 13.0) - 0.5), cm = smoothstep(0.52, 0.7, wn(vec2(tq, q.y) * 0.35 + 41.0)) * (0.4 + 0.6 * age);
      c = mix(c, c * 0.4, (1.0 - smoothstep(0.006, 0.016, ck)) * cm * wall);                          // hairline cracks
    #endif
      float moss = smoothstep(0.7, 0.95, n.y) * smoothstep(0.55, 0.85, wn(p.xz * 1.6));                  // moss on parapets and wall tops
      c = mix(c, vec3(0.2, 0.28, 0.12), moss * 0.7);
    #elif WK == 1
      float north = smoothstep(0.1, 0.5, -n.z) * smoothstep(0.2, 0.5, n.y);
      float moss = north * smoothstep(0.45, 0.8, wn(p.xz * 0.9 + 3.0));
      c = mix(c, vec3(0.16, 0.22, 0.1), moss * 0.55 * GLZ);
      float lich = (1.0 - north) * smoothstep(0.82, 0.95, wh(floor(p.xz * 5.0))) * smoothstep(0.3, 0.6, wn(p.xz * 0.5));
      c = mix(c, vec3(0.62, 0.6, 0.42), lich * GLZ * 0.5);
      k *= 0.86 + 0.18 * wn(p.xz * 0.45 + 11.0);                                                           // soot and old patches
      vec2 tl = floor(vec2(t, p.y) * vec2(3.4, 4.2)); float tv = wh(tl + 7.7);                               // each tile a little different
      k *= 0.9 + 0.2 * tv; if (tv > 0.985) c *= vec3(0.75, 0.78, 0.8);                                       // the odd slipped, dark tile
      vec2 pc = floor(vec2(t, p.y) / vec2(1.8, 1.3)); if (wh(pc + 21.7) > 0.93) c = mix(c, c * vec3(1.25, 1.08, 0.95), 0.8);   // a patch of newer tiles
    #else
    #ifdef SETTS
      c = squarePave(c);
    #endif
      k *= 0.84 + 0.22 * wn(p.xz * 0.38 + 5.0);                                                            // trodden, damp and dirty patches
      if (vWW.y > -1.0 && vWW.z > -300.0) k *= 1.0 - 0.45 * smoothstep(0.05, 0.85, texture2D(uOcc, (vWW.xz - uTerB.xy) * uTerB.zw).r);   // contact shading along the walls
      if (vWW.y > -1.0 && vWW.z > -300.0) { vec2 wy = texture2D(uWay, (vWW.xz - uTerB.xy) * uTerB.zw).rg;
        float trk = smoothstep(0.45, 0.95, wy.r) * (0.6 + 0.4 * wn(p.xz * 1.3 + 4.0));                     // the worn track down the middle: polished, paler
        c = mix(c, c * vec3(1.1, 1.08, 1.04), trk * 0.6);
        c = mix(c, c * vec3(0.62, 0.68, 0.6), wy.g * (0.55 + 0.25 * wn(p.xz * 3.0)));                     // the gutter: damp, dark, a little green
        vec2 pc = floor(p.xz / 1.6); float ph = wh(pc + 17.3);                                              // patched repairs: newer setts
        if (wy.r > 0.05 && ph > 0.95) c *= wh(pc + 3.1) > 0.5 ? vec3(1.12, 1.1, 1.06) : vec3(0.86, 0.85, 0.83); }
      c = mix(c, c * vec3(0.8, 0.86, 0.72), smoothstep(0.62, 0.9, wn(p.xz * 2.3)) * 0.4);
      k *= 1.0 - 0.26 * gRim * gOpen * (1.0 - gPud);
      k *= 1.0 - gWet * gOpen * (0.44 + 0.1 * wn(p.xz * 0.7 + 2.0));                                               // wet stone darkens
    #endif
    #if WK == 0
      k *= 1.0 - uWet * gOpen * wall * (0.12 + 0.16 * st + 0.1 * sp);                                              // rain-soaked walls, streaks darkest
    #elif WK == 1
      k *= 1.0 - 0.16 * uWet;
    #endif
      return c * k;
    }
    vec3 nightLight(vec3 col, vec3 alb) {     // floodlit church walls; lamps mirrored in wet ground
      if (uFwK > 0.001) { vec3 n = normalize(vWN), E = vec3(0.0);                    // a firework lights what faces it; a street between houses only by what the walls send down
        for (int i = 0; i < 3; i++) { vec3 L = uFw[i].xyz - vWW; float d = length(L); E += uFwC[i] * ((max(dot(n, L / d), 0.0) * (n.y > 0.8 ? 0.45 : 1.0) + 0.07) * uFw[i].w / 26.0 / (0.35 + d * d / 40000.0)); }
        col += alb * E * uFwK * 0.34; }
      if (uFlood > 0.001) {                                       // what the bright church throws back on the squares round it: on the ground, and on whatever faces it
        vec2 q = max(abs(vWW.xz - uFB.xy) - uFB.zw, 0.0) * sign(vWW.xz - uFB.xy); float d = length(q);
        if (d < 60.0 && d > 0.02) { vec3 n = normalize(vWN); float f = 0.30 + 0.70 * max(n.y, 0.0) + 0.9 * max(dot(n.xz, -q / d), 0.0) * (1.0 - abs(n.y));
          col += alb * vec3(1.0, 0.83, 0.62) * (uFlood * 0.19 * f * exp(-d / 17.0) * smoothstep(-4.0, 1.0, vWW.y) * (1.0 - smoothstep(8.0, 26.0, vWW.y))); } }
    #if WK < 2
      if (uFlood > 0.001 && vWW.x > uFBox.x && vWW.x < uFBox.z && vWW.z > uFBox.y && vWW.z < uFBox.w) {
        vec3 n = normalize(vWN), E = vec3(0.0);
        for (int i = 0; i < 12; i++) {
          vec3 Lv = uFL[i].xyz - vWW; float d = length(Lv); vec3 l = Lv / d;
          float spot = smoothstep(uFD[i].w, mix(uFD[i].w, 1.0, 0.72), dot(-l, uFD[i].xyz));      // a projector's beam fades out to its edge
          E += uFL[i].w * max(dot(n, l), 0.0) * spot / (1.0 + d * d / 196.0);
        }
        col += alb * E * vec3(1.0, 0.84, 0.64) * uFlood;                 // 3000 K projectors
      }
      if (uFlood > 0.001 && vWW.z < -540.0 && vWW.x > -60.0 && vWW.x < 170.0) {     // the castle, lit from its feet until the church goes dark: low amber floods in the grass, no beam worth tracing one by one
        vec3 n = normalize(vWN); float up = max(vWW.y - 173.0, 0.0), side = 1.0 - abs(n.y);
        col += alb * vec3(1.35, 0.74, 0.3) * uFlood * side * (0.35 + 0.65 * wn(vec2(vWW.x + vWW.z, 3.0) * 0.16)) * exp(-up / 13.0) * 0.55; }
      if (uFlood > 0.001 && vWW.x < -566.0 && vWW.x > -580.0 && vWW.z < -411.5 && vWW.z > -435.0) {     // Haut-Val's little church: two small floods in the square on the tower's face, their spill along its sides
        vec3 n = normalize(vWN); float up = max(vWW.y - 49.0, 0.0), fr = smoothstep(-413.3, -412.9, vWW.z);
        col += alb * vec3(1.0, 0.8, 0.56) * uFlood * (fr * max(n.z, 0.0) * 0.62 * smoothstep(0.0, 1.6, up) * exp(-up / 11.0) + (1.0 - abs(n.y)) * 0.05 * exp(-up / 6.0)); }
      if (uLmpK > 0.001 && abs(vWW.x + 86.0) < 1.06 && vWW.z > -287.5 && vWW.z < -284.6 && vWW.y > 0.3 && vWW.y < 4.0) {     // the oratory on the wine road: the night lights on its altar
        vec3 q = vec3(-86.0, 1.85, -285.35) - vWW; float d = max(dot(q, q), 0.05); col += alb * vec3(1.0, 0.62, 0.28) * uLmpK * 0.34 * (0.3 + 0.7 * max(dot(normalize(vWN), q) / sqrt(d), 0.0)) / (0.35 + d); }
    #else
      if (uLmpK > 0.001 && uWet > 0.02 && snK < 0.9) {
        vec3 V = normalize(cameraPosition - vWW);
        float pud = max(gPud, 0.35 * smoothstep(0.64, 0.86, wn(floor(vWW.xz * 16.0) / 16.0 * 0.45 + 9.0)));
        vec2 sl = gPud > 0.05 ? (uRainI > 0.02 ? rainRings(vWW.xz, uRT, uRainI) * 0.05 : vec2(0.0)) + stepRings(vWW.xz, uRT) * 0.06 : vec2(0.0);   // drops break the lamps' images up
        float ex = mix(22.0, 600.0, pud), amp = mix(0.06, 1.2, pud);      // a long smeared streak on wet setts, a sharp image in a puddle
        vec3 S = vec3(0.0);
        for (int i = 0; i < 8; i++) {
          vec3 l = normalize(uLmp[i] - vWW), h = normalize(l + V + vec3(sl.x, 0.0, sl.y));
          float dd = distance(uLmp[i], vWW);
          S += vec3(1.0, 0.75, 0.45) * pow(max(h.y, 0.0), ex) * amp / (1.0 + dd * dd * 0.004);
        }
        col += S * uLmpK * smoothstep(0.02, 0.6, uWet) * gOpen;
      }
    #endif
      return col;
    }
    vec3 wetSheen(vec3 col) {                // wet stone mirrors the sky at a slant; standing water in the low spots mirrors it cleanly, ringed by drops and by your steps
      if (uWet < 0.01) return col;
    #if WK == 2
      vec3 V = cameraPosition - vWW; float D = length(V); V /= D; float vy = max(V.y, 0.0), fr = 0.02 + 0.98 * pow(1.0 - vy, 5.0);
      col = mix(col, uWetSky * 0.8, clamp(gWet * gOpen * fr * 0.24, 0.0, 0.3));
      if (gWet > 0.05 && gSun > 0.002 && uSunD.y > 0.02) {                                               // the sun on wet stone: every sett tips its film a little its own way, toward the light they all catch it
        vec2 g = floor(vWW.xz * 9.0); vec3 Nw = normalize(vec3((wh(g + 2.0) - 0.5) * 0.22 + (wn(vWW.xz * 14.0) - 0.5) * 0.14, 1.0, (wh(g + 9.0) - 0.5) * 0.22 + (wn(vWW.zx * 14.0) - 0.5) * 0.14));
        float sp = pow(max(dot(reflect(-V, Nw), normalize(uSunD)), 0.0), 48.0); col += uSunC * min(gSun, 1.0) * sp * gWet * gOpen * (0.12 + 0.9 * fr) * 0.8; }
      if (gPud > 0.01) {
        vec2 sl = vec2(wn(vWW.xz * 9.0 + uRT * 0.4) - 0.5, wn(vWW.zx * 9.0 - uRT * 0.33) - 0.5) * (0.03 + 0.09 * uGustB.w);          // the wind shivers it
        if (D < 24.0) { sl += stepRings(vWW.xz, uRT); if (uRainI > 0.02) sl += rainRings(vWW.xz, uRT, uRainI) * 0.6 * (1.0 - smoothstep(12.0, 24.0, D)); }
        sl *= 1.0 - uIcy;                                                                                 // frozen: nothing stirs it
        vec3 N = normalize(vec3(-sl.x * 0.45, 1.0, -sl.y * 0.45)), R = reflect(-V, N); float f2 = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 env = D < 45.0 ? townMirror(vWW, R, uMir * 0.95, uLmpK) : mix(uMir * 0.3, uMir, smoothstep(0.1, 0.42, R.y));
        vec3 wat = mix(col * mix(0.42, 0.72, min(uLmpK, 1.0)), env, clamp(f2 * 1.5, 0.0, 0.72)) + uWetSky * clamp((sl.x * 0.8 - sl.y * 0.6) * 0.16, 0.0, 0.3);   // the rings' crests catch the light
        if (uIcy > 0.01) { vec2 q = floor(vWW.xz * 32.0) / 32.0; float ck = abs(wn(q * 2.1 + 3.0) - 0.5), fr0 = smoothstep(0.45, 0.8, wn(q * 5.0) * 0.6 + wn(q * 13.0) * 0.4);   // black ice: white where the air got under it, a few cracks
          wat = mix(wat, col * 0.4 + env * 0.3 + uWetSky * (0.05 + 0.3 * fr0 + 0.25 * (1.0 - smoothstep(0.006, 0.02, ck))), uIcy * 0.85); }
        col = mix(col, wat, gPud); }
      if (uRainI > 0.08) { float bd = gustBand(vWW.xz);
        col += uWetSky * bounce(vWW.xz, uRT, uRainI * bd, D) * 0.26 * gOpen;
        col = mix(col, uWetSky * 0.92, gOpen * bd * uRainI * uRainI * 0.42 * pow(1.0 - vy, 7.0) * smoothstep(3.0, 16.0, D)); }      // the spray a downpour throws up hangs over the ground: seen edge-on it whitens it
      return col;
    #elif WK == 1
      vec3 V = cameraPosition - vWW; float D = length(V); V /= D; float c = clamp(dot(V, normalize(vWN)), 0.0, 1.0);
      col = mix(col, uWetSky * 0.85, clamp(uWet * (0.03 + 0.34 * pow(1.0 - c, 4.0)), 0.0, 0.24));                                  // wet tiles shine toward the ridge
      if (uRainI > 0.1) col = mix(col, uWetSky * 0.95, uRainI * uRainI * gustBand(vWW.xz) * (0.05 + 0.24 * pow(1.0 - c, 3.0)));     // and smoke with spray in a downpour
      return col;
    #else
      return col;
    #endif
    }`;
  const kinds = { brick: 0, quay: 0, stone: 0, plaster: 0, sandstone: 0, gres: 0, dressed: 0, oakdoor: 0, roof: 1, glaze: 1, setts: 2, flags: 2, wharf: 2 };
  for (const [k, wk] of Object.entries(kinds)) {
    const m = M[k]; if (!m) continue;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U); sh.uniforms.uSunD = M.water.userData.u.uSun; sh.uniforms.uSunC = M.water.userData.u.uSunCol; sh.defines = { ...(sh.defines || {}), WK: wk, GLZ: k === 'glaze' ? '0.25' : '1.0', ...(k === 'plaster' ? { PLASTER: 1 } : {}), ...(k === 'setts' ? { SETTS: 1 } : {}) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWW, vWN;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = mat3(modelMatrix) * objectNormal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GL)
        .replace(k === 'plaster' ? '#include <color_fragment>' : '#include <map_fragment>', k === 'plaster' ? '#include <color_fragment>\ndiffuseColor.rgb = weather(diffuseColor.rgb);' : '#include <map_fragment>\ndiffuseColor.rgb = weather(diffuseColor.rgb);')
        .replace('#include <fog_fragment>', 'gSun = dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(diffuseColor.rgb, vec3(1.0)) + 0.02);\ngl_FragColor.rgb = mix(wetSheen(gl_FragColor.rgb), gl_FragColor.rgb, snK);\ngl_FragColor.rgb = nightLight(gl_FragColor.rgb, diffuseColor.rgb);\n#include <fog_fragment>');
    };
    m.customProgramCacheKey = () => 'weather10w' + wk + ({ plaster: 'p', setts: 's', glaze: 'g' }[k] ?? '');
  }
}
