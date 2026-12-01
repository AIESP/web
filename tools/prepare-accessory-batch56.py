#!/usr/bin/env python3
"""Freeze exact K026-B/M130 source plans, own photoUV and detached functional resources.
Manufacturer related K026 frame remains unit-scale; no target PCB engineering,
connector fit/pin1 or guest behavior claimed. Offline rebuild uses retained assets.
"""
import argparse,copy,hashlib,json,math,re,shutil
from pathlib import Path
import numpy as np,cv2
ROOT=Path(__file__).resolve().parents[1];TAU=math.tau;PI=math.pi
IDS={'K026-B':'m5stack-base26-proto-k026b','M130':'m5stack-module-rs232f-m130'}
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def put(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2,default=lambda v:v.item()if isinstance(v,np.generic)else v.tolist())+'\n')
def box(s,c,r=0,**kw):return dict(type='box',sizeMm=s,centerMm=c,radiusMm=r,**kw)
def cyl(r,h,c,rot=[0,0,0],**kw):return dict(type='cylinder',radiusMm=r,heightMm=h,centerMm=c,rotationDegrees=rot,**kw)
def circle(r,c=(0,0),n=32):return [[round(c[0]+r*math.cos(TAU*i/n),6),round(c[1]+r*math.sin(TAU*i/n),6)]for i in range(n)]
class Plan:
 def __init__(self,sku):
  self.sku=sku;self.id=IDS[sku];self.raw=ROOT/'research/batch56-inputs'/self.id;self.out=ROOT/'web/platform/assets'/self.id;self.cfg={'pcb':{'unknown':{'size':[15,3.4],'center':[-22.4,0,27.03],'rotationZRadians':PI/2}}};self.sources=[];self.retained={};self.archives={};self.failed=[]
  snapshot=json.load(open(self.out/'source-plan.json'));self.sources=copy.deepcopy(snapshot['sources']);self.retained=copy.deepcopy(snapshot['retainedInputs']);self.archives=copy.deepcopy(snapshot['sourceArchives']);self.failed=copy.deepcopy(snapshot['failedAcquisitions']);self.keep(self.out/'source-plan.json');self.article=json.load(open(self.raw/'article.json'))
  self.photoFiles={int(s['id'][6:]):s['archiveName']for s in self.sources if re.fullmatch(r'photo-\d+',s['id'])}
  if sku=='K026-B':
   for n,source in [(101,'doc-linked-8'),(102,'doc-linked-9'),(103,'doc-linked-10'),(104,'doc-linked-7')]:
    self.alias('photo-'+str(n),source);self.photoFiles[n]=self.source(source)['archiveName']
   photos={'front':101,'back':104,'oblique':3};dimension='official-docs';body=[54,54,34.05]
  else:photos={'front':5,'back':6,'oblique':2};dimension='doc-linked-2';body=[54,63.23,19.7]
  for role,n in photos.items():self.alias('photo-'+role,'photo-'+str(n))
  self.alias('dimensions',dimension)
  self.p={'schemaVersion':'1','id':self.id,'sku':sku,'title':self.article['text'][0],'kind':'source-backed-visual-accessory','unit':'mm','dimensions':dict(zip(['width','height','depth'],body)),'referenceDimensions':{'bodyMm':body,'sourceId':'dimensions','notes':'Body source bounds checked independently from calculated detached-resource inspection layout. K026-B official 54x54x28 table conflicts with own side-photo complete header projection; 26mm prose is case rim only.'},'nativeCad':{'sourceId':None,'matrixRows':np.eye(4).tolist(),'scale':1,'selectedComponents':[],'search':{'commit':'98f478a296bf1cd28f1adf86e13a711c9ebe02fa','treeFile':'hardware-tree.json','treeSha256':self.retained['hardware-tree.json'],'entries':1002,'truncated':False,'exactTargetCompleteCad':False,'notes':'Complete pinned current manufacturer tree reviewed independently for this exact SKU. Older K026 only floor/corner frame is a related geometric reference, not full K026-B v1.1 CAD.'}},'manufacturerModuleDimensions':{'sku':sku,'officialTableMm':[54,54,28]if sku=='K026-B'else[63,54,19.7],'drawingBodyMm':body,'caseRimMm':[54,54,26]if sku=='K026-B'else[54,54,13.2],'sourceIds':['official-docs','dimensions'],'notes':'Axis/scope conflicts retained. Nominal module excludes detached loose functional mates. Actual full inspection bounds calculated and separately verified; not relabeled as manufacturer dimensions.'},'omittedComponents':[],'retainedInputs':self.retained,'sourceArchives':self.archives,'textures':[],'surfacePatches':[],'derivedParts':[],'geometryRecipes':[],'geometryTemplates':{},'connectorAnchors':[],'presentation':{'bodySizeMm':body,'inspectionGroups':[]},'referencePhotos':[{'sourceId':'photo-'+role,'file':self.photoFiles[n],'view':role}for role,n in photos.items()],'provenance':{'repository':'https://github.com/m5stack/M5_Hardware','commit':'98f478a296bf1cd28f1adf86e13a711c9ebe02fa','sourceLicense':'Manufacturer mechanical source license retained. Product photographs/PDFs retain original authors copyright; display reconstruction not manufacturer target engineering CAD.','sources':self.sources,'failedAcquisitions':self.failed,'sourceAcquisition':'Fresh exact SKU product sources plus explicit immutable tree reuse with original UTC/hash, not new HTTP. No prior unpublished geometry/CPU hash reused.'},'limitations':['Static visual-only preview; no guest serial/RS485/power conversion/proto circuitry or electrical simulation implemented.','PCB engineering/hidden routing and local connector pin1/fit UNKNOWN; photo constrained visible geometry is not manufactured target CAD.','allowConnections=false; no connected cables, inferred hub fanout or generic Grove/Qwiic compatibility.','Actual Three/CPU review is qualitative geometry/material evidence, not browserGPU/1:1fit/hardware/guest verification.'],'reproducer':{'file':'tools/rebuild-accessory-batch56.py','sha256':digest(ROOT/'tools/rebuild-accessory-batch56.py')},'prepare':{'file':'tools/prepare-accessory-batch56.py','sha256':digest(__file__)}}
  if sku=='M130':
   self.p['referenceDimensions']['notes']='Own linked M130/M131 grossdrawing is54x63.23x19.7 in canonicalaxes; rawtable63x54x19.7 retained. Independent body bounds exclude detachedincludedmate; complete inspection arrangement separately calculated.'
   self.p['nativeCad']['search']['notes']='Complete current pinned1002entry manufacturer tree independently searched for exactM130. No exact full targetCAD or boardengineering found; own femaleDB9photos and linkedgrossdrawing constrain visible reconstruction only.'
 def emit(self):
  tree=json.load(open(self.out/'hardware-tree.json'));assert len(tree['tree'])==1002 and not tree['truncated'];self.p['nativeCad']['search']['exactPaths']=[x['path']for x in tree['tree']if x['path'].startswith('Products/'+self.sku+'_')or x['path'].startswith('Products/'+self.sku+'-')]
  # Detached resources cite actual included-parts poster, not the empty custom sites on stockPCB.
  for part in self.p['geometryRecipes']:
   if part['id'].startswith('resource-'):part['sourceIds']=['photo-2','official-docs']
  for part in self.p['derivedParts']:
   if part['id'].startswith('resource-'):part['sourceIds']=['photo-2','official-docs']
  for anchor in self.p['connectorAnchors']:
   if anchor['id'].startswith('resource-'):anchor['sourceIds']=['photo-2','official-docs']
  anchors=[('mbus-male','M5-Bus-30P-male',[19.05,0,32.5 if self.sku=='K026-B'else 19.7],[0,0,1])]
  if self.sku=='K026-B':anchors += [('dc35135','DC35135',[-27,12.6,19.2],[-1,0,0]),('resource-20p','2.54mm-20P-male',[0,42,5.32],[0,0,1])]
  else:anchors += [('mbus-female','M5-Bus-30P-female',[19.05,0,.5],[0,0,-1]),('dc5521','DC5521',[-27,13.5,8],[-1,0,0]),('db9f','DB9-female',[0,-34.8,6.8],[0,-1,0])]
  for id,type,center,normal in anchors:self.p['connectorAnchors'].append({'id':id,'type':type,'centerMm':center,'outwardNormal':normal,'allowConnections':False,'pin1Orientation':'unknown','basis':'image-measurement','sourceIds':['photo-2','official-docs']if id.startswith('resource-')else['photo-front','photo-back','dimensions'],'notes':'Visual-reference anchor at estimated mouth/male-tip plane only. Local physicalpin1/mirroredmating/hiddenfit uncertified, no connectedcable or active electricalrouting. Source netnumbers do not certify physicalpin1.'})
  for label in self.p['derivedParts']:
   if label['kind']=='label'and label['id'].endswith('-source-face'):
    spec=next(t for t in self.p['textures']if t['file']==label['texture']);spec['actualRecipeSupportAlpha']={'supportPart':label['id'][:-len('-source-face')],'labelGeometry':label['geometry'],'method':'Only local alpha changes to match final exportedfloat32 planar cap triangles. Whole nonzero texel coverage using four clamped texel corners, preserving original sourcequad/outputpixels/UV/labelsize. No image shrink, generated glyphs, added backing or relaxed support percentage.'}
  put(self.out/'model-plan.json',self.p);return self.p
 def keep(self,file):self.retained[file.name]=digest(file)
 def alias(self,new,old):
  if new==old:return
  src=next(s for s in self.sources if s['id']==old);self.sources.append({**src,'id':new,'acquisitionIdOriginal':old,'notes':'Source alias of same exact acquired bytes; not a second HTTP request.'})
 def source(self,id):return next(s for s in self.sources if s['id']==id)
 def add(self,id,g,role='component',color='#2d302c',sources=None,notes='Visible source-photo constrained envelope; hidden dimensions estimated/unknown, not manufacturer engineering CAD.',**extra):
  self.p['geometryRecipes'].append(dict(id=id,geometry=g,role=role,color=color,sourceIds=sources or['photo-front','photo-back','photo-oblique','dimensions'],notes=notes,basis='image-measurement',**extra));return id
 def label(self,id,tex,size,center,rot=[0,0,0],sources=None,notes='Original source photograph characters preserved by recorded UV/crop/alpha; separate fixed material, not shell recolor.'):
  self.p['derivedParts'].append({'id':id,'kind':'label','texture':tex,'geometry':{'sizeMm':size,'centerMm':center,'rotation':rot},'basis':'image-measurement','sourceIds':sources or['photo-front','photo-back','dimensions'],'notes':notes});return id
 def texture(self,id,photo,quad,output,**extra):
  file=id+'.webp';self.p['textures'].append({'file':file,'sourceId':'photo-'+str(photo),'sourceFile':self.photoFiles[photo],'quadXY':quad,'outputPixels':output,'radiusPx':extra.pop('radiusPx',1),**extra});return file
 def crop(self,id,photo,rect,output,**extra):
  x0,y0,x1,y1=rect;return self.texture(id,photo,[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],output,**extra)
 def unknown(self,z,color='#286348',outline=None,holes=None,label=None):
  outline=outline or[[-23,-25],[23,-25],[25,-23],[25,23],[23,25],[-23,25],[-25,23],[-25,-23]]
  holes=holes if holes is not None else[circle(1.55,(x,y))for x in [-22,22]for y in [-22,22]]
  holes=holes+[circle(1,(x,y))for x in [-18,18]for y in [-22,22]]+[circle(.43,(x,(i-7)*2.54),32)for x in [17.78,20.32]for i in range(15)]
  self.p.update(boardOutlineMm=outline,boardHolesMm=holes,photoEnvelopeMm=[50,50]);self.add('pcb-main',{'type':'plate','outlineMm':outline,'holesMm':holes,'depthMm':1,'centerMm':[0,0,z]},'pcb',color,notes='UNKNOWN target PCB: source-constrained visible50mm envelope and nominal1mm display thickness, selected source visible mount/contact paths. Full PCB engineering, actual drill map, layers/routing/hidden mounting remain unknown.')
  c=label or self.cfg['pcb']['unknown'];self.label('pcb-unknown-front','pcb-unknown.png',c['size'],c.get('center',[*c.get('offsetXY',[0,0]),z+.53]),[0,0,c.get('rotationZRadians',0)],notes='Independent author UNKNOWN annotation on this actual estimated PCB support; not manufacturer printing.');return z
 def art(self,photo,quad,z,side='front',rects=None,circles=None,extra=None,substrate=None):
  tex=self.texture('pcb-'+side+'-photo',photo,quad,[1200,1200],boardSide=side,**(extra or{}));spec=self.p['textures'][-1];sign=-1 if side=='back'else 1
  def pt(x,y):return [(sign*x/50+.5)*1199,(.5-y/50)*1199]
  for x0,y0,x1,y1 in rects or[]:
   a,b=pt(x0,y0),pt(x1,y1);spec.setdefault('excludeRectangles',[]).append([min(a[0],b[0]),min(a[1],b[1]),max(a[0],b[0]),max(a[1],b[1])])
  for x,y,r in circles or[]:
   a,b=pt(x-r,y+r),pt(x+r,y-r);spec.setdefault('excludeEllipses',[]).append([min(a[0],b[0]),min(a[1],b[1]),max(a[0],b[0]),max(a[1],b[1])])
  patch={'id':'pcb-'+side+'-surface','supportPart':'pcb-main','boundsMm':[-25,-25,25,25],'side':side,'supportZRangeMm':[z-.01,z+.01],'texture':tex,'sourceIds':['photo-'+str(photo),'dimensions'],'substrate':'actual-PCB-visible-soldermask'}
  if substrate:patch['solidSubstrateColor']=substrate
  self.p['surfacePatches'].append(patch)
 def male(self,h):
  self.p['geometryTemplates']['mbus-male-insulator']=box([2.54,2.54,1.5],[0,0,0],.2);self.p['geometryTemplates']['mbus-male-pin']=box([.64,.64,5.5],[0,0,0],chamferTopMm=.18)
  for i in range(15):
   for j,x in enumerate([17.78,20.32]):
    y=(i-7)*2.54
    for kind,z,color in [('insulator',h+2.75,'#222723'),('pin',h+3.75,'#c3aa56')]:self.add(f'mbus-male-{kind}-{i}-{j}',{'type':'instance','templateId':'mbus-male-'+kind,'centerMm':[x,y,z]},color=color,notes='Source-visible30P male header.2.54pitch and display dimensions anchored to exactSKU drawings/photos; physical pin1/fit uncertified.')
 def female(self,h):
  cuts=[box([1.6,1.6,h-1],[x,(i-7)*2.54,(h-1)/2])for i in range(15)for x in [17.78,20.32]];self.add('mbus-female-insulator',box([5.08,38.1,h-.5],[19.05,0,(h+.5)/2],cuts=cuts),color='#222723')
  self.p['geometryTemplates']['mbus-female-contact']=box([.7,.7,.12],[0,0,0])
  for i in range(15):
   for j,x in enumerate([17.78,20.32]):self.add(f'mbus-female-contact-{i}-{j}',{'type':'instance','templateId':'mbus-female-contact','centerMm':[x,(i-7)*2.54,h-1]},color='#bc9e50')
 def heads(self,z):
  for x in [-18,18]:
   for y in [-22,22]:self.add(f'pcb-mount-head-{x}-{y}',cyl(1.9,.6,[x,y,z],cuts=[{'type':'plate','outlineMm':circle(.9,n=6),'depthMm':.35,'centerMm':[x,y,z+.2]}]),color='#a9ad9d',notes='Four source-visible target mounting heads; head envelope and short hidden shank are photo estimates, not inferred extra hardware.')
 def grove(self,id,c,rot,color,normal,roof):
  self.p['derivedParts'].append({'id':id,'kind':'connector-visual','connectorType':'HY2.0-4P','housingColor':color,'housingVariant':'open-roof','allowConnections':False,'geometry':{'centerMm':c,'rotation':rot},'basis':'image-measurement','sourceIds':['photo-front','photo-back','photo-oblique','dimensions'],'notes':'Per-SKU photographed mouth/roof orientation and color. Hollow4contact display resource; hidden fit/local pin1 uncertified, no cable or simulation.'})
  self.p['connectorAnchors'].append({'id':id,'type':'HY2.0-4P','centerMm':c,'rotation':rot,'outwardNormal':normal,'roofNormal':roof,'pin1Orientation':'unknown','allowConnections':False,'sourceIds':['photo-front','photo-back','photo-oblique','dimensions'],'basis':'image-measurement'})
 def frame(self,h,color,ports=None,vents=None):
  bosses=[cyl(3.8,h+2,[x,y,h/2])for x in [-22,22]for y in [-22,22]]+[cyl(2.3,h+2,[x,y,h/2])for x in [-18,18]for y in [-22,22]]+[box([4.6,5.5,h+2],[x,y,h/2],1)for x in [-18,18]for y in [-23,23]]
  cuts=[box([50.8,50.8,h+2],[0,0,h/2],3.4,cuts=bosses)]+[cyl(1.55,h+2,[x,y,h/2])for x in [-22,22]for y in [-22,22]]+(ports or[])
  cuts +=[cyl(r,1,[x,y,z])for x in [-18,18]for y in [-22,22]for r,z in [(.8,.3),(.9,h-.3)]]
  for sgn in vents or[]:
   cuts +=[box([3,4,.65],[sgn*26.3,(i-4)*4,h/2],.1)for i in range(9)]
  self.add('case-open-frame',box([54,54,h],[0,0,h/2],5,cuts=cuts),'shell',color,notes='ExactSKU drawing/photo constrained open54mm/R5 ring,44mm mount pitch and3.1holes.1.6mmwall, visible retainer tongues/short bores are estimates; no invented closed cover or teardown.')
 def chip(self,id,photo,quad,bbox,height,baseZ,back=True,color='#454b43'):
  H=cv2.getPerspectiveTransform(np.float32(quad),np.float32([[-25,25],[25,25],[25,-25],[-25,-25]]));x0,y0,x1,y1=bbox;poly=cv2.perspectiveTransform(np.float32([[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]]),H)[0];c=poly.mean(0);w=(np.linalg.norm(poly[1]-poly[0])+np.linalg.norm(poly[2]-poly[3]))/2;h=(np.linalg.norm(poly[3]-poly[0])+np.linalg.norm(poly[2]-poly[1]))/2
  if back:c[0]*=-1
  center=[float(c[0]),float(c[1]),baseZ+(-1 if back else 1)*height/2];self.add(id,box([float(w),float(h),height],center,min(.2,height/5)),color=color,notes='Own source photograph package footprint and separate height estimate. Original face preserved; no hidden layout/net inference.');tex=self.crop(id+'-source-face',photo,bbox,[int((x1-x0)*4),int((y1-y0)*4)],radiusPx=2);self.label(id+'-source-face',tex,[float(w),float(h)],[center[0],center[1],baseZ+(-1 if back else 1)*(height+.02)],[0,PI if back else 0,0],['photo-'+str(photo),'dimensions']);return [float(c[0]-w/2-.3),float(c[1]-h/2-.3),float(c[0]+w/2+.3),float(c[1]+h/2+.3)]
 def partial(self,scope,first,omitted):
  self.p['modelCompleteness']={'status':'partial','scope':scope,'fullIncludedProductModeled':False};self.p['limitations'].insert(0,first);self.p['omittedComponents']+=omitted
 def hollow(self,id,mouth,normal,ro,ri,depth,color='#363b34'):
  # local cylinder Z goes inward from actual mouth, both ends open
  axis=np.asarray(normal,float);c=(np.asarray(mouth)-axis*depth/2).tolist();rot=[0,90,0]if abs(axis[0])>.9 else[90,0,0]if abs(axis[1])>.9 else[0,0,0]
  self.add(id,cyl(ro,depth,c,rot,cuts=[cyl(ri,depth+2,c,rot)]),color=color);return c
 def terminal(self,prefix,mouth,normal,count=4,pitch=3.96,width=None,height=7.5,depth=8,detached=False):
  # local X along pin row, +Y inward, +Z housing up; turn whole rigid socket about Z
  rot=0 if normal==[0,-1,0]else-PI/2 if normal==[-1,0,0]else PI
  R=np.array([[math.cos(rot),-math.sin(rot),0],[math.sin(rot),math.cos(rot),0],[0,0,1]])
  def world(c):return (R @ np.asarray(c)+np.asarray(mouth)).tolist()
  width=width or count*pitch
  # Individual bounded channels: open mouth, rear conductor recessed to real cavity.
  for i in range(count):
   x=(i-(count-1)/2)*pitch;w=pitch;ch=height-1
   for tag,size,c in [('left',[.35,depth,height],[x-w/2+.175,depth/2,0]),('right',[.35,depth,height],[x+w/2-.175,depth/2,0]),('bottom',[w,depth,.5],[x,depth/2,-height/2+.25]),('top',[w,depth,.5],[x,depth/2,height/2-.25]),('rear',[w,.4,height],[x,depth-.2,0])]:self.add(f'{prefix}-channel-{i}-{tag}',box(size,world(c),rotationDegrees=[0,0,rot*180/PI]),color='#e28626')
   self.add(f'{prefix}-contact-{i}',box([1.2,.16,1.4],world([x,depth-.45,0]),rotationDegrees=[0,0,rot*180/PI]),color='#bfa55b')
   if detached:
    center=world([x,depth*.56,height/2+.12]);self.add(f'{prefix}-screw-{i}',cyl(1,.24,center,cuts=[cyl(.4,.5,center)]),color='#a9aaa1')
  self.p.setdefault('contactProbes',[]).extend({'id':f'{prefix}-{i}','part':f'{prefix}-contact-{i}','normal':normal,'pointMm':world([(i-(count-1)/2)*pitch,depth-.53,0]),'portId':prefix}for i in range(count))
  self.p['connectorAnchors'].append({'id':prefix,'type':'HT3.96-4P','centerMm':mouth,'outwardNormal':normal,'allowConnections':False,'pin1Orientation':'unknown','sourceIds':['photo-front','photo-back','photo-oblique','dimensions'],'notes':'Source-confirmed fixed header or detached included mate. Channel dimensions/hiddendepth estimated; no installation/mating/footprint certification.'})
 def resources(self,grove=False,header=False):
  self.terminal('resource-ht',[-50,15,5],[0,-1,0],height=8,depth=9,detached=True)
  if grove:
   for n,y in enumerate([5,30]):self.grove('resource-hy-'+str(n),[-50,y,18],[PI/2,0,0]if n==0 else[-PI/2,0,PI],'#efeee6',[0,-1,0]if n==0 else[0,1,0],[0,0,1])
  if header:
   self.p['geometryTemplates']['resource-20p-insulator']=box([2.54,2.54,1.5],[0,0,0],.15);self.p['geometryTemplates']['resource-20p-pin']=box([.64,.64,5.32],[0,0,0],chamferTopMm=.12)
   for i in range(20):
    x=(i-9.5)*2.54
    for tag,z,col in [('insulator',1.4,'#292b27'),('pin',2.66,'#bba058')]:self.add(f'resource-20p-{tag}-{i}',{'type':'instance','templateId':'resource-20p-'+tag,'centerMm':[x,42,z]},color=col,notes='Included20P straight2.54header, overall5.32mm official. Detached resource pose, hidden retention/contact fit estimated. Poster2.45mm caption conflicts with official2.54 specification retained.')
  self.p['resourceLayout']={'mode':'detached-inspection','noMatingClaim':True,'prefix':'resource-','scope':'Included functional connectors remain ordinary parts of same purchased SKU, separated for visibility. No extra inventory identity or already installed connection.'}
 def final_layout(self,bodyTarget,bodyTol):
  self.p['subassemblyChecks']=[{'id':'module-body-with-fixed-connectors','excludePrefix':'resource-','targetMm':bodyTarget,'axisTolerancesMm':bodyTol,'sourceIds':['dimensions','photo-front','photo-back','photo-oblique'],'scope':'Independent body source bounds; detached included connector resources excluded only from this subassembly check, not whole-model envelope.'}]
  bounds=([-57.92,-27,-.015],[27,43.27,32.5])if self.sku=='K026-B'else([-57.92,-36.234,0],[27.015,27,19.7]);size=[b-a for a,b in zip(*bounds)];self.p['dimensions']=dict(zip(['width','height','depth'],size));self.p['inspectionLayoutEnvelopeMm']={'min':bounds[0],'max':bounds[1],'sizeMm':size,'method':'Calculated detached-resource display arrangement, independently checked by actual Three completeBox3; never manufacturer nominal dimensions.'}
  return self.emit()
