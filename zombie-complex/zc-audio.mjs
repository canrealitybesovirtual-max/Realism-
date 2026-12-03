// Sound, all synthesized (no files): the room's own reverb (impulse responses made from the room's size, cross-faded
// as you move), the machine room's diesel generators (off in a blackout), the buzz of the nearest fluorescent fixture
// (flickering with the mains, off in a blackout), the building's ventilation, drips, your footsteps (concrete, tiles,
// water) and doors. Every positional sound goes through the doorways: a closed door on the shortest way from the
// source to you costs gain and high frequencies (portal graph: one closed door = muffled, two = barely there).
// Starts on a user gesture (start()); nothing allocates per frame.
const mk = (ctx, n, f) => { const b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = f(i, c); } return b; };

export function createAudio({ cellOf, cellBox, cellName, portals, portalsOf, lightsNear }) {
  let ctx = null, out, rv = [], rvCls = -1, rvA = 0, gen = [], vent, buzz, steps = 0, lastCell = -1;
  const occ = new Map();                                         // "a>b" -> { n, t }: closed doors between two cells, cached
  const Q = new Int32Array(512), D = new Int8Array(4096), seen = new Int32Array(4096); let stamp = 1;
  // closed doors on the best way from cell a to cell b (0 open, 3 = none within 6 portals or more)
  function closedBetween(a, b, now) {
    if (a < 0 || b < 0) return 3; if (a === b) return 0;
    const k = a * 4096 + b, c = occ.get(k); if (c && now - c.t < 0.25) return c.n;
    stamp++; let h = 0, t = 0; Q[t++] = a; seen[a] = stamp; D[a] = 0; let best = 3;
    const dep = DEP; dep[a] = 0;
    while (h < t) {
      const g = Q[h++]; if (dep[g] > 6) continue;
      for (const pi of portalsOf[g]) {
        const p = portals[pi], o = p.a === g ? p.b : p.a; if (o < 0) continue;
        const cost = D[g] + (p.door && p.door.cur < 0.15 ? 1 : 0);
        if (seen[o] === stamp && D[o] <= cost) continue;
        seen[o] = stamp; D[o] = cost; dep[o] = dep[g] + 1;
        if (o === b) { best = Math.min(best, cost); continue; }
        if (t < Q.length) Q[t++] = o;
      }
    }
    if (c) { c.n = best; c.t = now; } else occ.set(k, { n: best, t: now }); return best;
  }
  const DEP = new Int8Array(4096);

  function voice(loop, buf, gain) {                              // source -> lowpass -> gain -> panner -> out (+ reverb send)
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = loop;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 20000;
    const g = ctx.createGain(); g.gain.value = gain;
    const pn = ctx.createPanner(); pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = 1.2; pn.rolloffFactor = 1.3; pn.maxDistance = 60;
    s.connect(f); f.connect(g); g.connect(pn); pn.connect(out.dry); pn.connect(out.send);
    return { s, f, g, pn, base: gain };
  }
  const setPos = (v, x, y, z) => { const t = ctx.currentTime; v.pn.positionX.setTargetAtTime(x, t, 0.02); v.pn.positionY.setTargetAtTime(y, t, 0.02); v.pn.positionZ.setTargetAtTime(z, t, 0.02); };
  const muffle = (v, n, level) => { const t = ctx.currentTime; v.f.frequency.setTargetAtTime(n === 0 ? 20000 : n === 1 ? 900 : 350, t, 0.08); v.g.gain.setTargetAtTime(v.base * level * [1, 0.35, 0.12, 0.03][n], t, 0.08); };

  // impulse responses by room class: small office, room, hall / machine room, corridor
  const IRS = [[0.45, 0.5], [0.9, 0.42], [1.9, 0.36], [1.3, 0.48]];
  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    out = { dry: ctx.createGain(), send: ctx.createGain(), master }; out.dry.connect(master); out.send.gain.value = 0.5;
    rv = IRS.map(([sec, dmp], i) => {                            // exponentially decaying noise, darker as it decays, a few early reflections
      const n = Math.floor(ctx.sampleRate * sec); let lp = 0;
      const buf = mk(ctx, n, (k, c) => { const t = k / ctx.sampleRate, e = Math.exp(-6.9 * t / sec); lp += (Math.random() * 2 - 1 - lp) * (dmp * Math.exp(-t * 3) + 0.04);
        const er = (k % Math.floor(ctx.sampleRate * (0.011 + 0.007 * i + c * 0.003)) === 0 && t < 0.08) ? 0.6 : 0; return (lp * 2.2 + er) * e; });
      const cv = ctx.createConvolver(); cv.buffer = buf; const g = ctx.createGain(); g.gain.value = 0; out.send.connect(cv); cv.connect(g); g.connect(master); return g; });
    // loops
    const sr = ctx.sampleRate, hum = mk(ctx, sr * 4, (k) => { const t = k / sr; return 0.5 * Math.sin(2 * Math.PI * 50 * t) + 0.32 * Math.sin(2 * Math.PI * 100 * t + 0.7) + 0.18 * Math.sin(2 * Math.PI * 150 * t + 1.3)
      + 0.12 * Math.sin(2 * Math.PI * 25 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3.3 * t)) + (Math.random() - 0.5) * 0.12; });   // diesel: 1500 rpm firing, mains, clatter
    let b1 = 0; const rumble = mk(ctx, sr * 6, () => { b1 = b1 * 0.995 + (Math.random() - 0.5) * 0.05; return b1 * 3; });   // ventilation: brown noise
    const bz = mk(ctx, sr * 2, (k) => { const t = k / sr; let v = 0; for (let h = 1; h < 9; h++) v += Math.sin(2 * Math.PI * 120 * h * t + h) / (h * 1.3); return v * 0.25 + (Math.random() - 0.5) * 0.04; });
    for (const p of genSpots) { const v = voice(true, hum, 0.55); setPos(v, p[0], p[1], p[2]); v.cell = p[3]; v.s.start(0, Math.random() * 3); gen.push(v); }
    vent = ctx.createBufferSource(); vent.buffer = rumble; vent.loop = true; const vf = ctx.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 400; const vg = ctx.createGain(); vg.gain.value = 0.05;
    vent.connect(vf); vf.connect(vg); vg.connect(out.dry); vent.start(); vent.g = vg;
    buzz = voice(true, bz, 0.06); buzz.s.start(); buzz.cell = -1;
    // one-shots
    S.drip = mk(ctx, Math.floor(sr * 0.09), (k) => { const t = k / sr, f = 1700 - 9000 * t; return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 55) * 0.8; });
    // recorded drips (SFXMint, CC0; sfx/CREDITS.txt): used instead of the synth once decoded, a random one per drip
    S.drips = []; for (const f of ['water-drip-75', 'water-drip-50', 'water-drip-61']) fetch('sfx/' + f + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => ctx.decodeAudioData(b)).then(b => S.drips.push(b)).catch(() => {});
    S.plunk = mk(ctx, Math.floor(sr * 0.16), (k) => { const t = k / sr, f = 900 - 3000 * t; return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 30) * 0.7 + (Math.random() - 0.5) * Math.exp(-t * 90) * 0.3; });
    let s1 = 0; S.step = mk(ctx, Math.floor(sr * 0.12), (k) => { const t = k / sr; s1 = s1 * 0.8 + (Math.random() - 0.5) * 0.4; return (s1 * 1.6 + Math.sin(2 * Math.PI * 90 * t) * 0.5) * Math.exp(-t * 45); });
    S.tile = mk(ctx, Math.floor(sr * 0.1), (k) => { const t = k / sr; return ((Math.random() - 0.5) * 0.9 + Math.sin(2 * Math.PI * 240 * t) * 0.3) * Math.exp(-t * 60); });
    let s2 = 0; S.splash = mk(ctx, Math.floor(sr * 0.35), (k) => { const t = k / sr; s2 = s2 * 0.6 + (Math.random() - 0.5); return s2 * 0.6 * Math.exp(-t * 11) * (1 - Math.exp(-t * 80)); });
    S.creak = mk(ctx, Math.floor(sr * 0.7), (k) => { const t = k / sr, f = 180 + 60 * Math.sin(t * 9) + 40 * t; return (Math.sin(2 * Math.PI * f * t) * 0.4 + Math.sin(2 * Math.PI * f * 2.02 * t) * 0.2) * Math.min(1, t * 20) * Math.exp(-t * 3.5) * (0.6 + 0.4 * Math.sin(t * 61)); });
    let s3 = 0; S.clunk = mk(ctx, Math.floor(sr * 0.4), (k) => { const t = k / sr; s3 = s3 * 0.9 + (Math.random() - 0.5) * 0.3; return (Math.sin(2 * Math.PI * 70 * t) * 0.8 + s3) * Math.exp(-t * 14); });
  }
  const S = {};
  function shot(buf, x, y, z, cell, listenerCell, gain = 1, rate = 1) {
    if (!ctx || !buf) return;
    const v = voice(false, buf, gain); v.s.playbackRate.value = rate; setPos(v, x, y, z);
    const n = closedBetween(cell, listenerCell, ctx.currentTime); muffle(v, n, 1); if (n >= 3) return; v.s.start();
    v.s.onended = () => { v.s.disconnect(); v.f.disconnect(); v.g.disconnect(); v.pn.disconnect(); };   // one-shots only (not per frame)
  }
  const genSpots = [];
  function setGenerators(list) { genSpots.length = 0; for (const g of list) genSpots.push(g); }

  // per frame: listener pose, room reverb, loops' gain / muffling, footsteps
  let acc = 0;
  function tick(dt, cam, fwd, up, cell, black, flick, moved, wading, floorKind) {
    if (!ctx) return;
    const L = ctx.listener, t = ctx.currentTime;
    if (L.positionX) { L.positionX.setValueAtTime(cam.x, t); L.positionY.setValueAtTime(cam.y, t); L.positionZ.setValueAtTime(cam.z, t);
      L.forwardX.setValueAtTime(fwd.x, t); L.forwardY.setValueAtTime(fwd.y, t); L.forwardZ.setValueAtTime(fwd.z, t); L.upX.setValueAtTime(up.x, t); L.upY.setValueAtTime(up.y, t); L.upZ.setValueAtTime(up.z, t); }
    else { L.setPosition(cam.x, cam.y, cam.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
    // footsteps every ~0.7 m walked
    steps += moved; if (steps > 0.72) { steps = 0; const b = wading ? S.splash : floorKind === 'tile' ? S.tile : S.step; shot(b, cam.x, cam.y - 1.55, cam.z, cell, cell, wading ? 0.5 : 0.35, 0.9 + Math.random() * 0.2); }
    acc += dt; if (acc < 0.2 && cell === lastCell) return; acc = 0;
    if (cell !== lastCell) { lastCell = cell;
      const bb = cellBox(cell), nm = cellName(cell) || '';
      const area = bb ? (bb[2] - bb[0]) * (bb[3] - bb[1]) : 20, long = bb ? Math.max(bb[2] - bb[0], bb[3] - bb[1]) / Math.max(1, Math.min(bb[2] - bb[0], bb[3] - bb[1])) : 1;
      const cls = long > 3.5 ? 3 : area < 18 ? 0 : area < 70 && !/machine|storage|hall/i.test(nm) ? 1 : 2;
      if (cls !== rvCls) { rvCls = cls; rv.forEach((g, i) => g.gain.setTargetAtTime(i === cls ? 0.55 : 0, t, 0.35)); }
    }
    for (const v of gen) { const n = closedBetween(v.cell, cell, t); muffle(v, n, black > 0.5 ? 0 : 1); }
    vent.g.gain.setTargetAtTime(0.05 * (1 - 0.85 * black), t, 0.5);
    const L2 = lightsNear(cam, 5.5);                              // nearest fluorescent within 5.5 m: { p, cell } or null
    if (L2) { setPos(buzz, L2.p[0], L2.p[1], L2.p[2]); muffle(buzz, closedBetween(L2.cell, cell, t), black > 0.5 ? 0 : 0.45 + 0.55 * flick); }
    else muffle(buzz, 0, 0);
  }
  return { start, tick, shot, S, setGenerators, closedBetween, get on() { return !!ctx; } };
}
