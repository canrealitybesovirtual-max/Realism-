// Jump ballistics and sim-time pacing for src/car/vehicle.js. Node only, deterministic. Run from rally/:
//   node tools/tests/jump.mjs              all
//   node tools/tests/jump.mjs ramp pace    only these
// ramp: a straight launch ramp (angle th, smooth run-in) ending in a sharp lip over a pit. Off the lip
//   the CoG must fly the ballistic path of the ramp: apex h = (v sin th)^2 / 2g above its lip height and
//   time back to that height t = 2 v sin th / g, both within 5 % (g = the sim's own gravity). Extra
//   height is the suspension kicking the body up at the lip (spring energy, too little rebound damping).
// pace: frames of 36, 72 and 90 fps (steady, and with missed-vsync jitter) into Vehicle.update: the
//   simulated time must equal the wall time (no slow motion when the frame rate drops).
import { makeWorld } from '../../src/gen/world.js';
import { Vehicle, GRAV, STEP } from '../../src/car/vehicle.js';

const FR = 1 / 72, KMH = 3.6;
const W0 = makeWorld({ seed: 1977, biome: 'forest', weather: 'clear' });
const heading = v => { const f = v.forward; return Math.atan2(f.z, f.x); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const holdLine = v => Math.max(-1, Math.min(1, 0.12 * v.p.z + 1.6 * wrap(heading(v)) + 0.25 * v.w.y));
let fails = 0;
const check = (suite, ok, info) => { if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${suite}  ${JSON.stringify(info)}`); };

// Ramp along +x: flat to x0, circular run-in of radius Rin up to angle th, straight to the lip at xl,
// then a 30 m deep pit (nothing to land on during the measurement).
function ramp(th, len = 14, Rin = 30, x0 = 100) {
  const xa = x0 + Rin * Math.sin(th), ya = Rin * (1 - Math.cos(th)), xl = xa + len * Math.cos(th), yl = ya + len * Math.sin(th);
  return { xl, yl, ground: { surf: () => 'gravel', height: x => x < x0 ? 0 : x < xa ? Rin - Math.sqrt(Rin * Rin - (x - x0) ** 2) : x <= xl ? ya + (x - xa) * Math.tan(th) : -30 } };
}

const SUITES = {
  ramp() {
    for (const deg of [8, 12, 16]) for (const kmh of [60, 90, 120]) {
      const th = deg / 57.2958, R = ramp(th), v = new Vehicle(W0, null, null, 'awd', { ground: R.ground }); v.place(-250, 0, 0);
      let st = 0, vLip = 0, y0 = 0, t0 = 0, apex = -1e9, tBack = 0, vy0 = 0, vh0 = 0, w0 = 0;
      for (let i = 0; i < 72 * 60 && st < 3; i++) {
        const k = v.speed * KMH; v.in.steer = holdLine(v);
        // hold the speed up to the run-in, then a light throttle up the ramp: v at the lip is measured
        if (v.p.x < R.xl - 60) { v.in.throttle = k < kmh ? 1 : 0; v.in.brake = k > kmh + 2 ? 0.3 : 0; } else { v.in.throttle = 0.35; v.in.brake = 0; }
        const yPrev = v.p.y;
        if (st === 0 && v.p.x < R.xl) vLip = Math.hypot(v.v.x, v.v.y);   // speed along the ramp just before the lip
        // step by step from the lip on, so takeoff (last wheel off) is caught to 1/240 s
        if (v.p.x > R.xl - 4 && st < 2) { for (let j = 0; j < 3 && st < 2; j++) { v.step(STEP);
          if (st === 0 && v.p.x > R.xl && v.contacts === 0) { st = 1; t0 = v.time; y0 = v.p.y; vy0 = v.v.y; vh0 = v.v.x; w0 = v.w.length(); apex = v.p.y; }
          else if (st === 1) { apex = Math.max(apex, v.p.y); if (v.p.y < y0) { tBack = v.time - t0; st = 2; } } } }
        else { v.update(FR); if (st === 2 && v.p.y < y0 - 25) st = 3; }
        if (v.time > 60) break;
      }
      // reference 1: ballistic from the takeoff state (no floating in the air); reference 2: the ramp's own
      // ballistic (v sin th): takeoff vertical speed above it is the suspension kicking the body up at the lip
      const hB = vy0 * vy0 / (2 * GRAV), tB = 2 * vy0 / GRAV, h = apex - y0, eh = h / hB - 1, et = tBack / tB - 1;
      const vyR = vLip * Math.sin(th), kick = vy0 / vyR - 1, hR = vyR * vyR / (2 * GRAV);
      check('ramp', st >= 2 && Math.abs(eh) <= 0.05 && Math.abs(et) <= 0.05 && kick <= 0.05,
        { deg, lip_kmh: +(vLip * KMH).toFixed(1), apex_m: +h.toFixed(3), ballistic_m: +hB.toFixed(3), apexErr: (eh * 100).toFixed(1) + '%', air_s: +tBack.toFixed(3), ballistic_s: +tB.toFixed(3), airErr: (et * 100).toFixed(1) + '%',
          rampApex_m: +hR.toFixed(3), vyTakeoff: +vy0.toFixed(2), vyRamp: +vyR.toFixed(2), lipKick: (kick * 100).toFixed(1) + '%', spin_rad_s: +w0.toFixed(2) });
    }
  },
  pace() {
    // frame patterns: steady, and a headset missing vsync (one frame in four takes one or two extra intervals)
    for (const fps of [36, 72, 90]) for (const jitter of [false, true]) {
      const v = new Vehicle(W0, null, null, 'awd', { ground: { height: () => 0, surf: () => 'gravel' } }); v.place(0, 0, 0);
      const T0 = 1 / fps; let wall = 0, i = 0;
      while (wall < 20) {
        const dt = jitter ? T0 * (i % 4 === 3 ? 1 + (i % 8 === 7 ? 2 : 1) : 1) : T0; i++;
        v.in.throttle = 1; v.in.steer = holdLine(v); v.update(dt); wall += dt;
      }
      const lag = wall - v.time;   // only the sub-step remainder may be outstanding
      check('pace', lag >= -1e-9 && lag < STEP + 1e-9, { fps, jitter, wall_s: +wall.toFixed(3), sim_s: +v.time.toFixed(3), ratio: +(v.time / wall).toFixed(4) });
    }
    // a genuine stall (0.5 s) is dropped, not replayed: one frame never simulates more than 0.1 s
    const v = new Vehicle(W0, null, null, 'awd', { ground: { height: () => 0, surf: () => 'gravel' } }); v.place(0, 0, 0);
    const t0 = v.time; v.update(0.5);
    check('pace', v.time - t0 <= 0.1 + 1e-9, { stall_s: 0.5, simulated_s: +(v.time - t0).toFixed(4) });
  },
};

const want = process.argv.slice(2).filter(a => SUITES[a]);
for (const [name, fn] of Object.entries(SUITES)) if (!want.length || want.includes(name)) fn();
console.log(fails ? `${fails} check(s) failed` : 'all checks ok');
process.exit(fails ? 1 : 0);
