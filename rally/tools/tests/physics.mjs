// Physics validation for src/car/vehicle.js. Node only, deterministic (fixed 72 Hz frames into the
// 240 Hz vehicle, no randomness). Run from rally/:
//   node tools/tests/physics.mjs                 all suites
//   node tools/tests/physics.mjs launch brake    only these suites
//   node tools/tests/physics.mjs stage --quick   short stages (3 km)
//   --json out.json  also write the raw results;  --jobs N  worker threads (default 3)
// Suites: rest slope launch brake weather skidpad jump roll reset prop crash gearbox damage roads alloc stage
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import * as THREE from 'three';
import { makeWorld } from '../../src/gen/world.js';
import { buildRoad, DS } from '../../src/gen/road.js';
import { Vehicle, CAR, TUNE, PROP, GRAV } from '../../src/car/vehicle.js';
import { autopilot } from '../../src/car/autopilot.js';
import { tyreModel } from '../../src/car/setup.js';

const FR = 1 / 72, KMH = 3.6, SURFS = ['asphalt', 'gravel', 'mud', 'snow', 'ice', 'sand'], DRIVES = ['awd', 'rwd', 'fwd'];
const flat = (surf) => ({ height: () => 0, surf: () => surf });
const fin = v => Number.isFinite(v.p.x + v.p.y + v.p.z + v.v.x + v.v.y + v.v.z + v.w.x + v.w.y + v.w.z + v.q.w);
const heading = v => { const f = v.forward; return Math.atan2(f.z, f.x); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const W0 = makeWorld({ seed: 1977, biome: 'forest', weather: 'clear' });
function synth(ground, drive = 'awd', opts = {}) { const v = new Vehicle(W0, null, null, drive, { ground, ...opts }); return v; }
// steer along the +x axis (z = 0, heading 0); positive steer turns left (toward -z)
function holdLine(v, z0 = 0, h0 = 0) {
  const e = wrap(heading(v) - h0), z = v.p.z - z0, wy = v.w.y;
  return Math.max(-1, Math.min(1, 0.12 * z + 1.6 * e + 0.25 * wy));
}
function run(v, secs, ctl) { const n = Math.round(secs / FR); for (let i = 0; i < n; i++) { if (ctl && ctl(i * FR) === false) return false; v.update(FR); if (!fin(v)) return 'nan'; } return true; }

// 100-0 km/h stop on a fresh car: constant pedal, or threshold (eases off past 12 % slip)
function brakeRun(mk, pedal, thresh) {
  const v = mk(); let phase = 0, x0 = 0, maxDecel = 0, lastV = 0;
  const st = run(v, 60, () => {
    const k = v.speed * KMH; v.in.steer = holdLine(v);
    if (phase === 0) { v.in.throttle = 1; if (k >= 103) { phase = 1; v.in.throttle = 0; } }
    else if (phase === 1) { if (k <= 100) { phase = 2; x0 = v.p.x; } }
    if (phase === 2) {
      let p = pedal;
      if (thresh) { let km = 0; for (const w of v.wheels) km = Math.min(km, w.kappa); p = km < -0.12 ? pedal * 0.55 : pedal; }
      v.in.brake = p; maxDecel = Math.max(maxDecel, (lastV - v.speed) / FR / 9.81);
      if (v.speed < 0.3) return false;
    }
    lastV = v.speed;
  });
  return { dist: v.p.x - x0, t: v.time, ok: st !== 'nan' && phase === 2, maxDecel, dev: Math.abs(v.p.z) };
}
function brakeBest(mk) {
  let best = { dist: 1e9, ok: false }, bp = 0;
  for (const p of [0.5, 0.6, 0.7, 0.8, 0.9]) { const r = brakeRun(mk, p, false); if (r.ok && r.dist < best.dist) { best = r; bp = p; } }
  return { ...best, p: bp };
}

// ---------------------------------------------------------------- suites (each returns rows)
const SUITES = {
  // At rest on flat ground: jitter after settling (handbrake off, no input, in gear)
  rest({ surf }) {
    const v = synth(flat(surf)); let maxV = 0, maxW = 0, maxDL = 0; const p0 = v.p.clone();
    const st = run(v, 12, t => { if (t > 2) { maxV = Math.max(maxV, v.v.length()); maxW = Math.max(maxW, v.w.length()); for (const w of v.wheels) maxDL = Math.max(maxDL, Math.abs(w.L - w.Lprev) / (1 / 240)); } });
    return [{ test: 'rest', surf, ok: st === true && maxV < 0.01 && maxW < 0.01, maxV: +maxV.toExponential(1), maxW: +maxW.toExponential(1), suspVel: +maxDL.toExponential(1), drift_m: +p0.distanceTo(v.p).toFixed(4), ride_mm: Math.round((v.p.y - CAR.cogH) * 1000) }];
  },
  // Parked on slopes (grade along the car, or across it): drift over 10 s
  slope({ surf, drive }) {
    const rows = [];
    for (const [grade, side, hold] of [[0.1, 0, 'handbrake'], [0.2, 0, 'handbrake'], [0.3, 0, 'handbrake'], [0.2, 0, 'brake'], [-0.2, 0, 'handbrake'], [0.15, 1, 'handbrake'], [0.1, 0, 'none']]) {
      const G = { height: (x, z) => side ? grade * z : grade * x, surf: () => surf };
      const v = synth(G, drive); v.place(0, 0, 0); if (hold === 'brake') v.auto = false;   // auto box would select reverse
      let st = run(v, 1.5, () => { v.in.handbrake = hold === 'handbrake' ? 1 : 0; v.in.brake = hold === 'brake' ? 1 : 0; });
      const p0 = v.p.clone(); let maxV = 0;
      st = st === true && run(v, 10, () => { maxV = Math.max(maxV, v.v.length()); });
      const drift = p0.distanceTo(v.p), angle = Math.atan(Math.abs(grade)) * 57.3;
      // can the braked wheels hold it? (load on them from the settled car, peak grip)
      const braked = hold === 'none' ? [] : side ? [0, 1, 2, 3] : hold === 'brake' ? [0, 1, 2, 3] : [2, 3];
      const fz = braked.reduce((s, i) => s + v.wheels[i].fz, 0), cap = fz * v.tyreMu(surf, v.wheels[0]) * 0.97, need = CAR.mass * GRAV * Math.sin(Math.atan(Math.abs(grade)));
      const expect = hold === 'none' ? 'rolls' : cap > need * 1.15 ? 'holds' : cap < need * 0.85 ? 'slides' : 'edge';
      const okk = expect === 'holds' ? drift < 0.05 : expect === 'rolls' || expect === 'slides' ? drift > 0.3 : null;
      rows.push({ test: 'slope', surf, drive, grade: (grade * 100).toFixed(0) + '%' + (side ? ' side' : ''), hold, deg: +angle.toFixed(1), gripCap: +(cap / need).toFixed(2), expect, drift10s_m: +drift.toFixed(3), maxV: +maxV.toFixed(3), ok: st === true && okk });
    }
    return rows;
  },
  // Standing start on flat ground, full throttle, held straight: 0-60 / 0-100 / 0-160, top speed
  launch({ surf, drive }) {
    const v = synth(flat(surf), drive); run(v, 1, () => { v.in.handbrake = 1; });
    let t = 0, t60 = 0, t100 = 0, t160 = 0, top = 0, d100 = 0, x0 = v.p.x, shifts = 0, g = v.gear;
    const st = run(v, 50, tt => { t = tt; v.in.handbrake = 0; v.in.throttle = 1; v.in.steer = holdLine(v); const k = v.speed * KMH; top = Math.max(top, k);
      if (v.gear !== g) { shifts++; g = v.gear; }
      if (!t60 && k >= 60) t60 = tt; if (!t100 && k >= 100) { t100 = tt; d100 = v.p.x - x0; } if (!t160 && k >= 160) t160 = tt; });
    return [{ test: 'launch', surf, drive, t0_60: +t60.toFixed(2), t0_100: +t100.toFixed(2), t0_160: +t160.toFixed(2), d0_100_m: Math.round(d100), top_kmh: Math.round(top), gear: v.gear - 1, rpm: Math.round(v.rpm), ok: st === true && t100 > 0 }];
  },
  // 100-0 braking on flat ground: full pedal (locks, no ABS) and the best constant pedal
  brake({ surf, drive }) {
    const mk = () => synth(flat(surf), drive), full = brakeRun(mk, 1, false), best = brakeBest(mk), th = brakeRun(mk, 1, true);
    return [{ test: 'brake', surf, drive, full_m: +full.dist.toFixed(1), best_m: +best.dist.toFixed(1), bestPedal: best.p, threshold_m: +th.dist.toFixed(1), avgG_best: +(27.78 ** 2 / 2 / best.dist / 9.81).toFixed(2), sideDev_m: +full.dev.toFixed(2), ok: full.ok && th.ok }];
  },
  // Weather (src/car/grip.js) x surface x tyre compound (src/car/setup.js): peak friction at the wheel and
  // 100-0 stops (best constant pedal), on the swept racing line (line 0) or off it (line 1). The weather
  // state is pinned (condFix: water film, snow cover) so each row is one condition.
  weather({ label, surf, weather, water = 0, snow = 0, line = 1, tyre = null, lo, hi }) {
    const w = makeWorld({ seed: 1977, biome: 'forest', weather });
    const mk = () => { const v = new Vehicle(w, null, null, 'awd', { ground: flat(surf), condFix: { water, snow }, lineFix: line }); if (tyre) v.tyreMod = tyreModel(tyre, 2.0, water); return v; };
    const v = mk(); run(v, 1, () => {}); const mu = v.tyreMu(surf, v.wheels[0]);
    const best = brakeBest(mk);
    return [{ test: 'weather', label, surf, weather, water, snow, line, tyre: tyre || 'standard', mu: +mu.toFixed(2), best_m: +best.dist.toFixed(1), avgG: +(27.78 ** 2 / 2 / best.dist / GRAV).toFixed(2), ok: best.ok && mu >= lo && mu <= hi }];
  },
  // Constant radius (40 m): speed ramps slowly; max steady lateral acceleration while on the line
  skidpad({ surf, drive, R = 40 }) {
    // start at (0, -R) heading +x; the car's left is -z, so the circle centre (0, -2R) is on its left
    const G = flat(surf), v = synth(G, drive), cx = 0, cz = -2 * R; v.place(0, -R, 0);
    let vt = 5, best = 0, bestV = 0, win = [], lostAt = 0, slip = 0;
    const st = run(v, 200, tt => {
      const dx = v.p.x - cx, dz = v.p.z - cz, rr = Math.hypot(dx, dz), err = rr - R;
      // pure pursuit on the circle (travel goes toward decreasing polar angle)
      const th = Math.atan2(dz, dx), look = 5 + v.speed * 0.3, thT = th - look / R;
      const tx = cx + R * Math.cos(thT) - v.p.x, tz = cz + R * Math.sin(thT) - v.p.z, f = v.forward;
      const al = Math.atan2(f.z * tx - f.x * tz, f.x * tx + f.z * tz), Ld = Math.hypot(tx, tz);
      const lock = CAR.maxSteer * (1 - Math.min(0.45, Math.max(3, v.speed) / 90));
      v.in.steer = Math.max(-1, Math.min(1, Math.atan(2 * (CAR.front + CAR.rear) * Math.sin(al) / Ld) / lock));
      if (tt > 6) vt += FR * 0.1;
      const e = vt - v.speed; v.in.throttle = Math.max(0, Math.min(0.6, 0.15 + v.speed * 0.025, 0.12 + 0.3 * e)); v.in.brake = 0;
      // lateral acceleration of a steady circle: v^2 / r (horizontal speed, actual radius)
      const vv = Math.hypot(v.v.x, v.v.z), hd = heading(v), hv = Math.atan2(v.v.z, v.v.x);
      win.push({ a: vv * vv / rr / 9.81, ok: Math.abs(err) < 2.5 && Math.abs(v.in.steer) < 0.98, s: Math.abs(wrap(hd - hv)) * 57.3, v: vv });
      if (win.length >= 72) { if (win.every(w => w.ok)) { const a = win.reduce((s, w) => s + w.a, 0) / win.length; if (a > best) { best = a; bestV = win[36].v; slip = win.reduce((s, w) => s + w.s, 0) / win.length; } } win.splice(0, 24); }
      if (Math.abs(err) > 6 || v.upsideT > 0) { lostAt = vt; return false; }
    });
    return [{ test: 'skidpad', surf, drive, R, maxLatG: +best.toFixed(2), at_kmh: Math.round(bestV * KMH), bodySlip_deg: +slip.toFixed(1), lostAt_kmh: Math.round(lostAt * KMH), ok: st !== 'nan' && best > 0 }];
  },
  // Crest jumps on a straight (the road generator's yump shape, and a 1.5 m drop-off)
  jump({ surf, drive }) {
    const rows = [];
    const yump = (amp, len) => { const rise = len * 0.6, fall = len * 2, x0 = 60; return { surf: () => surf, height: (x) => {
      const k = x - x0; if (k < 0) return 0; if (k <= rise) return amp * Math.sin(k / rise * Math.PI / 2) ** 2;
      if (k <= rise + fall) return amp * (1 - (1 - Math.cos((k - rise) / fall * Math.PI)) / 2 * 1.25);
      if (k < rise + fall + 24) return -amp * 0.25 * (1 - (k - rise - fall) / 24); return 0; } }; };
    const drop = { surf: () => surf, height: (x) => x < 60 ? 0 : x < 75 ? 1.5 * (x - 60) / 15 : x < 85 ? 1.5 : 0 };
    for (const [name, G, kmh] of [['yump 3.2m', yump(3.2, 45), 90], ['yump 3.2m', yump(3.2, 45), 130], ['yump 2m', yump(2, 30), 150], ['drop 1.5m', drop, 80]]) {
      const v = synth(G, drive); v.place(-200, 0, 0);
      let air = 0, maxAir = 0, maxFz = 0, maxDefl = 0, bodyHits = 0, maxPitch = 0, maxRoll = 0, h0 = 0, landV = 0, inAir = false, vin = 0;
      const st = run(v, 30, () => {
        const k = v.speed * KMH; v.in.steer = holdLine(v);
        if (v.p.x < 40) { v.in.throttle = k < kmh ? 1 : 0; v.in.brake = k > kmh + 3 ? 0.3 : 0; vin = k; } else { v.in.throttle = 0.5; v.in.brake = 0; }
        if (v.contacts === 0) { air += FR; if (!inAir) inAir = true; landV = Math.min(landV, v.v.y); } else { if (inAir) { maxAir = Math.max(maxAir, air); air = 0; inAir = false; } }
        for (const w of v.wheels) { maxFz = Math.max(maxFz, w.fz); maxDefl = Math.max(maxDefl, w.defl); }
        const up = v.up; if (v.p.x > 40 && v.p.x < 200) { maxPitch = Math.max(maxPitch, Math.abs(Math.asin(Math.max(-1, Math.min(1, v.forward.y)))) * 57.3); maxRoll = Math.max(maxRoll, Math.acos(Math.max(-1, Math.min(1, up.y))) * 57.3); }
        for (const h of v.impacts.splice(0)) if (h.what === 'ground') bodyHits++;
        if (v.p.x > 260) return false;
      });
      const upright = v.up.y > 0.9;
      rows.push({ test: 'jump', surf, drive, shape: name, in_kmh: Math.round(vin), air_s: +maxAir.toFixed(2), landVy: +landV.toFixed(1), maxFz_kN: +(maxFz / 1000).toFixed(1), tyreDefl_cm: +(maxDefl * 100).toFixed(1), bodyHits, maxPitch: Math.round(maxPitch), maxTilt: Math.round(maxRoll), hdgDev: +(Math.abs(wrap(heading(v))) * 57.3).toFixed(1), dmg: +Math.max(...Object.values(v.damage)).toFixed(2), ok: st !== 'nan' && upright && maxDefl < TUNE.tyreMax + 0.02 });
    }
    return rows;
  },
  // Rollover: barrel roll at speed, upside down drop, on its side; then reset and stay put
  roll({ surf }) {
    const rows = [];
    const cases = [
      ['barrel roll 25 m/s', v => { v.place(0, 0, 0); v.v.set(25, 0, 0); v.w.set(9, 0, 0); v.p.y += 0.6; }],
      ['upside down drop 1 m', v => { v.place(0, 0, 0); v.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)); v.p.y += 1.0; }],
      ['on its side', v => { v.place(0, 0, 0); v.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)); v.p.y += 0.3; }],
      ['nose dive 2 m drop', v => { v.place(0, 0, 0); v.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.6)); v.p.y += 2; v.v.set(8, -3, 0); }],
    ];
    for (const [name, init] of cases) {
      const v = synth(flat(surf)); init(v); v.auto = false;      // brake must not turn into reverse
      let minY = 1e9, maxW = 0;
      let st = run(v, 8, t => { v.in.brake = t > 1 ? 1 : 0; minY = Math.min(minY, v.p.y); maxW = Math.max(maxW, v.w.length()); });
      v.in.brake = 0; v.in.handbrake = 1;
      const settled = v.v.length() < 0.05 && v.w.length() < 0.05, upY = v.up.y;
      // lowest hull point must not be deep in the ground
      let deepest = 0; if (v._pts) for (const lp of v._pts) { const wp = lp.clone().applyQuaternion(v.q).add(v.p); deepest = Math.min(deepest, wp.y); }
      // reset and check it sits still
      v.place(v.p.x, v.p.z, heading(v)); let maxV = 0;
      const st2 = run(v, 3, () => { maxV = Math.max(maxV, v.v.length()); });
      rows.push({ test: 'roll', surf, case: name, settled, upY: +upY.toFixed(2), hullDepth_cm: +(deepest * 100).toFixed(1), maxW: +maxW.toFixed(1), afterReset_maxV: +maxV.toFixed(3), upsideT: +v.upsideT.toFixed(1), ok: st === true && st2 === true && settled && deepest > -0.06 && maxV < 0.3 });
    }
    return rows;
  },
  // Reset onto many points of a real stage (crests, banks, hairpins): no drop, no bounce
  reset({ biome, mods = {} }) {
    const w = makeWorld({ seed: 1977, biome, stageKm: 6, mods }), r = buildRoad(w), v = new Vehicle(w, r, null, 'awd');
    let worstV = 0, worstDy = 0, worstTilt = 0, fails = 0, n = 0;
    for (let s = 30; s < r.L - 100; s += 97) {
      v.resetTo(s, 0); const y0 = v.p.y; let maxV = 0; n++;
      const st = run(v, 2, () => { v.in.handbrake = 1; maxV = Math.max(maxV, Math.abs(v.v.y)); });
      if (st !== true) fails++;
      worstV = Math.max(worstV, maxV); worstDy = Math.max(worstDy, Math.abs(v.p.y - y0)); worstTilt = Math.max(worstTilt, Math.acos(Math.min(1, v.up.y)) * 57.3);
    }
    return [{ test: 'reset', biome, mods: JSON.stringify(mods), points: n, maxVy: +worstV.toFixed(3), maxDy_cm: +(worstDy * 100).toFixed(1), maxTilt: +worstTilt.toFixed(1), ok: fails === 0 && worstV < 0.25 }];
  },
  // Breakable props: posts snap, a hay bale is pushed slowly then bursts at speed, a tree stops the car
  prop() {
    const rows = [];
    for (const [kind, kmh] of [['post', 60], ['post', 15], ['arrow', 60], ['arrow', 20], ['tape', 25], ['bale', 8], ['bale', 70], ['tree', 40], ['tree', 150]]) {
      const v = synth(flat('gravel')); v.place(0, 0, 0);
      const P = kind === 'tree' ? { t: 0, r: 0.3, h: 30, y: 0 } : { ...PROP[kind], y: 0 };
      v.props.push({ ...P, x: 60, z: 0 });
      let vIn = 0, vOut = 0, broke = false; v.onBreak = () => { broke = true; };
      run(v, 25, () => { v.in.steer = holdLine(v); const k = v.speed * KMH; v.in.throttle = k < kmh ? 0.5 : 0.08; v.in.brake = k > kmh + 2 ? 0.4 : 0; if (v.p.x < 50) vIn = k; if (v.p.x > 55 && v.p.x < 66) vOut = k; if (v.p.x > 75) return false; });
      rows.push({ test: 'prop', kind, in_kmh: Math.round(vIn), out_kmh: Math.round(vOut), broke, dmg: +Math.max(...Object.values(v.damage)).toFixed(2), ok: kind === 'tree' ? !broke && vOut < 5 : kind === 'bale' && kmh < 20 ? !broke : broke });
    }
    return rows;
  },
  // Fast hits on a tree (rolling in at speed, no input): the trunk must never end up deep inside the
  // body footprint (it used to slip sideways through it above ~120 km/h); head-on the car stops
  crash() {
    const rows = [];
    for (const kmh of [60, 100, 150, 200]) for (const off of [0, 0.4, 0.75]) {
      const v = synth(flat('gravel')); v.place(0, 0, 0); v.v.set(kmh / KMH, 0, 0); for (const w of v.wheels) w.omega = kmh / KMH / CAR.wheelR;
      const tr = { t: 0, r: 0.3, h: 30, y: 0, x: 8, z: off }; v.props.push(tr); let pen = 0;
      const st = run(v, 4, () => { v.in.throttle = 0; v.in.steer = 0; const f = v.forward, dx = tr.x - v.p.x, dz = tr.z - v.p.z, lx = dx * f.z - dz * f.x, lz = dx * f.x + dz * f.z;
        const cx = Math.max(-CAR.box.x, Math.min(CAR.box.x, lx)), cz = Math.max(-CAR.box.z, Math.min(CAR.box.z, lz)), d = Math.hypot(lx - cx, lz - cz);
        pen = Math.max(pen, d < 1e-6 ? Math.min(CAR.box.x - Math.abs(lx), CAR.box.z - Math.abs(lz)) + tr.r : tr.r - d); });
      const through = off === 0 && v.p.x > tr.x;
      rows.push({ test: 'crash', kmh, offset_m: off, maxPen_cm: +(pen * 100).toFixed(1), endX: +v.p.x.toFixed(1), endV: +v.v.length().toFixed(1), dmg: +Math.max(...Object.values(v.damage)).toFixed(2), ok: st === true && pen < 0.25 && !through });
    }
    return rows;
  },
  // Gearbox: a fresh press of the brake at a standstill selects reverse and backs up; braking to a stop and holding
  // the pedal, or holding it against the handbrake (the stop control after the finish), only holds the car; held on
  // the handbrake with the throttle open the car stays on the line; manual shifts refuse a downshift that would pass
  // the limiter and take every one that would not; floored at low revs the auto box kicks down
  gearbox() {
    const rows = [], R = CAR.wheelR, rpmAt = (n, v) => v / R * CAR.gears[n] * CAR.final * 60 / (2 * Math.PI);
    const v = synth(flat('asphalt')); let st = run(v, 4, () => { v.in.brake = 1; }); const rev = v.gear === 0 && v.speed < -3;
    for (const at of [150, 125]) {
      const m = synth(flat('asphalt')); st = st === true && run(m, 40, t => { m.in.steer = holdLine(m); m.in.throttle = t < 14 ? 1 : 0; m.in.brake = t < 14 ? 0 : 0.6; if (t > 14 && m.speed * KMH < at) return false; }) !== 'nan';
      const g0 = m.gear, sp = m.speed, top = []; let low = g0; while (low > 2 && rpmAt(low - 1, sp) <= TUNE.revCut) low--;
      for (let i = 0; i < 8; i++) { m.in.brake = 0; m.shift(-1); top.push(m.gear); m.shiftT = 0; m.update(FR); }   // hammer the downshift paddle
      rows.push({ test: 'gearbox', case: `downshifts ${at} km/h`, value: `${g0 - 1} -> ${top.map(g => g - 1).join(' ')}`, want: 'down to ' + (low - 1), ok: st === true && top[7] === low && m.rpm < TUNE.revCut + 450 });
    }
    rows.unshift({ test: 'gearbox', case: 'fresh brake press', value: Math.round(v.speed * KMH) + ' km/h', want: 'reverses', ok: rev });
    { const m = synth(flat('gravel')); run(m, 6, () => { m.in.throttle = 1; m.in.steer = holdLine(m); }); m.in.throttle = 0; let back = 0;
      run(m, 9, () => { m.in.brake = 1; m.in.steer = holdLine(m); back = Math.min(back, m.speed); });
      rows.push({ test: 'gearbox', case: 'brake to a stop, hold', value: (back * KMH).toFixed(1) + ' km/h', want: 'a nod, then stays', ok: back > -0.9 && Math.abs(m.speed) < 0.02 && m.gear !== 0 }); }
    for (const surf of ['gravel', 'ice']) { const m = synth(flat(surf)), x = m.p.x; run(m, 6, () => { m.in.brake = 1; m.in.handbrake = 1; });
      rows.push({ test: 'gearbox', case: 'brake + handbrake ' + surf, value: (m.p.x - x).toFixed(2) + ' m', want: 'stays', ok: Math.abs(m.p.x - x) < 0.05 }); }
    for (const drive of ['awd', 'rwd', 'fwd']) { const m = synth(flat('ice'), drive), x = m.p.x; run(m, 6, () => { m.in.throttle = 1; m.in.handbrake = 1; });
      rows.push({ test: 'gearbox', case: 'start line, ice ' + drive, value: `${(m.p.x - x).toFixed(2)} m ${Math.round(m.rpm)} rpm`, want: 'stays, start revs', ok: Math.abs(m.p.x - x) < 0.05 && m.rpm > 4000 && m.rpm < 5200 }); }
    { const m = synth(flat('asphalt')); m.gear = 5; m.v.set(125 / KMH, 0, 0); for (const w of m.wheels) w.omega = m.v.x / R; m.omegaE = rpmAt(5, m.v.x) / 60 * 2 * Math.PI;
      let n = 0, g = m.gear, best = 9; run(m, 6, () => { m.in.throttle = 1; m.in.steer = holdLine(m); if (m.gear !== g) { n++; g = m.gear; best = Math.min(best, g); } });
      rows.push({ test: 'gearbox', case: 'floored at 125 in 4th', value: `${best - 1}, ${n} shifts`, want: 'kicks down, no hunting', ok: best < 5 && n <= 4 }); }
    return rows;
  },
  // Damage: grows with the speed of the hit, lands on the struck zone, and each zone changes the car its own way;
  // brakes heat with the work they do and fade only when really abused; a new run starts fresh, waiting costs nothing
  damage() {
    const rows = [], row = (c, value, want, ok) => rows.push({ test: 'damage', case: c, value, want, ok });
    const tree = kmh => { const v = synth(flat('gravel')); v.v.set(kmh / KMH, 0, 0); v.speed = v.v.x; for (const w of v.wheels) w.omega = v.v.x / CAR.wheelR; v.props = [{ t: 0, x: 10, z: 0, y: 0, r: 0.2, h: 30 }]; run(v, 2); return v.damage; };
    const d = [40, 70, 100, 150].map(k => tree(k).front);
    row('tree at 40 / 70 / 100 / 150', d.map(x => x.toFixed(2)).join(' '), 'grows, 150 ends it', d[0] > 0.05 && d[1] > d[0] * 1.5 && d[2] > d[1] * 1.5 && d[3] > 0.85);
    { const v = synth(flat('gravel')); v.v.set(0, 0, 12); v.props = [{ ...PROP.bale, brk: PROP.bale.brk, x: 0.2, y: 0, z: 3 }]; run(v, 1); row('bale hit sideways', JSON.stringify(v.damage), 'a side, not the front', v.damage.front === 0 && v.damage.left + v.damage.right > 0); }
    const hurt = (zone, x) => { const v = synth(flat('gravel')); if (zone) v.damage[zone] = x; v.fresh(); let z = 0; run(v, 9, t => { v.in.throttle = t < 5 ? 1 : 0.3; v.in.steer = t < 5 ? holdLine(v) : 0; if (t < 5) z = v.p.z; }); return { pull: -(v.p.z - z), v: v.speed, dk: v.wheels.map(w => w.dk), drag: v.dragK }; };
    const ok0 = hurt(), L = hurt('left', 0.8), Rr = hurt('right', 0.8), F = hurt('front', 0.8), E = hurt('engine', 0.8), scratch = hurt('left', 0.09);
    row('bent side pulls that way', `left ${L.pull.toFixed(1)} m, right ${Rr.pull.toFixed(1)} m, none ${ok0.pull.toFixed(1)} m`, 'left +, right -', L.pull > 1 && Rr.pull < -1 && Math.abs(ok0.pull) < 0.2);
    row('front / engine damage', `front grip ${F.dk[0].toFixed(2)} drag x${F.drag.toFixed(2)}, engine ${Math.round(E.v * KMH)} of ${Math.round(ok0.v * KMH)} km/h`, 'less grip, more drag, slower', F.dk[0] < 0.95 && F.dk[2] === 1 && F.drag > 1.2 && E.v < ok0.v * 0.9);
    row('a scratch', scratch.dk[0], 'paint only', scratch.dk.every(k => k === 1));
    { const v = synth(flat('asphalt')), stop = [], hot = []; let ph = 0, x0 = 0;
      run(v, 400, () => { v.in.steer = holdLine(v); if (!ph) { v.in.brake = 0; v.in.throttle = 1; if (v.speed > 60) { ph = 1; x0 = v.p.x; for (const w of v.wheels) { w.temp = 0.6; w.wear = 0; } } } else { v.in.throttle = 0; v.in.brake = 0.7; if (v.speed < 1) { ph = 0; stop.push(v.p.x - x0); hot.push(v.wheels[0].disc); if (stop.length === 10) return false; } } });
      row('10 stops from 216 km/h', `disc ${Math.round(hot[0])} .. ${Math.round(hot.at(-1))} C, ${Math.round(stop[0])} .. ${Math.round(stop.at(-1))} m`, 'one stop far from fading', hot[0] > 150 && hot[0] < 400 && hot.at(-1) > hot[0] + 150); }
    { const w = makeWorld({ seed: 7, biome: 'tarmac', stageKm: 3, weather: 'rain' }), r = buildRoad(w), a = new Vehicle(w, r, null), b = new Vehicle(w, r, null);
      a.hold = b.hold = true; run(a, 1); run(b, 90); a.hold = b.hold = false; a.fresh(); b.fresh(); run(a, 5); run(b, 5);
      row('wait 90 s at the start', `water ${a.cst.water.toFixed(3)} / ${b.cst.water.toFixed(3)}`, 'the same road', Math.abs(a.cst.water - b.cst.water) < 1e-9);
      b.wheels[0].wear = 0.4; b.wheels[0].disc = 700; b.fresh(); row('a new run', `wear ${b.wheels[0].wear} disc ${b.wheels[0].disc}`, 'fresh', b.wheels[0].wear === 0 && b.wheels[0].disc < 100); }
    return rows;
  },
  // Autopilot over a full stage: resets when stuck, rolled or lost
  stage({ biome, drive = "awd", mods = {}, km = 12, weather, k = 0.65, label }) {
    const w = makeWorld({ seed: 1977, biome, stageKm: km, mods, weather }), r = buildRoad(w), v = new Vehicle(w, r, null, drive);
    let t = 0, off = 0, maxV = 0, resets = 0, skips = 0, lastReset = -1e9, air = 0, maxAir = 0, landV = 0, lost = 0, nan = false, dmgMax = 0, maxDefl = 0;
    const t0 = performance.now(); const limit = km * 1000 / 8 + 120;     // generous: 8 m/s average
    for (; t < limit && v.s < r.L - 80; t += FR) {
      Object.assign(v.in, autopilot(v, r, k));
      v.update(FR);
      if (!fin(v)) { nan = true; break; }
      if (v.offRoad) off += FR;
      maxV = Math.max(maxV, v.speed);
      if (v.contacts === 0 && v.up.y > 0.3) { air += FR; landV = Math.min(landV, v.v.y); } else { maxAir = Math.max(maxAir, air); air = 0; }   // not on its roof
      for (const wh of v.wheels) maxDefl = Math.max(maxDefl, wh.defl);
      lost = Math.abs(v.d) > 20 ? lost + FR : 0;
      if (v.stuckT > 3 || v.upsideT > 2 || lost > 2) {
        // stuck at the same spot again (a road crossing itself leaves a terrain wall): skip past it
        const again = Math.abs(v.s - lastReset) < 60; lastReset = v.s;
        v.resetTo(again ? v.s + 40 : Math.max(10, v.s - 10), 0); resets++; if (again) skips++;
      }
      dmgMax = Math.max(dmgMax, ...Object.values(v.damage));
      v.impacts.length = 0;
    }
    const cpu = performance.now() - t0;
    const cross = roadCrossings(r);
    return [{ test: 'stage', label: label || biome, drive, km: +(v.s / 1000).toFixed(2), of: km, crossings: cross.length, skips, time_s: Math.round(t), avg_kmh: Math.round(v.s / t * KMH), max_kmh: Math.round(maxV * KMH), offRoad_s: +off.toFixed(1), resets, maxAir_s: +maxAir.toFixed(2), landVy: +landV.toFixed(1), tyreDefl_cm: +(maxDefl * 100).toFixed(1), dmg: +dmgMax.toFixed(2), us_step: +(cpu * 1000 / (t * 240)).toFixed(1), ok: !nan && v.s >= r.L - 100 && resets - skips <= 2 }];
  },
  // Road generator check: legs of one stage closer than 12 m while > 300 m apart along it (the road
  // crosses itself; with a height difference that is a terrain wall across the road)
  roads() {
    const rows = []; let bad = 0, n = 0;
    for (const seed of [1977, 1, 2, 3, 42, 7, 1234, 9999, 555, 31337]) for (const biome of ['forest', 'mountain', 'snow', 'tarmac', 'desert', 'mud']) {
      const w = makeWorld({ seed, biome, stageKm: 12 }), r = buildRoad(w), c = roadCrossings(r); n++;
      if (c.length) { bad++; rows.push({ test: 'roads', seed, biome, crossings: c.map(x => `s ${x.s} / ${x.s2} (${x.gap} m apart, ${x.dy} m higher)`).join('; '), ok: false }); }
    }
    rows.push({ test: 'roads', seed: 'all', biome: '', crossings: `${bad} of ${n} 12 km stages cross themselves`, ok: bad === 0 });
    return rows;
  },
  // step() must not allocate: count three.js object constructions over a stage minute
  alloc() {
    const w = makeWorld({ seed: 1977, biome: 'forest', stageKm: 3 }), r = buildRoad(w), v = new Vehicle(w, r, null, 'awd');
    run(v, 1, () => Object.assign(v.in, autopilot(v, r)));
    let made = 0; const V = THREE.Vector3.prototype, Q = THREE.Quaternion.prototype, M = THREE.Matrix3.prototype;
    const wrap = (P, name) => { const f = P[name]; P[name] = function (...a) { made++; return f.apply(this, a); }; return () => { P[name] = f; }; };
    const undo = [wrap(V, 'clone'), wrap(Q, 'clone'), wrap(M, 'clone')];
    const heap0 = process.memoryUsage().heapUsed, t0 = performance.now(); let steps = 0;
    for (let i = 0; i < 240 * 60; i++) { if (i % 3 === 0) Object.assign(v.in, autopilot(v, r)); v.step(1 / 240); steps++; }
    const ms = performance.now() - t0; undo.forEach(u => u());
    return [{ test: 'alloc', steps, clones: made, heapGrowth_kB: Math.round((process.memoryUsage().heapUsed - heap0) / 1024), us_step: +(ms * 1000 / steps).toFixed(1), groundMisses: v.gc.misses, ok: made === 0 }];
  },
};
// Legs of one stage closer than gap (m) centreline to centreline while > 300 m apart along it.
function roadCrossings(r, gap = 12) {
  const out = []; let last = -1e9;
  for (let n = 0; n < r.N; n += 2) {
    const C = 32, cx = Math.floor(r.x[n] / C), cz = Math.floor(r.z[n] / C);
    let best = 1e9, bm = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = r.grid.get(r.gk(cx + a, cz + b)); if (l) for (const m of l) { if (Math.abs(m - n) * DS < 300) continue; const d = Math.hypot(r.x[m] - r.x[n], r.z[m] - r.z[n]); if (d < best) { best = d; bm = m; } } }
    if (best < gap && n * DS - last > 100 && n < bm) { out.push({ s: n * DS, s2: bm * DS, gap: +best.toFixed(1), dy: Math.round(r.y[bm] - r.y[n]) }); last = n * DS; }
  }
  return out;
}

