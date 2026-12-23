// Node unit tests for the multiplayer pure parts: clock sync, ghost interpolation, finish
// verification, stage profile handshake. Run from rally/: node tools/tests/net/unit.mjs
import * as THREE from 'three';
import { ClockSync } from '../../../src/net/clock.js';
import { PoseBuffer } from '../../../src/net/interp.js';
import { checkFinish, VMAX } from '../../../src/net/verify.js';
import { stageProfile, sameStage, brokerOptions } from '../../../src/net/net.js';
import { makeWorld } from '../../../src/gen/world.js';
import { buildRoad } from '../../../src/gen/road.js';

let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${msg}`); if (!c) fails++; };
// deterministic pseudo random for the tests
let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// ---- clock: host = local + 12 345 ms; one-way delays 15-70 ms, asymmetric, plus queueing spikes
{
  const c = new ClockSync(), OFF = 12345; let t = 1e6, worst = 0;
  for (let i = 0; i < 40; i++) {
    const up = 15 + rnd() * 40 + (rnd() < 0.15 ? 200 * rnd() : 0), down = 15 + rnd() * 40 + (rnd() < 0.15 ? 200 * rnd() : 0);
    const t0 = t, hostT = t0 + up + OFF, t1 = t0 + up + down; c.add(t0, hostT, t1); t += 1000;
    if (i >= 8) worst = Math.max(worst, Math.abs(c.offset - OFF));
  }
  ok(c.synced && worst < 25, `clock offset within 25 ms of truth after 8 pings (worst ${worst.toFixed(1)} ms, rtt min ${c.rtt.toFixed(0)} ms)`);
  // slew: a later 300 ms step in the target moves the clock at most 4 ms per sample
  const before = c.offset; c.add(t, t + 300 + OFF + 20, t + 40); ok(Math.abs(c.offset - before) <= 4.01, `clock slews instead of jumping (${(c.offset - before).toFixed(2)} ms)`);
  // held (net.js holds it while the driver is on the stage): no movement at all
  c.hold = true; const held = c.offset; for (let i = 0; i < 5; i++) c.add(t + i, t + i + 300 + OFF + 20, t + i + 40); ok(c.offset === held, 'held clock does not move during a run');
  c.hold = false; c.maxSlew = 25; c.add(t + 9, t + 9 + 300 + OFF + 20, t + 49); ok(Math.abs(c.offset - held) <= 25.01 && c.offset !== held, 'released clock converges again');
}

// ---- interpolation: a car on a 60 m radius circle at 28 m/s, poses at 20 Hz with 30-110 ms
// network delay (jitter), sampled at 90 Hz. Compare Hermite with plain linear interpolation.
{
  const R = 60, V = 28, w = V / R, truth = t => [R * Math.cos(w * t), 0.4 * Math.sin(t), R * Math.sin(w * t)];
  const vel = t => [-R * w * Math.sin(w * t), 0.4 * Math.cos(t), R * w * Math.cos(w * t)];
  const quat = t => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -w * t).toArray();
  const buf = new PoseBuffer(50), arrivals = [];
  for (let k = 0; k < 400; k++) { const ts = k * 0.05; arrivals.push({ at: ts * 1000 + 30 + rnd() * 80, m: { ct: ts * 1000, p: truth(ts), v: vel(ts), q: quat(ts), w: [0, -w, 0], s: V * ts } }); }
  arrivals.sort((a, b) => a.at - b.at);
  const o = { p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(), in: {} };
  let ai = 0, errH = 0, errL = 0, n = 0, holes = 0, prevV = null, prevTr = 0, maxJerkA = 0; const dt = 1 / 90;
  for (let t = 1; t < 19; t += dt) {
    const now = t * 1000; while (ai < arrivals.length && arrivals[ai].at <= now) { buf.push(arrivals[ai].m, arrivals[ai].at); ai++; }
    const tr = buf.playTime(now, dt); if (!buf.sample(tr, o)) { holes++; continue; }
    const tt = tr / 1000, T = truth(tt); errH = Math.max(errH, Math.hypot(o.p.x - T[0], o.p.y - T[1], o.p.z - T[2]));
    // linear between the same two poses, for comparison
    const k = Math.floor(tt / 0.05), u = tt / 0.05 - k, A = truth(k * 0.05), B = truth((k + 1) * 0.05);
    errL = Math.max(errL, Math.hypot(A[0] + (B[0] - A[0]) * u - T[0], A[2] + (B[2] - A[2]) * u - T[2]));
    if (prevV && t > 2.5) maxJerkA = Math.max(maxJerkA, o.v.distanceTo(prevV) / ((tr - prevTr) / 1000)); prevV = o.v.clone(); prevTr = tr; n++;   // after the 1.5 s warm-up of the delay
  }
  ok(errH < 0.02, `Hermite ghost error ${(errH * 100).toFixed(2)} cm (linear would be ${(errL * 100).toFixed(1)} cm), ${n} frames`);
  ok(maxJerkA < 1.6 * V * w, `ghost velocity continuous after warm-up: max acceleration ${maxJerkA.toFixed(1)} m/s² (true ${(V * w).toFixed(1)})`);
  ok(holes === 0, `no gaps in playback with 30-110 ms jitter (delay settled at ${buf.delay.toFixed(0)} ms)`);
  // extrapolation stops at 250 ms
  const b2 = new PoseBuffer(50); b2.push({ ct: 0, p: [0, 0, 0], v: [10, 0, 0], q: [0, 0, 0, 1] }, 0); b2.push({ ct: 50, p: [0.5, 0, 0], v: [10, 0, 0], q: [0, 0, 0, 1] }, 50);
  b2.sample(1050, o); ok(Math.abs(o.p.x - 3.0) < 1e-6, `extrapolation capped at 250 ms past the newest pose (x ${o.p.x.toFixed(2)})`);
  // a reset (teleport) between poses snaps instead of drawing a spline through the scenery
  const b3 = new PoseBuffer(50); b3.push({ ct: 0, p: [0, 0, 0], v: [20, 0, 0], q: [0, 0, 0, 1] }, 0); b3.push({ ct: 50, p: [80, 0, 0], v: [0, 0, 0], q: [0, 0, 0, 1] }, 50);
  b3.sample(10, o); const a = o.p.x; b3.sample(40, o); ok(a === 0 && o.p.x === 80, 'teleport between poses snaps (no spline across)');
  // a late pose that would split the segment being played is dropped (no kink mid-segment)
  const b4 = new PoseBuffer(50); b4.push({ ct: 0, p: [0, 0, 0], v: [10, 0, 0], q: [0, 0, 0, 1] }, 10); b4.push({ ct: 100, p: [1, 0, 0], v: [10, 0, 0], q: [0, 0, 0, 1] }, 110);
  b4.sample(40, o); const before = o.p.x; b4.push({ ct: 50, p: [0.7, 0, 0], v: [10, 0, 0], q: [0, 0, 0, 1] }, 120); b4.sample(40, o);
  ok(b4.dropped === 1 && o.p.x === before, `late pose inside the playing segment dropped (path unchanged: ${before.toFixed(3)} m)`);
  b4.push({ ct: 150, p: [1.5, 0, 0], v: [10, 0, 0], q: [0, 0, 0, 1] }, 160); ok(b4.buf.length === 3, 'later poses still accepted');
}

// ---- finish verification
{
  const race = { at: 100000, startS: 20, finish: 1940, now: 100000 + 80000 };
  const legit = (opts = {}) => {
    const tr = []; let s = 20, rs = 0;
    for (let t = race.at - 4000; t <= race.at + 70000; t += 50) {
      if (t > race.at) s += 28 * 0.05; if (opts.reset && Math.abs(t - race.at - 30000) < 25) { s -= 10; rs++; }
      if (opts.teleport && Math.abs(t - race.at - 20000) < 25) s += 600;
      if (opts.early && t < race.at) s = 20 + Math.max(0, (t - race.at + 2000) / 1000 * 20);
      tr.push({ t: t + (opts.shift || 0), s: Math.min(s, 2000), rs, la: 40 + (opts.lateExtra || 0) });
    }
    return tr;
  };
  const cross = 100000 + (1940 - 20) / 28 * 1000;
  let v = checkFinish(legit(), { at: cross, pen: 0, rx: cross + 60 }, race); ok(v.ok && Math.abs(v.time - 1920 / 28) < 0.01, `legit run accepted (${v.time?.toFixed(2)} s)`);
  v = checkFinish(legit({ reset: true }), { at: cross + 360, pen: 5, rx: cross + 420 }, race); ok(v.ok && v.pen === 5, `run with one reset accepted with 5 s penalty (${v.reason || v.time.toFixed(2)})`);
  v = checkFinish(legit({ reset: true }), { at: cross + 360, pen: 0, rx: cross + 420 }, race); ok(v.ok && v.pen === 5, 'missing reset penalty is added by the host');
  v = checkFinish(legit({ teleport: true }), { at: cross - 600 / 28 * 1000, pen: 0, rx: cross - 600 / 28 * 1000 + 60 }, race); ok(!v.ok && /jumped/.test(v.reason), `teleport refused: ${v.reason}`);
  v = checkFinish(legit(), { at: race.at + 20000, pen: 0, rx: race.at + 20050 }, race); ok(!v.ok, `early finish claim refused: ${v.reason}`);
  v = checkFinish(legit(), { at: race.at + 10000, pen: 0, rx: race.at + 10050 }, race); ok(!v.ok && /faster than possible|from the last known/.test(v.reason), `impossible time refused: ${v.reason}`);
  v = checkFinish(legit({ early: true }), { at: cross, pen: 0, rx: cross + 60 }, race); ok(!v.ok && /jumped the start/.test(v.reason), `jump start refused: ${v.reason}`);
  v = checkFinish(legit({ lateExtra: 8000 }), { at: cross, pen: 0, rx: cross + 8060 }, race); ok(!v.ok && /behind the host clock/.test(v.reason), `back-dated stamps refused: ${v.reason}`);
  v = checkFinish(legit(), { at: cross, pen: 0, rx: cross + 30000 }, race); ok(!v.ok, `finish stamped long before it arrived refused: ${v.reason}`);
  const startFar = legit().map(x => ({ ...x, s: x.s + 900 }));
  v = checkFinish(startFar, { at: cross - 900 / 28 * 1000, pen: 0, rx: cross - 900 / 28 * 1000 + 60 }, race); ok(!v.ok, `starting down the stage refused: ${v.reason}`);
  v = checkFinish([], { at: cross, pen: 0, rx: cross }, race); ok(!v.ok, `no track refused: ${v.reason}`);
  // crossing claimed early while the later reports still show the car short of the line
  v = checkFinish(legit(), { at: cross - 300, pen: 0, rx: cross + 60 }, race); ok(!v.ok && /before the reports reach the line/.test(v.reason), `crossing claimed 0.3 s early refused: ${v.reason}`);
  v = checkFinish(legit(), { at: cross + 40, pen: 0, rx: cross + 100 }, race); ok(v.ok, 'crossing claimed a frame late accepted');
  // reports arriving out of order on the unordered pose channel
  const shuffled = legit(); for (let i = 1; i + 1 < shuffled.length; i += 7) [shuffled[i], shuffled[i + 1]] = [shuffled[i + 1], shuffled[i]];
  v = checkFinish(shuffled, { at: cross, pen: 0, rx: cross + 60 }, race); ok(v.ok, `out-of-order reports accepted (${v.reason || 'ok'})`);
  // a reset right after the finish (car pulled back 10 m behind the line) is not a short crossing
  const resetAfter = legit().map(x => x.t > cross + 400 ? { ...x, s: 1935, rs: 1 } : x);
  v = checkFinish(resetAfter, { at: cross, pen: 0, rx: cross + 60 }, race); ok(v.ok && v.pen === 0, `reset after the finish ignored (${v.reason || 'ok'})`);
  ok(VMAX * 3.6 > 500, 'VMAX allows a fully upgraded car flat out (over 300 mph)');
}

// ---- stage handshake profile
{
  const a = stageProfile(buildRoad(makeWorld({ seed: 1977, stageKm: 12 }))), b = stageProfile(buildRoad(makeWorld({ seed: 1977, stageKm: 12 })));
  const c = stageProfile(buildRoad(makeWorld({ seed: 1978, stageKm: 12 }))), d = stageProfile(buildRoad(makeWorld({ seed: 1977, stageKm: 12, mods: { sharpness: 0.55 } })));
  ok(sameStage(a, b), `same stage code -> same profile (${a.pts.length} points)`);
  ok(!sameStage(a, c), 'different seed -> refused');
  ok(!sameStage(a, d), 'different modifier -> refused');
  const noisy = JSON.parse(JSON.stringify(a)); noisy.pts.forEach(p => { p[0] += 0.3; p[2] -= 0.2; }); ok(sameStage(a, noisy), 'float noise (0.3 m) tolerated');
}
// ---- broker option parsing
{
  const o = brokerOptions(new URLSearchParams('broker=127.0.0.1:9011&ice=none'));
  ok(o.host === '127.0.0.1' && o.port === 9011 && o.path === '/' && o.secure === false && o.config.iceServers.length === 0, `?broker=127.0.0.1:9011 -> ${JSON.stringify(o)}`);
  const p = brokerOptions(new URLSearchParams('broker=wss://peer.example.org/rally&brokerkey=k'));
  ok(p.host === 'peer.example.org' && p.port === 443 && p.path === '/rally' && p.secure === true && p.key === 'k', `?broker=wss://… -> ${JSON.stringify(p)}`);
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
