import { useNow } from '../lib/counter';
import { approximate, date, direction, integer, interval, percent } from '../lib/formatting';
import { accessRate, dailyRate, totalAt } from '../lib/model';
import type { SiteData } from '../lib/data';
import { PauseButton } from './Controls';
import { LiveNumber } from './LiveNumber';

const STATEMENT = 'people in Africa are estimated to be living without access to electricity.';

export function HeroCounter({ data }: { data: SiteData | null }) {
  const now = useNow();
  if (!data) {
    // Same shape as the loaded state, so nothing jumps when the number arrives.
    return (
      <section id="overview" className="hero wrap" aria-busy="true">
        <h1>
          <span className="hero-number num" style={{ visibility: 'hidden' }}>000,000,000</span>
          <span className="hero-statement">{STATEMENT}</span>
        </h1>
        <div className="hero-placeholder" />
      </section>
    );
  }

  const { countries, metadata } = data;
  const state = totalAt(countries, now);
  const change = dailyRate(countries, now).deficit;
  const withShare = accessRate(state);
  const without = 1 - withShare;
  const tone = direction(change);
  const yearsOld = new Date(now).getUTCFullYear() - metadata.latestAccessYear;

  return (
    <section id="overview" className="hero wrap">
      <h1>
        <span className="sr-only">
          About {approximate(state.deficit)} {STATEMENT}
        </span>
        <LiveNumber value={state.deficit} className="hero-number" />
        <span className="hero-statement" aria-hidden="true">{STATEMENT}</span>
      </h1>

      <p className={`hero-rate tone-${tone.tone}`}>
        <strong>
          <span aria-hidden="true">{tone.symbol} </span>
          {tone.tone === 'flat' ? 'No net change per day' : `${integer(Math.abs(change))} ${tone.word} people per day`}
        </strong>
        {tone.tone !== 'flat' && <span>About one {tone.word} {interval(change)}</span>}
      </p>

      <div className="hero-split">
        <div className="split-bar" aria-hidden="true">
          <span className="split-without" style={{ width: `${without * 100}%` }} />
          <span className="split-with" />
        </div>
        <p>
          <b className="num">{percent(without)}</b> without electricity, approximately 1 in {Math.max(1, Math.round(1 / without))} Africans
        </p>
        <p>
          <b className="num">{percent(withShare)}</b> with electricity access
        </p>
      </div>

      <div className="hero-note">
        <p>
          <b>Live modelled estimate: about {approximate(state.deficit)}.</b> The counter carries forward the trend in World Bank data
          published up to {metadata.latestAccessYear}. It does not observe individual connections. <a href="#methodology">Read the methodology</a>
          {yearsOld > metadata.model.staleAfterYears && (
            <> The underlying data is now {yearsOld} years old, so treat this figure with extra caution.</>
          )}
        </p>
        <p className="hero-meta">
          <span className="refreshed-mobile">Data refreshed {date(metadata.retrievedAt)}</span>
          <PauseButton />
        </p>
      </div>
    </section>
  );
}
