// Ghost car playback. Poses arrive at 20 Hz stamped with the sender's shared-clock time; they
// are played back a little in the past (an adaptive delay that covers send interval + network
// jitter) so there is almost always a pose on each side of the playback time. Position uses a
// cubic Hermite spline through the two poses with their real velocities as tangents (no corner
// cutting, continuous speed); rotation is slerped; wheel travel, steering and wheel spin are
// interpolated. Past the newest pose it extrapolates with the velocity for up to 250 ms, then
// holds. Pure module (no DOM), unit-tested in Node. No allocation per frame.
const _a = [0, 0, 0, 0];
export class PoseBuffer {
  constructor(interval = 50) {
    this.buf = []; this.interval = interval; this.delay = interval * 2; this.lates = []; this.lateN = 0; this.target = interval * 2;
    this.newest = -Infinity; this.lastArrive = -Infinity; this.playT = -Infinity; this.dropped = 0;
  }
  // m: pose message ({ ct, p, q, v, ... }), arrive: shared time it arrived (ms)
  push(m, arrive) {
    if (!(m.ct > this.newest - 2000)) return;            // stale or garbage
    const b = this.buf; let i = b.length; while (i > 0 && b[i - 1].ct > m.ct) i--;
    if (i > 0 && b[i - 1].ct === m.ct) return;           // duplicate
    // too late to use: it would land behind the playhead or split the segment being played (the
    // path would kink mid-segment); that segment already has valid poses at both ends
    const live = this.playT > b[0]?.ct && this.playT < this.newest + 300;   // playhead inside the buffer
    if (live && i > 0 && b[i - 1].ct <= this.playT && (m.ct <= this.playT || i < b.length)) { this.dropped++; this.trackLate(m, arrive); return; }
    b.splice(i, 0, m); if (b.length > 40) b.shift();
    this.newest = Math.max(this.newest, m.ct); this.lastArrive = arrive;
    this.trackLate(m, arrive);
  }
  trackLate(m, arrive) {
    // lateness: arrival - stamp (network transit + clock error); delay = interval + ~p97 lateness,
    // so the pose that ends the segment being played has almost always arrived (a pose arriving
    // into the segment being played would bend the path mid-segment)
    const L = this.lates; L.push(arrive - m.ct); if (L.length > 40) L.shift();
    if ((++this.lateN & 7) === 0 || L.length < 8) {
      const s = L.slice().sort((x, y) => x - y), p97 = s[Math.min(s.length - 1, Math.floor(s.length * 0.97))];
      this.target = Math.max(60, Math.min(600, this.interval * 1.25 + Math.max(0, p97) + 10));
    }
  }
  // Ease the playback delay toward its target (slews playback speed by at most ~15 %).
  // Returns the playback time for shared time `now`.
  playTime(now, dt) {
    const d = this.target - this.delay, step = 150 * dt;
    this.delay += Math.max(-step, Math.min(step, d));
    return now - this.delay;
  }
  // Write the pose at shared time tr into `o` (proxy with Vector3 p, v, w; Quaternion q;
  // wheels[i].{L, angle, spin}; steer, rpm, gear, s, d, speed, in.*). False if nothing to show.
  sample(tr, o) {
    const b = this.buf, n = b.length; if (!n) return false; this.playT = tr;
    let i = n - 1; while (i > 0 && b[i].ct > tr) i--;
    const A = b[i], B = i + 1 < n ? b[i + 1] : null;
    if (!B || tr < A.ct) {                               // before the first or after the newest pose
      const ex = !B ? Math.max(0, Math.min(0.25, (tr - A.ct) / 1000)) : 0;
      o.p.set(A.p[0] + A.v[0] * ex, A.p[1] + A.v[1] * ex, A.p[2] + A.v[2] * ex);
      o.q.set(A.q[0], A.q[1], A.q[2], A.q[3]); o.v.fromArray(A.v); if (A.w) o.w.fromArray(A.w);
      copyScalars(A, A, 0, o); return true;
    }
    const T = Math.max(1e-3, (B.ct - A.ct) / 1000), u = Math.max(0, Math.min(1, (tr - A.ct) / (B.ct - A.ct)));
    const dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1], dz = B.p[2] - A.p[2];
    if (dx * dx + dy * dy + dz * dz > 900 || T > 1.5) {   // reset to the road or a long gap: no spline
      const S = u < 0.5 ? A : B; o.p.fromArray(S.p); o.q.fromArray(S.q); o.v.fromArray(S.v); if (S.w) o.w.fromArray(S.w); copyScalars(S, S, 0, o); return true;
    }
    const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const g00 = 6 * u2 - 6 * u, g10 = 3 * u2 - 4 * u + 1, g01 = -6 * u2 + 6 * u, g11 = 3 * u2 - 2 * u;   // d/du
    o.p.set(
      h00 * A.p[0] + h10 * T * A.v[0] + h01 * B.p[0] + h11 * T * B.v[0],
      h00 * A.p[1] + h10 * T * A.v[1] + h01 * B.p[1] + h11 * T * B.v[1],
      h00 * A.p[2] + h10 * T * A.v[2] + h01 * B.p[2] + h11 * T * B.v[2]);
    o.v.set(
      (g00 * A.p[0] + g10 * T * A.v[0] + g01 * B.p[0] + g11 * T * B.v[0]) / T,
      (g00 * A.p[1] + g10 * T * A.v[1] + g01 * B.p[1] + g11 * T * B.v[1]) / T,
      (g00 * A.p[2] + g10 * T * A.v[2] + g01 * B.p[2] + g11 * T * B.v[2]) / T);
    slerpArr(A.q, B.q, u, o.q);
    if (A.w && B.w) o.w.set(A.w[0] + (B.w[0] - A.w[0]) * u, A.w[1] + (B.w[1] - A.w[1]) * u, A.w[2] + (B.w[2] - A.w[2]) * u);
    copyScalars(A, B, u, o); return true;
  }
  clear() { this.buf.length = 0; this.newest = -Infinity; this.playT = -Infinity; }
}
const lerp = (a, b, u) => a + (b - a) * u;
function wrapLerp(a, b, u) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return a + d * u; }
function copyScalars(A, B, u, o) {
  o.steer = lerp(A.st || 0, B.st || 0, u); o.rpm = lerp(A.r || 0, B.r || 0, u); o.gear = u < 0.5 ? A.g : B.g;
  o.s = lerp(A.s || 0, B.s || 0, u); o.d = lerp(A.d || 0, B.d || 0, u); o.speed = lerp(A.sd || 0, B.sd || 0, u);
  if (o.in) { o.in.throttle = lerp(A.th || 0, B.th || 0, u); o.in.brake = lerp(A.br || 0, B.br || 0, u); o.in.handbrake = u < 0.5 ? (A.hb || 0) : (B.hb || 0); o.in.steer = o.steer; }
  const W = o.wheels; if (!W) return;
  for (let k = 0; k < W.length; k++) {
    const w = W[k]; if (A.L) w.L = w.Lprev = lerp(A.L[k], B.L[k], u);
    if (A.a) w.angle = lerp(A.a[k], B.a[k], u);
    if (A.sp) w.spin = wrapLerp(A.sp[k], B.sp[k], u);
  }
}
function slerpArr(a, b, t, out) {
  let ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let c = ax * bx + ay * by + az * bz + aw * bw; if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0, k1;
  if (c > 0.9995) { k0 = 1 - t; k1 = t; }
  else { const th = Math.acos(c), s = Math.sin(th); k0 = Math.sin((1 - t) * th) / s; k1 = Math.sin(t * th) / s; }
  _a[0] = ax * k0 + bx * k1; _a[1] = ay * k0 + by * k1; _a[2] = az * k0 + bz * k1; _a[3] = aw * k0 + bw * k1;
  const l = Math.hypot(_a[0], _a[1], _a[2], _a[3]) || 1; out.set(_a[0] / l, _a[1] / l, _a[2] / l, _a[3] / l);
}
