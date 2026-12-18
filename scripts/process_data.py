"""Turn the raw snapshot into the files the website reads.

    python scripts/process_data.py

Validates coverage, computes historical deficits, fits the model and writes
JSON and CSV to public/data/. Output is staged first, so a failure leaves the
published files as they were.
"""

from __future__ import annotations

import sys
from datetime import datetime, timezone

import pandas as pd

from common import (
    PUBLIC_DATA_DIR, RAW_DIR, ROOT, DataError, all_or_nothing, load_countries, load_json, load_model_config,
    load_sources, write_json,
)
from model import evaluate, fit_country, year_position

LARGE_JUMP_POINTS = 8.0  # year-on-year change in access rate worth flagging
RECENT_YEARS = 5


def load_panel(countries: list[dict], start: int) -> tuple[pd.DataFrame, list[int]]:
    """One row per country-year with population and access rate (NaN if unpublished)."""
    spec = load_sources()["indicators"]
    access = pd.read_csv(RAW_DIR / f"{spec['access']['code']}.csv").rename(columns={"value": "access_rate"})
    population = pd.read_csv(RAW_DIR / f"{spec['population']['code']}.csv").rename(columns={"value": "population"})
    last = int(max(access["year"].max(), population["year"].max()))
    years = list(range(start, last + 1))
    codes = [c["iso3"] for c in countries]
    grid = pd.MultiIndex.from_product([codes, years], names=["iso3", "year"]).to_frame(index=False)
    panel = grid.merge(population, on=["iso3", "year"], how="left", validate="1:1")
    panel = panel.merge(access, on=["iso3", "year"], how="left", validate="1:1")
    unexpected = (set(access["iso3"]) | set(population["iso3"])) - set(codes)
    if unexpected:
        raise DataError(f"Codes outside the 54-country list in raw data: {sorted(unexpected)}")
    return panel, years


def add_derived(panel: pd.DataFrame) -> pd.DataFrame:
    """E = P x A, D = P - E, and year-on-year changes where both years exist."""
    panel = panel.sort_values(["iso3", "year"]).copy()
    panel["with_access"] = panel["population"] * panel["access_rate"] / 100
    panel["without_access"] = panel["population"] - panel["with_access"]
    # The panel has a row for every year, so diff() across a gap gives NaN
    # rather than a multi-year change disguised as an annual one.
    for column in ("population", "with_access", "without_access", "access_rate"):
        panel[f"{column}_change"] = panel.groupby("iso3")[column].diff()
    return panel


def build_aggregate(panel: pd.DataFrame) -> pd.DataFrame:
    """Continental totals over the countries that have an access rate that year."""
    covered = panel.dropna(subset=["access_rate", "population"])
    total = covered.groupby("year").agg(
        population=("population", "sum"), with_access=("with_access", "sum"),
        without_access=("without_access", "sum"), countries=("iso3", "nunique"),
    ).reset_index()
    total["access_rate"] = 100 * total["with_access"] / total["population"]
    everyone = panel.groupby("year")["population"].sum(min_count=1)
    total["population_all_countries"] = total["year"].map(everyone)
    return total


def reconcile_with_world_bank(panel: pd.DataFrame) -> dict | None:
    """Rebuild the World Bank's own Sub-Saharan total from our country rows."""
    path = RAW_DIR / "reference-aggregates.csv"
    if not path.exists():
        return None
    ref = pd.read_csv(path)
    spec = load_sources()["indicators"]
    ssf = ref[ref["iso3"] == "SSF"].pivot(index="year", columns="indicator", values="value").dropna()
    if ssf.empty:
        return None
    year = int(ssf.index.max())
    # World Bank "Sub-Saharan Africa" is all of our 54 except these six.
    north = {"DZA", "EGY", "LBY", "MAR", "TUN", "DJI"}
    rows = panel[(panel["year"] == year) & ~panel["iso3"].isin(north)]
    if rows["access_rate"].isna().any():
        return None
    published = ssf.loc[year, spec["population"]["code"]] * (1 - ssf.loc[year, spec["access"]["code"]] / 100)
    ours = float(rows["without_access"].sum())
    return {
        "year": year, "region": "Sub-Saharan Africa (World Bank definition)", "countries": int(len(rows)),
        "publishedDeficit": round(float(published)), "recomputedDeficit": round(ours),
        "differencePct": round(100 * (ours - published) / published, 4),
    }


