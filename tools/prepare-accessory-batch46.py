#!/usr/bin/env python3
"""Freeze reviewed batch046 source/UV/CSG/native plans; no geometry generation.
Fresh HTTP receipts must already exist (acquire-accessory-batch46.py). Plans are
static reconstruction recipes, not electrical/guest simulation or 1:1 hardware CAD.
"""
import argparse,copy,hashlib,json,math,re,shutil
from pathlib import Path
import numpy as np,cv2
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];TAU=math.tau;PI=math.pi
PARAMS=json.load(open(ROOT/'research/batch46-context/geometry-recovery.json'))
IDS={s:PARAMS[s]['id']for s in ['A122','M003-V21','M137','A014','A180']}
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def put(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2,default=lambda v:v.item()if isinstance(v,np.generic)else v.tolist())+'\n')
def box(s,c,r=0,**kw):return dict(type='box',sizeMm=s,centerMm=c,radiusMm=r,**kw)
def cyl(r,h,c,rot=[0,0,0],**kw):return dict(type='cylinder',radiusMm=r,heightMm=h,centerMm=c,rotationDegrees=rot,**kw)
def circle(r,c=(0,0),n=64):return [[round(c[0]+r*math.cos(TAU*i/n),6),round(c[1]+r*math.sin(TAU*i/n),6)]for i in range(n)]
def xyrot(e):
 x,y,z=e;sx,cx,sy,cy,sz,cz=math.sin(x),math.cos(x),math.sin(y),math.cos(y),math.sin(z),math.cos(z)
 return np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])
def rigid(t,e=[0,0,0]):
 m=np.eye(4);m[:3,:3]=xyrot(e);m[:3,3]=t;return m.tolist()
class Plan:
 def __init__(self,sku):
  self.sku=sku;self.cfg=PARAMS[sku];self.id=IDS[sku];self.raw=ROOT/'research/batch46-inputs'/self.id;self.out=ROOT/'web/platform/assets'/self.id;self.out.mkdir(parents=True,exist_ok=True);self.sources=[];self.retained={};self.archives={};self.failed=[]
  for f in sorted(self.raw.glob('*.receipt.json')):
   receipt=json.load(open(f))
   if receipt['status']!='fetched':self.failed.append(receipt);continue
   file=self.raw/receipt['archiveName'];assert file.exists()and digest(file)==receipt['sha256'];assert len(file.read_bytes())==receipt['bytes']
   self.sources.append(receipt)
   if file.suffix.lower()=='.html':
    # Preserve article facts/links plus exact original acquisition identity;
    # unrelated public footer/nav is not deployed or silently rewritten.
    if receipt['id']=='official-docs':
     article=json.load(open(self.raw/'article.json'));excerpt={'originalAcquisition':receipt,'article':{k:v for k,v in article.items()if k!='sourceReceipt'},'scope':'Verbatim parsed product-article text/tables/links/images; unrelated site footer/nav omitted. Original HTTP SHA/bytes remain above, this JSON is separately hashed derivative.'}
     name='official-docs-excerpt.json';put(self.out/name,excerpt);self.keep(self.out/name);self.archives[receipt['id']]={'file':name,'sha256':digest(self.out/name),'originalHttpSha256':receipt['sha256'],'originalBytes':receipt['bytes'],'method':'product article extraction, separate derived archive, original HTTP receipt unchanged'}
    continue
   data=file.read_bytes()
   if file.suffix.lower()in ['.c','.h','.cpp','.hpp','.md','.ini','.txt']or file.name.startswith('LICENSE'):
    text=data.decode('utf8');text='\n'.join(line.rstrip(' \t\r')for line in text.splitlines())+'\n';text=re.sub(r'\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b','[public-contact-omitted]',text,flags=re.I);public=text.encode()
    if public!=data:self.archives[receipt['id']]={'file':file.name,'sha256':hashlib.sha256(public).hexdigest(),'originalHttpSha256':receipt['sha256'],'originalBytes':len(data),'bytes':len(public),'method':'Public-source derivative normalizes line endings/trailing whitespace and replaces public-contact strings; acquisition identity unchanged'}
    (self.out/file.name).write_bytes(public)
   else:shutil.copyfile(file,self.out/file.name)
   self.keep(self.out/file.name)
  self.article=json.load(open(self.raw/'article.json'))
  self.alias('official-docs','official-docs');self.photoFiles={int(s['id'][6:]):s['archiveName']for s in self.sources if re.fullmatch(r'photo-\d+',s['id'])}
  for role in ['front','back','oblique']:
   n=self.cfg['photos'][role];assert n in self.photoFiles,(sku,role,n,'source photo unavailable');self.alias('photo-'+role,'photo-'+str(n))
  dims=[s for s in self.sources if s['kind']=='dimension-drawing'];assert dims,(sku,'dimension drawing absent')
  target=next((s for s in dims if Path(s['archiveName']).suffix.lower()=='.pdf'),dims[0]);self.alias('dimensions',target['id']);self.alias('dimensions-pdf',target['id'])
  if sku=='M003-V21':self.alias('photo-bundle','photo-2')
  self.p=dict(schemaVersion='1',id=self.id,sku=sku,title=self.article['text'][0],kind='source-backed-visual-accessory',dimensions=dict(zip(['width','height','depth'],self.cfg['sizeMm']),unit='mm'),referenceDimensions={'caseMm':self.cfg.get('caseEnvelopeMm',[54,54,self.cfg.get('caseHeight',self.cfg['sizeMm'][2])]),'scope':'Independent exact-SKU official dimensions; conflicting summary tables retained. Photo estimates are not manufacturing tolerance.'},nativeCad={'sourceId':None,'matrixRows':np.eye(4).tolist(),'scale':1,'selectedComponents':[],'search':{'commit':'18de3bb3087ea617c38642ba3eedd10dc9f17cbf','treeFile':'manufacturer-tree.json','treeSha256':self.retained.get('manufacturer-tree.json'),'sku':sku,'entries':996,'truncated':False,'exactTargetCompleteCad':False,'documentLinkedStructure':sku=='A180','notes':'Manufacturer complete pinned tree reviewed. Four older exact target SKUs have no suitable native full CAD; A180 documentation explicitly links related K151 structural files, not full electrical assembly.'}},omittedComponents=[],retainedInputs=self.retained,sourceArchives=self.archives,textures=[],surfacePatches=[],derivedParts=[],geometryRecipes=[],geometryTemplates={},connectorAnchors=[],presentation={'bodySizeMm':self.cfg.get('bodyDrawingMm',self.cfg.get('caseEnvelopeMm',[54,54,self.cfg.get('caseHeight',self.cfg['sizeMm'][2])])),'inspectionGroups':[]},referencePhotos=[{'sourceId':'photo-'+r,'file':self.photoFiles[self.cfg['photos'][r]],'view':r}for r in ['front','back','oblique']],mountClearanceLocationsMm=[],provenance={'repository':'https://github.com/m5stack/M5_Hardware','commit':'18de3bb3087ea617c38642ba3eedd10dc9f17cbf','sourceLicense':'Manufacturer source license retained. Original product photos/PDFs retain original authors copyright, not relicensed as project MIT. Firmware source licensing retained separately. Estimated display reconstruction is not manufacturer target engineering CAD.','sources':self.sources,'failedAcquisitions':self.failed,'recovery':'Fresh acquisition and reconstructed recipe after lost unpublished046checkpoint; no old artifact/CPU hash reused.'},limitations=['Static visual-only accessory preview. No guest protocol, power conversion, GNSS/RF, motion, LED or electrical simulation implemented.','PCB engineering/hidden routing, full mounting and purchased hardware revision UNKNOWN; visible photo envelope/height estimates do not establish full PCB CAD.','No per-port physical pin1/mating certification; allowConnections=false and no connected cables. Interface knowledge does not certify host/electrical compatibility.','CPU render/Three checks are qualitative geometry review only; no browser/WebGL/1:1fit or physical hardware verification.'])
  self.p['reproducer']={'file':'tools/rebuild-accessory-batch46.py','sha256':digest(ROOT/'tools/rebuild-accessory-batch46.py')}
  self.p['prepare']={'file':'tools/prepare-accessory-batch46.py','sha256':digest(__file__),'parameterFile':'research/batch46-context/geometry-recovery.json','parameterSha256':digest(ROOT/'research/batch46-context/geometry-recovery.json')}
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
 def emit(self):
  for f in self.raw.glob('failure-log-*.json'):self.p['provenance']['failedAcquisitions']+=json.load(open(f))
  tree=json.load(open(self.raw/'manufacturer-tree.json'));assert not tree.get('truncated');assert len(tree['tree'])==996
  self.p['nativeCad']['search']['exactPaths']=[x['path']for x in tree['tree']if x['path'].startswith('Products/'+self.sku+'_')or x['path'].startswith('Products/'+self.sku+'-')]
  put(self.out/'model-plan.json',self.p);return self.p
