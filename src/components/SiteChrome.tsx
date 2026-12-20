import { date } from '../lib/formatting';
import { asset, links, site } from '../site.config';
import type { Country } from '../lib/types';
import { Logo } from './Logo';
import { ShareBar } from './Share';

export function Header() {
  return (
    <header className="site-header wrap">
      <a className="brand" href="#overview">
        <Logo />
        <span>{site.name}</span>
      </a>
      <nav aria-label="Main">
        <a href="#overview">Overview</a>
        <a href="#map">Map</a>
        <a href="#countries">Countries</a>
        <a href="#methodology">Methodology</a>
        {site.repositoryUrl && <a href={site.repositoryUrl}>GitHub</a>}
      </nav>
    </header>
  );
}

export function About() {
  return (
    <section id="about" className="section wrap" aria-labelledby="about-title">
      <div className="section-head">
        <h2 id="about-title">Why this exists</h2>
        <p className="lead">
          More than half a billion people in Africa live without electricity, yet the figure usually surfaces once a year, in a report, as a
          rounded number.
        </p>
      </div>
      <div className="prose about">
        <p>
          The annual figure hides the thing that matters most: access is a race. Every day more people get electricity, and every day the
          population grows. Africa Power Clock puts both on the same page, for the continent and for each country, so that anyone can see whether
          the gap is closing and how fast.
        </p>
        <p>
          It was built by {site.author} as a personal, independent project. It has no sponsor, and no organisation whose data appears here has
          endorsed it.
        </p>
      </div>
    </section>
  );
}

interface FooterProps {
  countries: Country[];
  selected: string | null;
  /** When the World Bank was last asked for new figures. */
  lastChecked: string;
}

export function Footer({ countries, selected, lastChecked }: FooterProps) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-brand">
          <Logo size={44} />
          <p>
            {site.name} is an independent, open-source project created by {site.author}.
          </p>
        </div>
        <ul>
          {site.repositoryUrl && <li><a href={site.repositoryUrl}>GitHub repository</a></li>}
          {site.linkedInUrl && <li><a href={site.linkedInUrl}>{site.author} on LinkedIn</a></li>}
          <li><a href="#methodology">Methodology</a></li>
          <li><a href={asset('data/electricity-access.csv')} download>Download the data</a></li>
          {links.issues && <li><a href={links.issues}>Report an issue</a></li>}
        </ul>
        <ShareBar countries={countries} selected={selected} />
        <div className="licence">
          <p>World Bank data last checked {date(lastChecked)}.</p>
          <p>Code under the MIT licence. Data from the World Bank under CC BY 4.0. Boundaries from Natural Earth, public domain.</p>
        </div>
      </div>
    </footer>
  );
}
