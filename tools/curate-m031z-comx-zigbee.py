#!/usr/bin/env python3
"""Exact M031-Z source knowledge. No guest, RF, physical fit or pin1 acceptance."""
import copy,datetime,json,pathlib
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
from accessory_expansion_asset import write,sha
R=pathlib.Path(__file__).resolve().parents[1];P=R/'web/platform';ID='m5stack-comx-zigbee-m031-z';A=P/'assets'/ID;D=R/'docs/platform/research/m5-m031z-source-inputs-20261130'
load=lambda name:json.loads((D/(name+'.json')).read_text())
m=json.loads((A/'model.json').read_text());plan=json.loads((A/'model-plan.json').read_text());software=load('software-survey');host=load('host-sdk-git-survey');uiflow=load('uiflow2-pinned-blob-survey');cad=load('cad-investigation');burner=load('burner-category-survey');factory=load('factory-firmware-survey');findings=load('source-findings');technical=load('product-technical')
sources=copy.deepcopy(m['provenance']['sources']);baseSources=copy.deepcopy(sources)
allowed={'id','url','resolvedUrl','status','fetchedAt','attemptedAt','error','bytes','sha256','archiveName','mediaType'}
for raw in software['guides']+[burner['source']]:
 s={k:v for k,v in raw.items()if k in allowed};s.update(title='Exact M031-Z '+s['id'],kind='manufacturer-software-reference',notes='Actualbody privately acquired; minimal technical facts only. Original acquisition '+json.dumps(raw,ensure_ascii=False));sources.append(s)
for sid,name,url,acquired in [
 ('host-sdk-survey','host-sdk-git-survey',host['sourceControlAcquisition']['repository']+'/tree/'+host['sourceControlAcquisition']['commit'],max(x['acquiredAt']for x in host['actualBlobReads'])),
 ('uiflow2-pinned-survey','uiflow2-pinned-blob-survey',uiflow['repository']+'/tree/'+uiflow['commit'],max(x['acquiredAt']for x in uiflow['actualBlobReads'])),
 ('official-hardware-tree','cad-investigation',cad['source']['url'],cad['source']['fetchedAt'])]:
 p=D/(name+'.json');sources.append(dict(id=sid,title='Actual pinned '+sid,url=url,kind='source-control-survey',status='fetched',fetchedAt=acquired,archiveName=p.name,bytes=p.stat().st_size,sha256=sha(p),mediaType='application/json',notes='Retained minimal survey, not a raw Git/API response. Original acquisition receipts preserved in this JSON. CAD snapshot is a Git tree, not a confirmed commit.'))
for s in sources:
 for key in ['fetchedAt','attemptedAt']:
  if key in s:
   old=s[key];s[key]=datetime.datetime.fromisoformat(old.replace('Z','+00:00')).replace(microsecond=0).isoformat().replace('+00:00','Z')
   if old!=s[key]:s['acquisitionTimestampOriginal']=old
