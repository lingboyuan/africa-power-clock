"""Download World Bank indicators into data/raw/.

    python scripts/fetch_data.py

Every request, check and write happens before the existing snapshot is touched.
If anything fails, the last valid snapshot stays exactly as it was and the
script exits with a non-zero status.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests

from common import RAW_DIR, DataError, all_or_nothing, load_countries, load_json, load_model_config, load_sources, write_json

PER_PAGE = 20000
TIMEOUT_SECONDS = 120
MAX_ATTEMPTS = 5
USER_AGENT = "africa-power-clock (open-source public-interest project)"

# A refresh that loses more than this share of observations is rejected.
MAX_OBSERVATION_LOSS = 0.02


def get_json(session: requests.Session, url: str, params: dict, *, sleep=time.sleep):
    """GET with retries and exponential backoff on network and server errors."""
    last_error: Exception | None = None
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            response = session.get(url, params=params, timeout=TIMEOUT_SECONDS)
            if response.status_code == 429 or response.status_code >= 500:
                raise requests.HTTPError(f"HTTP {response.status_code}")
            if response.status_code >= 400:
                raise DataError(f"{url} returned HTTP {response.status_code}; not retrying")
            # The API sometimes prefixes the body with a byte-order mark.
            return json.loads(response.content.decode("utf-8-sig"))
        except (requests.RequestException, ValueError) as error:
            last_error = error
            if attempt < MAX_ATTEMPTS:
                delay = 2**attempt
                print(f"  attempt {attempt} failed ({error}); retrying in {delay}s", file=sys.stderr)
                sleep(delay)
    raise DataError(f"{url} failed after {MAX_ATTEMPTS} attempts: {last_error}")


def fetch_indicator(
    session: requests.Session, api_base: str, code: str, iso3: list[str], start: int, end: int, *, sleep=time.sleep
) -> tuple[list[dict], str | None]:
    """Return every record for one indicator, following pagination."""
    url = f"{api_base}/country/{';'.join(iso3)}/indicator/{code}"
    records: list[dict] = []
    page, pages, last_updated = 1, 1, None
    while page <= pages:
        payload = get_json(
            session,
            url,
            {"format": "json", "per_page": PER_PAGE, "date": f"{start}:{end}", "page": page},
            sleep=sleep,
        )
        # Errors arrive with HTTP 200 as [{"message": [...]}].
        if not isinstance(payload, list) or len(payload) < 2 or not isinstance(payload[1], list):
            raise DataError(f"Unexpected response for {code}: {json.dumps(payload)[:300]}")
        header, rows = payload
        pages = int(header.get("pages") or 1)
        last_updated = header.get("lastupdated") or last_updated
        records.extend(rows)
        page += 1
    expected = int(header.get("total") or 0)
    if len(records) != expected:
        raise DataError(f"{code}: received {len(records)} records, the API reported {expected}")
    return records, last_updated


def to_frame(records: list[dict], allowed: set[str]) -> pd.DataFrame:
    """Standardise API records to iso3, year, value.

    Rows whose ISO3 code is not in the explicit allow-list are discarded, which
    is what keeps regional and income-group aggregates out of the totals.
    Missing values are dropped. They are never replaced with zero.
    """
    rows = [
        {"iso3": r.get("countryiso3code"), "year": r.get("date"), "value": r.get("value")}
        for r in records
        if r.get("countryiso3code") in allowed
    ]
    frame = pd.DataFrame(rows, columns=["iso3", "year", "value"])
    frame["year"] = pd.to_numeric(frame["year"], errors="raise").astype(int)
    frame["value"] = pd.to_numeric(frame["value"], errors="coerce")
    frame = frame.dropna(subset=["value"])
    duplicated = frame.duplicated(["iso3", "year"], keep=False)
    if duplicated.any():
        raise DataError(f"Duplicate country-years received: {frame[duplicated].head().to_dict('records')}")
    return frame.sort_values(["iso3", "year"]).reset_index(drop=True)


def validate_values(kind: str, frame: pd.DataFrame, expected: set[str]) -> None:
    """Reject values that cannot be right. Coverage gaps are reported later."""
    if frame.empty:
        raise DataError(f"No {kind} observations received")
    if kind == "access":
        bad = frame[(frame["value"] < 0) | (frame["value"] > 100)]
        if not bad.empty:
            raise DataError(f"Access rates outside 0-100%: {bad.head().to_dict('records')}")
    else:
        bad = frame[frame["value"] <= 0]
        if not bad.empty:
            raise DataError(f"Non-positive population: {bad.head().to_dict('records')}")
        missing = expected - set(frame["iso3"])
        if missing:
            raise DataError(f"No population data for: {sorted(missing)}")


def check_against_previous(kind: str, new: pd.DataFrame, previous_path: Path) -> None:
    """Refuse a download that has lost data compared with the last snapshot."""
    if not previous_path.exists():
        return
    old = pd.read_csv(previous_path)
    if new["year"].max() < old["year"].max():
        raise DataError(f"{kind}: latest year went backwards ({old['year'].max()} to {new['year'].max()})")
    if len(new) < len(old) * (1 - MAX_OBSERVATION_LOSS):
        raise DataError(f"{kind}: observations fell from {len(old)} to {len(new)}")
    lost = set(old["iso3"]) - set(new["iso3"])
    if lost:
        raise DataError(f"{kind}: countries disappeared from the source: {sorted(lost)}")


def save_frame(frame: pd.DataFrame, path: Path, kind: str) -> str:
    """Write a CSV and return its SHA-256."""
    output = frame.copy()
    if kind == "population":
        output["value"] = output["value"].round().astype("int64")
    output.to_csv(path, index=False, lineterminator="\n")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def store_snapshot(frames: dict[str, pd.DataFrame], source: dict, raw_dir: Path = RAW_DIR) -> None:
    """Validate and store a complete snapshot, or change nothing at all."""
    countries = {c["iso3"] for c in load_countries()}
    sources = load_sources()
    aggregates = set(sources["referenceAggregates"])
    with all_or_nothing(raw_dir) as staging:
        source["files"] = {}
        reference = []
        for kind, spec in sources["indicators"].items():
            frame = frames[kind]
            own = frame[frame["iso3"].isin(countries)].reset_index(drop=True)
            validate_values(kind, own, countries)
            filename = f"{spec['code']}.csv"
            check_against_previous(kind, own, raw_dir / filename)
            source["files"][filename] = {"sha256": save_frame(own, staging / filename, kind), "observations": len(own)}
            ref = frame[frame["iso3"].isin(aggregates)].copy()
            ref.insert(0, "indicator", spec["code"])
            reference.append(ref)
        # World Bank regional aggregates are stored apart from country data and
        # used only to test our own aggregation. They never enter a total.
        pd.concat(reference).to_csv(staging / "reference-aggregates.csv", index=False, lineterminator="\n")
        write_json(staging / "source.json", source)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=RAW_DIR)
    parser.add_argument("--api-base", default=None, help="Override the API address (used in tests)")
    args = parser.parse_args(argv)

    sources = load_sources()
    api_base = args.api_base or sources["apiBase"]
    start = load_model_config()["historyStartYear"]
    end = datetime.now(timezone.utc).year
    countries = [c["iso3"] for c in load_countries()]
    requested = countries + sources["referenceAggregates"]

    frames, indicators = {}, {}
    try:
        with requests.Session() as session:
            session.headers["User-Agent"] = USER_AGENT
            for kind, spec in sources["indicators"].items():
                print(f"Fetching {spec['code']} for {len(countries)} countries, {start}-{end}")
                records, last_updated = fetch_indicator(session, api_base, spec["code"], requested, start, end)
                frames[kind] = to_frame(records, set(requested))
                indicators[spec["code"]] = {
                    "name": spec["name"],
                    "page": spec["page"],
                    "request": f"{sources['apiBase']}/country/{';'.join(requested)}/indicator/{spec['code']}"
                    f"?format=json&per_page={PER_PAGE}&date={start}:{end}",
                    "sourceLastUpdated": last_updated,
                }
        store_snapshot(
            frames,
            {
                "retrievedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
                "retrievedBy": "scripts/fetch_data.py",
                "licence": sources["licence"],
                "licenceUrl": sources["licenceUrl"],
                "indicators": indicators,
            },
            args.raw_dir,
        )
    except DataError as error:
        print(f"\nRefresh failed: {error}\nThe previous snapshot has been kept.", file=sys.stderr)
        return 1

    source = load_json(args.raw_dir / "source.json")
    for name, info in source["files"].items():
        print(f"Stored {name}: {info['observations']} observations")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
