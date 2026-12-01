"""Uncalibrated coordinate/pixel utilities, no SKU shapes or physical dimensions."""
import pathlib,json,math,numpy as np,trimesh,cv2
from PIL import Image
from OCP.OSD import OSD_Parallel,OSD_ThreadPool
# Only this geometry process: avoid nondeterministic parallel Boolean triangulations.
OSD_Parallel.SetUseOcctThreads_s(True)
_pool=OSD_ThreadPool.DefaultPool_s(1)
if _pool.NbThreads()!=1:_pool.Init(1)
_pool.SetNbDefaultThreadsToLaunch(1)
from accessory_expansion_asset import write,sha
from module_source_bound_20261130 import SourceBoundAsset
R=pathlib.Path(__file__).resolve().parents[1]
# Existing drawing utilities use historical *Mm parameter names internally only.
# Public model/plan coordinates are display units and never physical millimetres.
_NAMES=['size','center','outline','holes','depth','radius','tube','labelSize','labelOffset','position','bounds','offset','bodySize','uvFrom','normalRange','minZ','maxZ','zPlanes','zTolerance','profile','dimensions']
def display_fields(x):
 if isinstance(x,list):return[display_fields(v)for v in x]
 if isinstance(x,dict):return{('displaySizeUnits'if k=='physicalSizeMm'else k[:-2]+'DisplayUnits'if k in[n+'Mm'for n in _NAMES]else k):display_fields(v)for k,v in x.items()}
 return x
class DisplayAsset(SourceBoundAsset):
 def finish_display(self,groups,completeness,focusTargets):
  (self.out/'geometry.bin').write_bytes(b''.join(self.buffers));p=self.plan
  helpers=['tools/accessory_expansion_asset.py','tools/module_source_bound_20261130.py','tools/psu_display_asset_20261130.py'];producer=p['producer'];m=dict(schemaVersion='1',id=self.id,unit='displayUnits',dimensions=None,strideFloats=6,binary='geometry.bin',scaleCalibration=p['scaleCalibration'],parts=display_fields(self.parts),derivedParts=display_fields(self.derived),connectorAnchors=display_fields(self.anchors),textures=display_fields(self.textures),sourceTransform=None,referencePhotos=[dict(sourceId='photo-'+str(n),file=self.source_photo(n).name,view=v)for n,v in p['referencePhotoViews']],presentation=display_fields(dict(bodySizeMm=p['bodySizeDisplayUnits'],inspectionGroups=groups,focusTargets=focusTargets)),modelCompleteness=completeness,provenance=dict(publicConsumerBaseline=p['publicConsumerBaseline'],cadStatus='NoexactSKU nativeCAD/physicalscale accepted; ownvisiblephotoexterior inuncalibrateddisplaycoordinates only.',sources=p['sources'],sourceLicense='Generatedgeometry projectcode; manufacturer/retailerimages retainpublisher rights, not MIT relicensing.',reproducer=dict(file=producer,sha256=sha(R/producer),helperFile=helpers[0],helperSha256=sha(R/helpers[0]),ownHelperFile=helpers[2],ownHelperSha256=sha(R/helpers[2]),dependencies=[dict(file=f,sha256=sha(R/f))for f in helpers])),limitations=p['limitations']);m['artifacts']={q.name:sha(q)for q in sorted(self.out.iterdir())if q.is_file()and q.name not in['model.json','geometry-stage.json']};write(self.out/'model.json',m);report=dict(id=self.id,modelSha256=sha(self.out/'model.json'),geometrySha256=sha(self.out/'geometry.bin'),generatedSolids=len(self.parts),derivedParts=len(self.derived),unit='displayUnits',physicalDimensionsMm=None,leadLengthMm=None,status='PARTIALuncalibratedappearance only; no guest/physicalfit/1:1acceptance');write(self.out/'geometry-stage.json',report);return report
 def paper_quad(self,name,n,quad,size,center,rotation=(0,0,0),paper_mask=None):
  texture=self.quad_texture(name,n,quad,size,resolution=(360,240))
  if paper_mask:
   image=np.array(Image.open(self.source_photo(n)).convert('RGB'));x1,y1,x2,y2=paper_mask['roi'];roi=image[y1:y2,x1:x2];mask=(roi.mean(axis=2)>paper_mask['threshold']).astype('uint8')*255;contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);edge=max(contours,key=cv2.contourArea);assert cv2.contourArea(edge)>100;full=np.zeros(image.shape[:2],dtype='uint8');cv2.fillPoly(full,[edge+np.array([x1,y1])],255);pixels=np.array(Image.open(self.out/texture).convert('RGBA'));M=np.array(self.textures[-1]['homographySourceToTexture']);pixels[:,:,3]=cv2.warpPerspective(full,M,(pixels.shape[1],pixels.shape[0]),flags=cv2.INTER_LINEAR);Image.fromarray(pixels).save(self.out/texture,lossless=True,exact=True);assert np.array_equal(np.array(Image.open(self.out/texture).convert('RGBA')),pixels);self.textures[-1].update(sourcePaperMask=dict(roiXYXY=paper_mask['roi'],thresholdMeanRGB=paper_mask['threshold'],externalContourXY=(edge.reshape(-1,2)+[x1,y1]).tolist(),areaSourcePixels=cv2.contourArea(edge),method='Largestsourcewhite-labeloutercontourfilled includingblackprinting, thenliteralhomographywarpalpha. SourceRGBunchangedfromrectifiedphoto, no newglyph.'),alpha='Ownactualwhite-labelboundary only; casepixelsoutsidepaper masked, originalprintingkept.')
  self.derived.append(dict(id=name,kind='label',texture=texture,geometry=dict(sizeMm=size,centerMm=center,rotation=list(rotation)),basis='image-measurement',sourceIds=['photo-'+str(n)],notes='Ownactualboundedratingpaper/sourcepixels; uncalibrateddisplaypose/scale only, no generatedprinting or physicaldimensions.'));return name
 def unknown_board(self,size,center,labelSize):
  self.derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#69736a',geometry=dict(sizeMm=size,centerMm=center,labelSide='front',labelSizeMm=labelSize),basis='unknown',sourceIds=['photo-0'],notes='NeutralUNKNOWNviewingcarrier sizedonlytoestimatedcaseinterior in displaycoordinates, NOTknownPCBoutline/thickness/layers/components/nets or actualdisassembly.'));return'pcb-main'