// ---------------------------------------------------------------- job list
function jobs(names, quick) {
  const J = [];
  const want = n => !names.length || names.includes(n);
  if (want('rest')) for (const surf of SURFS) J.push(['rest', { surf }]);
  if (want('slope')) for (const surf of ['asphalt', 'gravel', 'snow', 'ice']) J.push(['slope', { surf, drive: 'awd' }]);
  if (want('launch')) for (const surf of SURFS) for (const drive of DRIVES) J.push(['launch', { surf, drive }]);
  if (want('brake')) for (const surf of SURFS) J.push(['brake', { surf, drive: 'awd' }]);
  // [label, surf, weather, water, snow, line, tyre, mu range]: real-world anchors (dry tarmac about 1.1-1.2 here,
  // wet 0.7-0.85, snow-covered 0.3-0.42 and studs higher, wet gravel a little under dry 0.73)
  if (want('weather')) for (const [label, surf, weather, water, snow, line, tyre, lo, hi] of [
    ['dry', 'asphalt', 'clear', 0, 0, 1, null, 1.1, 1.25], ['damp (fog)', 'asphalt', 'fog', 0.18, 0, 1, null, 0.95, 1.12], ['wet', 'asphalt', 'rain', 1, 0, 1, null, 0.7, 0.85],
    ['wet, wet tyre', 'asphalt', 'rain', 1, 0, 1, 'wet', 0.82, 0.98], ['wet, slick', 'asphalt', 'rain', 1, 0, 1, 'tarmacSoft', 0.55, 0.72],
    ['snow line', 'asphalt', 'snow', 0, 1, 0, null, 0.75, 0.95], ['snow off line', 'asphalt', 'snow', 0, 1, 1, null, 0.3, 0.42], ['snow off line, studs', 'asphalt', 'snow', 0, 1, 1, 'snowStuds', 0.4, 0.5],
    ['dry', 'gravel', 'clear', 0, 0, 1, null, 0.68, 0.76], ['damp (fog)', 'gravel', 'fog', 0.18, 0, 1, null, 0.66, 0.74], ['wet', 'gravel', 'rain', 1, 0, 1, null, 0.6, 0.7],
    ['snow line', 'gravel', 'snow', 0, 1, 0, null, 0.55, 0.7], ['snow off line', 'gravel', 'snow', 0, 1, 1, null, 0.3, 0.42], ['snow off line, studs', 'gravel', 'snow', 0, 1, 1, 'snowStuds', 0.4, 0.5],
    ['dry, slick', 'gravel', 'clear', 0, 0, 1, 'tarmacSoft', 0.4, 0.52], ['dry, studs', 'asphalt', 'clear', 0, 0, 1, 'snowStuds', 0.65, 0.78],
    ['snow road, studs', 'snow', 'snow', 0, 1, 1, 'snowStuds', 0.42, 0.52], ['ice, studs', 'ice', 'clear', 0, 0, 1, 'snowStuds', 0.4, 0.52], ['ice', 'ice', 'clear', 0, 0, 1, null, 0.2, 0.26]])
    J.push(['weather', { label, surf, weather, water, snow, line, tyre, lo, hi }]);
  if (want('skidpad')) for (const surf of SURFS) for (const drive of DRIVES) J.push(['skidpad', { surf, drive }]);
  if (want('jump')) for (const surf of ['gravel', 'asphalt']) J.push(['jump', { surf, drive: 'awd' }]);
  if (want('roll')) J.push(['roll', { surf: 'gravel' }]), J.push(['roll', { surf: 'asphalt' }]);
  if (want('reset')) for (const [biome, mods] of [['forest', {}], ['mountain', { relief: 3, sharpness: 1 }], ['forest', { jumps: 1 }], ['snow', {}]]) J.push(['reset', { biome, mods }]);
  if (want('prop')) J.push(['prop', {}]);
  if (want('crash')) J.push(['crash', {}]);
  if (want('gearbox')) J.push(['gearbox', {}]);
  if (want('damage')) J.push(['damage', {}]);
  if (want('roads')) J.push(['roads', {}]);
  if (want('alloc')) J.push(['alloc', {}]);
  if (want('stage')) {
    const km = quick ? 3 : 12;
    for (const biome of ['forest', 'tarmac', 'mud', 'snow', 'desert', 'mountain']) J.push(['stage', { biome, km }]);
    for (const drive of ['rwd', 'fwd']) for (const biome of ['forest', 'tarmac']) J.push(['stage', { biome, drive, km }]);
    // ('snow road' runs in the forest: road 'snow' in the snow biome is its default; there is no ice option)
    for (const [label, biome, mods, extra] of [
      ['flat', 'forest', { relief: 0 }], ['alpine', 'mountain', { relief: 3 }], ['jumps 1', 'forest', { jumps: 1 }], ['sharp 1', 'forest', { sharpness: 1 }],
      ['twist 1', 'forest', { twist: 1 }], ['straight', 'forest', { twist: -1 }], ['straight yumps', 'mountain', { twist: -1, jumps: 1, relief: 2 }], ['kinks', 'forest', { twist: -0.5 }], ['downhill', 'mountain', { trend: -1 }], ['uphill', 'mountain', { trend: 1 }], ['mixed', 'forest', { road: 'mixed' }],
      ['snow road', 'forest', { road: 'snow' }, { weather: 'snow' }], ['wet tarmac', 'tarmac', {}, { weather: 'rain' }], ['narrow', 'forest', { width: 0.7 }]])
      J.push(['stage', { biome, mods, km, label, ...(extra || {}) }]);
  }
  return J;
}

