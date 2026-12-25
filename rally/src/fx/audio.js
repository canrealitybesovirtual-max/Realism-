// Car and stage sound, all from recordings (assets/audio, docs/ASSETS.md); the old synthesiser is only the
// fallback while files load or if they fail, plus a few layers nothing real covers (the dump-valve flutter, the
// intake whoosh, the sub-harmonic rumble from the grain player, the dog-ring thump under the recorded gear
// select, idle rattle ticks):
//  - engine: AudioWorklet grain players (src/fx/engine-grains.js) over pools of real takes with every firing cycle
//    marked and labelled with its rpm (tools/build_audio.py GRAIN_POOLS): on load (814880 rally cars, owner's
//    full-quality WAV), overrun (dyno lift 496171, 814880 lifts, the WRX's free-rev decays 273334), idle, the
//    cabin layer (152661, inside only) and the exterior exhaust (the WRX boxer's tailpipe, 273334, outside only,
//    faded out above ~4500 rpm). Runs of a few cycles are picked at random near the wanted rpm and joined
//    phase-aligned, so nothing loops. Without AudioWorklet: the old steady-rpm on-load loops
//  - exhaust events from real bangs (banks: a random take each time, never the same twice in a row): single
//    pops of the 814880 cars on lift / upshift cuts / overrun, launch-control crackle bursts on overrun,
//    anti-lag bangs (797835) with pops; a flame per bang (main.js wraps shot())
//  - drivetrain: turbo whistle (496171) from a lagged boost model, spool-down whistle, gear whine (275805)
//  - surface: a tyre roll loop per surface driven by wheel speed and load (gravel / tarmac roar / mud / snow
//    softer / sand), slip layers (gravel spray 336787 + wheelspin, mud squelch, tarmac squeal), stones on the
//    underbody and in the wheel arches (banks of single recorded hits, more with speed and wheelspin), the
//    gravel thrown up at a launch (336787)
//  - body: booms from bumps and landings, gear clunks (louder inside)
//  - mix: inside = cabin resonance + body boom on the engine, everything muffled; outside (chase) = distance,
//    air absorption, pan and doppler from the camera; wind with speed; a limiter on the master
//  - ambience per biome and weather, the start clock (recorded beeps, 385928)
import { BIOMES, WEATHER } from '../gen/world.js';
import { ROADCAR, CAR } from '../car/vehicle.js';

const BASE = new URL('../../assets/audio/', import.meta.url).href;
const ENGINE = [['rally_ext_1330', 1330], ['rally_ext_2500', 2500], ['rally_ext_4000', 4000], ['rally_ext_5600', 5600], ['rally_ext_6150', 6150]];
// src/fx/engine-grains.js pools: per-cycle level spread and weak-firing chance (more on overrun: a lumpy burble)
const GRAINS = { on: { spread: 0.06, misfire: 0 }, off: { spread: 0.16, misfire: 0.07 }, idle: { spread: 0.1, misfire: 0.01 }, cabin: { spread: 0.06, misfire: 0 }, exh: { spread: 0.12, misfire: 0.02 } };
const CABIN = [['interior_3100', 3100], ['interior_4000', 4000]];
// tyre roll per surface (outside / inside takes for gravel), slip layers per surface
const SURF = { gravel: 'surface/gravel_tyres_1', gravelIn: 'surface/gravel_interior', asphalt: 'surface/tarmac_interior_2', mud: 'surface/offroad_4x4_dirt_puddles', snow: 'surface/snow_ice_tyres', sand: 'surface/gravel_road' };
const SURF_LP = { gravel: 16000, gravelIn: 9000, asphalt: 9000, mud: 2200, snow: 3200, sand: 6000 };   // snow softer, mud duller
const SURF_OF = { gravel: 'gravel', grass: 'gravel', sand: 'sand', mud: 'mud', snow: 'snow', ice: 'snow', asphalt: 'asphalt' };
const BANKS = ['antilag/pops_814880', 'antilag/crackle_814880', 'surface/stones_179365', 'surface/gravel_179341'];
const SHOTS = ['impact/car_crash', 'impact/metal_hit', 'impact/collision', 'impact/fast_collision', 'impact/clank_collision', 'impact/tree_trunk_hits', 'impact/rock_smash', 'impact/hood_impact',
  'gearbox/gear_select', 'antilag/antilag_bangs', 'antilag/backfire_reverb', 'surface/gravel_launch_336787', 'surface/puddle_splash', 'surface/puddle_car', 'start/beep_count', 'start/beep_go'];
const AMB = { forest: 'ambience/forest_day', tarmac: 'ambience/forest_spring_afternoon', interstate: 'ambience/forest_spring_afternoon', mud: 'ambience/forest_spring_afternoon', snow: 'ambience/wind_in_trees', mountain: 'ambience/mountain_wind_birds', desert: 'ambience/wind_strong_2' };
// The road cars' engine: loops of a Mercedes V8 at four steady speeds [take, rpm, seconds], and a bark for hard pulls. The takes
// end near 2200 rpm, so the revs are compressed on the way to them: the top one is never sped up by more than ~1.5 x
const V8 = { pad: .2, takes: [['lux-idle', 969, .8708], ['lux-low', 1445, 1.3518], ['lux-mid', 1822, 1.3582], ['lux-high', 2215, 2.1963]], rasp: .5117, siren: 4.5676 };
const WHEEL_R = 0.31, PINION = 11, MESH = 23;   // tyre radius (m); diff pinion and gearbox mesh teeth (whine pitch)
const C_SOUND = 343, REF_D = 12;                 // speed of sound (doppler); full level up to REF_D m (the chase camera's distance + its lag)
let rs = 1; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;   // sound variation only
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// tanh soft-clip curve (WaveShaper), normalised so a full-scale input stays full scale
const softClip = (k, n = 2048) => { const c = new Float32Array(n), t = Math.tanh(k); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / t; } return c; };

