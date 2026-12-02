#!/usr/bin/env python3
"""Two observed occupied coax plugs/pigtails; visible loops follow photos, hidden paths explicitly estimated."""
import argparse,hashlib,json,math
from pathlib import Path
import numpy as np,trimesh
from scipy.interpolate import PchipInterpolator
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;ports=json.loads((r/'photo-port-reference-reconstruction.json').read_text());arrays={};records=[]
def rows(m):return np.c_[m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,axis=0)].astype('<f4')
def add(name,m,color,basis,**kw):
 assert m.is_watertight and abs(m.volume)>1e-8;arrays[name]=rows(m);records.append({'name':name,'color':color,'role':'component','sourceIds':['lilygo-t-beam-supreme-official-photo-0','lilygo-t-beam-supreme-official-photo-1','supreme-stage24-rokland-case-assembly'],'basis':basis,'assemblyGroup':'source-bracket','boundsMm':m.bounds.tolist(),**kw})
def tube(points,radius=.48):
 points=np.array(points,float);t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))];samples=np.linspace(0,t[-1],int(t[-1]*3)+2);c=PchipInterpolator(t,points)(samples);tangent=np.gradient(c,axis=0);tangent/=np.linalg.norm(tangent,axis=1)[:,None];vertices=[];normal=np.array([0.,1.,0.]);count=16
 for p,axis in zip(c,tangent):
  normal-=np.dot(normal,axis)*axis
  if np.linalg.norm(normal)<1e-8:normal=np.cross(axis,[0,0,1])
  normal/=np.linalg.norm(normal);b=np.cross(axis,normal)
  for angle in np.arange(count)*2*math.pi/count:vertices.append(p+radius*(normal*math.cos(angle)+b*math.sin(angle)))
 faces=[]
 for j in range(len(c)-1):
  for i in range(count):k=(i+1)%count;a0=j*count+i;b0=j*count+k;d0=(j+1)*count+i;e0=(j+1)*count+k;faces.extend([[a0,b0,e0],[a0,e0,d0]])
 vertices.extend([c[0],c[-1]]);start=len(vertices)-2;end=start+1
 for i in range(count):k=(i+1)%count;faces.extend([[start,k,i],[end,(len(c)-1)*count+i,(len(c)-1)*count+k]])
 m=trimesh.Trimesh(vertices=np.array(vertices),faces=faces,process=True);m.fix_normals();return m
for name in['lora','gps']:
 frame=next(q for q in ports['anchorDrafts']if q['id']=='core-'+name+'-coax-photo');x,y,z=frame['positionMm'];skirt=trimesh.creation.annulus(r_min=1.06,r_max=1.30,height=.7,sections=32);skirt.apply_translation([x,y,9.20]);top=trimesh.creation.cylinder(radius=1.30,height=.3,sections=32);top.apply_translation([x,y,9.70]);arm=trimesh.creation.cylinder(radius=.4,height=3.7,sections=32);arm.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[0,1,0]));arm.apply_translation([x-2.85,y,9.70]);plug=trimesh.boolean.union([skirt,top,arm],engine='manifold');add('core-'+name+'-occupied-photo-plug',plug,'#b4a05b','ExactSKU stock front shows two metal right-angle pigtail plugs occupying labelledLoRa/GPS; independent disassemblyP2 removes only those2, WiFi remains bare. Simplified cup1.3R/skirt1.06R and sidearm are reference estimates~±.2mm, no hidden snap/contact mechanics certified.',material={'opacity':1,'metalness':.65,'roughness':.35})
 start=[x-4.7,y,9.70];lead=[start,[start[0]-.8,y,9.70]]
 if name=='lora':points=lead+[[-17.8,y-.5,9.0],[-18.0,y+.2,8.5],[-17.2,-22.7,6.0],[-17.2,-22.446,3.2],[-12.,-22.446,3.2],[-9.5,-20.,3.2],[-9.,-4,1.55],[-9.,10,1.55],[-9.,43,1.55],[-9.,47,1.55],[9.785,48.5,2.5],[9.785,51,2.5]]
 else:points=lead+[[-17.5,y-.5,9.0],[-17.8,y+.3,8.5],[-17.1,-34.,7.5],[-17.1,-35.98,6.75],[-12.,-35.98,6.75],[-7.8,-32.,3.6],[9.,-4,1.55],[9.,10,1.55],[9.,37,1.55],[17.2,39,1.55],[17.2,40,-2],[17.2,43.,-3],[0.,43.,-5],[-11.5,43.,-8],[-11.5,38.6,-9.6],[-10.,38.6,-9.6],[-9.,38.6,-9.6]]
 wire=tube(points);add('stock-'+name+'-photo-coax-insulation',wire,'#171b18','Observed left-side loose black coax loops and actual two plug→SMA/GPS endpoints; radius.48±.1mm and visible curve~±.5mm. NativeR1 entranceY−22.446/Z3.2 andR2 entranceY−35.98/Z6.75 constrain reentry. Hidden under-OLED/around-PCB route is explicit estimated visual layout~±2mm, not confirmed harness routing/bend-force/electricalRF. Source disassembly detaches plugs and GPS fromholder before bracket removal; inspection moves this whole bracket/RF/GPS chain after disconnection.',estimatedCentrelineControlPointsMm=points,estimatedRadiusMm=.48,hiddenRouteUnknown=True)
p=a.cache_dir/'supreme-photo-coax.npz';np.savez_compressed(p,**arrays);(r/'photo-coax-reconstruction.json').write_text(json.dumps({'cacheFile':p.name,'cacheSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'parts':records,'twoOccupiedPlugsAndWifiBareFromSource':True,'allHiddenCentrelineDepthsAndSnapProfilesEstimated':True,'allPairChecksRequiredBeforeAcceptance':True,'sourceBracketGpuGeometryNotChanged':True},indent=2)+'\n');print('Observed occupied coax parts',len(records),'triangles',sum(len(v)//3 for v in arrays.values()),flush=True)
