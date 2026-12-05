// Co-driver calls generated from the stage itself: corners graded 1 (slowest) to 6 by the
// tightest radius, hairpins, "tightens" / "opens", crests from the elevation, distances between,
// "into" when corners link. Spoken with the browser's speech synthesis and shown on screen.
import { DS } from './gen/road.js';
export class Pacenotes {
  constructor(road) {
    this.notes = buildNotes(road); this.i = 0; this.el = document.getElementById('note');
    this.voice = 'speechSynthesis' in window; this.on = true;
  }
  reset(s) { this.i = this.notes.findIndex(n => n.s > s); if (this.i < 0) this.i = this.notes.length; }
  update(s, v) {
    const lead = 45 + Math.max(0, v) * 2.6;
    while (this.i < this.notes.length && this.notes[this.i].s - lead < s) {
      const n = this.notes[this.i++]; if (n.s < s - 10) continue;
      if (this.voice && this.on) { const u = new SpeechSynthesisUtterance(n.text); u.rate = 1.35; u.pitch = 0.95; u.volume = this.vol ?? 1; speechSynthesis.speak(u); }   // vol: the settings volume (main.js)
      const box = document.getElementById('pace'); if (box) box.textContent = n.text;
    }
  }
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
        const dir = sgn > 0 ? 'left' : 'right';
        let text = grade === 'hairpin' ? `hairpin ${dir}` : `${dir} ${grade}`;
        if (a > 1.8 && grade !== 'hairpin') text += ' long';
        if (at - i > (j - i) * 0.65) text += ' tightens'; else if (at - i < (j - i) * 0.3 && j - i > 15) text += ' opens';
        out.push({ s: i * DS, e: j * DS, text, grade });
      }
    }
    i = j;
  }
  // crests: elevation turning downward sharply
  for (let n = 10; n < N - 10; n += 5) { const c = road.y[n + 10] - 2 * road.y[n] + road.y[n - 10]; if (c < -0.9 && !out.some(o => Math.abs(o.s - n * DS) < 40)) out.push({ s: n * DS, e: n * DS, text: c < -1.6 ? 'over big crest, caution' : 'over crest' }); }
  out.sort((a, b) => a.s - b.s);
  // distances and links
  for (let m = 0; m < out.length - 1; m++) {
    const gap = out[m + 1].s - out[m].e;
    if (gap < 25) out[m].text += ' into'; else if (gap > 60) out[m].text += ', ' + Math.min(300, Math.round(gap / 10) * 10);
  }
  return out;
}
