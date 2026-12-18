import { useMemo } from 'react';
import { useNow } from '../lib/counter';
import { approximate, axisNumber, compact, countdown, direction, integer } from '../lib/formatting';
import { buildSeries } from '../lib/history';
import { roadToTarget, targetDeadline, yearPosition } from '../lib/model';
import type { Country, HistoricalFile } from '../lib/types';
import { LineChart, type ChartSeries } from './LineChart';

const HISTORY_FROM = 2015;

export function RoadTo2030({ countries, historical }: { countries: Country[]; historical: HistoricalFile | null }) {
  const now = useNow();
  const road = roadToTarget(countries, now);
  const left = countdown(road.msLeft);
  const falling = road.currentReduction > 0;
  const pace = direction(-road.currentReduction);

  // The chart only needs to move once a day.
  const day = Math.floor(now / 86_400_000);
  const series = useMemo<ChartSeries[]>(() => {
    const today = yearPosition(day * 86_400_000);
    const end = yearPosition(targetDeadline());
    const start = roadToTarget(countries, day * 86_400_000).deficitNow;
    const path = historical ? buildSeries(historical, countries, null, 'without').filter((p) => p.x >= HISTORY_FROM) : [];
    const current = [...path, { x: today, y: start, published: false }].sort((a, b) => a.x - b.x);
    if (today >= end) return [{ id: 'current', name: 'Current path', color: '#121212', points: path }];
    const steps = current.map((p) => p.x).filter((x) => x >= today);
    return [
      { id: 'current', name: 'Current path', color: '#121212', points: current },
      {
        id: 'required',
        name: 'Path to universal access',
        color: '#B87A00',
        points: steps.map((x) => ({ x, y: (start * (end - x)) / (end - today), published: false })),
      },
    ];
  }, [countries, historical, day]);

  return (
    <section id="road" className="section wrap" aria-labelledby="road-title">
      <div className="section-head">
        <h2 id="road-title">Will Africa achieve universal electricity access by {road.targetYear}?</h2>
        <p className="lead">
          Sustainable Development Goal 7 asks every country to reach affordable, reliable and modern energy for all by {road.targetYear}.{' '}
          <strong>
            {road.passed
              ? `That deadline has passed, with an estimated ${approximate(road.deficitAtDeadline)} people still without electricity.`
              : road.deficitNow <= 0
                ? 'On these estimates, the target has been met.'
                : road.acceleration === null
                  ? 'The number of people without electricity is not falling, so the trend must first be reversed.'
                  : road.acceleration <= 1
                    ? 'The current pace is enough.'
                    : `Not at the current pace. The deficit would need to fall about ${integer(road.acceleration)} times faster, starting today.`}
          </strong>
        </p>
      </div>

      <div className="road">
        <dl className="road-facts">
          <div className="road-countdown">
            <dt>Time left until the end of {road.targetYear}</dt>
            <dd>
              {road.passed ? <span className="num">Deadline passed</span> : (
                <>
                  <span className="num">{integer(left.days)} days</span>
                  <span className="num road-clock" aria-hidden="true">{left.clock}</span>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>{road.passed ? 'Modelled' : 'Projected'} deficit at the end of {road.targetYear}</dt>
            <dd className="num">{compact(road.deficitAtDeadline)}</dd>
          </div>
          <div>
            <dt>Current pace</dt>
            <dd className={`num tone-${pace.tone}`}>
              {falling ? `${integer(road.currentReduction)} fewer a day` : `${integer(Math.abs(road.currentReduction))} more a day`}
            </dd>
          </div>
          {road.requiredReduction !== null && (
            <div>
              <dt>Pace needed for universal access</dt>
              <dd className="num">{integer(road.requiredReduction)} fewer a day</dd>
            </div>
          )}
          {!road.passed && (
            <div>
              <dt>Acceleration needed</dt>
              <dd className="num">{road.acceleration === null ? 'Reverse the trend first' : `${road.acceleration.toFixed(road.acceleration < 10 ? 1 : 0)}× the current pace`}</dd>
            </div>
          )}
        </dl>

        <figure>
          <figcaption>
            <ul className="legend">
              {series.map((s) => (
                <li key={s.id}><i className="key-line" style={{ borderColor: s.color }} />{s.name}</li>
              ))}
              <li><i className="key-line key-grey key-dotted" />Dotted: modelled</li>
            </ul>
          </figcaption>
          <LineChart
            series={series}
            height={360}
            yTitle="People without electricity"
            description={`People without electricity since ${HISTORY_FROM}. On the current path about ${approximate(road.deficitAtDeadline)} remain at the end of ${road.targetYear}. Universal access needs a straight fall to zero.`}
            formatY={axisNumber}
            endLabels
            formatValue={integer}
            labelX={(x) => (Number.isInteger(x) ? `Mid-${x}` : x > road.targetYear ? `End of ${road.targetYear}` : 'Today')}
          />
          <p className="note">
            The path to universal access is a straight-line benchmark from today’s estimate to zero. It is not a forecast. The IEA and the SDG 7
            custodian agencies also expect the {road.targetYear} target to be missed.
          </p>
        </figure>
      </div>
    </section>
  );
}
