#!/usr/bin/env python3
"""Create reviewed plans from explicit retained source acquisitions; no network.

The public model-plan.json files are the independent reconstruction inputs.
This preparation step also accepts original SKU/prepared.json source folders.
"""
import argparse,datetime,hashlib,json,math,shutil,tempfile
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import Polygon,Point,box as clip_box

ROOT=Path(__file__).resolve().parents[1]
REV='18de3bb3087ea617c38642ba3eedd10dc9f17cbf'
BUS_FACTS={'U169': {'resistors': ['R1', 'R2'], 'resistanceOhm': 4700, 'rail': '3.3V', 'coreSupplyV': 3.3, 'note': 'Published module has5V port supply withVRH3301 regulator and4.7k I2C pull-ups to3.3V. SDO tied high selects0x77; supply conversion/pin mapping still needs a proper connector adapter.'}, 'U104': {'resistors': ['R3', 'R4'], 'resistanceOhm': 15000, 'rail': '3.3V', 'coreSupplyV': 3.3, 'note': 'Published module has5V port supply throughVRH3301 regulator; I2C pull-ups are15k to3.3V. SCD41 single-shot capability does not make this the SCD40 model/driver.'}, 'U001-C': {'resistors': ['R1', 'R2'], 'resistanceOhm': 4700, 'rail': 'VCC (port supply)', 'coreSupplyV': 3.3, 'note': 'Published schematic pullsSCL/SDA toVCC while sensorVDD/VDDIO is3.3V; official pin table calls portVCC5V. Actual board revision/bus level and I/O tolerance are unverified. Do not inherit a3.3V-I2C/Qwiic compatibility result from other ENV SKUs.'}, 'U103': {'resistors': ['R3', 'R4'], 'resistanceOhm': 15000, 'rail': '3.3V', 'coreSupplyV': 3.3, 'note': 'Published module has5V port supply throughSY8089 buck to3.3V; I2C pull-ups are15k to3.3V. This separates power from logic, not proof the complete module operates fromQwiic3.3V.'}, 'U199': {'resistors': ['R16', 'R17'], 'resistanceOhm': 4700, 'rail': '3.3V', 'coreSupplyV': 3.3, 'note': 'Published module has5V heater/input andXC6228D332VR-G3.3V core regulator; I2C pull-ups are4.7k to3.3V.188.89mA heating figure is documented measured operation, not a maximum power budget.'}}
CONFIG=[
 dict(sku='U001-C',id='m5stack-unit-env-iii-u001c',name='M5Stack ENV III Unit · U001-C',chip='SHT30 / QMP6988',size=[24,32,8],address=[0x44,0x70],photos=[0,2,3,4,5],refs=[(4,'front'),(5,'back'),(0,'oblique')],paper=(5,[280,203,519,382],[15.9,11.9],[0,7,.175]),color='#e8e9e5'),
 dict(sku='U103',id='m5stack-unit-co2-u103',name='M5Stack CO2 Unit (SCD40) · U103',chip='SCD40',size=[24,48,16],address=[0x62],photos=[0,3,7,9,10],refs=[(9,'front'),(10,'back'),(0,'oblique')],paper=(10,[301,140,496,484],[15.9,27.9],[0,7,.175]),color='#e8e9e5'),
 dict(sku='U104',id='m5stack-unit-co2l-u104',name='M5Stack CO2L Unit (SCD41) · U104',chip='SCD41',size=[24,48,16],address=[0x62],photos=[0,3,6,9,10],refs=[(9,'front'),(10,'back'),(0,'oblique')],paper=(10,[304,148,493,482],[15.9,27.9],[0,7,.175]),color='#e8e9e5'),
 dict(sku='U169',id='m5stack-unit-env-pro-u169',name='M5Stack ENV Pro Unit · U169',chip='BME688',size=[24,32,8],address=[0x77],photos=[0,3,4,6,8,9],refs=[(3,'front'),(6,'back'),(0,'oblique')],paper=(6,[285,214,514,386],[15.9,11.9],[0,7,.175]),color='#45494a'),
 dict(sku='U199',id='m5stack-unit-mq5-u199',name='M5Stack MQ-5 Gas Unit · U199',chip='STM32G030F6P6 / MQ-5',size=[24,64,25],address=[0x11],photos=[0,2,3,4,6,7,8,9,10],refs=[(0,'assembled oblique'),(10,'back'),(3,'case without sensor')],paper=(10,[494,447,709,799],[15.9,26],[0,-2,.175]),color='#45494a'),
]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def atomic_bytes(path,data):
    path.parent.mkdir(parents=True,exist_ok=True);temporary=None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent,prefix=path.name+'.',suffix='.pending',delete=False)as stream:
            temporary=Path(stream.name);stream.write(data)
        temporary.chmod(0o644);temporary.replace(path)
    finally:
        if temporary is not None:temporary.unlink(missing_ok=True)
