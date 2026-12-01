#!/usr/bin/env python3
"""Draft XIAO7.5's stand-covered USB from official case CAD and C3 PCB.

Requires numpy and cadquery-ocp 7.8.1.1. Supply the official C3 V1.3 KiCad ZIP;
no network or central material writes occur. Native PCB dimensions are preserved.
Kit board revision, package heights, Z seating and mating geometry remain estimates.
Only the separate incremental plan is updated; the frozen first46 are untouched.
"""
import argparse,copy,hashlib,importlib.util,json,math,pathlib,zipfile
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_WIRE,TopAbs_VERTEX
from OCP.TopoDS import TopoDS
from OCP.BRep import BRep_Tool
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box

def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def run():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--kicad-zip',type=pathlib.Path,required=True);a=ap.parse_args();e=a.evidence;pid='seeed-xiao-epaper-75';d=a.source_root/'web/platform/assets'/pid;m=read(d/'model.json');sourceplan=read(d/'model-plan.json');M=np.array(sourceplan['matrixRows']);receipt=read(e/'xiao75-c3-kicad-receipt.json');assert sha(a.kicad_zip)==receipt['sha256']
 spec=importlib.util.spec_from_file_location('seeed_pcb',pathlib.Path(__file__).with_name('derive-seeed-pcb-plans.py'));pcb=importlib.util.module_from_spec(spec);spec.loader.exec_module(pcb)
 with zipfile.ZipFile(a.kicad_zip) as z:
  member=next(x for x in z.namelist() if x.endswith('.kicad_pcb'));data=z.read(member)
 tree=pcb.parse(data.decode());thickness=float(next(x[1] for x in pcb.one(tree,'general') if x[0]=='thickness'));curves=[]
 for edge in tree[1:]:
  if not isinstance(edge,list) or not edge or pcb.one(edge,'layer')!=['Edge.Cuts']:continue
  if edge[0]=='gr_line':curves.append([pcb.xy(edge,'start'),pcb.xy(edge,'end')])
  elif edge[0]=='gr_arc':curves.append(pcb.arc_points(edge))
 # The published PCB has multiple closed Edge.Cuts loops. The old single-loop
 # helper selects a tiny internal loop; choose the largest closed loop by area.
 loops=[];gaps=[]
 while curves:
  chain=curves.pop(0)
  while np.linalg.norm(chain[-1]-chain[0])>.005:
   gap,i,index=min((np.linalg.norm(chain[-1]-p[j]),i,j) for i,p in enumerate(curves) for j in (0,-1));assert gap<=.005,('open Edge.Cuts',float(gap));points=curves.pop(i);chain.extend((points if index==0 else points[::-1])[1:]);gaps.append(float(gap))
  gaps.append(float(np.linalg.norm(chain[-1]-chain[0])));poly=np.array(chain[:-1]);area=abs(float(np.sum(poly[:,0]*np.roll(poly[:,1],-1)-poly[:,1]*np.roll(poly[:,0],-1))/2));loops.append((area,poly))
 loops.sort(key=lambda x:x[0],reverse=True);poly=loops[0][1];origin=(poly.min(0)+poly.max(0))/2;size=poly.max(0)-poly.min(0);fps={}
 for f in pcb.elems(tree,'footprint'):
  props={q[1]:q[2] for q in pcb.elems(f,'property')};ref=props.get('Reference')
  if ref in ['USB0','BOOT0','RST0']:
   points=np.array(pcb.graphics_points(f,'F.SilkS'));fps[ref]={'atMm':list(map(float,pcb.one(f,'at'))),'value':props.get('Value'),'footprint':f[1],'silkBoundsMm':[points.min(0).tolist(),points.max(0).tolist()]}
 assert set(fps)=={'USB0','BOOT0','RST0'}
 # Independent source CAD rear-face wires constrain XY without image scaling.
 reader=STEPControl_Reader();assert reader.ReadFile(str(d/'back_board.stp'))==1;reader.TransferRoots();root=reader.OneShape()
 def bounds(shape):
  b=Bnd_Box();BRepBndLib.AddOptimal_s(shape,b,False,False);q=b.Get();v=np.array([[x,y,z,1] for x in (q[0],q[3]) for y in (q[1],q[4]) for z in (q[2],q[5])]).dot(M.T);return [v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]
 wires=[];ex=TopExp_Explorer(root,TopAbs_FACE);faceindex=0
 while ex.More():
  face=ex.Current();b=bounds(face)
  if abs(b[1][2]-b[0][2])<1e-6 and abs(b[0][2]+7.125)<1e-6:
   wx=TopExp_Explorer(face,TopAbs_WIRE)
   while wx.More():wires.append({'faceIndex':faceindex,'boundsMm':bounds(wx.Current())});wx.Next()
  faceindex+=1;ex.Next()
 slots=[v for v in wires if abs(v['boundsMm'][0][0]+68.15)<1e-5 and abs(v['boundsMm'][1][0]+60.85)<1e-5];assert len(slots)==2;slots.sort(key=lambda v:v['boundsMm'][0][1]);centers=[(np.array(v['boundsMm'][0])+v['boundsMm'][1])/2 for v in slots];case_mid=np.mean(centers,axis=0);board_button_mid=np.mean([fps[k]['atMm'][:2] for k in ['BOOT0','RST0']],axis=0)
 # Source artwork XY -> assembled XY reflects X; the physical component face
 # points toward root -Z. No scaling is used. Z seating is explicitly estimated.
 translation=np.array([case_mid[0]+board_button_mid[0],case_mid[1]-board_button_mid[1]]);mapxy=lambda p:np.array([-p[0],p[1]])+translation
 residual=[]
 for k,c in zip(['BOOT0','RST0'],centers):
  actual=mapxy(fps[k]['atMm']);delta=actual-c[:2];residual.append({'reference':k,'actualCenterMm':actual.tolist(),'caseFlexWindowCenterMm':c.tolist(),'residualXYMm':delta.tolist(),'note':'Source button spacing8.89mm and case-window spacing8mm differ; revision/tolerance unresolved. No scale or warp.'})
 notch=[];ex=TopExp_Explorer(root,TopAbs_VERTEX)
 while ex.More():
  p=BRep_Tool.Pnt_s(TopoDS.Vertex_s(ex.Current()));v=M.dot([p.X(),p.Y(),p.Z(),1])[:3]
  if abs(v[2]+7.125)<1e-6 and v[0]<-75 and -52<v[1]<-38:notch.append(v)
  ex.Next()
 notch=np.unique(np.round(notch,6),axis=0).tolist();assert any(abs(p[0]+76.8)<1e-5 for p in notch)
 common_sources=['xiao75-usb-guide','xiao-esp32c3-v13-kicad','archive-back_board-stp'];derived=copy.deepcopy(m['derivedParts']);mapped=np.array([mapxy(p) for p in poly]);center=(mapped.min(0)+mapped.max(0))/2;outline=(mapped-center).tolist();front_z=-4.7;board_z=front_z+thickness/2;board_id='xiao-c3-source-outline-unknown';usb_id='xiao-c3-usb-visual';button_ids=[]
 derived=[p for p in derived if p['id'] not in [board_id,usb_id,'xiao-c3-boot-preview','xiao-c3-rst-preview']]
 derived.append({'id':board_id,'kind':'pcb-placeholder','color':'#4c6256','geometry':{'shape':'polygon','sizeMm':[float(size[0]),float(size[1]),thickness],'centerMm':[float(center[0]),float(center[1]),board_z],'outlineMm':outline,'holesMm':[(np.array([mapxy(p) for p in loop])-center).tolist() for _,loop in loops[1:]],'labelSide':'back','labelSizeMm':[8,2]},'basis':'official-C3-V1.3-outline-on-case-registration-estimate','sourceIds':common_sources,'notes':'Official C3 V1.3 PCB Edge.Cuts and 1.6mm thickness preserved. Kit revision unspecified. Component layout, copper, Z seating and underside adapter are UNKNOWN; no exact-version or pin map claim.'})
 # USB source F.SilkS envelope at180deg has native X maximum160.4866.
 f=fps['USB0'];at=f['atMm'];assert at[2]==180;lo,hi=np.array(f['silkBoundsMm']);mouth_native=np.array([at[0]-lo[0],at[1]-(lo[1]+hi[1])/2]);mouth=mapxy(mouth_native);usb_depth=float(hi[0]-lo[0]);usb_z=front_z-1.6
 derived.append({'id':usb_id,'kind':'connector-visual','connectorType':'USB-C','housingVariant':'recessed','allowConnections':False,'geometry':{'centerMm':[float(mouth[0]),float(mouth[1]),usb_z],'rotation':[0,-math.pi/2,math.pi/2],'depthMm':usb_depth},'basis':'source-footprint-XY-with-estimated-standard-USB-shell-and-Z','sourceIds':common_sources,'notes':'Outward root-X, mouth under the folded rear stand. Native footprint envelope9x7.35mm gives XY/depth; generic sleeve width8.9mm and height3.2mm are visual estimates. No contacts/pin1/mating dimensions certified. Access requires lifting the real stand; no parts are hidden by this model.'})
 for ref in ['BOOT0','RST0']:
  xy=mapxy(fps[ref]['atMm']);partid='xiao-c3-'+ref[:-1].lower()+'-preview';button_ids.append(partid);derived.append({'id':partid,'kind':'box','color':'#353b39','geometry':{'sizeMm':[2.6,3,1.4],'centerMm':[float(xy[0]),float(xy[1]),front_z-.7]},'basis':'source-footprint-XY-with-height-estimate','sourceIds':common_sources,'notes':'Noninteractive package envelope beneath the source molded flex button.3x2.6mm source silk envelope preserved at90deg;1.4mm height is an explicit estimate. No GPIO/reset binding.'})
 m['derivedParts']=derived;m['connectorAnchors']=[{'id':'usb','type':'USB-C','parentPart':usb_id,'positionMm':[0,0,0],'normal':[0,0,1],'tangent':[1,0,0],'sourceIds':common_sources,'allowConnections':False,'basis':'official-case-and-C3-footprint-registered-estimate','notes':'Root outward-X. Hidden by native folded stand; actual official photo demonstrates lifted stand access. Kit revision, vertical seating, exact lip and mechanical insertion remain unverified.'}]
 m['presentation']['inspectionGroups']=[v for v in m['presentation']['inspectionGroups'] if v['id']!='pcba'];m['presentation']['inspectionGroups'].append({'id':'pcba','parts':['pcb-unknown',board_id,usb_id]+button_ids,'offsetMm':[0,0,14],'sourceIds':common_sources,'notes':'Unknown adapter, C3 outline and connector/button previews move together. This disassembly offset is a viewer convention, not a real hinged deployed pose.'})
 photos=read(e/'xiao75-extra-source-receipts.json');sources=[]
 for v in photos+[receipt]:
  v=copy.deepcopy(v);v.pop('file',None);v.pop('members',None);v.pop('retention',None);v['kind']='official-reference-photo' if v['id']!='xiao-esp32c3-v13-kicad' else 'official-pcb-mechanical-reference';sources.append(v)
 m['provenance']['sources']=[v for v in m['provenance']['sources'] if v['id'] not in [x['id'] for x in sources]]+sources
 limitations=['Official C3 V1.3 is a mechanical reference; exact kit revision is unspecified. Two source button centers differ from case flex-window centers by0.445mm; the board is not scaled to force agreement.','USB shell height3.2mm, button height1.4mm and board frontZ=-4.7mm are explicit estimates constrained by the cover and folded stand. They do not certify manufacturing clearance, mating depth, electrical pins or cable insertion.','Official 205.jpg shows the USB under the lifted rear stand. Native folded stand remains in the assembled preview. No fixed camera, hidden shell or invented deployed stand pose is used to make it appear accessible.','The actual framebuffer remains seated in its source CAD aperture. Its active dimensions remain aperture-derived rather than independently panel-certified.','Published source GIF/JPEG required tolerant Pillow decoding of truncated trailers for visual review; raw bytes/hashes remain unchanged. No metric photo overlay is claimed.']
 m['limitations']+=limitations;dest=e/'payload/web/platform/assets'/pid;write(dest/'model.json',m)
 changes={'productId':pid,'files':[{'path':'web/platform/assets/'+pid+'/model.json','beforeSha256':sha(d/'model.json'),'afterSha256':sha(dest/'model.json')}],'status':'draft-case-and-C3-mechanics-with-explicit-version-and-Z-estimates'};mapping={'productId':pid,'portId':'usb','modelAnchorId':'usb','sourceIds':common_sources,'notes':'USB is under the folded rear stand. Official case + independent C3 PCB estimate; normal root-X. Physical stand must be lifted; exact revision/Z and insertion unverified.'};cp=read(e/'incremental-change-plan.json');cp['files']=[v for v in cp['files'] if v['productId']!=pid]+[changes];cp['interfaceMappings']=[v for v in cp['interfaceMappings'] if v['productId']!=pid]+[mapping];write(e/'incremental-change-plan.json',cp);write(e/'xiao75-change-plan.json',{'schemaVersion':1,'frozenBaseCommit':'e8d116c6','files':[changes],'interfaceMappings':[mapping]})
 inv=read(e/'inventory.json');row=next(v for v in inv['items'] if v['id']==pid);row.update(modelAnchors=m['connectorAnchors'],physicalPorts=[{'physicalId':'usb','type':'USB-C','anchorId':'usb','status':'draft-under-folded-stand-with-version-Z-estimates'}],queueStatus='payload-generated-case-C3-registration-draft');row['connectorCoverage']={'status':'draft-USB-source-identity-established','reason':'USB source identity, root-X direction and under-stand access supported. Exact kit revision/Z/lip and internal connectors still incomplete.'};write(e/'inventory.json',inv)
 write(e/'xiao75-usb-registration.json',{'schemaVersion':1,'productId':pid,'sourceZipSha256':sha(a.kicad_zip),'pcbMember':member,'pcbSha256':hashlib.sha256(data).hexdigest(),'caseSha256':sha(d/'back_board.stp'),'caseMatrixRows':M.tolist(),'sourcePcbOutlineBoundsMm':[poly.min(0).tolist(),poly.max(0).tolist()],'sourcePcbThicknessMm':thickness,'closedEdgeCutsLoops':len(loops),'largestLoopAreaMm2':loops[0][0],'edgeCutsMaxJoinGapMm':max(gaps),'footprints':fps,'rearFaceWires':wires,'notchRearFaceVerticesMm':notch,'registration':{'scale':1,'xyMapping':'rootX=-sourceX+tx;rootY=sourceY+ty','translationXYMm':translation.tolist(),'buttonResiduals':residual,'frontZMmEstimate':front_z,'moduleCenterZMmEstimate':board_z,'USBMouthMm':[float(mouth[0]),float(mouth[1]),usb_z],'USBOutwardNormal':[-1,0,0],'USBBodyHeightMmEstimate':3.2,'USBStandInnerZMm':-8.125,'USBToStandGapMmEstimate':.225,'buttonHeightMmEstimate':1.4,'buttonToCaseInnerGapMmEstimate':.025},'rejectedCandidateEvidence':'xiao75-port-gap.json','limitations':limitations,'geometryUnchangedSha256':sha(d/'geometry.bin'),'modelSha256':sha(dest/'model.json'),'status':'draft-no-mechanical-or-photo-overlay-pass'})
 print(json.dumps({'productId':pid,'USBMouthMm':[float(mouth[0]),float(mouth[1]),usb_z],'anchors':1,'frozen46':'untouched'}))
if __name__=='__main__':run()
