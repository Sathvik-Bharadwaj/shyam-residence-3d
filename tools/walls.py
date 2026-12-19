import pymupdf, sys
doc = pymupdf.open(sys.argv[1]); pno=int(sys.argv[2])
page = doc[pno-1]
for it in page.get_drawings():
    f = it.get('fill')
    if f and tuple(round(v,2) for v in f) in [(0,0,0),(0.6,0.6,0.6),(0.5,0.5,0.5),(0.58,0.58,0.6)]:
        r = it['rect']
        if r.x0>680 or r.y1>1100: continue
        print(tuple(round(v,2) for v in f)[0], [round(v,2) for v in (r.x0,r.y0,r.x1,r.y1)], round(r.width,2), round(r.height,2), len(it['items']), [i[0] for i in it['items']][:6])