def build_a122():
 p=Plan('A122');c=p.cfg
 cuts=[box([49.2,49,14.5],[0,.4,6.6],3),box([4.78,4.2,2.76],[0,-26.1,12.6621]),box([31,10,2.7],[0,23.2,14.7])]+[box([10.5,4.2,5],[x,-26.1,12.7])for x in [-11.5,11.5]]+[cyl(2.425,7,[x,-24,4],[90,0,0])for x in [-8,0,8]]+[cyl(1.535,24,[x,-22,8])for x in [-22,22]]
 p.add('case-battery-tray',box([54,54,16],[0,0,8],5,cuts=cuts),'shell','#696e69')
 for i,y in enumerate([-9.5,1.5,12.5]):p.add('case-battery-divider-'+str(i),box([42,.8,8.5],[0,y,9.6],.15),'shell','#696e69',notes='Separate source-visible AAA tray divider after subtraction, reaches existing tray floor; no hidden union erased by cavity.')
 p.unknown(16.5,holes=[circle(1.535,(x,-22))for x in [-22,22]]);p.male(16);p.heads(17.25)
 p.art(7,[[185,191],[611,191],[611,617],[185,617]],17,rects=[[16,-20,22,20]],circles=[(x,y,2)for x in [-18,18]for y in [-22,22]])
 for name,x,color,crop in [('b',-11.5,'#202722',[234,418,332,450]),('c',11.5,'#15b5ce',[467,418,568,450])]:
  p.grove('grove-'+name,[x,-26.5,12.6],[PI/2,0,0],color,[0,-1,0],[0,0,1]);tex=p.crop('grove-'+name+'-original-guide',6,crop,[392,128]);p.label('grove-'+name+'-original-guide',tex,[9.4,2.7],[x,-27.03,8.8],[PI/2,0,0])
 tex=p.crop('switch-original-paper',6,[357,362,449,424],[368,248],excludeSourcePolygons=[[[378,381],[428,381],[428,410],[378,410]]]);p.label('switch-original-paper',tex,[8.8,5.9],[0,-27.04,12.9],[PI/2,0,0]);p.add('power-switch-fixed-body',box([4.4,3,2.8],[0,-25.5,12.8]),color='#272b26');p.add('power-switch-fixed-slider',box([1.8,.8,2.3],[-1,-26.65,12.8]),color='#c0c4b6')
 for i in range(12):
  x=(i-5.5)*2.54;p.add('expansion12-female-'+str(i),box([2.54,6.7,2.54],[x,22.6,14.7],.08,cuts=[box([1.4,6.1,1.4],[x,23.1,14.7])]),color='#242a25');p.add('expansion12-contact-'+str(i),box([.7,.15,.7],[x,20,14.7]),color='#bd9e50')
 for id,crop,out,size,center in [('expansion-original-guide',[231,398,559,476],[984,234],[31.4,7.5],[0,27.03,9.5]),('base-original-paper',[231,481,560,520],[987,117],[31.5,3.7],[0,27.03,3.8])]:
  tex=p.crop(id,5,crop,out);p.label(id,tex,size,center,[PI/2,PI,0])
 for n,y in enumerate([-15,-4,7,18]):
  sign=-1 if n%2==0 else 1;points=[]
  for t in np.linspace(0,5*TAU,120):
   r=2.5-1.7*t/(5*TAU);points.append([sign*(21.6-3*t/(5*TAU)),y+r*math.cos(t),7.3+r*math.sin(t)])
  p.add('aaa-empty-spring-'+str(n),{'type':'tube-path','pointsMm':points,'radiusMm':.2,'radialSegments':8},color='#b7b9ad');p.add('aaa-empty-flat-terminal-'+str(n),box([.35,4.8,5],[-sign*22.7,y,7.3],.12),color='#b7b9ad')
 red=c['redBottomPanel'];rcuts=[cyl(1,2,[x,4,.3])for x in [-16,-8,0,8,16]]+[cyl(1.55,2,[0,y,.3])for y in [-6,14]]+[box([1.2,2.5,2],[x,y,.3])for x in [-18.9,-10.8,10.8,18.9]for y in [-6.2,14.6]]
 p.add('red-bottom-panel',{'type':'plate','outlineMm':red['outline'],'depthMm':.65,'centerMm':[0,0,.5],'cuts':rcuts},'component','#c53429',notes='Exact target photograph red bottom panel visible polygon/holes; fixed color, hidden material/engineering unknown. Not part of recolorable gray tray.')
 q=red['texture'];H=cv2.getPerspectiveTransform(np.float32(q['quad']),np.float32([[0,0],[1005,0],[1005,844],[0,844]]));alpha=cv2.perspectiveTransform(np.float32(q['sourceAlphaPolygon'])[None],H)[0].tolist();exclude=[]
 for e in q['ellipseExclusionsSource']:
  x,y=e['c'];r=e['r'];v=cv2.perspectiveTransform(np.float32([[[x-r,y-r],[x+r,y+r]]]),H)[0];exclude.append([*v[0],*v[1]])
 rects=[[[x-6,y-12],[x+6,y-12],[x+6,y+12],[x-6,y+12]]for x in [239,309,490,559]for y in [275,447]]
 tex=p.texture('red-panel-original-face',8,q['quad'],q['outputPx'],alphaPolygonPixels=alpha,excludeEllipses=exclude,excludeSourcePolygons=rects);p.label('red-panel-original-face',tex,q['labelSize'],q['labelCenter'],q['labelEulerRadians'])
 for y in [-6,14]:p.add('red-panel-brass-'+str(y),cyl(2.1,.8,[0,y,.15],cuts=[cyl(1.5,2,[0,y,.15])]),color='#b29345')
 for x in [-18.9,-10.8,10.8,18.9]:
  for y in [-6.2,14.6]:p.add(f'aaa-visible-metal-{x}-{y}',box([1.05,2.2,.45],[x,y,.45]),color='#bbbba9')
 for upper,xs,y in [(True,[-19,19],23),(False,[-13,13],-24.1)]:
  for x in xs:p.add(f'back-pad-{upper}-{x}',box([8,3.2,.3],[x,y,0],.8),color='#252c26')
 # Target source PDF vector recess, not a recreated font.
 import fitz
 from shapely.geometry import LineString
 from shapely.ops import unary_union,polygonize
 source=p.source('dimensions');file=source['archiveName'];page=fitz.open(p.out/file)[0];roi=fitz.Rect(683,330,714,349);lines=[];indices=[]
 for i,d in enumerate(page.get_drawings()):
  if not roi.contains(d['rect']):continue
  for item in d['items']:
   assert item[0]=='l';points=[tuple(round(v,1)for v in point)for point in item[1:]]
   if len(set(points))>1:lines.append(LineString(points));indices.append(i)
 polys=[x for x in polygonize(unary_union(lines))if x.area>1];scale=(775.9965-622.9256)/54;cx=(622.9256+775.9965)/2;polygons=[[[-(x-cx)/scale,(354.9024-y)/scale-27]for x,y in list(poly.exterior.coords)[:-1]]for poly in polys];assert len(polygons)==2
 spec={'sourceFile':file,'sourceSha256':source['sha256'],'pageIndex':0,'roiPoints':[683,330,714,349],'curveSamples':17,'endpointRoundingDecimalPlaces':1,'sourceBodyBoundsXPoints':[622.9256,775.9965],'sourceBodyNominalWidthMm':54,'sourceBodyBottomYPoints':354.9024,'sourceBodyNominalHeightMm':54,'drawingIndices':sorted(set(indices)),'polygonsMm':polygons};p.p['drawingContourExtractions']=[spec];put(p.out/'bottom-logo-vector.json',spec);p.keep(p.out/'bottom-logo-vector.json')
 p.add('gray-front-bottom-ledge',box([50.5,10.2,1.2],[0,-21.6,.6],.5,cuts=[cyl(1.535,4,[x,-22,.6])for x in [-22,22]]+[{'type':'plate','outlineMm':poly,'depthMm':.3,'centerMm':[0,0,.04]}for poly in polygons]),'shell','#696e69',notes='Target bottom ledge and M5 recess from exact source PDF vector contours; no regenerated manufacturer glyphs.')
 for x in [-14,14]:p.add('rear-strip-head-'+str(x),cyl(1.2,.35,[x,-20.5,.1],cuts=[{'type':'plate','outlineMm':circle(.55,(x,-20.5),6),'depthMm':.25,'centerMm':[0,0,-.02]}]),color='#aeb0a2')
 p.p['presentation']['inspectionGroups']=[{'id':'bottom-panel-source-view','parts':['red-bottom-panel','red-panel-original-face','red-panel-brass--6','red-panel-brass-14','back-pad-True--19','back-pad-True-19'],'offsetMm':[0,0,-24],'sourceIds':['photo-back','photo-oblique'],'notes':'Separate photographed red back panel for view only; metal contacts/tray stay rigid, hidden fasteners/teardown unknown.'}]
 return p.emit()
