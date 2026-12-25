// Stage maps. Both read the road generator's own samples (road.x / road.z / road.y, 2 m apart) and the
// pacenotes (src/pacenotes.js buildNotes), so the map is exactly the stage that will be driven.
//   stageMap(road, notes)   decimated route, bounds, elevation range, splits, slow corners (pure data)
//   drawStageMap(canvas, m, opts)   the full map: route, start / finish, splits, numbered slow corners,
//                           km ticks and an elevation profile (loading screen, pause menu)
//   MiniMap                 the in-game map: a small canvas, heading-up, redrawn at ~10 Hz from one
//                           cached Path2D (no per-frame allocation), the car and the other drivers
import { DS } from '../gen/road.js';
import { finishS } from '../stage/finish.js';

const C = { bg: '#0b0f14', road: '#e9edf1', edge: '#05070a', done: '#ffcf4a', start: '#3ecf6e', finish: '#ff5a4f', split: '#58a6ff', ink: '#c5ced8', mute: '#6f7c89', grid: '#1a222b' };
const GRADE_COL = { hairpin: '#ff5a4f', 1: '#ff7b3a', 2: '#ffb23a', 3: '#ffd84a' };

// Split points: every third of the stage, rounded to 100 m (the HUD and results time them).
export const splitsOf = road => [1, 2].map(k => Math.round(finishS(road) * k / 3 / 100) * 100);   // split timing points: thirds of the timed stage

export function stageMap(road, notes = []) {
  const step = Math.max(1, Math.round(10 / DS)), pts = [];   // one point every 10 m is plenty for a map
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let n = 0; n < road.N; n += step) {
    const x = road.x[n], z = road.z[n], y = road.y[n]; pts.push(x, z, y);
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const at = s => { const n = Math.max(0, Math.min(road.N - 1, Math.round(s / DS))); return [road.x[n], road.z[n], road.y[n]]; };
  const corners = notes.filter(n => n.kind === 'corner' && (n.grade === 'hairpin' || +n.grade <= 3)).map(n => ({ s: n.apex ?? n.s, grade: n.grade, side: n.side, p: at(n.apex ?? n.s) }));
  const path = new Path2D(); for (let i = 0; i < pts.length; i += 3) i ? path.lineTo(pts[i], pts[i + 1]) : path.moveTo(pts[i], pts[i + 1]);
  return { L: road.L, pts, path, minX, maxX, minZ, maxZ, minY, maxY, splits: splitsOf(road).map(s => ({ s, p: at(s) })), corners, start: at(0), finish: at(finishS(road)), finishS: finishS(road) };
}

