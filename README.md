# Proposed Residence — Mr. Shyam, Bengaluru · Interactive 3D

An interactive 3D model generated from the architect's AutoCAD floor plans (Ground, First, Second and Terrace floors).

**Live:** https://sathvik-bharadwaj.github.io/shyam-residence-3d/

## Using it
- **Orbit** (default): drag to rotate, right-drag to pan, scroll to zoom. *Top view* for a plan view.
- **Floors**: *All*, *Isolate* a single floor, or *Cut-away* to hide everything above the selected floor and look inside.
- **Walk**: first-person walk-through. `W A S D` / arrows to move, mouse to look, `Shift` to run, `Esc` to release. Stairs are climbable between all floors. On phones, use the on-screen joystick.
- **Click a room** for its written size, modelled clear size and area.
- **Measure**: click two points to get a distance in ft-in and metres.
- **Assumptions & checks**: every value not written on the drawing, and the automated accuracy report.

## How accuracy is ensured
1. The PDF is a vector export from AutoCAD. Walls, columns and dimension ticks were extracted from the vector geometry per sheet, registered with the overall 34'-5" × 39'-7" dimensions, then snapped so that every **written** dimension holds (the drawing says "follow written dimensions only").
2. All geometry lives in `data/*.json` (inches; schema in `SPEC.md`). The 3D scene is generated only from this data.
3. `checker/check.mjs` independently parses every window/door tag from the drawing and verifies room clear sizes, opening width/sill/lintel, storey heights, cross-floor alignment of the lift and stairs, and stair risers. The deploy fails if any check is off by more than 1%. Current result: **0 failures, max error 0.40%**.

## Development
```bash
node checker/check.mjs          # accuracy report -> data/checks.json
cd app && npm ci && npm run dev  # local viewer
npm run build                    # static build in app/dist
```
Deployed to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`.
