// Rally car dynamics at a fixed 240 Hz.
// Body: 6-DOF rigid body. Wheels: raycast suspension (spring, two-rate damper, bump stops,
// anti-roll bars) on the analytic ground (D-3). Tyres: Pacejka magic formula per surface,
// load sensitivity, combined slip (friction ellipse), relaxation lengths (stable at 0 m/s),
// temperature and wear. Drivetrain: torque curve, rev limiter, engine braking, clutch with
// launch slip, sequential gearbox (auto or manual), centre viscous coupling, limited-slip
// front / rear diffs, AWD / RWD / FWD, handbrake on the rear. Collisions: body corners vs
// ground (rollovers, scrapes), body footprint vs tree trunks / rocks (impulses), damage.
import * as THREE from 'three';
import { height } from '../gen/terrain.js';
import { nearest, at, DS, SURF } from '../gen/road.js';
import { BIOMES, WEATHER } from '../gen/world.js';

// Surface tyre parameters: mu peak, long B/C/E, lat B/C/E, rolling resistance, loose-surface drag.
export const TYRE = {
  asphalt: { mu: 1.08, Bx: 12, Cx: 1.65, Ex: 0.1, By: 10, Cy: 1.4, Ey: -0.1, roll: 0.012, plough: 0 },
  gravel:  { mu: 0.74, Bx: 6.5, Cx: 1.45, Ex: -0.6, By: 6.2, Cy: 1.3, Ey: -0.8, roll: 0.03, plough: 0.10 },
  mud:     { mu: 0.52, Bx: 5, Cx: 1.4, Ex: -0.8, By: 4.8, Cy: 1.25, Ey: -1.0, roll: 0.05, plough: 0.16 },
  snow:    { mu: 0.44, Bx: 5.5, Cx: 1.4, Ex: -0.6, By: 5.5, Cy: 1.3, Ey: -0.8, roll: 0.03, plough: 0.08 },
  ice:     { mu: 0.2,  Bx: 9, Cx: 1.6, Ex: 0.2, By: 8, Cy: 1.5, Ey: 0, roll: 0.012, plough: 0 },
  sand:    { mu: 0.6,  Bx: 5, Cx: 1.4, Ex: -0.9, By: 4.5, Cy: 1.2, Ey: -1.0, roll: 0.06, plough: 0.18 },
  grass:   { mu: 0.55, Bx: 6, Cx: 1.4, Ex: -0.6, By: 5.5, Cy: 1.3, Ey: -0.7, roll: 0.04, plough: 0.12 },
};
const SURFNAME = ['gravel', 'asphalt', 'mud', 'snow', 'ice', 'sand'];
const MF = (x, B, C, E) => Math.sin(C * Math.atan(B * x - E * (B * x - Math.atan(B * x))));
const TORQUE = [[0, 120], [1000, 190], [2000, 300], [3000, 385], [4000, 425], [5000, 432], [6000, 418], [7000, 385], [7600, 350], [8200, 290]];
const torqueAt = rpm => { for (let i = 1; i < TORQUE.length; i++) if (rpm <= TORQUE[i][0]) { const [r0, t0] = TORQUE[i - 1], [r1, t1] = TORQUE[i]; return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0); } return 0; };
const RPM = 60 / (2 * Math.PI);

export const CAR = {
  mass: 1240, I: new THREE.Vector3(2050, 2250, 560),      // pitch (x, left axis), yaw (y), roll (z, forward axis)
  cogH: 0.5, wheelR: 0.33, wheelI: 1.15, track: 1.54, front: 1.13, rear: 1.37,
  Lmax: 0.40, Lmin: 0.16, k: [31000, 31000, 27500, 27500], cB: 2700, cR: 3900, bump: 220000, arb: [9000, 6500],
  maxSteer: 0.56, brakeT: 2600, brakeBias: 0.64, handbrakeT: 3200,
  gears: [-3.3, 0, 3.15, 2.3, 1.79, 1.45, 1.21, 1.03], final: 4.75, Ie: 0.17, clutchT: 620,
  CdA: 0.78, ClA: 0.35, box: new THREE.Vector3(0.88, 0.72, 2.05), boxY: 0.42,
};
const g = 9.81, DT = 1 / 240;
const v3 = () => new THREE.Vector3();
const _m = new THREE.Matrix3(), _q = new THREE.Quaternion();
const T = { up: v3(), fwd: v3(), left: v3(), hp: v3(), cp: v3(), r: v3(), vc: v3(), f: v3(), tmp: v3(), n: v3(), wf: v3(), wl: v3(), F: v3(), Tq: v3(), w: v3() };