// Full map. opts: { profile: true, carS: metres driven (shows progress), title }
export function drawStageMap(cv, m, { profile = true, carS = -1 } = {}) {
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1), W = cv.clientWidth || cv.width, H = cv.clientHeight || cv.height;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
  const PH = profile ? Math.min(110, H * 0.24) : 0, pad = 22, mapH = H - PH - (profile ? 18 : 0);
  // route fitted into the map box, north (-z) up, no mirroring: canvas x = world x, canvas y = world z
  const sx = (W - 2 * pad) / Math.max(1, m.maxX - m.minX), sz = (mapH - 2 * pad) / Math.max(1, m.maxZ - m.minZ), k = Math.min(sx, sz);
  const ox = pad + (W - 2 * pad - (m.maxX - m.minX) * k) / 2 - m.minX * k, oz = pad + (mapH - 2 * pad - (m.maxZ - m.minZ) * k) / 2 - m.minZ * k;
  const P = p => [ox + p[0] * k, oz + p[1] * k];
  // grid (250 m) for scale
  x.strokeStyle = C.grid; x.lineWidth = 1; x.beginPath();
  const g = 250 * k; if (g > 12) { for (let gx = ox % g; gx < W; gx += g) { x.moveTo(gx, 0); x.lineTo(gx, mapH); } for (let gy = oz % g; gy < mapH; gy += g) { x.moveTo(0, gy); x.lineTo(W, gy); } }
  x.stroke();
  // route: dark casing, light road, driven part in amber
  x.save(); x.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oz); x.lineJoin = x.lineCap = 'round';
  x.strokeStyle = C.edge; x.lineWidth = 7 / k; x.stroke(m.path);
  x.strokeStyle = C.road; x.lineWidth = 3 / k; x.stroke(m.path);
  if (carS > 0) { x.strokeStyle = C.done; x.lineWidth = 3.4 / k; x.beginPath(); const nEnd = Math.min(m.pts.length / 3, Math.round(carS / 10) + 1); for (let i = 0; i < nEnd; i++) i ? x.lineTo(m.pts[i * 3], m.pts[i * 3 + 1]) : x.moveTo(m.pts[0], m.pts[1]); x.stroke(); }
  x.restore();
  // slow corners: numbered by grade, coloured by severity
  x.font = '700 10px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const c of m.corners) { const [px, py] = P(c.p); x.fillStyle = GRADE_COL[c.grade] || C.ink; x.beginPath(); x.arc(px, py, 7, 0, 7); x.fill(); x.fillStyle = '#111'; x.fillText(c.grade === 'hairpin' ? 'H' : c.grade, px, py + 0.5); }
  // splits, start, finish
  m.splits.forEach((sp, i) => flag(x, P(sp.p), C.split, 'S' + (i + 1)));
  flag(x, P(m.start), C.start, 'START'); flag(x, P(m.finish), C.finish, 'FINISH');
  // scale bar
  const bar = Math.pow(10, Math.floor(Math.log10(120 / k))), bl = bar * k * (120 / k / bar >= 5 ? 5 : 120 / k / bar >= 2 ? 2 : 1), bm = bl / k;
  x.fillStyle = C.ink; x.fillRect(pad, mapH - 10, bl, 3); x.font = '600 10px system-ui,sans-serif'; x.textAlign = 'left'; x.fillText(bm >= 1000 ? +(bm / 1000).toFixed(1) + ' km' : Math.round(bm) + ' m', pad + bl + 6, mapH - 8);
  if (profile) drawProfile(x, m, 0, H - PH, W, PH, carS);
}
function flag(x, [px, py], col, label) {
  x.fillStyle = col; x.strokeStyle = '#05070a'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 6, 0, 7); x.fill(); x.stroke();
  x.font = '800 10px system-ui,sans-serif'; x.textAlign = 'left'; x.textBaseline = 'middle';
  const w = x.measureText(label).width + 8, W = x.canvas.clientWidth || x.canvas.width;
  const lx = px + 9 + w > W - 2 ? px - 9 - w : px + 9;   // flip to the left at the right edge (long straight stages end there)
  x.fillStyle = '#05070acc'; x.fillRect(lx, py - 8, w, 16); x.fillStyle = col; x.fillText(label, lx + 4, py);
}
// Elevation profile with km ticks, splits and the slow corners along the bottom.
function drawProfile(x, m, X, Y, W, H, carS) {
  const n = m.pts.length / 3, pad = 22, span = Math.max(20, m.maxY - m.minY), w = W - 2 * pad, h = H - 26;
  const px = i => X + pad + i / (n - 1) * w, py = y => Y + 6 + h - (y - m.minY) / span * h;
  x.fillStyle = '#0f151c'; x.fillRect(X, Y - 10, W, H + 10);
  const grad = x.createLinearGradient(0, Y, 0, Y + h); grad.addColorStop(0, '#58a6ff55'); grad.addColorStop(1, '#58a6ff05');
  x.beginPath(); x.moveTo(px(0), Y + 6 + h); for (let i = 0; i < n; i++) x.lineTo(px(i), py(m.pts[i * 3 + 2])); x.lineTo(px(n - 1), Y + 6 + h); x.closePath(); x.fillStyle = grad; x.fill();
  x.beginPath(); for (let i = 0; i < n; i++) i ? x.lineTo(px(i), py(m.pts[i * 3 + 2])) : x.moveTo(px(0), py(m.pts[2])); x.strokeStyle = '#8cc4ff'; x.lineWidth = 1.5; x.stroke();
  const sx = s => X + pad + s / m.L * w;
  x.font = '600 10px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillStyle = C.mute;
  for (let km = 0; km * 1000 <= m.L; km++) { const tx = sx(km * 1000); x.fillRect(tx, Y + 6 + h, 1, 4); x.fillText(km + '', tx, Y + h + 11); }
  for (const c of m.corners) { x.fillStyle = GRADE_COL[c.grade] || C.ink; x.fillRect(sx(c.s) - 1, Y + 6 + h - 5, 2, 5); }
  for (const sp of m.splits) { x.fillStyle = C.split; x.fillRect(sx(sp.s), Y + 4, 1, h + 2); }
  if (carS > 0) { x.fillStyle = C.done; x.fillRect(sx(carS) - 1, Y + 2, 2, h + 6); }
  x.textAlign = 'right'; x.fillStyle = C.ink; x.fillText(`${Math.round(span)} m climb range`, X + W - pad, Y - 6);
}

