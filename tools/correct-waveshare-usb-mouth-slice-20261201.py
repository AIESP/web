#!/usr/bin/env python3
"""Correct frozen first/second batches using native mouth-plane geometry.

Frozen payloads remain untouched. Requires numpy/trimesh/manifold3d versions
recorded for the enclosure builder; no STEP geometry is stretched or replaced.
"""
import argparse,gzip,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def z_crossings(v,x,y):
 hits=[]
 for tri in v.reshape(-1,3,6):
  (x0,y0,z0),(x1,y1,z1),(x2,y2,z2)=tri[:,:3];den=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
  if abs(den)<1e-12:continue
  u=((y1-y2)*(x-x2)+(x2-x1)*(y-y2))/den;w=((y2-y0)*(x-x2)+(x0-x2)*(y-y2))/den
  if min(u,w,1-u-w)>=-1e-7:hits.append(float(u*z0+w*z1+(1-u-w)*z2))
 return sorted(set(round(z,5) for z in hits))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--frozen-evidence',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();measurements=[];copies=[];json_plans=[]
 helper=Path(__file__).with_name('rebuild-waveshare-lcd128b-case-20261201.py');spec=importlib.util.spec_from_file_location('case_builder',helper);h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
 inputs={'waveshare-esp32-s3-lcd-1-28':'22b10236bc6cd3a0bc10adb3166f18a8402d59e5a41fa53d611afb83c76fe820','waveshare-esp32-s3-lcd-1-28-b':'51f24d88f9d8da47f56bed9b56c138ddb0ae3d80997ad42f205aa1562665f1db'}
 for id,expected in inputs.items():
  frozen=a.frozen_evidence/'payload/web/platform/assets'/id;base=a.source_root/'web/platform/assets'/id;assert sha(frozen/'model.json')==expected;old=json.loads((frozen/'model.json').read_text());m=json.loads((frozen/'model.json').read_text());plan=json.loads((frozen/'model-plan.json').read_text());source_binary=frozen/m['binary'] if (frozen/m['binary']).exists() else base/m['binary'];raw=gzip.decompress(source_binary.read_bytes());assert sha(source_binary)==m['artifacts'][m['binary']]
  anchor=next(x for x in m['connectorAnchors'] if x['id']=='usb-c');p=next(p for p in m['parts'] if p['name']==anchor['parentPart']);v=np.frombuffer(raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24],dtype='<f4').reshape(-1,6);assert np.isfinite(v).all();y=float(v[:,1].min());front=v[np.abs(v[:,1]-y)<.003,:3];lo=front.min(axis=0);hi=front.max(axis=0);new=((lo+hi)/2).tolist();new[1]=y;cross=z_crossings(v,float(new[0]),y+.02);assert len(cross)==4;assert abs((cross[1]+cross[2])/2-new[2])<1e-5
  previous=anchor['positionMm'];anchor['positionMm']=new;anchor['basis']='manufacturer-CAD-front-lip-plane-and-inner-aperture-section';anchor['notes']='Actual negative-Y lip vertices define the mouth center. A section0.02mm inward gives independent inner opening Z boundaries; their center agrees with the lip center. Rear solder legs are excluded. Plug fit and pin/contact mapping remain unverified.'
  record={'id':id,'inputModelSha256':expected,'sourceBinarySha256':sha(source_binary),'parentPart':p['name'],'sourceGeometryByteOffset':p['byteOffset'],'sourceGeometryVertexCount':p['vertexCount'],'frontLipPlaneYmm':y,'sliceToleranceMm':.003,'frontLipVertices':len(front),'frontLipBoundsMm':[lo.tolist(),hi.tolist()],'innerSectionYmm':y+.02,'centerWidthSectionSolidZBoundariesMm':cross,'oldWholePartBoundsMm':p['boundsMm'],'oldAnchorMm':previous,'correctedMouthCenterMm':new,'deltaMm':[new[i]-previous[i] for i in range(3)],'method':'Extremal negative-Y lip plane, then independent inward-section center-width solid boundaries. The opening is between the middle two Z crossings.','photoRegistration':'Existing independently annotated XY photograph targets unchanged. An overhead XY photo cannot validate depth; that limitation explains why the old0.5mm error escaped the earlier photo residual.'}
  if id.endswith('-b'):
   assert sha(helper)==old['provenance']['postprocess']['sha256'];shell=h.union(h.cylinder(23,-11,-1.5),h.cylinder(24,-1.5,.5));rear_seat=h.difference(h.cylinder(22.55,-11.1,-10.15),h.box([60,20,2],[0,-31.45,-10.6]));shell=h.difference(shell,h.box([60,20,9.6],[0,-31.8,-6.3]),h.cylinder(21.5,-11.2,.1),h.cylinder(16.5,.09,.7),h.capsule_y(10.4,4.8,12,[float(new[0]),-22,float(new[2])]),h.box([13.9,2.0,3.75],[0,-20.35,-1.725]),rear_seat);assert shell.is_volume
   case=next(p for p in m['parts'] if p['name']=='case-shell');start=case['byteOffset'];end=start+case['vertexCount']*24;values=np.column_stack([shell.triangles.reshape(-1,3),np.repeat(shell.face_normals,3,axis=0)]).astype('<f4');new_raw=raw[:start]+values.tobytes()+raw[end:];delta=len(new_raw)-len(raw)
   for part in m['parts']:
    if part['byteOffset']>=end:part['byteOffset']+=delta
   case['vertexCount']=len(values);case['boundsMm']=shell.bounds.tolist();raw=new_raw;record['caseUsbApertureCenterZCorrectionMm']={'from':-4.52,'to':float(new[2]),'method':'Center the explicitly estimated enclosure cutout on the actual native CAD mouth; exterior48/46/11.5 and optical surfaces unchanged.'};record['nativeGeometryPrefixBytes']=old['provenance']['postprocess']['nativeGeometryUncompressedPrefixBytes'];assert raw[:record['nativeGeometryPrefixBytes']]==gzip.decompress(source_binary.read_bytes())[:record['nativeGeometryPrefixBytes']]
  plan['connectorAnchors']=m['connectorAnchors'];plan['mouthSlicePostprocess']={'builder':'tools/'+Path(__file__).name,'inputFrozenModelSha256':expected,'nativeGeometryNotRescaled':True};out=a.output/'payload/web/platform/assets'/id;write(out/'model-plan.json',plan);m['artifacts']['model-plan.json']=sha(out/'model-plan.json')
  if id.endswith('-b'):(out/m['binary']).write_bytes(gzip.compress(raw,mtime=0));m['artifacts'][m['binary']]=sha(out/m['binary'])
  m['provenance']['sourceBoundMouthCorrection']={'builder':'tools/'+Path(__file__).name,'sha256':sha(Path(__file__)),'inputFrozenModelSha256':expected,'sourceLipPlaneYmm':y,'sourceLipBoundsMm':[lo.tolist(),hi.tolist()],'inwardSectionZBoundariesMm':cross,'scope':'Geometry-derived mouth center. Prior whole-body bounding-box center was0.5mm high and is retained as a negative result in the frozen batches.'};write(out/'model.json',m);record['outputModelSha256']=sha(out/'model.json');record['outputModelPlanSha256']=sha(out/'model-plan.json');record['outputGeometrySha256']=m['artifacts'][m['binary']];measurements.append(record)
  json_plans.append({'id':id,'inputModelSha256':expected,'inputModelPlanSha256':sha(frozen/'model-plan.json'),'operations':[{'op':'test','path':'/connectorAnchors/0/id','value':'usb-c'},{'op':'test','path':'/connectorAnchors/0/positionMm','value':previous},{'op':'replace','path':'/connectorAnchors/0/positionMm','value':new}],'note':'Apply complete payload files to retain updated notes, source binding, plan hash and (B only) aperture mesh; anchor-only JSON patch is listed for exact review.'})
  for f in ['model.json','model-plan.json']+([m['binary']] if id.endswith('-b') else []):copies.append({'path':f'web/platform/assets/{id}/{f}','inputSha256':sha(frozen/f) if (frozen/f).exists() else sha(base/f),'outputSha256':sha(out/f),'payload':'payload/web/platform/assets/'+id+'/'+f})
 write(a.output/'mouth-slice-measurements.json',{'schemaVersion':1,'negativeFrozenBatches':['848a770cbcc8dee0815d71448651cf287d9859a7','8f4315481b2f7032c10eb6544f334de05fa2c7a5'],'items':measurements});write(a.output/'correction-change-plan.json',{'files':copies,'anchorJsonPatchReview':json_plans,'catalogUnchanged':True,'firstFrozenEvidenceUnchanged':True,'secondFrozenEvidenceUnchanged':True});print(json.dumps(measurements,indent=2))
if __name__=='__main__':main()
