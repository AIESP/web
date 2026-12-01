#!/usr/bin/env python3
"""Offline exact-source Source045 reconstructions, per-SKU, visual only.

Original manufacturer CAD is not claimed. Own retained photos/drawings and all
unknown/estimated mechanics are explicit in the local source-locked model plan.
"""
import argparse,hashlib,json,math
from pathlib import Path
import numpy as np,trimesh
import cv2
from shapely.geometry import Polygon,box as polygon_box
from PIL import Image,ImageDraw
from accessory_expansion_asset import ROOT,Asset,box,cyl,circle,group,write,cq
IDS=['m5stack-atomic-dtu-lorawan-cn470-a152']
def rect(w,h):return[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]
def axis_cyl(r,d,c,axis='y'):
 q=cyl(r,d)
 if axis=='y':q=q.rotate((0,0,0),(1,0,0),-90)
 elif axis=='x':q=q.rotate((0,0,0),(0,1,0),90)
 return q.translate(c)
def poly(points,d,z=0):return cq.Workplane('XY').polyline(points).close().extrude(d).translate((0,0,z))
def unknown_marker(a):
 # Small source-independent bitmapfont, retained as generatorcode. Avoids
 # browser/OSfont substitution and the generic48pxcanvas's tinyletters.
 glyphs={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001'],'S':['01111','10000','10000','01110','00001','00001','11110'],'T':['11111','00100','00100','00100','00100','00100','00100'],'A':['01110','10001','10001','11111','10001','10001','10001'],'C':['01111','10000','10000','10000','10000','10000','01111'],'P':['11110','10001','10001','11110','10000','10000','10000'],'H':['10001','10001','10001','11111','10001','10001','10001'],'E':['11111','10000','10000','11110','10000','10000','11111'],'I':['11111','00100','00100','00100','00100','00100','11111'],'G':['01111','10000','10000','10111','10001','10001','01111'],'/':['00001','00010','00010','00100','01000','01000','10000'],' ':['00000']*7}
 im=Image.new('RGBA',(512,128),(0,0,0,0));draw=ImageDraw.Draw(im)
 for text,scale,y in[('UNKNOWN',8,7),('STACKUP / HEIGHTS',5,84)]:
  x=(512-(len(text)*6-1)*scale)//2
  for ch in text:
   for j,row in enumerate(glyphs[ch]):
    for i,bit in enumerate(row):
     if bit=='1':draw.rectangle([x+i*scale,y+j*scale,x+(i+1)*scale-1,y+(j+1)*scale-1],fill=(227,230,223,255))
   x+=6*scale
 im.save(a.out/'project-unknown-back.png',optimize=False)
 a.textures.append({'file':'project-unknown-back.png','basis':'unknown','sourceIds':[],'method':'Script-retained5x7bitmapfont;512x128RGBA, foreground227/230/223, transparentbackground. ProjectUNKNOWNdisclosure, not manufacturerartwork.'})
def cn470(a):
 p=a.plan;sources=['doc-image-14','photo-8'];gray='#969a93';rear=[];front=[];board=[];antenna=[]
 # Exact drawing:60mm body/24nominalwidth,19.2lowerend,28.7fullend.
 # Wall/floor/seam/depth are explicitly estimated, not native CAD.
 q=box(24,60,16.7,z=2.5,r=3).cut(box(21.4,57.4,16,z=3.7,r=1.7))
 # Real lower terminal aperture and opposite originalAtom Grove opening.
 q=q.cut(box(17.8,5,7.6,y=-29,z=8.5)).cut(box(10.4,5,5.9,x=1.0,y=30,z=20.1))
 # Drawing paired rearbores:16pitch,24fromlowerend. Their upper front
 # opening is constrained at the casefloor. A rearcasebore does not prove
 # an alignedPCBhole; the ownfrontphoto shows intactPCB at these locations.
 for x in[-8,8]:q=q.cut(cyl(2.425,20,x=x,y=-6,z=2.3)).cut(cyl(3.05,.55,x=x,y=-6,z=2.45))
 q=q.cut(cyl(1.6,1.55,y=2,z=2.3)).cut(cyl(1.9,1.55,y=-14,z=2.3))
 # Three literal separated annular slots, not one giant circular hole.
 for angle in[0,120,240]:
  points=[]
  for t in np.linspace(angle+7,angle+113,30):points.append([5.9*math.cos(math.radians(t)),2+5.9*math.sin(math.radians(t))])
  for t in np.linspace(angle+113,angle+7,30):points.append([5.15*math.cos(math.radians(t)),2+5.15*math.sin(math.radians(t))])
  q=q.cut(poly(points,1.55,2.3))
 # Rear side apertures and real lower open fork/semicircular neck.
 for x in[-9.8,9.8]:
  for y in[2,22]:q=q.cut(box(1.65,4.8,1.55,x=x,y=y,z=2.3))
 q=q.cut(box(17.2,2.15,1.55,y=-26.5,z=2.3)).cut(cyl(1.5,1.55,y=-28.0,z=2.3))
 # Own drawing glyph trace, actual recess in rear plastic, not grey paper.
 for row in json.loads((a.src/'drawing-m5-outline.json').read_text())['polygons']:
  cut=poly(row['outline'],.23,2.47)
  for hole in row['holes']:cut=cut.cut(poly(hole,.25,2.46))
  q=q.cut(cut)
 a.add('shell-base',q,'shell',gray,sources,basis='image-measurement',notes='Exact target drawing/photo-constrained60x24 lowercase. Paired16pitch bores, segmented12mm pattern, openlowerfork and ownM5 trace. Floor2.5/seam/walls/boresdepth estimated; internal ribs/spring/fit unknown.');rear+=['shell-base']
 # The prominent M5STACK sidepaper is a real separatepaper, not greyplastic
 # baked onto a box. Ownphoto9 projectivequad is retained and stays oncase.
 source=np.array(Image.open(a.source_photo(9)).convert('RGBA'));quad=np.array([[262.7,330.3],[337.3,431.3],[341.3,463.7],[266.3,367.7]],dtype=np.float32);target=np.array([[0,0],[511,0],[511,127],[0,127]],dtype=np.float32);H=cv2.getPerspectiveTransform(quad,target);warped=cv2.warpPerspective(source,H,(512,128),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));paper=Image.fromarray(warped);alpha=Image.new('L',paper.size,0);ImageDraw.Draw(alpha).rounded_rectangle([0,0,511,127],radius=4,fill=255);paper.putalpha(alpha);paper.save(a.out/'side-paper.webp',lossless=True)
 a.textures.append({'file':'side-paper.webp','sourceId':'photo-9','sourceQuadPx':quad.tolist(),'targetSizePx':[512,128],'homographySourceToTexture':H.tolist(),'physicalSizeMm':[24,5.6],'alpha':'Ownpaperquadrilateralonly,4px roundedcorners; greycase/sourcebackgroundexcluded','method':'OpenCV linearperspectivecorrection of exactCN470gallery9; estimatedphysicalplacement, not sourcegeometrycalibration.'})
 a.derived.append({'id':'side-paper','kind':'label','texture':'side-paper.webp','geometry':{'sizeMm':[24,5.6],'centerMm':[-12.015,8,12.5],'rotation':[math.pi/2,-math.pi/2,0]},'basis':'image-measurement','sourceIds':['photo-9','doc-image-14'],'notes':'ActualM5STACKwhitepaper on flatlowercaseleftwall;24x5.6/Y8/Z12.5 estimated±1mm. Rigidlygroupedwithcase, never withPCB. Originalpaperpixels retained; no greyplasticprojected assticker.'});rear+=['side-paper']
 # Rear DIN fixing is visibly separate stepped plastic. No spring/hinge
 # mechanism is invented; the holes remain open in the actual geometry.
 outer=box(16.8,20.3,2.6,y=19.4,z=0,r=.7).cut(box(13.4,18.8,3,y=20.0,z=-.1,r=.7))
 a.add('rear-din-guide-frame',outer,'shell',gray,['photo-5','photo-8','doc-image-14'],notes='Ownphoto rear stepped Uguide. Width/height/depth and hiddenattachment estimated; rigid visualization, not a validated movingDINlatch.');rear+=['rear-din-guide-frame']
 outline=[[-9.5,9.6],[-9.5,27.0],[-4.6,34.3],[4.6,34.3],[9.5,27.0],[9.5,9.6]]
 paddle=poly(outline,1.55,.3)
 paddle=paddle.cut(cyl(4.1,2,y=26.0,z=.1)).cut(box(2.8,6.6,2,y=30.4,z=.1,r=1.25))
 # Source two slit/tine boundaries and lower rectangular notch.
 for x in[-5.2,5.2]:paddle=paddle.cut(box(1.2,9.6,2,x=x,y=21.2,z=.1,r=.5))
 paddle=paddle.cut(box(3.5,2.3,2,y=10.0,z=.1))
 a.add('rear-hook-paddle',paddle,'shell',gray,['photo-5','photo-8','doc-image-14'],notes='Rear hook silhouette/keyedhole and two long slots follow ownrear views. Shape/depth boundedestimate; neck/flexure/springassembly and fit unknown.');rear+=['rear-hook-paddle']
 for x in[-8.7,8.7]:
  key='rear-lower-guide-'+str(x);q=box(2.0,4.1,2.5,x=x,y=-23.1,z=.2,r=.35).cut(box(.85,3.0,1.3,x=x,y=-23.3,z=.1))
  a.add(key,q,'shell',gray,['photo-5','photo-8'],notes='Two source-visible lowerclipfeet with open centers; bounded depth, nohiddenfastening or liveclipbehavior.');rear.append(key)
 cover=box(24,33,9.5,y=13.5,z=19.2,r=3).cut(box(21.4,31.7,8.4,y=13.25,z=19.1,r=1.7))
 cover=cover.cut(box(10.5,4.7,6,x=1,y=30,z=20.0))
 for x in[-11.5,11.5]:cover=cover.cut(box(1.4,2.4,2.4,x=x,y=19,z=19.1))
 a.add('shell-top-cover',cover,'shell',gray,['doc-image-14','photo-2','photo-3'],notes='OwnCN470 raisedcover and portcutout;33mm coverlength/hiddenwall estimate. Maxfront28.7mm from drawing, no inherited EU868/NBIoT CAD.');front+=['shell-top-cover']
 a.paper('front-paper',2,[297,159,514,474],[21.5,31],[0,13.3,28.715],radiusMm=.5,notes='ActualCN470 paperonly from ownfrontphoto, no fullbody or shadow stretch. Paperedge/placement estimate, clipping to rounded cover support independently checked.');front+=['front-paper']
 # Visible board surface, own estimated planarcarrier; no hidden board shape,
 # boardrouting or componentheights inferred from schematic/nearby products.
 pcb=box(20.4,23.4,.8,y=-13.3,z=17.8,r=.7).cut(cyl(1.0,1.1,x=.4,y=-13.35,z=17.7))
 a.add('pcb-main',pcb,'pcb','#287269',['photo-2','photo-3','doc-image-14'],notes='Only bounded exposedPCB carrier.20.4x23.4/thickness0.8/Z estimated; hiddenPCB area not fabricated. Ownfrontphoto has onevisiblecentralhole. Rearcasebores do not establishPCBholes; no inventedpairedboardnotches. Layout/stackup/heights unknown.');board+=['pcb-main']
 texture=a.crop('visible-pcb-face',2,[306,481,502,682],size=[20.4,23.4])
 holes=[circle(.4,-.05,1.02)]
 # Photo includes the sockets: exclude them from the PCB print texture so
 # dark/contact shading is not projected onto separate socket geometry.
 holes.extend([[[6.45,-11.71],[9.55,-11.71],[9.55,2.8],[6.45,2.8]],[[-9.55,-11.71],[-6.45,-11.71],[-6.45,.2],[-9.55,.2]]])
 # Boundary-intersecting exclusions are real outline notches; they are not
 # invalidinnerholes. Rounded photo support lies within the actualPCBfillet.
 surface=polygon_box(-9.48,-10.98,9.48,10.98).buffer(.68,quad_segs=32)
 for hole in holes:surface=surface.difference(Polygon(hole))
 regions=[surface]if surface.geom_type=='Polygon'else sorted(surface.geoms,key=lambda p:-p.area)
 for i,region in enumerate(regions):
  key='visible-pcb-face'if i==0 else'visible-pcb-face-'+str(i)
  a.photo_surface(key,texture,[list(x)for x in list(region.exterior.coords)[:-1]],[0,-13.3,18.605],[1/20.4,0,.5,0,1/23.4,.5],['photo-2'],holes=[[list(x)for x in list(ring.coords)[:-1]]for ring in region.interiors],notes='Own exposedPCBface only. FemaleSocket/centerhole clipped;0.04mmoutermargin avoids meshfacetedge bleed. No unsupportedPCBholes inferred fromrearcasebores; sourceappearance is not smallcomponentgeometry or knownboardlayout.');board.append(key)
 unknown_marker(a)
 a.derived.append({'id':'pcb-unknown-back-marker','kind':'label','texture':'project-unknown-back.png','geometry':{'sizeMm':[14,2.4],'centerMm':[0,-10.6,17.795],'rotation':[0,math.pi,0]},'basis':'unknown','sourceIds':[],'notes':'Projectdisclosure on supported unknown reversePCBface, not manufacturerprinting. Explicitdeterministiclargerbitmapglyphs; hiddenlayout/stackup/heights remainunknown.'});board+=['pcb-unknown-back-marker']
 # Female9pin Atom receptacles:4left+5right, bottom aligned. Individual
 # wells are actual openings. No projecting male pins or fake sealed block.
 for side,x,count in[('left',-8,4),('right',8,5)]:
  center_y=-22.0+(count-1)*1.27;body=box(2.54,count*2.54,2.54,x=x,y=center_y,z=18.6)
  for i in range(count):body=body.cut(box(1.15,1.15,2.4,x=x,y=-22.0+i*2.54,z=18.85))
  key='atom-'+side+'-female-carrier';a.add(key,body,'component','#141b16',['photo-2','photo-3','photo-7'],notes='Ownfemale socketbody, visible4/5openwells. Pitch2.54,rowX±8,height2.54 are boundedphoto/drawing estimates; nophysicalpin1 or hostmating approval.');board.append(key)
  for i in range(count):
   key=f'atom-{side}-well-contact-{i}';a.add(key,box(.16,.75,.8,x=x+.42,y=-22.0+i*2.54,z=19.1),'component','#9ca797',['photo-2','photo-7'],material={'metalness':.75,'roughness':.35},notes='Recessed visible metal strip only; contacttype/spring profile/depth/numbering unknown.');board.append(key)
  a.anchors.append({'id':'atom-'+side+'-female-row','type':'visual-female-row','centerMm':[x,center_y,21.14],'rotation':[0,0,0],'allowConnections':False,'pinOrderStatus':'Unknown localpin1/matingview/fit; no cable or hostattachment enabled','sourceIds':['photo-2','photo-7']})
 # Four orange boardport wells open outward -Y; square male metal tips are
 # recessed in the photographed orange shroud, not the omitted loose mate.
 q=box(17.6,6.9,6.8,y=-26.55,z=8.7,r=.35)
 for i in range(4):q=q.cut(axis_cyl(1.55,5.9,(-5.94+i*3.96,-30.6,12.0)))
 q=q.cut(box(18,1.2,.65,y=-30.2,z=8.85))
 a.add('rs485-board-port-housing',q,'component','#df781c',['photo-6','photo-3','doc-image-14'],notes='Exactsource orange4way shroud with realroundmouths. Pitch3.96 is terminalfamily nominal; depth/profile estimated. Includedloosemate is not this boardport and remains missing.');board+=['rs485-board-port-housing']
 for i in range(4):
  key='rs485-board-contact-'+str(i);a.add(key,box(.64,3.2,.64,x=-5.94+i*3.96,y=-28.25,z=11.68),'component','#b39d54',['photo-6'],material={'metalness':.8,'roughness':.3},notes='Four photographed recessed squaretips; terminals are not powered/routed and physicalsignal order not inferred from schematic.');board.append(key)
 a.grove('grove-port-a',[1,30,23.0],rotation=(-math.pi/2,0,0),photo=4)
 # RF connector has real annular opening; hiddencentercontact and thread
 # submodel unspecified. Its maximum+Y34.3 follows the own64.3 drawing.
 q=axis_cyl(3.1,4.8,(-6.7,29.5,23.3)).cut(axis_cyl(1.8,1.2,(-6.7,33.2,23.3)))
 a.add('rf-visible-barrel',q,'component','#b29c4f',['photo-2','photo-4','doc-image-14'],material={'metalness':.8,'roughness':.3},notes='CN470 sourceRFbarrel annularmouth. R3.1/centerZ/threadsestimate;35.3mm from sibling is not used. RP-SMA pairing contact/pin1/depth/fit unknown.');board+=['rf-visible-barrel']
 for i in range(5):
  key='rf-thread-ridge-'+str(i);q=axis_cyl(3.22,.16,(-6.7,30.0+i*.72,23.3)).cut(axis_cyl(2.95,.2,(-6.7,29.98+i*.72,23.3)))
  a.add(key,q,'component','#b29c4f',['photo-2','photo-4'],material={'metalness':.8,'roughness':.3},notes='Photographedthreadappearance only;5rings are illustrative grooves, not a verifiedpitch/helical/matingmodel.');board.append(key)
 # Detached functional antenna. Its nominal195mm is retained separately
 # from estimateddiameters and illustrative straight articulation.
 x=36;y0=-30;z=7;coupling=axis_cyl(4.8,22,(x,y0,z)).cut(axis_cyl(2.1,3.4,(x,y0-.1,z)))
 a.add('antenna-coupling',coupling,'component','#151916',['official-docs','photo-1','photo-9'],notes='Includedfunctionalantenna; detachedstraightlayout. Couplingdiam9.6/length22 estimated±1.5mm; only publishedtotal195 is nominal. Thread/contact/fit unknown.');antenna+=['antenna-coupling']
 a.add('antenna-visible-mouth-rim',axis_cyl(2.3,.25,(x,y0,z)).cut(axis_cyl(1.9,.35,(x,y0-.05,z))),'component','#aeb3ad',['photo-1'],material={'metalness':.8,'roughness':.3},notes='Bounded annularmouth illustration. Centercontact,polarity/threads are not geometricallyverified.');antenna+=['antenna-visible-mouth-rim']
 a.add('antenna-hinge-outline',axis_cyl(4.8,7,(x,y0+22,z)),'component','#151916',['photo-1','photo-9'],notes='Only bounded externalhinge silhouette in a straightchosenpose; no internalhinge/stop/angleproof.');antenna+=['antenna-hinge-outline']
 length=166;profile=np.array([[0,0],[3.6,0],[3.6,32],[3.25,90],[2.8,156],[2.25,165],[0,166]])
 rod=trimesh.creation.revolve(profile,sections=64);M=trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0]);M[:3,3]=[x,y0+29,z];rod.apply_transform(M)
 a.add('antenna-rubber-rod',rod,'component','#151916',['official-docs','photo-1','photo-9'],notes='Nominal195mm allocated as29mmcoupling/hinge +166mmrubberrod. Diam7.2/taperestimated±1.5mm; straightlayout is illustration, not the exactphotobentpose or radiatormodel.');antenna+=['antenna-rubber-rod']
 return[group('front-cover',front,[0,0,38],['photo-2','photo-3'],'Frontplastic and ownpaper remain one rigidgroup.'),group('rear-case-and-din',rear,[0,0,-18],['photo-5','photo-8','doc-image-14'],'All source-constrained rearplastic features; no virtualDINmotion.'),group('visible-pcb-and-ports',board+a.pcbExtras,[0,0,22],['photo-2','photo-3','photo-4','photo-6'],'Visiblecarrier/ports estimate; hiddenmountingPCB and internalwire/contacts remainunknown, not a validated disassembly.'),group('included-antenna',antenna,[12,0,8],['official-docs','photo-1','photo-9'],'Separateincludedfunctionalantenna, straightinspectionpose only; no attachedRF/matingroute.')]

