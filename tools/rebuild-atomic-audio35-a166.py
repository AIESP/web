#!/usr/bin/env python3
"""Own A166 bounded enclosure, vector grille, nineposts and real audio mouths."""
import argparse,json,math,pathlib
import numpy as np,cv2,trimesh,cadquery as cq
from PIL import Image
from shapely.geometry import Polygon,Point,box as rect
from shapely import affinity
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-atomic-audio35-base-a166';EXTENT=60
class AudioAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  assert name not in[p['name']for p in self.parts];m=q if isinstance(q,trimesh.Trimesh)else mesh(q);f=m.faces;adj=m.vertex_faces[f.reshape(-1)];valid=adj>=0;idx=np.maximum(adj,0);face=m.face_normals;own=np.repeat(face,3,axis=0);candidate=face[idx];valid&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));n=(candidate*(m.area_faces[idx]*valid)[...,None]).sum(1);n/=np.linalg.norm(n,axis=1)[:,None];n[abs(n)<1e-12]=0;v=np.concatenate([m.vertices[f].reshape(-1,3),n],1).astype('<f4');self.buffers.append(v.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(v),boundsMm=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],**extra));self.offset+=v.nbytes;return m,v
 def finite(self,name,file,shape,center,refs,back=False,role='source-visible-board-face',rotation=(0,0,0)):
  pieces=[shape]if shape.geom_type=='Polygon'else sorted(shape.geoms,key=lambda q:-q.area);ids=[]
  for i,poly in enumerate(pieces):
   if poly.area<.03:continue
   assert poly.geom_type=='Polygon'and poly.is_valid;id=name if len(pieces)==1 else name+'-'+str(i);self.photo_surface(id,file,list(poly.exterior.coords)[:-1],center,[1/EXTENT,0,.5,0,1/EXTENT,.5],refs,holes=[list(q.coords)[:-1]for q in poly.interiors],rotation=rotation,side='back'if back else'front',notes='Own finite sourceRGB on this actual modeled support. Holes/raisedparts excluded. Photo positions/heights bounded, hiddenlayout/mating unknown; no fullproduct imagewrap.');self.derived[-1]['role']=role;ids.append(id)
  return ids

