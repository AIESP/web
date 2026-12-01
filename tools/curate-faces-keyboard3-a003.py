#!/usr/bin/env python3
"""Source-backed A003-V3 knowledge and one original049 candidate; no catalogs."""
import pathlib,json,copy,datetime,hashlib
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
from accessory_expansion_asset import write,sha
R=pathlib.Path(__file__).resolve().parents[1];P=R/'web/platform';ID='m5stack-faces-keyboard-v3-a003';A=P/'assets'/ID;D=R/'docs/platform/research/faces-recovery-20261130/A003-V3'
m=json.loads((A/'model.json').read_text());sources=copy.deepcopy(m['provenance']['sources']);modelSources=copy.deepcopy(sources);stage=json.loads((D/'source-stage.json').read_text());fw=json.loads((D/'firmware-survey.json').read_text())
raw=fw['treeAcquisition'];tree={k:v for k,v in raw.items()if k in ['url','resolvedUrl','status','fetchedAt','mediaType','bytes','sha256','archiveName']};tree.update(id='internal-repository-tree',title='Pinned exact A003-V3 internal STM32 firmware repository tree',kind='firmware-source-tree',notes='Complete243-entry pinned Git tree actual HTTP identity; original JSON remains acquisition cache only. Public firmware-survey.json records selected text and Gitblob identity. No BIN/HEX or byte-array firmware headers downloaded.');sources.append(tree)
for sid in ['software-4','software-6']:
 src=next(s for s in stage['sources']if s['id']==sid);source={k:v for k,v in src.items()if k not in ['httpStatus']};source.update(title='Exact A003-V3 '+('Arduino host example'if sid=='software-4'else'UIFlow2 documentation'),kind='host-software-reference',notes='Original acquisition identity, full HTML remains private if fetched. Official host example/reference only, not an independent base ESP32 factory image.');sources.append(source)
for s in sources:
 if 'fetchedAt'in s:
  original=s['fetchedAt'];canonical=datetime.datetime.fromisoformat(original.replace('Z','+00:00')).replace(microsecond=0).isoformat().replace('+00:00','Z')
  if original!=canonical:s['acquisitionTimestampOriginal']=original;s['fetchedAt']=canonical
