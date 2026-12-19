# Checks data/first.json and renders a top-down PNG (+ overlay on the PDF raster) for visual comparison.
import json, sys, os, numpy as np, cv2, pymupdf
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(open(os.path.join(ROOT, "data", "first.json")))
out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/first"
ok = True
print("== rooms (bbox vs labelDims)")
for r in d["rooms"]:
    xs = [p[0] for p in r["poly"]]; ys = [p[1] for p in r["poly"]]
    w, h = max(xs)-min(xs), max(ys)-min(ys); lw, lh = r["labelDims"]
    e = max(abs(w-lw)/lw, abs(h-lh)/lh)
    flag = "OK" if e <= 0.01 else "FAIL"; ok &= e <= 0.01 or not r["label"]
    print(f"  {r['name']:22s} {w:6.1f}x{h:6.1f} vs {lw}x{lh}  err {e*100:.2f}% {flag}")
print("== openings")
W = {w["id"]: w for w in d["walls"]}
def L(w): return ((w["a"][0]-w["b"][0])**2 + (w["a"][1]-w["b"][1])**2) ** .5
byw = {}
for o in d["openings"]:
    w = W[o["wall"]]; s, e = o["at"]-o["width"]/2, o["at"]+o["width"]/2
    inside = s >= -1e-6 and e <= L(w)+1e-6
    ok &= inside
    print(f"  {o['id']:12s} {o.get('tag') or '-':5s} wall {o['wall']:10s} [{s:6.1f},{e:6.1f}] of {L(w):6.1f} w{o['width']} sill{o['sill']} head{o['head']} {'OK' if inside else 'OUTSIDE'}")
    byw.setdefault(o["wall"], []).append((s, e, o["sill"], o["head"], o["id"]))
for k, v in byw.items():
    for i in range(len(v)):
        for j in range(i+1, len(v)):
            a, b = v[i], v[j]
            if a[0] < b[1] and b[0] < a[1] and a[2] < b[3] and b[2] < a[3]:
                ok = False; print("  OVERLAP", a[4], b[4])
print("== stairs")
for s in d["stairs"]:
    tops = [t["top"] for t in s["steps"]]
    mono = all(tops[i] < tops[i+1] for i in range(len(tops)-1))
    print(f"  {s['id']}: {len(tops)} treads, tops {tops[0]:.2f}..{tops[-1]:.2f}, monotonic {mono}, arrival {s['arrival']['top']}")
    ok &= mono
print("ALL CHECKS", "PASS" if ok else "FAIL")

# ---- render: plan inches -> PDF page raster (overlay) ----
S, (OX, OY) = d["registration"]["inPerPt"], d["registration"]["originPt"]
Z = 4.0; clip = pymupdf.Rect(100, 230, 680, 870)
pix = pymupdf.open(os.path.join(ROOT, "drawings", "plan.pdf"))[1].get_pixmap(matrix=pymupdf.Matrix(Z, Z), clip=clip, alpha=False)
bg = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, 3).copy()
def P(x, y): return (int(round(((x/S)+OX-clip.x0)*Z)), int(round(((OY-y/S)-clip.y0)*Z)))
def draw(img, alpha_bg):
    img[:] = (img.astype(float)*alpha_bg + 255*(1-alpha_bg)).astype(np.uint8)
    cv2.polylines(img, [np.array([P(*p) for p in d["slab"]["poly"]])], True, (180, 180, 180), 2)
    for h in d["slab"]["holes"]:
        cv2.polylines(img, [np.array([P(*p) for p in h])], True, (0, 140, 255), 2)
    for r in d["rooms"]:
        cv2.polylines(img, [np.array([P(*p) for p in r["poly"]])], True, (0, 160, 0), 2)
    for s in d["stairs"]:
        for t in s["steps"]:
            cv2.polylines(img, [np.array([P(*p) for p in t["poly"]])], True, (200, 120, 0), 1)
    for w in d["walls"]:
        a, b, t = w["a"], w["b"], w["t"]/2
        x0, x1 = sorted([a[0], b[0]]); y0, y1 = sorted([a[1], b[1]])
        if a[1] == b[1]: y0, y1 = a[1]-t, a[1]+t
        else: x0, x1 = a[0]-t, a[0]+t
        cv2.rectangle(img, P(x0, y1), P(x1, y0), (0, 0, 0), -1)
    for c in d["columns"]:
        cv2.rectangle(img, P(c["x"]-c["w"]/2, c["y"]+c["d"]/2), P(c["x"]+c["w"]/2, c["y"]-c["d"]/2), (90, 90, 90), -1)
    col = {"window": (255, 80, 0), "door": (0, 0, 255), "ventilator": (255, 0, 255), "opening": (0, 200, 255), "sliding": (0, 128, 128)}
    for o in d["openings"]:
        w = W[o["wall"]]; a, b = np.array(w["a"], float), np.array(w["b"], float); u = (b-a)/L(w)
        n = np.array([-u[1], u[0]])*w["t"]/2
        p0 = a+u*(o["at"]-o["width"]/2); p1 = a+u*(o["at"]+o["width"]/2)
        poly = np.array([P(*(p0-n)), P(*(p1-n)), P(*(p1+n)), P(*(p0+n))])
        cv2.fillPoly(img, [poly], col[o["type"]])
    for r in d["railings"]:
        cv2.line(img, P(*r["a"]), P(*r["b"]), (0, 220, 220), 2)
    return img
ov = draw(bg.copy(), 0.45)
cv2.imwrite(out + "_overlay.png", cv2.resize(ov, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA))
cv2.imwrite(out + "_plan.png", cv2.resize(draw(np.full_like(bg, 255), 1.0), None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA))
print("wrote", out + "_overlay.png", out + "_plan.png")
