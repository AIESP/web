#!/usr/bin/env python3
"""Own A024-D three-view 1.5 A appearance; independently normalized display units."""
from pathlib import Path
import argparse,json,math,cadquery as cq,numpy as np,cv2
from PIL import Image
from accessory_expansion_asset import box,cyl,group
from psu_display_asset_20261130 import DisplayAsset,wire
ID='m5stack-psu-uk-a024-d'
def along_y(r,d,x,y,z):return cyl(r,d).rotate((0,0,0),(1,0,0),-90).translate((x,y,z))
def build(output):
 a=DisplayAsset(ID,output);body=['photo-0','photo-2'];end=['photo-1'];outer=box(68,100,34,z=-17,r=12);inner=box(64,96,30,z=-15,r=10);shell=outer.cut(inner);lower=shell.intersect(box(90,120,17,z=-17));upper=shell.intersect(box(90,120,17,z=0))
 # Only shallow visible grip envelopes. No inferred through-vents or exact count.
 for y in [-35,-27,-19,-11,-3,5,13,21,29,37]:
  for x in [-25,25]:
   upper=upper.cut(box(16,.7,1,x=x,y=y,z=16.4,r=.2));lower=lower.cut(box(16,.7,1,x=x,y=y,z=-17.4,r=.2))
 lower=lower.cut(along_y(3.5,5,0,-53,0))
 a.add('case-lower-own-uk-visible-envelope',lower,'shell','#202923',body,notes='Ownretailerphotos0/2 independentlyestimated68:100:34displayenvelope. NOToldregionalgallerybodyratio. Plan-roundedoutline/shallowgrips only; exactbevelcrosssection/wall/hiddenseam/latchunknown.')
 a.add('case-upper-own-uk-visible-envelope',upper,'shell','#202923',body,notes='Ownrearphoto2visiblegripbands, provisionalcount/depth only. Full-axisroundingandhiddenmechanics unmodeled; no metric dimensions or manufacturing fit.')
 a.unknown_board([55,80,1],[0,0,0],[20,5])
 # Own subtle rectangular moulding; no button or electronics role inferred.
 for i,(sx,sy,x,y)in enumerate([(20,.45,0,-29),(20,.45,0,-9),(.45,20,-10,-19),(.45,20,10,-19)]):a.add('own-rear-moulding-outline-'+str(i),box(sx,sy,.15,x=x,y=y,z=17.005),'source-visible-component','#131e17',['photo-2'],notes='Ownvisibleunmarkedrectangleedge only, no interactivefunction or unseenprinting inferred.')
 a.paper_quad('own-visible-black-nameplate',0,[[966,628],[955,748],[763,680],[744,545]],[28,44],[0,-26,-17.015],rotation=[math.pi,0,0])
 # The source corner is occluded by a bright pin/background. Clip that actual
 # corner in source pixels; do not shrink the whole texture or invent printing.
 texture=a.textures[-1];path=a.out/texture['file'];rgba=np.array(Image.open(path).convert('RGBA'));before=rgba[:,:,:3].copy();source=np.zeros(np.array(Image.open(a.source_photo(0))).shape[:2],dtype='uint8');boundary=[[966,628],[949,731],[943,735],[763,680],[744,545]];cv2.fillPoly(source,[np.array(boundary,dtype='int32')],255);rgba[:,:,3]=cv2.warpPerspective(source,np.array(texture['homographySourceToTexture']),(rgba.shape[1],rgba.shape[0]),flags=cv2.INTER_LINEAR);Image.fromarray(rgba).save(path,lossless=True,exact=True);assert np.array_equal(np.array(Image.open(path).convert('RGBA'))[:,:,:3],before);texture['sourceVisibleBoundaryXY']=boundary;texture['alpha']='Ownvisibleblacknameplateboundary; onlyactualoccludedcorner clipped. RectifiedsourceRGBbyte-preserved, no wholeimage scaling or generatedprinting.'
 a.derived[-1]['notes']='Ownvisibleblackprintednameplatepatch boundedbyitsownsourcequadrilateral. Originalblackbackground/whiteglyphs retained, notwhitepaper or generatedtext. Material/adhesive/hiddenoccludedlabelarea unknown; observedapprovalsymbols arenotcertification.'
 # UK cap is shown attached in both own views; inspection motion is not proof of removability.
 cap=[]
 def cap_add(name,q,role,color,**kw):a.add(name,q,role,color,body,**kw);cap.append(name)
 cap_add('own-attached-uk-cap-flange',box(54,50,5,y=25,z=-22,r=5),'connector','#142019',notes='Ownphotographedbacksidecapcoverpose. Relativeattachment estimatedonly; no verifiedmechanicalmate, detachability or lockingdepth.')
 cap_add('own-attached-uk-cap-raised-body',box(43,37,17,y=25,z=-39,r=5),'connector','#142019',notes='OwnvisibleUKcapraisedbody, estimatedrelativeenvelope; no internalfuse/earth/contact/insulation construction claim.')
 for j,x in enumerate([-15,15]):
  cap_add('own-uk-visible-black-pin-base-'+str(j),box(7,7,12,x=x,y=12,z=-51,r=.7),'connector','#101a14',notes='Ownblackvisibleouterpinsleeve, no standardinsulationlength/role inferred.')
  q=box(7,7,9,x=x,y=12,z=-60,r=1.0)
  cap_add('own-uk-visible-silver-pin-end-'+str(j),q,'source-visible-contact','#b8c3b8',material=dict(metalness=.85,roughness=.35),notes='Owntwo visiblesilverends only; normalizedshape, no verifiedBS1363dimensions/pinroles/ACconductivepath.')
 cap_add('own-uk-visible-third-black-post',box(8,7,29,y=37,z=-68,r=.7),'source-visible-component','#101a14',notes='Thirdpost isblackinownphoto, notsilvergenericgroundpin. Itscomposition/electricalrole/standard/fit unknown.')
 # Included black output cord; source transport, polarity and length remain unknown.
 a.add('own-output-strain-core',along_y(3.3,14,0,-64,0),'included-functional-resource','#121d16',body)
 for i in range(6):a.add('own-output-strain-ring-'+str(i),along_y(5.3-i*.25,1.2,0,-52.4-2*i,0),'included-functional-resource','#121d16',body,notes='Ownvisibleflexrelief exterior only, normalizeddepth/ribs not physicalstrainrating.')
 coilStart=(-2+40*math.cos(2*math.pi*.61),-115+22*math.sin(2*math.pi*.61),-5);coilEnd=(-2+40*math.cos(2*math.pi*3.46),-115+22*math.sin(2*math.pi*3.46),1)
 a.add('own-attached-output-cord',wire([(0,-64,0),(-22,-75,-2),(-44,-95,-4),coilStart],1.8),'included-functional-resource','#101a14',body,notes='Ownblacklead exterior inestimatedinspectionpose; no conductorcount/polarity/actualleadlength. No oldredtail inherited.')
 points=[]
 for i in range(145):
  t=2*math.pi*(.61+2.85*i/144);points.append((-2+40*math.cos(t),-115+22*math.sin(t),-5+6*i/144))
 a.add('own-output-cord-coil',wire(points,1.8),'included-functional-resource','#101a14',body,notes='Sourcebundledcord only; loopcount/pose provisional, no physicalwirelength. Disposableties intentionallyexcluded.')
 a.add('own-source-visible-black-tail',wire([coilEnd,(24,-139,1),(39,-137,0),(40,-143,0)],1.8),'included-functional-resource','#101a14',body)
 a.add('own-output-heatshrink-envelope',box(11,8,7,x=40,y=-146,z=-3.5,r=1.2),'included-functional-resource','#111b15',end,notes='Ownsource1blackrearheatshrink envelope; hiddenconductors/internaltermination unknown.')
 # Own XT30U-F close-up: two real open metal-lined mouths, not generic port routing.
 left=cq.Workplane('XZ').center(-3.8,0).circle(3.5).extrude(10).translate((40,-150,0));right=cq.Workplane('XZ').rect(7,7).extrude(10).edges('|Y').fillet(.8).translate((43.8,-150,0));q=left.union(right).union(box(2,10,5,x=40,y=-155,z=-3.5))
 for x in [36.2,43.8]:q=q.cut(along_y(2.4,12,x,-161,0))
 a.add('own-xt30uf-two-mouth-housing',q,'connector','#e2b12b',end,notes='Ownsource1twobarrel/keyedouterface approximatedin displayunits. SourcehasXT30U-Fmoulding; exactstandardCAD/spacing/fit/polarityunknown.')
 flange=cq.Workplane('XZ').rect(16,9).extrude(2).edges('|Y').fillet(.7).translate((40,-148,0))
 a.add('own-xt30uf-rear-flange',flange,'connector','#e2b12b',end,notes='Ownvisiblebackflange approximate, unmodeledmouldedtext/notches/deeptermination details.')
 for j,x in enumerate([36.2,43.8]):
  lip=along_y(2.35,6.3,x,-159.8,0).cut(along_y(1.85,6.5,x,-159.9,0));a.add('own-xt30uf-visible-metal-lining-'+str(j),lip,'source-visible-contact','#b9a55c',end,material=dict(metalness=.85,roughness=.35),notes='Onlyownvisibleannularmetallining. Hiddencontactspring/termination/depth estimated; no approvedmating or currentbudget.')
  a.add('own-xt30uf-unknown-depth-backing-'+str(j),along_y(2.35,.4,x,-152,0),'connector-interior','#594821',end,notes='Estimatedviewingcavitybacking, not reconstructedrealcontactfloor/spring/polarity.')
 a.anchors.extend([dict(id='regional-ac',type='UK-shape-roles-unknown',centerMm=[0,25,-60],allowConnections=False,sourceIds=body,pinOrderStatus='Uncalibrateddisplayonly, role/standard/pinorder/fitunknown'),dict(id='dc-end',type='XT30U-F-own-photo-shape',centerMm=[40,-160,0],allowConnections=False,sourceIds=end,pinOrderStatus='Ownmouthsvisiblebutpolarity/contactmate/physicalscaleunverified')])
 return a.finish_display([group('top-cover-inspection',['case-upper-own-uk-visible-envelope']+['own-rear-moulding-outline-'+str(i)for i in range(4)],[-75,0,55],body,'Estimatedviewingseparation, not actualdisassembly.'),group('uk-cap-inspection',cap,[90,0,-25],body,'Onlyinspectionseparation; sourcecapappearsattached, detachability/matingnotestablished.')],dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='A024-Downretailerbodyvisibleexterior',packageQuantity=1,modeledQuantity=1),dict(item='ownphotographedattachedUKcapexterior',packageQuantity=1,modeledQuantity=1),dict(item='integralblackoutputcordandXT30U-Fvisibleexterior',packageQuantity=1,modeledQuantity=1)],unmodeled=['Actualbody/lead/plug/connectorphysicaldimensions, unverifiedbevelcrosssection/wall/latch/fit','HiddenPCB/components/ACcontactroute/standard/safetyapproval','Exactcordlength/hiddenconductors/polarity/deepcontactspringanddeliveredrevision'],guestBehavior=False),[dict(id='unknown',label='内部 UNKNOWN · 仅展示',partId='pcb-main-unknown-front')])
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir()),'Useemptydirectory';print(json.dumps(build(a.output),ensure_ascii=False))
