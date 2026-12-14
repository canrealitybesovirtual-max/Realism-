// Cendrevoir: atmosphere (step 10a). Air and sound, all generated (no files):
// - light shafts: the low afternoon sun through the church's windows on its south and west sides, swept down to the
//   floor (additive, fading), with dust motes drifting in them;
// - footsteps by surface (setts and flags, oak boards, tiles, gravel), each with the room it is in: the church rings
//   for three and a half seconds, a shop a quarter second, the street a short slap-back;
// - an ambient bed: wind in the streets (gusting), the canal lapping at the quay walls (louder down on the wharves),
//   sparrows and a blackbird outside, a low room tone indoors; the church bells toll every two minutes from the tower.
// The sound starts on the first click / VR entry (browsers need a gesture); visuals are built at once.

export function makeVibes(THREE, scene, P, T, sunDir) {
  const church = T.interiors.find(I => I.church), L = sunDir.clone().negate();     // L: the way the sunlight travels
  const group = new THREE.Group(); scene.add(group);
  // ------------------------------------------------ light shafts in the church
  let motes = null;
  if (church?.windows) {
    const pos = [], col = [], beams = [];
    for (const w of church.windows) {
      const d = w.n[0] * L.x + w.n[1] * L.z; if (d < 0.12) continue;             // only windows the sun reaches
      const len = w.q.map(p => Math.min(34, (p[1] - 0.02) / -L.y)), far = w.q.map((p, k) => [p[0] + L.x * len[k], p[1] + L.y * len[k], p[2] + L.z * len[k]]);
      const a = 0.04 * Math.min(1, d * 1.6);
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4, v = [w.q[k], w.q[j], far[j], w.q[k], far[j], far[k]], cc = [a, a, 0, a, 0, 0];
        v.forEach((p, i) => { pos.push(...p); col.push(cc[i], cc[i] * 0.92, cc[i] * 0.74); });
      }
      beams.push({ q: w.q, far });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const shafts = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    shafts.renderOrder = 5; group.add(shafts);
    // dust motes: scattered through the beams, each drifting slowly round its own spot
    const N = 700, base = new Float32Array(N * 3), mp = new Float32Array(N * 3), ph = new Float32Array(N);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N && beams.length; i++) {
      const b = beams[Math.floor(rnd() * beams.length)], s = rnd(), t = rnd(), f = 0.05 + rnd() * 0.85;
      const lerp = (a, c, x) => a.map((v, k) => v + (c[k] - v) * x), nearP = lerp(lerp(b.q[0], b.q[1], s), lerp(b.q[3], b.q[2], s), t), farP = lerp(lerp(b.far[0], b.far[1], s), lerp(b.far[3], b.far[2], s), t);
      const p = lerp(nearP, farP, f); base.set(p, i * 3); ph[i] = rnd() * 100;
    }
    mp.set(base);
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    const pts = new THREE.Points(mg, new THREE.PointsMaterial({ color: 0xffe6b8, size: 0.035, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    pts.frustumCulled = false; pts.renderOrder = 6; group.add(pts);
    motes = { pts, base, mp, ph, t: 0 };
  }

  // ------------------------------------------------ sound
  const floorKind = new Map(P.INTERIORS.map(I => [I.id, I.type === 'cellar' ? 'stone' : I.floor === 'i_boards' ? 'wood' : I.floor === 'i_flags' ? 'stone' : 'tile']));
  if (church) floorKind.set(church.id, 'stone');
  const S = { ctx: null };
  function noiseBuf(ctx, sec, brown = false) {
    const b = ctx.createBuffer(2, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
    return b;
  }
  function impulse(ctx, sec, decay) {
    const b = ctx.createBuffer(2, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { const t = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 40 ? i / 40 : 1); } }
    return b;
  }
  function audio(ctx) {
    if (S.ctx || !ctx) return; S.ctx = ctx;
    try {
      const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination); S.out = out;
      // three rooms' reverbs; their sends follow where you are
      S.rev = {};
      for (const [k, sec, dec] of [['church', 3.6, 2.2], ['room', 0.5, 3.2], ['street', 1.0, 5.0]]) {
        const cv = ctx.createConvolver(); cv.buffer = impulse(ctx, sec, dec); const g = ctx.createGain(); g.gain.value = 0; cv.connect(g).connect(out); S.rev[k] = { in: cv, g };
      }
      S.fx = ctx.createGain(); S.fx.connect(out);                                                     // dry effects (footsteps, birds, bells)
      for (const r of Object.values(S.rev)) S.fx.connect(r.in);
      S.white = noiseBuf(ctx, 2); S.brown = noiseBuf(ctx, 6, true);
      // wind: brown noise through a low-pass that drifts, its level gusting
      const w = ctx.createBufferSource(); w.buffer = S.brown; w.loop = true;
      S.windF = ctx.createBiquadFilter(); S.windF.type = 'lowpass'; S.windF.frequency.value = 420;
      S.windG = ctx.createGain(); S.windG.gain.value = 0; w.connect(S.windF).connect(S.windG).connect(out); w.start();
      // the canal: white noise band-passed, its level lapping on a slow wave
      const wa = ctx.createBufferSource(); wa.buffer = S.white; wa.loop = true;
      const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 650; wf.Q.value = 0.8;
      const wf2 = ctx.createBiquadFilter(); wf2.type = 'lowpass'; wf2.frequency.value = 1400;
      S.waterG = ctx.createGain(); S.waterG.gain.value = 0; S.lapG = ctx.createGain(); S.lapG.gain.value = 0.6;
      const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.32; lfoG.gain.value = 0.4; lfo.connect(lfoG).connect(S.lapG.gain); lfo.start();
      wa.connect(wf).connect(wf2).connect(S.lapG).connect(S.waterG).connect(out); wa.start();
      // room tone indoors: a faint low hum of the building
      const rt = ctx.createBufferSource(); rt.buffer = S.brown; rt.loop = true; rt.playbackRate.value = 0.5;
      const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 160; S.toneG = ctx.createGain(); S.toneG.gain.value = 0;
      rt.connect(rf).connect(S.toneG).connect(out); rt.start();
      S.nextBird = ctx.currentTime + 2; S.nextBell = ctx.currentTime + 20; S.step = 0; S.last = null; S.gust = 0;
    } catch { S.ctx = null; }
  }
  const tgt = (p, v, tc = 0.4) => p.setTargetAtTime(v, S.ctx.currentTime, tc);
  // one footstep: a filtered noise tick and a low knock, shaped by the floor
  function footstep(kind, strong) {
    const ctx = S.ctx, t = ctx.currentTime, k = { stone: [1500, 1.3, 0.22, 0.07, 150], wood: [520, 1.6, 0.3, 0.1, 110], tile: [2600, 2.2, 0.16, 0.05, 200], gravel: [3200, 0.6, 0.2, 0.17, 0] }[kind] ?? [1500, 1.3, 0.2, 0.07, 150];
    const [f, q, gain, dur, thump] = k, a = gain * (strong ? 1.25 : 1) * (0.8 + Math.random() * 0.4);
    const src = ctx.createBufferSource(); src.buffer = S.white; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.85 + Math.random() * 0.3); bp.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.005);
    if (kind === 'gravel') for (let i = 1; i < 6; i++) g.gain.linearRampToValueAtTime(a * (i % 2 ? 0.35 : 0.8), t + dur * i / 6);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(S.fx); src.start(t, Math.random() * 1.5, dur + 0.05);
    if (thump) {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.setValueAtTime(thump, t); o.frequency.exponentialRampToValueAtTime(thump * 0.5, t + 0.06);
      og.gain.setValueAtTime(a * 0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08); o.connect(og).connect(S.fx); o.start(t); o.stop(t + 0.1);
    }
  }
  // a bird outside: a sparrow's chirps or a blackbird's phrase, somewhere left or right
  function bird() {
    const ctx = S.ctx, t0 = ctx.currentTime + 0.05, pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8;
    const g0 = ctx.createGain(); g0.gain.value = 0.018 + Math.random() * 0.03; pan.connect(g0).connect(S.fx);
    const black = Math.random() < 0.3, n = black ? 5 + Math.floor(Math.random() * 4) : 2 + Math.floor(Math.random() * 4);
    let t = t0;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = black ? 1500 + Math.random() * 1300 : 3800 + Math.random() * 1400, d = black ? 0.1 + Math.random() * 0.15 : 0.05 + Math.random() * 0.03;
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (black ? 0.75 + Math.random() * 0.6 : 1.25), t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g).connect(pan); o.start(t); o.stop(t + d + 0.02); t += d + (black ? 0.05 + Math.random() * 0.1 : 0.06 + Math.random() * 0.05);
    }
  }
  // a bell stroke: the partials of a cast bell (hum, prime, minor third, fifth, nominal and up), the high ones dying first
  function bellStroke(at, level, muffle) {
    const ctx = S.ctx, g0 = ctx.createGain(); g0.gain.value = level;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = muffle ? 900 : 6000; g0.connect(lp).connect(S.fx);
    const F = 196;
    for (const [r, a, dec] of [[0.5, 0.5, 7], [1, 0.8, 5], [1.2, 0.55, 4], [1.5, 0.35, 3], [2, 0.6, 3], [2.5, 0.25, 2], [2.67, 0.2, 1.6], [3, 0.15, 1.2], [4.2, 0.1, 0.8]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = F * r * (1 + (Math.random() - 0.5) * 0.003);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, at + dec);
      o.connect(g).connect(g0); o.start(at); o.stop(at + dec + 0.1);
    }
  }
  const tower = [P.CHURCH.x0 + P.CHURCH.tower.w / 2, P.CHURCH.tower.stages[1] + 6, P.CHURCH.zc];

  // ------------------------------------------------ every frame: where am I, the beds' levels, steps, birds, bells
  function update(dt, pos, I, grounded) {
    if (motes && (!I || I.church)) {                          // the motes drift only while you can see them
      motes.t += dt; const { base, mp, ph, t } = motes;
      for (let i = 0; i < ph.length; i++) { const p = ph[i]; mp[i * 3] = base[i * 3] + Math.sin(t * 0.21 + p) * 0.18; mp[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.13 + p * 1.7) * 0.25 - ((t * 0.02 + p) % 1) * 0.15; mp[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.17 + p * 0.6) * 0.18; }
      motes.pts.geometry.attributes.position.needsUpdate = true;
    }
    if (!S.ctx || S.ctx.state !== 'running') return;
    const inside = !!I, inChurch = !!I?.church, wharf = pos.y < -2, cellar = I && P.INTERIORS.find(x => x.id === I.id)?.type === 'cellar';
    const az = Math.abs(pos.z), nearWater = Math.max(0, Math.min(1, 1 - (az - P.CANAL.water) / 26));
    S.gust += dt * 0.3; const gust = 0.6 + 0.4 * Math.sin(S.gust) * Math.sin(S.gust * 0.37 + 1);
    tgt(S.windG.gain, inside ? 0.004 : (wharf ? 0.03 : 0.055) * gust, 0.6); tgt(S.windF.frequency, 300 + 300 * gust, 0.8);
    tgt(S.waterG.gain, (inside ? (cellar ? 0.05 : 0.008) : wharf ? 0.14 : 0.08) * nearWater, 0.5);
    tgt(S.toneG.gain, inside ? (inChurch ? 0.05 : 0.02) : 0, 0.5);
    tgt(S.rev.church.g.gain, inChurch ? 0.85 : 0, 0.3); tgt(S.rev.room.g.gain, inside && !inChurch ? 0.35 : 0, 0.3); tgt(S.rev.street.g.gain, inside ? 0 : wharf ? 0.25 : 0.12, 0.3);
    // footsteps: one every stride along the ground actually covered
    if (S.last && grounded) {
      const d = Math.hypot(pos.x - S.last.x, pos.z - S.last.z), sp = d / Math.max(dt, 1e-3);
      if (d < 1.5) S.step += d;
      if (sp < 0.2) S.step = Math.min(S.step, 0.35);
      const stride = sp > 2 ? 0.95 : 0.72;
      if (S.step > stride) {
        S.step = 0;
        const kind = I ? floorKind.get(I.id) ?? 'stone' : wharf ? 'stone' : P.terrainY(pos.x, pos.z) > 0.3 ? 'gravel' : 'stone';
        footstep(kind, sp > 2);
      }
    }
    S.last = { x: pos.x, z: pos.z };
    const now = S.ctx.currentTime;
    if (now > S.nextBird) { if (!inside) bird(); S.nextBird = now + 1.5 + Math.random() * 5; }
    if (now > S.nextBell) {                                   // the church bells: four strokes, heard all over town
      const d = Math.hypot(pos.x - tower[0], pos.z - tower[2]), lvl = inChurch ? 0.16 : 0.22 / (1 + d / 70) * (inside ? 0.3 : 1);
      for (let k = 0; k < 4; k++) bellStroke(now + 0.1 + k * 2.4, lvl, inside && !inChurch);
      S.nextBell = now + 120;
    }
  }
  return { audio, update, group };
}
