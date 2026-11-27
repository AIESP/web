#!/usr/bin/env python3
"""Independent exported-solid, identity and offline checks for the U188 lip fix."""
import hashlib,importlib.util,json,pathlib,tempfile
from m5_qa_fixtures import historical_blob
import numpy as np
import trimesh
from shapely.geometry import Polygon
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-unit-rollercan-lite-u188';P='web/platform/assets/'+ID+'/';A=R/P;E=R/'docs/platform/evidence'/ID/'bearing-correction';BASE='b085f700cfeb0053d704ca34636c30dd4b12c2b3';sha=lambda b:hashlib.sha256(b).hexdigest()
def old(p):return historical_blob(BASE,p)
def load(p):return json.loads(p.read_bytes())
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
meta=load(A/'model.json');plan=load(A/'model-plan.json');binary=(A/'geometry.bin').read_bytes();before=json.loads(old(P+'model.json'));bb=old(P+'geometry.bin');selected={'motor-front-cap','motor-front-bearing-seat-floor','motor-bearing-rim'}
def chunk(b,p):return b[p['byteOffset']:p['byteOffset']+p['vertexCount']*24]
unchanged=[]
for p in meta['parts']:
 if p['name'] not in selected:
  prior=next(q for q in before['parts']if q['name']==p['name']);b=chunk(binary,p);assert b==chunk(bb,prior),p['name'];unchanged.append({'part':p['name'],'basis':p['basis'],'sha256':sha(b)})
assert {p['name']for p in meta['parts']}=={p['name']for p in before['parts']}|{'motor-front-bearing-seat-floor'}
for f,h in before['artifacts'].items():
 if f!='geometry.bin':assert meta['artifacts'][f]==h,f
rows=[]
for q in plan['proxies']:
 if q['id']not in selected:continue
 p=next(p for p in meta['parts']if p['name']==q['id']);v=np.frombuffer(chunk(binary,p),dtype='<f4').reshape(-1,6);mesh=trimesh.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=False);mesh.merge_vertices(digits_vertex=6)
 if q['shape']=='plate':poly=Polygon(q['outline'],q.get('holes',[]));lo=q['centerZ']-q['depth']/2;hi=q['centerZ']+q['depth']/2
 else:
  n=q['segments'];circle=lambda r:[[r*np.cos(i*2*np.pi/n),r*np.sin(i*2*np.pi/n)]for i in range(n)];poly=Polygon(circle(q['ro']),[circle(q['ri'])]);lo=q['center'][2]-q['length']/2;hi=q['center'][2]+q['length']/2
 expected=poly.area*(hi-lo);tol=max(.001,expected*1e-5);volume=float(mesh.volume);assert mesh.is_watertight and mesh.is_winding_consistent and volume>0 and abs(volume-expected)<=tol,(q['id'],volume,expected)
 # External top/bottom faces establish outwardness independently of consistency.
 top=mesh.triangles[:,:,2].min(axis=1)>hi-.00001;bottom=mesh.triangles[:,:,2].max(axis=1)<lo+.00001;assert top.any()and bottom.any();assert np.all(mesh.face_normals[top,2]>.999)and np.all(mesh.face_normals[bottom,2]<-.999)
 rows.append({'part':q['id'],'sha256':sha(chunk(binary,p)),'analysisWeldDigits':6,'watertight':bool(mesh.is_watertight),'windingConsistent':bool(mesh.is_winding_consistent),'signedVolumeMm3':volume,'independentPolygonAreaTimesDepthMm3':expected,'volumeErrorMm3':abs(volume-expected),'volumeToleranceMm3':tol,'zRangeMm':[lo,hi],'outwardTopFaces':int(top.sum()),'outwardBottomFaces':int(bottom.sum()),'pass':True})
q={q['id']:q for q in plan['proxies']};upper=q['motor-front-cap'];floor=q['motor-front-bearing-seat-floor'];ring=q['motor-bearing-rim'];up=Polygon(upper['outline'],upper['holes']);fp=Polygon(floor['outline'],floor['holes']);n=ring['segments'];circ=lambda r:[[r*np.cos(i*2*np.pi/n),r*np.sin(i*2*np.pi/n)]for i in range(n)];rp=Polygon(circ(ring['ro']),[circ(ring['ri'])]);assert up.intersection(rp).area<1e-9;assert fp.buffer(1e-9).covers(rp);assert abs((floor['centerZ']+floor['depth']/2)-(ring['center'][2]-ring['length']/2))<1e-10
separation={'capAndRingXYIntersectionAreaMm2':up.intersection(rp).area,'ringFootprintSupportedByLowerSeat':True,'seatAndRingContactZMm':39.2,'capTopZMm':40,'metalTopZMm':39.85,'topRecessMm':.15,'radialClearanceMm':.15,'scope':'Mathematical absence of solid overlap and independent visible heights in this reconstruction, not actual bearing fit/tolerances. Shared seat/ring contact is an internal boundary, no overlapping visible carrier faces.'}
result={'schemaVersion':'1','id':ID,'baselineCommit':BASE,'modelSha256':sha((A/'model.json').read_bytes()),'geometrySha256':sha(binary),'method':'Exported float32 triangles; analysis-only weld6decimal mm, independent source polygons/regular64 annulus area×depth, positive volume and known exterior top/bottom normals. Actual complete FrontSide rays recorded separately.','corrected':rows,'separation':separation,'unchangedNativeAndOtherParts':unchanged,'sourceAndTextureHashes':'all unchanged','oldNormalFailureEvidence':'baseline-b085f700/plate-solids-check.json retains original910 failure and1b87 correction; baseline-b085f700/model* retain subsequent buried-ring revision.','limits':'No hidden bearing geometry, fit, rotation, GPU, electrical or hardware validation.'};write(E/'solid-identity-check.json',result);write(E.parent/'plate-solids-check.json',result)
spec=importlib.util.spec_from_file_location('builder',R/'tools/rebuild-m5-accessory-batch38.py');g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g);expected=set(meta['artifacts'])|{'model.json','model-plan.json'}
with tempfile.TemporaryDirectory(prefix='m5-u188-bearing-offline-')as t:
 t=pathlib.Path(t);g.build(ID,A,t);actual={p.name for p in t.iterdir()if p.is_file()};assert actual==expected,(actual^expected);checks=[]
 for f in sorted(expected):
  b=(t/f).read_bytes();assert b==(A/f).read_bytes(),f;checks.append({'file':f,'bytes':len(b),'sha256':sha(b)})
receipt={'schemaVersion':'1','method':'Current unchanged batch38 builder, retained inputs, empty output; complete file set/every byte. Only U188 changed; other4 previous proof remains historical, no rerender claim.','rebuildToolSha256':sha((R/'tools/rebuild-m5-accessory-batch38.py').read_bytes()),'results':[{'id':ID,'modelSha256':result['modelSha256'],'files':len(checks),'status':'byte-identical','fileChecks':checks}]};write(E/'offline-rebuild.json',receipt)
print('U188 solids3/3, native/other',len(unchanged),'byte-identical, offline',len(checks),'files')
