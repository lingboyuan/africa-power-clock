import { useEffect, useRef } from 'react';
import { useNow } from '../lib/counter';
import { approximate, compact, compactSigned, integer, ordinal, percent, trajectoryLabel } from '../lib/formatting';
import { buildSeries, positionLabel } from '../lib/history';
import { accessRate, stateAt, targetDeadline, type CountryView } from '../lib/model';
import type { Country, HistoricalFile } from '../lib/types';
import { urlFor } from '../lib/url';
import { LineChart } from './LineChart';
import { LiveNumber } from './LiveNumber';
import { CopyLinkButton } from './Share';

interface Props {
  views: CountryView[];
  countries: Country[];
  historical: HistoricalFile | null;
  selected: string | null;
  /** True when the person chose the country here, so focus should follow. */
  moveFocus: boolean;
  onSelect: (iso3: string | null) => void;
  onShowHistory: (iso3: string) => void;
}

export function CountryDetail(props: Props) {
  const view = props.views.find((v) => v.country.iso3 === props.selected);
  return view ? <CountryPanel {...props} view={view} /> : <ContinentPanel views={props.views} onSelect={props.onSelect} />;
}

function ContinentPanel({ views, onSelect }: { views: CountryView[]; onSelect: (iso3: string) => void }) {
  const ranked = views.filter((v) => v.rank !== null).sort((a, b) => a.rank! - b.rank!);
  const top = ranked.slice(0, 10);
  const total = ranked.reduce((sum, v) => sum + v.deficit, 0);
  const share = top.reduce((sum, v) => sum + v.deficit, 0) / total;
  const rising = ranked.filter((v) => v.trajectory === 'worsening').length;
  const largest = top[0]?.deficit ?? 1;
  return (
    <div className="panel">
      <h3>Ten countries hold {Math.round(share * 100)}% of the deficit</h3>
      <p>
        The number of people without electricity is still rising in {rising} of {ranked.length} countries. Choose a country to see its own
        counter, history and 2030 projection.
      </p>
      <ol className="bars">
        {top.map((v) => (
          <li key={v.country.iso3}>
            <button type="button" onClick={() => onSelect(v.country.iso3)}>
              <span>{v.country.name}</span>
              <i style={{ width: `${(100 * v.deficit) / largest}%` }} />
              <b className="num">{compact(v.deficit)}</b>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The share and the number can move in opposite directions. Say so when they do. */
function story(view: CountryView, rateIn2030: number): string {
  const { country, trajectory, rate } = view;
  if (trajectory === 'universal') return `Published data puts ${country.name} at universal access. The model holds it there as the population grows.`;
  if (trajectory === 'worsening' && rateIn2030 > rate + 0.001)
    return 'The share of people with electricity is rising, but the population is growing faster, so the number without it goes up.';
  if (trajectory === 'worsening') return 'Both the share and the number are moving the wrong way: access is not keeping pace with the population.';
  if (trajectory === 'steady') return 'Electricity access is growing at about the same pace as the population.';
  return 'Electricity access is growing faster than the population.';
}

function CountryPanel({ view, views, countries, historical, moveFocus, onSelect, onShowHistory }: Props & { view: CountryView }) {
  const now = useNow();
  const heading = useRef<HTMLHeadingElement>(null);
  const { country } = view;

  useEffect(() => {
    if (moveFocus) heading.current?.focus({ preventScroll: window.innerWidth >= 960 });
  }, [country.iso3, moveFocus]);

  const live = stateAt(country, now);
  const future = stateAt(country, targetDeadline());
  const trend = trajectoryLabel[view.trajectory];
  const ranked = views.filter((v) => v.rank !== null).length;

  return (
    <div className="panel">
      <div className="panel-head">
        <h3 ref={heading} tabIndex={-1}>{country.name}</h3>
        <button type="button" className="text-button" onClick={() => onSelect(null)}>Back to Africa</button>
      </div>
      {!live || !future ? (
        <p>The World Bank has not published an electricity access rate for {country.name}. It is left out of the continental total.</p>
      ) : (
        <>
          <p className="panel-counter">
            <LiveNumber value={live.deficit} />
            <span className="sr-only">About {approximate(live.deficit)}</span> people without electricity
          </p>
          <p className={`panel-trend tone-${trend.tone}`}>
            <span aria-hidden="true">{trend.symbol} </span>
            {trend.text}
            {view.trajectory !== 'universal' && ` by about ${approximate(view.annualChange)} people a year`}
          </p>
          <p>{story(view, accessRate(future))}</p>
          <dl className="facts">
            <div><dt>Population</dt><dd>{integer(live.population)}</dd></div>
            <div><dt>Electricity access rate</dt><dd>{percent(accessRate(live))}</dd></div>
            <div><dt>Annual change in deficit</dt><dd>{compactSigned(view.annualChange)}</dd></div>
            <div><dt>Rank by deficit</dt><dd>{ordinal(view.rank!)} of {ranked}</dd></div>
            <div><dt>Projected deficit, end of 2030</dt><dd>{compact(future.deficit)}</dd></div>
            <div><dt>Latest access data</dt><dd>{country.baseYear}</dd></div>
          </dl>
          {country.status !== 'ok' && (
            <p className="note">
              {country.status === 'constant-rate'
                ? 'Too little recent data to estimate a trend, so the access rate is held at its last published value.'
                : `Only ${country.changesUsed} recent annual changes are published, so this trend is less certain.`}
            </p>
          )}
          {historical && (
            <figure className="panel-chart">
              <figcaption>Access rate, % of population. Dotted line: projection to 2030</figcaption>
              <LineChart
                compact
                height={150}
                maxY={100}
                series={[{ id: 'rate', name: 'with electricity', color: 'var(--amber-deep)', points: buildSeries(historical, countries, country.iso3, 'rate') }]}
                description={`Electricity access rate in ${country.name} since 2000, now estimated at ${percent(accessRate(live))}.`}
                formatY={(v) => `${v}%`}
                formatValue={(v) => `${v.toFixed(1)}%`}
                labelX={positionLabel}
              />
            </figure>
          )}
          <p className="panel-actions">
            {historical && <button type="button" className="text-button" onClick={() => onShowHistory(country.iso3)}>See full history</button>}
            <CopyLinkButton url={urlFor(country.iso3)} label={`Copy link to ${country.name}`} />
          </p>
        </>
      )}
    </div>
  );
}