def wire(points,r):
 q=np.asarray(points,dtype=float);centers=[];steps=1 if len(q)>20 else 10
 for i in range(len(q)-1):
  p0=q[max(0,i-1)];p1=q[i];p2=q[i+1];p3=q[min(len(q)-1,i+2)]
  for t in np.linspace(0,1,steps,endpoint=False):centers.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t))
 centers=np.array(centers+[q[-1]]);vertices=[];faces=[];sides=16
 for i,c in enumerate(centers):
  tangent=centers[min(i+1,len(centers)-1)]-centers[max(0,i-1)];tangent/=np.linalg.norm(tangent);ref=np.array([0.,0.,1.])if abs(tangent[2])<.9 else np.array([1.,0.,0.]);u=np.cross(tangent,ref);u/=np.linalg.norm(u);v=np.cross(tangent,u)
  for t in np.linspace(0,2*math.pi,sides,endpoint=False):vertices.append(c+r*(u*math.cos(t)+v*math.sin(t)))
 for i in range(len(centers)-1):
  for j in range(sides):
   k=(j+1)%sides;a=i*sides+j;b=i*sides+k;c=(i+1)*sides+k;d=(i+1)*sides+j;faces.extend([[a,b,c],[a,c,d]])
 vertices.extend([centers[0],centers[-1]]);first=len(vertices)-2;last=len(vertices)-1
 for j in range(sides):faces.extend([[first,(j+1)%sides,j],[last,(len(centers)-1)*sides+j,(len(centers)-1)*sides+(j+1)%sides]])
 m=trimesh.Trimesh(vertices=np.array(vertices),faces=np.array(faces),process=False)
 if m.volume<0:m.invert()
 assert m.is_watertight and m.is_winding_consistent and m.volume>0
 return m
