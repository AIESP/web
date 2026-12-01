#!/usr/bin/env python3
"""Retain exact Cardputer v1.1 CAD; repair optical fit and missing TF mouth."""
import argparse,copy,hashlib,json,math
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
def sha(b):return hashlib.sha256(b).hexdigest()
id='m5stack-k132-v11';base=a.source_root/'web/platform/assets'/id;out=a.out/'platform/assets'/id;out.mkdir(parents=True,exist_ok=True)
model=json.loads((base/'model.json').read_text());plan=json.loads((base/'model-plan.json').read_text());original=copy.deepcopy(model)
cad='manufacturer-cad-8669cf8369';front='product-photo-c6fe04b5f6';bottom='product-photo-b0908c04f0'
face={'id':'display-module-face','kind':'plate','geometry':{'centerMm':[-8.75,16.5,8.465],'depthMm':.03,'outlineMm':[[-12.9,-7.9],[12.9,-7.9],[12.9,7.9],[-12.9,7.9]]},'color':'#101515','basis':'image-measurement','sourceIds':[cad,front],'notes':'Dark module face behind live LCD, constrained by native optical opening25.48x15.48mm atz9.5 and exact-SKU front photo.25.8x15.8mm footprint/0.03mm thickness are estimates. Top8.48mm remains0.02mm behind existing live plane8.5mm; shell rim9.76mm and native LCD carrier unchanged. Full hidden glass/module stack unverified.'}
slot={'id':'micro-sd','kind':'connector-visual','connectorType':'microSD','allowConnections':False,'geometry':{'centerMm':[-12.75,27,.3051],'rotation':[-math.pi/2,0,0],'widthMm':12.1,'heightMm':1.65,'depthMm':3},'basis':'cad-measurement','sourceIds':[cad,bottom],'notes':'Exact own-SKU top-side photo14 labels MICROSD; native straight slot lipx[-19.48952,-6.01048],z[-0.84,1.45020] locates mouth. Thumb notch above is not metal mouth height. Hollow12.1x1.65mm sleeve/depth3mm estimated; continuation reaches existing UNKNOWN board envelope. Socket pin1, insert stop, hidden holder and complete mating unverified.'}
for d in[model,plan]:
 d['presentation']['screen'].update(positionMm=[-8.75,16.5,8.5],basis='cad-measurement',sourceIds=[cad,front],notes='Center follows actual native front-shell optical aperture, not whole LCD-carrier bounding box. Independent photo center[-8.667,16.698]mm agrees within±0.5mm. Existing estimated24.5x13.8mm active size and8.5mm depth retained;1.14inch nominal diagonal is not a manufacturing active-area drawing.')
 d['derivedParts']=[x for x in d['derivedParts']if x['id']not in[face['id'],slot['id']]]+copy.deepcopy([face,slot])
 for g in d['presentation']['inspectionGroups']:
  if g['id']=='front-enclosure':g['parts']=list(dict.fromkeys(g['parts']+[face['id']]))
 lim='Cardputer v1.1 optical XY fit and dark module surround repaired against exact native aperture and independent front photo; exact photo14/native lip locate newly visible TF mouth. Three declared external mouths reviewed; exposed-pad/dock details, hidden PCB layout, pin1 and complete mating remain unverified.'
 d['limitations']=[x for x in d['limitations']if x!=lim]+[lim]
for name,d in[('model.json',model),('model-plan.json',plan)]:(out/name).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
sources=[]
for s in model['provenance']['sources']:
 if s['id']in['official-docs',cad,front,bottom,'product-photo-30b695eaa5','product-photo-8bcd84edcb']:
  s=copy.deepcopy(s);s.setdefault('title','Cardputer v1.1 official '+s['id']);s.setdefault('checkedAt',s['fetchedAt'][:10]);sources.append(s)
changes=[{'interfaceId':port,'merge':{'modelAnchorId':port,'sourceIds':ids}}for port,ids in[('usb-c',['official-docs','product-photo-8bcd84edcb']),('grove',['official-docs','product-photo-30b695eaa5']),('micro-sd',['official-docs',cad,bottom])]]
delivery={'schemaVersion':1,'itemId':id,'preconditions':{'web/platform/assets/'+id+'/'+n:sha((base/n).read_bytes())for n in['model.json','model-plan.json','geometry.bin']},'payloadFiles':{'web/platform/assets/'+id+'/'+n:sha((out/n).read_bytes())for n in['model.json','model-plan.json']},'productSources':sources,'catalogUpdates':changes,'originalScreen':original['presentation']['screen'],'updatedScreen':model['presentation']['screen'],'geometryUnchanged':{'sha256':sha((base/'geometry.bin').read_bytes()),'allNativeAndGeneratedBytesRetained':True},'knowledgeIntegration':{'sourceIds':[cad,front,bottom,'product-photo-30b695eaa5','product-photo-8bcd84edcb'],'measurementEvidence':'cardputer-v11-source-check.json','retainExistingElectricalAndRuntimeFacts':True,'updateAssetHashesAndIndex':True},'status':'partial-source-backed-repair; observing anchors only, complete mating unverified'}
(a.out.parent/'cardputer-v11-change-plan.json').write_text(json.dumps(delivery,ensure_ascii=False,indent=2)+'\n');print(json.dumps(delivery['payloadFiles'],indent=2))
