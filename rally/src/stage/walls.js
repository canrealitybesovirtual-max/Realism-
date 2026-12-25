// What stops a car on the interstate: guard rails, parapets, bridge piers, sign posts (src/gen/highwayPlan.js), handed to the
// vehicle as circles (Vehicle.walls -> collideList). Pure.
const RW = 3;   // m: a rail is felt as wide circles behind its face, one for each part of the car's length
export class Walls {
  constructor(rails, piers, posts = []) {
    this.segs = new Map(); this.posts = new Map(); this.pool = Array.from({ length: 3 }, () => ({ t: 1, r: RW, h: 0.8, x: 0, y: 0, z: 0 }));
    for (const R of rails) for (let i = 0; i + 9 < R.pts.length; i += 5) { const p = R.pts, s = { x: p[i], y: p[i + 1], z: p[i + 2], X: p[i + 5], Z: p[i + 7], nx: p[i + 3], nz: p[i + 4], h: R.h, in: R.kind === 'c' ? 0.2 : 0.09 }; this.hash(this.segs, s, (s.x + s.X) / 2, (s.z + s.Z) / 2); }
    for (const p of piers) this.hash(this.posts, { x: p.x, y: p.y, z: p.z, r: p.r, h: p.h, t: 1 }, p.x, p.z);
    for (const p of posts) this.hash(this.posts, p, p.x, p.z);
  }
  hash(m, o, x, z) { const k = Math.floor(x / 16) + ',' + Math.floor(z / 16); let l = m.get(k); if (!l) m.set(k, l = []); l.push(o); }
  // Vehicle: rails and piers near the car, as circles. A rail is a wide circle behind its face at three places along the car
  near(p, fwd, box, out) {
    const cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16); let n = 0;
    for (let q = -1; q <= 1; q++) { const x = p.x + fwd.x * box.z * q, z = p.z + fwd.z * box.z * q; let best = 3.2, S = null, bt = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.segs.get((cx + a) + ',' + (cz + b)); if (l) for (const s of l) { if (Math.abs(s.y + 0.4 - p.y) > 1.6) continue; const ux = s.X - s.x, uz = s.Z - s.z; let t = ((x - s.x) * ux + (z - s.z) * uz) / (ux * ux + uz * uz); if (t < -0.02 || t > 1.02) continue; const e = Math.abs((x - s.x - ux * t) * s.nx + (z - s.z - uz * t) * s.nz); if (e < best) { best = e; S = s; bt = t; } } }
      if (!S) continue;
      const qx = S.x + (S.X - S.x) * bt, qz = S.z + (S.Z - S.z) * bt, side = (p.x - qx) * S.nx + (p.z - qz) * S.nz > 0 ? 1 : -1, o = this.pool[n++], k = side * (S.in - o.r); o.x = qx + S.nx * k; o.z = qz + S.nz * k; o.y = S.y; o.h = S.h; out.push(o); }
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.posts.get((cx + a) + ',' + (cz + b)); if (l) for (const o of l) out.push(o); }
  }
}
