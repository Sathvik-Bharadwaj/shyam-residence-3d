import json, sys, os, math, numpy as np, cv2
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(open(os.path.join(ROOT, 'data/terrace.json')))
ok = True
def area(p): return 0.5*sum(p[i][0]*p[(i+1)%len(p)][1]-p[(i+1)%len(p)][0]*p[i][1] for i in range(len(p)))
for r in d['rooms']:
    xs=[p[0] for p in r['poly']]; ys=[p[1] for p in r['poly']]
    bw, bh = max(xs)-min(xs), max(ys)-min(ys)
    msg = f"room {r['id']} {r['name']}: bbox {bw}x{bh}"
    if r.get('labelDims'):
        ex=[abs(bw-r['labelDims'][0])/r['labelDims'][0], abs(bh-r['labelDims'][1])/r['labelDims'][1]]
        msg += f" vs {r['labelDims']} err {max(ex)*100:.2f}%"; ok &= max(ex) <= 0.01
    if area(r['poly']) <= 0: msg += " NOT CCW"; ok = False
    print(msg)
walls = {w['id']: w for w in d['walls']}
byw = {}
for o in d['openings']:
    w = walls[o['wall']]; L = math.dist(w['a'], w['b'])
    s, e = o['at']-o['width']/2, o['at']+o['width']/2
    good = s >= 0 and e <= L and o['head'] > o['sill']
    ok &= good
    byw.setdefault(o['wall'], []).append((s, e, o['id']))
    print(f"opening {o['id']} {o['tag']} in {w['id']} [{s},{e}] of {L:.2f} {'OK' if good else 'FAIL'}")
for wid, lst in byw.items():
    lst.sort()
    for a, b in zip(lst, lst[1:]):
        if b[0] < a[1]: print('OVERLAP', a, b); ok = False
print('ALL CHECKS', 'PASS' if ok else 'FAIL')
# render (match p-4 crop orientation: north up)
sc = 4; pad = 20; Wd, Ht = int(413*sc)+2*pad, int(475*sc)+2*pad
img = np.full((Ht, Wd, 3), 255, np.uint8)
P = lambda x, y: (int(pad+x*sc), int(Ht-pad-y*sc))
cv2.rectangle(img, P(0,0), P(413,475), (200,200,200), 1)
for poly in [d['slab']['poly']]+d['slab']['holes']:
    cv2.polylines(img, [np.array([P(*p) for p in poly])], True, (180,180,180), 1)
for r in d['roof']:
    cv2.polylines(img, [np.array([P(*p) for p in r['poly']])], True, (0,160,255), 1)
    for h in r['holes']: cv2.polylines(img, [np.array([P(*p) for p in h])], True, (0,160,255), 2)
for w in d['walls']:
    (ax, ay), (bx, by), t = w['a'], w['b'], w['t']
    if ax == bx: x0,x1,y0,y1 = ax-t/2, ax+t/2, min(ay,by), max(ay,by)
    else: x0,x1,y0,y1 = min(ax,bx), max(ax,bx), ay-t/2, ay+t/2
    col = (0,0,0) if w['kind'] != 'parapet' else (120,120,120)
    cv2.rectangle(img, P(x0,y0), P(x1,y1), col, -1)
for c in d['columns']:
    cv2.rectangle(img, P(c['x']-c['w']/2, c['y']-c['d']/2), P(c['x']+c['w']/2, c['y']+c['d']/2), (0,200,0), 2)
for o in d['openings']:
    w = walls[o['wall']]; (ax, ay), (bx, by) = w['a'], w['b']; L = math.dist(w['a'], w['b'])
    ux, uy = (bx-ax)/L, (by-ay)/L; t = w['t']/2+1
    s, e = o['at']-o['width']/2, o['at']+o['width']/2
    pts = [(ax+ux*s - uy*t, ay+uy*s + ux*t), (ax+ux*e + uy*t, ay+uy*e - ux*t)]
    col = (255,0,0) if o['type']=='window' else (0,0,255)
    cv2.rectangle(img, P(*pts[0]), P(*pts[1]), col, -1)
for r in d['rooms']:
    cv2.polylines(img, [np.array([P(*p) for p in r['poly']])], True, (200,0,200), 2)
for l in d['labels']:
    cv2.putText(img, l['text'], P(l['x']-30, l['y']), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0,0,200), 2)
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/terrace_render.png'
cv2.imwrite(out, img)
