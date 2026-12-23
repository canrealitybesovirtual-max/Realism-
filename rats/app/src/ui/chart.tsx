/** One quiet line chart, used for weight and maze times. Pointer, touch and arrow keys all read values off it. */
import { useEffect, useRef, useState } from 'preact/hooks';

export interface Pt {
  x: number;
  y: number;
}
export interface LineProps {
  points: readonly Pt[];
  height: number;
  label: string;
  fx(x: number): string;
  fy(y: number): string;
  /** Longer reading for the tooltip. */
  tip(i: number): { value: string; note: string };
  refLine?: { y: number; text: string } | undefined;
  /** Show every point (few, separate measurements) instead of only the last. */
  dots?: boolean;
  xTicks: readonly number[];
  zero?: boolean;
}

function niceTicks(lo: number, hi: number, want = 4): number[] {
  const raw = (hi - lo || 1) / want,
    mag = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

export function LineChart(p: LineProps) {
  const box = useRef<HTMLDivElement>(null),
    [w, setW] = useState(0),
    [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current!,
      ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const n = p.points.length,
    L = 52,
    R = 18,
    T = 14,
    B = 28,
    H = p.height;
  const xs = p.points.map(q => q.x),
    ys = p.points.map(q => q.y);
  const lo = p.zero ? 0 : Math.min(...ys, p.refLine?.y ?? Infinity) * 0.9,
    hi = Math.max(...ys, p.refLine?.y ?? -Infinity) * 1.04;
  const ticks = niceTicks(lo, hi),
    y0 = ticks[0]!,
    y1 = ticks[ticks.length - 1]!;
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs, x0 + 1e-6);
  const X = (x: number) => L + ((x - x0) / (x1 - x0)) * (w - L - R),
    Y = (y: number) => H - B - ((y - y0) / (y1 - y0 || 1)) * (H - T - B);
  const line = p.points.map((q, i) => `${i ? 'L' : 'M'}${X(q.x).toFixed(1)} ${Y(q.y).toFixed(1)}`).join('');
  const read = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect(),
      px = ((e.clientX - r.left) / r.width) * w;
    let best = 0,
      d = Infinity;
    for (let i = 0; i < n; i++) {
      const k = Math.abs(X(xs[i]!) - px);
      if (k < d) {
        d = k;
        best = i;
      }
    }
    setAt(best);
  };
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    setAt(Math.max(0, Math.min(n - 1, (at ?? n - 1) + step)));
  };
  const i = at !== null && at < n ? at : null,
    last = n - 1,
    tip = i === null ? null : p.tip(i);
  return (
    <div
      class="chart"
      ref={box}
      style={{ height: `${H}px` }}
      tabIndex={0}
      role="img"
      aria-label={p.label}
      onPointerMove={read}
      onPointerDown={read}
      onPointerLeave={() => setAt(null)}
      onKeyDown={key}
      onBlur={() => setAt(null)}
    >
      {w > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
          {ticks.map(t => (
            <g key={t}>
              <path class="grid-l" d={`M${L} ${Y(t)}H${w - R}`} />
              <text x={L - 9} y={Y(t) + 4.5} text-anchor="end">
                {p.fy(t)}
              </text>
            </g>
          ))}
          {p.xTicks
            .filter(t => t >= x0 && t <= x1)
            .map(t => (
              <text key={t} x={X(t)} y={H - 7} text-anchor="middle">
                {p.fx(t)}
              </text>
            ))}
          {p.refLine && (
            <g>
              <path class="ref" d={`M${L} ${Y(p.refLine.y)}H${w - R}`} />
              <text x={w - R} y={Y(p.refLine.y) - 7} text-anchor="end">
                {p.refLine.text}
              </text>
            </g>
          )}
          {n > 1 && <path class="ln" d={line} />}
          {i !== null && <path class="cross" d={`M${X(xs[i]!)} ${T}V${H - B}`} />}
          {p.points.map(
            (q, k) =>
              (p.dots || k === last || k === i) && <circle key={k} class="pt" cx={X(q.x)} cy={Y(q.y)} r={k === i || k === last ? 5 : 4} />,
          )}
        </svg>
      )}
      {tip && (
        <div class="tip" style={{ left: `${Math.max(66, Math.min(w - 66, X(xs[i!]!)))}px`, top: `${Math.max(0, Y(ys[i!]!) - 66)}px` }}>
          <b>{tip.value}</b>
          <span>{tip.note}</span>
        </div>
      )}
    </div>
  );
}
