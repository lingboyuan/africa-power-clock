# Methodology

Model version 1.1.0

Africa Power Clock provides a continuously updated statistical estimate based on publicly available electricity access and population data. Changes in the counter reflect modelled trends and do not represent real-time observations of individual electricity connections.

This document is enough to rebuild every number on the site from two World Bank series.

## 1. Inputs

For each country *i* and year *t*:

- `P(i,t)` is total population, `SP.POP.TOTL`. The World Bank describes these as mid-year estimates.
- `A(i,t)` is the share of the population with access to electricity, `EG.ELC.ACCS.ZS` divided by 100.

The 54 countries are in `config/countries.json`. All parameters are in `config/model.json`, which both the Python pipeline and the website read.

## 2. Historical quantities

```
E(i,t) = P(i,t) × A(i,t)          population with electricity
D(i,t) = P(i,t) − E(i,t)          population without electricity (the deficit)

ΔP(i,t) = P(i,t) − P(i,t−1)
ΔE(i,t) = E(i,t) − E(i,t−1)
ΔD(i,t) = ΔP(i,t) − ΔE(i,t)       negative means the deficit is falling
```

`ΔE` is a **net population measure**. It includes births, deaths and migration among people who already have electricity. It is not a count of connections or first-time users.

A change is calculated only when both years are published. A gap never becomes one large annual change.

## 3. Forecast

Let `b` be the latest year with both a population and an access rate, and `q ≥ b` the latest year with published population.

The annual pace is the average of the five most recent annual changes:

```
ΔP*(i) = Σ w(k) · ΔP(i, q−k)
ΔE*(i) = Σ w(k) · ΔE(i, b−k)      k = 0 … 4,  w = 0.2 for every year
```

The weights are set in `config/model.json`. Version 1.0.0 used 0.40, 0.25, 0.15, 0.12 and 0.08, which favour recent years. Version 1.1.0 moved to equal weights because they did better in the backtest (section 6).

If some of the five changes are missing, they are skipped and the remaining weights are rescaled to sum to 1.

| Status in `countries.json` | Condition | Treatment |
|---|---|---|
| `ok` | five changes | as above |
| `short-history` | two to four changes | rescaled weights, flagged on the site |
| `constant-rate` | fewer than two changes | last access rate held constant, flagged on the site |
| `no-data` | no access rate at all | left out of every total, grey on the map |

In the current data all 54 countries are `ok`.

## 4. From years to seconds

Published values are placed on **1 July, 00:00 UTC**. This matches the mid-year population estimates. For access rates it is an assumption, because surveys take place at different times of year.

A moment is converted to a position `y` on that scale, using the real number of days between the two reference dates around it: 366 if the interval contains 29 February, 365 if not.

```
P(i,y) = straight line between published values            for y ≤ q
       = P(i,q) + ΔP*(i) · (y − q)                        for y > q
E(i,y) = E(i,b) + ΔE*(i) · (y − b)                        for y > b
D(i,y) = P(i,y) − E(i,y)
```

with these limits, applied to each country:

- `P ≥ 0` and `0 ≤ E ≤ P`, so `D ≥ 0` and access never passes 100%.
- A country whose latest access rate is at least 99.95% counts as universal, and `E = P` from then on. Without this rule, population growth would create a deficit that no data shows.

The browser evaluates these formulas from its own clock once a second. Nothing is accumulated, so a refresh, a sleeping tab or a second device gives the same value for the same moment.

## 5. Continental figures

```
D(Africa) = Σ D(i)                    unrounded values, rounded only for display
Access rate = Σ E(i) / Σ P(i)         never an average of country percentages
```

| Figure | Definition |
|---|---|
| Change per day | value now minus value 24 hours ago |
| Today, this year | value now minus value at 00:00 UTC today, or on 1 January |
| Annual average | change per day × days in the current model year |
| Time left | until 00:00 UTC on 1 January 2031 |
| Pace needed | deficit now ÷ days left |
| Acceleration | pace needed ÷ current pace, shown only when the deficit is falling |

When three changes are shown together, population and deficit are rounded first, and the electrified change is their difference. The three always add up, and the middle one can differ from its own rounding by at most one person.

