import pymupdf, sys
doc = pymupdf.open(sys.argv[1])
for pno in range(4):
    page=doc[pno]
    out=[]
    for it in page.get_drawings():
        f=it.get('fill'); r=it['rect']
        if f and round(f[0],2)==0.6 and r.width<3.5 and r.height<3.5 and r.x0<680:
            out.append((round((r.x0+r.x1)/2,2),round((r.y0+r.y1)/2,2)))
    # 34'-5" ticks: near y~233 ; 39'-7" ticks near x ~650-661
    top=[p for p in out if p[1]<240]; right=[p for p in out if p[0]>645]
    print(pno+1, "top", sorted(top), "right", sorted(right, key=lambda p:p[1]))
