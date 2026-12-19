# Builds data/first.json (FIRST FLOOR, page 2) from snapped coordinates.
# Raw measurements: tools/first_fills.py, first_lines.py, first_mask.py (x_in=(pt-122.78)*0.7951, y_in=(847.32-pt)*0.7951);
# raw values were ~+0.3 in x and ~+0.2 in y off the clean CAD grid, then snapped so written dims hold.
import json, os
R = 132 / 21.0  # riser
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

walls, openings = [], []
def W(id, a, b, t, kind="internal", **kw):
    walls.append(dict(id=id, a=list(a), b=list(b), t=t, kind=kind, **kw))
def O(id, wall, typ, centre, width, sill, head, tag=None, **kw):
    w = next(w for w in walls if w["id"] == wall)
    ax = 0 if w["a"][1] == w["b"][1] else 1
    at = abs(centre - w["a"][ax])
    d = dict(id=id, wall=wall, type=typ, at=round(at, 2), width=width, sill=sill, head=head)
    if tag: d["tag"] = tag
    d.update(kw); openings.append(d)

# ---------- walls (centrelines) ----------
W("w_s", (18.5, 15), (382, 15), 6, "external")                 # south wall y 12-18
W("w_e1", (379, 12), (379, 166), 6, "external")                # east wall x 376-382 (south part)
W("w_e2", (379, 214), (379, 455), 6, "external")               # east wall (north part); gap 166-214 = utility passes through
W("w_n", (250, 452), (382, 452), 6, "external")                # north wall y 449-455 (W2 + pooja)
W("w_lift_n", (174, 451), (250, 451), 8, "external")           # lift north wall y 447-455
W("w_bed_w", (21.5, 12), (21.5, 168), 6, "external")           # bedroom west wall x 18.5-24.5
W("w_bay_n", (5.5, 129), (18.5, 129), 6, "external")           # seater-window bay
W("w_bay_s", (5.5, 51), (18.5, 51), 6, "external")
W("w_bay_w", (8.5, 48), (8.5, 132), 6, "external")
W("w_bed_n", (18.5, 165), (174, 165), 6, "external")           # bedroom north / portico+foyer south, y 162-168
W("w_port_e", (69, 162), (69, 375), 6, "external")             # portico east = foyer+living west, x 66-72
W("w_foy_n", (66, 230), (127, 230), 4)                         # foyer north (partial), y 228-232
W("w_foy_e", (176, 168), (176, 232), 4)                        # foyer east, x 174-178
W("w_bed_e", (170.5, 15), (170.5, 165), 4)                     # bedroom/toilet+lobby, x 168.5-172.5
W("w_toi_n", (170.5, 110), (233, 110), 4)                      # toilet north, y 108-112
W("w_toi_e", (229.75, 15), (229.75, 112), 6.5)                 # toilet east (thick, duct), x 226.5-233
W("w_util_s", (256, 164), (402, 164), 4)                       # kitchen north / utility south, y 162-166
W("w_util_w", (258, 162), (258, 220), 4)                       # utility west, x 256-260
W("w_util_n", (256, 217), (402, 217), 6, "external")           # utility north / stair south, y 214-220
W("w_liv_n", (66, 372), (174, 372), 6)                         # living north / main stair south, y 369-375
W("w_lift_w", (178, 369), (178, 455), 8)                       # lift shaft x 174-182
W("w_lift_e", (246, 369), (246, 455), 8)                       # lift shaft x 242-250
W("w_lift_s", (174, 373), (250, 373), 8)                       # lift front y 369-377
W("w_pooja_w", (302, 377), (302, 455), 4)                      # pooja west x 300-304
W("w_pooja_s", (300, 379), (376, 379), 4)                      # pooja south y 377-381