def put(p,j):atomic_bytes(p,(json.dumps(j,indent=2,ensure_ascii=False)+'\n').encode())
def matrix(v):return [[1,0,0,v[0]],[0,1,0,v[1]],[0,0,1,v[2]],[0,0,0,1]]
def cylinder(r,h,c,rotation=None):return dict(kind='cylinder',radiusMm=r,heightMm=h,centerMm=c,**({'rotationDegrees':rotation}if rotation else{}))
def shape(name,g,role,ids,color='#acb1b1',note='',material=None,**extra):return dict(name=name,kind='shape',shape=g,role=role,color=color,material=material or dict(metalness=.75,roughness=.4),basis='image-measurement',sourceIds=ids,notes=note,**extra)
def add_paper(plan,name,photo,file,crop,size,center,rotation=None,**extra):
 plan['textureSources'].append(dict(file=name+'.webp',sourceId='photo-'+str(photo),sourceFile=file,cropXYXY=crop,radiusPx=extra.pop('radiusPx',3),**extra))
 plan['derivedParts'].append(dict(id=name,kind='label',texture=name+'.webp',geometry=dict(sizeMm=size,centerMm=center,**({'rotation':rotation}if rotation else{})),basis='image-measurement',sourceIds=['photo-'+str(photo),'cad-0'],notes='Actual SKU source print only. Fixed pixel crop/alpha, fitted to native print recess. Placement/film thickness estimates; no optical1:1 calibration.'))
def rings(polygon):
 return dict(outlineMm=[list(p)for p in list(polygon.exterior.coords)[:-1]],holesMm=[[list(p)for p in list(h.coords)[:-1]]for h in polygon.interiors])
def polygons(g):return [g]if g.geom_type=='Polygon'else list(g.geoms)
def screw(plan,x,y,n):
 hexagon=[[.7*math.cos(i*math.pi/3),.7*math.sin(i*math.pi/3)]for i in range(6)]
 head=cylinder(1.65,.8,[x,y,.5]);head['cuts']=[dict(kind='polygon',outlineMm=hexagon,heightMm=.5,centerMm=[x,y,.15])]
 plan['geometry'].append(shape('back-screw-'+str(n),head,'fastener',['photo-'+str(plan['backPhoto']),'cad-0'],note='Source-visible socket-head only, count confirmed by photo. Head/hex dimensions estimated; hidden shaft/thread unknown.'))
