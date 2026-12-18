"""Backtest the forecast against history and compare it with simpler rules.

    python scripts/backtest.py

For every origin year T the model is fitted using data up to T only, projected
one to five years ahead, and compared with what was later published.

Writes public/data/backtest.json and docs/BACKTEST.md.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pandas as pd

from common import PUBLIC_DATA_DIR, RAW_DIR, ROOT, all_or_nothing, load_countries, load_model_config, load_sources, write_json
from model import evaluate, fit_country, year_position

FIRST_ORIGIN = 2010
HORIZONS = (1, 2, 3, 4, 5)

# The alternative that leans on recent years, most recent first.
RECENCY_WEIGHTS = [0.4, 0.25, 0.15, 0.12, 0.08]


def load_series() -> tuple[dict, dict]:
    spec = load_sources()["indicators"]

    def read(code: str) -> dict:
        frame = pd.read_csv(RAW_DIR / f"{code}.csv")
        return {iso: dict(zip(g["year"].astype(int), g["value"].astype(float))) for iso, g in frame.groupby("iso3")}

    return read(spec["population"]["code"]), read(spec["access"]["code"])


def same(a: list[float], b: list[float]) -> bool:
    return len(a) == len(b) and all(abs(x - y) < 1e-9 for x, y in zip(a, b))


def used_method(config: dict) -> str:
    """Which of the compared rules the site is using, from config/model.json."""
    if same(config["weights"], [0.2] * 5):
        return "simple"
    return "weighted" if same(config["weights"], RECENCY_WEIGHTS) else "custom"


def methods(config: dict) -> dict[str, dict]:
    rules = {"custom": {"label": "Custom weights", "weights": config["weights"]}} if used_method(config) == "custom" else {}
    return rules | {
        "simple": {"label": "Simple five-year average", "weights": [0.2] * 5},
        "weighted": {"label": "Average weighted to recent years", "weights": RECENCY_WEIGHTS},
        "latest": {"label": "Most recent annual change", "weights": [1.0]},
        "constant": {"label": "Constant access rate", "weights": config["weights"]},
    }


def project(population: dict, access: dict, origin: int, method: str, weights: list[float], config: dict):
    """Fit on data up to and including origin. Return the fit, or None."""
    pop = {y: v for y, v in population.items() if y <= origin}
    acc = {y: v for y, v in access.items() if y <= origin}
    if origin not in acc:
        return None
    fit = fit_country(
        pop, acc, weights, min_changes=1 if method == "latest" else config["minAnnualChanges"],
        universal_threshold=config["universalAccessThresholdPct"],
    )
    if method == "constant":
        fit = replace(fit, annual_electrified=None)
    return fit


def run(config: dict) -> dict:
    countries = [c["iso3"] for c in load_countries()]
    population, access = load_series()
    last_year = max(max(s) for s in access.values())
    rows = []
    for method, spec in methods(config).items():
        for origin in range(FIRST_ORIGIN, last_year):
            fits = {
                iso: project(population[iso], access.get(iso, {}), origin, method, spec["weights"], config)
                for iso in countries
            }
            for horizon in HORIZONS:
                year = origin + horizon
                if year > last_year:
                    continue
                usable = [iso for iso in countries if fits[iso] and year in access[iso]]
                predicted = {iso: evaluate(fits[iso], float(year))[2] for iso in usable}
                actual = {iso: population[iso][year] * (1 - access[iso][year] / 100) for iso in usable}
                start = {iso: population[iso][origin] * (1 - access[iso][origin] / 100) for iso in usable}
                p, a, s = (sum(d.values()) for d in (predicted, actual, start))
                rows.append({
                    "method": method, "origin": origin, "horizon": horizon, "countries": len(usable),
                    "predicted": p, "actual": a,
                    "errorPct": 100 * (p - a) / a,
                    "directionCorrect": (p < s) == (a < s),
                    # Country-level miss, expressed in points of national population.
                    "countryErrorPoints": sum(
                        abs(predicted[i] - actual[i]) / population[i][year] * 100 for i in usable
                    ) / len(usable),
                })
    frame = pd.DataFrame(rows)

    summary = []
    for method, spec in methods(config).items():
        own = frame[frame["method"] == method]
        by_horizon = []
        for horizon, group in own.groupby("horizon"):
            by_horizon.append({
                "horizon": int(horizon),
                "tests": int(len(group)),
                "meanAbsErrorPct": round(float(group["errorPct"].abs().mean()), 2),
                "meanErrorPct": round(float(group["errorPct"].mean()), 2),
                "maxAbsErrorPct": round(float(group["errorPct"].abs().max()), 2),
                "countryErrorPoints": round(float(group["countryErrorPoints"].mean()), 2),
                "directionCorrect": int(group["directionCorrect"].sum()),
            })
        summary.append({"method": method, "label": spec["label"], "horizons": by_horizon})

    return {
        "modelVersion": config["modelVersion"],
        "used": used_method(config),
        "firstOrigin": FIRST_ORIGIN,
        "lastOrigin": last_year - 1,
        "lastYear": last_year,
        "methods": summary,
        "sensitivity": sensitivity(config, countries, population, access),
    }


def sensitivity(config: dict, countries: list[str], population: dict, access: dict) -> list[dict]:
    """Today's headline figures under each alternative rule, on current data."""
    month, day = config["referenceMonth"], config["referenceDay"]
    now = datetime.now(timezone.utc)
    position = year_position(now, month, day)
    before = year_position(now - timedelta(days=1), month, day)
    out = []
    for method, spec in methods(config).items():
        deficit = change = 0.0
        for iso in countries:
            if not access.get(iso):
                continue
            fit = fit_country(
                population[iso], access[iso], spec["weights"],
                min_changes=1 if method == "latest" else config["minAnnualChanges"],
                universal_threshold=config["universalAccessThresholdPct"],
            )
            if method == "constant":
                fit = replace(fit, annual_electrified=None)
            deficit += evaluate(fit, position)[2]
            # Modelled change over the last 24 hours.
            change += evaluate(fit, position)[2] - evaluate(fit, before)[2]
        out.append({
            "method": method, "label": spec["label"],
            "deficit": round(deficit), "annualChange": round(change / (position - before)), "dailyChange": round(change),
        })
    return out


