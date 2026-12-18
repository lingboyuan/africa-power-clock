#!/usr/bin/env bash
# Rebuild public/maps/africa.topo.json from Natural Earth (public domain).
# Needed only if the boundaries change. Requires Node; downloads mapshaper via npx.
#
#   ./scripts/build_map.sh
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
curl -fsSL -o "$WORK/countries.geojson" "$BASE/ne_50m_admin_0_countries.geojson"
curl -fsSL -o "$WORK/disputed.geojson" "$BASE/ne_50m_admin_0_breakaway_disputed_areas.geojson"

CODES="$(node -p 'JSON.stringify(JSON.parse(require("fs").readFileSync("config/countries.json")).map(c=>c.iso3))')"

# Natural Earth draws de facto borders. Three adjustments follow UN practice:
#   * Somaliland is merged into Somalia, the UN member state.
#   * The part of Western Sahara administered by Morocco (area B19) is taken out
#     of Morocco and joined to the rest of the territory (ESH). ESH is hatched
#     on the map and never given a value.
#   * South Sudan's code SDS becomes the ISO code SSD.
npx --yes mapshaper@0.6 -i "$WORK/countries.geojson" "$WORK/disputed.geojson" combine-files \
  -filter target=disputed 'BRK_A3 === "B19"' \
  -each target=disputed 'iso = "ESH"' \
  -each target=countries 'iso = {SOL: "SOM", SDS: "SSD", SAH: "ESH"}[ADM0_A3] || ADM0_A3' \
  -filter target=countries "$CODES.includes(iso) || iso === 'ESH'" \
  -erase target=countries source=disputed \
  -merge-layers target=countries,disputed force \
  -dissolve iso \
  -simplify weighted 32% keep-shapes \
  -clean \
  -rename-layers africa \
  -o format=topojson quantization=20000 id-field=iso drop-table public/maps/africa.topo.json
