# Shyam Residence 3D — shared data spec (single source of truth)

Project root: this folder. Source drawing: `drawings/plan.pdf` (4 pages, A3, vector export from AutoCAD).
Page 1 = GROUND, 2 = FIRST, 3 = SECOND, 4 = TERRACE. Renders at 200 dpi: `drawings/p-N.png`.

Python with PyMuPDF/numpy/opencv/shapely is at a local venv (`python -m venv venv && venv/bin/pip install pymupdf numpy opencv-python-headless shapely`)
(run with `-I`). Helper scripts in `tools/` (mask.py = wall mask raster, words.py = text with positions,
ticks.py = dimension tick finder, walls.py = filled primitives dump). Put any new scripts in `tools/`.

## Facts from the drawing (written values — these win over anything measured)
- Building outline 34'-5" (413") E–W × 39'-7" (475") N–S. Plot 34'0" × 39'0". West and South are roads.
- Floor-to-floor heights: GF 10'0" (120"), FF 11'0" (132"), SF 10'0" (120"), Terrace floor 10'0" (120").
  Finished floor elevations: GF 0, FF 120, SF 252, TF 372, roof of terrace rooms 492.
- External wall 6", internal wall 4". Columns = gray (0.5) filled rects in the PDF.
- Area statement: GF built-up 533 sqft, parking 684, setback 119; FF 1162; SF 1160; TEF 529.
- Window/door tags carry size, sill and lintel, e.g. `W1 6'0"X5'0" SILL @2'0" LINTEL @7'0"`.
  Door tags: `MD 4'0"x8'0"` main door, `RD 3'0"x7'0"`, `TD/UD 2'6"x7'0"`, `SD 6'0"X7'0"` sliding door, `V 2'6"X2'0"` ventilator.
- Notes: "DO NOT SCALE THE DRG. FOLLOW WRITTEN DIMENSIONS ONLY."

## Measuring the PDF
- In PDF points, the drawing is consistently to scale ≈ 0.790 in/pt (varies ±0.6% per page, so register EACH page separately).
- Dimension arrows/ticks are tiny gray (0.6) filled squares (≈2.8 pt) at both ends of each dimension line.
  The `34'-5"` dimension ticks give the west & east outer faces; `39'-7"` ticks give north & south outer faces.
- Walls are solid black; `tools/mask.py` renders a clean wall mask (morphological open removes text/lines).
  Gaps in the wall mask = openings (doors/windows). Windows are drawn as blue lines in the gap.
- Procedure: compute per-page transform px→inches from the overall ticks, extract wall rectangles from the mask,
  then SNAP every coordinate so that written room dimensions (clear, inside-face to inside-face) and wall
  thicknesses (6"/4") hold exactly. Measured positions are only used where nothing is written.

## Coordinate system (all JSON values in INCHES)
- Plan coords: origin (0,0) = SOUTH-WEST outer corner of the building outline. +x = East, +y = North.
  So the outline is x∈[0,413], y∈[0,475]. (The engine maps to three.js as X=x, Y=up, Z=-y, scaled to metres.)
- Elevations z in inches above ground-floor finished level.

## File: `data/<floor>.json` where floor ∈ ground | first | second | terrace

```jsonc
{
  "id": "first", "name": "First Floor", "page": 2,
  "elevation": 120,          // finished floor level of this storey (in)
  "height": 132,             // floor-to-floor height of this storey (in)
  "slabThickness": 5,        // structural slab under THIS floor's finish (assumed; ground floor = 0)
  "registration": { "inPerPt": 0.7952, "originPt": [x, y], "notes": "how computed" },

  "walls": [                 // centreline segments, axis-aligned unless the drawing really is angled
    { "id": "w1", "a": [x, y], "b": [x, y], "t": 6, "kind": "external" }
    // kind: external | internal | parapet | low ; optional "h": height in inches if NOT full storey
    // (full storey wall = from elevation up to next elevation − next slabThickness; engine handles that)
  ],
  "columns": [ { "id": "c1", "x": 0, "y": 0, "w": 9, "d": 18 } ],   // centre + size (in)

  "openings": [              // each opening is cut into exactly one wall
    { "id": "o1", "wall": "w1", "type": "window", "tag": "W1",
      "at": 120,             // distance along the wall from point a to the opening CENTRE (in)
      "width": 72, "sill": 24, "head": 84,
      "swing": "in-left"     // doors only, optional: in-left | in-right | out-left | out-right | sliding
    }
    // type: window | door | sliding | ventilator | opening (open archway, no leaf)
  ],

  "rooms": [
    { "id": "r1", "name": "LIVING", "label": "18'11\"X11'5\"", "labelDims": [227, 137],
      "poly": [[x,y],...],   // CLEAR interior polygon (inside wall faces), counter-clockwise
      "floor": "tile"        // tile | wood | parking | stone | terrace | grass | deck | bath
    }
  ],

  "slab": { "poly": [[x,y],...], "holes": [[[x,y],...]] },   // floor plate of this storey (holes = stair/lift voids)
  "stairs": [
    { "id": "s1", "steps": [ { "poly": [[x,y],...], "top": 5.7 } ] }  // each tread as a polygon; top = height of tread top ABOVE this floor's elevation
  ],
  "lift": { "poly": [[x,y],...] },                      // clear shaft polygon
  "railings": [ { "a": [x,y], "b": [x,y], "h": 36, "z": 0 } ],   // z = base height above this floor
  "furniture": [ { "type": "bed", "x": 0, "y": 0, "w": 72, "d": 78, "rot": 0 } ],
     // types: car | bed | sofa | tv_unit | dining | kitchen_counter | fridge | wc | basin | wardrobe | desk | plant | tree
     // x,y = centre; w along x, d along y BEFORE rotation; rot in degrees CCW
  "labels": [ { "text": "UP", "x": 0, "y": 0 } ],
  "assumptions": [ "anything not written on the drawing, one line each" ],
  "discrepancies": [ "written dims that don't add up, etc." ]
}
```

`data/ground.json` additionally has `"site": { "plot": [[x,y],...], "roads": [ {"poly": [...], "name": "WEST ROAD"} ], "setbackPolys": [...] }`.

## Accuracy rule
Every room's poly bounding box must match its `labelDims` within ±1% (aim for exact). Every opening's
width/sill/head must equal its tag. Openings must lie inside their wall's length. Walls of the same element
on different floors (lift shaft, stair core, outer walls) must align across floors (same plan coords).