def build_gps():
 p=Plan('M003-V21');p.frame(6.6,'#777d76',[box([7,4.5,4.5],[7,26.2,5.1])]);p.unknown(7.1);p.male(6.6);p.female(6.6);p.heads(7.9)
 front=p.cfg['pcb']['frontArt'];back=p.cfg['pcb']['backArt'];heads=[(x,y,2)for x in [-18,18]for y in [-22,22]];p.art(3,front['quad'],7.6,rects=[[16,-20,22,20]],circles=heads)
 exclude=[[16,-20,22,20]]
 for chip in p.cfg['backChips']:exclude.append(p.chip(chip['id'],7,back['quad'],chip['sourceBbox'],chip['height'],6.6))
 for bank in p.cfg['dipBanks']:
  n=bank['positions'];x,y=bank['centerXY'];w,h=bank['sizeWH'];id='dip-fixed-'+str(n);p.add(id,box([w,h,2.8],[x,y,5.2],.12),color='#242a24');tex=p.crop(id+'-original-face',7,bank['faceCrop'],[int((bank['faceCrop'][2]-bank['faceCrop'][0])*3),int((bank['faceCrop'][3]-bank['faceCrop'][1])*3)]);p.label(id+'-original-face',tex,[w,h],[x,y,3.78],[0,PI,0]);exclude.append([x-w/2-.3,y-h/2-.3,x+w/2+.3,y+h/2+.3])
  for i in range(n):p.add(id+'-static-lever-'+str(i),box([.95,2.8,.5],[x+(i-(n-1)/2)*2.54,y,3.55],.05),color='#dedfd1')
 p.art(7,back['quad'],6.6,'back',rects=exclude,extra={'excludeSourcePaths':[{'points':[[504,348],[498,391],[472,440],[434,487],[411,533],[397,560]],'widthPx':24}]})
 p.add('installed-coax',{'type':'tube-path','pointsMm':p.cfg['installedCoax']['points'],'radiusMm':.45},color='#1e251e');p.add('ufl-visible-envelope',cyl(1.15,1.3,[5.4,12.3,4]),color='#c1a458')
 p.add('sma-flange',box([15.6,1.5,3.6],[7,27.6,4.7]),color='#b49a52');p.add('sma-threaded-barrel',cyl(2.65,8.1,[7,32.55,4.7],[90,0,0],cuts=[cyl(1.65,10,[7,32.55,4.7],[90,0,0])]),color='#b49a52')
 for i,y in enumerate(np.linspace(31.4,36.5,10)):p.add('sma-thread-ring-'+str(i),cyl(2.85,.16,[7,float(y),4.7],[90,0,0],cuts=[cyl(2.6,.3,[7,float(y),4.7],[90,0,0])]),color='#bda358')
 for x in [1,13]:p.add('sma-flange-visible-head-'+str(x),cyl(1.5,.6,[x,27.7,7]),color='#b7b9ad')
 s=p.cfg['sidePaper'];tex=p.crop('gps-side-original-paper',8,s['crop'],s['outputPx']);p.label('gps-side-original-paper',tex,s['size'],s['center'],s['euler'])
 p.partial('main-module-without-included-functional-antenna','未装附送功能天线的机身有限预览；随附1m有源GPS/BD天线头几何尚未建模（非耗材）。',[{'id':'functional-antenna','name':'Included activeGPS/BD antenna1m','kind':'functional-component','listedAsIncluded':True,'excludedAsConsumable':False,'dimensionsMm':None,'geometryStatus':'not-modeled','reason':'Included antenna head/cable geometry insufficiently constrained by own photographs/dimensions; retained as functional gap.','sourceIds':['official-docs','photo-bundle']}]);return p.emit()
