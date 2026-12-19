import pymupdf, sys, collections
doc=pymupdf.open(sys.argv[1]); page=doc[1]
D=page.get_drawings()
c=collections.Counter()
for it in D:
    f=it.get('fill'); s=it.get('color')
    c[(it['type'], tuple(round(v,2) for v in f) if f else None, tuple(round(v,2) for v in s) if s else None, round(it.get('width') or 0,2))]+=1
for k,v in c.most_common(60): print(v,k)
print("ticks")
for it in D:
    f=it.get('fill'); r=it['rect']
    if f and round(f[0],2)==0.6 and r.width<3.5 and r.height<3.5:
        print(round((r.x0+r.x1)/2,2),round((r.y0+r.y1)/2,2))