def quality_summary(panel: pd.DataFrame, fits: dict, names: dict) -> dict:
    missing = []
    latest_access = int(panel.dropna(subset=["access_rate"])["year"].max())
    for iso, group in panel[panel["year"] <= latest_access].groupby("iso3"):
        absent = group.loc[group["access_rate"].isna(), "year"].tolist()
        if absent:
            missing.append({"iso3": iso, "name": names[iso], "yearsWithoutAccessRate": [int(y) for y in absent]})
    recent = panel[(panel["year"] > latest_access - RECENT_YEARS) & (panel["access_rate_change"].abs() >= LARGE_JUMP_POINTS)]
    return {
        "countriesExpected": 54,
        "countriesWithData": sum(f.status != "no-data" for f in fits.values()),
        "countriesWithoutData": [names[i] for i, f in fits.items() if f.status == "no-data"],
        "countriesOnFallback": [
            {"iso3": i, "name": names[i], "status": f.status, "changesUsed": f.changes_used}
            for i, f in fits.items() if f.status in ("short-history", "constant-rate")
        ],
        "countriesBehindLatestYear": [
            {"iso3": i, "name": names[i], "latestYear": f.base_year}
            for i, f in fits.items() if f.base_year is not None and f.base_year < latest_access
        ],
        "missingYears": missing,
        "largeRecentJumps": [
            {"iso3": r.iso3, "name": names[r.iso3], "year": int(r.year), "changePoints": round(float(r.access_rate_change), 1)}
            for r in recent.itertuples()
        ],
    }


def quality_markdown(meta: dict) -> str:
    q = meta["quality"]
    lines = [
        "# Data quality summary", "", "Generated by `scripts/process_data.py`. Do not edit by hand.", "",
        f"- Data retrieved: {meta['retrievedAt']}",
        f"- Latest access-rate year: {meta['latestAccessYear']}",
        f"- Latest population year: {meta['latestPopulationYear']}",
        f"- Countries with data: {q['countriesWithData']} of {q['countriesExpected']}",
        f"- Countries without data: {', '.join(q['countriesWithoutData']) or 'none'}",
        f"- Countries using a fallback: {', '.join(c['name'] for c in q['countriesOnFallback']) or 'none'}",
        f"- Countries behind the latest year: "
        f"{', '.join(c['name'] + ' (' + str(c['latestYear']) + ')' for c in q['countriesBehindLatestYear']) or 'none'}",
        "", "## Years without a published access rate", "",
    ]
    lines += [f"- {m['name']}: {m['yearsWithoutAccessRate'][0]} to {m['yearsWithoutAccessRate'][-1]}" for m in q["missingYears"]] or ["None."]
    lines += ["", f"## Access-rate jumps of {LARGE_JUMP_POINTS:.0f} points or more in the last {RECENT_YEARS} years", "",
              "These usually mark a new survey replacing a modelled value, not a single year of connections.", ""]
    lines += [f"- {j['name']}, {j['year']}: {j['changePoints']:+.1f} points" for j in q["largeRecentJumps"]] or ["None."]
    r = meta["reconciliation"]
    if r:
        lines += ["", "## Aggregation check", "",
                  f"{r['region']}, {r['year']}: the World Bank's regional aggregate implies {r['publishedDeficit']:,} people without "
                  f"access. Summing our {r['countries']} country rows gives {r['recomputedDeficit']:,} ({r['differencePct']:+.4f}%)."]
    return "\n".join(lines) + "\n"


def number(value, digits: int | None = None):
    if pd.isna(value):
        return None
    return round(float(value), digits) if digits is not None else float(value)


def people(value):
    return None if pd.isna(value) else int(round(float(value)))


def build() -> tuple[dict, dict, dict, pd.DataFrame, pd.DataFrame]:
    countries, config, sources = load_countries(), load_model_config(), load_sources()
    raw = load_json(RAW_DIR / "source.json")
    names = {c["iso3"]: c["name"] for c in countries}
    panel, years = load_panel(countries, config["historyStartYear"])
    panel = add_derived(panel)

    fits, entries, history = {}, [], {}
    for country in countries:
        group = panel[panel["iso3"] == country["iso3"]]
        pop = {int(y): float(v) for y, v in zip(group["year"], group["population"]) if pd.notna(v)}
        acc = {int(y): float(v) for y, v in zip(group["year"], group["access_rate"]) if pd.notna(v)}
        fit = fit_country(pop, acc, config["weights"], min_changes=config["minAnnualChanges"],
                          universal_threshold=config["universalAccessThresholdPct"])
        fits[country["iso3"]] = fit
        entries.append({
            **country, "status": fit.status, "baseYear": fit.base_year, "accessRate": fit.access_rate,
            "electrified": fit.electrified, "populationYear": fit.population_year, "population": fit.population,
            "universal": fit.universal, "annualPopulation": fit.annual_population,
            "annualElectrified": fit.annual_electrified, "changesUsed": fit.changes_used,
        })
        history[country["iso3"]] = {
            "population": [people(v) for v in group["population"]],
            "accessRate": [number(v) for v in group["access_rate"]],
        }

    active = [f for f in fits.values() if f.base_year is not None]
    if not active:
        raise DataError("No country has usable data")

    total = build_aggregate(panel).set_index("year").reindex(years)
    now = datetime.now(timezone.utc)
    position = year_position(now, config["referenceMonth"], config["referenceDay"])
    deficit = sum(evaluate(f, position)[2] for f in active)
    check_results(panel, fits, total, config, now)

    meta = {
        "schemaVersion": 1,
        "modelVersion": config["modelVersion"],
        "model": config,
        "retrievedAt": raw["retrievedAt"],
        "processedAt": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "latestAccessYear": int(panel.dropna(subset=["access_rate"])["year"].max()),
        "latestPopulationYear": int(panel.dropna(subset=["population"])["year"].max()),
        "deficitWhenProcessed": round(deficit),
        "sources": [
            {"code": code, "name": info["name"], "page": info["page"], "request": info["request"],
             "sourceLastUpdated": info["sourceLastUpdated"]}
            for code, info in raw["indicators"].items()
        ],
        "licence": sources["licence"], "licenceUrl": sources["licenceUrl"],
        "reconciliation": reconcile_with_world_bank(panel),
        "quality": quality_summary(panel, fits, names),
    }
    countries_out = {"schemaVersion": 1, "modelVersion": config["modelVersion"], "countries": entries}
    historical = {
        "schemaVersion": 1, "years": years, "countries": history,
        "africa": {
            # Population of the countries with an access rate that year, so that
            # with + without always equals the population shown beside them.
            "population": [people(v) for v in total["population"]],
            "withAccess": [people(v) for v in total["with_access"]],
            "withoutAccess": [people(v) for v in total["without_access"]],
            "accessRate": [number(v, 4) for v in total["access_rate"]],
            "countries": [people(v) for v in total["countries"]],
            "populationAllCountries": [people(v) for v in panel.groupby("year")["population"].sum(min_count=1)],
        },
    }
    return countries_out, historical, meta, panel, total


