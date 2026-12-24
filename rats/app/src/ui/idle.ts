/** What glows on the laptop when nobody sits at it: the same sky, clock and day curve, the next event and any news. */
import type { GameState } from '../core/types';
import { upcoming } from './events';
import { clock, dayNumber, hourOf, until } from './text';

const W = 1024,
  H = 640;
const SKY: Record<'night' | 'dawn' | 'noon' | 'evening', readonly [string, string]> = {
  night: ['#1d1930', '#3b2d4a'],
  dawn: ['#4b3f66', '#a7677a'],
  noon: ['#3f627f', '#527487'],
  evening: ['#3a2d4f', '#84475f'],
};
const skyOf = (h: number): keyof typeof SKY => (h < 5 || h >= 21 ? 'night' : h < 8 ? 'dawn' : h < 17 ? 'noon' : 'evening');

export interface IdleScreen {
  readonly canvas: HTMLCanvasElement;
  /** Counts the pictures drawn. */
  readonly drawn: number;
  /** `bare`: only the sky, while the interface itself stands in front of the screen. */
  draw(s: GameState, bare: boolean): void;
}
export function createIdleScreen(): IdleScreen {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const fit = (text: string, max: number): string => {
    if (g.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 4 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };
  let drawn = 0;
  return {
    canvas,
    get drawn() {
      return drawn;
    },
    draw(s, bare) {
      drawn++;
      const now = s.time.bio,
        h = hourOf(now),
        [top, low] = SKY[skyOf(h)];
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, top);
      sky.addColorStop(1, low);
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      if (bare) return;
      // Day curve across the whole screen, as on the desktop itself.
      const x0 = 70,
        x1 = W - 70,
        mid = 392,
        amp = 74,
        X = (hr: number) => x0 + (hr / 24) * (x1 - x0),
        Y = (hr: number) => mid + amp * Math.cos((hr / 24) * Math.PI * 2);
      const seg = (a: number, b: number) => {
        g.beginPath();
        for (let i = 0; i <= 40; i++) {
          const t = a + ((b - a) * i) / 40;
          if (i) g.lineTo(X(t), Y(t));
          else g.moveTo(X(t), Y(t));
        }
        g.stroke();
      };
      g.lineCap = 'round';
      g.lineWidth = 2;
      g.strokeStyle = 'rgba(255,240,246,.22)';
      g.beginPath();
      g.moveTo(x0, mid);
      g.lineTo(x1, mid);
      g.stroke();
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(255,240,246,.38)';
      seg(6, 18);
      g.strokeStyle = '#f2bcc6';
      seg(0, 6);
      seg(18, 24);
      const day = h > 6 && h < 18;
      g.fillStyle = day ? '#f6cf72' : '#fff4e2';
      g.save();
      if (!day) {
        g.beginPath();
        g.rect(0, 0, W, H);
        g.arc(X(h) + 8, Y(h) - 6, 15, 0, Math.PI * 2);
        g.clip('evenodd');
      }
      g.beginPath();
      g.arc(X(h), Y(h), 17, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.fillStyle = '#fdf6f8';
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      g.font = '600 112px Vollkorn, Georgia, serif';
      g.fillText(clock(now), 66, 172);
      g.font = '400 30px Commissioner, system-ui, sans-serif';
      g.globalAlpha = 0.86;
      g.fillText(`Day ${dayNumber(now)}`, 72, 222);
      g.globalAlpha = 1;
      const next = upcoming(s)[0],
        news = s.alerts.filter(a => !a.read),
        last = news[news.length - 1];
      g.font = '600 29px Commissioner, system-ui, sans-serif';
      const line = (text: string, note: string, y: number) => {
        const w = g.measureText(note).width;
        g.textAlign = 'right';
        g.globalAlpha = 0.8;
        g.fillText(note, W - 72, y);
        g.globalAlpha = 1;
        g.textAlign = 'left';
        g.fillText(fit(text, W - 180 - w), 72, y);
      };
      if (last) line(last.text, news.length > 1 ? `${news.length} new` : 'New', 536);
      if (next) line(next.text, until(next.bio, now), last ? 584 : 560);
    },
  };
}
