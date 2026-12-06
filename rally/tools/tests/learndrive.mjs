// Learning driver (src/car/learndrive.js) in Node: runs it over one stage again and again, the same way the game
// does (72 Hz frames, its own resets +5 s, DNF rules), prints each run and the exam scores, saves the brain.
// Run from rally/:
//   node tools/tests/learndrive.mjs [--biome forest] [--drive awd] [--km 3] [--seed 1977] [--weather clear]
//                                   [--runs 40] [--brain in.json] [--out brain.json] [--rnd 1]
// --rnd seeds the trial draws (repeatable runs). The game's own brain is localStorage rally.learn.v1 (the
// overlay's Export gives the same JSON, --brain loads it).
import { readFileSync, writeFileSync } from 'node:fs';
import { makeWorld } from '../../src/gen/world.js';
import { buildRoad } from '../../src/gen/road.js';
import { Vehicle } from '../../src/car/vehicle.js';
import { LearnDrive, styleText } from '../../src/car/learndrive.js';
import { parTime } from '../../src/car/setup.js';
import { finishS } from '../../src/stage/finish.js';

const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const FR = 1 / 72, biome = arg('biome', 'forest'), drive = arg('drive', 'awd'), km = +arg('km', 3), RUNS = +arg('runs', 40);
const w = makeWorld({ seed: +arg('seed', 1977), biome, stageKm: km, weather: arg('weather') }), road = buildRoad(w);
let seed = +arg('rnd', 1) >>> 0;
const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const L = new LearnDrive(arg('brain') ? JSON.parse(readFileSync(arg('brain'), 'utf8')) : null, () => {}, rnd);
const S = L.pick(w.biome, drive), fin = finishS(road), par = parTime(road, w);
console.log(`stage ${w.biome} ${km} km seed ${w.seedText}, ${drive}, finish at ${fin.toFixed(0)} m, par ${par.toFixed(1)} s`);

const exams = [];
for (let r = 0; r < RUNS; r++) {
  const v = new Vehicle(w, road, null, drive); v.resetTo(20, 0);
  const run = L.begin(par); let time = 0, done = false, dnf = false;
  while (!done) {
    Object.assign(v.in, L.drive(v, road));
    const s0 = v.s; v.update(FR); time += FR; v.impacts.length = 0;
    if (!Number.isFinite(v.p.x + v.p.y + v.p.z)) { dnf = true; break; }
    if (s0 < fin && v.s >= fin && v.s - s0 < 40) { done = true; break; }
    const a = L.tick(v, FR);
    if (a === 'dnf') { dnf = true; break; }
    if (a) { v.resetTo(a === 'skip' ? v.s + 40 : Math.max(10, v.s - 10), 0); time += 5; }   // the game's reset: +5 s
  }
  const rec = L.end({ finished: done && !dnf, time, prog: (v.s - 20) / (fin - 20) });
  if (rec.exam) exams.push(rec.F);
  console.log(`${rec.exam ? 'EXAM' : 'run '} ${String(rec.ep).padStart(3)}  score ${String(rec.F).padStart(5)}  ${rec.fin ? 'finished ' + rec.time.toFixed(1) + ' s' : 'DNF ' + (rec.prog * 100).toFixed(0) + ' %'}  resets ${rec.resets}  dmg ${rec.dmg}  off ${rec.off} s  gen ${S.gen}`);
  void run;
}
console.log(`\nexams: ${exams.join(' -> ')}\nbest ${S.best.F} (run ${S.best.ep}, ${S.best.fin ? S.best.time + ' s' : 'DNF'})\nstyle now: ${styleText(S)}`);
if (arg('out')) writeFileSync(arg('out'), JSON.stringify(L.B));
