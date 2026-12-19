"""Builds data/ground.json from values measured in PDF page 1 (see ground_walls.py / ground_prims.py),
snapped to written dimensions. Measured plan x had a ~+0.3" bias vs written chain; snapped by rounding (x-0.3)."""
import json, os
R = 120/21
def rect(x0,y0,x1,y1): return [[x0,y0],[x1,y0],[x1,y1],[x0,y1]]

walls = [
 # --- lift + store core (north) ---
 dict(id="g_lift_w", a=[178,369], b=[178,455], t=8, kind="external"),
 dict(id="g_lift_s", a=[174,373], b=[250,373], t=8, kind="external"),
 dict(id="g_lift_n", a=[174,451], b=[250,451], t=8, kind="external"),
 dict(id="g_lift_e", a=[246,369], b=[246,455], t=8, kind="internal"),
 dict(id="g_store_n", a=[250,452], b=[381,452], t=6, kind="external"),
 dict(id="g_store_e", a=[378,369], b=[378,455], t=6, kind="external"),
 dict(id="g_store_s", a=[250,372], b=[381,372], t=6, kind="external"),
 # --- shops block (west) ---
 dict(id="g_shop_e", a=[179,0], b=[179,318], t=6, kind="external"),
 dict(id="g_shop1_n", a=[2,315], b=[182,315], t=6, kind="external"),
 dict(id="g_shop_sep", a=[21,165], b=[179,165], t=6, kind="internal"),
 dict(id="g_shop_front_w", a=[21,12], b=[21,315], t=6, kind="external"),
 dict(id="g_shop2_front_s", a=[18,15], b=[179,15], t=6, kind="external"),
 # --- compound walls (low) ---
 dict(id="g_cw_west", a=[5.2,317.5], b=[3.2,473.2], t=6, kind="low", h=60),
 dict(id="g_cw_east", a=[402.7,0], b=[410.1,475], t=6, kind="low", h=60),
 dict(id="g_cw_south_e", a=[381,3.1], b=[402.7,3.1], t=6, kind="low", h=60),
]

def col(id,x0,y0,x1,y1): return dict(id=id, x=(x0+x1)/2, y=(y0+y1)/2, w=x1-x0, d=y1-y0)
columns = [
 col("g_c1",3,447,21,455), col("g_c2",174,447,192,455), col("g_c3",363,447,381,455),
 col("g_c4",3,367,11,385), col("g_c5",174,377,182,395), col("g_c6",242,377,250,395), col("g_c7",373,373,381,391),
 col("g_c8",174,214,182,232), col("g_c9",363,214,381,222),
 col("g_c10",4,160,28,168), col("g_c11",164,160,182,168), col("g_c12",373,150,381,168),
 col("g_c13",18,12,26,30), col("g_c14",174,12,192,20), col("g_c15",373,12,381,30),
]

openings = [
 dict(id="g_o_liftdoor", wall="g_lift_s", type="sliding", tag="LIFT DOOR", at=38, width=36, sill=0, head=84),
 dict(id="g_o_ud", wall="g_store_s", type="door", tag="UD", at=15, width=30, sill=0, head=84, swing="in-left"),
 dict(id="g_o_w", wall="g_store_n", type="window", tag="W", at=107, width=12, sill=24, head=84),
 dict(id="g_o_shop2_w", wall="g_shop_front_w", type="opening", tag="SHUTTER", at=78, width=120, sill=0, head=108),
 dict(id="g_o_shop1_w", wall="g_shop_front_w", type="opening", tag="SHUTTER", at=232.5, width=121, sill=0, head=108),
 dict(id="g_o_shop2_s", wall="g_shop2_front_s", type="opening", tag="SHUTTER", at=87, width=138, sill=0, head=108),
 dict(id="g_o_gate_w", wall="g_cw_west", type="opening", tag="GATE", at=105.7, width=48, sill=0, head=60),
]

