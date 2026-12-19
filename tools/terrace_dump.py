import pymupdf, sys
doc=pymupdf.open(sys.argv[1]); page=doc[3]
from collections import Counter
cols=Counter()
for it in page.get_drawings():
    r=it['rect']
    if r.x0>680 or r.y1>900: continue
    f=it.get('fill'); c=it.get('color')
    key=(it['type'], tuple(round(v,2) for v in f) if f else None, tuple(round(v,2) for v in c) if c else None, round(it.get('width') or 0,2))
    cols[key]+=1
    if sys.argv[2]=='all' or sys.argv[2] in repr(key):
        print(key, [round(v,2) for v in r], [ (i[0],)+tuple(round(x,2) for p in i[1:] for x in (p if hasattr(p,'__len__') else [p])) for i in it['items']][:8])
if sys.argv[2]=='summary':
    for k,v in cols.most_common(): print(v,k)