def rounded(w,h,r):return rect(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def extrude(shape,h,z):return cq.Workplane('XY').polyline(list(shape.exterior.coords)[:-1]).close().extrude(h).translate((0,0,z))
def project(H,p):return cv2.perspectiveTransform(np.float32(p).reshape(-1,1,2),H).reshape(-1,2)
def cap_outline():
 pts=[]
 for angle in np.linspace(0,math.pi/2,17):pts.append([9+3*math.cos(angle),20.975+3*math.sin(angle)])
 pts.append([-9,23.975])
 for angle in np.linspace(math.pi/2,math.pi,17)[1:]:pts.append([-9+3*math.cos(angle),20.975+3*math.sin(angle)])
 pts.append([-12,-1.3])
 for t in np.linspace(0,1,17)[1:]:pts.append(((1-t)**2*np.array([-12,-1.3])+2*(1-t)*t*np.array([-11.6,-.025])+t*t*np.array([-9.2,-.025])).tolist())
 pts.append([9.2,-.025])
 for t in np.linspace(0,1,17)[1:]:pts.append(((1-t)**2*np.array([9.2,-.025])+2*(1-t)*t*np.array([11.6,-.025])+t*t*np.array([12,-1.3])).tolist())
 return Polygon(pts)
def build(out):
 a=AudioAsset(ID,out);refs=['official-docs','dimensions','photo-1','photo-4','photo-9'];vectors=json.loads((a.src/'reference-drawing-vectors.json').read_text());assert vectors['grilleQuantity']==61 and vectors['publicSourceSha256']==sha(a.src/'reference-dimensions.pdf');grille=[h['centerMm']for h in vectors['grilleCircles']];assert all(abs(h['diameterMm']-1)<1e-4 for h in vectors['grilleCircles']);outer=rounded(24,47.95,3);inner=outer.buffer(-1.15,join_style=1);capRegion=cap_outline();assert capRegion.is_valid
 # Full17.5 sourceenvelope, lowerdock8 and upperbase seam10 are independent
 # ownPDF vector heights. Floor/feet thickness and hidden walls remain estimates.
 base=extrude(outer,7.65,.35).union(extrude(capRegion,2,8)).cut(extrude(inner,9.2,1.2));cap=extrude(capRegion,7.5,10).cut(extrude(capRegion.buffer(-1.10),6.32,9.98));boreY=-4.025
 for x in[-8,8]:
  base=base.union(cyl(3.2,7.65,x,boreY,.35)).cut(cyl(2.42,9,x,boreY,0))
 for x in[-10.35,10.35]:
  base=base.cut(box(2,5.7,10.3,x=x,y=11.975,z=0));cap=cap.cut(box(2,5.7,7.8,x=x,y=11.975,z=9.9))
 # Real wallhook keyhole in the rearfloor, not a blackdecal.
 hook=Point(0,12).buffer(3,resolution=32).union(rect(-1.5,12,1.5,18)).union(Point(0,18).buffer(1.5,resolution=32));base=base.cut(extrude(hook,2.2,0))
 for x in[-8,8]:base=base.cut(cyl(1.3,3.2,x,4.025,0))
 base=base.cut(cyl(1.2,10,0,-12.025,0)).cut(box(18,3.0,6,x=0,y=-23.5,z=2.2))
 # Ownfront6: audiojack is offset X+3.2,Z7.75; small microphoneaperture is
 # X-4.0,Z12.15. These are source estimates, never guessed center-on-case plugs.
 jackX=3.2;jackZ=7.75;frontY=23.975;notch=box(7.5,3,6,x=jackX,y=23.5,z=4.7);base=base.cut(notch);cap=cap.cut(notch)
 mic=cyl(.65,4.1,z=0).rotate((0,0,0),(1,0,0),90).translate((-4,24.05,12.15));cap=cap.cut(mic)
 for x,y in grille:cap=cap.cut(cyl(.5,1.6,x,y,16.1))
 a.add('base-grey-frame',base,'shell','#b5b8b5',refs,notes='Own24x47.95 roundedR3 body;8mm dock and10mm upperbase seam from ownPDF vectors. Full17.5 envelope includes bounded0.35mm foot/floor allocation; hiddenwall/internalfit unverified.')
 a.add('speaker-grey-cap',cap,'shell','#b7bab7',['dimensions','drawing-vector-analysis','photo-4','photo-5','photo-6'],notes='61real1mm diameter bores from ownPDF circlevectors, two realclip slots and ownsmallmic aperture. Curvedfrontlip, hiddenwall1.1mm and7.5capdepth estimates, no exact native3DCAD.')
 frameIds=['base-grey-frame'];capIds=['speaker-grey-cap']
 a.add('speaker-source-visible-dark-backing',box(21.6,21.6,.6,y=11.975,z=14.8,r=1.2),'component','#18201a',['photo-4','photo-8','official-docs'],notes='Only observed dark backing visible through61holes; actual diaphragm/coil/frame/wires/internalshape UNKNOWN, not a complete speaker CAD.');capIds.append('speaker-source-visible-dark-backing')
 for i,(x,y)in enumerate([(x,y)for x in[-8,8]for y in[-20.025,20.025]]):
  n='rear-visible-rubber-foot-'+str(i);a.add(n,cyl(2.4,.40,x,y,0),'component','#171d18',['photo-9','photo-10'],notes='Own source-visible dark foot envelope; adhesive/compliance hidden,0.4mm allocation estimate.');frameIds.append(n)
 # Independent ownfront/back/face photo registrations. Back Xmirrors once.
 projection=np.array([[20.,0,600],[0,-20.,600],[0,0,1.]]);transforms={};tex={}
 frontPx=np.float32([[459,671],[737,671],[596,811],[596,954]]);frontMm=np.float32([[-8,boreY],[8,boreY],[0,-12.025],[0,-20.025]])
 backPx=np.float32([[458,241],[741,241],[741,955],[458,955]]);backMm=np.float32([[8,20.025],[-8,20.025],[-8,-20.025],[8,-20.025]])
 facePx=np.float32([[292,370],[903,370],[903,824],[292,824]]);faceMm=np.float32([[-12,17.5],[12,17.5],[12,0],[-12,0]])
 for n,px,mm in[(4,frontPx,frontMm),(9,backPx,backMm),(6,facePx,faceMm)]:
  H=cv2.getPerspectiveTransform(px,mm);file='own-plane-'+str(n)+'.webp';im=np.array(Image.open(a.source_photo(n)).convert('RGB'));Image.fromarray(cv2.warpPerspective(im,projection@H,(1200,1200))).save(a.out/file,lossless=True);record=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(a.source_photo(n)),sourcePixels=px.tolist(),targetMm=mm.tolist(),matrixSourceToMm=H.tolist(),matrixMmToPixels=projection.tolist(),sizePx=[1200,1200],notes='Own independent observed landmarks. FrontopenPCB, rearfloor and frontaudioface are separate planes/heights; rear Xmirror once, face localU=-worldX/localV=worldZ. Approx±0.6mm, not PCBengineering/manufacturing tolerance.');a.textures.append(record);transforms[n]=H;tex[n]=file
 frontH=transforms[4];backH=transforms[9];board=rounded(20,44,1)
 for x in[-8,8]:board=board.difference(Point(x,boreY).buffer(2.62,resolution=32))
 board=board.difference(Point(0,-12.025).buffer(2.83,resolution=32)).difference(Point(0,-20.025).buffer(.8,resolution=24));assert board.geom_type=='Polygon'
 a.pcb([20,44,1],[0,0,4.5],outline=list(board.exterior.coords)[:-1],holes=[list(q.coords)[:-1]for q in board.interiors],labelSide='front',labelSize=[17,3.1],labelOffset=[0,4],color='#145239',notes='UNKNOWN actual boardoutline/layers/upperparts under speakerhood. Own visible lowergreenPCB only; estimated20x44x1 carrier, not relatedCommonAtomicSTEP copied as product geometry.')
 known=board.intersection(rect(-10,-22,10,-1.35)).buffer(-.025)
 # Source-observed4+5 male posts, never six/twelve female cavities.
 posts=[];pinIds=[]
 for row,count,y0,x in[('left',4,-12.16,-7.36),('right',5,-9.62,7.88)]:
  n='dock-'+row+'-black-insulator';a.add(n,box(2.15,count*2.54,2.4,x=x,y=y0-(count-1)*1.27,z=5,r=.18),'connector','#161e18',['photo-4','photo-5','photo-7'],notes='Own4+5row insulator envelope. Positions source±0.6mm, nominal2.54pitch from ownschematic, hidden insertion/mating unverified.');pinIds.append(n);known=known.difference(rect(x-1.35,y0-(count-1)*2.54-1.4,x+1.35,y0+1.4))
  for i in range(count):
   y=y0-i*2.54;n=f'dock-{row}-post-{i}';a.add(n,box(.62,.62,4.3,x=x,y=y,z=7.4),'contact','#b6bdb6',['photo-4','photo-5','photo-7'],notes='Own visible male post. Exposed4.3mm/sourceheight estimate, localpin1/hostGPIO/electricalmapping not approved.');posts.append(dict(id=n,centerMm=[x,y,11.7],normal=[0,0,1],physicalRow=row,localLogicalPin=None));pinIds.append(n)
 # Gray mounting boss and real centralbore are separate from the sourcePCB.
 q=cyl(2.65,7.1,0,-12.025,1.2).cut(cyl(1.2,7.4,0,-12.025,1.1));a.add('dock-central-grey-boss',q,'shell','#b5b8b5',['dimensions','photo-4','photo-9']);frameIds.append('dock-central-grey-boss');known=known.difference(Point(0,-12.025).buffer(2.9,resolution=32))
 a.add('dock-lower-visible-head',cyl(1.65,.35,0,-20.025,5),'fastener','#b7bdb3',['photo-4'],notes='Own installed visiblehead only; external supplied M2screw is not modeled as extra consumable. Hidden shank/thread unknown.');known=known.difference(Point(0,-20.025).buffer(1.85,resolution=24));a.finite('dock-lower-own-head-photo',tex[4],Point(0,-20.025).buffer(1.45,resolution=24),[0,0,5.365],['photo-4','dimensions'],role='fastener')
 for i,x in enumerate([-8,8]):
  n='rear-gold-visible-insert-'+str(i);q=cyl(2.15,2.3,x,4.025,.2).cut(cyl(1.3,2.6,x,4.025,.1));a.add(n,q,'fastener','#b29b54',['photo-0','photo-9','photo-10'],notes='Own observed annularinsert envelope, sourceposter M3callout. Exact knurl/thread/hiddenend and mating unknown.');frameIds.append(n);shape=Point(x,4.025).buffer(1.97,resolution=32).difference(Point(x,4.025).buffer(1.36,resolution=32));frameIds+=a.finite('rear-own-gold-insert-photo-'+str(i),tex[9],shape,[0,0,.185],['photo-9','dimensions'],back=True,role='fastener')
 a.finite('pcb-own-keyhole-visible-green',tex[9],hook.buffer(-.55),[0,0,3.985],['photo-9','dimensions'],back=True)
 # Visible slider exterior only, with no inventedON/OFF state transition.
 sw=project(frontH,[[575,718]])[0];sx,sy=map(float,sw)
 a.add('switch-visible-white-base',box(3.2,4.8,.65,x=sx,y=sy,z=5,r=.1),'component','#d9ddd1',['photo-4','schematic']);a.add('switch-visible-metal-can',box(2.65,4.0,.65,x=sx,y=sy,z=5.65,r=.08),'contact','#b9bfb7',['photo-4','schematic']);a.add('switch-visible-white-slider',box(1.35,1.2,.7,x=sx+2,y=sy,z=5.4,r=.08),'component','#d8dfd1',['photo-4'],notes='Own photographed sliderpose only; no electricalswitch/guest event implemented, hiddenstroke unknown.');known=known.difference(rect(sx-2.0,sy-2.9,sx+3.0,sy+2.9));a.finite('switch-own-metal-top',tex[4],rect(sx-1.2,sy-1.85,sx+1.2,sy+1.85),[0,0,6.315],['photo-4','dimensions'],role='contact')
 for i,px in enumerate([[451,763],[492,763],[512,818],[689,739],[701,940],[546,921]]):
  cx,cy=map(float,project(frontH,[px])[0]);w,h=(.75,1.2)if i!=2 else(1.0,1.6);n='visible-small-component-'+str(i);a.add(n,box(w,h,.45,x=cx,y=cy,z=5,r=.07),'component','#66786b',['photo-4'],notes='Own source-visible smallpart envelope only; no guessed resistor/capacitor values or truePCB layout.');known=known.difference(rect(cx-w/2-.35,cy-h/2-.3,cx+w/2+.35,cy+h/2+.3));a.finite(n+'-own-top',tex[4],rect(cx-w/2+.06,cy-h/2+.06,cx+w/2-.06,cy+h/2-.06),[0,0,5.465],['photo-4','dimensions'],role='component')
 # Own schematic has a greenindicator circuit. This visible smallpackage has
 # unverified layout correspondence; preserve only unpoweredsourceappearance.
 lx,ly=map(float,project(frontH,[[549,945]])[0]);a.add('visible-indicator-white-envelope',box(.9,1.5,.35,x=lx,y=ly,z=5,r=.08),'component','#c2d4c8',['photo-4','schematic'],notes='Source-visible pale smallcomponent; schematicgreenLED circuit established, exactlayout correspondence unverified. No glow/guestoutput.');known=known.difference(rect(lx-.7,ly-1.0,lx+.7,ly+1.0));a.finite('indicator-own-unpowered-top',tex[4],rect(lx-.35,ly-.65,lx+.35,ly+.65),[0,0,5.365],['photo-4','dimensions'],role='component')
 a.finite('pcb-own-lower-visible-print',tex[4],known,[0,0,5.015],['photo-4','dimensions'])
 # True3.5mm mouth and three observed paleinterior tabs, not four fabricated
 # springcontacts; CTIA4pole role stays separate from visiblepart counts.
 jack=box(7.3,12,5.6,x=jackX,y=17.975,z=4.95,r=.15);tool=cyl(1.85,10.8).rotate((0,0,0),(1,0,0),90).translate((jackX,24.025,jackZ));jack=jack.cut(tool);a.add('jack-visible-black-body',jack,'connector','#151b17',['photo-1','photo-6','photo-8','official-docs'],notes='Actual offsetfrontmouth,3.5mm family. Inner1.85radius/10.8depth bounded appearance only; manufacturer15mm compatibleshaft remains separate, insertion and hidden4poles/switchsprings unverified.')
 tabs=[]
 for n,x,z,w,h in[('side',jackX+1.55,jackZ,.18,.65),('upper',jackX,jackZ+1.55,.62,.16),('lower',jackX-.5,jackZ-1.45,.62,.16)]:
  id='jack-source-visible-pale-tab-'+n;a.add(id,box(w,.6,h,x=x,y=22.95,z=z-h/2),'contact','#bbc2b7',['photo-6'],notes='One own source-visible paleinterior sliver. Exactmaterial/electricalcontact role/CTIApole mapping unverified, not a reconstructed hidden spring.');tabs.append(dict(id=id,centerMm=[x,23.25,z],normal=[0,1,0],logicalPole=None))
 faceRotation=[-math.pi/2,0,math.pi];paperRect=affinity.translate(rounded(16.6,10.22,.55),xoff=-.1,yoff=10.27);jackMask=rect(-jackX-3.83,4.65,-jackX+3.83,10.75);micMask=Point(4,12.15).buffer(.77,resolution=32);paperTop=paperRect.intersection(rect(-20,10.001,20,20)).difference(jackMask).difference(micMask);paperLower=paperRect.intersection(rect(-20,0,20,9.999)).difference(jackMask);capIds+=a.finite('front-own-paper-upper',tex[6],paperTop,[0,frontY+.015,0],['photo-6','dimensions'],role='source-paper',rotation=faceRotation);frameIds+=a.finite('front-own-paper-lower',tex[6],paperLower,[0,frontY+.015,0],['photo-6','dimensions'],role='source-paper',rotation=faceRotation)
 lip=rect(-jackX-3.50,jackZ-2.65,-jackX+3.50,jackZ+2.65).difference(Point(-jackX,jackZ).buffer(1.94,resolution=48));a.finite('jack-own-front-annular-print',tex[6],lip,[0,frontY+.015,0],['photo-6','dimensions'],role='connector',rotation=faceRotation)
 for name,crop,size,center,ids in[('side-own-paper-upper',[193,521,584,572],[20.4,2.55],[-12.015,10.94,11.276],capIds),('side-own-paper-lower',[193,572,584,648],[20.4,3.8],[-12.015,10.94,8.099],frameIds)]:
  a.paper(name,5,crop,size,center,rotation=[0,-math.pi/2,-math.pi/2],radiusMm=.20,notes='One physical ownside paper divided at10mm case seam into supported viewing patches;0.001mm numerical seam inset is not a physicalpaper gap. Only outerphysical corners alpha-rounded; sourceRGB retained, no certified tear/disassembly.')
  # Restore the two seam-edge corners: the source is one continuouslabel,
  # not two manufactured rounded stickers. SourceRGB stays literal.
  file=a.out/(name+'.webp');rgba=np.array(Image.open(file).convert('RGBA'));rows=5
  if name.endswith('upper'):rgba[-rows:,:,3]=255
  else:rgba[:rows,:,3]=255
  Image.fromarray(rgba).save(file,lossless=True);a.textures[-1]['alpha']='Only physicaloutside corners rounded; seamedge RGBA restored literally.';ids.append(name)
 a.anchors=[dict(id='atom-nine-post-dock',type='ATOM-9P',centerMm=[.26,-14.7,11.7],allowConnections=False,pinOrderStatus='Own4+5male posts only; articlelogical1..9 and schematicJ1/J2 remain separate from local3Dpin1/view/hostGPIO',sourceIds=['official-docs','schematic','photo-4','photo-5']),dict(id='trrs-3p5-mouth',type='TRRS-3.5-CTIA',centerMm=[jackX,frontY,jackZ],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='LogicalCTIA4pole productclaim; hiddenphysicalcontacts/insertion/localpole geometry unverified',sourceIds=['official-docs','schematic','photo-6'])]
 write(a.out/'connector-mouths.json',dict(posts=posts,observedInteriorTabs=tabs,jackMouth=dict(centerMm=[jackX,frontY,jackZ],axis=[0,1,0],visualInnerRadiusMm=1.85,visualDepthEstimateMm=10.8,logicalStandard='3.5mm4poleCTIA',localPoleMappingVerified=False),microphoneAperture=dict(centerMm=[-4,frontY,12.15],radiusEstimateMm=.65),mountThroughBoresMm=[[-8,boreY],[8,boreY],[0,-12.025]],grilleCircles=[dict(centerMm=[x,y],radiusMm=.5)for x,y in grille],sourceIds=['dimensions','drawing-vector-analysis','photo-4','photo-5','photo-6','photo-9','schematic'],allowConnections=False))
 write(a.out/'feature-registration.json',dict(projections=a.textures[:3],grilleVectorSource='reference-drawing-vectors.json',grilleQuantity=61,dimensions=dict(ownDrawingMm=[24,47.95,17.5],articleMm=[48,24,17.5],caseLowerDockZ=8,upperBaseSeamZ=10,topZ=17.5,footAllocationEstimateMm=.35),twoPhysicalOwnPaperLabelsGeometricallyPartitioned=True,knownPcb='Only lower exposed ownPCB and tinykeyholebackprint; upperboard/components/realoutline/layers remain UNKNOWN',noManufacturerWhole3dCAD=True,noGuestOrFit=True))
 groups=[group('base-frame-inspection',frameIds,[38,0,0],refs,'Baseframe/feet/ownlowerprinted patches move as a viewingarrangement, not a certified physicaldisassembly.'),group('cap-speaker-inspection',capIds,[-40,0,0],['dimensions','photo-1','photo-4','photo-5','photo-6','photo-8'],'Cover/darkvisiblebacking and ownupperprint patches displaced together to reveal source-hidden UNKNOWN PCB. Actual speaker/wire/adhesive internals/disassembly unknown.')]
 result=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开后查看',partId='pcb-main-unknown-front'),dict(id='jack',label='3.5mm CTIA · 禁连',partId='jack-visible-black-body')];m['provenance'].update(cadStatus='No exactA166 nativewholeCAD in complete1002entry pinnedhardwaretree; two relatedCommonAtomicPcbDocs have emptyembedded models and relatedSTEP is a genericboard only, not applied. Own dimensionalPDF2D61circle vectors guide generatedholes, not exact3D internals.',sourceLicense='Generatedgeometry; ownmanufacturer photos/PDF retain source rights, not relicensed projectMIT.',reproducer=dict(file='tools/rebuild-atomic-audio35-a166.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='Atomic Audio-3.5 Base',packageQuantity=1,modeledQuantity=1)],excludedExtraConsumables=['suppliedhexkey','looseM2x8screw'],picturedHostIncluded=False,hiddenSpeakerMicCoilJawBoardUnknown=True,noBehaviorImplemented=True);m['sourceReconstruction']=dict(manufacturerWholeCAD=False,own2dVectorGrille=True,hiddenPCB='UNKNOWN',nativeGuestBehavior=False,physicalMating=False);m['manufacturerDimensions']=dict(currentArticleMm=[48,24,17.5],ownDrawingMm=[47.95,24,17.5],localNominalMm=[24,47.95,17.5],sourcePhotoLiftMm=.015);write(path,m);result.update(modelSha256=sha(path),generatedSolids=len(a.parts),grilleRealBores=61,sourceBoundedOnly=True);write(a.out/'geometry-stage.json',result);return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output),ensure_ascii=False))
