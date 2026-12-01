#!/usr/bin/env python3
"""Check original bytes, source-solid intersections and whole projected throat depth."""
import argparse,gzip,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
import trimesh as tm

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def helper(name):
 s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name));h=importlib.util.module_from_spec(s);s.loader.exec_module(h);return h
def volume(m):
 t=m.triangles;return abs(float(np.sum(np.einsum('ij,ij->i',t[:,0],np.cross(t[:,1],t[:,2])))/6))if len(t)else 0
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--frozen-evidence',type=Path,required=True);ap.add_argument('--geometry-evidence',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();id='waveshare-esp32-c6-touch-amoled-1-43-b';out=a.evidence/'payload/web/platform/assets'/id;prior=a.frozen_evidence/'payload/web/platform/assets'/id;base=a.source_root/'web/platform/assets'/id;m=json.loads((out/'model.json').read_text());before=json.loads((prior/'model.json').read_text());old_raw=gzip.decompress((a.geometry_evidence/'payload/web/platform/assets'/id/'geometry.bin.gz').read_bytes());new_raw=gzip.decompress((out/'geometry.bin.gz').read_bytes());offset=m['parts'][-1]['byteOffset'];assert offset==43912440 and new_raw[:offset]==old_raw[:offset];assert m['parts'][:-1]==before['parts'][:-1] and len(m['parts'][:-1])==39;assert m['connectorAnchors']==before['connectorAnchors'] and m['presentation']==before['presentation'] and m['dimensions']==before['dimensions'];old_data=np.frombuffer(old_raw,dtype='<f4');data=np.frombuffer(new_raw,dtype='<f4');assert np.isfinite(data).all();parts={p['name']:p for p in m['parts']}
 def vertices(p,source):return source[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6].reshape(-1,6)
 def mesh(v):return tm.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=True)
 old_v=vertices(before['parts'][-1],old_data);new_v=vertices(m['parts'][-1],data);old_shell=mesh(old_v);shell=mesh(new_v);assert shell.is_volume and shell.is_watertight and np.max(abs(old_shell.bounds-shell.bounds))<1e-9;added=volume(tm.boolean.difference([shell,old_shell],engine='manifold'));removed=tm.boolean.difference([old_shell,shell],engine='manifold');assert removed.is_volume;native_intersections=[]
 for name in ['front-cover','emissive-stack-flex','optical-adhesive','optical-frame','tf-socket','bottom-connector-left','bottom-connector-right']:
  native=mesh(vertices(parts[name],data))
  if not native.is_volume:native_intersections.append({'part':name,'solidTestApplicable':False,'volumeMm3':None});continue
  v=volume(tm.boolean.intersection([shell,native],engine='manifold'));assert v<1e-6;native_intersections.append({'part':name,'solidTestApplicable':True,'volumeMm3':v})
 drawing=json.loads((a.evidence/'drawing-checks.json').read_text());sl=helper('correct-waveshare-usb-mouth-slice-20261201.py');depth=[];edge_samples=[]
 for id,row in drawing['ports'].items():
  polygon=row['innerThroughContour']['profileNativeXZmm'];center=np.array(row['innerThroughContour']['projectedCenterXZmm']);old_frame=old_v[:,[0,2,1,3,5,4]];new_frame=new_v[:,[0,2,1,3,5,4]]
  for index,p in enumerate(polygon):
   crosses=sl.z_crossings(old_frame,*p);negative=[x for x in crosses if x<0];assert len(negative)==2;depth.append({'id':id,'sourceVertex':index,'xzMm':p,'oldWallNegativeYCrossingsMm':negative,'finalCutEndYmm':-14,'clearPastInnerWallMm':-14-negative[1],'initialDraftEndYmm':-16,'initialDraftClearPastInnerMm':-16-negative[1]});assert -14>negative[1]+.1
   q=np.array(polygon[(index+1)%len(polygon)]);mid=(np.array(p)+q)/2;point=mid+(center-mid)*(.02/np.linalg.norm(center-mid));new_cross=sl.z_crossings(new_frame,*point);assert not any(x<0 for x in new_cross);edge_samples.append({'id':id,'sourceEdge':index,'insetMm':.02,'sampleXZmm':point.tolist(),'actualNewShellYCrossingsMm':new_cross,'negativeWallHit':False})
 artifact=[]
 for name,digest in m['artifacts'].items():
  p=out/name if(out/name).exists()else base/name;assert sha(p)==digest;artifact.append({'file':name,'sha256':digest,'bytes':p.stat().st_size})
 browser=json.loads((a.evidence/'browser-checks.json').read_text());assert browser['after']['modelSha256']==sha(out/'model.json') and browser['after']['actualQueriedGeometrySha256']==sha(out/'geometry.bin.gz');assert all(p['clear']and len(p['samples'])==15 for p in browser['after']['actualFramedPortChecks']);report={'id':id,'modelSha256':sha(out/'model.json'),'planSha256':sha(out/'model-plan.json'),'geometrySha256':sha(out/'geometry.bin.gz'),'inputModelSha256':sha(prior/'model.json'),'source39PartPrefixBytes':offset,'source39PartPrefixSha256':hashlib.sha256(new_raw[:offset]).hexdigest(),'allNativeSourcePartsMaterialsAnchors125SamplesAndOpticsUnchanged':True,'caseBoundsMm':shell.bounds.tolist(),'shellVolumeBeforeAfterMm3':[float(old_shell.volume),float(shell.volume)],'actualRemovedVolumeMm3':float(removed.volume),'positiveDifferenceMm3':added,'strictUnchangedSubtractionGateMm3':1e-6,'strictSubtractionGatePassed':added<1e-6,'nativeSolidIntersectionChecks':native_intersections,'allProjectedProfileVerticesDepthChecks':depth,'allProjectedEdgesInsetChecks':edge_samples,'minimumFinalClearPastInnerWallMm':min(x['clearPastInnerWallMm']for x in depth),'initialNegative16DepthWasIncompleteAtSomeProfileVertices':any(x['initialDraftClearPastInnerMm']<0 for x in depth),'sourceContourUncertaintyMm':.15,'machiningAxisAndBevelDepthVerified':False,'wholeCaseFitAccepted':False,'physicalMatingAccepted':False,'firmwareExecutionAccepted':False,'artifactHashes':artifact};(a.evidence/'numeric-checks.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'modelSha256':report['modelSha256'],'removedVolumeMm3':report['actualRemovedVolumeMm3'],'positiveDifferenceMm3':added,'strictGatePassed':report['strictSubtractionGatePassed'],'allEdgeSamples':len(edge_samples),'minimumInnerWallDepthClearanceMm':report['minimumFinalClearPastInnerWallMm']},indent=2))

if __name__=='__main__':main()
