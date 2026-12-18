import { geoAzimuthalEqualArea, geoPath } from 'd3-geo';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { compactSigned, integer, percent, trajectoryLabel } from '../lib/formatting';
import { colorFor, type Layer } from '../lib/layers';
import type { CountryView } from '../lib/model';
import { asset } from '../site.config';

type AfricaTopology = Topology<{ africa: GeometryCollection }>;

const WIDTH = 640;
const HEIGHT = 584;
/** Too small to see or tap at this scale, so they get a marker at their true position. */
const ISLANDS = new Set(['CPV', 'STP', 'COM', 'SYC', 'MUS']);

interface Shape {
  iso3: string;
  d: string;
  x: number;
  y: number;
  area: number;
}

function project(topology: AfricaTopology): Shape[] {
  const collection = feature(topology, topology.objects.africa);
  const projection = geoAzimuthalEqualArea().rotate([-18, -1]).fitExtent([[12, 8], [WIDTH - 14, HEIGHT - 8]], collection);
  const path = geoPath(projection).digits(1);
  return collection.features.map((f) => {
    const [x, y] = path.centroid(f);
    return { iso3: String(f.id), d: path(f) ?? '', x, y, area: path.area(f) };
  });
}

interface Props {
  views: CountryView[];
  layer: Layer;
  selected: string | null;
  onSelect: (iso3: string | null) => void;
}

