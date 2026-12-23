// Cendrevoir: are the seats fit to sit on? (called by test.mjs) Every seat on its room's floor, your head clear of walls
// and shelves, a free place to stand within reach with nothing tall in between, and enough of them where they are meant.
import { listSeats, solids, OWN } from './seats.mjs';
export function testSeats(P, T, fail) {
  const L = listSeats(P, T), hit = solids(T.colliders);
  const kinds = {}; let walled = 0, stuck = 0;
  for (const s of L) {
    kinds[s.kind] = (kinds[s.kind] ?? 0) + 1; const at = [s.id ?? s.shop ?? 'out', s.kind, s.p.map(v => +v.toFixed(2))];
    if (![...s.p, s.y, s.h, ...s.face].every(Number.isFinite) || Math.abs(Math.hypot(...s.face) - 1) > 0.02) { fail('seat numbers', ...at); continue; }
    if (s.h < 0.4 || s.h > 0.8) fail('seat height', ...at, s.h);
    if (s.id) { const I = T.interiors.find(q => q.id === s.id); if (s.p[0] < I.rect[0] || s.p[0] > I.rect[2] || s.p[1] < I.rect[1] || s.p[1] > I.rect[3]) fail('seat outside its room', ...at); }
    const y = s.y, head = y + s.h + 0.74, ends = s.half ? [-s.half, 0, s.half] : [0];
    for (const t of ends) { const x = s.p[0] - s.face[1] * t, z = s.p[1] + s.face[0] * t, c = hit(x, z, 0.11, head - 0.1, head + 0.12, OWN[s.kind]); if (c) fail('head in', c.tag, 'on the', ...at); const f = hit(x + s.face[0] * 0.2, z + s.face[1] * 0.2, 0.05, head - 0.05, head + 0.05, OWN[s.kind]); if (f) { walled++; console.log('  into', f.tag, ...at); } }
    // somewhere to stand within 1.7 m, and a clear way over the furniture
    let ok = false; for (let r = 0.45; r <= 1.7 && !ok; r += 0.12) for (let k = 0; k < 24 && !ok; k++) { const a = k / 24 * Math.PI * 2, t = ends[k % ends.length], sx = s.p[0] - s.face[1] * t, sz = s.p[1] + s.face[0] * t, x = sx + Math.sin(a) * r, z = sz + Math.cos(a) * r; if (hit(x, z, 0.29, y + 0.33, y + 1.65)) continue; let free = true; for (let q = 0.1; q < 1 && free; q += 0.1) if (hit(sx + (x - sx) * q, sz + (z - sz) * q, 0.01, y + 1.41, y + 1.43)) free = false; ok = free; }
    if (!ok) s.kind === 'school bench' ? stuck++ : fail('no way to the seat', ...at);     // (four pupils' places against the class-room wall)
  }
  if (stuck > 4) fail('school benches nobody can reach', stuck);
  if (walled > 5) fail('seats facing straight into a wall or a tall piece', walled);
  for (const [k, n] of [['chair', 250], ['pew', 28], ['choir stall', 24], ['terrace chair', 8], ['sofa', 20], ['armchair', 30], ['bar stool', 8], ['banquette', 4]]) if ((kinds[k] ?? 0) < n) fail('too few seats of kind', k, kinds[k]);
  console.log(`seats: ${L.length} (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')})`);
}
