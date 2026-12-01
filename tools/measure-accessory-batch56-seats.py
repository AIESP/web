#!/usr/bin/env python3
"""Recheck only related K026 STEP seat centers; not target insert engineering."""
from pathlib import Path
import json,hashlib,importlib.metadata
import cadquery as cq
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 folder=ROOT/'web/platform/assets/m5stack-base26-proto-k026b';path=folder/'related-Base26_Main.stp';plan=json.load(open(folder/'model-plan.json'));source=next(s for s in plan['provenance']['sources']if s['id']=='related-base26-stp');assert sha(path)==source['sha256'];shape=cq.importers.importStep(str(path)).val();seats=set()
 for f in shape.Faces():
  if f.geomType()!='CYLINDER':continue
  c=f._geomAdaptor().Cylinder();p=c.Location();b=f.BoundingBox()
  if abs(abs(p.X())-16)<.001 and abs(p.Y())<.001 and abs(c.Radius()-1.25)<.001 and abs(b.zmin-.2)<.001 and abs(b.zmax-3)<.001:seats.add(tuple(round(v,6)for v in [p.X(),p.Y(),c.Radius(),b.zmin,b.zmax]))
 assert sorted(seats)==[(-16.,0.,1.25,.2,3.),(16.,0.,1.25,.2,3.)]
 endfaces=[]
 for r in plan['geometryRecipes']:
  if not r['id'].startswith('installed-brass-insert-'):continue
  g=r['geometry'];assert any(abs(g['centerMm'][0]-row[0])<1e-6 and abs(g['centerMm'][1]-row[1])<1e-6 for row in seats);endfaces.append({'id':r['id'],'centerMm':g['centerMm'],'outerRadiusMm':g['radiusMm'],'depthMm':g['heightMm'],'basis':'Ownphoto4/103 visibleface estimate only; relatedCAD checks seatcentering, not manufacturerbrassinsertgeometry or actualtargetrevision/fit.'})
 assert len(endfaces)==4
 report={'schemaVersion':'1','sku':'K026-B','relatedSourceSku':'K026','source':source,'planSha256':sha(folder/'model-plan.json'),'measurementScriptSha256':sha(__file__),'relatedStepSeatsXyRadiusMinZMaxZMm':sorted(seats),'twoInstalledInsertsFourVisibleEndfaces':endfaces,'hiddenBarrelThread':'UNKNOWN; no invented barrel/thread/certified mating','versions':{p:importlib.metadata.version(p)for p in ['cadquery','cadquery-ocp']},'status':'limited source seat measurement passed; unmodified originalnativeSTL preserved'};out=ROOT/'docs/platform/evidence/accessory-batch56-source-stage/related-cad-seat-measurement.json';out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'relatedSeats':len(seats),'sourceSupportedEndfaces':len(endfaces),'status':'passed'}))
if __name__=='__main__':main()
