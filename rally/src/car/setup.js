// Car setup (tuning), upgrades, prize money and the player's garage (wallet, owned parts, setup,
// carried damage), saved in localStorage. Pure data + physics mapping; the menus (pre-stage tuning,
// shop, results) are built on this API.
//
// API
//   TUNABLES            { id: { label, group, unit, min, max, step, def, needs?, show(v)? } } setup values
//   COMPOUNDS           { id: { label, info, wetK?, surf: { [surface]: { grip, wear, heat } } } } tyre compounds
//   forecast(world)     the stage weather about 5 min in (src/car/grip.js): { water, snow, temp, text }
//   autoCompound(main, water, snow)  the compound the service crew fits
//   tyreModel(comp, pressure, water)  veh.tyreMod for a compound and pressure
//   gripTable(setup, world, main)  { compound, forecast, surf: { [surface]: { mu, dry, k } } } for the menus
//   UPGRADES            { id: { label, group, tiers: [{ name, price, fx: { ... } , info }] } }
//   defaultSetup()      a fresh setup object (every TUNABLES id + tyre: 'auto')
//   getGarage(store?)   the live garage { money, owned: { id: tier }, setup, damage, stats }; loads once
//                       (from localStorage, or the given { getItem, setItem } store: tests)
//   saveGarage()        persist (buy / setSetup / award / repair call it)
//   resetGarage()       back to a new career
//   rangeOf(id, owned?) { min, max, step, locked } of a tunable with the owned upgrades (some ranges
//                       open up with parts, e.g. gear ratios need a gearbox upgrade)
//   setSetup(patch)     validate (clamp to rangeOf, snap to step, keep gears falling) and save; returns setup
//   nextTier(id)        { tier, name, price, info } of the next buyable tier, or null at the top
//   buy(id)             buys the next tier: { ok, reason?, tier, price, money }
//   applySetup(veh, setup = garage.setup, owned = garage.owned, { place = true })
//                       writes the car's physics copy (veh.C, veh.U, veh.tyreMod) from the stock CAR /
//                       TUNE, upgrades first, then the setup; the effect of camber, compounds and pressure
//                       depends on the stage (surface mix, wetness), so call it after the car is on the
//                       stage. Re-seats the car (resetTo) unless place is false. Returns a summary
//                       { mass, kw, nm, compound, grip: { surface: factor } } for the menus.
//   parTime(road, world) par time (s) for a stage: a quick, tidy driver (speed profile at 62 % grip)
//   prize(result)       { lines: [{ label, amount }], earned, repair } for
//                       result = { finished, time, par, km, resets, damage, offRoadS? }
//   award(result)       prize() credited to the wallet; the car's damage is carried to the garage
//   repairCost(damage, owned?)  service cost of a damage record { front, rear, left, right, engine }
//   repair()            pays for the carried damage: { ok, cost, money }
//   startDamage(veh)    copies the carried (unrepaired) damage into veh.damage at a stage start
import { CAR, TUNE, carParams, GRAV, ROADCAR, enginePeak } from './vehicle.js';
import { ROAD_TYRE } from './specs.js';
import { speedProfile } from './autopilot.js';
import { DS } from '../gen/road.js';
import { finishS } from '../stage/finish.js';
import { conditions, stateAt, describe, surfaceGrip, gripFactors, BASE_MU, SNOW_MU } from './grip.js';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const SURFS = ['asphalt', 'gravel', 'mud', 'snow', 'ice', 'sand', 'grass'];
const SURFNAME = ['gravel', 'asphalt', 'mud', 'snow', 'ice', 'sand'];

