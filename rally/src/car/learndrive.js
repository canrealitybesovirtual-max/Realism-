// Learning driver: the road-following autopilot (src/car/autopilot.js) with its own driving style, learned run
// after run by the cross-entropy method. It only reads what a driver with pacenotes knows (the road ahead, the
// surface, the weather's grip) and drives the same physics through the same pedals and wheel as you: no grip,
// power or physics help. Each run is scored on several goals:
//   finish   +1000 for crossing the line, else 600 x the share of the stage driven
//   pace     +1200 x par / time when it finishes (par: src/car/setup.js parTime), capped at 1.6
//   resets   -60 each (stuck, on the roof or lost off the road: it resets itself, +5 s like you)
//   damage   -300 x the worst body damage (0..1)
//   off road -4 a second with a wheel past the road edge
// A run ends at the finish, or as a DNF after 6 resets or 2.5 x par + 60 s. Every 5th run is an exam: it
// drives its current mean style (no trial), so the exam scores show what it has learned. One style per
// stage biome and drivetrain (a snow stage needs another driver than tarmac). No DOM: main.js and
// tools/tests/learndrive.mjs drive it; the brain is plain JSON (localStorage rally.learn.v1 in the game).
import { autopilot, AP } from './autopilot.js';

// [name, low, high, start, what it means]
export const GENES = [
  ['k', 0.45, 0.98, 0.65, 'corner grip used'],
  ['brk', 0.5, 0.95, 0.75, 'brake grip used'],
  ['look', 0.1, 0.4, 0.2, 'reads speed ahead (s)'],
  ['L0', 5, 18, 10, 'steer look-ahead (m)'],
  ['L1', 0.4, 1.1, 0.7, 'look-ahead per m/s'],
  ['Kr', 0.6, 2, 1.3, 'yaw-rate gain'],
  ['Kb', 0.5, 2.5, 1.5, 'slide catch'],
  ['lead', 0.15, 0.5, 0.3, 'turn-in lead (s)'],
  ['hbV', 0, 16, 2.4, 'hairpin handbrake under (m/s)'],
];
const NG = GENES.length, WIN = 16, ELITE = 0.25, ALPHA = 0.5, S0 = 0.15, SMIN = 0.03, SMAX = 0.3, EXAM = 5, MAXRESETS = 6;
export const LEARN = { finish: 1000, part: 600, pace: 1200, paceCap: 1.6, reset: 60, dmg: 300, off: 4 };
const clamp01 = x => Math.max(0, Math.min(1, x));
const real = (i, x) => GENES[i][1] + x * (GENES[i][2] - GENES[i][1]);
const norm = (i, v) => (v - GENES[i][1]) / (GENES[i][2] - GENES[i][1]);
const gauss = rnd => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

export function freshBrain() { return { v: 1, styles: {} }; }
// A style's genes as real values (the overlay, the docs)
export function styleText(S) { return GENES.map((g, i) => `${g[0]} ${real(i, S.mu[i]).toFixed(g[2] - g[1] >= 10 ? 1 : 2)}`).join(' '); }

