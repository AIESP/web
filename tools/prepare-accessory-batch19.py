#!/usr/bin/env python3
"""Prepare five reviewed frozen plans from local manufacturer acquisitions.

No network/catalog mutation. Frozen model-plan.json, not this preparation step,
is the deterministic reconstruction input for rebuild-accessory-plans.py.
"""
import argparse, datetime, hashlib, json, math, tempfile
from pathlib import Path
import numpy as np
import trimesh
from shapely.geometry import Polygon, Point, box

ROOT=Path(__file__).resolve().parents[1]
REV='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
CONFIG=[
 dict(sku='U002',id='m5stack-unit-ir-u002',name='M5Stack IR Unit · U002',chip='940nm IR LED / IRM-3638T',caseLength=32,photos=[0,1,2,3,4],refs=[(3,'front'),(4,'back'),(0,'oblique')],front=None,back=(4,[276,193,525,380],[15.9,11.9],[0,7,.175]),pins=['IR_TX','IR_RX'],protocol='GPIO'),
 dict(sku='U114',id='m5stack-unit-rf433t-u114',name='M5Stack RF433T Unit · U114',chip='SYN115',caseLength=48,photos=[0,1,2,3,4],refs=[(3,'front'),(4,'back'),(0,'oblique')],front=(3,[160,235,298,450],[17.8,27.8],[0,7.353,7.925]),back=(4,[311,183,480,476],[15.9,27.9],[0,7,.175]),pins=['RF_TX','NC'],protocol='GPIO'),
 dict(sku='U113',id='m5stack-unit-rf433r-u113',name='M5Stack RF433R Unit · U113',chip='SYN531R (store title SYN513R conflict)',caseLength=48,photos=[0,1,2,3,4],refs=[(3,'front'),(4,'back'),(0,'oblique')],front=(3,[160,235,298,450],[17.8,27.8],[0,7.353,7.925]),back=(4,[311,183,480,476],[15.9,27.9],[0,7,.175]),pins=['NC','RF_RX'],protocol='GPIO'),
 dict(sku='U216',id='m5stack-unit-nfc-u216',name='M5Stack NFC Unit · U216',chip='ST25R3916-AQWT',caseLength=48,photos=[0,2,3,4,5,6,7,8,9],refs=[(3,'front'),(5,'back'),(0,'oblique')],front=(3,[447,229,754,707],[17.8,27.8],[0,7.353,7.825]),back=(5,[464,238,736,716],[15.9,27.9],[0,7,.175]),pins=['SDA','SCL'],protocol='I2C'),
 dict(sku='U019',id='m5stack-unit-earth-u019',name='M5Stack Earth Unit · U019',chip='LM393DR2G / resistive probe / 10k potentiometer',caseLength=32,photos=[0,1,2,3,4],refs=[(4,'front'),(3,'back'),(0,'oblique')],front=None,back=(3,[318,426,475,545],[15.9,11.9],[0,7,.175]),pins=['Digital Output','Analog Output'],protocol='analog-and-digital-GPIO'),
]
BUS_FACTS={
 'U002':dict(rail='VCC/5V documented port supply',receiver='IRM-3638T powered from VCC; receiver OUT pulled to VCC by R4=4.7k',transmitter='SS8050 NPN with R2=1k base series and R3=4.7k pulldown',note='Receiver high level/host input tolerance needs checking; this is not an I2C/Qwiic device. No voltage converter is shown on the receiver OUT path.'),
 'U114':dict(rail='Official module schematic labels SYN115 VDD as+5V',input='SYN115 ASK through R1=22ohm; no separate level shifter/regulator shown',unused='White NC',linkedIcDatasheet=dict(document='SYN113/SYN115 v1.0',operatingSupplyRangeV=[1.8,3.6],absoluteMaximumSupplyV=5,askVihMinimumRatioToVdd=.8,askVilMaximumRatioToVdd=.2),sourceConflict='Module+5V supply wiring conflicts with linked IC normal operating1.8–3.6V; actual chip/subrevision/module implementation not certified.',note='Published module schematic uses+5V while linked SYN115v1.0 datasheet specifies operating1.8–3.6V and absolute maximum5V. Preserve this unresolved source/revision conflict; do not treat absolute maximum as a rated operating supply or extrapolate ASK threshold/3.3V compatibility outside the documented IC operating range. GPIO pulse input, not I2C/Qwiic.'),
 'U113':dict(rail='5V',linkedIcDatasheet=dict(operatingSupplyRangeV=[3.6,5.5],doDriveTestSourceRatioToVdd=.8,doSourceCurrentTypUa=260,note='DO drive test point is not a3.3V output clamp or guaranteed VOH/max range.'),output='SYN531R DO through R1=22ohm, no separate level-shifting buffer shown',unused='Yellow NC',note='Receiver is powered from5V; actual DO range and host input tolerance require checking. Do not connect two driven outputs together or infer3.3V safety from the Grove shape.'),
 'U216':dict(rail='5V input; TPAP7343D-33FS4 regulator to VCC_3V3',pullups='R3/R4=2.2k to VCC_3V3',logicRailV=3.3,address=0x50,note='Source schematic directly uses ST25R3916 I2C with I2C_EN high; module operation from3.3V Qwiic supply is not established by3.3V pull-ups.'),
 'U019':dict(rail='5V port supply; HT7533 to3.3V',digital='LM393DR2G open-collector output with R2=10k pull-up to3.3V',analog='Resistive probe / R1=10k to3.3V, C2=100nF filter',note='Analog voltage/current loading, comparator polarity/threshold and selected host ADC range require verification. It is not an I2C module. Exposed electrodes are not corrosion-resistant/waterproof; prolonged immersion is unsupported.'),
}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def atomic(path,data):
 path.parent.mkdir(parents=True,exist_ok=True);temporary=None
 try:
  with tempfile.NamedTemporaryFile(dir=path.parent,prefix=path.name+'.',suffix='.pending',delete=False)as stream:temporary=Path(stream.name);stream.write(data)
  temporary.chmod(0o644);temporary.replace(path)
 finally:
  if temporary is not None:temporary.unlink(missing_ok=True)