# ---------- openings ----------
O("o_w_bed", "w_s", "window", 156.5, 24, 36, 84, "W")            # W 2'0"X4'0" sill 3'0" lintel 7'0"
O("o_v_toi", "w_s", "ventilator", 207, 30, 60, 84, "V")          # V 2'6"X2'0" sill 5'0" lintel 7'0"
O("o_kw", "w_s", "window", 304, 72, 42, 66, "KW")                # KW 6'0"X2'0" sill 3'6" lintel 5'6"
O("o_w4_d", "w_e2", "window", 361, 24, 36, 96, "W4", note="stair window; sill 3'0\"")
O("o_w4_c", "w_e2", "window", 321, 24, 60, 120, "W4", note="stair window; sill 5'0\"")
O("o_w4_b", "w_e2", "window", 277, 24, 78, 138, "W4", note="stair window; sill 6'6\"; head above FF storey (132) - continues into SF wall zone")
O("o_w4_a", "w_e2", "window", 232, 24, 90, 150, "W4", note="stair window; sill 7'6\"; head above FF storey (132) - continues into SF wall zone")
O("o_w2", "w_n", "window", 275, 48, 24, 84, "W2")                # W2 4'0"X5'0" sill 2'0" lintel 7'0"
O("o_lift", "w_lift_s", "door", 212, 36, 0, 84, "LIFT", swing="sliding")
O("o_bay", "w_bed_w", "opening", 90, 72, 0, 84, None, note="bedroom wall open to seater-window bay")
O("o_bw", "w_bay_w", "window", 90, 72, 24, 84, "BW")             # BW 6'0"X5'0" sill 2'0" lintel 7'0"
O("o_md", "w_port_e", "door", 192, 48, 0, 96, "MD", swing="in-right")   # MD 4'0"x8'0", hinge at south jamb, opens into foyer
O("o_w4_liv", "w_port_e", "window", 244.5, 24, 24, 84, "W4")    # W4 2'0"X5'0" sill 2'0" lintel 7'0"
O("o_w1_liv", "w_port_e", "window", 300.5, 138, 96, 120, "W1", note="clerestory 11'6\"X2'0\" sill 8'0\" lintel @BB (beam bottom)")
O("o_td", "w_bed_e", "door", 93, 30, 0, 84, "TD", swing="in-left")      # TD 2'6"x7'0", bedroom -> toilet, hinge north
O("o_rd", "w_bed_e", "door", 142, 36, 0, 84, "RD", swing="in-right")    # RD 3'0"x7'0", lobby -> bedroom, hinge north
O("o_ud", "w_util_w", "door", 181, 30, 0, 84, "UD", swing="in-right")   # UD 2'6"x7'0", passage -> utility, hinge south
O("o_w1_stair", "w_liv_n", "window", 125.5, 72, 24, 84, "W1")   # W1 6'0"X5'0" sill 2'0" lintel 7'0" (living <-> stair)
O("o_pooja", "w_pooja_w", "door", 415, 36, 0, 84, None, swing="in-left", leaves=2, note="double-leaf pooja door, untagged")

# ---------- columns (centre + size) ----------
cols = [(378,21,8,18),(378,382,8,18),(22.5,21,8,18),(183,16,18,8),(378,159,8,18),(12,451,18,8),(183,451,18,8),
        (16,164,24,8),(246,386,8,18),(178,386,8,18),(7,376,8,18),(373,451,18,8),(173,164,18,8),(178,223,8,18),(373,218,18,8)]
columns = [dict(id="c%d" % (i+1), x=x, y=y, w=w, d=d) for i, (x, y, w, d) in enumerate(cols)]

