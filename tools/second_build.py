# Builds data/second.json (page 3, SECOND FLOOR) from snapped coordinates.
# Measurements came from tools/second_mask_rects.py, second_lines.py, second_region.py, second_furn.py
# (registration: x_in=(px-117.2)*0.79329, y_in=(843.96-py)*0.79302).
import json, os
R = 120 / 21  # riser
H = 115       # max head = storey height - next slab

walls, openings = [], []
def W(id, a, b, t, kind="internal", h=None):
    w = {"id": id, "a": list(a), "b": list(b), "t": t, "kind": kind}
    if h is not None: w["h"] = h
    walls.append(w); return w
def O(id, wall, typ, tag, centre, width, sill, head, swing=None):
    w = next(w for w in walls if w["id"] == wall)
    ax = 0 if w["a"][1] == w["b"][1] else 1          # axis along wall
    at = abs(centre - w["a"][ax])
    o = {"id": id, "wall": wall, "type": typ, "tag": tag, "at": round(at, 2),
         "width": width, "sill": sill, "head": head}
    if swing: o["swing"] = swing
    openings.append(o)

# ---------------- external walls (6") ----------------
W("w_n1", (1, 452), (174, 452), 6, "external")             # north, toilet+alcove
W("w_n2", (250, 452), (381.5, 452), 6, "external")         # north, study (W1)
W("w_e",  (378.5, 0), (378.5, 455), 6, "external")         # east (stair W4s, living W1)
W("w_s",  (18.5, 15), (279.5, 15), 6, "external")          # south (W, V)
W("w_wt", (4, 383), (4, 455), 6, "external")               # west of NW toilet (V)
W("w_wb", (42, 216), (42, 389), 6, "external")             # bedroom-1 / west balcony (SD)
W("w_bn", (1, 386), (45, 386), 6, "external")              # balcony north
W("w_bs", (3, 219), (45, 219), 6, "external")              # balcony south / above passage
W("w_wp", (21.5, 126), (21.5, 222), 6, "external")         # passage west (W2) + bedroom-2 west upper
W("w_w2", (21.5, 12), (21.5, 54), 6, "external")           # bedroom-2 west lower
W("w_by1", (5.75, 51), (24.5, 51), 6, "external")          # seater-window bay south
W("w_by2", (5.75, 129), (24.5, 129), 6, "external")        # seater-window bay north
W("w_byw", (8.75, 48), (8.75, 132), 6, "external")         # seater-window bay west (BW)
W("w_x",  (276.5, 0), (276.5, 168), 6, "external")         # walk-in/toilet | living/balcony (old external line)
W("w_ps", (18.5, 165), (279.5, 165), 6, "external")        # passage south (RD to bedroom-2)
W("w_lb", (279.5, 63), (375.5, 63), 6, "external")         # living | SE balcony (SD)
# ---------------- lift shaft (8") ----------------
W("w_ln", (174, 451), (250, 451), 8, "external")
W("w_lw", (178, 369), (178, 455), 8, "internal")
W("w_le", (246, 369), (246, 455), 8, "internal")
W("w_ls", (174, 373), (250, 373), 8, "internal")
# ---------------- internal walls (4") ----------------
W("w_ts", (45, 387), (107, 387), 4)                        # NW toilet south
W("w_te", (105, 385), (105, 449), 4)                       # NW toilet east (TD)
W("w_b1s", (45, 218), (178, 218), 4)                       # bedroom-1 south (RD)
W("w_b1e", (176, 216), (176, 369), 4)                      # bedroom-1 east
W("w_b2e", (175.5, 12), (175.5, 168), 4)                   # bedroom-2 | walk-in / toilet
W("w_wt2", (177.5, 80), (273.5, 80), 4)                    # walk-in | south toilet (TD)
# ---------------- planter-band parapets (assumed 24" high) ----------------
W("p_n", (0, 473), (413, 473), 4, "parapet", 24)
W("p_e", (411, 0), (411, 475), 4, "parapet", 24)
W("p_s1", (0, 2), (273.5, 2), 4, "parapet", 24)
W("p_s2", (381.5, 2), (413, 2), 4, "parapet", 24)
W("p_w1", (2, 0), (2, 216), 4, "parapet", 24)
W("p_w2", (2, 389), (2, 475), 4, "parapet", 24)

