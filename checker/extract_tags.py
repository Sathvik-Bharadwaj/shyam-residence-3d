"""Extract window/door tags and room labels from drawings/plan.pdf.
Usage: python -I checker/extract_tags.py drawings/plan.pdf checker/expected_openings.auto.json checker/expected_rooms.auto.json
Output is the RAW automated parse; expected_openings.json / expected_rooms.json are hand-checked copies."""
import pymupdf, sys, re, json
FLOORS = {1: "ground", 2: "first", 3: "second", 4: "terrace"}
FI = r"(\d+)'\s*-?\s*(\d+)\"?"
SIZE = re.compile(FI + r"\s*([xX])\s*" + FI)
CODE = re.compile(r"^(W\d*|BW|V|KW|SD|MD|UD|TD|RD)\b\s*")
CODE_ONLY = re.compile(r"^(W\d*|BW|V|KW|SD|MD|UD|TD|RD)$")
SILL = re.compile(r"SILL\s*@\s*" + FI)
LINTEL = re.compile(r"^LINTEL\s*@\s*(.*)$")
DOORS = {"MD", "UD", "TD", "RD"}

def fi(a, b): return int(a) * 12 + int(b)
def gap(b1, b2):
    dx = max(0, max(b1[0], b2[0]) - min(b1[2], b2[2])); dy = max(0, max(b1[1], b2[1]) - min(b1[3], b2[3]))
    return (dx * dx + dy * dy) ** 0.5
def norm(t):
    t = t.strip()
    if SIZE.search(t) or CODE.match(t) or t.startswith("LINTEL"): return t, False
    r = t[::-1]
    if SIZE.search(r) or CODE.match(r) or r.startswith("LINTEL"): return r, True
    return t, False

doc = pymupdf.open(sys.argv[1])
openings, rooms = [], []
for pn, page in enumerate(doc, 1):
    lines = []
    for b in page.get_text("dict")["blocks"]:
        for l in b.get("lines", []):
            t = "".join(s["text"] for s in l["spans"]).strip()
            x0, y0, x1, y1 = l["bbox"]
            if not t or x0 >= 680 or y1 >= 1060: continue
            t, rev = norm(t)
            lines.append({"t": t, "bb": [x0, y0, x1, y1], "dir": [round(d, 3) for d in l["dir"]], "rev": rev})
    used = set()
    for i, L in enumerate(lines):
        m = SIZE.search(L["t"])
        if not m: continue
        w, h = fi(m.group(1), m.group(2)), fi(m.group(4), m.group(5))
        sm = SILL.search(L["t"]); cm = CODE.match(L["t"])
        code = cm.group(1) if cm else None
        is_door_style = m.group(3) == "x"
        if not sm and not is_door_style and not code:
            # room label: name is the nearest non-size line just above (same orientation)
            cands = [(gap(L["bb"], K["bb"]), K["t"]) for j, K in enumerate(lines) if j != i and not SIZE.search(K["t"])
                     and not CODE_ONLY.match(K["t"]) and re.search(r"[A-Z]{3}", K["t"]) and K["bb"][3] <= L["bb"][1] + 2]
            name = min(cands)[1] if cands and min(cands)[0] < 6 else None
            rooms.append({"page": pn, "floor": FLOORS[pn], "name": name, "label": L["t"], "dims": [w, h],
                          "pt": [round((L["bb"][0] + L["bb"][2]) / 2, 1), round((L["bb"][1] + L["bb"][3]) / 2, 1)]})
            continue
        notes = []
        if not code:
            cands = [(gap(L["bb"], K["bb"]), j) for j, K in enumerate(lines) if CODE_ONLY.match(K["t"])]
            if cands and min(cands)[0] < 14:
                code = lines[min(cands)[1]]["t"]; used.add(min(cands)[1])
            else:
                notes.append("no code found nearby")
        sill = fi(sm.group(1), sm.group(2)) if sm else None
        head = None; lintel_txt = None
        cands = [(gap(L["bb"], K["bb"]), K["t"]) for K in lines if LINTEL.match(K["t"])]
        if cands and min(cands)[0] < 6:
            lintel_txt = LINTEL.match(min(cands)[1]).group(1).strip()
            lm = re.match(FI, lintel_txt)
            if lm: head = fi(lm.group(1), lm.group(2))
        door = code in DOORS or (is_door_style and not sm)
        if door:
            sill = 0 if sill is None else sill
            head = h if head is None else head
        if head is None and sill is not None:
            head = sill + h; notes.append(f"lintel '{lintel_txt}' not numeric -> head = sill + height")
        if sill is not None and head is not None and head - sill != h:
            notes.append(f"lintel-sill ({head - sill}) != tag height ({h})")
        openings.append({"page": pn, "floor": FLOORS[pn], "tag": code, "width": w, "height": h, "sill": sill, "head": head,
                         "kind": "door" if door else ("sliding" if code == "SD" else ("ventilator" if code == "V" else "window")),
                         "text": L["t"] + (" / LINTEL @" + lintel_txt if lintel_txt is not None else ""),
                         "pt": [round((L["bb"][0] + L["bb"][2]) / 2, 1), round((L["bb"][1] + L["bb"][3]) / 2, 1)],
                         "rotated": L["dir"] != [1.0, 0.0], "reversedText": L["rev"], "notes": notes})
json.dump(openings, open(sys.argv[2], "w"), indent=1)
json.dump(rooms, open(sys.argv[3], "w"), indent=1)
from collections import Counter
print("openings", len(openings), Counter((o["floor"], o["tag"]) for o in openings))
for o in openings: print(o["floor"], o["tag"], o["width"], o["height"], o["sill"], o["head"], o["kind"], o["pt"], o["notes"])
for r in rooms: print("ROOM", r["floor"], r["name"], r["label"], r["dims"])
wa = sum(o["width"] * o["height"] for o in openings if o["kind"] in ("window", "ventilator")) / 144
sd = sum(o["width"] * o["height"] for o in openings if o["kind"] == "sliding") / 144
print("window area sqft", wa, "sliding", sd)
