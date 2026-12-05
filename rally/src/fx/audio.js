// Car and stage sound. Recorded (assets/audio, freesound CC0, see docs/ASSETS.md), with the old
// synthesiser kept as the fallback while files load or if they fail:
//  - engine: five steady-rpm loops of one rally car (exterior, 1330..6150 rpm) crossfaded by rpm
//    (equal power between the two neighbours, each resampled to the exact rpm), shaped by load
//    (throttle opens a filter and lifts the level; off-throttle is darker and quieter); in the cabin
//    two interior loops join and the exterior is muffled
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
const CABIN = [['interior_3100', 3100], ['interior_4000', 4000]];
const SURF = { gravel: 'surface/gravel_tyres_1', gravelIn: 'surface/gravel_interior', asphalt: 'surface/tarmac_interior_2', mud: 'surface/offroad_4x4_dirt_puddles', snow: 'surface/snow_ice_tyres', sand: 'surface/gravel_road' };
const SURF_OF = { gravel: 'gravel', grass: 'gravel', sand: 'sand', mud: 'mud', snow: 'snow', ice: 'snow', asphalt: 'asphalt' };
const SHOTS = ['impact/car_crash', 'impact/metal_hit', 'impact/collision', 'impact/fast_collision', 'impact/clank_collision', 'impact/tree_trunk_hits', 'impact/rock_smash', 'impact/hood_impact',
  'surface/stones_hits', 'surface/gravel_impacts', 'gearbox/gear_select', 'antilag/backfire_1', 'antilag/backfire_2', 'surface/gravel_wheelspin', 'surface/tyre_squeal',
  'crowd/crowd_cheering', 'crowd/cheer_clap', 'crowd/airhorn_short', 'crowd/large_crowd_distance', 'crowd/applause_large', 'ambience/wind_inside_car'];
const AMB = { forest: 'ambience/forest_day', tarmac: 'ambience/forest_spring_afternoon', mud: 'ambience/forest_spring_afternoon', snow: 'ambience/wind_in_trees', mountain: 'ambience/mountain_wind_birds', desert: 'ambience/wind_strong_2' };
let rs = 1; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;   // sound variation only

