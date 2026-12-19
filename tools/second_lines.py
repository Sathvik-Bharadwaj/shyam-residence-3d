# dump coloured line segments (blue windows/doors, red, magenta) on page 3 in inches
import pymupdf, sys, collections
SX=413/(637.82-117.2); SY=475/(843.96-244.98)
X=lambda p:(p-117.2)*SX; Y=lambda p:(843.96-p)*SY
d=pymupdf.open(sys.argv[1]); pg=d[2]
want=[tuple(float(v) for v in c.split(',')) for c in sys.argv[2:]]
for it in pg.get_drawings():
    c=it.get('color')
    if not c: continue
    c=tuple(round(v,2) for v in c)
    if c not in want: continue
    for i in it['items']:
        if i[0]=='l':
            p,q=i[1],i[2]
            if p.x>680 or p.y>900: continue
            print(c, f"({X(p.x):6.1f},{Y(p.y):6.1f})-({X(q.x):6.1f},{Y(q.y):6.1f})")
        elif i[0]=='re':
            r=i[1]; print(c,'re',f"x[{X(r.x0):.1f},{X(r.x1):.1f}] y[{Y(r.y1):.1f},{Y(r.y0):.1f}]")
        elif i[0]=='c':
            print(c,'curve',f"({X(i[1].x):.1f},{Y(i[1].y):.1f})-({X(i[4].x):.1f},{Y(i[4].y):.1f})")
