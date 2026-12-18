"""Download, validation and failure safety, against a local stand-in for the API.

Every value served here is synthetic. Nothing is written outside tmp_path.
"""

import hashlib
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import pandas as pd
import pytest

import fetch_data
import process_data
from common import DataError, all_or_nothing, load_countries, load_sources

CODES = [c["iso3"] for c in load_countries()]
AGGREGATES = load_sources()["referenceAggregates"]


def record(iso: str, year: int, value, code: str) -> dict:
    return {
        "indicator": {"id": code, "value": code}, "country": {"id": iso[:2], "value": iso}, "countryiso3code": iso,
        "date": str(year), "value": value, "unit": "", "obs_status": "", "decimal": 1,
    }


class FakeApi:
    """Serves the World Bank's response format, with faults that tests can switch on."""

    def __init__(self):
        self.page_size = 500
        self.fail_first = 0  # number of requests answered with HTTP 503
        self.body = None  # a fixed response, for malformed replies
        self.access = lambda iso, year: None if year == 2025 else 40.0 + (year - 2000)
        self.population = lambda iso, year: 1_000_000 + 25_000 * (year - 2000)
        self.requests = 0
        api = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                api.requests += 1
                if api.requests <= api.fail_first:
                    self.send_response(503)
                    self.end_headers()
                    return
                body = api.body if api.body is not None else api.respond(self.path)
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body.encode("utf-8"))

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/v2"

    def respond(self, path: str) -> str:
        parsed = urlparse(path)
        _, _, _, iso_list, _, code = parsed.path.split("/")
        page = int(parse_qs(parsed.query)["page"][0])
        value = self.access if code == "EG.ELC.ACCS.ZS" else self.population
        rows = [record(i, y, value(i, y), code) for i in iso_list.split(";") for y in range(2025, 1999, -1)]
        # An uninvited aggregate, as the "all countries" endpoint would send.
        rows.append(record("WLD", 2024, 91.9, code))
        pages = -(-len(rows) // self.page_size)
        header = {"page": page, "pages": pages, "per_page": self.page_size, "total": len(rows), "lastupdated": "2026-01-01"}
        return "\ufeff" + json.dumps([header, rows[(page - 1) * self.page_size : page * self.page_size]])


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(fetch_data.time, "sleep", lambda seconds: None)
    monkeypatch.setattr(fetch_data.get_json, "__kwdefaults__", {"sleep": lambda seconds: None})
    monkeypatch.setattr(fetch_data.fetch_indicator, "__kwdefaults__", {"sleep": lambda seconds: None})
    for name in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
        monkeypatch.delenv(name, raising=False)
    fake = FakeApi()
    yield fake
    fake.server.shutdown()


def refresh(api, raw_dir):
    return fetch_data.main(["--raw-dir", str(raw_dir), "--api-base", api.url])


def fingerprint(folder):
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(folder.iterdir())}


def test_download_follows_pages_and_drops_aggregates(api, tmp_path):
    assert refresh(api, tmp_path) == 0
    assert api.requests > 2  # several pages per indicator
    access = pd.read_csv(tmp_path / "EG.ELC.ACCS.ZS.csv")
    assert set(access["iso3"]) == set(CODES)
    assert len(access) == 54 * 25  # 2025 is null, so it is absent rather than zero
    assert access["value"].min() > 0
    reference = pd.read_csv(tmp_path / "reference-aggregates.csv")
    assert set(reference["iso3"]) == set(AGGREGATES)
    source = json.loads((tmp_path / "source.json").read_text())
    assert source["retrievedAt"].endswith("Z")
    assert source["files"]["SP.POP.TOTL.csv"]["observations"] == 54 * 26


def test_recovers_from_temporary_server_errors(api, tmp_path):
    api.fail_first = 3
    assert refresh(api, tmp_path) == 0


