// Rally car dynamics at a fixed 240 Hz; tyres, wheels and drivetrain sub-stepped at 960 Hz.
// Body: 6-DOF rigid body. Wheels: raycast suspension (spring, two-rate damper, progressive bump
// stops, then the tyre carcass and the rim, so a wheel never sinks into the ground on a hard
// landing; anti-roll bars) on the analytic ground (D-3), read through a 0.5 m bilinear height
// cache. Tyres: Pacejka magic formula per surface, load sensitivity, combined slip, transient
// slip as carcass deflection (a spring at standstill, a relaxation length when rolling: no creep
// on slopes, no jitter at rest) with low-speed damping. Drivetrain: restricted 1.6 turbo torque
// curve, rev limiter, engine braking, auto clutch (launch slip, opens when crawling), 5-speed
// sequential (auto or manual), AWD with a stiff centre coupling that the handbrake disconnects,
// plated LSDs, RWD / FWD. Collisions: body hull points vs ground (rollovers, scrapes), body
// footprint vs trees / rocks (impulses), breakable roadside props, damage.
// Each car runs on its own copy of CAR / TUNE (veh.C, veh.U): src/car/setup.js writes the player's
// tuning and upgrades into them and calls configure(). Driver aids (traction control, ABS,
// stability, timed corner braking, auto clutch) live in src/car/assists.js and act inside step().
// step() and collideBody() allocate nothing (no Math.hypot either: V8 boxes its result).
import * as THREE from 'three';
import { height } from '../gen/terrain.js';
import { nearest, at, DS } from '../gen/road.js';
import { deckAt, netNearest, riverAt } from '../gen/highway.js';
import { BIOMES, WEATHER } from '../gen/world.js';
import { Assists } from './assists.js';
import { ROAD } from './specs.js';
import { conditions, stateAt, racingLine, surfaceGrip, puddleAt, gripFactors, describe, SNOW_MU } from './grip.js';

// Surface tyre parameters: mu = peak lateral grip, mx = longitudinal / lateral grip (loose
// surfaces pile up in front of a braking or driving tyre), long B/C/E, lat B/C/E, rolling
// resistance, loose-surface drag, relaxation lengths (m): longitudinal sx, lateral sy.
// bite: extra longitudinal grip while braking (owner: shorter stops; a braking tyre digs into loose
// surfaces and builds a wedge of material in front of it).
// Lateral curves (By / Cy / Ey): tarmac peaks early (about 8 deg) and falls off; loose surfaces build side force
// slowly as the tread digs in and keep it to large slip angles, the broad plateau rally drivers slide on
// (measured: a WRC car on gravel about 12 deg, dirt 16 deg, loose snow 13-18 deg; loose stone 0.56 / 0.81 / 0.96
// / 1.00 of its peak at 5 / 10 / 20 / 30 deg and level to about 40 deg). Here gravel is 0.60 / 0.90 / 1.00 / 0.98
// at 5 / 10 / 20 / 30 deg, peak about 20 deg, 0.95 at 40 deg (tools/tests/handling.mjs curves).
export const TYRE = {
  asphalt: { mu: 1.17, mx: 1.0, bite: 1.06, Bx: 14, Cx: 1.5, Ex: 0.1, By: 12, Cy: 1.45, Ey: -0.2, roll: 0.013, plough: 0, sx: 0.16, sy: 0.38 },
  gravel:  { mu: 0.73, mx: 1.08, bite: 1.2, Bx: 7.5, Cx: 1.45, Ex: -0.6, By: 5.8, Cy: 1.34, Ey: -0.3, roll: 0.025, plough: 0.08, sx: 0.24, sy: 0.5 },
  mud:     { mu: 0.49, mx: 1.06, bite: 1.22, Bx: 6, Cx: 1.4, Ex: -0.8, By: 4.6, Cy: 1.3, Ey: -0.65, roll: 0.045, plough: 0.14, sx: 0.28, sy: 0.55 },
  snow:    { mu: 0.405, mx: 1.1, bite: 1.18, Bx: 6.5, Cx: 1.4, Ex: -0.6, By: 6, Cy: 1.34, Ey: -0.3, roll: 0.03, plough: 0.07, sx: 0.26, sy: 0.52 },
  ice:     { mu: 0.24, mx: 1.0, bite: 1.08, Bx: 10, Cx: 1.6, Ex: 0.2, By: 9, Cy: 1.5, Ey: 0, roll: 0.012, plough: 0, sx: 0.2, sy: 0.42 },
  sand:    { mu: 0.55, mx: 1.1, bite: 1.22, Bx: 5.5, Cx: 1.4, Ex: -0.9, By: 4.4, Cy: 1.28, Ey: -0.8, roll: 0.055, plough: 0.16, sx: 0.3, sy: 0.6 },
  grass:   { mu: 0.52, mx: 1.05, bite: 1.18, Bx: 6.5, Cx: 1.4, Ex: -0.6, By: 5.2, Cy: 1.32, Ey: -0.4, roll: 0.035, plough: 0.1, sx: 0.26, sy: 0.52 },
};
const SURFNAME = ['gravel', 'asphalt', 'mud', 'snow', 'ice', 'sand'];
// Restricted 1.6 turbo (R5 class): about 420 Nm plateau to 4750 rpm, about 205 kW to 6500 rpm, falling after (the tail past 8000 is for
// the raised limiters of the engine and ECU upgrades).
const TORQUE = [[0, 140], [1000, 210], [2000, 330], [2500, 395], [3000, 420], [4750, 420], [5500, 356], [6000, 326], [6500, 301], [7000, 265], [7500, 225], [8000, 150], [8500, 95], [9200, 0]];
const torqueAt = rpm => { for (let i = 1; i < TORQUE.length; i++) if (rpm <= TORQUE[i][0]) { const a = TORQUE[i - 1], b = TORQUE[i]; return a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0]); } return 0; };
const RPM = 60 / (2 * Math.PI);

