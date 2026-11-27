#!/usr/bin/env python3
"""Freeze five exact-SKU visual plans from explicit local source acquisitions.

Offline preparation only; no shared catalog mutation, firmware or guest route.
Reconstruction uses model-plan.json/retainedInputs and rebuild-accessory-plans.py.
"""
import argparse,datetime,hashlib,json,math,tempfile
from pathlib import Path
import numpy as np
from shapely.geometry import Point,Polygon,box

ROOT=Path(__file__).resolve().parents[1]
REV='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
CONFIG=[
 dict(sku='U175',id='m5stack-unit-reflective-ir-u175',name='M5Stack Reflective IR Unit · U175',chip='LM393DR2G / IR emitter and receiver',length=32,depth=12,photos=[0,2,3,4,6,7],refs=[(2,'front'),(4,'back'),(0,'oblique')],protocol='analog-and-digital-GPIO',pins=['DO output','AO output']),
 dict(sku='U125',id='m5stack-unit-power-u125',name='M5Stack 5V Power Unit · U125',chip='ME3116AM6G',length=40.3,depth=12,photos=[0,2,3,4,5],refs=[(3,'front'),(2,'back'),(0,'oblique')],protocol='DC-buck-power-output',pins=['NC','NC']),
 dict(sku='U098-B2',id='m5stack-unit-ultrasonic-io-u098b2',name='M5Stack Ultrasonic IO Unit · U098-B2',chip='RCWL-9620',length=56,depth=15.2,photos=[0,1,2,3,4,5],refs=[(3,'front'),(4,'back'),(0,'oblique')],protocol='GPIO-TRIG-ECHO',pins=['TRIG input','ECHO output']),
 dict(sku='U145',id='m5stack-unit-limit-u145',name='M5Stack Limit Switch Unit · U145',chip='KW4A(S) / HT7533',length=35,depth=9.5,photos=[0,2,3,4,5,6],refs=[(5,'front'),(6,'back'),(2,'oblique')],protocol='digital-GPIO',pins=['NC','Digital output']),
 dict(sku='U123',id='m5stack-unit-fader-u123',name='M5Stack Fader Unit · U123',chip='B10K fader / 14 SK6812',length=64,depth=22.8,photos=[0,1,2,3,4,5],refs=[(4,'front'),(5,'back'),(0,'oblique')],protocol='analog-and-addressable-LED',pins=['RGB input','Analog output']),
]
ELECTRICAL={
 'U175':dict(supplyV=5,logicRail='HX6306P332MR U2 ->3V3',signals=dict(yellow='DO from LM393DR2G; R1=10k pull-up to3V3, active-low LED path through R2=470ohm',white='AO from R3=10k/IR receiver D3 divider, C3=100nF, between GND/3V3 nominal rails'),emitter='D4 supplied from3V3 through R5=100ohm',threshold='R4=10k; official factory threshold1.65V, stated valid0.3–2.15V; changing threshold is not a calibrated object-distance transfer',note='No encoding/decoding like U002. Digital and analog GPIO endpoint, not I2C/Qwiic. Official0–4096 is ESP32 ADC code context, not a voltage rating or4096V output. Object/ambient reflectance dependence, ADC loading and comparator response unimplemented.'),
 'U125':dict(inputV=[6,24],outputV=5,outputTolerancePercent=5,outputCurrentA=1,dcInput='DC35135 mating plug3.5×1.35mm; center positive/outer negative, as fetched current product documentation',sourceNaming=dict(currentDocs='DC35135 mating plug3.5×1.35mm, center positive',store='DC-015 jack label; exact supplier/suffix and interchangeability not established'),grove=dict(black='GND',red='5V OUTPUT',yellow='NC',white='NC'),schematic='ME3116AM6G with R1=52.3k/R2=10k feedback, L1=10uH, B5819W diode; common input/output GND',note='Power source, not a5V load, data peripheral or Hub. Do not connect its5V output to another active source without a verified power-OR/backfeed path. No isolation, power arbitration, buck transient or thermal model implemented. Documentation plug dimensions do not certify the estimated visual jack or mating depth.'),
 'U098-B2':dict(supplyV=5,signals=dict(yellow='host drives TRIG',white='module drives ECHO'),measurement=dict(rangeCm=[2,450],cycleMs=50,accuracyPercent=2,frequencyHz=40000),componentData='LinkedRCWL-9620v1.0 supports GPIO/UART/IIC/1-wire by population straps,2.8–5.5V chip supply and5.5V I/O tolerance. This exact SKU is GPIO; no external address inferred from chip alternatives.',trigger='Component manual GPIO trigger high >10us; ECHO pulse represents round-trip flight time.3.5m+ response delay stated by module docs.',echoVoltage='Exact moduleECHO VOH/drive voltage/clamp and host3.3V tolerance not established by a5.5V-tolerant input statement; module schematics/PCB CAD not published in fetched sources',note='U098-B2 is not I2C U098 or an automatically interchangeable UART mode. Check host TRIG/ECHO directions, ECHO voltage and board pin matrix separately. No ultrasonic propagation, temperature, pulse capture or guest range response implemented.'),
 'U145':dict(supplyV=5,logicRail='HT7533 U1 ->VCC_3V3',signals=dict(yellow='NC',white='PROT1_OUT to MCU, R1=10k pull-up to3V3'),switch='KW4A(S) common toGND, closed contact pulls output low; R2=1k/redLED path from3V3 tooutput',outputLogicV=[0,3.3],note='White wire is active-low switch output, not generic yellowGPIO or I2C. Switch contact bounce, force/travel, pull-up dynamics and guest input route unimplemented.5V module input does not establish Qwiic3.3V supply operation.'),
 'U123':dict(supplyV=5,logicRail='HT7533 U1 ->+3.3V',signals=dict(yellow='RGB input toLED1 DIN; R6=4.7k pull-up to+3.3V',white='RP1 analog wiper output, B10K between3.3V/GND, C5=100nF'),leds=dict(count=14,part='SK6812',supplyV=5,chain='LED1 -> LED2 -> ... -> LED14; LED7DOUT connects RGB-1 toLED8DIN',externalDout=False),travelMm=35,analogOutputV=[0,3.3],note='Two different host paths share oneGrove: addressable LED input and analog output. Manual pin-table Analog Input is from host ADC perspective; schematicRP1 is unit output.5V LEDs plus3.3V DIN pull-up do not establish every host VIH/timing margin. No spatial LED-number mapping guessed without layout; no ADC/fader/RGB guest route, fake LED animation or interactive slider registered.'),
}

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def atomic(path,raw):
 path.parent.mkdir(parents=True,exist_ok=True);temporary=None
 try:
  with tempfile.NamedTemporaryFile(dir=path.parent,prefix=path.name+'.',suffix='.pending',delete=False)as f:temporary=Path(f.name);f.write(raw)
  temporary.chmod(0o644);temporary.replace(path)
 finally:
  if temporary is not None:temporary.unlink(missing_ok=True)
