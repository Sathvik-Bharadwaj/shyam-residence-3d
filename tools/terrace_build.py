"""Build data/terrace.json from page 4 (TERRACE FLOOR) of drawings/plan.pdf.
Registration: x_in = (px - 123.8) * 0.8 ; y_in = (839.76 - py) * 0.8  (PDF points, y down)."""
import pymupdf, json, sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S, OX, OY = 0.8, 123.8, 839.76
X = lambda px: (px - OX) * S
Y = lambda py: (OY - py) * S
q = lambda v: round(v * 4) / 4   # quarter-inch

doc = pymupdf.open(os.path.join(ROOT, 'drawings/plan.pdf')); page = doc[3]
cols = []
for it in page.get_drawings():
    f = it.get('fill'); r = it['rect']
    if f and round(f[0], 2) == 0.5 and r.x1 < 680 and r.y1 < 900 and r.width > 5:
        cx, cy = q(X((r.x0 + r.x1) / 2)), q(Y((r.y0 + r.y1) / 2))
        w, d = q(r.width * S), q(r.height * S)
        cols.append({"x": cx, "y": cy, "w": w, "d": d})
cols.sort(key=lambda c: (-c["y"], c["x"]))
for i, c in enumerate(cols): c["id"] = f"c{i+1}"
# snap columns so faces sit on the snapped wall faces (measured centres within 0.6in)
SNAP = {"c1": (12.25, 451), "c2": (183, 451), "c3": (178, 386), "c4": (246, 386), "c5": (378, 382),
        "c6": (7.25, 376), "c7": (178, 223), "c8": (373, 218), "c9": (16.5, 164), "c10": (173, 164),
        "c11": (378, 159), "c12": (22.5, 21), "c13": (378, 21), "c14": (183, 16)}
for c in cols: c["x"], c["y"] = SNAP[c["id"]]
cols = [{"id": c["id"], "x": c["x"], "y": c["y"], "w": c["w"], "d": c["d"]} for c in cols]

W = []
def wall(id, a, b, t, kind="external", **kw):
    W.append(dict(id=id, a=a, b=b, t=t, kind=kind, **kw))
# --- stair head room + lift core (outer faces: W x=174, E x=382, S y=214, N y=455)
wall("w1", [174, 451], [250, 451], 8)          # lift north wall (8" as drawn)
wall("w2", [250, 452], [382, 452], 6)          # core north wall (W1)
wall("w3", [379, 214], [379, 455], 6)          # core east wall (4 windows)
wall("w4", [174, 217], [382, 217], 6)          # core south wall
wall("w5", [177, 214], [177, 369], 6)          # core west wall (UD door)
wall("w6", [178, 369], [178, 455], 8)          # lift west wall
wall("w7", [174, 373], [250, 373], 8, "internal")  # lift south wall (lift door)
wall("w8", [246, 369], [246, 451], 8, "internal")  # lift east wall
# --- multipurpose room (outer faces W 18.5, E 179.5, S 12, N 168)
wall("w9", [18.5, 15], [179.5, 15], 6)         # south (W)
wall("w10", [176.5, 12], [176.5, 168], 6)      # east
wall("w11", [18.5, 165], [179.5, 165], 6)      # north (RD)
wall("w12", [21.5, 12], [21.5, 54], 6)         # west, south of bay
wall("w13", [21.5, 126], [21.5, 168], 6)       # west, north of bay
wall("w14", [5.75, 51], [24.5, 51], 6)         # bay cheek south
wall("w15", [5.75, 129], [24.5, 129], 6)       # bay cheek north
wall("w16", [8.75, 48], [8.75, 132], 6)        # bay front (BW seater window)
# --- parapets around open terrace (4" as drawn, h 42 assumed)
P = dict(kind="parapet", h=42)
wall("p1", [0, 453], [174, 453], 4, **P)       # north, west terrace
wall("p2", [2, 216], [2, 455], 4, **P)         # west edge (on outline)
wall("p3", [0, 218], [22.5, 218], 4, **P)      # south end of west strip
wall("p4", [20.5, 168], [20.5, 220], 4, **P)   # step beside MPR NW corner
wall("p5", [179.5, 14], [277.5, 14], 4, **P)   # south, in front of SE terrace west part
wall("p6", [275.5, 0], [275.5, 16], 4, **P)    # step
wall("p7", [273.5, 2], [382, 2], 4, **P)       # south edge SE terrace (on outline)
wall("p8", [380, 0], [380, 214], 4, **P)       # east edge SE terrace

