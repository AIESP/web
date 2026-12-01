#!/usr/bin/env python3
"""Photo/dimension constrained T-Watch-S3 draft; unmatched rear-cover CAD stays evidence only."""
import argparse,copy,hashlib,json,math
from pathlib import Path
import numpy as np
import trimesh
from shapely.geometry import Polygon,box as polygon_box

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def rounded(w,h,r,n=16):
 return np.array([[x+r*math.cos(t),y+r*math.sin(t)]for x,y,start in[(w/2-r,h/2-r,0),(-w/2+r,h/2-r,math.pi/2),(-w/2+r,-h/2+r,math.pi),(w/2-r,-h/2+r,math.pi*1.5)]for t in np.linspace(start,start+math.pi/2,n)])
def rows(mesh):return np.concatenate([mesh.vertices[mesh.faces].reshape(-1,3),np.repeat(mesh.face_normals,3,axis=0)],axis=1).astype('<f4')
def extrude(poly,depth,z):
 m=trimesh.creation.extrude_polygon(poly,depth,engine='earcut');m.apply_translation([0,0,z]);return m

def ring(outer,inner,z0,z1,omit_right=False):
 verts=[];faces=[]
 for i in range(len(outer)):
  j=(i+1)%len(outer);a,b,c,d=outer[i],outer[j],inner[j],inner[i]
  if omit_right and min(a[0],b[0],c[0],d[0])>=18.49999 and max(abs(a[1]),abs(b[1]),abs(c[1]),abs(d[1]))<=18.22501:continue
  k=len(verts);verts +=[[*a,z0],[*b,z0],[*c,z0],[*d,z0],[*a,z1],[*b,z1],[*c,z1],[*d,z1]]
  for f in[(0,3,2,1),(4,5,6,7),(0,1,5,4),(3,7,6,2)]:faces +=[[k+f[0],k+f[1],k+f[2]],[k+f[0],k+f[2],k+f[3]]]
 return trimesh.Trimesh(vertices=verts,faces=faces,process=False)

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);args=ap.parse_args();r=args.output.parent;src=args.source_root/'web/platform/assets/lilygo-t-watch-s3';assert sha(src/'model.json')=='6463715badfa1978ae4a84f51e6b4ee7e604630bc265a6384e8629c90c5b43dd','Use the archived original photo-envelope model, not this result';old=json.loads((src/'model.json').read_text());assert sha(src/'geometry.bin')==old['artifacts']['geometry.bin'];m=copy.deepcopy(old);receipts=json.loads((r/'sources/receipts.json').read_text());assert all(sha(r/'sources'/s['file'])==s['sha256']for s in receipts);sid='t-watch-s3-3-jpg';photo='lilygo-t-watch-s3-official-photo-0';angle='lilygo-t-watch-s3-official-photo-2';doc='t-watch-s3-t-watch-s3-hardware-md';sources=[sid,photo];buffers=[];parts=[]
 def add(mesh,name,role,color,basis,ids=sources,metal=0):
  a=rows(mesh);parts.append({'name':name,'role':role,'color':color,'material':{'metalness':metal,'roughness':.3 if metal else .65},'basis':basis,'sourceIds':ids,'byteOffset':sum(x.nbytes for x in buffers),'vertexCount':len(a),'boundsMm':[a[:,:3].min(0).tolist(),a[:,:3].max(0).tolist()]});buffers.append(a);return parts[-1]
 outer=rounded(40,47.45,5.5);inner=rounded(37,44.45,4);window=rounded(34,41.6,4)
 add(ring(outer,inner,-5,4.8,True),'case-side-frame','shell','#9ca3a2','Official 40×47.45×13mm dimension image; wall/radii and side-port location are photo estimates',metal=.78)
 side=polygon_box(-18.225,-5,18.225,4.8).difference(polygon_box(-4.3,-1.8,4.3,1.8));wall=extrude(side,1.5,0);wall.vertices=wall.vertices[:,[2,0,1]];wall.apply_translation([18.5,0,0]);add(wall,'case-port-side','shell','#9ca3a2','Estimated side opening behind removable photograph-visible USB cover; aperture dimensions not a manufacturer connector drawing',metal=.78)
 add(ring(outer,window,4.8,6.5),'front-bezel','shell','#b8bfbb','Official glass area and exterior photograph; seated cover surrounds the active area',metal=.85)
 add(extrude(Polygon(rounded(39.4,46.85,5.3)),1.5,-6.5),'rear-cover','shell','#202525','Photo-derived closed rear cover; unseen internals/fastener layout not invented')
 add(extrude(Polygon(rounded(34.73,42.36,4.3)),.4,6.08),'display-glass','glass','#080e12','Official annotated glass34.73×42.36; thickness/depth estimated; frontZ6.48')
 # Power crown is a button; no inferred encoder control or rotations.
 crown=trimesh.creation.cylinder(radius=2.15,height=1.8,sections=48);crown.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[0,1,0]));crown.apply_translation([20.75,11.5,1.5]);p=add(crown,'power-crown','component','#a1aaa6','Photograph-visible crown, manufacturer identifies PWR button; size/placement estimated',[photo,angle,doc],.8)
 # Hollow generic Micro-B geometry in local tangent/up/normal coordinates, not a vendor mating model.
 outline=np.array([[-3.85,-.8],[-3.25,-1.4],[3.25,-1.4],[3.85,-.8],[3.85,1.4],[-3.85,1.4]]);inside=outline*np.array([.89,.72]);shell=extrude(Polygon(outline,[inside[::-1]]),4.5,-4.5);rot=np.array([[0,0,1],[1,0,0],[0,1,0.]])
 for mesh,name,color,metal in[(shell,'micro-usb-shell','#aeb8bb',.85),(trimesh.creation.box(extents=[5.7,.55,3.7]),'micro-usb-tongue','#192224',0)]:
  if name.endswith('tongue'):mesh.apply_translation([0,.3,-2.5])
  mesh.vertices=mesh.vertices @ rot.T+[19.8,0,0];add(mesh,name,'connector',color,'Micro-USB type confirmed by manufacturer; hollow mechanical envelope/photo location estimate, no pin or mating certification',[photo,angle,doc],metal)
 # The silver side cover is modeled separately and occludes the mouth when closed.
 cover=extrude(Polygon(rounded(11.2,3.3,1.2)),.6,0);cover.vertices=cover.vertices[:,[2,0,1]];cover.apply_translation([20.05,0,-.2]);add(cover,'usb-port-cover','component','#b7bfbb','Visible side cover from official angled photo; viewing separation is not a verified hinge/assembly motion',[photo,angle],.8)
 # A simple closed-band pose from the angled photograph. Length/hidden overlap remain unknown.
 ts=np.linspace(.74,2*math.pi-.74,120);v=[];f=[]
 for t in ts:
  y,z=36*math.sin(t),-28.5+30*math.cos(t);normal=np.array([0,math.sin(t),math.cos(t)]);width=20+2*math.exp(-min(t-.74,2*math.pi-.74-t)*5)
  for x,s in[(-width/2,-1),(width/2,-1),(-width/2,1),(width/2,1)]:v.append(np.array([x,y,z])+normal*s)
 for i in range(len(ts)-1):
  k=i*4
  for q in[(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]:f +=[[k+q[0],k+q[1],k+q[2]],[k+q[0],k+q[2],k+q[3]]]
 for k,q in[(0,(0,2,3,1)),((len(ts)-1)*4,(0,1,3,2))]:f +=[[k+q[0],k+q[1],k+q[2]],[k+q[0],k+q[2],k+q[3]]]
 band=trimesh.Trimesh(vertices=v,faces=f,process=False)
 if band.volume<0:band.invert()
 add(band,'wrist-band','component','#171c1b','Official angled photo closed-loop pose;20mm width/2mm thickness and curvature estimates, hidden strap overlap/holes/272mm flat length not reconstructed',[angle,sid])
 stud=trimesh.creation.cylinder(radius=3.5,height=.7,sections=48);stud.apply_translation([0,0,-59.75]);add(stud,'band-fastener-head','component','#a8afac','Visible circular metal fastener from official angled photo;7mm diameter and position in estimated closed pose, hidden mechanism omitted',[angle],.8)
 # No fabricated hidden PCB outline or circuit image.
 derived=[{'id':'pcb-main','kind':'pcb-placeholder','color':'#28312f','basis':'replaceable interior UNKNOWN spacing only; exact PCB outline/thickness/side unknown','sourceIds':[photo,doc],'geometry':{'sizeMm':[29,34,.8],'centerMm':[0,0,0],'labelSide':'both','labelSizeMm':[24,7]}}]
 active=1.54*25.4/math.sqrt(2);m.update(parts=parts,derivedParts=derived,binary='geometry.bin',dimensions={'width':41.65,'height':47.45,'depth':13.0,'basis':'Draft40×47.45×13mm case per official dimension picture plus photo-estimated crown; band excluded; conflicting wiki dimensions preserved'},presentation={'bodySizeMm':[41.65,72,65],'screen':{'sizeMm':[active,active],'positionMm':[0,.5,6.49],'rotation':[0,0,0],'sourceIds':[sid,photo,doc],'basis':'nominal1.54in square active area; photo alignment in physically seated glass','notes':'Glass front6.48/live6.49/bezel top6.50mm; glass nominal34.73×42.36 covers34×41.6 opening. Depth/thickness estimates, no manufacturing-fit claim.'},'inspectionGroups':[{'id':'display','parts':['front-bezel','display-glass','live-display'],'offsetMm':[0,15,20],'sourceIds':sources,'notes':'Viewing separation only; exact dismantling sequence unknown.'},{'id':'interior','parts':['pcb-main','micro-usb-shell','micro-usb-tongue'],'offsetMm':[0,0,5],'sourceIds':[photo,doc],'notes':'Unknown replaceable main-board spacing; mouth stays on its PCB carrier.'},{'id':'rear','parts':['rear-cover','wrist-band','band-fastener-head'],'offsetMm':[0,-18,-20],'sourceIds':[angle],'notes':'Rear cover and band separate for inspection; invisible attachment hardware omitted.'},{'id':'usb-cover','parts':['usb-port-cover'],'offsetMm':[12,0,0],'sourceIds':[angle],'notes':'Cover moves outward to inspect estimated mouth; this is not hinge kinematics.'}]},connectorAnchors=[{'id':'micro-usb','type':'Micro-USB','parentPart':'pcb-main','positionMm':[19.8,0,0],'normal':[1,0,0],'tangent':[0,1,0],'sourceIds':[photo,angle,doc],'allowConnections':False,'basis':'manufacturer type plus official side photographs; estimated mouth behind side cover','notes':'Carrier local-to-assembly identity; PCB placement and connectorXY/Z estimated ±1.5mm, exact mouth/insertion and closed-cover accessibility unknown.'}]);m['provenance']['kind']='photo-derived';m['provenance']['sources'] +=[{**{k:v for k,v in s.items()if k!='file'},'evidencePath':str(r/'sources'/s['file'])}for s in receipts];m['provenance']['license']='Parametric reconstruction follows repository code license; manufacturer photos/CAD retain their source rights.';m['limitations']=['S3标尺寸图片47.45×40×13mm、玻璃34.73×42.36mm，与wiki51.5×42×20mm范围/版次未统一；本草稿采用明确标注图片，未宣称制造尺寸认证。','厂家两份BackCover CAD只有后盖，未标明确S3版本且未包含照片中的侧冠键/USB开口；仅保留候选证据，不移植不明内部结构。','外壳圆角、壁厚、玻璃厚度/装配深度、电源冠键及USB口位置是照片估算；实时屏幕已移回实体玻璃，±1.5mm位置估算不代表制造公差。','USB为Micro-USB，侧盖板闭合时遮挡插口；展开只是审阅布局，没有认证开盖运动、实物插合、针序、电气或固件。','主PCB仅UNKNOWN可替换占位；电池、内部芯片、隐藏螺柱/走线没有资料不补造。','表带闭环姿态、厚度和曲率由侧照估算，未重建隐藏扣合与所有孔，未声称272mm平铺总长已经验证。'];m.pop('photoDerivation',None);m.pop('debugPreview',None);m.pop('reviewViews',None);m.pop('sourceTransform',None);m.pop('binaryCompression',None);dest=args.output/'web/platform/assets'/m['id'];dest.mkdir(parents=True,exist_ok=True);(dest/'geometry.bin').write_bytes(b''.join(a.tobytes()for a in buffers));m['artifacts']['geometry.bin']=sha(dest/'geometry.bin');write(dest/'model.json',m)
 write(r/'t-watch-s3-rebuild-checks.json',{'originalModelSha256':sha(src/'model.json'),'modelSha256':sha(dest/'model.json'),'geometrySha256':sha(dest/'geometry.bin'),'sourceDimensionPictureId':sid,'casePerDimensionPictureMm':[40,47.45,13],'unresolvedWikiBodyMm':[42,51.5,20],'nominalActiveMm':[active,active],'windowMm':[34,41.6],'glassMm':[34.73,42.36,.4],'glassOverlapPerEdgeMm':[.365,.365,.38,.38],'activeEdgeMarginsMm':[(34-active)/2,(34-active)/2,(41.6-active)/2+.5,(41.6-active)/2-.5],'glassFrontZMm':6.48,'liveZMm':6.49,'frameTopZMm':6.5,'carrierLocalToAssembly':np.eye(4).tolist(),'sourceModelClassification':'photo/dimension reconstruction, not a native-CAD assembly','sourceCADNotAdopted':True,'finiteMeshCoordinates':all(np.isfinite(a).all()for a in buffers),'bodyOnlyBoundsMm':[[-20,-23.725,-6.5],[21.65,23.725,6.5]],'limitations':m['limitations']});print('Built',m['id'],len(parts),'mesh parts and physically seated live screen')
if __name__=='__main__':main()
