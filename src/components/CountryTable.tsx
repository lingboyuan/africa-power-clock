import { useMemo, useState } from 'react';
import { download, rankingsCsv } from '../lib/csv';
import { compact, compactSigned, integer, percent, trajectoryLabel } from '../lib/formatting';
import type { CountryView } from '../lib/model';

type SortKey = 'rank' | 'name' | 'population' | 'rate' | 'deficit' | 'annualChange';

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: 'rank', label: 'Rank', numeric: true },
  { key: 'name', label: 'Country', numeric: false },
  { key: 'population', label: 'Population', numeric: true },
  { key: 'rate', label: 'Access rate', numeric: true },
  { key: 'deficit', label: 'Without electricity', numeric: true },
  { key: 'annualChange', label: 'Change per year', numeric: true },
];
const SHORT_LIST = 10;

/** "cote divoire" should find Côte d’Ivoire. */
const normalise = (text: string) => text.normalize('NFD').replace(/[^\p{L}\p{N}\s]/gu, '').toLowerCase();

export function sortViews(views: CountryView[], key: SortKey, ascending: boolean): CountryView[] {
  const value = (v: CountryView): number | string => (key === 'name' ? v.country.name : key === 'rank' ? v.rank! : v[key]);
  return [...views].sort((a, b) => {
    // Countries without data stay at the end, whichever way the column is sorted.
    if (a.rank === null || b.rank === null) return Number(a.rank === null) - Number(b.rank === null);
    const [x, y] = [value(a), value(b)];
    const order = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
    return (ascending ? order : -order) || a.rank - b.rank;
  });
}

interface Props {
  views: CountryView[];
  now: number;
  selected: string | null;
  onSelect: (iso3: string) => void;
}

export function CountryTable({ views, now, selected, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: 'deficit', ascending: false });

  const regions = useMemo(() => [...new Set(views.map((v) => v.country.region))].sort(), [views]);
  const needle = normalise(query.trim());
  const matches = sortViews(
    views.filter((v) => (!region || v.country.region === region) && (!needle || normalise(v.country.name).includes(needle) || v.country.iso3.toLowerCase() === needle)),
    sort.key,
    sort.ascending,
  );
  const shown = expanded || needle || region ? matches : matches.slice(0, SHORT_LIST);

  const choose = (key: SortKey, numeric: boolean) =>
    setSort((s) => (s.key === key ? { key, ascending: !s.ascending } : { key, ascending: !numeric || key === 'rank' }));

  return (
    <section id="countries" className="section wrap" aria-labelledby="countries-title">
      <div className="section-head">
        <h2 id="countries-title">Electricity access across Africa</h2>
        <p className="lead">
          All 54 countries, ranked by how many people are estimated to live without electricity today. Select a country to open it on the map.
        </p>
      </div>

      <div className="table-tools">
        <label className="field">
          <span>Find a country</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <label className="field">
          <span>Region</span>
          <select value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">All regions</option>
            {regions.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="field sort-field">
          <span>Sort by</span>
          <select
            value={`${sort.key}:${sort.ascending}`}
            onChange={(e) => {
              const [key, ascending] = e.target.value.split(':');
              setSort({ key: key as SortKey, ascending: ascending === 'true' });
            }}
          >
            <option value="deficit:false">Largest deficit</option>
            <option value="rate:true">Lowest access</option>
            <option value="annualChange:false">Rising fastest</option>
            <option value="annualChange:true">Falling fastest</option>
            <option value="population:false">Population</option>
            <option value="name:true">Name</option>
          </select>
        </label>
        <button type="button" className="button" onClick={() => download(`africa-power-clock-${new Date(now).toISOString().slice(0, 10)}.csv`, rankingsCsv(views, now))}>
          Download CSV
        </button>
      </div>

      {matches.length === 0 ? (
        <p className="message">
          No country matches “{query}”{region && ` in ${region}`}.{' '}
          <button type="button" className="text-button" onClick={() => { setQuery(''); setRegion(''); }}>Clear filters</button>
        </p>
      ) : (
        <table className="countries">
          <caption className="sr-only">Estimated electricity access by country, sortable by column</caption>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className={c.numeric ? 'numeric' : ''} aria-sort={sort.key === c.key ? (sort.ascending ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" onClick={() => choose(c.key, c.numeric)}>
                    {c.label}
                    <span aria-hidden="true" className="sort-mark">{sort.key === c.key ? (sort.ascending ? '↑' : '↓') : ''}</span>
                  </button>
                </th>
              ))}
              <th scope="col"><span className="head">Direction</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((v) => {
              const trend = trajectoryLabel[v.trajectory];
              const none = v.rank === null;
              return (
                <tr key={v.country.iso3} className={selected === v.country.iso3 ? 'is-selected' : undefined}>
                  <td className="numeric cell-rank">{v.rank ?? ''}</td>
                  <th scope="row" className="cell-name">
                    <button type="button" onClick={() => onSelect(v.country.iso3)}>{v.country.name}</button>
                  </th>
                  <td className="numeric cell-population" data-label="Population">{none ? '' : compact(v.population)}</td>
                  <td className="numeric cell-rate" data-label="Access rate">
                    {none ? 'No data' : (
                      <span className="rate">
                        <i aria-hidden="true"><b style={{ width: `${v.rate * 100}%` }} /></i>
                        {percent(v.rate)}
                      </span>
                    )}
                  </td>
                  <td className="numeric cell-deficit" data-label="Without electricity">{none ? '' : integer(v.deficit)}</td>
                  <td className="numeric cell-change" data-label="Change per year">{none ? '' : compactSigned(v.annualChange)}</td>
                  <td className={`cell-direction tone-${trend.tone}`}>{none ? 'No data' : <><span aria-hidden="true">{trend.symbol} </span>{trend.text}</>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <div className="table-foot">
        {!needle && !region && matches.length > SHORT_LIST && (
          <button type="button" className="button" aria-expanded={expanded} onClick={() => setExpanded((e) => !e)}>
            {expanded ? `Show the first ${SHORT_LIST}` : `Show all ${matches.length} countries`}
          </button>
        )}
        <p className="note">
          Modelled estimates, recalculated every minute from published data. “Broadly steady” means a change smaller than 0.05% of the population a year.
        </p>
      </div>
    </section>
  );
}