def put(p,obj):atomic(p,(json.dumps(obj,ensure_ascii=False,indent=2)+'\n').encode())
def rings(poly):return dict(outlineMm=[list(x)for x in list(poly.exterior.coords)[:-1]],holesMm=[[list(x)for x in list(h.coords)[:-1]]for h in poly.interiors])
def solid(plan,name,shape,role='component',color='#aeb3ad',sources=None,notes='',material=None):
 plan['geometry'].append(dict(name=name,kind='shape',shape=shape,role=role,color=color,material=material or dict(metalness=.65,roughness=.4),basis='image-measurement',sourceIds=sources or['photo-0','official-docs'],notes=notes or'Source-visible shape/height estimate only; hidden geometry and physical fit unknown.'))
def source_file(plan,n):return next(s['archiveName']for s in plan['provenance']['sources']if s['id']=='photo-'+str(n))
def paper(plan,name,n,crop,size,center,back=False,holes=None,radius=3):
 spec=dict(file=name+'.webp',sourceId='photo-'+str(n),sourceFile=source_file(plan,n),cropXYXY=crop,radiusPx=radius)
 if holes:spec['excludeEllipses']=holes
 plan['textureSources'].append(spec);plan['derivedParts'].append(dict(id=name,kind='label',texture=spec['file'],geometry=dict(sizeMm=size,centerMm=center,**(dict(rotation=[0,math.pi,0])if back else{})),basis='image-measurement',sourceIds=['photo-'+str(n)]+(['cad-0']if plan['sku']!='U125'else['official-docs']),notes='Original source print cropped/masked to its own physical paper; native seat or separately recorded film support. Camera registration and film/adhesive thickness unmeasured.'))
def photo_surface(plan,name,n,poly,uv,z,side='front',texture=None,notes=''):
 plan['derivedParts'].append(dict(id=name,kind='photo-surface',texture=texture or source_file(plan,n),geometry=dict(**rings(poly),uvFromMm=uv,side=side,centerMm=[0,0,z]),basis='image-measurement',sourceIds=['photo-'+str(n),'official-docs'],notes=notes or'Original photo pixels clipped to the named visible surface. Appearance only; geometry/height, color calibration and1:1 optical registration unverified.'))
def rect_photo(plan,name,n,crop,size,center):
 x0,y0,x1,y1=crop;w,h=size;cx,cy,cz=center;sx,sy=(x1-x0)/w,(y1-y0)/h
 photo_surface(plan,name,n,box(cx-w/2,cy-h/2,cx+w/2,cy+h/2),[sx/800,0,((x0+x1)/2-sx*cx)/800,0,sy/800,1-((y0+y1)/2+sy*cy)/800],cz)
