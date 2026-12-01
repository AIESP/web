#!/usr/bin/env python3
"""Continue Seeed CAD-backed port repairs; writes owned payload only.
Requires numpy, trimesh and cadquery-ocp==7.8.1.1 for restoring omitted connectors.
"""
import argparse,copy,hashlib,importlib.util,json,pathlib
import numpy as np
spec=importlib.util.spec_from_file_location('build',pathlib.Path(__file__).with_name('build-seeed-models.py'));build=importlib.util.module_from_spec(spec);spec.loader.exec_module(build)
def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();r=a.source_root/'web/platform/assets';e=a.evidence;cp=read(e/'change-plan.json');inventory=read(e/'inventory.json');inv={v['id']:v for v in inventory['items']};cad={v['productId']:v for p in (e/'cad-targets').glob('*.json') for v in [read(p)]};cal=[];files=[];maps=[]
 def pos(target,ci,axis,sign):
  c=next(v for v in cad[target]['components'] if v['component']==ci);bb=c['boundsMm'];p=[(bb[0][i]+bb[1][i])/2 for i in range(3)];p[axis]=bb[1 if sign>0 else 0][axis];n=[0,0,0];n[axis]=sign;t=[1,0,0] if axis else [0,1,0];return p,n,t,c
 for pid,row in inv.items():
  target=None;definitions=[];data=None;addgeometry=False
  if pid.startswith('seeed-sensecap-indicator'):
   target='seeed-sensecap-indicator';definitions=[('usb-bottom','USB-C',61,1,-1),('usb-rear','USB-C',62,2,-1),('grove-adc','Grove',59,2,-1),('grove-i2c','Grove',60,2,-1),('micro-sd','microSD',42,1,-1)];addgeometry=pid!=target
  elif pid.startswith('seeed-sensecap-watcher'):
   target='seeed-sensecap-watcher';definitions=[('usb-bottom','USB-C',31,1,-1),('usb-rear-power','USB-C',35,2,-1),('micro-sd','microSD',32,0,-1),('grove','Grove',33,2,-1),('expansion-2x4','2.54mm-female-header',34,2,-1)]
  elif pid in ('seeed-reterminal-e1001','seeed-reterminal-e1002'):
   target='seeed-reterminal-e1001';definitions=[('usb','USB-C',32,0,1),('micro-sd','microSD',38,0,1),('expansion-j2','2.54mm-female-header',31,0,-1)]
  elif pid=='seeed-reterminal-e1003':
   target=pid;definitions=[('usb','USB-C',107,1,1),('micro-sd','microSD',83,1,1),('expansion-j2','8-pin-header',17,1,-1)]
  elif pid=='seeed-reterminal-d1001':
   target=pid;definitions=[('usb','USB-C',17,1,-1),('micro-sd','microSD',18,1,-1),('lte-antenna','RF-antenna',43,1,-1)]
  elif pid=='seeed-reterminal-e1004':target=pid
  if target is None:continue
  source=r/pid;m=read(source/'model.json');old=copy.deepcopy(m);newanchors=[];ports=[];originalbinary=(source/'geometry.bin').read_bytes();data=originalbinary
  restored={}
  if addgeometry:
   base=r/target;model=read(base/'model.json');plan=read(base/'model-plan.json');M=np.array(plan['matrixRows']);selected=tuple(x[2] for x in definitions);src=next(v for v in read(base/'source-manifest.json') if v['id']=='source-stp');assert sha(base/'source.stp')==src['sha256'];meshes=build.load_step(str(base/'source.stp'),selected,.12,.35)
   for aid,typ,ci,axis,sign in definitions:
    mesh=meshes[ci].copy();mesh.apply_transform(M);values=np.concatenate((mesh.triangles,np.repeat(mesh.face_normals[:,None,:],3,axis=1)),axis=2).astype('<f4').reshape(-1,6);blob=values.tobytes();name='external-'+aid;part={'name':name,'role':'component','color':'#dddcd1' if typ=='Grove' else '#aeb7bb','sourceFile':'source.stp','sourceComponents':[ci],'byteOffset':len(data),'vertexCount':len(values),'boundsMm':mesh.bounds.tolist(),'basis':'official-family-CAD-external-connector-only','sourceIds':['source-stp','reference-2-png'],'notes':'Only the exterior connector geometry is restored from the official common family assembly, at unchanged source coordinates. Variant PCB devices and electrical routing remain UNKNOWN.'};m['parts'].append(part);data+=blob;restored[ci]=name
   group=next(g for g in m['presentation']['inspectionGroups'] if g['id']=='pcba');group['parts']+=list(restored.values());group['notes']+=' Source-positioned external connector bodies move with the UNKNOWN board; internal variant circuitry remains absent.';m['limitations'].append('Five external connector bodies are restored from the retained official family CAD and annotated rear photograph; this does not establish SKU-specific populated internal hardware, pin1, or electrical behavior.')
  for aid,typ,ci,axis,sign in definitions:
   p,n,t,c=pos(target,ci,axis,sign);parent=restored.get(ci) or next(v['name'] for v in m['parts'] if ci in v.get('sourceComponents',[]));srcid=cad[target]['sourceId'];sources=[srcid,'reference-2-png'] if not pid.startswith('seeed-reterminal-d1001') else [srcid,'official-specification'];anchor={'id':aid,'type':typ,'parentPart':parent,'positionMm':p,'normal':n,'tangent':t,'sourceIds':sources,'allowConnections':False,'basis':'manufacturer-CAD-component-envelope-and-official-port-view','notes':'Body extremum locates a draft mouth center; lip offset, pin1 and insertion remain uncalibrated. Whole connector remains rigid with its actual board carrier.'};newanchors.append(anchor);ports.append({'physicalId':aid,'type':typ,'part':parent,'sourceComponent':ci,'anchorId':aid,'normal':n,'status':'CAD-position-draft-lip-depth','sourceIds':sources});cal.append({'productId':pid,'anchorId':aid,'sourceProductId':target,'sourceSha256':cad[target]['sourceSha256'],'component':ci,'sourceBoundsMm':c['boundsMm'],'positionMm':p,'normal':n,'parentPart':parent,'sourceIds':sources,'mechanical':'draft','electrical':'unverified','protocol':'unverified','runtime':'not-tested'})
   graph='usb' if aid=='usb-bottom' else aid
   if graph in [q['graphPortId'] for q in row['ports']]:
    ambiguous=pid.startswith('seeed-sensecap-indicator') and graph in ('usb','grove');maps.append({'productId':pid,'portId':graph,'modelAnchorId':None if ambiguous else aid,'sourceIds':sources,'notes':'Two physical USB ports exist; generic legacy identity unresolved.' if ambiguous else 'Explicit source connector geometry and official port identity.'})
  if target==pid=='seeed-reterminal-e1004':
   newanchors=[{'id':'usb','type':'USB-C','parentPart':'rear-usb-c-visual','positionMm':[0,0,0],'normal':[0,0,1],'tangent':[1,0,0],'sourceIds':['reference-front-jpeg','reference-overview-png','official-rtc-teardown'],'allowConnections':False,'basis':'existing-photo-estimated-mouth-parent-local','notes':'Origin of existing upright rear USB visual. Parent carries its 180-degree Y rotation, so local +Z points outward toward model -Z. No duplicate socket geometry.'}];ports=[{'physicalId':'usb','type':'USB-C','anchorId':'usb','status':'photo-estimate'}];maps.append({'productId':pid,'portId':'usb','modelAnchorId':'usb','sourceIds':newanchors[0]['sourceIds'],'notes':'Existing source-estimated rear upright USB mouth.'})
  if pid.startswith('seeed-sensecap-indicator'):
   maps.append({'productId':pid,'portId':'grove','modelAnchorId':None,'sourceIds':['source-stp','reference-2-png'],'notes':'Official rear photograph distinguishes ADC and IIC. Generic old grove cannot silently choose one.'})
  if pid=='seeed-reterminal-e1003':ports.append({'physicalId':'source-identity-note','status':'USB uses TYPE-C-6P assembly components106/107; component14 is explicitly SWITCH and is not misidentified as USB.'})
  if pid=='seeed-reterminal-d1001':ports.extend([{'physicalId':x,'status':'present-in-official-board-diagram-needs-exposure-and-source-mapping'} for x in ['sim-card','mini-pcie','display-fpc','touch-fpc','microphone','battery','stamp-pads']])
  if pid=='seeed-reterminal-e1004':ports.extend([{'physicalId':x,'status':'officially-declared-position-pending-board-source-and-teardown-review'} for x in ['micro-sd','expansion-j2']])
  m['connectorAnchors']=newanchors;m['artifacts']['geometry.bin']=hashlib.sha256(data).hexdigest();dest=e/'payload/web/platform/assets'/pid;write(dest/'model.json',m);rel=pathlib.Path('web/platform/assets')/pid;changed=[{'path':str(rel/'model.json'),'beforeSha256':sha(source/'model.json'),'afterSha256':sha(dest/'model.json')}]
  if data!=originalbinary:(dest/'geometry.bin').write_bytes(data);changed.append({'path':str(rel/'geometry.bin'),'beforeSha256':sha(source/'geometry.bin'),'afterSha256':sha(dest/'geometry.bin')})
  files.append({'productId':pid,'files':changed,'status':'draft-payload-no-publish'});row.update(modelAnchors=newanchors,physicalPorts=ports,queueStatus='payload-generated-mechanical-draft',connectorCoverage={'status':'source-backed-partial','reason':'Named external connectors repaired. All unresolved pads, internal/service connector exposure, pin1 and mating remain explicit.'})
 newids={v['productId'] for v in files};cp['files']=[v for v in cp['files'] if v['productId']not in newids]+files;cp['interfaceMappings']=[v for v in cp['interfaceMappings'] if v['productId']not in newids]+maps;cp['unresolvedLegacyPortIds']=[x for x in cp['interfaceMappings'] if x.get('modelAnchorId') is None];write(e/'change-plan.json',cp);write(e/'inventory.json',inventory);write(e/'stage2-calibration.json',cal);print(json.dumps({'stage2Products':len(files),'totalProducts':len(cp['files']),'anchors':sum(len(v['modelAnchors']) for v in inventory['items']),'restoredVariantModels':4}))
if __name__=='__main__':main()