rooms = [
 dict(id="g_r_shop1", name="SHOP 1", label="12'8\"X12'0\"", labelDims=[152,144], poly=rect(24,168,176,312), floor="tile"),
 dict(id="g_r_shop2", name="SHOP 2", label="12'8\"X12'0\"", labelDims=[152,144], poly=rect(24,18,176,162), floor="tile"),
 dict(id="g_r_lift", name="LIFT", label="5'0\"X5'10\"", labelDims=[60,70], poly=rect(182,377,242,447), floor="stone"),
 dict(id="g_r_store", name="STORE ROOM", label="10'5\"X6'2\"", labelDims=[125,74], poly=rect(250,375,375,449), floor="tile"),
 dict(id="g_r_parking", name="PARKING", label="18'6\"X30'9\"", labelDims=[222,369], poly=rect(182,0,404,369), floor="parking"),
 dict(id="g_r_openarea", name="STAIR HALL / OPEN PAVED AREA", label="", labelDims=[175,155],
      poly=[[7,318],[182,318],[182,369],[174,369],[174,447],[48,447],[48,473],[7,473]], floor="parking"),
]

steps = []
for i in range(1,10):  # flight 1, upper row, rising eastwards
    x0 = 48+10*(i-1); steps.append(dict(n=i, poly=rect(x0,411,x0+10,447), top=round(i*R,3)))
steps.append(dict(n=10, poly=rect(138,411,174,447), top=round(10*R,3)))
steps.append(dict(n=11, poly=rect(138,375,174,411), top=round(11*R,3)))
for i in range(12,21):  # flight 2, lower row, rising westwards
    x1 = 138-10*(i-12); steps.append(dict(n=i, poly=rect(x1-10,375,x1,411), top=round(i*R,3)))

