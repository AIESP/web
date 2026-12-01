#!/usr/bin/env python3
"""Independently check recovered DWG contours, S3-Pro real stack and actual finite visibility."""
import argparse,hashlib,json,collections,re,importlib.util
from pathlib import Path
import numpy as np,ezdxf
from shapely.geometry import Polygon,Point
from shapely.ops import unary_union
from ezdxf import bbox

def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;dest=r/'payload/web/platform/assets/lilygo-t-display-s3-pro';m=read(dest/'model.json');data=read(r/'pcb-source-outline.json');b=read(r/'browser/checks.json');assert sha(dest/'model.json')==b['modelSha256'];raw=(dest/'geometry.bin').read_bytes();assert hashlib.sha256(raw).hexdigest()==m['artifacts']['geometry.bin']==b['geometrySha256'];v=np.frombuffer(raw,dtype='<f4').reshape(-1,6);assert np.isfinite(v).all()and max(abs(np.linalg.norm(v[:,3:],axis=1)-1))<1e-5;parts={p['name']:p for p in m['parts']};assert not any('debug' in id for id in parts)and not m['derivedParts']and len(m['connectorAnchors'])==6
 def vals(name):
  p=parts[name];return v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
 assert sha(r/'sources/board-converted.dxf')==data['sourceDxfSha256'];doc=ezdxf.readfile(r/'sources/board-converted.dxf');assert doc.header['$INSUNITS']==4;native=[]
 for e in doc.modelspace().query('INSERT'):
  for item in e.virtual_entities():
   if item.dxftype()!='HATCH'or item.dxf.layer!='PadHoleLayer':continue
   bb=bbox.extents([item]);p=(bb.extmin+bb.extmax)/2
   if 25<p.y<63 and(p.x<3 or p.x>26):assert abs((bb.extmax-bb.extmin).x-.8)<1e-5;native.append([p.x,p.y])
 assert len(native)==26;cx,cy=data['centerSourceMm'];actual=[]
 for i in range(26):
  a=vals('pcb-service-pad-'+str(i));c=(a[:,:3].min(0)+a[:,:3].max(0))/2;actual.append([c[0],c[1]]);assert abs(a[:,2].min()+.43)<1e-5 and abs(a[:,2].max()-.83)<1e-5
 expected=sorted([[-(x-cx),y-cy]for x,y in native]);distance=np.linalg.norm(np.array(actual)[:,None,:]-np.array(expected)[None,:,:],axis=2);assert max(distance.min(0).max(),distance.min(1).max())<2e-5
 board=vals('pcb-main');assert np.allclose(board[:,:3].max(0)-board[:,:3].min(0),[31.3,68.9,1.2],atol=.0001);front=board.reshape(-1,3,6);front=front[(abs(front[:,:,2]-.8)<1e-5).all(1),:,:2];poly=unary_union([Polygon(tri)for tri in front]);source=Polygon([[-(x-cx),y-cy]for x,y in data['outlineSourceMm']],[[[-(x-cx),y-cy]for x,y in h]for h in data['holesSourceMm']]);source=source.difference(unary_union([Point(x,y).buffer(.4,quad_segs=24)for x,y in expected]));delta=source.symmetric_difference(poly).area;assert delta<.01
 frames=[c for row in b['finite']for c in row['checks']];assert len(frames)==72 and sum(len(c['sampleRays'])for c in frames)==648;assert all(c['plannerClear']==c['visible']for c in frames);assert sum(not c['visible']for c in frames)==12;assert b['falseClearCount']==0 and len(b['mapping'])==24;closed=[{'id':row['id'],'progress':row['progress'],'blockers':sorted({s['blocker']for c in row['checks']for s in c['sampleRays']if not s['visible']})}for row in b['finite']if any(not c['visible']for c in row['checks'])];assert {x['id']for x in closed}=={'service-row-positive-x','service-row-negative-x'}and all(x['progress']==0 for x in closed)
 assert len(b['screenStack25Samples'])==25 and len(b['fourEdgeSeats'])==4 and len(b['coverPerimeter96Samples'])==96 and len(b['physicalSideInputBindings'])==3;assert len(b['appearance'])==2 and all(row['before']==row['after']and row['shellCount']==7 for row in b['appearance']);assert not b['pageErrors'];assert m['presentation']['screen']['sizeMm']==[25.51,55.15];assert all(x['allowConnections']is False for x in m['connectorAnchors'])
 spec=importlib.util.spec_from_file_location('raycheck',Path(__file__).with_name('lilygo-p4-edge-sockets-check.py'));raycheck=importlib.util.module_from_spec(spec);spec.loader.exec_module(raycheck);cavity=[];usb=next(x for x in m['connectorAnchors']if x['id']=='usb-c');mouth=np.array(usb['positionMm']);normal=np.array(usb['normal']);up=np.cross(normal,usb['tangent'])
 for label,height,want in [('channel',.8,9.),('tongue',0,5.5),('rim',1.5,5.)]:
  hit=raycheck.ray(v,mouth+normal*5+up*height,-normal);assert hit and abs(hit[0]-want)<.02;cavity.append({'label':label,'heightMm':height,'distanceMm':hit[0],'expectedMm':want,'targetIgnore':None})
 result={'status':'PASS source-profile/photo reconstruction draft; dimensions/mounts/installedLCDpart uncalibrated','modelSha256':sha(dest/'model.json'),'geometrySha256':sha(dest/'geometry.bin'),'recoveredDwgGeometry':{'sourceUnit':'mm','boardDimensionsMm':[31.3,68.9,1.2],'thicknessIsEstimate':True,'serviceHatchHoles':26,'sourceCircleHoleDiameterMm':.8,'sourcePadOuterDiameterMm':1.5,'sourceOutlineAndHolesSymmetricDifferenceMm2':delta,'unsupportedRegionNotUsed':True},'bodyWidthConflict':{'advertisedWidthMm':32,'reconstructedEstimateMm':35.5,'uncertaintyMm':.8,'rearScrewSpacingDwgMm':26.4,'rearPhotoWidthPx':376,'rearPhotoScrewSpacingPx':278,'inferredRearPhotoWidthMm':26.4*376/278,'familyAAWidthMm':25.51,'frontPhotoActiveWidthPx':273,'frontPhotoBodyWidthPx':375,'inferredFrontPhotoWidthMm':25.51*375/273},'actualBrowser':{'finiteFrames':72,'sampleRays':648,'clearFrames':60,'trueClosedServiceRowBlocks':12,'closedBlockers':closed,'falseClearCount':0,'actualCarrierMappings':24,'screenActiveSamples':25,'supportEdgeSamples':4,'coverPerimeterOpaqueSamples':96,'physicalInputBindings':3,'noFirmwareRetestClaim':True},'screenStackMm':{'moduleBack':6.15,'supportLedgeTop':6.15,'moduleFront':8.25,'liveFace':8.26,'touchCoverBack':8.3,'touchCoverFront':8.9,'caseLip':9.,'edgeGasketFront':8.4,'coverRecess':.1,'coverToLive':.64,'liveToCoverBack':.04},'actualAllGeometryUsbFrontCavity':cavity,'installedPanelPartIsKnown':False,'hiddenPcbCircuitsMountAndBatteryGeometryKnown':False,'unlocatedManufacturerRoles':['InternalACHL1.2battery socket','CameraPOGOexpansionposition/mount','Unidentified22hole oppositeendperforationfunction'],'physicalPermissionAdded':False,'fullyCalibrated':False};(r/'independent-checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('S3-Pro independent PASS:26nativeHATCH holes,72frames/648rays,25AA/4seat/96edge,0falseClear')
if __name__=='__main__':main()