export class LearnDrive {
  // brain: freshBrain() or a saved one; save(brain): called after every run; rnd: Math.random or a seeded one (tests)
  constructor(brain, save = () => {}, rnd = Math.random) {
    this.B = brain && brain.v === 1 ? brain : freshBrain(); this.save = save; this.rnd = rnd;
    this.P = { ...AP }; this.k = 0.65; this.S = null; this.x = null; this.run = null; this.last = null;
  }
  // the style for this stage (biome) and car (drivetrain)
  pick(biome, drive) {
    const key = `${biome}/${drive}`;
    this.key = key;
    this.S = this.B.styles[key] || (this.B.styles[key] = { mu: GENES.map((g, i) => norm(i, g[3])), sig: GENES.map(() => S0), hist: [], ep: 0, trials: 0, gen: 0, best: null, log: [] });
    return this.S;
  }
  // a new run: a trial style drawn round the mean, or every 5th run the mean itself (the exam)
  begin(par) {
    const S = this.S; S.ep++;
    const exam = S.ep % EXAM === 0;
    this.x = S.mu.map((m, i) => exam ? m : clamp01(m + S.sig[i] * gauss(this.rnd)));
    for (let i = 0; i < NG; i++) { const g = GENES[i][0]; if (g === 'k') this.k = real(i, this.x[i]); else this.P[g] = real(i, this.x[i]); }
    this.run = { ep: S.ep, exam, par, t: 0, off: 0, lost: 0, resets: 0, lastReset: -1e9, maxDmg: 0 };
    return this.run;
  }
  drive(veh, road) { return autopilot(veh, road, this.k, this.P); }
  // after each vehicle update while the run is on: null, 'back' (reset 10 m back), 'skip' (stuck at the same place
  // again: a road crossing itself walls it, reset 40 m on) or 'dnf'
  tick(veh, dt) {
    const R = this.run; if (!R) return null;
    R.t += dt;
    if (veh.offRoad) R.off += dt;
    R.lost = Math.abs(veh.d) > 20 ? R.lost + dt : 0;
    for (const k in veh.damage) R.maxDmg = Math.max(R.maxDmg, veh.damage[k] || 0);
    if (R.t > R.par * 2.5 + 60) return 'dnf';
    if (veh.stuckT > 3 || veh.upsideT > 2 || R.lost > 2) {
      if (++R.resets > MAXRESETS) return 'dnf';
      const again = Math.abs(veh.s - R.lastReset) < 60; R.lastReset = veh.s; R.lost = 0;
      return again ? 'skip' : 'back';
    }
    return null;
  }
  // the run is over: score it on every goal, learn from it (trial runs only), save
  end({ finished, time, prog }) {
    const R = this.run, S = this.S; if (!R) return null; this.run = null;
    const g = {
      finish: finished ? LEARN.finish : LEARN.part * clamp01(prog),
      pace: finished ? LEARN.pace * Math.min(LEARN.paceCap, R.par / Math.max(1, time)) : 0,
      resets: -LEARN.reset * Math.min(R.resets, MAXRESETS),
      damage: -LEARN.dmg * Math.min(1, R.maxDmg),
      offroad: -LEARN.off * R.off,
    };
    const F = Object.values(g).reduce((a, b) => a + b, 0);
    const rec = { ep: R.ep, exam: R.exam, F: Math.round(F), fin: !!finished, time: +time.toFixed(1), prog: +clamp01(prog).toFixed(3), resets: R.resets, dmg: +R.maxDmg.toFixed(2), off: +R.off.toFixed(1), g: Object.fromEntries(Object.entries(g).map(([k, v]) => [k, Math.round(v)])) };
    S.log.push(rec); if (S.log.length > 40) S.log.shift();
    if (!S.best || F > S.best.F) S.best = { F: rec.F, ep: R.ep, time: rec.time, fin: rec.fin, x: this.x.slice() };
    if (!R.exam) {
      S.hist.push({ x: this.x, F }); if (S.hist.length > WIN) S.hist.shift();
      if (++S.trials >= 8 && S.trials % 4 === 0) this.refit();   // every 4th trial from the 8th
    }
    this.last = rec; this.save(this.B);
    return rec;
  }
  // the best quarter of the last 16 trials pull the mean their way; the spread follows theirs (never below SMIN,
  // so it keeps trying)
  refit() {
    const S = this.S, el = S.hist.slice().sort((a, b) => b.F - a.F).slice(0, Math.max(3, Math.round(S.hist.length * ELITE)));
    for (let i = 0; i < NG; i++) {
      const m = el.reduce((s, h) => s + h.x[i], 0) / el.length, v = el.reduce((s, h) => s + (h.x[i] - m) ** 2, 0) / el.length;
      S.mu[i] += (m - S.mu[i]) * ALPHA;
      S.sig[i] = Math.max(SMIN, Math.min(SMAX, S.sig[i] + (Math.sqrt(v) - S.sig[i]) * ALPHA));
    }
    S.gen++;
  }
}
