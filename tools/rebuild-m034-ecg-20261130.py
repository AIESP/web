#!/usr/bin/env python3
"""OwnM034 finitevisibleexterior andone3branchleadbundle, no biological simulation."""
import argparse,json,math,pathlib,cadquery as cq,numpy as np,trimesh
from shapely.geometry import Point,box as polybox,Polygon
from shapely.affinity import scale
from accessory_expansion_asset import box,cyl,circle,group,write,sha
from module_source_bound_20261130 import SourceBoundAsset,contour
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-ecg-m034'
def tubeY(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def wire(points,r):
 # Ownestimatedcordexternalroundtube: deterministicCatmullRom centers/12sidesections.
 # No precisioncoil/length claim; avoids unnecessaryCADtessellation ofuncalibratedcords.
 q=np.asarray(points,dtype=float);centers=[];steps=1 if len(q)>20 else 10
 for i in range(len(q)-1):
  p0=q[max(0,i-1)];p1=q[i];p2=q[i+1];p3=q[min(len(q)-1,i+2)]
  for t in np.linspace(0,1,steps,endpoint=False):centers.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t))
 centers=np.array(centers+[q[-1]]);vertices=[];faces=[];sides=12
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
def build(output):
 a=SourceBoundAsset(ID,output);refs=['official-docs','dimensions','photo-0','photo-1'];frame=box(54,54,13.2,z=-6.6,r=5).cut(box(50.6,50.6,13.4,z=-6.7,r=3.3))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.union(cyl(3.5,13.2,x,y,-6.6))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.union(cyl(2.5,13.2,x,y,-6.6))
 for x in[-22,22]:
  for y in[-22,22]:frame=frame.cut(cyl(1.55,13.5,x,y,-6.7))
 for x in[-18,18]:
  for y in[-22,22]:frame=frame.cut(cyl(.8,13.5,x,y,-6.7))
 frame=frame.cut(tubeY(2.6,5,-9.76,-29,4.1)).cut(box(10.2,4,10.1,x=-8.76,y=26,z=-5.65,r=.25));a.add('case-frame',frame,'shell','#343b37',refs,notes='Own54R5case/13.2depth,44M3/36innerheadspacing. Audiooffset17.24/height10.7, oppositeDCoffset18.24/height7.2 fromownPDF; approximatewall/bosses/poses±.8mm, no manufacturingfit.');frameIds=['case-frame'];parts=[];harness=[]
 board=polybox(-25.6,-25.6,25.6,25.6).buffer(-3.5).buffer(3.5,resolution=24)
 for x in[-22,22]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(1.65,resolution=32))
 for x in[-18,18]:
  for y in[-22,22]:board=board.difference(Point(x,y).buffer(.92,resolution=24))
 for x,y in[(-9,21.9),(-8.8,17.4),(-9.7,-13.1),(-9.5,-22.0)]:board=board.difference(Point(x,y).buffer(.55,resolution=24))
 ring,holes=contour(board);a.pcb([51.2,51.2,1],[0,0,6.1],outline=ring,holes=holes,labelSide='back',labelSize=[6,4],labelOffset=[7.6,-5.2],color='#184b6e',notes='Ownwhitefront/blueback viewingcarrier, estimated1mm. Nativeoutline/layers/routes unknown; no invented net fromblockdiagram. Fourvisibleunpopulatedholes approximateownfrontphoto, no activeSWD.')
 known=board.difference(polybox(14.5,-19.4,23.1,19.4))
 for x in[-18,18]:
  for y in[-22,22]:known=known.difference(Point(x,y).buffer(2.0,resolution=32))
 for i,r in enumerate([known]if known.geom_type=='Polygon'else list(known.geoms)):
  ring,holes=contour(r.buffer(-.05,join_style=2));a.photo_surface('pcb-own-front-visible-'+str(i),a.source_photo(0).name,ring,[0,0,6.61],[8.66/800,0,394/800,0,8.66/800,.5],['photo-0','dimensions'],holes=holes,notes='OwnfinitewhitefrontPCB/M5/ECGsourcepixels, excludedbare30solderposts/heads/holes; sourceorigin394,400/8.66px-per-mm estimate, no productphotoonbox/hiddenlayers.')
 for i,(x,y,px,py)in enumerate([(-18,22,236,210),(18,22,551,207),(-18,-22,241,589),(18,-22,552,587)]):
  n='source-visible-head-'+str(i);a.add(n,cyl(1.8,.75,x,y,6.6),'fastener','#b9c2bb',['photo-0','dimensions'],notes='Ownvisiblemetalhead only, hiddenthread/shaft unknown.');frameIds.append(n);frameIds.append(a.photo_surface(n+'-own-face',a.source_photo(0).name,circle(0,0,1.55),[x,y,7.36],[8.66/800,0,px/800,0,8.66/800,1-py/800],['photo-0','dimensions']))
 a.add('own-front-white-pcb-post-carrier',box(8.6,38.8,.015,x=18.8,z=6.595),'source-visible-pcb-coating','#e1e2dd',['photo-0','photo-3'],notes='OwnsourcewhitefrontPCBunderbare30posts; finiteunprintedcoating estimate, not bluebackmaterial/showingthrough nor importedblackinsulator. No hiddenPCB/netclaim.')
 # Ownbarefrontmetal, no inventedblackfrontinsulator (ownobliques3/6 showposts soldereddirectly).
 female=box(6.1,38.5,10.7,x=19.5,z=-5.1,r=.15)
 for col,x in enumerate([18.23,20.77]):
  for i in range(15):
   y=17.78-i*2.54;female=female.cut(box(1.12,1.12,3.1,x=x,y=y,z=-5.2,r=.05));a.add('mbus-front-male-'+str(col)+'-'+str(i),box(.5,.5,6.5,x=x,y=y,z=6.6),'contact','#bdc5c0',['photo-0','photo-3','photo-6','dimensions'],notes='Ownbare2x15metalposts; nominal2.54pitch/19.7wholedepth fromownPDF, localpin1/endview/physicalfit unknown.');a.add('mbus-front-solder-'+str(col)+'-'+str(i),box(1.8,1.2,.25,x=x,y=y,z=6.6,r=.2),'contact','#a7b2ae',['photo-0'],notes='Ownsourcevisiblesolderpad envelopeonly, no exactfillet/route.');a.add('mbus-back-visible-contact-'+str(col)+'-'+str(i),box(.42,.42,.25,x=x,y=y,z=-2.1),'contact','#b5c0b6',['photo-1'],notes='Ownfemaleviewingcontact, estimated3mmdepth; not hiddenpassthrough/fit approval.')
 a.add('mbus-back-female-housing',female,'connector','#16231e',['photo-1','dimensions'],notes='Own30individualfemaleholes, visiblelongblackhousing not frontinsulator; estimateddepth/walls±1mm.')
 # OppositeDC5V andECGleadjack, geometricallyopen, no audio/Grove orpolarityacceptance.
 dc=box(10,11.5,9.7,x=-8.76,y=21.35,z=-5.45,r=.2).cut(tubeY(3.05,10.5,-8.76,18.0,-.6));a.add('dc5v-own-housing',dc,'connector','#16221d',['photo-1','photo-2','dimensions'],notes='OwnblackDCjackbody/roundmouth andsource5VONLY, roundboreestimate6.1mm; exactDCplugstandard/polarity/contactshape not accepted.');a.add('dc5v-visible-rear-shadow',tubeY(3.0,.3,-8.76,17.9,-.6),'connector-interior','#07130e',['photo-2']);a.add('dc5v-visible-central-metal',tubeY(.65,5.2,-8.76,18.4,-.6),'contact','#c2c9c0',['photo-2'],notes='Owncentralmetalvisible inDCphoto, not centerpositive/polarity or matinglengthapproval.')
 audio=box(8.5,15.2,8.3,x=-9.76,y=-18.1,z=-2.7,r=.2);audio=audio.cut(tubeY(1.8,12.8,-9.76,-28,4.1));a.add('ecg-own-jack-body',audio,'connector','#1b2923',['photo-1','photo-3','dimensions'],notes='OwnECG3.5leadjackbody/recess, not headphone/speakertransport. Ownsourcevisiblecontactbands approximatedonly, no insertion/pinout/leadpolarity proof.');ring=tubeY(2.45,1.6,-9.76,-27.4,4.1).cut(tubeY(1.8,1.8,-9.76,-27.5,4.1));a.add('ecg-own-visible-rim',ring,'connector','#1a2721',['photo-3','dimensions']);a.add('ecg-own-deep-shadow',tubeY(1.79,.2,-9.76,-15.3,4.1),'connector-interior','#06110c',['photo-3']);a.add('ecg-own-visible-contact',box(.9,.45,.4,x=-9.76,y=-22.5,z=2.32),'contact','#b4bfb4',['photo-3'],notes='Ownsourceglint only, exactspring/leadroles unknown.');parts+=['dc5v-own-housing','dc5v-visible-rear-shadow','dc5v-visible-central-metal','ecg-own-jack-body','ecg-own-visible-rim','ecg-own-deep-shadow','ecg-own-visible-contact']
 frameIds.append(a.paper('dc5v-only-own-paper',2,[267,437,423,531],[17.5,10.8],[7.8,27.015,-.2],rotation=[-math.pi/2,0,math.pi],radiusMm=.45,notes='OwnDC5VONLYyellow/red/blackwarningpaper sourcepixels, physicallyindependentofshellmaterial. Not inherited9–24V/batterycharge orpolarityclaim.'))
 # Ownbackbluefinitecarrier. Components modeledasownvisibleenvelopes; unobservedundersides/routingunknown.
 componentRects=[('own-isolated-power-brick',7.6,-5.2,7.3,13.0,5.9,3.9,[298,378,365,494]),('own-visible-controller',-13.0,-3.7,4.4,4.5,4.7,.9,[497,405,540,448]),('own-visible-analog-body',-11.8,7.0,5.5,4.8,4.65,.95,[478,318,526,356]),('own-visible-digital-isolator',-.4,7.0,3.2,4.5,4.7,.9,[386,315,416,356]),('own-visible-filter-body',-2.9,-4.7,3.0,4.1,4.7,.9,[410,418,439,455])]
 back=board.difference(polybox(15.9,-19.6,23,19.6)).difference(polybox(-14.3,15.2,-3.3,26)).difference(polybox(-14.5,-26,-4.7,-10.1)).difference(polybox(6.6,-25.3,12.2,-17.0))
 for name,x,y,w,h,z,d,crop in componentRects:
  a.add(name,box(w,h,d,x=x,y=y,z=z-d,r=.1),'source-visible-component','#1c2924',['photo-1'],notes='Onlyownbacksourcevisiblepackage envelope, not identity/padcount/hiddenPCBroute from anotherSKU. Relativepose/height estimate±1mm.');parts.append(name);back=back.difference(polybox(x-w/2-.3,y-h/2-.3,x+w/2+.3,y+h/2+.3));tex=a.crop(name+'-own-face',1,crop,size=[w-.2,h-.2]);parts.append(a.photo_surface(name+'-own-face',tex,[[-(w-.2)/2,-(h-.2)/2],[(w-.2)/2,-(h-.2)/2],[(w-.2)/2,(h-.2)/2],[-(w-.2)/2,(h-.2)/2]],[x,y,z-d-.01],[-1/(w-.2),0,.5,0,-1/(h-.2),.5],['photo-1'],rotation=[math.pi,0,0],notes='Ownvisiblepackageprintedface crop only, no syntheticfont/partidentity or copiedfullproduct.'))
 for x in[-18,18]:
  for y in[-22,22]:back=back.difference(Point(x,y).buffer(2,resolution=24))
 for i,r in enumerate([back]if back.geom_type=='Polygon'else list(back.geoms)):
  if r.area<.1:continue
  ring,holes=contour(scale(r,xfact=1,yfact=-1,origin=(0,0)).buffer(-.05,join_style=2));a.photo_surface('pcb-own-back-visible-'+str(i),a.source_photo(1).name,ring,[0,0,5.59],[-8.66/800,0,398/800,0,-8.66/800,.5],['photo-1','dimensions'],holes=holes,rotation=[math.pi,0,0],notes='Ownblueback finitePCB/sourcevisibleSMTdetail only, clippedmaincomponent/socket/BATenvelopes/UNKNOWNwindow; not hiddenlayer/netroute or packageidentityproof.')
 bat=box(4.8,6.7,4.5,x=9.4,y=-21.2,z=1.1,r=.15).cut(box(3.3,5.3,3.3,x=9.4,y=-21.2,z=1,r=.1));a.add('own-empty-bat-2p-housing',bat,'connector','#dce0cd',['photo-1'],notes='OwnwhiteBATempty2Phousing, no includedcell or acceptedconnectorstandard/polarity/contactmapping.');parts.append('own-empty-bat-2p-housing')
 for j,x in enumerate([8.6,10.2]):a.add('own-empty-bat-visible-contact-'+str(j),box(.35,2.2,.25,x=x,y=-21.2,z=4.2),'contact','#b7c2b4',['photo-1']);parts.append('own-empty-bat-visible-contact-'+str(j))
 # Onefunctional3branchharness. Detachedestimatedinspectionpose, no inventedphysicalwirelength.
 coilCenter=(-61,-3);baseZ=-2.0
 for j in range(3):
  pts=[]
  for i in range(121):
   angle=2*math.pi*(i/120*1.8+.08*j);rad=14.0+j*1.25;pts.append((coilCenter[0]+rad*math.cos(angle),coilCenter[1]+rad*math.sin(angle),baseZ+1.45*j+2.1*i/120))
  n='included-harness-coiled-branch-'+str(j);a.add(n,wire(pts,.65),'included-functional-resource','#c1c4bb',['photo-4'],notes='Ownbundledgrayharnessapproximatecoil exterior, 3branches ofoneharness; loopcount/radius/path/length estimatedinspectionpose, no exactprovidedwirelength/internalshield/conductorclaim.');harness.append(n)
 tails=[('LA',-82,26,'#d8dcd1',[497,164,551,217]),('RA',-61,33,'#d53128',[597,226,649,278]),('LL',-40,26,'#1c2722',[651,391,697,439])]
 for j,(label,x,y,color,crop)in enumerate(tails):
  n='included-harness-tail-'+label;pts=[(-61+(j-1)*1.5,-18,-1.5),(-77+j*13,-21,-1.0),(x+5,2,-1.3),(x,y-7,-1.0)];a.add(n,wire(pts,.65),'included-functional-resource','#c1c4bb',['photo-4'],notes='Ownvisiblegraybranchto'+label+', estimatepose only; no inferredelectrodepinout/medicalsignal or leadlength.');harness.append(n)
  shape=Polygon([(-2,-6),(2,-6)]+[(4.3*math.cos(t),3+4.5*math.sin(t))for t in np.linspace(0,math.pi,40)]).buffer(-.2).buffer(.2,resolution=24);ring2,_=contour(shape);body=cq.Workplane('XY').polyline(ring2).close().extrude(3.0).translate((x,y,-2));n='included-harness-'+label+'-snap-envelope';a.add(n,body,'included-functional-resource',color,['photo-4'],notes='Own'+label+'teardropcoloredsnapend coarsevisibleenvelope only; hiddenclip/electrodebutton/fit unknown, no consumablepadmodel.');harness.append(n)
  for k in range(3):n='included-harness-'+label+'-strain-'+str(k);a.add(n,box(3.6,.8,3,x=x,y=y-6.5-k*1.3,z=-2,r=.2),'included-functional-resource',color,['photo-4']);harness.append(n)
  tex=a.crop('included-harness-'+label+'-own-print',4,crop,size=[4.8,4.8]);n=a.photo_surface('included-harness-'+label+'-own-print',tex,circle(0,0,2.4),[x,y+3,1.01],[1/4.8,0,.5,0,1/4.8,.5],['photo-4'],notes='Onlyownsourceprinted'+label+'facepixels, estimatedpose/scale, not newfont or entireharnesspaint.');harness.append(n)
 n='included-harness-plug-gray-body';a.add(n,box(8.8,4.5,4.4,x=-53,y=-18,z=-2.2,r=.65),'included-functional-resource','#c8cdc3',['photo-4'],notes='Ownvisiblegray3.5plugbody/strainrelief approximatebentbody, length/dimensions estimate; internalcontactmapping unknown.');harness.append(n)
 for k in range(4):n='included-harness-plug-strain-'+str(k);a.add(n,box(.7,5,4.8,x=-48+k*1.0,y=-18,z=-2.4,r=.2),'included-functional-resource','#b8beb5',['photo-4']);harness.append(n)
 n='included-harness-plug-visible-metal';a.add(n,cyl(1.7,7.0).rotate((0,0,0),(0,1,0),90).translate((-64.3,-18,0)),'included-functional-resource','#b4a771',['photo-4'],notes='Ownsourcevisiblegoldplug tip coarseenvelope only; contactringcount/poles/standard/leadmapping deliberatelyunknown.');harness.append(n)
 a.anchors +=[dict(id=n,type=t,centerMm=c,rotation=r,allowConnections=False,pinOrderStatus='Ownlogicalportonly; localpin1/endview/route/physicalfit/ECGleadmapping unknown',sourceIds=s)for n,t,c,r,s in[('mbus-front','M5BUS-30P-male',[19.5,0,13.1],[0,0,0],['photo-0','dimensions']),('mbus-back','M5BUS-30P-female',[19.5,0,-5.1],[math.pi,0,0],['photo-1','dimensions']),('dc5v','DC-5V-only',[-8.76,27,-.6],[-math.pi/2,0,0],['photo-2','dimensions']),('ecg-lead','ECG-3.5mm',[-9.76,-27.4,4.1],[math.pi/2,0,0],['photo-3','dimensions'])]]
 report=a.finish([group('frame-inspection',frameIds,[-35,0,-22],refs,'Ownframe/heads/paper moverigid, inspectiononly not realdisassembly.'),group('back-components-inspection',parts,[0,-40,-24],['photo-1'],'Ownvisiblepackageenvelopes moveforexamination, nothiddenPCB proof.'),group('included-harness-inspection',harness,[-10,-28,-10],['photo-4'],'Oneincludedthreebranchharness, detachedroughinspectionpose, not fittedmedicalconnection.')]);p=pathlib.Path(output)/'model.json';m=json.loads(p.read_text());m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Ownvisibleexterior andfinitePCBfaces; hiddenlayers/routes/contacts unknown',includedFunctionalResources=[dict(item='M034mainmodule',packageQuantity=1,modeledQuantity=1),dict(item='oneECG3branchharness',packageQuantity=1,modeledQuantity=1,branchQuantity=3)],excludedConsumables=[dict(item='adhesiveleadelectrodes',packageQuantity=6,modeledQuantity=0,reason='Userexplicitlyexcludedconsumables')],guestBehavior=False);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转',partId='pcb-main-unknown-back'),dict(id='ecg',label='ECG 导联口 · 禁连',partId='ecg-own-jack-body')];m['provenance'].update(cadStatus='NoexactM034nativeCAD accepted; ownphoto/dimensionboundedexterior estimates. 13.2case/19.7whole anddetachedharnessbboxseparate; no fit/clinicalacceptance.',sourceLicense='Generatedgeometry projectcode; manufacturerphotos/drawings retainpublisher rights, not MIT relicensing.',reproducer=dict(file='tools/'+pathlib.Path(__file__).name,sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py'),ownHelperFile='tools/module_source_bound_20261130.py',ownHelperSha256=sha(R/'tools/module_source_bound_20261130.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,hiddenPCB='UNKNOWN actualoutline/layers/routes, no fullproductpainting',guestExecution=False,physicalMating=False,medicalSignal=False);write(p,m);report.update(modelSha256=sha(p),generatedSolids=len(a.parts),derivedParts=len(a.derived),cadFidelity=[]);write(pathlib.Path(output)/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);x=p.parse_args();assert not x.output.exists()or not list(x.output.iterdir()),'Useemptydirectory';print(json.dumps(build(x.output),ensure_ascii=False))
