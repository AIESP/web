#!/usr/bin/env python3
"""Repair the pinned Sticky presentation; write a standalone material payload."""
import argparse,copy,hashlib,json,math,pathlib,struct
import numpy as np
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool

SHA=lambda b:hashlib.sha256(b).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def native_usb(path,M):
 doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));r=STEPCAFControl_Reader();r.SetNameMode(True);assert r.ReadFile(str(path))==1;r.Transfer(doc);st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);found=[]
 def walk(label,loc,path):
  ref=TDF_Label();isref=st.GetReferredShape_s(label,ref);src=ref if isref else label;loc=loc.Multiplied(st.GetLocation_s(label))if isref else loc;a=TDataStd_Name();name=a.Get().ToExtString()if src.FindAttribute(TDataStd_Name.GetID_s(),a)else'';path=path+[name]
  if name=='TYPE-C-31-M-14_1_1':found.append((st.GetShape_s(src).Moved(loc),path))
  cs=TDF_LabelSequence();st.GetComponents_s(src,cs)
  for i in range(1,cs.Length()+1):walk(cs.Value(i),loc,path)
 for i in range(1,roots.Length()+1):walk(roots.Value(i),TopLoc_Location(),[])
 assert len(found)==1;sh,path=found[0];BRepMesh_IncrementalMesh(sh,.05,False,.2,False).Perform();ex=TopExp_Explorer(sh,TopAbs_FACE);rows=[];ranges=[];i=0
 while ex.More():
  face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc);start=len(rows)
  if tri:
   pts=[]
   for k in range(1,tri.NbNodes()+1):
    p=tri.Node(k).Transformed(loc.Transformation());pts.append((M @ np.array([p.X(),p.Y(),p.Z(),1]))[:3])
   for k in range(1,tri.NbTriangles()+1):
    ids=list(tri.Triangle(k).Get());ids=ids[::-1]if face.Orientation()==TopAbs_REVERSED else ids;ps=np.array([pts[j-1]for j in ids]);n=np.cross(ps[1]-ps[0],ps[2]-ps[0]);length=np.linalg.norm(n)
    if length>1e-10:
     for p in ps:rows.append([*p,*(n/length)])
  ranges.append({'face':i,'start':start,'count':len(rows)-start});i+=1;ex.Next()
 assert i==515
 return np.array(rows,dtype='<f4'),ranges,path

def ring(outer_size=(103.12,62.74,.8),inner_size=(102.66,62.28,.57),z0=2.9703590741625,z1=3.1203590741625):
 # Native cover OD103.12x62.74/r.8 and source frame-seat OD102.66x62.28.
 # The .15mm bond line and .23mm nominal overlap are CAD differences; its
 # adhesive material and inner corner are estimates, not a hidden BOM claim.
 def contour(w,h,r):
  pts=[]
  for cx,cy,start in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
   for k in range(9):a=math.radians(start+k*90/8);pts.append(np.array([cx+r*math.cos(a),cy+r*math.sin(a)]))
  return pts
 outer,inner=contour(*outer_size),contour(*inner_size);rows=[]
 def triangle(a,b,c):
  n=np.cross(b-a,c-a);n/=np.linalg.norm(n)
  for p in[a,b,c]:rows.append([*p,*n])
 def quad(a,b,c,d):triangle(a,b,c);triangle(a,c,d)
 at=lambda p,z:np.array([*p,z])
 for i in range(len(outer)):
  j=(i+1)%len(outer);o,n,oo,nn=outer[i],inner[i],outer[j],inner[j]
  quad(at(o,z1),at(oo,z1),at(nn,z1),at(n,z1));quad(at(n,z0),at(nn,z0),at(oo,z0),at(o,z0));quad(at(o,z0),at(oo,z0),at(oo,z1),at(o,z1));quad(at(n,z1),at(nn,z1),at(nn,z0),at(n,z0))
 return np.array(rows,dtype='<f4')

