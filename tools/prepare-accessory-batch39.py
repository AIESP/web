#!/usr/bin/env python3
"""Freeze five exactSKU motion, RGB-chain, display and cellular accessory plans.
No shared catalog/host/firmware/guest mutation. Native geometry is unscaled;
photo relief/unknown board stackup and connection boundaries stay explicit.
"""
import argparse,datetime,hashlib,json,math,tempfile,importlib.util
from pathlib import Path
import cv2
import numpy as np
import trimesh
from scipy.optimize import least_squares
from shapely.geometry import Point,Polygon,box
from shapely.ops import unary_union
cv2.setNumThreads(1)
ROOT=Path(__file__).resolve().parents[1]
REV='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
CONFIG=[
 dict(sku='U182-LITE',id='m5stack-unit-roller485-lite-u182lite',name='M5Stack Roller485 Lite Unit · U182-Lite',chip='STM32G431CBU6 / DRV8311 / TLI5012BE1000',size=[41,41,40],case=[40.0245,40,15.2],photos=[0,1,2,3,4,5,6,7,8,9,10,11],refs=[(10,'motor face'),(11,'back'),(0,'oblique')],protocol='I2C+RS485',kind='actuator'),
 dict(sku='U163',id='m5stack-unit-neco-u163',name='M5Stack Neco RGB Unit · U163',chip='35×WS2812C-2020 / tactile button',size=[47.1463,44.592,10.1415],case=None,photos=[0,1,2,3,4,5,6,7,8],refs=[(4,'front, one of two packaged boards'),(5,'back, one board'),(8,'oblique, one board')],protocol='RGB-chain+button',kind='output'),
 dict(sku='U160',id='m5stack-unit-hbridge-u160',name='M5Stack H-bridge Unit · U160',chip='STM32F030F4P6 / RZ7899 / MP1584EN',size=[24.0001,56,10.2],case=[24.0001,56,8],photos=[0,1,2,3,4,5,6,7],refs=[(6,'front'),(4,'back'),(0,'oblique')],protocol='I2C',kind='actuator'),
 dict(sku='U221',id='m5stack-addon-display-out-poep4-u221',name='M5Stack PoE-P4 Display Out Add-on · U221',chip='LT8912B / SY8003 / MT9700-N',size=[20.34,62.94,15.54],case=None,photos=[0,1,2,4,5,6,7,8,9,10],refs=[(6,'front'),(4,'back'),(0,'oblique')],protocol='MIPI-DSI+I2C+SDIO+USB',kind='communication'),
 dict(sku='U111-B',id='m5stack-unit-nbiot2-u111b',name='M5Stack NB-IoT 2 Unit · U111-B',chip='SIM7028 / SY8003ADFC',size=[24,71.5,8],case=[24,64,8],photos=[0,1,2,3,4,5,6,7,8],refs=[(6,'front, antenna uninstalled'),(2,'back, antenna uninstalled'),(0,'oblique, antenna uninstalled')],protocol='UART',kind='communication'),
]
ELECTRICAL={
 'U182-LITE':dict(supply='PWR4856–16V or Grove5V per exactLite documentation; no slip-ring/topGrove. Two active supplies are not automatically approved.',grove=dict(black='GND',red='VEXT_5V',yellow='SDA',white='SCL',address=100),powerGraph='J3 pin2PVIN ->LGS5124 buckSYS_5V ->FU3BSMD0805-100-6V ->VEXT_5V/Grove. VEXT_5V ->D4DSK34 ->PVIN. Source networks retained, direction/headroom/backfeed/transient behavior and safe dual-source arbitration unverified.',logic='U2SE8533X2-HF providesMCU_VDD3.3V; R8/R9 each5.1k pullI2C toMCU_VDD. SeparateU3 powersOLED3.3V.',pwr485=dict(connector='HT3.96-4P',pin1='GND',pin2='PVIN6–16V',pin3='B',pin4='A',transceiver='SIT3088EEUA, nonisolated',termination='R16=120ohm acrossA/B, fixed in posted schematic',bias='R14/R15 each5.1k bias toMCU_VDD/GND; FU1/FU2 protection inbus lines'),motor='D3504 200KV, DRV8311HRRWR, TLI5012BE1000; FOC/current/speed/position, source0.5A continuous/1A shorttermphase withoutforcedcooling; no motion/load/thermal simulation',oled='0.66inch64×48 SPI, no framebuffer/guest route',internalFirmware='Linked repositoryREADME isSKU U182 with optional slipring; exactLite production image/protocol revision compatibility not established. No downloaded/flashed binary.',note='Lite has no slipring output or topLEGO/Grove expansion. The two documented power choices are not a proved isolated source merger, RS485 repeater or passiveI2C hub.'),
 'U163':dict(supplyV=5,ledsPerBoard=35,boardsPerPackage=2,chain='J1 pin2yellowIN ->U1…U35 DIN/DOUT ->J2 pin2yellowOUT, active serial regeneration, not yellow passivebus. LED spatial indices not calibrated from schematic alone.',shared='J1/J2 red5V andblackGND directcommon; whitePIN1 directcommon withS1 toGND, no pull-up drawn. Wired button net acrosschain, not a second independent input.',logic='FetchedWS2812C-2020 manual: VDD maximumrating3.7–5.3V, inputabsolute-0.3..VDD+0.7, atVDD5V VIH min2.7V/VILmax0.7V; distinguish absolute from operation and check actualhost VOH/waveform. Not a3.3V wholeboard supply certification.',current='Source5mA perLED,35perboard; not a measured wholeboard or fullwhite transient budget. Manufacturer recommends brightness20 and avoiding prolonged all-on.',connector='Two source-native whiteHY2.0-4P sockets; printed arrows/IN/OUT preserved. No automatic mating/physical pin1 calibration or implemented RGB/button route.',note='Grove RGB serial chain, not I2C/Qwiic or a passiveHub; address-free timing and current budgets still apply. Packaging2boards is not70LED on one board.'),
 'U160':dict(supplyV=5,external='HPWR6–12V externalmotorinput;MAX12V/maximum3A manufacturerclaim is not everyhostGrove or thermal budget',grove=dict(black='GND',red='BUS_5V',yellow='SDA',white='SCL',address=32),logic='HX6306P332MR provides3V3; R15/R16 each10k pullI2C to3V3. Exact STM32 pin VIH/VOH andhostmapping require individual checks.',motorPower='HPWR ->D1 ->MP1584EN buckVCC_5V; S1TA-3530S-A1 selectsHPWR vsVCC_5V toVM viaD7. BUS_5V usesQ1AO3401A/Q2DTC143ZCA/D5 network towardVCC_5V. Preserve sourcegraph; no inferred dual-supply/load current/backfeed approval.',terminal=dict(type='HT3.96-4P',pin1='OUT_P/M+',pin2='OUT_N/M−',pin3='GND',pin4='HPWR'),address='Default0x20, fourSW1bits pulled3V3 via10k andswitchtoGND. Source says configurable, exact production mapping/default mechanical state not inferred from photographed actuators.',protocol='I2C endpoint only; substringcan be modified does not mean CAN. RZ7899 differential motor outputs are notRS485/CAN.',note='ExactU160 original, notU160-V11. External motor/supply terminals are distinct fromGrove I2C. No PWM/brake/load/current/protection/guest register behavior implemented.'),
 'U221':dict(host='UnitPoE-P4 add-on, not another ESP32 host and not Grove/Qwiic',supply='5V from PoE-P4 expansion,3.3V hostrail also exposed; SY8003 derives1.8V. USB andHDMI5V each useMT9700-N switches. USB capacity manufacturer5V0.5A, not an extra independentinput.',interfaces=dict(fpc24='0.5mm pitch, MIPIDSI2Lane/clock+reset/I2C+TPsignals/5V+3V3+GND per source schematic; entire24P mapping retained in source, no genericGrove cable',touch6='0.55-6P:3V3/TP_RST/SYS_SCL/SYS_SDA/TP_INT/GND',usb='USB2.0TypeA hostport, hostUSB1_DP/DN via2.54-6P bus',sd='microSD viahostSDIObus,2.54-9P. SourceSDIO names differ betweendoc table/schematic aliases; preserve per-source mapping, no silently reordered pins.',hdmi='LT8912B MIPIDSI2lane toHDMITypeA;1280×720@60 or1920×1080@30source timing, not implementedrendered output'),i2c='Q1/Q2dual2N7002DW level network with2k pullups on3V3 and1V8 domains; DSI andTMDS differential pairs are notI2C/GPIO routes.',storage='Physicalslot unpopulated in referencepose. No guestcard/SDIO transport exposed by this visual accessory; host runtime card policy remains separate.',note='Bare redPCB with HDMI/USB/FPC/TP/microSD andtwo pin buses. No native exactCAD found in pinnedtree/docs; dimensions/photos constrain explicit estimates, no fabricatedhost/bridge/runtime or display screenshot.'),
 'U111-B':dict(supplyV=5,module='SIM7028, globalCatNB2; notU111SIM7020G. Fetched2021spec2.2–4.3V is baremoduleVBAT, not5VGrove.',power='SY8003ADFC/2.2uH withR4=68k,R5=15k ->3.3V moduleVBAT; NETLIGHT viaQ1SS8050/R1=1k LED network.',uart='115200bps. SchematicGrove pin1NB_TX connectedSIM7028UART1_TXD (hostlabelRX), pin2NB_RX connectedUART1_RXD (hostlabelTX); backpaper/modulePinMap call yellowRXinput/whiteTXoutput. Host/module naming preserved.',logic='No externalUARTleveltranslator shown. IO_1833_SEL drawnGND; fetchedshortspec does not prove exact selectedUART thresholds/5V tolerance. 3.3V regulatorrail and5Vpower are not UART absolute-maximum certificates.',sim='NanoSIM via22ohmseriesR7/8/9 andSMF05CT1G protection; SIM_VCC automaticdomain, notGrovepower or a microSDslot. ReferenceposeSIMuninstalled.',rf='SMAfemale/internalIPEX pigtail, removable suppliedantenna uninstalled in referencepose. No cellularnetwork/certification/operator access simulated or inferred.',note='UARTAT cellular endpoint, not I2C/hub. ExactSKU sourcechip andSIMinterface retained; no network data injection, AT packet emulation, guestUART or ESP32accessory firmware fabricated.'),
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
 if poly.geom_type=='MultiPolygon':
  for i,q in enumerate(poly.geoms):photo_surface(plan,name+'-'+str(i),n,q,uv,z,side,texture,notes)
  return
 plan['derivedParts'].append(dict(id=name,kind='photo-surface',texture=texture or source_file(plan,n),geometry=dict(**rings(poly),uvFromMm=uv,side=side,centerMm=[0,0,z]),basis='image-measurement',sourceIds=['photo-'+str(n),'official-docs'],notes=notes or'Original photo pixels clipped to the named visible surface. Appearance only; geometry/height, color calibration and1:1 optical registration unverified.'))
def rect_photo(plan,name,n,crop,size,center):
 x0,y0,x1,y1=crop;w,h=size;cx,cy,cz=center;sx,sy=(x1-x0)/w,(y1-y0)/h
 photo_surface(plan,name,n,box(cx-w/2,cy-h/2,cx+w/2,cy+h/2),[sx/800,0,((x0+x1)/2-sx*cx)/800,0,sy/800,1-((y0+y1)/2+sy*cy)/800],cz)
def board(plan,poly,z,thickness=1,color='#616963',side='both',offset=(0,0),size=(10,2.5),notes=''):
 b=poly.bounds;plan['derivedParts'].append(dict(id='pcb-main',kind='pcb-placeholder',color=color,geometry=dict(sizeMm=[2*max(abs(b[0]),abs(b[2])),2*max(abs(b[1]),abs(b[3])),thickness],shape='polygon',**rings(poly),centerMm=[0,0,z],labelSide=side,labelSizeMm=list(size),labelOffsetMm=list(offset)),basis='image-measurement'if color!='#616963'else'unknown-layout',sourceIds=['official-docs','photo-0']+(['cad-linked']if plan['sku']=='U163'else []if plan['sku']=='U221'else['cad-0']),notes='No boardCAD/layout or calibrated component heights. Replaceable board envelope and UNKNOWN geometry-status annotation; not physical silkscreen. '+notes))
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


def native(plan,file,component,name,matrix,role='shell',color='#e8e9e5',indices=None,texture=None,kind='stl-component'):
 s=dict(name=name,kind=kind,file=file,matrixRows=np.asarray(matrix).tolist(),role=role,color=color,material=dict(metalness=.05 if role=='shell'else .0,roughness=.65),basis='manufacturer-cad',sourceIds=['cad-linked'if file.endswith('.stp')else'cad-0'],notes='Native manufacturer source triangles retained with one right-handed rigid assembly transform; no scaling or individual snapping. Explicit triangle material partitions are display estimates, not native source material measurements.')
 s.update(dict(component=component)if kind=='stl-component'else dict(components=[component]))
 if indices is not None:s['triangleIndices']=indices
 if texture:s['texture']=texture
 plan['geometry'].append(s)
def ht396(plan,name,width,y,z,direction=1):
 # Four-way fixed header, separate hollow cavity/contacts, not attached mating plug.
 dep=10.4;cen=y-direction*dep/2
 solid(plan,name,dict(kind='box',sizeMm=[width,dep,8.1],centerMm=[0,cen,z],cuts=[dict(kind='box',sizeMm=[width-.9,dep,6],centerMm=[0,cen+direction*1.7,z-.05])]),'connector','#efa157',['photo-0','dimensions'],'Source-visible fixedHT3.96-4P header, one open cavity and four independent square contacts. Roof/floor/side/depth estimates; not a closed plug or verified mating geometry.',dict(metalness=0,roughness=.6))
 for i,x in enumerate(np.arange(4)*3.96-5.94):
  solid(plan,name+'-boss-'+str(i),dict(kind='cylinder',radiusMm=1.2,heightMm=.7,rotationDegrees=[90,0,0],centerMm=[float(x),cen-direction*2.7,z]),'connector','#dc8c3b',['photo-0','dimensions'],'Source-visible circular plastic rear boss, estimateddepth.',dict(metalness=0,roughness=.65))
  solid(plan,name+'-pin-'+str(i),dict(kind='box',sizeMm=[.5,6.5,.5],centerMm=[float(x),cen+direction*1.2,z]),'connector-contact','#c4bc94',['photo-0','dimensions'],'Published3.96mm pitch. Visible square contact plating/length/seating estimated, no verified pin1 or insertion anchor.')
def layer_photo(plan,name,source,quad,physical_bounds,z,poly,side='front',pixels=(600,1400)):
 filename=name+'-rectified.webp';spec=dict(file=filename,sourceId='photo-'+str(source),sourceFile=source_file(plan,source),quad=quad,pixels=list(pixels))
 if plan['sku']in['U160','U111-B']:
  im=cv2.imread(str(a.sources/plan['sku']/source_file(plan,source)));b,g,r=[im[:,:,i].astype(float)for i in range(3)];green=((g>r*1.08)&(g>b*1.02)&(g>40)).astype(np.uint8);contours,_=cv2.findContours(green,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);outline=max(contours,key=cv2.contourArea);spec['includePolygon']=cv2.approxPolyDP(outline,.65,True)[:,0,:].tolist();seed=(497,549)if plan['sku']=='U160'else(199,285);white=(im.min(2)>225).astype(np.uint8);_,labels=cv2.connectedComponents(white);component=(labels==labels[seed[1],seed[0]]).astype(np.uint8);holes,_=cv2.findContours(component,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);hole=max(holes,key=cv2.contourArea);assert cv2.contourArea(hole)<5000,'Only the closed centralwhitehole, never the sourcebackground';spec['excludePolygons']=[cv2.approxPolyDP(hole,.5,True)[:,0,:].tolist()]
 plan['textureSources'].append(spec)
 x0,y0,x1,y1=physical_bounds
 uv=[1/(x1-x0),0,-x0/(x1-x0),0,1/(y1-y0),-y0/(y1-y0)]if side=='front'else[-1/(x1-x0),0,x1/(x1-x0),0,1/(y1-y0),-y0/(y1-y0)]
 photo_surface(plan,name,source,poly,uv,z,side,filename,'Original source face rectified from four explicit physical/source landmarks and clipped away from holes and separately raised components. Planar minor relief, board outline/camera registration and physical placement are estimates, not native layout/stackup or1:1 optical acceptance.')
 return filename,uv

def roller(plan,cfg):
 mat=np.eye(4);mat[:3,:3]=np.diag([-1.,-1.,1.]);mat[:3,3]=[-1.08721351623535,0,42.25]
 native(plan,'cad-0.stl',2,'housing-upper',mat,color='#727770');native(plan,'cad-0.stl',0,'housing-back',mat,color='#727770');native(plan,'cad-0.stl',5,'native-light-diffuser',mat,'optical','#cfd0be')
 p=box(-17.2,-17.2,17.2,17.2)
 for x in[-16,16]:
  for y in[-16,16]:p=p.difference(Point(x,y).buffer(3.5,resolution=20))
 board(plan,p,7.7,1,'#616963','back',(0,12.3),(15,3),notes='Case-constrained hidden controlPCB envelope; no boardlayout CAD or exposed face photograph. Real native cover/diffuser kept separately, no invented component layout.')
 # Motor visible outer geometry only, dimensions from exactLite drawing.
 solid(plan,'motor-fixed-stator',dict(kind='cylinder',radiusMm=19.8,heightMm=9.1,centerMm=[0,0,19.85],cuts=[dict(kind='cylinder',radiusMm=4.8,heightMm=12,centerMm=[0,0,19.85])]),'motor-fixed','#181c1a',['dimensions','photo-5'],'Source3504 motor withØ41 outer rotor/40mm case.9.1mm fixed section/hidden interior are estimates, no windings/magnets/encoder mechanism invented.',dict(metalness=.7,roughness=.42))
 cuts=[dict(kind='cylinder',radiusMm=4.8,heightMm=25,centerMm=[0,0,29])]
 for t in np.arange(4)*math.pi/2+math.pi/4:cuts.append(dict(kind='cylinder',radiusMm=1.5,heightMm=3.3,centerMm=[float(8*math.cos(t)),float(8*math.sin(t)),39]))
 for z in[29.0,34.5]:cuts.append(dict(kind='compound',children=[dict(kind='cylinder',radiusMm=21,heightMm=.65,centerMm=[0,0,z],cuts=[dict(kind='cylinder',radiusMm=20.05,heightMm=1,centerMm=[0,0,z])])]))
 solid(plan,'motor-outer-rotor',dict(kind='cylinder',radiusMm=20.5,heightMm=22.5,centerMm=[0,0,28.75],cuts=cuts),'motor-rotor','#121614',['dimensions','photo-10','photo-5'],'Source drawingØ41/40mm completeheight. Groove depth/segmentation and four visible recesses are appearance estimates; no kinematics, physical load or sensor output. Black motor is not mutable plasticcase.',dict(metalness=.7,roughness=.38))
 solid(plan,'motor-visible-bearing-ring',dict(kind='cylinder',radiusMm=5.5,heightMm=1.0,centerMm=[0,0,39.5],cuts=[dict(kind='cylinder',radiusMm=4.8,heightMm=1.5,centerMm=[0,0,39.5])]),'motor-metal','#aab2ab',['photo-10','dimensions'],'Visible annular bearing/shaft lip appearance. Hidden shaft and bearing mating dimensions remainunknown.')
 # One externalGrove on side; noLite slipring output.
 g=dict(id='grove-main',kind='connector-visual',connectorType='HY2.0-4P',housingColor='#a4433e',allowConnections=False,geometry=dict(centerMm=[-20,0,7.1],rotation=[0,-math.pi/2,-math.pi/2]),basis='image-measurement',sourceIds=['photo-5','official-docs'],notes='Single source-visible sideGrove. Pin1/insertion and exact recess unverified; no cable or rotating outlet anchor.');plan['derivedParts'].append(g)
 ht396(plan,'pwr485-fixed-header',16,-20,4.25,-1)
 # Source backface is physically paper except OLED window/button/moulded marks.
 paper(plan,'grove-pin-paper',11,[545,347,630,461],[7.2,9.7],[-15.8,0,.175],True)
 paper(plan,'pwr485-pin-paper',11,[306,522,495,626],[16,8.8],[0,-14.8,.175],True)
 solid(plan,'oled-glass-unlit',dict(kind='box',sizeMm=[14.3,10.8,.35],centerMm=[0,-.8,1.8],radiusMm=.5),'screen','#050807',['photo-11','official-docs'],'Source blank0.66inch OLED cover, not a firmware screenshot.64×48 SPI pixels/guest display are unavailable. Glass/support thickness/hidden mounting are estimates.',dict(metalness=.1,roughness=.32))
 for i,(x,y)in enumerate([(-10,8), (10,8),(-10,-8),(10,-8)]):
  solid(plan,'rear-screw-'+str(i),dict(kind='cylinder',radiusMm=1.6,heightMm=.7,centerMm=[x,y,.35],cuts=[dict(kind='polygon',outlineMm=[[.6*math.cos(t),.6*math.sin(t)]for t in np.arange(6)*math.pi/3],heightMm=.5,centerMm=[x,y,.08])]),'fastener','#aab2ab',['photo-11','dimensions'],'Four actually photographed rear heads only. Exactdrive/head/shaft/thread estimates, not emptyhole count.')
 plan['presentation']['inspectionGroups']=[dict(id='upper-case',parts=['housing-upper'],offsetMm=[0,0,17],sourceIds=['cad-0'],notes='Native uppercase only; motor andboard fixed for display, physical motor dismantling unverified.'),dict(id='rear-case',parts=['housing-back','native-light-diffuser','grove-pin-paper',*[f'rear-screw-{i}'for i in range(4)]],offsetMm=[0,0,-16],sourceIds=['cad-0','photo-11'],notes='Native rear/diffuser/attached prints move rigidly; OLED/controlboard/soldered sockets with thePWR485label and motor remainfixed. PWR485label is on the independentlyestimated header rearfloor atZ0.2, not on unsupported nativecasewindow. Hidden attachment/real disassembly order not certified.')]

def neco(plan,cfg,src):
 spec=importlib.util.spec_from_file_location('onboard_helper',ROOT/'tools/onboard-lane-01.py');h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h);meshes=h.load_parts(src/'cad-linked.stp');assert len(meshes)==2
 m=meshes[0];v=m.vertices[m.faces];cz=v[:,:,2].mean(1);xy=v[:,:,:2].mean(1);front=np.all(np.abs(v[:,:,2])<1e-6,1);rear=np.all(np.abs(v[:,:,2]+1.00148)<1e-5,1);ledtop=np.all(np.abs(v[:,:,2]-.84)<1e-5,1)
 groups={'pcb-native-front':front,'pcb-native-back':rear,'led-native-top':ledtop};used=front|rear|ledtop
 # Native source has no material colors; these source-photo regional partitions
 # preserve every triangle, without claiming netlist or LED spatial indices.
 regions={'native-button-actuator':(cz<-1.45)&(xy[:,0]>29.7)&(xy[:,0]<33.5)&(xy[:,1]>32.3)&(xy[:,1]<36.3),'native-led-package':cz>0,'native-grove-housings':(cz<-1.00147)&(xy[:,0]>16)&(xy[:,0]<30)&(xy[:,1]>8)&(xy[:,1]<23),'native-mount-inserts':(cz<-1.00147)&(xy[:,1]<8)&(((xy[:,0]-9.57682)**2+(xy[:,1]-4.7)**2<12)|((xy[:,0]-37.57682)**2+(xy[:,1]-4.7)**2<12))}
 for name,mask in regions.items():groups[name]=mask&~used;used|=mask
 groups['native-pcb-and-minor-components']=~used;groups={k:v for k,v in groups.items()if v.any()}
 mat=np.eye(4);mat[:3,3]=[-23.57682068154188,-22.295999526975,9.301479936166]
 # Fit the two printed clear mounting holes in each original orthographic face.
 calibration=[]
 for n,seeds in[(4,[(129,650),(669,650)]),(5,[(128,650),(668,653)])]:
  im=cv2.imread(str(src/f'photo-{n}.webp'));white=(im.min(2)>220).astype(np.uint8);_,labels=cv2.connectedComponents(white);circles=[]
  for x,y in seeds:
   c=(labels==labels[y,x]).astype(np.uint8);edge=cv2.Canny(c*255,60,120);yy,xx=np.nonzero(edge);select=(abs(xx-x)<24)&(abs(yy-y)<24);pts=np.c_[xx[select],yy[select]];fn=lambda q:np.sqrt(((pts-q[:2])**2).sum(1))-q[2];fit=least_squares(fn,[x,y,17]).x;circles.append(dict(centerPx=fit[:2].tolist(),radiusPx=float(fit[2]),samples=len(pts),rmsPx=float(np.sqrt(np.mean(fn(fit)**2)))))
  left,right=[np.array(c['centerPx'])for c in circles];step=(right-left)/43;bx=step if n==4 else-step;by=np.array([step[1],-step[0]]);origin=(left+right)/2-by*(-19.695999526975)
  corners=[[-25,24],[25,24],[25,-23],[-25,-23]]if n==4 else[[25,24],[-25,24],[-25,-23],[25,-23]];quad=[(origin+bx*x+by*y).tolist()for x,y in corners];filename=f'pcb-face-{n}-rectified.webp';dark=(im.min(2)<170).astype(np.uint8);contours,_=cv2.findContours(dark,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);contour=max(contours,key=cv2.contourArea);outline=cv2.approxPolyDP(contour,.7,True)[:,0,:].tolist();plan['textureSources'].append(dict(file=filename,sourceId='photo-'+str(n),sourceFile=f'photo-{n}.webp',quad=quad,pixels=[800,752],includePolygon=outline));calibration.append(dict(photo=n,clearMountPitchMm=43,circles=circles,pixelBasisX=bx.tolist(),pixelBasisY=by.tolist(),originPx=origin.tolist(),outputBoundsMm=[-25,-23,25,24],uncertainty='SourceCAD clearholes and originalphoto calibration; +/-0.4mm optical/outline and unknown minorrelief, not layout/stackup certification.'))
 palette={'native-button-actuator':'#d1b52d','pcb-native-front':'#171d18','pcb-native-back':'#171d18','led-native-top':'#d8ded4','native-led-package':'#d9ded3','native-grove-housings':'#e4e7db','native-mount-inserts':'#b28f33','native-pcb-and-minor-components':'#171d18'}
 for name,mask in groups.items():
  tex=None
  if name in['pcb-native-front','pcb-native-back','led-native-top']:
   back=name=='pcb-native-back';tex=dict(file=f'pcb-face-{5 if back else 4}-rectified.webp',projection='xy',side='back'if back else'front',boundsMm=[-25,-23,25,24],mode='decal',zPlanesMm=[8.3 if back else 10.141479936166 if name=='led-native-top'else 9.301479936166],zToleranceMm=.0001,minNormalZ=.9999)
  native(plan,'cad-linked.stp',0,name,mat,'pcb-native'if name.startswith('pcb-')or name=='native-pcb-and-minor-components'else'connector'if'grove'in name else'component',palette[name],np.nonzero(mask)[0].tolist(),tex,'step-components')
 native(plan,'cad-linked.stp',1,'native-button-open-shell',mat,'button','#bcbeb2',texture=dict(file='pcb-face-5-rectified.webp',projection='xy',side='back',boundsMm=[-25,-23,25,24],mode='decal',minZMm=6.6,maxZMm=8.85,minNormalZ=.9999),kind='step-components')
 solid(plan,'neco-visible-button-actuator',dict(kind='box',sizeMm=[3.2,3.2,.5],centerMm=[8,12,6.45],rotationDegrees=[0,0,30]),'button','#d8b829',['photo-5','cad-linked'],'Source-visible yellowtactile actuator absent fromopen sourcebuttonframe. Width/height/location are explicit photo/nativeframe estimates, fixedpose only; no inputhotspot/guestbutton.',dict(metalness=0,roughness=.6))
 plan['sourceTrianglePartitions']=[dict(file='cad-linked.stp',component=0,expectedTriangles=len(m.faces),parts=list(groups))]
 # Small status carrier below native board. It is not a substitute blank board.
 board(plan,box(-7,9,3,12),8.296,0.001,'#171d18','back',(-2,10.5),(9,2.2),notes='NativeSTEP board/components remain present and sourced; this0.001mm rear status carrier only hostsUNKNOWN for unverified stackup/electricallayout/hiddenrelief. It does not replace realCAD or pretend actualsilkscreen.')
 plan['photoCalibration']=dict(nativeTransform=mat.tolist(),faces=calibration,sourceTopology='All1native solid triangles and1orphan open shell retained. No native materialcolors, source-photo regional material assignment is explicit estimate.',spatialLedOrder='No LEDIndex or emitted colors registered; CAD placements do not prove schematic U1..35 spatial order.')
 plan['presentation']['inspectionGroups']=[]
