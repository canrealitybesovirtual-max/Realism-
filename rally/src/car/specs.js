// The road cars' own figures (the rally car's are vehicle.js CAR / TUNE / TORQUE themselves). useCar(id) there writes the chosen
// car's over the shared tables before anything is built; what is not named here stays as the rally car has it.
//   saloon97: a 1997 luxury saloon: 4.0 V8, 216 kW / 407 N m, four-speed automatic, rear drive, 1820 kg with two aboard
//   patrol04: a 2004 police-package saloon: 3.8 V6, 149 kW / 305 N m, four-speed automatic, front drive, 1800 kg with its equipment
// Suspension: ride frequencies 1.2-1.4 Hz and 0.25 / 0.45 of critical damping, x 1.17 / 1.08 for the game's gravity like the rally car's.
const AUTO = { idle: 700, biteLo: 900, biteHi: 1700, biteW: 1500, startRpm: 1500, clutchCv: 9 };   // a torque converter: creeps on at once, slips to ~2200 rpm
export const ROAD = {
  saloon97: {
    drive: 'rwd', sound: { firing: 1 },
    car: { mass: 1820, I: [3350, 3500, 760], cogH: .55, wheelR: .337, wheelI: 1.35, track: 1.57, front: 1.34, rear: 1.51, Lmax: .44, Lmin: .16,
      k: [33000, 33000, 30000, 30000], cB: [2100, 2000], cR: [3700, 3500], arb: [13000, 6000], maxSteer: .6, brakeT: 4700, brakeBias: .7, handbrakeT: 2200,
      gears: [-2.2, 0, 2.53, 1.53, 1, .705], final: 3.27, Ie: .22, clutchT: 760, conv: 1.9, CdA: .68, gripY: [.9, .93], ClA: .12, shiftT: .28, box: [.9, .7, 2.48], boxY: .46, boxZ: -.21 },
    tune: { ...AUTO, revCut: 6400, upRpm: 5900, downRpm: 1350, partRpm: 2300, lsdPre: 15, lsdBias: .04, lsdPreR: 15, lsdBiasR: .05 },
    torque: [[0, 150], [800, 270], [1500, 330], [2500, 372], [3300, 392], [4000, 407], [5000, 385], [6000, 344], [6400, 312], [7000, 0]],
  },
  patrol04: {
    drive: 'fwd', sound: { firing: .75 },   // six cylinders: three quarters of the V8's firing rate at the same revs
    car: { mass: 1800, I: [3300, 3450, 790], cogH: .57, wheelR: .337, wheelI: 1.35, track: 1.58, front: 1.09, rear: 1.767, Lmax: .44, Lmin: .16,
      k: [41000, 41000, 27000, 27000], cB: [2500, 1900], cR: [4300, 3300], arb: [12000, 9500], maxSteer: .58, brakeT: 4600, brakeBias: .72, handbrakeT: 1800,
      gears: [-2.38, 0, 2.92, 1.57, 1, .705], final: 3.29, Ie: .2, clutchT: 620, conv: 1.8, CdA: .74, gripY: [.89, .93], ClA: .12, shiftT: .3, box: [.93, .72, 2.5], boxY: .47, boxZ: -.35 },
    tune: { ...AUTO, idle: 650, revCut: 5900, upRpm: 5400, downRpm: 1300, partRpm: 2200, lsdPre: 15, lsdBias: .04, lsdPreR: 15, lsdBiasR: .04 },
    torque: [[0, 130], [800, 215], [1500, 262], [2500, 288], [3300, 300], [4000, 305], [4700, 292], [5200, 273], [5900, 222], [6500, 0]],
  },
};
// All-season road tyres against the rally tyre made for each surface (setup.js COMPOUNDS): dry tarmac peak ~0.95 at real gravity;
// deep rain grooves; hard tread with no bite on loose ground
export const ROAD_TYRE = { asphalt: { grip: .81, wear: .3, heat: .6, wetK: .1 }, gravel: { grip: .82, wear: .8, heat: 1 }, mud: { grip: .66, wear: .8, heat: 1 }, snow: { grip: .62, wear: .6, heat: 1 },
  ice: { grip: .62, wear: .6, heat: 1 }, sand: { grip: .78, wear: .8, heat: 1 }, grass: { grip: .78, wear: .8, heat: 1 } };
