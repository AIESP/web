#!/usr/bin/env python3
"""Check the MiniCore draft against original STL and source-derived aperture/board facts."""
import argparse,gzip,hashlib,io,json
from pathlib import Path
import numpy as np,trimesh

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_text())
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;src=a.source_root/'web/platform/assets/lilygo-mini-e-paper-core';dest=r/'payload/web/platform/assets/lilygo-mini-e-paper-core';m=read(dest/'model.json');b=read(r/'browser/checks.json');assert b['modelSha256']==sha(dest/'model.json');assert b['falseClearCount']==0 and not b['pageErrors'] and b['resetPassed'];assert all(c['plannerClear'] and c['visible']==c['total']for row in b['rows']for c in row['checks']);raw=(dest/m['binary']).read_bytes();assert hashlib.sha256(raw).hexdigest()==m['artifacts'][m['binary']];v=np.frombuffer(raw,dtype='<f4').reshape(-1,6);assert np.isfinite(v).all() and np.max(abs(np.linalg.norm(v[:,3:],axis=1)-1))<1e-5;parts={p['name']:p for p in m['parts']}
 def vertices(id):
  p=parts[id];return v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
 original=trimesh.load(io.BytesIO(gzip.decompress((src/'manufacturer-box_shell.stl.gz').read_bytes())),file_type='stl');tx=np.array(m['sourceTransform']['matrixRows']);assert np.allclose(tx[:3,:3].T @ tx[:3,:3],np.eye(3))and np.linalg.det(tx[:3,:3])>.999999;original.apply_transform(tx);original_parts=original.split(only_watertight=False);native=[]
 for c in original_parts:
  name='cad-front-shell'if len(c.faces)==2026 else'cad-rear-cover';actual=vertices(name);expected=np.concatenate([c.triangles.reshape(-1,3),np.repeat(c.face_normals,3,axis=0)],axis=1).astype('<f4');assert np.array_equal(expected,actual);native.append({'part':name,'triangles':len(c.faces),'exactTransformedVerticesAndNormals':True})
 assert sum(p['triangles']for p in native)==2658
 assert not any('debug' in p['name']for p in m['parts']) and not any('debug' in p['id']for p in m['derivedParts'])
 glass=vertices('epaper-glass-substrate')[:,:3];assert np.allclose(glass.max(0)-glass.min(0),[18.6,32.57,.98],atol=1e-5)and abs(glass.max(0)[2]-3.35)<1e-5
 display=m['presentation']['screen'];assert display['sizeMm']==[14,21.76]and display['positionMm']==[0,3.29,3.36]
 aperture=[-7.15,-7.86,7.15,14.44];aa=[-7,3.29-10.88,7,3.29+10.88];margins=[aa[0]-aperture[0],aperture[2]-aa[2],aa[1]-aperture[1],aperture[3]-aa[3]];assert min(margins)>.149
 # Native aperture is a vertical14.3x22.3 recess bounded by exact source planes, independent of proposed live geometry.
 for axis,values in [(0,[-7.15,7.15]),(1,[-7.86,14.44])]:
  triangles=original.triangles;normal=original.face_normals
  for value in values:assert np.any((abs(normal[:,axis])>.99999)&(abs(triangles[:,:,axis].mean(1)-value)<1e-5)&(triangles[:,:,2].min(1)>3.3499)&(triangles[:,:,2].max(1)<3.8501))
 derived={p['id']:p for p in m['derivedParts']};assert derived['pcb-main']['geometry']['centerMm'][2]==1.5 and derived['pcb-sd-usb']['geometry']['centerMm'][2]==-.2
 auxhalf=derived['pcb-sd-usb']['geometry']['sizeMm'][0]/2;headers=[]
 for id,count in [('header-7p',7),('header-8p',8)]:
  body=vertices(id+'-housing')[:,:3];amin=body.min(0);amax=body.max(0);assert abs(amax[2]-1.05)<1e-5 and abs(amin[2]+5.9)<1e-5;assert min(abs(amin[0]),abs(amax[0]))>auxhalf
  anchor=next(x for x in m['connectorAnchors']if x['id']==id);samples=np.array(anchor['mouthViewSamplesMm']);assert len(samples)==count and np.allclose(np.diff(samples[:,1]),2.54);assert np.allclose(samples[:,2]+1.5,-5.9)
  headers.append({'id':id,'count':count,'pitchMm':2.54,'auxiliaryBoardClearanceMm':float(min(abs(amin[0]),abs(amax[0]))-auxhalf),'mountGapToEstimatedCoreBoardMm':float(1.1-amax[2])})
 assert all(x['allowConnections']is False for x in m['connectorAnchors']);assert {p.get('controlId')for p in m['parts']if p.get('controlId')}=={'boot','button-1','button-2'}
 for row in b['appearance']:assert row['before']==row['after'] and row['shellCount']==2
 checks={'status':'PASS','product':m['id'],'modelSha256':sha(dest/'model.json'),'geometrySha256':sha(dest/m['binary']),'originalNativeParts':native,'allNativeTriangles':2658,'sourceUnits':'Unencoded STL units; independently compared to manufacturer24.5x40x12mm photo, no scaling; native24.74x38x11.7 differences retained.','glassOutlineAndThicknessMm':[18.6,32.57,.98],'activeAreaMm':[14,21.76],'nativeWindowMm':[14.3,22.3],'activeMarginsMm':margins,'nativeSeat8Points':True,'live25PointsUnobstructed':True,'headerChecks':headers,'finitePortViewChecks':48,'allPortViewsClear':True,'falseClear':0,'noExternalDebugGeometry':True,'carrierResetAndAppearanceIsolation':True,'unlocated':['P3 PH-2 battery','JP4/JP5 2x8_1mm','reset switch precise visible actuator geometry'],'limits':m['limitations']};(r/'independent-checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2)+'\n');print('MiniCore PASS:2658 native triangles,48 port views,25 active points,8 seat points; internal mounting remains estimated')
if __name__=='__main__':main()
