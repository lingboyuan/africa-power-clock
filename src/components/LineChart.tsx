import { scaleLinear } from 'd3-scale';
import { area, line } from 'd3-shape';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface ChartPoint {
  /** Fractional model year. 2024 is 1 July 2024, 2030.5 is the end of 2030. */
  x: number;
  y: number | null;
  published: boolean;
}

export interface ChartSeries {
  id: string;
  name: string;
  color: string;
  points: ChartPoint[];
  width?: number;
}

interface Props {
  series: ChartSeries[];
  height: number;
  /** One sentence saying what the chart shows, for people who cannot see it. */
  description: string;
  formatY: (value: number) => string;
  formatValue?: (value: number) => string;
  labelX?: (x: number) => string;
  maxY?: number;
  yTitle?: string;
  /** Shade between the first and second series. */
  shadeBetween?: boolean;
  /** Mark where published data ends. */
  boundary?: { x: number; label: string };
  compact?: boolean;
  /** Print each line's last value at its end. */
  endLabels?: boolean;
}

const defined = (p: ChartPoint): p is ChartPoint & { y: number } => p.y !== null && Number.isFinite(p.y);

export function LineChart({
  series, height, description, formatY, formatValue = formatY, labelX = (x) => String(Math.round(x)), maxY, yTitle,
  shadeBetween = false, boundary, compact = false, endLabels = false,
}: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const tipId = useId();

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const all = series.flatMap((s) => s.points.filter(defined));
  const xs = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
  if (xs.length === 0) return <p className="note">No published data for this selection.</p>;

  const margin = compact ? { top: 10, right: 12, bottom: 24, left: 46 } : { top: 28, right: 20, bottom: 34, left: 52 };
  const x = scaleLinear([xs[0]!, xs[xs.length - 1]!], [margin.left, Math.max(width - margin.right, margin.left + 1)]);
  const y = scaleLinear([0, maxY ?? Math.max(1, ...all.map((p) => p.y!))], [height - margin.bottom, margin.top]);
  if (maxY === undefined) y.nice(compact ? 3 : 5);

  const path = line<ChartPoint>().defined(defined).x((p) => x(p.x)).y((p) => y(p.y!));
  const span = xs[xs.length - 1]! - xs[0]!;
  const yearStep = compact || width < 480 ? (span > 14 ? 10 : 5) : span > 14 ? 5 : span > 6 ? 2 : 1;
  const firstTick = Math.ceil(xs[0]! / yearStep) * yearStep;
  const xTicks = Array.from({ length: Math.floor((xs[xs.length - 1]! - firstTick) / yearStep) + 1 }, (_, i) => firstTick + i * yearStep);
  const yTicks = y.ticks(compact ? 3 : 5);

  const at = active === null ? null : xs[active]!;
  const readings = at === null ? [] : series.flatMap((s) => {
    const point = s.points.find((p) => p.x === at);
    return point && defined(point) ? [{ series: s, point }] : [];
  });

  const track = (event: PointerEvent) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const target = x.invert(event.clientX - bounds.left);
    setActive(xs.reduce((best, value, i) => (Math.abs(value - target) < Math.abs(xs[best]! - target) ? i : best), 0));
  };
  const step = (event: KeyboardEvent) => {
    const last = xs.length - 1;
    const next: Record<string, number> = { ArrowLeft: (active ?? last + 1) - 1, ArrowRight: (active ?? -1) + 1, Home: 0, End: last };
    if (event.key === 'Escape') return setActive(null);
    if (!(event.key in next)) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, next[event.key]!)));
  };

  const tipOnLeft = at !== null && x(at) > width * 0.6;

  return (
    <div
      ref={frame}
      className="chart"
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${description} Use the left and right arrow keys to read values.`}
      aria-describedby={active === null ? undefined : tipId}
      onPointerMove={track}
      onPointerDown={track}
      onPointerLeave={() => setActive(null)}
      onKeyDown={step}
      onBlur={() => setActive(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {yTitle && !compact && <text x={0} y={12} className="axis-title">{yTitle}</text>}
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={margin.left} x2={width - margin.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'baseline' : 'gridline'} />
              <text x={margin.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tick">{formatY(t)}</text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t} x={x(t)} y={height - margin.bottom + 20} textAnchor="middle" className="tick">{t}</text>
          ))}
          {boundary && boundary.x > xs[0]! && (
            <g>
              <line x1={x(boundary.x)} x2={x(boundary.x)} y1={margin.top} y2={height - margin.bottom} className="boundary" />
              {!compact && (
                <text x={x(boundary.x) - 7} y={margin.top + 4} textAnchor="end" className="tick">{boundary.label}</text>
              )}
            </g>
          )}
          {shadeBetween && series.length > 1 && (
            <path
              className="shade"
              d={area<ChartPoint>()
                .defined((p) => defined(p) && series[1]!.points.some((q) => q.x === p.x && defined(q)))
                .x((p) => x(p.x))
                .y0((p) => y(series[1]!.points.find((q) => q.x === p.x)!.y!))
                .y1((p) => y(p.y!))(series[0]!.points) ?? ''}
            />
          )}
          {series.map((s) => {
            const known = s.points.filter((p) => p.published);
            const lastKnown = known.filter(defined).at(-1);
            const modelled = s.points.filter((p) => !p.published);
            return (
              <g key={s.id} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.25} strokeLinejoin="round" strokeLinecap="round">
                <path d={path(known) ?? ''} />
                {modelled.length > 0 && <path d={path(lastKnown ? [lastKnown, ...modelled] : modelled) ?? ''} strokeDasharray="1 5.5" />}
              </g>
            );
          })}
          {endLabels && at === null && series.map((s) => {
            const end = s.points.filter(defined).at(-1);
            return end && end.y > 0 && (
              <text key={s.id} x={x(end.x)} y={y(end.y) - 11} textAnchor="end" className="end-label">{formatY(end.y)}</text>
            );
          })}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={margin.top} y2={height - margin.bottom} className="crosshair" />}
          {readings.map(({ series: s, point }) => (
            <circle key={s.id} cx={x(point.x)} cy={y(point.y!)} r={4.5} fill={s.color} className="marker" />
          ))}
        </svg>
      )}
      {at !== null && readings.length > 0 && (
        <div
          id={tipId}
          className="tooltip"
          role="status"
          style={tipOnLeft ? { right: width - x(at) + 14, top: margin.top } : { left: x(at) + 14, top: margin.top }}
        >
          <span className="tooltip-title">{labelX(at)}</span>
          {readings.map(({ series: s, point }) => (
            <span key={s.id} className="tooltip-row">
              <i style={{ background: s.color }} />
              <b>{formatValue(point.y!)}</b>
              <span>{s.name}</span>
            </span>
          ))}
          <span className="tooltip-note">{readings.every((r) => r.point.published) ? 'Published estimate' : 'Modelled projection'}</span>
        </div>
      )}
    </div>
  );
}

export function Legend({ series, showKinds = true }: { series: ChartSeries[]; showKinds?: boolean }) {
  return (
    <ul className="legend">
      {series.length > 1 && series.map((s) => (
        <li key={s.id}><i className="key-line" style={{ borderColor: s.color }} />{s.name}</li>
      ))}
      {showKinds && (
        <>
          <li><i className="key-line key-grey" />Published estimate</li>
          <li><i className="key-line key-grey key-dotted" />Modelled projection</li>
        </>
      )}
    </ul>
  );
}
