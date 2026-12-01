#!/usr/bin/env python3
"""One exact M035 record/candidate; physical and guest routes remain disabled."""
import copy,datetime,json,pathlib
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
from accessory_expansion_asset import write,sha
R=pathlib.Path(__file__).resolve().parents[1];P=R/'web/platform';ID='m5stack-module-grbl-m035';A=P/'assets'/ID;D=R/'docs/platform/research/stack055-m035-20261130';D.mkdir(parents=True,exist_ok=True)
m=json.loads((A/'model.json').read_text());sources=copy.deepcopy(m['provenance']['sources']);docs=json.loads((A/'official-docs-excerpt.json').read_text());review=json.loads((A/'reference-interface-review.json').read_text());host=json.loads((A/'reference-host-api-excerpt.json').read_text());burner=json.loads((D/'burner-category-survey.json').read_text());cad=json.loads((D/'cad-search.json').read_text());s={k:v for k,v in burner['source'].items()if k in['id','url','resolvedUrl','status','fetchedAt','mediaType','bytes','sha256','archiveName']};s.update(title='Official M5Burner public category metadata',kind='firmware-metadata',notes=burner['scope']+' Original completeJSON private; queried aliases/categories only, no firmware-list traversal.');sources.append(s)
treeSource={k:v for k,v in cad['source'].items()if k in['id','url','resolvedUrl','status','fetchedAt','mediaType','bytes','sha256','archiveName']};treeSource.update(id='manufacturer-hardware-tree-audit',title='Official M5_Hardware complete pinned tree',kind='technical-resource',notes=cad['scope']+' Complete originalJSON remains private; exact minimum audit receipt/matches in research/cad-search.json.');sources.append(treeSource)
for s in sources:
 if s.get('fetchedAt'):
  original=s['fetchedAt'];stamp=datetime.datetime.fromisoformat(original.replace('Z','+00:00')).replace(microsecond=0).isoformat().replace('+00:00','Z')
  if original!=stamp:s['acquisitionTimestampOriginal']=original;s['fetchedAt']=stamp