export default function AfricaMap({ views, layer, selected, onSelect }: Props) {
  const [topology, setTopology] = useState<AfricaTopology | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<{ iso3: string; x: number; y: number } | null>(null);
  const [cursor, setCursor] = useState('NGA');
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch(asset('maps/africa.topo.json'))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((t: AfricaTopology) => active && setTopology(t))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const shapes = useMemo(() => (topology ? project(topology) : []), [topology]);
  const byIso = useMemo(() => new Map(views.map((v) => [v.country.iso3, v])), [views]);
  const focusIso = selected ?? cursor;

  if (failed) {
    return <p className="message">The map could not be loaded. Choose a country from the list instead, or reload the page to try again.</p>;
  }

  const point = (iso3: string) => (event: PointerEvent) => {
    const bounds = frame.current!.getBoundingClientRect();
    setHover({ iso3, x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  };

  const showFor = (iso3: string) => {
    const shape = shapes.find((s) => s.iso3 === iso3);
    const bounds = frame.current?.getBoundingClientRect();
    if (shape && bounds) setHover({ iso3, x: (shape.x / WIDTH) * bounds.width, y: (shape.y / HEIGHT) * bounds.height });
  };

  /** Arrow keys move to the nearest country in that direction. Enter selects it. */
  const navigate = (event: KeyboardEvent, iso3: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(iso3);
      return;
    }
    if (event.key === 'Escape') {
      setHover(null);
      return;
    }
    const vector = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key];
    const from = shapes.find((s) => s.iso3 === iso3);
    if (!vector || !from) return;
    event.preventDefault();
    let best: { iso3: string; cost: number } | null = null;
    for (const s of shapes) {
      if (s.iso3 === iso3 || !byIso.has(s.iso3)) continue;
      const along = (s.x - from.x) * vector[0]! + (s.y - from.y) * vector[1]!;
      const across = Math.abs((s.x - from.x) * vector[1]!) + Math.abs((s.y - from.y) * vector[0]!);
      const cost = along + across * 2;
      if (along > 2 && (!best || cost < best.cost)) best = { iso3: s.iso3, cost };
    }
    if (best) {
      setCursor(best.iso3);
      showFor(best.iso3);
      frame.current?.querySelector<SVGElement>(`[data-iso="${best.iso3}"]`)?.focus();
    }
  };

  const label = (view: CountryView) =>
    view.rank === null
      ? `${view.country.name}: no data`
      : `${view.country.name}: ${integer(view.deficit)} people without electricity, ${percent(view.rate)} with access`;

  const interactive = (iso3: string, view: CountryView) => ({
    'data-iso': iso3,
    role: 'button',
    tabIndex: focusIso === iso3 ? 0 : -1,
    'aria-label': label(view),
    'aria-pressed': selected === iso3,
    onClick: () => {
      setCursor(iso3);
      onSelect(iso3);
    },
    onKeyDown: (event: KeyboardEvent) => navigate(event, iso3),
    onFocus: () => showFor(iso3),
    onBlur: () => setHover(null),
    onPointerMove: point(iso3),
    onPointerLeave: () => setHover(null),
  });

  const hovered = hover ? byIso.get(hover.iso3) : undefined;
  const outline = shapes.find((s) => s.iso3 === (hover?.iso3 ?? selected) && !ISLANDS.has(s.iso3));

  return (
    <div className="map" ref={frame}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="group"
        aria-label={`Map of Africa coloured by ${layer.legendTitle.toLowerCase()}. Use the arrow keys to move between countries and Enter to open one.`}
      >
        <defs>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" fill="#EEEDE9" />
            <line x1="0" y1="0" x2="0" y2="5" stroke="#B9B8B3" strokeWidth="1.5" />
          </pattern>
        </defs>
        {shapes.map((s) => {
          const view = byIso.get(s.iso3);
          if (!view) {
            return (
              <path key={s.iso3} d={s.d} fill="url(#hatch)" className="country">
                <title>Western Sahara: disputed territory with no separate World Bank series</title>
              </path>
            );
          }
          if (ISLANDS.has(s.iso3)) return <path key={s.iso3} d={s.d} fill={colorFor(layer, view)} />;
          return <path key={s.iso3} d={s.d} fill={colorFor(layer, view)} className="country" {...interactive(s.iso3, view)} />;
        })}
        {shapes.filter((s) => ISLANDS.has(s.iso3)).map((s) => {
          const view = byIso.get(s.iso3);
          if (!view) return null;
          return (
            <g key={s.iso3} className={`island${selected === s.iso3 ? ' is-selected' : ''}`} {...interactive(s.iso3, view)}>
              <circle cx={s.x} cy={s.y} r={17} fill="transparent" />
              <circle cx={s.x} cy={s.y} r={7.5} fill={colorFor(layer, view)} className="island-dot" />
            </g>
          );
        })}
        {outline && (
          <>
            <path d={outline.d} className="country-halo" />
            <path d={outline.d} className="country-outline" />
          </>
        )}
        {layer.id === 'change' && shapes.map((s) => {
          const view = byIso.get(s.iso3);
          // Arrows repeat the colour's message for readers who cannot separate red from green.
          if (!view || view.rank === null || Math.abs(view.annualChange) < 10e3 || s.area < 260) return null;
          const up = view.annualChange > 0;
          const strong = Math.abs(view.annualChange) >= 500e3;
          return (
            <path
              key={s.iso3}
              d={up ? 'M0,-5L5,4H-5Z' : 'M0,5L5,-4H-5Z'}
              transform={`translate(${s.x},${s.y})`}
              fill={strong ? '#FFFFFF' : '#121212'}
              className="map-arrow"
            />
          );
        })}
      </svg>

      {hover && hovered && (
        <div
          className="tooltip map-tooltip"
          style={{
            left: hover.x,
            top: hover.y,
            transform: `translate(${hover.x > (frame.current?.clientWidth ?? 0) / 2 ? 'calc(-100% - 14px)' : '14px'}, ${hover.y > (frame.current?.clientHeight ?? 0) / 2 ? '-100%' : '0'})`,
          }}
        >
          <span className="tooltip-title">{hovered.country.name}</span>
          {hovered.rank === null ? (
            <span className="tooltip-note">No published access data</span>
          ) : (
            <>
              <dl>
                <div><dt>Without electricity</dt><dd>{integer(hovered.deficit)}</dd></div>
                <div><dt>Population</dt><dd>{integer(hovered.population)}</dd></div>
                <div><dt>Access rate</dt><dd>{percent(hovered.rate)}</dd></div>
                <div><dt>Change per year</dt><dd>{compactSigned(hovered.annualChange)}</dd></div>
              </dl>
              <span className={`tooltip-trend tone-${trajectoryLabel[hovered.trajectory].tone}`}>
                {trajectoryLabel[hovered.trajectory].symbol} {trajectoryLabel[hovered.trajectory].text}
              </span>
              <span className="tooltip-note">Modelled from data to {hovered.country.baseYear}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
