#!/usr/bin/env python3
"""A132 own bounded case, six real terminalmouths, four DIP and nineposts."""
import argparse,json,math,pathlib
import numpy as np,cv2,trimesh,cadquery as cq
from PIL import Image
from shapely.geometry import Polygon,Point,box as rect
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-stepmotor-base-a132';EXTENT=60
class StepAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  assert name not in[p['name']for p in self.parts];m=q if isinstance(q,trimesh.Trimesh)else mesh(q);f=m.faces;adj=m.vertex_faces[f.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);face=m.face_normals;own=np.repeat(face,3,axis=0);candidate=face[idx];valid&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));n=(candidate*(m.area_faces[idx]*valid)[...,None]).sum(1);n/=np.linalg.norm(n,axis=1)[:,None];n[abs(n)<1e-12]=0;v=np.concatenate([m.vertices[f].reshape(-1,3),n],1).astype('<f4');self.buffers.append(v.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(v),boundsMm=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],**extra));self.offset+=v.nbytes;return m,v
 def finite(self,name,file,shape,center,refs,back=False,role='source-visible-board-face'):
  pieces=[shape]if shape.geom_type=='Polygon'else sorted(shape.geoms,key=lambda q:-q.area);ids=[]
  for i,poly in enumerate(pieces):
   if poly.area<.03:continue
   assert poly.geom_type=='Polygon'and poly.is_valid;id=name if len(pieces)==1 else name+'-'+str(i);self.photo_surface(id,file,list(poly.exterior.coords)[:-1],center,[1/EXTENT,0,.5,0,1/EXTENT,.5],refs,holes=[list(q.coords)[:-1]for q in poly.interiors],side='back'if back else'front',notes='Own finite sourceRGB on the specific actual modeledsupport. Holes/raisedparts excluded; hiddenPCB/fit unknown, no fullproduct photographwrap.');self.derived[-1]['role']=role;ids.append(id)
  return ids

