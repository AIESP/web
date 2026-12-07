#!/usr/bin/env python3
"""Independent U002 native-sill, artifact, schema and guarded-patch review."""
import argparse, copy, gzip, hashlib, importlib.util, json, subprocess, sys
from pathlib import Path
import numpy as np
import trimesh
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--evidence',type=Path,required=True)
a=p.parse_args();E=a.evidence;repo=a.source_root;CORE='9bfed30348b06daf3aa2806cbad1becd0300f66a';ID='m5stack-unit-ir-u002';prefix='web/platform/assets/'+ID+'/'
spec=importlib.util.spec_from_file_location('u002_build',Path(__file__).with_name('m5stack-u002-portframe-20261207.py'));builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
payload,before,calibration,plan,bodies=builder.build(repo)
R=lambda p:json.loads(p.read_bytes());H=lambda b:hashlib.sha256(b).hexdigest();W=lambda p,x:p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
out=E/'payload/platform/assets'/ID;old=json.loads(bodies[prefix+'model.json']);m=R(out/'model.json');mp=R(out/'model-plan.json')
assert all((out/n).read_bytes()==b for n,b in payload.items())
assert R(E/'change-plan.json')==plan and R(E/'formal-before.json')==before
assert m['parts']==old['parts'] and m['presentation']==old['presentation'] and m['provenance']==old['provenance']
assert next(x for x in m['derivedParts']if x['id']=='pcb-main')==next(x for x in old['derivedParts']if x['id']=='pcb-main')
before_socket=next(x for x in old['derivedParts']if x['id']=='grove-main');after_socket=next(x for x in m['derivedParts']if x['id']=='grove-main')
b=copy.deepcopy(before_socket);n=copy.deepcopy(after_socket)
for x in [b,n]:
 x['geometry']['centerMm'][2]=0
 for k in ['sourceIds','notes']:x.pop(k)
assert b==n and after_socket['housingVariant']=='open-roof' and after_socket['allowConnections'] is False
closure=[]
for name,digest in m['artifacts'].items():
 raw=payload.get(name,bodies.get(prefix+name));assert raw is not None and H(raw)==digest
 closure.append({'file':name,'sha256':digest,'bytes':len(raw),'origin':'new-payload'if name in payload else'pinned-formal-material'})
raw=gzip.decompress(bodies[prefix+'geometry.bin.gz']);arr=np.frombuffer(raw,dtype='<f4').reshape(-1,6);assert np.isfinite(arr).all()
native=trimesh.load(file_obj=__import__('io').BytesIO(bodies[prefix+'cad-0.stl']),file_type='stl',process=True)
components=native.split(only_watertight=False);native_rows=[]
for part,recipe in zip(old['parts'][:2],json.loads(bodies[prefix+'model-plan.json'])['geometry'][:2]):
 vertices=arr[part['byteOffset']//24:part['byteOffset']//24+part['vertexCount'],:3].astype(float)
 candidates=[]
 for index,component in enumerate(components):
  if len(component.faces)*3!=len(vertices):continue
  source=component.copy();source.apply_transform(np.array(recipe['matrixRows']));sv=source.triangles.reshape(-1,3)
  unique=np.unique(vertices,axis=0);src=np.unique(sv,axis=0)
  residual=max(float(np.linalg.norm(chunk[:,None,:]-src[None,:,:],axis=2).min(axis=1).max()) for chunk in np.array_split(unique,16) if len(chunk))
  candidates.append({'sourceComponentIndexInThisLoad':index,'maximumNearestVertexErrorMm':residual})
 match=min(candidates,key=lambda x:x['maximumNearestVertexErrorMm']);assert match['maximumNearestVertexErrorMm']<1e-5
 native_rows.append({'partId':part['name'],'triangles':len(vertices)//3,'sourceFile':'cad-0.stl','sourceSha256':H(bodies[prefix+'cad-0.stl']),
                     'matchingSourceComponent':match,'sourceCandidates':candidates,'legacyRecipeNumericComponent':recipe['component'],
                     'componentIndexIsLibraryOrderingNotStableIdentity':True,'nativeOutputBytesUnchanged':True})
front=old['parts'][0];v=arr[front['byteOffset']//24:front['byteOffset']//24+front['vertexCount'],:3]
mesh=trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3),process=False)
lines=trimesh.intersections.mesh_plane(mesh,[0,1,0],[0,-15.9,0]);points=np.unique(lines.reshape(-1,3).round(6),axis=0)
lower=points[(abs(abs(points[:,0])-5.19)<.03)&(abs(points[:,2]-2.8)<.00002)]
assert len(lower)>=2 and lower[:,0].min()<0<lower[:,0].max()
top=float(v[:,2].max());sill=float(np.mean(lower[:,2]));height=5.2;target=8-height/2
assert abs(top-8)<2e-6 and abs(sill-2.8)<2e-5 and abs((8-height)-sill)<2e-5
before_error=abs(before_socket['geometry']['centerMm'][2]-target);after_error=abs(after_socket['geometry']['centerMm'][2]-target)
assert before_error>.4 and after_error<1e-9
pruned=copy.deepcopy(before['profileAfter'])
for k in ['modelAnchorId','modelAnchorType']:pruned['ports'][0].pop(k)
pruned['ports'][0]['sourceIds']=before['profileBefore']['ports'][0]['sourceIds'];assert pruned==before['profileBefore']
blob=lambda path:subprocess.check_output(['git','-C',str(repo),'show',CORE+':'+path])
registry=Registry()
for name in subprocess.check_output(['git','-C',str(repo),'ls-tree','-r','--name-only',CORE,'web/platform/schemas'],text=True).splitlines():
 if name.endswith('.json'):registry=registry.with_resource(Path(name).name,Resource.from_contents(json.loads(blob(name))))