clock=D/'knowledge-clock.json'
if not clock.exists():write(clock,dict(updatedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),method='Actual first record creation UTC, retained for deterministic regeneration.'))
updated=json.loads(clock.read_text())['updatedAt'];assert all(s.get('fetchedAt','')<=updated for s in sources)
summary='PARTIAL：A003-V3自身照片/图纸有界35键、4独立纸条、2LED与22P母座；真实PCB/隐藏开关/插合及I2C客体行为未还原。'
def fact(id,label,value,refs=None,basis='official',**extra):return dict(id=id,label=label,value=value,basis=basis,sourceIds=refs or ['official-docs'],**extra)
facts=[
 fact('identity','精确SKU','A003-V3'),
 fact('controller','本体MCU','STM32F030C8T6'),
 fact('current-dimensions','当前官方规格顺序',[57,54.1,10.0],unit='mm'),
 fact('weight','当前官方净重',21.4,unit='g'),
 fact('standby','当前文档面板待机功耗',dict(voltage=3.3,currentMilliamp=5.51),notes='Panel-only manufacturer statement, no electrical load/power simulation verification.'),
 fact('includes','原厂随附',dict(facesKeyboard3Panel=1)),
 fact('completeness','模型范围',m['modelCompleteness'],['official-docs','photo-5','photo-6']),
 fact('drawing-scopes','自身尺寸图不同测量范围',dict(longSide=56.96,shortSide=54.1,faceToBoard=9.1,case=10,keyToCase=9.7,faceToRearConnector=11.31,holeGrid=[44,44],headHorizontalSpan=36,cornerRadiusBottom=5.05,topCurve=5.1,headerPitch=2.54),['dimensions'],unit='mm',notes='9.7 key/case scope excludes rear socket endpoint11.31. Current10.0 article and diagram9.7/10/11.31 remain separate; exact manufacturing revision/photographic projection not independently certified.'),
 fact('interfaces','厂家通信接口',dict(type='I2C',default7BitAddress=8,irq='active-low',physicalConnector='Faces22P'),['official-docs','internal-protocol']),
 fact('compatibility','文档宿主范围','Faces Bottom series',notes='Source family statement only; not a30P MBus, Grove or Qwiic physical/electrical compatibility certification.'),
 fact('document-pin-table','文档Faces Panel Bus列示',{'1':'GND','2':None,'3':'G35','4':'3V3','16':'SDA','18':'SCL'},notes='Unlisted cells remain unassigned. Schematic J1 lists the opposite pair numbering view; local physicalpin1/mirror not resolved.'),
 fact('schematic-j1','原理图J1网络顺序',{'1':'5V','2':'GND','3':'3V3','4':'AD35','15':'SDA','17':'SCL'},['schematic'],notes='Logical schematic reference only; retained separately from article numbering, no inherited localpin1 mapping.'),
 fact('pullups','I2C与中断电阻',dict(sdaR7='NC_0603',sclR6='NC_0603',interruptR3Ohm=10000),['schematic'],notes='Own schematic marks SDA/SCL pullup positions unpopulated. Host-domain voltage, effective hub pullups, 5V versus3V3 bus routing and local pin1 must be resolved before enabling connection.'),
 fact('buttons','35个实际物理键与4排布局',dict(quantity=35,physicalRowCounts=[10,10,10,5],keyRecords='physical-keys.json'),['photo-5','internal-scan','internal-protocol']),
 fact('internal-scan','固定源码的扫描组',dict(matrixModes=3,matrixInputs='PA0..PA9',mode1IndexByBit=list(range(9,-1,-1)),mode2IndexByBit=list(range(19,9,-1)),mode3IndexByBit=[32,28,27,26,25,24,23,22,21,31],directSpecialInputs={'aA':'PC13','ALT':'PC14','Enter':'PC15','SYM':'PF0','FN':'PF1'}),['internal-scan','internal-main-pins'],notes='Physical four rows differ from three10-line electrical scan modes plus five specials. Normal idr_to_key rejects no-key or multiple lows within a scanned group; Direct mode exposes matrix states. InternalMCU inputs are not host connector pins.'),
 fact('protocol','发布v03协议范围',dict(defaultAddress=8,busKilobits=[100,400],operatingModeRegister=240,normalByteRead=1,directPacketBytes=10,ledModeRegister=241,deviceIdRegister=208,uidRange=[224,235],versionRegister=254,addressRegister=255,modifierPriority=['ALT','SYM','FN','aA','default'],enter='oneIRQ then0D and0A across two reads; clearsIRQ after both'),['internal-protocol'],notes='UID-register mechanism documented; no actual per-device UID payload retained. Address reconfiguration persists and takes about20ms, exact validrange not supplied by protocol.'),
 fact('protocol-source-difference','协议/固定源码细节差异',dict(keyIndex=32,column='FN',protocolCell='S followed by space',sourceCell='single space'),['internal-protocol','internal-scan'],notes='Literal documented mapping ambiguity retained; no runtime decision or behavior claimed.'),
 fact('firmware-source','精确内部固件调查',stage['internalFirmware'],['official-docs','internal-repository-tree','internal-version','internal-protocol'],notes='Released internal STM32 firmware/source found. Factory-installed revision not established; host ESP32 upgrade utility is a different target.'),
 fact('firmware-versions','本体固件版本',dict(protocolApplicable='v03',protocolVersionValue=3,currentPinnedCodeVersion=3,pinnedCommit=fw['commit']),['internal-protocol','internal-version','internal-repository-tree']),
 fact('software-entrypoints','软件资料调查',stage['hostSoftware'],['software-4','software-6','official-docs'],notes='UIFlow2 source attempt returned403; it stays failed/linked provenance, not a fabricated successful retrieval. No exact Xiaozhi/host factory image found in this bounded source survey.'),
 fact('indicators','2个真实蓝色LED',dict(quantity=2,internalOutputs=['PB4','PB5'],controlRegister=241,manualValues=[128,144,160,176],visibleModel='Unpowered pale lens/dark carrier and metal only; no glow'),['photo-5','schematic','internal-main-pins','internal-protocol'],notes='TwoLED circuit established by own schematic and pinned source. Hidden routing and assembly attachment remain unknown.'),
 fact('visible-mechanics','可见机构几何范围',dict(physicalCaps=35,ownPaperStrips=4,blueLeds=2,qfpBody=1,qfpVisibleLeads=48,femaleMouths=22,goldVisibleInserts=4,silverVisibleHeads=4,swdBores=5),['photo-3','photo-5','photo-6','photo-9','dimensions'],basis='image-measurement',method='Own source contour extraction and independent44mm hole-grid homography; separate finite print faces, cap/connector volumes and UNKNOWN opposite board face.',uncertainty='Ownphoto positions approx±0.5mm, rear socket backdepth±0.5mm, hidden stems/board layers/case wall not manufacturing metrology.'),
 fact('assembly-envelope','完整模型显示边界估计',dict(localX=54.1,localY=56.96,fullDepth=11.91,rearSocketZ=-11.31,keyTopZ=.6),['dimensions','photo-5','photo-9'],basis='image-measurement',unit='mm',method='Own drawing XY and11.31face-to-rear socket scope plus0.6key-to-face difference; own sidephoto supports arrangement; no scale of contactpitch to force10.0.',uncertainty='Rear socket endpoint±0.5mm, source projection/hidden clearance unknown; actual Three bounds tested separately and do not certify manufacturing fit.'),
]
unknowns=[fact(id,label,None,refs,basis='unknown')for id,label,refs in[
 ('pcb-layout','真实PCB板形/层叠/正面器件/走线',['photo-6','schematic']),
 ('switch-mechanics','隐藏按键支撑/开关布局/机械行程',['photo-1','photo-5','photo-9']),
 ('local-pin1','22P局部pin1/文章与原理图视向镜像/插合',['official-docs','schematic','photo-6']),
 ('exact-depth','后母座隐藏深度与9.7/10/11.31尺寸范围对应',['official-docs','dimensions','photo-9']),
 ('factory-revision','实际出厂安装的STM32固件版次与完整主机恢复镜像',['official-docs','internal-repository-tree']),
 ('cross-brand','其它Faces版次及Grove/Qwiic跨品牌物理电气互配',['official-docs']),
 ('runtime','本SKU真实客体I2C/IRQ/35键/LED行为实现',['internal-protocol','internal-scan'])]]
