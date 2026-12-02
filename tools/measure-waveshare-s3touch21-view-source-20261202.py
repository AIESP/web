#!/usr/bin/env python3
"""Measure flat/B viewing faces from each own STEP, distinct from outer rim and LCD back."""
import argparse,gzip,hashlib,importlib.util,json,tempfile
from pathlib import Path
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_EDGE,TopAbs_IN,TopAbs_ON
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface,BRepAdaptor_Curve
from OCP.BRepClass import BRepClass_FaceClassifier
from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Circle
from OCP.gp import gp_Pnt

def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();p=Path(__file__).with_name('build-waveshare-models.py');spec=importlib.util.spec_from_file_location('builder',p);builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder);rows=[]
 for mid,expected in [('waveshare-esp32-s3-touch-lcd-2-1','693e89b487689b599fce498873643320619de96533614ced3c5c9b84e6e39d4d'),('waveshare-esp32-s3-touch-lcd-2-1b','a25405ce295de71e392db1c4d9b62a5723a9f162ffba51bf50e4801e8a4f3fdb')]:
  folder=a.source_root/'web/platform/assets'/mid;mb=(folder/'model.json').read_bytes();assert sha(mb)==expected;m=json.loads(mb);part=next(p for p in m['parts']if p['name']=='native-cover-glass');assert part['sourceComponents']==[1];source=next(s for s in m['provenance']['sources']if s['id']=='official-cad');stored=(folder/source['file']).read_bytes();raw=gzip.decompress(stored);assert sha(raw)==source['sha256']and len(raw)==source['bytes'];faces=[]
  with tempfile.TemporaryDirectory(prefix='s3touch21-own-step-')as tmp:
   path=Path(tmp)/'source.step';path.write_bytes(raw);shapes=builder.topology(path);cover=shapes[1];bounds=builder.bounds(cover);ex=TopExp_Explorer(cover,TopAbs_FACE);index=0
   while ex.More():
    face=TopoDS.Face_s(ex.Current());s=BRepAdaptor_Surface(face)
    if s.GetType()==GeomAbs_Plane:
     plane=s.Plane();n=plane.Axis().Direction();z=plane.Location().Z()
     if abs(n.Z())>.999999:
      edges=TopExp_Explorer(face,TopAbs_EDGE);circles=[]
      while edges.More():
       c=BRepAdaptor_Curve(TopoDS.Edge_s(edges.Current()))
       if c.GetType()==GeomAbs_Circle:
        q=c.Circle();xyz=q.Location();circles.append({'radiusMm':q.Radius(),'centreMm':[xyz.X(),xyz.Y(),xyz.Z()]})
       edges.Next()
      state=BRepClass_FaceClassifier(face,gp_Pnt(0,0,z),1e-7).State();faces.append({'faceIndex':index,'zMm':z,'surfaceNormal':[n.X(),n.Y(),n.Z()],'faceOrientation':str(face.Orientation()),'centralPointState':str(state),'coversCentre':state in [TopAbs_IN,TopAbs_ON],'circleEdges':circles})
    ex.Next();index+=1
   candidates=[f for f in faces if f['coversCentre']and any(abs(c['centreMm'][0])+abs(c['centreMm'][1])<1e-5 and c['radiusMm']>20 for c in f['circleEdges'])];assert candidates;view=max(candidates,key=lambda f:f['zMm']);rim=float(bounds[1,2]);assert .04<rim-view['zMm']<.06;rows.append({'id':mid,'beforeModelSha256':expected,'sourceStoredSha256':sha(stored),'sourceOriginalSha256':sha(raw),'sourceOriginalBytes':len(raw),'sourceOriginalFetchedAt':source['fetchedAt'],'sourceArchive':source.get('archive'),'nativeTopologyCount':len(shapes),'sourceCoverComponent':1,'sourceCoverBoundsMm':bounds.tolist(),'horizontalPlanarFaces':faces,'actualCentralViewingFace':view,'rimMaxZmm':rim,'currentFbZmm':m['presentation']['screen']['positionMm'][2],'currentFbAboveActualViewMm':m['presentation']['screen']['positionMm'][2]-view['zMm'],'proposedVisualSeparationEstimateMm':.008,'proposedFbZmm':view['zMm']+.008,'retainedCircleAaSizeMm':m['presentation']['screen']['sizeMm'],'notOpticalRefractionOrPhysicalPixelCalibration':True})
 result={'toolSha256':sha(Path(__file__).read_bytes()),'topologyHelperSha256':sha(p.read_bytes()),'eachModelUsesOwnCadNoNearestSkuBorrowing':True,'sourceGeometryUnmodified':True,'products':rows};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps([{'id':r['id'],'viewZ':r['actualCentralViewingFace']['zMm'],'rimZ':r['rimMaxZmm'],'beforeFbZ':r['currentFbZmm'],'proposed':r['proposedFbZmm']}for r in rows]))
if __name__=='__main__':main()