def check_results(panel: pd.DataFrame, fits: dict, total: pd.DataFrame, config: dict, now: datetime) -> None:
    """Last line of defence: refuse to publish numbers that break an identity."""
    rows = panel.dropna(subset=["access_rate", "population"])
    if ((rows["with_access"] + rows["without_access"] - rows["population"]).abs() > 1e-3).any():
        raise DataError("with + without does not equal population")
    summed = rows.groupby("year")["without_access"].sum()
    if ((summed - total["without_access"].dropna()).abs() > 1e-3).any():
        raise DataError("Continental total does not equal the sum of countries")
    end = datetime(config["targetYear"] + 1, 1, 1, tzinfo=timezone.utc)
    for moment in (now, end):
        position = year_position(moment, config["referenceMonth"], config["referenceDay"])
        for iso, fit in fits.items():
            if fit.base_year is None:
                continue
            population, electrified, deficit = evaluate(fit, position)
            if not (population > 0 and 0 <= electrified <= population and deficit >= 0):
                raise DataError(f"{iso}: projection out of bounds at {moment:%Y-%m-%d}")


def tidy_csv(panel: pd.DataFrame, countries: list[dict]) -> pd.DataFrame:
    info = pd.DataFrame(countries)
    out = panel.merge(info, on="iso3")
    for column in ("population", "with_access", "without_access", "population_change", "with_access_change", "without_access_change"):
        out[column] = out[column].round().astype("Int64")
    out = out.rename(columns={
        "name": "country", "access_rate": "access_rate_pct", "with_access": "population_with_access",
        "without_access": "population_without_access", "population_change": "annual_change_population",
        "with_access_change": "annual_change_with_access", "without_access_change": "annual_change_without_access",
    })
    return out[["iso3", "country", "region", "year", "population", "access_rate_pct", "population_with_access",
                "population_without_access", "annual_change_population", "annual_change_with_access",
                "annual_change_without_access"]].sort_values(["iso3", "year"])


def main() -> int:
    try:
        countries_out, historical, meta, panel, total = build()
        with all_or_nothing(PUBLIC_DATA_DIR) as staging:
            write_json(staging / "countries.json", countries_out, compact=True)
            write_json(staging / "historical.json", historical, compact=True)
            write_json(staging / "metadata.json", meta)
            tidy_csv(panel, load_countries()).to_csv(staging / "electricity-access.csv", index=False, lineterminator="\n")
            africa = total.dropna(subset=["without_access"]).reset_index()
            for column in ("population", "with_access", "without_access", "countries", "population_all_countries"):
                africa[column] = africa[column].round().astype("int64")
            africa["access_rate"] = africa["access_rate"].round(4)
            africa = africa.rename(columns={
                "population": "population_of_countries_with_data", "with_access": "population_with_access",
                "without_access": "population_without_access", "countries": "countries_with_data", "access_rate": "access_rate_pct",
            })
            africa.to_csv(staging / "africa-total.csv", index=False, lineterminator="\n")
    except (DataError, KeyError, ValueError, OSError) as error:
        print(f"Processing failed: {error}\nThe published files have been kept.", file=sys.stderr)
        return 1

    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "docs" / "DATA_QUALITY.md").write_text(quality_markdown(meta), encoding="utf-8")
    print(quality_markdown(meta))
    print(f"Modelled deficit at {meta['processedAt']}: {meta['deficitWhenProcessed']:,}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
