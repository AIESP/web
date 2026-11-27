#!/usr/bin/env python3
"""Source-bounded partial A035 visual reconstruction using locked inputs.
Requires current receipts, verified photo identities and explicit estimated dimensions.
"""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np, trimesh, cv2
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon, Point
from accessory_expansion_asset import Asset, ROOT, write, box, cyl, group, mesh as from_shape
IDS=['m5stack-led-strip-a035','m5stack-led-strip-a035b','m5stack-led-strip-a035c','m5stack-led-strip-a035d','m5stack-led-strip-a035e']
FONT=Path('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf')
FONT_SHA256='0d3c03d1b667192f91223660a3163325cf83132662fe4d9f7d6e596bf7a995c2'
def rect(w,h):return [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]
class StripAsset(Asset):
 def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
  m=q if isinstance(q,trimesh.Trimesh)else from_shape(q)
  smooth=trimesh.graph.smooth_shade(m,angle=math.radians(20),facet_minarea=None)
  key=lambda t:hashlib.sha256(b''.join(sorted(x.astype('<f8').tobytes()for x in t.triangles))).hexdigest()
  assert key(m)==key(smooth)
  return super().add(name,smooth,role,color,sourceIds,basis,**extra)
def repeated(template,centers):
 items=[]
 for c in centers:
  m=template.copy();m.apply_translation(c);items.append(m)
 return trimesh.util.concatenate(items)
def end_board(a,name,n,y,points,holePixels,rotation):
 w,h=240,384;M=cv2.getPerspectiveTransform(np.float32(points),np.float32([[0,0],[w,0],[w,h],[0,h]]))
 image=np.asarray(Image.open(a.source_photo(n)).convert('RGB'));out=cv2.warpPerspective(image,M,(w,h));texture=name+'.webp';Image.fromarray(out).save(a.out/texture,lossless=True)
 a.textures.append(dict(file=texture,sourceId='photo-'+str(n),sourceCornersPixels=points,outputPixels=[w,h],homographyRows=M.tolist(),physicalSizeMm=[10,16],method='Shared-family end-board planar photo rectification; display dimensions are bounded estimates, not per-SKU CAD/contact mapping.'))
 q=box(10,16,.8,y=y,z=-.8);outline=Polygon(rect(10,16))
 for x in [-5,5]:
  for yy in [-4,4]:
   q=q.cut(cyl(.8,.84,x=x,y=y+yy,z=-.82));outline=outline.difference(Point(x,yy).buffer(.8,resolution=16))
 holes=[]
 for hp in holePixels:
  uv=cv2.perspectiveTransform(np.float32([[hp]]),M)[0,0];x=uv[0]/w*10-5;yy=8-uv[1]/h*16
  q=q.cut(cyl(.34,.84,x=-float(x),y=y+float(yy),z=-.82));holes.append(Point(float(x),float(yy)).buffer(.35,resolution=16))
 a.add(name+'-board',q,'pcb','#b7c3a3',['photo-'+str(n)],notes='Estimated family end-board shape/notches and visible source hole locations only; electrical local numbering unknown.')
 shape=outline
 for hole in holes:shape=shape.difference(hole)
 assert shape.geom_type=='Polygon'
 a.photo_surface(name+'-back-print',texture,[list(p)for p in list(shape.exterior.coords)[:-1]],[0,y,-.815],[.1,0,.5,0,1/16,.5],['photo-'+str(n)],holes=[[list(p)for p in list(h.coords)[:-1]]for h in shape.interiors],rotation=(0,math.pi,0),notes='Shared-family printed back face clipped to estimated board/notches/holes; production revision/thickness unknown.')
 port=name+'-grove';a.grove(port,[0,y+(11 if name=='output-end'else-11),-3.4],rotation=rotation,color='#eeeede',photo=n);a.derived[-1]['housingVariant']='open-roof'
 a.derived[-1]['notes']+=' Shared-family open roof on strip back side; output normal+Y/input−Y, local up−Z. Pin-color numbering is unknown.'
 marker=name+'-unknown-front'
 a.derived.append(dict(id=marker,kind='label',texture='unknown-end-pcb-label.webp',geometry=dict(sizeMm=[8,4],centerMm=[0,y+(2 if name=='input-end'else-2),.015],rotation=[0,0,0]),basis='unknown',sourceIds=[],notes='Project-authored UNKNOWN/PCB disclosure on the undocumented front face. Not manufacturer printing or a known board layout. Placed away from the three through holes, side notches and flex overlap; known reverse printing is retained separately.'))
 return [name+'-board',name+'-back-print',port,marker],dict(name=name,sourceId='photo-'+str(n),sourceCornersPixels=points,homographyRows=M.tolist(),holesDisplayMm=[list(q.centroid.coords)[0]for q in holes],outlineDisplayMm=[list(p)for p in list(outline.exterior.coords)[:-1]])
