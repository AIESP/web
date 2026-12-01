#!/usr/bin/env python3
"""Extract manufacturer STEP color/name hints in stable solid/shell/face order."""
def read_step_styles(path):
 """Native STEP names/sRGB display colors, in load_parts' stable topology order.
 Colors are manufacturer CAD display hints, not measured optical properties.
 """
 from OCP.STEPCAFControl import STEPCAFControl_Reader
 from OCP.TDocStd import TDocStd_Document
 from OCP.TCollection import TCollection_ExtendedString
 from OCP.XCAFDoc import XCAFDoc_DocumentTool,XCAFDoc_ColorSurf,XCAFDoc_ColorGen
 from OCP.TDF import TDF_Label
 from OCP.TDataStd import TDataStd_Name
 from OCP.Quantity import Quantity_Color,Quantity_TOC_sRGB
 from OCP.TopExp import TopExp_Explorer
 from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
 from OCP.IFSelect import IFSelect_RetDone
 from OCP.BRepBndLib import BRepBndLib
 from OCP.Bnd import Bnd_Box
 doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));reader=STEPCAFControl_Reader();reader.SetColorMode(True);reader.SetNameMode(True)
 assert reader.ReadFile(str(path))==IFSelect_RetDone and reader.Transfer(doc),'XCAF STEP transfer failed'
 st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());ct=XCAFDoc_DocumentTool.ColorTool_s(doc.Main());root=reader.Reader().OneShape();result=[]
 for kind,avoid,label in [(TopAbs_SOLID,None,'solid'),(TopAbs_SHELL,TopAbs_SOLID,'open-shell'),(TopAbs_FACE,TopAbs_SHELL,'standalone-face')]:
  explorer=TopExp_Explorer(root,kind) if avoid is None else TopExp_Explorer(root,kind,avoid)
  while explorer.More():
   shape=explorer.Current();color=Quantity_Color();found=ct.GetInstanceColor(shape,XCAFDoc_ColorSurf,color)or ct.GetColor(shape,XCAFDoc_ColorSurf,color)or ct.GetColor(shape,XCAFDoc_ColorGen,color);source_label=TDF_Label();name=TDataStd_Name();has_name=st.Search(shape,source_label,True,True,True)and source_label.FindAttribute(TDataStd_Name.GetID_s(),name)
   box=Bnd_Box();BRepBndLib.AddOptimal_s(shape,box,False,False);bounds=tuple([box.CornerMin().X(),box.CornerMin().Y(),box.CornerMin().Z(),box.CornerMax().X(),box.CornerMax().Y(),box.CornerMax().Z()])
   rgb=list(color.Values(Quantity_TOC_sRGB))if found else None
   result.append({'index':len(result),'stepTopology':label,'sourceName':name.Get().ToExtString()if has_name else None,'sourceColorSrgb':rgb,'color':'#'+''.join(f'{round(max(0,min(1,c))*255):02x}'for c in rgb)if rgb else None,'exactBoundsMm':[list(bounds[:3]),list(bounds[3:])]});explorer.Next()
 return result

if __name__=='__main__':
 import argparse,json
 from pathlib import Path
 ap=argparse.ArgumentParser();ap.add_argument('source',type=Path);ap.add_argument('output',type=Path);a=ap.parse_args();a.output.write_text(json.dumps(read_step_styles(a.source),indent=2)+'\n')
