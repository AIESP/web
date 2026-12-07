#!/usr/bin/env python3
"""Offline installed-artifact review. Standard library by default; never rebuilds CAD."""
import argparse, ast, collections, gzip, hashlib, json, math, struct, sys
from pathlib import Path

EXPECTED_MODEL = 'd2985d9c8d902a124768fba312fa36c6803de393b15b3f487635d32c9884748c'
EXPECTED_GEOMETRY = 'b41f3f7713d5bca69e0549595dd6bea809748797a152b7da81bc56585490be67'
EXPECTED_PORTS = '2c22bb0e57a722e49090781e06b456a372a1af8fc62b44876eb36c98712d5815'
EXPECTED_SOURCES = {
 'conditional-photo-datum.json': (35332, '31f70d8d192f69098d8dcae2d887f63f8c8e025be6d5d09dd1dbe40a34fc9fce'),
 'official-t-lora-c6-pinmap-original.jpg': (2061072, 'bf7226c778826438bd81e1ceda68280f7fd3291339fde58ff2c79d6a9bdb5e0b'),
 'official-T3-C6_V1.0.pdf': (360606, 'feca2692a010696b75c4347f48fff44f28a03d43f1d257ebf6b0da13230c6aa6'),
 'c6-visible-contact-set.brep': (1045615, '2af9f3df1bbebf47c943f6b7f55f1c40e013de1dd7920c2b871d53b2ec38df9d'),
 'pcb-main.brep': (87569, '2e4e084f81b0fafc025648cb88ebaf6d3b319770c1a00aa52b98d277898c3bf8'),
 'c6-own-usb-reference-metal.brep': (8367, 'f0c895442d2b43962d9569d4c67693682a081ddd0dc032d4eadb41b5a0d38a1a'),
 'volume-helper-source.py': (11296, 'f0fc731a7546d59d923737f6f026fafa205a04f82d1fee57483c635198eecbaf'),
}
HELPER_FUNCTION_SHA = 'da7824e2f98002d2dd6507e0a9c860a3b06d88032cd445b194009230792e3130'
def require(ok, text):
 if not ok: raise ValueError(text)
def digest(b): return hashlib.sha256(b).hexdigest()
def load(p): return json.loads(p.read_text(encoding='utf8'))
def sub(a,b): return [x-y for x,y in zip(a,b)]
def dot(a,b): return sum(x*y for x,y in zip(a,b))
def cross(a,b): return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
def norm(v): return math.sqrt(dot(v,v))
def unit(v):
 n=norm(v);require(n>0,'Zero frame direction');return [x/n for x in v]
def maxerr(a,b): return max(abs(x-y)for x,y in zip(a,b))
def checked(p, size, sha):
 require(p.is_file() and not p.is_symlink(), 'Missing regular installed artifact: '+p.name)
 b=p.read_bytes();require(len(b)==size and digest(b)==sha,'Artifact SHA/bytes mismatch: '+p.name);return b