O = [
 dict(id="o1", wall="w2", type="window", tag="W1", at=36, width=72, sill=24, head=84),
 dict(id="o2", wall="w3", type="window", tag="W4?", at=18, width=24, sill=36, head=96),
 dict(id="o3", wall="w3", type="window", tag="W4?", at=63, width=24, sill=36, head=96),
 dict(id="o4", wall="w3", type="window", tag="W4?", at=107, width=24, sill=36, head=96),
 dict(id="o5", wall="w3", type="window", tag="W4?", at=151, width=24, sill=36, head=96),
 dict(id="o6", wall="w5", type="door", tag="UD", at=33, width=30, sill=0, head=84, swing="in-right"),
 dict(id="o7", wall="w7", type="door", tag="LIFT DOOR", at=38, width=36, sill=0, head=84, swing="sliding"),
 dict(id="o8", wall="w9", type="window", tag="W", at=143, width=24, sill=36, head=84),
 dict(id="o9", wall="w11", type="door", tag="RD", at=28, width=36, sill=0, head=84, swing="in-right"),
 dict(id="o10", wall="w16", type="window", tag="BW", at=42, width=72, sill=24, head=84),
]

R = [
 dict(id="r1", name="MULTIPURPOSE ROOM", label="12'5\"X12'0\"", labelDims=[149, 144],
      poly=[[24.5, 18], [173.5, 18], [173.5, 162], [24.5, 162]], floor="tile"),
 dict(id="r1b", name="SEATER WINDOW BAY", label=None, labelDims=None,
      poly=[[11.75, 54], [24.5, 54], [24.5, 126], [11.75, 126]], floor="wood"),
 dict(id="r2", name="LIFT", label="5'0\"X5'10\"", labelDims=[60, 70],
      poly=[[182, 377], [242, 377], [242, 447], [182, 447]], floor="tile"),
 dict(id="r3", name="STAIR HEAD ROOM", label=None, labelDims=None,
      poly=[[180, 220], [376, 220], [376, 449], [250, 449], [250, 369], [180, 369]], floor="stone"),
 dict(id="r4", name="OPEN TERRACE", label=None, labelDims=None,
      poly=[[22.5, 168], [179.5, 168], [179.5, 214], [174, 214], [174, 451], [4, 451], [4, 220], [22.5, 220]], floor="terrace"),
 dict(id="r5", name="OPEN TERRACE", label=None, labelDims=None,
      poly=[[179.5, 16], [277.5, 16], [277.5, 4], [378, 4], [378, 214], [179.5, 214]], floor="terrace"),
]
stair_void = [[279, 220], [376, 220], [376, 377], [299, 377], [299, 341], [279, 341]]
skylight = [[279, 256], [339, 256], [339, 341], [279, 341]]
lift = [[182, 377], [242, 377], [242, 447], [182, 447]]