def mq_sensor(plan):
 ids=['photo-0','photo-7','photo-9','sensor-datasheet','cad-0'];pieces=[]
 # Body axis is +Y. The source drawing specifies case centrelineZ13; insertion
 # depth and assembled overhang are explicitly estimated from external photos.
 plan['geometry'].append(shape('mq-can-base',cylinder(8.8,3,[0,28,13],[90,0,0]),'sensor-component',ids,'#272b2b','MQ-5 family package/body exists in the source. Bakelite finish, axial seating and hidden insertion estimates.',dict(metalness=0,roughness=.7)))
 plan['geometry'].append(shape('mq-can-flange',cylinder(9.5,2,[0,30.5,13],[90,0,0]),'sensor-component',ids,'#bbc1c0','19mm family flange diameter from sensor document; production sensor version and internal seat unverified.'))
 for a in np.linspace(0,2*math.pi,96,endpoint=False):
  pieces.append(dict(kind='rod',radiusMm=.045,startMm=[8.2*math.cos(a),31.5,13+8.2*math.sin(a)],endMm=[7.0*math.cos(a),42,13+7.0*math.sin(a)]))
 for y in np.linspace(31.55,41.95,23):
  radius=8.2-(y-31.5)/10.5*1.2;pieces.append(dict(kind='torus',majorRadiusMm=radius,minorRadiusMm=.045,centerMm=[0,float(y),13],rotationDegrees=[90,0,0]))
 for offset in np.arange(-6.8,6.81,.4):
  length=math.sqrt(7.0**2-offset**2)
  pieces.append(dict(kind='rod',radiusMm=.045,startMm=[-length,42,13+float(offset)],endMm=[length,42,13+float(offset)]))
  pieces.append(dict(kind='rod',radiusMm=.045,startMm=[float(offset),42,13-length],endMm=[float(offset),42,13+length]))
 plan['geometry'].append(shape('mq-can-mesh',dict(kind='compound',children=pieces),'sensor-component',ids,'#979f9e','Source-visible tapered metal mesh approximated by explicit rods/rings.0.4–0.6mm grid is a display estimate, not measured weave, gas diffusion or wire manufacturing geometry.',dict(metalness=.68,roughness=.55),angularTolerance=.6))
 pins=[]
 for n,a in enumerate([-135,-90,-45,45,90,135]):
  a=math.radians(a);x,z=4.75*math.cos(a),13+4.75*math.sin(a);pins.append(dict(kind='rod',radiusMm=.45,startMm=[x,18,z],endMm=[x,26.5,z]))
 plan['geometry'].append(shape('mq-can-pins',dict(kind='compound',children=pins),'sensor-component',ids,note='Six family pins on the documented9.5mm circle. Rotation/pin1, insertion depth and contact fits unverified; no mating anchors.'))
 socket=cylinder(8.7,2,[0,25.5,13],[90,0,0]);socket['cuts']=[cylinder(2.7,2.2,[0,25.5,13],[90,0,0])]+[cylinder(.95,2.2,[4.75*math.cos(math.radians(a)),25.5,13+4.75*math.sin(math.radians(a))],[90,0,0])for a in [-135,-90,-45,45,90,135]]
 plan['geometry'].append(shape('mq-sensor-socket',socket,'connector',['photo-9','cad-0'],'#c2c5c0','Photographed six-contact removable socket face. Material, depth, pin1 rotation and internal mounting are estimates; no wiring geometry inferred.',dict(metalness=0,roughness=.7)))
 plan['presentation']['inspectionGroups'].append(dict(id='mq-head-withdrawal',parts=['mq-can-base','mq-can-flange','mq-can-mesh','mq-can-pins'],offsetMm=[0,24,0],sourceIds=['photo-0','photo-7','photo-9'],notes='Source shows removable head. Axial withdrawal is a visual inspection estimate, not electrical hot-swap or fit certification.'))
 plan['dimensions']=dict(width=24,height=74.05,depth=25,unit='mm',basis='image-measurement',sourceId='photo-0',scope='Estimated complete assembly with head; native drawing specifies64mm case only',uncertainty='Sensor insertion/overhang unmeasured, estimated ±2mm alongY.')
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--output',type=Path,default=ROOT/'web/platform/assets');ap.add_argument('--candidates',type=Path,required=True);args=ap.parse_args();entries=[]
for cfg in CONFIG:
 sku,id=cfg['sku'],cfg['id'];src=args.sources/sku
 if not(src/'prepared.json').exists():src=args.sources/id
 prepared=json.loads((src/('prepared.json'if(src/'prepared.json').exists()else'source-inputs.json')).read_text());out=args.output/id;out.mkdir(parents=True,exist_ok=True)
 sources=[];retained=[];dimension_id=next((s['id']for s in prepared['sources']if s.get('kind')=='dimensional-drawing'and s.get('mediaType','').startswith('image/')),None)
 for raw in prepared['sources']:
  s=dict(raw);sid=s['id']
  if sid=='official-shop' or sid.startswith('photo-')and int(sid[6:])not in cfg['photos']:continue
  if sid==dimension_id:s['id']='dimensions'
  if sid=='official-docs'or sid.startswith('sensor-')or sid.startswith('internal-firmware-'):
   s['notes']='Research-local acquisition only; original vendor/source link retained. Document/component/source code not republished, and not required to rebuild explicit geometry plans.'
  elif s['status']=='fetched':
   assert sha(src/s['archiveName'])==s['sha256'];atomic_bytes(out/s['archiveName'],(src/s['archiveName']).read_bytes());retained.append(dict(file=s['archiveName'],sha256=s['sha256'],sourceId=s['id']))
  sources.append(s)
 put(out/'source-inputs.json',prepared);retained.append(dict(file='source-inputs.json',sha256=sha(out/'source-inputs.json'),sourceId='official-docs',notes='Local acquisition manifest, not a manufacturer-authored file. Rebuild uses retainedInputs only.'))
 original=list(trimesh.load(out/'cad-0.stl').split(only_watertight=False));indices=[0,2]if sku in ['U001-C','U169']else[0,3];bb=np.vstack([original[i].bounds for i in indices]);low,high=bb.min(0),bb.max(0);move=-np.r_[((low+high)/2)[:2],low[2]];transform=matrix(move.tolist());long=cfg['size'][1]
 plan=dict(schemaVersion='1',id=id,sku=sku,retainedInputs=retained,geometry=[],textureSources=[],derivedParts=[],presentation=dict(inspectionGroups=[]),dimensions=dict(width=24,height=long,depth=cfg['size'][2],unit='mm',basis='manufacturer-cad-and-official-drawing',sourceId='cad-0'),referencePhotos=[dict(sourceId='photo-'+str(n),file=next(s['archiveName']for s in sources if s['id']=='photo-'+str(n)),view=v,sourceSha256=next(s['sha256']for s in sources if s['id']=='photo-'+str(n)))for n,v in cfg['refs']],provenance=dict(repository='https://github.com/m5stack/M5_Hardware',commit=REV,sourceLicense='M5_Hardware CAD MIT. Manufacturer photos/docs retain their own copyrights; third-party datasheets/component CAD/firmware code are research references, not relicensed or mirrored.',sources=sources),limitations=[],backPhoto=cfg['paper'][0],sourceCaseDimensionsMm=cfg['size'])
 for index in indices:
  name='housing-back'if index==(0 if sku in['U001-C','U169']else 3)else'housing-front';plan['geometry'].append(dict(name=name,kind='stl-component',file='cad-0.stl',component=index,matrixRows=transform,role='shell',color=cfg['color'],basis='manufacturer-cad',sourceIds=['cad-0'],notes='Exact-SKU assembled native component. Other displaced print copies omitted; rigid transform only, no scaling.'))
 if sku=='U199':
  part=next(x for x in plan['geometry']if x['name']=='housing-front');m=original[0];v=m.vertices[m.faces]+move;n=m.face_normals;selected=np.flatnonzero((v[:,:,1].min(1)>=21.1999)&(v[:,:,1].max(1)<=29.2001)&(n[:,2]>.2)&(np.abs(n[:,1])<.01)).tolist();part['triangleIndices']=[i for i in range(len(m.faces))if i not in set(selected)]
  plan['geometry'].append(dict(name='hood-white-insert',kind='stl-component',file='cad-0.stl',component=0,triangleIndices=selected,matrixRows=transform,role='paper',color='#eeeeeb',basis='manufacturer-cad-surface-and-photo-material',sourceIds=['cad-0','photo-3'],notes='Source-visible blank white insert on the actual curved recessed CAD surface. Native triangles partitioned without moving/deleting plastic geometry. Exact film material/thickness and corner trim unmeasured; no flat floating plane.'))
  assert sorted(part['triangleIndices']+selected)==list(range(len(m.faces)));plan['sourceTrianglePartitions']=[dict(file='cad-0.stl',component=0,parts=['housing-front','hood-white-insert'],expectedTriangles=len(m.faces))]
 # Clearances are source-case constraints; absent native layout stays explicit.
 if sku=='U169':
  ppm=(516.9456675194896-280.2742195257322)/16;cx,cy=398.6099435226109,444.2626694471841
  pixel=[(296,168),(504,168),(558,222),(558,547),(505,600),(296,600),(243,547),(243,222)];to_mm=lambda x,y:((x-cx)/ppm,-4+(cy-y)/ppm)
  board=Polygon([to_mm(x,y)for x,y in pixel])
  for x,y,r in [(280.2742195257322,444.41836468684187,53.753758827604386),(516.9456675194896,444.1069742075263,53.027617908469885),(398.5,445,44)]:board=board.difference(Point(to_mm(x,y)).buffer(r/ppm,resolution=48))
  boardgeo=rings(board);photo=board.difference(clip_box(*to_mm(320,800),*to_mm(476,480)))
  for n,patch in enumerate(polygons(photo)):
   plan['derivedParts'].append(dict(id='pcb-known-front-'+str(n),kind='photo-surface',texture='photo-8.webp',geometry=dict(**rings(patch),uvFromMm=[ppm/800,0,cx/800,0,ppm/800,1-cy/800+4*ppm/800],side='front',centerMm=[0,0,2.108]),basis='image-measurement',sourceIds=['photo-8','photo-9','cad-0'],notes='Original orthographic populated-face pixels geometrically clipped to board/holes and away from the separately modeled socket. Opposite face remainsUNKNOWN; image appearance does not certify component heights, stackup or manufacturing layout.'))
  plan['photoCalibration']=dict(sourceId='photo-8',caseMountCentresMm=[[-8,-4],[8,-4]],fittedPixelCentres=[[280.2742195257322,444.41836468684187],[516.9456675194896,444.1069742075263]],pixelsPerMm=ppm,circleResidualPx=[.2680405631,.3161775151],uncertainty='±0.3mm; photo axis difference0.075deg/optical distortion not calibrated. Photo9 is the same populated face oblique, not its rear.')
 else:
  board=clip_box(-10.7,-long/2+1.5,10.7,long/2-1.5)
  for x,y,r in [(-8,-long/2+12,3.6),(8,-long/2+12,3.6),(0,-long/2+12,3.0)]+([(-8,15,3.0),(8,15,3.0)]if sku=='U199'else[]):board=board.difference(Point(x,y).buffer(r,resolution=32))
  boardgeo=rings(board)
 plan['derivedParts'].append(dict(id='pcb-main',kind='pcb-placeholder',color='#25292a'if sku=='U169'else'#6b7070',geometry=dict(sizeMm=[22,long-2 if sku=='U169'else long-3,1],shape='polygon',**boardgeo,centerMm=[0,0,1.6],labelSizeMm=[12,3.5],labelOffsetMm=[0,6],labelSide='back'if sku=='U169'else'both'),basis='image-measurement'if sku=='U169'else'unknown-layout',sourceIds=['photo-8','cad-0']if sku=='U169'else['cad-0','official-docs'],notes='Board outline/clearances/thickness/height are explicit estimates, not native PCB CAD. '+('Known front appearance has its own original-photo projection; the unphotographed rear staysUNKNOWN.'if sku=='U169'else'No hidden chip placement inferred from schematic; native component CAD references are not guessed into this unknown layout.')))
 plan['derivedParts'].append(dict(id='grove-main',kind='connector-visual',connectorType='HY2.0-4P',housingColor='#b92836',housingVariant='open-roof',allowConnections=False,geometry=dict(centerMm=[0,-long/2,4.7],rotation=[math.pi/2,0,0]),basis='image-measurement',sourceIds=['official-docs','photo-0','cad-0'],notes='Source-visible red open-roof socket. The reusable cavity has estimated hidden moulding/depth; pin1/mating orientation and electrical route unverified. No auto-connected cable anchor.'))
 n,crop,size,center=cfg['paper'];file=next(s['archiveName']for s in sources if s['id']=='photo-'+str(n));add_paper(plan,'back-paper',n,file,crop,size,center,[0,math.pi,0])
 backparts=['housing-back','back-paper'];positions=[(0,-long/2+12)]+([(-8,15),(8,15)]if sku=='U199'else[])
 for n,(x,y)in enumerate(positions):screw(plan,x,y,n);backparts.append('back-screw-'+str(n))
 frontparts=['housing-front']
 if sku=='U104':add_paper(plan,'front-ink',9,'photo-9.jpg',[354,514,449,550],[8.3,3.1],[0,-12,8.015],inkOnlyThreshold=215,radiusPx=0);frontparts.append('front-ink')
 if sku=='U199':
  add_paper(plan,'front-paper',3,'photo-3.webp',[497,737,704,806],[15.7,5.4],[0,-12.35,7.825],radiusPx=12);frontparts+=['front-paper','hood-white-insert'];mq_sensor(plan)
 for gid,parts,offset in [('front-cover',frontparts,[0,0,20]),('back-cover',backparts,[0,0,-18])]:plan['presentation']['inspectionGroups'].append(dict(id=gid,parts=parts,offsetMm=offset,sourceIds=['cad-0','photo-0'],notes='Case and its supported print/head faces move as a rigid inspection group. PCB/socket stays fixed; hidden fastening and actual disassembly not certified.'))
 plan['limitations']=['Source-backed visual preview/knowledge only; no guest sensor register, heating, gas/CO2 response, GPIO or power-route behavior implemented.','Exact-SKU native case geometry retained. Plastic/metal/print optics and hidden clearances are estimates; browser GPU/mini/iframe and calibrated1:1 overlays unverified.','Documented Grove pin table: blackGND/red5V/yellowSDA/whiteSCL. SharedI2C requires per-host voltage, level, address, pull-up, power and driver checks; Qwiic3.3V compatibility is not implied.','Unknown board geometry is an explicit replaceable envelope. Schematic/component package CAD does not establish hidden placement. Unverified pin1/hidden mating depth disables connected anchors.']
 plan['limitations'].append(BUS_FACTS[sku]['note'])
 if sku=='U001-C':plan['limitations'].append('Photo2 marketing diagram23.9×23.9×16 conflicts with official specification/native24×32×8 case and flat source-photo aspect; keep the native/drawing geometry, do not stretch it to that marketing label.')
 if sku=='U199':plan['limitations']+=['Native drawing64×24×25 is the case without the inserted head. Complete74.05mm assembly length/10mm head overhang and socket depth are photo estimates±2mm; no full assembled manufacturing dimension published here.','MQ-5 family head mesh is an explicit display approximation; microscopic weave, gas diffusion, heating and electrical pin1 fit unverified. Included functional head is a component of thisSKU, not a separately counted consumable.','InternalSTM32 firmware source/remoteHEX reference is independent of ESP32 host firmware. No binary mirrored; datedMay2025 image versusJuly2025 drawing/hardware subrevision is not shipping-firmware proof.']
 if sku=='U169':plan['limitations'].append('Photos8/9 show the same populated board face. Original-photo front projection is known appearance; opposite face, component heights, stackup and physical layout certification remainUNKNOWN.')
 put(out/'model-plan.json',plan)
 now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');facts=[dict(id='identity',label='SKU及芯片',value=dict(sku=sku,chip=cfg['chip']),basis='official',sourceIds=['official-docs']),dict(id='host-interface',label='模块对外接口',value=dict(protocol='I2C',addresses=cfg['address'],pins={'black':'GND','red':'5V','yellow':'SDA','white':'SCL'},voltageV=5),basis='official',sourceIds=['official-docs'])]
 facts.append(dict(id='published-i2c-pullups',label='图纸上拉与核心电源（非实测总线高电平）',value=BUS_FACTS[sku],basis='official',sourceIds=['official-docs']+[s['id']for s in sources if s['kind']=='schematic'and s['status']=='fetched']))
 for n,t in enumerate(prepared['tables']):facts.append(dict(id='official-table-'+str(n),label=t['heading'],value=t['rows'],basis='official',sourceIds=['official-docs']))
 if sku=='U199':facts.append(dict(id='internal-firmware-reference',label='内部STM32固件调查',value=dict(repository='https://github.com/m5stack/M5Unit-MQ-Internal-FW',commit='31744153440f7e5871aee53743936468d81d9d90',remoteHex='https://raw.githubusercontent.com/m5stack/M5Unit-MQ-Internal-FW/31744153440f7e5871aee53743936468d81d9d90/firmware/U199-Unit-MQ-STM32-FW-TAO-V1-20250508_0x08000000.hex',flashBase='0x08000000',releases=[],role='internal-firmware reference; exact shipping revision not verified'),basis='official',sourceIds=['official-docs','firmware-tree','firmware-releases']))
 knowledge=dict(schemaVersion='1',id=id,kind='accessory',catalogId=id,title=cfg['name'],summary=cfg['chip']+' I²C传感器模块；保留精确型号外壳、来源印刷、连接/供电边界与未知板层。尚未实现本SKU客体协议路由。',summarySourceIds=['official-docs'],updatedAt=now,hardwareRevision=sku+'; exact board/firmware subrevision unknown',identity=dict(manufacturer='M5Stack',sku=sku,controller=cfg['chip']),facts=facts,revisions=[],sources=sources,assets=[dict(id='reference-'+str(n),sourceId='photo-'+str(n),role='manufacturer-photo',url=next(s['url']for s in sources if s['id']=='photo-'+str(n)),localUrl='./assets/'+id+'/'+next(s['archiveName']for s in sources if s['id']=='photo-'+str(n)))for n in cfg['photos']],unknowns=[dict(id='guest-support',label='客体路由/运行验收',value=None,basis='unknown',sourceIds=[],notes='Visual-only; no sensor, power, heater or firmware execution test.'),dict(id='hidden-layout',label='隐藏板级布局与逐口插合',value=None,basis='unknown',sourceIds=[],notes='No native PCB CAD found in exact official product folder; per-port pin1 and hidden connector depth remain unverified.')],collectionNotes=plan['limitations']+['Sensor datasheets/componentCAD and internal firmware source acquisitions are research-local references, not public mirrors; their exact URLs/UTC/hash/byte receipts remain recorded. Offline geometry rebuild uses only retainedInputs.','Official firmware investigation: sensorIC units use host-side libraries/examples, not a standalone ESP32 factory image. U199 has separate internalSTM32 source/remoteHEX, not an ESP32 runtime target.'])
 put(ROOT/'web/platform/knowledge'/(id+'.json'),knowledge)
 entry=dict(schemaVersion='1',id=id,name=cfg['name'],manufacturer='M5Stack',sku=sku,hardwareRevision=knowledge['hardwareRevision'],summary=knowledge['summary'],type='sensor',controller=cfg['chip'],model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='HY2.0-4P',voltage=5),knowledgeUrl='./knowledge/'+id+'.json',dimensions=dict(width=24,height=long,depth=cfg['size'][2],unit='mm',basis='official case drawing',sourceId='cad-0',scope='case-only'if sku=='U199'else'complete native case'),visual=dict(status='manufacturer-cad-shell',modelUrl='./assets/'+id+'/model.json',limitations=plan['limitations']),sources=[dict(title=sku+' M5Stack official documentation',url=next(s.get('resolvedUrl',s['url'])for s in sources if s['id']=='official-docs'),checkedAt=now[:10])],limitations=plan['limitations'],compatibility=dict(simulationSupport='unavailable',notes='Documented protocol/power facts only; no guest route or automatic mating.'))
 entries.append(entry);print(sku,id,'plan prepared',flush=True)
put(args.candidates,entries)
