import { useEffect, useState, type ReactNode } from 'react';
import { compact, compactSigned, date, integer } from '../lib/formatting';
import type { SiteData } from '../lib/data';
import type { Backtest } from '../lib/types';
import { asset, links } from '../site.config';

function useBacktest(): Backtest | null {
  const [result, setResult] = useState<Backtest | null>(null);
  useEffect(() => {
    let active = true;
    fetch(asset('data/backtest.json'))
      .then((r) => (r.ok ? r.json() : null))
      .then((json: Backtest | null) => {
        if (active && json?.methods?.length && json.sensitivity?.length) setResult(json);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return result;
}

const Topic = ({ title, id, children }: { title: string; id?: string; children: ReactNode }) => (
  <div className="topic" id={id}>
    <h3>{title}</h3>
    <div className="prose">{children}</div>
  </div>
);

const HORIZON = 3;

const dailyPhrase = (change: number) => `${integer(Math.abs(change))} ${change <= 0 ? 'fewer' : 'more'}`;

function Performance({ backtest }: { backtest: Backtest }) {
  const at = (method: string) => backtest.methods.find((m) => m.method === method)?.horizons.find((h) => h.horizon === HORIZON);
  const used = at(backtest.used);
  if (!used) return null;
  const others = backtest.methods.flatMap((m) => (m.method === backtest.used ? [] : [at(m.method)?.meanAbsErrorPct ?? Infinity]));
  const daily = backtest.sensitivity.filter((s) => s.method !== 'constant').map((s) => s.dailyChange);
  return (
    <Topic title="How well does the model perform?" id="performance">
      <p>
        We refitted the model as if standing in each year from {backtest.firstOrigin} to {backtest.lastOrigin}, then compared its forecasts with what
        was published later. Three years ahead, the continental total missed by {used.meanAbsErrorPct.toFixed(1)}% on average and by{' '}
        {used.maxAbsErrorPct.toFixed(1)}% at worst.
      </p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Backtest results">
        <table>
          <thead>
            <tr>
              <th scope="col">Forecast rule</th>
              <th scope="col" className="numeric">Average miss after {HORIZON} years</th>
              <th scope="col" className="numeric">Deficit now</th>
              <th scope="col" className="numeric">Change per day</th>
            </tr>
          </thead>
          <tbody>
            {backtest.methods.map((m) => {
              const now = backtest.sensitivity.find((s) => s.method === m.method);
              return (
                <tr key={m.method}>
                  <th scope="row">{m.label}{m.method === backtest.used && <b> (used here)</b>}</th>
                  <td className="numeric">{at(m.method)?.meanAbsErrorPct.toFixed(1)}%</td>
                  <td className="numeric">{now && compact(now.deficit)}</td>
                  <td className="numeric">{now && compactSigned(now.dailyChange)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p>
        {used.meanAbsErrorPct <= Math.min(...others)
          ? 'The rule used here was the most accurate of those tested. '
          : 'The rule used here was not the most accurate of those tested. '}
        Even so, it called the direction of change correctly in only {used.directionCorrect} of {used.tests} three-year tests.
      </p>
      <p>
        <strong>The size of the deficit is much more certain than its daily change.</strong> Depending on the rule, today’s change is anywhere from{' '}
        {dailyPhrase(Math.max(...daily))} to {dailyPhrase(Math.min(...daily))} people a day. We do not publish a confidence interval, because the
        source data has none to build on.
      </p>
    </Topic>
  );
}

export function Methodology({ data }: { data: SiteData }) {
  const { metadata: m } = data;
  const backtest = useBacktest();
  const q = m.quality;
  const jumps = q.largeRecentJumps.filter((j) => j.year === m.latestAccessYear);
  const equal = m.model.weights.every((w) => Math.abs(w - m.model.weights[0]!) < 1e-9);
  const weights = m.model.weights.map((w) => `${Math.round(w * 100)}%`);

  return (
    <section id="methodology" className="section wrap" aria-labelledby="methodology-title">
      <div className="section-head">
        <h2 id="methodology-title">Methodology and data</h2>
        <p className="lead">
          Africa Power Clock provides a continuously updated statistical estimate based on publicly available electricity access and population
          data. Changes in the counter reflect modelled trends and do not represent real-time observations of individual electricity connections.
        </p>
      </div>

      <dl className="data-status">
        <div><dt>Data last checked</dt><dd>{date(m.retrievedAt)}</dd></div>
        <div><dt>Latest access data</dt><dd>{m.latestAccessYear}</dd></div>
        <div><dt>Latest population data</dt><dd>{m.latestPopulationYear}</dd></div>
        <div><dt>Countries covered</dt><dd>{q.countriesWithData} of {q.countriesExpected}</dd></div>
        <div><dt>Model version</dt><dd>{m.modelVersion}</dd></div>
      </dl>

      <Topic title="What does “electricity access” mean?">
        <p>
          The World Bank indicator counts the share of people who have access to electricity, drawn mainly from household surveys. It covers grid
          connections and, where recorded, off-grid sources such as solar home systems.
        </p>
        <p>Having access does not mean that the supply is reliable, affordable or uninterrupted, or that there is enough of it to run a business. A home counted as having electricity may still face long or frequent outages.</p>
      </Topic>

      <Topic title="What does the counter measure?">
        <p>
          The estimated number of people without electricity access in Africa’s 54 UN member states, North Africa included. Each country is
          calculated separately, then added up. Regional aggregates are never used in the total.
        </p>
        <p>“Net increase with electricity” is the change in the size of the population that has access. It includes children born into homes that already have electricity, so it is not a count of new connections.</p>
      </Topic>

      <Topic title="Where does the data come from?">
        <ul>
          {m.sources.map((s) => (
            <li key={s.code}>
              <a href={s.page}>{s.name}</a>, World Bank, {s.code}. {s.sourceLastUpdated && `Source updated ${date(s.sourceLastUpdated)}.`}
            </li>
          ))}
        </ul>
        <p>
          Both are published under <a href={m.licenceUrl}>{m.licence}</a>. Boundaries come from <a href="https://www.naturalearthdata.com/">Natural Earth</a>{' '}
          and imply no position on any territory. A scheduled job checks for new data every month.
        </p>
      </Topic>

      <Topic title="How is the estimate calculated?">
        <ol>
          <li>For each country and year, population × access rate gives the number of people with electricity. The rest are without it.</li>
          <li>
            The last five annual changes are averaged{equal ? ', with every year counting equally' : `, most recent first, with weights of ${weights.join(', ')}`}.
            This is done separately for population and for people with electricity.
          </li>
          <li>The latest published values are carried forward at that pace. Published population figures are used wherever they exist.</li>
          <li>People without electricity is population minus people with electricity, for every country, at every moment.</li>
        </ol>
        <p>
          The number with electricity can never exceed the population. Countries already at universal access stay there as they grow. If fewer than
          five annual changes are published, the remaining weights are rescaled, and a gap between surveys is never treated as a single year.
        </p>
      </Topic>

      <Topic title="Why does the counter move all the time?">
        <p>
          Annual figures are placed on 1 July and joined by straight lines. Your browser works out where the line is at this second. Nothing is
          added up as you watch, so a refresh, a paused tab or a different device always gives the same answer. “Today” and “this year” start at
          midnight UTC.
        </p>
      </Topic>

      <Topic title="What is published and what is projected?">
        <p>
          Access rates up to {m.latestAccessYear} and population up to {m.latestPopulationYear} are published estimates, shown as solid lines.
          Everything later, including the headline number, is our projection, shown as dotted lines.
        </p>
      </Topic>

      {backtest && <Performance backtest={backtest} />}

      <Topic title="What are the limitations?">
        <ul>
          <li>Surveys are infrequent. Many published rates are themselves modelled between surveys, and are revised later.</li>
          {jumps.length > 0 && (
            <li>
              Some countries jumped sharply in {m.latestAccessYear}: {jumps.map((j) => `${j.name} (${j.changePoints > 0 ? '+' : ''}${j.changePoints} points)`).join(', ')}.
              That usually means a new survey, and it makes the current pace look faster than it may be.
            </li>
          )}
          <li>Conflict and displacement are poorly captured. Figures for Sudan, South Sudan and Libya deserve particular caution.</li>
          {q.countriesWithoutData.length > 0 && <li>No data is published for {q.countriesWithoutData.join(', ')}. These countries are left out of the total.</li>}
          {q.countriesOnFallback.length > 0 && <li>A fallback method is used for {q.countriesOnFallback.map((c) => c.name).join(', ')}.</li>}
          <li>The projection assumes the recent past continues. It knows nothing about new programmes, finance or fuel prices.</li>
        </ul>
      </Topic>

      <Topic title="How does this compare with other sources?">
        {m.reconciliation && (
          <p>
            As a check on our arithmetic, adding up our {m.reconciliation.countries} Sub-Saharan countries for {m.reconciliation.year} gives{' '}
            {integer(m.reconciliation.recomputedDeficit)} people without access. The World Bank’s own regional aggregate gives{' '}
            {integer(m.reconciliation.publishedDeficit)}.
          </p>
        )}
        <p>
          <a href="https://trackingsdg7.esmap.org/">Tracking SDG 7</a> (2026) reports 563 million for Sub-Saharan Africa in 2024, using a regional
          definition that leaves out Sudan. The <a href="https://www.iea.org/commentaries/a-record-number-of-people-in-africa-gained-electricity-access-in-2025">International Energy Agency</a>{' '}
          counts access differently and arrives at a higher number: 720 million worldwide in 2025, about 90% of them in Sub-Saharan Africa. We
          document the difference and do not adjust our estimate to match.
        </p>
      </Topic>

      <Topic title="Can I check it or use the data?">
        <p>Yes. The model, the data and the tests are open source. Every figure on this page can be rebuilt from these files:</p>
        <ul className="downloads" id="data">
          <li><a href={asset('data/electricity-access.csv')} download>Country data, 2000 to {m.latestPopulationYear} (CSV)</a></li>
          <li><a href={asset('data/africa-total.csv')} download>Continental totals (CSV)</a></li>
          <li><a href={asset('data/countries.json')} download>Model parameters by country (JSON)</a></li>
          <li><a href={asset('data/historical.json')} download>Historical series (JSON)</a></li>
          <li><a href={asset('data/metadata.json')} download>Sources and data quality report (JSON)</a></li>
        </ul>
        {links.methodologyDoc && (
          <p>
            <a href={links.methodologyDoc}>Full methodology on GitHub</a>
            {links.backtestDoc && <>, <a href={links.backtestDoc}>backtest results</a></>}
            {links.sourcesDoc && <>, <a href={links.sourcesDoc}>data sources</a></>}
          </p>
        )}
      </Topic>
    </section>
  );
}
