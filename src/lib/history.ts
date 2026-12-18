/** Joins published history to modelled projections for the charts. */
import type { ChartPoint } from '../components/LineChart';
import { hasData, targetDeadline, totalAtPosition, yearPosition, type State } from './model';
import type { Country, HistoricalFile } from './types';

export type Metric = 'without' | 'rate' | 'with' | 'population';

const pick = (s: State, metric: Metric): number =>
  metric === 'without' ? s.deficit : metric === 'with' ? s.electrified : metric === 'population' ? s.population : s.population > 0 ? (100 * s.electrified) / s.population : 0;

function publishedValue(historical: HistoricalFile, iso3: string | null, metric: Metric, i: number): number | null {
  if (iso3 === null) {
    const a = historical.africa;
    return (metric === 'without' ? a.withoutAccess : metric === 'with' ? a.withAccess : metric === 'rate' ? a.accessRate : a.population)[i] ?? (metric === 'population' ? a.populationAllCountries[i] ?? null : null);
  }
  const series = historical.countries[iso3];
  const population = series?.population[i] ?? null;
  const rate = series?.accessRate[i] ?? null;
  if (metric === 'population') return population;
  if (metric === 'rate') return rate;
  if (population === null || rate === null) return null;
  return metric === 'with' ? (population * rate) / 100 : population * (1 - rate / 100);
}

/** Published points to the last published year, then modelled points to the end of the target year. */
export function buildSeries(historical: HistoricalFile, countries: Country[], iso3: string | null, metric: Metric): ChartPoint[] {
  const scope = (iso3 ? countries.filter((c) => c.iso3 === iso3) : countries).filter(hasData);
  if (scope.length === 0) return [];
  // Population is usually published a year ahead of access rates.
  const lastPublished = Math.max(...scope.map((c) => (metric === 'population' ? c.populationYear! : c.baseYear!)));
  const points: ChartPoint[] = historical.years.flatMap((x, i) =>
    x <= lastPublished ? [{ x, y: publishedValue(historical, iso3, metric, i), published: true }] : [],
  );
  const end = yearPosition(targetDeadline());
  for (let x = lastPublished + 1; x < end; x += 1) points.push({ x, y: pick(totalAtPosition(scope, x), metric), published: false });
  points.push({ x: end, y: pick(totalAtPosition(scope, end), metric), published: false });
  return points;
}

/** 2024 is a mid-year value; the last projected point is the end of the target year. */
export const positionLabel = (x: number): string => (Number.isInteger(x) ? `Mid-${x}` : `End of ${Math.floor(x)}`);
