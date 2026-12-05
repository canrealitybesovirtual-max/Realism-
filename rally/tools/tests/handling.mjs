// Handling checks for src/car/vehicle.js: the rally techniques and responses a driver feels (DiRT Rally 2.0
// is the yardstick for loose-surface feel). Node only, deterministic (fixed 72 Hz frames into the 240 Hz
// vehicle, flat synthetic ground). Run from rally/:
//   node tools/tests/handling.mjs                 all suites
//   node tools/tests/handling.mjs flick drift     only these
//   --json out.json  also write the raw results
// Suites: curves step liftoff lfb flick handbrake drift recover straight bumps landing
// Signs: + steer = left; yaw rate + = turning left; body slip beta = tail-out angle in the direction of the
// turn (+ = the tail swings out of the corner, oversteer), deg.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { makeWorld } from '../../src/gen/world.js';
import { Vehicle, TYRE, CAR } from '../../src/car/vehicle.js';

const FR = 1 / 72, KMH = 3.6, D = 180 / Math.PI;
const W0 = makeWorld({ seed: 1977, biome: 'forest', weather: 'clear' });
const flat = surf => ({ height: () => 0, surf: () => surf });
const synth = (surf, drive = 'awd', ground) => new Vehicle(W0, null, null, drive, { ground: ground || flat(surf) });
const heading = v => { const f = v.forward; return Math.atan2(f.z, f.x); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const fin = v => Number.isFinite(v.p.x + v.p.y + v.p.z + v.v.x + v.v.y + v.v.z + v.w.x + v.w.y + v.w.z + v.q.w);
// left turn positive: yaw rate (rad/s) and the tail-out angle (deg) of a left-hand slide (velocity right of the nose)
const yaw = v => v.yawRate;
const slipL = v => -Math.atan2(v.vLat, Math.max(0.5, Math.abs(v.speed))) * D;
const holdLine = (v, z0 = 0, h0 = 0) => Math.max(-1, Math.min(1, 0.12 * (v.p.z - z0) + 1.6 * wrap(heading(v) - h0) + 0.25 * v.w.y));
function run(v, secs, ctl) { const n = Math.round(secs / FR); for (let i = 0; i < n; i++) { if (ctl && ctl(i * FR) === false) return true; v.update(FR); if (!fin(v)) return 'nan'; } return true; }
// up to speed (km/h) in a straight line along +x, then hold it for a moment
function upTo(v, kmh, hold = 1) {
  let t1 = -1;
  run(v, 40, t => { const k = v.speed * KMH; v.in.steer = holdLine(v); v.in.brake = 0; v.in.handbrake = 0;
    v.in.throttle = k < kmh - 1 ? 1 : Math.max(0, Math.min(1, 0.25 + (kmh - k) * 0.08));
    if (t1 < 0 && k >= kmh - 1) t1 = t; if (t1 >= 0 && t - t1 > hold) return false; });
}
// throttle that holds a speed (km/h) with a little feed-forward
const cruise = (v, kmh, base = 0.3) => Math.max(0, Math.min(1, base + (kmh - v.speed * KMH) * 0.08));

const rows = []; let fails = 0;
const check = (suite, ok, info) => { rows.push({ suite, ok, ...info }); if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${suite}  ${JSON.stringify(info)}`); };

// steady lateral force of the tyre model (vehicle.js step(): pure side slip, carcass settled) over the peak
function latCurve(S, deg) {
  const s = Math.tan(deg / D) * S.By;
  return Math.sin(S.Cy * Math.atan(s - S.Ey * (s - Math.atan(s))));
}
function longCurve(S, k) { const s = k * S.Bx; return Math.sin(S.Cx * Math.atan(s - S.Ex * (s - Math.atan(s)))); }

const SUITES = {
  // Slip-angle curves per surface (shape only, peak = 1): where the peak is and how broad the plateau.
  // Loose surfaces (published: WRC car on gravel ~12 deg, dirt ~16 deg, loose snow 13-18 deg, pea stone
  // 0.56 / 0.81 / 0.96 / 1.00 of its peak at 5 / 10 / 20 / 30 deg and level to 38 deg) peak late and hold on;
  // tarmac peaks early (6-9 deg) and falls off.
  curves() {
    for (const surf of ['asphalt', 'gravel', 'mud', 'snow', 'sand', 'grass', 'ice']) {
      const S = TYRE[surf]; let pk = 0, pd = 0; for (let d = 0.25; d <= 60; d += 0.25) { const f = latCurve(S, d); if (f > pk) { pk = f; pd = d; } }
      const at = d => +(latCurve(S, d) / pk).toFixed(2);
      let kp = 0, kk = 0; for (let k = 0.005; k <= 1; k += 0.005) { const f = longCurve(S, k); if (f > kp) { kp = f; kk = k; } }
      const loose = surf !== 'asphalt' && surf !== 'ice';
      const ok = loose ? pd >= 13 && pd <= 26 && at(40) >= 0.92 && at(5) <= 0.75 : pd >= 5 && pd <= 11;
      check('curves', ok, { surf, peak_deg: pd, at5: at(5), at10: at(10), at20: at(20), at30: at(30), at40: at(40), at60: at(60), peakKappa: +kk.toFixed(3), kappa1: +(longCurve(S, 1) / kp).toFixed(2) });
    }
  },
  // Step steer at 80 km/h (gravel) / 100 km/h (tarmac), throttle holding speed: yaw-rate rise time (10-90 %),
  // overshoot, steady yaw gain and body slip. Too quick = twitchy, too slow or no overshoot = lazy / floaty.
  step() {
    for (const [surf, kmh, st] of [['gravel', 80, 0.15], ['gravel', 80, 0.3], ['asphalt', 100, 0.12], ['snow', 70, 0.15]]) {
      const v = synth(surf); upTo(v, kmh, 1.5);
      const tr = []; const st0 = v.steer;
      run(v, 4, t => { v.in.steer = st; v.in.throttle = cruise(v, kmh); tr.push([t, yaw(v), slipL(v), v.steer]); });
      const ss = tr.slice(-36).reduce((s, r) => s + r[1], 0) / 36, pk = Math.max(...tr.map(r => r[1]));
      const t10 = tr.find(r => r[1] >= 0.1 * ss)?.[0] ?? 9, t90 = tr.find(r => r[1] >= 0.9 * ss)?.[0] ?? 9;
      const tS = tr.find(r => Math.abs(r[3] - v.steer) < 0.002)?.[0] ?? 0;   // steering rack reaches its angle
      const vss = Math.hypot(v.v.x, v.v.z);
      check('step', ss > 0 && pk / ss < 1.6, { surf, kmh, steer: st, rack_s: +tS.toFixed(2), rise_s: +(t90 - t10).toFixed(2), t90_s: +t90.toFixed(2), overshoot: +(pk / ss).toFixed(2), yaw_dps: +(ss * D).toFixed(1), latG: +(vss * ss / 9.81).toFixed(2), slip_deg: +(tr.slice(-36).reduce((s, r) => s + r[2], 0) / 36).toFixed(1) });
    }
  },
  // Lift-off oversteer: a steady left-hand corner on throttle at about 0.55 of the grip, then the throttle
  // snaps shut. The nose should tuck in (yaw rate and tail angle rise) without a spin.
  liftoff() {
    for (const [surf, kmh, st] of [['gravel', 70, 0.32], ['asphalt', 90, 0.22]]) {
      const v = synth(surf); upTo(v, kmh, 1);
      run(v, 3, () => { v.in.steer = st; v.in.throttle = cruise(v, kmh, 0.4); });
      const y0 = yaw(v), b0 = slipL(v); let yMax = y0, bMax = b0;
      run(v, 1.2, () => { v.in.steer = st; v.in.throttle = 0; yMax = Math.max(yMax, yaw(v)); bMax = Math.max(bMax, slipL(v)); });
      const spun = slipL(v) > 60;
      check('liftoff', yMax > y0 * 1.05 && !spun, { surf, kmh, yaw0_dps: +(y0 * D).toFixed(1), yawMax_dps: +(yMax * D).toFixed(1), tuck: +(yMax / y0).toFixed(2), slip0: +b0.toFixed(1), slipMax: +bMax.toFixed(1), spun });
    }
  },
  // Left-foot braking: a steady corner on part throttle, then the brake goes on (0.3) with the throttle held.
  // The load moves forward, the rear lightens and the car rotates more (yaw up) as it slows.
  lfb() {
    for (const [surf, kmh, st] of [['gravel', 70, 0.32], ['asphalt', 85, 0.22]]) {
      const v = synth(surf); upTo(v, kmh, 1);
      run(v, 3, () => { v.in.steer = st; v.in.throttle = cruise(v, kmh, 0.4); });
      const thr = v.in.throttle, y0 = yaw(v), b0 = slipL(v), k0 = v.speed; let yr = 0, bMax = b0, n = 0;
      run(v, 0.8, () => { v.in.steer = st; v.in.throttle = thr; v.in.brake = 0.3; yr += yaw(v) / (Math.max(3, v.speed)); n++; bMax = Math.max(bMax, slipL(v)); });
      // compare path curvature (yaw rate / speed): braking alone would make the same car turn tighter too
      const c0 = y0 / k0, c1 = yr / n;
      check('lfb', c1 > c0 * 1.05 && bMax < 60, { surf, kmh, curv0: +c0.toFixed(4), curvBrake: +c1.toFixed(4), gain: +(c1 / c0).toFixed(2), slip0: +b0.toFixed(1), slipMax: +bMax.toFixed(1), kmhEnd: Math.round(v.speed * KMH) });
    }
  },
  // Scandinavian flick at 90 km/h on gravel: a feint away (right) and a hard turn in (left) off the brake, against
  // the same turn-in without the feint. The feint must swing the tail out further (the pendulum).
  flick() {
    const one = feint => {
      const v = synth('gravel'); upTo(v, 90, 0.5);
      let bMax = 0, yMax = 0, h0 = heading(v);
      run(v, 0.6, () => { v.in.throttle = 0; v.in.brake = 0.5; v.in.steer = holdLine(v); });   // brake in a straight line
      if (feint) run(v, 0.45, () => { v.in.brake = 0.15; v.in.throttle = 0; v.in.steer = -0.55; });
      run(v, 1.6, () => { v.in.brake = 0; v.in.throttle = 0.35; v.in.steer = 0.9; bMax = Math.max(bMax, slipL(v)); yMax = Math.max(yMax, yaw(v)); });
      return { bMax, yMax, turn: -wrap(heading(v) - h0) * D, kmh: v.speed * KMH };
    };
    const a = one(false), b = one(true);
    check('flick', b.bMax > a.bMax + 4 && b.bMax < 80, { plainSlip: +a.bMax.toFixed(1), flickSlip: +b.bMax.toFixed(1), plainYaw_dps: +(a.yMax * D).toFixed(0), flickYaw_dps: +(b.yMax * D).toFixed(0), plainTurn: +a.turn.toFixed(0), flickTurn: +b.turn.toFixed(0), flickKmhOut: Math.round(b.kmh) });
  },
  // Handbrake turn: 50 km/h on gravel, full lock and a 0.7 s pull of the hydraulic handbrake (opens the rear drive),
  // then off it with the wheel kept in. The car should pivot 90 deg or more in a few car lengths.
  handbrake() {
    for (const [surf, kmh] of [['gravel', 50], ['asphalt', 45], ['snow', 45]]) {
      const v = synth(surf); upTo(v, kmh, 0.5); const h0 = heading(v), p0 = v.p.clone(); let bMax = 0, t90 = 0;
      run(v, 3, t => { v.in.steer = 1; v.in.handbrake = t < 0.7 ? 1 : 0; v.in.throttle = t < 0.7 ? 0 : 0.4; v.in.brake = 0;
        bMax = Math.max(bMax, slipL(v)); if (!t90 && -wrap(heading(v) - h0) * D >= 90) t90 = t; });
      const turn = -wrap(heading(v) - h0) * D;
      check('handbrake', t90 > 0 && t90 < 2.5, { surf, kmh, turn_deg: Math.round(turn), t90_s: +t90.toFixed(2), slipMax: +bMax.toFixed(0), travel_m: +p0.distanceTo(v.p).toFixed(1), kmhOut: Math.round(v.speed * KMH) });
    }
  },
  // Sustained drift on gravel: a driver (counter-steer on the tail angle) holds a 25 deg slide on a fixed
  // throttle for 5 s; then the throttle alone moves the angle: more throttle, more angle (AWD on gravel).
  drift() {
    for (const [surf, drive] of [['gravel', 'awd'], ['gravel', 'rwd'], ['snow', 'awd']]) {
      const v = synth(surf, drive); upTo(v, 65, 0.3);
      // start it with a flick + handbrake dab
      run(v, 0.3, () => { v.in.steer = -0.4; v.in.throttle = 0; });
      run(v, 0.5, t => { v.in.steer = 1; v.in.handbrake = t < 0.25 ? 1 : 0; v.in.throttle = 0.3; });
      // driver: steer so the tail angle tracks the target (counter-steer when it grows), throttle fixed
      const tgt = 25, thr = 0.6; const log = [];
      const drv = () => { const b = slipL(v); v.in.handbrake = 0; v.in.brake = 0;
        v.in.steer = Math.max(-1, Math.min(1, 0.15 + (tgt - b) * 0.05)); v.in.throttle = thr; };
      let st = run(v, 5, t => { drv(); if (t > 2) log.push([slipL(v), v.speed * KMH, v.in.steer]); });
      const m = a => a.reduce((s, x) => s + x, 0) / a.length;
      const held = log.length && log.every(r => r[0] > 10 && r[0] < 45), b0 = m(log.map(r => r[0])), k0 = m(log.map(r => r[1])), s0 = m(log.map(r => r[2]));
      // throttle response: freeze the steering at its mean, step the throttle up / down for 0.8 s each
      const s1 = v.in.steer; let up = 0, down = 0;
      const b1 = slipL(v);
      run(v, 0.8, () => { v.in.steer = s1; v.in.throttle = Math.min(1, thr + 0.35); }); up = slipL(v) - b1;
      run(v, 1.5, () => drv());
      const b2 = slipL(v);
      run(v, 0.8, () => { v.in.steer = v.in.steer; v.in.throttle = Math.max(0, thr - 0.45); }); down = slipL(v) - b2;
      check('drift', st === true && held && up > down, { surf, drive, slipHeld: +b0.toFixed(1), kmh: Math.round(k0), steerMean: +s0.toFixed(2), held, slipChangeThrUp: +up.toFixed(1), slipChangeThrDown: +down.toFixed(1) });
    }
  },
  // Recovery: a 35 deg slide (yawed body, velocity straight) at 70 km/h; a counter-steer driver catches it.
  // Time until the tail angle is under 5 deg and the yaw rate is settled.
  recover() {
    for (const [surf, deg] of [['gravel', 35], ['asphalt', 25], ['snow', 35]]) {
      const v = synth(surf); upTo(v, 70, 0.3);
      // rotate the body left by deg about its own axis with the velocity unchanged: a slide with the tail out to the right
      const ang = deg / D; v.w.set(0, 0.8, 0);
      v.q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang));
      let tOk = 0, peak = 0, osc = 0, prevSign = 1;
      run(v, 6, t => { const b = slipL(v); peak = Math.max(peak, Math.abs(b));
        if (Math.sign(b) !== prevSign && Math.abs(b) > 3) { osc++; prevSign = Math.sign(b); }
        v.in.steer = Math.max(-1, Math.min(1, -b * 0.045 - yaw(v) * 0.25)); v.in.throttle = 0.35;
        if (!tOk && Math.abs(b) < 5 && Math.abs(yaw(v)) < 0.15) tOk = t; });
      check('recover', tOk > 0 && tOk < 3 && peak < 70, { surf, initial_deg: deg, recovered_s: +tOk.toFixed(2), peakSlip: +peak.toFixed(0), overshoots: osc, kmhEnd: Math.round(v.speed * KMH) });
    }
  },
  // Straight-line stability: 160 km/h, hands off (steer 0), then a yaw kick (as from a rut). The yaw must die out
  // within a couple of cycles: no wobble, no weave.
  straight() {
    for (const surf of ['gravel', 'asphalt', 'snow']) {
      const v = synth(surf); const kmh = surf === 'snow' ? 130 : 160; upTo(v, kmh, 1);
      v.w.y += 0.25;   // kick
      const tr = []; run(v, 5, t => { v.in.steer = 0; v.in.throttle = cruise(v, kmh, 0.6); tr.push([t, yaw(v), slipL(v)]); });
      let zc = 0; for (let i = 1; i < tr.length; i++) if (Math.sign(tr[i][1]) !== Math.sign(tr[i - 1][1]) && Math.abs(tr[i][1]) > 0.005) zc++;
      const late = Math.max(...tr.filter(r => r[0] > 2.5).map(r => Math.abs(r[1])));
      const t5 = tr.find(r => r[0] > 0.1 && Math.abs(r[1]) < 0.025)?.[0] ?? 9;
      check('straight', late < 0.02 && zc <= 3, { surf, kmh, yawLate_dps: +(late * D).toFixed(2), signChanges: zc, settle_s: +t5.toFixed(2), maxSlip: +Math.max(...tr.map(r => Math.abs(r[2]))).toFixed(1) });
    }
  },
  // Bumps: 100 km/h on gravel over a rough road (random 4-12 cm bumps on 3-8 m waves, both tracks different),
  // hands holding the line. Share of time a wheel is unloaded, body vertical acceleration, heading wander.
  bumps() {
    const h = (x, z) => 0.05 * Math.sin(x * 0.9 + 0.3 * z) + 0.035 * Math.sin(x * 2.1 - z * 1.7 + 1) + 0.025 * Math.sin(x * 1.37 + z * 2.9 + 2);
    for (const kmh of [80, 120]) {
      const G = { height: (x, z) => x < 30 ? 0 : h(x, z) * Math.min(1, (x - 30) / 20), surf: () => 'gravel' };
      const v = synth('gravel', 'awd', G); upTo(v, kmh, 0.5);
      let air = 0, n = 0, az = 0, vy0 = v.v.y, maxZ = 0, ay2 = 0;
      run(v, 4, () => { v.in.steer = holdLine(v); v.in.throttle = cruise(v, kmh, 0.5); n++;
        for (const w of v.wheels) if (w.fz <= 0) air += 0.25; const a = (v.v.y - vy0) / FR; vy0 = v.v.y; ay2 += a * a; maxZ = Math.max(maxZ, Math.abs(v.p.z)); });
      check('bumps', maxZ < 1.5 && air / n < 0.2, { kmh, wheelUnloaded: +(air / n).toFixed(3), bodyAccRms_g: +(Math.sqrt(ay2 / n) / 9.81).toFixed(2), lineDev_m: +maxZ.toFixed(2), kmhEnd: Math.round(v.speed * KMH) });
    }
  },
  // Landing: a 1.0 m drop at 90 km/h on gravel; how fast the body settles (pitch / heave oscillation count above
  // 0.5 deg / 1 cm after touchdown) and whether it holds its heading.
  landing() {
    const G = { height: x => x < 80 ? 0 : x < 82 ? -(x - 80) * 0 : -1.0, surf: () => 'gravel' };
    for (const kmh of [90, 120]) {
      const v = synth('gravel', 'awd', G); upTo(v, kmh, 0.2);
      let landed = -1, pitchPk = [], last = 0, prev = 0, y0 = 0, h0 = heading(v); const tr = [];
      run(v, 5, t => { v.in.steer = holdLine(v); v.in.throttle = 0.5;
        if (landed < 0 && v.p.x > 82 && v.contacts >= 3) landed = t;
        if (landed >= 0) tr.push([t - landed, Math.asin(Math.max(-1, Math.min(1, v.forward.y))) * D, v.p.y]); });
      const settleY = tr.length ? tr[tr.length - 1][2] : 0;
      let ext = 0, sgn = 0; for (let i = 1; i < tr.length; i++) { const d = tr[i][2] - tr[i - 1][2], s = Math.sign(d); if (s && s !== sgn) { if (sgn && Math.abs(tr[i][2] - settleY) > 0.01) ext++; sgn = s; } }
      const tSettle = (() => { for (let i = tr.length - 1; i >= 0; i--) if (Math.abs(tr[i][2] - settleY) > 0.01 || Math.abs(tr[i][1] - tr[tr.length - 1][1]) > 0.5) return tr[i][0]; return 0; })();
      check('landing', landed > 0 && tSettle < 1.5 && ext <= 4, { kmh, settle_s: +tSettle.toFixed(2), heaveExtrema: ext, hdgDev: +(Math.abs(wrap(heading(v) - h0)) * D).toFixed(1), upright: v.up.y > 0.95 });
    }
  },
};

const argv = process.argv.slice(2), names = argv.filter(a => SUITES[a]);
for (const n of names.length ? names : Object.keys(SUITES)) SUITES[n]();
const jsonAt = argv.indexOf('--json'); if (jsonAt >= 0) writeFileSync(argv[jsonAt + 1], JSON.stringify(rows, null, 1));
console.log(fails ? `\n${fails} check(s) failed` : '\nall checks ok');
if (fails) process.exitCode = 1;
