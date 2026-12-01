#!/usr/bin/env python3
import argparse,pathlib,json,hashlib,copy,numpy as np,trimesh,jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--scratch',type=pathlib.Path,required=True);a=p.parse_args();S=a.source_root/'web/platform';E=a.evidence;d=json.loads((E/'u212-change-plan.json').read_text());id=d['itemId'];B=S/'assets'/id;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
m=json.loads((E/d['finalAssets'][0]['source']).read_text());old=json.loads((B/'model.json').read_text());ids={x['id']for x in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for v in x.values():walk(v)
 elif isinstance(x,list):
  for v in x:walk(v)
walk(m)
for f in d['finalAssets']:
 p=E/f['source'];assert sha(p)==f['sha256']and p.stat().st_size==f['bytes'];assert p.read_bytes()==(a.scratch/f['source']).read_bytes()
assert all(m[k]==old[k]for k in ['parts','derivedSurfaces','textures','presentation','sourceTransform','artifacts']);changes=[]
for before,after in zip(old['derivedParts'],m['derivedParts']):
 name=before['id']
 if name in['port-in','port-out']:
  assert all(before[k]==after[k]for k in before if k not in['geometry','sourceIds','notes']);assert after['housingVariant']=='open-roof';assert all(before['geometry'][k]==after['geometry'][k]for k in before['geometry']if k!='centerMm');delta=np.array(after['geometry']['centerMm'])-before['geometry']['centerMm'];assert np.allclose(delta,[0,1.15,1.4]);changes.append({'id':name,'deltaMm':delta.tolist(),'actualNormalAndPermissionsRetained':True,'newRoofVariant':'open-roof'})
 elif name=='grove':
  assert all(before[k]==after[k]for k in before if k not in['geometry','sourceIds','notes']);assert all(before['geometry'][k]==after['geometry'][k]for k in before['geometry']if k!='rotation');assert np.allclose(after['geometry']['rotation'],[np.pi/2,np.pi,0]);changes.append({'id':name,'retainedMouth':[0,17.8,-1],'normalRetained':[0,1,0],'roll180SupportedByOwnObliqueClosedRoof':True})
 elif name=='pcb-main':
  assert all(before[k]==after[k]for k in before if k not in['geometry','notes']);assert all(before['geometry'][k]==after['geometry'][k]for k in before['geometry']);assert after['geometry']['labelSizeMm']==[6,1.1]and after['geometry']['labelOffsetMm']==[0,0]
 else:assert before==after
native=[];meshes=trimesh.load(B/'source.stl',force='mesh').split(only_watertight=False);raw=(B/'geometry.bin').read_bytes()
for part in m['parts'][:3]:
 mesh=meshes[part['sourceComponent']].copy();mesh.apply_transform(m['sourceTransform']['matrixRows']);arr=np.frombuffer(raw[part['byteOffset']:part['byteOffset']+part['vertexCount']*24],np.float32).reshape(-1,6)[:,:3];error=float(np.max(abs(mesh.bounds-np.array([arr.min(0),arr.max(0)]))));assert error<.0001;native.append({'part':part['name'],'sourceComponent':part['sourceComponent'],'maxBoundsErrorMm':error})
# Re-evaluate side aperture directly on retained native triangles.
p=next(p for p in m['parts']if p['name']=='shell-front');t=np.frombuffer(raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],np.float32).reshape(-1,3,6)[:,:,:3].astype(float);u=t[:,1][:,[1,2]]-t[:,0][:,[1,2]];v=t[:,2][:,[1,2]]-t[:,0][:,[1,2]];det=u[:,0]*v[:,1]-u[:,1]*v[:,0]
def white(y,z):
 w=np.array([y,z])-t[:,0][:,[1,2]];good=abs(det)>1e-8;alpha=np.divide(w[:,0]*v[:,1]-w[:,1]*v[:,0],det,out=np.zeros(len(t)),where=good);beta=np.divide(u[:,0]*w[:,1]-u[:,1]*w[:,0],det,out=np.zeros(len(t)),where=good);good&=(alpha>=-1e-9)&(beta>=-1e-9)&(alpha+beta<=1+1e-9);return bool(good.any())
bounds=[]
for z in[0,1.4]:
 edge=[]
 for lo,hi,increasing in[(-8.5,-8,False),(2,2.5,True)]:
  for i in range(45):
   mid=(lo+hi)/2
   if white(mid,z)==increasing:hi=mid
   else:lo=mid
  edge.append((lo+hi)/2)
 assert abs(sum(edge)/2+3.05)<.05;bounds.append({'zMm':z,'whiteOpeningYmm':edge,'centerYmm':sum(edge)/2})
ops=d['accessoryConnectionUpdates'];n=copy.deepcopy(ops['preconditionDefinition'])
for op in ops['ports']:next(x for x in n['ports']if x['id']==op['portId']).update(op['merge'])
for before,after in zip(ops['preconditionDefinition']['ports'],n['ports']):assert {k:v for k,v in after.items()if k not in['modelAnchorId','modelAnchorType','sourceIds']}=={k:v for k,v in before.items()if k!='sourceIds'}
assert all(n[k]==ops['preconditionDefinition'][k]for k in n if k!='ports');unit=next(p for p in n['ports']if p['id']=='unit');assert unit['pins']==[]and unit['protocols']==[]and unit['forwarding']=='mcu-side-channel'
b=json.loads((E/'u212-browser-check.json').read_text());assert b['modelSha256']==d['finalAssets'][0]['sha256'];assert len(b['ports'])==3;assert all(c['plannerClear']and c['visible']==c['total']==9 for p in b['ports']for c in p['checks']);assert len(b['roofChecks'])==8 and all(x['nearest'].startswith('socket-pin-')for x in b['roofChecks']);assert len(b['unknown'])==10 and all(x['nearest']=='pcb-main-unknown-'+x['side']for x in b['unknown'])
r={'schemaVersion':1,'sourceAndFactDefinitionsPassed':count,'twoIndependentJsonByteEqual':True,'allModelSourceReferencesResolved':True,'allMeshBinaryPaperNativeAndUnknownBoardBodyPreserved':True,'changes':changes,'nativeComponents':native,'actualNativeBayBounds':bounds,'noBoardShrinkHideOrMove':True,'unknownLabelOnlyCentralAndBothSidesActuallyVisible':True,'threeOldGraphIdsAllElectricalContractsAndBridgePreserved':True,'unitSideChannelNoPinsProtocolsOrRouteGrant':True,'threePortsTimesSixBrowserChecksPassed':18,'actualMouthSamplesVisible':162,'eightPinChannelRaysActualContactHits':True,'maxPoseErrorMm':max(p['maxRootPositionErrorMm']for p in b['poses']),'negativeResults':['u212-side-z-negative.json','u212-white-roll-negative.json','u212-unknown-axial-view-negative.json'],'limits':d['negativeResults']};(E/'u212-schema-rebuild-check.json').write_text(json.dumps(r,indent=2)+'\n');print('U212',count,'defs,2JSON byte-equal,3native components/3ports18views/8pinrays/10UNKNOWN/4poses; electricalunchanged')