def to_markdown(result: dict) -> str:
    """Tables only. The interpretation lives in METHODOLOGY.md."""
    def name(row: dict) -> str:
        return f"**{row['label']} (used on the site)**" if row["method"] == result["used"] else row["label"]

    lines = [
        "# Backtest results", "",
        "Generated by `scripts/backtest.py`. Do not edit by hand.", "",
        f"Origins {result['firstOrigin']} to {result['lastOrigin']}, tested against published data up to "
        f"{result['lastYear']}. Each forecast uses only data up to its origin year.", "",
        "## Continental deficit: mean absolute error (%)", "",
    ]

    def table(key: str, fmt) -> list[str]:
        head = "| Method | " + " | ".join(f"{h} year{'s' if h > 1 else ''}" for h in HORIZONS) + " |"
        out = [head, "|---|" + "---:|" * len(HORIZONS)]
        for m in result["methods"]:
            out.append(f"| {name(m)} | " + " | ".join(fmt(h) for h in m["horizons"]) + " |")
        return out + [""]

    lines += table("", lambda h: f"{h['meanAbsErrorPct']:.2f}")
    lines += ["## Continental deficit: mean error (%), positive means too high", ""]
    lines += table("", lambda h: f"{h['meanErrorPct']:+.2f}")
    lines += ["## Continental deficit: largest single miss (%)", ""]
    lines += table("", lambda h: f"{h['maxAbsErrorPct']:.2f}")
    lines += ["## Country level: mean absolute error, points of national population", ""]
    lines += table("", lambda h: f"{h['countryErrorPoints']:.2f}")
    lines += ["## Direction of continental change called correctly", ""]
    lines += table("", lambda h: f"{h['directionCorrect']}/{h['tests']}")
    lines += [
        "## Headline figures under each rule, on current data", "",
        "| Method | Estimated deficit | Net change per year | Net change per day |", "|---|---:|---:|---:|",
    ]
    lines += [f"| {name(s)} | {s['deficit']:,} | {s['annualChange']:+,} | {s['dailyChange']:+,} |" for s in result["sensitivity"]]
    return "\n".join(lines) + "\n"


def main() -> int:
    result = run(load_model_config())
    with all_or_nothing(PUBLIC_DATA_DIR) as staging:
        write_json(staging / "backtest.json", result)
    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "docs" / "BACKTEST.md").write_text(to_markdown(result), encoding="utf-8")
    print(to_markdown(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
