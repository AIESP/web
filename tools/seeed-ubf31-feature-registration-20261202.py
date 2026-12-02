#!/usr/bin/env python3
"""Read actual native USB locating features; never align unrelated library origins."""
import pathlib,argparse,json,hashlib,importlib.util,numpy as np
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_WIRE
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
ap=argparse.ArgumentParser();ap.add_argument('--factory-step',type=pathlib.Path,required=True);ap.add_argument('--beagle-step',type=pathlib.Path,required=True);ap.add_argument('--module-pcb',type=pathlib.Path,required=True);ap.add_argument('--pcb-parser',type=pathlib.Path,required=True);ap.add_argument('--output',type=pathlib.Path,required=True);a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(a.factory_step)=='870ad45c7af5d92324cec4c6ae65fbf86e3b049d5a97ab9ffd9039ebd73455dd';assert sha(a.beagle_step)=='5be29efb1f8671d68d44afd1f867d0e852adef74427831f6a33bf78479834cb2';assert sha(a.module_pcb)=='8dbb121f13eef95779ef6717b0cf16e4be7b45eefc3934caef13136b9093a930'
def bbox(s):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);return np.array(b.Get())
def load(path,wanted):
 doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));reader=STEPCAFControl_Reader();reader.SetNameMode(True);assert reader.ReadFile(str(path))==1;assert reader.Transfer(doc);st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);found={k:[]for k in wanted}
 def name(l):
  n=TDataStd_Name();return n.Get().ToExtString()if l.FindAttribute(TDataStd_Name.GetID_s(),n)else''
 def walk(l,loc,path):
  ref=TDF_Label();isref=st.GetReferredShape_s(l,ref);src=ref if isref else l;loc=loc.Multiplied(st.GetLocation_s(l))if isref else loc;sn=name(src);ln=name(l);path=path+[{'instance':ln,'source':sn}]
  for key,(test,placed)in wanted.items():
   if test(ln,sn):found[key].append((st.GetShape_s(src).Moved(loc)if placed else st.GetShape_s(src),path))
  children=TDF_LabelSequence();st.GetComponents_s(src,children)
  for i in range(1,children.Length()+1):walk(children.Value(i),loc,path)
 for i in range(1,roots.Length()+1):walk(roots.Value(i),TopLoc_Location(),[])
 assert all(len(v)==1 for v in found.values()),{k:len(v)for k,v in found.items()};return{k:v[0]for k,v in found.items()}
def posts(s,vertical,plane):
 ex=TopExp_Explorer(s,TopAbs_FACE);rows=[];fi=0
 while ex.More():
  f=TopoDS.Face_s(ex.Current());ad=BRepAdaptor_Surface(f,True)
  if ad.GetType()==GeomAbs_Cylinder:
   c=ad.Cylinder();d=c.Axis().Direction();v=[d.X(),d.Y(),d.Z()];p=c.Location()
   if abs(c.Radius()-.25)<1e-7 and abs(v[vertical])>.99 and bbox(f)[vertical]<plane-.1 and bbox(f)[vertical+3]<=plane+1e-6:rows.append({'face':fi,'radiusMm':c.Radius(),'axisPointMm':[p.X(),p.Y(),p.Z()],'axisDirection':v,'boundsMm':bbox(f).tolist()})
  fi+=1;ex.Next()
 groups={}
 for row in rows:
  key=tuple(round(row['axisPointMm'][i],5)for i in range(3)if i!=vertical);groups.setdefault(key,[]).append(row)
 merged=[]
 for group in groups.values():
  first=dict(group[0]);first['sourceFaces']=[q['face']for q in group];boxes=np.array([q['boundsMm']for q in group]);first['boundsMm']=np.r_[boxes[:,:3].min(0),boxes[:,3:].max(0)].tolist();merged.append(first)
 assert len(merged)==2,rows;return merged
def frontWires(s,axis,value):
 ex=TopExp_Explorer(s,TopAbs_FACE);fi=0;rows=[]
 while ex.More():
  f=TopoDS.Face_s(ex.Current());b=bbox(f)
  if abs(b[axis]-value)<1e-6 and abs(b[axis+3]-value)<1e-6:
   wx=TopExp_Explorer(f,TopAbs_WIRE);w=[]
   while wx.More():w.append(bbox(wx.Current()).tolist());wx.Next()
   rows.append({'face':fi,'boundsMm':b.tolist(),'wiresMm':w})
  fi+=1;ex.Next()
 return rows