// In-game mini-map: heading-up, the car at 62 % height (more road ahead than behind).
export class MiniMap {
  constructor(m, { size = 168, range = 380 } = {}) {
    this.m = m; this.range = range; this.t = 0; this.ghosts = [];
    this.cv = document.createElement('canvas'); this.cv.id = 'minimap'; this.cv.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1); this.size = size; this.cv.width = this.cv.height = Math.round(size * dpr); this.dpr = dpr;
    this.x = this.cv.getContext('2d');
    document.body.appendChild(this.cv);
  }
  set visible(v) { this.cv.style.display = v ? '' : 'none'; }
  // dt s; p: car position (x, z), f: forward vector; ghosts: array of positions (reused by the caller)
  update(dt, p, f, s, ghosts) {
    this.t += dt; if (this.t < 0.1) return; this.t = 0;
    const x = this.x, S = this.size, d = this.dpr, k = S / (2 * this.range), cy = S * 0.62;
    x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, S, S);
    x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 1, 0, 7); x.clip();
    x.fillStyle = '#0b0f14d9'; x.fillRect(0, 0, S, S);
    // world -> map: translate the car to (S/2, cy), rotate its heading to straight up, scale
    const rot = -Math.PI / 2 - Math.atan2(f.z, f.x), c = Math.cos(rot) * k, sn = Math.sin(rot) * k;
    const tx = S / 2 - (c * p.x - sn * p.z), ty = cy - (sn * p.x + c * p.z);
    x.setTransform(d * c, d * sn, -d * sn, d * c, d * tx, d * ty); x.lineJoin = x.lineCap = 'round';
    x.strokeStyle = '#05070a'; x.lineWidth = 9 / k; x.stroke(this.m.path);
    x.strokeStyle = '#e9edf1'; x.lineWidth = 4.5 / k; x.stroke(this.m.path);
    const dot = (q, col, r) => { x.fillStyle = col; x.beginPath(); x.arc(q[0], q[1], r / k, 0, 7); x.fill(); };
    dot(this.m.finish, C.finish, 5); for (const sp of this.m.splits) dot(sp.p, C.split, 4);
    for (const c2 of this.m.corners) if (Math.abs(c2.s - s) < this.range * 1.3) dot(c2.p, GRADE_COL[c2.grade], 3.2);
    if (ghosts) for (const g of ghosts) { x.fillStyle = '#58a6ff'; x.beginPath(); x.arc(g.x, g.z, 4.5 / k, 0, 7); x.fill(); }
    x.setTransform(d, 0, 0, d, 0, 0);
    // the car: an arrow pointing up
    x.fillStyle = C.done; x.strokeStyle = '#05070a'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(S / 2, cy - 8); x.lineTo(S / 2 + 6, cy + 6); x.lineTo(S / 2, cy + 3); x.lineTo(S / 2 - 6, cy + 6); x.closePath(); x.fill(); x.stroke();
    x.restore();
    x.strokeStyle = '#ffffff30'; x.lineWidth = 1.5; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 1, 0, 7); x.stroke();
  }
  dispose() { this.cv.remove(); }
}
