# Proposed Residence — Mr. Shyam, Bengaluru · Interactive 3D

An interactive 3D model generated from the architect's AutoCAD floor plans (Ground, First, Second and Terrace floors).

**Live:** https://sathvik-bharadwaj.github.io/shyam-residence-3d/

## Using it
- **Orbit** (default): drag to rotate, right-drag to pan, scroll to zoom. *Top view* for a plan view.
- **Floors**: *All*, *Isolate* a single floor, or *Cut-away* to hide everything above the selected floor and look inside.
- **Walk**: first-person walk-through starting on the road in front of the entrance gate.
  `W A S D` / arrows move · mouse looks · `Shift` runs · **`E` opens and closes doors, shutters and gates and calls the lift** ·
  `M` minimap · `H` key legend · `Esc` releases the mouse. Walls, glass, railings, furniture, stairs and neighbouring
  buildings are solid. The lift rides between G / 1 / 2 / T. On phones use the on-screen joystick and the *use* button.
- **Graphics**: *Auto / High / Medium / Low* and *Day / Evening / Night* in the side panel (`?q=high`, `?time=night` in the URL).
- **Surroundings**: the real street layout and building footprints ~230 m around the plot (111, 3rd Cross Rd, Saraswathi Nagar,
  Vijayanagar, Bengaluru) from OpenStreetMap and Overture Maps open data; neighbouring facades are generated, not surveyed.
  Attribution: `app/public/context/ATTRIBUTION.md`. Rebuild with `app/scripts/context/build-context.mjs`.
- **Click a room** for its written size, modelled clear size and area. **Measure**: click two points.
- **Assumptions & checks**: every value not written on the drawing, and the automated accuracy report.

## What is modelled from what
- **Plans** (`data/*.json`): walls, openings, rooms, stairs, lift — the written dimensions of the CAD drawing.
- **Elevation renders**: facade dressing (charcoal frames, fluted cladding, marble niches, teak windows, wall lights) in
  `app/src/geometry/facade.ts` and `windows.ts`, positioned from the plan data.
- **Interiors** (`app/src/interior.ts`): the architect's drawn furniture kept in place, the rest furnished procedurally
  (`app/src/geometry/furniture/`). Textures are CC0 (Poly Haven, ambientCG); credits sit beside them in `app/public/textures/`.

## How accuracy is ensured
1. The PDF is a vector export from AutoCAD. Walls, columns and dimension ticks were extracted from the vector geometry per sheet, registered with the overall 34'-5" × 39'-7" dimensions, then snapped so that every **written** dimension holds (the drawing says "follow written dimensions only").
2. All geometry lives in `data/*.json` (inches; schema in `SPEC.md`). The 3D scene is generated only from this data.
3. `checker/check.mjs` independently parses every window/door tag from the drawing and verifies room clear sizes, opening width/sill/lintel, storey heights, cross-floor alignment of the lift and stairs, and stair risers. The deploy fails if any check is off by more than 1%. Current result: **0 failures, max error 0.40%**.

## Development
```bash
node checker/check.mjs          # accuracy report -> data/checks.json
cd app && npm ci && npm run dev  # local viewer
npx tsx scripts/walk-test.ts     # walk-mode collision regression suite (must print RESULT: PASS)
npx tsx scripts/check-placement.mts  # furniture vs walls / doors / slabs
npx tsx scripts/governor-test.ts     # Auto-quality rule (holds Medium down to ~38 fps before dropping to Low)
npm run build                    # static build in app/dist
```
Deployed to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`.