plot = [[6.5,0],[405.7,0],[413,475.1],[0,473.2]]
data = {
 "id":"ground","name":"Ground Floor","page":1,"elevation":0,"height":120,"slabThickness":0,
 "registration":{"inPerPt":0.7901,"inPerPtX":0.79028,"inPerPtY":0.79001,"originPt":[126.32,846.48],
   "notes":"34'-5\" ticks at x=126.32/648.92 pt (y=233.52); 39'-7\" ticks at y=245.22/846.48 pt. x_in=(xpt-126.32)*0.79028, y_in=(846.48-ypt)*0.79001 (PDF y down). Building/core x values then snapped by round(x-0.3) (consistent +0.3\" bias vs written chain); y by round(y)."},
 "walls":walls, "columns":columns, "openings":openings, "rooms":rooms,
 "slab":{"poly":plot,"holes":[]},
 "stairs":[{"id":"g_s1","bbox":[48,375,174,447],"risers":21,"riser":round(R,3),"tread":10,"flightWidth":36,
   "notes":"dog-leg: steps 1-9 rise eastward in north row (y411-447), 10 and 11 are 36x36 quarter-landing treads, 12-20 rise westward in south row (y375-411); riser 21 lands on the first-floor slab west of x=48 in the south row",
   "steps":steps}],
 "lift":{"poly":rect(182,377,242,447)},
 "railings":[
   {"a":[182,1.2],"b":[381,1.2],"h":60,"z":0,"kind":"gate","note":"parking entrance gate (red line on drawing)"},
   {"a":[4.2,399.1],"b":[3.9,447.2],"h":60,"z":0,"kind":"gate","note":"pedestrian gate to stair passage"}],
 "furniture":[
   {"type":"car","x":334.5,"y":268,"w":60,"d":141,"rot":0,"note":"front faces +y (north)"},
   {"type":"car","x":334.5,"y":87.4,"w":60,"d":141,"rot":0,"note":"front faces +y (north)"},
   {"type":"plant","x":55.6,"y":463,"w":14,"d":14,"rot":0},
   {"type":"plant","x":70.6,"y":463,"w":14,"d":14,"rot":0},
   {"type":"plant","x":85.6,"y":463,"w":14,"d":14,"rot":0},
   {"type":"plant","x":391.6,"y":468,"w":14,"d":14,"rot":0},
   {"type":"plant","x":406,"y":467,"w":14,"d":14,"rot":0},
   {"type":"plant","x":405.5,"y":453.5,"w":14,"d":14,"rot":0}],
 "labels":[{"text":"UP","x":43.3,"y":426.6},{"text":"WEST BY ROAD","x":-60,"y":252},{"text":"SOUTH BY ROAD","x":213,"y":-60},
   {"text":"PARKING BAY 1","x":334,"y":274},{"text":"PARKING BAY 2","x":334,"y":93}],
 "parkingBays":[rect(294.5,184,373.5,364.2), rect(294.5,3.1,373.5,183.3)],
 "site":{
   "plot":plot,
   "roads":[{"name":"WEST ROAD","poly":[[-360,-360],[0,-360],[0,520],[-360,520]]},
            {"name":"SOUTH ROAD","poly":[[0,-360],[460,-360],[460,0],[0,0]]}],
   "setbackPolys":[
     [[6.5,0],[176,0],[176,12],[18,12],[18,312],[2.2,312]],
     [[48,447],[174,447],[174,455],[381,455],[381,369],[411.5,369],[413,475.1],[48,473.4]]]},
 "assumptions":[
   "Origin = SW corner of the 34'-5\" x 39'-7\" dimension box (= extreme plot boundary extents); plot itself is a slightly skewed quadrilateral (magenta dashed line), stored in site.plot.",
   "Lift shaft walls drawn 8\" thick (measured 8.0\" on all four sides) - kept 8\" rather than the generic 6\"/4\".",
   "Shop/parking dividing wall and shop fronts drawn 6\" (measured) - modelled 6\".",
   "Columns are 8\"x18\" (one 8\"x24\" at shop separator/west front), sizes measured from gray filled rects.",
   "Shop fronts (west to road, and south front of SHOP 2) are wide shutter openings (red lines = rolling shutters); head height 108\" assumed (not written).",
   "Lift landing door assumed 3'0\" (measured 36\") x 7'0\" sliding; UD door head 84\" from tag.",
   "Store window tag reads 1'0\"X5'0\" SILL 2'0\" LINTEL 7'0\": width 12\", sill 24, head 84.",
   "Thin double lines ~6\" inside the plot boundary on the east side, the SE corner and NW (west, y317-473) are read as compound walls; height 60\" assumed. Gaps with red lines are gates (pedestrian gate 48\" wide at y399-447 on the west, parking gate along y=0 x182-381).",
   "No walls around the staircase on the ground floor (drawing shows open stair, accessed from the west passage).",
   "Stair: 21 risers of 120/21=5.714\"; treads 10\" deep, flights 36\" wide; treads 10 and 11 are the 36x36 squares at the east end (each one riser, no flat landing). Step 21 = arrival on first floor slab.",
   "Road widths not given; roads modelled 360\" (30') wide starting at the plot boundary.",
   "Cars drawn ~60\"x141\" (as drawn, incl. mirrors ~64\"); parking bays 79\"x180\" drawn as light rectangles stored in parkingBays.",
   "Unlabelled paved area (front of shops/4'-4\" passage, stair hall, NW corner) added as room g_r_openarea with labelDims = its bbox.",
   "Measured x coordinates carried a consistent +0.3\" bias relative to the written chain; snapped to whole inches."],
 "discrepancies":[
   "East strip written 2'-7\" (31\"): chain 174(lift W face)+8+60+8+125+6 gives east outer face 381, leaving 32\" to the 413\" outline (measured face 381.7).",
   "Passage written 4'-4\" (52\"): chain from south 12+6+144+6+144+6 = 318 to shop-1 north face, lift wall face at 369 (30'-9\") leaves 51\" (measured 51.7\").",
   "Shop clear heights measured 143.7\" vs written 144\" (snapped to 144).",
   "Plot written 34'0\"x39'0\" (408x468) but boundary drawn ~399-413 x 473-475; dimension box 34'-5\" x 39'-7\".",
   "Parking 18'-6\" is measured to the inner face of the (slanted) east compound wall; parking room stored as 222x369 rectangle.",
   "Area statement: setback 119 sqft vs ~112 sqft from setbackPolys; parking 684 sqft includes the open paved area (222x369 alone = 569 sqft)."]
}
os.makedirs("data",exist_ok=True)
json.dump(data, open("data/ground.json","w"), indent=1)
print("ok")
