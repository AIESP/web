#!/usr/bin/env python3
"""One exact M002 knowledge record and candidate; no shared catalog edits."""
import copy,datetime,json,pathlib
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
from accessory_expansion_asset import write,sha
R=pathlib.Path(__file__).resolve().parents[1];P=R/'web/platform';ID='m5stack-module-battery-m002';A=P/'assets'/ID;D=R/'docs/platform/research/stack051-m002-20261130';D.mkdir(parents=True,exist_ok=True)
m=json.loads((A/'model.json').read_text());sources=copy.deepcopy(m['provenance']['sources']);burner=json.loads((D/'burner-category-survey.json').read_text());cad=json.loads((D/'cad-search.json').read_text())
source={k:v for k,v in burner['source'].items()if k in ['id','url','resolvedUrl','status','fetchedAt','mediaType','bytes','sha256','archiveName']};source.update(title='Official M5Burner public device-category metadata',kind='firmware-metadata',notes=burner['scope']+' Original response remains private acquisition cache; no public fullJSON mirror.');sources.append(source)
for s in sources:
 if s.get('fetchedAt'):
  original=s['fetchedAt'];canonical=datetime.datetime.fromisoformat(original.replace('Z','+00:00')).replace(microsecond=0).isoformat().replace('+00:00','Z')
  if original!=canonical:s['acquisitionTimestampOriginal']=original;s['fetchedAt']=canonical
clock=D/'knowledge-clock.json'
if not clock.exists():write(clock,dict(updatedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),method='Actual first record creation, retained once for deterministic metadata regeneration.'))
updated=json.loads(clock.read_text())['updatedAt'];assert all(s.get('fetchedAt','')<=updated for s in sources)
def fact(id,label,value,refs=None,basis='official',**extra):return dict(id=id,label=label,value=value,basis=basis,sourceIds=refs or['docs'],**extra)
summary='PARTIAL：M002自身750mAh电池模块外观、30P公针/母座及白色短2P引线；隐藏保护电路/夹持/堆叠插合和充放电行为未知，14/13.1mm尺寸冲突保留。'
completeness=copy.deepcopy(m['modelCompleteness'])
facts=[fact('identity','精确SKU',dict(sku='M002',family='M5Stack stackable battery module',capacitymAh=750)),
 fact('dimensions-current','当前官方完整模块尺寸',dict(width=54,height=54,depth=14),unit='mm'),
 fact('dimensions-legacy','直接链接尺寸图',dict(width=54,height=54,wholeDepth=13.1,frameDepth=6.6,cornerRadius=5,holePitch=44,mountingBoreDiameter=3.1,sideBoreDiameter=1.6,sideBoreSpacing=28),['dimensions'],unit='mm',notes='Current14mm versus drawing13.1mm retained; no manufacturing revision inferred or non-uniform CAD scaling.'),
 fact('mass','官方完整模块净重',24,unit='g'),fact('includes','原厂随附',dict(completeBatteryModule=1)),
 fact('source-compatibility','文档堆叠说明',dict(exampleBaseFamilies=['M5GO','Basic'],stacking='Multiple battery modules described as parallel-connectable'),notes='Manufacturer application statement only. Exact host/base revisions, rail current limits, charge protections and electrical netlist not established; no simulated parallel battery path.'),
 fact('printed-cell-rating','自身照片电池标记',dict(voltageV=3.7,capacitymAh=750,printedCellMark='503048'),['photo-1'],notes='Ordinary manufacturer cell code/rating, not a private user unit identifier. Cell data does not define every30P connector pin voltage.'),
 fact('visible-connectors','实际可见接口',dict(upperMalePosts=30,rearFemaleWells=30,whiteBatteryLeadPlug=1,protoBores=33),['photo-0','photo-1','dimensions'],notes='Physical counts only. Pin1/face mirror, hidden female contacts and host signal mapping not verified. Functional shortlead exterior modeled with hidden contact paths unknown.'),
 fact('source-cad-audit','结构件目录调查',dict(commit=cad['treeSha'],treeEntries=cad['entryCount'],truncated=cad['truncated'],exactM002Matches=0),['docs'],notes='Actual completeM5_Hardware tree receipt and excludedrelatedA068/A151 records retained in research/cad-search.json. No exact CAD accepted; does not claim every external repository/footprint has been exhaustively searched.'),
 fact('firmware-survey','独立固件身份调查',dict(exactProductArticleFirmwareLinks=0,standaloneMCUEstablished=False,independentFactoryImageEstablished=False,exactUIFlowImageEstablished=False,exactXiaozhiImageEstablished=False),notes='Battery accessory has no independent MCU/factory image identity established by retained exact product article. Host firmware is a different target; no generic UIFlow/MicroPython substitution.'),
 fact('burner-survey','M5Burner精确类别调查',dict(snapshotCategories=burner['returnedCategoryCount'],queries=burner['queriedExactAliases'],exactMatches=len(burner['exactMatches']),binaryDownloads=0),['manufacturer-burner-device-metadata'],notes='Device-category layer only, no firmware-list traversal and no global absence claim.'),
 fact('model-scope','完整度',completeness,['docs','photo-0','photo-1']),
 fact('photo-pose','照片有界几何',dict(upperRowsX=[18.43,20.97],rearRowsX=[18.6,21.14],frameHeight=6.6,cellEnvelope=[30,47.3,5.8]),['photo-0','photo-1','dimensions'],basis='image-measurement',method='Four own-source mounting-hole centers registered to independent44mm drawing pitch, separately per face. Finite known-board/cell/head surfaces, actual holes and cavities.',uncertainty='Registration approx±0.8mm; separate contact rows±1.3mm due source height parallax. Cell width/length/height±1/1.5/1.5mm. Positions are not physical mating tolerances.')]
