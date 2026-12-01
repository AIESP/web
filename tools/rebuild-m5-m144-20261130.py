#!/usr/bin/env python3
"""Own M144 revision/photo bounded visual model; no borrowed AudioPlayer CAD."""
from pathlib import Path
import argparse,json,math
import cadquery as cq
import cv2,numpy as np
from PIL import Image,ImageDraw
from shapely.geometry import box as polygon_box,Point,Polygon
from accessory_expansion_asset import ROOT,box,cyl,circle,group,write,sha
from generated_accessory_surfaces import GeneratedSurfaceAsset
ID='m5stack-audio-module-m144';gray='#656b68';black='#151917';metal='#a7aaa5'
def poly(points,d,z=0):return cq.Workplane('XY').polyline(points).close().extrude(d).translate((0,0,z))
def axis_cyl(r,d,c,axis='y'):
 q=cyl(r,d)
 if axis=='y':q=q.rotate((0,0,0),(1,0,0),-90)
 if axis=='x':q=q.rotate((0,0,0),(0,1,0),90)
 return q.translate(tuple(c))
def add(a,name,q,role,color,refs,notes,**extra):a.add(name,q,role,color,refs,notes=notes,**extra);return name
def surface(a,name,texture,outline,center,uv,refs,holes=None,side='front',rotation=(0,0,0)):
 a.photo_surface(name,texture,outline,center,uv,refs,holes=holes,side=side,rotation=rotation,notes='Finite own M144 photographed face on its actual supported carrier. Photo registration/depth estimated; excluded raised components/holes are not flattened into PCB artwork.');return name
def regions(a,name,tex,items,center,uv,refs,side='front'):
 result=[]
 for i,item in enumerate(items):
  for j,q in enumerate([item]if item.geom_type=='Polygon'else item.geoms):
   if q.area>.03:result.append(surface(a,f'{name}-{i}-{j}',tex,[list(x)for x in list(q.exterior.coords)[:-1]],center,uv,refs,holes=[[list(x)for x in list(r.coords)[:-1]]for r in q.interiors],side=side))
 return result
def warp(a,name,n,quad,size,flip=False,target=None):
 im=np.array(Image.open(a.source_photo(n)).convert('RGBA'));quad=np.array(quad,dtype='float32');target=np.array(target or[[0,0],[511,0],[511,511],[0,511]],dtype='float32');H=cv2.getPerspectiveTransform(quad,target)
 if flip:H=np.array([[-1,0,511],[0,1,0],[0,0,1]])@H
 out=cv2.warpPerspective(im,H,(512,512),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));Image.fromarray(out).save(a.out/(name+'.webp'),lossless=True);a.textures.append(dict(file=name+'.webp',sourceId='photo-'+str(n),sourceQuadPx=quad.tolist(),homographySourceToTexture=H.tolist(),physicalSizeMm=size,flipHorizontal=flip,method='Own visible face projective registration. Source controlpoint uncertainty at least1.5px; placement/height estimated.'));return name+'.webp'
def head(a,name,center):
 r,d,hr,pocket=1.65,.7,.60,.27;q=cyl(r,d).cut(poly(circle(0,0,hr,6),pocket+.02,d-pocket)).translate(tuple(center));out=[add(a,name+'-body',q,'fastener',metal,['photo-1'],'Own visible gray metal head and hex-like shallow center only;3.3diameter/.7depth/.27pocket estimates. No screw standard, shaft, thread or mechanical fit inferred.',material={'metalness':.55,'roughness':.48})];tex=a.crop(name+'-source',1,[295,248,328,281],size=[3.3,3.3]);uv=[1/3.3,0,.5,0,1/3.3,.5];out.append(surface(a,name+'-cap',tex,circle(0,0,r-.035),[center[0],center[1],center[2]+d+.006],uv,['photo-1'],holes=[circle(0,0,hr+.04,6)]));out.append(surface(a,name+'-floor',tex,circle(0,0,hr-.035,6),[center[0],center[1],center[2]+d-pocket+.006],uv,['photo-1']));return out