def quad_calibration(plan,n,source_points,world_points,bounds,pixels):
 H=cv2.getPerspectiveTransform(np.asarray(world_points,np.float32),np.asarray(source_points,np.float32));x0,y0,x1,y1=bounds;corners=np.array([[[x0,y1],[x1,y1],[x1,y0],[x0,y0]]],np.float32);quad=cv2.perspectiveTransform(corners,H)[0].tolist()
 plan.setdefault('photoCalibration',{})['photo-'+str(n)]=dict(sourceLandmarksPx=source_points,estimatedWorldLandmarksMm=world_points,worldToPixelRows=H.tolist(),outputBoundsMm=bounds,uncertainty='Explicit four-point planar estimate constrained by native case/visible board. +/-0.7mm outline/componentposition; perspective/relief/stackup not calibrated.')
 inverse=np.linalg.inv(H)
 def point(px):
  q=inverse @ np.array([*px,1]);return(q[:2]/q[2]).tolist()
 return quad,point

def hbridge(plan,cfg,src):
 mat=np.eye(4);mat[:3,3]=[0,-28,8]
 native(plan,'cad-0.stl',0,'housing-front',mat);native(plan,'cad-0.stl',3,'housing-back',mat)
 p=box(-10.5,-26.5,10.5,24.5)
 for x,y,r in[(-8,-16,3.8),(8,-16,3.8),(0,-16,3.1)]:p=p.difference(Point(x,y).buffer(r,resolution=28))
 board(plan,p,1.6,1,'#176346','back',(0,-23),(12,2.8),notes='Only sourcefront boardphoto establishes greenappearance. Outline/holes/thickness/stackup are case-constrained estimates, no rearCAD/layout or invented rear traces.')
 grove(plan,56,4.7,'#a53e45');ht396(plan,'motor-fixed-header',16,28,6.15,1)
 bounds=[-11,-27,11,25];quad,pt=quad_calibration(plan,7,[[193,322],[387,231],[570,469],[373,571]],[[-10.5,24.5],[10.5,24.5],[10.5,-7],[-10.5,-7]],bounds,[600,1418])
 items=[('mcu-visible',[449,481],[6.3,6.3],1.1,'#20271e'),('rz7899-visible',[373,288],[5.2,4.4],1.4,'#20271e'),('buck-visible',[270,330],[5.0,4.5],1.1,'#20271e'),('inductor-visible',[342,347],[6.6,6.6],2.7,'#71776b'),('address-dip-visible',[363,479],[5.7,7.0],3.5,'#494b27'),('vm-switch-visible',[450,386],[7,3.8],3.4,'#d3d6cc')]
 front=p.difference(box(-6,-30,6,-21.5)).difference(box(-9,17.5,9,30));pieces=[]
 for name,pix,size,h,color in items:
  x,y=pt(pix);poly=box(x-size[0]/2,y-size[1]/2,x+size[0]/2,y+size[1]/2);front=front.difference(poly.buffer(.12));pieces.append((name,poly,h))
  solid(plan,name,dict(kind='box',sizeMm=[*size,h],centerMm=[x,y,2.1+h/2]),'component',color,['photo-7'],name+' source-visible body; height/placement are explicit photo estimates. No register/control/defaultstate or hidden leads/layout inferred.',dict(metalness=.05 if 'inductor'not in name else .25,roughness=.65))
 filename,uv=layer_photo(plan,'pcb-known-front',7,quad,bounds,2.108,front,pixels=(600,1418))
 for name,poly,h in pieces:photo_surface(plan,name+'-source-face',7,poly,uv,2.108+h,texture=filename,notes='Original source face kept on separately raised estimated component. Mode/voltage/address actuator appearance is not an interactive or verified factory state; no layout/height calibration.')
 front_film(plan,'front-print-film',[16,26.6],[0,2.4,7.85]);paper(plan,'front-paper',6,[160,247,319,510],[16,26.6],[0,2.4,7.925])
 # Posted back paper spans native source windows; explicitly separate film.
 solid(plan,'back-print-film',dict(kind='box',sizeMm=[16,36,.1],centerMm=[0,7,.25]),'film','#ddddda',['photo-4','cad-0'],'0.10mm explicit film supporting source-continuous rearprint over native recess/windows; no fabricated plastic backing/adhesive mechanics.',dict(metalness=0,roughness=.8));paper(plan,'back-paper',4,[311,125,487,521],[16,36],[0,7,.175],True)
 plan['presentation']['inspectionGroups']=[dict(id='front-cover',parts=['housing-front','front-print-film','front-paper'],offsetMm=[0,0,18],sourceIds=['cad-0','photo-6']),dict(id='back-cover',parts=['housing-back','back-print-film','back-paper',*heads(plan,[(0,-16)],4)],offsetMm=[0,0,-16],sourceIds=['cad-0','photo-4'])]

