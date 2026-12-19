import pymupdf, sys
doc=pymupdf.open(sys.argv[1]); p=doc[0]
x0,y0,x1,y1=map(float,sys.argv[2:6]); colfilter=sys.argv[6] if len(sys.argv)>6 else None
SX=413/(648.92-126.32); SY=475/(846.48-245.22)
tx=lambda x:round((x-126.32)*SX,1); ty=lambda y:round((846.48-y)*SY,1)
segs=set()
for it in p.get_drawings():
    r=it['rect']
    if r.x1<x0 or r.x0>x1 or r.y1<y0 or r.y0>y1: continue
    c=tuple(round(v,2) for v in (it.get('color') or it.get('fill') or (9,9,9)))
    if colfilter and str(c)!=colfilter: continue
    for i in it['items']:
        if i[0]=='l':
            a,b=i[1],i[2]
            if abs(a.x-b.x)+abs(a.y-b.y)<3: continue
            segs.add((c,tx(a.x),ty(a.y),tx(b.x),ty(b.y),round(it.get('width') or 0,2)))
        elif i[0]=='re':
            R=i[1]; segs.add((c,'re',tx(R.x0),ty(R.y1),tx(R.x1),ty(R.y0)))
        elif i[0]=='c': segs.add((c,'curve',tx(i[1].x),ty(i[1].y),tx(i[4].x),ty(i[4].y)))
for s in sorted(segs,key=str): print(s)