def review(a):
 manifest=load(a.manifest);m=load(a.model);ports=load(a.ports)
 require(m.get('id')=='lilygo-t-lora-c6','Wrong model identity')
 require(m.get('presentation',{}).get('inspectionGroups')==[], 'Static C6 must declare inspectionGroups:[]; no invented explode controller')
 anchors=m.get('connectorAnchors',[])
 require(len(anchors)==4 and all(q.get('allowConnections') is False for q in anchors),'Connections must remain false for all four source observers')
 require(digest(a.model.read_bytes())==manifest['installedModelSha256']==EXPECTED_MODEL,'Wrong installed model SHA')
 require(digest(a.ports.read_bytes())==manifest['installedPortsSha256']==EXPECTED_PORTS,'Wrong installed ports SHA')
 require(ports['modelSha256']==EXPECTED_MODEL,'Ports/model binding mismatch')
 require(manifest['installedGeometrySha256']==EXPECTED_GEOMETRY,'Wrong geometry contract')
 source_rows={q['file']:q for q in manifest['sourceArtifacts']}
 require(set(source_rows)==set(EXPECTED_SOURCES),'Source artifact set must be the seven pinned bodies')
 source_hashes=[]
 for name,(size,sha)in EXPECTED_SOURCES.items():
  q=source_rows[name];require(q['bytes']==size and q['sha256']==sha and q['mode']==0o644,'Source manifest identity mismatch: '+name)
  checked(a.source_root/name,size,sha);source_hashes.append({'file':name,'bytes':size,'sha256':sha,'identity':q['identity'],'originalSourceTimestampUtc':q['originalSourceTimestampUtc']})
 datum=load(a.source_root/'conditional-photo-datum.json')
 helper=(a.source_root/'volume-helper-source.py').read_text(encoding='utf8');tree=ast.parse(helper)
 function=next(n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name=='volume')
 require(digest(ast.get_source_segment(helper,function).encode())==manifest['volumeHelperFunctionSha256']==HELPER_FUNCTION_SHA,'Exact historical volume function mismatch')
 artifact_rows=[]
 for name,sha in m['artifacts'].items():
  require(Path(name).name==name,'Nonlocal model artifact path')
  p=a.geometry if name==m['binary'] else a.model.parent/name
  require(p.is_file() and digest(p.read_bytes())==sha,'Installed model artifact mismatch: '+name)
  artifact_rows.append({'file':name,'sha256':sha,'bytes':p.stat().st_size})
 require(m['artifacts'][m['binary']]==EXPECTED_GEOMETRY and digest(a.geometry.read_bytes())==EXPECTED_GEOMETRY,'Wrong stored geometry SHA')
 require(datum['sourcePhotoSha256']==m['artifacts']['reference-0.jpg'],'Source photo/datum mismatch')
 raw=gzip.decompress(a.geometry.read_bytes());require(len(raw)==1165968 and len(raw)%24==0,'Unexpected geometry stride/length')
 all_vertices=list(struct.iter_unpack('<6f',raw));cursor=0;triangles={};normal_error=0.;mesh_rows=[]
 for p in m['parts']:
  require(p['byteOffset']==cursor*24,'Noncontiguous mesh range');v=all_vertices[cursor:cursor+p['vertexCount']];cursor+=len(v)
  require(len(v)==p['vertexCount'] and len(v)%3==0 and all(math.isfinite(x)for q in v for x in q),'Invalid mesh data')
  bounds=[[min(q[i]for q in v)for i in range(3)],[max(q[i]for q in v)for i in range(3)]]
  require(bounds==p['boundsMm'],'Stored bounds mismatch: '+p['name'])
  ts=[]
  for i in range(0,len(v),3):
   t=[list(q[:3])for q in v[i:i+3]];require(norm(cross(sub(t[1],t[0]),sub(t[2],t[0])))>0,'Degenerate triangle');ts.append(t)
  for q in v:normal_error=max(normal_error,abs(norm(q[3:])-1))
  triangles[p['name']]=ts;mesh_rows.append({'part':p['name'],'triangles':len(ts)})
 require(cursor==len(all_vertices) and len(m['parts'])==24 and normal_error<1e-6,'Incomplete/invalid model')
 # Vertical triangle rays use actual stored XYZ, never model-declared hole metadata.
 projected=[]
 for t in triangles['pcb-main']:
  p=t[0];e1=sub(t[1],p);e2=sub(t[2],p);det=e1[0]*e2[1]-e1[1]*e2[0]
  if abs(det)>1e-10:projected.append((p,e1,e2,det,min(q[0]for q in t),max(q[0]for q in t),min(q[1]for q in t),max(q[1]for q in t)))
 def hits(x,y):
  count=0
  for p,e1,e2,det,x0,x1,y0,y1 in projected:
   if not(x0-1e-9<=x<=x1+1e-9 and y0-1e-9<=y<=y1+1e-9):continue
   dx,dy=x-p[0],y-p[1];u=(dx*e2[1]-dy*e2[0])/det;v=(e1[0]*dy-e1[1]*dx)/det
   if u>=-1e-9 and v>=-1e-9 and u+v<=1+1e-9 and p[2]+u*e1[2]+v*e2[2]<=10:count+=1
  return count
 H=datum['sourcePixelToReferenceXYRows']
 def xy(p):
  q=[dot(row,[p[0],p[1],1.])for row in H];return [q[0]/q[2],q[1]/q[2]]
 holes=[(xy(q['sourcePx']),q['referenceHoleRadiusMm'])for q in datum['points']]
 holes += [(xy(p),rr)for p,rr in zip(datum['independentWithheldTargets']['powerHolesSourcePx'],datum['independentWithheldTargets']['powerHoleReferenceRadiiMm'])]
 voids=rims=0
 for (x,y),rr in holes:
  for dx,dy in [(0,0),(.3*rr,0),(-.3*rr,0),(0,.3*rr),(0,-.3*rr)]:require(hits(x+dx,y+dy)==0,'Source aperture ray blocked');voids+=1
  for dx,dy in [(1.35*rr,0),(-1.35*rr,0),(0,1.35*rr),(0,-1.35*rr)]:require(hits(x+dx,y+dy)>0,'Source rim ray missed');rims+=1
 # The welded topology is a numeric artifact check, not a source dimension certificate.
 vertices={};faces=[]
 for t in triangles['pcb-main']:
  face=[]
  for p in t:
   key=tuple(round(x,5)for x in p)
   if key not in vertices:vertices[key]=len(vertices)
   face.append(vertices[key])
  faces.append(face)
 edges=collections.Counter(tuple(sorted(e))for t in faces for e in [(t[0],t[1]),(t[1],t[2]),(t[2],t[0])]);euler=len(vertices)-len(edges)+len(faces)
 require(euler==-50 and all(n==2 for n in edges.values()),'PCB reference topology mismatch')
 z=datum['explicitReferenceZNotMeasured']['pcbBottomTopMm'][1];expected={}
 for row in ['left','right']:
  pts=[[*xy(q['sourcePx']),z]for q in sorted((q for q in datum['points']if q['row']==row),key=lambda q:q['ordinal'])]
  expected['gpio-'+row+'-10bare-source']=(pts,unit(sub(pts[0],pts[-1])),[0.,0.,1.])
 pts=[[*xy(p),z]for p in datum['independentWithheldTargets']['powerHolesSourcePx']];expected['power-extra-2hole-source']=(pts,unit(sub(pts[0],pts[1])),[0.,0.,1.])
 native=datum['independentWithheldTargets']['usbVisibleOuterSourcePx'];left,right=xy(native[3]),xy(native[2]);t=unit([*sub(right,left),0.]);cz=sum(datum['explicitReferenceZNotMeasured']['usbBodyZMm'])/2
 expected['usb-c-visible-source']=([[*left,cz],[*right,cz]],t,[t[1],-t[0],0.])
 require({q['id']for q in anchors}==set(expected),'Wrong observer identities');frame_error=0.;frames=[]
 for q in anchors:
  pts,t,n=expected[q['id']];centre=[sum(p[i]for p in pts)/len(pts)for i in range(3)]
  error=max(maxerr(centre,q['positionMm']),maxerr(t,q['tangent']),maxerr(n,q['normal']),max(maxerr(p,v)for p,v in zip(pts,q['mouthViewSamplesMm'])))
  require(len(q['mouthViewSamplesMm'])==len(pts)and error<1e-10 and q['parentPart']=='pcb-main','Observer source/binding mismatch')
  require(abs(dot(t,n))<1e-10 and dot(t,cross(cross(n,t),n))>.999999999,'Frame is not proper orthonormal')
  rec=next(x for x in ports['records']if x['id']==q['id']);require(rec['pin1']is None and rec['matingTransform']is None,'Unknown pin/mating promoted')
  frame_error=max(frame_error,error);frames.append({'id':q['id'],'referenceSourceNumericErrorMm':error,'readOnly':True})
 optional={'status':'not-requested','meaning':'Retained estimated reference BRep recheck only; never cold reconstruction.'}
 if a.check_brep:
  try:
   from OCP.BRepTools import BRepTools
   from OCP.BRep import BRep_Builder
   from OCP.TopoDS import TopoDS_Shape
   from OCP.GProp import GProp_GProps
   from OCP.BRepGProp import BRepGProp
   from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
  except ImportError as e:raise ValueError('Optional --check-brep needs an independently installed compatible OCP; no private venv is assumed')from e
  namespace={'GProp_GProps':GProp_GProps,'BRepGProp':BRepGProp};exec(compile(ast.Module(body=[function],type_ignores=[]),'<pinned-volume-function>','exec'),namespace);volume=namespace['volume']
  def shape(name):
   s=TopoDS_Shape();require(BRepTools.Read_s(s,str(a.source_root/name),BRep_Builder()),'Cannot read retained BRep');return s
  pcb=shape('pcb-main.brep');usb=shape('c6-own-usb-reference-metal.brep');copper=shape('c6-visible-contact-set.brep');pairs=[]
  for an,ss,bn,tt in [('pcb',pcb,'contacts',copper),('pcb',pcb,'usb',usb),('contacts',copper,'usb',usb)]:
   op=BRepAlgoAPI_Common(ss,tt);op.Build();require(op.IsDone(),'Reference Boolean failed');pairs.append({'a':an,'b':bn,'commonVolumeReferenceMm3':volume(op.Shape())})
  require(abs(pairs[1]['commonVolumeReferenceMm3']-1.04810041285996)<1e-8,'Retained reference overlap differs')
  optional={'status':'rechecked-retained-reference-only','pcbVolumeReferenceMm3':volume(pcb),'usbVolumeReferenceMm3':volume(usb),'pairs':pairs,'exactHelperWholeBodySha256':EXPECTED_SOURCES['volume-helper-source.py'][1],'exactExecutedFunctionSha256':HELPER_FUNCTION_SHA,'noHelperMainOrSiblingCadExecuted':True,'notColdRebuild':True}
 return {'id':m['id'],'reviewScope':'Offline installed-artifact/source numeric review, not cold CAD/geometry reconstruction','modelSha256':EXPECTED_MODEL,'geometrySha256':EXPECTED_GEOMETRY,'portsSha256':EXPECTED_PORTS,'manifestSha256':digest(a.manifest.read_bytes()),'sourceArtifacts':source_hashes,'runtimeArtifacts':artifact_rows,'meshParts':mesh_rows,'allFiniteCompleteRangesNondegenerate':True,'maximumStoredUnitNormalError':normal_error,'sourceContactPowerApertures':22,'actualStoredTriangleVoidRays':voids,'actualStoredTriangleRimRays':rims,'pcbWeldReferenceMm':1e-5,'pcbEuler':euler,'fourMountBoresStillReferenceOnly':True,'observers':frames,'maximumFrameSourceNumericErrorMm':frame_error,'staticInspectionGroupsEmpty':True,'actualCreateModelInspectionRequiresSeparateCurrentModuleCheck':True,'optionalBrep':optional,'positiveReferenceOverlapRetainedMm3':1.04810041285996,'allZMetricGaugePin1MatingRfJ12AndPhysicalControlsUnknownRetained':True,'gpuRasterElectricalFirmwareOrPhysicalCompatibilityCertified':False,'privateRunGitHistoryVenvOrNetworkRequiredByDefault':False}

def main():
 ap=argparse.ArgumentParser(description=__doc__)
 for name in ['model','geometry','ports','source-root','manifest']:ap.add_argument('--'+name,type=Path,required=True)
 ap.add_argument('--report',type=Path);ap.add_argument('--check-brep',action='store_true');a=ap.parse_args()
 try:result=review(a)
 except (ValueError,KeyError,StopIteration,OSError,AssertionError)as e:
  print('FAIL: '+str(e),file=sys.stderr);return 1
 if a.report:a.report.write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
 print('PASS: installed C6 artifacts; 7 source hashes, 22 apertures / 110 clear + 88 rim rays, 4 readonly source frames; no cold rebuild claim')
 return 0
if __name__=='__main__':raise SystemExit(main())