// ---------------------------------------------------------------- setup values
// needs: [upgrade, tier] that unlocks the tunable (otherwise it stays at def); wide: per owned tier
// of that upgrade, a wider [min, max]. Defaults are the stock car (the tuned baseline in vehicle.js).
export const TUNABLES = {
  rideH:      { label: 'Ride height', group: 'Suspension', unit: 'mm', min: -30, max: 50, step: 5, def: 0 },
  springF:    { label: 'Spring rate front', group: 'Suspension', unit: 'N/mm', min: 26, max: 70, step: 1, def: 40 },
  springR:    { label: 'Spring rate rear', group: 'Suspension', unit: 'N/mm', min: 23, max: 66, step: 1, def: 35 },
  bumpF:      { label: 'Damper bump front', group: 'Suspension', unit: 'N s/m', min: 1700, max: 5400, step: 100, def: 3000, needs: ['suspension', 1] },
  bumpR:      { label: 'Damper bump rear', group: 'Suspension', unit: 'N s/m', min: 1700, max: 5400, step: 100, def: 3000, needs: ['suspension', 1] },
  reboundF:   { label: 'Damper rebound front', group: 'Suspension', unit: 'N s/m', min: 2700, max: 8100, step: 100, def: 4700, needs: ['suspension', 1] },
  reboundR:   { label: 'Damper rebound rear', group: 'Suspension', unit: 'N s/m', min: 2700, max: 8100, step: 100, def: 4700, needs: ['suspension', 1] },
  arbF:       { label: 'Anti-roll bar front', group: 'Suspension', unit: 'N/mm', min: 0, max: 26, step: 0.5, def: 10.5 },
  arbR:       { label: 'Anti-roll bar rear', group: 'Suspension', unit: 'N/mm', min: 0, max: 21, step: 0.5, def: 7.5 },
  camberF:    { label: 'Camber front', group: 'Alignment', unit: 'deg', min: -3.5, max: 0, step: 0.1, def: -1.2 },
  camberR:    { label: 'Camber rear', group: 'Alignment', unit: 'deg', min: -3, max: 0, step: 0.1, def: -0.8 },
  toeF:       { label: 'Toe front (+ in)', group: 'Alignment', unit: 'deg', min: -0.5, max: 0.5, step: 0.05, def: 0 },
  toeR:       { label: 'Toe rear (+ in)', group: 'Alignment', unit: 'deg', min: -0.3, max: 0.6, step: 0.05, def: 0 },
  brakeBias:  { label: 'Brake bias (front)', group: 'Brakes', unit: '%', min: 55, max: 80, step: 1, def: 72 },
  brakeForce: { label: 'Brake pressure', group: 'Brakes', unit: '%', min: 70, max: 100, step: 1, def: 100 },
  diffFPre:   { label: 'Front diff preload', group: 'Differentials', unit: 'N m', min: 80, max: 160, step: 10, def: 120, wide: ['diffs', [[0, 300], [0, 400]]] },
  diffFLock:  { label: 'Front diff lock', group: 'Differentials', unit: '%', min: 35, max: 55, step: 5, def: 45, wide: ['diffs', [[10, 80], [5, 95]]] },
  diffRPre:   { label: 'Rear diff preload', group: 'Differentials', unit: 'N m', min: 80, max: 160, step: 10, def: 120, wide: ['diffs', [[0, 300], [0, 400]]] },
  diffRLock:  { label: 'Rear diff lock', group: 'Differentials', unit: '%', min: 35, max: 55, step: 5, def: 45, wide: ['diffs', [[10, 85], [5, 95]]] },
  centreSplit:{ label: 'Centre split (front)', group: 'Differentials', unit: '%', min: 50, max: 50, step: 1, def: 50, wide: ['diffs', [[40, 60], [30, 65]]] },
  centreLock: { label: 'Centre coupling', group: 'Differentials', unit: 'N m s', min: 300, max: 300, step: 25, def: 300, wide: ['diffs', [[150, 600], [100, 1000]]] },
  finalDrive: { label: 'Final drive', group: 'Gearing', unit: ':1', min: 2.1, max: 5.2, step: 0.05, def: 2.2 },   // stock: top gear reaches the rev cut at the drag-limited top speed,
  gear1:      { label: '1st gear', group: 'Gearing', unit: ':1', min: 3.0, max: 5.2, step: 0.01, def: 4.3, needs: ['gearbox', 1] },
  gear2:      { label: '2nd gear', group: 'Gearing', unit: ':1', min: 2.0, max: 3.6, step: 0.01, def: 2.9, needs: ['gearbox', 1] },
  gear3:      { label: '3rd gear', group: 'Gearing', unit: ':1', min: 1.4, max: 2.5, step: 0.01, def: 2.05, needs: ['gearbox', 1] },
  gear4:      { label: '4th gear', group: 'Gearing', unit: ':1', min: 1.0, max: 1.85, step: 0.01, def: 1.48, needs: ['gearbox', 1] },
  gear5:      { label: '5th gear', group: 'Gearing', unit: ':1', min: 0.55, max: 1.4, step: 0.01, def: 1.1, needs: ['gearbox', 1] },
  pressure:   { label: 'Tyre pressure', group: 'Tyres', unit: 'bar', min: 1.4, max: 2.6, step: 0.05, def: 2.0 },
};
// Tyre compounds: multipliers on the standard tyre of each surface (src/car/vehicle.js TYRE: the matching
// tyre for that surface, so 1.0 = the right tyre). Each surface: [grip, wear, heat]. wetK: tarmac grip per
// unit of water film (src/car/grip.js): a grooved wet tyre clears water (+), a slick floats on it (-). A
// snow layer on a road is driven with the compound's snow grip (studs bite into it). Real-world anchors:
// slicks on gravel about 0.45-0.5 (vs 0.73 for a gravel tyre), slicks on snow 0.15-0.2, studs on ice 0.4-0.5
// (rubber 0.1-0.2), studded tyres on dry tarmac about 0.7 (vs 1.1-1.2); soft compounds grip more and wear faster.
export const COMPOUNDS = {
  gravelSoft: { label: 'Gravel soft', info: 'Most grip on loose and wet gravel; wears fast on hard, rocky stages and on tarmac.',
    surf: { gravel: [1.0, 1.25, 1.1], mud: [0.97, 1.1, 1], snow: [0.95, 1.1, 1], ice: [0.8, 1.2, 1], sand: [1.0, 1.2, 1.1], grass: [1.0, 1, 1], asphalt: [0.84, 2.4, 1.6] } },
  gravelHard: { label: 'Gravel hard', info: 'Lasts on abrasive, rocky and hot gravel; a little less bite, slower to warm.',
    surf: { gravel: [0.95, 0.6, 0.85], mud: [0.92, 0.8, 1], snow: [0.9, 0.8, 1], ice: [0.78, 0.9, 1], sand: [0.94, 0.7, 0.9], grass: [0.95, 0.9, 1], asphalt: [0.87, 1.5, 1.3] } },
  tarmacSoft: { label: 'Tarmac soft', info: 'Slick-pattern soft: best dry tarmac grip once warm; terrible on gravel, snow and standing water.', wetK: -0.25,
    surf: { asphalt: [1.06, 1.5, 1.2], gravel: [0.66, 1.8, 1], mud: [0.5, 1.4, 1], snow: [0.48, 1.3, 1], ice: [0.62, 1, 1], sand: [0.6, 1.6, 1], grass: [0.62, 1.2, 1] } },
  tarmacHard: { label: 'Tarmac hard', info: 'Durable, needs heat; for hot days and long tarmac stages. Poor off tarmac.', wetK: -0.2,
    surf: { asphalt: [0.98, 0.7, 0.85], gravel: [0.68, 1.3, 1], mud: [0.52, 1.1, 1], snow: [0.5, 1, 1], ice: [0.62, 0.9, 1], sand: [0.62, 1.3, 1], grass: [0.64, 1, 1] } },
  wet:        { label: 'Wet tarmac', info: 'Grooved and soft: clears water in the rain; overheats and wears in the dry.', wetK: 0.27,
    surf: { asphalt: [0.93, 1.8, 1.7], gravel: [0.86, 1.3, 1], mud: [0.8, 1.2, 1], snow: [0.75, 1.1, 1], ice: [0.72, 1, 1], sand: [0.8, 1.3, 1], grass: [0.88, 1, 1] } },
  mud:        { label: 'Mud', info: 'Open, blocky tread that clears mud and grips grass and slush; squirms and wears on tarmac.',
    surf: { mud: [1.15, 1.0, 1], grass: [1.1, 1, 1], gravel: [0.95, 1.2, 1.05], snow: [1.02, 1, 1], ice: [0.82, 1.1, 1], sand: [0.97, 1.2, 1], asphalt: [0.74, 2.2, 1.4] } },
  snowStuds:  { label: 'Snow studs', info: 'Narrow studded tyre: bites into snow and ice; slides and shreds on bare tarmac.',
    surf: { snow: [1.2, 0.9, 1], ice: [2.0, 1.0, 1], gravel: [0.86, 1.6, 1], mud: [0.8, 1.2, 1], sand: [0.78, 1.4, 1], grass: [0.88, 1.1, 1], asphalt: [0.62, 3.0, 1.3] } },
};
for (const c of Object.values(COMPOUNDS)) for (const k of Object.keys(c.surf)) { const [grip, wear, heat] = c.surf[k]; c.surf[k] = { grip, wear, heat }; }
// What a stage will be like (src/car/grip.js), about five minutes in: { water, snow (cover off line), temp, text }.
// The one forecast the garage, the menus and the service crew use.
export function forecast(world) {
  if (!world) return { water: 0, snow: 0, temp: 15, text: '', cond: null };
  const c = conditions(world), st = stateAt(c, 300);
  return { water: st.water, snow: st.snow, temp: c.temp, text: describe(c, st), cond: c, st };
}
// the compound a service crew would fit for a surface and the forecast ('auto')
export function autoCompound(main, wet = 0, snow = 0) {
  if (main === 'snow' || main === 'ice' || snow > 0.45) return 'snowStuds';
  if (main === 'asphalt') return wet > 0.4 ? 'wet' : 'tarmacSoft';
  if (main === 'mud') return 'mud';
  return 'gravelSoft';
}

