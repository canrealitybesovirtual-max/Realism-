// Co-driver calls generated from the stage itself: corners graded 1 (slowest) to 6 by the tightest
// radius, hairpins, "tightens" / "opens", crests and jumps from the elevation, surface changes,
// distances between, "into" when corners link, "to finish". Shown on screen and spoken by the
// recorded co-driver (assets/audio/codriver: SentientMattress, CC-BY 4.0): each call is assembled
// from the recorded words ("into three left" + "tightens" + "80"); a word with no recording falls
// back to the browser's speech synthesis. The voice goes through a helmet-intercom filter.
//
// Notes are structured (dressing.js uses the grades and apexes to place chevrons, bales, spectators):
//   { s, e, apex, kind: 'corner' | 'crest' | 'jump' | 'surface' | 'finish', grade, dir (+1 = toward road +d = right),
//     mods: [...], link: 'into' | null, dist, text, words: [clip | '~tts text'] }
import { DS } from './gen/road.js';
import { finishS } from './stage/finish.js';

const BASE = new URL('../assets/audio/codriver/', import.meta.url).href;
const GW = { hairpin: 'hairpin', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five' };
const SURF_NAME = ['gravel', 'asphalt', 'mud', 'snow', 'ice', 'sand'];
const SURF_WORD = { gravel: 'onto_dirt', asphalt: 'onto_tarmac', mud: 'onto_mud', snow: 'onto_snow' };

export class Pacenotes {
  constructor(road) {
    this.notes = buildNotes(road); this.i = 0; this.el = document.getElementById('note');
    this.tts = 'speechSynthesis' in window; this.on = true; this.vol = 1; this.leadK = 1;
    this.clips = new Map(); this.queue = []; this.busyUntil = 0; this.ctx = null;
  }
  // Recorded voice: decode every clip into the car audio context (CarAudio.ctx), trim the silence.
  async useAudio(ctx, dest) {
    this.ctx = ctx;
    const g = this.gain = ctx.createGain(); g.gain.value = this.vol;
    // helmet intercom: band-limited, a little drive, close and dry
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 280;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1900; pk.gain.value = 4; pk.Q.value = 0.8;
    const ws = ctx.createWaveShaper(); const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6); } ws.curve = curve;
    g.connect(hp).connect(pk).connect(lp).connect(ws).connect(dest || ctx.destination);
    try {
      const idx = await (await fetch(BASE + 'index.json')).json();
      await Promise.all(idx.clips.map(async c => {
        const name = c.file.replace(/\.ogg$/, '');
        try { const buf = await ctx.decodeAudioData(await (await fetch(BASE + c.file)).arrayBuffer()); this.clips.set(name, { buf, ...trim(buf) }); } catch { /* missing clip: speech fallback */ }
      }));
    } catch (e) { console.warn('codriver clips', e); }
    this.ready = this.clips.size > 0;
  }
  setVolume(v) { this.vol = v; if (this.gain) this.gain.gain.value = v; }
  reset(s) { this.i = this.notes.findIndex(n => n.s > s); if (this.i < 0) this.i = this.notes.length; this.queue.length = 0; this.busyUntil = 0; globalThis.speechSynthesis?.cancel(); }
  update(s, v) {
    const lead = (45 + Math.max(0, v) * 2.6) * this.leadK;   // leadK: the player's call timing (settings)
    while (this.i < this.notes.length && this.notes[this.i].s - lead < s) {
      const n = this.notes[this.i++]; if (n.s < s - 10) continue;
      if (this.on) this.say(n.words);
      this.onCall?.(n);   // main.js: the co-driver's hand gestures at the call
      const box = document.getElementById('pace'); if (box) box.textContent = n.text;
    }
    this.pump();
  }
  // at the flying finish line (main.js): the co-driver calls it, then the stop control ahead
  finish(best) { this.queue.length = 0; if (this.on) this.say(['~flying finish' + (best ? ', new best' : ''), '~stop control ahead']); const box = document.getElementById('pace'); if (box) box.textContent = 'Flying finish · stop control ahead'; }
  // countdown word from the start marshal / co-driver ('three' ... 'go')
  count(c) { if (this.on) this.say([c ? ['', 'one', 'two', 'three', 'four', 'five'][c] || String(c) : 'go']); }
  say(words) { this.queue.push(words); if (this.queue.length > 3) this.queue.shift(); this.pump(); }
  pump() {
    const A = this.ctx, now = A ? A.currentTime : performance.now() / 1000;
    if (!this.queue.length || now < this.busyUntil - 0.05 || this.speaking) return;
    const words = this.queue.shift();
    if (!this.ready || !A) { this.speak(words.map(w => w.replace(/^~/, '').replace(/_/g, ' ')).join(' ')); return; }
    let t = Math.max(now, this.busyUntil) + 0.02;
    const tts = [];
    for (const w of words) {
      const c = !w.startsWith('~') && this.clips.get(w);
      if (c) {
        if (tts.length) { this.speakAt(tts.join(' '), t); tts.length = 0; t += 0.45; }
        const src = A.createBufferSource(); src.buffer = c.buf; src.connect(this.gain); src.start(t, c.a, c.b - c.a); t += c.b - c.a + 0.035;
      } else tts.push(w.replace(/^~/, '').replace(/_/g, ' '));
    }
    if (tts.length) { this.speakAt(tts.join(' '), t); t += 0.25 + 0.09 * tts.join(' ').length; }
    this.busyUntil = t;
  }
  speakAt(text, t) { const d = Math.max(0, t - this.ctx.currentTime) * 1000; setTimeout(() => this.speak(text), d); }
  speak(text) {
    if (!this.tts || !text) return;
    const u = new SpeechSynthesisUtterance(text); u.rate = 1.35; u.pitch = 0.95; u.volume = this.vol ?? 1; speechSynthesis.speak(u);
  }
}
// first / last sample above the noise floor (the cut clips carry breaths and room tone)
function trim(buf) {
  const d = buf.getChannelData(0), n = d.length; let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
  const th = pk * 0.06, win = Math.floor(buf.sampleRate * 0.01);
  let a = 0, b = n - 1;
  while (a < n && Math.abs(d[a]) < th) a++;
  while (b > a && Math.abs(d[b]) < th) b--;
  // keep consonant tails: extend past the last loud sample until 60 ms below a lower floor
  let quiet = 0; while (b < n - 1 && quiet < win * 6) { b++; quiet = Math.abs(d[b]) < pk * 0.015 ? quiet + 1 : 0; }
  return { a: Math.max(0, a / buf.sampleRate - 0.015), b: Math.min(buf.duration, b / buf.sampleRate) };
}

