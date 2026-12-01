#!/usr/bin/env python3
"""Own M124 exterior, one double-sided PCB and two functional terminal mates."""
import argparse,json,math,pathlib
import cadquery as cq,numpy as np,trimesh,cv2
from PIL import Image,ImageDraw
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-2relay-m124'
class ModuleAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**kw):
  m=q if isinstance(q,trimesh.Trimesh)else mesh(q);removed=int((m.area_faces<=1e-12).sum());m.update_faces(m.area_faces>1e-12);m.remove_unreferenced_vertices();m.merge_vertices();m.fix_normals();assert m.is_watertight and m.volume>0,(name,m.is_watertight,m.volume)
  adjacent=m.vertex_faces[m.faces.reshape(-1)];ok=adjacent>=0;idx=np.maximum(adjacent,0);fn=m.face_normals;own=np.repeat(fn,3,axis=0);candidate=fn[idx];ok&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));normals=(candidate*(m.area_faces[idx]*ok)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];assert np.isfinite(normals).all();normals[abs(normals)<1e-12]=0
  values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4');actual=values[:,:3];bounds=np.stack([actual.min(axis=0),actual.max(axis=0)]).astype(float).tolist();self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,sourceIds=sourceIds,basis=basis,byteOffset=self.offset,vertexCount=len(values),boundsMm=bounds,**kw));self.offset+=values.nbytes;self.checks.append(dict(part=name,generatedZeroAreaTrianglesRemoved=removed,watertight=True,positiveVolumeMm3=float(m.volume),finiteUnitNormals=True,**{'pass':True}));return m,values
 def photo(self,name,texture,outline,center,uv,refs,holes=None,side='front',notes='Own source PCB face; photo registration estimate, hidden layout not inferred.'):
  self.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,notes=notes);self.derived[-1]['role']='pcb-surface';return name

def compound(items):return cq.Workplane('XY').newObject([cq.Compound.makeCompound([x.val()for x in items])])
def rect(w,h):return[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]
def rounded(w,h,r):
 return[[sx*(w/2-r)+r*math.cos(t),sy*(h/2-r)+r*math.sin(t)]for sx,sy,t0 in[(1,1,0),(-1,1,math.pi/2),(-1,-1,math.pi),(1,-1,math.pi*1.5)]for t in np.linspace(t0,t0+math.pi/2,9)]
