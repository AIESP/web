#!/usr/bin/env python3
"""M124 visiblemate-outline correction only; preserve published054 source records."""
import argparse,datetime,json,pathlib
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
from accessory_expansion_asset import write,sha
R=pathlib.Path(__file__).resolve().parents[1];P=R/'web/platform';A=P/'assets/m5stack-2relay-m124';D=R/'docs/platform/research/m5-m124-mate-outline-correction-20261130';D.mkdir(exist_ok=True);m=json.loads((A/'model.json').read_text());path=P/'knowledge/m5stack-2relay-m124.json';k=json.loads(path.read_text());clock=D/'knowledge-clock.json'
if not clock.exists():write(clock,dict(updatedAt=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z')))
k['updatedAt']=json.loads(clock.read_text())['updatedAt']
for f in k['facts']:
 if f['id']=='completeness':f['value']=m['modelCompleteness']
k['facts']=[f for f in k['facts']if f['id']!='visible-mate-outline-correction'];k['facts'].append(dict(id='visible-mate-outline-correction',label='已发布054可见端子轮廓纠正',value=dict(quantity=2,perMate=['OwnSOURCE0rearhighscrewbank','frontlowstep','ONEcentralslopebrace','2circularwiremouths','backrowcrossslotheads'],stablePartIds=True,previousPublishedModelSha256='14dfe2ae5203067f981082c0c70f23c677bc5ed6b3023ea505fa5afd2c25e95c',currentModelSha256=sha(A/'model.json'),newCatalogDelta=0,processedDelta=0),basis='image-measurement',sourceIds=['photo-0','official-docs'],method='只用M124自身SOURCE0原像素可见外轮廓修正6个mate实体；主体/继电器/纸贴/派生PCB/UNKNOWN几何与材质逐值不变。',uncertainty='可见轮廓与位置约±0.8mm；HT/VH身份/vendor/key/pin1/隐藏夹线机构/真实配合未知，非制造CAD。',notes='原054patch/receipt/CPU与计数保持历史字节；后续0新增/0处理附带修复，不把既有partial当新增产品。'))
known={s['id']for s in k['sources']}
schemas={p.name:json.loads(p.read_text())for p in(P/'schemas').glob('*.json')};registry=Registry().with_resources((n,Resource.from_contents(s))for n,s in schemas.items());Draft202012Validator(schemas['knowledge.schema.json'],registry=registry,format_checker=FormatChecker()).validate(k)
for f in k['facts']+k['unknowns']:assert set(f['sourceIds'])<=known
write(path,k);print(json.dumps(dict(modelSha256=sha(A/'model.json'),knowledgeSha256=sha(path),sources=len(known),schemaErrors=0,newCatalogDelta=0,processedDelta=0)))
