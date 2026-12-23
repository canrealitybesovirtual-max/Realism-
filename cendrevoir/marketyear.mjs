// Cendrevoir: the market comes and goes. The stalls (clutter.mjs) stand from before dawn on Friday to Saturday two
// o'clock, not on a public holiday (season.mjs marketUp); the rest of the week the square is empty: no tables to walk
// round, no canopies to shelter under or drip. The crates hold what the harvest gives (the painted tops are repainted
// cell by cell as seasonshop.mjs's price lists change); the pumpkins are there from late August to the end of November.
import { dateOf, marketUp } from './season.mjs';
const h1 = (a, b) => { const x = Math.sin((a * 1.31 + 0.7) * 127.1 + (b * 0.77 + 3.1) * 311.7) * 43758.5453; return x - Math.floor(x); };
// a cell: [colour, colour, size, shape: 0 round, 1 stick, 2 long]; [from day of the year, cell | null = as drawn]
const APPLE = null, C = {
  0: [[1, APPLE], [115, ['#c4202a', '#e0483a', 2.0]], [160, ['#6e0f1c', '#a81c2a', 1.7]], [215, ['#dcae34', '#e8c458', 1.9]], [255, APPLE]],                              // apples · strawberries · cherries · mirabelles
  1: [[1, null], [115, ['#b4485a', '#8f9c50', 1.5, 1]], [160, ['#e69436', '#eeb050', 2.8]], [215, ['#e4985a', '#d4684a', 3.3]], [255, null]],                             // pears · rhubarb · apricots · peaches
  2: [[1, ['#e08420', '#e89a34', 3.4]], [115, ['#9cae44', '#b8b458', 3.3]], [160, ['#b8284a', '#d04a66', 1.4]], [215, ['#26304e', '#3c4870', 1.2]], [255, null], [325, ['#e08420', '#e89a34', 3.4]]],   // grapes · oranges · apples · raspberries · bilberries
  3: [[1, null], [158, ['#c8a874', '#b89460', 2.6]], [262, null]],                                                                                                          // potatoes · new potatoes
  4: [[1, ['#6a2c4a', '#8a4c68', 5]], [90, ['#76a848', '#a6cc6c', 5.6]], [158, ['#486f32', '#6a8c4a', 2.2, 2]], [262, null], [335, ['#6a2c4a', '#8a4c68', 5]]],            // cabbages · red cabbage · lettuces · courgettes
  5: [[1, null], [90, ['#c42c56', '#efe4e4', 1.6]], [158, ['#c0281c', '#d6502c', 3.0]], [262, null]],                                                                      // carrots · radishes · tomatoes
  6: [[1, ['#e6dcc8', '#cbbca0', 2.7]], [100, ['#b89a70', '#7e6444', 2.6]], [165, ['#dc9a30', '#c4822a', 2.4]], [248, null], [330, ['#e6dcc8', '#cbbca0', 2.7]]],           // ceps · button mushrooms · morels · girolles
  7: [[1, ['#e6781c', '#ec9034', 2.4]], [115, ['#c4202a', '#e0483a', 2.0]], [160, ['#6e0f1c', '#a81c2a', 1.7]], [215, null], [325, ['#e6781c', '#ec9034', 2.4]]],          // plums · clementines · strawberries · cherries
  // beside the pumpkins (cabbages in autumn), the four things on that stall's list: roots in winter, asparagus in spring, melons and salad things in summer
  8: [[1, ['#ddcfa8', '#a8587e', 3.4]], [102, ['#efe6d0', '#d8cbb0', 1.6, 1]], [172, ['#c4ae7c', '#a4986a', 6]], [246, null], [335, ['#ddcfa8', '#a8587e', 3.4]]],          // turnips · white asparagus · melons
  9: [[1, ['#d8c8a0', '#c8b488', 2.4, 2]], [102, ['#5e7c38', '#7c9a4c', 1.3, 1]], [172, ['#a82a20', '#c86a2c', 3.8]], [246, null], [335, ['#d8c8a0', '#c8b488', 2.4, 2]]],    // parsnips · green asparagus · old kinds of tomato
  10: [[1, ['#4a1424', '#601c30', 3.6]], [102, ['#efe6d0', '#dccfb6', 1.9, 1]], [172, ['#3a5a2a', '#4c7034', 2.6, 2]], [246, null], [335, ['#4a1424', '#601c30', 3.6]]],     // beetroot · thicker asparagus · cucumbers
  11: [[1, ['#b08a68', '#9a7458', 2.0]], [102, ['#e8dcc6', '#cdb6b4', 1.4, 1]], [172, ['#5c8e34', '#78a848', 1.8]], [246, null], [335, ['#b08a68', '#9a7458', 2.0]]],        // Jerusalem artichokes · thin asparagus, violet at the tips · basil
};
const at = (t, x) => { let v = t[t.length - 1][1]; for (const [a, c] of t) if (x >= a) v = c; return v; };
export function makeMarketYear(THREE, o) {
  const { MK, cols, changed } = o, cell = {}, Z = { up: true, open: true, onChange: null }, g = MK.goods?.ctx, base = g?.getImageData(0, 0, g.canvas.width, 32); let was = '';
  function paint(x) {
    const key = Object.keys(C).map(k => C[k].indexOf(C[k].findLast(c => x >= c[0]) ?? C[k][C[k].length - 1])).join(); if (key === was || !g) return; was = key; g.putImageData(base, 0, 0);
    for (const k of Object.keys(C)) { const c = at(C[k], x); cell[k] = c; if (!c) continue; const x0 = k * 32, [a, b, r, shape = 0] = c; g.save(); g.beginPath(); g.rect(x0, 0, 32, 32); g.clip(); g.fillStyle = '#3a2a1c'; g.fillRect(x0, 0, 32, 32);
      if (shape === 1) for (let i = 0; i < 26; i++) { const xx = x0 + 1 + i * 1.22; g.strokeStyle = h1(i, k) < 0.6 ? a : b; g.lineWidth = r; g.beginPath(); g.moveTo(xx, 3 + h1(i, 5) * 3); g.lineTo(xx + (h1(i, 6) - 0.5) * 2, 30); g.stroke(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.5; g.stroke(); if (+k >= 8 && k !== '9') { g.fillStyle = '#b89ab0'; g.fillRect(xx - 0.6, 3 + h1(i, 5) * 3, 1.4, 3); } }
      else for (let i = 0; i < 130; i++) { const xx = x0 + 2 + h1(i, k) * 28, y = 2 + h1(k, i + 3) * 28, q = r * (0.8 + h1(i, 1) * 0.4); g.fillStyle = h1(k, i) < 0.55 ? a : b; g.beginPath(); if (shape === 2) g.ellipse(xx, y, 7, r, h1(i, 9) * 0.7 - 0.35, 0, 6.28); else g.arc(xx, y, q, 0, 6.28); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.7; g.stroke(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(xx - r * 0.4, y - r * 0.5, 1, 1); }
      g.restore(); }
    MK.goods.tex.needsUpdate = true; MK.heaps?.set(cell);
  }
  let gourds = true; const stand = () => { for (const m of MK.meshes ?? []) m.visible = Z.up && m.userData.show !== false && (Z.open || !MK.wares?.has(m)); if (MK.gourds) MK.gourds.visible = Z.up && gourds && Z.open; for (const m of MK.noGourds ?? []) if (m) m.visible = Z.up && !gourds && Z.open; MK.heaps?.show(Z.up && Z.open, gourds); };       // (planting.mjs dresses the flower stalls' pots)
  Z.set = S => { paint(S.sd); gourds = S.sd >= 246 && S.sd < 335; stand(); };
  // the wares come out an hour before the first customer and go back into the vans when the bell has rung six (one on
  // Saturday): overnight the canopies stand over bare boards
  Z.update = (day, min) => { const u = marketUp(day, min), op = u && (dateOf(day).wd === 6 ? min >= 360 && min < 800 : min >= 360 && min < 1105); if (op !== Z.open) { Z.open = op; if (u === Z.up) { stand(); o.dirty?.(); } } if (u === Z.up) return; Z.up = u; stand(); for (const c of cols) c.setEnabled(u); changed?.(u); };
  Z.near = (x, z) => o.stalls.some(m => Math.abs(m.x - x) < 1.75 && Math.abs(m.z - z) < 1.2);          // a point of the stalls' (drips, wasps, butterflies ask)
  MK.canopy && (MK.canopy.userData.cover = () => Z.up);
  return Z;
}
