import pymupdf, sys, numpy as np, cv2
doc = pymupdf.open(sys.argv[1]); pno=int(sys.argv[2]); Z=4.0
page=doc[pno-1]
clip=pymupdf.Rect(90,220,700,900)
pix=page.get_pixmap(matrix=pymupdf.Matrix(Z,Z), clip=clip, alpha=False)
a=np.frombuffer(pix.samples,dtype=np.uint8).reshape(pix.h,pix.w,3)
black=((a.max(axis=2)<40)).astype(np.uint8)*255
k=cv2.getStructuringElement(cv2.MORPH_RECT,(9,9))
walls=cv2.morphologyEx(black,cv2.MORPH_OPEN,k)
gray=((abs(a[:,:,0].astype(int)-128)<12)&(abs(a[:,:,1].astype(int)-128)<12)&(abs(a[:,:,2].astype(int)-128)<12)).astype(np.uint8)*255
gray=cv2.morphologyEx(gray,cv2.MORPH_OPEN,k)
out=np.full_like(a,255); out[walls>0]=(0,0,0); out[gray>0]=(200,60,60)
cv2.imwrite(sys.argv[3], cv2.resize(out,None,fx=0.5,fy=0.5,interpolation=cv2.INTER_AREA))
print(pix.w,pix.h)
