import pymupdf, sys
doc = pymupdf.open(sys.argv[1]); page = doc[int(sys.argv[2])-1]
for b in page.get_text("dict")["blocks"]:
    for l in b.get("lines",[]):
        t="".join(s["text"] for s in l["spans"]).strip()
        x0,y0,x1,y1=l["bbox"]
        if x0<680 and y1<1060 and t: print(round(x0,1),round(y0,1),round(x1,1),round(y1,1), l["dir"], repr(t))
