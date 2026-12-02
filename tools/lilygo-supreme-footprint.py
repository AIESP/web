#!/usr/bin/env python3
"""Recover manufacturer custom core outline and pad records without inventing STEP or pin order."""
import argparse,hashlib,json,re,math
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;member=next(q for q in json.loads((r/'source-archive-members.json').read_text())if q['member'].endswith('.kicad_mod'));p=r/'sources'/member['file'];data=p.read_bytes();assert hashlib.sha256(data).hexdigest()==member['sha256'];tokens=re.findall(r'\(|\)|"(?:\\.|[^"\\])*"|[^\s()]+',data.decode());index=0
def parse():
 global index
 assert tokens[index]=='(';index+=1;out=[]
 while tokens[index]!=')':
  if tokens[index]=='(':out.append(parse())
  else:out.append(tokens[index].strip('"'));index+=1
 index+=1;return out
root=parse()
def node(s,key):return next((x for x in s if isinstance(x,list)and x[0]==key),None)
def xy(s,key):return np.array(list(map(float,node(s,key)[1:3])))
def arc(s):
 A=xy(s,'start');B=xy(s,'mid');C=xy(s,'end');M=np.array([2*(B-A),2*(C-A)]);v=np.array([np.dot(B,B)-np.dot(A,A),np.dot(C,C)-np.dot(A,A)]);c=np.linalg.solve(M,v);angles=[math.atan2(*(x-c)[::-1])for x in[A,B,C]];delta=(angles[2]-angles[0])%(2*math.pi);mid=(angles[1]-angles[0])%(2*math.pi)
 if mid>delta:delta-=2*math.pi
 n=max(4,math.ceil(abs(delta)*24/math.pi));theta=np.linspace(angles[0],angles[0]+delta,n+1);return c+np.linalg.norm(A-c)*np.c_[np.cos(theta),np.sin(theta)]
segments=[];pads=[]
for q in root:
 if not isinstance(q,list):continue
 if q[0]=='pad':
  d=node(q,'drill');pads.append({'id':q[1],'type':q[2],'shape':q[3],'atMm':xy(q,'at').tolist(),'sizeMm':xy(q,'size').tolist(),'drillMm':float(d[1])if d else None})
 if q[0]in['fp_line','fp_arc']and node(q,'layer')[1]=='F.SilkS'and abs(float(node(node(q,'stroke'),'width')[1])-.127)<1e-6:segments.append(np.array([xy(q,'start'),xy(q,'end')])if q[0]=='fp_line'else arc(q))
# Connect endpoint-near authored drafting gaps, preserving full original polylines in evidence.
remaining=list(enumerate(segments));loops=[];gaps=[]
while remaining:
 sid,line=remaining.pop(0);points=list(line);ids=[sid]
 while remaining:
  end=points[-1];candidates=[(float(np.linalg.norm(end-part[which])),i,which)for i,(_,part)in enumerate(remaining)for which in[0,-1]];dist,i,which=min(candidates)
  if dist>.03:break
  nxt,part=remaining.pop(i);part=part if which==0 else part[::-1];gaps.append(dist);points.extend(part[1:]);ids.append(nxt)
  if np.linalg.norm(points[-1]-points[0])<.03:break
 closed=float(np.linalg.norm(points[-1]-points[0]));loops.append({'segmentIndices':ids,'closedGapMm':closed,'points':np.array(points)})
valid=[(Polygon(q['points']),q)for q in loops if q['closedGapMm']<.03 and len(q['points'])>3];valid=[(p,q)for p,q in valid if p.is_valid];assert valid;poly,chosen=max(valid,key=lambda q:q[0].area);mount=next(q for q in pads if q['id']=='0');A=np.array([[0,-1],[-1,0]]);target=np.array([-13.295,-16.83]);t=target-A @ np.array(mount['atMm']);world=np.array(poly.exterior.coords) @ A.T+t;source={'sourceFootprintMember':member,'sourceUnits':'mm (KiCad2D XY; screen Y-down convention)','authoritative3dCadClaimed':False,'selectedBoundaryLayer':'F.SilkS0.127mm line width (authored footprint outline, not fabricationEdge.Cuts)','allAuthoredBoundarySegmentsMm':[q.tolist()for q in segments],'selectedBoundarySegmentIndices':chosen['segmentIndices'],'allBoundaryLoopCounts':len(loops),'largestJoinedOutlineAreaMm2':poly.area,'sourceDraftingEndpointClosureToleranceMm':.03,'maxActuallyJoinedGapMm':max(gaps+[chosen['closedGapMm']]),'outlineFootprintXYMm':np.array(poly.exterior.coords).tolist(),'outlineAssemblyXYMm':world.tolist(),'footprintXYToAssemblyXY':{'matrixRows':A.tolist(),'translationMm':t.tolist(),'basis':'2D KiCad screen-Y-down conversion and orientation from exactSKU photos; not a negative3Dscale. Through-hole0 centred on independent native bracket middle mount, no scale.'},'mountPad':mount,'nativeMiddleBracketAxisAssemblyMm':[-13.295,-16.83],'actualNativeMiddleCarrierTopZMm':7.45,'all104AuthoredPadRecords':pads,'duplicatePadIdsPreserved':sorted({q['id']for q in pads if sum(x['id']==q['id']for x in pads)>1}),'padCountDoesNotCertifyPhysicalContactOrPinOrdinal':True,'sourceBoardAreaAndCurrentProductionDimensionsUncertified':True,'photoAndBracketCrossQualificationPending':True};(r/'source-core-footprint-outline.json').write_text(json.dumps(source,indent=2)+'\n');print('Footprint',len(pads),'authoredpads;largestloop',len(chosen['segmentIndices']),'segments',poly.bounds,'mm',poly.area,'area;maxgap',source['maxActuallyJoinedGapMm'],'world bounds',world.min(0).tolist(),world.max(0).tolist())