def rect(x0, y0, x1, y1): return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
rooms = [
 dict(id="r_portico", name="PORTICO", label="5'0\"X24'9\"", labelDims=[60, 297],
      poly=[[6,168],[66,168],[66,375],[48,375],[48,465],[6,465]], floor="deck"),
 dict(id="r_living", name="LIVING", label="18'11\"X11'5\"", labelDims=[227, 137], poly=rect(72,232,299,369), floor="tile"),
 dict(id="r_foyer", name="FOYER", label="8'6\"X5'0\"", labelDims=[102, 60], poly=rect(72,168,174,228), floor="tile"),
 dict(id="r_bed", name="BEDROOM", label="12'0\"X12'0\"", labelDims=[144, 144], poly=rect(24.5,18,168.5,162), floor="wood"),
 dict(id="r_toilet", name="A.TOILET", label="4'6\"X7'6\"", labelDims=[54, 90], poly=rect(172.5,18,226.5,108), floor="bath"),
 dict(id="r_kitchen", name="KITCHEN", label="11'11\"X12'0\"", labelDims=[143, 144], poly=rect(233,18,376,162), floor="tile"),
 dict(id="r_utility", name="UTILITY", label="11'10\"X4'0\"", labelDims=[142, 48], poly=rect(260,166,402,214), floor="tile"),
 dict(id="r_pooja", name="POOJA", label="6'0\"X5'8\"", labelDims=[72, 68], poly=rect(304,381,376,449), floor="stone"),
 dict(id="r_lift", name="LIFT", label="5'0\"X5'10\"", labelDims=[60, 70], poly=rect(182,377,242,447), floor="tile"),
 dict(id="r_lobby", name="LOBBY", label="", labelDims=[60.5, 50], poly=rect(172.5,112,233,162), floor="tile",
      note="unlabelled; 4'-2\" and 6'-2\" written"),
 dict(id="r_bay", name="SEATER WINDOW", label="", labelDims=[7, 72], poly=rect(11.5,54,18.5,126), floor="wood"),
 dict(id="r_garden", name="GARDEN (under stair)", label="", labelDims=[40, 85], poly=rect(300,256,340,341), floor="grass"),
 dict(id="r_court", name="PLANTER COURT", label="", labelDims=[50, 72], poly=rect(250,377,300,449), floor="grass",
      note="trees drawn between lift and pooja, under W2; written gap 4'-1\""),
]

# ---------- stairs ----------
s1 = []  # main stair (NW), dog-leg: 1-10 east along north row, 11-20 west along south row; 21 = SF floor
for k in range(1, 10):
    x0 = 48 + 10*(k-1); s1.append(dict(n=k, poly=rect(x0, 411, x0+10, 447), top=round(k*R, 3)))
s1.append(dict(n=10, poly=[[138,411],[156,411],[156,375],[174,375],[174,447],[138,447]], top=round(10*R, 3), note="tread 10 + half landing"))
s1.append(dict(n=11, poly=rect(138, 375, 156, 411), top=round(11*R, 3)))
for k in range(12, 21):
    x1 = 138 - 10*(k-12); s1.append(dict(n=k, poly=rect(x1-10, 375, x1, 411), top=round(k*R, 3)))
s2 = []  # internal stair (east), U-shape around garden: 1-4 east, 5 corner, 6-13 south, 14 corner, 15-20 west; 21 = SF floor
for k in range(1, 5):
    x0 = 300 + 10*(k-1); s2.append(dict(n=k, poly=rect(x0, 341, x0+10, 377), top=round(k*R, 3)))
s2.append(dict(n=5, poly=rect(340, 341, 376, 377), top=round(5*R, 3), note="corner landing"))
for k in range(6, 14):
    yt = 341 - 10*(k-6); s2.append(dict(n=k, poly=rect(340, yt-10, 376, yt), top=round(k*R, 3)))
s2.append(dict(n=14, poly=rect(340, 220, 376, 261), top=round(14*R, 3), note="corner landing"))
for k in range(15, 21):
    x1 = 340 - 10*(k-15); s2.append(dict(n=k, poly=rect(x1-10, 220, x1, 256), top=round(k*R, 3)))
stairs = [
 dict(id="s_main", name="Main stair (FF->SF), NW", risers=21, riser=round(R, 4), going=10, width=36,
      bbox=[48, 375, 174, 447], arrival=dict(n=21, poly=rect(0, 375, 48, 411), top=132, note="step 21 = SF floor landing (west strip over portico)"),
      steps=s1),
 dict(id="s_int", name="Internal stair (FF->SF), east, garden in well", risers=21, riser=round(R, 4), going=10, width=36,
      bbox=[256, 220, 376, 377], arrival=dict(n=21, poly=rect(256, 220, 280, 256), top=132, note="step 21 = SF floor"),
      steps=s2),
]

# ---------- railings ----------
rail = []
def RL(a, b, z=0, h=36): rail.append(dict(a=list(a), b=list(b), h=h, z=round(z, 2)))
RL((6, 168), (2, 465))           # portico deck west edge (road side)
RL((2, 465), (48, 465))          # portico north edge
RL((402, 166), (402, 214))       # utility open east end
for st in s1:                    # main stair: open north side (top row) & between rows (bottom row higher)
    n = st["n"]; xs = [p[0] for p in st["poly"]]; x0, x1 = min(xs), max(xs)
    if n <= 10: RL((x0, 447), (x1, 447), st["top"])
    if n >= 12: RL((x0, 411), (x1, 411), st["top"])