export class CarAudio {
  constructor(world) { this.world = world; this.buf = new Map(); this.rec = false; }
  start() {
    const A = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const out = this.out = A.createGain(); out.gain.value = 0.5;
    this.cabin = A.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.frequency.value = 20000; this.cabin.connect(out); out.connect(A.destination);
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
    this.synthK = A.createGain(); this.synthK.connect(this.cabin);   // fades out once the engine recordings are in
    this.o1 = A.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = A.createOscillator(); this.o2.type = 'square'; this.o3 = A.createOscillator(); this.o3.type = 'sine';
    this.eF = A.createBiquadFilter(); this.eF.type = 'lowpass'; this.eF.Q.value = 3; this.eG = A.createGain(); this.eG.gain.value = 0;
    const g1 = A.createGain(); g1.gain.value = 0.5; const g2 = A.createGain(); g2.gain.value = 0.2; const g3 = A.createGain(); g3.gain.value = 0.6;
    this.o1.connect(g1).connect(this.eF); this.o2.connect(g2).connect(this.eF); this.o3.connect(g3).connect(this.eF); this.eF.connect(this.eG).connect(this.synthK);
    [this.o1, this.o2, this.o3].forEach(o => o.start());
    this.nE = noise(); this.nEF = A.createBiquadFilter(); this.nEF.type = 'bandpass'; this.nEF.Q.value = 1.2; this.nEG = A.createGain(); this.nEG.gain.value = 0; this.nE.connect(this.nEF).connect(this.nEG).connect(this.synthK);
    this.tb = A.createOscillator(); this.tb.type = 'sine'; this.tbG = A.createGain(); this.tbG.gain.value = 0; this.tb.connect(this.tbG).connect(this.cabin); this.tb.start();
    this.sK = A.createGain(); this.sK.connect(this.cabin);   // synth surface, fades out with recorded surfaces
    this.nS = noise(); this.sF = A.createBiquadFilter(); this.sF.type = 'bandpass'; this.sG = A.createGain(); this.sG.gain.value = 0; this.nS.connect(this.sF).connect(this.sG).connect(this.sK);
    this.nC = noise(); this.cF = A.createBiquadFilter(); this.cF.type = 'highpass'; this.cF.frequency.value = 2500; this.cG = A.createGain(); this.cG.gain.value = 0; this.nC.connect(this.cF).connect(this.cG).connect(this.sK);
    this.sq = A.createOscillator(); this.sq.type = 'triangle'; this.sqG = A.createGain(); this.sqG.gain.value = 0; this.sq.connect(this.sqG).connect(this.sK); this.sq.start();
    this.nW = noise(); this.wF = A.createBiquadFilter(); this.wF.type = 'lowpass'; this.wF.frequency.value = 700; this.wG = A.createGain(); this.wG.gain.value = 0; this.nW.connect(this.wF).connect(this.wG).connect(this.cabin);
    this.prevThr = 0; this.boost = 0; this.gearWas = 2; this.stoneT = 0;
  }
  // ---------------------------------------------------------------- recordings ------------------
  async get(name) {
    if (!this.buf.has(name)) this.buf.set(name, fetch(BASE + name + '.ogg').then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }).then(a => this.ctx.decodeAudioData(a)).catch(e => { console.warn('audio', name, e.message); return null; }));
    return this.buf.get(name);
  }
  loop(buf, dest, gain = 0) { const A = this.ctx, s = A.createBufferSource(); s.buffer = buf; s.loop = true; const g = A.createGain(); g.gain.value = gain; s.connect(g).connect(dest); s.start(0, rnd() * buf.duration); return { s, g }; }
  async load() {
    const A = this.ctx;
    // engine first (it is the sound that matters most)
    const eng = await Promise.all(ENGINE.map(([n]) => this.get('engine/' + n)));
    if (eng.every(Boolean)) {
      this.eLoad = A.createBiquadFilter(); this.eLoad.type = 'lowpass'; this.eLoad.Q.value = 0.7;
      this.eBody = A.createBiquadFilter(); this.eBody.type = 'peaking'; this.eBody.frequency.value = 140; this.eBody.Q.value = 0.9;
      this.eOut = A.createGain(); this.eOut.gain.value = 0;
      this.eLoad.connect(this.eBody).connect(this.eOut).connect(this.cabin);
      this.eng = eng.map((b, i) => ({ ...this.loop(b, this.eLoad), rpm: ENGINE[i][1] }));
      const cab = await Promise.all(CABIN.map(([n]) => this.get('engine/' + n)));
      if (cab.every(Boolean)) { this.cOut = A.createGain(); this.cOut.gain.value = 0; this.cOut.connect(this.out); this.cab = cab.map((b, i) => ({ ...this.loop(b, this.cOut), rpm: CABIN[i][1] })); }
      this.rec = true;
    }
    // surfaces, one-shots
    const sb = await Promise.all(Object.values(SURF).map(n => this.get(n)));
    this.sBus = A.createGain(); this.sBus.connect(this.cabin);
    this.surf = {}; Object.keys(SURF).forEach((k, i) => { if (sb[i]) this.surf[k] = this.loop(sb[i], this.sBus); });
    this.recSurf = Object.keys(this.surf).length >= 3;
    await Promise.all(SHOTS.map(n => this.get(n)));
    const ws = await this.get('surface/gravel_wheelspin'), sq = await this.get('surface/tyre_squeal'), wi = await this.get('ambience/wind_inside_car');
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
  shot(name, { gain = 1, rate = 1, dest = this.cabin, off = 0, dur = 0, at = null, lp = 0 } = {}) {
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
    // ---- engine
    if (this.rec && this.eng) {
      s(this.synthK.gain, 0, 0.3);
      const E = this.eng; let i = 0; while (i < E.length - 2 && rpm > E[i + 1].rpm) i++;
      const a = E[i], b = E[i + 1], x = Math.min(1, Math.max(0, (rpm - a.rpm) / (b.rpm - a.rpm)));
      E.forEach((e, k) => { const w = k === i ? Math.cos(x * Math.PI / 2) : k === i + 1 ? Math.sin(x * Math.PI / 2) : 0; s(e.g.gain, w, 0.03); s(e.s.playbackRate, Math.min(1.9, Math.max(0.55, rpm / e.rpm)), 0.02); });
      const load = Math.max(thr, 0.08);
      s(this.eLoad.frequency, 900 + load * 7000 + rpm * 0.4, 0.05); s(this.eBody.gain, 2 + load * 4, 0.1);
      s(this.eOut.gain, (inCabin ? 0.55 : 0.85) * (0.45 + 0.55 * load) * (veh.cutT > 0 ? 0.4 : 1), 0.04);
      if (this.cab) { const C = this.cab, y = Math.min(1, Math.max(0, (rpm - 3100) / 900)); C.forEach((c, k) => { s(c.g.gain, (k ? Math.sin(y * Math.PI / 2) : Math.cos(y * Math.PI / 2)), 0.05); s(c.s.playbackRate, Math.min(2.1, Math.max(0.4, rpm / c.rpm)), 0.02); }); s(this.cOut.gain, inCabin ? 0.35 * (0.5 + 0.5 * load) : 0, 0.15); }
    } else s(this.synthK.gain, 1, 0.1);
    s(this.o1.frequency, f); s(this.o2.frequency, f * 2); s(this.o3.frequency, f * 0.5);
    s(this.eF.frequency, 300 + rpm * 0.35 + thr * 2400); s(this.eG.gain, 0.09 + thr * 0.16);
    s(this.nEF.frequency, f * 3); s(this.nEG.gain, 0.02 + thr * 0.06);
    this.boost += ((thr > 0.6 && rpm > 3000 ? 1 : 0) - this.boost) * dt * (thr > 0.6 ? 1.5 : 6);
    s(this.tb.frequency, 2200 + this.boost * 3800); s(this.tbG.gain, this.boost * (this.rec ? 0.008 : 0.018));
    if (this.prevThr > 0.7 && thr < 0.1 && rpm > 4500) this.pop(3 + (rnd() * 3 | 0));   // anti-lag crackle on lift
    this.prevThr = thr;
    if (veh.gear !== this.gearWas) { if (veh.gear > 1 && this.gearWas > 1) this.shot('gearbox/gear_select', { gain: inCabin ? 0.5 : 0.15, rate: 0.9 + rnd() * 0.2, lp: inCabin ? 0 : 2500 }); this.gearWas = veh.gear; }
    // ---- surface
    let loose = 0, hard = 0, slip = 0, kind = 'gravel'; const wsum = {};
    for (const w of veh.wheels) if (w.contact) { const l = w.surf !== 'asphalt' && w.surf !== 'ice'; if (l) loose++; else hard++; slip = Math.max(slip, w.slipV); kind = w.surf; const k = SURF_OF[w.surf] || 'gravel'; wsum[k] = (wsum[k] || 0) + 0.25; }
    if (this.recSurf) {
      s(this.sK.gain, 0, 0.3);
      const lvl = Math.min(1, sp / 22) ** 0.8;
      for (const [k, L] of Object.entries(this.surf)) {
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
  burst(dur, freq, gain, type = 'bandpass') {
    const A = this.ctx, t = A.currentTime, n = A.createBufferSource(); n.buffer = this.noiseBuf;
    const f = A.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = A.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f).connect(g).connect(this.cabin); n.start(t, rnd()); n.stop(t + dur + 0.05);
  }
  pop(n) {
    for (let i = 0; i < n; i++) setTimeout(() => {
      if (!this.ctx) return;
      if (this.rec && this.buf.get('antilag/backfire_1')) this.shot(rnd() < 0.5 ? 'antilag/backfire_1' : 'antilag/backfire_2', { gain: 0.35 + rnd() * 0.3, rate: 0.85 + rnd() * 0.35 });
      else this.burst(0.06, 180 + rnd() * 120, 0.5, 'lowpass');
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
  beep(f) { if (!this.ctx) return; const A = this.ctx, o = A.createOscillator(), g = A.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.2, A.currentTime); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + 0.35); o.connect(g).connect(this.out); o.start(); o.stop(A.currentTime + 0.4); }
}