def build(id,out):
 a=StripAsset(id,out);p=a.plan;L=p['flexSpanMm'];N=p['ledCount'];positions=[(i+.5)*L/N-L/2 for i in range(N)]
 a.add('flexible-strip',box(10,L,.4),'pcb','#f2f0e8',['official-docs','photo-4','photo-6'],notes='Nominal10mm width/variant length as illustrative flex span;0.4±0.3mm thickness/uniform pitch estimated. End inclusion in nominal source length is undefined.')
 a.add('backing-adhesive-appearance',box(10,L,.04,z=-.04),'component','#c3a776',['photo-1','photo-6'],notes='Family brown backing appearance, not measured adhesive thickness or all-revision print.')
 base=trimesh.creation.box(extents=[3.5,3.5,1.2]);base.apply_translation([0,0,1.0]);a.add('led-packages',repeated(base,[[0,y,0]for y in positions]),'component','#e9e9dd',['official-docs','photo-6'],notes='Exact variant count,3.5mm footprint per current3535text;1.2±0.8mm height bounded estimate, not old-photo package CAD.',declaredCount=N)
 lens=trimesh.creation.cylinder(radius=1.1,height=.06,sections=32);lens.apply_translation([0,0,1.63]);a.add('led-diffuser-faces',repeated(lens,[[0,y,0]for y in positions]),'component','#ebe5c7',['photo-6'],notes='Opaque unlit family-inspired lens face estimate, no emitted light or exact subpart.',declaredCount=N)
 pad=trimesh.creation.cylinder(radius=.72,height=.025,sections=20);pad.apply_translation([0,0,.4125]);centers=[[x,(positions[i]+positions[i+1])/2,0]for i in range(N-1)for x in [-3.5,0,3.5]]
 a.add('visible-pad-pattern',repeated(pad,centers),'component','#c1885d',['photo-6'],notes='Shared-family copper-colored display pattern, not calibrated pad count/pitch or PCB netlist.',declaredCount=len(centers),material=dict(metalness=.55,roughness=.4))
 passive=trimesh.creation.box(extents=[.75,1.45,.45]);passive.apply_translation([3.55,0,.625]);a.add('small-passive-pattern',repeated(passive,[[0,y,0]for y in positions]),'component','#595e56',['photo-6'],notes='Estimated small passive appearance, no electrical identity/value claimed.',declaredCount=N)
 output,orpt=end_board(a,'output-end',7,L/2+6,p['sourceQuads']['output-end-back']['sourcePixels'],[[436,400],[415,459],[393,515]],(-math.pi/2,0,0))
 inp,irpt=end_board(a,'input-end',8,-L/2-6,p['sourceQuads']['input-end-back']['sourcePixels'],[[640,449],[606,487],[569,527]],(math.pi/2,0,math.pi))
 assert hashlib.sha256(FONT.read_bytes()).hexdigest()==FONT_SHA256,'Pinned project UNKNOWN raster font differs'
 label=Image.new('RGBA',(256,128),(0,0,0,0));draw=ImageDraw.Draw(label);font=ImageFont.truetype(str(FONT),46)
 for text,yy in [('UNKNOWN',38),('STACKUP',94)]:draw.text((128,yy),text,font=font,anchor='mm',fill='#34362e')
 label.save(a.out/'unknown-back-label.webp',lossless=True);a.textures.append(dict(file='unknown-back-label.webp',sourceId=None,kind='generated-unknown-disclosure',method='Project UNKNOWN/STACKUP disclosure raster, DejaVuSansMono-Bold46,256×128 transparent canvas; not manufacturer printing.'))
 a.derived.append(dict(id='unknown-back-structure',kind='label',texture='unknown-back-label.webp',geometry=dict(sizeMm=[8,4],centerMm=[0,0,-.046],rotation=[0,math.pi,0]),basis='unknown',sourceIds=[],notes='Project-authored UNKNOWN/STACKUP, not manufacturer printing.'))
 front=Image.new('RGBA',(256,128),(0,0,0,0));fd=ImageDraw.Draw(front)
 for text,yy in [('UNKNOWN',38),('PCB',94)]:fd.text((128,yy),text,font=font,anchor='mm',fill='#34362e')
 front.save(a.out/'unknown-end-pcb-label.webp',lossless=True);a.textures.append(dict(file='unknown-end-pcb-label.webp',sourceId=None,kind='generated-unknown-disclosure',method='Project UNKNOWN/PCB front-face disclosure, DejaVuSansMono-Bold46,256×128 transparent canvas; not manufacturer printing.'))
 alpha=np.asarray(front.getchannel('A'));frontSamples=[[(x+.5)/256,(y+.5)/128]for y in range(2,128,4)for x in range(2,256,4)if alpha[y,x]>16]
 groups=[group('flexible-span',['flexible-strip','backing-adhesive-appearance','unknown-back-structure'],[0,0,-8],['official-docs','photo-6'],'Flat inspection span, not certified reel/bend.'),group('led-components',['led-packages','led-diffuser-faces','visible-pad-pattern','small-passive-pattern'],[0,0,8],['official-docs','photo-6'],'Exact count; estimated pitch/heights/passives.'),group('input-assembly',inp,[0,-8,0],['photo-8'],'White family input, no enabled cable.'),group('output-assembly',output,[0,8,0],['photo-7'],'Black family extension, no enabled cable.')]
 verification=a.finish(groups);mp=a.out/'model.json';m=json.load(open(mp));m['sourceTransform']=None;m['dimensions'].pop('sourceId',None);m['dimensions'].update(scope='inspection-layout-estimated-envelope',basis='calculated',method='Illustrative nominalflex span plus estimated end assemblies, not official whole-product dimensions.');m['manufacturerNominalDimensions']=p['officialDimensions'];m['modelCompleteness']=p['visualCompleteness'];m['sourceReconstruction']=dict(manufacturerCAD=False,officialLengthAndCount=True,actualSKUPhoto=False,sharedFamilyPhotoRevision='unknown',pose='Straight unrolled inspection display',physicalFit='unknown',guestExecution=False);m['ledStripDisplay']=dict(sku=p['sku'],ledCount=N,flexSpanMm=L,centersYmm=positions,packageFootprintMm=[3.5,3.5],packageBodyHeightMm=1.2,sourceEstimates=p['geometryEstimates'],sourceBoardReviews=[irpt,orpt]);m['projectUnknownLabels']=dict(frontTexture='unknown-end-pcb-label.webp',frontAlphaSamplesUv=frontSamples,frontSizeMm=[8,4],scope='Project disclosure on undocumented end-board faces, not manufacturer print or layout.');m['provenance'].update(cadStatus='No exactA035 CAD in checked fixed official tree; independent bounded family-photo/nominaltext reconstruction, no manufacturer/sibling geometry.',sourceLicense='Project-authored estimated geometry; official family photos are not relicensed as projectMIT.');m['presentation']['focusTargets']=p.get('focusTargets',[]);write(mp,m);verification.update(modelSha256=hashlib.sha256(mp.read_bytes()).hexdigest(),scope='Partial visual reconstruction only; no guest, physical insertion or calibrated manufacturing verification.');return verification
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('id',choices=IDS+['all']);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--write-evidence',action='store_true');a=ap.parse_args()
 for id in IDS if a.id=='all'else[a.id]:
  report=build(id,a.output/id)
  if a.write_evidence:write(ROOT/'docs/platform/evidence'/id/'verification.json',report)
  print(id,report['geometrySha256'],flush=True)
if __name__=='__main__':main()