// ---------------------------------------------------------------- upgrades
// fx keys (applied in this order, each tier's fx replaces the lower tier's):
//   torque (x), turboGain, turboLag (s), als, revCut (+rpm), mass (+kg), shiftT (s), clutchT (x),
//   clutchCv (x), brakeT (x), handbrakeT (x), travel (+m strut travel), bumpSoft (x bump stop),
//   grip (x tyre grip), wear (x tyre wear), dmgBody, dmgUnder, dmgEngine (x damage taken),
//   engineLoss (torque lost per unit engine damage), lightRange (x headlight reach), repair (x repair bills),
//   drag (x aerodynamic drag area)
export const UPGRADES = {
  engine: { label: 'Engine', group: 'Power', tiers: [
    { name: 'Stage 1: ported head, cams', price: 4500, fx: { torque: 1.04, dmgEngine: 1.05 }, info: '+4 % torque' },
    { name: 'Stage 2: forged internals', price: 11000, fx: { torque: 1.08, revCut: 150, dmgEngine: 1.1 }, info: '+8 % torque, +150 rpm' },
    { name: 'Stage 3: full competition build', price: 24000, fx: { torque: 1.13, revCut: 300, dmgEngine: 1.2 }, info: '+13 % torque, +300 rpm; more fragile' }] },
  turbo: { label: 'Turbo', group: 'Power', tiers: [
    { name: 'Hybrid turbo', price: 7000, fx: { turboGain: 0.06, turboLag: 0.22 }, info: '+6 % top-end torque, some lag' },
    { name: 'Big-frame turbo', price: 16000, fx: { turboGain: 0.14, turboLag: 0.45 }, info: '+14 % top-end, real lag without anti-lag' }] },
  intake: { label: 'Intake and exhaust', group: 'Power', tiers: [
    { name: 'Cold-air intake, sports exhaust', price: 1800, fx: { torque: 1.02 }, info: '+2 % torque' },
    { name: 'Competition manifold and downpipe', price: 4200, fx: { torque: 1.04 }, info: '+4 % torque' }] },
  ecu: { label: 'ECU', group: 'Power', tiers: [
    { name: 'Remap', price: 2500, fx: { torque: 1.02, revCut: 200 }, info: '+2 % torque, +200 rpm limiter' },
    { name: 'Motorsport ECU with anti-lag', price: 8500, fx: { torque: 1.03, revCut: 300, als: 0.9, dmgEngine: 1.08 }, info: 'anti-lag keeps the turbo spooled off throttle' }] },
  gearbox: { label: 'Gearbox', group: 'Drivetrain', tiers: [
    { name: 'Ratio kit (adjustable gears)', price: 9000, fx: { shiftT: 0.06 }, info: 'unlocks gear ratios; faster shifts' },
    { name: 'Dog-box sequential, flat shift', price: 26000, fx: { shiftT: 0.04 }, info: '40 ms shifts' }] },
  clutch: { label: 'Clutch', group: 'Drivetrain', tiers: [
    { name: 'Sintered clutch', price: 1600, fx: { clutchT: 1.25, clutchCv: 1.2 }, info: 'holds more torque, sharper bite' },
    { name: 'Twin-plate carbon clutch', price: 4800, fx: { clutchT: 1.5, clutchCv: 1.4, mass: -3 }, info: 'quicker launches' }] },
  diffs: { label: 'Differentials', group: 'Drivetrain', tiers: [
    { name: 'Adjustable plated LSDs', price: 5500, fx: {}, info: 'wider preload, lock and centre ranges' },
    { name: 'Competition diffs', price: 14000, fx: {}, info: 'full-range diff tuning' }] },
  brakes: { label: 'Brakes', group: 'Chassis', tiers: [
    { name: 'Competition pads', price: 2200, fx: { brakeT: 1.08 }, info: '+8 % brake torque' },
    { name: 'Larger discs, 4-pot calipers', price: 6500, fx: { brakeT: 1.18, handbrakeT: 1.1 }, info: '+18 %, slower to fade' },
    { name: 'Tarmac-spec 6-pot kit, hydraulic handbrake', price: 13000, fx: { brakeT: 1.28, handbrakeT: 1.25, mass: 4 }, info: '+28 %, hardly fades, stronger handbrake' }] },
  suspension: { label: 'Suspension', group: 'Chassis', tiers: [
    { name: 'Adjustable dampers', price: 6000, fx: {}, info: 'unlocks bump and rebound' },
    { name: 'Long-travel gravel struts', price: 15000, fx: { travel: 0.03, bumpSoft: 0.8 }, info: '+30 mm travel, softer bump stops' },
    { name: '3-way remote-reservoir dampers', price: 32000, fx: { travel: 0.05, bumpSoft: 0.65 }, info: '+50 mm travel' }] },
  tyres: { label: 'Tyres', group: 'Chassis', tiers: [
    { name: 'Rally-spec carcass', price: 1200, fx: { grip: 1.03 }, info: '+3 % grip' },
    { name: 'Works tyres', price: 3000, fx: { grip: 1.055, wear: 0.9 }, info: '+5.5 % grip, slower wear' }] },
  aero: { label: 'Aero', group: 'Chassis', tiers: [
    { name: 'Low-drag body kit, flat floor', price: 7000, fx: { drag: 0.8 }, info: '-20 % air drag' },
    { name: 'Streamliner package: sealed wheel arches, long tail', price: 20000, fx: { drag: 0.6, mass: 6 }, info: '-40 % air drag' }] },
  weight: { label: 'Weight reduction', group: 'Chassis', tiers: [
    { name: 'Stripped interior', price: 3000, fx: { mass: -25 }, info: '-25 kg' },
    { name: 'Composite panels, polycarbonate windows', price: 8000, fx: { mass: -50 }, info: '-50 kg' },
    { name: 'Carbon bonnet, doors, lightweight battery', price: 18000, fx: { mass: -75 }, info: '-75 kg' }] },
  cage: { label: 'Roll cage', group: 'Protection', tiers: [
    { name: 'Welded multi-point cage', price: 4000, fx: { dmgBody: 0.85, mass: 8 }, info: '-15 % body damage' },
    { name: 'FIA-spec seam-welded cage', price: 9000, fx: { dmgBody: 0.7, mass: 14 }, info: '-30 % body damage' }] },
  lights: { label: 'Lights', group: 'Protection', tiers: [
    { name: 'LED light bar', price: 900, fx: { lightRange: 1.5, mass: 3 }, info: '1.5x night reach' },
    { name: 'Four-lamp light pod', price: 2400, fx: { lightRange: 2.0, mass: 6 }, info: '2x night reach' }] },
  underbody: { label: 'Underbody protection', group: 'Protection', tiers: [
    { name: 'Aluminium sump guard', price: 1100, fx: { dmgUnder: 0.6, mass: 7 }, info: '-40 % damage from ground hits' },
    { name: 'Full Kevlar skid plates', price: 3200, fx: { dmgUnder: 0.35, mass: 5 }, info: '-65 %' }] },
  radiator: { label: 'Radiator', group: 'Protection', tiers: [
    { name: 'Rear-mounted radiator guard', price: 1300, fx: { dmgEngine: 0.8 }, info: '-20 % engine damage from front hits' },
    { name: 'Twin-core competition radiator', price: 3600, fx: { dmgEngine: 0.6, engineLoss: 0.42 }, info: '-40 %, keeps more power when hit' }] },
  reliability: { label: 'Reliability', group: 'Protection', tiers: [
    { name: 'Service pack: hoses, mounts, wiring', price: 3500, fx: { engineLoss: 0.38, repair: 0.85 }, info: 'a damaged engine keeps more power; -15 % repairs' },
    { name: 'Works reliability package', price: 9000, fx: { engineLoss: 0.28, repair: 0.7, dmgBody: 0.92 }, info: '-30 % repairs' }] },
};