export class CarAudio {
  constructor(world) { this.world = world; this.buf = new Map(); this.bank = new Map(); this.rec = false; this.mix = { engine: 1, effects: 1 }; this.wsum = {}; }
  start() {
    // Quest: a 32 kHz context (decoded buffers and every node cost a third less; nothing in the mix needs > 16 kHz)
    const quest = /OculusBrowser|Quest|Pacific/i.test(globalThis.navigator?.userAgent || '');
    const AC = window.AudioContext || window.webkitAudioContext, A = this.ctx = quest ? new AC({ sampleRate: 32000, latencyHint: 'interactive' }) : new AC();
    // master: out (volume, set by main.js) -> limiter (the sum of bangs, crashes and the engine never clips).
    // Transient-friendly: the engine sits below its threshold, only bang / crash peaks reach it, and a short
    // release lets the engine come straight back (no pumping after a bang)
    const out = this.out = A.createGain(); out.gain.value = 0.5;
    const lim = this.lim = A.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.06;
    // after it a safety clipper (linear to 0.85, then soft to full scale): the limiter's lookahead lets the very
    // first millisecond of a bang through; this rounds it off instead of hard clipping
    const safe = A.createWaveShaper(); safe.curve = Float32Array.from({ length: 4096 }, (_, i) => { const x = i / 4095 * 2 - 1, a = Math.abs(x); return Math.sign(x) * (a < 0.85 ? a : 0.85 + 0.15 * Math.tanh((a - 0.85) / 0.15)); });
    out.connect(lim).connect(safe).connect(A.destination);
    // the car: everything it makes goes through carG (distance), carPan (side), cabin (muffling / air absorption)
    this.cabin = A.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.frequency.value = 20000;
    this.carPan = A.createStereoPanner ? A.createStereoPanner() : A.createGain(); this.carG = A.createGain();
    this.carG.connect(this.cabin).connect(this.carPan).connect(out);
    // turbo (whistle, intake whoosh, dump valve, spool-down): the same distance and pan, but its own, more open
    // low-pass inside (the compressor sits just ahead of the bulkhead: heard clearly in a real cockpit)
    this.tbDist = A.createGain(); this.tbLp = A.createBiquadFilter(); this.tbLp.type = 'lowpass'; this.tbLp.frequency.value = 20000;
    this.turboBus = A.createGain(); this.turboBus.connect(this.tbDist).connect(this.tbLp).connect(this.carPan);
    // engine bus: cabin resonance (a body mode near 100 Hz) and a low shelf (body boom) when inside
    this.boom = A.createBiquadFilter(); this.boom.type = 'lowshelf'; this.boom.frequency.value = 160; this.boom.gain.value = 0;
    this.cabRes = A.createBiquadFilter(); this.cabRes.type = 'peaking'; this.cabRes.frequency.value = 105; this.cabRes.Q.value = 1.8; this.cabRes.gain.value = 0;
    this.boom.connect(this.cabRes).connect(this.carG);
    this.engBus = A.createGain(); this.engBus.connect(this.boom);
    // parallel compression on the engine: a squashed copy under the dry engine keeps it dense and present
    // between firings without touching its peaks
    const pc = A.createDynamicsCompressor(); pc.threshold.value = -30; pc.knee.value = 6; pc.ratio.value = 6; pc.attack.value = 0.004; pc.release.value = 0.08;
    const pcG = A.createGain(); pcG.gain.value = 0.7; this.engBus.connect(pc).connect(pcG).connect(this.boom);
    // exhaust bangs (anti-lag, pops, crackle): their own bus with a soft clipper, so a bang can stand well above
    // the engine for an instant with a hard, raspy edge instead of being squashed by the master limiter
    this.bangBus = A.createGain(); const bsh = A.createWaveShaper(); bsh.curve = softClip(1.8); bsh.oversample = '2x';
    this.bangBus.connect(bsh).connect(this.engBus);
    this.fxBus = A.createGain(); this.fxBus.connect(this.carG);
    this.bodyBus = A.createGain(); this.bodyBus.connect(this.carG);   // booms, clunks: felt more than heard, inside
    this.voice = A.createGain(); this.voice.connect(out);           // co-driver intercom (not muffled by the cabin)
    this.dry = A.createGain(); this.dry.connect(out);               // ambience bus (its own cabin filter)
    this.synth(A);
    const resume = () => A.state !== 'running' && A.resume(); addEventListener('pointerdown', resume); addEventListener('keydown', resume);
    this.dist = 0; this.dop = 1; this.vr = 0;
    this.loaded = this.load().catch(e => console.warn('audio: recordings missing, synth only', e));
  }
  // ---------------------------------------------------------------- synthesiser (fallback) -------
  synth(A) {
    const noiseBuf = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = noiseBuf.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 2; }
    this.noiseBuf = noiseBuf;
    const noise = () => { const s = A.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s; };
    this.synthK = A.createGain(); this.synthK.connect(this.engBus);   // fades out once the engine recordings are in
    this.o1 = A.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = A.createOscillator(); this.o2.type = 'square'; this.o3 = A.createOscillator(); this.o3.type = 'sine';
    this.eF = A.createBiquadFilter(); this.eF.type = 'lowpass'; this.eF.Q.value = 3; this.eG = A.createGain(); this.eG.gain.value = 0;
    const g1 = A.createGain(); g1.gain.value = 0.5; const g2 = A.createGain(); g2.gain.value = 0.2; const g3 = A.createGain(); g3.gain.value = 0.6;
    this.o1.connect(g1).connect(this.eF); this.o2.connect(g2).connect(this.eF); this.o3.connect(g3).connect(this.eF); this.eF.connect(this.eG).connect(this.synthK);
    [this.o1, this.o2, this.o3].forEach(o => o.start());
    this.nE = noise(); this.nEF = A.createBiquadFilter(); this.nEF.type = 'bandpass'; this.nEF.Q.value = 1.2; this.nEG = A.createGain(); this.nEG.gain.value = 0; this.nE.connect(this.nEF).connect(this.nEG).connect(this.synthK);
    // turbo: synth whistle (fallback only) and intake rush (band-passed noise, kept quiet: no recording of it)
    this.tb = A.createOscillator(); this.tb.type = 'sine'; this.tbG = A.createGain(); this.tbG.gain.value = 0; this.tb.connect(this.tbG).connect(this.turboBus); this.tb.start();
    this.nT = noise(); this.tF = A.createBiquadFilter(); this.tF.type = 'bandpass'; this.tF.Q.value = 0.9; this.tG = A.createGain(); this.tG.gain.value = 0; this.nT.connect(this.tF).connect(this.tG).connect(this.turboBus);
    // straight-cut gears (fallback only once the recorded whine is in)
    this.wh1 = A.createOscillator(); this.wh1.type = 'triangle'; this.wh2 = A.createOscillator(); this.wh2.type = 'triangle';
    this.whF = A.createBiquadFilter(); this.whF.type = 'bandpass'; this.whF.Q.value = 1.4; this.whF.frequency.value = 1200; this.whG = A.createGain(); this.whG.gain.value = 0;
    const wh2g = A.createGain(); wh2g.gain.value = 0.6; this.wh1.connect(this.whF); this.wh2.connect(wh2g).connect(this.whF); this.whF.connect(this.whG).connect(this.engBus); this.wh1.start(); this.wh2.start();
    // gear rattle at idle (fallback only: the grain player ticks it on the real idle's firing pulses)
    this.nR = noise(); this.rF = A.createBiquadFilter(); this.rF.type = 'bandpass'; this.rF.frequency.value = 2600; this.rF.Q.value = 1.8;
    this.rGate = A.createGain(); this.rGate.gain.value = 0; this.rG = A.createGain(); this.rG.gain.value = 0;
    this.rLfo = A.createOscillator(); this.rLfo.type = 'square'; this.rLfo.frequency.value = 30; const rDepth = A.createGain(); rDepth.gain.value = 0.5; this.rLfo.connect(rDepth).connect(this.rGate.gain); this.rGate.gain.value = 0.5; this.rLfo.start();
    this.nR.connect(this.rF).connect(this.rGate).connect(this.rG).connect(this.engBus);
    this.sK = A.createGain(); this.sK.connect(this.fxBus);   // synth surface, fades out with recorded surfaces
    this.nS = noise(); this.sF = A.createBiquadFilter(); this.sF.type = 'bandpass'; this.sG = A.createGain(); this.sG.gain.value = 0; this.nS.connect(this.sF).connect(this.sG).connect(this.sK);
    this.sq = A.createOscillator(); this.sq.type = 'triangle'; this.sqG = A.createGain(); this.sqG.gain.value = 0; this.sq.connect(this.sqG).connect(this.sK); this.sq.start();
    this.nW = noise(); this.wF = A.createBiquadFilter(); this.wF.type = 'lowpass'; this.wF.frequency.value = 700; this.wG = A.createGain(); this.wG.gain.value = 0; this.nW.connect(this.wF).connect(this.wG).connect(this.out);
    this.prevThr = 0; this.boost = 0; this.gearWas = 2; this.stoneT = 0; this.ld = 0; this.crackT = 0; this.wasLift = false; this.fzW = [0, 0, 0, 0]; this.boomT = 0; this.launchT = 0; this.airWas = 0;
  }
  // ---------------------------------------------------------------- recordings ------------------
  async get(name) {
    if (!this.buf.has(name)) this.buf.set(name, fetch(BASE + name + '.ogg').then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }).then(a => this.ctx.decodeAudioData(a)).catch(e => { console.warn('audio', name, e.message); return null; }));
    return this.buf.get(name);
  }
  // a bank: one file of several takes + json [start, length] (tools/build_audio.py BANKS); this.bank holds it once loaded
  async getBank(name) {
    const [b, m] = await Promise.all([this.get(name), fetch(BASE + name + '.json').then(r => r.ok ? r.json() : null).catch(() => null)]);
    if (b && m) this.bank.set(name, { shots: m.shots.map(([s, n]) => [s / m.sr, n / m.sr]), last: -1 });
  }
  loop(buf, dest, gain = 0) { const A = this.ctx, s = A.createBufferSource(); s.buffer = buf; s.loop = true; const g = A.createGain(); g.gain.value = gain; s.connect(g).connect(dest); s.start(0, rnd() * buf.duration); return { s, g }; }
  // one AudioWorklet node per pool; output 1 of the idle node is the gear rattle
  async grains() {
    const A = this.ctx; if (!A.audioWorklet) throw new Error('no AudioWorklet');
    this.cOut = A.createGain(); this.cOut.gain.value = 0; this.cOut.connect(this.engBus);
    // exterior exhaust: its own path (a low shelf for the tailpipe's thump), only outside
    // (a low shelf for the tailpipe's thump, a low-pass that keeps only its body when it is pitched up high)
    this.xOut = A.createGain(); this.xOut.gain.value = 0; const xs = A.createBiquadFilter(); xs.type = 'lowshelf'; xs.frequency.value = 120; xs.gain.value = 4;
    this.xLp = A.createBiquadFilter(); this.xLp.type = 'lowpass'; this.xLp.Q.value = 0.6; this.xLp.frequency.value = 4000; this.xOut.connect(xs).connect(this.xLp).connect(this.engBus);
    // sub-harmonic rumble (output 2 of the on / off nodes: half and quarter firing frequency, phase-locked to
    // the firing cycles), low-passed: the deep beat under a real 4-cylinder rally engine
    this.subG = A.createGain(); this.subG.gain.value = 0; const subLp = A.createBiquadFilter(); subLp.type = 'lowpass'; subLp.frequency.value = 180; subLp.Q.value = 0.5;
    this.subG.connect(subLp).connect(this.engBus);
    await A.audioWorklet.addModule(new URL('./engine-grains.js', import.meta.url));
    const names = Object.keys(GRAINS), gr = {};
    const pools = await Promise.all(names.map(async n => {
      const [meta, buf] = await Promise.all([fetch(BASE + 'engine/grains_' + n + '.json').then(r => { if (!r.ok) throw new Error(n); return r.json(); }), this.get('engine/grains_' + n)]);
      if (!buf) throw new Error('grains_' + n); return { ...meta, data: buf.getChannelData(0) };
    }));
    names.forEach((n, i) => {
      // resampling cap: 1.3x (above it the pitch holds); the cabin pool (to 4240 rpm) fades out beyond its reach;
      // the WRX tailpipe (to 3260 rpm) is a low-passed body layer at every rpm, so it may go to 2.5x
      const opt = { seed: 1 + i * 7919 + ((Math.random() * 1e6) | 0), maxUp: n === 'exh' ? 2.5 : 1.3, fadeUp: n === 'cabin' };
      const node = new AudioWorkletNode(A, 'engine-grains', { numberOfInputs: 0, numberOfOutputs: 3, outputChannelCount: [1, 1, 1], processorOptions: opt });
      node.port.postMessage(pools[i]); node.connect(n === 'cabin' ? this.cOut : n === 'exh' ? this.xOut : this.eLoad, 0);
      if (n === 'idle') node.connect(this.engBus, 1);
      if (n === 'on' || n === 'off') node.connect(this.subG, 2);
      const P = node.parameters; P.get('spread').value = GRAINS[n].spread; P.get('misfire').value = GRAINS[n].misfire;
      gr[n] = { node, rpm: P.get('rpm'), gain: P.get('gain'), rattle: P.get('rattle') };
    });
    return gr;
  }
  // a loop between the pads at the file's ends (no click at the seam)
  seam(buf, len, dest) { const A = this.ctx, s = A.createBufferSource(), g = A.createGain(); s.buffer = buf; s.loop = true; s.loopStart = V8.pad; s.loopEnd = Math.min(buf.duration, V8.pad + len); g.gain.value = 0; s.connect(g).connect(dest); s.start(0, V8.pad + rnd() * len); return { s, g }; }
  async roadEngine() {
    const A = this.ctx, bufs = await Promise.all([...V8.takes.map(t => t[0]), 'rasp', 'siren-wail'].map(n => this.get('road/' + n)));
    if (!bufs.slice(0, 5).every(Boolean)) return null;
    const lp = A.createBiquadFilter(), shelf = A.createBiquadFilter(), out = A.createGain(), sub = A.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = .5; shelf.type = 'lowshelf'; shelf.frequency.value = 150; shelf.gain.value = 8; sub.type = 'lowpass'; sub.frequency.value = 190; out.gain.value = 0;
    lp.connect(shelf).connect(out).connect(this.engBus); sub.connect(out);
    return { lp, out, takes: V8.takes.map(([, rpm, len], i) => ({ rpm, ...this.seam(bufs[i], len, lp) })), rasp: this.seam(bufs[4], V8.rasp, lp), sub: this.seam(bufs[0], V8.takes[0][2], sub), siren: bufs[5] ? this.seam(bufs[5], V8.siren, this.fxBus) : null };
  }
  roadUpdate(s, rpm, load, dop, inCabin, veh) {
    const V = this.v8, L = V.takes, hi = clamp((rpm - 700) / 5500, 0, 1), a = 850 * (Math.max(rpm, 300) / 850) ** .68 * ROADCAR.sound.firing, x = Math.log(a);
    let k = 0; while (k < L.length - 2 && x > Math.log(L[k + 1].rpm)) k++;
    const f = clamp((x - Math.log(L[k].rpm)) / Math.log(L[k + 1].rpm / L[k].rpm), 0, 1) * Math.PI / 2;
    for (let i = 0; i < L.length; i++) { s(L[i].g.gain, i === k ? Math.cos(f) : i === k + 1 ? Math.sin(f) : 0, .035); s(L[i].s.playbackRate, clamp(a / L[i].rpm, .45, 2.4) * dop, .02); }
    s(V.out.gain, (inCabin ? .5 : .8) * (.55 + .45 * load) * (.75 + .35 * hi), .06); s(V.lp.frequency, 1000 + 4200 * (.25 + .75 * load) * (.45 + .55 * hi) + 2500 * hi, .05);
    const hard = clamp((load - .6) / .4, 0, 1) * hi; s(V.rasp.g.gain, .28 * hard * hard, .05); s(V.rasp.s.playbackRate, (.75 + .55 * hi) * dop, .05);
    s(V.sub.g.gain, .3 * (.55 + .45 * load), .05); s(V.sub.s.playbackRate, clamp(a / 969, .45, 2.4) * .5 * dop, .02);
    if (V.siren) { s(V.siren.g.gain, this.siren ? (inCabin ? .22 : .6) : 0, .08); s(V.siren.s.playbackRate, dop, .02); }
  }
  async load() {
    const A = this.ctx;
    // engine first (it is the sound that matters most)
    this.eLoad = A.createBiquadFilter(); this.eLoad.type = 'lowpass'; this.eLoad.Q.value = 0.7;
    // tone (owner: "a high-pitched Honda Civic"): the firing line and its first harmonics (80-250 Hz at
    // 2400-7500 rpm) up, the 2-5 kHz buzz down, then a raspy parallel soft clip of the low-mids (the exhaust's
    // crackly edge; more outside)
    this.eBody = A.createBiquadFilter(); this.eBody.type = 'peaking'; this.eBody.frequency.value = 150; this.eBody.Q.value = 0.7;
    this.eLow = A.createBiquadFilter(); this.eLow.type = 'lowshelf'; this.eLow.frequency.value = 110; this.eLow.gain.value = 5;
    this.eCut = A.createBiquadFilter(); this.eCut.type = 'peaking'; this.eCut.frequency.value = 3200; this.eCut.Q.value = 0.6; this.eCut.gain.value = -7;
    this.eOut = A.createGain(); this.eOut.gain.value = 0;
    this.eLoad.connect(this.eBody).connect(this.eLow).connect(this.eCut).connect(this.eOut).connect(this.engBus);
    const rLp = A.createBiquadFilter(); rLp.type = 'lowpass'; rLp.frequency.value = 1400; const rSh = A.createWaveShaper(); rSh.curve = softClip(5); rSh.oversample = '2x';
    const rHp = A.createBiquadFilter(); rHp.type = 'lowpass'; rHp.frequency.value = 3000; this.rasp = A.createGain(); this.rasp.gain.value = 0;
    this.eCut.connect(rLp).connect(rSh).connect(rHp).connect(this.rasp).connect(this.eOut);
    // grain player (no loops: see engine-grains.js); the old on-load loops only where AudioWorklet is missing
    if (ROADCAR) this.v8 = await this.roadEngine();
    this.gr = this.v8 ? null : await this.grains().catch(e => { console.warn('audio: engine grains unavailable, loops instead', e); return null; });
    if (!this.gr && !this.v8) {
      const eng = await Promise.all(ENGINE.map(([n]) => this.get('engine/' + n)));
      if (eng.every(Boolean)) this.eng = eng.map((b, i) => ({ on: this.loop(b, this.eLoad), rpm: ENGINE[i][1] }));
    }
    if (!this.gr && this.eng) {
      const cab = await Promise.all(CABIN.map(([n]) => this.get('engine/' + n)));
      if (cab.every(Boolean)) { this.cOut = A.createGain(); this.cOut.gain.value = 0; this.cOut.connect(this.engBus); this.cab = cab.map((b, i) => ({ ...this.loop(b, this.cOut), rpm: CABIN[i][1] })); }
    }
    this.rec = !!(this.gr || this.eng || this.v8);
    // surfaces: a roll loop per surface (each with its own tone filter), then the slip layers
    const sb = await Promise.all(Object.values(SURF).map(n => this.get(n)));
    this.sBus = A.createGain(); this.sBus.connect(this.fxBus);
    this.surf = {}; Object.keys(SURF).forEach((k, i) => {
      if (!sb[i]) return; const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = SURF_LP[k]; f.connect(this.sBus); this.surf[k] = this.loop(sb[i], f);
    });
    this.recSurf = Object.keys(this.surf).length >= 3;
    await Promise.all([...SHOTS.map(n => this.get(n)), ...BANKS.map(n => this.getBank(n))]);
    const [ws, spray, mudSpin, sq, wi, wo] = await Promise.all(['surface/gravel_wheelspin', 'surface/gravel_spray_336787', 'surface/mud_stuck_wheelspin', 'surface/tyre_squeal', 'ambience/wind_inside_car', 'ambience/wind_strong'].map(n => this.get(n)));
    if (ws) this.spin = this.loop(ws, this.sBus); if (spray) this.spray = this.loop(spray, this.sBus); if (mudSpin) this.mudSpin = this.loop(mudSpin, this.sBus);
    if (sq) this.squeal = this.loop(sq, this.sBus);
    // wind: the cabin take inside; outside a recorded gust band-passed by speed (rushing air past the camera)
    if (wi) this.windIn = this.loop(wi, this.out);
    if (wo) { this.wOutF = A.createBiquadFilter(); this.wOutF.type = 'bandpass'; this.wOutF.Q.value = 0.6; this.wOutF.connect(this.out); this.windOut = this.loop(wo, this.wOutF); }
    // drivetrain recordings (docs/ASSETS.md): turbo whistle at full boost and straight-cut gear whine, both
    // pitched at runtime (playbackRate); the spool-down whistle as a lift one-shot
    const [tw, gw] = await Promise.all([this.get('turbo/whistle_496171'), this.get('gearbox/whine_275805'), this.get('turbo/spooldown_496171')]);
    if (tw) this.tw = this.loop(tw, this.turboBus); if (gw) this.gw = this.loop(gw, this.engBus);
    // ambience: biome bed + rain
    if (this.world) {
      this.ambF = A.createBiquadFilter(); this.ambF.type = 'lowpass'; this.ambF.frequency.value = 20000; this.ambF.connect(this.dry);
      const a = await this.get(AMB[this.world.biome] || AMB.forest); if (a) this.amb = this.loop(a, this.ambF, 0.55);
      const W = WEATHER[this.world.weather] || {};
      if (W.rain) { const r = await this.get('ambience/rain_heavy'), ri = await this.get('ambience/rain_inside_car'); if (r) this.rain = this.loop(r, this.ambF, 0.5 * W.rain); if (ri) this.rainIn = this.loop(ri, this.out, 0); }
      if (BIOMES[this.world.biome]?.snow || W.snowfall) { const w = await this.get('ambience/wind_strong'); if (w) this.wind = this.loop(w, this.ambF, 0.12); }
    }
  }
  // play a buffer (or a slice of it): delay s from now, a low-pass, a fixed duration
  play(b, { gain = 1, rate = 1, dest = this.fxBus, off = 0, dur = 0, lp = 0, delay = 0, still = false } = {}) {
    const A = this.ctx, s = A.createBufferSource(), t0 = A.currentTime + delay, r = rate * (still ? 1 : this.dop);   // doppler: the car's own sounds
    s.buffer = b; s.playbackRate.value = r;
    const g = A.createGain(); g.gain.value = gain; let node = s;
    if (lp) { const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
    node.connect(g);
    g.connect(dest);
    const o = Math.min(off, Math.max(0, b.duration - 0.05)), d = dur ? Math.min(dur, b.duration - o) : 0;   // d: seconds of the buffer
    s.start(t0, o, d || undefined);
    if (d) { const e = t0 + d / r; g.gain.setValueAtTime(gain, Math.max(t0, e - 0.03)); g.gain.linearRampToValueAtTime(0, e); }
  }
  shot(name, o = {}) {
    const p = this.buf.get(name); if (!p || !this.ctx) return;
    p.then(b => b && this.play(b, o));
  }
  // a random take of a bank, never the one played last; false while the bank is not loaded
  take(name, o = {}) {
    const B = this.bank.get(name); if (!B || !this.ctx) return false;
    const n = B.shots.length; let i = Math.floor(rnd() * n); if (n > 1 && i === B.last) i = (i + 1 + Math.floor(rnd() * (n - 1))) % n; B.last = i;
    const [s, d] = B.shots[i]; this.shot(name, { ...o, off: s, dur: d }); return true;
  }
  // ---------------------------------------------------------------- per frame -------------------
  // the camera's position and right axis, for place()
  listen(cam) {
    if (!this.ctx) return; const p = cam.getWorldPosition(this._lp ||= cam.position.clone()), q = cam.getWorldQuaternion(this._lq ||= cam.quaternion.clone());
    (this._lr ||= p.clone()).set(1, 0, 0).applyQuaternion(q);
  }
  // outside the car: distance (level, air absorption), side (pan) and doppler from the camera to the car
  place(veh, dt, inCabin) {
    const P = this._lp; if (!P || !veh.p || inCabin) { this.dist = 0; this.vr = 0; this.dop = 1; this.pan = 0; return; }
    const dx = veh.p.x - P.x, dy = (veh.p.y ?? P.y) - P.y, dz = veh.p.z - P.z, d = Math.hypot(dx, dy, dz);
    const vr = this.distWas != null && dt > 0 ? (d - this.distWas) / dt : 0; this.distWas = d;
    this.vr += (clamp(vr, -80, 80) - this.vr) * Math.min(1, dt / 0.15);   // smoothed: camera jitter is no doppler
    this.dist = d; this.dop = clamp(C_SOUND / (C_SOUND + this.vr), 0.8, 1.25);
    const R = this._lr; this.pan = R && d > 0.5 ? clamp((dx * R.x + dy * R.y + dz * R.z) / d, -1, 1) * 0.7 : 0;
  }
  update(veh, dt, inCabin) {
    if (!this.ctx) return; const A = this.ctx, t = A.currentTime, s = (p, v, k = 0.04) => p.setTargetAtTime(v, t, k);
    if (inCabin !== this.inWas) this.distWas = null; this.inWas = inCabin;
    this.place(veh, dt, inCabin);
    const dop = this.dop, rpm = Math.max(CAR.conv > 1 ? 600 : 800, veh.rpm), thr = veh.in.throttle * (veh.shiftT > 0 ? 0 : 1), f = rpm / 60 * 2, sp = Math.abs(veh.speed);
    // ---- mix: buses, inside (cabin resonance, body boom, muffling) vs outside (distance, air, pan)
    const mix = this.mix || {}; s(this.engBus.gain, mix.engine ?? 1, 0.1); s(this.fxBus.gain, mix.effects ?? 1, 0.1); s(this.bodyBus.gain, mix.effects ?? 1, 0.1);
    s(this.boom.gain, inCabin ? 6 : 0, 0.2); s(this.cabRes.gain, inCabin ? 6 : 0, 0.2);   // inside: boomy
    const dk = inCabin ? 1 : REF_D / Math.max(REF_D, this.dist);
    s(this.carG.gain, dk, 0.05); s(this.tbDist.gain, dk * (mix.engine ?? 1), 0.05);
    s(this.tbLp.frequency, inCabin ? 7000 : clamp(18000 - this.dist * 60, 4000, 18000), 0.2); if (this.carPan.pan) s(this.carPan.pan, this.pan || 0, 0.08);
    s(this.cabin.frequency, inCabin ? 3000 : clamp(18000 - this.dist * 60, 4000, 18000), 0.2);   // inside: muffled highs
    // ---- engine: idle / on-load / overrun grain streams, the exterior exhaust (or the fallback loops' rpm crossfade)
    const lift = thr < 0.1 && rpm > 1700;                        // overrun: throttle shut above idle
    this.ld += ((lift ? 0 : Math.max(thr, rpm < 1700 ? 0.35 : 0.15)) - this.ld) * Math.min(1, dt / (thr > this.ld ? 0.05 : 0.09));
    const load = this.ld;
    if (this.v8) { s(this.synthK.gain, 0, 0.3); this.roadUpdate(s, veh.rpm, load, dop, inCabin, veh); }
    else if (this.rec && this.gr) {
      s(this.synthK.gain, 0, 0.3);
      // sound rpm: the recordings' idle is a rally car's ~1700 rpm, the sim idles at 950: the low range is
      // compressed (950 -> 1600, 2600 and up unchanged) so the idle plays near its own pitch
      const sr = (rpm < 2600 ? 1600 + (rpm - 950) * (1000 / 1650) : rpm) * dop;
      const idle = clamp((1700 - rpm) / 600, 0, 1) * (1 - Math.min(1, thr * 2.5));
      const G = this.gr, k = 1 - idle;                                // equal power over the three streams
      s(G.on.gain, Math.sqrt(k * load) * 1.2, 0.03); s(G.off.gain, Math.sqrt(k * (1 - load)) * 1.8, 0.03); s(G.idle.gain, Math.sqrt(idle), 0.05);
      // sub-harmonic rumble: strongest on load, felt more than heard inside (the cabin boom lifts it further)
      s(this.subG.gain, (1 - idle) * (0.35 + 0.65 * load) * (inCabin ? 0.3 : 0.95), 0.05);
      s(this.rasp.gain, (inCabin ? 0.12 : 0.3) * (0.4 + 0.6 * load), 0.05);
      for (const n of ['on', 'off', 'idle', 'cabin']) s(G[n].rpm, sr, 0.02);
      s(G.cabin.gain, inCabin ? 1 : 0, 0.15);                         // interior layer (level on cOut below)
      // exhaust body: the WRX boxer's tailpipe at the sim's own rpm (its idle is ~750) at every rpm, under load
      // and on the overrun burble alike; above its recording (~3300 rpm) it is pitched up and low-passed to its
      // firing line and first harmonics (body, not timbre); quieter inside (through the floor)
      const xk = (inCabin ? 0.5 : 1) * (0.55 + 0.45 * Math.max(load, lift ? 0.6 : 0));
      s(G.exh.gain, 1, 0.1); s(G.exh.rpm, rpm * dop, 0.02); s(this.xOut.gain, xk * (rpm > 3300 ? 0.48 : 0.36), 0.06);
      s(this.xLp.frequency, rpm < 3000 ? 4000 : clamp(rpm / 30 * 2.6, 420, 700), 0.05);
      s(G.idle.rattle, !veh.stalled ? (inCabin ? 0.16 : 0.06) * (1 - Math.min(1, sp / 8) * 0.5) : 0, 0.08);
    } else if (this.rec && this.eng) {
      s(this.synthK.gain, 0, 0.3);
      const E = this.eng; let i = 0; while (i < E.length - 2 && rpm > E[i + 1].rpm) i++;
      const x = clamp((rpm - E[i].rpm) / (E[i + 1].rpm - E[i].rpm), 0, 1);
      for (let k = 0; k < E.length; k++) {
        const e = E[k], w = k === i ? Math.cos(x * Math.PI / 2) : k === i + 1 ? Math.sin(x * Math.PI / 2) : 0, r = clamp(rpm / e.rpm, 0.55, 1.9);
        s(e.on.g.gain, w, 0.03); s(e.on.s.playbackRate, r * dop, 0.02);
      }
    } else s(this.synthK.gain, 1, 0.1);
    if (this.rec) {
      s(this.eLoad.frequency, 900 + load * 5000 + rpm * 0.3, 0.05); s(this.eBody.gain, 4 + load * 3, 0.1);
      s(this.eOut.gain, (inCabin ? 0.32 : 0.52) * (0.5 + 0.5 * load) * (veh.cutT > 0 ? 0.4 : 1), 0.04);
      if (this.cab) {
        const C = this.cab, y = clamp((rpm - 3100) / 900, 0, 1);
        for (let k = 0; k < C.length; k++) { s(C[k].g.gain, k ? Math.sin(y * Math.PI / 2) : Math.cos(y * Math.PI / 2), 0.05); s(C[k].s.playbackRate, clamp(rpm / C[k].rpm, 0.4, 2.1), 0.02); }
      }
      if (this.cOut) s(this.cOut.gain, inCabin ? 0.35 * (0.5 + 0.5 * load) : 0, 0.15);
    }
    s(this.o1.frequency, f); s(this.o2.frequency, f * 2); s(this.o3.frequency, f * 0.5);
    s(this.eF.frequency, 300 + rpm * 0.35 + thr * 2400); s(this.eG.gain, 0.09 + thr * 0.16);
    s(this.nEF.frequency, f * 3); s(this.nEG.gain, 0.02 + thr * 0.06);
    // ---- turbo: boost builds with throttle and revs (slower with a bigger turbo), anti-lag holds it. The sound
    // of anti-lag is always there (every R5 / Rally2 car runs it: bangs and crackle on each lift); the upgrade
    // (C.als) makes it bigger and also keeps the boost up
    const C = veh.C || {}, als = C.als || 0, alsS = Math.max(0.6, als);
    const bT = ROADCAR ? 0 : Math.max(thr, lift ? als : 0) * clamp((rpm - 2300) / 2500, 0, 1);
    this.boost += (bT - this.boost) * Math.min(1, dt / (bT > this.boost ? 0.35 + (C.turboLag || 0) : 0.25));
    s(this.tb.frequency, 1900 + this.boost * 4300 + rpm * 0.15); s(this.tbG.gain, this.tw ? 0 : this.boost * this.boost * (this.rec ? 0.011 : 0.018) * (inCabin ? 1.3 : 1));
    // recorded compressor whistle (10.5 kHz at full boost in the take, played at ~3.8-8.9 kHz): pitch follows the
    // shaft speed (boost, revs)
    if (this.tw) { s(this.tw.s.playbackRate, Math.min(0.85, 0.36 + 0.42 * this.boost + rpm / 80000) * dop, 0.05); s(this.tw.g.gain, this.boost * this.boost * 0.8, 0.05); }
    // intake whoosh: the compressor's air rush, broadband, rising with boost (clearly audible under throttle)
    s(this.tF.frequency, 700 + this.boost * 1600); s(this.tG.gain, this.boost * (0.3 + 0.7 * thr) * (inCabin ? 0.16 : 0.12));
    // ---- lift-off: blow-off (no anti-lag) or anti-lag bangs; overrun crackle and pops
    const pedal = veh.in.throttle;                               // the driver's foot (a shift cut is not a lift)
    // a lift from load: the dump valve vents the boost (flutter + the recorded spool-down whistle) and the
    // anti-lag fires a burst of bangs; then crackle and pops for as long as the overrun lasts
    if (!ROADCAR && this.prevThr > 0.6 && pedal < 0.15 && !this.wasLift) {
      if (this.boost > 0.3) { this.blowOff(this.boost, inCabin); this.shot('turbo/spooldown_496171', { gain: this.boost * (inCabin ? 0.9 : 0.7), rate: 0.85 + 0.2 * this.boost, dest: this.turboBus }); }
      if (rpm > 3000) this.bangs(inCabin, 0.7 + alsS * 0.3);
      this.wasLift = true; this.liftT = 0;
    } else if (pedal > 0.3) this.wasLift = false;
    // overrun: unburnt fuel lighting in the hot exhaust: dense crackle bursts and pops, thickest just after the lift
    this.liftT = (this.liftT ?? 9) + dt;
    if (lift && rpm > 2800 && this.rec && !ROADCAR) {
      this.crackT -= dt * (2.5 + 3.5 * alsS) * (rpm - 2300) / 3000 * (this.liftT < 1.2 ? 1.6 : 1);
      if (this.crackT < 0) {
        this.crackT = 0.08 + rnd() * 0.4;
        if (rnd() < 0.3 + 0.2 * alsS) this.pop(1 + (rnd() < 0.3 ? 1 : 0), inCabin);
        else this.take('antilag/crackle_814880', { gain: (inCabin ? 0.5 : 0.75) * (0.5 + 0.5 * rnd()), rate: 0.9 + rnd() * 0.16, dest: this.bangBus });
      }
    }
    this.prevThr = pedal;
    // ---- gearbox: whine by road speed (final drive) and input shaft, louder under load or hard overrun
    const gr = Math.abs(C.gears?.[veh.gear] || 0), fd = C.final || 2.2, wheelHz = sp / (2 * Math.PI * WHEEL_R);
    s(this.wh1.frequency, 40 + wheelHz * fd * PINION, 0.03); s(this.wh2.frequency, 40 + wheelHz * fd * gr * MESH * 0.5, 0.03);
    s(this.whF.frequency, 500 + wheelHz * fd * PINION * 1.2, 0.05);
    const torq = Math.max(load, lift ? 0.6 : 0) * (veh.clutch ?? 1);
    const whK = ROADCAR ? 0 : Math.min(1, sp / 25) * (0.25 + 0.75 * torq);
    s(this.whG.gain, this.gw ? 0 : whK * (inCabin ? 0.028 : 0.009), 0.06);
    // recorded straight-cut whine (a reverse-gear take, mesh tone ~362 Hz): pitched to the final-drive mesh
    if (this.gw && !ROADCAR) { s(this.gw.s.playbackRate, clamp((40 + wheelHz * fd * PINION) / 362, 0.2, 4) * dop, 0.03); s(this.gw.g.gain, whK * (inCabin ? 0.08 : 0.025), 0.06); }
    // ---- gear rattle at idle (fallback: the grain player ticks it on the idle's firing pulses)
    s(this.rLfo.frequency, rpm / 30, 0.05);
    s(this.rG.gain, !this.gr && rpm < 1650 && thr < 0.15 && !veh.stalled ? (inCabin ? 0.05 : 0.018) * (1 - Math.min(1, sp / 8) * 0.5) : 0, 0.08);
    // ---- shift: dog-ring clunk (recorded select + a low thump), felt through the floor inside
    if (ROADCAR) this.gearWas = veh.gear;   // an automatic: nothing to hear but the revs
    if (veh.gear !== this.gearWas) {
      if (veh.gear !== 1 && this.rec) this.shot('gearbox/gear_select', { gain: inCabin ? 0.45 : 0.1, rate: (veh.gear > this.gearWas ? 1 : 0.85) * (0.9 + rnd() * 0.2), lp: inCabin ? 0 : 2500, dest: this.bodyBus });
      this.burst(0.07, 110, inCabin ? 0.25 : 0.06, 'lowpass', this.bodyBus);
      if (veh.gear > this.gearWas && veh.gear > 2 && rpm > 5000 && rnd() < 0.35) this.pop(1, inCabin, 0.05);   // ignition-cut pop
      this.gearWas = veh.gear;
    }
    // ---- surface: per wheel on the ground: surface, rolling speed, load, slip
    let loose = 0, hard = 0, slip = 0, roll = 0, lk = 0, nc = 0, kind = 'gravel'; const wsum = this.wsum; for (const k in wsum) wsum[k] = 0;
    for (const w of veh.wheels) if (w.contact) {
      const l = w.surf !== 'asphalt' && w.surf !== 'ice'; if (l) loose++; else hard++; slip = Math.max(slip, w.slipV || 0); kind = w.surf;
      const k = SURF_OF[w.surf] || 'gravel'; wsum[k] = (wsum[k] || 0) + 0.25; nc++;
      roll += Math.abs(w.omega != null ? w.omega * WHEEL_R : sp); lk += w.fz0 ? clamp(w.fz / w.fz0, 0, 2.5) : 1;
    }
    roll = nc ? roll / nc : 0; lk = nc ? lk / nc : 0;
    const lkey = SURF_OF[kind] || 'gravel', looseK = loose / 4;
    if (this.recSurf) {
      s(this.sK.gain, 0, 0.3);
      // roll: level from the wheels' rolling speed, a little more under load (compression into a corner / dip)
      const lvl = Math.min(1, roll / 22) ** 0.8 * (0.75 + 0.25 * Math.min(1.6, lk));
      for (const k in this.surf) {
        const L = this.surf[k];
        const base = k === 'gravelIn' ? 'gravel' : k, w = (wsum[base] || 0) * (k === 'gravel' ? (inCabin ? 0.3 : 1) : k === 'gravelIn' ? (inCabin ? 1 : 0) : 1);
        const gk = { asphalt: 0.45, snow: 0.55, mud: 0.8, sand: 0.6 }[k] ?? 0.7;
        s(L.g.gain, w * lvl * gk, 0.08); s(L.s.playbackRate, Math.min(1.5, 0.75 + roll * 0.012) * (k === 'snow' ? 0.85 : 1) * dop, 0.1);
      }
      // slip: gravel spray + wheelspin take, mud squelch, tarmac squeal (scaled by slip, loose / hard wheels)
      const sl = clamp((slip - 3) / 9, 0, 1), gravelK = (wsum.gravel || 0) + (wsum.sand || 0) * 0.6;
      if (this.spray) s(this.spray.g.gain, gravelK * sl * (inCabin ? 0.35 : 0.6), 0.06);
      if (this.spin) s(this.spin.g.gain, gravelK * sl * 0.4 + (wsum.snow || 0) * sl * 0.25, 0.06);
      if (this.mudSpin) s(this.mudSpin.g.gain, (wsum.mud || 0) * sl * 0.7, 0.08);
      if (this.squeal) { s(this.squeal.g.gain, hard ? Math.min(0.4, Math.max(0, (slip - 2.5) * 0.06)) * hard / 4 * 2 : 0, 0.05); s(this.squeal.s.playbackRate, (0.9 + Math.min(0.3, slip * 0.02)) * dop, 0.05); }
      // launch on a loose surface: the gravel thrown up behind the car (once per launch)
      this.launchT -= dt;
      if (looseK > 0.5 && sp < 6 && slip > 5 && pedal > 0.6 && this.launchT < 0 && kind !== 'snow') { this.launchT = 6; this.shot('surface/gravel_launch_336787', { gain: inCabin ? 0.35 : 0.6, lp: kind === 'mud' ? 1500 : 0 }); }
      // a wheel running into standing water (src/car/grip.js puddles)
      let pud = 0; for (const wh of veh.wheels) if (wh.contact && wh.puddle > pud) pud = wh.puddle;
      this.pudT = (this.pudT || 0) - dt;
      if (pud > 0.15 && !this.inPud && sp > 3 && this.pudT < 0) { this.pudT = 0.3; this.shot(sp > 14 ? 'surface/puddle_car' : 'surface/puddle_splash', { gain: pud * Math.min(1, 0.3 + sp / 30) * (inCabin ? 0.5 : 0.9) }); }
      this.inPud = pud > 0.1;
      // stones in the underbody and wheel arches (gravel / sand): more with speed and wheelspin
      const stoneK = gravelK * (kind === 'sand' ? 0.5 : 1);
      if (stoneK > 0 && sp > 2) {
        this.stoneT -= dt * stoneK * (0.3 + sp * 0.08 + slip * 0.25);
        if (this.stoneT < 0) {
          this.stoneT = 0.08 + rnd() * rnd() * 1.2;
          const under = rnd() < 0.55, g = (0.35 + 0.65 * rnd()) * (0.6 + 0.4 * Math.min(1, sp / 25));
          // underbody: a duller knock (the floor pan), loud inside; arch: brighter, from the wheel well
          this.take(rnd() < 0.5 ? 'surface/stones_179365' : 'surface/gravel_179341', under
            ? { gain: g * (inCabin ? 0.5 : 0.18), rate: 0.8 + rnd() * 0.25, lp: inCabin ? 2200 : 3500 }
            : { gain: g * (inCabin ? 0.3 : 0.22), rate: 0.95 + rnd() * 0.35 });
        }
      }
    } else s(this.sK.gain, 1, 0.1);
    const fq = { gravel: 900, sand: 500, mud: 260, snow: 700, grass: 400, asphalt: 300, ice: 1800 }[kind] || 700;
    s(this.sF.frequency, fq); s(this.sG.gain, Math.min(0.35, sp * 0.012) * looseK + Math.min(0.12, sp * 0.004) * (hard / 4));
    s(this.sq.frequency, 700 + slip * 25); s(this.sqG.gain, hard ? Math.max(0, Math.min(0.07, (slip - 3) * 0.012)) : 0);
    // ---- body: booms from bumps (a sharp rise of a wheel's load) and landings, felt inside
    this.boomT -= dt;
    if (this.airWas > 0.35 && !(veh.airT > 0)) { this.boomT = 0.25; this.thump(Math.min(1, 0.4 + this.airWas * 0.6), inCabin, lkey, true); }
    this.airWas = veh.airT || 0;
    veh.wheels.forEach((w, i) => {
      const fz0 = w.fz0 || 3500, fz = w.contact ? w.fz || 0 : 0, j = (fz - this.fzW[i]) / fz0; this.fzW[i] = fz;
      if (j > 1.4 && this.boomT < 0 && !(veh.airT > 0)) { this.boomT = 0.18; this.thump(Math.min(1, (j - 1.4) / 2), inCabin, lkey); }
    });
    // ---- wind with speed (outside: rushing air at the camera; inside: the cabin take), ambience
    s(this.wF.frequency, 300 + sp * 20); s(this.wG.gain, this.windOut || this.windIn ? 0 : Math.min(0.2, sp * sp * 0.00006));
    if (this.windOut) { s(this.windOut.g.gain, inCabin ? 0 : Math.min(0.3, sp * sp * 0.00008), 0.2); s(this.wOutF.frequency, 400 + sp * 25, 0.2); }
    if (this.windIn) s(this.windIn.g.gain, inCabin ? Math.min(0.3, sp * sp * 0.00008) : 0, 0.2);
    if (this.ambF) { s(this.ambF.frequency, inCabin ? 1400 : 18000, 0.3); s(this.dry.gain, inCabin ? 0.6 : 1, 0.3); }
    if (this.rainIn) s(this.rainIn.g.gain, inCabin ? 0.45 : 0, 0.3);
  }
  // a jolt through the body: the recorded panel hit slowed and muffled to a boom, plus suspension knock;
  // landings louder; on soft ground (mud, snow) duller
  thump(k, inCabin, kind, landing = false) {
    if (!this.rec) { this.burst(0.18, 90, (inCabin ? 0.5 : 0.2) * k, 'lowpass', this.bodyBus); return; }
    const soft = kind === 'mud' || kind === 'snow', g = (inCabin ? 0.75 : 0.3) * (landing ? 1 : 0.6) * (0.3 + 0.7 * k);
    this.shot('impact/hood_impact', { gain: g, rate: 0.5 + rnd() * 0.12, lp: soft ? 220 : 380, dest: this.bodyBus });
    if (landing && k > 0.6) this.shot('impact/clank_collision', { gain: g * 0.25, rate: 0.7, lp: 1800, dest: this.bodyBus, delay: 0.03 });
  }
  burst(dur, freq, gain, type = 'bandpass', dest = this.fxBus) {
    const A = this.ctx, t = A.currentTime, n = A.createBufferSource(); n.buffer = this.noiseBuf;
    const f = A.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = A.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f).connect(g).connect(dest); n.start(t, rnd()); n.stop(t + dur + 0.05);
  }
  // dump valve on a lift (no clean recording of one: the only take, 659544, is 5-10 dB over its noise floor):
  // the trapped boost vents as a loud, broad "pssh" that falls in pitch, chopped by compressor surge into a
  // flutter (~22 Hz, slowing as the pressure drops, the chops getting deeper), over a low whump as the valve
  // snaps open; ~0.6 s, bigger with more boost
  blowOff(b, inCabin) {
    const A = this.ctx, t = A.currentTime, d = 0.45 + 0.25 * b, v = (inCabin ? 0.55 : 0.7) * (0.5 + 0.5 * b);
    const n = A.createBufferSource(); n.buffer = this.noiseBuf;
    const hp = A.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
    const f = A.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(3400, t); f.frequency.exponentialRampToValueAtTime(1100, t + d);
    const g = A.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.setValueAtTime(v, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    // flutter: the level chopped by a square-ish LFO whose rate falls 24 -> 14 Hz and whose depth grows
    const fl = A.createGain(); fl.gain.value = 0.6; const lfo = A.createOscillator(); lfo.type = 'square';
    lfo.frequency.setValueAtTime(24 + 4 * rnd(), t); lfo.frequency.linearRampToValueAtTime(14, t + d);
    const dep = A.createGain(); dep.gain.setValueAtTime(0.15, t); dep.gain.linearRampToValueAtTime(0.45, t + d);
    lfo.connect(dep).connect(fl.gain);
    n.connect(hp).connect(f).connect(fl).connect(g).connect(this.turboBus); n.start(t, rnd() * 1.5); n.stop(t + d + 0.05); lfo.start(t); lfo.stop(t + d + 0.05);
    this.burst(0.09, 140, (inCabin ? 0.35 : 0.3) * b, 'lowpass', this.turboBus);   // the valve snapping open
  }
  // anti-lag on lift: a burst of recorded bangs (a random slice of the take) and a few single pops
  bangs(inCabin, k) {
    if (!this.rec) { this.pop(4, inCabin); return; }
    this.shot('antilag/antilag_bangs', { gain: (inCabin ? 0.9 : 1.2) * k, off: rnd() * 8, dur: 0.5 + rnd() * 0.6, rate: 0.95 + rnd() * 0.1, dest: this.bangBus });
    this.pop(2 + (rnd() * 3 | 0), inCabin, 0.04);
    if (!inCabin && rnd() < 0.6) this.shot('antilag/backfire_reverb', { gain: 0.45 * k, dur: 1.5, dest: this.bangBus });
  }
  // n exhaust pops (real single bangs of the 814880 cars, a different take each time), spaced 60-150 ms
  pop(n, inCabin = true, delay = 0) {
    let at = delay;
    for (let i = 0; i < n; i++) {
      if (this.rec && this.bank.has('antilag/pops_814880')) this.take('antilag/pops_814880', { gain: (inCabin ? 0.8 : 1.1) * (0.6 + 0.4 * rnd()), rate: 0.85 + rnd() * 0.2, dest: this.bangBus, delay: at });
      else if (!i) this.burst(0.06, 180 + rnd() * 120, 0.4, 'lowpass', this.engBus);
      at += 0.06 + rnd() * 0.09;
    }
  }
  impact(k, what) {
    if (!this.ctx) return;
    if (!this.rec) { this.burst(0.25 + k * 0.4, what === 'tree' ? 140 : 220, 0.4 + k * 0.8, 'lowpass'); this.burst(0.15, 2500, 0.15 + k * 0.4); return; }
    const g = 0.4 + k * 0.9;
    if (what === 'tree') { this.shot('impact/tree_trunk_hits', { gain: g, off: rnd() * 3, dur: 0.8 }); this.shot(k > 0.5 ? 'impact/car_crash' : 'impact/collision', { gain: g * 0.8 }); }
    else if (what === 'rock') { this.shot('impact/rock_smash', { gain: g * 0.8, dur: 1.2 }); this.shot(k > 0.5 ? 'impact/fast_collision' : 'impact/metal_hit', { gain: g * 0.8 }); }
    else if (what === 'prop') this.shot('impact/hood_impact', { gain: g * 0.6 });
    else this.shot(k > 0.6 ? 'impact/car_crash' : k > 0.3 ? 'impact/clank_collision' : 'impact/hood_impact', { gain: g });
  }
  // a stage prop knocked over by the car (src/stage/dressing.js)
  propHit(kind, J) {
    if (!this.ctx || !this.rec) return;
    const k = Math.min(1, J / 600);
    if (kind === 'hay_bale') this.shot('impact/collision', { gain: 0.3 + k * 0.6, lp: 700, rate: 0.7 });
    else if (/cone|bollard|post|tape/.test(kind)) this.shot('impact/hood_impact', { gain: 0.25 + k * 0.4, rate: 1.3 + rnd() * 0.3, lp: 5000 });
    else this.shot('impact/clank_collision', { gain: 0.3 + k * 0.5, rate: 1.1 });
  }
  // the driver's door (src/ui/entry.js): open = the latch; shut = a body thump (recorded panel hit, slowed and
  // muffled) under a synthesised low thud and the latch catching
  door(open) {
    if (!this.ctx) return;
    this.burst(0.035, 2600, 0.18, 'bandpass'); this.burst(0.025, 1700, 0.12, 'bandpass');
    if (open) { this.shot('gearbox/gear_select', { gain: 0.22, rate: 1.5, lp: 4000 }); return; }
    this.burst(0.24, 85, 1.0, 'lowpass'); this.burst(0.09, 320, 0.35, 'lowpass');
    this.shot('impact/hood_impact', { gain: 0.5, rate: 0.72, lp: 1100 });
  }
  // the start clock (main.js count phase: 600 Hz = a count, 1200 = GO): the recorded beeper, synth until loaded
  beep(f) {
    if (!this.ctx) return; const go = f >= 1000, b = this.buf.get(go ? 'start/beep_go' : 'start/beep_count');
    if (b) { this.shot(go ? 'start/beep_go' : 'start/beep_count', { gain: 0.5, dest: this.fxBus, lp: this.inWas ? 5000 : 0, still: true }); return; }
    const A = this.ctx, o = A.createOscillator(), g = A.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.2, A.currentTime); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + 0.35); o.connect(g).connect(this.out); o.start(); o.stop(A.currentTime + 0.4);
  }
}
