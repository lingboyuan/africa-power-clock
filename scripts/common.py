"""Paths, configuration and small helpers shared by the pipeline scripts."""

from __future__ import annotations

import json
import os
import shutil
import tempfile
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = ROOT / "config"
RAW_DIR = ROOT / "data" / "raw"
PUBLIC_DATA_DIR = ROOT / "public" / "data"


class DataError(RuntimeError):
    """Raised when data is missing, malformed or fails validation."""


def load_json(path: Path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def load_countries() -> list[dict]:
    countries = load_json(CONFIG_DIR / "countries.json")
    codes = {c["iso3"] for c in countries}
    if len(countries) != 54 or len(codes) != 54:
        raise DataError("config/countries.json must list exactly 54 unique countries")
    return countries


def load_model_config() -> dict:
    config = load_json(CONFIG_DIR / "model.json")
    weights = config["weights"]
    if not weights or any(w <= 0 for w in weights) or abs(sum(weights) - 1) > 1e-9:
        raise DataError("Model weights must be positive and sum to 1")
    return config


def load_sources() -> dict:
    return load_json(CONFIG_DIR / "sources.json")


def write_json(path: Path, payload, *, compact: bool = False) -> None:
    with open(path, "w", encoding="utf-8") as handle:
        if compact:
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        else:
            json.dump(payload, handle, ensure_ascii=False, indent=2, allow_nan=False)
        handle.write("\n")


@contextmanager
def all_or_nothing(destination: Path):
    """Write a set of files so that a failure never damages the existing ones.

    Files are written to a staging folder beside the destination. Only when the
    block finishes without an exception is each one moved into place with an
    atomic rename. If anything raises, the destination is left untouched.
    """
    destination.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=".staging-", dir=destination.parent))
    try:
        yield staging
        for item in sorted(staging.iterdir()):
            os.replace(item, destination / item.name)
    finally:
        shutil.rmtree(staging, ignore_errors=True)
