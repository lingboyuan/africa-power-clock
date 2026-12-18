import { useState } from 'react';
import { startOfUtcDay, startOfUtcYear, useNow } from '../lib/counter';
import { approximate, direction, integer } from '../lib/formatting';
import { annualRate, changeBetween, dailyRate, roundConsistently } from '../lib/model';
import type { Country } from '../lib/types';
import { Segmented } from './Controls';
import { LiveNumber } from './LiveNumber';

const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: 'year', label: 'This year' },
  { value: 'annual', label: 'Annual average' },
] as const;
type Period = (typeof PERIODS)[number]['value'];

const CAPTION: Record<Period, string> = {
  today: 'Modelled change since midnight UTC',
  year: 'Modelled change since 1 January, UTC',
  annual: 'Modelled change per year at the current pace',
};

/** The section's question, answered from the ratio of the two growth rates. */
function verdict(population: number, electrified: number): string {
  if (electrified <= population) return 'No.';
  return electrified < population * 1.25 ? 'Only just.' : 'Yes.';
}

export function ProgressCounters({ countries }: { countries: Country[] }) {
  const now = useNow();
  const [period, setPeriod] = useState<Period>('today');

  const raw =
    period === 'annual'
      ? annualRate(countries, now)
      : changeBetween(countries, period === 'today' ? startOfUtcDay(now) : startOfUtcYear(now), now);
  const change = roundConsistently(raw);
  const net = direction(change.deficit);

  const daily = dailyRate(countries, now);
  const pace = direction(daily.deficit);
  const perHundred = daily.population > 0 ? Math.round((100 * daily.electrified) / daily.population) : null;
  const longest = Math.max(daily.population, daily.electrified, 1);

  return (
    <section id="progress" className="section wrap" aria-labelledby="progress-title">
      <div className="section-head">
        <h2 id="progress-title">Are we keeping up?</h2>
        <p className="lead">
          <strong>{verdict(daily.population, daily.electrified)}</strong>{' '}
          {pace.tone === 'flat'
            ? 'At the current pace, Africa’s electricity access deficit is not changing.'
            : `At the current pace, Africa is ${pace.tone === 'down' ? 'reducing' : 'increasing'} its electricity access deficit by approximately ${integer(Math.abs(daily.deficit))} people every day.`}
          {perHundred !== null && ` For every 100 people added to the population, ${perHundred} are added to the population with electricity.`}
        </p>
      </div>

      <div className="race">
        <div className="race-row">
          <span>Population growth</span>
          <i className="race-population" style={{ width: `${(100 * daily.population) / longest}%` }} />
        </div>
        <div className="race-row">
          <span>Growth in population with electricity</span>
          <i className="race-electrified" style={{ width: `${Math.max(0, (100 * daily.electrified) / longest)}%` }} />
        </div>
      </div>

      <div className="stats-bar">
        <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        <p className="note">{CAPTION[period]}</p>
      </div>
      <div className="stats">
        <div className="stat">
          <h3>Population growth</h3>
          <LiveNumber value={change.population} sign />
          <span className="sr-only">About {approximate(change.population)} people</span>
          <p>More people living in Africa</p>
        </div>
        <div className="stat">
          <h3>Net increase with electricity</h3>
          <LiveNumber value={change.electrified} sign />
          <span className="sr-only">About {approximate(change.electrified)} people</span>
          <p>A net population measure, not a count of new connections</p>
        </div>
        <div className={`stat tone-${net.tone}`}>
          <h3>Net change without electricity</h3>
          <LiveNumber value={change.deficit} sign />
          <span className="sr-only">About {approximate(change.deficit)} {net.word}</span>
          <p>
            <span aria-hidden="true">{net.symbol} </span>
            {net.tone === 'down' ? 'Fewer people without electricity' : net.tone === 'up' ? 'More people without electricity' : 'No net change yet'}
          </p>
        </div>
      </div>
      <p className="note stats-note">
        The daily pace is much less certain than the total, because it depends heavily on the latest surveys.{' '}
        <a href="#performance">See how the model performs</a>
      </p>
    </section>
  );
}
