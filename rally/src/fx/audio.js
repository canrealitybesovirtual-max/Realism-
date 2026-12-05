// Car and stage sound. Recorded (assets/audio, freesound CC0, see docs/ASSETS.md), with the old
// synthesiser kept as the fallback while files load or if they fail:
//  - engine: grain players (src/fx/engine-grains.js, AudioWorklet) over four pools of real takes with every
//    firing cycle marked and labelled with its rpm (tools/build_audio.py GRAIN_POOLS): on load, overrun
//    (a real lift-off: the owner's dyno take 496171 and a lift of the 814880 car), idle (a rally car's lumpy
//    idle, with the gear rattle ticked on its firing pulses) and the cabin layer. Runs of a few cycles are
//    picked at random near the wanted rpm and joined phase-aligned, so nothing loops; idle / on / off are
//    crossfaded with equal power by rpm and a smoothed load. In the cabin the engine bus gets a body boom and
//    everything is muffled (high cut). Without AudioWorklet: the old steady-rpm on-load loops
//  - drivetrain: turbo whistle from a lagged boost model (recorded compressor whistle, freesound 496171,
//    pitched by boost and revs, over a quiet synth tone), spool-down whistle (recorded) and a synthesised
//    blow-off hiss on lift without anti-lag, anti-lag bangs and overrun crackle (recorded), straight-cut
//    gear whine by road speed and load (recorded reverse-gear whine, freesound 275805 CC BY, pitched to the
//    final-drive mesh, over the synth), gear rattle at idle (synthesised: noise gated at the firing
//    frequency; no usable recording), shift clunk (recorded select + a synthesised dog-ring thump)
//  - surface loops per surface (gravel / tarmac / mud / snow / sand), speed sets level and rate;
//    wheelspin / squeal loops from slip; stones hitting the underbody (random slices of recorded
//    stone and gravel hits, rate from speed on loose surfaces)
//  - one-shots: impacts by what was hit, props knocked over, gear changes, anti-lag bangs on lift
//  - ambience per biome and weather (forest, mountain wind, rain on the roof), wind noise with speed
//  - crowd: positional murmur beds at the nearest spectator spots, cheers / applause / air horns when
//    the car passes (src/stage/dressing.js spots)
import { BIOMES, WEATHER } from '../gen/world.js';

const BASE = new URL('../../assets/audio/', import.meta.url).href;
const ENGINE = [['rally_ext_1330', 1330], ['rally_ext_2500', 2500], ['rally_ext_4000', 4000], ['rally_ext_5600', 5600], ['rally_ext_6150', 6150]];
const GRAINS = { on: { spread: 0.06, misfire: 0 }, off: { spread: 0.14, misfire: 0.05 }, idle: { spread: 0.1, misfire: 0.01 }, cabin: { spread: 0.06, misfire: 0 } };   // src/fx/engine-grains.js pools
const CABIN = [['interior_3100', 3100], ['interior_4000', 4000]];
const SURF = { gravel: 'surface/gravel_tyres_1', gravelIn: 'surface/gravel_interior', asphalt: 'surface/tarmac_interior_2', mud: 'surface/offroad_4x4_dirt_puddles', snow: 'surface/snow_ice_tyres', sand: 'surface/gravel_road' };
const SURF_OF = { gravel: 'gravel', grass: 'gravel', sand: 'sand', mud: 'mud', snow: 'snow', ice: 'snow', asphalt: 'asphalt' };
const SHOTS = ['impact/car_crash', 'impact/metal_hit', 'impact/collision', 'impact/fast_collision', 'impact/clank_collision', 'impact/tree_trunk_hits', 'impact/rock_smash', 'impact/hood_impact',
  'surface/stones_hits', 'surface/gravel_impacts', 'gearbox/gear_select', 'antilag/backfire_1', 'antilag/backfire_2', 'antilag/antilag_bangs', 'antilag/backfire_reverb', 'surface/gravel_wheelspin', 'surface/tyre_squeal',
  'crowd/crowd_cheering', 'crowd/cheer_clap', 'crowd/airhorn_short', 'crowd/large_crowd_distance', 'crowd/applause_large', 'ambience/wind_inside_car'];
const AMB = { forest: 'ambience/forest_day', tarmac: 'ambience/forest_spring_afternoon', mud: 'ambience/forest_spring_afternoon', snow: 'ambience/wind_in_trees', mountain: 'ambience/mountain_wind_birds', desert: 'ambience/wind_strong_2' };
const WHEEL_R = 0.31, PINION = 11, MESH = 23;   // tyre radius (m); diff pinion and gearbox mesh teeth (whine pitch)
let rs = 1; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;   // sound variation only

