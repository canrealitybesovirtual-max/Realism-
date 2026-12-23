// Driver aids (src/car/assists.js) and setup / upgrades / money (src/car/setup.js). Node only,
// deterministic (fixed 72 Hz frames into the 240 Hz vehicle). Run from rally/:
//   node tools/tests/assists.mjs            all
//   node tools/tests/assists.mjs abs tc     only these
// Suites: abs tc brake flatout esc clutch alloc setup money
import * as THREE from 'three';
import { makeWorld } from '../../src/gen/world.js';
import { buildRoad, DS } from '../../src/gen/road.js';
import { Vehicle } from '../../src/car/vehicle.js';
import { autopilot } from '../../src/car/autopilot.js';
import * as SETUP from '../../src/car/setup.js';

const FR = 1 / 72, KMH = 3.6;
const W0 = makeWorld({ seed: 1977, biome: 'forest', weather: 'clear' });
const flat = surf => ({ height: () => 0, surf: () => surf });
const synth = (surf, drive = 'awd') => new Vehicle(W0, null, null, drive, { ground: flat(surf) });
const heading = v => { const f = v.forward; return Math.atan2(f.z, f.x); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const holdLine = v => Math.max(-1, Math.min(1, 0.12 * v.p.z + 1.6 * wrap(heading(v)) + 0.25 * v.w.y));
const fin = v => Number.isFinite(v.p.x + v.p.y + v.p.z + v.v.x + v.v.y + v.v.z + v.q.w);
function run(v, secs, ctl) { const n = Math.round(secs / FR); for (let i = 0; i < n; i++) { if (ctl && ctl(i * FR) === false) return true; v.update(FR); if (!fin(v)) return 'nan'; } return true; }
const lvl = (v, o) => v.assist.set(o);
const rows = [];
let fails = 0;
const check = (suite, ok, info) => { rows.push({ suite, ok, ...info }); if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${suite}  ${JSON.stringify(info)}`); };

const SUITES = {
  // 100-0 with the pedal floored, straight and with the wheel turned: ABS keeps the stop short and the car steerable
  abs() {
    for (const surf of ['asphalt', 'gravel', 'snow']) {
      const one = (abs, steer) => {
        const v = synth(surf); lvl(v, { abs }); let phase = 0, x0 = 0, z0 = 0, h0 = 0, t0 = 0;
        run(v, 60, tt => {
          const k = v.speed * KMH;
          if (phase === 0) { v.in.throttle = 1; v.in.steer = holdLine(v); if (k >= 101) { phase = 1; v.in.throttle = 0; } }
          else if (phase === 1 && k <= 100) { phase = 2; x0 = v.p.x; z0 = v.p.z; h0 = heading(v); t0 = tt; }
          if (phase === 2) { v.in.brake = 1; v.in.steer = steer ? (tt - t0 > 0.2 ? steer : 0) : holdLine(v); if (v.speed < 0.5) return false; }
        });
        return { dist: Math.hypot(v.p.x - x0, v.p.z - z0), turn: Math.abs(v.p.z - z0) };   // sideways travel: the path bends only while the fronts roll
      };
      const off = one(0), on = one(2), low = one(1), offS = one(0, 0.5), onS = one(2, 0.5);
      // loose surfaces: a locked tyre still ploughs sideways, so the steering gain from ABS is smaller there
      check('abs', on.dist <= off.dist * 1.08 && low.dist <= off.dist * 1.12 && (surf === 'snow' || onS.turn > offS.turn * (surf === 'asphalt' ? 1.5 : 1.25)),
        { surf, stop_off_m: +off.dist.toFixed(1), stop_high_m: +on.dist.toFixed(1), stop_low_m: +low.dist.toFixed(1), sideways_steered_off_m: +offS.turn.toFixed(1), sideways_steered_high_m: +onS.turn.toFixed(1) });
    }
  },
  // standing start, full throttle: TC turns wheelspin into drive on loose surfaces (RWD most)
  tc() {
    for (const [surf, drive] of [['gravel', 'rwd'], ['snow', 'rwd'], ['ice', 'awd'], ['snow', 'awd'], ['gravel', 'awd']]) {
      const one = tc => {
        const v = synth(surf, drive); lvl(v, { tc }); run(v, 1, () => { v.in.handbrake = 1; });
        let t60 = 0, x0 = v.p.x, beta = 0;
        run(v, 30, tt => { v.in.handbrake = 0; v.in.throttle = 1; v.in.steer = holdLine(v); const b = Math.abs(Math.atan2(v.vLat, Math.max(1, v.speed))); if (v.speed > 5) beta = Math.max(beta, b);
          if (v.speed * KMH >= 60) { t60 = tt; return false; } });
        return { t60, d: v.p.x - x0, beta: beta * 57.3 };
      };
      const off = one(0), low = one(1), high = one(2);
      const best = Math.min(low.t60 || 99, high.t60 || 99), two = drive !== 'awd';
      check('tc', off.t60 > 0 && best <= off.t60 * (two ? 0.97 : 1.02), { surf, drive, t0_60_off: +off.t60.toFixed(2), t0_60_low: +low.t60.toFixed(2), t0_60_high: +high.t60.toFixed(2) });
    }
  },
  // a driver who keeps the throttle pinned and only steers (autopilot steering, no autopilot speed
  // control) into the tightest corner of a stage: the timed corner braking makes it, without it the
  // car leaves the road
  brake() {
    for (const [seed, biome] of [[1977, 'forest'], [42, 'tarmac'], [7, 'snow']]) {
      const w = makeWorld({ seed, biome, stageKm: 4 }), r = buildRoad(w);
      let nH = -1, kMax = 0; for (let n = Math.round(200 / DS); n < r.N - 40; n++) { const k = Math.abs(r.curv[n]); if (k > kMax) { kMax = k; nH = n; } }
      const one = (brake, full) => {
        const v = new Vehicle(w, r, null, 'awd'); v.assist.set({ brake, abs: brake ? 2 : 0 }); v.resetTo(nH * DS - 260);
        let maxOff = 0, minV = 1e9, t = 0, cueSeen = 0;
        while (v.s < nH * DS + 60 && t < 60) {
          const ap = autopilot(v, r, 0.6); v.in.steer = ap.steer; v.in.throttle = full ? ap.throttle : 1; v.in.brake = full ? ap.brake : 0; v.in.handbrake = 0;
          v.update(FR); t += FR; if (!fin(v)) break;
          const hw = r.width[Math.max(0, Math.min(r.N - 1, Math.round(v.s / DS)))] / 2;
          maxOff = Math.max(maxOff, Math.abs(v.d) - hw); if (v.assist.cue) cueSeen++;
          if (v.s > nH * DS - 30) minV = Math.min(minV, v.speed);
          if (v.upsideT > 0.5 || Math.abs(v.d) > hw + 12) break;
        }
        return { maxOff, minV, cueSeen, through: v.s >= nH * DS + 60 };
      };
      // reference: the autopilot driving the same corner with its own braking (narrow snow roads take it
      // past the edge too: the steering, not the speed, sets that)
      const off = one(0), high = one(2), low = one(1), ap = one(0, true);
      check('brake', high.through && high.maxOff < Math.max(1.0, ap.maxOff + 0.5) && (off.maxOff > 2 || !off.through) && high.cueSeen > 0,
        { seed, biome, radius_m: Math.round(1 / kMax), at_m: nH * DS, off_maxOff_m: +off.maxOff.toFixed(1), high_maxOff_m: +high.maxOff.toFixed(1), low_maxOff_m: +low.maxOff.toFixed(1), autopilot_maxOff_m: +ap.maxOff.toFixed(1), high_minKmh: Math.round(high.minV * KMH) });
    }
  },
  // a dead straight stage flat out: nothing to brake for, so no aid touches the pedals whatever the speed (the
  // speed profile's own cap used to hold the car at 177 km/h)
  flatout() {
    const w = makeWorld({ seed: 1977, biome: 'forest', stageKm: 8, mods: { twist: -1 } }), r = buildRoad(w);
    const one = brake => { const v = new Vehicle(w, r, null, 'awd'); v.assist.set({ brake, abs: 2 }); let top = 0;
      run(v, 60, () => { v.in.steer = autopilot(v, r).steer; v.in.throttle = 1; top = Math.max(top, v.speed); if (v.s > r.L - 400) return false; }); return top * KMH; };
    const off = one(0), low = one(1), high = one(2);
    check('flatout', off > 250 && low > off * 0.98 && high > off * 0.98, { off_kmh: Math.round(off), low_kmh: Math.round(low), high_kmh: Math.round(high) });
  },
  // lift-off oversteer bait: RWD on gravel, flick into a hard turn at 90 km/h; stability holds the body slip down
  esc() {
    for (const [surf, drive] of [['gravel', 'rwd'], ['asphalt', 'rwd'], ['snow', 'awd']]) {
      const one = esc => {
        const v = synth(surf, drive); v.assist.set({ esc }); let phase = 0, t0 = 0, beta = 0, yawMax = 0;
        run(v, 30, tt => {
          if (phase === 0) { v.in.throttle = 1; v.in.steer = holdLine(v); if (v.speed * KMH > 90) { phase = 1; t0 = tt; } return; }
          const s = tt - t0; v.in.throttle = 0.7; v.in.steer = s < 0.6 ? 0.8 : s < 1.2 ? -0.8 : 0.3;
          if (v.speed > 4) beta = Math.max(beta, Math.abs(Math.atan2(v.vLat, v.speed))); yawMax = Math.max(yawMax, Math.abs(v.w.y));
          if (s > 3) return false;
        });
        return { beta: beta * 57.3, yaw: yawMax, spun: beta * 57.3 > 60 };
      };
      const off = one(0), low = one(1), high = one(2);
      check('esc', high.beta <= off.beta * 0.85 + 1 && !high.spun, { surf, drive, maxSlip_off_deg: Math.round(off.beta), maxSlip_low_deg: Math.round(low.beta), maxSlip_high_deg: Math.round(high.beta) });
    }
  },
  // manual clutch: dumping it at idle stalls the engine, clutch-in restarts it, a slipped launch drives away
  clutch() {
    const v = synth('gravel'); v.assist.set({ autoClutch: false }); v.in.clutch = 0;
    run(v, 0.5); v.in.clutch = 1; run(v, 1.5);
    const stalled = v.stalled;
    v.in.clutch = 0; run(v, 0.3); const restarted = !v.stalled && v.rpm > 700;
    let t = 0; run(v, 8, tt => { t = tt; v.in.throttle = 0.7; v.in.clutch = Math.min(1, tt / 1.2); v.in.steer = holdLine(v); if (v.speed * KMH > 40) return false; });
    check('clutch', stalled && restarted && !v.stalled && v.speed * KMH > 40, { stalledOnDump: stalled, restarted, launched_to40_s: +t.toFixed(2) });
  },
  // all aids on high on a stage: no per-step allocations
  alloc() {
    const w = makeWorld({ seed: 1977, biome: 'forest', stageKm: 3 }), r = buildRoad(w), v = new Vehicle(w, r, null, 'awd');
    v.assist.set({ tc: 2, abs: 2, esc: 2, brake: 2, cue: true });
    run(v, 1, () => Object.assign(v.in, autopilot(v, r)));
    let made = 0; const V = THREE.Vector3.prototype, Q = THREE.Quaternion.prototype;
    const wrapP = (P, name) => { const f = P[name]; P[name] = function (...a) { made++; return f.apply(this, a); }; return () => { P[name] = f; }; };
    const undo = [wrapP(V, 'clone'), wrapP(Q, 'clone')];
    const t0 = performance.now();
    for (let i = 0; i < 240 * 30; i++) { if (i % 3 === 0) { Object.assign(v.in, autopilot(v, r)); v.in.throttle = 1; } v.step(1 / 240); }
    const us = (performance.now() - t0) * 1000 / (240 * 30); undo.forEach(u => u());
    check('alloc', made === 0, { clones: made, us_step: +us.toFixed(1) });
  },
  // setups and upgrades change the car the way they should
  setup() {
    const mem = new Map(), store = { getItem: k => mem.get(k) ?? null, setItem: (k, x) => mem.set(k, x) };
    const g = SETUP.getGarage(store), none = g.owned;
    const settle = (setup, owned = none, surf = 'gravel') => { const v = synth(surf); SETUP.applySetup(v, { ...SETUP.defaultSetup(), ...setup }, owned); v.place(0, 0, 0); run(v, 3); return v; };
    const base = settle({}), high = settle({ rideH: 40 });
    // body roll in a steady 0.6 g turn: springs and bars (the perches keep the ride height when springs change)
    const roll = setup => { const v = synth('asphalt'); SETUP.applySetup(v, { ...SETUP.defaultSetup(), ...setup }, none); v.place(0, 0, 0); let r = 0;
      run(v, 12, tt => { v.in.throttle = v.speed < 16 ? 0.5 : 0.1; v.in.steer = tt < 4 ? holdLine(v) : 0.16; if (tt > 9) r = Math.max(r, Math.abs(Math.asin(new THREE.Vector3(1, 0, 0).applyQuaternion(v.q).y))); }); return r * 57.3; };
    const rS = roll({}), rH = roll({ springF: 55, springR: 50, arbF: 20, arbR: 16 });
    check('setup', Math.abs(high.p.y - base.p.y - 0.04) < 0.006 && rH < rS * 0.9, { rideH40_mm: Math.round((high.p.y - base.p.y) * 1000), roll_stock_deg: +rS.toFixed(2), roll_stiff_deg: +rH.toFixed(2) });
    // launch: maxed power and weight beat stock
    const all = Object.fromEntries(Object.entries(SETUP.UPGRADES).map(([k, u]) => [k, u.tiers.length]));
    const t100 = owned => { const v = synth('asphalt'); SETUP.applySetup(v, SETUP.defaultSetup(), owned); v.place(0, 0, 0); run(v, 1, () => { v.in.handbrake = 1; }); let t = 0; run(v, 30, tt => { t = tt; v.in.handbrake = 0; v.in.throttle = 1; v.in.steer = holdLine(v); if (v.speed * KMH >= 100) return false; }); return t; };
    const tS = t100(none), tM = t100(all);
    check('setup', tM < tS * 0.93, { t0_100_stock: +tS.toFixed(2), t0_100_maxed: +tM.toFixed(2) });
    // everything fitted and a tall 5th: the box still finds 5th from the raised limiter, and it does 300 mph
    { const v = synth('asphalt'); SETUP.applySetup(v, { ...SETUP.defaultSetup(), gear5: 0.8 }, all); v.place(0, 0, 0);
      run(v, 170, () => { v.in.throttle = 1; const k = Math.min(1, 900 / (v.speed * v.speed + 1)); v.in.steer = (0.1 * v.p.z + 1.2 * wrap(heading(v))) * k; });
      check('setup', v.gear === 6 && v.speed * 2.237 > 300, { maxed_tall5th_mph: Math.round(v.speed * 2.237), gear: v.gear - 1, rpm: Math.round(v.rpm) }); }
    // studs on ice: more cornering grip than the gravel tyre (skidpad-like: steady circle speed reached)
    const iceGrip = tyre => { const v = synth('ice'); SETUP.applySetup(v, { ...SETUP.defaultSetup(), tyre }, none); return v.tyreMu('ice', v.wheels[0]); };
    check('setup', iceGrip('snowStuds') > iceGrip('gravelSoft') * 1.8, { iceMu_studs: +iceGrip('snowStuds').toFixed(3), iceMu_gravel: +iceGrip('gravelSoft').toFixed(3) });
    // compounds set the stage car's tyre model, with per-surface trade-offs (garage Setup / Tyres tabs)
    const mu = (tyre, surf, pressure = 2.0) => { const v = synth(surf); SETUP.applySetup(v, { ...SETUP.defaultSetup(), tyre, pressure }, none); return v.tyreMu(surf, v.wheels[0]); };
    const slickGravel = mu('tarmacSoft', 'gravel') / mu('gravelSoft', 'gravel'), studsTarmac = mu('snowStuds', 'asphalt') / mu('tarmacSoft', 'asphalt'), mudMud = mu('mud', 'mud') / mu('gravelSoft', 'mud');
    const softTar = mu('tarmacSoft', 'asphalt') / mu('tarmacHard', 'asphalt'), lowP = mu('gravelSoft', 'gravel', 1.6) / mu('gravelSoft', 'gravel', 2.4);
    check('setup', slickGravel < 0.72 && studsTarmac < 0.65 && mudMud > 1.1 && softTar > 1.05 && lowP > 1.03, { slickOnGravel: +slickGravel.toFixed(2), studsOnTarmac: +studsTarmac.toFixed(2), mudOnMud: +mudMud.toFixed(2), softVsHardTarmac: +softTar.toFixed(2), lowVsHighPressureGravel: +lowP.toFixed(2) });
    // a saved garage (tyre and pressure) loads back and the crew's 'auto' follows the forecast
    { const mem = new Map(), store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
      SETUP.getGarage(store); SETUP.setSetup({ tyre: 'mud', pressure: 1.7 }); const saved = mem.get('rally.garage.v1');
      const mem2 = new Map([['rally.garage.v1', saved]]), g2 = SETUP.getGarage({ getItem: k => mem2.get(k) ?? null, setItem: (k, v) => mem2.set(k, v) });
      const autoSnow = SETUP.autoCompound('gravel', SETUP.forecast(makeWorld({ seed: 1977, biome: 'forest', weather: 'snow' })).water, SETUP.forecast(makeWorld({ seed: 1977, biome: 'forest', weather: 'snow' })).snow);
      const autoRain = SETUP.autoCompound('asphalt', SETUP.forecast(makeWorld({ seed: 1977, biome: 'tarmac', weather: 'rain' })).water, 0);
      check('setup', g2.setup.tyre === 'mud' && Math.abs(g2.setup.pressure - 1.7) < 1e-6 && autoSnow === 'snowStuds' && autoRain === 'wet', { loaded: g2.setup.tyre + ' ' + g2.setup.pressure, autoSnowOnGravel: autoSnow, autoRainOnTarmac: autoRain }); }
    // brake bias forward / back: the locking axle changes (front locks first at high bias)
    const lockFirst = bias => { const v = synth('asphalt'); SETUP.applySetup(v, { ...SETUP.defaultSetup(), brakeBias: bias }, none); v.place(0, 0, 0); v.v.set(25, 0, 0); for (const w of v.wheels) w.omega = 25 / v.C.wheelR; let who = ''; run(v, 3, () => { v.in.brake = 0.7; for (const w of v.wheels) if (!who && w.omega < 1 && v.speed > 5) who = w.front ? 'front' : 'rear'; if (who) return false; }); return who; };
    check('setup', lockFirst(80) === 'front' && lockFirst(55) === 'rear', { bias80_locks: lockFirst(80), bias55_locks: lockFirst(55) });
  },
  money() {
    const mem = new Map(), store = { getItem: k => mem.get(k) ?? null, setItem: (k, x) => mem.set(k, x) };
    SETUP.getGarage(store); SETUP.resetGarage();
    const w = makeWorld({ seed: 1977, biome: 'forest', stageKm: 8 }), r = buildRoad(w), par = SETUP.parTime(r);
    const good = SETUP.prize({ finished: true, time: par * 0.97, par, km: r.L / 1000, resets: 0, damage: { front: 0, rear: 0, left: 0, right: 0, engine: 0 } });
    const messy = SETUP.prize({ finished: true, time: par * 1.15, par, km: r.L / 1000, resets: 2, damage: { front: 0.4, rear: 0, left: 0.2, right: 0, engine: 0.2 } });
    const dnf = SETUP.prize({ finished: false, km: r.L / 1000 });
    const nx = SETUP.nextTier('engine'), b0 = SETUP.buy('engine');
    const a = SETUP.award({ finished: true, time: par, par, km: r.L / 1000, resets: 0, damage: { front: 0.3, rear: 0, left: 0, right: 0, engine: 0 } });
    const rep = SETUP.repair(), b1 = SETUP.buy('engine');
    const reload = JSON.parse(mem.get('rally.garage.v1'));
    check('money', good.earned > messy.earned * 1.8 && dnf.earned < good.earned * 0.1 && messy.repair > 0 && !b0.ok && b1.ok && rep.ok && reload.owned.engine === 1,
      { par_s: Math.round(par), km: +(r.L / 1000).toFixed(1), clean: good.earned, messy: messy.earned, messyRepair: messy.repair, dnf: dnf.earned, engineStage1: nx.price, afterAward: a.money, repair: rep.cost, bought: b1.ok, saved: reload.money });
  },
};
const names = process.argv.slice(2).filter(a => SUITES[a]);
for (const n of names.length ? names : Object.keys(SUITES)) SUITES[n]();
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
