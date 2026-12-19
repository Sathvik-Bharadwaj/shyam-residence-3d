# cluster furniture-coloured drawings on page 3 into bboxes (inches)
import pymupdf, sys
SX=413/(637.82-117.2); SY=475/(843.96-244.98)
X=lambda p:(p-117.2)*SX; Y=lambda p:(843.96-p)*SY
pg=pymupdf.open(sys.argv[1])[2]
cols={(0.3,0.07,0.0),(0.5,0.25,0.0),(0.8,0.41,0.16)}
boxes=[]
for it in pg.get_drawings():
    c=it.get('color') or it.get('fill')
    if not c or tuple(round(v,2) for v in c) not in cols: continue
    r=it['rect']
    if r.x0>680 or r.y1>900: continue
    boxes.append([r.x0,r.y0,r.x1,r.y1,tuple(round(v,2) for v in c)])
# merge overlapping
merged=True
while merged:
    merged=False; out=[]
    while boxes:
        b=boxes.pop()
        for o in out:
            if o[4]==b[4] and not(b[0]>o[2]+0.5 or b[2]<o[0]-0.5 or b[1]>o[3]+0.5 or b[3]<o[1]-0.5):
                o[0]=min(o[0],b[0]);o[1]=min(o[1],b[1]);o[2]=max(o[2],b[2]);o[3]=max(o[3],b[3]);merged=True;break
        else: out.append(b)
    boxes=out
for b in sorted(boxes,key=lambda b:(b[4],b[1])):
    w=X(b[2])-X(b[0]); h=Y(b[1])-Y(b[3])
    if w*h<20: continue
    print(b[4], f"x[{X(b[0]):.1f},{X(b[2]):.1f}] y[{Y(b[3]):.1f},{Y(b[1]):.1f}] {w:.0f}x{h:.0f}")