clock=D/'knowledge-clock.json'
if not clock.exists():write(clock,dict(updatedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),method='Actual first KB creation; retained once for deterministic metadata regeneration.'))
updated=json.loads(clock.read_text())['updatedAt'];assert all(s.get('fetchedAt','')<=updated for s in sources)
def fact(id,label,value,refs=None,basis='official',**extra):return dict(id=id,label=label,value=value,basis=basis,sourceIds=refs or['docs'],**extra)
avr=json.loads((A/'reference-avr-firmware-excerpt.json').read_text());fixture=json.loads((A/'reference-host-fixture-excerpt.json').read_text())
summary='PARTIAL：M035 GRBL三轴步进模块有界外观；隐藏PCB/驱动接点未知，AVR/GRBL、马达/限位/微步/调流/电源与客体行为未实现。'
facts=[
fact('identity','精确SKU/控制器/三驱动',dict(sku='M035',controller=review['controller'],drivers=review['drivers']),['docs','interface-review','schematic'],notes='ATmega328P-AU +3DRV8825PWPR，不是ESP32/STM32模块；1.5A/32微步是厂家能力而非模拟验收。'),
fact('dimensions','原文/尺寸图冲突',review['dimensions'],['docs','dimensions','interface-review'],unit='mm',notes='文章54.2平方/壳13.2；自身图54平方/壳13.2/整高19.7，模型按图且保冲突，非制造插合公差。'),
fact('mass','官方净重',22.5,unit='g'),
fact('includes','随附产品',docs['includedResources'],notes='仅一主模块；不假设随附外部马达/PSU/限位线，隐藏结构未知。'),
fact('interfaces','各接口/触点源范围',review['interfaces'],['docs','interface-review','photo-0','photo-1','photo-4','photo-5','schematic'],notes='30上SMT裸针/30后well；3电机XH4P+1蓝限位XH4P；6裸ISP焊盘非随附header。逐触点pin1/镜像未核。'),
fact('mbus-table','文章MBus逻辑表',docs['specificationAndPinTables'][3],notes='原文SDA/SCL17/18与V1.1图CORE_SCL13/CORE_SDA14冲突，不选默认宿主GPIO。'),
fact('i2c','电平/上拉/宿主冲突',review['schematicI2C'],['schematic','interface-review','docs'],notes='Q1/Q2 2N7002/10k为源事实，未模拟电平/总线或核实具体宿主。'),
fact('power','电源及DC源冲突',review['power'],['docs','schematic','interface-review'],notes='DC35135 3.5×1.35与图J1 DC5.5冲突；VIN9–24、SYS_P050/PTC、MCU_5V、CORE_3V3分域。FU1 1A PTC不是已模拟限流/热或连续功率保证。'),
fact('dip','四DIP/共享微步/地址',review['sourceSwitch'],['docs','schematic','interface-review'],notes='M0/M1/M2三驱动共用；ADDR仅0x70/71。固定滑块外观，无开关/调流/脉冲行为。'),
fact('microstep-table','微步配置源表',docs['specificationAndPinTables'][1],notes='全步71%电流到1/32均为源说明，无机电执行。'),
fact('address-table','I2C地址源表',docs['specificationAndPinTables'][2],notes='ZIP 0x72/73文件不证明当前硬件可选择更多地址。'),
fact('motor-order','电机逻辑脚/相标边界',review['schematicLogicalMotorMap'],['schematic','photo-4','interface-review'],notes='J4/J5/J6 AOUT1/2/BOUT1/2与对面纸标B-/B+/A-/A+不推断3Dpin1/镜像。'),
fact('limits','限位逻辑与正面纸标',dict(activeLow=True,J3=['END_X','END_Y','END_Z','GND'],paperFacingLabels=['COM','Z','Y','X'],sourcePullupsOhm=10000),['docs','schematic','photo-5'],notes='三路限位+地，不是四路任意GPIO/Grove；无去抖、归零、停止行为。'),
fact('topology','多模块/菊链/Hub/跨品牌方案',dict(stacking='共享MBusI2C须逐宿主/电平/供电/机械核对，原文与图pin冲突先阻断接线',addresses='同段重复0x70/71拒绝；DIP仅两个地址，不提供无限菊链',hub='I2C mux隔离仅在电压/上拉/控制地址核实时可研究；0x70/71与常见mux地址重叠，未实现本SKU Hub链路',motor='各驱动须核双极线圈相序和VIN/电流；无源Hub不能倍增独立驱动',crossBrand='无原生Grove/Qwiic；XH2.54电机/限位四线不等于HY2/QwiicI2C，9–24V与3.3/5V分域',simulation='仅视觉检查，所有锚点禁连，未实现GRBL/AVR/马达/限位/电源客体'),['docs','interface-review','schematic','photo-4','photo-5']),
fact('avr-firmware','实际原厂链接AVR固件调查',avr,['avr-firmware-package'],notes='267896byte ZIP六HEX逐记录checksum/EOF/32KiB范围实核；0x72/73/UART替代与现硬件/出厂版本/12MHz对应未知，未编译/执行/刷写。'),
fact('host-fixture','实际宿主EasyLoader静态证据',fixture,['host-easyloader'],notes='5957632byte PE，416832byte合并ESP32 hostflash及两image XOR/追加SHA实核；非板上AVR固件，未执行。'),
fact('host-api','独立宿主库/UIFlow来源',host,['host-library-13','host-library-14','host-uiflow1-docs','host-uiflow2-docs'],notes='pinned9321963c库TwoWire0x70/CRLF/G90/G91/@，九仓库AVRHEX静态校验；无库/镜像/设备版本等价或客体启动。'),
fact('cad-audit','原厂CAD目录实查',dict(treeCommit=cad['treeSha'],entries=cad['entryCount'],truncated=cad['truncated'],queries=cad['exactSkuQueries'],exactMatches=len(cad['exactMatches'])),['manufacturer-hardware-tree-audit'],notes='复用真实1002项/原UTC/SHA，不是全球仓库缺失声明。'),
fact('burner-audit','官方M5Burner类别实查',dict(categories=burner['returnedCategoryCount'],aliases=burner['queriedExactAliases'],exactMatches=len(burner['exactMatches']),binaryDownloads=0),['manufacturer-burner-device-metadata'],notes='仅类别层，无固件列表遍历或全球缺失推断；链接ZIP/EasyLoader另查。'),
fact('model-scope','模型完整度',m['modelCompleteness'],['docs','photo-1']),
fact('photo-estimates','照片有界尺度',dict(upperRowsXmm=[18.1,20.64],rearRowsXmm=[18.15,20.69],pitchEstimateMm=2.54,poseDepthUncertaintyMm=1.5,completeVisualAABBmm=[54.024,54.012,19.7],heatsinkFinsPerEnvelope=6),['photo-0','photo-1','photo-2','dimensions'],basis='image-measurement',method='正背各按44mm孔独立注册，立体器件有限source面；DC纸贴按自身正面重测中心+15.3，保持5mm宽。',uncertainty='无制造CAD、隐藏DRV8825布局、1:1相机标定或实际插合验收。')]
unknowns=[fact(k,label,None,refs,basis='unknown')for k,label,refs in[
('hidden-pcb','完整PCB层叠/驱动隐藏布局',['photo-1','schematic']),('pin1','MBus/XH/ISP/DC逐脚镜像和宿主冲突',['interface-review','schematic']),('power','仲裁/限流/电流/热/机电',['schematic','docs']),('behavior','GRBL/马达/限位/微步/DIP/调流',['docs','photo-1']),('firmware-version','AVR/宿主/库/12MHz/出厂版本及执行',['avr-firmware-package','host-easyloader','host-library-13']),('fit','实际堆叠/跨品牌接线/插合',['dimensions','photo-4','photo-5'])]]
knowledge=dict(schemaVersion='1',id=ID,kind='accessory',catalogId=ID,title='M5Stack Module13.2 GRBL · M035',summary=summary,summarySourceIds=['docs','interface-review'],updatedAt=updated,hardwareRevision='M035; linkedSch_M5GRBL_V1.1, photo/article/AVRfirmware revisioncorrelation unknown',identity=dict(manufacturer='M5Stack',sku='M035',roles=['three-axis-bipolar-stepper-driver','i2c-grbl-controller','visual-only']),facts=facts,unknowns=unknowns,revisions=[],sources=sources,assets=[dict(id=s['id'],sourceId=s['id'],role='source-reference',url=s['url'],localUrl='./assets/'+ID+'/'+s['archiveName'])for s in m['provenance']['sources']],collectionNotes=m['limitations'])
item=dict(schemaVersion='1',id=ID,name=knowledge['title'],manufacturer='M5Stack',sku='M035',hardwareRevision=knowledge['hardwareRevision'],type='electronic-accessory',controller='ATmega328P-AU + 3xDRV8825PWPR; host MCU separate',summary=summary,knowledgeUrl='./knowledge/'+ID+'.json',model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='MBUS-30P/3X-XH2.54-4P-MOTOR/XH2.54-4P-LIMIT/DC35135/ISP-6PAD',voltage=None,voltageScope='ExternalVIN9–24V, SYS_P050/PTC/MCU_5V andCORE_3V3 distinct; article/schematicpin/DC conflictsunresolved, no acceptedroute/contactmap.',pin1Verified3d=False,allowConnections=False),visual=dict(status='source-photo-estimate',modelUrl='./assets/'+ID+'/model.json',limitations=m['limitations'],completeness=m['modelCompleteness']),dimensions=dict(width=54.2,height=54.2,depth=13.2,unit='mm',basis='official'),limitations=m['limitations'],sources=[dict(title='ExactM035 manufacturerarticle',url=next(s['url']for s in sources if s['id']=='docs'),checkedAt='2026-11-30')])
schemas={p.name:json.loads(p.read_text())for p in(P/'schemas').glob('*.json')};registry=Registry().with_resources((n,Resource.from_contents(s))for n,s in schemas.items())
for schema,obj in[(schemas['knowledge.schema.json'],knowledge),({'$ref':'catalog.schema.json#/$defs/accessory'},item)]:Draft202012Validator(schema,registry=registry,format_checker=FormatChecker()).validate(obj)
known={s['id']for s in sources};assert len(known)==len(sources)
def refs(obj):
 if isinstance(obj,dict):
  for k,v in obj.items():
   if k=='sourceIds':assert set(v)<=known,v
   refs(v)
 elif isinstance(obj,list):
  for v in obj:refs(v)
refs(knowledge);write(P/'knowledge'/f'{ID}.json',knowledge);write(D/'candidate.json',dict(schemaVersion='1',sourceProposal='050',newCatalogCreditNow=0,items=[item]));print(json.dumps(dict(id=ID,modelSha256=sha(A/'model.json'),knowledgeSha256=sha(P/'knowledge'/f'{ID}.json'),strictErrors=0)))