@pytest.mark.parametrize(
    "fault",
    [
        lambda a: setattr(a, "fail_first", 10_000),
        lambda a: setattr(a, "body", "<html>Service unavailable</html>"),
        lambda a: setattr(a, "body", json.dumps([{"message": [{"id": "120", "value": "Invalid value"}]}])),
        lambda a: setattr(a, "body", json.dumps([{"page": 1, "pages": 1, "total": 0}, None])),
        lambda a: setattr(a, "access", lambda iso, year: 140.0),
        lambda a: setattr(a, "access", lambda iso, year: None),
        lambda a: setattr(a, "population", lambda iso, year: -5),
        lambda a: setattr(a, "population", lambda iso, year: None if iso == "NGA" else 1_000_000),
        lambda a: setattr(a, "access", lambda iso, year: 50.0 if year < 2020 else None),
        lambda a: setattr(a, "access", lambda iso, year: None if iso in CODES[:3] or year == 2025 else 50.0),
    ],
    ids=["outage", "not-json", "api-error", "empty", "rate-above-100", "all-null", "negative", "country-lost", "years-lost", "coverage-lost"],
)
def test_failed_refresh_keeps_the_last_good_snapshot(api, tmp_path, fault):
    assert refresh(api, tmp_path) == 0
    before = fingerprint(tmp_path)
    fault(api)
    assert refresh(api, tmp_path) == 1
    assert fingerprint(tmp_path) == before
    assert not list(tmp_path.parent.glob(".staging-*"))


def test_writes_are_all_or_nothing(tmp_path):
    target = tmp_path / "out"
    target.mkdir()
    (target / "a.txt").write_text("old")
    with pytest.raises(RuntimeError):
        with all_or_nothing(target) as staging:
            (staging / "a.txt").write_text("new")
            raise RuntimeError("stopped half way")
    assert (target / "a.txt").read_text() == "old"


def test_duplicate_rows_are_rejected():
    rows = [record("NGA", 2020, 50, "X"), record("NGA", 2020, 51, "X")]
    with pytest.raises(DataError):
        fetch_data.to_frame(rows, {"NGA"})


def test_processing_failure_keeps_published_files(tmp_path, monkeypatch, capsys):
    (tmp_path / "countries.json").write_text("last good")
    monkeypatch.setattr(process_data, "PUBLIC_DATA_DIR", tmp_path)
    monkeypatch.setattr(process_data, "RAW_DIR", tmp_path / "missing")
    assert process_data.main() == 1
    assert (tmp_path / "countries.json").read_text() == "last good"


@pytest.fixture
def panel():
    countries = load_countries()
    frame, _ = process_data.load_panel(countries, 2000)
    return process_data.add_derived(frame)


def test_published_identity_holds_for_every_country_year(panel):
    rows = panel.dropna(subset=["access_rate"])
    assert ((rows["with_access"] + rows["without_access"]) - rows["population"]).abs().max() < 1e-6
    assert rows["access_rate"].between(0, 100).all()


def test_changes_balance(panel):
    rows = panel.dropna(subset=["without_access_change"])
    residual = rows["population_change"] - rows["with_access_change"] - rows["without_access_change"]
    assert residual.abs().max() < 1e-6


def test_continental_rate_is_weighted_by_population():
    panel = process_data.add_derived(pd.DataFrame({
        "iso3": ["BIG", "SML"], "year": [2024, 2024], "population": [900.0, 100.0], "access_rate": [20.0, 100.0],
    }))
    total = process_data.build_aggregate(panel).iloc[0]
    assert total["access_rate"] == pytest.approx(28)  # a simple average would say 60
    assert total["without_access"] == pytest.approx(720)


def test_country_without_an_access_rate_is_left_out_not_counted_as_zero():
    panel = process_data.add_derived(pd.DataFrame({
        "iso3": ["AAA", "BBB"], "year": [2024, 2024], "population": [100.0, 100.0], "access_rate": [50.0, float("nan")],
    }))
    total = process_data.build_aggregate(panel).iloc[0]
    assert (total["countries"], total["population"], total["without_access"]) == (1, 100, 50)


def test_aggregation_matches_the_world_bank(panel):
    result = process_data.reconcile_with_world_bank(panel)
    assert result["countries"] == 48
    assert abs(result["differencePct"]) < 0.5
