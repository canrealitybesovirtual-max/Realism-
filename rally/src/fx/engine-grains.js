// Engine grain player (AudioWorklet). Plays a pool of real engine sound (tools/build_audio.py GRAIN_POOLS:
// every firing cycle marked and labelled with its rpm) at any rpm without a loop: it strings together runs
// of consecutive cycles picked among the cycles recorded near the wanted rpm, each resampled to that rpm and
// joined to the previous run at a cycle start (the same point of the firing waveform) with a two-cycle
// crossfade. At most two runs sound at once (only during a join). Nothing is baked: the choice of runs, a
// small per-cycle level spread (firing irregularity, more on overrun: weak / late firings) and a slow random
// drift of pitch and level (< 0.5 %) are drawn here, so the sound never repeats.
// Seamless joins (owner: "glitchy"): a run goes on through the recording for as long as the recording's rpm
// stays within 3 % of the wanted rpm (no join at all); a new run is taken from the same window of the pool
// (one car, one mic, one timbre) whenever that window has cycles near the wanted rpm, and four cycles (one
// engine cycle, 720 degrees: the same cylinder) away from where the last run ended, so the cylinder-to-
// cylinder pattern (the rasp and the sub-harmonics of a real 4-cylinder) runs on unbroken; runs are 8-20
// cycles; the rpm used to choose runs is smoothed (~80 ms), the pitch follows the rpm exactly. Resampling is
// capped (maxUp, default 1.3x): beyond that the pitch holds and, with fadeUp, the layer fades out (a pool
// that lacks high-rpm cycles is not pitched up into a chipmunk).
// Output 0: the engine. Output 1: idle gear rattle (metallic ticks on the firing pulses, random strength and
// timing), kept apart so the caller can route it past the engine's load filter. Output 2: a sub-harmonic
// rumble phase-locked to the firing cycles (half and quarter of the firing frequency: orders 1 and 0.5 of a
// 4-cylinder, the deep beat of a real rally engine), its level drawn per engine cycle.
// Params (k-rate): rpm, gain, spread (per-cycle level spread, 0..1), misfire (chance per cycle of a weak
// firing), rattle (rattle level). processorOptions: seed, maxUp (resample cap), fadeUp (fade beyond the cap).