def board(plan,poly,z,thickness=1,color='#616963',side='both',offset=(0,0),size=(10,2.5),notes=''):
 b=poly.bounds;plan['derivedParts'].append(dict(id='pcb-main',kind='pcb-placeholder',color=color,geometry=dict(sizeMm=[2*max(abs(b[0]),abs(b[2])),2*max(abs(b[1]),abs(b[3])),thickness],shape='polygon',**rings(poly),centerMm=[0,0,z],labelSide=side,labelSizeMm=list(size),labelOffsetMm=list(offset)),basis='image-measurement'if color!='#616963'else'unknown-layout',sourceIds=['official-docs','photo-0']+(['cad-0']if plan['sku']!='U125'else[]),notes='No boardCAD/layout or calibrated component heights. Replaceable board envelope and UNKNOWN geometry-status annotation; not physical silkscreen. '+notes))
def grove(plan,length,z=4.7,color='#252b2c',variant=None):
 v=dict(id='grove-main',kind='connector-visual',connectorType='HY2.0-4P',housingColor=color,allowConnections=False,geometry=dict(centerMm=[0,-length/2,z],rotation=[math.pi/2,0,0]),basis='image-measurement',sourceIds=['official-docs','photo-0'],notes='Source-visible socket, one cavity and four contacts. Hidden moulding/depth/recession and pin1 mating orientation unverified; no connected cable anchor.')
 if variant:v['housingVariant']=variant
 plan['derivedParts'].append(v)
def screw(plan,y,n):
 g=dict(kind='cylinder',radiusMm=2,heightMm=.8,centerMm=[0,y,.5],cuts=[dict(kind='polygon',outlineMm=[[.8*math.cos(t),.8*math.sin(t)]for t in np.linspace(0,2*math.pi,6,endpoint=False)],heightMm=.5,centerMm=[0,y,.15])]);solid(plan,'back-screw',g,'fastener',sources=['cad-0','photo-'+str(n)],notes='One source-visible fastener head at the native recess. Head/tool geometry estimated; hidden shaft/thread and exact drive unverified, not inferred from empty holes.')
def simple_board(plan,length,z=1.6,**kw):
 p=box(-10.5,-length/2+1.5,10.5,length/2-1.5)
 for x,y,r in[(-8,-length/2+12,3.6),(8,-length/2+12,3.6),(0,-length/2+12,3)]:p=p.difference(Point(x,y).buffer(r,resolution=24))
 board(plan,p,z,**kw)

def reflective(plan):
 simple_board(plan,32,side='back',offset=(0,-9),size=(10,2.3));grove(plan,32)
 paper(plan,'back-paper',4,[277,196,526,382],[16,12],[0,7,.175],True,[[384,258,418,291]])
 # The source pot is seen through the paper/native aperture; do not paint it on paper.
 solid(plan,'threshold-pot-body',dict(kind='box',sizeMm=[3.5,3.5,2.4],centerMm=[0,7.9,1.6]),color='#1e7bad',sources=['photo-4','photo-7','cad-0'])
 solid(plan,'threshold-pot-tool-face',dict(kind='cylinder',radiusMm=.95,heightMm=.25,centerMm=[0,7.9,.275],cuts=[dict(kind='box',sizeMm=[.35,1.7,.4],centerMm=[0,7.9,.15])]),sources=['photo-4','photo-7'],notes='Visible metal trimmer slot estimate on the separate pot, no threshold control or calibrated rotation.')
 paper(plan,'front-ir-sticker',2,[320,304,478,463],[10,10],[0,.5,8.015],radius=79)
 for name,x,color in [('emitter',-5,'#dbe0d9'),('receiver',5,'#171b1e')]:
  solid(plan,'ir-'+name+'-body',dict(kind='cylinder',radiusMm=2.5,heightMm=4.5,centerMm=[x,8,7.25]),color=color,sources=['cad-0','photo-2','photo-6'],material=dict(metalness=.03,roughness=.23),notes='Source5mm visible optical body in native aperture, estimated seating length/finish. Clear emitter appearance is approximated, no calibrated lens/transmission or IR behavior.')
  solid(plan,'ir-'+name+'-dome',dict(kind='hemisphere',radiusMm=2.5,centerMm=[x,8,9.5]),color=color,sources=['photo-2','photo-6'],material=dict(metalness=.03,roughness=.23))
 screw(plan,-4,4)
 return ['housing-front','front-ir-sticker'],['housing-back','back-paper','back-screw']