export class Vehicle {
  constructor(world, road, chunks, drive = 'awd') {
    this.world = world; this.road = road; this.chunks = chunks; this.drive = drive;
    this.p = v3(); this.q = new THREE.Quaternion(); this.v = v3(); this.w = v3();
    this.wheels = [0, 1, 2, 3].map(i => ({
      i, front: i < 2, left: i % 2 === 0, mount: new THREE.Vector3((i % 2 === 0 ? 1 : -1) * CAR.track / 2, 0.08, i < 2 ? CAR.front : -CAR.rear),
      L: CAR.Lmax, Lprev: CAR.Lmax, contact: false, omega: 0, angle: 0, spin: 0, kappa: 0, tanA: 0, fz: 0, fx: 0, fy: 0,
      surf: 'gravel', temp: 0.5, wear: 0, cp: v3(), n: v3(0, 1, 0), slipV: 0, onRoad: true, info: {},
    }));
    this.in = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 1 };
    this.steer = 0; this.rpm = 900; this.omegaE = 900 / RPM; this.gear = 2; this.auto = true; this.shiftT = 0; this.clutch = 1;
    this.damage = { front: 0, rear: 0, left: 0, right: 0, engine: 0 }; this.impacts = []; this.acc = 0; this.ms = 0;
    this.speed = 0; this.s = 0; this.d = 0; this.roadHint = -1; this.stuckT = 0; this.obst = [];
    this.weather = WEATHER[world.weather]; this.biome = BIOMES[world.biome];
    this.resetTo(20, 0);
  }
  // Place on the road at stage distance s (m), lateral d.
  resetTo(s, d = 0) {
    const r = this.road, n = Math.max(0, Math.min(r.N - 2, Math.floor(s / DS))), h = r.heading[n];
    const x = r.x[n] - Math.sin(h) * d, z = r.z[n] + Math.cos(h) * d;
    const y = height(this.world, r, x, z);
    this.p.set(x, y + CAR.wheelR + CAR.Lmax - 0.1 + CAR.cogH - 0.2, z);
    this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 - h);
    this.v.set(0, 0, 0); this.w.set(0, 0, 0);
    for (const wh of this.wheels) { wh.omega = 0; wh.kappa = 0; wh.tanA = 0; wh.L = wh.Lprev = CAR.Lmax * 0.8; }
    this.gear = 2; this.omegaE = 1000 / RPM; this.roadHint = n;
  }
  get forward() { return T.fwd.set(0, 0, 1).applyQuaternion(this.q); }
  surfaceFor(info) {
    if (info.onRoad) return SURFNAME[info.surf] || 'gravel';
    const b = this.world.biome; return b === 'snow' ? 'snow' : b === 'desert' ? 'sand' : b === 'mud' ? 'mud' : 'grass';
  }
  tyreMu(s, wh) {
    let mu = TYRE[s].mu; const wet = this.weather.wet;
    if (s === 'asphalt') mu *= 1 - 0.28 * wet; else if (s === 'gravel') mu *= 1 - 0.08 * wet; else if (s === 'grass') mu *= 1 - 0.25 * wet;
    // temperature window (asphalt cares most) and wear
    const tw = 1 - Math.abs(wh.temp - 0.6) * (s === 'asphalt' ? 0.18 : 0.06);
    return mu * tw * (1 - wh.wear * 0.15);
  }
  update(dt) {
    const t0 = performance.now();
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= DT) { this.step(DT); this.acc -= DT; }
    this.ms = this.ms * 0.9 + (performance.now() - t0) * 0.1;
  }
  step(dt) {
    const C = CAR, wl = this.world, road = this.road, I = this.in;
    const up = T.up.set(0, 1, 0).applyQuaternion(this.q), fwd = T.fwd.set(0, 0, 1).applyQuaternion(this.q), left = T.left.set(1, 0, 0).applyQuaternion(this.q);
    const F = T.F.set(0, -g * C.mass, 0), Tq = T.Tq.set(0, 0, 0);
    // ---- steering: rate-limited, slower at speed
    const sp = this.v.dot(fwd); this.speed = sp;
    const target = I.steer * C.maxSteer * (1 - Math.min(0.45, Math.abs(sp) / 90));
    this.steer += Math.max(-dt * 2.6, Math.min(dt * 2.6, target - this.steer));
    // Ackermann
    const wb = C.front + C.rear;
    if (Math.abs(this.steer) > 1e-4) { const Rt = wb / Math.tan(Math.abs(this.steer)), s = Math.sign(this.steer);
      const inner = Math.atan(wb / (Rt - C.track / 2)), outer = Math.atan(wb / (Rt + C.track / 2));
      this.wheels[0].angle = s * (s > 0 ? inner : outer); this.wheels[1].angle = s * (s > 0 ? outer : inner);
    } else this.wheels[0].angle = this.wheels[1].angle = 0;
    // ---- suspension + ground
    for (const wh of this.wheels) {
      const hp = T.hp.copy(wh.mount).applyQuaternion(this.q).add(this.p);
      const gy = height(wl, road, hp.x, hp.z, wh.info);
      const upY = Math.max(0.3, up.y), dist = (hp.y - gy) / upY - C.wheelR;
      wh.Lprev = wh.L; wh.L = Math.min(C.Lmax, Math.max(C.Lmin - 0.03, dist));
      wh.contact = dist < C.Lmax;
      if (wh.contact) {
        // ground normal from two short probes
        const e = 0.25, hx = height(wl, road, hp.x + e, hp.z) - height(wl, road, hp.x - e, hp.z), hz = height(wl, road, hp.x, hp.z + e) - height(wl, road, hp.x, hp.z - e);
        wh.n.set(-hx, 2 * e, -hz).normalize();
        wh.surf = this.surfaceFor(wh.info); wh.onRoad = wh.info.onRoad;
      }
    }
    // anti-roll: difference of compression per axle
    const arbF = (this.wheels[0].L - this.wheels[1].L) * C.arb[0], arbR = (this.wheels[2].L - this.wheels[3].L) * C.arb[1];
    // ---- drivetrain
    const driven = this.drive === 'awd' ? [0, 1, 2, 3] : this.drive === 'fwd' ? [0, 1] : [2, 3];
    const gr = C.gears[this.gear] * C.final;
    let reverse = this.gear === 0;
    // auto: brake held at a standstill selects reverse; throttle selects 1st again
    if (this.auto) {
      if (Math.abs(sp) < 0.8 && I.brake > 0.3 && I.throttle < 0.1 && this.gear !== 0) { this.gear = 0; }
      else if (this.gear === 0 && (I.throttle > 0.1 || sp > 1.5)) this.gear = 2;
      reverse = this.gear === 0;
    }
    const thr = reverse ? I.brake : I.throttle, brk = reverse ? I.throttle : I.brake;
    let wD = 0; for (const i of driven) wD += this.wheels[i].omega; wD /= driven.length;
    const shifting = this.shiftT > 0; this.shiftT = Math.max(0, this.shiftT - dt);
    const rpm = this.omegaE * RPM;
    let thrEff = shifting ? 0 : thr; if (rpm > 7900) thrEff = 0;            // limiter
    const eng = thrEff * torqueAt(rpm) * (1 - this.damage.engine * 0.5) - (1 - thrEff) * (18 + rpm * 0.0055);
    // clutch: launch slip below 2200 rpm when pulling away; open while shifting
    const wantClutch = gr === 0 || shifting ? 0 : Math.min(1, Math.max(0.15, (rpm - 1050) / 1300 + Math.abs(wD * gr) * RPM / 3000));
    this.clutch = wantClutch;
    const slip = this.omegaE - wD * gr;
    let Tc = 0, locked = false;
    if (gr !== 0 && this.clutch >= 0.999 && Math.abs(slip) < 40) locked = true;
    if (!locked) Tc = gr === 0 ? 0 : Math.max(-1, Math.min(1, slip / 20)) * C.clutchT * this.clutch;
    if (!locked) { this.omegaE += (eng - Tc) / C.Ie * dt; this.omegaE = Math.max(this.omegaE, (thr > 0.05 ? 1500 : 850) / RPM); }
    // drive torque at the wheels
    const Tdrive = locked ? eng * gr : Tc * gr;
    const Ieff = locked ? C.Ie * gr * gr / driven.length : 0;
    const share = this.drive === 'awd' ? 0.5 : 1;
    const axleT = [0, 0];               // front, rear
    if (this.drive === 'awd') {
      const wf = (this.wheels[0].omega + this.wheels[1].omega) / 2, wr = (this.wheels[2].omega + this.wheels[3].omega) / 2;
      const vis = Math.max(-500, Math.min(500, (wf - wr) * 60));             // viscous centre coupling
      axleT[0] = Tdrive * share - vis; axleT[1] = Tdrive * share + vis;
    } else if (this.drive === 'fwd') axleT[0] = Tdrive; else axleT[1] = Tdrive;
    const wheelT = [0, 0, 0, 0];
    for (const ax of [0, 1]) {
      const a = this.wheels[ax * 2], b = this.wheels[ax * 2 + 1], Tax = axleT[ax];
      // plated LSD: locks torque toward the slower wheel up to a bias of the axle torque + preload
      const lim = 120 + 0.45 * Math.abs(Tax), dT = Math.max(-lim, Math.min(lim, (a.omega - b.omega) * 90));
      wheelT[ax * 2] = Tax / 2 - dT; wheelT[ax * 2 + 1] = Tax / 2 + dT;
    }
    // ---- per-wheel tyre forces
    for (const wh of this.wheels) {
      wh.fx = wh.fy = wh.fz = 0; wh.slipV = 0;
      const k = C.k[wh.i];
      let Fs = 0;
      if (wh.contact) {
        const x = C.Lmax - wh.L, vS = (wh.Lprev - wh.L) / dt;          // compression, compression speed
        Fs = k * x + (vS > 0 ? C.cB : C.cR) * vS + (wh.L < C.Lmin ? C.bump * (C.Lmin - wh.L) : 0);
        Fs += (wh.front ? (wh.left ? arbF : -arbF) : (wh.left ? arbR : -arbR));
        Fs = Math.max(0, Fs);
      }
      wh.fz = Fs;
      const hp = T.hp.copy(wh.mount).applyQuaternion(this.q).add(this.p);
      const cp = wh.cp.copy(hp).addScaledVector(up, -(wh.L + C.wheelR));
      if (Fs > 0) { F.addScaledVector(up, Fs); T.r.subVectors(cp, this.p); Tq.add(T.tmp.crossVectors(T.r, T.f.copy(up).multiplyScalar(Fs))); }
      // wheel heading on the ground plane
      const n = wh.n; const ca = Math.cos(wh.angle), sa = Math.sin(wh.angle);
      const wf = T.wf.copy(fwd).multiplyScalar(ca).addScaledVector(left, sa);
      wf.addScaledVector(n, -wf.dot(n)).normalize();
      const wlv = T.wl.crossVectors(n, wf).normalize();
      // contact velocity
      T.r.subVectors(cp, this.p); const vc = T.vc.crossVectors(this.w, T.r).add(this.v);
      const vx = vc.dot(wf), vy = vc.dot(wlv);
      const R = C.wheelR;
      // relaxation: slips approach their steady values over a few tens of cm of rolling
      const ax = Math.abs(vx);
      const kRel = Math.min(1, (ax + 2) / 0.28 * dt), aRel = Math.min(1, (ax + 2) / 0.45 * dt);
      wh.kappa += ((wh.omega * R - vx) / Math.max(ax, 2.5) - wh.kappa) * kRel;
      wh.tanA += (Math.atan2(vy, Math.max(ax, 2.5)) - wh.tanA) * aRel;
      const S = TYRE[wh.surf], mu = this.tyreMu(wh.surf, wh), load = Fs / (C.mass * g / 4);
      const D = mu * Fs * (1 - 0.07 * (load - 1));
      // combined slip: normalised slips, one magic-formula magnitude shared by direction
      const kp = 1 / S.Bx, ap = 1 / S.By;
      const sx = wh.kappa / kp, sy = wh.tanA / ap, s = Math.hypot(sx, sy) + 1e-6;
      const Fm = D * (Math.abs(sx) > Math.abs(sy) ? MF(s * kp, S.Bx, S.Cx, S.Ex) : MF(s * ap, S.By, S.Cy, S.Ey));
      let fx = Fm * sx / s, fy = -Fm * sy / s * 1.0;
      // rolling resistance + loose-surface ploughing (gravel / snow / sand pile up in front of a sliding tyre)
      fx -= Math.sign(vx) * Fs * S.roll * Math.min(1, ax);
      if (S.plough) fy -= Math.sign(vy) * Fs * S.plough * Math.min(1, Math.abs(vy) / 4);
      if (Fs <= 0) fx = fy = 0;
      wh.fx = fx; wh.fy = fy; wh.slipV = Math.hypot(wh.omega * R - vx, vy);
      F.addScaledVector(wf, fx).addScaledVector(wlv, fy);
      T.f.copy(wf).multiplyScalar(fx).addScaledVector(wlv, fy); Tq.add(T.tmp.crossVectors(T.r, T.f));
      // wheel spin
      let tb = wh.front ? C.brakeT * C.brakeBias * brk : C.brakeT * (1 - C.brakeBias) * brk;
      if (!wh.front) tb += C.handbrakeT * I.handbrake;
      const Iw = C.wheelI + Ieff * (driven.includes(wh.i) ? 1 : 0);
      let om = wh.omega + (wheelT[wh.i] - fx * R) / Iw * dt;
      const db = tb / Iw * dt; om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db;
      wh.omega = om; wh.spin += om * dt;
      // tyre temperature / wear from sliding power
      const pw = Math.abs(fx * (wh.omega * R - vx)) + Math.abs(fy * vy);
      wh.temp += (pw * 1.5e-6 - (wh.temp - 0.35) * 0.02) * dt; wh.wear = Math.min(1, wh.wear + pw * 2e-10 * dt * 240);
    }
    if (locked) { let s = 0; for (const i of driven) s += this.wheels[i].omega; this.omegaE = Math.max(800 / RPM, s / driven.length * gr); }
    this.rpm = this.omegaE * RPM;
    // ---- gearbox (auto)
    if (this.auto && !shifting && this.gear >= 2) {
      if (this.rpm > 7450 && this.gear < C.gears.length - 1 && this.wheels.some(w => w.contact)) { this.gear++; this.shiftT = 0.11; }
      else if (this.rpm < 3500 && this.gear > 2) { this.gear--; this.shiftT = 0.09; }
    }
    // ---- aero
    const v2 = this.v.lengthSq(), vl = Math.sqrt(v2);
    if (vl > 0.1) F.addScaledVector(this.v, -0.5 * 1.2 * C.CdA * vl);
    F.addScaledVector(up, -0.5 * 1.2 * C.ClA * v2);
    // ---- body vs ground (roof, sills, bumpers) and obstacles
    this.collideBody(dt, F, Tq, up, fwd, left);
    // ---- integrate
    this.v.addScaledVector(F, dt / C.mass);
    // angular: torque into body frame, divide by inertia, back to world
    _q.copy(this.q).invert(); const tb = T.tmp.copy(Tq).applyQuaternion(_q);
    const wb2 = T.w.copy(this.w).applyQuaternion(_q);
    // gyroscopic term w x (I w)
    const Iw = new THREE.Vector3(wb2.x * C.I.x, wb2.y * C.I.y, wb2.z * C.I.z); tb.sub(new THREE.Vector3().crossVectors(wb2, Iw));
    wb2.x += tb.x / C.I.x * dt; wb2.y += tb.y / C.I.y * dt; wb2.z += tb.z / C.I.z * dt;
    this.w.copy(wb2.applyQuaternion(this.q));
    this.w.multiplyScalar(1 - 0.02 * dt);
    this.p.addScaledVector(this.v, dt);
    const wq = new THREE.Quaternion(this.w.x * dt * 0.5, this.w.y * dt * 0.5, this.w.z * dt * 0.5, 0).multiply(this.q);
    this.q.x += wq.x; this.q.y += wq.y; this.q.z += wq.z; this.q.w += wq.w; this.q.normalize();
    // stage position
    const q = {}; nearest(road, this.p.x, this.p.z, q, 80, this.roadHint);
    if (q.i >= 0) { this.roadHint = q.i; this.s = q.s; this.d = q.d; this.offRoad = Math.abs(q.d) > at(road.width, q.i, q.t) * 0.5 + 1; }
  }
  collideBody(dt, F, Tq, up, fwd, left) {
    const C = CAR, B = C.box;
    // 12 hull points: 8 box corners at sill / roof level + 4 bumper midpoints
    const pts = this._pts || (this._pts = [
      [1, -0.3, 1], [-1, -0.3, 1], [1, -0.3, -1], [-1, -0.3, -1], [0.9, 1.1, 0.45], [-0.9, 1.1, 0.45], [0.9, 1.1, -0.6], [-0.9, 1.1, -0.6],
      [0, -0.2, 1.06], [0, -0.2, -1.04], [1.02, 0.3, 0], [-1.02, 0.3, 0]].map(a => new THREE.Vector3(a[0] * B.x, a[1] * B.y + (C.boxY - C.cogH), a[2] * B.z)));
    const wp = v3(), r = v3(), vp = v3(), n = v3(), ft = v3(), tmp = v3();
    for (const lp of pts) {
      wp.copy(lp).applyQuaternion(this.q).add(this.p);
      const gy = height(this.world, this.road, wp.x, wp.z);
      const pen = gy - wp.y; if (pen <= 0) continue;
      n.set(0, 1, 0);
      r.subVectors(wp, this.p); vp.crossVectors(this.w, r).add(this.v);
      const vn = vp.dot(n);
      const fN = Math.max(0, 260000 * pen - 14000 * vn);
      ft.copy(vp).addScaledVector(n, -vn); const vt = ft.length();
      if (vt > 1e-3) ft.multiplyScalar(-Math.min(0.55 * fN, vt * 4000) / vt);
      tmp.copy(n).multiplyScalar(fN).add(ft); F.add(tmp); Tq.add(r.clone().cross(tmp));
      if (vn < -3) this.hit(lp, -vn * 0.6, 'ground');
    }
    // obstacles: closest point of the body footprint (oriented rectangle) to each circle
    this.chunks?.obstacles(this.p.x, this.p.z, this.obst);
    for (const o of this.obst) {
      if (o.t === 1 && o.y + o.h < this.p.y - C.cogH + 0.25) continue;     // low rock: wheels ride over it
      const dx = o.x - this.p.x, dz = o.z - this.p.z;
      const lx = dx * left.x + dz * left.z, lz = dx * fwd.x + dz * fwd.z;     // local (x left, z fwd)
      const cx = Math.max(-B.x, Math.min(B.x, lx)), cz = Math.max(-B.z, Math.min(B.z, lz));
      let ex = lx - cx, ez = lz - cz, dist = Math.hypot(ex, ez);
      if (dist >= o.r) continue;
      if (dist < 1e-4) { ex = lx; ez = 0; dist = 0; }
      const pen = o.r - dist, el = Math.hypot(ex, ez) || 1;
      n.set(-(ex / el) * left.x - (ez / el) * fwd.x, 0, -(ex / el) * left.z - (ez / el) * fwd.z).normalize();   // pushes car away
      wp.set(this.p.x + cx * left.x + cz * fwd.x, this.p.y, this.p.z + cx * left.z + cz * fwd.z);
      r.subVectors(wp, this.p); vp.crossVectors(this.w, r).add(this.v);
      const vn = vp.dot(n);
      const fN = Math.max(0, 900000 * pen - 40000 * vn);
      ft.copy(vp).addScaledVector(n, -vn); const vt = ft.length(); if (vt > 1e-3) ft.multiplyScalar(-Math.min(0.4 * fN, vt * 6000) / vt);
      tmp.copy(n).multiplyScalar(fN).add(ft); F.add(tmp); Tq.add(r.clone().cross(tmp));
      if (vn < -2) this.hit(new THREE.Vector3(cx, 0.2, cz), -vn, o.t === 0 ? 'tree' : 'rock');
    }
  }
  hit(local, v, what) {
    const now = performance.now(); if (this._lastHit && now - this._lastHit < 120) return; this._lastHit = now;
    const k = Math.min(1, Math.max(0, (v - 2) / 18));
    if (k <= 0) return;
    const z = local.z, x = local.x;
    if (Math.abs(z) > Math.abs(x) * 1.5) this.damage[z > 0 ? 'front' : 'rear'] = Math.min(1, this.damage[z > 0 ? 'front' : 'rear'] + k * 0.25);
    else this.damage[x > 0 ? 'left' : 'right'] = Math.min(1, this.damage[x > 0 ? 'left' : 'right'] + k * 0.25);
    if (z > 0.5) this.damage.engine = Math.min(0.8, this.damage.engine + k * 0.12);
    this.impacts.push({ local: local.clone(), v, k, what, t: now });
  }
  shift(d) { if (this.shiftT > 0) return; this.auto = false; const n = Math.max(0, Math.min(CAR.gears.length - 1, this.gear + d)); if (n !== this.gear) { this.gear = n; this.shiftT = 0.1; } }
  state() { return { p: this.p.toArray(), q: this.q.toArray(), v: this.v.toArray(), w: this.w.toArray(), rpm: this.rpm, gear: this.gear, steer: this.steer, spins: this.wheels.map(w => w.spin), L: this.wheels.map(w => w.L) }; }
}