export const CAR = {
  mass: 1390, I: new THREE.Vector3(2350, 2100, 640),      // with crew; pitch (x, left axis), yaw (y), roll (z, forward axis)
  // geometry measured from the car model (assets/cars/fabia.json, tools/build_cars.mjs): wheelbase 2.477, track 1.575,
  // tyre radius 0.321 (the real Fabia R5: 2.478 m wheelbase); the cog keeps the tuned 45 / 55 split along the wheelbase
  // springs, anti-roll bars x 1.17 and dampers x 1.08 for g = 11.5 (were 34 / 30 N/mm, 9 / 6.5 N/mm, 2800 / 4300 N s/m at 9.81):
  // the same static sag and bump travel (static load grows with g), the same damping ratio
  cogH: 0.5, wheelR: 0.321, wheelI: 1.15, track: 1.575, front: 1.12, rear: 1.357,
  Lmax: 0.40, Lmin: 0.16, k: [40000, 40000, 35000, 35000], cB: [3000, 3000], cR: [4700, 4700], bump: 220000, arb: [10500, 7500],
  maxSteer: 0.56, brakeT: 3400, brakeBias: 0.72, handbrakeT: 3600,
  // ratios with the long 2.2 final drive (owner: 5th reaches the cut at the drag-limited top speed): 1st runs out near
  // 95 km/h, the steps close up toward 5th (1.48 1.41 1.39 1.35), so a full-throttle shift
  // near the cut lands at 4950-5450 rpm, just past the torque plateau; reverse reaches about 95 km/h
  gears: [-4.3, 0, 4.3, 2.9, 2.05, 1.48, 1.1], final: 2.2, Ie: 0.17, clutchT: 650, conv: 1,   // conv: a torque converter's gain at stall (1: a plain clutch)
  CdA: 0.18, ClA: 0.35,   // CdA (m^2): owner choice, far below a real R5 (about 0.78): about 235 mph stock at the rev cut in top gear, 300+ fully upgraded
  box: new THREE.Vector3(0.91, 0.72, 2.0), boxY: 0.42, boxZ: 0,   // body half extents (model: 1.82 x 3.99 m)
  // Setup and upgrade terms (src/car/setup.js). The defaults are the stock car, identical to the tuned
  // baseline: rideH raises the body on its wheels (m); toe per axle (rad, + = toe-in); gripY / gripX
  // per axle scale lateral / longitudinal tyre grip (camber, pressure); tyreWear / tyreHeat per axle;
  // split = AWD front torque share; torqueK scales the engine; turboGain = extra top-end torque of a
  // bigger turbo, turboLag its spool time (s), als = anti-lag (keeps it spooled off throttle);
  // shiftT = sequential shift cut (s); engineLoss = torque lost per unit of engine damage; dmgBody /
  // dmgUnder / dmgEngine scale the damage taken (cage, underbody guard, radiator / reliability).
  rideH: 0, toe: [0, 0], gripY: [1, 1], gripX: [1, 1], tyreWear: [1, 1], tyreHeat: [1, 1],
  split: 0.5, torqueK: 1, turboGain: 0, turboLag: 0, als: 0, shiftT: 0.07, engineLoss: 0.5, dmgBody: 1, dmgUnder: 1, dmgEngine: 1,
  brakeM: 1,   // heat the discs hold, x the stock ones (bigger discs: the brakes upgrade)
};
// A car's own copy of CAR (arrays and vectors copied, so setups never touch the shared defaults).
export function carParams(base = CAR) {
  const c = { ...base };
  for (const k of Object.keys(c)) { const v = c[k]; if (Array.isArray(v)) c[k] = v.slice(); else if (v?.isVector3) c[k] = v.clone(); }
  return c;
}
// Tuning that does not depend on the body shape (tyre carcass, bump stops, drivetrain logic).
export const TUNE = {
  sub: 4,                                   // tyre / wheel / drivetrain sub-steps per 240 Hz step
  tyreK: 260000, tyreC: 1800, tyreMax: 0.085, rimK: 3e6, fzMax: 9e4,   // carcass radial spring, rim beyond tyreMax
  bumpLen: 0.05, bumpK1: 40000, bumpK3: 1.6e8,                         // progressive bump stop over the last 5 cm
  // digressive dampers (rally: high low-speed damping holds the body, the high-speed blow-off lets the wheel
  // follow ruts and stones): above dKnee (m/s) the slope falls to dHiB (bump) / dHiR (rebound) of the low-speed
  // rate. A linear rebound pulled harder than the spring over every stone, so the tyre lost all its load.
  dKnee: 0.3, dHiB: 0.7, dHiR: 0.45,
  trailP: 0.035, trailM: 0.018,                                         // self-aligning torque: pneumatic trail at zero slip, caster trail (m)
  vLow: 3, vSlide: 2, zLow: 0.8, kMax: 1.1, aMax: 1.1, loadCap: 3.5,              // low-speed tyre damping below vLow (m/s), slip caps
  idle: 950, revCut: 7600, upRpm: 6500, downRpm: 4400, partRpm: 5200, eta: 0.9, clutchCv: 25,
  biteLo: 1400, biteHi: 3000, biteW: 2100, startRpm: 4800,             // auto clutch: starts to bite at biteLo (feathered) .. biteHi (flat out), full biteW later; two-step limiter while held on the handbrake
  centreK: 300, centreCap: 1500, lsdPre: 120, lsdBias: 0.45, lsdK: 90,   // centre coupling; plated LSD (front)
  // brake discs: heat capacity front / rear (J/K, about 10 and 7 kg of steel), cooling (1/s, + per m/s of air), fade
  // from fade0 (deg C, pads glazing) to fade1, where fadeMax of the torque is gone
  discC: [4600, 3200], discCool: 0.002, discAir: 0.0002, fade0: 600, fade1: 1000, fadeMax: 0.4,
  // puddle: 0.5 x 1000 kg/m3 x Cd 0.7 x (tyre 0.2 m x 2 cm of water) = 1.4 N per (m/s)^2 a wheel, held from 27 m/s (planing)
  pudDrag: 1.4, pudV2: 730,
  lsdPreR: 120, lsdBiasR: 0.45,                                          // plated LSD (rear)
};
// The chosen car (CARS in carModel.js): its figures written over the tables above, in place, before anything reads them.
// carSpec(id): any car's { car, tune, drive, road } without choosing it (another player's car, the menu).
const STOCK = { car: carParams(), tune: { ...TUNE }, torque: TORQUE.slice() }, specs = new Map();
export function carSpec(id) {
  if (!specs.has(id)) { const R = ROAD[id], car = carParams(STOCK.car);
    if (R) for (const [k, v] of Object.entries(R.car)) car[k] = car[k]?.isVector3 ? new THREE.Vector3(...v) : v;
    specs.set(id, { car, tune: { ...STOCK.tune, ...R?.tune }, torque: R?.torque || STOCK.torque, drive: R?.drive || null, road: R ? { id, sound: R.sound } : null }); }
  return specs.get(id);
}
export let ROADCAR = null;   // the chosen car's { id, sound } if it is a road car
export function useCar(id) {
  const S = carSpec(id); Object.assign(CAR, carParams(S.car)); Object.assign(TUNE, S.tune); TORQUE.splice(0, TORQUE.length, ...S.torque); ROADCAR = S.road; return S;
}
// peaks of the engine: { nm, kw }
export const enginePeak = () => { let nm = 0, kw = 0; for (let r = 1000; r <= TUNE.revCut; r += 50) { const t = torqueAt(r); nm = Math.max(nm, t); kw = Math.max(kw, t * r / 9549); } return { nm, kw }; };
const g = 11.5, DT = 1 / 240; // owner: heavier than real 9.81 for a planted feel
export const GRAV = g, STEP = DT;   // tests (tools/tests/jump.mjs) measure against the sim's own gravity and step
const v3 = () => new THREE.Vector3();
const _q = new THREE.Quaternion();
const T = { up: v3(), fwd: v3(), left: v3(), hp: v3(), r: v3(), vc: v3(), f: v3(), tmp: v3(), F: v3(), Tq: v3(), w: v3(), Iw: v3(), n: v3(), wp: v3(), vp: v3(), ft: v3(), hn: v3(), hr: v3() };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
// tan of the peak slip angle of a lateral curve sin(C atan(s - E (s - atan s))), s = tan(alpha) By (cached on the table)
function peakTanA(S) {
  if (S._aPk) return S._aPk;
  const u = Math.tan(Math.PI / (2 * S.Cy)); let s = u;
  for (let i = 0; i < 30; i++) { const f = s - S.Ey * (s - Math.atan(s)) - u, d = 1 - S.Ey * (1 - 1 / (1 + s * s)); s -= f / d; }
  return (S._aPk = Math.max(0.03, s / S.By));
}
// slip ratio at the peak of the longitudinal curve (same solution, cached the same way)
function peakSlipK(S) {
  if (S._kPk) return S._kPk;
  const u = Math.tan(Math.PI / (2 * S.Cx)); let s = u;
  for (let i = 0; i < 20; i++) { const f = s - S.Ex * (s - Math.atan(s)) - u, d = 1 - S.Ex * (1 - 1 / (1 + s * s)); s -= f / d; }
  return (S._kPk = Math.max(0.05, s / S.Bx));
}
// anti-roll bar: load moves onto the more compressed wheel of an axle (arbF > 0 = the left wheel is the more
// extended one, so it loses load). The sign was inverted: the bars softened roll and stiffer bars rolled more.
const ARB_SIGN = [-1, 1, -1, 1];

