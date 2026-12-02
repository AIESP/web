#!/usr/bin/env python3
"""Add one documented loose20cm Grove cable as bounded estimated visible geometry, no connection."""
import argparse,json,copy,hashlib,math
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon,box
p=argparse.ArgumentParser();p.add_argument('--before',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True);a=p.parse_args();E=a.evidence;ID='m5stack-chain-servo2-u223';O=E/'payload-u223/platform/assets'/ID;R=lambda p:json.loads(p.read_bytes());H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();W=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');m=R(O/'model.json');plan=R(O/'model-plan.json');d=R(E/'u223-change-plan-draft.json');assert not any(x['name'].startswith('included-cable-')for x in m['parts']);raw=bytearray((a.before/'geometry.bin').read_bytes());assert len(raw)%24==0;refs=['u223-official-docs-recheck-20261202','u223-photo-2-recheck-20261202','u223-photo-10-recheck-20261202'];added=[]
def add(name,mesh,color,notes):
 mesh=mesh.copy();mesh.fix_normals(multibody=False);v=np.c_[mesh.triangles.reshape(-1,3),np.repeat(mesh.face_normals,3,axis=0)].astype('<f4');off=len(raw);raw.extend(v.tobytes());part={'name':name,'role':'included-resource-observation','byteOffset':off,'vertexCount':len(v),'boundsMm':mesh.bounds.tolist(),'color':color,'basis':'image-measurement','sourceIds':refs,'allowConnections':False,'notes':notes};m['parts'].append(part);added.append(name)
def block(size,center):return trimesh.creation.box(extents=size,transform=trimesh.transformations.translation_matrix(center))
plugs=[]
for side,x,flip in [('left',34,False),('right',62,True)]:
 T=trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0])
 if flip:T=trimesh.transformations.rotation_matrix(math.pi,[0,1,0]) @ T
 T[:3,3]=[x,-35,5];part=lambda mesh:mesh.copy().apply_transform(T)
 holes=[box(c-.4,-.55,c+.4,.25)for c in [-3,-1,1,3]];shape=Polygon([[-4.1,-1.7],[4.1,-1.7],[4.1,1.7],[-4.1,1.7]],holes=[list(h.exterior.coords)for h in holes]);nose=trimesh.creation.extrude_polygon(shape,height=3,engine='earcut').apply_translation([0,0,-3]);prefix='included-cable-'+side
 note='Oneprovidedcable plug/sourcephoto2/10.4realcontactopenings at2mm nominalpitch;8.2x3.4 body/3mmnose/4.8mmrear andwindow dimensions are authoredphoto estimates±.5mm, notmanufacturerfit/pin1/hiddencrimp geometry. Separate loose layout, notinserted or connected.'
 add(prefix+'-nose',part(nose),'#e9e9df',note);add(prefix+'-body',part(block([8.2,3.4,4.8],[0,0,2.4])),'#e9e9df',note);add(prefix+'-stop',part(block([9.4,4.5,.8],[0,0,.4])),'#e9e9df',note)
 for i,c in enumerate([-3,-1,1,3]):
  add(prefix+'-contact-observation-'+str(i),part(block([.5,.5,.02],[c,-.15,-.12])),'#8b938e','Onlybounded dark/metal contactface observationbehindrealnosehole; hiddencrimp/termination andpin1 unknown, no wiretopinroute claim.')
  add(prefix+'-crimp-window-observation-'+str(i),part(block([.7,.02,1.15],[c,1.71,3.1])),'#8b938e','Sourcevisible crimpwindow appearance, approximatefaceobservation; notfullhiddencrimpmachining.')
 tip=(T @ np.array([0,0,-3,1.]))[:3];samples=[(T @ np.array([c+dx,-.15+dy,-3,1.]))[:3].tolist()for c in [-3,-1,1,3]for dx in [-.2,0,.2]for dy in [-.2,0,.2]]
 aid='included-cable-end-'+('b'if flip else'a');m['connectorAnchors'].append({'id':aid,'type':'HY2.0-4P-plug','parentPart':prefix+'-nose','positionMm':tip.tolist(),'normal':[0,-1,0],'tangent':[-1,0,0]if flip else[1,0,0],'mouthViewSamplesMm':samples,'sourceIds':refs,'allowConnections':False,'basis':'image-measurement','notes':'One looseprovided20cm Grove cable end, A/Bare authoredlayout labels, notmanufacturerportIDs or electricaldirection. Actualnose4holes/36samples. Absolute bakedparentPart-localmm; no physicalregistry/pair/router/CPU.'})
 d['accessoryConnectionUpdates']['addDisplayOnlyPorts'].append({'id':aid,'name':'随附20cm Grove线 · '+('B'if flip else'A')+'端（观察）','direction':'unknown','displayOnly':True,'connector':'HY2.0-4P-plug','modelAnchorId':aid,'modelAnchorType':'HY2.0-4P-plug','sourceIds':refs})
 plugs.append({'id':aid,'rootMm':tip.tolist(),'normal':[0,-1,0],'matrixRows':T.tolist(),'mouthSamples':36})