def build(id,out):
 a=Asset(id,out)
 assert a.plan['sku']=='A152-CN470'
 result=a.finish(cn470(a));p=a.plan;path=a.out/'model.json';m=json.loads(path.read_text())
 m['provenance'].update(cadStatus='No accepted exactA152-CN470 CAD. Independent source-specific drawing/photo estimates; PCBphotoface is not knownlayout/height.',sourceLicense='Manufacturer photos/drawings/schematic retained as source evidence; no independentlyverified openphoto license, not relicensed as projectMIT.')
 m['sourceReconstruction']={'manufacturerCAD':False,'sourceSpecimen':'Exact currentA152-CN470 documents/gallery, revised2026-11-28 acquisition; physicaluserrevision unknown','generator':'tools/rebuild-expansion-source045.py','generatorSha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),'helperSha256':hashlib.sha256((ROOT/'tools/accessory_expansion_asset.py').read_bytes()).hexdigest(),'guestExecution':False,'sourceDimensionConflict':'Officialtext65.3mm vs linked drawing64.3mm; reconstruction controls bodyspan60/overall64.3 by drawing. Nominal manufacturer size is separately retained.'}
 m['manufacturerModuleDimensions']={'width':24,'height':65.3,'depth':28.7,'unit':'mm','sourceId':'official-docs','scope':'manufacturer specification text; lengthconflict retained'}
 m['reconstructionModuleEnvelopeMm']={'min':[-12.015,-30,0],'max':[12,34.3,28.715],'unit':'mm','scope':'source-constrained reconstructedmoduleincludingpaper','basis':'estimated','sourceIds':['doc-image-14','photo-2','photo-9'],'notManufacturerFit':True}
 m['dimensions']={'width':52.815,'height':195,'depth':28.715,'unit':'mm','scope':'inspection-layout','basis':'calculated','method':'Actualgeometryenvelope includingdetachedfunctionalantenna andsidepaper0.015mmoffset. Not officialwholeproduct dimensions or physicalmating.'}
 m['inspectionLayoutEnvelopeMm']={'min':[-12.015,-30,0],'max':[40.8,165,28.715],'scope':'inspection-layout','basis':'calculated','coordinateFrame':'assembledmodelmm','method':'Allcurrentloaderparts andderivedlabels included. Expected to be independentlychecked withactualThree.Box3; no guessednominaldimensions acceptance.'}
 m['displayExtentScope']='Reconstructedmodule plus separateincludedfunctionalantenna in chosenstraightinspectionlayout, not manufacturer overallsize or attachedpose.'
 m['presentation']['bodySizeMm']=[52.815,195,28.715]
 m['presentation']['focusTargets']=[{'id':'body-front','label':'CN470 主体正面','partId':'front-paper'},{'id':'board','label':'可见 PCB','partId':'visible-pcb-face'},{'id':'unknown','label':'PCB 背面 UNKNOWN','partId':'pcb-unknown-back-marker'},{'id':'din','label':'背面导轨结构','partId':'rear-hook-paddle'},{'id':'side-source','label':'外壳侧贴','partId':'side-paper'},{'id':'antenna','label':'附带天线','partId':'antenna-hinge-outline'}]
 m['modelCompleteness']=p['modelCompleteness'];m['completeness']=p['modelCompleteness'];m['omittedComponents']=p['modelCompleteness']['unmodeledIncludedFunctionalComponents']
 write(path,m);result['modelSha256']=hashlib.sha256(path.read_bytes()).hexdigest();result['sourceReconstruction']=m['sourceReconstruction'];write(a.out/'verification.json',result)
 return result
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--id',choices=IDS,required=True);ap.add_argument('--out',type=Path);args=ap.parse_args();out=args.out or ROOT/'web/platform/assets'/args.id
 result=build(args.id,out);print(json.dumps({k:result[k]for k in ['id','modelSha256','geometrySha256','status']}))
if __name__=='__main__':main()
