"""Model fitting and evaluation. All numbers here are synthetic."""

import json
from datetime import datetime, timezone

import pytest

import make_parity_fixture
from common import ROOT, load_countries, load_model_config
from model import evaluate, fit_country, weighted_annual_change, year_position

W = [0.4, 0.25, 0.15, 0.12, 0.08]


def test_weights_apply_to_the_most_recent_change_first():
    series = {2019: 0, 2020: 1, 2021: 3, 2022: 6, 2023: 10, 2024: 15}  # changes 1, 2, 3, 4, 5
    change, used = weighted_annual_change(series, 2024, W)
    assert used == 5
    assert change == pytest.approx(5 * 0.4 + 4 * 0.25 + 3 * 0.15 + 2 * 0.12 + 1 * 0.08)


def test_gap_is_skipped_and_weights_are_rescaled():
    series = {2019: 0, 2020: 10, 2022: 30, 2023: 40, 2024: 50}  # 2021 is missing
    change, used = weighted_annual_change(series, 2024, W)
    assert used == 3  # 2024, 2023 and 2020; nothing spans the gap
    assert change == pytest.approx(10)


def test_gap_is_never_read_as_one_large_annual_change():
    series = {2018: 0, 2023: 500, 2024: 510}
    assert weighted_annual_change(series, 2024, W) == (pytest.approx(10), 1)


def test_fallbacks_are_flagged():
    population = {y: 1000.0 for y in range(2018, 2026)}
    assert fit_country(population, {}, W).status == "no-data"
    assert fit_country(population, {2024: 50.0}, W).status == "constant-rate"
    assert fit_country(population, {2022: 48.0, 2023: 49.0, 2024: 50.0}, W).status == "short-history"
    assert fit_country(population, {y: 40.0 + y - 2018 for y in range(2018, 2025)}, W).status == "ok"


def test_newer_published_population_is_used_as_published():
    population = {2022: 100.0, 2023: 110.0, 2024: 120.0, 2025: 150.0}
    fit = fit_country(population, {2022: 50.0, 2023: 50.0, 2024: 50.0}, W)
    assert (fit.base_year, fit.population_year) == (2024, 2025)
    assert evaluate(fit, 2025.0)[0] == 150.0
    assert evaluate(fit, 2024.5)[0] == pytest.approx(135)


def test_universal_country_never_develops_a_deficit():
    population = {y: 1000.0 * 1.04 ** (y - 2018) for y in range(2018, 2026)}
    fit = fit_country(population, {y: 100.0 for y in range(2018, 2025)}, W)
    assert fit.universal
    for position in (2024.0, 2026.5, 2035.0):
        assert evaluate(fit, position)[2] == 0


def test_projection_respects_bounds():
    population = {y: 1000.0 for y in range(2018, 2026)}
    rising = fit_country(population, {y: 60.0 + 6 * (y - 2018) for y in range(2018, 2025)}, W)
    falling = fit_country(population, {y: 20.0 - 3 * (y - 2018) for y in range(2018, 2025)}, W)
    for fit in (rising, falling):
        for step in range(400):
            total, electrified, deficit = evaluate(fit, 2024 + step / 10)
            assert 0 <= electrified <= total
            assert deficit == pytest.approx(total - electrified)


def test_leap_year_interval_is_366_days():
    def at(*args):
        return year_position(datetime(*args, tzinfo=timezone.utc))

    assert at(2027, 7, 1) == 2027
    assert at(2028, 7, 1) == 2028
    assert at(2028, 3, 1) - at(2028, 2, 28) == pytest.approx(2 / 366)
    assert at(2026, 3, 1) - at(2026, 2, 28) == pytest.approx(1 / 365)


def test_country_list_is_54_members_without_aggregates():
    countries = load_countries()
    assert len(countries) == 54
    assert not {c["iso3"] for c in countries} & {"SSF", "SSA", "AFE", "AFW", "MEA", "ARB", "WLD", "LDC", "HPC", "ESH"}
    regions = {c["region"] for c in countries}
    assert regions == {"Northern Africa", "Eastern Africa", "Middle Africa", "Southern Africa", "Western Africa"}


def test_weights_sum_to_one():
    assert sum(load_model_config()["weights"]) == pytest.approx(1)


def test_parity_fixture_is_current():
    stored = json.loads((ROOT / "tests" / "fixtures" / "parity.json").read_text(encoding="utf-8"))
    assert stored == json.loads(json.dumps(make_parity_fixture.build())), "Run python scripts/make_parity_fixture.py"
