import json, sys, math, numpy as np, cv2
d=json.load(open(sys.argv[1])); out=sys.argv[2]
ok=True
W={w['id']:w for w in d['walls']}
for r in d['rooms']:
    xs=[p[0] for p in r['poly']]; ys=[p[1] for p in r['poly']]
    bw,bh=max(xs)-min(xs),max(ys)-min(ys); lw,lh=r['labelDims']
    e=max(abs(bw-lw)/lw,abs(bh-lh)/lh); ok&=e<=0.01
    print(f"room {r['name']:30s} bbox {bw:.1f}x{bh:.1f} label {lw}x{lh} err {e*100:.2f}% {'OK' if e<=0.01 else 'FAIL'}")
byw={}
for o in d['openings']:
    w=W[o['wall']]; L=math.dist(w['a'],w['b']); s,e=o['at']-o['width']/2,o['at']+o['width']/2
    good=s>=-1e-6 and e<=L+1e-6; ok&=good
    print(f"open {o['id']:14s} [{s:.1f},{e:.1f}] in wall len {L:.1f} {'OK' if good else 'FAIL'}")
    byw.setdefault(o['wall'],[]).append((s,e,o['id']))
for k,v in byw.items():
    v.sort()
    for a,b in zip(v,v[1:]):
        if b[0]<a[1]: ok=False; print('OVERLAP',a,b)
# opening vs columns overlap
for o in d['openings']:
    w=W[o['wall']]; L=math.dist(w['a'],w['b']); ux,uy=(w['b'][0]-w['a'][0])/L,(w['b'][1]-w['a'][1])/L
    for t in (o['at']-o['width']/2+0.5, o['at']+o['width']/2-0.5):
        px,py=w['a'][0]+ux*t,w['a'][1]+uy*t
        for c in d['columns']:
            if abs(px-c['x'])<c['w']/2 and abs(py-c['y'])<c['d']/2: ok=False; print('OPENING IN COLUMN',o['id'],c['id'])
print('ALL OK' if ok else 'SOME FAIL')
# render
S=4; ox,oy=40,40; H=int((480+2*oy)*S/1); Wd=int((420+2*ox)*S)
img=np.full((H,Wd,3),255,np.uint8)
P=lambda x,y:(int((x+ox)*S),int(H-(y+oy)*S))
for poly in d['site']['setbackPolys']: cv2.fillPoly(img,[np.array([P(*p) for p in poly])],(200,235,200))
cv2.polylines(img,[np.array([P(*p) for p in d['site']['plot']])],True,(255,0,255),1)
for r in d['rooms']: cv2.polylines(img,[np.array([P(*p) for p in r['poly']])],True,(255,150,0),2)
for s in d['stairs'][0]['steps']: cv2.polylines(img,[np.array([P(*p) for p in s['poly']])],True,(120,120,120),1)
for w in d['walls']:
    a,b=np.array(w['a'],float),np.array(w['b'],float); L=np.linalg.norm(b-a); u=(b-a)/L; n=np.array([-u[1],u[0]])*w['t']/2
    col=(0,0,0) if w['kind']!='low' else (90,90,90)
    cv2.fillPoly(img,[np.array([P(*(a+n)),P(*(b+n)),P(*(b-n)),P(*(a-n))])],col)
for c in d['columns']: cv2.rectangle(img,P(c['x']-c['w']/2,c['y']-c['d']/2),P(c['x']+c['w']/2,c['y']+c['d']/2),(128,128,128),-1)
cols={'window':(255,0,0),'door':(0,0,255),'sliding':(0,160,255),'opening':(0,200,0)}
for o in d['openings']:
    w=W[o['wall']]; a,b=np.array(w['a'],float),np.array(w['b'],float); L=np.linalg.norm(b-a); u=(b-a)/L; n=np.array([-u[1],u[0]])*(w['t']/2+1)
    p0=a+u*(o['at']-o['width']/2); p1=a+u*(o['at']+o['width']/2)
    cv2.fillPoly(img,[np.array([P(*(p0+n)),P(*(p1+n)),P(*(p1-n)),P(*(p0-n))])],cols[o['type']])
for f in d['furniture']: cv2.rectangle(img,P(f['x']-f['w']/2,f['y']-f['d']/2),P(f['x']+f['w']/2,f['y']+f['d']/2),(0,120,0) if f['type']=='plant' else (200,0,200),1)
for r in d['railings']: cv2.line(img,P(*r['a']),P(*r['b']),(0,0,200),2)
cv2.imwrite(out,img)