def nbiot(plan,cfg,src):
 mat=np.eye(4);mat[:3,3]=[0,-32,8];native(plan,'cad-0.stl',2,'housing-front',mat,color='#5c5f58');native(plan,'cad-0.stl',0,'housing-back',mat,color='#5c5f58')
 p=box(-10.5,-30.5,10.5,25.5)
 for x,y,r in[(-8,-20,3.6),(8,-20,3.6),(0,-20,3),(-8,26,2.6),(8,26,2.6)]:p=p.difference(Point(x,y).buffer(r,resolution=24))
 board(plan,p,1.6,1,'#17664a','back',(0,-26.5),(12,3),notes='Source-visible front only, greenedges. Unknownrear/layout/stackup/minorrelief; SIM7028 package andnanoSIMholder separate source-visible estimates.')
 grove(plan,64,4.7,'#079eb1');sma(plan)
 # ExactSKU overall71.5 includes7.5mm SMA beyond64mm case.
 for s in plan['geometry']:
  if s['name']=='sma-brass-shaft':s['shape']['heightMm']=13.5;s['shape']['centerMm'][1]=32.75;s['shape']['cuts'][0]['centerMm'][1]+=.1
  if s['name']in['sma-dielectric','sma-female-contact']:
   s['shape']['centerMm'][1]+=.1
   for cut in s['shape'].get('cuts',[]):cut['centerMm'][1]+=.1
 bounds=[-11,-31,11,26];quad,pt=quad_calibration(plan,7,[[224,200],[95,296],[402,537],[519,441]],[[-10.5,-30.5],[10.5,-30.5],[10.5,25.5],[-10.5,25.5]],bounds,[600,1554])
 front=p.difference(box(-6,-34,6,-24));pieces=[]
 for name,pix,size,h,color in[('sim7028-module',[293,338],[15.7,17.6],2.4,'#b5bcae'),('nano-sim-holder',[417,444],[14,15.2],1.8,'#aeb6a9')]:
  x,y=pt(pix);shift=.9 if name=='sim7028-module'else 0.;oldpoly=box(x-size[0]/2,y-size[1]/2,x+size[0]/2,y+size[1]/2);y+=shift;poly=box(x-size[0]/2,y-size[1]/2,x+size[0]/2,y+size[1]/2);front=front.difference(oldpoly.union(poly).buffer(.12));pieces.append((name,poly,h,shift));plan['photoCalibration'].setdefault('componentClearanceOffsetsMm',{})[name]=[0,shift,0];solid(plan,name,dict(kind='box',sizeMm=[*size,h],centerMm=[x,y,2.1+h/2],radiusMm=.25),'component',color,['photo-7','component-datasheet-2'],'Source-visible module/emptyNanoSIM holder outline and raisedbody. Photo-calibrated position/height/hidden contacts are estimates, not exact package orPCB CAD. SIM7028 body has an explicit+0.9mmY case-clearance offset from four-pointphoto estimate; originalface pixels follow the same offset. No insertedSIM or cellularguestbehavior.')
 filename,uv=layer_photo(plan,'pcb-known-front',7,quad,bounds,2.108,front,pixels=(600,1554))
 for name,poly,h,shift in pieces:
  shifted_uv=list(uv);shifted_uv[5]-=shift*uv[4];photo_surface(plan,name+'-source-face',7,poly.buffer(-.15,join_style=2),shifted_uv,2.108+h,texture=filename,notes='Original unobstructed source metal/printed face at separate estimated component height. QR andchipprint are official productphotograph, not userdevice data; noSIM card inserted/guesttransport.')
 points=[[8,12,3.3],[9.1,17.5,3.4],[8.5,23,3.6],[3,26.5,3.9],[0,27.0,4]];solid(plan,'internal-rf-pigtail',dict(kind='compound',children=[dict(kind='rod',startMm=x,endMm=y,radiusMm=.45)for x,y in zip(points,points[1:])]),'internal-cable','#171b17',['photo-7'],'Source-visible IPEXtoSMA blackinternalwire; actualbend/length/termination/depth estimated, no external cable orRFroute.',dict(metalness=0,roughness=.7))
 front_film(plan,'front-print-film',[16,36],[0,3,7.85]);paper(plan,'front-paper',6,[184,258,313,548],[16,36],[0,3,7.925]);paper(plan,'back-paper',2,[335,260,466,553],[16,36],[0,3,.175],True)
 plan['presentation']['inspectionGroups']=[dict(id='front-cover',parts=['housing-front','front-print-film','front-paper'],offsetMm=[0,0,18],sourceIds=['cad-0','photo-6']),dict(id='back-cover',parts=['housing-back','back-paper',*heads(plan,[(-8,26),(8,26),(0,-20)],2)],offsetMm=[0,0,-16],sourceIds=['cad-0','photo-2'])]
