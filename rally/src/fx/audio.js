// Car sound, synthesised (no recordings yet): 4-cylinder firing pulses + harmonics through a
// throttle-driven filter, turbo whistle, lift-off pops, surface noise (gravel crunch / mud /
// snow / tarmac roar), tyre squeal on hard surfaces, wind, impacts. Cabin view muffles highs.
export class CarAudio {
  start() {
    const A = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const out = this.out = A.createGain(); out.gain.value = 0.5;
    this.cabin = A.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.frequency.value = 20000; this.cabin.connect(out); out.connect(A.destination);
    const noiseBuf = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = noiseBuf.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 2; }
    const noise = () => { const s = A.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s; };
    // engine: saw + square at firing frequency, plus half order (rough idle)
    this.o1 = A.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = A.createOscillator(); this.o2.type = 'square'; this.o3 = A.createOscillator(); this.o3.type = 'sine';
    this.eF = A.createBiquadFilter(); this.eF.type = 'lowpass'; this.eF.Q.value = 3; this.eG = A.createGain(); this.eG.gain.value = 0;
    const g1 = A.createGain(); g1.gain.value = 0.5; const g2 = A.createGain(); g2.gain.value = 0.2; const g3 = A.createGain(); g3.gain.value = 0.6;
    this.o1.connect(g1).connect(this.eF); this.o2.connect(g2).connect(this.eF); this.o3.connect(g3).connect(this.eF); this.eF.connect(this.eG).connect(this.cabin);
    [this.o1, this.o2, this.o3].forEach(o => o.start());
    // intake / exhaust noise
    this.nE = noise(); this.nEF = A.createBiquadFilter(); this.nEF.type = 'bandpass'; this.nEF.Q.value = 1.2; this.nEG = A.createGain(); this.nEG.gain.value = 0; this.nE.connect(this.nEF).connect(this.nEG).connect(this.cabin);
    // turbo
    this.tb = A.createOscillator(); this.tb.type = 'sine'; this.tbG = A.createGain(); this.tbG.gain.value = 0; this.tb.connect(this.tbG).connect(this.cabin); this.tb.start();
    // surface
    this.nS = noise(); this.sF = A.createBiquadFilter(); this.sF.type = 'bandpass'; this.sG = A.createGain(); this.sG.gain.value = 0; this.nS.connect(this.sF).connect(this.sG).connect(this.cabin);
    this.nC = noise(); this.cF = A.createBiquadFilter(); this.cF.type = 'highpass'; this.cF.frequency.value = 2500; this.cG = A.createGain(); this.cG.gain.value = 0; this.nC.connect(this.cF).connect(this.cG).connect(this.cabin);
    // squeal
    this.sq = A.createOscillator(); this.sq.type = 'triangle'; this.sqG = A.createGain(); this.sqG.gain.value = 0; this.sq.connect(this.sqG).connect(this.cabin); this.sq.start();
    // wind
    this.nW = noise(); this.wF = A.createBiquadFilter(); this.wF.type = 'lowpass'; this.wF.frequency.value = 700; this.wG = A.createGain(); this.wG.gain.value = 0; this.nW.connect(this.wF).connect(this.wG).connect(this.cabin);
    this.prevThr = 0; this.boost = 0;
    const resume = () => A.state !== 'running' && A.resume(); addEventListener('pointerdown', resume); addEventListener('keydown', resume);
  }
  update(veh, dt, inCabin) {
    if (!this.ctx) return; const A = this.ctx, t = A.currentTime, s = (p, v, k = 0.04) => p.setTargetAtTime(v, t, k);
    const rpm = Math.max(800, veh.rpm), thr = veh.in.throttle * (veh.shiftT > 0 ? 0 : 1), f = rpm / 60 * 2;
    s(this.o1.frequency, f); s(this.o2.frequency, f * 2); s(this.o3.frequency, f * 0.5);
    s(this.eF.frequency, 300 + rpm * 0.35 + thr * 2400); s(this.eG.gain, 0.09 + thr * 0.16);
    s(this.nEF.frequency, f * 3); s(this.nEG.gain, 0.02 + thr * 0.06);
    this.boost += ((thr > 0.6 && rpm > 3000 ? 1 : 0) - this.boost) * dt * (thr > 0.6 ? 1.5 : 6);
    s(this.tb.frequency, 2200 + this.boost * 3800); s(this.tbG.gain, this.boost * 0.018);
    if (this.prevThr > 0.7 && thr < 0.1 && rpm > 4500) this.pop(3 + (Math.random() * 3 | 0));   // anti-lag crackle on lift
    this.prevThr = thr;
    const sp = Math.abs(veh.speed); let loose = 0, hard = 0, slip = 0, kind = 'gravel';
    for (const w of veh.wheels) if (w.contact) { const l = w.surf !== 'asphalt' && w.surf !== 'ice'; if (l) loose++; else hard++; slip = Math.max(slip, w.slipV); kind = w.surf; }
    const fq = { gravel: 900, sand: 500, mud: 260, snow: 700, grass: 400, asphalt: 300, ice: 1800 }[kind] || 700;
    s(this.sF.frequency, fq); s(this.sG.gain, Math.min(0.35, sp * 0.012) * (loose / 4) + Math.min(0.12, sp * 0.004) * (hard / 4));
    s(this.cG.gain, kind === 'gravel' ? Math.min(0.12, (sp * 0.004 + slip * 0.01)) * loose / 4 : 0);
    s(this.sq.frequency, 700 + slip * 25); s(this.sqG.gain, hard ? Math.max(0, Math.min(0.07, (slip - 3) * 0.012)) : 0);
    s(this.wF.frequency, 300 + sp * 20); s(this.wG.gain, Math.min(0.2, sp * sp * 0.00006));
    s(this.cabin.frequency, inCabin ? 3500 : 18000, 0.2);
  }
  burst(dur, freq, gain, type = 'bandpass') {
    const A = this.ctx, t = A.currentTime, n = A.createBufferSource(); n.buffer = this.nS.buffer;
    const f = A.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = A.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f).connect(g).connect(this.cabin); n.start(t, Math.random()); n.stop(t + dur + 0.05);
  }
  pop(n) { for (let i = 0; i < n; i++) setTimeout(() => this.ctx && this.burst(0.06, 180 + Math.random() * 120, 0.5, 'lowpass'), i * (60 + Math.random() * 90)); }
  impact(k, what) { if (!this.ctx) return; this.burst(0.25 + k * 0.4, what === 'tree' ? 140 : 220, 0.4 + k * 0.8, 'lowpass'); this.burst(0.15, 2500, 0.15 + k * 0.4); }
  beep(f) { if (!this.ctx) return; const A = this.ctx, o = A.createOscillator(), g = A.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.2, A.currentTime); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + 0.35); o.connect(g).connect(this.out); o.start(); o.stop(A.currentTime + 0.4); }
}