def build_pps():
 p=Plan('M137');p.frame(13.2,'#bb3f2c',[box([12.4,4.4,12.3],[x,-26.3,7.3])for x in [-9.5,9.5]]+[cyl(3,6,[0,25,9.65],[90,0,0])],[-1]);p.unknown(13.7);p.male(13.2);p.female(13.2);p.heads(14.5)
 f=p.cfg['pcb']['frontArt'];b=p.cfg['pcb']['backArt'];p.art(3,f['quad'],14.2,rects=[[16,-20,22,20]],circles=[(x,y,2)for x in [-18,18]for y in [-22,22]])
 p.add('back-toroid-core',{'type':'torus','majorRadiusMm':6.5,'minorRadiusMm':2,'centerMm':[-5.7,1.5,9]},color='#252b21')
 for i in range(18):
  a=TAU*i/18;points=[]
  for t in np.linspace(0,TAU,28):
   r=6.5+2.3*math.cos(t);ang=a+.035*math.sin(t);points.append([-5.7+r*math.cos(ang),1.5+r*math.sin(ang),9+2.3*math.sin(t)])
  p.add('back-toroid-winding-'+str(i),{'type':'tube-path','pointsMm':points,'radiusMm':.45,'radialSegments':8},color='#b78e3b',notes='Own visible winding appearance envelope only; winding count/pose are photo estimates, not electrical inductor CAD.')
 exclude=[[16,-20,22,20],[-8,-6,18,12],[-25,17,25,25],[-14,-25,-3,-12],[3,-25,14,-12]]
 for n,can in enumerate(p.cfg['backCans']):
  x0,y0,x1,y1=can['sourceBbox'];H=cv2.getPerspectiveTransform(np.float32(b['quad']),np.float32([[-25,25],[25,25],[25,-25],[-25,-25]]));v=cv2.perspectiveTransform(np.float32([[[.5*(x0+x1),.5*(y0+y1)]]]),H)[0,0];x,y=-float(v[0]),float(v[1]);r=(x1-x0)/351*25;h=can['height'];id='back-capacitor-'+str(n);p.add(id,cyl(r,h,[x,y,13.2-h/2]),color='#aeb3aa');tex=p.crop(id+'-actual-top',6,can['sourceBbox'],[(x1-x0)*4,(y1-y0)*4],shape='ellipse');p.p['surfacePatches'].append({'id':id+'-actual-top-surface','supportPart':id,'boundsMm':[x-r,y-r,x+r,y+r],'side':'back','supportZRangeMm':[13.2-h-.005,13.2-h+.005],'texture':tex,'sourceIds':['photo-back','dimensions'],'substrate':'actual-capacitor-source-visible-face'});exclude.append([x-r-.3,y-r-.3,x+r+.3,y+r+.3])
 for chip in p.cfg['backChips']:exclude.append(p.chip(chip['id'],6,b['quad'],chip['sourceBbox'],chip['height'],13.2))
 p.art(6,b['quad'],13.2,'back',rects=exclude)
 for x,color in [(-9.5,'#c83020'),(9.5,'#252b24')]:
  p.add('banana-fixed-body-'+str(x),box([11,11.4,11.5],[x,-22.1,7.65],.5),color=color);p.add('banana-hollow-barrel-'+str(x),cyl(5.45,14.5,[x,-34.25,7.65],[90,0,0],cuts=[cyl(2,16,[x,-34.25,7.65],[90,0,0])]),color=color);p.add('banana-inner-metal-'+str(x),cyl(2.1,10,[x,-35,7.65],[90,0,0],cuts=[cyl(1.9,11,[x,-35,7.65],[90,0,0])]),color='#b89b4b')
 p.add('dc5521-fixed-hollow-body',box([10,9,8],[0,22.5,9.2],.12,cuts=[cyl(3,6,[0,24.3,9.65],[90,0,0])]),color='#232920');p.add('dc5521-center-pin',cyl(1.05,5.7,[0,24.1,9.65],[90,0,0]),color='#b49a50')
 s=p.cfg['sidePaper'];tex=p.crop('pps-side-original-paper',9,s['crop'],s['outputPx']);p.label('pps-side-original-paper',tex,s['size'],s['center'],s['euler']);p.p['limitations'].append('Output extends beyond54x54raw table; exact source side dimension/photo68.5mm is retained separately.100Wcontinuous150Wpeak and Vin-Vout constraints are hardware documentation, not simulated power behavior.');return p.emit()