export function buildNotes(road) {
  const N = road.N, k = road.curv, out = [];
  let i = 0;
  while (i < N) {
    if (Math.abs(k[i]) < 1 / 300) { i++; continue; }
    const sgn = Math.sign(k[i]); let j = i, maxK = 0, angle = 0, at = i;
    while (j < N && Math.sign(k[j]) === sgn && Math.abs(k[j]) > 1 / 400) { angle += k[j] * DS; if (Math.abs(k[j]) > maxK) { maxK = Math.abs(k[j]); at = j; } j++; }
    const R = 1 / maxK, a = Math.abs(angle);
    if (a > 0.12) {
      const grade = R < 18 ? 'hairpin' : R < 30 ? '1' : R < 45 ? '2' : R < 65 ? '3' : R < 95 ? '4' : R < 150 ? '5' : '6';
      if (grade !== '6' || a > 0.25) {
        // curvature > 0 turns toward road +d, which is the driver's RIGHT in this world (y up, heading
        // (cos h, sin h) in x / z): the old notes had left and right swapped
        const dir = sgn > 0 ? 'right' : 'left', mods = [];
        if (a > 1.8 && grade !== 'hairpin') mods.push('long');
        if (at - i > (j - i) * 0.65) mods.push('tightens'); else if (at - i < (j - i) * 0.3 && j - i > 15) mods.push('opens');
        if (grade === 'hairpin') mods.push('dont_cut');
        out.push({ s: i * DS, e: j * DS, apex: at * DS, kind: 'corner', grade, dir: sgn, side: dir, mods, link: null });
      }
    }
    i = j;
  }
  // crests and jumps: elevation turning downward sharply
  for (let n = 10; n < N - 10; n += 5) {
    const c = road.y[n + 10] - 2 * road.y[n] + road.y[n - 10];
    if (c < -0.9 && !out.some(o => Math.abs(o.s - n * DS) < 40)) out.push({ s: n * DS, e: n * DS, apex: n * DS, kind: c < -2.4 ? 'jump' : 'crest', big: c < -1.6, c, flat: straightAt(k, n, 40), mods: [], link: null });
  }
  // surface changes that last (60 m+)
  if (road.surf) {
    let cur = road.surf[0];
    for (let n = 1; n < N - 30; n++) {
      const sf = road.surf[n]; if (sf === cur) continue;
      let hold = true; for (let m = n; m < n + 30; m++) if (road.surf[m] !== sf) { hold = false; break; }
      if (!hold) continue;
      cur = sf; if (n * DS > 150 && !out.some(o => Math.abs(o.s - n * DS) < 25)) out.push({ s: n * DS - 30, e: n * DS - 30, apex: n * DS, kind: 'surface', surf: SURF_NAME[sf], mods: [], link: null });
    }
  }
  // the stage clock stops at the flying finish (src/stage/finish.js): nothing past it is called; "200 to finish" in its place
  const fin = finishS(road);
  for (let m = out.length - 1; m >= 0; m--) if (out[m].s >= fin - 20) out.splice(m, 1);
  out.push({ s: fin - 200, e: fin - 200, apex: fin, kind: 'finish', mods: [], link: null });
  out.sort((a, b) => a.s - b.s);
  // long straights (the straight end of the Corners modifier): the co-driver never goes quiet for more
  // than ~1 km; a "flat out" call every 800 m or so, each followed by the distance to the next call
  for (let m = 0, prevE = 0; m < out.length; m++) {
    const gap = out[m].s - prevE;
    if (gap > 1000) {   // evenly between the two calls (the first right after the start when the stage opens with a straight)
      const parts = Math.ceil(gap / 800), q0 = m === 0 ? 0 : 1;
      for (let q = parts - 1; q >= q0; q--) { const sq = Math.max(10, Math.round(prevE + q * gap / parts)); out.splice(m, 0, { s: sq, e: sq, apex: sq, kind: 'straight', mods: [], link: null }); }
      m += parts - q0;
    }
    prevE = out[m].e;
  }
  // distances and links
  for (let m = 0; m < out.length - 1; m++) {
    const gap = out[m + 1].s - out[m].e;
    if (out[m].kind === 'finish') continue;   // "200 to finish" stands alone
    if (gap < 25 && out[m + 1].kind === 'corner') out[m].link = 'into';
    else if (gap > 300) out[m].dist = Math.round(gap / (gap < 1000 ? 50 : 100)) * (gap < 1000 ? 50 : 100);   // "400 straight"
    else if (gap > 60 && out[m + 1].kind !== 'finish') out[m].dist = Math.round(gap / 10) * 10;
  }
  // text and spoken words
  let prevInto = false;
  for (const n of out) {
    const w = [];
    if (n.kind === 'corner') {
      const g = n.grade === 'hairpin' ? `hairpin ${n.side}` : `${n.side} ${n.grade}`;
      n.text = (prevInto ? 'into ' : '') + g;
      if (n.grade === '6') w.push(`~${prevInto ? 'into ' : ''}six ${n.side}`);
      else {
        const base = `${GW[n.grade]}_${n.side}`;
        w.push(prevInto ? (CLIP_HINT.has(`into_${base}`) ? `into_${base}` : CLIP_HINT.has(`and_into_${base}`) ? `and_into_${base}` : base) : base);
      }
      for (const m of n.mods) { n.text += ' ' + (m === 'dont_cut' ? "don't cut" : m); w.push(m === 'long' ? '~long' : m); }
    } else if (n.kind === 'crest') {
      const flat = n.flat && !n.big && !prevInto;   // a small crest on a straight: keep it flat
      n.text = (prevInto ? 'into ' : flat ? 'flat over ' : 'over ') + (n.big ? 'big crest, caution' : 'crest'); if (flat) w.push('~flat');
      w.push(prevInto ? 'into_crest' : 'over_crest'); if (n.big) w.push('caution');
    } else if (n.kind === 'straight') { n.text = 'flat out'; w.push('~flat out'); }
    else if (n.kind === 'jump') { n.text = (prevInto ? 'into ' : 'over ') + 'jump, caution'; w.push(prevInto ? 'into_jump' : 'over_jump', 'caution'); }
    else if (n.kind === 'surface') { n.text = 'onto ' + n.surf; w.push(SURF_WORD[n.surf] || `~onto ${n.surf}`); }
    else if (n.kind === 'finish') { n.text = '200 to finish'; w.push('200', 'to_finish'); }
    if (n.link === 'into') n.text += ' into';
    else if (n.dist > 300) { n.text += `, ${n.dist} straight`; w.push(`~${n.dist} straight`); }
    else if (n.dist) { n.text += ', ' + n.dist; w.push(n.dist <= 200 ? String(n.dist) : `~${n.dist}`); }
    n.words = w; prevInto = n.link === 'into';
  }
  return out;
}
// no corner within `r` samples of n (|curvature| under 1/400 m: flat out in a rally car)
function straightAt(k, n, r) { for (let m = Math.max(0, n - r); m < Math.min(k.length, n + r); m++) if (Math.abs(k[m]) > 1 / 400) return false; return true; }
// the recorded "into ..." variants (assets/audio/codriver/index.json): pick an existing one when building words
const CLIP_HINT = new Set(['into_one_left', 'into_one_right', 'into_two_left', 'into_two_right', 'into_three_left', 'into_three_right', 'into_four_left', 'into_four_right', 'into_five_right', 'and_into_five_left', 'into_hairpin_left', 'into_hairpin_right']);