def power(plan):
 # Exact bare-board CAD is absent. Dimensions constrain the complete estimate,
 # not the unknown laminate/connector manufacturing dimensions independently.
 p=box(-7,-20.15,7,20.15);board(plan,p,.6,1.2,'#171b19','back',(0,0),(10,2.6),notes='Both source faces supply appearance. Complete40.3×14mm envelope used as a board outline estimate,±0.6mm; exact laminate dimensions/stackup and component coordinates remain unknown.')
 sx,sy=178/14,502/40.3;uv=[sx/800,0,400/800,0,sy/800,1-398/800]
 front=p.difference(box(-5.3,5,5.3,21)).difference(box(-5.7,-21,5.7,-10)).difference(Point(-2.45,.7).buffer(3.5,resolution=32)).difference(box(-3.1,-8.1,1.7,-3.4))
 for i,q in enumerate([front]if front.geom_type=='Polygon'else front.geoms):photo_surface(plan,'pcb-known-front-'+str(i),3,q,uv,1.208,notes='Original near-orthographic board photo, mapped from pixel[311,147]..[489,649] to estimated14×40.3mm; exclude separately modeled jack/Grove/capacitor/inductor. Minor component heights are flattened appearance, not boardCAD or a layout reconstruction.')
 plan['textureSources'].append(dict(file='pcb-back-rectified.webp',sourceId='photo-2',sourceFile='photo-2.jpg',quad=[[209,268],[335,193],[583,530],[456,614]],pixels=[280,806]))
 photo_surface(plan,'pcb-known-back',2,p,[-1/14,0,.5,0,1/40.3,.5],-.008,'back','pcb-back-rectified.webp',notes='Four photographed board corners rectify the original oblique rear; manual landmarks±0.6mm, no lens/calibrated1:1 fit. Printed source text retained. UNKNOWN is geometry-status over blank area, not physical silkscreen.')
 # The socket is separate plastic, not an invented recolorable enclosure.
 solid(plan,'dc-input-jack',dict(kind='box',sizeMm=[9.7,14.1,10.8],radiusMm=.55,centerMm=[0,13.1,6.6],cuts=[dict(kind='cylinder',radiusMm=2.1,heightMm=12,rotationDegrees=[90,0,0],centerMm=[0,15,6.4])]),'connector','#171a19',['photo-0','photo-3','photo-5','official-docs'],'Visible barrel jack, open cavity and center pin.9.7×14.1×10.8mm housing/depth are source-photo estimates constrained by the complete12mm height; official3.5×1.35mm is the mating plug specification, not certified modeled bore/fit.',dict(metalness=0,roughness=.5))
 solid(plan,'dc-input-center-pin',dict(kind='cylinder',radiusMm=.675,heightMm=7.0,rotationDegrees=[90,0,0],centerMm=[0,14.2,6.4]),'connector-contact','#c0bdb1',['official-docs','photo-5'],'Separate visible central contact;1.35mm diameter follows documented mating interface, length/insertion estimate only; no anchor.')
 solid(plan,'input-capacitor',dict(kind='cylinder',radiusMm=3.3,heightMm=7.6,centerMm=[-2.45,.7,5.0]),color='#afb2a8',sources=['photo-0','photo-3','photo-4'])
 photo_surface(plan,'capacitor-top-appearance',3,Point(-2.45,.7).buffer(3.15,resolution=32),[12.2/800,0,(369+2.45*12.2)/800,0,12.2/800,1-(389+.7*12.2)/800],8.808)
 solid(plan,'visible-inductor',dict(kind='box',sizeMm=[4.6,4.4,3.2],radiusMm=.2,centerMm=[-.7,-5.75,2.8]),color='#454b46',sources=['photo-3','photo-4'],material=dict(metalness=0,roughness=.75))
 rect_photo(plan,'inductor-top-appearance',3,[366,439,417,494],[4.4,4.2],[-.7,-5.75,4.408]);grove(plan,40.3,3.675,'#e4e6df','open-roof')
 plan['photoCalibration']=dict(front=dict(sourceId='photo-3',pixelBoardBounds=[311,147,489,649],estimatedBoardMm=[14,40.3],uvFromMm=uv),back=dict(sourceId='photo-2',quadPixels=[[209,268],[335,193],[583,530],[456,614]],rectifiedPixels=[280,806],landmarkMethod='Threshold160 largest silhouette convex hull gave[208,268],[335,192],[584,530],[456,615];1pixel inward manual trim excludes antialiased background, original photo retained.'),uncertainty='Manual edge/placement±0.6mm, thickness/height±1mm except complete official envelope; no boardCAD or registered optical fit.')
 return [],[]