def build_a014():
 p=Plan('A014');c=p.cfg;case=c['case'];cuts=[box([49,49,6.8],[0,0,5.4],3.2)]+[box([10.5,4.2,5.6],[x,26.1,5.4])for x in [-9.4,9.4]]+[cyl(1.6,12,[x,y,4])for x in [-22,22]for y in [-22,22]]+[cyl(2.5,3.8,[x,y,1.7])for x,y in case['lego10holes']['xy']]+[box([17.7,19.5,1.15],[0,0,.45],1.3),cyl(2.1,2.3,[-5.75,22,1])]
 p.add('case-m5go-bottom',box([54,54,8],[0,0,4],5,cuts=cuts),'shell','#afb3ac',notes='A014 own sources:54mm gray base/8mmcase/tenLEGO holes/central recess/single observed M3blindhole. Position/depth/hiddenwalls estimates; not Bottom2/Bottom3 CAD inheritance.')
 for x,y in c['bottomDetails']['centralRims']['xy']:p.add(f'lego-central-rim-{x}-{y}',cyl(2.9,.65,[x,y,.85],cuts=[cyl(2.5,2,[x,y,.85])]),'shell','#afb3ac')
 for x in [-14,14]:
  for y in [-18,18]:p.add(f'bottom-dark-magnet-region-{x}-{y}',cyl(4.55,.2,[x,y,.07]),color='#222b26')
 for i,x in enumerate([-3.81,-1.27,1.27,3.81]):p.add('bottom-gold-pogo-'+str(i),cyl(.7,.28,[x,-20.7,-.02]),color='#b3933f',notes='Four actual source bottom gold pogo contacts.2.54pitch estimated against own8mmLEGO spacing; source signals independent, physicalpin1 uncertified.')
 p.add('single-bottom-m3-brass',cyl(2.1,2,[-5.75,22,.9],cuts=[cyl(1.5,2.4,[-5.75,22,.9])]),color='#b29239',notes='Only single actual bottom M3hole shown. Position+/-0.7mm and blind depth estimated; two included loose screws do not imply two bottom holes.')
 for x in [-12,12]:p.add('bottom-small-dark-'+str(x),cyl(1.1,.2,[x,-22.5,0]),color='#202a22')
 for x,y in [[-22,22],[22,-22]]:p.add(f'actual-rear-head-{x}-{y}',cyl(1.2,.4,[x,y,.3],cuts=[{'type':'plate','outlineMm':circle(.55,(x,y),6),'depthMm':.3,'centerMm':[0,0,.1]}]),color='#aeb0a3')
 holes=[circle(1.6,(x,y))for x in [-22,22]for y in [-22,22]]+[[[-12.5,-18.5],[12.5,-18.5],[12.5,18.5],[-12.5,18.5]]];p.unknown(8.5,'#e7e8dd',holes=holes);p.p['unknownLabelColor']='#263a30';p.male(8.5);p.heads(9.3)
 for x in [-22,22]:p.add('front-observed-brass-nut-'+str(x),cyl(2,1.6,[x,22,9.6],cuts=[cyl(1.5,2,[x,22,9.6])]),color='#b19345')
 art=c['pcb']['frontArt'];exclude=[[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]for x0,y0,x1,y1 in art['excludeSourcePolygonsAsBboxes']];p.art(1,art['quad'],9,rects=art['excludeRectangles'],circles=[(x,y,2.3)for x in [-18,18,-22,22]for y in [-22,22]],extra={'excludeSourcePolygons':exclude},substrate='#e7e8dd')
 s=c['knownWhiteCoatingPatch'];tex=p.crop('pcb-known-white-coating',1,s['sourceCrop'],s['outputPx'],radiusPx=0);p.label('pcb-known-white-coating',tex,s['labelSize'],s['center'],notes='Observed white coating appearance on the already-present source-visible PCB face. No paper rectangle, extra thickness, plastic backing or guessed hidden structure.')
 s=c['originalM5goInk'];tex=p.texture('m5go-original-ink',1,s['quad'],s['outputPx'],radiusPx=1,excludeRectangles=s['excludeOutputRectangles'],darkInkAlpha=s['darkInkAlpha']);p.label('m5go-original-ink',tex,s['labelSize'],s['center'],notes='Original sourceM5GO glyph shape with deterministic dark-ink alpha; nearby unrelated pad/case pixels removed. Placement+/-1.5mm due oblique parallax. No regenerated font/paper rectangle.')
 s=c['visibleInstalledPack'];p.add('functional-500mah-pack',box(s['size'],s['center'],s['radius']),color='#d1d0c0',notes='Only source-visible wrapped portion of installed functional500mAh battery. XY23.5x35.5+/-2mm/exposedheight3+/-1mm estimated from own photo. Hidden continuation/BMS/fullpack thickness unknown, partial declared.')
 t=s['texture'];tex=p.texture('battery-original-foil',1,t['quad'],t['outputPx'],radiusPx=50);p.label('battery-original-foil',tex,t['labelSize'],t['center'])
 for x,color,name in [(-9.4,'#202820','b'),(9.4,'#16a9be','c')]:p.grove('grove-'+name,[x,26.4,5.4],[-PI/2,0,0],color,[0,1,0],[0,0,-1])
 for x in [-26.25,26.25]:p.add('visible-side-optics-'+str(x),box([1.6,35.5,2.2],[x,0,6.2],.5),role='optics',color='#d1e3d6')
 for x in [-23.9,23.9]:
  for i in range(5):p.add(f'visible-unlit-led-{x}-{i}',box([2.5,2.5,1.1],[x,(i-2)*6.8,6.4]),role='optics',color='#e8e8d5',notes='Ten source-visible unlit package envelopes; spacing/height estimates. No guest-driven LED output/index claim.')
 p.add('visible-microphone-envelope',box([2.5,1.7,1.3],[0,-25.5,7],.1),color='#30372d')
 omitted=c['completeness']['omitted'];p.partial(c['completeness']['scope'],'主体与可见电池包覆的有限预览；内置500mAh功能电池的隐藏延续/完整厚度尚未建模（非耗材），不能将可见3mm露出高度当整电池厚度。',omitted);return p.emit()