# ---------------- openings ----------------
O("o_w1n", "w_n2", "window", "W1", 286.5, 72, 24, 84)              # measured 250.3-322.7
O("o_vnw", "w_wt", "ventilator", "V", 419, 30, 60, 84)            # 404.2-434.1
O("o_tdn", "w_te", "door", "TD", 404, 30, 0, 84, "in-right")       # 389.1-419.1, swings into toilet
O("o_sdw", "w_wb", "sliding", "SD", 302.5, 72, 0, 84, "sliding")   # 266.3-338.8
O("o_rd1", "w_b1s", "door", "RD", 156, 36, 0, 84, "in-left")       # 138.2-174.3, hinge E, into bedroom
O("o_w2",  "w_wp", "window", "W2", 192, 48, 24, 84)                # 168.2-216.2
O("o_rd2", "w_ps", "door", "RD", 46.5, 36, 0, 84, "in-right")      # 28.4-64.4, hinge W, into bedroom-2
O("o_bw",  "w_byw", "window", "BW", 90, 72, 24, 84)                # 54-126 seater window
O("o_wk",  "w_b2e", "opening", None, 97.2, 30, 0, 84)              # 82.2-112.2 bedroom-2 -> walk-in
O("o_tds", "w_wt2", "door", "TD", 192.5, 30, 0, 84, "in-left")     # 177.6-207.6 into toilet
O("o_ws",  "w_s", "window", "W", 161.6, 24, 36, 84)                # 149.6-173.6
O("o_vs",  "w_s", "ventilator", "V", 217.5, 30, 60, 84)            # 202.4-232.5
O("o_sde", "w_lb", "sliding", "SD", 327.6, 72, 0, 84, "sliding")   # 291.6-363.6
O("o_w1e", "w_e", "window", "W1", 114, 72, 24, 84)                 # 77.8-150.2
for i, (c, sill) in enumerate([(361.1, 36), (321.15, 60), (277.1, 78), (234.2, 90)]):
    O(f"o_w4_{i+1}", "w_e", "window", "W4", c, 24, sill, min(sill + 60, H))
O("o_lift", "w_ls", "sliding", "LIFT", 212.5, 36, 0, 84, "sliding")  # 194.6-230.6

# ---------------- rooms (clear polys) ----------------
def rect(x0, y0, x1, y1): return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
def F(s):  # feet-inch "8'0\"" -> in
    f, i = s.replace('"', '').split("'"); return int(f) * 12 + (int(i) if i else 0)
rooms = []
def RM(id, name, label, poly, floor):
    ld = None
    if label:
        a, b = label.split("X"); ld = [F(a), F(b)]
    rooms.append({"id": id, "name": name, "label": label, "labelDims": ld, "poly": poly, "floor": floor})
RM("r_tnw", "A.TOILET", "8'0\"X5'0\"", rect(7, 389, 103, 449), "bath")
RM("r_drs", "DRESS (BEDROOM-1)", "5'7\"X5'4\"", rect(107, 385, 174, 449), "wood")
RM("r_bed1", "BEDROOM", "10'9\"X13'9\"", rect(45, 220, 174, 385), "wood")
RM("r_balw", "BALCONY", "3'0\"X13'5\"", rect(3, 222, 39, 383), "deck")
RM("r_lift", "LIFT", "5'0\"X5'10\"", rect(182, 377, 242, 447), "stone")
RM("r_study", "STUDY", "10'5\"X6'0\"", rect(250, 377, 375.5, 449), "wood")
RM("r_pas", "PASSAGE", "12'10\"X4'0\"", rect(24.5, 168, 178.5, 216), "tile")
RM("r_bed2", "BEDROOM", "12'5\"X12'0\"", rect(24.5, 18, 173.5, 162), "wood")
RM("r_bay", "SEATER WINDOW", None, rect(11.75, 54, 24.5, 126), "wood")
RM("r_wk", "WALK IN", "8'0\"X6'8\"", rect(177.5, 82, 273.5, 162), "wood")
RM("r_ts", "A.TOILET", "8'0\"X5'0\"", rect(177.5, 18, 273.5, 78), "bath")
RM("r_liv", "LIVING", "8'0\"X12'10\"", rect(279.5, 66, 375.5, 220), "tile")
RM("r_bals", "BALCONY", "8'0\"X5'0\"", rect(279.5, 0, 375.5, 60), "deck")
RM("r_hall", "STAIR LOBBY", None,
   [[178.5, 168], [279.5, 168], [279.5, 220], [375.5, 220], [375.5, 377], [250, 377], [250, 369], [178.5, 369]], "tile")
for r in rooms:
    if r["labelDims"] is None: continue
# (12'-10" x 4' passage label is a dimension, not a tag)

# ---------------- stair (steps 1-20; step 21 = terrace floor) ----------------
xs = [299.5, 309.5, 319.5, 329.5, 339.5]
steps = []
for n in range(1, 5):
    steps.append({"n": n, "poly": rect(xs[n-1], 341, xs[n], 377)})