// ---------------------------------------------------------------- table printing
function table(rows) {
  const groups = new Map(); for (const r of rows) { if (!groups.has(r.test)) groups.set(r.test, []); groups.get(r.test).push(r); }
  let out = '';
  for (const [name, rs] of groups) {
    const cols = [...new Set(rs.flatMap(r => Object.keys(r)))].filter(c => c !== 'test');
    const cell = (r, c) => r[c] === undefined ? '' : r[c] === true ? 'yes' : r[c] === false ? 'NO' : r[c] === null ? '-' : String(r[c]);
    const wid = cols.map(c => Math.max(c.length, ...rs.map(r => cell(r, c).length)));
    out += `\n## ${name}\n` + cols.map((c, i) => c.padEnd(wid[i])).join('  ') + '\n' + wid.map(w => '-'.repeat(w)).join('  ') + '\n';
    for (const r of rs) out += cols.map((c, i) => cell(r, c).padEnd(wid[i])).join('  ') + '\n';
  }
  return out;
}

if (!isMainThread) {
  parentPort.on('message', ([name, args, id]) => {
    let rows; try { rows = SUITES[name](args); } catch (e) { rows = [{ test: name, ...args, error: String(e.stack || e).split('\n').slice(0, 3).join(' | '), ok: false }]; }
    parentPort.postMessage({ id, rows });
  });
} else {
  const argv = process.argv.slice(2), names = argv.filter(a => !a.startsWith('--') && SUITES[a]);
  const jsonAt = argv.indexOf('--json'), jobsAt = argv.indexOf('--jobs');
  const J = jobs(names, argv.includes('--quick'));
  const nW = Math.max(1, Math.min(J.length, jobsAt >= 0 ? +argv[jobsAt + 1] : Math.min(3, cpus().length - 1)));
  const results = new Array(J.length); let next = 0, done = 0; const t0 = performance.now();
  await new Promise(res => {
    for (let i = 0; i < nW; i++) {
      const w = new Worker(new URL(import.meta.url), { workerData: {} });
      const feed = () => { if (next >= J.length) { w.terminate(); return; } const id = next++; w.postMessage([J[id][0], J[id][1], id]); };
      w.on('message', m => { results[m.id] = m.rows; done++; process.stderr.write(`\r${done}/${J.length} jobs`); if (done === J.length) res(); feed(); });
      w.on('error', e => { console.error(e); });
      feed();
    }
  });
  const rows = results.flat();
  process.stderr.write(`\r${J.length} jobs in ${((performance.now() - t0) / 1000).toFixed(0)} s\n`);
  console.log(table(rows));
  const bad = rows.filter(r => r.ok === false);
  console.log(bad.length ? `${bad.length} row(s) not ok` : 'all rows ok');
  if (jsonAt >= 0) writeFileSync(argv[jsonAt + 1], JSON.stringify(rows, null, 1));
}