for st in s2:                    # internal stair: edges facing the garden well / living below
    n = st["n"]; xs = [p[0] for p in st["poly"]]; ys = [p[1] for p in st["poly"]]
    if 1 <= n <= 4: RL((min(xs), 341), (max(xs), 341), st["top"])
    if 6 <= n <= 13: RL((340, min(ys)), (340, max(ys)), st["top"])
    if 15 <= n <= 20: RL((min(xs), 256), (max(xs), 256), st["top"])

# ---------- furniture ----------
F = lambda t, x, y, w, d, rot=0, **k: dict(type=t, x=x, y=y, w=w, d=d, rot=rot, **k)
furniture = [
 F("bed", 111, 76, 66, 76, note="double bed, headboard to east"),
 F("wardrobe", 79.5, 150, 109, 24, note="wardrobe along bedroom north wall"),
 F("wardrobe", 39.5, 33, 29, 30, note="small unit SW corner"),
 F("desk", 152, 28, 18, 19, note="bedside/dresser"),
 F("sofa", 15, 90, 7, 72, note="window seat in bay, seat at 2'0\""),
 F("wc", 201, 31, 16, 26),
 F("basin", 219.5, 98, 14, 16),
 F("fridge", 246, 98, 24, 28),
 F("wardrobe", 244, 49, 22, 62, note="kitchen tall units"),
 F("kitchen_counter", 316.5, 30.5, 119, 25, note="counter along south wall with sink under KW"),
 F("kitchen_counter", 364, 102.5, 24, 119, note="counter along east wall with hob"),
 F("sofa", 128.5, 352.5, 80, 32),
 F("sofa", 183.5, 297, 31, 78),
 F("desk", 132, 312.5, 48, 32, note="coffee table"),
 F("tv_unit", 77, 301, 9, 90),
 F("plant", 183, 353, 24, 24),
 F("plant", 319.5, 298.5, 40, 85, note="garden bed in stair well"),
 F("tree", 82, 220, 20, 20), F("tree", 97, 220, 20, 20),
 F("tree", 166, 192, 20, 20), F("tree", 154, 184, 20, 20), F("tree", 166, 182, 20, 20),
 F("tree", 260, 442, 20, 20), F("tree", 290, 442, 20, 20), F("tree", 258, 426, 20, 20),
 F("tree", 60, 464, 18, 18), F("tree", 78, 464, 18, 18), F("tree", 98, 464, 18, 18),
 F("tree", 398, 466, 18, 18), F("tree", 406, 450, 18, 18), F("tree", 395, 452, 18, 18),
 F("tree", 370, 6, 18, 18), F("tree", 392, 8, 18, 18), F("tree", 402, 4, 18, 18),
 F("tree", 10, 8, 18, 18), F("tree", 22, 4, 18, 18),
 F("tree", 8, 460, 16, 16), F("tree", 22, 460, 16, 16), F("tree", 9, 170, 14, 14),
]

labels = [dict(text="UP", x=294, y=356), dict(text="UP", x=53, y=429),
          dict(text="ENTRY", x=-24, y=190), dict(text="SEATER WINDOW", x=15, y=90)]

