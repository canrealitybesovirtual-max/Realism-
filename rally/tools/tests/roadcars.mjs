// The interstate's road cars on a flat road: acceleration, top speed, braking, cornering grip and calm at speed, against the real cars' figures.
import { CAR, Vehicle, useCar } from '../../src/car/vehicle.js';
import { applySetup } from '../../src/car/setup.js';
import { makeWorld } from '../../src/gen/world.js';
const world = makeWorld({ seed: '1', biome: 'interstate', weather: 'clear', stageKm: 2 }), ground = { height: () => 0, surf: () => 'asphalt' };
let bad = 0; const ok = (n, v, a, b, u) => { const g = v >= a && v <= b; bad += !g; console.log(g ? 'ok  ' : 'FAIL', n, v.toFixed(2), u, `[${a}..${b}]`); };
const REAL = { saloon97: { acc: [6.3, 8.2], q: [150, 215], brake: [33, 46], lat: [.75, 1.0], top: [215, 260] }, patrol04: { acc: [8, 10.5], q: [130, 190], brake: [33, 46], lat: [.72, 1.0], top: [180, 225] } };
for (const id of Object.keys(REAL)) {
  const S = useCar(id), R = REAL[id], mk = () => { const v = new Vehicle(world, null, null, S.drive, { ground }); console.assert(v.C.mass === CAR.mass); const p = applySetup(v, undefined, undefined, { place: false }); v.place(0, 0, 0); if (mk.first) console.log(id, JSON.stringify(p)); mk.first = 0; return v; }; mk.first = 1;
  const run = (v, s, f) => { for (let t = 0; t < s; t += 1 / 60) { if (f?.(t, v)) return t; v.update(1 / 60); } return s; }, I = (v, o) => Object.assign(v.in, { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 1 }, o);
  let v = mk(); run(v, 2); console.log('  idle: speed', v.speed.toFixed(2), 'rpm', v.rpm.toFixed(0), 'cog', v.p.y.toFixed(3), 'strut', v.wheels.map(w => w.L.toFixed(3)).join(' '));
  I(v, { throttle: 1 }); const gears = []; let g0 = v.gear; ok('0-100 km/h', run(v, 30, (t, c) => { if (c.gear !== g0) { gears.push(`${c.gear - 1}@${(c.speed * 3.6).toFixed(0)}`); g0 = c.gear; } return c.speed > 27.78; }), ...R.acc, 's'); console.log('  shifts', gears.join(' '));
  run(v, 90); ok('top speed', v.speed * 3.6, ...R.top, 'km/h');
  v = mk(); I(v, { throttle: 1 }); run(v, 40, (t, c) => c.speed > 27.78); const x0 = v.p.clone(); I(v, { brake: 1 }); run(v, 12, (t, c) => c.speed < .3); ok('100-0 km/h', v.p.distanceTo(x0), ...R.brake, 'm');
  v = mk(); I(v, { throttle: 1 }); run(v, 40, (t, c) => c.speed > 22); let best = 0, roll = 0; run(v, 14, (t, c) => { I(c, { throttle: c.speed < 22 ? .5 : .1, steer: Math.min(1, t / 12) }); const a = Math.abs(c.w.y * c.speed) / 9.81; if (t > 2 && a > best) { best = a; roll = Math.asin(c.q.x * c.q.y * 2 + c.q.z * c.q.w * 2) * 57.3; } }); ok('cornering', best, ...R.lat, 'g'); ok('roll there', Math.abs(roll), 2, 8, 'deg');
  v = mk(); I(v, { throttle: 1 }); run(v, 40, (t, c) => c.speed > 30); run(v, 20, (t, c) => { I(c, { throttle: c.speed < 31.3 ? .35 : .15 }); }); ok('cruise 113 km/h, revs', v.rpm, 1600, 2700, 'rpm'); ok('drift off line', Math.abs(v.p.x) < Math.abs(v.p.z) ? Math.abs(v.p.x) : Math.abs(v.p.z), 0, 2, 'm');
}
useCar('fabia'); console.log('back to the rally car:', CAR.mass, CAR.gears.length); if (CAR.mass !== 1390) bad++;
process.exit(bad ? 1 : 0);
