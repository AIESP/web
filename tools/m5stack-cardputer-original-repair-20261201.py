#!/usr/bin/env python3
"""Retain exact Original Cardputer K132 CAD; repair optical fit and missing TF mouth."""
import argparse,copy,hashlib,json,math
from pathlib import Path
from PIL import Image,ImageDraw
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
def sha(b):return hashlib.sha256(b).hexdigest()
id='m5stack-k132';base=a.source_root/'web/platform/assets'/id;out=a.out/'platform/assets'/id;out.mkdir(parents=True,exist_ok=True)
model=json.loads((base/'model.json').read_text());plan=json.loads((base/'model-plan.json').read_text());original=copy.deepcopy(model)
cad='manufacturer-cad-124e5d10c0';front='product-photo-544b94ae8e';bottom='product-photo-6478c9f59d'
# Exact source photograph, explicit physical paper boundary; oldY302 mask clipped Mic glyph.
source=Image.open(base/'reference-product-photo-544b94ae8e.webp').convert('RGBA');crop=[84,197,715,601];image=source.crop(crop);mask=Image.new('L',(image.width*4,image.height*4),0);draw=ImageDraw.Draw(mask);box=[99,212,227,318];notch=[159,306,205,354]
def local(rect):return[(rect[0]-crop[0])*4,(rect[1]-crop[1])*4,(rect[2]-crop[0])*4,(rect[3]-crop[1])*4]
draw.rounded_rectangle(local(box),radius=12,fill=255);draw.ellipse(local(notch),fill=0);image.putalpha(mask.resize(image.size,Image.Resampling.LANCZOS));image.save(out/'front-card-label.png');model['artifacts']['front-card-label.png']=sha((out/'front-card-label.png').read_bytes())
for records in[model['textures'],plan.get('textureSources',[])]:
 for record in records:
  if record['file']=='front-card-label.png':record.pop('blankSourcePixels',None);record['alphaMask']={'includeRoundedRects':[{'xyxy':box,'radiusPx':3}],'excludeEllipses':[notch]};record['notes']='Exact original source RGB; explicit paper outer edge and screw notch. Old mask ended atsourceY302 and severed Mic icon; revised edgeY318 retains full print without covering screw/case. No static LCD pixels exposed.';record['method']='Original photograph crop; explicit physical alpha mask at4x supersampling; no RGB painting or generated text.'
face={'id':'display-module-face','kind':'plate','geometry':{'centerMm':[-8.75,16.5,8.365],'depthMm':.03,'outlineMm':[[-12.9,-7.9],[12.9,-7.9],[12.9,7.9],[-12.9,7.9]]},'color':'#101515','basis':'image-measurement','sourceIds':[cad,front],'notes':'Dark module face behind live LCD, constrained by native optical opening25.48x15.48mm atz9.54 and exact-SKU front photo.25.8x15.8mm footprint/0.03mm thickness are estimates. Top8.38mm remains0.02mm behind existing live plane8.4mm; shell rim9.8mm and native LCD carrier unchanged. Full hidden glass/module stack unverified.'}
slot={'id':'micro-sd','kind':'connector-visual','connectorType':'microSD','allowConnections':False,'geometry':{'centerMm':[-12.75,27,.3451],'rotation':[-math.pi/2,0,0],'widthMm':12.1,'heightMm':1.65,'depthMm':3},'basis':'cad-measurement','sourceIds':[cad,bottom],'notes':'Exact own-SKU top-side source top photo labels MICROSD; native straight slot lipx[-19.48952,-6.01048],z[-0.8,1.49020] locates mouth. Thumb notch above is not metal mouth height. Hollow12.1x1.65mm sleeve/depth3mm estimated; continuation reaches existing UNKNOWN board envelope. Socket pin1, insert stop, hidden holder and complete mating unverified.'}
for d in[model,plan]:
 d['presentation']['screen'].update(sizeMm=[24.5,13.8],positionMm=[-8.75,16.5,8.4],basis='cad-measurement',sourceIds=[cad,front],notes='Center follows actual native front-shell optical aperture, not whole LCD-carrier bounding box. Independent exact-SKU photo optical center≈[-8.6,16.52]mm agrees within±0.5mm. Old nominal-diagonal25.24x14.2 footprint crosses the narrowing native bevel. Revised24.5x13.8mm is a CAD/photo-constrained active estimate, not a manufacturing drawing; prior depth8.4mm retained.')
 d['derivedParts']=[x for x in d['derivedParts']if x['id']not in[face['id'],slot['id']]]+copy.deepcopy([face,slot])
 for part in d['derivedParts']:
  if part['id']=='keyboard-paper-strips':
   part['geometry']['centerMm'][2]=6.025;part['notes']='Exact-SKU continuous keyboard legend paper sits0.025mm above actual native keyboard support plane6.0mm. Prior whole-key-height paper offset rejected; original source RGB/alpha retained. Left card paper retains existing clearance above maximum native rim; exact paper thickness unknown.'
 for g in d['presentation']['inspectionGroups']:
  if g['id']=='front-enclosure':g['parts']=list(dict.fromkeys(g['parts']+[face['id']]))
 lim='Original Cardputer K132 optical XY fit and dark module surround repaired against exact native aperture and independent front photo; exact source top photo/native lip locate newly visible TF mouth. Three declared external mouths reviewed; exposed-pad/dock details, hidden PCB layout, pin1 and complete mating remain unverified.'
 d['limitations']=[x for x in d['limitations']if x!=lim]+[lim]
for name,d in[('model.json',model),('model-plan.json',plan)]:(out/name).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
sources=[]
for s in model['provenance']['sources']:
 if s['id']in['official-docs',cad,front,bottom,'product-photo-b1f8474dbe','product-photo-f98c346b6a']:
  s=copy.deepcopy(s);s.setdefault('title','Original Cardputer K132 official '+s['id']);s.setdefault('checkedAt',s['fetchedAt'][:10]);sources.append(s)
changes=[{'interfaceId':('grove-port-custom'if port=='grove'else port),'merge':{'modelAnchorId':port,'sourceIds':ids}}for port,ids in[('usb-c',['official-docs','product-photo-f98c346b6a']),('grove',['official-docs','product-photo-b1f8474dbe']),('micro-sd',['official-docs',cad,bottom])]]
delivery={'schemaVersion':1,'itemId':id,'preconditions':{'web/platform/assets/'+id+'/'+n:sha((base/n).read_bytes())for n in['model.json','model-plan.json','geometry.bin','front-card-label.png']},'payloadFiles':{'web/platform/assets/'+id+'/'+n:sha((out/n).read_bytes())for n in['model.json','model-plan.json','front-card-label.png']},'productSources':sources,'catalogUpdates':changes,'originalScreen':original['presentation']['screen'],'updatedScreen':model['presentation']['screen'],'geometryUnchanged':{'sha256':sha((base/'geometry.bin').read_bytes()),'allNativeAndGeneratedBytesRetained':True},'knowledgeIntegration':{'sourceIds':[cad,front,bottom,'product-photo-b1f8474dbe','product-photo-f98c346b6a'],'measurementEvidence':'cardputer-original-source-check.json','retainExistingElectricalAndRuntimeFacts':True,'updateAssetHashesAndIndex':True},'status':'partial-source-backed-repair; observing anchors only, complete mating unverified'}
(a.out.parent/'cardputer-original-change-plan.json').write_text(json.dumps(delivery,ensure_ascii=False,indent=2)+'\n');print(json.dumps(delivery['payloadFiles'],indent=2))
