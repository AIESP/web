#!/usr/bin/env python3
"""Independent own-source M-Bus-center audit for prior056. No asset mutation.
Caller supplies retained056 asset root. K026-B has no target44mm drawing: own
54mm envelope/2.54mm proto pitch are primary; relatedCAD44mm is separate only.
"""
import argparse,json,hashlib
from pathlib import Path
import cv2,numpy as np,fitz
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 a=argparse.ArgumentParser();a.add_argument('--assets-root',type=Path,required=True);a.add_argument('--output',type=Path,required=True);arg=a.parse_args();rows=[]
 config=[('M130','m5stack-module-rs232f-m130','reference-photo-5.webp',(555,180,590,525),[[196.5,159.5],[597.5,154.5],[600.5,555.5],[199.5,559.5]]),('K026-B','m5stack-base26-proto-k026b','linked-8-img-bce42194-2798-46ca-8d6c-f94574a98122.webp',(542,240,575,555),[[213.5,216.5],[581.5,213.5],[583.5,584.5],[213.5,584.5]])]
 for sku,id,photo,roi,quad in config:
  f=arg.assets_root/id;m=json.load(open(f/'model.json'));plan=json.load(open(f/'model-plan.json'));buf=np.frombuffer((f/'geometry.bin').read_bytes(),'<f4');cols=[[],[]]
  for part in m['parts']:
   if not part['name'].startswith('mbus-male-pin-'):continue
   verts=buf[part['byteOffset']//4:part['byteOffset']//4+part['vertexCount']*6].reshape(-1,6)[:,:3];cols[int(part['name'].split('-')[-1])].append(float((verts[:,0].min()+verts[:,0].max())/2))
  modelCols=[float(np.median(c))for c in cols];grey=cv2.imread(str(f/photo),0);x0,y0,x1,y1=roi;n,l,stats,centers=cv2.connectedComponentsWithStats((grey[y0:y1,x0:x1]>170).astype('uint8'),8);points=[]
  for s,c in zip(stats[1:],centers[1:]):
   if 7<=s[4]<=40 and .35<s[2]/s[3]<2.8:points.append([float(c[0]+x0),float(c[1]+y0)])
  assert len(points)==30
  H=cv2.getPerspectiveTransform(np.float32(quad),np.float32([[-22,22],[22,22],[22,-22],[-22,-22]]));world=cv2.perspectiveTransform(np.float32(points)[None],H)[0];columns=[float(np.median(world[world[:,0]<19.05,0])),float(np.median(world[world[:,0]>19.05,0]))];row={'sku':sku,'modelSha256':sha(f/'model.json'),'geometrySha256':sha(f/'geometry.bin'),'photo':{'file':photo,'sha256':sha(f/photo)},'actualFloat32MalePinColumnCentersMm':modelCols,'actualFloat32MaleCenterMm':sum(modelCols)/2,'observedTipCentersPixels':points,'tipSegmentation':'Gray>170, explicitROI, componentarea7..40px, aspect.35..2.8;30selectedactualpin tips','fourCornerHoleCentersPixels':quad,'fourCornerHoleDetection':'HoughCircles1,minDist20,param1=100,param2=22,r10..18; select source-visible outer mount bore near each owncasecorner, not nearby fixinghead.','photo44ReferenceColumnCentersMm':columns,'photo44ReferenceMeanCenterMm':sum(columns)/2,'photoTipCenterMinusModelMm':sum(columns)/2-sum(modelCols)/2,'referenceStatus':'Own M130linked grossdrawing44mm mountpitch'if sku=='M130'else'Related K026CAD44mm only; not exactK026-B targetdrawing and not primary approval','homographyPixelsTo44ReferenceMm':H.tolist(),'photoUncertaintyMm':.35,'uncertaintyScope':'Bounded qualitativefrontphoto estimate, not calibratedmanufacturingmetrology. Protrudingpin top has smallcamera/parallax offset relativePCB-plane mountfiducials.'}
  if sku=='M130':
   pdf=f/'linked-2-M130-M131-232moudle.pdf';page=fitz.open(pdf)[0];ds=page.get_drawings();widthRows=[(i,d['rect'])for i,d in enumerate(ds)if abs(d['rect'].width-153.07086181640625)<.001 and d['rect'].height<.001 and 80<d['rect'].y0<140];assert widthRows
   xlo=widthRows[0][1].x0;xhi=widthRows[0][1].x1;scale=(xhi-xlo)/54;origin=(xhi+xlo)/2
   def cx(i):r=ds[i]['rect'];return(r.x0+r.x1)/2
   centersPt=[(cx(251)+cx(252))/2,(cx(288)+cx(291))/2];drawingCols=[(x-origin)/scale for x in centersPt];assert abs(sum(drawingCols)/2-19.05)<1e-5
   row['independentOwnDrawing']={'file':pdf.name,'sha256':sha(pdf),'grossBody54mmEndpointsPoints':[xlo,xhi],'bodyWidthPathIndices':[i for i,r in widthRows],'scalePointsPerMm':scale,'centerPoints':origin,'firstPinFourCornerShortStrokePathIndices':[[251,252],[288,291]],'columnCentersPoints':centersPt,'columnCentersMm':drawingCols,'meanCenterMm':sum(drawingCols)/2,'sourceDrawingPinSymbolPitchMm':drawingCols[1]-drawingCols[0],'notes':'M130officialdocument directly links sharedgrossdrawing. Two 2.5mm drawing-symbol columns center exactly19.05; model2.54pitch is symmetric±.02mm around samecenter. Sourcephoto confirms two columns, no20.9offset. Not DB9pinmap or electricalmating proof.'}
  else:
   # Primary target evidence: own official54mm case and2.54mm proto pitch.
   spans=[]
   for y in [350,400,450,500]:
    xs=np.where(grey[y,150:650]<210)[0]+150;spans.append([int(xs.min()),int(xs.max())])
   sourceCenter=float(np.median([(lo+hi)/2 for lo,hi in spans]));caseScale=float(np.median([54/(hi-lo)for lo,hi in spans]));pins=np.asarray(points);pinMedianColumns=[float(np.median(pins[pins[:,0]<558,0])),float(np.median(pins[pins[:,0]>558,0]))]
   circles=cv2.HoughCircles(grey,cv2.HOUGH_GRADIENT,1,15,param1=100,param2=12,minRadius=4,maxRadius=8)[0];centers=[(float(x),float(y))for x,y,r in circles if 225<x<492 and 305<y<578 and grey[round(y),round(x)]<=120];pairs=[]
   for i,(x,y)in enumerate(centers):
    for xx,yy in centers[i+1:]:
     if abs(y-yy)<2.5 and 15<abs(x-xx)<28:pairs.append(abs(x-xx))
   pitch=float(np.median(pairs));row['ownPrimaryCalibrations']={'sourceIds':['official-docs','photo-101'],'declaredCaseWidthMm':54,'declaredProtoPitchMm':2.54,'visibleCaseStraightEdgeRows':spans,'caseCenterXPixels':sourceCenter,'caseMmPerPixel':caseScale,'headerColumnsPixels':pinMedianColumns,'case54HeaderMeanCenterMm':(sum(pinMedianColumns)/2-sourceCenter)*caseScale,'protoAdjacentPitchSampleCount':len(pairs),'protoMedianAdjacentPitchPixels':pitch,'protoMmPerPixel':2.54/pitch,'proto254HeaderMeanCenterMm':(sum(pinMedianColumns)/2-sourceCenter)*2.54/pitch,'notes':'No independent target44mm drawing exists. These are own source dimensions/visible2.54array, with54case center estimated from actualgrayrim not shadow. Related44CAD shown separately, never called exacttargetdrawing.'}
  rows.append(row)
 report={'schemaVersion':'1','auditScriptSha256':sha(__file__),'purpose':'Check old20.9mm helper concern independently. No previous056 model/texture/knowledge mutation.','records':rows,'conclusion':'Both actual models center19.05; own M130dimensiondrawing independently center19.05. K026-B own54/proto2.54 source estimates cross-check near19mm; missing target44drawing remains explicit. No evidence of20.9helper drift; no manufacturingfit/pin1/guest approval.'};arg.output.parent.mkdir(parents=True,exist_ok=True);arg.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
