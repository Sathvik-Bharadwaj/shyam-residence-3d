# Checks data/second.json and renders a top-down PNG. usage: python -I second_check.py <json> <out.png>
import json, sys, cv2, numpy as np
d = json.load(open(sys.argv[1]))
ok = True
print("== rooms vs labelDims")
for r in d["rooms"]:
    xs = [p[0] for p in r["poly"]]; ys = [p[1] for p in r["poly"]]
    bw, bh = max(xs) - min(xs), max(ys) - min(ys)
    if not r["labelDims"]: print(f"  {r['id']:8} {bw}x{bh} (no label)"); continue
    lw, lh = r["labelDims"]; e = max(abs(bw - lw) / lw, abs(bh - lh) / lh) * 100
    flag = "OK" if e <= 1 else "FAIL"; ok &= e <= 1
    print(f"  {r['id']:8} bbox {bw}x{bh} label {lw}x{lh} err {e:.2f}% {flag}")
print("== openings")
walls = {w["id"]: w for w in d["walls"]}
byw = {}
for o in d["openings"]:
    w = walls[o["wall"]]; L = abs(w["b"][0] - w["a"][0]) + abs(w["b"][1] - w["a"][1])
    s, e = o["at"] - o["width"] / 2, o["at"] + o["width"] / 2
    good = s >= -1e-6 and e <= L + 1e-6 and o["head"] > o["sill"]
    ok &= good; byw.setdefault(o["wall"], []).append((s, e, o["id"]))
    print(f"  {o['id']:8} {str(o['tag']):5} wall {o['wall']:6} L={L:6.1f} span [{s:6.1f},{e:6.1f}] w{o['width']} sill{o['sill']} head{o['head']} {'OK' if good else 'FAIL'}")
for wid, l in byw.items():
    l.sort()
    for a, b in zip(l, l[1:]):
        if b[0] < a[1] - 1e-6: ok = False; print("  OVERLAP", wid, a, b)
print("== overall", "PASS" if ok else "FAIL")

S = 4; pad = 20
img = np.full((475 * S + 2 * pad, 413 * S + 2 * pad, 3), 255, np.uint8)
P = lambda x, y: (int(pad + x * S), int(pad + (475 - y) * S))
cv2.rectangle(img, P(0, 0), P(413, 475), (200, 200, 200), 1)
for r in d["rooms"]:
    pts = np.array([P(*p) for p in r["poly"]], np.int32)
    cv2.polylines(img, [pts], True, (0, 160, 0), 1)
    cx = sum(p[0] for p in r["poly"]) / len(r["poly"]); cy = sum(p[1] for p in r["poly"]) / len(r["poly"])
    cv2.putText(img, r["name"][:10], P(cx - 20, cy), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 120, 0), 1)
for h in d["slab"]["holes"]:
    cv2.polylines(img, [np.array([P(*p) for p in h], np.int32)], True, (255, 0, 255), 2)
for s in d["stairs"]:
    for st in s["steps"]:
        cv2.polylines(img, [np.array([P(*p) for p in st["poly"]], np.int32)], True, (150, 100, 0), 1)
for w in d["walls"]:
    (ax, ay), (bx, by), t = w["a"], w["b"], w["t"] / 2
    if ay == by: p0, p1 = P(min(ax, bx), ay + t), P(max(ax, bx), ay - t)
    else: p0, p1 = P(ax - t, max(ay, by)), P(ax + t, min(ay, by))
    cv2.rectangle(img, p0, p1, (0, 0, 0) if w["kind"] != "parapet" else (140, 140, 140), -1)
col = {"window": (255, 120, 0), "door": (0, 0, 255), "sliding": (0, 200, 255), "ventilator": (255, 0, 160), "opening": (0, 200, 0)}
for o in d["openings"]:
    w = walls[o["wall"]]; (ax, ay), (bx, by) = w["a"], w["b"]; t = w["t"] / 2 + 0.5
    s = o["at"] - o["width"] / 2; e = o["at"] + o["width"] / 2
    if ay == by:
        sg = 1 if bx > ax else -1; p0, p1 = P(ax + sg * s, ay + t), P(ax + sg * e, ay - t)
    else:
        sg = 1 if by > ay else -1; p0, p1 = P(ax - t, ay + sg * s), P(ax + t, ay + sg * e)
    cv2.rectangle(img, p0, p1, col[o["type"]], -1)
for c in d["columns"]:
    cv2.rectangle(img, P(c["x"] - c["w"] / 2, c["y"] + c["d"] / 2), P(c["x"] + c["w"] / 2, c["y"] - c["d"] / 2), (120, 120, 120), -1)
for r in d["railings"]:
    cv2.line(img, P(*r["a"]), P(*r["b"]), (0, 0, 200), 2)
for f in d["furniture"]:
    cv2.rectangle(img, P(f["x"] - f["w"] / 2, f["y"] + f["d"] / 2), P(f["x"] + f["w"] / 2, f["y"] - f["d"] / 2), (60, 90, 160), 1)
cv2.imwrite(sys.argv[2], img)