// ---------------------------------------------------------------- garage
const KEY = 'rally.garage.v1', START_MONEY = 3000;
// A setup saved under another gravity: springs and bars scale with the static load (same sag), dampers
// with its square root (same damping ratio).
function regrav(s, g0) {
  const k = GRAV / g0, out = { ...s };
  for (const id of ['springF', 'springR', 'arbF', 'arbR']) if (Number.isFinite(+s[id])) out[id] = +s[id] * k;
  for (const id of ['bumpF', 'bumpR', 'reboundF', 'reboundR']) if (Number.isFinite(+s[id])) out[id] = +s[id] * Math.sqrt(k);
  return out;
}
export function defaultSetup() { const s = { tyre: 'auto' }; for (const [k, t] of Object.entries(TUNABLES)) s[k] = t.def; return s; }
const newGarage = () => ({ v: 1, sv: 3, g: GRAV, money: START_MONEY, owned: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])), setup: defaultSetup(), damage: { front: 0, rear: 0, left: 0, right: 0, engine: 0 }, stats: { stages: 0, earned: 0, spent: 0 } });
let garage = null, storeRef = null;
export function getGarage(store) {
  if (garage && (store === undefined || store === storeRef)) return garage;
  storeRef = store ?? globalThis.localStorage; garage = newGarage(); store = storeRef;
  try {
    const o = JSON.parse(store?.getItem(KEY) || 'null');
    if (o && o.v === 1) {
      if (Number.isFinite(o.money)) garage.money = Math.max(0, Math.round(o.money));
      for (const k of Object.keys(UPGRADES)) { const t = o.owned?.[k]; if (Number.isInteger(t)) garage.owned[k] = clamp(t, 0, UPGRADES[k].tiers.length); }
      for (const k of Object.keys(garage.damage)) { const d = o.damage?.[k]; if (Number.isFinite(d)) garage.damage[k] = clamp(d, 0, 1); }
      for (const k of Object.keys(garage.stats)) if (Number.isFinite(o.stats?.[k])) garage.stats[k] = o.stats[k];
      // before sv 3 1st-4th were spaced for a short final drive (1st ran to 138 km/h on the 2.2): an untouched box takes the new ratios
      if (o.setup && !(o.sv >= 3) && o.setup.gear1 === 2.93 && o.setup.gear2 === 2.29 && o.setup.gear3 === 1.79 && o.setup.gear4 === 1.4) for (const k of ['gear1', 'gear2', 'gear3', 'gear4']) delete o.setup[k];
      if (o.setup) garage.setup = validSetup(o.g === GRAV ? o.setup : regrav(o.setup, (o.g || 9.81)), garage.owned);
      // setups saved before sv 2 kept the old 4.3 stock final drive, which hit the limiter at ~120 mph
      if (!(o.sv >= 2) && garage.setup.finalDrive === 4.3) garage.setup.finalDrive = TUNABLES.finalDrive.def;
    }
  } catch { /* corrupt: a new career */ }
  // developer test money: ?cash=200000 tops the wallet up to that amount (saved; never lowers it)
  const cash = +new URLSearchParams(globalThis.location?.search || '').get('cash');
  if (cash > garage.money && cash <= 1e7) { garage.money = Math.round(cash); try { store?.setItem(KEY, JSON.stringify(garage)); } catch { /* private mode */ } }
  return garage;
}
export function saveGarage() { try { storeRef?.setItem(KEY, JSON.stringify(getGarage())); } catch { /* private mode: this session only */ } }
export function resetGarage() { garage = newGarage(); saveGarage(); return garage; }

