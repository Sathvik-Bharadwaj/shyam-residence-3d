# wall mask of page 2 in plan inches (2 px per inch), + rectangle decomposition
import pymupdf, sys, numpy as np, cv2
S=0.7951; OX,OY=122.78,847.32; R=2  # px per inch
doc=pymupdf.open(sys.argv[1]); page=doc[1]
Z=4.0; x0,y0=100,230
clip=pymupdf.Rect(x0,y0,680,870)
pix=page.get_pixmap(matrix=pymupdf.Matrix(Z,Z), clip=clip, alpha=False)
a=np.frombuffer(pix.samples,dtype=np.uint8).reshape(pix.h,pix.w,3)
black=(a.max(axis=2)<40).astype(np.uint8)*255
g=a.astype(int)
gray=((abs(g[:,:,0]-128)<14)&(abs(g[:,:,1]-128)<14)&(abs(g[:,:,2]-128)<14)).astype(np.uint8)*255
k=cv2.getStructuringElement(cv2.MORPH_RECT,(9,9))
m=cv2.morphologyEx(black|gray,cv2.MORPH_OPEN,k)
# warp into plan inches: plan x = (ptx-OX)*S, ptx = x0+px/Z
W,H=420*R,480*R
M=np.float32([[1/(Z*S)/ (1/R) ,0,0],[0,1,0]])
# build map
xs=(np.arange(W)/R-3)/S+OX; ys=OY-(np.arange(H)/R-3)/S   # 3in margin, row0 = y=-3 (south) -> flip later
mx=((xs-x0)*Z).astype(np.float32); my=((ys-y0)*Z).astype(np.float32)
MX,MY=np.meshgrid(mx,my)
pm=cv2.remap(m,MX,MY,cv2.INTER_NEAREST)   # row i = y = i/R-3 (south at row 0)
np.save(sys.argv[2]+'.npy',pm)
img=cv2.flip(pm,0)
out=cv2.cvtColor(255-img,cv2.COLOR_GRAY2BGR)
for v in range(0,420,12*1):
    pass
for v in range(0,421,24):
    X=int((v+3)*R); cv2.line(out,(X,0),(X,H),(200,200,255),1)
for v in range(0,481,24):
    Yp=H-int((v+3)*R); cv2.line(out,(0,Yp),(W,Yp),(200,200,255),1)
cv2.imwrite(sys.argv[2]+'.png',out)