def build_k026():
 p=Plan('K026-B');p.p['nativeCad']['sourceId']='related-base26-stl';p.p['nativeCad']['selectedComponents']=[{'index':0,'file':'related-Base26_Main.stl','sourceId':'related-base26-stl','name':'native-case-floor-corners','role':'shell','color':'#92958f','matrixRows':np.eye(4).tolist()}];p.p['nativeCad']['relatedSourceScope']={'sku':'K026','targetSku':'K026-B','notExactTargetCad':True,'sourceMm':[54,54,27],'caseRimZMm':26,'pegsZMm':27,'preservedScale':1,'sourceBlobUnchangedAcrossTreeCommits':{'18de3bb3087ea617c38642ba3eedd10dc9f17cbf':'039e5af6ca76c29923b5853737ebf76ff42bf772','98f478a296bf1cd28f1adf86e13a711c9ebe02fa':'039e5af6ca76c29923b5853737ebf76ff42bf772'},'notes':'Manufacturer source contains floor and four pillars only. Own v1.1photos support this shared54mm envelope; four removable panels are separate photo-derived estimates. No scaling or hiding missing walls.'}
 # Two brass insert endfaces are independently visible in own bottomphoto4 and disassemblyphoto103. Related CAD supplies ±16mm centering only; no hidden insert/thread invented.
 for x in [-16,16]:
  for face,z in [('bottom',0),('top',3)]:p.add(f'installed-brass-insert-{face}-{x}',cyl(2.3,.03,[x,0,z],cuts=[cyl(1.25,.2,[x,0,z])]),color='#c5a34c',sources=['photo-4','photo-103','related-base26-stp'],notes='One of two photographed installed brass inserts: only visible annular endface reconstructed, radius2.3mm estimated against own54mmcasephoto. Related CAD locates supports atX±16,Y0 and boreR1.25/Z0.2..3; hiddenbarrel/thread/retentionunknown. Top/bottom surfaces belong to same insert, not four fasteners.')
 p.p['provenance']['sourceInterpretationCorrections']=[{'sourceIds':['doc-linked-11','photo-11'],'originalAssessment':'inside case','correctedAssessment':'Underside of loose mechanical DINrailclip, including its two mechanicalsprings; not enclosure floor or batterycontacts. Pure mounting accessory remains excluded standalone; no added batteryfeature or springgeometry.'}]
 # Own disassembled photo supports 4 panels and separate knockouts; hidden clips remain unknown.
 cuts=[box([3,9.8,10],[-26.35,12.6,22.5])]
 for y in [4.5,-1.5,-7.5,-13.5]:cuts.append(box([3,4.6,1.15],[-26.35,y,22]))
 # Closed M12 knockout with three photographed slot segments, not open electrical port.
 for start in [10,130,250]:
  poly=[]
  for radius,angles in [(6,np.linspace(start,start+104,30)),(5.2,np.linspace(start+104,start,30))]:poly += [[-9+radius*math.cos(t*PI/180),11.5+radius*math.sin(t*PI/180)]for t in angles]
  cuts.append({'type':'plate','outlineMm':poly,'depthMm':3,'centerMm':[-26.35,0,0],'rotationDegrees':[90,0,90]})
 p.add('case-panel-dc-knockout',box([1.3,40,24],[-26.35,0,14],cuts=cuts),'shell','#92958f',sources=['photo-102','photo-103','dimensions'],notes='Own target side/disassembled photos: closed M12knockout with3bridges,DCU-cut and4retainer slots. Photo-estimated1.3mm panelthickness, no hidden clip/mating claim.')
 p.add('case-panel-sma-holes',box([40,1.3,24],[0,26.35,14],cuts=[cyl(3.15,3,[x,26.35,17],[90,0,0])for x in [-8,0,8]]),'shell','#92958f',sources=['photo-103','dimensions'],notes='Three visible empty mechanical SMA-sized holes in removable panel. Not installed electricalRFconnectors; positions/depth estimated.')
 p.add('case-panel-plain',box([1.3,40,24],[26.35,0,14]),'shell','#92958f',sources=['photo-103','dimensions'])
 p.add('case-panel-ht',box([40,1.3,24],[0,-26.35,14],cuts=[box([19.4,3,10],[0,-26.35,22.5])]),'shell','#92958f',sources=['photo-103','photo-oblique','dimensions'])
 # Front prototype holes are extracted as visible centers only, no guessed routing.
 quad=[[190,193],[609,191],[609,609],[189,610]];source=p.out/p.photoFiles[101];a=cv2.imread(str(source));grey=cv2.cvtColor(a,cv2.COLOR_BGR2GRAY);found=cv2.HoughCircles(grey,cv2.HOUGH_GRADIENT,1,15,param1=100,param2=12,minRadius=4,maxRadius=8);H=cv2.getPerspectiveTransform(np.float32(quad),np.float32([[-25,25],[25,25],[25,-25],[-25,-25]]));points=[]
 if found is not None:
  for px,py,pr in found[0]:
   if not(225<px<492 and 305<py<578)or grey[round(py),round(px)]>120:continue
   x,y=cv2.perspectiveTransform(np.float32([[[px,py]]]),H)[0,0]
   if -22<x<12 and -22<y<12:points.append([round(float(x),4),round(float(y),4)])
 points=sorted(points);p.p['photoProtoHoleExtraction']={'sourceId':'photo-101','sourceFile':p.photoFiles[101],'sourceSha256':digest(source),'quadXY':quad,'method':'OpenCVHoughCircles1/minDist15,param1=100,param2=12,r4..8; sourceROI225<x<492,305<y<578,centergray<=120; independent worldROI−22<x<12,−22<y<12. Visible drill centers only, display radius0.4mm; no hidden drill/routing claim.','centersMm':points,'radiusMm':.4};assert len(points)>100,len(points)
 outline=[[-25,-23],[-23,-25],[23,-25],[25,-23],[25,23],[23,25],[16,25],[16,23.2],[11.5,23.2],[11.5,25],[-23,25],[-25,23]]
 holes=[circle(1.55,(x,y))for x in [-22,22]for y in [-22,22]]+[circle(.4,pt,16)for pt in points]
 p.unknown(26.5,color='#dfd7a0',outline=outline,holes=holes);p.p['unknownLabelColor']='#20231d';p.male(26)
 p.art(101,quad,27,rects=[[16,-20,22,20]],substrate='#f0efdf')
 backq=[[113,345],[458,145],[687,430],[335,663]];p.art(104,backq,26,'back',rects=[[-25,6,-16,23],[-10,-25,11,-13]],substrate='#bca22c')
 p.hollow('dc35135-outer',[-27,12.6,19.2],[-1,0,0],3.6,1.75,9,'#252821');p.add('dc35135-body',box([10,10.5,9.5],[-21.4,12.6,21.25],.15,cuts=[cyl(1.75,12,[-21.4,12.6,19.2],[0,90,0])]),color='#252821');p.add('dc35135-center-contact',cyl(.675,4,[-23.5,12.6,19.2],[0,90,0]),color='#bfc0b1');p.p.setdefault('contactProbes',[]).append({'id':'dc35135-center','part':'dc35135-center-contact','normal':[-1,0,0],'pointMm':[-25.5,12.6,19.2],'portId':'dc35135'})
 p.terminal('ht-fixed',[0,-27,22],[0,-1,0],height=7.5,depth=8)
 # Raised power parts use own back-photo source faces and bounded height estimates.
 p.add('power-inductor',box([5.5,6.5,3.5],[7.5,20,24.25],.15),color='#666d60',notes='Own oblique source face projects above PCBedge because of packageheight. Separate bounded envelope5.5x6.5x3.5 center[7.5,20], estimated height/pose; do not treat elevatedsourcefaceasPCBplane footprint. No manufacturerinductorCAD/hiddenplacement claim.')
 tex=p.texture('power-inductor-source-face',104,[[211,274],[249,252],[282,292],[244,316]],[440,520]);p.label('power-inductor-source-face',tex,[5.5,6.5],[7.5,20,22.48],[0,PI,0],['photo-104','dimensions'])
 p.chip('power-buck',104,backq,[305,240,360,284],1.1,26,back=True)
 p.resources(grove=True,header=True)
 p.partial('body-and-source-supported-detached-connectors-only','机身与已知功能插头有限预览：附送 RS485↔TTL 功能小板尚未建模（非耗材）；其尺度/厚度和端板仅拼版图可见，不能据此宣称完整套件。',[{'id':'functional-rs485-ttl-daughterboard','kind':'functional-component','quantity':1,'status':'unmodeled','excludedAsConsumable':False,'sourceIds':['official-docs','photo-2'],'reason':'Only independently scaled advertising montage; own dimension/board thickness/orthographic views unavailable. No fabricated miniPCB or installed circuit.'}])
 p.p['limitations'].append('Two loose HY2.0 sockets and 20Pheader are detached included resources, custom expansion sites remain unpopulated. No defaultUART/I2C assignment or installedRS485hub.')
 p.p['presentation']['inspectionGroups']=[{'id':'related-frame-inspection','parts':['native-case-floor-corners',*[f'installed-brass-insert-{face}-{x}'for x in [-16,16]for face in ['bottom','top']]],'offsetMm':[0,0,-23],'sourceIds':['photo-103'],'notes':'View-only separation of related mechanical frame; panels and electrical assembly remain rigid; source mounting/teardown unknown.'}]
 return p.final_layout([54,54,34.05],[.3,.3,2])
