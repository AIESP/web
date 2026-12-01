#!/usr/bin/env python3
"""Independently verify retained bytes, actual shell/optics and photo registration."""
import argparse,gzip,hashlib,importlib.util,json,subprocess
from pathlib import Path
import numpy as np
import trimesh as tm

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def load_helper(name):
 s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name));h=importlib.util.module_from_spec(s);s.loader.exec_module(h);return h
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();id='waveshare-esp32-c6-touch-amoled-1-43-b';base=a.source_root/'web/platform/assets'/id;out=a.evidence/'payload/web/platform/assets'/id;m=json.loads((out/'model.json').read_text());before=json.loads((a.evidence/'before/model.json').read_text());old=gzip.decompress((a.evidence/'before/geometry.bin.gz').read_bytes());raw=gzip.decompress((out/'geometry.bin.gz').read_bytes());assert raw[:len(old)]==old;assert m['parts'][:-1]==before['parts'];assert before['connectorAnchors']==m['connectorAnchors'][:-1];assert not m['derivedParts'];d=np.frombuffer(raw,dtype='<f4');assert np.isfinite(d).all();parts={p['name']:p for p in m['parts']}
 def vertices(name):
  p=parts[name];return d[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6].reshape(-1,6)
 def mesh(name):
  v=vertices(name);return tm.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=True)
 shell=mesh('case-shell');assert shell.is_volume and shell.is_watertight;assert abs(shell.bounds[1,2]+.1)<1e-5;rear=mesh('case-rear-closed');metal_depth=shell.bounds[1,2]-rear.bounds[0,2];assert abs(metal_depth-11.6)<1e-5
 cover=vertices('front-cover');glass_depth=float(cover[:,2].max()-rear.bounds[0,2]);assert abs(glass_depth-12.3)<1e-5;assert m['presentation']['screen']==before['presentation']['screen'];assert abs(float(cover[:,2].max()-shell.bounds[1,2])-.7)<1e-5
 overlaps=[]
 for name in ['front-cover','emissive-stack-flex','optical-adhesive','optical-frame']:
  native=mesh(name);assert native.is_volume;intersection=tm.boolean.intersection([shell,native],engine='manifold');tri=intersection.triangles;volume=abs(float(np.sum(np.einsum('ij,ij->i',tri[:,0],np.cross(tri[:,1],tri[:,2])))/6))if len(tri)else 0;assert volume<1e-6;overlaps.append({'part':name,'intersectionVolumeMm3':volume})
 # Four standoff face loops establish the photograph independently of USB.
 loops=load_helper('waveshare-mouth-face-loops-20261201.py');v=vertices('native-material-d7d7d7');faces,count=loops.face_loops(v,float(v[:,2].min()));outer=sorted([f for f in faces if abs(f['sizeMm'][0]-3.3)<1e-5],key=lambda f:f['centerMm']);assert len(outer)==4
 source=np.array([[-15.75,11.5],[-15.75,-11.5],[15.75,11.5],[15.75,-11.5]]);marked=np.array([[181,146],[339,146],[181,365],[339,365]],dtype=float);actual=np.array(sorted(f['centerMm']for f in outer));assert np.max(abs(actual-np.array(sorted(source.tolist()))))<1e-9
 design=np.column_stack([source,np.ones(4)]);fit=np.linalg.lstsq(design,marked,rcond=None)[0].T;usb=next(x for x in m['connectorAnchors']if x['id']=='usb-c');projected=fit @ np.array([*usb['positionMm'][:2],1]);target=np.array([414,255.5]);residual=float(np.linalg.norm((projected-target)/np.linalg.norm(fit[:,:2],axis=1)));assert residual<1
 artifacts=[]
 for name,digest in m['artifacts'].items():
  p=out/name if(out/name).exists()else base/name;assert sha(p)==digest;artifacts.append({'file':name,'sha256':digest,'bytes':p.stat().st_size})
 renderer=[]
 for name in ['manufacturer-model.js','model-port-anchors.js','assembly-preview.js','viewer-camera.js','scene-interaction.js']:
  p=a.source_root/'web/platform'/name;renderer.append({'path':'web/platform/'+name,'sha256':sha(p),'bytes':p.stat().st_size})
 result={'id':id,'modelSha256':sha(out/'model.json'),'planSha256':sha(out/'model-plan.json'),'geometrySha256':sha(out/'geometry.bin.gz'),'retainedInputPrefixBytes':len(old),'retainedInputPrefixSha256':hashlib.sha256(old).hexdigest(),'all39InputPartsMaterialsUnchanged':True,'prior4AnchorsAnd80SamplesUnchanged':True,'framebufferCarrierUnchanged':True,'independentlyMeasuredMetalBodyDepthMm':float(metal_depth),'glassIncludedDepthMm':glass_depth,'glassRiseAboveMetalMm':float(cover[:,2].max()-shell.bounds[1,2]),'positiveVolumeIntersections':overlaps,'openUsbShellSolidVolumeTestInapplicable':not mesh('usb-shell').is_volume,'independentPhotoRegistration':{'sourceId':'photo-2','sha256':sha(base/'photo-2.webp'),'imagePixels':[960,513],'landmarkSourcePart':'native-material-d7d7d7','sourceComponents':parts['native-material-d7d7d7']['sourceComponents'],'nativeBottomFaceTriangleCount':count,'actualSourceStandoffOuterLoops':[{'centerMm':f['centerMm'],'sizeMm':f['sizeMm'],'vertices':f['vertices']}for f in outer],'sourceStandoffCentersMm':source.tolist(),'independentlyMarkedFastenerCentersPixel':marked.tolist(),'pixelFromNativeXY':fit.tolist(),'independentlyMarkedUsbMouthPixel':target.tolist(),'projectedUsbPixel':projected.tolist(),'residualMm':residual,'uncertaintyMm':1,'scope':'XY cross-check on retained source photograph only; does not resolve current9.60mm versus native11.8003mm depth/revision conflict or cased plug fit.'},'artifactHashes':artifacts,'rendererFiles':renderer,'rendererHead':subprocess.check_output(['git','-C',str(a.source_root),'rev-parse','HEAD'],text=True).strip(),'rendererMayIncludeUncommittedRootIntegration':True,'wholeCaseFitAccepted':False,'physicalMatingAccepted':False,'firmwareExecutionAccepted':False};(a.evidence/'numeric-checks.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'modelSha256':result['modelSha256'],'metalDepthMm':metal_depth,'totalDepthMm':glass_depth,'photoResidualMm':residual,'retainedPrefixBytes':len(old)},indent=2))

if __name__=='__main__':main()