def unknown(path):
 g={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001']};im=Image.new('RGBA',(424,90),(0,0,0,0));d=ImageDraw.Draw(im)
 for n,ch in enumerate('UNKNOWN'):
  for y,row in enumerate(g[ch]):
   for x,v in enumerate(row):
    if v=='1':d.rectangle([4+n*60+x*10,10+y*10,13+n*60+x*10,19+y*10],fill='white')
 im.save(path)
def build(output):
 a=GeneratedSurfaceAsset(ID,output);frame=[];board=[];rear=[];refs=['dimensions','photo-1','photo-9','photo-5','photo-6','photo-7','photo-8'];holes=[(x,y)for x in[-22,22]for y in[-22,22]]
 case=box(54,54,6.6,r=5).cut(box(51,51,7.2,z=-.3,r=3.5))
 # Own photos expose the golden PCB bore annuli. No full-height gray boss is invented beneath them.
 for x,y in holes:case=case.cut(cyl(1.5,7.2,x=x,y=y,z=-.3))
 for y in[-10,10]:case=case.cut(axis_cyl(2.60,4,[-28,y,4.3],'x')).cut(box(4,5.2,3,x=-26.5,y=y,z=4.3))
 # Four own -Y vent slots; +Y oval is filled/recessed by the separately supported white part.
 for x in[-6,-2,2,6]:
  slot=box(1.3,4,1.7,x=x,y=-26.5,z=2.35)
  for z in[2.35,4.05]:slot=slot.union(axis_cyl(.65,4,[x,-28,z]))
  case=case.cut(slot)
 oval=box(14.7,4,2.8,x=0,y=26.5,z=1.8)
 for x in[-7.35,7.35]:oval=oval.union(axis_cyl(1.4,4,[x,24.5,3.2]))
 case=case.cut(oval).cut(axis_cyl(.6,4,[-13.2,24.5,5.55])).cut(box(1.2,4,1.2,x=-13.2,y=26.5,z=5.55))
 case=case.cut(box(4,7,.75,x=26.5,y=-15,z=-.1,r=.3))
 frame.append(add(a,'m144-open-frame',case,'shell',gray,refs,'Own54square/R5/6.6 open frame around own PCB official44grid/Phi3 bores, two20spaced jack cutouts atZ4.3. Four-Y rounded slots, +Y recessed filled oval/top U notch and label-side bottom notch are ownphoto/dimension bounded estimates, not generic13.2 module or connector-fit CAD. Wall1.5/slot sizes/innerheads/ears estimated.'))
 earTexture=a.crop('rear-ear-own-black-center',9,[300,257,314,271],size=[1.1,1.1])
 for x in[-18,18]:
  for y in[-22,22]:
   name=f'rear-ear-{x}-{y}';ear=cyl(2.1,.8,x=x,y=y,z=5.8).union(box(4.2,3.5,.8,x=x,y=y+(1.75 if y>0 else-1.75),z=5.8)).cut(cyl(.62,.32,x=x,y=y,z=5.78));frame.append(add(a,name,ear,'shell',gray,['photo-9','photo-4'],'Own gray plastic rear ear and black central impression, not an additional inferred metal screwhead. .8seat/.62pocket estimates, insert/thread/hidden mounting unknown.'));frame.append(surface(a,name+'-black-floor',earTexture,circle(0,0,.52),[x,y,6.085],[1/1.1,0,.5,0,1/1.1,.5],['photo-9'],side='back'))
 # Separate visible opaque white rail. Its exact material/light path/hidden LED placement is unknown.
 strip=box(35,2.1,1.5,x=0,y=23.8,z=5.1,r=.25);tongue=box(14.7,1.4,2.8,x=0,y=26.0,z=1.8)
 for x in[-7.35,7.35]:tongue=tongue.union(axis_cyl(1.4,1.4,[x,25.3,3.2]))
 strip=strip.union(box(16.5,2.4,1.0,x=0,y=24.9,z=4.6)).union(tongue)
 rear.append(add(a,'visible-white-internal-strip',strip,'component','#d5d7cd',['photo-9','photo-4','photo-7'],'Own visible opaque white rail with filled recessed oval face, estimated L support connects them. Exact hidden profile/material/RGB light path unknown; three WS2812C are documented but their hidden locations/chain index are not invented. This part is not a shell and does not follow shell color.'))
 pcb=box(50.4,50.4,1.0,z=6.6,r=2.7)
 for x,y in holes:pcb=pcb.cut(cyl(1.52,1.4,x=x,y=y,z=6.4))
 board.append(add(a,'m144-main-pcb-carrier',pcb,'pcb','#202521',['photo-1','photo-9','dimensions'],'Own visible PCB carrier50.4square ×1.0estimated thickness from source6.6seat/7.6top. Hidden board outline/layers/layout/mounting unknown. Drawing two-can component layout is deliberately not used for own one-can b0.5 photos.'))
 edge=256-22*512/50.4;target=[[edge,edge],[511-edge,edge],[511-edge,511-edge],[edge,511-edge]];front=warp(a,'front-pcb-own',1,[[269,267],[741,267],[741,736],[269,736]],[50.4,50.4],target=target);back=warp(a,'rear-pcb-own',9,[[265,265],[729,265],[731,726],[266,726]],[50.4,50.4],True,target);uv=[1/50.4,0,.5,0,1/50.4,.5]
 frontRegions=[polygon_box(-24.1,-18.7,14.2,18.7),polygon_box(-14.8,18.7,14.2,24.1),polygon_box(-14.8,-24.1,14.2,-18.7)]
 board+=regions(a,'front-pcb-own',front,frontRegions,[0,0,7.615],uv,['photo-1'])
 for x,y in holes:
  for side,tex,z,refs in[('front',front,7.615,['photo-1']),('back',back,6.585,['photo-9'])]:board.append(surface(a,f'{side}-pcb-bore-annulus-{x}-{y}',tex,circle(x,y,2.13),[0,0,z],uv,refs,holes=[circle(x,y,1.57)],side=side))
 board.append(add(a,'mbus-male-body',box(5.08,38.1,2.0,x=18.87,y=0,z=7.6),'component',black,['photo-1','photo-6','dimensions'],'Own2x15 male bank;2.54nominal pitch/13.1drawing tip. XY/body depth estimates, no local pin1, signal mapping or calibrated mating.'))
 for col,x in enumerate([17.6,20.14]):
  for n in range(15):board.append(add(a,f'mbus-male-{col}-{n}',box(.6,.6,3.5,x=x,y=-17.78+n*2.54,z=9.6),'component',metal,['photo-1','photo-6'],'One visible male tip, no inferred physical signal number.',material={'metalness':.7,'roughness':.35}))
 socket=box(5.08,38.1,6.1,x=18.87,y=0,z=.5)
 for col,x in enumerate([17.6,20.14]):
  for n in range(15):socket=socket.cut(box(1.15,1.15,4.8,x=x,y=-17.78+n*2.54,z=.3))
 rear.append(add(a,'mbus-female-body',socket,'component',black,['photo-9','photo-4'],'Own opposite30 female wells, body.5..6.6/well floor5.1 estimated. Physical spring/contact depth/local pin1 unknown.'))
 for col,x in enumerate([17.6,20.14]):
  for n in range(15):rear.append(add(a,f'mbus-female-{col}-{n}',box(.75,.75,.15,x=x,y=-17.78+n*2.54,z=4.95),'component',metal,['photo-9'],'Individual recessed contact face touches own wellfloor5.1. No insertion/electrical approval.',material={'metalness':.6,'roughness':.4}))
 # Both schematic PJ-342B. Functional TRS/TRRS names do not specify spring count.
 for index,y in enumerate([10,-10]):
  body=box(11.8,7.8,5.2,x=-19.5,y=y,z=1.4).union(axis_cyl(2.45,1.7,[-27.0,y,4.3],'x'));body=body.cut(axis_cyl(1.75,7.2,[-27.2,y,4.3],'x'))
  name=f'audio-jack-{index}-body';rear.append(add(a,name,body,'component',black,['photo-9','photo-8','dimensions','pdf-0'],'Own visible PJ-342B envelope and nominal3.5mm open mouth. Body11.8x7.8x5.2/collar2.45radius/7deep cavity estimates, not calibrated contact/insertion/CAD. Both schematic parts PJ-342B; declared TRS mic /TRRS headset use does not imply physical3/4 spring count.'))
  # Own photo shows yellow/gold rear tabs, keep finite bounded envelopes without conductivity/pin claims.
  for k,dy in enumerate([-1.7,1.7]):rear.append(add(a,f'audio-jack-{index}-visible-yellow-{k}',box(.8,2.6,2.6,x=-25.45,y=y+dy,z=1.25).cut(axis_cyl(1.75,7.2,[-27.2,y,4.3],'x')),'component','#cabd4c',['photo-9','photo-4'],'Own visible yellow rear-tab envelope only, with the actual open bore excluded so no invented internal gold contacts obstruct it. Number, hidden conductor/springs and actual signal allocation not established; no contact claim.'))
 # Finite rear PCB regions exclude every raised carrier, white rail, ears, header and unknown underjack.
 packageSpecs=[('visible-ic-left',6.1,2.7,5.7,6.4,.95),('visible-ic-main',-1.9,-7.0,5.0,5.0,.9),('visible-ic-near-jacks',-17.4,-2.0,4.8,2.5,.9),('visible-ic-small',-4.2,-1.2,2.2,2.7,.7),('visible-yellow-0',-7.1,-9.9,3.0,3.0,1.8),('visible-yellow-1',-7.2,-13.3,3.0,2.8,1.8)]
 capcenter=[-8.1,11.0];capr=3.45;capdepth=4.7
 rear.append(add(a,'visible-single-can',cyl(capr,capdepth,x=capcenter[0],y=capcenter[1],z=6.6-capdepth),'component','#9ca59b',['photo-9','photo-4'],'Single own source can visible on b0.5 board, not the two unannotated cans in dimensions artwork. Diameter6.9/depth4.7 estimated; printing220/6.3V/RVT retained as appearance, electrical capacitance/rating not inferred from photo code.',material={'metalness':.35,'roughness':.5}));rear.append(surface(a,'visible-single-can-own-face',back,circle(*capcenter,capr-.08),[0,0,6.6-capdepth-.015],uv,['photo-9'],side='back'))
 exclusions=[polygon_box(-25.25,5.7,-12.9,14.3),polygon_box(-25.25,-14.3,-12.9,-5.7),Point(*capcenter).buffer(capr+.25,quad_segs=32),polygon_box(-17.8,22.4,17.8,25.3)]
 for name,x,y,w,h,d in packageSpecs:
  color='#bbac42'if'visible-yellow'in name else black;rear.append(add(a,name,box(w,h,d,x=x,y=y,z=6.6-d,r=.08),'component',color,['photo-9','photo-4'],'Own visible package envelope and own finite printed face. XY/heights bounded photo estimates; physical chip identity/lead count/internal connections not assigned from shape alone.'));rear+=regions(a,name+'-own-face',back,[polygon_box(x-w/2+.04,y-h/2+.04,x+w/2-.04,y+h/2-.04)],[0,0,6.6-d-.015],uv,['photo-9'],side='back');exclusions.append(polygon_box(x-w/2-.2,y-h/2-.2,x+w/2+.2,y+h/2+.2))
 # Visible mechanical A/B selector, distinct from the hidden electronic CTIA/OMTP mux.
 switch=box(7.0,3.4,1.6,x=8.9,y=-8.8,z=5.0,r=.15).cut(box(4.2,1.6,.55,x=8.9,y=-8.8,z=4.9));rear.append(add(a,'i2s-ab-selector-body',switch,'component',black,['photo-9','photo-4','i2s-switch-diagram'],'Own visible A/B I2S clock selector envelope, estimated7x3.4x1.6 and real lower recess. Actual setting/poles/contact mapping unknown; no guest switch state. CTIA/OMTP mic/GND mux is a separate electrical function.'));rear.append(add(a,'i2s-ab-selector-tab',box(2.0,1.2,.55,x=8.0,y=-8.8,z=4.9),'component','#d9dcd3',['photo-9'],'Own pale selector tab in real shallow recess, its top5.45touches body floor5.45, not floating. Actual switch A/B setting not inferred from this estimated tab position.'));exclusions.append(polygon_box(5.0,-11.0,12.8,-6.6))
 backregion=polygon_box(-24.0,-24.0,14.1,24.0)
 for q in exclusions:backregion=backregion.difference(q)
 for x,y in holes:backregion=backregion.difference(Point(x,y).buffer(1.65,quad_segs=24))
 for x in[-18,18]:
  for y in[-22,22]:backregion=backregion.difference(Point(x,y).buffer(2.3,quad_segs=24))
 board+=regions(a,'rear-pcb-own',back,[backregion],[0,0,6.585],uv,['photo-9'],side='back')
 for x in[-18,18]:
  for y in[-22,22]:board+=head(a,f'front-visible-head-{x}-{y}',[x,y,7.6])
 frame.append(a.paper('audio-side-paper',6,[397,521,753,572],[28.0,4.1],[27.015,5.1,3.2],rotation=[math.pi/2,math.pi/2,0],radiusMm=.1,notes='Own white AUDIO paper only, crop inside actual white region,28x4.1/centerY5.1 estimated. Plastic background/notch not stretched into paper.'))
 unknown(a.out/'project-unknown.png');a.derived.append(dict(id='main-pcb-unknown-under-jack',kind='label',texture='project-unknown.png',geometry=dict(sizeMm=[8,2.2],centerMm=[-19.5,10,6.585],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='Project UNKNOWN on actual hidden main PCB under microphone jack, not known photographed ink. Expanded components move away to expose actual unknown.'));board.append('main-pcb-unknown-under-jack')
 groups=[group('frame-inspection',frame,[-35,0,-6],refs,'Temporary case inspection offset, not physical disassembly instructions.'),group('main-board-inspection',board,[0,0,24],['photo-1','photo-9'],'Printed PCB and gray front heads remain together; hidden underjack UNKNOWN visible when expanded.'),group('audio-components-inspection',rear,[0,0,-12],['photo-9','photo-4','photo-8','photo-7'],'Female header, own single can, visible packages/jacks/ABselector and white rail retained, hidden RGB package geometry unknown.')]
 a.anchors.extend([dict(id='mbus-visual',type='M-Bus-I2C-I2S',centerMm=[18.87,0,13.1],allowConnections=False,sourceIds=['photo-1','dimensions','official-docs'],pinOrderStatus='Logical host and MBus source positions separate; local3Dpin1/clock routing/fit/current unknown'),dict(id='microphone-jack-visual',type='3.5mm-TRS-compatible-input',centerMm=[-27,10,4.3],allowConnections=False,sourceIds=['photo-8','photo-9','official-docs'],pinOrderStatus='Functional microphone input only; physical socket spring count/local contacts/insertion unknown'),dict(id='headset-jack-visual',type='3.5mm-TRRS-headset',centerMm=[-27,-10,4.3],allowConnections=False,sourceIds=['photo-8','photo-9','headset-standard-diagram','aosp-trrs'],pinOrderStatus='CTIA LRGM/OMTP LRMG supported by own diagram/primary AOSP; exact prose conflict and electronic enum-to-local3D routing unresolved')]);a.finish(groups);path=a.out/'model.json';m=json.loads(path.read_text());m['completeness']=a.plan['modelCompleteness'];m['presentation']['focusTargets']=[dict(id='pcb-unknown',label='PCB UNKNOWN',partId='main-pcb-unknown-under-jack')];m['provenance']['cadStatus']='No accepted exact M144 manufacturer or PJ-342B component CAD. Exact own Audio dimensions for annotated frame/header/port offsets only; PCB/component layout from current own b0.5 one-can photos, drawing two-can layout ignored. U197 AudioPlayer rejected as different SKU.';m['provenance']['sourceLicense']='Official own photos/drawings have no independently verified redistribution license; not relicensed as MIT. No external CAD geometry borrowed. Internal firmware MIT source license does not relicense product photos.';m['provenance']['generator']=dict(file='tools/rebuild-m5-m144-20261130.py',sha256=sha(__file__),planFile='model-plan.json',planSha256=sha(a.src/'model-plan.json'),helperFile='tools/accessory_expansion_asset.py',helperSha256=sha(ROOT/'tools/accessory_expansion_asset.py'),generatedNormalsHelperFile='tools/generated_accessory_surfaces.py',generatedNormalsHelperSha256=sha(ROOT/'tools/generated_accessory_surfaces.py'));write(path,m);return dict(id=ID,modelSha256=sha(path),generatedParts=len(a.parts),derivedParts=len(a.derived),nativeManufacturerFacets=0,partial=True,behavior=False)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output)))
