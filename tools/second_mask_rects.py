# Page-3 wall mask -> rectangles (pt and inches). usage: python -I second_mask_rects.py plan.pdf
import pymupdf, sys, numpy as np, cv2
SX=413/(637.82-117.2); SY=475/(843.96-244.98); X0=117.2; Y0=843.96
def X(p): return (p-X0)*SX
def Y(p): return (Y0-p)*SY
doc=pymupdf.open(sys.argv[1]); page=doc[2]; Z=8.0
clip=pymupdf.Rect(110,260,610,850)
pix=page.get_pixmap(matrix=pymupdf.Matrix(Z,Z),clip=clip,alpha=False)
a=np.frombuffer(pix.samples,dtype=np.uint8).reshape(pix.h,pix.w,3).astype(int)
black=(a.max(axis=2)<40)
gray=(abs(a-128).max(axis=2)<12)
m=((black|gray)).astype(np.uint8)*255
k=cv2.getStructuringElement(cv2.MORPH_RECT,(int(Z*3),int(Z*3)))
m=cv2.morphologyEx(m,cv2.MORPH_OPEN,k)
# greedy rectangle decomposition
rem=m>0; rects=[]
while rem.any():
    ys,xs=np.nonzero(rem); y,x=ys[0],xs[0]
    # grow right
    x1=x
    while x1+1<rem.shape[1] and rem[y,x1+1]: x1+=1
    y1=y
    while y1+1<rem.shape[0] and rem[y1+1,x:x1+1].all(): y1+=1
    # try alternative: grow down first
    y2=y
    while y2+1<rem.shape[0] and rem[y2+1,x]: y2+=1
    x2=x
    while x2+1<rem.shape[1] and rem[y:y2+1,x2+1].all(): x2+=1
    if (x2-x+1)*(y2-y+1)>(x1-x+1)*(y1-y+1): x1,y1=x2,y2
    rem[y:y1+1,x:x1+1]=False
    if (x1-x+1)>=Z*2 and (y1-y+1)>=Z*2: rects.append((x,y,x1+1,y1+1))
for (x,y,x1,y1) in sorted(rects,key=lambda r:(r[1],r[0])):
    px0,py0,px1,py1=clip.x0+x/Z,clip.y0+y/Z,clip.x0+x1/Z,clip.y0+y1/Z
    print(f"pt [{px0:7.2f},{py0:7.2f},{px1:7.2f},{py1:7.2f}]  in x[{X(px0):6.1f},{X(px1):6.1f}] y[{Y(py1):6.1f},{Y(py0):6.1f}]  w{X(px1)-X(px0):5.1f} h{Y(py0)-Y(py1):5.1f}")