def rounded(w,h,r):return rect(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def extrude(shape,h,z):return cq.Workplane('XY').polyline(list(shape.exterior.coords)[:-1]).close().extrude(h).translate((0,0,z))
def project(H,p):return cv2.perspectiveTransform(np.float32(p).reshape(-1,1,2),H).reshape(-1,2)
def build(out):
 a=StepAsset(ID,out);refs=['official-docs','dimensions','photo-1','photo-3','photo-4'];outer=rounded(24,48,3);capRegion=outer.intersection(rect(-13,-.1,13,25));inner=outer.buffer(-1.1);base=extrude(outer,7.65,.35).union(extrude(capRegion,2,8)).cut(extrude(inner,9.2,1.2));cap=extrude(capRegion,7.5,10).cut(extrude(capRegion.buffer(-1.1),6.35,9.98));boreY=-4
 for x in[-8,8]:base=base.union(cyl(3.2,7.65,x,boreY,.35)).cut(cyl(2.42,9,x,boreY,0))
 for x in[-10.45,10.45]:
  base=base.cut(box(1.65,5.6,10.3,x=x,y=12,z=0));cap=cap.cut(box(1.65,5.6,8,x=x,y=12,z=9.9))
 hook=Point(0,12).buffer(3,resolution=32).union(rect(-1.5,12,1.5,18)).union(Point(0,18).buffer(1.5,resolution=32));base=base.cut(extrude(hook,2.2,0))
 for x in[-8,8]:base=base.cut(cyl(1.3,3.2,x,4,0))
 base=base.cut(cyl(1.2,10,0,-12,0)).cut(box(18,3,6,x=0,y=-23.5,z=2.2))
 # Own photo5 frontwindow, independent from the source's generic gridded cap.
 window=box(16.3,3.5,10.1,x=0,y=23.8,z=5.45);base=base.cut(window);cap=cap.cut(window)
 a.add('base-grey-frame',base,'shell','#b5b8b5',refs,notes='Own24x48 rasterdimension+photobounds;8dock/10seam/17.5drawingheight scopes. Article18mm separate. Hiddenwalls/floor/footallocation estimated.');frameIds=['base-grey-frame']
 a.add('stepmotor-grey-cap',cap,'shell','#b8bbb8',refs,notes='Ownphotographed paper-covered cap; unobserved61holes on generic mechanicaldrawing not fabricated as visible. Truefront16.3x10.1window estimated from ownphoto5.');capIds=['stepmotor-grey-cap']
 for i,(x,y)in enumerate([(x,y)for x in[-8,8]for y in[-20,20]]):
  n='rear-visible-rubber-foot-'+str(i);a.add(n,cyl(2.4,.4,x,y,0),'component','#161d17',['photo-4'],notes='Own four darkfeet, bounded0.4mm thickness, not certifiedcompliance.');frameIds.append(n)
 projection=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]]);tex={};transforms={}
 for n,px,mm in[(3,[[315,445],[490,445],[402,535],[402,624]],[[-8,-4],[8,-4],[0,-12],[0,-20]]),(4,[[312,176],[488,176],[488,624],[312,624]],[[8,20],[-8,20],[-8,-20],[8,-20]])]:
  H=cv2.getPerspectiveTransform(np.float32(px),np.float32(mm));file='own-plane-'+str(n)+'.webp';im=np.array(Image.open(a.source_photo(n)).convert('RGB'));Image.fromarray(cv2.warpPerspective(im,projection@H,(1200,1200))).save(a.out/file,lossless=True);a.textures.append(dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.source_photo(n)),sourcePixels=px,targetMm=mm,matrixSourceToMm=H.tolist(),matrixMmToPixels=projection.tolist(),sizePx=[1200,1200],notes='Own A132 independent normalfront/rearlandmarks, rear Xmirrors once. Approx±0.6mm, not boardengineering/nativeCAD.'));tex[n]=file;transforms[n]=H
 frontH=transforms[3];board=rounded(20,44,1)
 for x in[-8,8]:board=board.difference(Point(x,-4).buffer(2.62,resolution=32))
 board=board.difference(Point(0,-12).buffer(2.75,resolution=32)).difference(Point(0,-20).buffer(.9,resolution=24));slot=cq.Workplane('XY').slot2D(4.1,1.8,0).extrude(2).translate((0,-16.7,3));slotShape=rect(-1.15,-17.6,1.15,-15.8).union(Point(-1.15,-16.7).buffer(.9,resolution=24)).union(Point(1.15,-16.7).buffer(.9,resolution=24));board=board.difference(slotShape).simplify(1e-7,preserve_topology=True)
 a.pcb([20,44,1],[0,0,4.5],outline=list(board.exterior.coords)[:-1],holes=[list(q.coords)[:-1]for q in board.interiors],labelSide='front',labelSize=[17,3.1],labelOffset=[0,7],color='#135538',notes='OwnlowerPCB visible; hiddenactualoutline/layers/DRV8825/buck/pot layout UNKNOWN. Estimatedcarrier not borrowedCommonAtomicSTEP.');known=board.intersection(rect(-10,-22,10,-.8)).buffer(-.025)
 posts=[]
 for row,count,y0,x in[('left',4,-12.1,-7.8),('right',5,-9.56,7.7)]:
  a.add('dock-'+row+'-black-insulator',box(2.15,count*2.54,2.4,x=x,y=y0-(count-1)*1.27,z=5,r=.18),'connector','#161e18',['photo-1','photo-3','dimensions'],notes='OwnA1324+5post insulators; sourcephoto registration/nominal2.54pitch, not electricalpin1.');known=known.difference(rect(x-1.35,y0-(count-1)*2.54-1.4,x+1.35,y0+1.4))
  for i in range(count):
   y=y0-i*2.54;n=f'dock-{row}-post-{i}';a.add(n,box(.62,.62,4.3,x=x,y=y,z=7.4),'contact','#b7bdb5',['photo-1','photo-3','dimensions'],notes='Own visiblemalepost, estimatedexposure4.3mm; exactlocalpin1/hostGPIO and mating unknown.');posts.append(dict(id=n,centerMm=[x,y,11.7],normal=[0,0,1],physicalRow=row,localLogicalPin=None))
 a.add('dock-central-grey-boss',cyl(2.65,7.1,0,-12,1.2).cut(cyl(1.2,7.4,0,-12,1.1)),'shell','#b5b8b5',['dimensions','photo-3','photo-4']);frameIds.append('dock-central-grey-boss');known=known.difference(Point(0,-12).buffer(2.9,resolution=32))
 a.add('dock-lower-visible-head',cyl(1.65,.35,0,-20,5),'fastener','#b7bdb3',['photo-3'],notes='Owninstalled visiblehead; exacthidden screwthread unknown.');known=known.difference(Point(0,-20).buffer(1.85,resolution=24));a.finite('dock-lower-own-head-photo',tex[3],Point(0,-20).buffer(1.45,resolution=24),[0,0,5.365],['photo-3','dimensions'],role='fastener')
 for i,x in enumerate([-8,8]):
  n='rear-gold-visible-insert-'+str(i);a.add(n,cyl(2.15,2.3,x,4,.2).cut(cyl(1.3,2.6,x,4,.1)),'fastener','#b29b54',['photo-0','photo-4'],notes='Own annularinsert, posterM3callout only, exactknurl/thread/fit unknown.');frameIds.append(n);shape=Point(x,4).buffer(1.97,resolution=32).difference(Point(x,4).buffer(1.36,resolution=32));frameIds+=a.finite('rear-own-gold-insert-photo-'+str(i),tex[4],shape,[0,0,.185],['photo-4','dimensions'],back=True,role='fastener')
 # Hook opens onto hidden dark internalregion in ownrearphoto, not a sourcePCB map.
 a.add('hook-observed-dark-backstop',extrude(hook.buffer(-.4),.2,2.65),'component','#131c17',['photo-4'],notes='Source-observed darkinterior envelope only; actualhiddenpart/material/PCBcorrespondence unverified.')
 # Actual photographed four-switchpackage is separate from its printedtable.
 dx,dy=map(float,project(frontH,[[411,462]])[0]);dipIds=[];dip=box(6.9,5.3,2.1,x=dx,y=dy,z=5,r=.12)
 for i in range(4):dip=dip.cut(box(.78,2.6,1.1,x=dx+(i-1.5)*1.27,y=dy,z=6.2))
 a.add('dip-four-black-body',dip,'component','#1a211d',['photo-3','schematic'],notes='Own fourseparate open actuatorrecesses; source-visiblepose only, no guessed four ONstates.');known=known.difference(rect(dx-3.7,dy-3.05,dx+3.7,dy+3.05))
 dipWhite=[]
 for i in range(4):
  x=dx+(i-1.5)*1.27;n='dip-white-actuator-'+str(i);a.add(n,box(.65,1.15,.5,x=x,y=dy+.1,z=6.4,r=.035),'component','#d6daca',['photo-3'],notes='Own photographed whiteactuator at boundedpose, no switchstroke/gueststate.');dipWhite.append(dict(id=n,centerMm=[x,dy+.1,6.9],normal=[0,0,1]));a.finite(n+'-own-top',tex[3],rect(x-.24,dy-.40,x+.24,dy+.60),[0,0,6.915],['photo-3','dimensions'],role='component')
  for end in[-1,1]:
   y=dy+end*2.9;a.add(f'dip-observed-lead-{i}-{end}',box(.55,1.1,.28,x=x,y=y,z=5.15),'contact','#b9bdb0',['photo-3','schematic'],notes='Own visibleeightterminal envelopes; schematic8pins/4DIP, exactsoldergeometry unknown.');known=known.difference(rect(x-.45,y-.7,x+.45,y+.7))
 # PCB legend excludes each actually visible raisedsmallbody; identities unknown.
 for i,(px,w,h)in enumerate([([377,421],.8,1.5),([391,421],.7,1.4),([405,421],.7,1.4),([419,421],.7,1.4),([432,421],.8,1.5),([355,515],1.4,.8),([355,530],1.4,.8),([450,595],1.5,.7),([451,609],1.5,.7),([463,614],.7,1.5),([353,570],1.6,.8)]):
  x,y=map(float,project(frontH,[px])[0]);n='visible-small-component-'+str(i);a.add(n,box(w,h,.45,x=x,y=y,z=5,r=.05),'component','#657668',['photo-3'],notes='Own visiblepackage envelope; no fabricated R/C value/net/truePCBengineering.');known=known.difference(rect(x-w/2-.25,y-h/2-.25,x+w/2+.25,y+h/2+.25));a.finite(n+'-own-top',tex[3],rect(x-w/2+.06,y-h/2+.06,x+w/2-.06,y+h/2-.06),[0,0,5.465],['photo-3','dimensions'],role='component')
 lx,ly=map(float,project(frontH,[[349,601]])[0]);a.add('visible-indicator-pale-package',box(1.7,3.2,.65,x=lx,y=ly,z=5,r=.1),'component','#c0c8a4',['photo-3','schematic'],notes='Own visiblepaleindicator envelope; source schematic LED1green+R2=7.5k established, exactlayoutcorrespondence unknown. No emission.');known=known.difference(rect(lx-1.1,ly-1.85,lx+1.1,ly+1.85));a.finite('indicator-own-unpowered-top',tex[3],rect(lx-.73,ly-1.45,lx+.73,ly+1.45),[0,0,5.665],['photo-3','dimensions'],role='component')
 a.finite('pcb-own-lower-visible-print',tex[3],known,[0,0,5.015],['photo-3','dimensions'])
 # Integrated KF128L2.54 6P: six independent real openwiremouths and source
 # visible clampmetal. Top screwheads hidden undercase are not invented.
 term=box(16.1,8.8,8.8,x=0,y=19.5,z=5.45,r=.12);terminals=[]
 for i in range(6):
  x=(i-2.5)*2.54;term=term.cut(box(1.8,4,2.7,x=x,y=23.7,z=6.45));n='terminal-observed-metal-clamp-'+str(i);a.add(n,box(1.25,.7,.65,x=x,y=22.9,z=7.5),'contact','#b7bca6',['photo-5','schematic','official-docs'],notes='Own source-observed paleclamp inside one wireentry. Exact screw/spring/hiddenmetal net assignment unknown.');terminals.append(dict(id=n,centerMm=[x,23.25,7.825],normal=[0,1,0],localLogicalPin=None))
 a.add('terminal-six-green-housing',term,'connector','#2c9b56',['photo-1','photo-5','official-docs'],notes='Own6wireentrymouths throughfinitefrontwall, nominal2.54pitch from exactproduct KF128L2.54designation. Estimateddepth8.8 and bores2.7mm appearance only; no plug insertion/rating certification.')
 # One actual paper at captop, ownsource glyphs incl legacyONLYFORLITE retained.
 a.paper('top-own-stepmotor-paper',3,[281,153,523,386],[21.3,20.8],[0,11.0,17.515],radiusMm=.45,notes='Ownsource actual paper only, no raisedpot created from printed adjustmenticon. PrintedDIPtable is distinct from four actualDIP actuators below. LegacyONLYFORLITE retained literally.');capIds.append('top-own-stepmotor-paper')
 a.anchors=[dict(id='atom-nine-post-dock',type='ATOM-9P',centerMm=[-.05,-14.7,11.7],allowConnections=False,pinOrderStatus='Own4+5posts; exactlocal3Dpin1/endview/hostGPIO and powerloop unverified',sourceIds=['official-docs','schematic','photo-3']),dict(id='stepmotor-six-terminal',type='KF128L-2.54-6P',centerMm=[0,23.9,7.8],allowConnections=False,pinOrderStatus='Own frontlabel G/DC/B-/B+/A-/A+ and schematicJ3numbering are retained separately, not autoassigned3Dlocalnets',sourceIds=['official-docs','schematic','photo-3','photo-5'])]
 write(a.out/'connector-mouths.json',dict(posts=posts,terminalClamps=terminals,dipActuators=dipWhite,mountThroughBoresMm=[[-8,-4],[8,-4],[0,-12]],terminalMouth=dict(faceY=23.9,centersX=[(i-2.5)*2.54 for i in range(6)],z=7.825,pitchMm=2.54),sourceIds=['dimensions','photo-3','photo-4','photo-5','schematic'],allowConnections=False))
 write(a.out/'feature-registration.json',dict(projections=a.textures[:2],dimensions=dict(ownRasterDrawingMm=[24,48,17.5],articleMm=[48,24,18],caseLowerDockZ=8,caseSeamZ=10,topZ=17.5,hiddenWallEstimateMm=1.1),onePhysicalOwnPaper=True,unobservedGenericDrawingGrilleNotApplied=True,knownPcb='Only ownlowerexposedPCB print and ownraisedDIP/smallparts, hiddenDRV8825/buck/pot/actualoutline/layers UNKNOWN',noManufacturerWhole3dCAD=True,noGuestOrFit=True))
 groups=[group('base-frame-inspection',frameIds,[38,0,0],refs,'Frame/feet/inserts displaced as an inspectionarrangement, not verifieddisassembly.'),group('cap-inspection',capIds,[-40,0,0],['dimensions','photo-1','photo-3'],'Ownpaper follows cap; reveals actual unknownhiddenPCB without asserting removal/adhesive/hiddenparts.')];result=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开后查看',partId='pcb-main-unknown-front'),dict(id='terminal',label='6P电机/电源 · 禁连',partId='terminal-six-green-housing')];m['provenance'].update(cadStatus='No exactA132 wholeCAD in pinnedcomplete1002entryhardwaretree; relatedcommonPcbDoc embeddedmodels empty andgenericSTEP not applied. Ownrasterdimension/photo generatedgeometry only.',sourceLicense='Generatedgeometry; officialphotos/drawing retain theirsource rights, not relicensed projectMIT.',reproducer=dict(file='tools/rebuild-atomic-stepmotor-a132.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='Atomic Stepmotor Base',packageQuantity=1,modeledQuantity=1)],picturedHostMotorCableIncluded=False,hiddenDriverBuckPotBoardUnknown=True,noBehaviorImplemented=True);m['sourceReconstruction']=dict(manufacturerWholeCAD=False,ownDimensionsAreRaster=True,hiddenPCB='UNKNOWN',nativeGuestBehavior=False,physicalMating=False);m['manufacturerDimensions']=dict(currentArticleMm=[48,24,18],ownRasterDrawingMm=[48,24,17.5],localNominalMm=[24,48,17.5],sourcePhotoLiftMm=.015);write(path,m);result.update(modelSha256=sha(path),generatedSolids=len(a.parts),wireMouths=6,dipActuators=4,sourceBoundedOnly=True);write(a.out/'geometry-stage.json',result);return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use emptyoutput';print(json.dumps(build(args.output),ensure_ascii=False))