def ultrasonic(plan):
 # Bare source photo visibly carries UNIT-SONIC2/I/O+IIC population labels.
 # Preserve its asymmetric observed outline; no forced chip placement from netlists.
 ppm=200/20;origin=np.array([400,395]);to_mm=lambda pt:np.array([(origin[0]-pt[0])/ppm,(origin[1]-pt[1])/ppm])
 pts=[[315,122],[487,122],[499,135],[499,513],[482,513],[447,548],[447,566],[482,592],[499,592],[499,644],[487,657],[315,657],[302,644],[302,592],[318,592],[356,566],[356,548],[318,514],[302,514],[302,135]]
 p=Polygon([to_mm(v)for v in pts]);cx,cy=to_mm([417,552]);p=p.difference(Point(cx,cy).buffer(1.5,resolution=32))
 # Manufacturing fit is not established: avoid the native case screw boss by
 # a separately documented envelope clearance, never fill a source hole.
 p=p.difference(Point(0,-16).buffer(2.8,resolution=32));board(plan,p,3.7,1,'#087a4e','front',(0,7),(10,2.6),notes='Official bare-board photo is marked UNIT-SONIC2 and selectableI/O/IIC. Its exact production revision vs caseCAD is unknown. Source-derived silhouette/photo plane use±0.7mm estimate; additional centralcase-boss clearance is envelope-only, not a PCB manufacturing claim.')
 photo_surface(plan,'pcb-known-back',5,p,[-ppm/800,0,400/800,0,ppm/800,1-395/800],3.192,'back',notes='Original bare-board photographed face with source notches/hole, approximate10px/mm scale and mirrored worldX on rear. Additional estimated case-boss clearance excludes unsupported geometry. Native layout/stackup/component heights and revision match unknown; opposite face remainsUNKNOWN.')
 solid(plan,'back-print-film',dict(kind='box',sizeMm=[16,36.2,.1],centerMm=[0,7,.15]),'film','#ddddda',['cad-0','photo-4'],'Continuous source printed diagram spans the native central rear slot. Explicit0.10mm paper carrier, no fabricated plastic backing; real adhesive/span mechanics unknown.',dict(metalness=0,roughness=.8))
 paper(plan,'back-paper',4,[313,136,482,515],[16,36.2],[0,7,.075],True);grove(plan,56,5.6)
 for i,y,px,py in [(0,-3.85,250,432),(1,18.15,250,242)]:
  solid(plan,'ultrasonic-cup-'+str(i),dict(kind='cylinder',radiusMm=8,heightMm=11,centerMm=[0,y,9.7],cuts=[dict(kind='cylinder',radiusMm=7.25,heightMm=4.5,centerMm=[0,y,14.3])]),color='#202621',sources=['photo-0','photo-3','official-docs'],material=dict(metalness=.15,roughness=.4),notes='Official16mm probe diameter. Open black cup with recessed diaphragm/photo face; seating, recess and mesh depth are estimates, no acoustic geometry or emission simulation.')
  solid(plan,'ultrasonic-diaphragm-'+str(i),dict(kind='cylinder',radiusMm=7.2,heightMm=.2,centerMm=[0,y,12.15]),color='#a3aaa3',sources=['photo-3'])
  s=124/14.2;photo_surface(plan,'ultrasonic-mesh-appearance-'+str(i),3,Point(0,y).buffer(7.1,resolution=40),[s/800,0,px/800,0,s/800,1-(py+y*s)/800],12.258,notes='Original silver mesh/diaphragm pixels clipped inside a real recessed cup; planar appearance only, woven relief/concavity/depth approximate, not a paper disc or precise acoustic model.')
 screw(plan,-16,4);plan['photoCalibration']=dict(sourceId='photo-5',sourceOutlinePixels=pts,pixelsPerMm=ppm,originPixel=origin.tolist(),sourceHolePixel=[417,552],estimatedCaseBossClearanceMm=[0,-16,2.8],uncertainty='±0.7mm manual silhouette/photo placement; source board revision and nativecase assembly fit not verified. No chip coordinates inferred.')
 return ['housing-front'],['housing-back','back-paper','back-print-film','back-screw']

def limit(plan):
 p=box(-10.5,-14.5,10.5,14.5)
 for x,y,r in[(-8,-3.974,3.5),(8,-3.974,3.5),(0,-3.974,2.8)]:p=p.difference(Point(x,y).buffer(r,resolution=24))
 for x in[-4.75,4.75]:p=p.difference(Point(x,8.376).buffer(1.4,resolution=24))
 board(plan,p,2.05,1,'#087a4e','back',(0,-10),(10,2.5),notes='Oblique exposed photo establishes green board and switch/connector, but lacks coplanar landmarks for trustworthy pixel projection. Board bottom1.55/top2.55mm and switch seating above2.65mm are explicit native-space estimates; bores follow observed switch/native clearances. Unprojected layout/stackup remainsUNKNOWN, not guessed from schematic.')
 grove(plan,31.9476,5.6)
 paper(plan,'back-paper',6,[272,248,529,417],[19,12.45],[0,7.301,.175],True);screw(plan,-3.974,6)
 body=dict(kind='box',sizeMm=[19.4,10.6,5.2],centerMm=[0,10.67,5.25],cuts=[dict(kind='cylinder',radiusMm=1.25,heightMm=6,centerMm=[x,8.376,5.25])for x in[-4.75,4.75]])
 solid(plan,'switch-blue-body',body,color='#008f94',sources=['photo-2','photo-4','cad-0'],material=dict(metalness=0,roughness=.6),notes='Source-visible turquoise KW4A(S) body and two through mounting bores; size/seating±0.7mm estimates from native clearances/photo. Hidden contact mechanics not reconstructed.')
 for i,x in enumerate([-6.5,0,6.5]):solid(plan,'switch-visible-contact-'+str(i),dict(kind='box',sizeMm=[1.8,4,.25],rotationDegrees=[15,0,0],centerMm=[x,3.7,3.1]),'component-contact','#b6bdb5',['photo-4'],'One of three source-visible bent silver spade tabs from switch toward board. Approximate shape/positions, no pin-to-spatial assignment or hidden solder/lead manufacturing claim.')
 lever=[[-7.0,15.97],[-7.0,17.1],[8.70,19.0262],[8.74,18.7262],[-6.7,16.83],[-6.7,15.97]]
 solid(plan,'switch-lever',dict(kind='polygon',outlineMm=lever,heightMm=4,centerMm=[0,0,4.8]),color='#b5bbb4',sources=['dimensions','photo-4','photo-5'],notes='Visible bent metal lever approximately16mm long,3mm beyond32mm case: drawing gives35mm overall. Width/thickness/bend and rest force are visual estimates, fixed to switch/PCB; no interactive actuation.')
 solid(plan,'switch-plunger',dict(kind='box',sizeMm=[2.2,1.3,3.5],radiusMm=.3,centerMm=[-3.2,16.25,4.8]),color='#252824',sources=['photo-5','photo-6'],material=dict(metalness=0,roughness=.6))
 return ['housing-front'],['housing-back','back-paper','back-screw']

