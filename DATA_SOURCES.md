# Data sources and licences

The MIT licence in `LICENSE` covers the original code. Everything below belongs to others and keeps its own terms.

## Statistics

| Indicator | Code | Publisher | Licence |
|---|---|---|---|
| [Access to electricity (% of population)](https://data.worldbank.org/indicator/EG.ELC.ACCS.ZS) | `EG.ELC.ACCS.ZS` | World Bank, World Development Indicators, from the SDG 7.1.1 Electrification Dataset | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Population, total](https://data.worldbank.org/indicator/SP.POP.TOTL) | `SP.POP.TOTL` | World Bank, World Development Indicators, mainly from UN World Population Prospects | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

Suggested attribution when reusing the files in `public/data/`:

> World Bank, World Development Indicators (EG.ELC.ACCS.ZS and SP.POP.TOTL), CC BY 4.0. Calculations and projections: Africa Power Clock, Brendon Mahere.

The exact request addresses, retrieval time and SHA-256 digests of the stored files are in `data/raw/source.json`.

### How the first snapshot was collected

The machine that built version 1.0.0 could not reach `api.worldbank.org` directly. The same API requests were issued from a web browser on 18 December 2026, and SHA-256 digests calculated in the browser matched the stored values. The World Bank listed both series as last updated on 16 December 2026. `scripts/fetch_data.py` was tested against a local server that copies the API's format and faults. Its first run against the live API, on 19 December 2026, downloaded files identical to the ones collected by browser.

### Coverage

54 UN member states, listed in `config/countries.json` with ISO3 codes and UN M49 subregions. World Bank aggregates are never part of a total. Three of them (`SSF`, `AFE`, `AFW`) are stored separately in `data/raw/reference-aggregates.csv` to test our own sums.

Years with no published access rate are Guinea-Bissau 2000 to 2001, Liberia 2000 to 2006 and South Sudan 2000 to 2006. They are left blank and never filled with zero. `docs/DATA_QUALITY.md` is regenerated with every refresh.

## Comparison with other sources

Checked on 18 December 2026. The model is not adjusted to match any of these.

| Source | Figure | Ours | Explanation |
|---|---|---|---|
| World Bank, Sub-Saharan Africa aggregate, 2024 | 579,047,829 | 579,047,829 | Same data, so this tests the arithmetic. |
| [Our World in Data](https://ourworldindata.org/grapher/people-without-electricity-country), sum of the 54 countries, 2024 | 581,075,905 | 581,075,907 | Same source and method. Rounding. |
| [Tracking SDG 7, 2026 edition](https://trackingsdg7.esmap.org/), Sub-Saharan Africa, 2024 | 563 million | 561.9 million without Sudan, 579.0 million with it | The report uses UN regions, which place Sudan in Northern Africa. |
| [IEA, November 2026](https://www.iea.org/commentaries/a-record-number-of-people-in-africa-gained-electricity-access-in-2025), worldwide, 2025 | 720 million, [about 90%](https://www.iea.org/reports/world-energy-outlook-2026/executive-summary) in Sub-Saharan Africa | 578 million for all of Africa, mid-2025 | The IEA figures imply roughly 650 million in Sub-Saharan Africa. The IEA keeps its own database with its own definitions. We have not been able to trace the whole gap. |
| IEA, change in Sub-Saharan Africa during 2025 | 8 million fewer | 4.1 million fewer per year, all of Africa | Different databases and periods. Both show a fall. |

## Map

[Natural Earth](https://www.naturalearthdata.com/) 1:50m, version 5.1.2, public domain. `scripts/build_map.sh` makes three changes:

- Somaliland is merged into Somalia, the UN member state.
- The part of Western Sahara administered by Morocco is joined to the rest of the territory. It is hatched, given no value and not counted as a country.
- Lines are simplified to reduce the download.

Boundaries imply no position on the legal status of any territory.

## Fonts

[Newsreader](https://github.com/productiontype/Newsreader), [IBM Plex Sans and IBM Plex Sans Condensed](https://github.com/IBM/plex), all under the SIL Open Font License 1.1. They are installed from Fontsource and served with the site. The licence texts are in `public/licences/`.

## Logo and social image

Original work for this project, MIT licence. The continent's outline is simplified from Natural Earth.