def lab(t, px, py): return {"text": t, "x": q(X(px)), "y": q(Y(py))}
data = {
 "id": "terrace", "name": "Terrace Floor", "page": 4,
 "elevation": 372, "height": 120, "slabThickness": 5,
 "registration": {"inPerPt": 0.8, "originPt": [OX, OY],
   "notes": "x_in=(px-123.8)*0.8, y_in=(839.76-py)*0.8. 34'-5\" ticks at px 123.8/639.8 (516pt=413in -> 0.8004); "
            "39'-7\" ticks (slanted dim) py 246.12/839.76 (593.64pt=475in -> 0.8002); checked vs 12'5\" (186.24pt=149.0in), "
            "12'0\" (180pt=144in), lift 5' (75pt=60in), 5'10\" (87.48pt=70.0in). Scale taken as exactly 0.8 in/pt."},
 "walls": W, "columns": cols, "openings": O, "rooms": R,
 "slab": {"poly": [[0, 0], [413, 0], [413, 475], [0, 475]], "holes": [stair_void, lift]},
 "roof": [
   {"id": "roof_core", "poly": [[174, 214], [382, 214], [382, 455], [174, 455]], "z": 120, "thickness": 5, "holes": [skylight]},
   {"id": "roof_mpr", "poly": [[18.5, 12], [179.5, 12], [179.5, 168], [18.5, 168], [18.5, 132], [5.75, 132], [5.75, 48], [18.5, 48]],
    "z": 120, "thickness": 5, "holes": []},
 ],
 "skylight": {"poly": skylight, "note": "SKY LIGHT ABOVE over stair well; modelled as hole in roof_core"},
 "stairs": [],
 "lift": {"poly": lift},
 "railings": [],
 "furniture": [],
 "labels": [lab("OPEN TERRACE", 240.5, 429.7), lab("OPEN TERRACE", 475, 691.2),
            lab("MULTIPURPOSE ROOM", 252.6, 729.1), lab("LIFT", 388.5, 316.9),
            lab("SKY LIGHT ABOVE", 509.7, 465.7), lab("SEATER WINDOW", 146.5, 728.5)],
 "assumptions": [
  "Slab/elevations per SPEC: elevation 372, height 120, slabThickness 5 (assumed).",
  "Scale 0.8 in/pt (verified on 6 written dims, all within 0.2%).",
  "Parapet height 42\" (3'6\") assumed; parapet thickness 4\" as drawn (double line 5.04pt = 4.0in), not 6\".",
  "Roof slab of enclosed rooms (stair head room + lift, multipurpose room incl. seater bay) at z=120 above TF, 5\" thick; top = 497 abs. Skylight = stair-well box 60\"x85\" (x279-339, y256-341) left as a hole in roof_core.",
  "Terrace floor slab covers the full 413x475 outline (hatched band beyond parapets = slab ledge/projection, no parapet on it), with holes for the stair void (whole SF->TF flight footprint except the TF arrival landing west of x=279) and the lift shaft.",
  "No stair on this level: flight 1-21 shown on sheet is the SF->TF flight (in second.json); nothing rises above TF.",
  "East stair-room windows (4 nos, 24\" wide, drawn blue, untagged on this sheet): assumed W4 2'0\"X5'0\" with sill 3'0\" / head 8'0\" (sheet 3 tags W4 at the same positions with stepped sills 3'0\",5'0\",6'6\",7'6\").",
  "Lift walls drawn 8\" (9.96pt) and kept 8\"; lift continues to TF (lift headroom/machine room) under roof_core. Lift door 36\" wide (opening in drawn wall) x 7'0\" assumed, sliding.",
  "All door heads 84\" (7'0\" per tags); UD swings into stair room hinged at south jamb, RD swings into MPR hinged at west jamb (in-right = hinge on right seen from outside).",
  "Seater bay: cheeks 6\" at y48-54 and y126-132 projecting to x=5.75; BW window 6'0\"X5'0\" sill 2'0\" lintel 7'0\" in bay front wall; bay full storey height with roof.",
  "Window W (MPR south) 2'0\"X4'0\" sill 3'0\" lintel 7'0\" placed flush against inner east face (x149.5-173.5) as drawn.",
  "Columns = gray 0.5 filled rects, sizes as measured (8\"x18\" approx), rounded to 0.25\"."
 ],
 "discrepancies": [
  "Drawing outline is a skewed quadrilateral (magenta): west edge runs x=1.2..6.5in, east edge x=405.5..412.8in over the height; model uses rectangle 0..413 x 0..475 per SPEC. West parapet put on x=0..4 (drawn inner face 4.2in at north, 7.6in at south).",
  "2'-7\" written from core east face to skewed outline: measured face x=381.5, snapped to 382 (=413-31).",
  "MPR east wall outer face (179.5) and stair core west wall outer face (174) are 0.5in/5.5in different lines as drawn (MPR clear 149 forces x=24.5..173.5).",
  "MPR south outer face measured 12.14, snapped 12; clear 18..162 (measured 18.14..162.14).",
  "The two OPEN TERRACE areas are connected by the strip y168-214 between MPR and stair core (one continuous terrace); modelled as two room polys split at x=179.5."
 ]
}
json.dump(data, open(os.path.join(ROOT, 'data/terrace.json'), 'w'), indent=1)
print(len(W), 'walls', len(cols), 'cols', len(O), 'openings')
for c in cols: print(c)