factory=load(a.factory_step,{'usb':(lambda l,s:s=='USB TYPE C PORT',True),'pcb':(lambda l,s:s=='SOLID',True)});beagle=load(a.beagle_step,{'usb':(lambda l,s:l=='J14'and s=='USB2_0_TYPE_C',False)});fs,fp=factory['usb'];bs,bp=beagle['usb'];pcbtop=float(bbox(factory['pcb'][0])[4]);fpost=posts(fs,1,pcbtop);bpost=posts(bs,2,0);np_x=float(np.mean([p['axisPointMm'][0]for p in fpost]));np_z=float(np.mean([p['axisPointMm'][2]for p in fpost]));R=np.array([[-1,0,0],[0,0,1],[0,1,0]],float)
spec=importlib.util.spec_from_file_location('pcb',a.pcb_parser);parser=importlib.util.module_from_spec(spec);spec.loader.exec_module(parser);tree=parser.parse(a.module_pcb.read_text());props=lambda f:{x[1]:x[2]for x in parser.elems(f,'property')};usb=next(f for f in parser.elems(tree,'footprint')if props(f).get('Reference')=='USB0');assert props(usb)['Value']=='UBF31-0171';np_pads=[p for p in parser.elems(usb,'pad')if p[2]=='np_thru_hole'];assert len(np_pads)==2;pads=[{'id':p[1],'atMm':list(map(float,parser.one(p,'at')[:2])),'drillMm':float(parser.one(p,'drill')[0])}for p in np_pads];canonicalNP=np.array([p['atMm']for p in pads]);assert np.allclose(np.sort(canonicalNP[:,1]),[-2.89,2.89]);targetX=float(np.mean(canonicalNP[:,0]));T=np.array([np_x+targetX,-np_z,-pcbtop]);fb=bbox(fs);corners=np.array([[fb[i],fb[1+j],fb[2+k]]for i in[0,3]for j in[0,3]for k in[0,3]])@R.T+T;fw=frontWires(fs,0,fb[3]);assert len(fw)==1 and len(fw[0]['wiresMm'])==2;wires=[]
for b in fw[0]['wiresMm']:
 b=np.array(b);cs=np.array([[b[i],b[1+j],b[2+k]]for i in[0,3]for j in[0,3]for k in[0,3]])@R.T+T;wires.append([cs.min(0).tolist(),cs.max(0).tolist()])
wires.sort(key=lambda b:(b[1][1]-b[0][1])*(b[1][2]-b[0][2]),reverse=True);outer,inner=map(np.array,wires);bfront=frontWires(bs,0,float(bbox(bs)[0]));assert len(bfront)==1 and len(bfront[0]['wiresMm'])==2;bp_x=float(np.mean([p['axisPointMm'][0]for p in bpost]));dx=targetX-bp_x;bodybottom=float(min(w[2]for w in bfront[0]['wiresMm']));dz=float(outer[0,2])-bodybottom;delta=[dx,0,dz];registeredposts=[(R @ np.array(p['axisPointMm'])+T).tolist()for p in fpost];assert np.allclose([p[0]for p in registeredposts],[-1.1,-1.1],atol=1e-8);assert np.allclose(np.sort([p[1]for p in registeredposts]),[-2.89,2.89],atol=1e-8);bb=bbox(bs);shifted=bb+np.tile(delta,2);assert np.allclose(shifted,np.r_[corners.min(0),corners.max(0)],atol=1e-6)
result={'schemaVersion':1,'factoryCADsha256':sha(a.factory_step),'beagleCADsha256':sha(a.beagle_step),'modulePCBsha256':sha(a.module_pcb),'factoryUSBPath':fp,'beagleUSBPath':bp,'factoryPCBPath':factory['pcb'][1],'factoryPCBboundsMm':bbox(factory['pcb'][0]).tolist(),'factoryUSBboundsMm':fb.tolist(),'factoryStandardBoardProtrusionMm':float(fb[3]-bbox(factory['pcb'][0])[3]),'factoryNPPosts':fpost,'beagleNPPosts':bpost,'PlusUSB0NPHoles':pads,'factoryToCanonicalMatrixRows':np.c_[R,T].tolist()+[[0,0,0,1]],'canonicalUSBboundsMm':[corners.min(0).tolist(),corners.max(0).tolist()],'canonicalNPPostsMm':registeredposts,'canonicalFrontOuterBoundsMm':outer.tolist(),'canonicalFrontInnerBoundsMm':inner.tolist(),'canonicalMouthMm':((inner[0]+inner[1])/2).tolist(),'actualInnerOpeningMm':(inner[1]-inner[0])[1:].tolist(),'sourceBeagleToPlusFootprintOffsetMm':delta,'boundingBoxAgreementAfterFeatureRegistrationMm':(shifted-np.r_[corners.min(0),corners.max(0)]).tolist(),'seriesDatasheetUSBProtrusionMm':1.8,'seriesDatasheetToleranceMm':.1,'PlusOwnPCBFeatureRegisteredProtrusionMm':1.5084,'limits':['Only locating-post X/width and actual factory board seating plane establish component frame; unrelated CAD library origins are not equated. Beagle sameMPN mesh retained; all-surface exact equality is not claimed by bounds agreement.','Manufacturer standard factory CAD protrudes1.526981mm while new family datasheet says1.80+/-0.10mm. PlusV1.1 PCB feature-fit gives1.5084mm. Published-version conflict retained; do not move posts away from holes to force generic table size.','Plus host module bottom remains prior1.0mm estimate; this is localcomponentregistration, not exacthoststack/mating or finishedwhole-product certification.']};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'sourceBeagleToPlusFootprintOffsetMm':delta,'opening':result['actualInnerOpeningMm'],'mouth':result['canonicalMouthMm'],'factoryProtrusion':result['factoryStandardBoardProtrusionMm']}))