def inactive_border():
 # The native module's lower ring surrounds an open central envelope. Its
 # non-AA reflective surround must exist independently of the live pixels.
 outer=[[-48.26,-28.11],[48.36,-28.11],[48.36,28.13],[-48.26,28.13]];inner=[[-46.06,-25.91],[40.34,-25.91],[40.34,25.93],[-46.06,25.93]];rows=[]
 z=2.3403590741625
 for i in range(4):
  j=(i+1)%4;ps=[outer[i],outer[j],inner[j],inner[i]]
  for ix in[(0,1,2),(0,2,3)]:
   for k in ix:rows.append([*ps[k],z,0,0,1])
 return np.array(rows,dtype='<f4')

def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--before',type=pathlib.Path,required=True);ap.add_argument('--output',type=pathlib.Path,required=True);a=ap.parse_args();B,O=a.before,a.output;old=json.loads((B/'model.json').read_text());m=copy.deepcopy(old);plan=json.loads((B/'model-plan.json').read_text());raw=(B/'geometry.bin').read_bytes();assert SHA(raw)==old['artifacts']['geometry.bin'];assert SHA((B/'source.stp').read_bytes())=='19d0d37e4771eb76e0b922b6f39a329d82af4e2d68c67803099171d263f7808e';assert SHA((B/'model.json').read_bytes())=='1c60749daeab74942ce7902428a6ed82f7a059e7576a9087ec91f9857db2ed17'
 usb=next(p for p in m['parts']if p['name']=='usb-c-native-open-assembly');v,ranges,path=native_usb(B/'source.stp',np.array(m['sourceTransform']['matrixRows']));original=raw[usb['byteOffset']:usb['byteOffset']+usb['vertexCount']*24];assert v.tobytes()==original,'Pinned native tessellation must be byte-identical before material partition'
 polymer_faces=set(range(37,42))|set(range(70,77));metal=np.concatenate([v[r['start']:r['start']+r['count']]for r in ranges if r['face']not in polymer_faces]);polymer=np.concatenate([v[r['start']:r['start']+r['count']]for r in ranges if r['face']in polymer_faces]);assert len(metal)+len(polymer)==len(v)
 blob=bytearray(raw)
 def assign(part,array):
  part.update(byteOffset=len(blob),vertexCount=len(array),boundsMm=[array[:,:3].min(0).tolist(),array[:,:3].max(0).tolist()]);blob.extend(array.tobytes())
 assign(usb,metal);usb.update(color='#b3babd',material={'side':'double','roughness':.28,'metalness':.8});usb['notes']='Pinned native open faces retained exactly and rendered on both sides because source sheet orientations are inconsistent. Polymer faces37-41,70-76 form a separate native material partition; no mouth/block proxy or generic connector.'
 tongue={'name':'usb-c-native-tongue','role':'component','color':'#252b29','material':{'side':'double','roughness':.8,'metalness':0},'sourceFile':'source.stp','sourceAssemblyPath':path,'sourceFaceIndices':sorted(polymer_faces),'basis':'native-face-material-partition-visual-estimate','sourceIds':['official-cad'],'notes':'Exact native central tongue/back block geometry. Polymer interpretation/color is a visual estimate; source STEP has no material labels. Contacts are not invented.'};assign(tongue,polymer);m['parts'].append(tongue)
 seal={'name':'display-perimeter-seal','role':'component','color':'#7f8580','sourceIds':['official-cad','specs-mobile-1-png'],'basis':'estimated-bond-and-edge-seal-from-native-cover-and-seat','notes':'Estimated opaque adhesive/support fills native .15mm cover/seat gap plus .065524mm lateral cover/rim clearance. Under-cover OD103.12x62.74/r.8 and ID102.66x62.28 follow native bounds. Thin outer edge-seal OD103.251048x62.871048 follows native rim, fromZ2.901525 to3.670359. Corner radii .57/.865524 and hidden material are estimates; no exact adhesive/BOM claim.'};assign(seal,np.concatenate([ring(),ring((103.2510478,62.8710478,.8655239),(103.12,62.74,.8),2.9015252741625,3.6703590741625)]));m['parts'].append(seal)
 border={'name':'display-inactive-reflector','role':'component','color':'#d8d9cf','sourceIds':['official-cad','compatible-gdem0397-family-drawing','specs-mobile-1-png'],'basis':'native-module-OD-minus-qualified-family-AA-estimate','notes':'Opaque non-AA reflective carrier around live pixels, at the same estimated native lower-rim+.02 representation plane. Outer bounds[-48.26,-28.11,48.36,28.13] follow native lower module; inner AA[-46.06,-25.91,40.34,25.93] remains unchanged. Reflectance and actual internal layer thickness are unknown; no pixels are covered.'};assign(border,inactive_border());m['parts'].append(border)
 m['presentation']['defaultRotation']=[0,0,-math.pi/2];m['presentation']['defaultRotationBasis']={'sourceIds':['specs-mobile-1-png','sticky-hardware'],'notes':'Official portrait photos: native +Y edge controls on right, native +X larger lower margin points down. Local CAD and800x480 guest pixel order remain unchanged.'}
 next(g for g in m['presentation']['inspectionGroups']if g['id']=='front-display')['parts'] += [seal['name'],border['name']];next(g for g in m['presentation']['inspectionGroups']if g['id']=='pcba')['parts'].append(tongue['name'])
 # Keep all original stable parts and readonly connector-anchor frames exact.
 assert m['connectorAnchors']==old['connectorAnchors'];assert m['presentation']['screen']==old['presentation']['screen']
 plan['presentation']=copy.deepcopy(m['presentation']);plan.setdefault('postProcessing',[]).append({'generator':'tools/repair-seeed-sticky-20261206.py','inputModelSha256':SHA((B/'model.json').read_bytes()),'nativeUSBPolymerFaces':sorted(polymer_faces),'nativeGeometryUnchanged':True,'estimatedSealMm':{'outer':[103.12,62.74,.8],'inner':[102.66,62.28,.57],'z':[2.9703590741625,3.1203590741625]}})
 m['provenance'].setdefault('refinements',[]).append(plan['postProcessing'][-1]);m['limitations'].append('Native USB sheet orientation/material partition is visually repaired, not a connector compliance or mating calibration. The .15mm peripheral adhesive/support ring closes a source assembly gap; exact hidden adhesive/BOM is unknown. Default portrait pose rotates the complete assembly only, without framebuffer rotation.')
 O.mkdir(parents=True,exist_ok=True);(O/'geometry.bin').write_bytes(blob);write(O/'model-plan.json',plan)
 for n in['geometry.bin','model-plan.json']:m['artifacts'][n]=SHA((O/n).read_bytes())
 write(O/'model.json',m);write(O/'build-check.json',{'productId':m['id'],'modelSha256':SHA((O/'model.json').read_bytes()),'geometrySha256':SHA(blob),'originalGeometryPrefixSha256':SHA(raw),'nativeUSBPartitionVertices':{'metal':len(metal),'polymer':len(polymer),'total':len(v)},'originalNativeUSBTrianglesUnchanged':True,'allAnchorsUnchanged':True,'screenAndDisplayContactUnchanged':True,'sourceCADsha256':SHA((B/'source.stp').read_bytes()),'estimatedSealGapMm':.15,'historicalBuildCheckSha256':SHA((B/'build-check.json').read_bytes()),'limits':m['limitations'][-1:]})
 write(O/'change-plan.json',{'productId':m['id'],'files':[{'path':'web/platform/assets/'+m['id']+'/'+n,'beforeSha256':SHA((B/n).read_bytes()),'afterSha256':SHA((O/n).read_bytes())}for n in['model.json','model-plan.json','geometry.bin','build-check.json']],'originalUSBBytesSha256':SHA(original),'sourceFaceRanges':ranges,'estimates':['USB polymer material/color','seal material and inner corner radius'],'sourcesReusedWithOriginalTimestamps':True})
 print(json.dumps({'modelSha256':SHA((O/'model.json').read_bytes()),'geometryBytes':len(blob),'nativeUSBVertices':len(v),'polymerVertices':len(polymer)}))
if __name__=='__main__':main()
