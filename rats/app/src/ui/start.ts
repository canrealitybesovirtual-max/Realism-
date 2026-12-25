/**
 * Loading and "tap to begin". The markup is already in index.html so something is on screen before any script runs;
 * this brings it to life: the moon climbs the day curve with the real load progress.
 */
import './style/tokens.css';
import './style/start.css';

export interface StartScreen {
  /** 0..1 and what is being fetched, in plain words. Never moves backwards. */
  progress(v: number, text?: string): void;
  /** Loading is over: shows the way in and resolves on the first tap, click or key (which also unlocks sound). `back` = this is a saved home. */
  ready(back: boolean): Promise<void>;
  /** Something could not load. Shows why, with a way to try again. */
  fail(why: string): void;
}

const el = <T extends Element>(root: ParentNode, q: string) => root.querySelector<T>(q)!;

export function createStart(root: HTMLElement): StartScreen {
  const box = el<HTMLElement>(root, '#start'),
    path = el<SVGPathElement>(box, '.sc-done'),
    rail = el<SVGPathElement>(box, '.sc-rail'),
    moon = el<SVGGElement>(box, '.sc-moon');
  const line = el<HTMLElement>(box, '.sc-line'),
    len = rail.getTotalLength();
  let at = 0;
  path.style.strokeDasharray = String(len);
  const place = (v: number) => {
    const p = rail.getPointAtLength(len * v);
    moon.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    path.style.strokeDashoffset = String(len * (1 - v));
    box.setAttribute('aria-valuenow', String(Math.round(v * 100)));
  };
  place(0);
  return {
    progress(v, text) {
      at = Math.max(at, Math.min(1, v));
      place(at);
      if (text) line.textContent = text;
    },
    ready(back) {
      at = 1;
      place(1);
      const touch = matchMedia('(pointer: coarse)').matches;
      line.textContent = '';
      box.querySelector('.sc-go')?.remove(); // it came after all
      box.classList.remove('failed');
      box.classList.add('ready');
      box.removeAttribute('role');
      const go = document.createElement('button');
      go.className = 'sc-go';
      go.type = 'button';
      go.textContent = back ? (touch ? 'Tap to come back in' : 'Click to come back in') : touch ? 'Tap to begin' : 'Click to begin';
      line.replaceWith(go);
      go.focus({ preventScroll: true });
      return new Promise(done => {
        const leave = () => {
          box.removeEventListener('click', leave);
          removeEventListener('keydown', key);
          box.classList.add('gone');
          setTimeout(() => box.remove(), 1100);
          done();
        };
        const key = (e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            leave();
          }
        };
        box.addEventListener('click', leave);
        addEventListener('keydown', key);
      });
    },
    fail(why) {
      line.textContent = why;
      if (box.classList.contains('failed')) return;
      box.classList.add('failed');
      const again = document.createElement('button');
      again.className = 'sc-go';
      again.type = 'button';
      again.textContent = 'Try again';
      again.onclick = () => location.reload();
      line.after(again);
      again.focus();
    },
  };
}