steps.append({"n": 5, "poly": rect(339.5, 341, 375.5, 377)})
ys = [341, 331, 321, 311, 301, 291, 281, 271, 261]
for k in range(8):
    steps.append({"n": 6 + k, "poly": rect(339.5, ys[k+1], 375.5, ys[k])})
steps.append({"n": 14, "poly": rect(339.5, 220, 375.5, 261)})
xw = [339.5, 329.5, 319.5, 309.5, 299.5, 289.5, 279.5]
for k in range(6):
    steps.append({"n": 15 + k, "poly": rect(xw[k+1], 220, xw[k], 256)})
stairs = [{"id": "s_int", "name": "internal stair SF->TF (steps 1-21, UP)",
           "steps": [{"poly": s["poly"], "top": round(s["n"] * R, 3), "n": s["n"]} for s in steps]}]

stair_hole = rect(279.5, 220, 375.5, 341)
lift = rect(182, 377, 242, 447)
slab = {"poly": rect(0, 0, 413, 475), "holes": [stair_hole, lift]}

columns = [{"id": f"c{i+1}", "x": x, "y": y, "w": w, "d": d} for i, (x, y, w, d) in enumerate([
    (377.5, 21, 8, 18), (377.5, 382, 8, 18), (22.5, 21, 8, 18), (183, 16, 18, 8), (377.5, 159, 8, 18),
    (12, 451, 18, 8), (183, 451, 18, 8), (16.5, 164.5, 24, 8), (246, 386, 8, 18), (178, 386, 8, 18),
    (7, 376, 8, 18), (372.5, 451, 18, 8), (173, 164.5, 18, 8), (178, 223, 8, 18), (372.5, 218, 18, 8)])]

railings = [
    {"a": [2, 222], "b": [2, 383], "h": 36, "z": 0, "note": "west balcony edge"},
    {"a": [279.5, 1], "b": [375.5, 1], "h": 36, "z": 0, "note": "SE balcony edge"},
    {"a": [279.5, 220], "b": [375.5, 220], "h": 36, "z": 0, "note": "living side of stair well"},
    {"a": [279.5, 256], "b": [279.5, 341], "h": 36, "z": 0, "note": "lobby side of stair well"},
    {"a": [279.5, 341], "b": [299.5, 341], "h": 36, "z": 0, "note": "UP landing edge"},
    {"a": [299.5, 341], "b": [339.5, 341], "h": 36, "z": round(2.5 * R, 1), "note": "inner handrail flight 1-4 (approx, flat)"},
    {"a": [339.5, 256], "b": [339.5, 341], "h": 36, "z": round(9.5 * R, 1), "note": "inner handrail flight 6-13 (approx, flat)"},
    {"a": [289.5, 256], "b": [339.5, 256], "h": 36, "z": round(17.5 * R, 1), "note": "inner handrail flight 15-20 (approx, flat)"},
]

def fu(t, x, y, w, d, rot=0): return {"type": t, "x": x, "y": y, "w": w, "d": d, "rot": rot}
furniture = [
    fu("bed", 133, 321.5, 78, 72), fu("wardrobe", 91.9, 232.2, 92, 24), fu("wardrobe", 140.5, 437, 67, 24),
    fu("wc", 62.2, 436.2, 17, 21), fu("basin", 95.5, 442, 15, 14),
    fu("bed", 108.7, 58.7, 72, 78), fu("tv_unit", 127.5, 156.2, 92, 12), fu("wardrobe", 40.8, 30.2, 32, 24),
    fu("wardrobe", 215, 151.5, 74, 21), fu("wardrobe", 262, 123, 20, 78),
    fu("wc", 213.7, 31.2, 17, 21), fu("basin", 185, 34, 14, 15),
    fu("sofa", 357.8, 162.5, 30, 81), fu("plant", 357, 107.6, 22, 22),
    fu("desk", 365.5, 413, 16, 72),
    fu("plant", 30, 245, 14, 14), fu("plant", 30, 231, 14, 14),
    fu("plant", 288, 48, 16, 16), fu("plant", 300, 54, 16, 16), fu("plant", 367, 52, 16, 16), fu("plant", 367, 24, 16, 16),
    fu("plant", 8, 464, 14, 14), fu("plant", 23, 464, 14, 14), fu("plant", 39, 465, 14, 14),
    fu("plant", 385, 468, 14, 14), fu("plant", 398, 466, 14, 14), fu("plant", 399, 455, 14, 14),
    fu("plant", 10.5, 209, 14, 14), fu("plant", 10.5, 141, 14, 14), fu("plant", 12, 22, 14, 14), fu("plant", 27, 7, 14, 14),
    fu("plant", 394, 36, 14, 14), fu("plant", 392, 14, 14, 14),
]
labels = [{"text": "UP", "x": 293, "y": 355}] + [
    {"text": r["name"] + (" " + r["label"] if r["label"] else ""),
     "x": sum(p[0] for p in r["poly"]) / len(r["poly"]), "y": sum(p[1] for p in r["poly"]) / len(r["poly"])}
    for r in rooms]

