import sys, json, math, numpy as np, cv2
sys.path.insert(0,'tools/kakao'); from pois import POIS
LAT0,LON0=35.9015,128.8490; MLAT=110950; MLON=111320*math.cos(math.radians(LAT0))
px={'성산홀':(950,511),'생명과학6관':(1162,508),'생명과학3관':(1160,530),'생명과학5관':(1213,566),'공학1관':(1152,738),'공학2관':(1104,739),
'공학5관':(1112,706),'공학7관':(1097,677),'인문1관':(903,784),'인문2관':(911,756),'디자인예술5관':(763,758),'교수연구동':(540,562),'국제관':(597,496),
'입지학사1호관':(639,365),'학생군사교육관':(711,402),'물류센터':(890,434),'DGB평생교육관':(848,479),'경영1관':(937,639),'사범1관':(740,688),
'사범2관':(692,670),'문천관':(672,697),'사회과학1관':(568,622),'공공인재관':(609,552),'신애학사1호관':(622,463)}
A=[];X=[];Z=[]
for n,(u,v) in px.items():
    la,lo=POIS[n][:2]; A.append([u,v,1]); X.append((lo-LON0)*MLON); Z.append(-(la-LAT0)*MLAT)
A=np.array(A); cx=np.linalg.lstsq(A,X,rcond=None)[0]; cz=np.linalg.lstsq(A,Z,rcond=None)[0]
res=np.hypot(A@cx-X,A@cz-Z); print('resid m: mean %.1f max %.1f'%(res.mean(),res.max()), [ (n,round(r)) for n,r in zip(px,res) if r>20])
m=cv2.imread('/tmp/k/bnd2/inside.png',0)
m=cv2.erode(m,np.ones((3,3),np.uint8))
cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); c=max(cs,key=cv2.contourArea)
c=cv2.approxPolyDP(c,1.5,True)[:,0,:]
poly=[[round(float(cx@[u,v,1]),1),round(float(cz@[u,v,1]),1)] for u,v in c]
print(len(poly), 'area km2', cv2.contourArea(np.array(poly,np.float32))/1e6)
json.dump(poly,open('/tmp/k/bnd2/boundary.json','w'))
xs=[p[0] for p in poly]; zs=[p[1] for p in poly]; print('bbox',min(xs),max(xs),min(zs),max(zs))
