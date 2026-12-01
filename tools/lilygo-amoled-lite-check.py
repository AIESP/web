#!/usr/bin/env python3
"""Independent source-retention, mechanical-volume and final-loader checks."""
import argparse,gzip,hashlib,itertools,json
from pathlib import Path
import numpy as np,trimesh

def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;path=r/'payload/web/platform/assets/lilygo-t-display-amoled-lite/model.json';m=read(path);raw=gzip.decompress((path.parent/m['binary']).read_bytes());v=np.frombuffer(raw,dtype='<f4').reshape(-1,6);parts={p['name']:p for p in m['parts']};data={n:v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]for n,p in parts.items()};assert np.isfinite(v).all();normalerr=float(abs(np.linalg.norm(v[:,3:],axis=1)-1).max());assert normalerr<1e-5
 audit=read(r/'native-triangle-export-audit.json');assert len(audit)==1237 and sum(x['generatedTriangles']for x in audit)==416507 and sum(x['emittedTriangles']for x in audit)==416108 and sum(x['rejectedDegenerateTriangles']for x in audit)==399 and sum(x['rejectedAreaMm2']for x in audit)==0
 cache=np.load(a.cache_dir/'amoled-lite-PCB_3D.step.npz');build=read(r/'preview-build-checks.json');R=np.array(build['boardSourceToCanonical']['rotation']);centre=np.array(build['boardSourceToCanonical']['recenterRawMm']);seen=[];errors=[]
 for name,p in parts.items():
  if p.get('sourceFile')!='PCB_3D.step':continue
  offset=0
  for i in p['sourceComponents']:
   source=cache[str(i)].reshape(-1,3,6);areas=np.linalg.norm(np.cross(source[:,1,:3]-source[:,0,:3],source[:,2,:3]-source[:,0,:3]),axis=1);keep=(np.linalg.norm(source[:,0,3:],axis=1)>.5)&(areas>2e-12);source=source[keep].reshape(-1,6).copy();source[:,:3]=(source[:,:3]-centre)@R.T;source[:,3:]=source[:,3:]@R.T;out=data[name][offset:offset+len(source)];err=float(abs(out-source).max());assert err==0;errors.append(err);seen.append(i);offset+=len(source)
  assert offset==len(data[name])
 assert sorted(seen)==list(range(1237))
 native=read(r/'native-assembly-intersections.json');assert native['boardNativeBrepValid'] and native['candidatePairs']==211 and not native['positiveVolumePairs'];repair=read(r/'pmma-pocket-repair.json');assert 3.33<repair['originalGlassPmmaIntersectionMm3']<3.35 and .99<repair['diodeOriginalIntersectionMm3']<1.01 and repair['repairedGlassPmmaIntersectionMm3']<1e-6 and repair['diodeRepairedIntersectionMm3']<1e-6 and not repair['nativeDiodeOffsetSucceeded'];assert np.allclose(repair['originalBoundsMm'],repair['repairedBoundsMm'],atol=1e-7)
 names=['display-native-tp','display-pmma-carrier','display-edge-gasket','display-estimated-bearing-3.3','display-estimated-bearing-4.1'];meshes={n:trimesh.Trimesh(vertices=data[n][:,:3],faces=np.arange(len(data[n])).reshape(-1,3),process=True)for n in names};mechanical=[]
 for n,p in itertools.combinations(names,2):
  one,two=meshes[n],meshes[p];assert one.is_watertight and two.is_watertight;hit=trimesh.boolean.intersection([one,two],engine='manifold');volume=abs(float(hit.volume))if len(hit.vertices)else 0;mechanical.append({'parts':[n,p],'intersectionVolumeMm3':volume});assert volume<1e-3
 b=read(r/'browser/checks.json');assert b['modelSha256']==sha(path)==build['modelSha256'];assert b['geometrySha256']==sha(path.parent/m['binary'])==m['artifacts'][m['binary']];assert len(b['screen25Samples'])==25 and len(b['nativeBearingSamples'])==3 and len(b['edge128Samples'])==128 and len(b['poses'])==4 and len(b['inputs'])==2 and b['shellMeshes']==0 and b['connectorAnchors']==0 and not b['pageErrors'];assert b['actualCamera']=={'fov':32,'near':2,'far':3000}
 for p in b['sourceMaterials'].values():assert p['opacity']==1
 cylinders=read(r/'native-pcb-cylinders.json');gpio=[x for x in cylinders if abs(x['radiusMm']-.45)<1e-5];assert len(gpio)==24
 out={'status':'PASS detailed native PCB and qualified display-carrier draft; port calibration remains next stage','modelSha256':sha(path),'geometrySha256':b['geometrySha256'],'nativeSourceComponents':1237,'generatedNativeTriangles':416507,'emittedNativeTriangles':416108,'zeroAreaExportTrianglesOmitted':399,'omittedAreaMm2':0,'sourceComponentSetComplete':True,'nativeSourceVertexMaxErrorMm':max(errors),'nativeBoardAnalyticBrepValid':True,'exportedMeshesNotWatertight':['pcb-main','some merged electronics groups; mesh seams not proof of invalid native BRep'],'maxNormalError':normalerr,'nativeBoardVsCarrierAndGlassBroadphaseCandidates':211,'nativeBoardVsCarrierAndGlassPositiveVolumePairs':0,'allTenDisplayMechanicalPartPairs':mechanical,'glassFrontZMm':5,'glassBackZMm':4.22,'liveZMm':5.01,'nativePmmaRimZMm':5.8,'sourceRecessMm':.8,'AAmm':[33.12,17.46],'photoRoundedCornerRepairRadiusMm':3,'photoCornerToleranceMm':.5,'nativeSourceGpioHoles':24,'actualBrowser':{'AA':25,'nativeBearingWitnesses':3,'opaqueEdge':128,'rigidPoses':4,'inputs':2,'shellMeshes':0,'physicalRegistryPromotions':0},'factoryCertifiedMechanicalCalibration':False,'newElectricalRuntimeOrFirmwareValidation':False,'portsPending':True,'fullyCalibrated':False};(r/'independent-checks.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print('PASS:1237 source components/416108 nondegenerate triangles,211 BRep candidates,10 mechanical pairs,25AA/3source seats/128edge/4poses; ports pending')
if __name__=='__main__':main()