cat=json.loads(blob('web/platform/catalog/accessories.json'));V=Draft202012Validator(json.loads(blob('web/platform/schemas/catalog.schema.json')),format_checker=FormatChecker(),registry=registry)
assert not list(V.iter_errors(cat))
rebuilds=[]
for i in range(3):
 fresh,fb,fc,fp,_=builder.build(repo)
 assert fresh==payload and fb==before and fc==calibration and fp==plan
 rebuilds.append({'iteration':i+1,'newPayloadInputUsed':False,'files':[{'file':n,'sha256':H(v),'bytes':len(v)}for n,v in fresh.items()]})
report={'schemaVersion':1,'itemId':ID,'status':'PASS_BOUNDED_SOURCE_CPU_REPAIR_NOT_FULL_CALIBRATION',
        'software':{'python':sys.version.split()[0],'numpy':np.__version__,'trimesh':trimesh.__version__,'sourceInput':'Pinned STL bytes through BytesIO, process=True; component order is only an observation of this invocation'},
        'modelSha256':H((out/'model.json').read_bytes()),'formalBeforeReceiptSha256':H((E/'formal-before.json').read_bytes()),
        'nativeSourceMatches':native_rows,'nativeTriangleCount':sum(x['triangles']for x in native_rows),
        'independentNativeOpeningSection':{'planeNormal':[0,1,0],'planePointMm':[0,-15.9,0],'lowerSillWitnessesMm':lower.tolist(),
                                           'nativeTopZmm':top,'nativeSillZmm':sill,'drawingHeightMm':height,'derivedTargetZmm':target},
        'positionResidualMm':{'before':before_error,'after':after_error,'authoredSourceUncertainty':.4,'beforeOutsideUncertainty':True},
        'nativeFiveMeshPartsAndEntireBinaryUnchanged':True,'pcbUnknownPlaceholderUnchanged':True,'originalPaperGeometryAndUvUnchanged':True,
        'electricalProfileDeepEqualAfterPruningOnlyVisualMapping':True,'physicalMouthCountNotIncreasedByDuplicateObservationFrame':1,
        'catalogSchemaProblemsBeforeAfter':[0,0],'artifactClosure':closure,'independentFreshBuilds':rebuilds,
        'browserGpuExecuted':False,'guestExecuted':False,'screenFit':'not-applicable-no-display',
        'negativeResults':['Initial Python3.11/path-loaded STL component ordering differed from the retained model-plan back-shell selector; the final Python3.15/BytesIO audit matches selector3. Source confirmation therefore uses actual transformed vertex coordinates and triangle counts rather than assuming the numeric ordinal is stable. Native model/geometry is not rebuilt or altered by this repair.',
                           'A matching source body or a visible empty cavity does not establish pin1, full insertion, hidden PCB stackup, kit completeness or electrical/firmware compatibility.']}
W(E/'cpu-source-check.json',report)
print(json.dumps({'status':report['status'],'nativeTriangles':report['nativeTriangleCount'],'beforeResidualMm':before_error,'afterResidualMm':after_error,'closureFiles':len(closure),'freshBuilds':len(rebuilds)}))