unknowns=[fact(id,label,None,refs,basis='unknown')for id,label,refs in[
 ('hidden-layout','真实PCB轮廓/层叠/保护电路元件布局',['photo-0','photo-1']),
 ('local-pin1','30P局部pin1/背视镜像/逐线连接与宿主对应',['photo-0','photo-1']),
 ('hidden-plug','短2P端子隐藏夹持/接触路径/型号/插合公差',['photo-1']),
 ('power-routing','并联路径/限流/充放电/热模型与实测',['docs']),
 ('revision','14mm现文与13.1mm旧图对应硬件版本',['docs','dimensions']),
 ('cross-host','各宿主与多模块堆叠的实际机械和电气兼容',['docs'])]]
knowledge=dict(schemaVersion='1',id=ID,kind='accessory',catalogId=ID,title='M5Stack Module Battery 750mAh · M002',summary=summary,summarySourceIds=['docs','photo-1','dimensions'],updatedAt=updated,hardwareRevision='M002; exact manufacturing revision unknown, current14mm and linked13.1mm drawing conflict',identity=dict(manufacturer='M5Stack',sku='M002',roles=['battery-expansion','visual-only']),facts=facts,unknowns=unknowns,revisions=[],sources=sources,assets=[dict(id=s['id'],sourceId=s['id'],role='source-reference',url=s['url'],localUrl='./assets/'+ID+'/'+s['archiveName'])for s in m['provenance']['sources']],collectionNotes=m['limitations'])
item=dict(schemaVersion='1',id=ID,name=knowledge['title'],manufacturer='M5Stack',sku='M002',hardwareRevision=knowledge['hardwareRevision'],type='electronic-accessory',controller='750mAh cell; standalone MCU not established',summary=summary,knowledgeUrl='./knowledge/'+ID+'.json',model=dict(id='visual-only',status='visual-only'),parameters={},connector=dict(type='MBUS-30P/BATTERY-2P',voltage=None,voltageScope='3.7V cell marking does not define all MBus pins or approve rail/charge routing; exact multi-domain mapping unknown.',pin1Verified3d=False,allowConnections=False),visual=dict(status='source-photo-estimate',modelUrl='./assets/'+ID+'/model.json',limitations=m['limitations'],completeness=completeness),dimensions=dict(width=54,height=54,depth=14,unit='mm',basis='official'),limitations=m['limitations'],sources=[dict(title='Exact M002 manufacturer article',url=next(s['url']for s in sources if s['id']=='docs'),checkedAt='2026-11-30')])
schemas={p.name:json.loads(p.read_text())for p in(P/'schemas').glob('*.json')};registry=Registry().with_resources((name,Resource.from_contents(s))for name,s in schemas.items())
for schema,obj in[(schemas['knowledge.schema.json'],knowledge),({'$ref':'catalog.schema.json#/$defs/accessory'},item)]:Draft202012Validator(schema,registry=registry,format_checker=FormatChecker()).validate(obj)
known={s['id']for s in sources};assert len(known)==len(sources)
def refs(obj):
 if isinstance(obj,dict):
  for key,value in obj.items():
   if key=='sourceIds':assert set(value)<=known,value
   refs(value)
 elif isinstance(obj,list):
  for v in obj:refs(v)
refs(knowledge);write(P/'knowledge'/f'{ID}.json',knowledge);write(D/'candidate.json',dict(schemaVersion='1',sourceProposal='045',newCatalogCreditNow=0,items=[item]));print(json.dumps(dict(id=ID,knowledgeSha256=sha(P/'knowledge'/f'{ID}.json'),modelSha256=sha(A/'model.json'),strictErrors=0)))