class EngineGrains extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 2000, minValue: 100, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'gain', defaultValue: 0, minValue: 0, maxValue: 4, automationRate: 'k-rate' },
      { name: 'spread', defaultValue: 0.05, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'misfire', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'rattle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor(opts) {
    super();
    const o = opts?.processorOptions || {};
    this.seed = (o.seed || 1) * 2654435761 >>> 0 || 1;
    this.maxUp = o.maxUp || 1.3; this.fadeUp = !!o.fadeUp;
    this.data = null; this.v = [];           // active runs (at most 2)
    this.jp = 0; this.jl = 0; this.jpT = 0; this.jlT = 0; this.jc = 0;   // slow pitch / level drift
    this.rt = [];                            // pending rattle ticks
    this.rC = 0; this.seg = -1; this.reach = 1;   // smoothed rpm for the choice, current pool window, reach fade
    this.subN = 0; this.subA = 1; this.subT = 1;   // sub-harmonic: cycle count (mod 4), level and its target
    this.port.onmessage = e => this.setPool(e.data);
  }
  rnd() { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0; return this.seed / 4294967296; }
  gauss() { return (this.rnd() + this.rnd() + this.rnd() - 1.5) * 2; }   // ~N(0, 1), bounded
  // pool: { data: Float32Array at the context rate, sr: rate of the marks, segs: [{ at, marks, rpm }] }
  setPool({ data, sr, segs }) {
    const k = sampleRate / sr, start = [], rpm = [], last = [], sg = [];
    segs.forEach((s, si) => {
      const first = start.length, n = s.marks.length - 1;
      for (let i = 0; i < n; i++) { start.push((s.at + s.marks[i]) * k); rpm.push(s.rpm[i]); sg.push(si); }
      start.push((s.at + s.marks[n]) * k); rpm.push(s.rpm[n - 1]); sg.push(si);   // segment end (never a run start)
      for (let i = first; i < start.length; i++) last.push(start.length - 1);
    });
    this.start = Float64Array.from(start); this.cr = Float32Array.from(rpm); this.last = Int32Array.from(last); this.sg = Int32Array.from(sg);
    // cycles sorted by rpm for the choice of runs (a run start leaves room for the run and its 2-cycle fade)
    this.byRpm = Int32Array.from([...rpm.keys()].filter(i => i < last[i] - 12).sort((a, b) => rpm[a] - rpm[b]));
    this.rMax = Math.max(...rpm); this.rMin = Math.min(...rpm);
    this.data = data; this.v = []; this.seg = -1;
  }
  // a run of consecutive cycles recorded near rpm r; prev: the run it follows (stay in its window, same cylinder)
  pick(r, prev) {
    const B = this.byRpm, cr = this.cr, sg = this.sg; let lo = 0, hi = B.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cr[B[m]] < r) lo = m + 1; else hi = m; }
    let a = lo, b = lo;                                                    // widen to +-4 % or 16 cycles
    while (a > 0 && (cr[B[a - 1]] > r * 0.96 || b - a < 16)) a--;
    while (b < B.length && (cr[B[b]] < r * 1.04 || b - a < 16)) b++;
    // same window as the last run when it has cycles here (most of the time); same cylinder when possible
    let c = -1;
    if (this.seg >= 0 && this.rnd() < 0.92) {
      const same = [], cyl = [], ref = prev ? prev.c : -1;
      for (let i = a; i < b; i++) { const j = B[i]; if (sg[j] === this.seg && Math.abs(cr[j] - r) < r * 0.05) { same.push(j); if (ref >= 0 && ((j - ref) & 3) === 0 && Math.abs(j - ref) > 6) cyl.push(j); } }
      const L = cyl.length ? cyl : same;
      if (L.length) c = L[Math.floor(this.rnd() * L.length)];
    }
    if (c < 0) { c = B[Math.min(B.length - 1, a + Math.floor(this.rnd() * (b - a)))]; this.seg = sg[c]; }
    const n = Math.min(8 + 4 * Math.floor(this.rnd() * 4), this.last[c] - c - 3);
    return { c, end: c + n, pos: this.start[c], g0: 1, g1: this.cycleGain(), fk: 0 };
  }
  cycleGain() {
    const p = this.params; let g = 1 + p.spread * 0.25 * this.gauss();
    if (this.rnd() < p.misfire) g *= 0.3 + 0.4 * this.rnd();             // weak / late firing on overrun
    return Math.max(0.2, g);
  }
  // a firing pulse: idle gear rattle tick (random strength, random delay within the first third of the cycle)
  tick() {
    const p = this.params; if (p.rattle <= 0) return;
    const len = 30 * sampleRate / (this.rpmNow || 1000);
    const a = p.rattle * (0.25 + 1.5 * this.rnd() * this.rnd());          // mostly light, now and then a knock
    this.rt.push({ t: Math.floor(this.rnd() * 0.3 * len), a, f: 2200 + 900 * this.rnd(), y1: 0, y2: 0, e: 1 });
  }
  process(_in, outs, P) {
    const out = outs[0][0], rat = outs[1]?.[0], sub = outs[2]?.[0], N = out.length, D = this.data;
    out.fill(0); if (rat) rat.fill(0); if (sub) sub.fill(0);
    const gain = P.gain[0];
    if (!D || gain < 1e-4) { this.v = []; this.rt = []; this.seg = -1; this.rC = 0; return true; }
    this.params = { spread: P.spread[0], misfire: P.misfire[0], rattle: P.rattle[0] };
    // slow drift: a new random target every ~0.4 s, approached smoothly (well under 0.5 %)
    if ((this.jc -= N) <= 0) { this.jc = sampleRate * (0.25 + 0.3 * this.rnd()); this.jpT = 0.003 * this.gauss() / 2; this.jlT = 0.004 * this.gauss() / 2; }
    this.jp += (this.jpT - this.jp) * 0.02; this.jl += (this.jlT - this.jl) * 0.02;
    const r = this.rpmNow = P.rpm[0] * (1 + this.jp), S = this.start, cr = this.cr, maxUp = this.maxUp;
    // the rpm that chooses runs: smoothed over ~80 ms (a jittery rpm must not jump between windows)
    this.rC = this.rC ? this.rC + (r - this.rC) * (1 - Math.exp(-N / (0.08 * sampleRate))) : r;
    const rc = Math.min(this.rC, this.rMax * maxUp);
    // beyond the pool's reach (rpm above its top cycle x maxUp): fade the layer out instead of pitching it up
    const reachT = this.fadeUp ? Math.min(1, Math.max(0, (this.rMax * (maxUp + 0.12) - r) / (this.rMax * 0.12))) : 1;
    this.reach += (reachT - this.reach) * 0.05;
    const G = gain * (1 + this.jl) * this.reach;
    if (G < 1e-5) { this.v = []; this.seg = -1; return true; }
    if (!this.v.length) this.v.push(this.pick(rc, null));
    for (let i = 0; i < N; i++) {
      let acc = 0, sp = 0;
      for (let k = 0; k < this.v.length; k++) {
        const v = this.v[k], c0 = S[v.c], c1 = S[v.c + 1];
        const rate = Math.min(maxUp, Math.max(0.45, r / cr[v.c]));
        const fr = (v.pos - c0) / (c1 - c0);
        let w = v.g0 + (v.g1 - v.g0) * fr;                                // per-cycle level, ramped
        if (v.fade) {                                                      // crossfade over two cycles,
          const th = Math.min(1, (v.fk + Math.min(1, fr)) / 2) * Math.PI / 2;   // power-matched for partly
          w *= (v.fade > 0 ? Math.sin(th) : Math.cos(th)) / Math.sqrt(1 + 0.5 * Math.sin(2 * th));   // correlated runs
        }
        if (k === this.v.length - 1) sp = (this.subN + Math.min(1, fr)) * Math.PI / 2;   // sub phase: the newest run
        const j = Math.floor(v.pos), t = v.pos - j;                        // 4-point Hermite read
        const xm = D[j - 1] || 0, x0 = D[j], x1 = D[j + 1], x2 = D[j + 2] || 0;
        const c = (x1 - xm) * 0.5, b = xm - 2.5 * x0 + 2 * x1 - 0.5 * x2, a3 = 0.5 * (x2 - xm) + 1.5 * (x0 - x1);
        acc += w * (((a3 * t + b) * t + c) * t + x0);
        v.pos += rate;
        if (v.pos >= S[v.c + 1]) {                                         // a cycle boundary
          if (k === this.v.length - 1) {                                   // the newest run counts the cycles
            this.subN = (this.subN + 1) & 3;
            if (!(this.subN & 1)) this.subT = 0.55 + 0.9 * this.rnd();     // sub level: new draw every 2 cycles
            this.tick();
          }
          v.c++;
          if (v.fade === -1) { if (++v.fk >= 2) { v.done = true; continue; } }   // fading out: two cycles, gone
          else if (v.fade === 1 && ++v.fk >= 2) { v.fade = 0; v.fk = 0; }
          if (v.fade === -1) { v.g0 = v.g1; continue; }
          if (v.c >= v.end) {
            // the recording still sits at the wanted rpm: carry on through it (no join)
            if (Math.abs(cr[v.c] - rc) < rc * 0.03 && v.c + 20 < this.last[v.c]) { v.end = v.c + 8 + 4 * Math.floor(this.rnd() * 3); v.g0 = v.g1; v.g1 = this.cycleGain(); }
            else {                                                         // fade out over two cycles while
              v.g0 = v.g1; v.fade = -1; v.fk = 0;                          // the next run fades in
              const n = this.pick(rc, v); n.fade = 1; this.v.push(n);
            }
          } else { v.g0 = v.g1; v.g1 = this.cycleGain(); }
        }
      }
      if (this.v.length > 1 && this.v[0].done) this.v.shift();
      out[i] = acc * G;
      if (sub) {                                                           // orders 1 and 0.5 of the firing
        this.subA += (this.subT - this.subA) * 0.002;
        sub[i] = (Math.sin(sp * 2) * 0.75 + Math.sin(sp) * 0.35) * 0.1 * this.subA * G;
      }
      if (rat && this.rt.length) {                                         // rattle: ringing noise ticks
        let y = 0;
        for (const q of this.rt) {
          if (q.t > 0) { q.t--; continue; }
          const w0 = 2 * Math.PI * q.f / sampleRate, rr = 0.985, x = (this.rnd() * 2 - 1) * q.e * q.a;
          const yy = x + 2 * rr * Math.cos(w0) * q.y1 - rr * rr * q.y2; q.y2 = q.y1; q.y1 = yy; q.e *= 0.9965;
          y += yy * 0.08;
        }
        rat[i] = y * gain;
        if (i === N - 1 || (i & 31) === 0) this.rt = this.rt.filter(q => q.e > 0.01);
      }
    }
    return true;
  }
}
registerProcessor('engine-grains', EngineGrains);
