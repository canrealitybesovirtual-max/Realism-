/** Small shared pieces: portraits, meters, the day curve. */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Rat, RatId } from '../core/types';
import { useApp } from './ctx';
import { Icon } from './icons';
import { clamp01 } from './text';

export function Portrait({ of, size, px, alt = '' }: { of: Rat | RatId | null; size: number | string; px?: number; alt?: string }) {
  const app = useApp();
  const id = of === null ? null : typeof of === 'string' ? of : of.id;
  const [got, set] = useState<{ id: string | null; src: string | null }>({ id: null, src: null });
  useEffect(() => {
    if (of === null) return;
    let live = true;
    const want = (px ?? (typeof size === 'number' ? size : 320)) * Math.min(2, window.devicePixelRatio || 1);
    app.portrait(of, want <= 160 ? 160 : want <= 320 ? 320 : 640).then((src) => { if (live) set({ id, src }); }, () => { if (live) set({ id, src: null }); });
    return () => { live = false; };
  }, [id, size]);
  const dim = typeof size === 'number' ? `${size}px` : size;
  return (
    <span class="portrait" style={{ width: dim, height: dim, borderRadius: typeof size === 'number' && size < 60 ? '9px' : undefined }}>
      {got.src && got.id === id ? <img src={got.src} alt={alt} draggable={false} /> : <Icon name="adopt" size={typeof size === 'number' ? size * 0.45 : 72} />}
    </span>
  );
}

export function Meter({ v, tone = '', label }: { v: number; tone?: '' | 'good' | 'warn' | 'bad' | 'accent'; label: string }) {
  const p = Math.round(clamp01(v) * 100);
  return <span class={`meter ${tone}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}><i style={{ width: `${Math.max(p, 2)}%` }} /></span>;
}
export const satisfied = (need: number): '' | 'warn' | 'bad' => (need > 0.8 ? 'bad' : need > 0.55 ? 'warn' : '');

/**
 * The day as one curve: midnight at both ends, noon in the middle, the horizon through it.
 * The part below the horizon is drawn stronger because that is when rats are awake.
 */
export function DayCurve({ hour, w, h, big }: { hour: number; w: number; h: number; big?: boolean }) {
  const pad = big ? 14 : 5, mid = h / 2, amp = h / 2 - pad;
  const at = (hr: number): [number, number] => [pad + (hr / 24) * (w - 2 * pad), mid + amp * Math.cos((hr / 24) * Math.PI * 2)];
  const seg = (a: number, b: number) => {
    let d = '';
    for (let i = 0; i <= 24; i++) { const [x, y] = at(a + ((b - a) * i) / 24); d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }
    return d;
  };
  const [x, y] = at(hour), day = hour > 6 && hour < 18, r = big ? 9 : 3.6;
  return (
    <svg class={`daycurve ${big ? 'big' : ''}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path class="hz" d={`M${pad} ${mid}H${w - pad}`} />
      <path class="day" d={seg(6, 18)} />
      <path class="night" d={seg(0, 6)} /><path class="night" d={seg(18, 24)} />
      {day ? <circle class="sun" cx={x} cy={y} r={r} />
        : <path class="moon" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${r / 8})`} d="M3.2-8.4A9 9 0 1 0 8.6 3.6 7.2 7.2 0 0 1 3.2-8.4z" />}
    </svg>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly { v: T; text: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.v} role="radio" aria-checked={o.v === value} onClick={() => onChange(o.v)}>{o.text}</button>)}
    </div>
  );
}

export function Fact({ label, children }: { label: string; children: ComponentChildren }) {
  return <div class="fact"><dt>{label}</dt><dd>{children}</dd></div>;
}
export function Empty({ title, children }: { title: string; children?: ComponentChildren }) {
  return <div class="empty"><h2>{title}</h2>{children}</div>;
}