def display_out(plan,cfg,src):
 outline=[[-9,30],[9,30],[9,20],[10,18.7],[10,-29.3],[9.3,-30],[-9.3,-30],[-10,-29.3],[-10,18.7],[-9,20]];p=Polygon(outline).difference(box(-7,-19.1,7,-17.1));board(plan,p,8.85,.62,'#a42929','back',(0,-22.4),(12,2.2),notes='Bare red board:20mm width/60mm length and0.62mm thickness are dimensiondrawing labels. Neck/chamfer/slot and componentplacement estimates; no nativePCB/layout/stackup engineering file. UNKNOWN on a plain band below slot, not a fake silkscreen.')
 # Physical board plane and major source-visible bodies. Whole module dimension
 # includes6mm pin tails and theUSB metal roof, not a generic red box.
 bounds=[-10.2,-32,10.2,32];quad,pt=quad_calibration(plan,6,[[465,188],[733,188],[733,996],[465,996]],[[-10,30],[10,30],[10,-30],[-10,-30]],bounds,[612,1812]);front=p
 components=[('lt8912b-visible',[594,474],[7.4,7.4],1.0,'#20281f'),('oscillator-visible',[550,591],[3.2,4.0],.8,'#aaa68a')]
 planes=[]
 for name,pixel,size,h,color in components:
  x,y=pt(pixel);poly=box(x-size[0]/2,y-size[1]/2,x+size[0]/2,y+size[1]/2);front=front.difference(poly.buffer(.1));solid(plan,name,dict(kind='box',sizeMm=[*size,h],centerMm=[x,y,9.16+h/2]),'component',color,['photo-6'],name+' source-visible estimated body/height/position. No hiddenlead/layout or conversionclock modeled.',dict(metalness=.05 if'lt8912'in name else .5,roughness=.6));planes.append((name,poly,9.168+h))
 for q in[box(-7.6,20.3,7.6,32),box(-6.7,-33,6.7,-20.6),box(-8.5,-11.3,8.5,-5.8),box(6.1,-1.4,10.5,4.4)]:front=front.difference(q)
 filename,uv=layer_photo(plan,'pcb-known-front',6,quad,bounds,9.168,front,pixels=(612,1812))
 for name,poly,z in planes:photo_surface(plan,name+'-source-face',6,poly,uv,z,texture=filename)
 # USB2.0TypeA: open mouth at-Y, black tongue and4contacts retained separately.
 solid(plan,'usb-a-metal-shell',dict(kind='box',sizeMm=[13.1,10.8,6.12],centerMm=[0,-26.07,12.48],cuts=[dict(kind='box',sizeMm=[12.2,10.8,5.15],centerMm=[0,-27.1,12.38])]),'connector','#a8afa7',['photo-5','photo-6','photo-9','dimensions'],'SourceTypeA metalroof/openmouth.6.12mm drawingheight, outerwidth/depth/relief and hiddenmoulding estimates. No closedfront or attachedplug/hostroute.')
 solid(plan,'usb-a-tongue',dict(kind='box',sizeMm=[10.0,7.7,1.45],centerMm=[0,-26.8,13.55]),'connector-insulator','#20261e',['photo-9','dimensions'],'Source-visible TypeA tongue; no physicalinsertion tolerance or USB guesthost.',dict(metalness=0,roughness=.65))
 for i,x in enumerate([-3,-1,1,3]):solid(plan,'usb-a-contact-'+str(i),dict(kind='box',sizeMm=[.8,6.1,.12],centerMm=[x,-27.1,12.765]),'connector-contact','#b8ad71',['photo-9'],'Four source-visible contacts. Displaydimensions/plating estimated, no proven physicalpin1/mating.')
 # HDMITypeA has a source-trapezoid mouth, not another rectangularUSB.
 outer=[[-7.4,-2.9],[7.4,-2.9],[7.4,1.8],[6.1,2.9],[-6.1,2.9],[-7.4,1.8]];inner=[[-6.9,-2.4],[6.9,-2.4],[6.9,1.5],[5.8,2.4],[-5.8,2.4],[-6.9,1.5]]
 solid(plan,'hdmi-a-metal-shell',dict(kind='polygon',outlineMm=outer,heightMm=10.8,rotationDegrees=[90,0,0],centerMm=[0,26.07,12.32],cuts=[dict(kind='polygon',outlineMm=inner,heightMm=10.9,rotationDegrees=[90,0,0],centerMm=[0,27.1,12.32])]),'connector','#a7afa7',['photo-5','photo-6','dimensions'],'Separate sourceHDMITypeA trapezoidmetal mouth,5.8mm drawingheight. Hidden supplier/depth/shape and insertion/mating estimated, noHDMIguesttransport.')
 solid(plan,'hdmi-a-tongue',dict(kind='box',sizeMm=[11.3,8.4,.75],centerMm=[0,27.0,12.0]),'connector-insulator','#242b22',['photo-5'],'Source-visible darktongue, approximateheight/seat, not electricalrouting.',dict(metalness=0,roughness=.7))
 for row,z in enumerate([11.58,12.42]):
  for i in range(10 if row==0 else 9):solid(plan,f'hdmi-contact-{row}-{i}',dict(kind='box',sizeMm=[.23,6.8,.09],centerMm=[(i-(4.5 if row==0 else 4))*1.0,27.8,z]),'connector-contact','#b8ae76',['photo-5','official-docs'],'HDMITypeA19-contact display; exact moulding/mating, signalintegrity and pin1 unverified.')
 # Original top metal pixels, independently supported by the estimated roofs.
 plan['textureSources'].append(dict(file='usb-roof-rectified.webp',sourceId='photo-6',sourceFile='photo-6.webp',quad=[[507,896],[683,896],[683,1025],[507,1025]],pixels=[500,406]))
 photo_surface(plan,'usb-roof-source-face',6,box(-6.25,-31.15,6.25,-21.0),[.9998/12.5,0,.5,0,.9998/10.15,.0001+31.15*.9998/10.15],15.548,texture='usb-roof-rectified.webp',notes='Original USB metal-roof pixels at separate roofheight, clippedinside footprint. Springrelief/opticalregistration uncalibrated, no invented print.')
 plan['textureSources'].append(dict(file='hdmi-roof-rectified.webp',sourceId='photo-6',sourceFile='photo-6.webp',quad=[[509,166],[685,166],[685,310],[509,310]],pixels=[500,415]))
 photo_surface(plan,'hdmi-roof-source-face',6,box(-5.9,20.9,5.9,30.7),[.9998/11.8,0,.5,0,.9998/9.8,.0001-20.9*.9998/9.8],15.228,texture='hdmi-roof-rectified.webp',notes='Original HDMI topmetal pixels on its raised roof. Hidden tabs/relief remainestimates.')
 # 24P FPC/6P touch interfaces are separately open slots, sourceunplugged pose.
 solid(plan,'fpc24-housing',dict(kind='box',sizeMm=[16.5,5.1,2.1],centerMm=[0,-8.45,10.21],cuts=[dict(kind='box',sizeMm=[14.4,3.5,.6],centerMm=[0,-10.0,10.0])]),'connector','#dce2d7',['photo-6','dimensions'],'24P0.5mm FPC connector. Separateopenings/latch/contacts visible, hidden moulding/depth/insertion/actualpin1 unverified; no FPC cable attached.',dict(metalness=0,roughness=.65))
 solid(plan,'fpc24-latch',dict(kind='box',sizeMm=[15.3,1.4,.65],centerMm=[0,-10.55,10.98]),'connector','#20271f',['photo-6'],'Source-visible blacklatch, fixedsourcepose only, no FPC inputcontrol.',dict(metalness=0,roughness=.65))
 for i in range(24):solid(plan,'fpc24-contact-'+str(i),dict(kind='box',sizeMm=[.18,2,.09],centerMm=[(i-11.5)*.5,-9.2,9.745]),'connector-contact','#b6af80',['photo-6','official-docs'],'Published0.5mm pitch, contactdepthestimated, no pinmapping/mating acceptance.')
 solid(plan,'touch6-housing',dict(kind='box',sizeMm=[3.0,5.0,1.65],centerMm=[8.0,1.4,9.985],cuts=[dict(kind='box',sizeMm=[2.4,3.8,.6],centerMm=[8.8,1.4,9.8])]),'connector','#dce2d7',['photo-6','official-docs'],'Source0.55-6P touch connector, estimated openmouth/body. Not aGrove/Qwiic plug or interchangeableFPC.',dict(metalness=0,roughness=.65))
 for i in range(6):solid(plan,'touch6-contact-'+str(i),dict(kind='box',sizeMm=[1.5,.16,.08],centerMm=[8.4,1.4+(i-2.5)*.55,9.55]),'connector-contact','#b6af80',['photo-6','official-docs'],'Sixsourcevisible touchcontacts, published0.55pitch; hiddenlength/seat/plating estimated, no physicalpin1 or routedtouch input.')
 # Original backside calibration/printedQR is public sourcephoto, not user data.
 # Back imageX is reversed relative physicalX, sourceplanes keep that flip.
 backquad,_=quad_calibration(plan,4,[[738,188],[466,188],[466,1006],[738,1006]],[[-10,30],[10,30],[10,-30],[-10,-30]],bounds,[612,1812]);backquad=[backquad[i]for i in[1,0,3,2]];back=p.difference(box(-10,-16,6.8,-.4))
 for x,count in[(-8.55,9),(8.55,6)]:
  y0=17.5;y1=y0-(count-1)*2.54;back=back.difference(box(x-1.65,y1-1.5,x+1.65,y0+1.5))
  solid(plan,'pin-bus-plastic-'+str(count),dict(kind='box',sizeMm=[3.24,count*2.54,2.54],centerMm=[x,(y0+y1)/2,7.27]),'connector','#1d251c',['photo-4','dimensions'],'Source2.54mm9P SDIO/6P USB-power bus. Separatetails6mm andplasticwidth estimates constrained by20.34total, no automatically exposedpins or physicalfit.',dict(metalness=0,roughness=.7))
  for i in range(count):solid(plan,f'pin-bus-{count}-{i}',dict(kind='box',sizeMm=[.7,.7,9.4],centerMm=[x,y0-i*2.54,4.7]),'connector-contact','#a8afa3',['photo-4','dimensions'],'Drawing0.7mm squaretail/6mm exposedlength,2.54pitch; actualbending/seat/pin1 mating unverified.')
 backfile,backuv=layer_photo(plan,'pcb-known-back',4,backquad,bounds,8.532,back,'back',pixels=(612,1812))
 # Side-entrymicroSD: opening at+X, sourcecard absent.
 solid(plan,'microsd-metal-shell',dict(kind='box',sizeMm=[14.5,15.2,1.55],centerMm=[2.5,-8.1,7.755],cuts=[dict(kind='box',sizeMm=[14.6,13.8,1.05],centerMm=[3.2,-8.1,7.92])]),'connector','#aab2a8',['photo-4','dimensions'],'Sourceempty microSD side-entrymetal slot; hiddencontact/ejector/geometry estimated. Not aSIMslot, no insertedcard or exposedguestSDIOtransport.')
 photo_surface(plan,'microsd-roof-source-face',4,box(-4.5,-15.4,9.5,-.8),backuv,6.972,'back',backfile,notes='Original source metal-roof pixels on underside of separateempty microSD slot. Reflectiveappearance/relief estimated, no insertedcard image or mirrored fake text.')
 plan['presentation']['inspectionGroups']=[]
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--output',type=Path,default=ROOT/'web/platform/assets');ap.add_argument('--candidates',type=Path,required=True);a=ap.parse_args();entries=[]
for cfg in CONFIG:
 sku,id=cfg['sku'],cfg['id'];src=a.sources/sku;data=json.loads((src/'prepared.json').read_text());out=a.output/id;out.mkdir(parents=True,exist_ok=True);sources=[];retained=[];seen=set();dim=next(s['id']for s in data['sources']if s['kind']=='dimensional-drawing');has_pdf=any(s['kind']=='schematic'and s['archiveName'].endswith('.pdf')for s in data['sources'])
 for v in data['sources']:
  s=dict(v);sid=s['id']
  if isinstance(s.get('revision'),str):s['revision']=dict(commit=s['revision'],repository='https://github.com/m5stack/M5Unit-Roller485-Internal-FW'if sku=='U182-LITE'else'https://github.com/m5stack/M5Unit-Hbridge-Internal-FW')
  if sid==dim:s['id']='dimensions'
  schematic=s['kind']=='schematic'and(s['archiveName'].endswith('.pdf')or not has_pdf)and s['sha256']not in seen
  if schematic:seen.add(s['sha256'])
  keep=s['kind']in['manufacturer-cad','license']or sid==dim or schematic or(sid.startswith('photo-')and int(sid[6:])in cfg['photos'])
  if keep:assert sha(src/s['archiveName'])==s['sha256'];atomic(out/s['archiveName'],(src/s['archiveName']).read_bytes());retained.append(dict(file=s['archiveName'],sha256=s['sha256'],sourceId=s['id']))
  else:s['notes']='Original research archive/receipt retainsURL/finalURL/UTC/SHA/bytes. RawHTML/contact/scripts, thirdparty manuals, sourceREADME, duplicate diagrams and unused photos are research-only, not public frozen-plan dependencies or binary firmware mirrors.'
  sources.append(s)
 put(out/'source-inputs.json',{**data,'sources':sources});retained.append(dict(file='source-inputs.json',sha256=sha(out/'source-inputs.json'),sourceId='official-docs',notes='Structured acquisition manifest/tables; sourceface/originalCAD bytes retain their independent provenance.'))
 scope={'U182-LITE':'CompleteLite unit with motorØ41 from exactdrawing vs40mm case/table, source-native40.0245case unchanged; optional kitmechanical pieces uninstalled.','U163':'OneNeco board of two in SKUpackage. NativeSTEP complete geometry47.1463×44.592×10.1415 unscaled, roundedexactdoc/drawing47.1×44.6×10.1; historicalsource dimensions maydiffer.','U160':'CompleteoriginalU160, sourceunscaledcase56×24×8 plusfixedheader10.2, optionalmotor/capacitor/plug uninstalled.','U221':'Bareadd-on includingHDMI/USB andpinbus6mm tails. Drawing20.34×62.94×15.54 vsroundedproduct20.3×62.9×15.5; board20×60×0.62, no native exactCAD found.','U111-B':'CompleteunitwithSMA71.5×24×8, removableantenna andNanoSIM uninstalled as sourcepose.'}[sku]
 plan=dict(schemaVersion='1',id=id,sku=sku,retainedInputs=retained,geometry=[],textureSources=[],derivedParts=[],presentation=dict(inspectionGroups=[]),dimensions=dict(width=cfg['size'][0],height=cfg['size'][1],depth=cfg['size'][2],unit='mm',basis='native-cad-and-drawing-or-explicit-source-estimates',sourceId='dimensions',scope=scope),referencePhotos=[dict(sourceId='photo-'+str(n),file=next(s['archiveName']for s in sources if s['id']=='photo-'+str(n)),view=view,sourceSha256=next(s['sha256']for s in sources if s['id']=='photo-'+str(n)))for n,view in cfg['refs']],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=REV,sourceLicense='PinnedM5_Hardware nativeCADMIT; linkedNecoSTEP andmanufacturerphotos/docs retainmanufacturer rights, no independentopenlicense verified. Thirdpartycomponentmanuals/sourceREADME researchonly, not relicensed or firmwarebinarymirror.',sources=sources),limitations=[])
 if cfg['case']:plan['sourceCaseDimensionsMm']=cfg['case']
 if sku=='U182-LITE':roller(plan,cfg)
 elif sku=='U163':neco(plan,cfg,src)
 elif sku=='U160':hbridge(plan,cfg,src)
 elif sku=='U221':display_out(plan,cfg,src)
 else:nbiot(plan,cfg,src)
 plan['limitations']=['Source-backed visual/knowledge only; this exactSKU guest protocol/input/output andelectricalrouting unavailable. No downloadedfirmware binary, simulatedLED/motor/display/RF animation or network/ranging injection.','No browserGPU/WebGL, mini/iframe, realhardware or calibrated1:1camera acceptance. ActualThree meshes/UV/matrices exported to independentBlenderCPU; shader/transparentordering/fontdifferences remain.','Source-native geometry unscaled whereavailable. Explicitestimatedcomponentheights/photo relief/hiddenconnector depth/seating and physicalpin1/mating unverified; no connectedcableanchors or interactivecontrols.',ELECTRICAL[sku]['note'],scope]
 if sku=='U182-LITE':plan['limitations']+=['NativeSTL contains exactLite shell/back/lightdiffuser plus displaced printduplicates; only assemblyset0/2/5 retained. Motor geometry constrained by sourceØ41/40mmheight, concentric profiles/grooves/bearing/head estimates; no hiddenwindings/magnets/kinematics.','No slipringoutput/topGrove/topLEGOpiece fromU182 substituted. Uninstalled kitbracket/flange/fasteners remain assemblyresources rather than independentconsumableSKUs; no port-carryingrotatinghead invented.','NativeAbutton is part of sourceback geometry, sourceblankOLED shown without screenshot.2WS2812 internalchain has no registeredemission or spatialcalibration; no fakeguestdisplay/buttoninput.']
 if sku=='U163':plan['limitations']+=['OfficialexternalNECO.stp contains1solid+1open-shell, both retained; everytriangle ofsource0 appears once in explicitmaterialpartitions. No sourceSTEP displaycolors, regionalblack/white/yellow/metal assignments estimated fromofficialphotos.','PCB/components geometry knownfromnativeSTEP, electricalPCBengineering/layout/stackup/heightrevision stillunverified. Small0.001mmrearUNKNOWN annotationcarrier does not replace nativeCAD or physicalsilkscreen. Boardandallcomponents remain fixed; no fakecase or disassembly.','35nativeLEDpositions andfrontphoto appearance retained; schematicU1..35 ordernotspatiallyverified andnoLEDIndex/hotspot/emissionregistered. Packagingcontains2boards/70LEDexample, oneboardpreviewhas35.']
 if sku=='U160':plan['limitations']+=['ExactoriginalU160sourcefolder, excludesU160-V11. Nativecase plusestimatedgreenboard, independentlyraisedmajorchips/inductor/DIP/VMswitch andsourcephoto faces. Rearlayout/stackup/hiddenleadheights unknown.','Front/backoriginalpaper supportedbyseparate0.10mmfilms wherecontinuoussourceartwork spanssourcecutouts; no inventedplasticbacking. Hiddenadhesion/spanmechanics unknown. EmptyfixedHT3.96-4P cavity retains4contacts, optionalmatingplug/motor/capacitor uninstalled.']
 if sku=='U221':plan['limitations']+=['NoexactnativeCAD found inpinnedM5_Hardwaretree or documentationstructurelinks; useexactdrawing/orthographicfront+back/end/sidephotos, not scaledunrelatedconnectorCAD. Allgeometry is source-constrainedestimate, not manufacturedPCB/netlist.','Blackpinheaders/USB/HDMI/FPC/TP/microSD remain independentlyraised. Metalroofandmajorchip originalphotos projectonlytheir ownplane; unknownminorrelief flattenedexplicitly, no photos onmatingwalls.','USBTypeA4contact andHDMITypeA19contact cavity/tongue display, FPC24/touch6pitch/contacts andmicroSDsideentry are approximatephysicalgeometry, not electrical/pin1/mating or transport acceptance. Physicalcarduninstalled; no preparedcard/guestmount inferred from an accessorypreview.']
 if sku=='U111-B':plan['limitations']+=['ExactSIM7028/NBIoT2sourcecase, noSIM7020G/U111substitution. Frontboardphoto/greenedge, separateSIM7028body andemptyNanoSIMholder, photographedinternalIPEX-SMApigtail asexplicitheight/placement estimates.','Sourcegraycase/blueGrove andoriginalpapers separate frombrassSMA. Defaultsourceposehasremovableantenna andNanoSIMuninstalled; suppliedantenna documentedconnectionresource only, noexternalcable/mating/activeRF behavior.']
 for inspection in plan['presentation']['inspectionGroups']:inspection.setdefault('notes','Source-native cover and its attached paper move rigidly; board, soldered sockets and visible components remainfixed. Hiddenattachment/real disassembly sequence unverified.')
 if sku in['U111-B','U163']:
  omission='functional-antenna'if sku=='U111-B'else'second-neco-board'
  coverage='未装天线机身有限预览；附送功能天线未在本模型还原（非耗材）。'if sku=='U111-B'else'单块猫耳板预览；SKU包装含两块，第二块功能板未在本实例重复还原。'
  plan['completeness']=dict(status='partial',fullIncludedProductModeled=False,scope=coverage,omittedComponentIds=[omission])
  plan['omittedComponents']=[dict(id=omission,role='functional-antenna'if sku=='U111-B'else'functional-board',includedInProduct=True,modeled=False,basis='official',sourceIds=['official-docs','photo-1'],notes=coverage+'No invented geometry, duplicatecount or connectedmating.')]
  plan['limitations'].insert(0,coverage)
 if sku=='U182-LITE':
  seat_spec=importlib.util.spec_from_file_location('lite_bearing_seat',ROOT/'tools/refine-roller485-lite-bearing-seat.py');seat_helper=importlib.util.module_from_spec(seat_spec);seat_spec.loader.exec_module(seat_helper);seat_helper.refine_plan(plan)
  port_spec=importlib.util.spec_from_file_location('lite_port_window',ROOT/'tools/refine-roller485-lite-port-window.py');port_helper=importlib.util.module_from_spec(port_spec);port_spec.loader.exec_module(port_helper);port_helper.refine_plan(plan)
 put(out/'model-plan.json',plan);now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');sch=[s['id']for s in sources if s['kind']in['schematic','component-datasheet']];facts=[dict(id='identity',label='精确SKU与器件身份',value=dict(sku=sku,controller=cfg['chip']),basis='official',sourceIds=['official-docs']),dict(id='electrical-boundaries',label='公开原理图/器件资料电气边界，非实测',value=ELECTRICAL[sku],basis='official',sourceIds=['official-docs',*sch]),dict(id='dimension-scope',label='完整外廓与壳体/套装范围',value=dict(dimensions=plan['dimensions'],sourceCaseMm=cfg['case']),basis='image-measurement',uncertainty='NativeCAD tessellation within0.05mm; independentcomponent/board silhouette heights andcamera mapping +/-1.0mm estimates, exactmanufacturing/opticalfit unverified.',method='Native source completebounds and explicit case/drawing/photograph component estimates; complete vsrounded product scopes disclosed, no optical ormanufacturing fit certification.',sourceIds=['official-docs','dimensions'])]
 if sku!='U221':facts.insert(1,dict(id='grove-interface',label='模块侧Grove方向/分组，非通用接线承诺',value=dict(protocol=cfg['protocol'],addresses=[100]if sku=='U182-LITE'else[32]if sku=='U160'else[],black='GND',red='5V, detailedsourcegraph retained',yellow='SDA'if sku in['U182-LITE','U160']else'J1RGB-IN/J2RGB-OUT'if sku=='U163'else'UART_RX moduleinput',white='SCL'if sku in['U182-LITE','U160']else'S1toGND sharedBTN net, no pull-updrawn'if sku=='U163'else'UART_TX moduleoutput',passThrough=False,notes='Neco is active35LEDserialregeneration pluscommonbutton/power; not passiveyellowhub. OtherSKU hasoneexternalGrove endpoint, no topology inferred from internalheaders.'),basis='official',sourceIds=['official-docs',*sch]))
 else:facts.insert(1,dict(id='dedicated-host-interfaces',label='PoE-P4专用接口与转接，非Grove',value=ELECTRICAL[sku]['interfaces'],basis='official',sourceIds=['official-docs',*sch]))
 if sku!='U221':facts.append(dict(id='native-source-selection',label='固定SKU原生结构选择',value=dict(repository='https://github.com/m5stack/M5_Hardware',revision=REV,paths=data['cadPaths'],scope='NecoexternalSTEP is anindependentofficiallinkedfile, notcovered bypinnedrepositoryMIT/license/commit; preserveits ownhash/UTC/sourcepath. Allnativegeometryunscaled.'),basis='official',sourceIds=['cad-linked'if sku=='U163'else'cad-0']))
 if sku=='U182-LITE':facts.append(dict(id='power-net-graph',label='Grove/PWR485供电网与双源未确认边界',value=ELECTRICAL[sku]['powerGraph'],basis='official',sourceIds=[s['id']for s in sources if s['kind']=='schematic']))
 if sku=='U163':facts.append(dict(id='chain-networks',label='35灯再生链/共用按键与供电，非被动Hub',value={k:ELECTRICAL[sku][k]for k in['ledsPerBoard','boardsPerPackage','chain','shared','logic','current']},basis='official',sourceIds=['official-docs',*sch]))
 for n,t in enumerate(data['tables']):facts.append(dict(id='official-table-'+str(n),label=t['heading'],value=t['rows'],basis='official',sourceIds=['official-docs']))
 software=[v for v in data['links']if any(w in v['heading'].lower()for w in['arduino','firmware','protocol','easyloader'])];facts.append(dict(id='software-and-firmware-investigation',label='主机示例/内部固件调查，未下载二进制',value=dict(links=software,internalReadmeSourceIds=[s['id']for s in sources if s['kind']=='internal-firmware-source'],role='Hostexamples/libraries andSTM32/moduleinternalfirmware. RollerlinkedREADMEisU182withoptionalslipring; exactLiteproductionimage notindependentlyconfirmed. NecoLEDchain has noindependentESP32image; U221isPoE-P4addon; SIM7028internalfirmware notESP32.',defaultAccessoryFirmware=None,downloadedFirmwareBinary=False),basis='official',sourceIds=['official-docs']+[s['id']for s in sources if s['kind']=='internal-firmware-source']))
 summary=(plan['completeness']['scope']if sku in['U111-B','U163']else'')+cfg['chip']+' 功能配件；按精确SKU原生结构或尺寸/原图建立独立外观和接口资料，未实现本SKU客体路由。';k=dict(schemaVersion='1',id=id,kind='accessory',catalogId=id,title=cfg['name'],summary=summary,summarySourceIds=['official-docs'],updatedAt=now,hardwareRevision=sku+'; exact production subrevision unknown',identity=dict(manufacturer='M5Stack',sku=sku,controller=cfg['chip']),facts=facts,revisions=[],sources=sources,assets=[dict(id='reference-'+str(n),sourceId='photo-'+str(n),role='manufacturer-photo',url=next(s['url']for s in sources if s['id']=='photo-'+str(n)),localUrl='./assets/'+id+'/'+source_file(plan,n))for n in cfg['photos']],unknowns=[dict(id='guest-route',label='本SKU客体路由/输入输出',value=None,basis='unknown',sourceIds=[],notes='Visual-only; no protocol, firmware or physicalacceptance.'),dict(id='layout-stackup-fit',label='PCB电气布局/层叠/隐藏结构与实物插合',value=None,basis='unknown',sourceIds=[],notes='Neco native3D geometry retained separately; no manufacturingelectricalPCB/stackup accepted. Otherboardenvelopes/hiddenheight remainestimated.')],collectionNotes=plan['limitations']+['Researchoriginals/rawHTML/thirdpartycomponentPDF/sourceREADME/duplicatehugeimages andacquisitionreceipts remainlocal, publicfrozeninputsonlynecessaryCAD/selectedphotos/schematic/dimensions/license/structuredmanifest.'])
 put(ROOT/'web/platform/knowledge'/(id+'.json'),k)
 e=dict(schemaVersion='1',id=id,name=cfg['name'],manufacturer='M5Stack',sku=sku,hardwareRevision=k['hardwareRevision'],summary=summary,type=cfg['kind'],controller=cfg['chip'],model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='FPC+2.54-pin-bus'if sku=='U221'else'HY2.0-4P',voltage=5),knowledgeUrl='./knowledge/'+id+'.json',dimensions=plan['dimensions'],visual=dict(status='manufacturer-cad-assembly'if sku=='U163'else'estimated-source-geometry'if sku=='U221'else'manufacturer-cad-shell',modelUrl='./assets/'+id+'/model.json',limitations=plan['limitations']),sources=[dict(title=sku+' officialdocumentation',url=next(s.get('resolvedUrl',s['url'])for s in sources if s['id']=='official-docs'),checkedAt=now[:10])],limitations=plan['limitations'],compatibility=dict(simulationSupport='unavailable',notes='Source-backedvisual/knowledge only; no guestprotocol/input/output/automaticmating.'))
 if sku in['U111-B','U163']:e['visual'].update(completeness=plan['completeness'],omittedComponents=plan['omittedComponents'])
 entries.append(e);print(sku,'planprepared',flush=True)
put(a.candidates,entries)
