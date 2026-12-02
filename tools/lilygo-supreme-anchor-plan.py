#!/usr/bin/env python3
"""Locate source-backed Supreme carriers; never grant mating or electrical routes."""
import argparse,copy,gzip,hashlib,json
from pathlib import Path
import numpy as np,trimesh
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--catalog',type=Path,required=True);a=ap.parse_args();r=a.evidence_root
dest=r/'draft-payload/web/platform/assets/lilygo-t-beam-supreme';m=json.loads((dest/'model.json').read_text());raw=np.frombuffer(gzip.decompress((dest/m['binary']).read_bytes()),dtype='<f4').reshape(-1,6);parts={p['name']:p for p in m['parts']};anchors=copy.deepcopy(json.loads((r/'photo-port-reference-reconstruction.json').read_text())['anchorDrafts']);witnesses=[]
photo=['lilygo-t-beam-supreme-official-photo-0','supreme-stage24-rokland-case-assembly'];identity=np.eye(4).tolist()
def rows(parent):
 p=parts[parent];return raw[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
def add(id,type,parent,pos,sources,basis,notes,normal=None,tangent=None,samples=None):
 q={'id':id,'type':type,'parentPart':parent,'positionMm':pos,'sourceIds':sources,'allowConnections':False,'basis':basis,'notes':notes}
 if normal is not None:q['normal']=normal
 if tangent is not None:q['tangent']=tangent
 if samples is not None:q['mouthViewSamplesMm']=samples
 anchors.append(q)
# Actual lip plane, with samples strictly inside the reference opening. Samples
# are absolute parent-local millimetres, not offsets or target-ignore regions.
for q in anchors:
 p=np.array(q['positionMm']);n=q['normal'];samples=[]
 if q['id']=='usb-c-photo-main':samples=[[p[0]+x,p[1],p[2]+z]for x in[-3.8,0,3.8]for z in[-.85,0,.85]]
 if q['id']=='micro-sd-base-photo':samples=[[p[0]+x,p[1],p[2]+z]for x in[-5.3,0,5.3]for z in[-.45,0,.45]]
 if q['id']=='micro-usb-photo-core':samples=[[p[0],p[1]+y,p[2]+z]for y in[-2.8,0,2.8]for z in[-.6,0,.6]]
 if q['id']=='uart-4p-photo-back':samples=[[p[0],p[1]+y,p[2]+z]for y in[-2.2,0,2.2]for z in[-.7,0,.7]]
 if q['id'].startswith('core-'):samples=[[p[0]+.8*np.cos(t),p[1]+.8*np.sin(t),p[2]]for t in np.linspace(0,2*np.pi,8,endpoint=False)]
 q['mouthViewSamplesMm']=samples
 witnesses.append({'id':q['id'],'parentLocalToClosedAssembly':identity,'sourcePhotoRegistration':'source-photo-native-registration.json','occupiedClosedAssembly':q['id']in['core-lora-coax-photo','core-gps-coax-photo'],'surface':'Rebuilt source-site actual front lip; core coax samples on reference annular metal rim, never cylinder axis.'})
add('rf-threaded-photo-end','RF-threaded-visual','rf-photo-threaded-outer',[9.785,63.78,2.5],photo+['supreme-stage24-bracket-native'],'SameSKU observed threaded RF end normal+Y, bracket open channel and photo registered axis. Reference 1/4-36 outer relief is not exact vendor thread certification.','Contact gender, polarity, mating and RF performance unresolved.',[0,1,0],[1,0,0],[[9.785+2.6*np.cos(t),63.78,2.5+2.6*np.sin(t)]for t in np.linspace(0,2*np.pi,12,endpoint=False)])
# Place samples ON actual annular copper, rather than empty drill axes.
for tag,x in [('low-x',-13.35),('high-x',13.35)]:
 samples=[[x+.70,12.22+2.54*i,1.015]for i in range(13)]
 add('gpio-13p-photo-'+tag,'PTH-13P-2.54mm','gpio-two-13p-top-copper',samples[6],photo,'SameSKU visible two13hole rows, source native-scale registration. Actual rebuilt copper annulus sample radius.70 lies between hole.50 and copper.95; height1.015 is the visible surface.','Bare mixedGPIO/power pads; no fitted header, physical pin1/ordinal or added route certified.',[0,0,1],[0,1,0],samples)
# The terminals are physical leaves, not the broad plastic holder. Use actual
# rear-facing mesh surfaces; insertion/contact-axis normal remains unverified.
for i,side in enumerate([-1,1]):
 parent='battery-contact-photo-leaf-'+str(i);v=rows(parent);tri=v.reshape(-1,3,6);eligible=tri[:,0,5]<-.05;assert eligible.any();sub=tri[eligible,:,:3];mesh=trimesh.Trimesh(vertices=sub.reshape(-1,3),faces=np.arange(sub.size//3).reshape(-1,3),process=False);queries=np.array([[x,34*side,-9]for x in[-2.4,-1.2,0,1.2,2.4]]);nearest,distance,face=trimesh.proximity.closest_point_naive(mesh,queries);samples=nearest.tolist();assert np.isfinite(nearest).all()
 add('battery-leaf-photo-'+str(i),'battery-terminal-visual',parent,samples[2],photo,'Actual rear-observable surface of the individually rebuilt source leaf; nearest points computed on explicit rear-facing facets. Original source leaf profile uncertainty remains ±1mm.','Two terminals of the same empty18650holder, not two cable sockets. Contact/insertion axis and electrical route unresolved; normal deliberately omitted.',samples=samples)
 witnesses.append({'id':'battery-leaf-photo-'+str(i),'parentLocalToClosedAssembly':identity,'actualFacetSelection':'vertex normalZ<-.05','queryPointsMm':queries.tolist(),'actualSurfacePointsMm':samples,'queryDistanceMm':distance.tolist(),'facetIndicesWithinSelectedSubset':face.tolist(),'normalNotCertified':True})
foot=json.loads((r/'source-core-footprint-outline.json').read_text());mapping=foot['footprintXYToAssemblyXY'];cy0=-4.58643;cy1=-28.78643
for i,cy in enumerate([cy0,cy1]):
 add('m2-core-internal-photo-'+str(i),'internal-M2-carrier','m2-reference-occupied-housing-'+str(i),[10.15,cy,7.85],photo+['supreme-stage24-lotes-m2-drawing'],'LOTES APCI0161-P001A maker dimension drawing and independently removed Core photograph establish connector side entry normal−X; two reference housing slots carry the source footprint outline.','Internal occupied Core slot. Maker drawing67P is not certified actualcontact ordinal/pin1/currentproduction; nominal reference slotheight and sourcepost differ about.2mm. No mating granted.',[-1,0,0],[0,1,0],[[10.15,cy+y,7.85]for y in[-8,-4,0,4,8]])
anchors.append(copy.deepcopy(json.loads((r/'photo-oled-flex-reconstruction.json').read_text())['anchorDraft']))
assert len(anchors)==15 and len({q['id']for q in anchors})==15
for q in anchors:
 assert q['parentPart']in parts and q['allowConnections']is False
 assert np.isfinite(q['positionMm']).all()
 witnesses.append({'id':q['id'],'parentPart':q['parentPart'],'parentLocalToClosedAssembly':identity,'parentPartAlreadyBakedInAssemblyMm':True})
(r/'source-visual-anchors.json').write_text(json.dumps({'anchors':anchors,'witnesses':witnesses,'sourceBracketToAssembly':'source-photo-native-registration.json','sourceCoreFootprintToAssembly':mapping,'sameParentAbsoluteMillimetres':True,'sourceDimensionsAndReferenceGeometryNotMatingCertification':True},ensure_ascii=False,indent=2)+'\n')
catalog=json.loads(a.catalog.read_text());product=next(p for p in catalog['items']if p['id']==m['id']);before=copy.deepcopy(product);pinned=json.loads((r/'sources/original-product.json').read_text());assert before==pinned,'Target product changed since pin; stop rather than overwrite.';actions=[];sd=next(q for q in product['interfaces']if q['id']=='micro-sd');patch={'modelAnchorId':'micro-sd-base-photo','modelAnchorType':'microSD','sourceIds':list(dict.fromkeys(sd['sourceIds']+photo+['supreme-stage24-bracket-native'])),'notes':sd['notes']+' 同型号拆解证实TF位于扩展底板；源支架口袋与照片定位参考中空口，隐蔽弹片/尺寸/插合仍估算。'};sd.update(patch);actions.append({'operation':'bind-existing-id','id':'micro-sd','patch':patch,'preserveExistingPinsAndOtherFields':True})
names={'usb-c-photo-main':'主板 USB Type-C','micro-usb-photo-core':'Core MicroUSB 维护口','uart-4p-photo-back':'底板背部四针 UART','rf-threaded-photo-end':'外部螺纹射频端（接点性别未认证）','battery-leaf-photo-0':'同一18650架触片一','battery-leaf-photo-1':'同一18650架触片二'}
for q in anchors:
 if q['id']=='micro-sd-base-photo':continue
 id=q['id'];internal=id.startswith(('m2-','oled-internal-'));value={'id':id,'name':names.get(id,id),'type':{'usb-c-photo-main':'USB-C','micro-usb-photo-core':'USB-Micro-B','uart-4p-photo-back':'UART'}.get(id,q['type']),'external':not internal,'modelAnchorId':id,'modelAnchorType':q['type'],'sourceIds':q['sourceIds'],'pins':[],'notes':q['notes']+' 仅视觉承载定位；不新增连接权限、针脚路由或固件能力。'};assert not any(x['id']==id for x in product['interfaces']);product['interfaces'].append(value);actions.append({'operation':'add-exact-id-if-absent','value':value})
receipts={q['id']:q for q in json.loads((r/'sources/receipts.json').read_text())};needed={id for q in product['interfaces']for id in q['sourceIds']};existing={q.get('id')for q in product['sources']};append=[]
for id in sorted(needed-existing):
 q=receipts[id];append.append({'id':id,'title':q.get('title',id),'url':q['url'],'checkedAt':q['fetchedAt'][:10]})
product['sources'].extend(append);assert next(q for q in product['interfaces']if q['id']=='micro-sd')['pins']==next(q for q in before['interfaces']if q['id']=='micro-sd')['pins'];assert needed<={q.get('id')for q in product['sources']}
modelpatches=[{'path':key,'expectedBefore':before['model'][key],'after':'manufacturer-cad'}for key in['basis','mode']]
notes='原厂支架STEP完整刚性保留；Core外形取厂家二维封装，其余PCB、OLED、电池架、竖GPS、端口和可见线按同型号照片/拆解图估算。1.3英寸AA与层厚/深度仍未独立标定；不认证插合、量产版或固件。'
for patch in modelpatches:product['model'][patch['path']]=patch['after']
product['model']['notes']=notes
review=r/'private-catalog-review.json';review.write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n');(r/'catalog-anchor-action-draft.json').write_text(json.dumps({'privateReviewCatalogNotAdoptable':True,'baselineCatalogSha256':hashlib.sha256(a.catalog.read_bytes()).hexdigest(),'expectedProductBefore':before,'catalogInterfaceActions':actions,'appendProductSources':append,'catalogModelFieldPatches':modelpatches,'catalogModelFieldPatchNeedsExplicitGuardedLeafAdoption':True,'catalogModelNotesPatch':{'expectedBefore':before['model']['notes'],'after':notes},'allVisualTypeAliasesExplicit':True,'oldSdFunctionalSourceIdsPreserved':True,'noPinsRuntimeFirmwareOrRevisionChanges':True,'reviewCatalogSha256':hashlib.sha256(review.read_bytes()).hexdigest()},ensure_ascii=False,indent=2)+'\n');print('Supreme15source carrier frames; explicit aliases; oldSD3functional sources preserved and catalogsource closure')
