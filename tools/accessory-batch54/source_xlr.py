"""Exact-source XLR profile/UV helper; production manufacturer equivalence unknown."""
import math
from copy import deepcopy
from shapely.geometry import Point

def rings(poly):
 return dict(outlineMm=[list(x)for x in list(poly.exterior.coords)[:-1]],holesMm=[[list(x)for x in list(h.coords)[:-1]]for h in poly.interiors])
def bx(size,center,r=0,cuts=None):
 return dict(kind='box',sizeMm=size,centerMm=center,**(dict(radiusMm=r)if r else{}),**(dict(cuts=cuts)if cuts else{}))
def cy(r,h,x,y,z,rot=None):
 return dict(kind='cylinder',radiusMm=r,heightMm=h,centerMm=[x,y,z],**(dict(rotationDegrees=rot)if rot else{}))
def source_file(plan,n):
 return next(s['archiveName']for s in plan['provenance']['sources']if s['id']=='photo-'+str(n))
def solid(plan,name,shape,role='component',color='#aeb3ad',sources=None,notes='',material=None):
 plan['geometry'].append(dict(name=name,kind='shape',shape=shape,role=role,color=color,material=material or dict(metalness=.65,roughness=.4),basis='image-measurement',sourceIds=sources or['photo-0','official-docs'],notes=notes or'Source-visible estimate; hidden geometry and physicalfit unknown.'))
def nonmetal(plan,name,shape,role='component',color='#282d28',sources=None,notes=''):
 solid(plan,name,shape,role,color,sources,notes,dict(metalness=0,roughness=.72))
def photo_surface(plan,name,n,poly,uv,z,side='front',texture=None,notes=''):
 if poly.geom_type=='MultiPolygon':
  for i,q in enumerate(poly.geoms):photo_surface(plan,name+'-'+str(i),n,q,uv,z,side,texture,notes)
  return
 plan['derivedParts'].append(dict(id=name,kind='photo-surface',texture=texture or source_file(plan,n),geometry=dict(**rings(poly),uvFromMm=uv,side=side,centerMm=[0,0,z]),basis='image-measurement',sourceIds=['photo-'+str(n),'official-docs'],notes=notes or'Original source pixels on named source surface; height/color/1:1camera unverified.'))
def pcb(plan,name,poly,z,thickness=1,color='#202820',side='back',offset=(0,0),label=(18,3.5),xy=(0,0),notes=''):
 b=poly.bounds;plan['derivedParts'].append(dict(id=name,kind='pcb-placeholder',color=color,geometry=dict(sizeMm=[2*max(abs(b[0]),abs(b[2])),2*max(abs(b[1]),abs(b[3])),thickness],shape='polygon',**rings(poly),centerMm=[*xy,z],labelSide=side,labelSizeMm=list(label),labelOffsetMm=list(offset)),basis='unknown-layout',sourceIds=['official-docs','photo-0'],notes='Source-visible boardenvelope and UNKNOWNgeometry status, not physicalsilkscreen/electricalPCB/stackup. '+notes))
def replace_photo_polygon_recovered(plan,name,poly):
 # This is a new recovery helper, not byte-identical old code. Preserve all
 # orientation/translation metadata; an old authoring helper once lost them.
 old=next(p for p in plan['derivedParts']if p['id']==name);position=plan['derivedParts'].index(old);plan['derivedParts'].remove(old);parts=list(poly.geoms)if poly.geom_type=='MultiPolygon'else[poly]
 for i,q in enumerate(parts):
  p=deepcopy(old);p['id']=name+'-'+str(i)if len(parts)>1 else name;p['geometry'].update(rings(q));plan['derivedParts'].insert(position+i,p)

def source_xlr5_recovered(plan):
 """Default production-photo ZWEE estimate, never supplierCAD substitution.

 This fragment needs a surrounding full plan, fresh source receipts and later
 source-specific shell/kit builders. Source side convention is proven by the
 actual Three world matrix, not a visual-front/back guess.
 """
 records=[]
 for side,photo,cx,cy_,scale,pixels in[(1,3,448,421.5,11.65,[[445,374],[485,386],[503,426],[483,462],[435,470]]),(-1,4,340,412,11.3,[[347,357],[309,371],[294,408],[314,444],[357,449]])]:
  prefix='xlr5-'+('female'if side==1 else'male');local=[[(u-cx)/scale,(cy_-v)/scale]for u,v in pixels];points=[(4.8+side*x,14.7+y)for x,y in local]
  body=cy(11.2,10,side*23.2,4.8,14.7,[0,90,0]);body['cuts']=[cy(9.5,7,side*25.2,4.8,14.7,[0,90,0])]
  nonmetal(plan,prefix+'-body',body,'connector','#1b231c',['photo-'+str(photo),'official-docs'],'Current ZWEE photograph body with estimated depth; not native Neutrik production equivalence/mating.')
  insert_x=26.2 if side==1 else-21.6;insert=cy(8.3,2,insert_x,4.8,14.7,[0,90,0])
  if side==1:insert['cuts']=[cy(.9,4,insert_x,y,z,[0,90,0])for y,z in points]
  nonmetal(plan,prefix+'-insert',insert,'connector','#282f27',['photo-'+str(photo)],'Separate source five-contact insert; supplier/footprint/physicalpin1 unknown.')
  # Final supported inset, not old R8.3 coincident tessellation boundary.
  region=Point(0,0).buffer(8.2,resolution=64)
  for x,y in local:region=region.difference(Point(x,y).buffer(.96,resolution=24))
  photo_surface(plan,prefix+'-source-face',photo,region,[scale/800,0,cx/800,0,scale/800,1-cy_/800],0,texture=source_file(plan,photo),notes='Original flatinsert face pixels, clipped around contacts and inset0.1mm within supporting insert. No curvedbody/metal/case projected.')
  plan['derivedParts'][-1]['geometry'].update(centerMm=[27.215 if side==1 else-22.615,4.8,14.7],rotation=[math.pi/2,side*math.pi/2,0])
  for i,(y,z)in enumerate(points):
   shape=dict(**cy(.85,3,24.0,y,z,[0,90,0]),cuts=[cy(.5,4,24.0,y,z,[0,90,0])])if side==1 else cy(.7,4.8,-24.5,y,z,[0,90,0])
   solid(plan,prefix+'-contact-'+str(i),shape,'connector-contact','#c2b359',['photo-'+str(photo)],'Five hollowfemale receivers or recessedmale pins in measured sourceframe. Depth/physicalnumbering/fit unknown.',dict(metalness=.8,roughness=.28))
  for y in[-8.3,8.3]:nonmetal(plan,prefix+'-guide-'+str(y),bx([4,1,2],[side*25.7,4.8+y,14.7]),'connector','#1c241c',['photo-'+str(photo)],'Visible guide estimate only, no hiddenlatch/acceptedplug.')
  records.append(dict(id=prefix,sourceId='photo-'+str(photo),sourceCenterPx=[cx,cy_],caseWidthMm=54,pixelsPerMmEstimate=scale,contactCentersPx=pixels,contactCentersLocalMm=local,axisMm=[side*27,4.8,14.7],uncertainty='+/-0.8mm transverse,+/-1.5mm depth; default5pin differsfrom3pin drawing configuration.'))
 plan.setdefault('photoCalibration',{})['default5pin']=dict(parts=records,sourceSelection='ZWEE production photograph; schematicNeutrikBOMreference equivalentmechanics unverified. NativeSTEPnotusedinproduction geometry.',dcDefaultAxisMm=[-27,-12.3,19.6],drawingVariant='3pin drawing lowerDC notmerged into default5pin upperDC.')
