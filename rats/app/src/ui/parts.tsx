/** Small shared pieces: portraits, meters, the day curve. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, RefObject } from 'preact';
import { DAY, type Rat, type RatId } from '../core/types';
import { useApp } from './ctx';
import { Icon } from './icons';
import { ageDays, clamp01 } from './text';

/** Portraits already taken, so a page that opens again shows its rats at once. Keyed by rat and size; `look` says how old the picture is. */
const taken = new Map<string, { look: number; src: string }>();
const KEPT = 160,
  SIZES = [160, 320, 640] as const;
/** The last picture taken of a rat that is small enough to keep in the save. */
export const pictureOf = (id: RatId) => (taken.get(`${id}|320`) ?? taken.get(`${id}|160`))?.src;
/** The young change by the day, the grown by the season. */
const lookOf = (r: Rat, now: number) => {
  const d = ageDays(r, now);
  return (d < 50 ? Math.floor(d / 2) : 25 + Math.floor(d / 60)) + (r.pregnancy && r.pregnancy.due - now < 9 * DAY ? 0.5 : 0);
};

export function Portrait({ of, size, px, alt = '' }: { of: Rat | RatId | null; size: number | string; px?: number; alt?: string }) {
  const app = useApp(),
    [, redraw] = useState(0),
    [failed, setFailed] = useState('');
  const s = app.getState(),
    rat = typeof of === 'string' ? (s.rats[of] ?? null) : of;
  const want = (px ?? (typeof size === 'number' ? size : 320)) * Math.min(2, window.devicePixelRatio || 1),
    sharp = want <= 160 ? 160 : want <= 320 ? 320 : 640;
  const look = rat ? lookOf(rat, s.time.bio) : 0,
    key = rat ? `${rat.id}|${sharp}` : '',
    have = taken.get(key);
  // Any picture of this rat is better than an outline while the right one is being taken.
  const src = have?.src ?? (rat ? SIZES.map(n => taken.get(`${rat.id}|${n}`)?.src).find(Boolean) : undefined);
  const atOnce = useRef(src !== undefined);
  useEffect(() => {
    if (!rat || have?.look === look) return;
    let live = true;
    app.portrait(typeof of === 'string' ? of : rat, sharp).then(
      shot => {
        taken.delete(key);
        taken.set(key, { look, src: shot });
        if (taken.size > KEPT) taken.delete(taken.keys().next().value!);
        if (live) redraw(n => n + 1);
      },
      () => live && setFailed(key),
    );
    return () => {
      live = false;
    };
  }, [key, look]);
  const dim = typeof size === 'number' ? `${size}px` : size;
  return (
    <span
      class={`portrait ${src || failed === key ? '' : 'waiting'}`}
      style={{ width: dim, height: dim, borderRadius: typeof size === 'number' && size < 60 ? '9px' : undefined }}
    >
      {src ? (
        <img class={atOnce.current ? '' : 'arrives'} src={src} alt={alt} draggable={false} />
      ) : (
        <Icon name="adopt" size={typeof size === 'number' ? size * 0.45 : 72} />
      )}
    </span>
  );
}

export function Meter({ v, tone = '', label }: { v: number; tone?: '' | 'good' | 'warn' | 'bad' | 'accent'; label: string }) {
  const p = Math.round(clamp01(v) * 100);
  return (
    <span class={`meter ${tone}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
      <i style={{ transform: `translateX(${(p && Math.max(p, 3)) - 100}%)` }} />
    </span>
  );
}
export const satisfied = (need: number): '' | 'warn' | 'bad' => (need > 0.8 ? 'bad' : need > 0.55 ? 'warn' : '');

/**
 * The day as one curve: midnight at both ends, noon in the middle, the horizon through it.
 * The part below the horizon is drawn stronger because that is when rats are awake.
 */
export function DayCurve({ hour, w, h, big }: { hour: number; w: number; h: number; big?: boolean }) {
  const pad = big ? 14 : 5,
    mid = h / 2,
    amp = h / 2 - pad;
  const at = (hr: number): [number, number] => [pad + (hr / 24) * (w - 2 * pad), mid + amp * Math.cos((hr / 24) * Math.PI * 2)];
  const seg = (a: number, b: number) => {
    let d = '';
    for (let i = 0; i <= 24; i++) {
      const [x, y] = at(a + ((b - a) * i) / 24);
      d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  };
  const [x, y] = at(hour),
    day = hour > 6 && hour < 18,
    r = big ? 9 : 3.6;
  return (
    <svg class={`daycurve ${big ? 'big' : ''}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path class="hz" d={`M${pad} ${mid}H${w - pad}`} />
      <path class="day" d={seg(6, 18)} />
      <path class="night" d={seg(0, 6)} />
      <path class="night" d={seg(18, 24)} />
      {day ? (
        <circle class="sun" cx={x} cy={y} r={r} />
      ) : (
        <path
          class="moon"
          transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${r / 8})`}
          d="M3.2-8.4A9 9 0 1 0 8.6 3.6 7.2 7.2 0 0 1 3.2-8.4z"
        />
      )}
    </svg>
  );
}

/** How a drawing of `w` by `h` units lies in its box: whole, in the middle, `unit` units to a pixel. */
function fit(box: { width: number; height: number }, w: number, h: number): { unit: number; left: number; top: number } {
  const unit = Math.max(w / box.width, h / box.height);
  return { unit, left: (box.width - w / unit) / 2, top: (box.height - h / unit) / 2 };
}
/** A place on the page in units of the drawing, from its upper left corner. */
export function drawnAt(svg: SVGSVGElement, w: number, h: number, e: { clientX: number; clientY: number }): [number, number] {
  const r = svg.getBoundingClientRect(),
    { unit, left, top } = fit(r, w, h);
  return [(e.clientX - r.left - left) * unit, (e.clientY - r.top - top) * unit];
}
/** Units to a pixel, so that words and places to press are as large in a small drawing as in a large one. */
export function useUnit(svg: RefObject<SVGSVGElement | null>, w: number, h: number): number {
  const [u, set] = useState(1);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => {
      if (e!.contentRect.width) set(fit(e!.contentRect, w, h).unit);
    });
    seen.observe(svg.current!);
    return () => seen.disconnect();
  }, []);
  return u;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { v: T; text: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={o.v} role="radio" aria-checked={o.v === value} onClick={() => onChange(o.v)}>
          {o.text}
        </button>
      ))}
    </div>
  );
}

export function Fact({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
export function Empty({ title, children }: { title: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
