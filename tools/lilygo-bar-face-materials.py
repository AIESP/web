#!/usr/bin/env python3
"""Inspect actual manufacturer per-face CAD colour hints for multipart carriers."""
import argparse,json,hashlib
from pathlib import Path
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool,XCAFDoc_ColorSurf,XCAFDoc_ColorGen
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.Quantity import Quantity_Color,Quantity_TOC_sRGB
from OCP.IFSelect import IFSelect_RetDone
from OCP.TopoDS import TopoDS
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='cb949ae0e6f94110d19e0ee639a9be9fa79263ba3db514c61191678d02861ad2';doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));reader=STEPCAFControl_Reader();reader.SetColorMode(True);reader.SetNameMode(True);assert reader.ReadFile(str(a.step))==IFSelect_RetDone and reader.Transfer(doc);ct=XCAFDoc_DocumentTool.ColorTool_s(doc.Main());root=reader.Reader().OneShape();parts=[]
for typ,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 e=TopExp_Explorer(root,typ)if avoid is None else TopExp_Explorer(root,typ,avoid)
 while e.More():parts.append(e.Current());e.Next()
assert len(parts)==1792;rows=[]
for i in[1,78,92,106,120,121,122,123,124,243,299,300,338,352,974]:
 e=TopExp_Explorer(parts[i],TopAbs_FACE);j=0;colors=[]
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());c=Quantity_Color();found=ct.GetInstanceColor(f,XCAFDoc_ColorSurf,c)or ct.GetColor(f,XCAFDoc_ColorSurf,c)or ct.GetColor(f,XCAFDoc_ColorGen,c);rgb=list(c.Values(Quantity_TOC_sRGB))if found else None;colors.append({'face':j,'sourceSrgb':rgb,'color':'#'+''.join(f'{round(max(0,min(1,v))*255):02x}'for v in rgb)if rgb else None});e.Next();j+=1
 rows.append({'nativeComponent':i,'faceCount':j,'facesWithOwnColorHint':sum(x['color']is not None for x in colors),'faces':colors})
(a.evidence_root/'native-face-material-hints.json').write_text(json.dumps({'sourceId':'bar-stage22-native-cad','perFaceCadColorsAreAppearanceHintsNotMetallurgyOrCurrentProductionProof':True,'records':rows},indent=2)+'\n');print([(x['nativeComponent'],x['faceCount'],x['facesWithOwnColorHint'],sorted(set(q['color']for q in x['faces']if q['color'])))for x in rows])