export function rangeOf(id, owned = getGarage().owned) {
  const t = TUNABLES[id]; if (!t) return null;
  let { min, max } = t; const locked = t.needs && (owned[t.needs[0]] || 0) < t.needs[1];
  if (t.wide) { const n = owned[t.wide[0]] || 0; if (n > 0) [min, max] = t.wide[1][Math.min(n, t.wide[1].length) - 1]; }
  return locked ? { min: t.def, max: t.def, step: t.step, locked: `needs ${UPGRADES[t.needs[0]].label}: ${UPGRADES[t.needs[0]].tiers[t.needs[1] - 1].name}` } : { min, max, step: t.step, locked: '' };
}
function validSetup(s, owned) {
  const out = defaultSetup();
  out.tyre = s.tyre === 'auto' || COMPOUNDS[s.tyre] ? s.tyre : 'auto';
  for (const k of Object.keys(TUNABLES)) {
    const r = rangeOf(k, owned), v = +s[k];
    out[k] = Number.isFinite(v) ? +(Math.round(clamp(v, r.min, r.max) / r.step) * r.step).toFixed(4) : TUNABLES[k].def;
    out[k] = clamp(out[k], r.min, r.max);
  }
  // a sequential box's ratios must fall gear by gear (at least 4 % apart)
  for (let i = 2; i <= 5; i++) out['gear' + i] = Math.min(out['gear' + i], +(out['gear' + (i - 1)] / 1.04).toFixed(2));
  return out;
}
export function setSetup(patch) { const g = getGarage(); g.setup = validSetup({ ...g.setup, ...patch }, g.owned); saveGarage(); return g.setup; }
export function nextTier(id) {
  const u = UPGRADES[id], n = getGarage().owned[id] || 0; if (!u || n >= u.tiers.length) return null;
  const t = u.tiers[n]; return { tier: n + 1, name: t.name, price: t.price, info: t.info };
}
export function buy(id) {
  const g = getGarage(), nx = nextTier(id);
  if (!UPGRADES[id]) return { ok: false, reason: 'unknown part' };
  if (!nx) return { ok: false, reason: 'already at the top tier' };
  if (g.money < nx.price) return { ok: false, reason: `needs ${nx.price - g.money} more`, price: nx.price, money: g.money };
  g.money -= nx.price; g.owned[id] = nx.tier; g.stats.spent += nx.price;
  g.setup = validSetup(g.setup, g.owned); saveGarage();
  return { ok: true, tier: nx.tier, price: nx.price, money: g.money };
}

