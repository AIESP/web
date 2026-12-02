#!/usr/bin/env python3
"""Audit ordinaryS3 shield reference only; do not transplant its lower frame within the board height range into Plus."""
import argparse,pathlib,hashlib,json
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
ap=argparse.ArgumentParser();ap.add_argument('--step',type=pathlib.Path,required=True);ap.add_argument('--output',type=pathlib.Path,required=True);a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(a.step)=='870ad45c7af5d92324cec4c6ae65fbf86e3b049d5a97ab9ffd9039ebd73455dd';d=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));r=STEPCAFControl_Reader();r.SetNameMode(True);assert r.ReadFile(str(a.step))==1;assert r.Transfer(d);st=XCAFDoc_DocumentTool.ShapeTool_s(d.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);rows=[];boards=[]
def name(l):
 n=TDataStd_Name();return n.Get().ToExtString()if l.FindAttribute(TDataStd_Name.GetID_s(),n)else''
def walk(l,path):
 ref=TDF_Label();src=ref if st.GetReferredShape_s(l,ref)else l;nm=name(src);path=path+[nm];seq=TDF_LabelSequence();st.GetComponents_s(src,seq)
 if nm=='Shield' or seq.Length()==0:
  b=Bnd_Box();BRepBndLib.AddOptimal_s(st.GetShape_s(src),b,False,False);v=list(b.Get());dimensions=[v[i+3]-v[i]for i in range(3)];record={'path':path,'nativeBoundsMm':v,'nativeDimensionsMm':dimensions}
  if nm=='Shield':rows.append(record)
  if abs(dimensions[0]-20.955)<1e-3 and abs(dimensions[1]-1.25)<1e-3 and abs(dimensions[2]-17.78)<1e-3:boards.append(record)
 for i in range(1,seq.Length()+1):walk(seq.Value(i),path)
for i in range(1,roots.Length()+1):walk(roots.Value(i),[])
assert len(rows)==1 and len(boards)==1;v=rows[0]['nativeBoundsMm'];pcbTop=boards[0]['nativeBoundsMm'][4];report={'schemaVersion':1,'toolSha256':sha(pathlib.Path(__file__)),'stepSHA256':sha(a.step),'reference':rows[0],'ordinaryPCBReference':boards[0],'ordinaryPCBtopNativeYmm':pcbTop,'shieldTopAboveOrdinaryPCBmm':v[4]-pcbTop,'shieldLowerExtentBelowOrdinaryPCBtopMm':pcbTop-v[1],'plusExactCapIdentityNotEstablished':True,'geometryNotTransplanted':True,'limits':'Only an independent family-scale height reference: ordinaryS3nativecap top2mm above itsPCB. Its complete2.7mm part extends.7mm below thatPCBtop and identity/supplier/registration for Plus is not proven. Do not import/trim it as an exactPlusCAD package; sameSKU photo establishes Plus XY exterior, and height/profile remain visual estimates.'};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'topAbovePCBmm':report['shieldTopAboveOrdinaryPCBmm'],'lowerExtentBelowPCBmm':report['shieldLowerExtentBelowOrdinaryPCBtopMm'],'transplanted':False}))