def put(path,value):atomic(path,(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode())
def rings(p):return dict(outlineMm=[list(v)for v in list(p.exterior.coords)[:-1]],holesMm=[[list(v)for v in list(h.coords)[:-1]]for h in p.interiors])
def solid(name,shape,role,sourceIds,color='#acb1b1',notes='',material=None):return dict(name=name,kind='shape',shape=shape,role=role,color=color,material=material or dict(metalness=.65,roughness=.4),basis='image-measurement',sourceIds=sourceIds,notes=notes)
def paper(plan,name,cfg,rotation=None):
 n,crop,size,center=cfg;file=next(s['archiveName']for s in plan['provenance']['sources']if s['id']=='photo-'+str(n));plan['textureSources'].append(dict(file=name+'.webp',sourceId='photo-'+str(n),sourceFile=file,cropXYXY=crop,radiusPx=3));plan['derivedParts'].append(dict(id=name,kind='label',texture=name+'.webp',geometry=dict(sizeMm=size,centerMm=center,**({'rotation':rotation}if rotation else{})),basis='image-measurement',sourceIds=['photo-'+str(n),'cad-0'],notes='Only original exact-SKU source print; fixed pixel crop/alpha. Native recess or explicit source-visible film support. Photo fit and film thickness are estimates.'))
def screw(plan,photo,length,sku):
 y=-length/2+12;center=[0,y,.15]
 if sku=='U216':cuts=[dict(kind='polygon',outlineMm=[[.9*math.cos(i*math.pi/3),.9*math.sin(i*math.pi/3)]for i in range(6)],heightMm=.5,centerMm=center)]
 else:cuts=[dict(kind='box',sizeMm=size,centerMm=center)for size in [[1.8,.48,.5],[.48,1.8,.5]]]
 g=dict(kind='cylinder',radiusMm=2.0,heightMm=.8,centerMm=[0,y,.5],cuts=cuts);plan['geometry'].append(solid('back-screw',g,'fastener',['photo-'+str(photo),'cad-0'],notes='One source-confirmed head/drive: hex forNFC, cross forIR/RF/Earth. Diameter4mm/head height/recess estimated from photos/native counterbore; hidden shaft/thread unknown.'))
def earth_board(plan,src):
 # Explicit source drawing:32.3mm exposed length,3.95mm tines,4.1mm gap,
 #1mm board and1.8mm rear offset. Tip radii/rounding remain photo estimates.
 outline=[[-6,14.3],[-6,44.8],[-4.45,48.3],[-3.6,48.3],[-2.05,44.8],[-2.05,20.1]]
 outline += [[2.05*math.cos(t),20.1+2.05*math.sin(t)]for t in np.linspace(math.pi,2*math.pi,25)[1:]]
 outline += [[2.05,44.8],[3.6,48.3],[4.45,48.3],[6,44.8],[6,14.3]]
 probe=Polygon(outline)
 import cv2
 im=cv2.imread(str(src/'photo-3.jpg'));hsv=cv2.cvtColor(im[85:360,333:461],cv2.COLOR_BGR2HSV);mask=((hsv[:,:,1]<75)&(hsv[:,:,2]>175)).astype(np.uint8);_,_,stats,centers=cv2.connectedComponentsWithStats(mask)
 pixels=[[float(x+333),float(y+85)]for (left,top,w,h,area),(x,y)in zip(stats[1:],centers[1:])if 7<=area<80 and 2<=w<=11 and 2<=h<=11];assert len(pixels)==38,'Review changed probe photo/feature extraction'
 ppy=310/32.3;holes=[[(397-x)/9.5,16+(400-y)/ppy]for x,y in pixels]
 for x,y in holes:probe=probe.difference(Point(x,y).buffer(.33,resolution=6))
 plan['photoCalibration']=dict(sourceId='photo-3',method='38 source-visible circular perforations segmented from unchanged back-photo pixels. Diameter0.66mm is an image estimate, not drill metrology.',backPixels=pixels,worldHoleCentresMm=holes,worldHoleRadiusMm=.33,backPixelsPerMm=[9.5,ppy],frontRelationToBackPixels=dict(x='623.8-backX',y='backY-5.6'),uncertainty='±0.5mm photo scale/affine/edge estimates; source drawing controls overall dimensions. No1:1 optical fit certification.')
 exposed=probe.intersection(box(-20,16,20,60))
 for side,file,uv,z in [('front','photo-4.jpg',[9.5/800,0,226.8/800,0,ppy/800,1-(400+16*ppy-5.6)/800],2.808),('back','photo-3.jpg',[-9.5/800,0,397/800,0,ppy/800,1-(400+16*ppy)/800],1.792)]:
  plan['derivedParts'].append(dict(id='probe-known-'+side,kind='photo-surface',texture=file,geometry=dict(**rings(exposed),uvFromMm=uv,side=side,centerMm=[0,0,z]),basis='official-drawing-and-image-measurement',sourceIds=['dimensions','photo-3','photo-4'],notes='Unchanged exposed probe pixels clipped to physical U contour and38estimated through-holes. Hidden board under the housing remainsUNKNOWN; plating thickness/material and optical registration are unverified.'))
 return probe

ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--output',type=Path,default=ROOT/'web/platform/assets');ap.add_argument('--candidates',type=Path,required=True);args=ap.parse_args();entries=[]
for cfg in CONFIG:
 sku,id=cfg['sku'],cfg['id'];src=args.sources/sku;data=json.loads((src/'prepared.json').read_text());out=args.output/id;out.mkdir(parents=True,exist_ok=True);sources=[];retained=[]
 dimensions=next(s for s in data['sources']if s['kind']=='dimensional-drawing')['id']
 for value in data['sources']:
  source=dict(value);sid=source['id']
  if sid==dimensions:source['id']='dimensions'
  keep=source['kind']in ['manufacturer-cad','schematic','dimensional-drawing','license']or(sid.startswith('photo-')and int(sid[6:])in cfg['photos'])
  if keep and source['status']=='fetched':
   assert sha(src/source['archiveName'])==source['sha256'];atomic(out/source['archiveName'],(src/source['archiveName']).read_bytes());retained.append(dict(file=source['archiveName'],sha256=source['sha256'],sourceId=source['id']))
  else:source['notes']='Research-local original; exact source URL/UTC/hash/byte receipt retained. Raw HTML/contact/social scripts, third-party datasheets, unneeded package/demo photos and source code are not mirrored or frozen-plan dependencies.'
  sources.append(source)
 put(out/'source-inputs.json',data);retained.append(dict(file='source-inputs.json',sha256=sha(out/'source-inputs.json'),sourceId='official-docs',notes='Local acquisition manifest/structured official tables; not a manufacturer-authored file. Frozen reconstruction uses retainedInputs only.'))
 parts=list(trimesh.load(out/'cad-0.stl').split(only_watertight=False));length=cfg['caseLength'];matrix=np.eye(4)
 if sku=='U002':chosen=[(0,'housing-front'),(3,'housing-back')];matrix[:3,3]=[-441.26882935,-269.22348022,2]
 elif sku=='U019':chosen=[(2,'housing-front'),(0,'housing-back')];matrix[:3,:3]=np.diag([-1.,1.,-1.]);matrix[:3,3]=[175.9984130859375,-20.001625299453735,-22]
 else:chosen=[(2,'housing-front'),(0,'housing-back')];matrix[2,3]=2.799999952316284
 plan=dict(schemaVersion='1',id=id,sku=sku,retainedInputs=retained,geometry=[],textureSources=[],derivedParts=[],presentation=dict(inspectionGroups=[]),sourceCaseDimensionsMm=[24,length,8],dimensions=dict(width=24,height=64.3 if sku=='U019'else length,depth=8,unit='mm',basis='official-complete-drawing-and-exact-native-case',sourceId='dimensions',scope='Complete case plus drawing-constrained exposed probe'if sku=='U019'else'Complete native case'),referencePhotos=[dict(sourceId='photo-'+str(n),file=next(s['archiveName']for s in sources if s['id']=='photo-'+str(n)),view=view,sourceSha256=next(s['sha256']for s in sources if s['id']=='photo-'+str(n)))for n,view in cfg['refs']],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=REV,sourceLicense='M5_Hardware CAD MIT. Manufacturer photos/docs retain their own copyrights. Component datasheets are research references, not relicensed/mirrored.',sources=sources),limitations=[])
 for index,name in chosen:plan['geometry'].append(dict(name=name,kind='stl-component',file='cad-0.stl',component=index,matrixRows=matrix.tolist(),role='shell',color='#e8e9e5',basis='manufacturer-cad',sourceIds=['cad-0'],notes='Exact-SKU native assembled shell. Rigid right-handed transform only, no scaling; displaced print duplicates excluded.'))
 board=box(-10.7,-length/2+1.5,10.7,length/2-1.5)
 for x,y,r in [(-8,-length/2+12,3.6),(8,-length/2+12,3.6),(0,-length/2+12,3.0)]:board=board.difference(Point(x,y).buffer(r,resolution=24))
 center=[0,0,1.6];size=[22,length-3,1];offset=[0,1.3]if sku=='U002'else[0,-7.8];labelSize=[10,2.5]if sku=='U002'else[12,1.8]
 if sku=='U019':
  probe=earth_board(plan,src);board=board.union(probe);center=[0,16.9,2.3];board=Polygon([(x,y-16.9)for x,y in board.exterior.coords],[[(x,y-16.9)for x,y in h.coords]for h in board.interiors]);size=[22,62.8,1];offset=[0,-15.4];labelSize=[10,2.5]
 plan['derivedParts'].append(dict(id='pcb-main',kind='pcb-placeholder',color='#484d49',geometry=dict(sizeMm=size,shape='polygon',**rings(board),centerMm=center,labelSizeMm=labelSize,labelOffsetMm=offset,labelSide='both'),basis='official-drawing-and-image-measurement'if sku=='U019'else'unknown-layout',sourceIds=['cad-0','dimensions','official-docs'],notes='Internal board layout/stackup remainsUNKNOWN. Case/visible openings constrain only an explicit replaceable envelope; no chips/antenna traces inferred from schematic. '+('Exposed probe outline/dimensions and two photographed faces are separately source-backed; hidden board continuity and clearances estimated.'if sku=='U019'else'')))
 plan['derivedParts'].append(dict(id='grove-main',kind='connector-visual',connectorType='HY2.0-4P',housingColor='#b92836'if sku=='U216'else'#282d2d',housingVariant='open-roof',allowConnections=False,geometry=dict(centerMm=[0,-length/2,5.4 if sku=='U019' else 4.7],rotation=[math.pi/2,0,0]),basis='image-measurement',sourceIds=['cad-0','official-docs','photo-0'],notes='Source socket color/cavity.2mm pitch; hidden moulding/depth and per-port pin1 orientation unverified. No connected anchor or inferred host route.'))
 paper(plan,'back-paper',cfg['back'],[0,math.pi,0]);screw(plan,cfg['back'][0],length,sku);front=['housing-front']
 if sku in ['U114','U113']:
  plan['geometry'].append(solid('front-print-film',dict(kind='box',sizeMm=[17.8,27.8,.10],centerMm=[0,7.353,7.85]),'film',['cad-0','photo-0','photo-3'],'#ddddda','Source shows continuous front print spanning a native cap opening. Explicit0.10mm film/carrier display estimate; real thickness/adhesive/backing and unsupported-span mechanics unknown.',dict(metalness=0,roughness=.8)));front.append('front-print-film')
 if cfg['front']:paper(plan,'front-paper',cfg['front']);front.append('front-paper')
 if sku=='U002':
  for name,x,color,opacity in [('ir-transmitter-lens',-5,'#c5cdcd',.62),('ir-receiver-lens',5,'#1e2425',1)]:
   body=dict(kind='cylinder',radiusMm=2.2,heightMm=3.5,centerMm=[x,8,3.85]);dome=dict(kind='hemisphere',radiusMm=2.2,centerMm=[x,8,5.6]);plan['geometry'].append(solid(name,dict(kind='compound',children=[body,dome]),'optical-component',['photo-0','photo-1','photo-3','cad-0'],color,'Clear transmitter at source-left and dark receiver at source-right, constrained by native5mm holes. Dome/body/height/material and internal lead geometry are display estimates; no optical/IR transmission simulation.',dict(opacity=opacity,metalness=.05,roughness=.2)))
 if sku=='U019':
  plan['geometry'].append(solid('potentiometer-body',dict(kind='box',sizeMm=[6.6,6.6,3.0],centerMm=[0,7.7,6.1]),'component',['cad-0','photo-4'],'#136fc4','Photo-confirmed blue potentiometer through native opening. Hidden body/height estimated; fixed visual with no guest threshold-control claim.',dict(metalness=0,roughness=.55)))
  paper(plan,'potentiometer-face',(4,[190,437,257,504],[6.5,6.5],[0,7.7,7.608]))
 plan['presentation']['inspectionGroups']=[dict(id='front-cover',parts=front,offsetMm=[0,0,18],sourceIds=['cad-0','photo-0'],notes='Cover and supported print/film move together; board, optics/potentiometer and socket stay fixed. Hidden fastening and physical disassembly not certified.'),dict(id='back-cover',parts=['housing-back','back-paper','back-screw'],offsetMm=[0,0,-16],sourceIds=['cad-0','photo-0'],notes='Native rear and its print/screw move rigidly; hidden screw shaft/thread unknown.')]
 plan['limitations']=['Source-backed visual/knowledge only. No guest GPIO/RMT, ASK/IR/RF/NFC/soil-response, ADC, power routing or sensor behavior implemented.','Browser GPU/mini/iframe, calibrated1:1 optical fit, real hardware operation and hidden mating/stackup unverified.','Grove connector shape does not imply I2C/Qwiic interoperability. Supply, signal direction/voltage, host ADC/GPIO tolerance and driver must be checked per exactSKU. Single endpoint; no pass-through or Hub function.','Native source geometry is unscaled. Socket hidden moulding/registration, optical/metal/plastic finish and internal board envelopes are estimates; no unverified connected anchors or controls.',BUS_FACTS[sku]['note']]
 if sku in ['U114','U113']:plan['limitations'].append('Continuous source front print crosses a native central cap opening using an explicitly estimated0.10mm film. No invented solid plastic backing; adhesive/thickness/span mechanics unverified.')
 if sku=='U113':plan['limitations'].append('Official store title saysSYN513R, while current official documentation, schematic, linked datasheet and back label saySYN531R. Keep this source conflict; exact shipped subrevision is unknown.')
 if sku=='U019':plan['limitations']+=['Official drawing specifies complete64.3mm length,32mm case,32.3mm exposed probe,3.95mm tines,4.1mm gap,1mm board/1.8mm rear offset. Native STL covers only the32mm case.','38photographed probe perforations, tip shape and face projection are image estimates±0.5mm; exposed-face appearance is known while hidden circuitry remainsUNKNOWN.','10k potentiometer is a fixed source-visible visual; there is no registered interactive control or demonstrated ADC/comparator threshold behavior.']
 put(out/'model-plan.json',plan);now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');schematicIds=[s['id']for s in sources if s['kind']=='schematic'];facts=[dict(id='identity',label='精确SKU与器件',value=dict(sku=sku,chip=cfg['chip']),basis='official',sourceIds=['official-docs']),dict(id='host-interface',label='模块对外接口（单终端）',value=dict(protocol=cfg['protocol'],addresses=[0x50]if sku=='U216'else[],pins=dict(black='GND',red='5V',yellow=cfg['pins'][0],white=cfg['pins'][1]),supplyV=5,passThrough=False),basis='official',sourceIds=['official-docs']),dict(id='published-electrical-boundary',label='图纸电源与信号（非实测）',value=BUS_FACTS[sku],basis='official',sourceIds=['official-docs',*schematicIds])]
 if sku in ['U114','U113']:facts[2]['sourceIds'].append('component-datasheet')
 for n,table in enumerate(data['tables']):facts.append(dict(id='official-table-'+str(n),label=table['heading'],value=table['rows'],basis='official',sourceIds=['official-docs']))
 if sku=='U113':facts.append(dict(id='receiver-chip-conflict',label='商店型号与技术资料冲突',value=dict(storeTitle='SYN513R',docsSchematicDatasheetBackPrint='SYN531R',resolution='Preserve discrepancy; actual shipping board revision not certified'),basis='official',sourceIds=['official-shop','official-docs','photo-4','component-datasheet',*schematicIds]))
 software=[link for link in data['links']if any(v in link['heading'].lower()for v in ['arduino','easyloader','softwares','uiflow'])and not any(v in link['url']for v in ['flow.m5stack.com','arduino.cc'])]
 facts.append(dict(id='host-software-investigation',label='固件与示例调查',value=dict(role='Host-side library/examples or host test EasyLoader; accessory is not a standalone ESP32 MCU product',links=software,defaultAccessoryFirmware=None,downloadedFirmware=False),basis='official',sourceIds=['official-docs']))
 k=dict(schemaVersion='1',id=id,kind='accessory',catalogId=id,title=cfg['name'],summary=cfg['chip']+' 功能模块；保留精确外壳、真实印刷与接口/供电边界。未实现本SKU客体路由。',summarySourceIds=['official-docs'],updatedAt=now,hardwareRevision=sku+'; exact production subrevision unknown',identity=dict(manufacturer='M5Stack',sku=sku,controller=cfg['chip']),facts=facts,revisions=[],sources=sources,assets=[dict(id='reference-'+str(n),sourceId='photo-'+str(n),role='manufacturer-photo',url=next(s['url']for s in sources if s['id']=='photo-'+str(n)),localUrl='./assets/'+id+'/'+next(s['archiveName']for s in sources if s['id']=='photo-'+str(n)))for n in cfg['photos']],unknowns=[dict(id='guest-route',label='客体运行与连接路由',value=None,basis='unknown',sourceIds=[],notes='Visual-only; no transport, firmware execution or physical signal acceptance.'),dict(id='pcb-layout',label='隐藏PCB与逐口配合',value=None,basis='unknown',sourceIds=[],notes='Exact official product folder has caseSTL only. Hidden circuit layout, pin1/mating and optical fit remain unverified.')],collectionNotes=plan['limitations']+['Raw HTML/third-party datasheets/source code remain research-local with exact source receipts; public assets contain only needed CAD/official images/drawings/license and structured acquisition metadata. No firmware binary downloaded.'])
 put(ROOT/'web/platform/knowledge'/(id+'.json'),k)
 e=dict(schemaVersion='1',id=id,name=cfg['name'],manufacturer='M5Stack',sku=sku,hardwareRevision=k['hardwareRevision'],summary=k['summary'],type='communication'if sku in ['U002','U114','U113','U216']else'sensor',controller=cfg['chip'],model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='HY2.0-4P',voltage=5),knowledgeUrl='./knowledge/'+id+'.json',dimensions=plan['dimensions'],visual=dict(status='manufacturer-cad-shell',modelUrl='./assets/'+id+'/model.json',limitations=plan['limitations']),sources=[dict(title=sku+' manufacturer documentation',url=next(s.get('resolvedUrl',s['url'])for s in sources if s['id']=='official-docs'),checkedAt=now[:10])],limitations=plan['limitations'],compatibility=dict(simulationSupport='unavailable',notes='Interface facts/visuals only. No guest route or automatic mating.'));entries.append(e);print(sku,id,'reviewed plan prepared',flush=True)
put(args.candidates,entries)