// ---------------------------------------------------------------- physics mapping
// Combined upgrade effects: multiplicative terms multiply across parts, the rest add or take the
// lowest / highest (each part's highest owned tier replaces its lower tiers).
function upgradeFx(owned) {
  const f = { torque: 1, turboGain: 0, turboLag: 0, als: 0, revCut: 0, mass: 0, shiftT: CAR.shiftT, clutchT: 1, clutchCv: 1, brakeT: 1, handbrakeT: 1, travel: 0, bumpSoft: 1, grip: 1, wear: 1, dmgBody: 1, dmgUnder: 1, dmgEngine: 1, engineLoss: CAR.engineLoss, lightRange: 1, repair: 1, drag: 1 };
  for (const [id, u] of Object.entries(UPGRADES)) {
    const n = owned?.[id] || 0; if (!n) continue; const fx = u.tiers[Math.min(n, u.tiers.length) - 1].fx;
    for (const [k, v] of Object.entries(fx)) {
      if (k === 'turboGain' || k === 'turboLag' || k === 'als' || k === 'revCut' || k === 'mass' || k === 'travel') f[k] += v;
      else if (k === 'shiftT' || k === 'engineLoss') f[k] = Math.min(f[k], v);
      else f[k] *= v;
    }
  }
  return f;
}
// Stage character from the road: share of tarmac, main surface.
function stageSurface(veh) {
  const r = veh.road; if (!r) { const s = veh.wheels[0].surf; return { tarmac: s === 'asphalt' ? 1 : 0, main: s }; }
  const n = new Array(SURFNAME.length).fill(0); for (let i = 0; i < r.N; i += 4) n[r.surf[i]]++;
  let m = 0; for (let i = 1; i < n.length; i++) if (n[i] > n[m]) m = i;
  const tot = n.reduce((a, b) => a + b, 0) || 1;
  return { tarmac: n[1] / tot, main: SURFNAME[m] || 'gravel' };
}
// Camber: lateral grip peaks at an optimum that depends on the surface (tarmac about -2.2 deg, loose
// about -1.0 deg); away from it the contact patch rolls onto an edge. More camber shortens the patch
// for braking and traction and heats / wears the inner shoulder.
function camberFx(c, tarmac) {
  const opt = -1.0 - 1.2 * tarmac, e = (c - opt) / 1.6;
  return { y: 1 + 0.045 * (1 - e * e) - 0.03, x: 1 - 0.025 * Math.max(0, -c - 0.5), wear: 1 + 0.12 * Math.abs(c - opt), heat: 1 + 0.06 * Math.abs(c) };
}

