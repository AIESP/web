import numpy as np,json,pathlib,argparse
from PIL import Image,ImageDraw
from scipy.optimize import minimize
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--pads',type=pathlib.Path,required=True);ap.add_argument('--out',type=pathlib.Path,required=True);args=ap.parse_args();S=args.source_root/'web/platform/assets/m5stack-module-proto-m001';im=np.array(Image.open(S/'reference-front-photo.jpg').convert('RGB'),float);pads=json.load(open(args.pads));mount=[p for p in pads if p['holeMm']>3];origin=np.mean([p['xyMm']for p in mount],axis=0);holes=np.array([np.array(p['xyMm'])-origin for p in pads if .89<p['holeMm']<.91 and p['xyMm'][0]-origin[0]<18]);assert len(holes)==260
def fit(X,Y):
 A=[];b=[]
 for (x,y),(u,v)in zip(X,Y):A.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);b.extend([u,v])
 return np.r_[np.linalg.lstsq(A,b,rcond=None)[0],1].reshape(3,3)
def proj(q,H):
 v=np.c_[q,np.ones(len(q))]@H.T;return v[:,:2]/v[:,2:]
# Refine each cavity using local circular contrast in the board plane, not text generation.
# Contrast: photos have bright annular pad rings surrounding darker drilled cavities.
from scipy.ndimage import map_coordinates
gray=im.mean(2);angles=np.arange(16)*2*np.pi/16;inner=np.c_[np.cos(angles),np.sin(angles)]*.12;ring=np.c_[np.cos(angles),np.sin(angles)]*.64
H=fit(np.array([[-22.86,17.78],[-22.86,-17.78],[10.16,22.86],[10.16,-22.86]]),np.array([[374,218],[138,343],[608,331],[302,515]]));H0=H.copy();correspond=[]
for q in holes:
 def score(delta):
  xy=q+delta;pc=proj(xy[None,:]+inner,H0);pr=proj(xy[None,:]+ring,H0);c=map_coordinates(gray,[pc[:,1],pc[:,0]],order=1,mode='nearest').mean();r=map_coordinates(gray,[pr[:,1],pr[:,0]],order=1,mode='nearest').mean();return c-r+.2*np.dot(delta,delta)
 r=minimize(score,[0,0],method='Nelder-Mead',options={'maxiter':120,'xatol':.002});delta=r.x
 if np.linalg.norm(delta)<.9 and r.fun<-8:correspond.append((q,proj((q+delta)[None,:],H0)[0],float(r.fun)))
# Robust homography fitting to independently selected photographic cavity centers.
X=np.array([v[0]for v in correspond]);Y=np.array([v[1]for v in correspond]);H=fit(X,Y)
for _ in range(4):
 residual=np.linalg.norm(proj(X,H)-Y,axis=1);keep=residual<3;H=fit(X[keep],Y[keep])
residual=np.linalg.norm(proj(X,H)-Y,axis=1);print('matched',len(correspond),'inliers',sum(residual<3),'maxinlier',max(residual[residual<3]));args.out.write_text(json.dumps({'pcbOrigin':origin.tolist(),'pcbMmToSourceImageHomography':H.tolist(),'manualCavitySeeds':{'rootMm':[[-22.86,17.78],[-22.86,-17.78],[10.16,22.86],[10.16,-22.86]],'sourcePx':[[374,218],[138,343],[608,331],[302,515]],'uncertaintySourcePixels':2},'method':'Independent four cavity seeds on own original photo, then260 measured annular-contrast minima and robust source homography fit; inlier cutoff3sourcepixels. PCBorigin from four ownPcbDocmounts, not silhouettecorner scaling.','selectedMatches':[{'rootXYmm':q.tolist(),'sourcePx':p.tolist(),'ringContrastScore':s,'reprojectionErrorPx':float(e)}for(q,p,s),e in zip(correspond,residual)],'inlierCount':int(sum(residual<3))},indent=2))