def build_m130():
 p=Plan('M130');p.frame(13.2,'#292c29',ports=[box([3,10,10],[-26.3,13.5,8]),box([3,18,8],[-26.3,-4,7.8]),box([3,6,4],[-26.3,-18,8.2]),box([29,3,12],[0,-26.3,6.8])]);p.unknown(13.7,color='#252925',label={'size':[14,3],'center':[-6,23.1,14.24],'rotationZRadians':0});p.male(13.2);p.female(13.2);p.heads(14.5)
 frontq=[[176,134],[625,130],[628,584],[176,590]];backq=[[195,141],[626,139],[626,580],[195,582]]
 p.art(5,frontq,14.2,rects=[[16,-20,22,20]],circles=[(x,y,2)for x in [-18,18]for y in [-22,22]],substrate='#252925')
 p.art(6,backq,13.2,'back',rects=[[16,-20,22,20],[-25,-20,-20,20],[-12,-12,8,11],[-8,15,15,25],[6,-7,15,13],[-15,-25,15,-18]],substrate='#252925')
 # Manufacturer-linked shared drawing and own female photo: narrowTOP, widerBOTTOM.
 outer=[[-11.4,-3.8],[11.4,-3.8],[10,4.8],[-10,4.8]];inner=[[-9.4,-2.6],[9.4,-2.6],[8.5,3.6],[-8.5,3.6]]
 p.add('db9f-metal-shell',{'type':'plate','outlineMm':outer,'holesMm':[inner],'depthMm':7.6,'centerMm':[0,-31,6.8],'rotationDegrees':[90,0,0]},color='#b8bdb5',notes='Own M130photo9 female Dshape lower rowwider:4upper5lower. Shared dimension sheet only gross dimensions; hidden profile/depth estimates, no maleM131 copying or fit claim.')
 centers=[(n,(i-(count-1)/2)*2.77,6.8+(-1.42 if n==0 else 1.42))for n,count in enumerate([5,4])for i in range(count)]
 holes=[circle(.62,(x,z-6.8))for _,x,z in centers]
 p.add('db9f-insulator',{'type':'plate','outlineMm':inner,'holesMm':holes,'depthMm':2,'centerMm':[0,-33.4,6.8],'rotationDegrees':[90,0,0]},color='#242823')
 for i,(_,x,z)in enumerate(centers):
  p.add('db9f-contact-'+str(i),cyl(.55,.24,[x,-32.28,z],[90,0,0],cuts=[cyl(.28,.6,[x,-32.28,z],[90,0,0])]),color='#b99f52');p.p.setdefault('contactProbes',[]).append({'id':'db9f-'+str(i),'part':'db9f-contact-'+str(i),'normal':[0,-1,0],'pointMm':[x+.42,-32.4,z],'portId':'db9f','notes':'Female annular contact offset+.42mm; centerline remains an empty socket hole, no solid male peg.'})
 flangehole={'type':'plate','outlineMm':outer,'depthMm':3,'centerMm':[0,-27.3,6.8],'rotationDegrees':[90,0,0]};p.add('db9f-metal-flange',box([31,1.2,11],[0,-27.3,6.8],.3,cuts=[flangehole]),color='#b8bdb5');p.add('db9f-rear-body',box([25.5,6.5,9.5],[0,-23.8,6.8],.3),color='#292d26')
 for x in [-12.5,12.5]:p.add('db9f-hex-standoff-'+str(x),{'type':'plate','outlineMm':circle(2.45,n=6),'holesMm':[circle(1.2)],'depthMm':9.234,'centerMm':[x,-31.617,6.8],'rotationDegrees':[90,0,0]},color='#b8bdb5',notes='Own photo2/9 source visible twohex female fasteners. R/hidden thread estimated, no certified M3/#4-40 mate.')
 p.hollow('dc5521-outer',[-27,13.5,8],[-1,0,0],4,2.75,9,'#252921');p.add('dc5521-body',box([9,9,10],[-21.5,13.5,8],.2,cuts=[cyl(2.75,12,[-21.5,13.5,8],[0,90,0])]),color='#252921');p.add('dc5521-center-contact',cyl(1,4,[-23,13.5,8],[0,90,0]),color='#bcbeb1');p.p['contactProbes'].append({'id':'dc5521-center','part':'dc5521-center-contact','normal':[-1,0,0],'pointMm':[-25,13.5,8],'portId':'dc5521'})
 p.terminal('ht-fixed',[-27,-4,7.8],[-1,0,0],height=7.5,depth=8)
 # All package faces from target M130 photo6; no substitute installed vendor CAD.
 for name,bbox,height in [('isolated-transceiver',[370,259,518,433],7.1),('isolated-supply',[295,144,470,207],10.16),('power-inductor',[483,144,522,184],2.2)]:p.chip(name,6,backq,bbox,height,13.2,back=True)
 for name,y in [('rx',9),('tx',-2.8)]:
  p.add('gpio-dip-'+name,box([7.5,6.2,1.8],[10.2,y,12.3],.15),color='#292d27')
  for i in range(5):p.add('gpio-dip-'+name+'-lever-'+str(i),box([.65,2,.4],[10.2+(i-2)*1.25,y,11.2]),color='#ebe8d8',notes='Own photo6 two5positionDIP banks. Static source appearance; switch state/power routing not implemented.')
 p.add('normal-cross-switch-body',box([2,5,2.5],[-25.5,-18,8.2],.1),color='#a3a598');p.add('normal-cross-switch-slider',box([.6,2.3,1.5],[-26.7,-18,8.2]),color='#252922')
 tex=p.texture('rs232f-original-side-paper',8,[[315,391],[655,386],[657,538],[317,542]],[1020,456],radiusPx=20);p.label('rs232f-original-side-paper',tex,[29.7,13],[27.015,-6.5,6.6],[PI/2,PI/2,0],sources=['photo-8','dimensions']);p.p['derivedParts'][-1]['supportPart']='case-open-frame'
 p.resources();p.p['completenessEvidence']={'functionalMateModeled':'IncludedHT3.96-4P as detached resource, source confirmed ownphoto2/7. No omitted functional plug.','engineeringUnknown':'Hidden actual board/contact and rear mating details estimated; target visual preview only.'}
 p.p['limitations'].append('M130 exact femaleDB9, own MORNSUNprinted transceiver face retained; linkedVISOM TD301D232H family dimensions are only bounded reference, not proof of installed vendor or unverified net/fit equivalence.')
 p.p['presentation']['inspectionGroups']=[{'id':'case-inspection','parts':['case-open-frame','rs232f-original-side-paper'],'offsetMm':[0,0,-18],'sourceIds':['photo-back','photo-oblique'],'notes':'View-only case separation; electrical assembly and detached resources rigid, reset exact. No certified teardown sequence.'}]
 return p.final_layout([54,63.23,19.7],[.25,.25,.25])
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('skus',nargs='*',choices=IDS);a=ap.parse_args()
 for sku in a.skus or IDS:
  plan=(build_k026 if sku=='K026-B'else build_m130)();print(json.dumps({'sku':sku,'native':len(plan['nativeCad']['selectedComponents']),'recipes':len(plan['geometryRecipes']),'textures':len(plan['textures']),'sources':len(plan['provenance']['sources']),'status':'plan only, not verified'}),flush=True)
if __name__=='__main__':main()