export function applySetup(veh, setup = getGarage().setup, owned = getGarage().owned, { place = true } = {}) {
  if (ROADCAR) {   // a road car comes as its maker built it: the workshop's parts and settings are the rally car's
    veh.C = carParams(); veh.U = { ...TUNE }; veh.tyreMod = Object.fromEntries(Object.entries(ROAD_TYRE).map(([k, v]) => [k, { ...v }])); veh.lightRange = 1; veh.repairK = 1; veh.configure();
    if (place && veh.road) veh.resetTo(Math.max(veh.s, 20), veh.d);
    const e = enginePeak(); return { mass: CAR.mass, nm: Math.round(e.nm), kw: Math.round(e.kw), compound: 'road', grip: Object.fromEntries(SURFS.map(k => [k, ROAD_TYRE[k].grip])) };
  }
  const s = validSetup(setup, owned), f = upgradeFx(owned), C = carParams(), U = { ...TUNE };
  // mass: inertia follows the mass, 70 % of it (crew and the heavy core stay)
  C.CdA = CAR.CdA * f.drag;
  C.mass = CAR.mass + f.mass; const iK = 1 + 0.7 * f.mass / CAR.mass; C.I.multiplyScalar(iK);
  // engine
  C.torqueK = f.torque; C.turboGain = f.turboGain; C.turboLag = f.turboLag; C.als = Math.min(1, f.als);
  U.revCut = TUNE.revCut + f.revCut; U.upRpm = TUNE.upRpm + f.revCut * 0.8;
  C.shiftT = f.shiftT; C.clutchT = CAR.clutchT * f.clutchT; U.clutchCv = TUNE.clutchCv * f.clutchCv;
  C.engineLoss = f.engineLoss; C.dmgBody = f.dmgBody; C.dmgUnder = f.dmgUnder; C.dmgEngine = f.dmgEngine;
  // suspension: springs (N/mm -> N/m), dampers, bars, travel, ride height
  C.k = [s.springF * 1000, s.springF * 1000, s.springR * 1000, s.springR * 1000];
  C.cB = [s.bumpF, s.bumpR]; C.cR = [s.reboundF, s.reboundR]; C.arb = [s.arbF * 1000, s.arbR * 1000];
  C.Lmax = CAR.Lmax + f.travel; U.bumpK1 = TUNE.bumpK1 * f.bumpSoft; U.bumpK3 = TUNE.bumpK3 * f.bumpSoft;
  C.rideH = s.rideH / 1000;
  // alignment
  const st = stageSurface(veh), cf = camberFx(s.camberF, st.tarmac), cr = camberFx(s.camberR, st.tarmac);
  C.gripY = [cf.y * f.grip, cr.y * f.grip]; C.gripX = [cf.x * f.grip, cr.x * f.grip];
  C.tyreWear = [cf.wear * f.wear, cr.wear * f.wear]; C.tyreHeat = [cf.heat, cr.heat];
  C.toe = [s.toeF * DEG, s.toeR * DEG];
  // brakes
  C.brakeBias = s.brakeBias / 100; C.brakeT = CAR.brakeT * f.brakeT * s.brakeForce / 100; C.brakeM = f.brakeT ** 1.5; C.handbrakeT = CAR.handbrakeT * f.handbrakeT;
  // differentials (lock % = share of the axle torque the plates can move across)
  U.lsdPre = s.diffFPre; U.lsdBias = s.diffFLock / 100; U.lsdPreR = s.diffRPre; U.lsdBiasR = s.diffRLock / 100;
  C.split = s.centreSplit / 100; U.centreK = s.centreLock; U.centreCap = TUNE.centreCap * s.centreLock / TUNE.centreK;
  // gearing
  C.final = s.finalDrive; C.gears = [CAR.gears[0], 0, s.gear1, s.gear2, s.gear3, s.gear4, s.gear5];
  // tyres: compound per surface, pressure (low: bigger footprint on loose ground, squirm on tarmac,
  // softer carcass, more heat; high: the reverse). The weather itself is in vehicle.tyreMu (src/car/grip.js).
  const fc = veh.world ? forecast(veh.world) : { water: veh.weather?.wet || 0, snow: 0 };
  const comp = s.tyre === 'auto' ? autoCompound(st.main, fc.water, fc.snow) : s.tyre, mod = tyreModel(comp, s.pressure, fc.water);
  U.tyreK = TUNE.tyreK * (0.55 + 0.45 * s.pressure / 2.0);
  veh.C = C; veh.U = U; veh.tyreMod = mod; veh.lightRange = f.lightRange; veh.repairK = f.repair;
  veh.configure();
  if (place && veh.road) veh.resetTo(Math.max(veh.s, 20), veh.d);
  const rpmPk = 6500, nm = 420 * C.torqueK;
  return { mass: C.mass, nm: Math.round(nm), kw: Math.round(301 * C.torqueK * (1 + C.turboGain) * rpmPk / 9549), compound: comp, grip: Object.fromEntries(SURFS.map(k => [k, +mod[k].grip.toFixed(3)])) };
}
// The tyre model a compound and pressure give: { [surface]: { grip, wear, heat, wetK? } } (veh.tyreMod).
// water: the expected water film (a wet tyre overheats on a dry road).
export function tyreModel(comp, pressure = TUNABLES.pressure.def, water = 0) {
  const cd = COMPOUNDS[comp] || COMPOUNDS.gravelSoft, dp = 2.0 - pressure, mod = {};
  for (const k of SURFS) {
    const b = cd.surf[k] || { grip: 1, wear: 1, heat: 1 }, loose = k !== 'asphalt' && k !== 'ice';
    const grip = b.grip * (loose ? 1 + 0.07 * dp : 1 - 0.1 * Math.abs(pressure - 2.1));
    const heat = b.heat * (1 + 0.25 * dp) * (k === 'asphalt' && cd.wetK > 0 ? 1 + 0.6 * (1 - water) : 1);
    mod[k] = { grip, wear: b.wear * (1 + 0.15 * Math.abs(dp)), heat };
  }
  if (cd.wetK) mod.asphalt.wetK = cd.wetK;
  return mod;
}
// Peak friction per surface for a setup on a stage (garage and menu read-out): the compound and pressure
// in the forecast weather, driving the line. { surface: { mu, dry, k } }: mu now, mu of the standard tyre
// in the dry, k = mu / dry. For the stage car the physics does the same per wheel (vehicle.tyreMu).
export function gripTable(setup = getGarage().setup, world = null, main = null) {
  const fc = forecast(world), m = main || 'gravel';
  const comp = setup.tyre === 'auto' ? autoCompound(m, fc.water, fc.snow) : setup.tyre, mod = tyreModel(comp, setup.pressure, fc.water), out = {};
  for (const k of SURFS) {
    const t = mod[k], base = BASE_MU[k] * (t.wetK ? 1 + t.wetK * fc.water : 1) * t.grip;
    let mu = base;
    if (fc.cond) {
      const g = surfaceGrip(fc.cond, fc.st, k, 0.25, 0, 0, {}); mu = base * g.k; if (g.layer) mu += (SNOW_MU * mod.snow.grip - mu) * g.layer;
    }
    out[k] = { mu: +mu.toFixed(2), dry: BASE_MU[k], k: +(mu / BASE_MU[k]).toFixed(2) };
  }
  return { compound: comp, forecast: fc, surf: out };
}