// Ground heights on a 0.5 m grid, filled on demand (2-way set-associative, typed arrays, no
// allocation), sampled bilinearly. The full terrain query is ~6 us; the car needs ~30 per step.
class GroundCache {
  constructor(fn, step = 0.5, bits = 13) {
    this.fn = fn; this.h = step; this.inv = 1 / step; const n = 1 << bits; this.mask = n - 2;
    this.kx = new Int32Array(n).fill(-2147483648); this.kz = new Int32Array(n); this.v = new Float64Array(n); this.lru = new Uint8Array(n >> 1); this.misses = 0; this.y = 0.5;
  }
  node(ix, iz) {
    let hh = Math.imul(ix, 0x9E3779B1) ^ Math.imul(iz + 0x632BE5AB, 0x85EBCA77); hh ^= hh >>> 15; hh = Math.imul(hh, 0x2C1B3C6D); hh ^= hh >>> 12;
    const k = hh & this.mask, kx = this.kx, kz = this.kz;
    if (kx[k] === ix && kz[k] === iz) { this.lru[k >> 1] = 0; return this.v[k]; }
    if (kx[k + 1] === ix && kz[k + 1] === iz) { this.lru[k >> 1] = 1; return this.v[k + 1]; }
    const s = k + (this.lru[k >> 1] ^ 1);                       // replace the less recently used of the pair
    const y = this.fn(ix * this.h, iz * this.h); kx[s] = ix; kz[s] = iz; this.v[s] = y; this.lru[k >> 1] = s - k; this.misses++; return y;
  }
  height(x, z) {
    const fx = x * this.inv, fz = z * this.inv, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = this.node(ix, iz), b = this.node(ix + 1, iz), c = this.node(ix, iz + 1), d = this.node(ix + 1, iz + 1);
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }
  // Height (-> this.y) and unit normal (-> out) in one call: doubles passed to a non-inlined call
  // are boxed, so the hot loops make one call per point instead of two.
  sample(x, z, out) {
    const e = this.h; this.y = this.height(x, z);
    const hx = this.height(x + e, z) - this.height(x - e, z), hz = this.height(x, z + e) - this.height(x, z - e);
    const l = 1 / Math.sqrt(hx * hx + 4 * e * e + hz * hz); out.x = -hx * l; out.y = 2 * e * l; out.z = -hz * l;
  }
  // Unit normal by central differences one cell wide (continuous as the point moves).
  normal(x, z, out) {
    const e = this.h, hx = this.height(x + e, z) - this.height(x - e, z), hz = this.height(x, z + e) - this.height(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }
}

// An interstate's bridges are a second floor over the ground (src/gen/highway.js): the car stands on a deck when it is at its level.
class LayeredGround extends GroundCache {
  constructor(fn, step, road, at) { super(fn, step); this.road = road; this.at = at; }
  height(x, z) { const y = deckAt(this.road, x, z); return y === y && this.at.y > y - 2 ? y : super.height(x, z); }
}

// Breakable roadside props: obstacles with t >= 2 (chunk lists or veh.props). m = mass (kg),
// brk = impulse (N s) that snaps / launches it, soft = it squashes (hay bale) instead of a hard stop.
export const PROP = {
  post:  { t: 2, m: 4, brk: 40, r: 0.07, h: 1.1 },       // marker post (plastic / thin wood)
  arrow: { t: 3, m: 14, brk: 160, r: 0.35, h: 1.2 },     // stage arrow board on legs
  bale:  { t: 4, m: 300, brk: 2200, r: 0.6, h: 0.9, soft: 1 },   // round hay bale
  tape:  { t: 5, m: 1, brk: 5, r: 0.05, h: 1.0 },        // tape post
};

// a road of the network that is not the stage: no racing line on it
const road2 = (r, q) => r.net && q.i >= r.N;

export class Vehicle {
  // opts.ground: { height(x, z), surf?(x, z) -> TYRE key } replaces the stage terrain (tests).
  constructor(world, road, chunks, drive = 'awd', opts = {}) {
    this.world = world; this.road = road; this.chunks = chunks; this.drive = drive;
    const G = opts.ground;
    this.p = v3();
    this.gc = road?.net && !G ? new LayeredGround((x, z) => height(world, road, x, z), 0.5, road, this.p) : new GroundCache(G ? (x, z) => G.height(x, z) : (x, z) => height(world, road, x, z), opts.groundStep || 0.5);
    this.gsurf = G?.surf || null;
    this.q = new THREE.Quaternion(); this.v = v3(); this.w = v3();
    this.C = carParams(); this.U = { ...TUNE };
    this.tyreMod = null;   // tyre compound: { [surface]: { grip, wear, heat } } (src/car/setup.js), null = the baseline tyre
    this.wheels = [0, 1, 2, 3].map(i => ({ i, front: i < 2, left: i % 2 === 0, fz0: 0, Lst: 0, mount: v3(),
      L: 0, Lprev: 0, dist: 0, distPrev: 0, defl: 0, contact: false, omega: 0, angle: 0, spin: 0, ux: 0, uy: 0, uxP: 0, uyP: 0, kappa: 0, tanA: 0,
      fz: 0, fx: 0, fy: 0, vx: 0, vy: 0, D: 0, cdx: 0, cdy: 0, wLow: 0, S: TYRE.gravel, mx: 1, ax: 0, tb: 0, fxA: 0, fyA: 0,
      surf: 'gravel', gk: 1, layer: 0, puddle: 0, temp: 0.5, wear: 0, disc: 90, dk: 1, bend: 0, cp: v3(), n: v3(0, 1, 0), ef: v3(), el: v3(), r: v3(), slipV: 0, onRoad: true, info: {} }));
    this.assist = new Assists(); this.boost = 1; this.stalled = false; this.yawRate = 0; this.vLat = 0; this.tqMax = 0; this.thrIn = 0; this.brkIn = 0; this.hbIn = 0;
    this.configure();
    this.wheelT = new Float64Array(4);
    this.in = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 1 };
    this.steer = 0; this.rpm = TUNE.idle; this.omegaE = TUNE.idle / RPM; this.gear = 2; this.auto = true; this.shiftT = 0; this.clutch = 0; this.inRpm = 0; this.locked = false; this.cutT = 0;
    this.damage = { front: 0, rear: 0, left: 0, right: 0, engine: 0 }; this.impacts = []; this.acc = 0; this.ms = 0;
    this.speed = 0; this.s = 0; this.d = 0; this.roadHint = -1; this.offRoad = false; this.obst = []; this.low = []; this.props = []; this.breaks = []; this.onBreak = null; this.nc = 0; this.ncP = 1; this.hPen = 0;
    this.stuckT = 0; this.upsideT = 0; this.airT = 0; this.revT = 0; this.revOk = true; this.contacts = 0; this.stepN = 0; this.time = 0; this.dragK = 1; this.brakeFade = 0;
    this.stageT = 0; this.hold = false;   // stage clock of the road conditions; held (src/main.js) until the run starts, so waiting at the start neither soaks the road nor buries it in snow
     this._lastHit = -1;
    this._nq = {}; this._wq = {}; this._pts = null;
    this.weather = WEATHER[world.weather] || WEATHER.clear; this.biome = BIOMES[world.biome];
    // road conditions (src/car/grip.js): rain soaking in, snow settling (swept on the racing line), damp, cold.
    // condFix { water, snow } pins the state (tests, menus); lineFix pins the line factor off a road (0 on the line .. 1 off).
    this.cond = conditions(world); this.cst = stateAt(this.cond, 0); this.condFix = opts.condFix || null; this.lineFix = opts.lineFix ?? 1;
    this.line = road ? racingLine(road) : null; this.tAmb = clamp(0.35 + (this.cond.temp - 15) * 0.006, 0.2, 0.45); this._g = { k: 1, layer: 0 };   // tyres cool toward the air
    this.TY = {}; for (const k of Object.keys(TYRE)) this.TY[k] = { ...TYRE[k] };   // this car's tyre curves (wet gravel / mud: looser)
    this.updateConditions();
    if (road) this.resetTo(20); else this.place(0, 0, 0);
  }
  // Conditions at the current stage time: water film, snow cover; wet loose surfaces get a softer slip
  // curve (lower stiffness B: the peak comes later and the tyre slides more progressively).
  updateConditions() {
    const st = this.condFix ? Object.assign(this.cst, this.condFix) : stateAt(this.cond, this.stageT, this.cst), w = st.water;
    for (const k of ['gravel', 'mud', 'grass']) { const a = this.TY[k], b = TYRE[k], f = 1 - (k === 'gravel' ? 0.14 : 0.1) * w; a.Bx = b.Bx * f; a.By = b.By * f; a._aPk = a._kPk = 0; }   // peaks cached by vehicle / assists
    // the grip table the speed profile (autopilot, brake cue, timed braking) reads: replaced when it moves
    const gf = gripFactors(this.cond, st, this._gf || (this._gf = {}));
    let moved = !this.gripNow; if (!moved) for (const k in gf) if (Math.abs(gf[k] - this.gripNow[k]) > 0.025) { moved = true; break; }
    if (moved) this.gripNow = { ...gf };
  }
  // HUD line: the conditions and the grip under the wheels now (tyre and weather) against the dry standard
  // tyre on this surface, with a warning in standing water or off the swept line in snow.
  gripText() {
    let k = 0, n = 0, pud = 0, lay = 0;
    for (const wh of this.wheels) if (wh.contact) { k += this.tyreMu(wh.surf, wh) / TYRE[wh.surf].mu; n++; pud = Math.max(pud, wh.puddle); lay = Math.max(lay, wh.layer); }
    const g = n ? Math.round(k / n * 100) : 0;
    return `${describe(this.cond, this.cst)}${n ? ' · grip ' + g + '%' : ''}${this.brakeFade > 0.05 ? ' · BRAKES FADING' : pud > 0.3 ? ' · STANDING WATER' : lay > 0.6 ? ' · off line: loose snow' : ''}`;
  }
  // A new run: tyres and brakes from the service park, the road as it is at the start. (A reset to the road during a
  // run, place(), keeps all of it, and the damage.)
  fresh() {
    for (const wh of this.wheels) { wh.temp = 0.5; wh.wear = 0; wh.disc = 90; }
    this.stageT = 0; this.stepN = 0; this.updateConditions(); this.updateDamage();
  }
  // What each damaged zone does to the car (0..1, beyond the first tenth, which is only paint), called 4 x a second:
  //   front / rear  that axle's geometry is out (grip), torn bodywork (drag)
  //   left / right  bent arms on that side: its wheels toe out (the car pulls that way) and grip less
  //   engine        power (step(): engineLoss)
  updateDamage() {
    const D = this.damage, e = x => x > 0.1 ? (x - 0.1) / 0.9 : 0, f = e(D.front), b = e(D.rear), l = e(D.left), r = e(D.right);
    for (const wh of this.wheels) { const s = wh.left ? l : r;
      wh.dk = 1 - 0.1 * (wh.front ? f : b) - 0.12 * s; wh.bend = (wh.left ? 1 : -1) * (wh.front ? 0.025 : 0.006) * s * s; }
    this.dragK = 1 + 0.5 * f + 0.25 * b + 0.15 * (l + r);
  }
  // Static wheel geometry from this.C (call after changing mass, springs, travel or ride height):
  // static loads, static strut length, and the hardpoint height that rests the car's model ground
  // plane (y = -cogH) rideH above the ground.
  configure() {
    const C = this.C, wb = C.front + C.rear;
    for (const wh of this.wheels) {
      wh.fz0 = C.mass * g * (wh.front ? C.rear : C.front) / wb / 2;
      wh.Lst = clamp(C.Lmax - wh.fz0 / C.k[wh.i], C.Lmin + 0.03, C.Lmax);
      wh.mount.set((wh.left ? 1 : -1) * C.track / 2, C.wheelR - C.cogH + wh.Lst - C.rideH, wh.front ? C.front : -C.rear);
      wh.L = wh.Lprev = wh.dist = wh.distPrev = wh.Lst;
    }
    this._pts = null;   // hull points follow the body box
  }
  // Place on the road at stage distance s (m), lateral d (+ = road's left).
  resetTo(s, d = this.road?.net ? 0.95 : 0) {   // (interstate: the middle of the right lane)
    const r = this.road; if (!r) { this.place(s, d, 0); return; }
    const n = clamp(Math.floor(s / DS), 0, r.N - 2), h = r.heading[n];
    this.roadHint = n;
    this.place(r.x[n] - Math.sin(h) * d, r.z[n] + Math.cos(h) * d, h);
  }
  // Settle the car at (x, z) facing heading h (forward = (cos h, sin h)): pitch / roll fitted to the
  // ground under the four wheels, suspension at static compression, everything at rest.
  place(x, z, h) {
    const fx = Math.cos(h), fz = Math.sin(h), lx = Math.sin(h), lz = -Math.cos(h), W = this.wheels, gy = [0, 0, 0, 0];
    for (const wh of W) gy[wh.i] = this.gc.height(x + lx * wh.mount.x + fx * wh.mount.z, z + lz * wh.mount.x + fz * wh.mount.z);
    const C = this.C, pitch = Math.atan2((gy[0] + gy[1]) - (gy[2] + gy[3]), 2 * (C.front + C.rear));
    const roll = Math.atan2((gy[0] + gy[2]) - (gy[1] + gy[3]), 2 * C.track);
    this.q.setFromAxisAngle(T.n.set(0, 1, 0), Math.PI / 2 - h);
    this.q.multiply(_q.setFromAxisAngle(T.n.set(1, 0, 0), -pitch)).multiply(_q.setFromAxisAngle(T.n.set(0, 0, 1), roll));
    let y = 0; for (const wh of W) y += gy[wh.i] + C.wheelR + wh.Lst - T.hp.copy(wh.mount).applyQuaternion(this.q).y;
    this.p.set(x, y / 4, z);
    this.v.set(0, 0, 0); this.w.set(0, 0, 0);
    for (const wh of W) { wh.omega = 0; wh.ux = wh.uy = 0; wh.L = wh.Lprev = wh.dist = wh.distPrev = wh.Lst; wh.defl = 0; }
    this.gear = 2; this.omegaE = this.U.idle / RPM; this.rpm = this.U.idle; this.clutch = 0; this.locked = false; this.shiftT = 0; this.cutT = 0;
    this.acc = 0; this.stuckT = 0; this.upsideT = 0; this.airT = 0; this.steer = 0; this.stalled = false; this.boost = 1; this.revT = 0; this.revOk = true;
    this.assist.reset();
    this.updateStagePos();
  }
  get forward() { return T.fwd.set(0, 0, 1).applyQuaternion(this.q); }
  get up() { return T.up.set(0, 1, 0).applyQuaternion(this.q); }
  offSurface() { const b = this.world.biome; return b === 'snow' ? 'snow' : b === 'desert' ? 'sand' : b === 'mud' ? 'mud' : 'grass'; }
  // Surface under a wheel: road samples near the car's own leg (hinted search, ~0.2 us).
  // Also the weather's grip factor there (wh.gk, wh.layer: snow layer share, wh.puddle): racing line, puddles.
  surfaceAt(wh, x, z) {
    let line = this.lineFix, puddle = 0;
    if (this.gsurf) { wh.surf = this.gsurf(x, z); wh.onRoad = true; }
    else if (!this.road) { wh.surf = 'gravel'; wh.onRoad = true; }
    else {
      const q = this.roadNear(x, z, this._wq, 64);
      if (q.i < 0) { wh.onRoad = false; wh.surf = this.offSurface(); line = 1; }
      else {
        const r = this.road, hw = at(r.width, q.i, q.t) * 0.5;
        wh.onRoad = Math.abs(q.d) <= hw + 0.9; wh.surf = wh.onRoad ? SURFNAME[r.surf[q.i]] || 'gravel' : this.offSurface();
        // swept line: the two wheel tracks of the cars before (about +-0.8 m) and between them
        const dl = road2(r, q) ? 0 : q.d - this.line[q.i], x = dl < 0 ? -dl : dl; line = x < 1.1 ? 0 : x > 2.2 ? 1 : (x - 1.1) / 1.1;
        if (this.cond.puddles && wh.onRoad) {
          const a = Math.max(1, q.i - 3), b = Math.min((r.T || r.N) - 2, q.i + 3), dip = (r.y[a] + r.y[b]) * 0.5 - r.y[q.i];
          puddle = puddleAt(this.cond, this.cst, q.i, dl > 0 ? 1 : 0, Math.min(1, x / Math.max(1, hw)), dip);
        }
      }
    }
    const o = surfaceGrip(this.cond, this.cst, wh.surf, line, puddle, this.speed < 0 ? -this.speed : this.speed, this._g);
    wh.gk = o.k; wh.layer = o.layer; wh.puddle = puddle;
  }
  // nearest() with the hinted window searched inline (no closure: called 5x a step); same result.
  roadNear(x, z, out, reach) {
    const r = this.road, h = this.roadHint; if (r.net) return netNearest(r, x, z, out, reach, this.p.y);
    if (h >= 0) {
      let best = 1e18, bi = -1, bt = 0; const n0 = Math.max(0, h - 12), n1 = Math.min(r.N - 2, h + 12), X = r.x, Z = r.z;
      for (let n = n0; n <= n1; n++) {
        const ax = X[n], az = Z[n], ex = X[n + 1] - ax, ez = Z[n + 1] - az;
        let t = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez); t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + ex * t - x, pz = az + ez * t - z, dd = px * px + pz * pz;
        if (dd < best) { best = dd; bi = n; bt = t; }
      }
      if (best <= 64) {
        const ex = X[bi + 1] - X[bi], ez = Z[bi + 1] - Z[bi], len = Math.sqrt(ex * ex + ez * ez);
        out.i = bi; out.t = bt; out.s = (bi + bt) * DS; out.cx = X[bi] + ex * bt; out.cz = Z[bi] + ez * bt; out.dist = Math.sqrt(best);
        out.d = ((x - out.cx) * -ez + (z - out.cz) * ex) / len; return out;
      }
    }
    return nearest(r, x, z, out, reach, -1);
  }
  // Peak friction of a wheel: the surface's standard tyre x the weather there (src/car/grip.js) x the compound
  // (src/car/setup.js; a wet-weather tyre clears water), blended toward a snow layer with the compound's snow
  // grip (studs bite into it, slicks float on it); then the tyre temperature window and wear.
  tyreMu(s, wh) {
    const M = this.tyreMod, m = M?.[s];
    let mu = TYRE[s].mu * wh.gk * (m ? m.grip * (m.wetK ? 1 + m.wetK * this.cst.water : 1) : 1);
    if (wh.layer > 0) mu += (SNOW_MU * (M ? M.snow.grip : 1) - mu) * wh.layer;
    const tw = 1 - Math.abs(wh.temp - 0.6) * (s === 'asphalt' && wh.layer < 0.5 ? 0.18 : 0.06);
    return mu * tw * (1 - wh.wear * 0.15);
  }
  // Sim time follows wall time: every frame up to maxFrame (s) is simulated in full, so a slow or uneven
  // frame rate (Quest at 36 Hz, a 42 ms frame after a missed vsync) never runs the car in slow motion.
  // Only a genuine stall (tab hidden, GC, streaming hitch > maxFrame) drops the excess. A capped step
  // count (it was 8 = 33 ms in solo) lost time on every frame longer than the cap: the car floated.
  update(dt, maxFrame = 0.1) {
    const t0 = performance.now();
    this.acc += Math.min(Math.max(dt, 0), maxFrame);
    while (this.acc >= DT) { this.step(DT); this.acc -= DT; }
    this.ms = this.ms * 0.9 + (performance.now() - t0) * 0.1;
  }
  step(dt) {
    const C = this.C, U = this.U, I = this.in, W = this.wheels, R = C.wheelR, gc = this.gc, A = this.assist;
    this.stepN++; this.time += dt; if (!this.hold) this.stageT += dt;
    if ((this.stepN & 63) === 0) { this.updateDamage(); if (this.cond.rain || this.cond.snowfall || this.condFix) this.updateConditions(); }   // 4 Hz
    const up = T.up.set(0, 1, 0).applyQuaternion(this.q), fwd = T.fwd.set(0, 0, 1).applyQuaternion(this.q), left = T.left.set(1, 0, 0).applyQuaternion(this.q);
    const F = T.F.set(0, -g * C.mass, 0), Tq = T.Tq.set(0, 0, 0);
    // ---- steering: rate-limited, less lock at speed
    const sp = this.v.dot(fwd); this.speed = sp;
    const wb = C.front + C.rear;
    this.yawRate = this.w.x * up.x + this.w.y * up.y + this.w.z * up.z;
    this.vLat = this.v.x * left.x + this.v.y * left.y + this.v.z * left.z;
    // the lock taken away at speed (stability) comes back for counter-steer (toward the slide) as the car slides:
    // catching a slide needs it all
    const asp = sp < 0 ? -sp : sp, beta = asp > 3 ? Math.atan2(this.vLat, asp) : 0, ab = beta < 0 ? -beta : beta;
    // (not for direct steering: the VR wheel maps its rim 1:1 onto the road wheels through the same speed factor,
    // src/xr/wheel.js speedFactor)
    const slideK = I.direct || I.steer * this.vLat <= 0 ? 0 : sstep(0.1, 0.3, ab);
    // (I.steerAt: the stick / keyboard's own speed-sensitive factor, src/input.js; 1 for a wheel and the autopilot)
    const at = 1 - (1 - (I.steerAt ?? 1)) * (1 - slideK);
    let target = clamp(I.steer, -1, 1) * at * C.maxSteer * (1 - Math.min(0.45, asp / 90) * (1 - slideK));
    // counter-steer assist (pads and sticks; src/car/assists.js level): adds the angle that points the front
    // wheels along the front axle's path (what self-aligning torque does to a free wheel) once the tail is out
    if (A.cs && !I.direct && sp > 4) {
      const tail = this.vLat * this.yawRate < 0 || ab > 0.35 ? sstep(A.csA[0], A.csA[1], ab) : 0;   // tail out (normal cornering: 2-8 deg)
      if (tail > 0) target = clamp(target + tail * Math.atan2(this.vLat + this.yawRate * C.front, asp), -C.maxSteer, C.maxSteer);
    }
    this.steer += clamp(target - this.steer, -dt * 2.6, dt * 2.6);
    // Ackermann
    if (Math.abs(this.steer) > 1e-4) { const Rt = wb / Math.tan(Math.abs(this.steer)), s = Math.sign(this.steer);
      const inner = Math.atan(wb / (Rt - C.track / 2)), outer = Math.atan(wb / (Rt + C.track / 2));
      W[0].angle = s * (s > 0 ? inner : outer); W[1].angle = s * (s > 0 ? outer : inner);
    } else W[0].angle = W[1].angle = 0;
    // static toe (+ = toe-in: each wheel turned toward the centreline; + angle = left)
    W[0].angle -= C.toe[0]; W[1].angle += C.toe[0]; W[2].angle = -C.toe[1]; W[3].angle = C.toe[1];
    for (let wi = 0; wi < 4; wi++) W[wi].angle += W[wi].bend;   // bent suspension
    // ---- suspension geometry: wheel disc against the local ground plane along the strut axis
    let contacts = 0;
    for (let wi = 0; wi < 4; wi++) { const wh = W[wi];
      const hp = T.hp.copy(wh.mount).applyQuaternion(this.q).add(this.p);
      gc.sample(hp.x, hp.z, wh.n); const gy = this.low.length ? gc.y + this.lowBump(hp.x, hp.z, gc.y) : gc.y, n = wh.n, nu = n.x * up.x + n.y * up.y + n.z * up.z;
      wh.Lprev = wh.L; wh.distPrev = wh.dist;
      if (nu < 0.35 || up.y < 0.3) { wh.dist = C.Lmax + 1; wh.L = C.Lmax; wh.contact = false; wh.defl = 0; continue; }   // on its side / roof
      const dist = (n.y * (hp.y - gy) - R) / nu;
      wh.dist = dist; wh.L = clamp(dist, C.Lmin, C.Lmax); wh.defl = Math.max(0, C.Lmin - dist);
      wh.contact = dist < C.Lmax;
      if (wh.contact) { contacts++; this.surfaceAt(wh, hp.x, hp.z); }
    }
    this.contacts = contacts;
    // anti-roll: difference of compression per axle
    const arbF = (W[0].L - W[1].L) * C.arb[0], arbR = (W[2].L - W[3].L) * C.arb[1];
    // ---- normal loads, contact frames and contact velocities (held over the sub-steps)
    for (let wi = 0; wi < 4; wi++) { const wh = W[wi];
      let Fs = 0;
      if (wh.contact) {
        const x = C.Lmax - wh.L, vS = (wh.Lprev - wh.L) / dt;          // compression, compression speed
        const cd = (vS > 0 ? C.cB : C.cR)[wh.front ? 0 : 1], av = vS < 0 ? -vS : vS;
        const Fd = av <= U.dKnee ? cd * vS : (vS > 0 ? 1 : -1) * cd * (U.dKnee + (vS > 0 ? U.dHiB : U.dHiR) * (av - U.dKnee));
        Fs = C.k[wh.i] * x + Fd + (wh.front ? arbF : arbR) * ARB_SIGN[wh.i];
        const xb = C.Lmin + U.bumpLen - wh.L; if (xb > 0) Fs += U.bumpK1 * xb + U.bumpK3 * xb * xb * xb;
        if (wh.defl > 0) {                                               // at the stop: the tyre carcass, then the rim
          const dv = (wh.distPrev - wh.dist) / dt;
          Fs += U.tyreK * wh.defl + U.tyreC * dv + (wh.defl > U.tyreMax ? U.rimK * (wh.defl - U.tyreMax) : 0);
        }
        Fs = clamp(Fs, 0, U.fzMax);
      }
      wh.fz = Fs;
      const n = wh.n, r = wh.r.copy(wh.mount).applyQuaternion(this.q).addScaledVector(up, -wh.L).addScaledVector(n, -R);   // contact point rel. CoG
      wh.cp.copy(r).add(this.p);
      if (Fs <= 0) { wh.D = 0; wh.ux = wh.uy = 0; wh.vx = wh.vy = 0; wh.wLow = 0; continue; }
      F.addScaledVector(n, Fs); Tq.add(T.tmp.crossVectors(r, T.f.copy(n).multiplyScalar(Fs)));
      // wheel heading on the ground plane
      const ca = Math.cos(wh.angle), sa = Math.sin(wh.angle);
      const ef = wh.ef.copy(fwd).multiplyScalar(ca).addScaledVector(left, sa);
      ef.addScaledVector(n, -ef.dot(n)).normalize();
      wh.el.crossVectors(n, ef).normalize();
      const vc = T.vc.crossVectors(this.w, r).add(this.v);
      wh.vx = vc.dot(ef); wh.vy = vc.dot(wh.el); wh.ax = Math.abs(wh.vx);
      const S = wh.S = this.TY[wh.surf] || this.TY.gravel, mu = this.tyreMu(wh.surf, wh), axl = wh.front ? 0 : 1;
      const fzT = Math.min(Fs, U.loadCap * wh.fz0), load = fzT / wh.fz0;
      wh.D = mu * fzT * Math.max(0.6, 1 - 0.07 * (load - 1)) * C.gripY[axl] * wh.dk;
      wh.mx = S.mx * C.gripX[axl] / C.gripY[axl];   // camber / pressure trade lateral against longitudinal grip
      wh.uxP = S.sx * peakSlipK(S); wh.uyP = S.sy * peakTanA(S);
      // low-speed damping (Pacejka): the carcass spring would ring undamped at standstill
      const m = Math.min(Fs, 2 * wh.fz0) / g;
      wh.cdx = 2 * U.zLow * Math.sqrt(S.Bx * S.Cx * wh.D / S.sx * m); wh.cdy = 2 * U.zLow * Math.sqrt(S.By * S.Cy * wh.D / S.sy * m);
      const lw = 1 - wh.ax / U.vLow; wh.wLow = lw > 0 ? lw * lw * (3 - 2 * lw) : 0;
    }
    // ---- drivetrain setup
    const awd = this.drive === 'awd', fwdD = this.drive === 'fwd';
    // auto box: a fresh press of the brake at a standstill (held 0.35 s) selects reverse, throttle selects 1st again.
    // Braking to a stop and holding the pedal only holds the car, and never reverse against the handbrake (the
    // stop control after the finish holds both: the car drove backwards out of it)
    if (this.auto) {
      const still = this.v.lengthSq() < 0.64;   // (the whole velocity: sliding sideways is not standing)
      if (I.brake < 0.1) this.revOk = still; else if (!still) this.revOk = false;
      this.revT = still && this.revOk && I.brake > 0.3 && I.throttle < 0.1 && I.handbrake < 0.3 && this.gear !== 0 ? this.revT + dt : 0;
      if (this.revT > 0.35) { this.gear = 0; this.locked = false; this.revT = 0; }
      else if (this.gear === 0 && (I.throttle > 0.1 || sp > 1.5)) { this.gear = 2; this.locked = false; }
    }
    const reverse = this.gear === 0;
    let thr = clamp(reverse ? I.brake : I.throttle, 0, 1), brk = clamp(reverse ? I.throttle : I.brake, 0, 1);
    const hb = clamp(I.handbrake, 0, 1), rearCut = awd && hb > 0.15;     // hydraulic handbrake opens the rear drive
    // driver aids (src/car/assists.js): pedals after timed corner braking / stability, TC torque factor,
    // ABS pressure and stability brake torque per wheel
    if (A.active) { this.thrIn = thr; this.brkIn = brk; this.hbIn = hb; A.update(this, dt); thr = A.thr; brk = A.brk; }
    const gr = C.gears[this.gear] * C.final;
    const shifting = this.shiftT > 0; this.shiftT = Math.max(0, this.shiftT - dt);
    const rpm = this.omegaE * RPM;
    // launch: held on the handbrake at a standstill the auto clutch stays in for every drive (an AWD car's front axle
    // dragged the locked rears over the line on snow and ice) and a two-step limiter holds the start revs
    const held = A.autoClutch && hb > 0.5 && asp < 1.5;
    if (rpm > (held ? U.startRpm : U.revCut)) this.cutT = 0.035; else this.cutT = Math.max(0, this.cutT - dt);
    const thrEff = shifting || this.cutT > 0 || this.stalled ? 0 : thr * A.tcK;   // TC: ignition cut
    // turbo spool: only a bigger turbo (turboLag > 0) lags; anti-lag keeps it spooled off throttle
    if (C.turboLag > 0) { const b = Math.max(thrEff, C.als) * clamp((rpm - 1800) / 2200, 0, 1); this.boost += (b - this.boost) * Math.min(1, dt / C.turboLag); } else this.boost = 1;
    const tq = torqueAt(rpm) * C.torqueK * (1 + C.turboGain * clamp((rpm - 3500) / 2000, 0, 1)) * (C.turboLag > 0 ? 0.55 + 0.45 * this.boost : 1);
    this.tqMax = tq;   // full-throttle torque now (traction control's torque estimate)
    let Te = thrEff * tq * (1 - this.damage.engine * C.engineLoss) - (1 - thrEff) * (18 + rpm * 0.0055);
    if (rpm < U.idle && !this.stalled) Te += Math.min((U.idle - rpm) * 0.6, tq * 0.8);   // idle governor (as much as the engine has)
    // driven wheels: 1 = driven this step
    const dF = awd || fwdD ? 1 : 0, dR = (awd && !rearCut) || this.drive === 'rwd' ? 1 : 0, nD = 2 * (dF + dR);
    let wD = 0; for (let wi = 0; wi < 4; wi++) if (W[wi].front ? dF : dR) wD += W[wi].omega; wD /= nD;
    const inRpm = this.inRpm = Math.abs(wD * gr) * RPM;
    // auto clutch: launch bite as the revs rise, engaged when rolling in gear, open when crawling off throttle
    // (on throttle the bite follows the revs, so a launch holds them near peak torque and slips the
    // clutch instead of dumping it into wheelspin; it locks once the wheels catch up)
    // manual clutch (assist off): the pedal alone; the engine stalls if it is dragged below 350 rpm and
    // restarts (starter button) once the clutch is in or the box in neutral
    const autoC = A.autoClutch, eMin = autoC ? U.idle * 0.85 / RPM : 0;
    let ct;
    if (gr === 0 || shifting) ct = 0;
    else if (!autoC) ct = clamp(I.clutch ?? 1, 0, 1);
    else if (hb > 0.5 && (!awd || held)) ct = 0;                         // 2WD: dip the clutch with the handbrake; AWD: only on the start line
    else if (this.locked) ct = 1;
    else if (thr > 0.05) {   // capacity follows the revs in N m, not in shares of the plate's rating: a stronger clutch then holds the same start revs instead of dragging the engine down out of its boost
      ct = clamp((rpm - U.biteLo - (U.biteHi - U.biteLo) * thr) / U.biteW, 0, 1); if (C.clutchT > CAR.clutchT && ct < 0.98) ct *= CAR.clutchT / C.clutchT; }
    else ct = inRpm > (this.clutch > 0.5 ? 1150 : 1450) ? 1 : 0;      // coasting in gear: engine braking; crawling: open
    if (autoC) ct *= clamp(I.clutch ?? 1, 0, 1);
    this.clutch = ct;
    if (autoC) this.stalled = false;
    else if (this.stalled) { if (ct < 0.1) { this.stalled = false; this.omegaE = U.idle / RPM; } }
    else if (rpm < 350) this.stalled = true;
    if (ct < 1 || inRpm < 900) this.locked = false;
    else if (!this.locked && Math.abs(this.omegaE - wD * gr) < 3) this.locked = true;
    const cap = Math.min(C.clutchT * ct, A.tqLim), Ieff = this.locked ? C.Ie * gr * gr / nD : 0;
    // brakes per wheel
    // (hot discs fade: heat from the work done, cooled by the air; one stop from 150 km/h warms the fronts by about 90 K)
    const cool = U.discCool + U.discAir * asp; let fade = 0;
    for (let wi = 0; wi < 4; wi++) { const wh = W[wi];
      const fk = wh.disc <= U.fade0 ? 0 : U.fadeMax * sstep(U.fade0, U.fade1, wh.disc); if (fk > fade) fade = fk;
      wh.tb = ((wh.front ? C.brakeT * C.brakeBias : C.brakeT * (1 - C.brakeBias)) * brk * A.absK[wi] + (wh.front ? 0 : C.handbrakeT * hb) + A.escT[wi]) * (1 - fk);
      wh.disc += (wh.tb * (wh.omega < 0 ? -wh.omega : wh.omega) / (U.discC[wh.front ? 0 : 1] * C.brakeM) - (wh.disc - 20) * cool) * dt; wh.fxA = 0; wh.fyA = 0; }
    this.brakeFade = fade;
    // ---- sub-steps: drivetrain torques, tyre forces from carcass deflection, wheel spin
    const N = U.sub, h = dt / N, wt = this.wheelT;
    for (let k = 0; k < N; k++) {
      let Tin;
      if (gr === 0) Tin = 0;
      else if (this.locked) Tin = Te * gr * U.eta;
      else { let wDk = 0; for (let wi = 0; wi < 4; wi++) if (W[wi].front ? dF : dR) wDk += W[wi].omega; wDk /= nD;
        const Tc = clamp((this.omegaE - wDk * gr) * U.clutchCv, -cap, cap);
        // a converter multiplies the torque while its turbine lags the pump, down to 1 as it couples
        Tin = Tc * gr * U.eta * (C.conv > 1 && Tc > 0 ? 1 + (C.conv - 1) * clamp(1 - Math.abs(wDk * gr) / Math.max(this.omegaE, 1) / .86, 0, 1) : 1); this.omegaE += (Te - Tc) / C.Ie * h;
        this.omegaE = clamp(this.omegaE, eMin, (U.revCut + 400) / RPM); }
      let TF = 0, TR = 0;
      if (awd) {
        const cpl = rearCut ? 0 : clamp(((W[0].omega + W[1].omega) - (W[2].omega + W[3].omega)) * 0.5 * U.centreK, -U.centreCap, U.centreCap);
        TF = rearCut ? Tin : Tin * C.split - cpl; TR = rearCut ? 0 : Tin * (1 - C.split) + cpl;
      } else if (fwdD) TF = Tin; else TR = Tin;
      // plated LSD: locks torque toward the slower wheel up to preload + a share of the axle torque
      const limF = U.lsdPre + U.lsdBias * Math.abs(TF), dTF = clamp((W[0].omega - W[1].omega) * U.lsdK, -limF, limF);
      const limR = U.lsdPreR + U.lsdBiasR * Math.abs(TR), dTR = clamp((W[2].omega - W[3].omega) * U.lsdK, -limR, limR);
      wt[0] = TF / 2 - dTF; wt[1] = TF / 2 + dTF; wt[2] = TR / 2 - dTR; wt[3] = TR / 2 + dTR;
      for (let wi = 0; wi < 4; wi++) { const wh = W[wi];
        const driven = wh.front ? dF : dR, Iw = C.wheelI + (driven ? Ieff : 0);
        let tq = driven ? wt[wh.i] : 0;
        if (wh.D <= 0) {                                                  // airborne: spins freely, brakes still bite
          let om = wh.omega + tq / Iw * h; const db = wh.tb / Iw * h; om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db;
          wh.omega = om; continue;
        }
        const S = wh.S, D = wh.D, vx = wh.vx, vy = wh.vy;
        // combined slip from the carcass deflection (normalised so both directions peak alike)
        const sxn = wh.ux / S.sx * S.Bx, syn = wh.uy / S.sy * S.By, s2 = sxn * sxn + syn * syn, s = Math.sqrt(s2) + 1e-9;
        const wx = s2 > 1e-12 ? sxn * sxn / s2 : 0.5, Cc = S.Cx * wx + S.Cy * (1 - wx), Ec = S.Ex * wx + S.Ey * (1 - wx);
        const Fm = D * Math.sin(Cc * Math.atan(s - Ec * (s - Math.atan(s))));
        const mxe = sxn * vx < 0 ? wh.mx * (S.bite || 1) : wh.mx;   // braking: slip opposes the travel
        const fsx = Fm * sxn / s * mxe, fsy = -Fm * syn / s;
        // wheel spin, implicit in the low-speed damping (which saturates at the grip left over), with the
        // brake as Coulomb friction: Iw (om - w) / h = tq - R (fsx + cw (om R - vx)) - brake
        const cw = wh.cdx * wh.wLow, tb = wh.tb;
        const B = Iw / h * wh.omega + tq - R * fsx + R * cw * vx;
        let om = Math.abs(B) <= tb ? 0 : (B - Math.sign(B) * tb) / (Iw / h + cw * R * R);
        let fdx = cw * (om * R - vx);
        const Dx = D * mxe, room = Math.max(0, Dx - Math.abs(fsx));
        if (Math.abs(fdx) > room) {
          fdx = Math.sign(fdx) * room;
          const B2 = Iw / h * wh.omega + tq - R * (fsx + fdx);
          om = Math.abs(B2) <= tb ? 0 : (B2 - Math.sign(B2) * tb) / (Iw / h);
        }
        wh.omega = om;
        let fx = fsx + fdx, fy = fsy - wh.cdy * wh.wLow * vy;
        const fxe = fx / wh.mx, fm = Math.sqrt(fxe * fxe + fy * fy); if (fm > D) { fx *= D / fm; fy *= D / fm; }      // friction ellipse
        wh.fxA += fx; wh.fyA += fy;
        // carcass deflection: integrates slip velocity, relaxes over the relaxation length as the tyre
        // rolls. A wheel held by its brake does not roll, so nothing renews the contact patch: it keeps
        // its deflection (static friction) until it saturates and slides. (Relaxing it by the creep
        // speed would make the grip weaken with speed and let a parked car ratchet downhill.)
        const ax = om === 0 ? 0 : wh.ax, ex = Math.exp(-ax * h / S.sx), ey = Math.exp(-ax * h / S.sy);
        const gx = ax > 1e-4 ? S.sx * (1 - ex) / ax : h, gy = ax > 1e-4 ? S.sy * (1 - ey) / ax : h;
        // Past the peak the patch slides and the state stands for slip, not for stretched rubber: as the sliding dies
        // out it falls back to the deflection the carcass really holds. (Kept whole, a car braked to a stop on locked
        // wheels was thrown backwards by up to 0.26 m of 'spring'.)
        let vs = om * R - vx; vs = Math.sqrt(vs * vs + vy * vy) / U.vSlide; if (vs > 1) vs = 1;
        const mx = wh.uxP + (U.kMax * S.sx - wh.uxP) * vs, my = wh.uyP + (U.aMax * S.sy - wh.uyP) * vs;
        wh.ux = clamp(wh.ux * ex + (om * R - vx) * gx, -mx, mx);
        wh.uy = clamp(wh.uy * ey + vy * gy, -my, my);
      }
      if (this.locked) { let s = 0; for (let wi = 0; wi < 4; wi++) if (W[wi].front ? dF : dR) s += W[wi].omega; this.omegaE = Math.max(eMin, s / nD * gr); }
    }
    this.rpm = this.omegaE * RPM;
    // ---- mean tyre forces into the body
    let sat = 0, satRef = 0;
    for (let wi = 0; wi < 4; wi++) { const wh = W[wi];
      wh.spin += wh.omega * dt;
      if (wh.D <= 0) { wh.fx = wh.fy = 0; wh.slipV = 0; continue; }
      const S = wh.S, vx = wh.vx, vy = wh.vy, Fs = wh.fz;
      let fx = wh.fxA / N, fy = wh.fyA / N;
      // rolling resistance + loose-surface ploughing (gravel / snow / sand pile up in front of a sliding tyre)
      fx -= Math.sign(vx) * Fs * (S.roll + 0.02 * wh.layer) * Math.min(1, wh.ax * 2);   // a snow layer drags and ploughs
      if (wh.puddle > 0) fx -= Math.sign(vx) * U.pudDrag * wh.puddle * Math.min(vx * vx, U.pudV2);   // standing water pushed aside: grows with v^2 until the tyre planes over it; one side in it pulls that way
      const pl = S.plough + 0.07 * wh.layer; if (pl) fy -= Math.sign(vy) * Fs * pl * Math.min(1, Math.abs(vy) / 4);
      wh.fx = fx; wh.fy = fy; wh.kappa = wh.ux / S.sx; wh.tanA = wh.uy / S.sy;
      // self-aligning torque about the kingpin (+ turns the wheels left): the side force acts behind the contact
      // centre by the pneumatic trail, which shrinks to nothing at the peak slip angle (the wheel goes light as
      // the front lets go), plus the caster trail
      if (wh.front) { const r = Math.abs(wh.tanA) / peakTanA(S), tp = r < 1 ? U.trailP * (1 - r) * (1 - r) : 0;
        sat += fy * (tp + U.trailM); satRef += wh.D * (U.trailP * 0.3 + U.trailM); }
      const sv = wh.omega * R - vx; wh.slipV = Math.sqrt(sv * sv + vy * vy);
      const f = T.f.copy(wh.ef).multiplyScalar(fx).addScaledVector(wh.el, fy);
      F.add(f); Tq.add(T.tmp.crossVectors(wh.r, f));
      // tyre temperature / wear from sliding power
      const pw = Math.abs(fx * (wh.omega * R - vx)) + Math.abs(fy * vy);
      const axl = wh.front ? 0 : 1, tm = this.tyreMod?.[wh.surf], heat = C.tyreHeat[axl] * (tm ? tm.heat : 1), wear = C.tyreWear[axl] * (tm ? tm.wear : 1);
      wh.temp += (pw * 1.5e-6 * heat - (wh.temp - this.tAmb) * 0.02) * dt; wh.wear = Math.min(1, wh.wear + pw * 2e-10 * dt * 240 * wear);
    }
    // steering feel for force feedback / haptics: sat (N m at the kingpins, + = pulls the wheel left) and satN
    // (about -1..1: 1 = a front axle at its usual cornering load; it fades as the fronts pass their peak)
    this.sat = sat; this.satN = satRef > 0 ? clamp(sat / satRef, -1.5, 1.5) : 0;
    // ---- gearbox (auto)
    if (this.auto && !shifting && this.gear >= 2) {
      // up at a point that follows the pedal, as a driver does: flat out each gear revs to just under the
      // cut, part throttle shifts early (partRpm, 5200, at 30 % pedal)
      const up = this.rpm > U.partRpm + (U.revCut - 250 - U.partRpm) * clamp((thr - 0.3) / 0.6, 0, 1);
      // and only when the road speed (not a spinning wheel) keeps the next gear above the downshift point,
      // else wheelspin shifts up and the regained grip shifts straight back down (hunting)
      const roadNext = this.gear < C.gears.length - 1 ? Math.abs(sp) / R * C.gears[this.gear + 1] * C.final * RPM : 0;
      const roadPrev = Math.abs(sp) / R * C.gears[this.gear - 1] * C.final * RPM;
      if (this.gear < C.gears.length - 1 && contacts > 0 && (up && thr > 0.3 && roadNext > U.downRpm + 200 || this.rpm > U.revCut - 150 && roadNext > U.downRpm - 1400)) { this.gear++; this.shiftT = C.shiftT; this.locked = false; }
      // down when the engine is low, unless the road speed would over-rev the lower gear: with the clutch
      // open after a shift the engine sat below downRpm, so hard braking cascaded 5th -> 1st in 0.25 s
      // and the engine braking then locked the wheels at 100 km/h
      else if (this.rpm < U.downRpm && this.gear > 2 && this.rpm * C.gears[this.gear - 1] / C.gears[this.gear] < U.upRpm - 200
        && roadPrev < U.upRpm - 200
        // kickdown: floored below the power band, the next gear down pulls harder (well under its upshift point: no hunting)
        || thr > 0.85 && this.gear > 2 && this.locked && roadPrev < U.upRpm - 350 && this.rpm * C.gears[this.gear - 1] / C.gears[this.gear] < U.upRpm - 350) { this.gear--; this.shiftT = C.shiftT; this.locked = false; }
    }
    // ---- aero
    const v2 = this.v.lengthSq(), vl = Math.sqrt(v2);
    if (vl > 0.1) F.addScaledVector(this.v, -0.5 * 1.2 * C.CdA * this.dragK * vl);
    F.addScaledVector(up, -0.5 * 1.2 * C.ClA * v2);
    if (this.road?.net?.wet.size) { const R = riverAt(this.road, this.p.x, this.p.z), k = R && R.e < 1 ? clamp((R.y - this.p.y + C.cogH) / 1.1, 0, 1) : 0; if (k) { F.addScaledVector(this.v, -C.mass * 1.6 * k * (1 + 0.12 * Math.sqrt(v2))); F.y += C.mass * g * 0.45 * k; } }   // in a river: it drags, and carries some of the weight
    // ---- body vs ground (roof, sills, bumpers) and obstacles
    this.collideBody(dt, F, Tq, up, fwd, left);
    // ---- integrate
    this.v.addScaledVector(F, dt / C.mass);
    // angular: torque into body frame, divide by inertia (with the gyroscopic term w x Iw), back to world
    _q.copy(this.q).invert(); const tb = T.tmp.copy(Tq).applyQuaternion(_q);
    const wb2 = T.w.copy(this.w).applyQuaternion(_q);
    const Iw = T.Iw.set(wb2.x * C.I.x, wb2.y * C.I.y, wb2.z * C.I.z); tb.sub(T.r.crossVectors(wb2, Iw));
    wb2.x += tb.x / C.I.x * dt; wb2.y += tb.y / C.I.y * dt; wb2.z += tb.z / C.I.z * dt;
    this.w.copy(wb2.applyQuaternion(this.q));
    this.w.multiplyScalar(1 - 0.02 * dt);
    this.p.addScaledVector(this.v, dt);
    const hx = this.w.x * dt * 0.5, hy = this.w.y * dt * 0.5, hz = this.w.z * dt * 0.5, q = this.q;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;   // q += 0.5 dt (0, w) * q
    q.set(qx + hx * qw + hy * qz - hz * qy, qy - hx * qz + hy * qw + hz * qx, qz + hx * qy - hy * qx + hz * qw, qw - hx * qx - hy * qy - hz * qz).normalize();
    // ---- state flags (tests, autopilot, HUD)
    this.airT = contacts === 0 ? this.airT + dt : 0;
    this.upsideT = up.y < 0.3 && vl < 3 ? this.upsideT + dt : 0;
    this.stuckT = I.throttle > 0.5 && Math.abs(sp) < 0.6 ? this.stuckT + dt : Math.max(0, this.stuckT - dt);
    this.updateStagePos();
  }
  updateStagePos() {
    if (!this.road) return;
    const q = this.roadNear(this.p.x, this.p.z, this._nq, 80);
    if (q.i >= 0) { this.roadHint = q.i; this.s = q.s; this.d = q.d; this.offRoad = Math.abs(q.d) > at(this.road.width, q.i, q.t) * 0.5 + 1; }
  }
  collideBody(dt, F, Tq, up, fwd, left) {
    const C = this.C, B = C.box, gc = this.gc;
    // 12 hull points: 8 box corners at sill / roof level + 4 bumper / door midpoints
    const pts = this._pts || (this._pts = [
      [1, -0.3, 1], [-1, -0.3, 1], [1, -0.3, -1], [-1, -0.3, -1], [0.9, 1.1, 0.45], [-0.9, 1.1, 0.45], [0.9, 1.1, -0.6], [-0.9, 1.1, -0.6],
      [0, -0.2, 1.06], [0, -0.2, -1.04], [1.02, 0.3, 0], [-1.02, 0.3, 0]].map(a => new THREE.Vector3(a[0] * B.x, a[1] * B.y + (C.boxY - C.cogH), a[2] * B.z + C.boxZ)));
    const wp = T.wp, r = T.r, vp = T.vp, n = T.n, ft = T.ft, f = T.f;
    for (let i = 0; i < pts.length; i++) {
      const lp = pts[i];
      r.copy(lp).applyQuaternion(this.q); wp.copy(r).add(this.p);
      const gy = gc.height(wp.x, wp.z);
      if (wp.y - gy > 0.05) continue;
      gc.normal(wp.x, wp.z, n);
      const pen = (gy - wp.y) * n.y; if (pen <= 0) continue;
      vp.crossVectors(this.w, r).add(this.v);
      const vn = vp.dot(n);
      const fN = Math.max(0, 500000 * pen - 20000 * vn);
      ft.copy(vp).addScaledVector(n, -vn); const vt = ft.length();
      if (vt > 1e-3) ft.multiplyScalar(-Math.min(0.55 * fN, vt * 6000) / vt); else ft.set(0, 0, 0);
      f.copy(n).multiplyScalar(fN).add(ft); F.add(f); Tq.add(T.tmp.crossVectors(r, f));
      if (vn < -3) this.hit(lp.x, lp.y, lp.z, -vn * 0.6, 'ground');
    }
    // obstacles: closest point of the body footprint (oriented rectangle) to each circle. The list
    // is refreshed every 4th step (12 m box; the car moves < 1 m meanwhile).
    if (this.chunks && (this.stepN & 3) === 1) {
      this.chunks.obstacles(this.p.x, this.p.z, this.obst); let n = 0; this.low.length = 0;
      for (let i = 0; i < this.obst.length; i++) { const o = this.obst[i]; if (o.low) this.low.push(o); else this.obst[n++] = o; }
      this.obst.length = n; this.walls?.(this.p, fwd, this.C.box, this.obst);   // guard rails and parapets (src/stage/highway.js)
    }
    this.ncP = this.nc || 1; this.nc = 0; this.hPen = 0; T.hn.set(0, 0, 0); T.hr.set(0, 0, 0);
    this.collideList(this.obst, dt, F, Tq, fwd, left);
    if (this.props.length) this.collideList(this.props, dt, F, Tq, fwd, left);
    if (this.hPen > 0) this.hardStop(dt, F, Tq);
  }
  // Height (m) of a stone, stump or root under a wheel centre at (x, z): a dome as high and as wide as the model, a little
  // wider for the tyre rolling over its edge. Things below the sills do not stop the car, but the wheels feel them.
  lowBump(x, z, gy) {
    let b = 0;
    for (let i = 0; i < this.low.length; i++) {
      const o = this.low[i], dx = x - o.x, dz = z - o.z, r = o.r + 0.12, d2 = dx * dx + dz * dz;
      if (d2 < r * r) { const y = (o.y + o.h - gy) * (1 - d2 / (r * r)); if (y > b) b = y; }
    }
    return b;
  }
  collideList(list, dt, F, Tq, fwd, left) {
    const C = this.C, B = C.box, wp = T.wp, r = T.r, vp = T.vp, n = T.n, ft = T.ft, f = T.f, reach = Math.sqrt(B.x * B.x + B.z * B.z) + 0.1;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.broken) continue;
      if (o.move) { o.x += o.vx * dt; o.z += o.vz * dt; }   // another car (src/stage/traffic.js)
      if (o.y + o.h < this.p.y - C.cogH + 0.25 || o.y > this.p.y + 1.2) continue;     // passes under the body (or stands above the roof, up a bank)
      const dx = o.x - this.p.x, dz = o.z - this.p.z;
      if (dx * dx + dz * dz > (o.r + reach) * (o.r + reach)) continue;
      const lx = dx * left.x + dz * left.z, lz = dx * fwd.x + dz * fwd.z - C.boxZ;     // local (x left, z fwd), from the body's middle
      let cx = clamp(lx, -B.x, B.x), cz = clamp(lz, -B.z, B.z);
      let ex = lx - cx, ez = lz - cz, dist = Math.sqrt(ex * ex + ez * ez);
      if (dist >= o.r) continue;
      let pen = o.r - dist;
      if (dist < 1e-4) {   // centre inside the footprint (fast hit): push out through the nearest edge, never sideways through
        const dX = B.x - Math.abs(lx), dZ = B.z - Math.abs(lz);
        if (dZ < dX) { ex = 0; ez = lz < 0 ? -1 : 1; cz = ez * B.z; pen = o.r + dZ; } else { ez = 0; ex = lx < 0 ? -1 : 1; cx = ex * B.x; pen = o.r + dX; }
      }
      const el = Math.sqrt(ex * ex + ez * ez) || 1;
      n.set(-(ex / el) * left.x - (ez / el) * fwd.x, 0, -(ex / el) * left.z - (ez / el) * fwd.z).normalize();   // pushes car away
      wp.set(this.p.x + cx * left.x + cz * fwd.x, this.p.y, this.p.z + cx * left.z + cz * fwd.z);
      r.subVectors(wp, this.p); vp.crossVectors(this.w, r).add(this.v);
      if (o.move) { vp.x -= o.vx; vp.z -= o.vz; }
      const vn = vp.dot(n); let fNs = 0;
      if (o.t >= 2 && o.brk && this.breakProp(o, vn, n, r, F, Tq, dt, cx, cz)) continue;
      if (o.E > 0) { fNs = this.pushStem(o, vn, pen, n, cx, cz, dt); if (fNs < 0) continue; }
      this.nc++; const kS = (o.soft ? 60000 : 900000) / this.ncP, cS = (o.soft ? 9000 : 40000) / this.ncP;   // shared by the contacts of the step before
      const pen0 = pen; if (!o.soft && pen > 0.05) pen = 0.05;   // pushed out of a hard one gently (45 kN, 1 m/s): the deeper a fast hit got in one step, the harder the spring threw the car back
      let fN;
      if (o.E > 0) fN = fNs;
      else if (!o.soft && vn < -0.5) {   // closing on a hard obstacle: stopped by one impulse (hardStop)
        this.hitCar = o.move ? o : null; this.hPen += pen0; T.hn.addScaledVector(n, pen0); T.hr.addScaledVector(r, pen0);
        fN = kS * pen;
      } else fN = Math.max(0, kS * pen - cS * vn);
      ft.copy(vp).addScaledVector(n, -vn); const vt = ft.length(); if (vt > 1e-3) ft.multiplyScalar(-Math.min(0.4 * fN, vt * 6000) / vt); else ft.set(0, 0, 0);
      f.copy(n).multiplyScalar(fN).add(ft); F.add(f); Tq.add(T.tmp.crossVectors(r, f));
      if (o.move) this.onCar?.(o, -f.x * dt, -f.z * dt, wp.x, wp.z);
      if (vn < -2 && !o.soft && !(o.E > 0)) this.hit(cx, 0.2, cz, o.move ? -vn * o.m / (o.m + C.mass) * 1.3 : -vn, o.move ? 'car' : o.t === 0 ? 'tree' : 'rock');
    }
  }
  // One inelastic impulse (effective mass at the contact) stops the approach within the step: a spring alone lets a fast
  // car run 0.5 m into a tree. One a step, at the mean contact (weighted by depth): given
  // at every contact at once (two trunks, the circles of one log) the car was thrown back at several times its speed.
  hardStop(dt, F, Tq) {
    const C = this.C, n = T.hn.normalize(); T.hr.multiplyScalar(1 / this.hPen);
    const o = this.hitCar, vo = T.vo ||= n.clone(); vo.set(o ? o.vx : 0, 0, o ? o.vz : 0);
    const vn = T.ft.crossVectors(this.w, T.hr).add(this.v).sub(vo).dot(n); if (vn >= 0) return;
    _q.copy(this.q).invert();
    const rb = T.tmp.copy(T.hr).applyQuaternion(_q), nb = T.Iw.copy(n).applyQuaternion(_q);
    const ax = rb.y * nb.z - rb.z * nb.y, ay = rb.z * nb.x - rb.x * nb.z, az = rb.x * nb.y - rb.y * nb.x;
    const J = -vn * (1 + 0.15 * Math.min(1, 4 / -vn)) / (1 / C.mass + (o ? 1 / o.m : 0) + ax * ax / C.I.x + ay * ay / C.I.y + az * az / C.I.z);
    const f = T.f.copy(n).multiplyScalar(J / dt), t = T.ft.crossVectors(this.w, T.hr).add(this.v).sub(vo).addScaledVector(n, -vn), vt = t.length();   // and the scrape along it
    if (vt > 1e-3) f.addScaledVector(t, -Math.min(0.4 * J / dt, vt * 6000) / vt);
    F.add(f); Tq.add(T.tmp.crossVectors(T.hr, f));
    if (o) this.onCar?.(o, -f.x * dt, -f.z * dt, this.p.x + T.hr.x, this.p.z + T.hr.z);
  }
  // A stem too thin to stop the car (src/world/solids.js: E, F, fell): it pushes back with up to F newtons while it bends,
  // and lies flat once the car has put E joules into it. Returns the force, -1 when it has gone down.
  pushStem(o, vn, pen, n, cx, cz, dt) {
    if (vn < -2 && o.E === o.E0) this.hit(cx, 0.2, cz, Math.min(-vn, Math.sqrt(2 * o.E0 / this.C.mass)), 'tree');   // hurts no more than the energy it can take
    const f = Math.min(o.F, Math.max(0, 900000 * pen - 40000 * vn));
    if (vn < 0) o.E -= f * -vn * dt;
    if (o.E > 0) return f;
    o.E = 0; o.broken = true; this.chunks?.fell?.(o, -n.x, -n.z);
    return -1;
  }
  // A light prop hit hard enough snaps / flies: the car loses the momentum it gives the prop
  // (one inelastic impulse), the prop is flagged broken and reported in veh.breaks / onBreak.
  breakProp(o, vn, n, r, F, Tq, dt, cx, cz) {
    if (vn >= -0.3) return false;
    const M = this.C.mass, mr = o.m * M / (o.m + M), J = mr * -vn * 1.15;   // closing impulse, a little bounce
    // A rigid prop holds only if it can stop the car (whose push is the car's momentum, not the prop's:
    // a 4 kg marker post must not stop a 1.4 t car at 25 km/h); a soft one (hay bale) squashes and holds
    // up to its own share. Pushed slowly: it holds (collides).
    if ((o.soft ? J : M * -vn) < o.brk) return false;
    o.broken = true;
    const f = T.f.copy(n).multiplyScalar(J / dt); F.add(f); Tq.add(T.tmp.crossVectors(r, f));
    const vp = Math.min(J / o.m, 40);                                      // prop leaves along the push, up a little
    const ev = { o, x: o.x, z: o.z, vx: -n.x * vp, vz: -n.z * vp, vy: 0.15 * vp, J, t: this.time };
    this.breaks.push(ev); if (this.breaks.length > 32) this.breaks.shift();
    this.onBreak?.(ev);
    // damage where it was struck, as hard as a wall would hit at the speed that carries the same energy
    this.hit(cx, 0.2, cz, -vn * Math.sqrt(mr / M) * (o.soft ? 0.8 : 1), 'prop');
    return true;
  }
  hit(x, y, z, v, what) {
    if (this._lastHit >= 0 && this.time - this._lastHit < 0.12) return;
    const C = this.C, k = Math.min(1, Math.max(0, (v - 2) / 18)) * (what === 'ground' ? C.dmgUnder : C.dmgBody);
    if (k <= 0) return;
    this._lastHit = this.time;
    // up to 72 km/h (20 m/s) a hit costs at most a quarter of a zone; beyond it goes on growing with the speed: a tree
    // at 100 km/h does half the front, at 150 all of it (it was the same 0.25 at 72 and at 400 km/h)
    const a = v <= 20 ? k * 0.25 : k * (0.25 + (v - 20) * 0.034), zone = Math.abs(z) > Math.abs(x) * 1.5 ? (z > 0 ? 'front' : 'rear') : x > 0 ? 'left' : 'right';
    this.damage[zone] = Math.min(1, this.damage[zone] + a);
    if (z > 0.5) this.damage.engine = Math.min(0.8, this.damage.engine + a * 0.48 * C.dmgEngine);
    this.impacts.push({ local: new THREE.Vector3(x, y, z), v, k, what, t: performance.now() });
    if (this.impacts.length > 16) this.impacts.shift();
  }
  // Manual sequential shift. Like the real box: reverse only near standstill, and the ECU refuses a
  // downshift that would take the engine past the limiter (a 'money shift' would lock the wheels).
  shift(d) {
    const C = this.C;
    if (this.shiftT > 0) return; this.auto = false; const n = Math.max(0, Math.min(C.gears.length - 1, this.gear + d));
    if (n === this.gear || (n === 0 && Math.abs(this.speed) > 2)) return;
    if (n >= 2 && d < 0 && Math.abs(this.speed) / C.wheelR * C.gears[n] * C.final * RPM > this.U.revCut) return;
    this.gear = n; this.shiftT = C.shiftT; this.locked = false;
  }
  state() { return { p: this.p.toArray(), q: this.q.toArray(), v: this.v.toArray(), w: this.w.toArray(), rpm: this.rpm, gear: this.gear, steer: this.steer, spins: this.wheels.map(w => w.spin), L: this.wheels.map(w => w.L) }; }
}
