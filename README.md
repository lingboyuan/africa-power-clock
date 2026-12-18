# Africa Power Clock

**Are we electrifying Africa faster than its population is growing?**

Africa Power Clock is a live, modelled estimate of how many people in Africa live without electricity. It covers all 54 countries and is built on public World Bank data.

**Live site:** [lingboyuan-netizen.github.io/africa-power-clock](https://lingboyuan-netizen.github.io/africa-power-clock/)

![Africa Power Clock home page showing the live counter](docs/assets/screenshot.png)

On 18 December 2026 the model put the number at about **572 million people**, 35.8% of the population, falling by a net 11,300 a day. The total is fairly robust. The daily pace is not: depending on the forecasting rule it ranges from about 11,000 to 21,000. See [how well the model performs](METHODOLOGY.md#6-backtest).

## Why

The number of people without electricity usually appears once a year, in a report, as a rounded figure. That hides the fact that access is a race between electrification and population growth. This site shows both at once, for the continent and for every country.

## What it does

- Live continental counter, with population and electrification counters for today, this year and per year
- "Since you arrived", which counts modelled change during your visit
- Interactive map with three layers, usable by touch, mouse and keyboard
- Country pages with their own counter, history, 2030 projection and shareable link (`?country=NGA`)
- Searchable, sortable rankings with CSV download
- History from 2000 and projections to 2030, with published and modelled values always distinguished
- The pace needed to reach universal access by 2030
- Pause control, reduced-motion support, screen-reader text and data tables behind the charts

## Run it locally

You need Node 20.19 or later.

```bash
npm ci
npm run dev        # development server
npm test           # model, data and formatting tests
npm run build      # production build in dist/
npm run preview    # serve the production build
```

## Publish your own copy with GitHub Pages

1. Create a public repository called `africa-power-clock` and push this folder to its `main` branch.

   ```bash
   git init -b main
   git add .
   git commit -m "Africa Power Clock"
   git remote add origin https://github.com/YOUR-USERNAME/africa-power-clock.git
   git push -u origin main
   ```

2. In the repository, open **Settings, Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions, Test and deploy** and run it again if the first run finished before step 2.

The base path, canonical address, social image address and GitHub links are all read from the repository, so a different name or a custom domain needs no code changes.

### Your details

Edit `src/site.config.ts`. `linkedInUrl` is empty, and the footer leaves the LinkedIn link out until you fill it in. `repositoryUrl` is detected automatically.

## Update the data

The **Update data** workflow runs at 04:17 UTC on the 3rd of every month, and from the **Run workflow** button whenever you want. It downloads, validates, refits, tests and commits the data, then deploys the site. If any step fails, nothing is committed and the published site stays as it was.

If `main` is protected, allow GitHub Actions to push to it, or the commit step will fail.

To refresh by hand you need Python 3.11 or later:

```bash
pip install -r scripts/requirements.txt
npm run data          # download, process and backtest
npm run test:python
```

## How the estimate works

For each country, population × access rate gives the people with electricity, and the rest are without. The five latest annual changes are averaged, each year counting equally, separately for population and for people with electricity, and carried forward from the last published values. Countries are calculated one by one and then added up. The browser evaluates the result from its clock every second, so nothing drifts or resets.

[METHODOLOGY.md](METHODOLOGY.md) has the full derivation, the backtest and a worked example.

## Data

World Bank, World Development Indicators: [access to electricity](https://data.worldbank.org/indicator/EG.ELC.ACCS.ZS) and [total population](https://data.worldbank.org/indicator/SP.POP.TOTL), CC BY 4.0. Boundaries from Natural Earth, public domain. [DATA_SOURCES.md](DATA_SOURCES.md) covers licences, attribution and how the results compare with Tracking SDG 7, the IEA and Our World in Data.

## Limitations

- It is a projection from annual data that ends in 2024, not a measurement.
- "Access" says nothing about reliability, cost or whether the supply is enough to run a business.
- Surveys are infrequent, and a new one can move a country by ten points in a year.
- The model assumes the recent past continues.

## Technology

React, TypeScript and Vite, with D3 modules for the map and charts and plain CSS. Python with pandas and requests for the data. GitHub Actions and GitHub Pages for automation and hosting. There is no server, database, API key or tracking.

Charts are drawn with the D3 modules the map already needs, which avoids adding a separate chart library.

```
config/               countries, model parameters and data sources (shared by Python and the site)
data/raw/             validated World Bank snapshot
public/data/          files the site loads and visitors can download
public/maps/          simplified boundaries
scripts/              fetch, process, backtest, map and image scripts
src/components/       page sections
src/lib/              model, clock, formatting
tests/                Vitest and pytest suites
docs/                 generated backtest and data quality reports
```

## Contributing

Corrections to data handling and methodology are the most useful contributions.

1. Open an issue describing the problem, with a source if it concerns a figure.
2. Keep changes small, and add a test for anything that affects a number.
3. If you change `scripts/model.py` or `config/model.json`, change `src/lib/model.ts` to match and run `python scripts/make_parity_fixture.py`.
4. Run `npm test`, `npm run build` and `npm run test:python` before opening a pull request.

Never add estimated or synthetic values to `data/raw/`. Test data belongs in `tests/` and must be labelled synthetic.

## Roadmap

**Version 2:** urban and rural access, country-specific model improvements, grid, mini-grid and solar deployment data, alternative electrification scenarios.

**Version 3:** satellite-assisted estimates, subnational mapping, reliability tracking, electrification finance tracking.

## Author and licence

Created by Brendon Mahere as an independent personal project. It has no institutional sponsor, and no data provider has endorsed it.

Code: [MIT](LICENSE). Data, boundaries and fonts keep their own licences, listed in [DATA_SOURCES.md](DATA_SOURCES.md).