data = {
    "id": "second", "name": "Second Floor", "page": 3,
    "elevation": 252, "height": 120, "slabThickness": 5,
    "registration": {"inPerPt": 0.7933, "originPt": [117.2, 843.96],
        "notes": "x_in=(px-117.2)*0.79329 (34'-5\" ticks px 117.2/637.82 = 520.62pt -> 413in); "
                 "y_in=(843.96-py)*0.79302 (39'-7\" ticks py 244.98/843.96 = 598.98pt -> 475in). "
                 "Checked: 1'-8\" N band 25.08pt=19.9in, 2'-7\" E band 39.0pt=30.9in, 12'-5\" 149.1in, 12'-10\" 153.7in, "
                 "lift 5' 60.06in / 5'-10\" 70.0in, 13'-5\" 161.0in, 8' 96.05in. Coordinates then snapped (see assumptions)."},
    "walls": walls, "columns": columns, "openings": openings, "rooms": rooms, "slab": slab,
    "stairs": stairs, "lift": {"poly": lift}, "railings": railings, "furniture": furniture, "labels": labels,
    "assumptions": [
        "Slab thickness 5\" (not written). Slab plate = full 413x475 outline incl. hatched planter band; holes = stair well [279.5..375.5]x[220..341] and lift shaft.",
        "Hatched band between outer walls and the 34'-5\"x39'-7\" outline modelled as planter ledge with 4\" parapet 24\" high (height not written).",
        "Outer wall faces measured, not on outline: N outer y=455 (outline 475 - 1'-8\"), E outer x=381.5 (outline 413 - 2'-7\" = 382, measured 381.6-381.7; 381.5 makes 12'5\"+4\"+8'+6\"+8'+6\" chain exact), S outer y=12, W toilet outer x=1, bedroom-2/passage outer x=18.5, BW bay outer x=5.75.",
        "Lift clear 60x70 snapped to [182,242]x[377,447] (measured 182.3-242.3 x 377.1-447.1) with 8\" shaft walls, matching terrace.json.",
        "Bedroom-1 east wall snapped to 174-178 (flush with lift shaft west face; measured 174.3-178.3).",
        "Dressing alcove north of bedroom-1 (dims 5'-7\" x 5'-4\") made a separate room so BEDROOM 10'9\"X13'9\" bbox stays exact; no wall between them.",
        "Stair: 21 risers of 120/21=5.714\"; treads 10\" going, flights 36\" wide; step 5 and step 14 are corner (winder-less square) treads as drawn; step 21 is the terrace floor so only steps 1-20 are treads.",
        "SF slab hole leaves the north flight (steps 1-5 / UP landing) on slab: the FF->SF stair below has >=96\" headroom there; south+east part is open well.",
        "Stair inner handrails modelled as flat railings at the mean tread height of each flight (spec has no sloped railing).",
        "Door heads 84\" (7'0\" tags); lift door 36\" wide sliding, head 84\" (not tagged). Bedroom-2 -> walk-in 30\" gap has no leaf -> type opening, head 84\" assumed.",
        "Furniture sizes/positions from the drawn symbols (approximate).",
    ],
    "discrepancies": [
        "W4 stair windows (2'0\"X5'0\") have sills 3'0\", 5'0\", 6'6\", 7'6\" and blank LINTEL values; sill+5' gives heads 96/120/138/150\" which exceed the 115\" usable storey height, so heads capped at 115\" (W4 #2-#4 are therefore shorter than tagged 5'0\").",
        "STUDY 10'5\" = 125\" but lift east face (250) to east wall inner face (375.5) = 125.5\" (0.4%).",
        "Measured east outer face 381.6 vs 413 - 2'-7\" = 382.",
        "Outline west edge is slightly slanted in the PDF (balcony railing line runs x 3.5 -> 1.2 from S to N); modelled straight.",
        "Main NW staircase of GF/FF does not continue to SF; on SF that area is the NW A.TOILET / balcony.",
    ],
}
out = os.path.join(os.path.dirname(__file__), "..", "data", "second.json")
json.dump(data, open(out, "w"), indent=1)
print("wrote", out, len(walls), "walls", len(openings), "openings", len(rooms), "rooms")
