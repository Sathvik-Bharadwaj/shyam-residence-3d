import pymupdf, sys, numpy as np, cv2
doc = pymupdf.open(sys.argv[1]); page=doc[0]; Z=4.0
X0,Y0=90,220
clip=pymupdf.Rect(X0,Y0,700,900)
pix=page.get_pixmap(matrix=pymupdf.Matrix(Z,Z), clip=clip, alpha=False)
a=np.frombuffer(pix.samples,dtype=np.uint8).reshape(pix.h,pix.w,3)
black=((a.max(axis=2)<40)).astype(np.uint8)*255
k=cv2.getStructuringElement(cv2.MORPH_RECT,(9,9))
walls=cv2.morphologyEx(black,cv2.MORPH_OPEN,k)
np.save(sys.argv[2], walls>0)
n,lab,st,_=cv2.connectedComponentsWithStats((walls>0).astype(np.uint8))
SX=413/(648.92-126.32); SY=475/(846.48-245.22)
def tx(px): return (X0+px/Z-126.32)*SX
def ty(py): return (846.48-(Y0+py/Z))*SY
for i in range(1,n):
    x,y,w,h,ar=st[i]
    if ar<50: continue
    print(i, 'pt', [round(X0+x/Z,2),round(Y0+y/Z,2),round(X0+(x+w)/Z,2),round(Y0+(y+h)/Z,2)], 'in x[%.1f,%.1f] y[%.1f,%.1f]'%(tx(x),tx(x+w),ty(y+h),ty(y)), 'fill%.2f'%(ar/(w*h)))