def xbore(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(0,1,0),90).translate((x,y,z))
def ybore(radius,length,x,y,z):return cyl(radius,length).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=ModuleAsset(ID,output);shellParts=[];mainParts=[];relayGroups=[];resources=[];refs=['official-docs','dimensions','photo-7','photo-8'];black='#202522'
 frame=box(54,54,13.2,r=4.0).cut(box(50.8,50.8,13.8,z=-.3,r=2.6))
 # One documented vented side,30mmopening,2mmribs/4mmpitch,11mmheight.
 frame=frame.cut(box(30,4.0,11,y=26.8,z=1.1))
 for x in[-14,-10,-6,-2,2,6,10,14]:frame=frame.union(box(2.0,1.8,11.2,x=x,y=26.1,z=1.0))
 for y in[-13.8,13.8]:frame=frame.cut(box(4.0,12.4,8.3,x=-26.6,y=y,z=4.8,r=.4))
 frame=frame.cut(box(4.0,9.0,1.1,x=26.8,y=16.0,z=-.1,r=.35))
 a.add('case-black-open-vented-frame',frame,'shell',black,refs,notes='Own exactdrawing/photos frame envelope, one sourceventedside. Tinywall/latchdepth estimated, no genericTypeA/B nativeCAD substituted.');shellParts.append('case-black-open-vented-frame')
 for i,(x,y)in enumerate([(-18,-22),(18,-22),(-18,22),(18,22)]):
  n='case-visible-boss-'+str(i);a.add(n,cyl(1.85,12.0,x,y,1.2).cut(cyl(.9,12.4,x,y,1.0)),'shell',black,['dimensions','photo-8']);shellParts.append(n)
 n='case-source-central-latch';latch=box(.7,9.0,7.0,x=-26.65,z=6.1,r=.3).union(box(.7,2.6,1.7,x=-26.65,z=4.4,r=.3));a.add(n,latch,'shell',black,['photo-6'],notes='Source-visible centralplasticlatch; nobutton, motion ordisassemblyfunction inferred.');shellParts.append(n)
 # One actual main board, sourcewhitefront/blackback; no second fictionalPCB.
 holes=[circle(x,y,1.6)for x in[-22,22]for y in[-22,22]]+[circle(x,y,.9)for x in[-18,18]for y in[-22,22]]
 a.pcb([50.6,50.6,1.0],[0,0,13.7],outline=rounded(50.6,50.6,2.8),holes=holes,labelSide='back',labelSize=[10,2.5],labelOffset=[.2,13.8],color='#202d25',notes='Exactlyonephysicaldouble-sidedPCB,whitefront/blackback fromsameSKU. Hiddenrouting/pottinginteriors/firmwareunknown; UNKNOWNunderupperrelay revealedbyinspection.');mainParts.append('pcb-main')
 from shapely.geometry import Polygon
 from shapely.ops import unary_union
 def region(x,y,w,h):return[[px+x,py+y]for px,py in rect(w,h)]
 def masks(extra):
  base=[Polygon(h).buffer(.02)for h in holes[:4]]+[Polygon(circle(x,y,2.05))for x in[-18,18]for y in[-22,22]];q=unary_union(base+[Polygon(h)for h in extra]);ps=list(q.geoms)if q.geom_type=='MultiPolygon'else[q];assert all(not p.interiors for p in ps);return[list(p.exterior.coords)[:-1]for p in ps]
 frontHoles=masks([region(19,0,7.0,40.0)])
 mainParts.append(a.photo('main-front-own-white-source',a.source_photo(7).name,rounded(50.2,50.2,2.8),[0,0,14.208],[8.55/800,0,400/800,0,8.55/800,1-402/800],['photo-7','dimensions'],holes=frontHoles,notes='Only own white frontPCB face and printedSTM32/M5labels, notanotherboard oractualfrontMCU. Actualfinitegeometry excludesbus/heads/holes;0.02mmsourcefaceclearance aroundphysicalholes, no supporttestbuffer. Sourcephotoalignmentapprox±0.8mm.'))
 backExtra=[region(19,0,6.2,39.0),region(.2,13.8,16.3,19.0),region(.2,-13.8,16.3,19.0),region(6.4,.2,7.5,7.5),region(-13.3,0,11.2,43.0),region(-23.5,13.8,7.0,12.6),region(-23.5,-13.8,7.0,12.6)]
 # Keep port-side strip explicitly untextured; source orange raised parts are not painted ontoPCB.
 backExtra=backExtra[:-2]
 backRegion=Polygon(rounded(50.2,50.2,2.8)).intersection(Polygon([[-20.1,-30],[30,-30],[30,30],[-20.1,30]]));backOutline=list(backRegion.exterior.coords)[:-1];backMasks=[h for h in masks(backExtra)if backRegion.contains(Polygon(h))]
 mainParts.append(a.photo('main-back-own-black-source',a.source_photo(8).name,backOutline,[0,0,13.192],[-8.6/800,0,406/800,0,8.6/800,.5],['photo-8','dimensions'],holes=backMasks,side='back',notes='OnlyactualbackPCBareas outsideknownraisedcomponents. Opaquephoto clipsactualfiniteholes, notalpha-only. Hiddenresinunderlay/routingnotfilledwithfictionaltraces.'))
 for i,(x,y)in enumerate([(-18,-22),(18,-22),(-18,22),(18,22)]):
  q=cyl(1.55,.4,x,y,14.2).cut(box(2.1,.35,.2,x=x,y=y,z=14.45)).cut(box(.35,2.1,.2,x=x,y=y,z=14.45));n='front-source-metal-head-'+str(i);a.add(n,q,'fastener','#b6bfba',['photo-7','dimensions']);mainParts.append(n)
 for i,(x,y)in enumerate([(-22,-22),(22,-22),(-22,22),(22,22)]):
  n='front-pcb-plated-ring-'+str(i);a.add(n,cyl(2.1,.08,x,y,14.2).cut(cyl(1.6,.2,x,y,14.15)),'contact','#a59852',['photo-7','dimensions'],notes='OwnvisibleplatedPCBmountingannulus, notanotherwasherorhiddenfastener.');mainParts.append(n)
 # Through-stack30male/30female; logicalnumbersnotlocalpin1certification.
 upper=box(5.5,38.5,2.0,x=19,z=14.2,r=.15);lower=box(5.5,38.5,10.0,x=19,z=3.2,r=.15);male=[];female=[]
 for row in range(2):
  for j in range(15):
   x=19+(row-.5)*2.54;y=(j-7)*2.54;male.append(box(.62,.62,3.5,x=x,y=y,z=16.2));lower=lower.cut(box(1.25,1.25,6.0,x=x,y=y,z=3.1,r=.1));female.append(box(.52,.52,3.5,x=x,y=y,z=8.6))
 for n,q,c in [('m5bus-male-carrier',upper,'#181d1a'),('m5bus-female-housing-30-openings',lower,'#181d1a'),('m5bus-male-contacts-30',compound(male),'#b1a06d'),('m5bus-female-contacts-30',compound(female),'#b1a06d')]:
  a.add(n,q,'contact'if'contacts'in n else'connector',c,['photo-7','photo-8','dimensions']);mainParts.append(n)
 # True source-visible MCU only onblackface; whitefrontSTM32 isprinting.
 n='stm32f030-visible-body';a.add(n,box(4.4,6.5,1.1,x=6.4,y=.2,z=12.1,r=.1),'ic','#202622',['official-docs','photo-8'],notes='OwnvisibleTSSOP20MCU sourcepose. No fabricatedpartmark/hiddenroutingorfrontsideMCU.');mainParts.append(n)
 leads=[]
 for side in[-1,1]:
  for j in range(10):leads.append(box(1.05,.3,.25,x=6.4+side*2.65,y=.2+(j-4.5)*.65,z=12.8))
 n='stm32f030-visible-metal-leads-20';a.add(n,compound(leads),'contact','#adb8b1',['photo-8']);mainParts.append(n)
 # Two relays lie ontheirside:bodyface15.6×18.3,depth10.2,not15.6high.
 for i,y in enumerate([13.8,-13.8]):
  n='relay-'+str(i)+'-sideways-body';parts=[n];a.add(n,box(15.6,18.3,10.2,x=.2,y=y,z=3.0,r=.2),'relay','#181e1a',['photo-8','relay-datasheet','dimensions'],notes='Ownsidewaysinstalledface15.6×18.3 anddepth10.2, vendorpackageaxisorder18.3×10.2×15.6. Productrating5A isnotliftedtopackagefamily16A.');relayGroups.append((n,parts))
 # Retainonlyown source printedink, not ablack plastic photograph or inventedfont.
 tex=a.crop('relay-upper-own-ink',8,[329,203,461,356],radiusMm=0,size=[15.2,17.8]);path=a.out/tex;im=Image.open(path).convert('RGBA');rgb=np.array(im);lum=cv2.cvtColor(rgb[:,:,:3],cv2.COLOR_RGB2GRAY);rgb[:,:,3]=np.where(lum>=70,255,0).astype('uint8');Image.fromarray(rgb).save(path,lossless=True);a.textures[-1]['alpha']='Sourcevisiblelightinkonly at luminance>=70;RGBuntouched, surroundingblackplastictransparent. Not anadhesivepaper orretypedrating.'
 a.derived.append(dict(id='relay-upper-source-printing',kind='label',texture=tex,geometry=dict(sizeMm=[15.2,17.8],centerMm=[.2,13.8,2.98],rotation=[0,math.pi,0]),basis='image-measurement',sourceIds=['photo-8','relay-datasheet'],notes='Sourceprintedpackageinkonly. Package16Aprint doesnotoverrideofficialM124moduleAC250V5A. Transparentdecalimplementationdoesnotassertpaperadhesive.'));relayGroups[0][1].append('relay-upper-source-printing')
 n='source-black-potting-visible-envelope';a.add(n,box(11.0,42.5,6.0,x=-13.3,z=7.2,r=.8),'potting','#151c18',['photo-8'],notes='Onlyknownblackpottingvisibleenvelope. Wrinkledepth/hiddenparts/routingunknown; no brightness-derivedfakeinternalPCB orinventedcomponentcount.');pottingParts=[n]
 # Own2sourceoutputmouths, roundrearcollarsandbentmetalpins, neverGrove.
 for i,y in enumerate([-13.8,13.8]):
  pfx='loadport-'+str(i);q=box(6.4,11.6,7.4,x=-23.8,y=y,z=5.5,r=.2).cut(box(5.2,9.5,6.0,x=-24.7,y=y,z=6.4,r=.15));a.add(pfx+'-orange-open-mouth',q,'connector','#d58b35',['photo-6','photo-8','official-docs'],notes='Ownshared2pinmouth withclosedtop/floor, sourcevisiblepinsbenddown. Exactvendor/key/fitunknown, notGrove/QwiicorACmodulepowerinput.');mainParts.append(pfx+'-orange-open-mouth')
  rear=[];pins=[]
  for sy in[-1,1]:
   yy=y+sy*1.98;rear.append(xbore(1.4,.6,-22.7,yy,11.4).cut(xbore(.65,.9,-22.8,yy,11.4)));q=box(.65,.65,2.6,x=-24.1,y=yy,z=8.8).union(box(2.8,.65,.65,x=-22.9,y=yy,z=11.0));pins.append(q)
  a.add(pfx+'-round-rear-collars',compound(rear),'connector','#d58b35',['photo-6']);mainParts.append(pfx+'-round-rear-collars')
  a.add(pfx+'-visible-bent-contacts-two',compound(pins),'contact','#b7bbaa',['photo-6']);mainParts.append(pfx+'-visible-bent-contacts-two')
  a.add(pfx+'-source-white-under-tab',box(.8,2.9,.9,x=-26.6,y=y,z=4.6,r=.15),'source-visible-inset','#dbe2da',['photo-6']);mainParts.append(pfx+'-source-white-under-tab')
 # Sourceprintedwhitepaper onactualbus-sidewall, independentofmetal/glassshell.
 paper=a.paper('side-own-2relay-paper',4,[293,417,626,531],[29.6,10.1],[27.012,-5.2,6.0],rotation=[0,math.pi/2,math.pi/2],radiusMm=.5,notes='Ownwhitepaper2-Relayonly; independentofblackmoldedshell andvariants. Estimated29.6×10.1mm/offset,0.012mmrenderclearanceoutsidecase includedinactualbounds, notmanufacturingpaperthickness.');shellParts.append(paper)
 # Two functionalincludedterminalmates, separateparkedresources,2screws/2wiremouthseach.
 for i,y in enumerate([-12,12]):
  pfx='included-terminal-'+str(i);parts=[];x=36;z=1.0
  # OwnM124SOURCE0: rearhighscrewbank/frontlowstep/ONEcentralbrace per2Pmate.
  q=box(9.6,5.8,3.6,x=x,y=y-2.1,z=z,r=.45).union(box(9.6,4.2,7.2,x=x,y=y+2.9,z=z,r=.45))
  rib=cq.Workplane('YZ').polyline([(y+.8,z+3.6),(y+.8,z+6.4),(y-2.7,z+3.6)]).close().extrude(1.2).translate((x-.6,0,0));q=q.union(rib)
  for sx in[-1,1]:
   xx=x+sx*1.98;q=q.cut(ybore(1.2,6.2,xx,y-5.1,z+1.75)).cut(cyl(1.3,3,xx,y+2.5,z+5.3))
  n=pfx+'-orange-functional-housing';a.add(n,q,'connector','#d58b35',['photo-0','official-docs'],notes='OwnM124SOURCE0visible rearhighscrewbank/frontlowstep/ONEcentralslopebrace and2actualroundwiremouths. StablepartID, onlyownsourceused. HT/VHvendor/key/internalclamp/oppositematinginterface/pin1unknown, parkednotinstalled.');parts.append(n)
  rear=[];screws=[]
  for sx in[-1,1]:
   xx=x+sx*1.98;rear.append(ybore(1.16,.25,xx,y+.85,z+1.75));q=cyl(1.1,.65,xx,y+2.5,z+5.6).cut(box(1.65,.3,.3,x=xx,y=y+2.5,z=z+6)).cut(box(.3,1.65,.3,x=xx,y=y+2.5,z=z+6));screws.append(q)
  a.add(pfx+'-dark-wirewell-rears',compound(rear),'connector','#28322a',['photo-0'],notes='Onlydarksource-visiblewellclosureestimate; hiddenmetalclampnotinvented.');parts.append(pfx+'-dark-wirewell-rears')
  a.add(pfx+'-source-visible-top-screws-two',compound(screws),'fastener','#b1bbb4',['photo-0'],notes='OwnSOURCE0backhighrowmetalheads/crossslots, depthestimated; nothiddenclamp/certifiedmating.');parts.append(pfx+'-source-visible-top-screws-two');resources.append((pfx,parts))
 a.anchors=[dict(id='m5bus-stack',type='M5-Bus-30',centerMm=[19,0,19.7],rotation=[0,0,0],allowConnections=False,pinOrderStatus='Logicaltableknown,physical3Dlocalpin1/mirror/hostmappingunverified',sourceIds=['official-docs','dimensions','photo-7','photo-8'])]+[dict(id='load-output-'+str(i),type='HT3.96-2P-relay-contact',centerMm=[-27,y,10],rotation=[0,-math.pi/2,0],allowConnections=False,pinOrderStatus='Isolated2wirecontactdomain,localpin1/vendor/matingunverified; notGrove/Qwiic/powerinput',sourceIds=['official-docs','photo-6'])for i,y in enumerate([-13.8,13.8])]+[dict(id='included-terminal-'+str(i),type='HT3.96-2P-functional-mate',centerMm=[36,y-5,4],rotation=[math.pi/2,0,0],allowConnections=False,pinOrderStatus='Ownincludedresource;HT/VHfamilydisagreement/internalclamp/oppositematingface/pin1unknown',sourceIds=['official-docs','photo-0'])for i,y in enumerate([-12,12])]
 groups=[group('case-inspection',shellParts,[0,0,22],refs,'Caseandpaperestimateinspectiongroup, notcertifiedmanufacturingdisassembly.'),group('mainboard-inspection',mainParts,[0,0,5],refs,'Oneactualdouble-sidedmainboard andfixedvisibleelectronics.'),group('potting-inspection',pottingParts,[0,0,-16],['photo-8'],'Sourcepottingenvelopeonly; wrinkles/hiddenroutingunknown.')]+[group(n+'-inspection',parts,[0,0,-22-10*i],['photo-8'],'Sidewaysrelaybody+ownink inspection, noactualdisassemblymotioncertification.')for i,(n,parts)in enumerate(relayGroups)]+[group(n+'-inspection',parts,[5,0,3],['photo-0'],'Independentincludedfunctionalresource, keptvisible, nofit/pin1certification.')for n,parts in resources]
 report=a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['provenance'].update(cadStatus='OwnM124drawing/photo-generatedgeometry. NoexactnativeCADacceptedfromactualcomplete1002entryhardwaretree.',sourceLicense='Generatedgeometryinproject; manufacturerphotos/PDFretainpublisher rights, not relicensedprojectMIT.',reproducer=dict(file='tools/rebuild-m124-2relay.py',sha256=sha(__file__),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(R/'tools/accessory_expansion_asset.py')));m['sourceReconstruction']=dict(manufacturerCAD=False,mainBoardCount=1,relayCount=2,relayPose='sideways15.6×18.3face/10.2depth',guestExecution=False,physicalMating=False,hiddenRouting='UNKNOWN, do notinferinsidepotting');m['presentation']['focusTargets']=[dict(id='unknown',label='主板 UNKNOWN · 展开查看',partId='pcb-main-unknown-back'),dict(id='output-mouth',label='负载接点 · 禁连',partId='loadport-0-orange-open-mouth'),dict(id='included-terminals',label='随附双接线端子',partId='included-terminal-0-orange-functional-housing')];m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,mainProductModeled='Own-sourceboundedvisiblemainmodule',includedFunctionalResources=[dict(item='M124mainmodule',packageQuantity=1,modeledQuantity=1,hiddenDetail='Hiddenrouting/pottingwrinkles/runtimeunknown'),dict(item='HT3.96-2Pfunctionalterminalmates',packageQuantity=2,modeledQuantity=2,hiddenDetail='OwnSOURCE0rearhigh/frontlowstep/ONEcentralbrace/roundwiremouths/backrowcrossheadsscrews;HT/VHidentity/vendor/pin1/internalclamp/matingunknown, parkedseparately')],controllerIncluded=False,noBehaviorImplemented=True);m['dimensionsScope']='Official54×54×19.7appliesmainmodule.0.012mmwallpaperclearance reportedinactualbounds.2functionalterminalmatesparkedbeside; completeresourcesceneboundsreportedseparately.';write(path,m);report.update(modelSha256=sha(path),generatedSolids=len(a.parts),sourceBoundedOnly=True);write(a.out/'geometry-stage.json',report);return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Useemptyoutput';print(json.dumps(build(args.output),ensure_ascii=False))
