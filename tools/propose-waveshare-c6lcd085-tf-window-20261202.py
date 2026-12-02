#!/usr/bin/env python3
"""Own-SKU estimated case access window; not a calibrated internal card socket."""
import argparse,copy,hashlib,json,math,shutil
from pathlib import Path

ID='waveshare-esp32-c6-lcd-0-85'
IDS=[ID,ID+'-en']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def rect(w,h,x=0,y=0):return[[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]]
def rounded(w,h,r,x=0,y=0):
 out=[]
 for sx,sy,start in[(1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)]:
  for i in range(9):
   a=math.radians(start+90*i/8);out.append([x+sx*(w/2-r)+r*math.cos(a),y+sy*(h/2-r)+r*math.sin(a)])
 return out
def circle(r,x,y):return[[x+r*math.cos(i*math.pi/24),y+r*math.sin(i*math.pi/24)]for i in range(48)]
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--prepared-sources',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();base=a.source_root/'web/platform/assets'/ID;m=json.loads((base/'model.json').read_text());old=copy.deepcopy(m);plan=json.loads((base/'model-plan.json').read_text());assert sha(base/'model.json')=='186eee8019ddef1aa900cbd2e9612f6d55c4a0d56205f2c2c419491de8e1a3dc';assert sha(base/'model-plan.json')==m['artifacts']['model-plan.json'];assert not m.get('connectorAnchors');assert m['presentation']['screen']['positionMm']==[0,0,.008]
 expected={'dimension-photo.webp':'125a14f1c5278a8cf04e9305e332622f22cc7d0885ee40a9a37a5723fa748402','angle-photo.jpg':'fba2306e4fa50728bb97c1c93b19543c2a55933a48a6bb6f0fdc00e08a840a21','back-photo.jpg':'2743d97dcb28e68536ac754901f01b33313e03b69a88e952fe3e589689801b46'}
 for f,h in expected.items():assert sha(base/f)==sha(a.prepared_sources/f)==h
 # Manual observed bounds belong to the unchanged original manufacturer drawing.
 # Pixel x measures depth on the orthographic side, pixel y the product's height.
 pxDepth=22.5/(540-417);pxHeight=46/(409-155)
 z=-((489+500)/2-417)*pxDepth;y=(282-(246+317)/2)*pxHeight
 widthDepth=(500-489)*pxDepth;height=(317-246)*pxHeight
 micZ=-(494-417)*pxDepth;micY=(282-211)*pxHeight
 source={'schemaVersion':1,'id':ID,'affectedCatalogIds':IDS,'sourceHashes':expected,'method':'Manual unmodified dimension drawing orthographic side landmarks; enclosing dimension22.50mm and square46mm reference. Not internal socket metrology.','pixelObservations':{'sideFrontRearX':[417,540],'sideTopBottomY':[155,409],'tfDarkSlotBoundsXY':[[489,246],[500,317]],'micCenterXY':[494,211],'rearScrewCentersXY':[[605,187],[812,187],[605,377],[812,377]],'rearScrewPitchMm':[37,34]},'rawPhotoEstimate':{'tfCenterYmm':y,'tfCenterZmm':z,'tfYsizeMm':height,'tfZsizeMm':widthDepth,'micYmm':micY,'micZmm':micZ},'adoptedEstimate':{'tfCenterYmm':0,'tfCenterZmm':-14.2,'tfYsizeMm':12.8,'tfZsizeMm':2.0,'micCenterYmm':12.85,'micCenterZmm':-14.2,'micDiameterMm':.9,'wallThicknessMm':1.2},'uncertaintyMm':{'tfCenterYZ':[.6,.6],'tfSizeYZ':[.8,.4],'micCenterYZ':[.7,.7],'micDiameter':.4,'wallThickness':None},'handedness':{'frontFrame':'X right,Y up,Z toward viewing face; rear photo viewed from negative Z.','rearTfSide':'right in own rear board photograph; therefore -X in front frame.','independentAsymmetricFeatures':['TF cage right of C6 chip; USB bottom; three keys top.','rearlabel +/KEY left, BOOT/- right; not inferred from four symmetric mounting holes.'],'manufacturerBoardImageNotNewSourceInThisLayer':True,'socketDepthAndContactFrameEstablished':False},'screen':{'publishedVisibleSquareMm':16.21,'activeVsViewingDistinct':False,'originalFaceZmm':0,'originalFramebufferZmm':.008,'retainedUnchanged':True,'physicalGlassThicknessAndRimStepUnknown':True,'frontInsetSizeMm':40.15,'frontInsetOffsetMm':2.93,'frontTrimOuterInnerMm':[32,26],'futureFrontProfileRebuildRequired':True},'inventory':{'external':['USB-C bottom: physically present, internal socket XYZ/frame still unknown','TF access slot -X: outer case opening estimated in this layer, internal receptacle unknown','three top caps +/KEY,PWR,BOOT/-: missing, depth/travel unknown','side small hole near top-side TF: observed acoustic opening; internal microphone plane unknown'],'internal':['BAT/SPK sockets visible only in own PCB photo; physical polarity/connector series unverified','seven edge pads 3V3,GND,SCL,SDA,RX,TX,STAT; no 3D board coordinates accepted','antenna test/IPEX identity and populated version need first detailed source check'],'missingModelParts':['three keycaps','rear printed label','four screw heads and support geometry','real internal PCB/components','USB-C exterior opening and real socket','front inset cover depth/profile'],'wholeProductAccepted':False}}
 receiptPath=a.prepared_sources.parents[1]/'all-source-receipts.json';assert sha(receiptPath)=='b3395893e98880b93608ceaba49fa4c6c653402540794e3a3e91b8b35b98f2fa';board=next(r for r in json.loads(receiptPath.read_text())if r.get('targetId')==ID and r.get('sourceId')=='current-onboard-resources');assert sha(a.prepared_sources/board['archiveName'])==board['sha256'];source['additionalSourceFixture']={'frozenSourceManifestSha256':sha(receiptPath),'receipt':board,'newCaptureThisLayer':False};source['variantScope']='Base33966 manufacturer photos; EN34519 shares existing catalog modelURL and receives this common exterior proposal. No independently acquired EN side photo/metrology or internal battery placement accepted.';source['inventory']['internal'][-1]='RF section omitted; no IPEX presence/position assertion or populated-revision acceptance.'
 write(a.output/'source-measurement.json',source)
 members=[];derived=[]
 def plate(id,outline,depth,center,rotation=None,holes=None):
  p={'id':id,'kind':'plate','role':'shell','color':'#f2efea','estimated':True,'geometry':{'outlineMm':outline,'holesMm':holes or[],'depthMm':depth,'centerMm':center},'sourceIds':['dimension-photo','angle-photo'],'basis':'Own SKU exterior photo/dimensions; wall1.2mm and TF/mic dimensions/position explicitly estimated; no manufacturer CAD or manufacturing fit.'}
  if rotation:p['geometry']['rotation']=rotation
  derived.append(p);members.append(id);return p
 # Split the old ring into four flat walls and four quarter annuli. Coordinates
 # exactly preserve its outer46/R5.8 and inner43.6/R4.6 envelope.
 zc=-11.25;length=34.4;height=20.1;wall=1.2
 for side in[-1,1]:
  plate('estimated-wall-'+('left'if side<0 else'right'),rect(height,length),wall,[side*22.4,0,zc],[0,side*math.pi/2,0],holes=[rounded(2.,12.8,.3,-14.2-zc,0),circle(.45,-14.2-zc,12.85)]if side<0 else[])
 for side in[-1,1]:plate('estimated-wall-'+('bottom'if side<0 else'top'),rect(length,height),wall,[0,side*22.4,zc],[-side*math.pi/2,0,0])
 for sx,sy,start in[(1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)]:
  outline=[]
  for r,angles in[(5.8,range(13)),(4.6,range(12,-1,-1))]:
   for i in angles:
    angle=math.radians(start+90*i/12);outline.append([sx*17.2+r*math.cos(angle),sy*17.2+r*math.sin(angle)])
  plate('estimated-wall-corner-'+str(start),outline,height,[0,0,zc])
 ix=next(i for i,p in enumerate(m['derivedParts'])if p['id']=='case-wall');m['derivedParts'][ix:ix+1]=derived
 for p in m['derivedParts']:
  if p['kind']=='pcb-placeholder':p['role']='pcb' # Explicit semantic correction; not an unchanged source-field claim.
 parent='estimated-wall-left';points=[[u,v,.6]for u in[-3.45,-2.95,-2.45]for v in[-5.5,-2.75,0,2.75,5.5]]
 anchor={'id':'tf-case-access','type':'microSD-case-access','parentPart':parent,'positionMm':[-2.95,0,.6],'normal':[0,0,1],'tangent':[0,1,0],'mouthViewSamplesMm':points,'sourceIds':['dimension-photo','angle-photo'],'allowConnections':False,'basis':'own-SKU-photo-estimated-exterior-case-opening; not located internal TF metal/contact frame','notes':'Readonly external case aperture reference; parent-local coordinates. Internal socket depth/contacts/pin1 unknown. Does not alias existing electrical tf interface or grant insertion/routing/fit.'};m['connectorAnchors']=[anchor];plan['connectorAnchors']=copy.deepcopy(m['connectorAnchors'])
 proof={'tool':'tools/'+Path(__file__).name,'toolSha256':sha(Path(__file__)),'inputModelSha256':sha(base/'model.json'),'sourceMeasurementSha256':sha(a.output/'source-measurement.json'),'affectedCatalogIds':IDS,'replacedDerivedPart':'case-wall','replacementParts':members,'newRoleAssignments':{'pcb-main':'pcb'},'rawGeometryAndScreenUnchanged':True,'observedCaseOpeningOnly':True,'wholeProductAccepted':False}
 m['provenance']['estimatedTfCaseAccess']=proof;plan['estimatedTfCaseAccess']=copy.deepcopy(proof);plan['derivedParts']=copy.deepcopy(m['derivedParts']);m['limitations'].append('Followup replaces only the sidewall ring with the same estimated envelope and observed TF/mic exterior openings. TF reference is the case access plane, not an internal socket/contact frame. Original no-openings limitation remains a historical predecessor record. USB, keycaps, rear label/screws, front cover step and all internals remain partial; no hidden geometry/fit inferred. PCB placeholder role is now explicit pcb; all raw bytes, optical face and live framebuffer plane unchanged.');plan['runtimeModelLimitations']=copy.deepcopy(m['limitations']);out=a.output/'payload/web/platform/assets'/ID;write(out/'model-plan.json',plan);m['artifacts']['model-plan.json']=sha(out/'model-plan.json');write(out/'model.json',m);write(a.output/'before'/(ID+'.json'),old)
 catalog=json.loads((a.source_root/'web/platform/catalog/products.json').read_text());ops=[];review={};beforeProducts={}
 sourceOperations=[];reviewSources={}
 for id in IDS:
  i=next(i for i,p in enumerate(catalog['items'])if p['id']==id);product=catalog['items'][i];assert product['model']['url']=='./assets/'+ID+'/model.json';assert'displayPorts'not in product;beforeProducts[id]=product;row={'id':'observe-tf-case-access','name':'TF · case access opening','connector':'microSD-case-access','displayOnly':True,'direction':'unknown','pins':[],'protocols':[],'modelAnchorId':'tf-case-access','modelAnchorType':'microSD-case-access','sourceIds':['dimension-photo','angle-photo'],'notes':'Photo-estimated outer case opening only. Internal metal socket, contacts and insertion fit remain unlocated; no wiring permission.'};ops.extend([{'op':'test','path':f'/items/{i}','value':product},{'op':'add','path':f'/items/{i}/displayPorts','value':[row]}]);review[id]=[row]
  sources=copy.deepcopy(product['sources'])
  for sid in row['sourceIds']:
   src=next(s for s in plan['sources']if s['id']==sid);source={'id':sid,'url':src['url'],'sha256':src['sha256'],'fetchedAt':src['fetchedAt'],'notes':'Existing own-SKU archived manufacturer photo, acquisition timestamp retained; binds estimated exterior access opening, not internal receptacle fit.'};sources.append(source);ops.append({'op':'add','path':f'/items/{i}/sources/-','value':source});sourceOperations.append({'id':id,'sourceId':sid,'originalModelSource':src,'newCapture':False})
  reviewSources[id]=sources
 write(a.output/'before-products.json',beforeProducts);write(a.output/'catalog-change-plan.json',{'catalogPath':'web/platform/catalog/products.json','operations':ops,'affectedCatalogIds':IDS,'reviewProductDisplayPorts':review,'reviewProductSources':reviewSources,'existingTfInterfaceUnchangedAndNotMappedToCaseOpening':True,'requiredCommonReferenceCommit':'8107aec7159c502402390518ddb869e8e4cbcf3e','sourceOperations':sourceOperations,'newCaptures':0});write(a.output/'asset-change-plan.json',{'files':[{'path':f'web/platform/assets/{ID}/{f}','inputSha256':sha(base/f),'outputSha256':sha(out/f),'bytes':(out/f).stat().st_size,'payload':str((out/f).relative_to(a.output)),'affectedCatalogIds':IDS}for f in['model.json','model-plan.json']],'affectedCatalogIds':IDS,'geometryBinaryUnchanged':True,'sourceOperations':[],'newSourcesOrCaptures':0,'limitations':json.loads((a.output/'source-measurement.json').read_text())['inventory']});write(a.output/'source-checks.json',{'models':[{'id':ID,'affectedCatalogIds':IDS,'modelSha256':sha(out/'model.json'),'planSha256':sha(out/'model-plan.json'),'geometrySha256':m['artifacts'][m['binary']],'proof':proof}],'sourceMeasurementSha256':sha(a.output/'source-measurement.json'),'physicalAnchor':anchor,'wholeProductAccepted':False});print(json.dumps({'modelSha256':sha(out/'model.json'),'sourceSha256':sha(a.output/'source-measurement.json'),'affectedCatalogIds':IDS}))
if __name__=='__main__':main()
