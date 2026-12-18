import { useMemo, useState } from 'react';
import { axisNumber, compact, integer } from '../lib/formatting';
import { buildSeries, positionLabel, type Metric } from '../lib/history';
import type { Country, HistoricalFile, Metadata } from '../lib/types';
import { CountrySelect, Segmented } from './Controls';
import { Legend, LineChart, type ChartSeries } from './LineChart';

const VIEWS = [
  { value: 'without', label: 'Without electricity' },
  { value: 'rate', label: 'Access rate' },
  { value: 'with', label: 'With electricity' },
  { value: 'compare', label: 'Population and access' },
] as const;
type View = (typeof VIEWS)[number]['value'];

const INK = '#121212';
const AMBER = '#B87A00';

interface Props {
  countries: Country[];
  historical: HistoricalFile | null;
  metadata: Metadata;
  selected: string | null;
  onSelect: (iso3: string | null) => void;
}

export function HistoricalChart({ countries, historical, metadata, selected, onSelect }: Props) {
  const [view, setView] = useState<View>('without');
  const country = countries.find((c) => c.iso3 === selected);
  const place = country?.name ?? 'Africa';

  const series = useMemo<ChartSeries[]>(() => {
    if (!historical) return [];
    const make = (metric: Metric, name: string, color: string): ChartSeries => ({
      id: metric, name, color, points: buildSeries(historical, countries, selected, metric),
    });
    if (view === 'without') return [make('without', 'without electricity', INK)];
    if (view === 'with') return [make('with', 'with electricity', AMBER)];
    if (view === 'rate') return [make('rate', 'of population with electricity', AMBER)];
    return [make('population', 'Total population', INK), make('with', 'Population with electricity', AMBER)];
  }, [historical, countries, selected, view]);

  const published = (metric: Metric) =>
    historical ? buildSeries(historical, countries, selected, metric).filter((p) => p.published && p.y !== null) : [];
  const rate = published('rate');
  const without = published('without');
  const first = { rate: rate[0], without: without[0] };
  const last = { rate: rate.at(-1), without: without.at(-1) };
  const isRate = view === 'rate';
  const format = isRate ? (v: number) => `${v.toFixed(1)}%` : integer;

  const firstCount = historical?.africa.countries[0] ?? null;
  const partial = !selected && firstCount !== null && firstCount < metadata.quality.countriesExpected ? firstCount : null;

  // Early continental totals leave out countries whose first access rate came later.
  const gaps = metadata.quality.missingYears;
  const gapEnd = Math.max(0, ...gaps.flatMap((g) => g.yearsWithoutAccessRate));

  return (
    <section id="history" className="section wrap" aria-labelledby="history-title">
      <div className="section-head">
        <h2 id="history-title">How far have we come?</h2>
        {first.rate && last.rate && first.without && last.without && (
          <p className="lead">
            In {place}, the share of people with electricity went from {first.rate.y!.toFixed(0)}% in {first.rate.x} to {last.rate.y!.toFixed(0)}% in{' '}
            {last.rate.x}. The number without it {last.without.y! > first.without.y! ? 'still rose' : 'fell'}, from {compact(first.without.y!)}
            {partial && ` in the ${partial} countries with data`} to {compact(last.without.y!)}.
          </p>
        )}
      </div>

      {!historical ? (
        <p className="message">The historical data could not be loaded. Reload the page to try again. The live counters are not affected.</p>
      ) : (
        <>
          <div className="chart-tools">
            <Segmented label="Measure" options={VIEWS} value={view} onChange={setView} />
            <CountrySelect label="Place" countries={countries} value={selected} onChange={onSelect} />
          </div>
          <Legend series={series} />
          <LineChart
            series={series}
            height={420}
            maxY={isRate ? 100 : undefined}
            shadeBetween={view === 'compare'}
            boundary={{ x: country?.baseYear ?? metadata.latestAccessYear, label: 'Access data ends' }}
            description={`${place}: ${VIEWS.find((v) => v.value === view)!.label.toLowerCase()}, 2000 to 2030.`}
            formatY={isRate ? (v) => `${v}%` : axisNumber}
            formatValue={format}
            labelX={positionLabel}
            yTitle={isRate ? 'Share of population' : 'People'}
          />
          <p className="note">
            {view === 'compare' && 'The shaded gap is the population without electricity. '}
            {!selected && gaps.length > 0 &&
              `Totals to ${gapEnd} leave out countries with no published access rate that year: ${gaps.map((g) => `${g.name} (to ${g.yearsWithoutAccessRate.at(-1)})`).join(', ')}. `}
            Some jumps between years reflect a new household survey, not one year of connections. Source: World Bank, World Development
            Indicators (EG.ELC.ACCS.ZS and SP.POP.TOTL). Projections: Africa Power Clock.
          </p>
          <details className="data-table">
            <summary>Show these figures as a table</summary>
            <div className="table-scroll" tabIndex={0} role="region" aria-label={`${place} figures by year`}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    {series.map((s) => <th key={s.id} scope="col" className="numeric">{s.name[0]!.toUpperCase() + s.name.slice(1)}</th>)}
                    <th scope="col">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {series.at(-1)?.points.map((p, i) => (
                    <tr key={p.x}>
                      <th scope="row">{positionLabel(p.x)}</th>
                      {series.map((s) => {
                        const y = s.points[i]?.y;
                        return <td key={s.id} className="numeric">{y === null || y === undefined ? 'Not published' : format(y)}</td>;
                      })}
                      <td>{p.published ? 'Published' : 'Modelled'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
