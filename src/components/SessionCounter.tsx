import { useEffect, useRef, useState } from 'react';
import { readSessionStart, useNow } from '../lib/counter';
import { duration, integer } from '../lib/formatting';
import { changeBetween, roundConsistently } from '../lib/model';
import type { Country } from '../lib/types';
import { PauseButton } from './Controls';
import { LiveNumber } from './LiveNumber';

const sessionStart = readSessionStart();

const MARK = 7; // px between marks
const ROWS = 5;

/** One mark per person. When the rows fill up, each mark stands for ten times more. */
function Tally({ count, unit, width, tone }: { count: number; unit: number; width: number; tone: 'population' | 'electrified' }) {
  const perRow = Math.max(1, Math.floor(width / MARK));
  const marks = Math.floor(Math.max(0, count) / unit);
  const full = Math.floor(marks / perRow);
  const rest = marks % perRow;
  return (
    <div className={`tally tally-${tone}`} aria-hidden="true">
      {Array.from({ length: full }, (_, i) => (
        <i key={i} style={{ width: perRow * MARK }} />
      ))}
      {rest > 0 && <i style={{ width: rest * MARK }} />}
    </div>
  );
}

export function SessionCounter({ countries }: { countries: Country[] }) {
  const now = useNow();
  const elapsed = Math.max(0, now - sessionStart);
  const change = roundConsistently(changeBetween(countries, sessionStart, sessionStart + elapsed));
  const { population, electrified, deficit } = change;
  const fell = deficit <= 0;

  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const capacity = Math.max(1, Math.floor(width / MARK)) * ROWS;
  const largest = Math.max(population, electrified, 1);
  const unit = 10 ** Math.max(0, Math.ceil(Math.log10(largest / capacity)));

  return (
    <section id="session" className="session" aria-labelledby="session-title">
      <div className="wrap">
        <h2 id="session-title">Since you arrived</h2>
        <div className="session-stats">
          <div>
            <LiveNumber value={population} />
            <p>people added to Africa’s population</p>
          </div>
          <div className="lit">
            <LiveNumber value={electrified} />
            <p>added to the population with electricity</p>
          </div>
          <div>
            <LiveNumber value={Math.abs(deficit)} />
            <p>{fell ? 'fewer people without electricity' : 'more people without electricity'}</p>
          </div>
        </div>

        <div className="tallies" ref={frame}>
          <Tally count={population} unit={unit} width={width} tone="population" />
          <Tally count={electrified} unit={unit} width={width} tone="electrified" />
        </div>
        <p className="session-key">
          {unit === 1 ? 'Each mark is one person.' : `Each mark is ${integer(unit)} people.`} White marks are population growth. Amber
          marks are growth in the population with electricity.
        </p>

        <p className="session-sentence" aria-hidden="true">
          During the {duration(elapsed)} you have spent here, Africa’s population has grown by {integer(population)}, the population with
          electricity has grown by {integer(electrified)}, and the electricity deficit{' '}
          {deficit === 0 ? 'has not changed yet' : `has ${fell ? 'fallen' : 'risen'} by ${integer(Math.abs(deficit))}`}.
        </p>
        <p className="sr-only">
          These figures count modelled change since you opened the page. They update every second and are not announced.
        </p>
        <PauseButton />
      </div>
    </section>
  );
}
