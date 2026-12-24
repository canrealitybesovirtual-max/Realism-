import type { GameState } from '../core/types';
import { channelAt, type Channel } from '../core/channels';
import type { Tuner } from '../core/tv';

/** Films kept at hand; one takes about a megabyte. */
const KEPT = 4;
/** Seconds between two looks at how bright the picture is. */
const LOOK = 0.15;

/**
 * The receiver behind the glass: one film at a time, fetched when somebody tunes in, and running on by the clock like a broadcast, so whoever comes
 * back to a channel has missed something. What it shows is drawn by render/tv.ts and heard through audio.ts.
 */
export class Telly implements Tuner {
  readonly video = document.createElement('video');
  channel: Channel = channelAt(0);
  on = false;
  ready = false;
  lost = false;
  tuned = 0;
  glow = 0.4;
  private readonly films = new Map<string, string>();
  private wanted = '';
  private asked: AbortController | null = null;
  private look = 0;
  private readonly tiny = document.createElement('canvas').getContext('2d', { willReadFrequently: true });

  constructor(private readonly base: string) {
    const v = this.video;
    v.loop = v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.addEventListener('loadedmetadata', () => {
      if (v.duration > 1) v.currentTime = (Date.now() / 1000) % v.duration;
    });
    // A picture there is once the film stands where it should.
    for (const k of ['seeked', 'playing'] as const)
      v.addEventListener(k, () => {
        if (v.readyState >= 2) this.ready = true;
      });
    v.addEventListener('error', () => {
      if (!v.src) return;
      const plain = `${this.base}${this.wanted}.mp4`;
      // Some hosts let a page play files, but not what the page itself holds.
      if (v.src.startsWith('blob:')) {
        v.src = plain;
        this.play();
      } else this.lost = true;
    });
    document.addEventListener('visibilitychange', () => (document.hidden ? v.pause() : this.play()));
    // Where sound has to be asked for, the film runs silent until the next touch.
    for (const k of ['pointerup', 'keydown'] as const)
      addEventListener(k, () => {
        if (v.muted) v.muted = false;
      });
    if (this.tiny) this.tiny.canvas.width = this.tiny.canvas.height = 8;
  }

  update(dt: number, state: GameState): void {
    const { on, channel } = state.room.tv,
      c = channelAt(channel);
    if (on !== this.on || (on && c.file !== this.wanted)) {
      this.on = on;
      this.channel = c;
      if (on) void this.tune(c);
      else this.video.pause();
    }
    if (on && this.ready && this.tiny && (this.look -= dt) < 0) {
      this.look = LOOK;
      this.tiny.drawImage(this.video, 0, 0, 8, 8);
      const d = this.tiny.getImageData(0, 0, 8, 8).data;
      let sum = 0;
      for (let i = 1; i < d.length; i += 4) sum += (d[i]! / 255) ** 2.2;
      this.glow += (sum / 64 - this.glow) * 0.6;
    }
  }

  private play(): void {
    const v = this.video;
    if (!this.on || document.hidden || !v.src) return;
    v.play().catch((e: unknown) => {
      if ((e as DOMException).name !== 'NotAllowedError' || v.muted) return;
      v.muted = true;
      v.play().catch(() => undefined);
    });
  }

  private async tune(c: Channel): Promise<void> {
    this.tuned++;
    if (c.file === this.wanted && !this.lost) {
      this.play();
      return;
    }
    this.asked?.abort();
    this.wanted = c.file;
    this.ready = this.lost = false;
    this.video.pause();
    let url = this.films.get(c.file);
    if (!url) {
      // Whole, not in pieces: not every host serves pieces, and the game may be a single file.
      const asked = (this.asked = new AbortController());
      try {
        const r = await fetch(`${this.base}${c.file}.mp4`, { signal: asked.signal });
        if (!r.ok) throw new Error(`${c.file}.mp4: ${r.status}`);
        url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' }));
      } catch {
        if (this.wanted === c.file) this.lost = true;
        return;
      }
      this.films.set(c.file, url);
    }
    if (this.wanted !== c.file) return;
    // The latest last; the oldest makes room.
    this.films.delete(c.file);
    this.films.set(c.file, url);
    for (const [k, u] of this.films)
      if (this.films.size > KEPT) {
        URL.revokeObjectURL(u);
        this.films.delete(k);
      }
    this.video.src = url;
    this.play();
  }
}
