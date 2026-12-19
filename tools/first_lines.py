import pymupdf, sys
S=0.7951; OX,OY=122.78,847.32
doc=pymupdf.open(sys.argv[1]); page=doc[1]
cols=[tuple(map(float,c.split(','))) for c in sys.argv[2].split(';')]
minlen=float(sys.argv[3]) if len(sys.argv)>3 else 3
for it in page.get_drawings():
    s=it.get('color')
    if not s: continue
    s=tuple(round(v,2) for v in s)
    if s not in cols: continue
    for i in it['items']:
        if i[0]=='l':
            p,q=i[1],i[2]
            a=((p.x-OX)*S,(OY-p.y)*S); b=((q.x-OX)*S,(OY-q.y)*S)
            L=((a[0]-b[0])**2+(a[1]-b[1])**2)**.5
            if L>=minlen: print(s,'%.1f,%.1f -> %.1f,%.1f  L=%.1f'%(a+b+(L,)))
        elif i[0]=='c':
            p,q=i[1],i[4]
            print(s,'curve %.1f,%.1f -> %.1f,%.1f'%((p.x-OX)*S,(OY-p.y)*S,(q.x-OX)*S,(OY-q.y)*S))
