"""Source-specific draft geometry builders, mm. All hidden details are estimates.

Registration is supplied explicitly from each freshly acquired source image.
This module never invents source receipts or treats schematic nets as PCB CAD.
"""
import math
import numpy as np
from shapely.geometry import Point,Polygon,box
def rings(p):return dict(outlineMm=[list(q)for q in list(p.exterior.coords)[:-1]],holesMm=[[list(q)for q in list(h.coords)[:-1]]for h in p.interiors])
def bx(size,c,r=0,cuts=None):return dict(kind='box',sizeMm=list(size),centerMm=list(c),**({'radiusMm':r}if r else{}),**({'cuts':cuts}if cuts else{}))
def cy(r,h,c,rot=None,cuts=None):return dict(kind='cylinder',radiusMm=r,heightMm=h,centerMm=list(c),**({'rotationDegrees':rot}if rot else{}),**({'cuts':cuts}if cuts else{}))
def add(p,name,shape,role='component',color='#222b25',photo=0,metal=False,notes=''):
 p['geometry'].append(dict(name=name,kind='shape',shape=shape,role=role,color=color,material=dict(metalness=.75 if metal else 0,roughness=.4 if metal else .72),basis='image-measurement',sourceIds=['official-docs','photo-'+str(photo)],notes=notes or'Own exactSKU photo/dimension-constrained estimate. Hidden stackup/height/supplier/depth/fit unknown.'))
def imagefile(p,n):
 id='photo-'+str(n);derived=p.get('photoCalibration',{}).get('publicImageDerivations',{}).get(id);return derived['file']if derived else next(s['archiveName']for s in p['provenance']['sources']if s['id']==id)
def pcb(p,name,region,c,thick=1,color='#202920',side='back',offset=(0,0),label=(16,3),rotation=None):
 b=region.bounds;p['derivedParts'].append(dict(id=name,kind='pcb-placeholder',color=color,geometry=dict(sizeMm=[2*max(abs(b[0]),abs(b[2])),2*max(abs(b[1]),abs(b[3])),thick],shape='polygon',**rings(region),centerMm=list(c),labelSide=side,labelSizeMm=list(label),labelOffsetMm=list(offset),**({'rotation':rotation}if rotation else{})),basis='unknown-layout',sourceIds=['official-docs','photo-0'],notes='Board outline/height is explicit source-constrained estimate; UNKNOWN indicates missing PCB engineering/stackup, not physical print.'))
def surface(p,name,n,region,uv,c=(0,0,0),side='front',texture=None,rotation=None):
 if region.geom_type=='MultiPolygon':
  for i,q in enumerate(region.geoms):surface(p,name+'-'+str(i),n,q,uv,c,side,texture,rotation)
  return
 p['derivedParts'].append(dict(id=name,kind='photo-surface',texture=texture or imagefile(p,n),geometry=dict(**rings(region),uvFromMm=list(uv),side=side,centerMm=list(c),**({'rotation':rotation}if rotation else{})),basis='image-measurement',sourceIds=['official-docs','photo-'+str(n)],notes='Own original pixels clipped to this surface only; no hidden PCB/layout/height/color or calibrated1:1camera acceptance.'))
def label(p,name,n,quad,size,c,rot):
 file=name+'.webp';p['textureSources'].append(dict(file=file,sourceId='photo-'+str(n),sourceFile=imagefile(p,n),quad=quad,pixels=[max(128,int(size[0]*25)),max(128,int(size[1]*25))]));p['derivedParts'].append(dict(id=name,kind='label',texture=file,geometry=dict(sizeMm=size,centerMm=c,rotation=rot),basis='image-measurement',sourceIds=['photo-'+str(n),'official-docs'],notes='Own physical source paper/marking face, four measured image corners. Position/thickness/backing estimate; source pixels not invented.'))
def bus(p,top,pass_through=True):
 pose=p.get('photoCalibration',{}).get('mbusPose',{});assert 'topCenterX'in pose,'Own observed upper datum required; no generic MBus coordinate fallback';top_x=pose['topCenterX']
 add(p,'mbus-top-carrier',bx([5.2,38.1,2.2],[top_x,0,top+1.1],.15),'connector','#202620',0)
 if pose.get('topSourceIds'):p['geometry'][-1]['sourceIds']=pose['topSourceIds']
 if pass_through:
  assert all(k in pose for k in['bottomCenterX','bottomBodyHeightMm','bottomSourceIds']),'Own observed lower datum/height/source required; no21.6 fallback'
  bottom_x=pose['bottomCenterX'];height=pose['bottomBodyHeightMm'];under=top-1;center=under-height/2;assert 0<height<=under,'Estimated socket must fit its own case/PCB envelope'
  wells=[bx([.95,.95,height+.3],[bottom_x+r*1.27,(i-7)*2.54,center-.65])for i in range(15)for r in[-1,1]]
  add(p,'mbus-bottom-socket',bx([5.2,38.1,height],[bottom_x,0,center],.15,wells),'connector','#202620',0,notes='Own backsource visiblewell XY fit; estimated blindbody reaches ownPCB underside. Face differs inZ from sourcehole referenceplane; uncalibrated camera/parallax, no manufacturerPN/pin1/stackfit or cableanchor.');p['geometry'][-1]['sourceIds']=pose['bottomSourceIds']
 for i in range(15):
  for r in[-1,1]:
   x,y=top_x+r*1.27,(i-7)*2.54;add(p,f'mbus-pin-{i}-{r}',bx([.6,.6,4.3],[x,y,top+3.35]),'connector-contact','#b4b6a4',0,True)
   if pose.get('topSourceIds'):p['geometry'][-1]['sourceIds']=pose['topSourceIds']
   if pass_through:
    add(p,f'mbus-socket-contact-{i}-{r}',bx([.35,.35,1.45],[bottom_x+r*1.27,y,under-.725]),'connector-contact','#aaa98d',0,True,notes='Own estimated lower30contact columns share sourcefit bodydatum; hidden contactrear reaches PCBunderside for visual continuity, not electrical/stackfit certification.');p['geometry'][-1]['sourceIds']=pose['bottomSourceIds']