doc = dict(
 id="first", name="First Floor", page=2, elevation=120, height=132, slabThickness=5,
 registration=dict(inPerPt=0.7951, originPt=[122.78, 847.32],
   notes=("x_in=(pt_x-122.78)*0.7951, y_in=(847.32-pt_y)*0.7951. 34'-5\" ticks at pt x 122.78/642.14 (519.36pt=413in -> 0.79521); "
          "39'-7\" (slanted dim) ticks (653.60,249.90)/(644.42,847.32), 597.49pt=475in -> 0.79499. Checked: bedroom 12' 181.2pt=144.1in, "
          "kitchen 11'-11\" 143.0, toilet 4'-6\" 54.0, 7'-6\" 90.0, living 18'-11\" 227.4, 11'-5\" 137.0, portico 24'-9\" 297.2, lift 5' 60.0/5'-10\" 70.0, "
          "pooja 6' 72.0/5'-8\" 68.0, utility 11'-10\" 142.3, foyer 8'-6\" 102.0. Raw coords sit ~+0.3in (x) / +0.2in (y) off the clean CAD grid; "
          "snapped to grid shared with terrace.json (east wall 376-382, lift 174-182/242-250, north wall 449-455).")),
 walls=walls, columns=columns, openings=openings, rooms=rooms,
 slab=dict(poly=[[6.5,0],[413,0],[413,475],[48,475],[48,467.5],[0,467.5]],
           holes=[rect(48,375,174,447), rect(182,377,242,447)],
           note="holes: main stair core (GF stair rises through it; same layout on GF) and lift shaft. Internal east stair starts at FF -> no hole."),
 stairs=stairs,
 lift=dict(poly=rect(182,377,242,447), outer=rect(174,369,250,455), door=dict(wall="w_lift_s", centre=[212,369], width=36)),
 railings=rail, furniture=furniture, labels=labels,
 assumptions=[
  "slabThickness 5 (not written).",
  "Riser = 132/21 = 6.286 in for both stairs; going 10 in, flight width 36 in (as drawn).",
  "Main stair: step 10 includes the east half-landing (x 156-174); step 21 is the SF floor landing over the west 4' strip (x 0-48, y 375-411) - given as stairs[].arrival, not a tread.",
  "Internal stair: steps 5 and 14 are corner landings; step 21 = SF floor at x 256-280, y 220-256 (over the FF passage) - given as arrival.",
  "Main stair is open on its north (planter band) and west (portico) sides on this sheet: railings 36in added per tread; between-row railings on the higher (south) row.",
  "Door heads 84 (7'0\") as tagged; MD head 96 (8'0\"). Pooja double door and lift door untagged: 36 wide, head 84.",
  "W1 clerestory on living west wall: tag 11'6\"X2'0\" sill 8'0\" 'LINTEL @BB' -> head = sill+2'0\" = 120.",
  "W4 on living west wall (2'0\"X5'0\" sill 2'0\") placed at south end y 232.5-256.5 (label position, below TV wall); drawing shows one continuous glazing band so position is inferred.",
  "Seater window bay: bay walls 6in, bedroom wall fully open (72 wide, head 84) into bay; seat modelled as 7x72 'sofa'.",
  "Utility east end (x 402) open with 36in railing; utility passes through east wall line (no wall drawn there).",
  "Hatched bands (north 1'8\", east 2'7\", south 1'0\", west of bedroom) treated as slab/planter ledges at FF level with no parapet.",
  "Toilet north wall x 172.5-202.5 has no hatch on drawing but is shown with outline; modelled as solid wall (TD is on the bedroom side).",
  "Furniture sizes approximate from drawing symbols; kitchen tall units modelled as 'wardrobe'.",
  "Portico west edge follows the drawn slanted deck line (x 6 at south -> x 2 at north); room poly uses x=6 so bbox = 60x297.",
 ],
 discrepancies=[
  "East stair windows W4 sills 6'6\" and 7'6\" with 5'0\" height give heads 138 and 150 > FF storey height 132; kept as written (window continues into SF wall zone).",
  "Gap between lift east wall and pooja west wall is 50in on the snapped grid; written 4'-1\" (49). W2 (4'0\") fits either way.",
  "Toilet east wall measures ~6.4in (thicker than 4in internal standard); modelled 6.5 so kitchen is exactly 11'11\".",
  "Bedroom/toilet/kitchen chain: 6+144+4+54+6.5+143+6 = 363.5 -> west face of bedroom wall at 18.5 (measured 18.3).",
  "Utility north wall (and its extension into the east band) measures 6in although internal; utility south wall 4in.",
  "Lift walls are 8in (drawn), not 4/6in.",
  "Building outline is not a true rectangle: west deck edge slants 6.5in over 467in (and the 39'-7\" dimension line is slanted ~0.9 deg); slab poly follows the west slant, east kept straight at 413.",
  "Portico deck extends north to y 465-467.5, beyond the north wall line (455).",
 ],
)
os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
json.dump(doc, open(os.path.join(ROOT, "data", "first.json"), "w"), indent=1)
print("walls", len(walls), "openings", len(openings), "rooms", len(rooms), "steps", len(s1), len(s2), "railings", len(rail))
