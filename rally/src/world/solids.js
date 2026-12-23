// What the car can hit among the vegetation: the drawn shape of every plant, rock and log as obstacle circles for
// src/car/vehicle.js. Pure data and arithmetic (no Three.js), so the Node tests use it too.
//   t 0  a stem. Thick: it stops the car. E (J) set: thin, it gives way once the car has spent that much energy
//        on it (bent to F newtons all the way) and then lies flat (ChunkManager.fell)
//   t 1  rock, stump or log: solid
//   low  under the sills: it does not stop the car, the wheels ride over it (Vehicle.lowBump)
// Circles are [along, across, radius] in model metres at scale 1, measured from the meshes (assets/veg/props.bin,
// between 0.15 and 1 m above the ground); ax = the long axis of the model; h = height of the top.
export const SHAPE = {
  stump: { h: 0.49, c: [[0, 0, 0.5]] },
  logPine: { h: 0.5, c: [[0, 0, 0.48]] },
  logLarge: { h: 0.41, c: [[-1.2, 0, 0.2], [-0.8, 0.03, 0.24], [-0.4, 0.06, 0.25], [0, 0.08, 0.25], [0.4, 0.06, 0.26], [0.8, 0.02, 0.27], [1.2, -0.06, 0.24]] },
  logTrunk: { h: 0.76, c: [[-1.75, 0.22, 0.25], [-1.25, -0.1, 0.27], [-0.75, -0.13, 0.28], [-0.25, -0.13, 0.25], [0.25, -0.12, 0.24], [0.75, -0.07, 0.24], [1.25, -0.05, 0.24], [1.75, -0.07, 0.26]] },
  roots: { h: 0.12, c: [[-0.4, 0, 0.4], [0.4, 0, 0.4]] },
  rock: { h: 0.14, c: [[0, 0, 0.12]] },
  mossRock: { h: 0.7, c: [[-0.12, 0.02, 0.68], [0.28, -0.05, 0.56]] },
  mossRock2: { h: 0.73, c: [[-0.5, 0.02, 0.66], [0, 0, 0.7], [0.55, 0, 0.52]] },
  mossRock3: { h: 1.2, c: [[-0.32, 0.02, 0.66], [0.25, 0, 0.72]] },
  boulder: { h: 0.82, c: [[-0.75, 0, 0.55], [-0.25, 0, 0.55], [0.25, 0, 0.5], [0.75, 0, 0.54]] },
};
SHAPE.log = SHAPE.logLarge;
const LOW = 0.3;        // m, sill height: anything lower passes under the body
const SUNK = 0.05;      // the drawn models sit this deep in the ground (src/world/vegpool.js)
// Energy (J) a fresh stem of radius r (m) at bumper height takes before it is flat, the car's own crushing included: grows
// with the volume of wood bent (r^3). 15 kJ for a 10 cm stem (1.4 t at 17 km/h), 120 kJ for a 20 cm one (47 km/h,
// about what a telegraph pole takes in impact tests). Thicker trees stand.
const STEM_E = 1.2e8, STEM_MAX = 0.1, GIVE = 0.4;   // GIVE: m of push over which the energy goes in
const stem = (o, r) => { o.r = Math.max(0.04, r); o.E = o.E0 = STEM_E * r * r * r; o.F = o.E / GIVE; return o; };
const BUSH = /^(shrub2?|scrub)$/;

// Append the obstacles of n instances (records of IREC floats, src/gen/chunk.js) of one kind to out. lib: its entry in
// the vegetation library (height; obst null: a sapling, else trunkR or obst.r 5 cm over it); id(i): the drawn instance, for what can fall over.
export function addSolids(out, kind, lib, a, n, IREC, ox, oz, id) {
  const S = SHAPE[kind];
  for (let i = 0; i < n; i++) {
    const o = i * IREC, x = a[o] + ox, y = a[o + 1] - SUNK, z = a[o + 2] + oz, sc = a[o + 4];
    if (S) {
      const c = Math.cos(a[o + 3]), s = Math.sin(a[o + 3]), h = S.h * sc, low = h - SUNK < LOW;
      for (const [u, w, r] of S.c) out.push({ t: 1, x: x + (u * c + w * s) * sc, z: z + (-u * s + w * c) * sc, y, r: r * sc, h, low });
      continue;
    }
    if (BUSH.test(kind)) { out.push(Object.assign(stem({ t: 0, x, z, y, h: 1.2 * sc, bush: 1, fell: id(i) }, 0.016 * sc), { r: 0.25 * sc })); continue; }
    if (kind === 'deadTree') { out.push(stem({ t: 0, x, z, y, h: 2.4 * sc, fell: id(i) }, 0.03 * sc)); continue; }   // dead, brittle wood
    const H = lib?.height; if (!H) continue;                                                     // ground plants
    const r = (lib.obst ? lib.trunkR ?? lib.obst.r - 0.05 : 0.012 * H) * sc, t = { t: 0, x, z, y, r: r + 0.03, h: H * sc };
    if (r < STEM_MAX) { t.fell = id(i); stem(t, r); }
    out.push(t);
  }
}