A deficit that changes by less than 0.05% of the population a year is labelled "broadly steady".

### Early years

Guinea-Bissau (2000 to 2001), Liberia and South Sudan (2000 to 2006) have no published access rate. Historical totals for those years cover the other countries only, in both population and access. In 2000 the missing countries had 10.2 million people between them, so the published total of 510 million could be at most 10 million too low.

## 6. Backtest

`scripts/backtest.py` refits the model at every year from 2010 to 2023 using only data up to that year, projects one to five years ahead, and compares the result with what was published. Full tables are in [docs/BACKTEST.md](docs/BACKTEST.md).

Mean absolute error of the continental deficit:

| Rule | 1 year | 2 years | 3 years | 4 years | 5 years |
|---|---:|---:|---:|---:|---:|
| **Simple five-year average (used)** | 1.58% | 1.76% | 2.22% | 3.19% | 4.05% |
| Average weighted to recent years | 1.81% | 2.38% | 3.09% | 4.46% | 4.88% |
| Most recent annual change | 2.74% | 4.53% | 6.27% | 9.14% | 10.46% |
| Constant access rate | 2.87% | 5.53% | 8.24% | 11.13% | 14.11% |

What this shows:

1. **The simple five-year average was the most accurate rule at every horizon**, for the continental total and for individual countries. Access rates contain survey noise, and a heavy weight on the latest year passes more of it through.
2. Errors lean high: past forecasts overstated the later deficit by 0.6% to 4.1% on average. If that pattern holds, today’s estimate is more likely to be slightly too high than too low.
3. **The direction of the trend is hard to call.** The rule got the direction of the continental change right in 10 of 14 one-year tests, but only 7 of 12 three-year tests.
4. The rule was chosen after seeing these results, on the same data. Expect future errors to be somewhat larger than the table shows.

The choice of rule matters far more for the daily pace than for the total. On 18 December 2026:

| Rule | Deficit | Change per day |
|---|---:|---:|
| **Simple five-year average (used)** | 571.9 million | −11,294 |
| Average weighted to recent years | 567.4 million | −15,850 |
| Most recent annual change | 559.0 million | −21,041 |
| Constant access rate | 618.1 million | +40,482 |

The backtest uses today's version of past data. The World Bank revises history, so a forecaster at the time would have seen slightly different numbers, and real errors may have been larger.

No confidence interval is published. The source series carries no error estimates to build one from.

## 7. Limitations

- **Access is a low bar.** It does not mean that supply is reliable, affordable or uninterrupted, or enough for productive use.
- **Surveys are infrequent.** Many published rates are modelled between surveys and later revised.
- **Survey jumps look like progress.** In 2024, access rose by 12.3 points in Burkina Faso, 8.7 in Senegal, 8.5 in Burundi and 8.1 in Rwanda. Each of those jumps is a fifth of that country’s current pace.
- **Conflict is poorly captured.** Treat Sudan, South Sudan and Libya with particular care. The World Bank series for Libya falls from 99.8% in 2000 to 67.0% in 2018.
- **The projection is mechanical.** It does not know about new programmes, finance, fuel prices or policy.
- **Figures look more precise than they are.** The moving digits show pace, not accuracy. The rounded headline is the better number to quote.

## 8. Reproduce it

```bash
pip install -r scripts/requirements.txt
python scripts/process_data.py    # fits the model from data/raw
python scripts/backtest.py        # rebuilds docs/BACKTEST.md
python -m pytest                  # checks the pipeline
npm ci && npm test                # checks the website's model against the Python one
```

| Step | File |
|---|---|
| Download and validate | `scripts/fetch_data.py` |
| Fit | `scripts/model.py` |
| Export | `scripts/process_data.py` |
| Evaluate in the browser | `src/lib/model.ts` |
| Proof that both agree | `tests/parity.test.ts` |

By hand, for Nigeria at mid-2026: take the 2020 to 2025 populations and the 2019 to 2024 access rates from `public/data/electricity-access.csv`, apply sections 2 and 3, then set `y = 2026` in section 4. With the December 2026 data the answer is 85,061,577 people without electricity, from a population of 242,234,102.
