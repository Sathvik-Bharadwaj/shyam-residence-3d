import pymupdf, sys
doc=pymupdf.open(sys.argv[1]); page=doc[1]
S=0.7951; OX,OY=122.78,847.32
def X(x): return round((x-OX)*S,1)
def Y(y): return round((OY-y)*S,1)
want=sys.argv[2] if len(sys.argv)>2 else 'black'
for it in page.get_drawings():
    f=it.get('fill')
    if not f: continue
    f=tuple(round(v,2) for v in f)
    if want=='black' and f!=(0,0,0): continue
    if want=='gray' and f!=(0.5,0.5,0.5): continue
    if want=='other' and f in [(0,0,0),(0.5,0.5,0.5),(0.6,0.6,0.6)]: continue
    r=it['rect']
    if r.width<1 and r.height<1: continue
    print(f, 'x',X(r.x0),X(r.x1),'y',Y(r.y1),Y(r.y0),' w',round(r.width*S,1),'h',round(r.height*S,1), len(it['items']), ''.join(i[0] for i in it['items'])[:12])