def build_a180():
 p=Plan('A180');c=p.cfg;nativeNames={}
 for item in c['native']['parts']:
  file='cad-'+item['sourceFile'];assert file in p.retained,(file,'missing source');sid=next(s['id']for s in p.sources if s['archiveName']==file);e=[math.radians(item['rotationXDegrees']),0,math.radians(item['rotationZDegrees'])];m=rigid(item['translationMm'],e);name='native-'+Path(item['sourceFile']).stem.removeprefix('StackChan-').lower();nativeNames[item['sourceFile']]=name
  p.p['nativeCad']['selectedComponents'].append({'index':0,'file':file,'sourceId':sid,'name':name,'matrixRows':m,'role':'optics'if'LightGuide'in file else'shell','color':item['color'],'material':{'opacity':.72}if'LightGuide'in file else{}})
 p.p['nativeCad']['sourceId']=p.p['nativeCad']['selectedComponents'][0]['sourceId']
 p.p['omittedComponents'] +=[{'id':'source-cad-unposed-'+Path(f).stem.lower(),'kind':'structural-source-component','name':f,'geometryStatus':'unposed','reason':'Document-linked print/loose structure retained; source does not establish installed pose, no floating or guessed assembly.','sourceIds':[next(s['id']for s in p.sources if s['archiveName']=='cad-'+f)]}for f in c['native']['unposedSourceFiles']]
 for x in [-8.95,9.05]:
  for y in [-26,18]:p.add(f'base-cover-visible-head-{x}-{y}',cyl(1.75,.6,[x,y,1.5],cuts=[{'type':'plate','outlineMm':circle(.75,(x,y),6),'depthMm':.35,'centerMm':[0,0,1.7]}]),color='#a6aa9d')
 outline=[[-23,-25],[23,-25],[25,-23],[25,23],[23,25],[-23,25],[-25,23],[-25,-23]];holes=[circle(1.55,(x,y))for x in [-22,22]for y in [-22,22]]+[circle(.43,(x,(i-7)*2.54),32)for x in [17.78,20.32]for i in range(15)]
 p.p.update(boardOutlineMm=outline,boardHolesMm=holes,photoEnvelopeMm=[50,50]);q=c['mainPcb'];texture=p.texture('power-pcb-original-front',3,q['sourceFrontQuad'],[1200,1200],boardSide='front',excludeSourcePolygons=q['photoTexture']['excludeSourcePolygons'],excludeSourcePaths=[{'points':x['points'],'widthPx':x['widthPixels']}for x in q['photoTexture']['excludeSourcePaths']],excludeEllipses=q['photoTexture']['ellipseExclusionOutputBboxes'])
 p.add('pcb-main',{'type':'plate','outlineMm':outline,'holesMm':holes,'depthMm':1,'rotationDegrees':[90,0,0],'centerMm':[0,-30.15,41.9]},'pcb','#244e39',notes='UNKNOWN main power PCB engineering. Source-visible50mm face and estimated1mmthickness inXZ; front appearance sourcephoto/backgreen visible only, hidden routing/actual board drilling unknown.',texture=None)
 p.label('power-pcb-original-front',texture,[50,50],[0,-30.67,41.9],[PI/2,0,0],notes='Original rectified source appearance on existing visible PCB plane,20micron separation only. No paper/plastic backing or invented internal geometry; holes/components explicitly alpha-masked.')
 u=q['unknown'];p.label('pcb-unknown-main','pcb-unknown.png',u['size'],u['center'],u['euler'],notes='Independent readable UNKNOWN on actual source-visible estimated power-board face; no factory marking claim.')
 for i in range(15):
  for j,x in enumerate([17.78,20.32]):
   z=41.9+(i-7)*2.54;p.add(f'mbus-male-insulator-{i}-{j}',box([2.54,1.5,2.54],[x,-32.4,z],.12),color='#222922');p.add(f'mbus-male-pin-{i}-{j}',box([.64,5.5,.64],[x,-33.4,z]),color='#b59943')
 for x in [-18,18]:
  for z in [19.9,63.9]:p.add(f'power-pcb-visible-head-{x}-{z}',cyl(1.65,.65,[x,-30.95,z],[90,0,0],cuts=[{'type':'plate','outlineMm':circle(.8,n=6),'depthMm':.3,'rotationDegrees':[90,0,0],'centerMm':[x,-31.2,z]}]),color='#b2b4a4')
 for x,color,name in [(-11.5,'#222923','b'),(11.5,'#0cb0c0','c')]:p.grove('grove-'+name,[x,-33.5,70.47],[0,0,PI],color,[0,0,1],[0,-1,0])
 s=c['frontOriginalPaper'];tex=p.crop('power-board-original-paper',3,s['crop'],s['outputPx']);p.label('power-board-original-paper',tex,s['labelSize'],s['center'],s['euler'])
 s=c['visibleLongCap'];tex=p.crop('visible-long-cap-original-face',3,s['sourceCrop'],s['outputPx']);p.add('visible-long-cap-envelope',cyl(2.8,11.1,[0,-33.45,39.3]),color='#232b23',texture=None)
 p.p['surfacePatches'].append({'id':'visible-long-cap-original-surface','supportPart':'visible-long-cap-envelope','projection':'xz','boundsMm':[-2.8,33.75,2.8,44.85],'side':'front','supportZRangeMm':[33.4,36.3],'normalRangeMm':[-36.4,-33.3],'texture':tex,'sourceIds':['photo-front','dimensions'],'substrate':'actual-capacitor-source-visible-envelope'})
 for i,color in enumerate(c['fourFixedUsbWires']['colors']):
  dz=i*.65;points=[[3.4,-33,31+dz],[-3,-33.4,32+dz],[-10,-33.6,35+dz],[-17,-33.9,40+dz],[-23,-33.4,44+dz]];p.add('fixed-usb-wire-'+str(i),{'type':'tube-path','pointsMm':points,'radiusMm':.32,'radialSegments':8},color=color,notes='Source-visible fixed four-wireUSB pigtail, bounded folded pose estimated; no simulated connected cable, not a Grove/UART line.')
 p.add('fixed-usb-pigtail-white-plug',box([3.5,3,5.2],[-24,-33.4,45],.3),color='#e2e4d6')
 p.add('pcb-touch',box([43,37,1],[0,-10,65.9],.4),'pcb','#214b37',notes='UNKNOWN estimated roof touchPCB visible envelope; no board routing/actual layer/full outline certification.');p.label('pcb-unknown-touch','pcb-unknown.png',[13,2.7],[0,3,65.37],[0,PI,0],notes='Independent UNKNOWN on underside of estimated touch board. Annotation moved toY+3 within the same existing board to remain readable from accessible expanded back view; board/assembly unchanged. No manufacturer glyph or full internal reconstruction claim.')
 p.add('visible-fpc8-envelope',box([4,1,13],[6,-23,56.5],.1),color='#bd9a56')
 p.add('base-usb-c-hollow-shell',box([9,4.5,3],[.05,22.1,6],1.3,cuts=[box([8.1,5,2.2],[.05,22.7,6],1)]),color='#acb1a7');p.add('base-usb-c-tongue',box([6.4,3.7,.6],[.05,21.9,6],.15),color='#272d25')
 for x in [-10.95,11.05]:p.add('rear-cover-head-'+str(x),cyl(1.8,.6,[x,22.32,13.5],[90,0,0],cuts=[{'type':'plate','outlineMm':circle(.85,n=6),'depthMm':.3,'rotationDegrees':[90,0,0],'centerMm':[x,22.55,13.5]}]),color='#b3b7aa')
 side=c['sidePaper'];p.crop('side-paper-uv-reference',6,side['sourceCrop'],side['outputPx'],radiusPx=12);native=next(n for n in p.p['nativeCad']['selectedComponents']if n['name']==nativeNames['StackChan-MainBody.stl'])
 paperIds=[]
 for fragment in side['fragments']:
  center=fragment['center'];e=fragment['euler'];worldToLabel=np.linalg.inv(np.asarray(rigid(center,e))).tolist();id=fragment['id'];paperIds.append(id)
  spec={'sourceFile':native['file'],'sourceSha256':p.retained[native['file']],'nativeToWorld':native['matrixRows'],'worldToLabel':worldToLabel,'labelSizeMm':[6,43],'paperGapMm':.015,'planeToleranceMm':.005}
  tex=p.crop(id,6,side['sourceCrop'],side['outputPx'],radiusPx=12,nativePlanarSupportAlpha=spec);p.label(id,tex,[6,43],center,e,notes='Full unchanged source paper UV clipped only to actual native MainBody planar triangles at27/26.8mm. Four fragments follow existing steps, preserve whole print; no plastic backing/native geometry alteration.')
 p.p['paperSupportRecovery']={'unclippedReference':'side-paper-uv-reference.webp','nativePart':native['name'],'fragments':paperIds,'rejectedFlatPlacement':side['rejectedFlatDiagnostic'],'status':'must rerun actual current support check; historical support counts are a retained negative result only'}
 p.p['presentation']['inspectionGroups']=[{'id':'native-mainbody-view','parts':[nativeNames['StackChan-MainBody.stl'],nativeNames['StackChan-LightGuideBar-A.stl'],nativeNames['StackChan-LightGuideBar-B.stl'],*paperIds],'offsetMm':[0,15,15],'sourceIds':['photo-back','photo-oblique'],'notes':'View separation of source native case/optics/paper only; electrical parts rigid, hidden mounts/teardown uncertified.'},{'id':'native-rearcover-view','parts':[nativeNames['StackChan-ServoSideCover.stl']],'offsetMm':[0,20,0],'sourceIds':['photo-back'],'notes':'Source-visible rear cover view separation; reset exact, no full servo assembly claim.'}]
 omitted=[{**x,'id':['functional-550mah-battery','functional-yaw-servo','functional-pitch-servo'][i],'kind':'functional-component','geometryStatus':'not-modeled','reason':'Own source confirms included functional part but full dimensions/assembly pose not sufficiently constrained; no guessed geometry.','sourceIds':['official-docs','photo-2','photo-back']}for i,x in enumerate(c['completeness']['omitted'])]
 p.partial('body-limited-with-incomplete-included-functional-components','机身有限预览；内置550mAh功能电池、偏航与俯仰反馈舵机完整几何尚未建模（非耗材），结构CAD不代表全套完整。',omitted);p.p['externalProjectionToleranceMm']={'x':.25,'y':.6,'z':.25,'scope':'A180 own photo fitted cap/USB projectionYestimate only; native meshes remain rigid/unscaled.'};return p.emit()
BUILDERS={'A122':build_a122,'M003-V21':build_gps,'M137':build_pps,'A014':build_a014,'A180':build_a180}
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('skus',nargs='*',choices=BUILDERS);a=ap.parse_args()
 for sku in a.skus or BUILDERS:
  p=BUILDERS[sku]();print(json.dumps({'sku':sku,'id':p['id'],'retainedInputs':len(p['retainedInputs']),'sourceReferences':len(p['provenance']['sources']),'geometryRecipes':len(p['geometryRecipes']),'nativeParts':len(p['nativeCad']['selectedComponents']),'status':'frozen-plan; model not yet generated or verified'}),flush=True)
if __name__=='__main__':main()
