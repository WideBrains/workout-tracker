// Tiny hand-rolled SVG charts. No dependencies, colours come from tokens.
import { useState } from 'react';
import { formatDate, parseISODate } from '../domain/dates';

const W = 340;
const PAD = { l: 36, r: 8, t: 10, b: 22 };

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

const shortNum = (n: number) => (Math.abs(n) >= 10000 ? `${Math.round(n / 1000)}k` : Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n * 10) / 10));

export interface LinePoint {
  date: string;
  y: number;
  marker?: boolean;
}

/** Time-scaled line chart. `series[0]` is drawn as dots + line, optional `overlay` as a smooth line. */
export function LineChart(props: { points: LinePoint[]; overlay?: LinePoint[]; height?: number; unit?: string; dotsOnly?: boolean; label: string }) {
  const { points, overlay = [], height = 180, unit = '', dotsOnly } = props;
  const [sel, setSel] = useState<number | null>(null);
  if (points.length === 0) return <p className="small muted">No data yet.</p>;
  const all = [...points, ...overlay];
  const ticks = niceTicks(Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const t = (d: string) => parseISODate(d).getTime();
  const tMin = Math.min(...all.map((p) => t(p.date)));
  const tMax = Math.max(...all.map((p) => t(p.date)));
  const x = (d: string) => PAD.l + (tMax === tMin ? (W - PAD.l - PAD.r) / 2 : ((t(d) - tMin) / (tMax - tMin)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - (v - yMin) / (yMax - yMin || 1)) * (height - PAD.t - PAD.b);
  const path = (ps: LinePoint[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const selected = sel !== null ? points[sel] : null;

  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={props.label}>
        {ticks.map((v) => (
          <g key={v}>
            <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">
              {shortNum(v)}
            </text>
          </g>
        ))}
        <text x={PAD.l} y={height - 4}>
          {formatDate(points[0].date, { day: 'numeric', month: 'short' })}
        </text>
        <text x={W - PAD.r} y={height - 4} textAnchor="end">
          {formatDate(all.reduce((a, p) => (p.date > a ? p.date : a), points[0].date), { day: 'numeric', month: 'short' })}
        </text>
        {overlay.length > 1 && <path d={path(overlay)} fill="none" stroke="var(--chart-1)" strokeWidth={2.5} strokeLinejoin="round" />}
        {!dotsOnly && points.length > 1 && <path d={path(points)} fill="none" stroke={overlay.length ? 'var(--chart-2)' : 'var(--chart-1)'} strokeWidth={overlay.length ? 1 : 2} strokeLinejoin="round" />}
        {points.map((p, i) => (
          <g key={i} onClick={() => setSel(i === sel ? null : i)}>
            <circle cx={x(p.date)} cy={y(p.y)} r={14} fill="transparent" />
            {p.marker ? (
              <circle cx={x(p.date)} cy={y(p.y)} r={5} fill="var(--chart-3)" stroke="var(--surface)" strokeWidth={1.5} />
            ) : (
              <circle cx={x(p.date)} cy={y(p.y)} r={overlay.length ? 2 : 3} fill={overlay.length ? 'var(--chart-2)' : 'var(--chart-1)'} />
            )}
            {i === sel && <circle cx={x(p.date)} cy={y(p.y)} r={8} fill="none" stroke="var(--text)" strokeWidth={1.5} />}
          </g>
        ))}
      </svg>
      <p className="xs muted" style={{ minHeight: '1.4em' }}>
        {selected ? `${formatDate(selected.date)}: ${shortNum(selected.y)}${unit}${selected.marker ? ' · PR' : ''}` : 'Tap a point for details.'}
      </p>
    </div>
  );
}

/** Simple vertical bars, one per bucket. */
export function BarChart(props: { bars: { label: string; value: number }[]; height?: number; unit?: string; label: string; highlightLast?: boolean }) {
  const { bars, height = 150, unit = '' } = props;
  const ticks = niceTicks(0, Math.max(1, ...bars.map((b) => b.value)), 3);
  const yMax = ticks[ticks.length - 1];
  const innerW = W - PAD.l - PAD.r;
  const bw = innerW / bars.length;
  const y = (v: number) => PAD.t + (1 - v / yMax) * (height - PAD.t - PAD.b);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={props.label}>
      {ticks.map((v) => (
        <g key={v}>
          <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
          <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">
            {shortNum(v)}
          </text>
        </g>
      ))}
      {bars.map((b, i) => {
        const h = y(0) - y(b.value);
        const last = props.highlightLast !== false && i === bars.length - 1;
        return (
          <g key={i}>
            <rect x={PAD.l + i * bw + bw * 0.18} y={y(b.value)} width={bw * 0.64} height={Math.max(0, h)} rx={3} fill={last ? 'var(--chart-1)' : 'var(--chart-2)'}>
              <title>
                {b.label}: {b.value}
                {unit}
              </title>
            </rect>
            <text x={PAD.l + i * bw + bw / 2} y={height - 6} textAnchor="middle">
              {b.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Horizontal bar with a shaded target range. */
export function TargetBar(props: { value: number; min: number; max: number }) {
  const scale = Math.max(props.max * 1.25, props.value, 1);
  const pct = (v: number) => `${(v / scale) * 100}%`;
  return (
    <div className="bar-track" aria-hidden="true">
      <div className="bar-target" style={{ left: pct(props.min), width: `calc(${pct(props.max)} - ${pct(props.min)})` }} />
      <div className="bar-fill" style={{ width: pct(props.value), opacity: props.value < props.min ? 0.6 : 1 }} />
    </div>
  );
}
