// Sounds of the interstate: the rumble strip under the wheels, and other cars going by (tyre roar and wind, no engine to hear at
// that speed but a truck's). Noise is shaped here: no recordings. Runs on src/fx/audio.js's context.
const C = 340;
export class RoadSound {
  constructor(audio) { this.a = audio; this.v = []; }
  make() {
    const A = this.a.ctx, out = this.out = A.createGain(); out.connect(this.a.dry); const noise = (rate = 1) => { const s = A.createBufferSource(); s.buffer = this.a.noiseBuf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 1.5); return s; };
    for (let i = 0; i < 4; i++) { const s = noise(), hum = A.createBiquadFilter(), hiss = A.createBiquadFilter(), hg = A.createGain(), g = A.createGain(), lp = A.createBiquadFilter(), pan = A.createStereoPanner ? A.createStereoPanner() : A.createGain(); hum.type = 'bandpass'; hum.frequency.value = 850; hum.Q.value = 0.8; hiss.type = 'highpass'; hiss.frequency.value = 1800; hg.gain.value = 0.22; lp.type = 'lowpass'; g.gain.value = 0; s.connect(hum).connect(lp); s.connect(hiss).connect(hg).connect(lp); lp.connect(g).connect(pan).connect(out); this.v.push({ s, g, lp, pan, car: null }); }
    // the strip: a groove passes f times a second; the body booms at f and its harmonics, the tyre slaps on every one
    const o = this.o = A.createOscillator(); o.type = 'sawtooth'; o.start(); const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 1.2; const n = noise(), nf = A.createBiquadFilter(), am = A.createGain(), depth = A.createGain(); nf.type = 'bandpass'; nf.frequency.value = 700; nf.Q.value = 0.6; am.gain.value = 0.25; depth.gain.value = 0.35; o.connect(depth).connect(am.gain); n.connect(nf).connect(am);
    this.rg = A.createGain(); this.rg.gain.value = 0; o.connect(f).connect(this.rg); am.connect(this.rg); this.rg.connect(this.a.bodyBus);
  }
  // hz: grooves a second under the wheels, 0 off the strip; side -1 / 1
  update(cars, eye, right, vel, hz, wheels, inCabin) {
    const A = this.a.ctx; if (!A || !this.a.dry) return; if (!this.o) this.make(); const t = A.currentTime, s = (p, v, k) => p.setTargetAtTime(v, t, k), mix = this.a.mix?.effects ?? 1;
    s(this.rg.gain, hz > 4 ? Math.min(1, hz / 60) * (0.35 + 0.15 * wheels) * (inCabin ? 0.62 : 0.4) : 0, hz > 4 ? 0.012 : 0.03); if (hz > 4) s(this.o.frequency, hz, 0.02); s(this.out.gain, mix * (inCabin ? 0.5 : 1), 0.1);
    // the four loudest: a voice stays with its car while that is one of them
    const L = this.L ||= []; L.length = 0; if (cars) for (const c of cars) { const d = Math.hypot(c.x - eye.x, c.z - eye.z, 1.5); if (d < 130 && c.v > 3) { c.loud = c.v * c.v * (c.type === 'truck' ? 2.2 : 1) / (d * d); L.push(c); } } L.sort((a, b) => b.loud - a.loud); L.length = Math.min(4, L.length);
    for (const v of this.v) if (v.car && !L.includes(v.car)) v.car = null;
    for (const c of L) if (!this.v.some(v => v.car === c)) { const v = this.v.find(v => !v.car); if (v) v.car = c; }
    for (const v of this.v) { const c = v.car; if (!c) { s(v.g.gain, 0, 0.08); continue; } const dx = c.x - eye.x, dz = c.z - eye.z, d = Math.hypot(dx, dz, 1.5), vr = ((Math.cos(c.h) * c.v - vel.x) * dx + (Math.sin(c.h) * c.v - vel.z) * dz) / d;
      s(v.g.gain, Math.min(1.1, Math.sqrt(c.loud) * 0.09), 0.05); s(v.s.playbackRate, (c.type === 'truck' ? 0.62 : 0.9) * Math.max(0.6, Math.min(1.7, C / (C + vr))) * (0.6 + c.v / 75), 0.03); s(v.lp.frequency, inCabin ? 1400 : Math.max(1500, 14000 - d * 90), 0.1); if (v.pan.pan) s(v.pan.pan, Math.max(-1, Math.min(1, (dx * right.x + dz * right.z) / d)) * 0.85, 0.05); }
  }
  crash(v, d) { if (this.a.ctx) this.a.shot?.(v > 8 ? 'impact/car_crash' : 'impact/collision', { gain: Math.min(1, v / 14) * Math.min(1, 12 / d) }); }
}