def fader(plan):
 simple_board(plan,64,z=3.4,side='back',offset=(0,-25),size=(11,2.8));grove(plan,64,5.7)
 # The source rear diagram is continuous print over the native aperture, not
 # a photographed open potentiometer. Keep its real paper bridge on a film.
 solid(plan,'back-print-film',dict(kind='box',sizeMm=[16,44,.1],centerMm=[0,7,.15]),'film','#ddddda',['cad-0','photo-5'],'Continuous source rear print spans the native6.9×4.8mm aperture. Explicit0.10mm paper carrier; no fabricated plastic backing or hidden pot body, adhesive/span mechanics unknown.',dict(metalness=0,roughness=.8))
 paper(plan,'back-paper',5,[330,146,471,522],[16,44],[0,7,.075],True)
 # Source case includes two separate native light guides. Preserve them without
 # inventing fourteen LED package coordinates or illuminating a preview.
 solid(plan,'fader-track-visible',dict(kind='box',sizeMm=[2.5,37.3,.3],centerMm=[0,6.84,9.15]),color='#232923',sources=['cad-0','photo-4'],material=dict(metalness=.3,roughness=.6))
 solid(plan,'fader-stem',dict(kind='box',sizeMm=[1.8,2.1,3.1],centerMm=[0,6.8,11.75]),color='#9ba39b',sources=['photo-3','dimensions'])
 # The manufacturer drawing shows taper in both end and side profiles.
 # Overall dimensions are labeled; intermediate contours are image estimates.
 sections=[dict(zMm=12.8,widthMm=7.2,heightMm=11.2),dict(zMm=20.5,widthMm=6.2,heightMm=6.4),dict(zMm=22.8,widthMm=5.8,heightMm=3.2)]
 solid(plan,'fader-handle',dict(kind='rectangular-loft',sections=sections,centerMm=[0,6.8,0]),color='#202622',sources=['dimensions','photo-3','photo-4'],material=dict(metalness=0,roughness=.6),notes='Labeled7.2×11.2mm footprint and10mm rise from drawing; staged taper in bothX/Z andY/Z matches visible profiles qualitatively. Top5.8×3.2/intermediate6.2×6.4mm contours and corner/relief details are photo estimates, not manufacturingCAD. Fixed midpoint, no slider/ADC or calibrated mechanical travel.')
 solid(plan,'fader-white-index',dict(kind='box',sizeMm=[5.8,.65,.025],centerMm=[0,6.8,22.815]),color='#dadfd7',sources=['photo-0','photo-3'],material=dict(metalness=0,roughness=.65),notes='Source-visible white index stripe on its own handle; depth/placement estimated, not paper on the case.')
 screw(plan,-20,5)
 return ['housing-front','light-guide-left','light-guide-right'],['housing-back','back-paper','back-print-film','back-screw']

ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--output',type=Path,default=ROOT/'web/platform/assets');ap.add_argument('--candidates',type=Path,required=True);a=ap.parse_args();entries=[]
for cfg in CONFIG:
 sku,id=cfg['sku'],cfg['id'];src=a.sources/sku;data=json.loads((src/'prepared.json').read_text());out=a.output/id;out.mkdir(parents=True,exist_ok=True);sources=[];retained=[]
 dimensions=next((s['id']for s in data['sources']if s['kind']=='dimensional-drawing'),None)
 has_pdf=any(s['kind']=='schematic'and s['archiveName'].endswith('.pdf')for s in data['sources'])
 for v in data['sources']:
  s=dict(v);sid=s['id']
  if sid==dimensions:s['id']='dimensions'
  keep=s['kind']in ['manufacturer-cad','license']or sid==dimensions or(s['kind']=='schematic'and(s['archiveName'].endswith('.pdf')or not has_pdf))or(sid.startswith('photo-')and int(sid[6:])in cfg['photos'])
  if keep:
   assert sha(src/s['archiveName'])==s['sha256'];atomic(out/s['archiveName'],(src/s['archiveName']).read_bytes());retained.append(dict(file=s['archiveName'],sha256=s['sha256'],sourceId=s['id']))
  else:s['notes']='Original archived research-locally; receipt preserves URL/finalURL/UTC/hash/bytes. RawHTML/vendor contacts/social scripts, third-party datasheets, duplicated giant schematic rasters and unused photos are not public frozen-plan dependencies or firmware mirrors.'
  sources.append(s)
 manifest={**data,'sources':sources};put(out/'source-inputs.json',manifest);retained.append(dict(file='source-inputs.json',sha256=sha(out/'source-inputs.json'),sourceId='official-docs',notes='Local acquisition manifest/structured tables and source receipts; not manufacturer CAD.'))
 length,depth=cfg['length'],cfg['depth'];width=14 if sku=='U125'else 24
 plan=dict(schemaVersion='1',id=id,sku=sku,retainedInputs=retained,geometry=[],textureSources=[],derivedParts=[],presentation=dict(inspectionGroups=[]),dimensions=dict(width=width,height=length,depth=depth,unit='mm',basis='official-complete-envelope-with-explicit-estimated-components',sourceId='dimensions'if dimensions else'official-docs',scope='Complete display assembly; housing and estimated visible components separately sourced. Envelope agreement is not manufacturing fit.'),referencePhotos=[dict(sourceId='photo-'+str(n),file=next(s['archiveName']for s in sources if s['id']=='photo-'+str(n)),view=view,sourceSha256=next(s['sha256']for s in sources if s['id']=='photo-'+str(n)))for n,view in cfg['refs']],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=REV,sourceLicense='M5_Hardware CAD MIT. Manufacturer photos/docs retain original copyrights; no relicensing of third-party datasheets or downloaded firmware.',sources=sources),limitations=[])
 if sku!='U125':
  mat=np.eye(4)
  if sku=='U175':parts=[(0,'housing-front'),(3,'housing-back')];mat[:3,3]=[-441.2688293457031,-269.2234802246094,1.999998927116394]
  elif sku=='U098-B2':parts=[(0,'housing-front'),(3,'housing-back')];mat[:3,3]=[0,-16,2.799999952316284]
  elif sku=='U145':parts=[(0,'housing-front'),(2,'housing-back')];mat[:3,:3]=[[-1,0,0],[0,0,-1],[0,-1,0]];mat[:3,3]=[51.777,-19.9738,17.5]
  else:parts=[(2,'housing-front'),(0,'housing-back'),(4,'light-guide-left'),(7,'light-guide-right')];mat[:3,3]=[0,-20,0]
  plan['sourceCaseDimensionsMm']={'U175':[24,32,8],'U098-B2':[24.02794,56.02794,9],'U145':[24,31.9476,9.5],'U123':[24,64,10.4]}[sku]
  for component,name in parts:
   guide=name.startswith('light-guide');plan['geometry'].append(dict(name=name,kind='stl-component',file='cad-0.stl',component=component,matrixRows=mat.tolist(),role='optical-component'if guide else'shell',color='#c8d1c5'if guide else'#e8e9e5',material=dict(metalness=0,roughness=.4,opacity=.55)if guide else dict(metalness=.05,roughness=.58),basis='manufacturer-cad',sourceIds=['cad-0'],notes='Unscaled native source light guide, separate material, no inferred LED placement/animation.'if guide else'Exact-SKU native assembled case. Displaced duplicate print copies excluded; rigid right-handed transform only, source triangles/relative positions preserved.'))
 front,back={'U175':reflective,'U125':power,'U098-B2':ultrasonic,'U145':limit,'U123':fader}[sku](plan)
 if front:plan['presentation']['inspectionGroups'].append(dict(id='front-cover',parts=front,offsetMm=[0,0,18],sourceIds=['cad-0','photo-0'],notes='Native front and attached source sticker/guides move together; soldered board/socket/sensor/switch/fader remain fixed. Hidden attachment details unverified.'))
 if back:plan['presentation']['inspectionGroups'].append(dict(id='back-cover',parts=back,offsetMm=[0,0,-16],sourceIds=['cad-0','photo-0'],notes='Native rear, source print and one visible head move rigidly; hidden fastening/disassembly unverified.'))
 plan['limitations']=['Visual/knowledge only, no implemented guest transport or physical input/output acceptance for this SKU. No firmware download or artificial preview animation.','Native source case is unscaled where available. PCB layout/stackup, component heights, hidden connector moulding/depth and mechanical mating remain unverified; estimated parts explicitly identified.','No browser GPU, mini/iframe, real-hardware or calibrated1:1 photo registration acceptance. CPU source-photo comparisons are qualitative and unaligned.','SameGrove housing does not establish supply direction, protocol, signal mapping or logic tolerance. No unverified connected cable anchors or interactive controls.',ELECTRICAL[sku]['note']]
 if sku=='U125':plan['limitations']+=['No exact U125/Unit_Power CAD or linked footprint/board project in the fixed manufacturer hardware tree/docs. Bare black board/source-photo faces retained; visible jack, capacitor and inductor are photo estimates, not a generic shell. Gold/purple shell presets intentionally do not recolor bare PCB/connectors.','Source published40.3×14×12mm constrains an estimated complete model. Actual board bounds/thickness, component dimensions/placement and connector insertion depth lack independent CAD measurements.']
 if sku=='U145':plan['limitations'].append('Official32mm is case length, drawing35mm includes relaxed lever. Native source case length31.9476mm is retained without stretching. Lever rest angle/thickness/body mounting and force/travel are photo estimates, not a tested switch mechanism.')
 if sku=='U098-B2':plan['limitations'].append('Native source case is about24.028×56.028×9mm, full15.2mm includes16mm probes. Bare-board photoUNIT-SONIC2 has a different source/version scope than caseCAD; silhouette/photo projection/extra case-boss clearance are explicit estimates, no manufacturing/revision fit certification. Recessed mesh faces are planar original-photo appearance; acoustic concavity/weave relief is unmodeled.')
 if sku=='U123':plan['limitations'].append('Native case10.4mm plus estimated handle reaches official22.8mm. Two native light guides retained;14 physical LED positions/number-to-window mapping not inferred from schematic. Printed rear diagram is source artwork, not the live state of a knob or RGB output.')
 put(out/'model-plan.json',plan);now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');electrical_sources=['official-docs']+(['official-shop']if sku=='U125'else[])+[s['id']for s in sources if s['kind']in['schematic','component-datasheet']];facts=[dict(id='identity',label='精确SKU与主要器件',value=dict(sku=sku,controller=cfg['chip']),basis='official',sourceIds=['official-docs']),dict(id='grove-interface',label='Grove线序/方向（模块视角）',value=dict(protocol=cfg['protocol'],black='GND',red='5V OUTPUT'if sku=='U125'else'5V INPUT',yellow=cfg['pins'][0],white=cfg['pins'][1],i2c=False,passThrough=False),basis='official',sourceIds=['official-docs']),dict(id='electrical-boundaries',label='公开电路/模块边界，非实测',value=ELECTRICAL[sku],basis='official',sourceIds=electrical_sources)]
 for n,table in enumerate(data['tables']):facts.append(dict(id='official-table-'+str(n),label=table['heading'],value=table['rows'],basis='official',sourceIds=['official-docs']))
 links=[v for v in data['links']if any(t in v['heading'].lower()for t in['arduino','easyloader','uiflow'])and not any(t in v['url']for t in['flow.m5stack.com','arduino.cc'])];facts.append(dict(id='software-investigation',label='官方程序/固件调查',value=dict(role='U125 is an analog power converter; other modules have host-side examples/library/test EasyLoader, not standalone ESP32 products',links=links,defaultAccessoryFirmware=None,downloadedFirmware=False),basis='official',sourceIds=['official-docs']))
 summary=cfg['chip']+' 功能配件；原生外壳或有来源的裸板外观、独立印刷与连接/供电边界。未实现本SKU客体路由。'
 k=dict(schemaVersion='1',id=id,kind='accessory',catalogId=id,title=cfg['name'],summary=summary,summarySourceIds=['official-docs'],updatedAt=now,hardwareRevision=sku+'; exact production subrevision unknown',identity=dict(manufacturer='M5Stack',sku=sku,controller=cfg['chip']),facts=facts,revisions=[],sources=sources,assets=[dict(id='reference-'+str(n),sourceId='photo-'+str(n),role='manufacturer-photo',url=next(s['url']for s in sources if s['id']=='photo-'+str(n)),localUrl='./assets/'+id+'/'+source_file(plan,n))for n in cfg['photos']],unknowns=[dict(id='guest-route',label='本SKU客体输入输出与路由',value=None,basis='unknown',sourceIds=[],notes='Visual-only, no firmware execution or physical routing acceptance.'),dict(id='board-cad-and-fit',label='PCB布局/层叠/隐藏高度/插合',value=None,basis='unknown',sourceIds=[],notes='CaseSTL or source appearance is not boardCAD; dimensions/known photo faces and UNKNOWN geometry status remain separate.')],collectionNotes=plan['limitations']+['RawHTML/third-party datasheets/unused photos remain research-local with full acquisition receipts; public frozen inputs are necessary sourceCAD/photos/schematics/dimensions/license and structured manifest, no firmware binary.'])
 put(ROOT/'web/platform/knowledge'/(id+'.json'),k)
 entries.append(dict(schemaVersion='1',id=id,name=cfg['name'],manufacturer='M5Stack',sku=sku,hardwareRevision=k['hardwareRevision'],summary=summary,type='power'if sku=='U125'else'sensor',controller=cfg['chip'],model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='HY2.0-4P',voltage=5),knowledgeUrl='./knowledge/'+id+'.json',dimensions=plan['dimensions'],visual=dict(status='source-photo-estimate'if sku=='U125'else'manufacturer-cad-shell',modelUrl='./assets/'+id+'/model.json',limitations=plan['limitations']),sources=[dict(title=sku+' official documentation',url=next(s.get('resolvedUrl',s['url'])for s in sources if s['id']=='official-docs'),checkedAt=now[:10])],limitations=plan['limitations'],compatibility=dict(simulationSupport='unavailable',notes='Source-backed visual and electrical knowledge only, no guest route/automatic mating.')))
 print(sku,id,'reviewed plan prepared',flush=True)
put(a.candidates,entries)
