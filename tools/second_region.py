# dump all stroked line items inside a pt region (page 3), in inches. args: pdf x0 y0 x1 y1 [minlen_in]
import pymupdf, sys, collections
SX=413/(637.82-117.2); SY=475/(843.96-244.98)
X=lambda p:(p-117.2)*SX; Y=lambda p:(843.96-p)*SY
d=pymupdf.open(sys.argv[1]); pg=d[2]
x0,y0,x1,y1=map(float,sys.argv[2:6]); ml=float(sys.argv[6]) if len(sys.argv)>6 else 3
seen=set()
for it in pg.get_drawings():
    c=it.get('color'); 
    if c is None: continue
    c=tuple(round(v,2) for v in c)
    for i in it['items']:
        if i[0]!='l': continue
        p,q=i[1],i[2]
        if not(x0<=p.x<=x1 and x0<=q.x<=x1 and y0<=p.y<=y1 and y0<=q.y<=y1): continue
        a=(round(X(p.x),1),round(Y(p.y),1)); b=(round(X(q.x),1),round(Y(q.y),1))
        L=((a[0]-b[0])**2+(a[1]-b[1])**2)**.5
        if L<ml: continue
        k=(c,)+tuple(sorted([a,b]))
        if k in seen: continue
        seen.add(k); print(c,k[1],k[2],round(L,1))