known={s['id']for s in sources};assert len(known)==len(sources)
clock=D/'knowledge-final-clock.json'
if not clock.exists():write(clock,dict(updatedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z')))
updated=json.loads(clock.read_text())['updatedAt'];assert all(s.get('fetchedAt','')<=updated for s in sources)
def fact(id,label,value,refs=None,basis='official',**kw):return dict(id=id,label=label,value=value,basis=basis,sourceIds=refs or['official-docs'],**kw)
summary='PARTIAL：M031-Z COMX Zigbee 自身三已见PCB载体/屏蔽罩/30上下M5Bus/两6位DIP/DC/SMA/IPEX可见线段及随附天线有限外观。隐藏CC2630布局、总板数和RF/客体未知，全部连接禁用。'
facts=[
 fact('identity','精确SKU和板级身份',dict(sku='M031-Z',name='COMX Zigbee',radioComponent='DRF1609H',mainChip='CC2630F128'),['official-docs','official-shop','radio-schematic','radio-protocol'],notes='不复用U110 Unit Zigbee或其它COMX的已见布局/模型。模块需要外部M5主机，不是ESP32主控。'),
 fact('architecture','已实际读的TI架构',factory['actualParsedCc2630Architecture'],['radio-datasheet'],notes='主Cortex-M3与RF MAC Cortex-M0 ROM协处理器分开；不据此增加虚构板或guest核实例，屏蔽内具体封装/位置未知。'),
 fact('included','随附功能资源',dict(moduleQuantity=1,antennaQuantity=1,modeledModuleQuantity=1,modeledAntennaQuantity=1),['official-shop','photo-0','photo-5','photo-6'],notes='天线为功能件，独立停放展示；内部导体/中心接点/阻抗/增益/插合仍未知。扳手及包装不单独入库。'),
 fact('dimensions','原厂标称壳体尺寸和含天线质量',dict(sizeMm=[54,54,13.2],massGramsIncludingAntenna=37),['official-docs','dimensions'],notes='13.2是壳体范围，非全部M5Bus公针、SMA或独立天线的完整Box3。未依此强缩外伸件。'),
 fact('drawing-endpoints','本SKU链接的COMX家族尺寸图',dict(caseMm=[54,54,13.2],outerMountPitchMm=[44,44],innerHeadPitchMm=[36,44],mountHoleDiameterMm=3.1,smaProjectionMm=9),['dimensions'],notes='同链接家族图作为范围证据，4.2/2.45为不同端点；具体已售修订、公差和装配深度未知，不是原厂完整制造CAD。'),
 fact('visible-three-carriers','照片可见载体和外观范围',m['sourceReconstruction'],['photo-1','photo-2','photo-3','photo-4','radio-footprint','dimensions'],basis='image-measurement',method='自身照片以44mm安装间距作独立正背/绿色板仿射注册；三可见载体、连接器、体块和独立有限贴面，不将原理图当布局。',uncertainty='板外形/位置约±0.8mm；高度/连接器投影约±1mm；隐藏总板数/内部布局未知。'),
 fact('antenna-envelope','随附天线有界估计',dict(wholeLengthEstimateMm=108,uncertaintyMm=10,parkedSeparately=True,installedOrFitVerified=False),['photo-0','photo-5','photo-6','dimensions'],basis='image-measurement',method='本SKU套件照片比例估计，仅可见外壳、铰接座和金属耦合外形，未借其它SKU尺寸。',uncertainty='全长约±10mm；隐藏中心接点/内部导体/安装转轴和配合未知。'),
 fact('power-domains','整板直流与内部无线域',dict(moduleInputVolts=[5,12],dcConnector='DC5521 5.5×2.1mm centre positive',radioComponentSupplyVolts=3.3,radioUartLogicVolts=3.3),['official-docs','radio-schematic','radio-protocol'],notes='通用HCore图的JW5033H/AMS1117电路不当成本SKU完整selector/反灌路由；5V/12V不能直接进DRF3V3或Qwiic。'),
 fact('current-budget','不同条件的电流来源',dict(articleWorkingMilliAmp=25,articleSleepMicroAmp=5,manualAverageMilliAmp=25,manualStandbyMilliAmp=18,manualReceiveMilliAmp=20,manualTransmitMilliAmp=200,manualSupplyRecommendationMilliAmpGreaterThan=300),['official-docs','radio-protocol'],notes='条件/资料分别保留；文章与DRF组件手册不是同一整机功耗验收，不以25mA替代峰值或host+多模块总电源预算。'),
 fact('m5bus-table','产品页30P逻辑表',technical['tables'][1],['official-docs'],notes='只记录标明GND/3V3/5V及6路可选UART；空项不当NC或自动贯通。表中编号不等于三维母口本地pin1/镜像、配合或所有Core主机兼容。'),
 fact('dip-directions','DIP方向与主机资源',software['physicalDips'],['official-docs','photo-1','host-sdk-survey'],notes='PCB RXD接host TX17/0/13，PCB TXD接host RX16/5/15。每组至多一路，Fire的PSRAM16/17冲突须改其它线；禁止并接多个host输出。另6位配置DIP的已售开关逻辑/实机状态未验收。'),
 fact('uart-layer','UART与空中速率分层',dict(uartBaud=38400,uartFormat='8N1',radioBitrateKbps=250,radioChannels=[11,26],frequencyMHz=[2405,2480],frequencyStepMHz=5),['official-docs','radio-protocol'],notes='38400为主机UART默认，不是250kbps无线速率；无线协议和定时未模拟。'),
 fact('wireless-network','无线角色与拓扑',dict(roles=['Coordinator','Router','EndDevice'],network='Zigbee wireless mesh',articleOpenAreaRangeMetres=1000,manualOpenAreaRangeMetres=1600),['official-docs','radio-protocol'],notes='范围为不同来源开放场景标称，非传播/时延保证。无线Mesh不是有线M5Bus/UART菊链或被动Grove Hub。'),
 fact('host-sdk','实际固定host代码调查',software['hostArduino'],['host-sdk-survey'],notes='9个实际blob逐Git SHA1/SHA256；默认示例PAN/channel不是已售factory身份。Arduino header尾端credential-shaped示例注释仅private，不镜像代码正文或该值。'),
 fact('uiflow','UIFlow固定host驱动行为',uiflow['findings'],['uiflow1-guide','uiflow2-guide','uiflow2-pinned-survey'],notes='固定索引commit的3个实际blob，不称最新HEAD/完整tree；构造读取参数并restart模块是host行为，不证明内部镜像或RF执行。'),
 fact('factory-survey','精确出厂程序调查',factory,['official-docs','radio-datasheet','host-sdk-survey','manufacturer-burner-device-metadata'],notes='三个Easyloader仅M5Core主机示例。内部CC2630固件/版本未确认；分类55项精确0仅分类层有限调查，不是全站不存在结论。小智为ESP32主机语音应用，不冒充CC2630出厂固件。'),
 fact('schematic-scope','两张schematic各自范围',dict(radio='DRF1609H 3V3/KEY/RESET/TX/RX/LED; TMS/TCK not connected in this drawing',carrier='Generic HCore23 / JW5033H / AMS1117 frame'),['radio-schematic','carrier-generic-schematic'],notes='本件自身照片5组3+2+4+2+2共13口；不将通用23针HCore图当完整本件连线或推断调试接口可用。'),
 fact('cad-survey','原厂CAD有限调查',dict(treeSha=cad['treeSha'],actualEntries=1002,truncated=False,exactNativeCadAccepted=False),['official-hardware-tree'],notes='实际Git树topsha/url已核。此前source-only字段误名commit的原包保留；本件未发布净资产改用treeSha，既有发布批次不改。'),
]
unknowns=[fact(id,label,None,refs,basis='unknown')for id,label,refs in[
 ('hidden-layout','屏蔽内MCU封装/位置/走线/真实隐藏总板数',['photo-2','photo-4','radio-datasheet']),
 ('pin1-fit','三维本地pin1/镜像/母口与插头配合/中心接点',['photo-1','photo-3','dimensions']),
 ('power-path','实际selector/供电互供/峰值/反灌保护',['carrier-generic-schematic','official-docs']),
 ('rf-cable','完整隐藏同轴路径/导体/阻抗/RF实测',['photo-2','photo-5']),
 ('factory-runtime','已售factory镜像/版本/CC2630执行/无线互通',['official-docs','manufacturer-burner-device-metadata']),
]]
assets=[]
for row in plan['retainedSources']:
 sid=row['sourceId'];source=next(s for s in baseSources if s['id']==sid);assets.append(dict(id=sid,sourceId=sid,role='source-reference',url=source['url'],localUrl='./assets/'+ID+'/'+row['file']))
k=dict(schemaVersion='1',id=ID,kind='accessory',catalogId=ID,title='M5Stack Module COMX Zigbee · M031-Z',summary=summary,summarySourceIds=['official-docs','photo-0','photo-2'],updatedAt=updated,hardwareRevision='M031-Z; actual shipped board/factory revision unknown; linked COMX family drawing and DRF1609H references bounded',identity=dict(manufacturer='M5Stack',sku='M031-Z',roles=['uart-radio-module','wireless-zigbee-mesh','visual-only']),facts=facts,unknowns=unknowns,revisions=[],sources=sources,assets=assets,collectionNotes=findings['limitations'])
item=dict(schemaVersion='1',id=ID,name=k['title'],manufacturer='M5Stack',sku='M031-Z',hardwareRevision=k['hardwareRevision'],type='electronic-accessory',controller='CC2630F128 Cortex-M3 plus internal RF MAC ROM coprocessor; hidden pose unknown',summary=summary,knowledgeUrl='./knowledge/'+ID+'.json',model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='M5Bus30 UART-selectable / DC5521 / SMA radio',voltage=3.3,voltageScope='3V3 radio/UART logic; module DC input 5–12V is a separate power domain; no Grove/Qwiic direct compatibility',pin1Verified3d=False,allowConnections=False),visual=dict(status='source-photo-estimate',modelUrl='./assets/'+ID+'/model.json',limitations=findings['limitations'],completeness=m['modelCompleteness']),dimensions=dict(width=54,height=54,depth=13.2,unit='mm',basis='official'),limitations=findings['limitations'],sources=[dict(title='Exact official M031-Z article',url='https://docs.m5stack.com/en/module/Module_COMX_Zigbee',checkedAt=updated[:10])])
schemas={p.name:json.loads(p.read_text())for p in(P/'schemas').glob('*.json')};registry=Registry().with_resources((n,Resource.from_contents(s))for n,s in schemas.items())
for schema,obj in[(schemas['knowledge.schema.json'],k),({'$ref':'catalog.schema.json#/$defs/accessory'},item)]:Draft202012Validator(schema,registry=registry,format_checker=FormatChecker()).validate(obj)
def refs(x):
 if isinstance(x,dict):
  for key,v in x.items():
   if key=='sourceIds':assert set(v)<=known,(key,v)
   refs(v)
 elif isinstance(x,list):
  for v in x:refs(v)
refs(k);write(P/'knowledge'/f'{ID}.json',k);write(D/'candidate.json',dict(schemaVersion='1',sourceProposal='052',newCatalogCreditNow=0,items=[item]));print(json.dumps(dict(modelSha256=sha(A/'model.json'),knowledgeSha256=sha(P/'knowledge'/f'{ID}.json'),strictSchemaErrors=0,sources=len(sources))))
