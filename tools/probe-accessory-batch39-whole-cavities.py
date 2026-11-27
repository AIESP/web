import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
parser=argparse.ArgumentParser(description='Measure all visible actual-scene first hits for the original039 display-cavity probe points, including source alpha and FrontSide. These points include known outside-native-window negative samples; output is measurement, not a pass label.');parser.add_argument('--scenes',type=Path,required=True);parser.add_argument('--output',type=Path,required=True);args=parser.parse_args();report=[];images={}
for file in args.scenes.glob('m5stack-*.json'):
 d=json.loads(file.read_text());geos={x['id']:x for x in d['geometry']};parts={};meshes=[]
 for p in d['variants']['original']:
  if not p['visible']:continue
  g=geos[p['id']];v=np.asarray(g['vertices']).reshape(-1,3);m=np.asarray(p['matrixWorld']).reshape(4,4).T;v=v @ m[:3,:3].T+m[:3,3];f=np.asarray(g['index']).reshape(-1,3)if g['index']else np.arange(len(v)).reshape(-1,3);uv=np.asarray(g['uv']).reshape(-1,2)if g['uv']else None;meshes.append((p,v[f],uv[f]if uv is not None else None));parts[p['name']]=p
 probes=[]
 def add(label,pts,direction,allowed):
  for point in pts:probes.append((label,np.array(point,float),np.array(direction,float),allowed))
 if 'pwr485-fixed-header'in parts:
  add('Grove',[[-21,y,z]for y in[-3,0,3]for z in[6.1,8.1]],[1,0,0],lambda n:n=='grove-main'or n.startswith('socket-'))
  add('HT396',[[x,-21,z]for x in[-5,0,5]for z in[1.7,4.2,6.7]],[0,1,0],lambda n:n.startswith('pwr485-'))
 if 'motor-fixed-header'in parts:add('HT396',[[x,29,z]for x in[-5,0,5]for z in[3.8,6.2,8.2]],[0,-1,0],lambda n:n.startswith('motor-fixed-'))
 if 'native-grove-housings'in parts:add('NecoGrove',[[x,y,-1]for x in[-3.55,3.55]for y in[-9.5,-7.5,-5.5]],[0,0,1],lambda n:n.startswith('native-grove-'))
 if 'usb-a-metal-shell'in parts:
  add('USB-A',[[x,-32.5,z]for x in[-4,0,4]for z in[10.4,11.5]],[0,1,0],lambda n:n.startswith('usb-'))
  add('HDMI',[[x,32.5,z]for x in[-4,0,4]for z in[10.5,13.5]],[0,-1,0],lambda n:n.startswith('hdmi-'))
  add('microSD',[[10.5,y,7.8]for y in[-12,-8,-4]],[-1,0,0],lambda n:n.startswith('microsd-'))
  add('FPC24',[[x,-11.3,9.9]for x in[-4,0,4]],[0,1,0],lambda n:n.startswith('fpc24-'))
  add('Touch6',[[10,y,9.8]for y in[.5,2.3]],[-1,0,0],lambda n:n.startswith('touch6-'))
 if 'sma-brass-shaft'in parts:add('SMA',[[.12*np.cos(t),40.1,4+.12*np.sin(t)]for t in np.arange(4)*np.pi/2],[0,-1,0],lambda n:n.startswith('sma-'))
 results=[]
 for label,o,direction,allowed in probes:
  hits=[]
  for p,t,uv in meshes:
   a=t[:,0];e=t[:,1]-a;f=t[:,2]-a;h=np.cross(direction,f);det=np.einsum('ij,ij->i',e,h);side=p['material']['side'];valid=(abs(det)>1e-10)if side==2 else(det>1e-10)if side==0 else(det< -1e-10);iv=np.divide(1.,det,out=np.zeros_like(det),where=valid);s=o-a;u=np.einsum('ij,ij->i',s,h)*iv;q=np.cross(s,e);v=(q @ direction)*iv;dist=np.einsum('ij,ij->i',f,q)*iv;idx=np.where(valid&(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(dist>=1e-6))[0]
   for k in idx:
    tex=p['material'].get('map');alpha=1.
    if tex and tex.get('sourceFile')and uv is not None and p['material'].get('alphaTest',0)>0:
     path=tex['sourceFile']
     if path not in images:images[path]=np.asarray(Image.open(path).convert('RGBA'))
     image=images[path];xy=uv[k,0]*(1-u[k]-v[k])+uv[k,1]*u[k]+uv[k,2]*v[k];transform=np.asarray(tex['uvMatrix']).reshape(3,3).T;xy=(transform @ np.array([*xy,1]))[:2];x=int(round(np.clip(xy[0],0,1)*(image.shape[1]-1)));y=int(round(np.clip(1-xy[1]if tex['flipY']else xy[1],0,1)*(image.shape[0]-1)));alpha=image[y,x,3]/255.
    if alpha<p['material'].get('alphaTest',0):continue
    hits.append((float(dist[k]),p['name']))
  hits.sort();first=hits[0]if hits else None;results.append({'port':label,'point':o.tolist(),'direction':direction.tolist(),'firstHit':first,'expectedPortAssembly':bool(first and allowed(first[1])),'nextHits':hits[:3]})
 report.append({'id':file.stem,'rays':results});print(file.stem,len(results),'rays',sum(x['expectedPortAssembly']for x in results),'target first hits',flush=True)
args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps({'scope':'Independent full actual scene triangles and declared FrontSide/alpha-test; physically transparent photo alpha discarded using source pixels. Source-specific cavity ray origins; this probes display geometry, not pin1 or physical mating.','models':report},indent=2)+'\n')