// ---------------------------------------------------------------- money
// Par: the stage at 62 % of the grip-limited speed profile (a tidy, quick club driver), plus 4 s for
// the start. A clean run near par earns about 2.5x the distance pay.
// world: the stage's world (the forecast weather sets the grip), or a wetness number (old callers).
export function parTime(road, world = 0) {
  const fc = typeof world === 'object' && world ? forecast(world) : null;
  const v2 = speedProfile(road, fc ? gripFactors(fc.cond, fc.st) : world); let t = 4;
  const end = Math.min(road.N - 1, Math.ceil(finishS(road) / DS));   // to the flying finish (src/stage/finish.js)
  for (let n = 0; n < end; n++) t += DS / Math.max(5, Math.sqrt(0.62 * v2[n]));
  return t;
}
const PAY_KM = 120;
export function repairCost(d, owned = getGarage().owned) {
  if (!d) return 0;
  const body = (d.front || 0) + (d.rear || 0) + (d.left || 0) + (d.right || 0);
  return Math.round((body * 1600 + (d.engine || 0) * 7000) * upgradeFx(owned).repair / 10) * 10;
}
export function prize(r) {
  const lines = [], km = Math.max(0, r.km || 0), base = Math.round(PAY_KM * km);
  if (!r.finished) {
    lines.push({ label: 'Did not finish: appearance money', amount: Math.round(base * 0.1) });
  } else {
    lines.push({ label: `Stage finish (${km.toFixed(1)} km)`, amount: base });
    if (r.par > 0 && r.time > 0) {
      const k = clamp(1 + (r.par - r.time) / r.par * 5, 0, 2.5);   // par 1x, 10 % under 1.5x, 20 % over nothing
      lines.push({ label: r.time <= r.par ? 'Time bonus: under par' : 'Time bonus', amount: Math.round(base * k) });
    }
    const dmg = r.damage ? Math.max(r.damage.front || 0, r.damage.rear || 0, r.damage.left || 0, r.damage.right || 0) : 0;
    if (dmg < 0.05 && (r.offRoadS || 0) < 2) lines.push({ label: 'Clean run', amount: Math.round(base * 0.25) });
    if (!r.resets) lines.push({ label: 'No resets', amount: Math.round(base * 0.15) });
  }
  const earned = lines.reduce((a, l) => a + l.amount, 0);
  return { lines, earned, repair: repairCost(r.damage) };
}
export function award(r) {
  const g = getGarage(), p = prize(r);
  g.money += p.earned; g.stats.stages++; g.stats.earned += p.earned;
  if (r.damage) for (const k of Object.keys(g.damage)) g.damage[k] = clamp(r.damage[k] || 0, 0, 1);
  saveGarage(); return { ...p, money: g.money, repair: repairCost(g.damage) };
}
export function repair() {
  const g = getGarage(), cost = repairCost(g.damage);
  if (cost > g.money) return { ok: false, cost, money: g.money };
  g.money -= cost; g.stats.spent += cost; for (const k of Object.keys(g.damage)) g.damage[k] = 0;
  saveGarage(); return { ok: true, cost, money: g.money };
}
export function startDamage(veh) { const d = getGarage().damage; for (const k of Object.keys(veh.damage)) veh.damage[k] = d[k] || 0; veh.updateDamage?.(); }
