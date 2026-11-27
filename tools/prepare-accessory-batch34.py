#!/usr/bin/env python3
"""Freeze exact-SKU radio/joystick/ADC visual plans from local source receipts.

No shared catalog, firmware binary or guest route mutation. Frozen source inputs
and explicit estimates reconstruct independently with rebuild-accessory-plans.py.
"""
import argparse,datetime,hashlib,importlib.util,json,math,tempfile
from pathlib import Path
import cv2
import numpy as np
from scipy.optimize import least_squares
from shapely.geometry import Point,Polygon,box
cv2.setNumThreads(1)
ROOT=Path(__file__).resolve().parents[1]
REV='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
CONFIG=[
 dict(sku='U170',id='m5stack-unit-lora-e220-920-u170',name='M5Stack LoRa E220-920 Unit · U170',chip='E220-900T22S(JP) / LLCC68',length=71.4,width=24,depth=8,caseLength=64,photos=[0,1,3,4,6,7,8,9],refs=[(6,'front, antenna uninstalled'),(7,'back, antenna uninstalled'),(0,'oblique, antenna uninstalled')],protocol='UART',pins=['RXD input to module','TXD output from module'],grove='#079eb1'),
 dict(sku='U024-C',id='m5stack-unit-joystick-v11-u024c',name='M5Stack Joystick Unit v1.1 · U024-C',chip='MEGA8A in docs; ATMEGA328 on linked schematic',length=48,width=25,depth=32,caseLength=48,photos=[0,1,2,3,4],refs=[(3,'front'),(4,'back'),(0,'oblique')],protocol='I2C',pins=['SDA','SCL'],grove='#b52c36'),
 dict(sku='U013-V11',id='m5stack-unit-adc-v11-u013v11',name='M5Stack ADC Unit v1.1 · U013-V11',chip='ADS1110 / LM358DR2G',length=32,width=24,depth=10.2,caseLength=32,photos=[0,1,2,4,5,6,7,8],refs=[(6,'front'),(2,'back'),(0,'oblique')],protocol='I2C',pins=['SDA','SCL'],grove='#a75249'),
 dict(sku='U184-US915',id='m5stack-unit-lorawan-us915-u184',name='M5Stack LoRaWAN US915 Unit · U184-US915',chip='RAK3172(H) / STM32WLE5',length=71.4,width=24,depth=8,caseLength=64,photos=[0,1,2,3,4,6,7],refs=[(4,'front, antenna uninstalled'),(2,'back, antenna uninstalled'),(0,'oblique, antenna uninstalled')],protocol='UART',pins=['RXD input to module','TXD output from module'],grove='#079eb1'),
 dict(sku='U100',id='m5stack-unit-uwb-u100',name='M5Stack UWB Unit · U100',chip='BU01 / STM32F103C8T6 / DW1000',length=48,width=24,depth=8,caseLength=48,photos=[0,2,3,4,5,6],refs=[(5,'front'),(6,'back'),(0,'oblique')],protocol='UART',pins=['RXD input per module docs/back print','TXD output per module docs/back print'],grove='#087fba'),
]
ELECTRICAL={
 'U170':dict(supplyV=5,module='E220-900T22S(JP), LLCC68;920.6–928.0MHz/13dBm hardware specification',moduleSupplySourceDifference='Rev1.4 intro3.3–5.5V, operating table3.5–5.5V/typical5V; preserve both named ranges, not proof of3.3V whole-unit operation',ioNominalV=3.3,ioAbsoluteMaximumV=[-.3,3.5],ioWarning='Rev1.4 explicitly warns5V TTL may damageI/O; supply5V does not imply5V logic',signals=dict(yellow='RXD module pin7 input',white='TXD module pin8 output',aux='AUX pin9 not exposed onGrove'),switch='M0/M1 ON shortsGND=0; OFF=1. ON/ON normal, OFF/ON WOR transmit, ON/OFF WOR receive, OFF/OFF config/deep sleep; config UART9600bps8N1',note='UART radio endpoint, not I2C or LoRaWAN. Regional identity920JP is separate from433 directory sharing U170 prefix. No RF/airtime/AT/serial route simulated; no radio certification or operating permission inferred.'),
 'U024-C':dict(supplyV=5,address=0x52,identityConflict='ExactSKU docs/backprint sayMEGA8A; linked official schematic namesATMEGA328. Production revision/actualMCU unresolved; do not borrow a different chip threshold.',signals=dict(yellow='SDA',white='SCL'),schematic='R7/R8=470ohm series onSCL/SDA, not pull-ups; VCC fromGrove, no regulator or explicit bus pull-up shown. J2/J3 drawn, only one externalGrove confirmed in product photos.',logic='I2C pull-up rail and actualMCU thresholds not verified for this exact revision; do not auto-approve3.3/5V host mixing',protocol='Documentation read atI2C0x52 returns3bytes: X0–255,Y0–255,button0/1',note='One physical externalI2C endpoint, not a confirmed two-port hub. X/Y/button are documented sensor inputs; no interactive joystick, guest ADC/state or firmware response implemented.'),
 'U013-V11':dict(supplyV=5,address=0x48,part='ADS1110 confirmed byv1.1 docs/schematic/backprint; oldstoreURL and host library nameADS1100 do not change this identity',inputRangeV=[0,12],referenceV=2.048,frontEnd='R4=510k/R5=100k nominal1/6.1divider ->LM358 voltage follower poweredVCC5 ->R1=1k ->VIN+. VIN− viaR6=0ohm toGND. Not a bare12V-tolerant ADC pin.',rails='U3HT7533 +3.3V suppliesADC; U4HT7533 D_3.3V separately suppliesI2C pull-ups',pullups='R2/R3 each4.7k toD_3.3V',ratesSps=[15,30,60,240],gains=[1,2,4,8],inputTerminal='HT3.96-2P fixed header, polarity from photographed+/- print;3.96mm pitch, supplied removable mating terminal is a connection resource, not anotherSKU',note='I2C ADC endpoint, not a host analog-output module. Check address conflicts,5V supply headroom and external signal ground/polarity individually. No conversion timing/calibration/PGA/guest readout or automatic analog wire routing implemented.'),
 'U184-US915':dict(supplyV=5,radio='RAK3172(H)/STM32WLE5;256KBFlash/64KBRAM, US915902–928MHz, LoRaWAN1.0.3ClassA/B/C orP2P',uartBaud=115200,signals=dict(yellow='Port pin2TX host-perspective ->R10=22ohm ->moduleU2_RX input',white='moduleU2_TX output ->R9=22ohm ->port pin1RX host-perspective'),logicRail='VRH3301NLX regulates5V to3.3V; R6/R7/D2 andESD network are not a general5V level translator',sourceScope='US915 docs link shared schematic/datasheet stored underCN470 URL. Schematic includes470/868/915/923RF options; this is not proof of the exact populated regional BOM.',note='Regional UART AT radio endpoint, not oldASR6501/Ra-07H or a passive gateway/hub. Exact source/logic tolerance and host mapping remain separate fromRF specifications; no LoRaWAN/P2P/AT or real radio operation simulated.'),
 'U100':dict(supplyV=5,controller='BU01/STM32F103C8T6 withDW1000, not ESP32',signals=dict(yellow='RXD module input per documentation/back print',white='TXD module output per documentation/back print'),logicRail='SY8089/4.7uH and100k/22k feedback ->VCC_3V3',schematicContinuity='Posted MCU/headers useUART_TX/UART_RX, Grove drawing usesTXD/RXD aliases without explicit continuity between those labels. Preserve naming/continuity uncertainty rather than claiming a complete proven netlist.',interface='ExternalGrove UART AT command module. InternalSPI/header signals do not create an externalSPI/I2C route or a positioning-injection shortcut.',note='UART UWB endpoint; source dimensions/RF accuracy andAT examples are not evidence of a simulatedDW1000, pulse time-of-flight, spatial calibration or guest output. No range/position injection orRF simulation implemented.'),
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

def heads(plan,positions,photo):
 for i,(x,y)in enumerate(positions):
  cut=dict(kind='polygon',outlineMm=[[.8*math.cos(t),.8*math.sin(t)]for t in np.linspace(0,2*math.pi,6,endpoint=False)],heightMm=.5,centerMm=[x,y,.15])
  solid(plan,'back-screw-'+str(i),dict(kind='cylinder',radiusMm=2,heightMm=.8,centerMm=[x,y,.5],cuts=[cut]),'fastener',sources=['photo-'+str(photo),'cad-0'],notes='Only source-confirmed visible head at a native recess. Tool recess/head shape estimates; hidden shaft/thread unverified, not counted from empty holes.')
 return ['back-screw-'+str(i)for i in range(len(positions))]

def front_film(plan,name,size,center,holes=None):
 cuts=[dict(kind='box',sizeMm=[x1-x0,y1-y0,.5],centerMm=[(x0+x1)/2,(y0+y1)/2,center[2]])for x0,y0,x1,y1 in holes or[]]
 solid(plan,name,dict(kind='box',sizeMm=[*size,.1],centerMm=center,cuts=cuts),'film','#ddddda',['cad-0','photo-0'],'Explicit0.10mm carrier for source-continuous paper over native recess/cutouts; actual film/adhesive/backing mechanics unknown, no invented plastic filling.',dict(metalness=0,roughness=.8))

def sma(plan):
 notes='Source-visible SMA female module jack; optional supplied antenna is uninstalled in the default manufacturer photos. Display diameter/depth/thread profile, supplier and pin1/mating are estimates, no connected anchor.'
 solid(plan,'sma-brass-shaft',dict(kind='cylinder',radiusMm=3.1,heightMm=13.4,rotationDegrees=[90,0,0],centerMm=[0,32.7,4],cuts=[dict(kind='cylinder',radiusMm=2.2,heightMm=3.4,rotationDegrees=[90,0,0],centerMm=[0,39.0,4])]),'connector','#a69d48',['photo-0','dimensions'],notes)
 nut=dict(kind='polygon',outlineMm=[[3.8*math.cos(t),3.8*math.sin(t)]for t in np.linspace(0,2*math.pi,6,endpoint=False)],heightMm=2,rotationDegrees=[90,0,0],centerMm=[0,29.4,4]);solid(plan,'sma-retaining-hex',nut,'connector','#aaa04e',['photo-0','cad-0'],notes)
 solid(plan,'sma-thread-appearance',dict(kind='compound',children=[dict(kind='torus',majorRadiusMm=2.96,minorRadiusMm=.19,rotationDegrees=[90,0,0],centerMm=[0,float(y),4])for y in np.arange(32.4,39.0,.65)]),'connector','#b2a75c',['photo-0'],notes+' Individual rings approximate visible thread, not a helically accurate manufacturing thread.')
 plan['geometry'][-1]['angularTolerance']=.35
 solid(plan,'sma-dielectric',dict(kind='cylinder',radiusMm=2.14,heightMm=.6,rotationDegrees=[90,0,0],centerMm=[0,39.0,4],cuts=[dict(kind='cylinder',radiusMm=.57,heightMm=1.1,rotationDegrees=[90,0,0],centerMm=[0,39.0,4])]),'connector-insulator','#dedfbe',['photo-0'],notes,dict(metalness=0,roughness=.6))
 solid(plan,'sma-female-contact',dict(kind='cylinder',radiusMm=.46,heightMm=1.7,rotationDegrees=[90,0,0],centerMm=[0,38.4,4],cuts=[dict(kind='cylinder',radiusMm=.24,heightMm=2.1,rotationDegrees=[90,0,0],centerMm=[0,38.4,4])]),'connector-contact','#b2a354',['photo-0'],notes+' Recessed female center contact, not a protruding male pin.')

def radio(plan,cfg):
 sku=cfg['sku'];p=box(-10.5,-30.5,10.5,25)
 for x,y,r in[(-8,-20,3.6),(8,-20,3.6),(0,-20,3),(-8,26,2.6),(8,26,2.6)]:p=p.difference(Point(x,y).buffer(r,resolution=24))
 board(plan,p,1.6,1,'#202722'if sku=='U170'else'#616963','back',(0,-26.5),(12,3),notes='Case-constrained envelope; no native boardCAD/layout. '+('Black carrier/greenRF submodule appearance established by one oblique source photo; no calibrated board-face projection.'if sku=='U170'else'No exposed board source photograph; hidden RAK placement/components not guessed from schematic.'))
 grove(plan,64,4.7,cfg['grove']);sma(plan)
 n,crop=(6,[334,255,465,552])if sku=='U170'else(4,[337,262,462,548]);front_film(plan,'front-print-film',[15.9,36.1],[0,2.95,7.85],[[-7.2,11.8,-1.8,18.2]]if sku=='U170'else[])
 paper(plan,'front-paper',n,crop,[15.9,36.1],[0,2.95,7.925]);front=['housing-front','front-print-film','front-paper']
 if sku=='U170':
  plan['textureSources'][-1]['excludeRects']=[[340,278,385,331]]
  # Only source-visible body/actuators; hidden package height/lead seating is an
  # explicit case-constrained estimate rather than a claimed DIP supplier CAD.
  solid(plan,'mode-switch-body',dict(kind='box',sizeMm=[5.4,6.4,5.1],centerMm=[-4.5,15,4.8]),color='#1d2420',sources=['photo-6','photo-9','cad-0'],material=dict(metalness=0,roughness=.65),notes='Actual two-position switch through source front print/native slot. Hidden moulding/lead seating and height estimated, fixed photographed position only, no mode control registered.')
  face=box(-7.2,11.8,-1.8,18.2)
  for i,x in enumerate([-5.9,-3.3]):
   solid(plan,'mode-switch-actuator-'+str(i),dict(kind='box',sizeMm=[1.2,1.5,.5],centerMm=[x,14.9,7.6]),color='#d9dfd5',sources=['photo-6','photo-9'],material=dict(metalness=0,roughness=.7),notes='Separate source-visible white actuator. Photo position is not a verified factory/guest mode.')
   face=face.difference(box(x-.85,13.8,x+.85,16.0))
  sx,sy=45/5.4,53/6.4;photo_surface(plan,'mode-switch-face',6,face,[sx/800,0,(362.5+4.5*sx)/800,0,sy/800,1-(304.5+15*sy)/800],7.358,notes='OriginalON/1/2 printed black DIP face, clipped away from the separately raised white actuators. Hidden package height/mode calibration remainsunknown, no printed image substituted for an interactive state.')
  solid(plan,'e220-module-base',dict(kind='box',sizeMm=[16,26,.6],centerMm=[0,-2.5,2.4]),color='#136248',sources=['photo-9','component-datasheet-0'],material=dict(metalness=0,roughness=.75),notes='Published whole E220 module16×26×3mm; separate visible green base/metal face split and assembly placement are photo estimates, not carrierPCB CAD.')
  solid(plan,'e220-visible-shield',dict(kind='box',sizeMm=[14.8,22.4,2.4],centerMm=[0,-2.5,3.9],cuts=[dict(kind='box',sizeMm=[1.8,2.2,3],centerMm=[6.5,7.6,3.9])]),color='#a9b3a2',sources=['photo-9','component-datasheet-0'],notes='Source-visible metal shield, with an estimated corner recess near RF connector. Outer split/corner, heights and placement are image estimates; no hidden RF layout inferred.')
  plan['textureSources'].append(dict(file='e220-shield-print.webp',sourceId='photo-9',sourceFile='photo-9.webp',quad=[[441,382],[380,459],[228,396],[284,316]],pixels=[384,616]))
  photo_surface(plan,'e220-shield-appearance',9,box(-6.3,-12.6,6.3,7.6).difference(box(5.6,6.5,7.5,9)),[.9998/12.6,0,.5,0,.9998/20.2,.5+2.5*.9998/20.2],5.108,texture='e220-shield-print.webp',notes='Original unobstructed printed metal-face pixels rectified from four visible corners, inside the separate can face and clipped away from its estimated corner recess. Camera/placement/rotation and color are uncalibrated estimates, not manufacturing layout or a1:1 fit.')
  points=[[6.4,9.0,3.1],[8.8,11.8,3.2],[8.7,17.6,3.4],[6.0,20.6,3.6],[1.5,23.8,3.9],[0,26.0,4]]
  solid(plan,'source-visible-rf-pigtail',dict(kind='compound',children=[dict(kind='rod',startMm=a,endMm=b,radiusMm=.47)for a,b in zip(points,points[1:])]),'internal-cable','#161b17',['photo-9'],'Only the photographed internal RF pigtail connectivity/black appearance is known. Centerline, bend/length and package height are estimates; not an external cable, plug fit or simulated RF route.',dict(metalness=0,roughness=.65))
 n,crop=(7,[334,253,466,553])if sku=='U170'else(2,[339,261,465,545]);paper(plan,'back-paper',n,crop,[16,36],[0,3,.175],True);fasteners=heads(plan,[(-8,26),(8,26),(0,-20)],n)
 return front,['housing-back','back-paper',*fasteners]

def joystick(plan,cfg):
 simple_board(plan,48,side='back',offset=(0,-18),size=(10,2.5));grove(plan,48,4.7,cfg['grove']);paper(plan,'back-paper',4,[300,138,499,483],[16,28],[0,7,.175],True)
 solid(plan,'joystick-visible-frame',dict(kind='box',sizeMm=[13.5,14,5.8],centerMm=[.5,4,10.7]),color='#858d84',sources=['dimensions','photo-0','photo-2'],notes='Source-visible gimbal frame above the exact case aperture. Labeled overall dimensions constrain photo-estimated body; hidden bearings/pins and mechanical travel unknown.')
 solid(plan,'joystick-side-pot',dict(kind='box',sizeMm=[2.5,9.3,4.8],centerMm=[8.5,4,10.4]),color='#202920',sources=['dimensions','photo-2'],material=dict(metalness=0,roughness=.65))
 solid(plan,'joystick-lower-stem',dict(kind='cylinder',radiusMm=2.7,heightMm=10,centerMm=[0,5,18.6]),color='#242a24',sources=['dimensions','photo-2'],material=dict(metalness=0,roughness=.55))
 profile_spec=importlib.util.spec_from_file_location('joystick_profile',ROOT/'tools/refine-accessory-joystick-u024c.py');profile_helper=importlib.util.module_from_spec(profile_spec);profile_spec.loader.exec_module(profile_helper)
 profiles=profile_helper.profile_specs();plan['geometry'].append(profiles[0])
 solid(plan,'joystick-upper-neck',dict(kind='cylinder',radiusMm=5.05,heightMm=5.3,centerMm=[0,5,25.65]),color='#171f19',sources=['dimensions','photo-2'],material=dict(metalness=0,roughness=.6))
 plan['geometry'].append(profiles[1])
 return ['housing-front'],['housing-back','back-paper',*heads(plan,[(0,-12)],4)]

def adc(plan,cfg):
 simple_board(plan,32,side='back',offset=(0,-9),size=(10,2.4));grove(plan,32,4.7,cfg['grove']);paper(plan,'back-paper',2,[278,200,523,385],[16,12],[0,7,.175],True)
 solid(plan,'ht396-fixed-header',dict(kind='box',sizeMm=[8.1,10.4,8.1],centerMm=[0,10.8,6.15],cuts=[dict(kind='box',sizeMm=[7.2,10,6.0],centerMm=[0,12.6,6.1])]),'connector','#f1a354',['photo-5','photo-6','photo-7','dimensions'],'Source fixedHT3.96-2P header has one open cavity, two support bosses and square pins. Body/roof/floor/hidden depth estimates; not a pair of closed bores or an attached removable plug.',dict(metalness=0,roughness=.6))
 for i,x in enumerate([-1.98,1.98]):
  solid(plan,'ht396-contact-boss-'+str(i),dict(kind='cylinder',radiusMm=1.25,heightMm=.7,rotationDegrees=[90,0,0],centerMm=[x,8.0,6.2]),'connector','#dc8d3b',['photo-5','photo-7'],'Separate photographed circular rear support around a projecting square pin; dimensions estimated.',dict(metalness=0,roughness=.6))
  solid(plan,'ht396-contact-'+str(i),dict(kind='box',sizeMm=[.45,6.5,.45],centerMm=[x,11.7,6.2]),'connector-contact','#b8b384',['photo-5','photo-7'],'3.96mm published pitch; square contact length/plating/seating estimated, no verified pin1 mating anchor.')
 paper(plan,'terminal-polarity-paper',6,[347,250,453,308],[7,3.8],[0,8.1,10.215])
 return ['housing-front'],['housing-back','back-paper',*heads(plan,[(0,-4)],2)]

def uwb(plan,cfg,src):
 fits=[]
 for n,rois,seed in[(3,[(313,489,352,557,310,522,41),(447,489,488,557,490,522,41)],(399,522)),(4,[(309,493,346,561,305,527,41),(447,494,485,562,488,527,41)],(394,528))]:
  image=cv2.imread(str(src/f'photo-{n}.jpg'));white=(image.min(2)>225).astype(np.uint8);edge=cv2.Canny(white*255,60,120);circles=[]
  for x0,y0,x1,y1,cx,cy,r in rois:
   yy,xx=np.nonzero(edge[y0:y1,x0:x1]);points=np.c_[xx+x0,yy+y0];fn=lambda v:np.sqrt(((points-v[:2])**2).sum(1))-v[2];fit=least_squares(fn,[cx,cy,r]).x;circles.append(dict(centerPx=fit[:2].tolist(),radiusPx=float(fit[2]),rmsPx=float(np.sqrt(np.mean(fn(fit)**2))),samples=len(points),roi=[x0,y0,x1,y1]))
  _,labels=cv2.connectedComponents(white);closed=cv2.Canny((labels==labels[seed[1],seed[0]]).astype(np.uint8)*255,60,120);yy,xx=np.nonzero(closed);points=np.c_[xx,yy];fn=lambda v:np.sqrt(((points-v[:2])**2).sum(1))-v[2];fit=least_squares(fn,[*seed,31]).x;circles.append(dict(centerPx=fit[:2].tolist(),radiusPx=float(fit[2]),rmsPx=float(np.sqrt(np.mean(fn(fit)**2))),samples=len(points),method='Closed white-hole connected component by explicit seed; no unrelated bright components',seedPixel=list(seed)))
  left,right=[np.array(c['centerPx'])for c in circles[:2]];dx,dy=(right-left)/16;bx=np.array([dx,dy])if n==3 else np.array([-dx,-dy]);by=np.array([dy,-dx]);origin=(left+right)/2+by*12;matrix=np.stack([bx,by],1)
  fits.append(dict(photo=n,circles=circles,bx=bx,by=by,origin=origin,inverse=np.linalg.inv(matrix),uv=[bx[0]/800,by[0]/800,origin[0]/800,-bx[1]/800,-by[1]/800,1-origin[1]/800]))
 f=fits[1];to_mm=lambda pt:f['inverse']@(np.array(pt)-f['origin']);pixels=[[326,149],[468,149],[468,239],[504,239],[509,263],[509,488],[488,488],[444,529],[488,570],[509,570],[509,610],[472,643],[319,643],[281,610],[281,570],[304,570],[345,528],[304,487],[281,487],[281,263],[286,239],[326,239]];p=Polygon([to_mm(x)for x in pixels])
 for c in f['circles']:
  centre=to_mm(c['centerPx']);p=p.difference(Point(*centre).buffer(c['radiusPx']/np.linalg.norm(f['bx']),resolution=32))
 board(plan,p,1.6,1,'#171e18','back',(0,-20.2),(10,2.4),notes='Both original photo faces establish appearance and black edges. Combined board-assembly envelope only; carrier/submodule spacing, stackup and layout remainunknown. Annotation over plain lower rear area below the photographed T/5/G row is geometry status, not physical silkscreen.')
 # Major visible MCU has a separate estimated body; leads/minor components on
 # the board photos remain appearance only, with unknown relief.
 f0=fits[0];chip=f0['inverse']@(np.array([400,348])-f0['origin']);chipshape=box(chip[0]-3.4,chip[1]-3.4,chip[0]+3.4,chip[1]+3.4);front=p.difference(box(-5.5,-30,5.5,-15.8)).difference(chipshape)
 for i,q in enumerate([front]if front.geom_type=='Polygon'else front.geoms):photo_surface(plan,'pcb-known-front-'+str(i),3,q,f0['uv'],2.108,notes='Original face pixels clipped to fitted source outline/notches/hole and away from the separately modeled Grove/majorMCU. Gold antenna black oval is printed substrate, not a throughhole. Minor relief and board-stack geometry remainunknown.')
 photo_surface(plan,'pcb-known-back',4,p,f['uv'],1.092,'back')
 solid(plan,'stm32-visible-body',dict(kind='box',sizeMm=[6.8,6.8,1],centerMm=[float(chip[0]),float(chip[1]),2.6]),color='#20271f',sources=['photo-3'],material=dict(metalness=0,roughness=.7),notes='Source-visible square MCU body; width/placement from original face,1mm height estimated. Not native package/PCB CAD; lead heights/hidden solder unverified.')
 photo_surface(plan,'stm32-face-appearance',3,box(chip[0]-3.3,chip[1]-3.3,chip[0]+3.3,chip[1]+3.3),f0['uv'],3.108)
 plan['photoCalibration']=dict(nativeMountCentresMm=[[-8,-12],[8,-12]],sourceOutlinePhoto=4,sourceOutlinePixels=pixels,faces=[dict(photo=x['photo'],circles=x['circles'],pixelBasisX=x['bx'].tolist(),pixelBasisY=x['by'].tolist(),originPixel=x['origin'].tolist(),uvFromMm=x['uv'])for x in fits],uncertainty='±0.4mm silhouette/camera/board-envelope estimates; rotation retained. Photo appearance not native layout/stackup/component-height or optical1:1 fit certification.')
 grove(plan,48,4.7,cfg['grove']);front_film(plan,'front-print-film',[18,28],[0,7.353,7.85]);paper(plan,'front-paper',5,[159,235,296,450],[18,28],[0,7.353,7.925]);paper(plan,'back-paper',6,[310,178,483,477],[16,28],[0,7,.175],True)
 return ['housing-front','front-print-film','front-paper'],['housing-back','back-paper',*heads(plan,[(0,-12)],6)]

ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--output',type=Path,default=ROOT/'web/platform/assets');ap.add_argument('--candidates',type=Path,required=True);a=ap.parse_args();entries=[]
for cfg in CONFIG:
 sku,id=cfg['sku'],cfg['id'];src=a.sources/sku;data=json.loads((src/'prepared.json').read_text());out=a.output/id;out.mkdir(parents=True,exist_ok=True);sources=[];retained=[];seen_schematics=set()
 dimensions=next((s['id']for s in data['sources']if s['kind']=='dimensional-drawing'),None);has_pdf=any(s['kind']=='schematic'and s['archiveName'].endswith('.pdf')for s in data['sources'])
 assert len(data['cadPaths'])==1,'Use exactly the verified regional/SKU structure, not a prefix-matched other product'
 if sku=='U170':assert '_LoRaE220-920/'in data['cadPaths'][0]
 if sku=='U184-US915':assert '_LoRaWAN-US915/'in data['cadPaths'][0]
 for v in data['sources']:
  s=dict(v);sid=s['id']
  if sid==dimensions:s['id']='dimensions'
  schematic=s['kind']=='schematic'and(s['archiveName'].endswith('.pdf')or not has_pdf)and s['sha256']not in seen_schematics
  keep=s['kind']in['manufacturer-cad','license']or sid==dimensions or schematic or(sid.startswith('photo-')and int(sid[6:])in cfg['photos'])
  if schematic:seen_schematics.add(s['sha256'])
  if keep:
   assert sha(src/s['archiveName'])==s['sha256'];atomic(out/s['archiveName'],(src/s['archiveName']).read_bytes());retained.append(dict(file=s['archiveName'],sha256=s['sha256'],sourceId=s['id']))
  else:s['notes']='Original research archive with URL/finalURL/UTC/hash/bytes. RawHTML/vendor contacts/social scripts, third-party component manuals, duplicate giant schematic rasters and unused images are not public frozen-plan dependencies or firmware mirrors.'
  sources.append(s)
 put(out/'source-inputs.json',{**data,'sources':sources});retained.append(dict(file='source-inputs.json',sha256=sha(out/'source-inputs.json'),sourceId='official-docs',notes='Local structured acquisition manifest/tables, not manufacturer CAD.'))
 plan=dict(schemaVersion='1',id=id,sku=sku,retainedInputs=retained,geometry=[],textureSources=[],derivedParts=[],presentation=dict(inspectionGroups=[]),sourceCaseDimensionsMm=[24,cfg['caseLength'],8],dimensions=dict(width=cfg['width'],height=cfg['length'],depth=cfg['depth'],unit='mm',basis='source-case-and-drawing-with-explicit-component-estimates',sourceId='dimensions',scope='Complete module with SMA or joystick/terminal as shown, removable antenna uninstalled. U024-C25mm dome drawing exceeds24mm case/product-table width; native case remains unscaled.'),referencePhotos=[dict(sourceId='photo-'+str(n),file=next(s['archiveName']for s in sources if s['id']=='photo-'+str(n)),view=view,sourceSha256=next(s['sha256']for s in sources if s['id']=='photo-'+str(n)))for n,view in cfg['refs']],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=REV,sourceLicense='M5_Hardware CAD MIT. Manufacturer photos/docs retain original copyrights; component manuals are referenced research originals, not relicensed/mirrored. No firmware binary.',sources=sources),limitations=[])
 mat=np.eye(4)
 if sku=='U170':mat[:3,3]=[-12,-32,3.6]
 elif sku=='U184-US915':mat[:3,3]=[0,-32,8]
 elif sku=='U024-C':mat[:3,3]=[120,0,2.8]
 elif sku=='U013-V11':mat[:3,:3]=np.diag([-1.,1.,-1.]);mat[:3,3]=[-485.2688293457031,-225.22348022460938,8]
 else:mat[:3,3]=[0,0,2.8]
 back_index=0;front_index=2
 for component,name in[(front_index,'housing-front'),(back_index,'housing-back')]:plan['geometry'].append(dict(name=name,kind='stl-component',file='cad-0.stl',component=component,matrixRows=mat.tolist(),role='shell',color='#5c5f58'if sku in['U170','U184-US915']else'#e8e9e5',material=dict(metalness=.04,roughness=.63),basis='manufacturer-cad',sourceIds=['cad-0'],notes='Exact regional/SKU source assembly; displaced print duplicates excluded. Rigid right-handed transform only, no scaling or individual source-part snapping.'))
 if sku in['U170','U184-US915']:front,back=radio(plan,cfg)
 elif sku=='U024-C':front,back=joystick(plan,cfg)
 elif sku=='U013-V11':front,back=adc(plan,cfg)
 else:front,back=uwb(plan,cfg,src)
 plan['presentation']['inspectionGroups']=[dict(id='front-cover',parts=front,offsetMm=[0,0,18],sourceIds=['cad-0','photo-0'],notes='Native front with its actual paper/film moves together. Board, soldered socket, SMA, mode switch, fixed joystick/terminal and source-visible internal components remain fixed; hidden attachment/disassembly mechanics unknown.'),dict(id='back-cover',parts=back,offsetMm=[0,0,-16],sourceIds=['cad-0','photo-0'],notes='Native rear, its print and source-confirmed fastener heads move as one rigid display group. Hidden shafts/threads and real disassembly sequence unverified.')]
 plan['limitations']=['Source-backed visual/knowledge only, no implemented guest route/input/output for this SKU. No firmware binary downloaded or preview animation substituted for behavior.','Native structure geometry is unscaled. Board layout/stackup, component heights, hidden connector moulding/depth and actual mechanical/electrical mating unverified; all derived positions/geometry are explicit estimates.','No browser GPU/WebGL, mini/iframe, real hardware or calibrated1:1 camera registration acceptance. Independent CPU photos are unaligned qualitative references.','Grove shape does not prove electrical compatibility, supply headroom, signals/directions or host pin matrix. No unverified connected cable anchors or interactive controls.',ELECTRICAL[sku]['note']]
 if sku in['U170','U184-US915']:plan['limitations']+=['Default source photos show the module with its removable antenna uninstalled. Native64mm case plus estimated SMA reaches71.4mm; supplied antenna remains a separate documented connection resource, not another counted SKU or falsely connected cable. Thread/depth/supplier and real SMA fit unverified.','Gold visible through the native end slot is part of the brass SMA fixture, not an LED. Gray case, original labels, connector contacts/insulator and optional radio resources have distinct material roles.']
 if sku=='U170':plan['limitations']+=['Only920JP nativeCAD is selected;433 folder sharing theU170prefix is a different regional model. E220 greenbase/metal can original face/internal pigtail/visible DIP use photographed locations and case clearances as estimates, not carrierPCB/native package CAD. Hidden switch height/lead seating and exact shield corner/profile unverified.','Front paper has an actual DIP opening; the back switch graphic is printed source artwork. No mode/AT/packet behavior inferred from the fixed photographed actuators.']
 if sku=='U024-C':plan['limitations']+=['Official product table gives24mm width; independent model drawing labels25mm lower dome, retained at25mm with24mm native case. Complete model target25×48×32mm discloses this source dimension difference rather than shrinking the control.','Gimbal body/curved dome, rounded concave thumb cap and side pot reproduce source-visible profiles only. Heights/fillets, hollow moulding, actual center/force/travel and MCU revision remain unverified. No joystick hotspot or fabricatedADC/I2C update.']
 if sku=='U013-V11':plan['limitations']+=['Orange fixed HT3.96 header keeps one cavity/two contacts/bosses and its actual separate+/- roof label; supplied removable plug is uninstalled, not anotherSKU. Hidden pin1/insertion geometry is unverified; a visible polarity print is not an automatically routed analog wire.']
 if sku=='U100':plan['limitations']+=['Two source bare-board faces establish appearance only. Combined board envelope/majorMCU height are estimates; separate carrier/submodule spacing/layout/stackup and minor component relief remainunknown. Gold antenna black oval is printed substrate, not a physical throughhole.','Front blue circular icon/UWB graphic and back DW1000 diagram are original paper, not an LED, display or simulated positioning state. Continuous paper crosses native cutouts on explicit0.10mm film without fabricated plastic backing.']
 if sku in['U170','U184-US915']:
  plan['completeness']=dict(status='partial',fullIncludedProductModeled=False,scope='Uninstalled-antenna body-only limited visual preview. Supplied functional antenna is not a consumable and is not restored in this model. Native case/SMA pose retained; no invented antenna geometry or mating.',omittedComponentIds=['functional-antenna'])
  plan['omittedComponents']=[dict(id='functional-antenna',role='functional-antenna',includedInProduct=True,modeled=False,basis='official',sourceIds=['official-docs','photo-1'],notes='Supplied functional RF antenna omitted from this body-only preview; not excluded as a consumable. Official body reference pose has it uninstalled; exact antenna geometry/mating/scene placement unverified, no invented connected anchor.')]
  plan['limitations'].insert(0,'未装天线机身有限预览；附送功能天线未在本模型还原（非耗材）。')
 put(out/'model-plan.json',plan);now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');addresses=[0x52]if sku=='U024-C'else[0x48]if sku=='U013-V11'else[];sch=[s['id']for s in sources if s['kind']in['schematic','component-datasheet']]
 facts=[dict(id='identity',label='精确SKU/区域与器件资料',value=dict(sku=sku,controller=cfg['chip']),basis='official',sourceIds=['official-docs']),dict(id='grove-interface',label='模块侧Grove信号/方向',value=dict(protocol=cfg['protocol'],addresses=addresses,black='GND',red='5V input',yellow=cfg['pins'][0],white=cfg['pins'][1],passThrough=False),basis='official',sourceIds=['official-docs']),dict(id='electrical-boundaries',label='公开模块/图纸电气边界，非实测',value=ELECTRICAL[sku],basis='official',sourceIds=['official-docs',*sch]),dict(id='native-source-selection',label='固定SKU结构文件选择',value=dict(repository='https://github.com/m5stack/M5_Hardware',commit=REV,paths=data['cadPaths'],nativeCaseMm=plan['sourceCaseDimensionsMm']),basis='official',sourceIds=['cad-0'])]
 if sku=='U024-C':facts.append(dict(id='drawing-control-overhang',label='图纸罩体直径与产品表宽度差异',value=dict(unit='mm',drawingDomeDiameter=25,publishedProductWidth=24,interpretation='Drawing control overhang exceeds24mm case/product-table width. Display preserves25mm dome instead of shrinking it; actual manufacturing dimensions/fit unverified.'),basis='official',sourceIds=['official-docs','dimensions']))
 for n,table in enumerate(data['tables']):facts.append(dict(id='official-table-'+str(n),label=table['heading'],value=table['rows'],basis='official',sourceIds=['official-docs']))
 software=[v for v in data['links']if any(w in v['heading'].lower()for w in['arduino','easyloader','uiflow','firmware'])and not any(w in v['url']for w in['flow.m5stack.com','arduino.cc'])];facts.append(dict(id='software-and-firmware-investigation',label='官方程序/内部固件调查',value=dict(role='Grove host examples/libraries/test EasyLoader; U024-C/LoRaWAN/UWB have internal MCU/proprietary module firmware, but no standalone ESP32 accessory runtime/default target is established',links=software,defaultAccessoryFirmware=None,downloadedFirmwareBinary=False),basis='official',sourceIds=['official-docs']))
 summary=('未装天线机身有限预览；附送功能天线未在本模型还原（非耗材）。'if sku in['U170','U184-US915']else'')+cfg['chip']+' 功能配件；精确SKU原生外壳、来源印刷/可见组件与接口供电边界。未实现本SKU客体路由。'
 k=dict(schemaVersion='1',id=id,kind='accessory',catalogId=id,title=cfg['name'],summary=summary,summarySourceIds=['official-docs'],updatedAt=now,hardwareRevision=sku+'; exact production subrevision unknown',identity=dict(manufacturer='M5Stack',sku=sku,controller=cfg['chip']),facts=facts,revisions=[],sources=sources,assets=[dict(id='reference-'+str(n),sourceId='photo-'+str(n),role='manufacturer-photo',url=next(s['url']for s in sources if s['id']=='photo-'+str(n)),localUrl='./assets/'+id+'/'+source_file(plan,n))for n in cfg['photos']],unknowns=[dict(id='guest-route',label='本SKU客体输入输出/电气路由',value=None,basis='unknown',sourceIds=[],notes='Visual-only, no physical or guest behavior acceptance.'),dict(id='board-layout-fit-revision',label='PCB布局/层叠/隐藏高度/插合与版次',value=None,basis='unknown',sourceIds=[],notes='CaseCAD and photographed appearance do not establish manufacturing PCB or actual mating/revision compatibility.')],collectionNotes=plan['limitations']+['RawHTML/duplicate huge rasters/third-party datasheets/unused photos remain research-local with originalURL/finalURL/UTC/hash/bytes; public frozen inputs are necessary selected nativeCAD/photos/schematics/dimensions/license and structured manifest. No firmware binary.'])
 put(ROOT/'web/platform/knowledge'/(id+'.json'),k)
 entries.append(dict(schemaVersion='1',id=id,name=cfg['name'],manufacturer='M5Stack',sku=sku,hardwareRevision=k['hardwareRevision'],summary=summary,type='communication'if sku in['U170','U184-US915','U100']else'sensor',controller=cfg['chip'],model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='HY2.0-4P',voltage=5),knowledgeUrl='./knowledge/'+id+'.json',dimensions=plan['dimensions'],visual=dict(status='manufacturer-cad-shell',modelUrl='./assets/'+id+'/model.json',limitations=plan['limitations']),sources=[dict(title=sku+' official documentation',url=next(s.get('resolvedUrl',s['url'])for s in sources if s['id']=='official-docs'),checkedAt=now[:10])],limitations=plan['limitations'],compatibility=dict(simulationSupport='unavailable',notes='Source-backed visual and electrical knowledge only, no guest protocol/input/output or automatic mating.')))
 if sku in['U170','U184-US915']:entries[-1]['visual'].update(completeness=plan['completeness'],omittedComponents=plan['omittedComponents'])
 print(sku,id,'reviewed plan prepared',flush=True)
put(a.candidates,entries)