def bezier(p0,p1,p2,p3,n=14):
 t=np.linspace(0,1,n)[:,None];return(1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t*t*p2+t**3*p3
def tube(points,r=.45):
 tang=np.empty_like(points);tang[0]=points[1]-points[0];tang[-1]=points[-1]-points[-2];tang[1:-1]=points[2:]-points[:-2];tang/=np.linalg.norm(tang,axis=1)[:,None];n=np.tile([0.,0.,1.],(len(points),1));b=np.cross(tang,n);vs=[]
 for pt,nn,bb in zip(points,n,b):
  for j in range(10):v=pt+r*(math.cos(2*math.pi*j/10)*nn+math.sin(2*math.pi*j/10)*bb);vs.append(v)
 fs=[]
 for k in range(len(points)-1):
  for j in range(10):
   a=k*10+j;c=k*10+(j+1)%10;d0=(k+1)*10+j;e=(k+1)*10+(j+1)%10;fs.extend([[a,c,e],[a,e,d0]])
 for j in range(1,9):fs.append([0,j+1,j]);f=(len(points)-1)*10;fs.append([f,f+j,f+j+1])
 return trimesh.Trimesh(vertices=np.array(vs),faces=np.array(fs),process=False)
wireRows=[]
for i,(offset,small,color,label)in enumerate(zip([-3,-1,1,3],[-1.35,-.45,.45,1.35],['#262724','#ba2528','#e6e7dc','#d8bb23'],['black','red','white','yellow'])):
 radius=14-small;lx=48-radius;rx=48+radius;left=bezier(np.array([34+offset,-30.2,5.]),np.array([34+offset,-26.2,5.]),np.array([lx,-24.,5.]),np.array([lx,-18.,5.]));up=np.array([[lx,y,5.]for y in np.linspace(-18,40,44)]);arc=np.array([[48+radius*math.cos(t),40+radius*math.sin(t),5.]for t in np.linspace(math.pi,0,64)]);down=np.array([[rx,y,5.]for y in np.linspace(40,-18,44)]);right=bezier(np.array([rx,-18.,5.]),np.array([rx,-24.,5.]),np.array([62-offset,-26.2,5.]),np.array([62-offset,-30.2,5.]));pts=np.vstack([left,up[1:],arc[1:],down[1:],right[1:]]);length=float(np.linalg.norm(np.diff(pts,axis=0),axis=1).sum());mesh=tube(pts);assert mesh.is_watertight;add('included-cable-wire-'+label,mesh,color,'Sourcefourvisiblecolourbands only, no pinorder/net grant. Diameter.9mm±.2mm/looseUcurve/lengthlayout authored fromphoto2/10 andnominal20cm Includes. Curve doesnot claimpackagingbend/physicalflex/strain. Nativecontinuous tube keepssameobject underinspection.')
 wireRows.append({'colour':label,'radiusMm':.45,'centrelineLengthMm':length,'rootPathMm':pts.tolist()})
(O/'geometry.bin').write_bytes(raw);m['artifacts']['geometry.bin']=H(O/'geometry.bin');review={'quantity':1,'officialNominalLengthMm':200,'sourceIds':refs,'geometryMethod':'Onepair ofplugends/four continuouswires, originalunitbinaryprefix unchanged. AuthoredlooseUcurve to+Xbesideunit, independentlayoutnot installed, no secondCPU.','bodyResourceLayoutRootMm':{'plugStopCentres':[[34,-35,5],[62,-35,5]],'curveTopYmmMax':55.35},'plugs':plugs,'wires':wireRows,'nominalLengthInterpretation':'Source20cm is nominalcablelength convention; visiblewire centreline roughly180..190mm plusestimatedplugenvelopes approximates200mm. Authored±20mm totalregistration, not manufacturerwirecutlength or physicaltension.','estimatedPlugEnvelopeMm':[9.4,7.8,4.5],'authoredPlugDimensionalUncertaintyMm':.5,'wireDiameterMm':.9,'authoredWireDiameterUncertaintyMm':.2,'noHiddenCrimpPin1OrElectricalRoute':True,'noFlexibleDisassemblyClaim':True,'addedPartNames':added};plan['u223IncludedCableSourceReview']=review;plan['u223CurrentParts']=m['parts'];plan['u223CurrentConnectorAnchors']=m['connectorAnchors'];plan['u223IncludedCableReproducer']='tools/m5stack-u223-included-cable-20261202.py';W(O/'model-plan.json',plan);m['artifacts']['model-plan.json']=H(O/'model-plan.json');W(O/'model.json',m)
d['sourceCheck']['providedResources'].update(currentModelCablePresent=True,visibleResourceModelStillPending=False,estimatedVisibleCable=True);d['sourceCheck']['includedCableSourceReview']=review;d['sourceCheck']['unitBodyPhysicalInventory']['shownKitMouthsIncludingLooseCable']=13;d['preconditions']['web/platform/assets/'+ID+'/geometry.bin']=H(a.before/'geometry.bin')
names=['model.json','model-plan.json','geometry.bin'];d['finalAssets']=[{'path':'web/platform/assets/'+ID+'/'+n,'source':'payload-u223/platform/assets/'+ID+'/'+n,'sha256':H(O/n),'bytes':(O/n).stat().st_size}for n in names];W(E/'u223-change-plan-draft.json',d);print(json.dumps({'partsAdded':len(added),'wireCentrelineLengthsMm':[r['centrelineLengthMm']for r in wireRows],'modelSha256':H(O/'model.json'),'kitMouths':13,'connectorRegistryGrant':False}))
