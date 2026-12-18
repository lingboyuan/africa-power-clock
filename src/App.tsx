import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CountryTable } from './components/CountryTable';
import { HeroCounter } from './components/HeroCounter';
import { HistoricalChart } from './components/HistoricalChart';
import { MapSection } from './components/MapSection';
import { Methodology } from './components/Methodology';
import { ProgressCounters } from './components/ProgressCounters';
import { RoadTo2030 } from './components/RoadTo2030';
import { SessionCounter } from './components/SessionCounter';
import { About, Footer, Header } from './components/SiteChrome';
import { useNow } from './lib/counter';
import { useSiteData, type SiteData } from './lib/data';
import { countryViews } from './lib/model';
import { readCountryFromUrl, writeCountryToUrl } from './lib/url';
import { asset, site } from './site.config';

/** A fault in one section should not take the counter down with it. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="section wrap"><p className="message">This section could not be shown. Reload the page to try again.</p></div>
    ) : (
      this.props.children
    );
  }
}

const TITLE = document.title;

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start' });

export function App() {
  const state = useSiteData();
  return (
    <>
      <a className="skip-link" href="#overview">Skip to content</a>
      <Header refreshed={state.status === 'ready' ? state.data.metadata.retrievedAt : null} />
      {state.status === 'ready' ? (
        <Page data={state.data} />
      ) : (
        <main>
          {state.status === 'loading' ? <HeroCounter data={null} /> : <LoadError message={state.message} />}
        </main>
      )}
    </>
  );
}

function LoadError({ message }: { message: string }) {
  return (
    <section id="overview" className="section wrap">
      <h1 className="error-title">The data could not be loaded</h1>
      <p className="message">
        No estimate is shown, because it would be wrong. Reload the page to try again, or{' '}
        <a href={asset('data/electricity-access.csv')}>download the data as CSV</a>. Detail: {message}.
      </p>
    </section>
  );
}

function Page({ data }: { data: SiteData }) {
  const { countries, historical, metadata } = data;
  const minute = useNow(60);
  const views = useMemo(() => countryViews(countries, minute), [countries, minute]);

  const known = useCallback((iso3: string) => countries.some((c) => c.iso3 === iso3), [countries]);
  const [selected, setSelected] = useState<string | null>(() => readCountryFromUrl(known));
  const [moveFocus, setMoveFocus] = useState(false);
  const [historyCountry, setHistoryCountry] = useState<string | null>(selected);

  // A shared country link opens on the map, not at the top of the page.
  useEffect(() => {
    if (selected && !window.location.hash) scrollTo('map');
  }, []);

  useEffect(() => {
    const name = countries.find((c) => c.iso3 === selected)?.name;
    document.title = name ? `${name} | ${site.name}` : TITLE;
  }, [countries, selected]);

  const select = useCallback((iso3: string | null) => {
    setSelected(iso3);
    setHistoryCountry(iso3);
    setMoveFocus(iso3 !== null);
    writeCountryToUrl(iso3);
  }, []);

  return (
    <>
      <main>
      <Guard><HeroCounter data={data} /></Guard>
      <Guard><ProgressCounters countries={countries} /></Guard>
      <Guard><SessionCounter countries={countries} /></Guard>
      <Guard>
        <MapSection
          views={views}
          countries={countries}
          historical={historical}
          selected={selected}
          moveFocus={moveFocus}
          onSelect={select}
          onShowHistory={(iso3) => {
            setHistoryCountry(iso3);
            scrollTo('history');
          }}
        />
      </Guard>
      <Guard>
        <CountryTable
          views={views}
          now={minute}
          selected={selected}
          onSelect={(iso3) => {
            select(iso3);
            scrollTo(window.innerWidth >= 960 ? 'map' : 'country');
          }}
        />
      </Guard>
      <Guard>
        <HistoricalChart countries={countries} historical={historical} metadata={metadata} selected={historyCountry} onSelect={setHistoryCountry} />
      </Guard>
      <Guard><RoadTo2030 countries={countries} historical={historical} /></Guard>
      <Guard><Methodology data={data} /></Guard>
      <About />
      </main>
      <Footer countries={countries} selected={selected} />
    </>
  );
}