export class CarAudio {
  constructor(world) { this.world = world; this.buf = new Map(); this.rec = false; this.mix = { engine: 1, effects: 1 }; this.wsum = {}; }
  start() {
    const A = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const out = this.out = A.createGain(); out.gain.value = 0.5;
    this.cabin = A.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.frequency.value = 20000; this.cabin.connect(out); out.connect(A.destination);
    // engine and effects buses (settings mix); the engine bus gets a low shelf in the cabin (body boom)
    this.boom = A.createBiquadFilter(); this.boom.type = 'lowshelf'; this.boom.frequency.value = 160; this.boom.gain.value = 0; this.boom.connect(this.cabin);
    this.engBus = A.createGain(); this.engBus.connect(this.boom);
    this.fxBus = A.createGain(); this.fxBus.connect(this.cabin);
    this.voice = A.createGain(); this.voice.connect(out);           // co-driver intercom (not muffled by the cabin)
    this.world3d = A.createGain(); this.world3d.connect(out);       // positional stage sounds (crowd), outside the car
    this.dry = A.createGain(); this.dry.connect(out);               // ambience bus (its own cabin filter)
    this.synth(A);
    const resume = () => A.state !== 'running' && A.resume(); addEventListener('pointerdown', resume); addEventListener('keydown', resume);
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
    this.tb = A.createOscillator(); this.tb.type = 'sine'; this.tbG = A.createGain(); this.tbG.gain.value = 0; this.tb.connect(this.tbG).connect(this.engBus); this.tb.start();
    // turbo: compressor whistle (above) plus intake rush (band-passed noise), both from the boost model
    this.nT = noise(); this.tF = A.createBiquadFilter(); this.tF.type = 'bandpass'; this.tF.Q.value = 2.5; this.tG = A.createGain(); this.tG.gain.value = 0; this.nT.connect(this.tF).connect(this.tG).connect(this.engBus);
    // straight-cut gears: diff / final drive mesh (road speed) and gearbox mesh (input shaft) whine
    this.wh1 = A.createOscillator(); this.wh1.type = 'triangle'; this.wh2 = A.createOscillator(); this.wh2.type = 'triangle';
    this.whF = A.createBiquadFilter(); this.whF.type = 'bandpass'; this.whF.Q.value = 1.4; this.whF.frequency.value = 1200; this.whG = A.createGain(); this.whG.gain.value = 0;
    const wh2g = A.createGain(); wh2g.gain.value = 0.6; this.wh1.connect(this.whF); this.wh2.connect(wh2g).connect(this.whF); this.whF.connect(this.whG).connect(this.engBus); this.wh1.start(); this.wh2.start();
    // gear rattle at idle: metallic noise gated at the firing frequency (torsional pulses knock the gears)
    this.nR = noise(); this.rF = A.createBiquadFilter(); this.rF.type = 'bandpass'; this.rF.frequency.value = 2600; this.rF.Q.value = 1.8;
    this.rGate = A.createGain(); this.rGate.gain.value = 0; this.rG = A.createGain(); this.rG.gain.value = 0;
    this.rLfo = A.createOscillator(); this.rLfo.type = 'square'; this.rLfo.frequency.value = 30; const rDepth = A.createGain(); rDepth.gain.value = 0.5; this.rLfo.connect(rDepth).connect(this.rGate.gain); this.rGate.gain.value = 0.5; this.rLfo.start();
    this.nR.connect(this.rF).connect(this.rGate).connect(this.rG).connect(this.engBus);
    this.sK = A.createGain(); this.sK.connect(this.fxBus);   // synth surface, fades out with recorded surfaces
    this.nS = noise(); this.sF = A.createBiquadFilter(); this.sF.type = 'bandpass'; this.sG = A.createGain(); this.sG.gain.value = 0; this.nS.connect(this.sF).connect(this.sG).connect(this.sK);
    this.nC = noise(); this.cF = A.createBiquadFilter(); this.cF.type = 'highpass'; this.cF.frequency.value = 2500; this.cG = A.createGain(); this.cG.gain.value = 0; this.nC.connect(this.cF).connect(this.cG).connect(this.sK);
    this.sq = A.createOscillator(); this.sq.type = 'triangle'; this.sqG = A.createGain(); this.sqG.gain.value = 0; this.sq.connect(this.sqG).connect(this.sK); this.sq.start();
    this.nW = noise(); this.wF = A.createBiquadFilter(); this.wF.type = 'lowpass'; this.wF.frequency.value = 700; this.wG = A.createGain(); this.wG.gain.value = 0; this.nW.connect(this.wF).connect(this.wG).connect(this.cabin);
    this.prevThr = 0; this.boost = 0; this.gearWas = 2; this.stoneT = 0; this.ld = 0; this.crackT = 0; this.wasLift = false;
  }
  // ---------------------------------------------------------------- recordings ------------------
  async get(name) {
    if (!this.buf.has(name)) this.buf.set(name, fetch(BASE + name + '.ogg').then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }).then(a => this.ctx.decodeAudioData(a)).catch(e => { console.warn('audio', name, e.message); return null; }));
    return this.buf.get(name);
  }
  loop(buf, dest, gain = 0) { const A = this.ctx, s = A.createBufferSource(); s.buffer = buf; s.loop = true; const g = A.createGain(); g.gain.value = gain; s.connect(g).connect(dest); s.start(0, rnd() * buf.duration); return { s, g }; }
  // one AudioWorklet node per pool (on load, overrun, idle); output 1 of the idle node is the gear rattle
  async grains() {
    const A = this.ctx; if (!A.audioWorklet) throw new Error('no AudioWorklet');
    this.cOut = A.createGain(); this.cOut.gain.value = 0; this.cOut.connect(this.engBus);
    await A.audioWorklet.addModule(new URL('./engine-grains.js', import.meta.url));
    const names = Object.keys(GRAINS), gr = {};
    const pools = await Promise.all(names.map(async n => {
      const [meta, buf] = await Promise.all([fetch(BASE + 'engine/grains_' + n + '.json').then(r => { if (!r.ok) throw new Error(n); return r.json(); }), this.get('engine/grains_' + n)]);
      if (!buf) throw new Error('grains_' + n); return { ...meta, data: buf.getChannelData(0) };
    }));
    names.forEach((n, i) => {
      const node = new AudioWorkletNode(A, 'engine-grains', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [1, 1], processorOptions: { seed: 1 + i * 7919 + ((Math.random() * 1e6) | 0) } });
      node.port.postMessage(pools[i]); node.connect(n === 'cabin' ? this.cOut : this.eLoad, 0);
      if (n === 'idle') node.connect(this.engBus, 1);
      const P = node.parameters; P.get('spread').value = GRAINS[n].spread; P.get('misfire').value = GRAINS[n].misfire;
      gr[n] = { node, rpm: P.get('rpm'), gain: P.get('gain'), rattle: P.get('rattle') };
    });
    return gr;
  }
  async load() {
    const A = this.ctx;
    // engine first (it is the sound that matters most)
    this.eLoad = A.createBiquadFilter(); this.eLoad.type = 'lowpass'; this.eLoad.Q.value = 0.7;
    this.eBody = A.createBiquadFilter(); this.eBody.type = 'peaking'; this.eBody.frequency.value = 140; this.eBody.Q.value = 0.9;
    this.eOut = A.createGain(); this.eOut.gain.value = 0;
    this.eLoad.connect(this.eBody).connect(this.eOut).connect(this.engBus);
    // grain player (no loops: see engine-grains.js); the old on-load loops only where AudioWorklet is missing
    this.gr = await this.grains().catch(e => { console.warn('audio: engine grains unavailable, loops instead', e); return null; });
    if (!this.gr) {
      const eng = await Promise.all(ENGINE.map(([n]) => this.get('engine/' + n)));
      if (eng.every(Boolean)) this.eng = eng.map((b, i) => ({ on: this.loop(b, this.eLoad), rpm: ENGINE[i][1] }));
    }
    if (!this.gr && this.eng) {
      const cab = await Promise.all(CABIN.map(([n]) => this.get('engine/' + n)));
      if (cab.every(Boolean)) { this.cOut = A.createGain(); this.cOut.gain.value = 0; this.cOut.connect(this.engBus); this.cab = cab.map((b, i) => ({ ...this.loop(b, this.cOut), rpm: CABIN[i][1] })); }
    }
    this.rec = !!(this.gr || this.eng);
    // surfaces, one-shots
    const sb = await Promise.all(Object.values(SURF).map(n => this.get(n)));
    this.sBus = A.createGain(); this.sBus.connect(this.fxBus);
    this.surf = {}; Object.keys(SURF).forEach((k, i) => { if (sb[i]) this.surf[k] = this.loop(sb[i], this.sBus); });
    this.recSurf = Object.keys(this.surf).length >= 3;
    await Promise.all(SHOTS.map(n => this.get(n)));
    const ws = await this.get('surface/gravel_wheelspin'), sq = await this.get('surface/tyre_squeal'), wi = await this.get('ambience/wind_inside_car');
    // drivetrain recordings (docs/ASSETS.md): turbo whistle at full boost and straight-cut gear whine, both
    // pitched at runtime (playbackRate) and blended over the synth; the spool-down whistle as a lift one-shot
    const [tw, gw] = await Promise.all([this.get('turbo/whistle_496171'), this.get('gearbox/whine_275805'), this.get('turbo/spooldown_496171')]);
    if (tw) this.tw = this.loop(tw, this.engBus); if (gw) this.gw = this.loop(gw, this.engBus);
    if (ws) this.spin = this.loop(ws, this.sBus); if (sq) this.squeal = this.loop(sq, this.sBus); if (wi) this.windIn = this.loop(wi, this.out);
    // ambience: biome bed + rain
    if (this.world) {
      this.ambF = A.createBiquadFilter(); this.ambF.type = 'lowpass'; this.ambF.frequency.value = 20000; this.ambF.connect(this.dry);
      const a = await this.get(AMB[this.world.biome] || AMB.forest); if (a) this.amb = this.loop(a, this.ambF, 0.55);
      const W = WEATHER[this.world.weather] || {};
      if (W.rain) { const r = await this.get('ambience/rain_heavy'), ri = await this.get('ambience/rain_inside_car'); if (r) this.rain = this.loop(r, this.ambF, 0.5 * W.rain); if (ri) this.rainIn = this.loop(ri, this.out, 0); }
      if (BIOMES[this.world.biome]?.snow || W.snowfall) { const w = await this.get('ambience/wind_strong'); if (w) this.wind = this.loop(w, this.ambF, 0.12); }
    }
    // crowd beds: three positional loops given to the nearest spectator spots
    const bed = await this.get('crowd/large_crowd_distance');
    if (bed) this.beds = [0, 1, 2].map(() => { const p = this.panner(); const l = this.loop(bed, p, 0); return { ...l, p, spot: null }; });
  }
  panner() { const p = this.ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 8; p.maxDistance = 400; p.rolloffFactor = 1.1; p.connect(this.world3d); return p; }
  shot(name, { gain = 1, rate = 1, dest = this.fxBus, off = 0, dur = 0, at = null, lp = 0 } = {}) {
    const p = this.buf.get(name); if (!p || !this.ctx) return;
    p.then(b => {
      if (!b) return; const A = this.ctx, s = A.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
      const g = A.createGain(); g.gain.value = gain; let node = s;
      if (lp) { const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
      node.connect(g);
      if (at) { const pn = this.panner(); pn.positionX.value = at.x; pn.positionY.value = at.y; pn.positionZ.value = at.z; g.connect(pn); } else g.connect(dest);
      const o = Math.min(off, Math.max(0, b.duration - 0.05)); s.start(0, o, dur ? Math.min(dur, b.duration - o) : undefined);
      if (dur) { g.gain.setValueAtTime(gain, A.currentTime + Math.max(0, dur - 0.04)); g.gain.linearRampToValueAtTime(0, A.currentTime + dur); }
    });
  }
  // ---------------------------------------------------------------- per frame -------------------
  listen(cam) {
    if (!this.ctx) return; const L = this.ctx.listener, t = this.ctx.currentTime, p = cam.getWorldPosition(this._lp ||= cam.position.clone()), f = (this._lf ||= p.clone()).set(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(this._lq ||= cam.quaternion.clone()));
    if (L.positionX) { L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02); L.forwardX.setTargetAtTime(f.x, t, 0.02); L.forwardY.setTargetAtTime(f.y, t, 0.02); L.forwardZ.setTargetAtTime(f.z, t, 0.02); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
  update(veh, dt, inCabin, stage) {
    if (!this.ctx) return; const A = this.ctx, t = A.currentTime, s = (p, v, k = 0.04) => p.setTargetAtTime(v, t, k);
    const rpm = Math.max(800, veh.rpm), thr = veh.in.throttle * (veh.shiftT > 0 ? 0 : 1), f = rpm / 60 * 2, sp = Math.abs(veh.speed);
    // ---- engine: idle / on-load / overrun grain streams (or the fallback loops' rpm crossfade)
    const mix = this.mix || {}; s(this.engBus.gain, mix.engine ?? 1, 0.1); s(this.fxBus.gain, mix.effects ?? 1, 0.1);
    s(this.boom.gain, inCabin ? 5 : 0, 0.2);
    const lift = thr < 0.1 && rpm > 1700;                        // overrun: throttle shut above idle
    this.ld += ((lift ? 0 : Math.max(thr, rpm < 1700 ? 0.35 : 0.15)) - this.ld) * Math.min(1, dt / (thr > this.ld ? 0.05 : 0.09));
    const load = this.ld;
    if (this.rec && this.gr) {
      s(this.synthK.gain, 0, 0.3);
      // sound rpm: the recordings' idle is a rally car's ~1700 rpm, the sim idles at 950: the low range is
      // compressed (950 -> 1600, 2600 and up unchanged) so the idle plays near its own pitch
      const sr = rpm < 2600 ? 1600 + (rpm - 950) * (1000 / 1650) : rpm;
      const idle = Math.min(1, Math.max(0, (1700 - rpm) / 600)) * (1 - Math.min(1, thr * 2.5));
      const G = this.gr, k = 1 - idle;                                // equal power over the three streams
      s(G.on.gain, Math.sqrt(k * load) * 1.7, 0.03); s(G.off.gain, Math.sqrt(k * (1 - load)) * 1.1, 0.03); s(G.idle.gain, Math.sqrt(idle), 0.05);
      for (const n in G) s(G[n].rpm, sr, 0.02);
      s(G.cabin.gain, inCabin ? 1 : 0, 0.15);                         // interior layer (level on cOut below)
      s(G.idle.rattle, !veh.stalled ? (inCabin ? 0.35 : 0.15) * (1 - Math.min(1, sp / 8) * 0.5) : 0, 0.08);
    } else if (this.rec && this.eng) {
      s(this.synthK.gain, 0, 0.3);
      const E = this.eng; let i = 0; while (i < E.length - 2 && rpm > E[i + 1].rpm) i++;
      const x = Math.min(1, Math.max(0, (rpm - E[i].rpm) / (E[i + 1].rpm - E[i].rpm)));
      for (let k = 0; k < E.length; k++) {
        const e = E[k], w = k === i ? Math.cos(x * Math.PI / 2) : k === i + 1 ? Math.sin(x * Math.PI / 2) : 0, r = Math.min(1.9, Math.max(0.55, rpm / e.rpm));
        s(e.on.g.gain, w, 0.03); s(e.on.s.playbackRate, r, 0.02);
      }
    } else s(this.synthK.gain, 1, 0.1);
    if (this.rec) {
      s(this.eLoad.frequency, 900 + load * 7000 + rpm * 0.4, 0.05); s(this.eBody.gain, 2 + load * 4, 0.1);
      s(this.eOut.gain, (inCabin ? 0.55 : 0.85) * (0.5 + 0.5 * load) * (veh.cutT > 0 ? 0.4 : 1), 0.04);
      if (this.cab) {
        const C = this.cab, y = Math.min(1, Math.max(0, (rpm - 3100) / 900));
        for (let k = 0; k < C.length; k++) { s(C[k].g.gain, k ? Math.sin(y * Math.PI / 2) : Math.cos(y * Math.PI / 2), 0.05); s(C[k].s.playbackRate, Math.min(2.1, Math.max(0.4, rpm / C[k].rpm)), 0.02); }
      }
      if (this.cOut) s(this.cOut.gain, inCabin ? 0.35 * (0.5 + 0.5 * load) : 0, 0.15);
    }
    s(this.o1.frequency, f); s(this.o2.frequency, f * 2); s(this.o3.frequency, f * 0.5);
    s(this.eF.frequency, 300 + rpm * 0.35 + thr * 2400); s(this.eG.gain, 0.09 + thr * 0.16);
    s(this.nEF.frequency, f * 3); s(this.nEG.gain, 0.02 + thr * 0.06);
    // ---- turbo: boost builds with throttle and revs (slower with a bigger turbo), anti-lag holds it
    const C = veh.C || {}, als = C.als || 0;
    const bT = Math.max(thr, lift ? als : 0) * Math.min(1, Math.max(0, (rpm - 2300) / 2500));
    this.boost += (bT - this.boost) * Math.min(1, dt / (bT > this.boost ? 0.35 + (C.turboLag || 0) : 0.25));
    s(this.tb.frequency, 1900 + this.boost * 4300 + rpm * 0.15); s(this.tbG.gain, this.boost * this.boost * (this.tw ? 0.004 : this.rec ? 0.011 : 0.018) * (inCabin ? 1.3 : 1));
    // recorded compressor whistle (10.5 kHz at full boost in the take): pitch follows the shaft speed (boost, revs)
    if (this.tw) { s(this.tw.s.playbackRate, Math.min(1.1, 0.42 + 0.56 * this.boost + rpm / 60000), 0.05); s(this.tw.g.gain, this.boost * this.boost * (inCabin ? 0.55 : 0.4), 0.05); }
    s(this.tF.frequency, 1200 + this.boost * 2600); s(this.tG.gain, this.boost * thr * (inCabin ? 0.05 : 0.035));
    // ---- lift-off: blow-off (no anti-lag) or anti-lag bangs; overrun crackle at high revs
    const pedal = veh.in.throttle;                               // the driver's foot (a shift cut is not a lift)
    if (this.prevThr > 0.6 && pedal < 0.15 && !this.wasLift) {
      if (als > 0 && rpm > 3200) this.bangs(inCabin, 0.6 + als * 0.4);
      else {
        if (this.boost > 0.45) { this.blowOff(this.boost, inCabin); this.shot('turbo/spooldown_496171', { gain: this.boost * (inCabin ? 0.5 : 0.35), rate: 0.85 + 0.2 * this.boost, dest: this.engBus }); }
        if (rpm > 4500) this.pop(2 + (rnd() * 3 | 0), inCabin);
      }
      this.wasLift = true;
    } else if (pedal > 0.3) this.wasLift = false;
    if (lift && rpm > 3600 && this.rec) {
      this.crackT -= dt * (als > 0 ? 5 : 1.2) * (rpm - 3000) / 3000;
      if (this.crackT < 0) { this.crackT = 0.1 + rnd() * 0.5; this.shot('antilag/backfire_2', { gain: (inCabin ? 0.12 : 0.22) * (0.5 + rnd()), rate: 0.9 + rnd() * 0.5, dest: this.engBus, lp: inCabin ? 2500 : 0 }); }
    }
    this.prevThr = pedal;
    // ---- gearbox: whine by road speed (final drive) and input shaft, louder under load or hard overrun
    const gr = Math.abs(C.gears?.[veh.gear] || 0), fd = C.final || 4.3, wheelHz = sp / (2 * Math.PI * WHEEL_R);
    s(this.wh1.frequency, 40 + wheelHz * fd * PINION, 0.03); s(this.wh2.frequency, 40 + wheelHz * fd * gr * MESH * 0.5, 0.03);
    s(this.whF.frequency, 500 + wheelHz * fd * PINION * 1.2, 0.05);
    const torq = Math.max(load, lift ? 0.6 : 0) * (veh.clutch ?? 1);
    const whK = Math.min(1, sp / 25) * (0.25 + 0.75 * torq);
    s(this.whG.gain, whK * (inCabin ? 0.028 : 0.009) * (this.gw ? 0.4 : 1), 0.06);
    // recorded straight-cut whine (a reverse-gear take, mesh tone ~362 Hz): pitched to the final-drive mesh
    if (this.gw) { s(this.gw.s.playbackRate, Math.max(0.2, Math.min(4, (40 + wheelHz * fd * PINION) / 362)), 0.03); s(this.gw.g.gain, whK * (inCabin ? 0.09 : 0.03), 0.06); }
    // ---- gear rattle at idle (light throttle, low revs)
    s(this.rLfo.frequency, rpm / 30, 0.05);
    s(this.rG.gain, !this.gr && rpm < 1650 && thr < 0.15 && !veh.stalled ? (inCabin ? 0.05 : 0.018) * (1 - Math.min(1, sp / 8) * 0.5) : 0, 0.08);
    // ---- shift: dog-ring clunk (recorded select + thump), louder inside
    if (veh.gear !== this.gearWas) {
      if (veh.gear !== 1 && this.rec) this.shot('gearbox/gear_select', { gain: inCabin ? 0.5 : 0.15, rate: (veh.gear > this.gearWas ? 1 : 0.85) * (0.9 + rnd() * 0.2), lp: inCabin ? 0 : 2500, dest: this.engBus });
      this.burst(0.07, 110, inCabin ? 0.35 : 0.12, 'lowpass', this.engBus);
      if (veh.gear > this.gearWas && veh.gear > 2 && rpm > 5000 && rnd() < 0.35) this.pop(1, inCabin);   // ignition-cut pop
      this.gearWas = veh.gear;
    }
    // ---- surface
    let loose = 0, hard = 0, slip = 0, kind = 'gravel'; const wsum = this.wsum; for (const k in wsum) wsum[k] = 0;
    for (const w of veh.wheels) if (w.contact) { const l = w.surf !== 'asphalt' && w.surf !== 'ice'; if (l) loose++; else hard++; slip = Math.max(slip, w.slipV); kind = w.surf; const k = SURF_OF[w.surf] || 'gravel'; wsum[k] = (wsum[k] || 0) + 0.25; }
    if (this.recSurf) {
      s(this.sK.gain, 0, 0.3);
      const lvl = Math.min(1, sp / 22) ** 0.8;
      for (const k in this.surf) {
        const L = this.surf[k];
        const base = k === 'gravelIn' ? 'gravel' : k, w = (wsum[base] || 0) * (k === 'gravel' ? (inCabin ? 0.35 : 1) : k === 'gravelIn' ? (inCabin ? 1 : 0) : 1);
        s(L.g.gain, w * lvl * (k === 'asphalt' ? 0.5 : 0.75), 0.08); s(L.s.playbackRate, Math.min(1.5, 0.75 + sp * 0.012), 0.1);
      }
      if (this.spin) s(this.spin.g.gain, loose ? Math.min(0.6, Math.max(0, (slip - 4) * 0.05)) * loose / 4 : 0, 0.06);
      if (this.squeal) { s(this.squeal.g.gain, hard ? Math.min(0.4, Math.max(0, (slip - 2.5) * 0.06)) : 0, 0.05); s(this.squeal.s.playbackRate, 0.9 + Math.min(0.3, slip * 0.02), 0.05); }
      // stones on the underbody (loose surfaces, more with speed and wheelspin)
      if (loose && sp > 2) {
        this.stoneT -= dt * loose / 4 * (0.6 + sp * 0.22 + slip * 0.3);
        if (this.stoneT < 0) { this.stoneT = 0.15 + rnd() * 1.2; const n = rnd() < 0.5 ? 'surface/stones_hits' : 'surface/gravel_impacts'; this.shot(n, { gain: (inCabin ? 0.55 : 0.25) * (0.4 + rnd() * 0.6), off: rnd() * 8, dur: 0.07 + rnd() * 0.15, rate: 0.9 + rnd() * 0.5 }); }
      }
    } else s(this.sK.gain, 1, 0.1);
    const fq = { gravel: 900, sand: 500, mud: 260, snow: 700, grass: 400, asphalt: 300, ice: 1800 }[kind] || 700;
    s(this.sF.frequency, fq); s(this.sG.gain, Math.min(0.35, sp * 0.012) * (loose / 4) + Math.min(0.12, sp * 0.004) * (hard / 4));
    s(this.cG.gain, kind === 'gravel' ? Math.min(0.12, (sp * 0.004 + slip * 0.01)) * loose / 4 : 0);
    s(this.sq.frequency, 700 + slip * 25); s(this.sqG.gain, hard ? Math.max(0, Math.min(0.07, (slip - 3) * 0.012)) : 0);
    // ---- wind, ambience
    s(this.wF.frequency, 300 + sp * 20); s(this.wG.gain, Math.min(0.2, sp * sp * 0.00006) * (this.windIn ? 0.5 : 1));
    if (this.windIn) s(this.windIn.g.gain, inCabin ? Math.min(0.35, sp * sp * 0.0001) : 0, 0.2);
    if (this.ambF) { s(this.ambF.frequency, inCabin ? 1400 : 18000, 0.3); s(this.dry.gain, inCabin ? 0.6 : 1, 0.3); }
    if (this.rainIn) s(this.rainIn.g.gain, inCabin ? 0.45 : 0, 0.3);
    s(this.cabin.frequency, inCabin ? 3500 : 18000, 0.2);
    // ---- crowd beds at the nearest spectator spots
    if (stage && this.beds && (this.crowdT = (this.crowdT || 0) - dt) < 0) {
      this.crowdT = 0.5;
      const near = stage.spotsNear(veh.p, 200).sort((a, b) => ((a.x - veh.p.x) ** 2 + (a.z - veh.p.z) ** 2) - ((b.x - veh.p.x) ** 2 + (b.z - veh.p.z) ** 2)).slice(0, this.beds.length);
      this.beds.forEach((B, k) => {
        const S = near[k]; if (!S) { s(B.g.gain, 0, 0.6); B.spot = null; return; }
        if (B.spot !== S) { B.p.positionX.value = S.x; B.p.positionY.value = S.y + 1.5; B.p.positionZ.value = S.z; B.spot = S; }
        s(B.g.gain, 0.35 * S.size * (inCabin ? 0.55 : 1), 0.6);
      });
      for (const S of near) {   // cheer once per pass
        const d2 = (S.x - veh.p.x) ** 2 + (S.z - veh.p.z) ** 2;
        if (d2 < 45 * 45 && sp > 5 && !S.cheered) { S.cheered = true; this.cheer(S, inCabin); }
        else if (d2 > 160 * 160) S.cheered = false;
      }
    }
  }
  cheer(S, inCabin) {
    const at = { x: S.x, y: S.y + 1.6, z: S.z }, g = (0.7 + 0.5 * S.size) * (inCabin ? 0.6 : 1);
    this.shot(rnd() < 0.5 ? 'crowd/crowd_cheering' : 'crowd/cheer_clap', { at, gain: g, off: rnd() * 2, dur: 4 + rnd() * 3 });
    if (rnd() < 0.6) setTimeout(() => this.shot('crowd/airhorn_short', { at, gain: 0.5 * g, rate: 0.95 + rnd() * 0.1 }), 300 + rnd() * 900);
  }
  burst(dur, freq, gain, type = 'bandpass', dest = this.fxBus) {
    const A = this.ctx, t = A.currentTime, n = A.createBufferSource(); n.buffer = this.noiseBuf;
    const f = A.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = A.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f).connect(g).connect(dest); n.start(t, rnd()); n.stop(t + dur + 0.05);
  }
  // blow-off valve: a short hiss that falls in pitch as the trapped boost vents
  blowOff(b, inCabin) {
    const A = this.ctx, t = A.currentTime, n = A.createBufferSource(); n.buffer = this.noiseBuf;
    const f = A.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.45);
    const g = A.createGain(), v = (inCabin ? 0.16 : 0.24) * b; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    n.connect(f).connect(g).connect(this.engBus); n.start(t, rnd()); n.stop(t + 0.55);
  }
  // anti-lag on lift: a burst of recorded bangs (a random slice of the take) and a few single backfires
  bangs(inCabin, k) {
    if (!this.rec) { this.pop(4, inCabin); return; }
    this.shot('antilag/antilag_bangs', { gain: (inCabin ? 0.35 : 0.6) * k, off: rnd() * 8, dur: 0.5 + rnd() * 0.6, rate: 0.95 + rnd() * 0.1, dest: this.engBus, lp: inCabin ? 3000 : 0 });
    this.pop(2 + (rnd() * 2 | 0), inCabin);
    if (!inCabin && rnd() < 0.5) this.shot('antilag/backfire_reverb', { gain: 0.25 * k, dur: 1.5, dest: this.engBus });
  }
  pop(n, inCabin = true) {
    for (let i = 0; i < n; i++) setTimeout(() => {
      if (!this.ctx) return;
      if (this.rec && this.buf.get('antilag/backfire_1')) this.shot(rnd() < 0.5 ? 'antilag/backfire_1' : 'antilag/backfire_2', { gain: (inCabin ? 0.3 : 0.45) + rnd() * 0.3, rate: 0.85 + rnd() * 0.35, dest: this.engBus, lp: inCabin ? 3000 : 0 });
      else this.burst(0.06, 180 + rnd() * 120, 0.5, 'lowpass', this.engBus);
    }, i * (60 + rnd() * 90));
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
    this.burst(0.035, 2600, 0.18, 'bandpass'); setTimeout(() => this.ctx && this.burst(0.025, 1700, 0.12, 'bandpass'), open ? 70 : 40);
    if (open) { this.shot('gearbox/gear_select', { gain: 0.22, rate: 1.5, lp: 4000 }); return; }
    this.burst(0.24, 85, 1.0, 'lowpass'); this.burst(0.09, 320, 0.35, 'lowpass');
    this.shot('impact/hood_impact', { gain: 0.5, rate: 0.72, lp: 1100 });
  }
  beep(f) { if (!this.ctx) return; const A = this.ctx, o = A.createOscillator(), g = A.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.2, A.currentTime); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + 0.35); o.connect(g).connect(this.out); o.start(); o.stop(A.currentTime + 0.4); }
}
