"""The Africa Power Clock statistical model.

Pure functions with no I/O. This module *fits* the model: it turns published
annual data into a baseline and an average annual change per country. The weight
of each year is set in config/model.json; equal weights give a simple average.

The website never refits anything. It reads the fitted parameters from
public/data/countries.json and only evaluates them at the current time, in
src/lib/model.ts. The evaluation step therefore exists twice (here for the
backtest, there for the browser) and tests/parity.test.ts checks that the two
agree to better than one thousandth of a person.

Full derivation: METHODOLOGY.md
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

Series = dict[int, float]


@dataclass(frozen=True)
class Fit:
    """Fitted parameters for one country."""

    status: str  # "ok" | "short-history" | "constant-rate" | "no-data"
    base_year: int | None
    access_rate: float | None  # percent, at base_year
    electrified: float | None  # people, at base_year
    population_year: int | None  # last published population year
    population: list[float]  # published, base_year .. population_year
    universal: bool
    annual_population: float | None  # people per year
    annual_electrified: float | None  # people per year
    changes_used: int


def weighted_annual_change(series: Series, end_year: int, weights: list[float]) -> tuple[float | None, int]:
    """Weighted mean of the annual changes ending at end_year.

    weights[0] applies to the change end_year-1 -> end_year, weights[1] to the
    one before it, and so on. A change counts only when both of its years are
    published, so a gap is skipped rather than treated as one long year. The
    weights of the changes that remain are rescaled to sum to 1.
    """
    total = weight_sum = 0.0
    used = 0
    for lag, weight in enumerate(weights):
        year = end_year - lag
        if year in series and (year - 1) in series:
            total += weight * (series[year] - series[year - 1])
            weight_sum += weight
            used += 1
    if used == 0:
        return None, 0
    return total / weight_sum, used


def fit_country(
    population: Series,
    access_pct: Series,
    weights: list[float],
    *,
    min_changes: int = 2,
    universal_threshold: float = 99.95,
) -> Fit:
    """Fit one country from published population and access-rate series."""
    common = sorted(set(population) & set(access_pct))
    if not common:
        return Fit("no-data", None, None, None, None, [], False, None, None, 0)

    base_year = common[-1]
    electrified_series = {y: population[y] * access_pct[y] / 100.0 for y in common}

    # Published population after the baseline is used as published. Stop at the
    # first gap so that interpolation always has both neighbouring years.
    population_year = base_year
    while population_year + 1 in population:
        population_year += 1
    published = [population[y] for y in range(base_year, population_year + 1)]

    annual_population, pop_used = weighted_annual_change(population, population_year, weights)
    annual_electrified, used = weighted_annual_change(electrified_series, base_year, weights)

    if pop_used == 0:
        annual_population = 0.0
    if used < min_changes:
        status = "constant-rate"
        annual_electrified = None
    elif used < len(weights):
        status = "short-history"
    else:
        status = "ok"

    return Fit(
        status=status,
        base_year=base_year,
        access_rate=access_pct[base_year],
        electrified=electrified_series[base_year],
        population_year=population_year,
        population=published,
        universal=access_pct[base_year] >= universal_threshold,
        annual_population=annual_population,
        annual_electrified=annual_electrified,
        changes_used=used,
    )


def evaluate(fit: Fit, position: float) -> tuple[float, float, float]:
    """(population, electrified, deficit) at a fractional reference year.

    position 2024.0 is the mid-2024 reference date; 2024.5 is halfway to the
    mid-2025 one. Positions before the baseline are clamped to it.
    """
    if fit.base_year is None:
        raise ValueError("Cannot evaluate a country without data")
    position = max(position, float(fit.base_year))

    if position >= fit.population_year:
        population = fit.population[-1] + fit.annual_population * (position - fit.population_year)
    else:
        index = int(position - fit.base_year)
        fraction = position - fit.base_year - index
        population = fit.population[index] + (fit.population[index + 1] - fit.population[index]) * fraction
    population = max(0.0, population)

    if fit.universal:
        electrified = population
    elif fit.annual_electrified is None:
        electrified = population * fit.access_rate / 100.0
    else:
        electrified = fit.electrified + fit.annual_electrified * (position - fit.base_year)
    electrified = min(max(0.0, electrified), population)

    return population, electrified, population - electrified


def reference_date(year: int, month: int = 7, day: int = 1) -> datetime:
    return datetime(year, month, day, tzinfo=timezone.utc)


def year_position(moment: datetime, month: int = 7, day: int = 1) -> float:
    """Convert a UTC moment to a fractional reference year.

    The fraction uses the actual number of days between two reference dates, so
    an interval that contains 29 February is 366 days long.
    """
    year = moment.year if moment >= reference_date(moment.year, month, day) else moment.year - 1
    start = reference_date(year, month, day)
    end = reference_date(year + 1, month, day)
    return year + (moment - start) / (end - start)
