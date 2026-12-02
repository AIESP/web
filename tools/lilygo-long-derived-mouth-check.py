#!/usr/bin/env python3
"""Independent point states in corrected photo/reference BAT and FPC carriers."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from OCP.BRepTools import BRepTools
from OCP.BRep import BRep_Builder
from OCP.TopoDS import TopoDS_Shape
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.TopAbs import TopAbs_IN,TopAbs_ON
from OCP.gp import gp_Pnt
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;dest=r/'payload/web/platform/assets/lilygo-t-display-s3-long';m=json.loads((dest/'model.json').read_text());records={q['name']:q for q in json.loads((r/'omitted-carrier-reconstruction-draft.json').read_text())['parts']};loaded={}
for name,q in records.items():
 p=a.cache_dir/q['derivedBrepFilename'];assert hashlib.sha256(p.read_bytes()).hexdigest()==q['derivedBrepSha256'];s=TopoDS_Shape();assert BRepTools.Read_s(s,str(p),BRep_Builder());loaded[name]=s
bat=next(q for q in m['connectorAnchors']if q['id']=='battery-photo-2p');assert bat['normal']==[0,1,0];states=[]
for p in bat['mouthViewSamplesMm']:
 point=np.array(p)-np.array(bat['normal'])*.05;rows=[]
 for name in['battery-photo-rebuilt-2p-housing','battery-reference-2p-contact-tips','battery-reference-reinforcement-lugs']:
  c=BRepClass3d_SolidClassifier(loaded[name],gp_Pnt(*point.tolist()),1e-7);rows.append({'part':name,'state':str(c.State()),'insideOrOn':c.State()in[TopAbs_IN,TopAbs_ON]})
 assert not any(q['insideOrOn']for q in rows);states.append({'lipPointParentLocalMm':p,'insideLipPointMm':point.tolist(),'classifications':rows})
fpc=next(q for q in m['connectorAnchors']if q['id']=='internal-fpc-31p-carrier');assert 'normal'not in fpc and 'tangent'not in fpc;c=BRepClass3d_SolidClassifier(loaded[fpc['parentPart']],gp_Pnt(*fpc['positionMm']),1e-7);assert c.State()==TopAbs_ON;report={'modelSha256':hashlib.sha256((dest/'model.json').read_bytes()).hexdigest(),'batterySourceIds':bat['sourceIds'],'batteryNormal':[0,1,0],'batterySideEntryAndTopLatchWindowFromActualSkuPhoto':True,'batteryReferenceCavityNineStates':states,'batteryUnknownPurchaseIdentityHiddenProfilesPin1PolarityAndPhysicalMatingRemain':True,'internalFpcActualLocatorSurfaceState':str(c.State()),'internalFpcNormalAndTangentOmitted':True,'internalFpcInsertionAxisHiddenFlexRoutingAndPin1Unknown':True,'rejectedTopEntryNegativeReceipt':'negative-top-entry-battery/negative.json','allConnectionsRemainDisabled':all(q['allowConnections']is False for q in m['connectorAnchors'])};(r/'derived-carrier-mouth-surface-check.json').write_text(json.dumps(report,indent=2)+'\n');print('BAT side+Y9lip-inside points free against all3actualderivedsolids; FPC locatorONreal latch/nounverifiednormal',flush=True)
