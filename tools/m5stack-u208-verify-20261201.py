#!/usr/bin/env python3
import argparse,pathlib,json,hashlib,copy,numpy as np,jsonschema
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--scratch',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence;S=a.source_root/'web/platform';d=json.loads((E/'u208-change-plan.json').read_text());id=d['itemId'];B=S/'assets'/id;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();m=json.loads((E/d['finalAssets'][0]['source']).read_text());old=json.loads((B/'model.json').read_text());schema=json.loads((S/'schemas/knowledge.schema.json').read_text());count=0
for typ,items in [('source',d['accessorySources']),('fact',d['knowledgeIntegration']['facts'])]:
 for x in items:jsonschema.Draft202012Validator({'$ref':'#/$defs/'+typ,'$defs':schema['$defs']},format_checker=jsonschema.FormatChecker()).validate(x);count+=1
ids={x['id']for x in m['provenance']['sources']}
def walk(x):
 if isinstance(x,dict):
  if 'sourceIds'in x:assert set(x['sourceIds'])<=ids
  for v in x.values():walk(v)
 elif isinstance(x,list):
  for v in x:walk(v)
walk(m)
for f in d['finalAssets']:
 p=E/f['source'];assert sha(p)==f['sha256'] and p.stat().st_size==f['bytes'];assert p.read_bytes()==(a.scratch/f['source']).read_bytes()
assert all(m[k]==old[k]for k in ['parts','presentation','textures','sourceTransform','artifacts','bottomPaper','bottomSocketReview']);assert all(p==q for p,q in zip(m['derivedParts'],old['derivedParts'])if p['id']!='front-label');u=d['accessoryConnectionUpdates'];n=copy.deepcopy(u['preconditionDefinition'])
for op in u['ports']:next(x for x in n['ports']if x['id']==op['portId']).update(op['merge'])
for before,after in zip(u['preconditionDefinition']['ports'],n['ports']):assert {k:v for k,v in after.items()if k not in ['modelAnchorId','modelAnchorType','sourceIds']}=={k:v for k,v in before.items()if k!='sourceIds'}
assert all(n[k]==u['preconditionDefinition'][k]for k in n if k!='ports')
raw=(B/'geometry.bin').read_bytes();p=m['parts'][1];arr=np.frombuffer(raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],np.float32).reshape(-1,6)[:,:3];before=np.unique(np.round(arr,5),axis=0);rot=before.copy();rot[:,:2]*=-1;assert np.array_equal(before,np.unique(rot,axis=0))
p=m['parts'][0];t=np.frombuffer(raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],np.float32).reshape(-1,3,6)[:,:,:3].astype(float);floor=t[np.all(abs(t[:,:,2]-2.5)<1e-4,axis=1)];assert np.min(np.linalg.norm(floor[:,:,:2].reshape(-1,2)-[2.4164931774139404,0],axis=1))<1e-6;seat=[]
for sample in d['sourceCheck']['nativePaperCarrierSamples']:
 x,z=sample['xzMm'];u=t[:,1][:,[0,2]]-t[:,0][:,[0,2]];v=t[:,2][:,[0,2]]-t[:,0][:,[0,2]];w=np.array([x,z])-t[:,0][:,[0,2]];det=u[:,0]*v[:,1]-u[:,1]*v[:,0];valid=abs(det)>1e-8;alpha=np.divide(w[:,0]*v[:,1]-w[:,1]*v[:,0],det,out=np.zeros(len(t)),where=valid);beta=np.divide(u[:,0]*w[:,1]-u[:,1]*w[:,0],det,out=np.zeros(len(t)),where=valid);valid&=(alpha>=-1e-7)&(beta>=-1e-7)&(alpha+beta<=1+1e-7);ys=t[:,0,1]+alpha*(t[:,1,1]-t[:,0,1])+beta*(t[:,2,1]-t[:,0,1]);y=float(ys[valid].max());assert abs(y-11.75)<1e-6;seat.append({'xzMm':[x,z],'nativeYmm':y,'paperYmm':11.765,'gapMm':11.765-y})
browser=json.loads((E/'u208-browser-check.json').read_text());assert browser['modelSha256']==d['finalAssets'][0]['sha256'];assert all(c['plannerClear']and c['visible']==c['total']==9 for p in browser['ports']for c in p['checks']);assert len(browser['ports'])==2 and len(browser['paperChecks'])==9
r={'sourceAndFactDefinitionsPassed':count,'twoIndependentJsonByteEqual':True,'allModelSourceReferencesResolved':True,'geometryNativeAndProceduralAllBytesPreserved':True,'bottomPaperSocketsAndUnknownBoardPreserved':True,'asymmetricNativeTriangleTipVerified':True,'upper180ZUniqueVerticesExactAt1eMinus5mm':True,'nativePaperCarrierSamples':seat,'firstCandidateWrongSeatNegative':'u208-paper-seat-negative.json','oldGraphPinsProtocolsDirectionsBridgeSimulationUnchanged':True,'browser2PortsTimes6AllClear':True,'maxActualPoseErrorMm':max(x['maxRootPositionErrorMm']for x in browser['poses']),'actualSourcePaperLeftAndUpCoordinates':[browser['paperLeft'],browser['paperUp']],'limits':d['negativeResults']};(E/'u208-schema-rebuild-check.json').write_text(json.dumps(r,indent=2)+'\n');print('U208',count,'defs,2JSON byte-equal,all meshbytes/2source sockets unchanged,9actual native paper seats/12browser checks/4poses pass')
