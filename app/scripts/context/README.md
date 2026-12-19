# Context (surroundings) data pipeline

`node scripts/context/build-context.mjs [--cache <dir>] [--fetch]` → writes `src/context/data.json` (~120 KB).

- `--cache <dir>` (default `scripts/context/.cache`, git-ignored) must contain
  - `osm_map.json` — OSM API 0.6 extract: `https://api.openstreetmap.org/api/0.6/map.json?bbox=77.5225,12.9652,77.5365,12.9788`
    (`--fetch` downloads it when missing);
  - `overture_buildings.geojson` — `pip install overturemaps` then
    `overturemaps download --bbox=77.5225,12.9652,77.5365,12.9788 -f geojson --type=building -o overture_buildings.geojson`.
- Geo-reference, plot-road pinning, storey overrides and hand-placed trees are constants at the top of the script.
- Output is in the model frame (x = plan East, y = plan North, metres, origin = SW outer corner of the house);
  plan North = true bearing 011.5° (`TRUE_NORTH_DEG = -11.5` in `src/context/index.ts`).
- Attribution: see `public/context/ATTRIBUTION.md`.