k=dict(schemaVersion='1',id=ID,kind='accessory',catalogId=ID,title='M5Stack Faces Keyboard3 · A003-V3',summary=summary,summarySourceIds=['official-docs','photo-5','dimensions'],updatedAt=updated,hardwareRevision='A003-V3; exact manufactured revision unknown, current10.0/article versus9.7/10/11.31 drawing scopes retained',identity=dict(manufacturer='M5Stack',sku='A003-V3',roles=['faces-keyboard-panel','visual-only']),facts=facts,unknowns=unknowns,revisions=[],sources=sources,assets=[dict(id=s['id'],sourceId=s['id'],role='retained-own-source',url=s['url'],localUrl='./assets/'+ID+'/'+s['archiveName'])for s in modelSources],collectionNotes=m['limitations'])
item=dict(schemaVersion='1',id=ID,name=k['title'],manufacturer='M5Stack',sku='A003-V3',hardwareRevision=k['hardwareRevision'],type='electronic-accessory',controller='STM32F030C8T6, host MCU separate',summary=summary,knowledgeUrl='./knowledge/'+ID+'.json',model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='FACES-22P',voltage=None,voltageScope='3V3 panel logic and5V bus are separate documented domains; physical pin1/end-view mirror unresolved, no routed voltage approval.',pin1Verified3d=False,allowConnections=False),visual=dict(status='source-photo-estimate',modelUrl='./assets/'+ID+'/model.json',limitations=m['limitations'],completeness=m['modelCompleteness']),dimensions=dict(width=54.1,height=56.96,depth=11.91,unit='mm',basis='image-measurement',notes='Local portrait axes; rear connector-inclusive depth estimate, not current article10.0mm manufacturing claim.'),limitations=m['limitations'],sources=[dict(title='Exact A003-V3 official article',url=sources[0]['url'],checkedAt='2026-11-30')])
schemas={p.name:json.loads(p.read_text())for p in(P/'schemas').glob('*.json')};registry=Registry().with_resources((name,Resource.from_contents(d))for name,d in schemas.items())
for schema,obj in[(schemas['knowledge.schema.json'],k),({'$ref':'catalog.schema.json#/$defs/accessory'},item)]:Draft202012Validator(schema,registry=registry,format_checker=FormatChecker()).validate(obj)
known={s['id']for s in sources};assert len(known)==len(sources)
def refs(v):
 if isinstance(v,dict):
  for key,value in v.items():
   if key=='sourceIds':assert set(value)<=known,(key,value)
   refs(value)
 elif isinstance(v,list):
  for x in v:refs(x)
refs(k);write(P/'knowledge'/f'{ID}.json',k);write(D/'candidate.json',dict(schemaVersion='1',sourceProposal='049',newPrimaryCreditNow=0,items=[item]));print(json.dumps(dict(id=ID,knowledgeSha256=sha(P/'knowledge'/f'{ID}.json'),strictSchemaErrors=0,sourceCount=len(sources),modelSha256=sha(A/'model.json'))))
