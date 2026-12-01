#!/usr/bin/env python3
"""Offline own-source M002 bounded exterior; no charger/netlist simulation."""
import argparse,importlib.util,json,math,pathlib,hashlib
import cv2,numpy as np,trimesh,cadquery as cq
from shapely.geometry import Point,box as rectangle
from PIL import Image

R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-battery-m002'
spec=importlib.util.spec_from_file_location('frozen_k116_builder',R/'tools/resume-k116-common-v1.py');common=importlib.util.module_from_spec(spec);spec.loader.exec_module(common)
assert common.digest(R/'tools/resume-k116-common-v1.py')=='0329c1eff5a9eae4570ee5e0bac071d4068a2b824611b2556a2a15ba18660b56'
box=common.box;cyl=common.cylinder;write=common.write;sha=common.digest
def circle(x,y,r):return [[x+r*math.cos(i*math.pi/32),y+r*math.sin(i*math.pi/32)]for i in range(64)]
class BatteryBuilder(common.Builder):
    def add(self,name,geometry,role,color,source_ids,basis='image-measurement',**extra):
        assert name not in self.meshes and set(source_ids)<=self.source_ids
        m=geometry if isinstance(geometry,trimesh.Trimesh)else common.mesh(geometry)
        adjacent=m.vertex_faces[m.faces.reshape(-1)];valid=adjacent>=0;indices=np.maximum(adjacent,0);own=np.repeat(m.face_normals,3,axis=0);candidate=m.face_normals[indices];valid&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35));normals=(candidate*(m.area_faces[indices]*valid)[...,None]).sum(axis=1);normals/=np.linalg.norm(normals,axis=1)[:,None];normals[abs(normals)<1e-12]=0
        values=np.concatenate([m.vertices[m.faces].reshape(-1,3),normals],axis=1).astype('<f4')
        self.parts.append(dict(name=name,role=role,color=color,sourceIds=source_ids,basis=basis,byteOffset=self.offset,vertexCount=len(values),boundsMm=m.bounds.tolist(),**extra));self.chunks.append(values.tobytes());self.meshes[name]=m;self.offset+=values.nbytes;return name
    def surface(self,name,file,region,center,refs,back=False,role='source-visible-board-face'):
        region=region.simplify(.002,preserve_topology=True)
        assert region.geom_type=='Polygon'and set(refs)<=self.source_ids
        self.derived.append(dict(id=name,kind='photo-surface',texture=file,role=role,basis='image-measurement',sourceIds=refs,geometry=dict(shape='polygon',outlineMm=list(region.exterior.coords)[:-1],holesMm=[list(r.coords)[:-1]for r in region.interiors],centerMm=center,uvFromMm=[1/60,0,.5,0,1/60,.5],side='back'if back else'front'),notes='Finite own-source photo on actual modeled carrier; no whole-body projection. Depth/pose remain estimates; source lighting retained.'))

def rounded_region(w,h,r):return rectangle(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r,resolution=24)
def build(output):
    a=BatteryBuilder(R,ID,output);refs=['docs','dimensions','photo-0','photo-1'];front_px=np.float32([[403,160],[684,389],[390,629],[106,365]]);front_mm=np.float32([[22,22],[22,-22],[-22,-22],[-22,22]])
    rear_px=np.float32([[391,170],[674,404],[425,648],[125,384]]);rear_mm=np.float32([[22,22],[-22,22],[-22,-22],[22,-22]])
    transforms=[];P=np.array([[20.,0,600],[0,-20.,600],[0,0,1]])
    for n,px,mm in [(0,front_px,front_mm),(1,rear_px,rear_mm)]:
        H=cv2.getPerspectiveTransform(px,mm);source=a.photo_path(n);im=np.array(Image.open(source).convert('RGB'));result=cv2.warpPerspective(im,P@H,(1200,1200),flags=cv2.INTER_LINEAR);file=f'own-photo-{n}-rectified.webp';Image.fromarray(result).save(a.out/file,lossless=True);record=dict(file=file,sourceId='photo-'+str(n),sourceSha256=sha(source),matrixSourceToMm=H.tolist(),matrixMmToPixels=P.tolist(),sourceLandmarkPx=px.tolist(),landmarkMm=mm.tolist(),width=1200,height=1200,extentMm=60,method='Own44mm mounting-hole pitch from exact drawing, four source hole centers, independent per-face perspective correction.',uncertainty='Photo registration approx±0.8mm; connector/cell faces have height parallax and are not measured mating coordinates.');transforms.append(record);a.textures.append(record)
    write(a.out/'photo-projection.json',dict(transforms=transforms,upperMaleRowCentersMm=[18.43,20.97],rearFemaleCentersMm=[18.6,21.14],rowPoseUncertaintyMm=1.3,stackMatingVerified=False))
    corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-17.1,18.8]for y in[-22,22]]
    proto=[(x,18.0-i*2.54)for x in[-22.5,-19.96,-17.42]for i in range(11)]
    # A source-visible frame, not an invented closed back cover.
    frame=box(54,54,6.6,z=-7,r=5).cut(box(50.2,50.2,8,z=-7.2,r=3.5))
    for x,y in corners:frame=frame.union(cyl(3,6.6,z=-7,x=x,y=y))
    for x,y in heads:frame=frame.union(cyl(1.8,6.6,z=-7,x=x,y=y))
    for x,y in corners:frame=frame.cut(cyl(1.55,9,z=-8,x=x,y=y))
    for x,y in heads:frame=frame.cut(cyl(.65,8,z=-7.5,x=x,y=y))
    # Two dimensioned side holes, kept visibly open through their local rim.
    for x in[-14,14]:frame=frame.cut(cyl(.8,5,z=0).rotate((0,0,0),(1,0,0),90).translate((x,28,-3.4)))
    a.add('battery-red-frame',frame,'shell','#d62d32',refs);frame_ids=['battery-red-frame']
    pcb=rounded_region(50.2,50.2,3)
    for x,y in corners:pcb=pcb.difference(Point(x,y).buffer(1.6,resolution=24))
    for x,y in proto:pcb=pcb.difference(Point(x,y).buffer(.72,resolution=20))
    a.derived.append(dict(id='pcb-main',kind='pcb-placeholder',color='#bd3038',basis='image-measurement',sourceIds=refs,geometry=dict(sizeMm=[50.2,50.2,.8],shape='polygon',outlineMm=list(pcb.exterior.coords)[:-1],holesMm=[list(q.coords)[:-1]for q in pcb.interiors],centerMm=[0,0,-.2],labelSide='back',labelSizeMm=[16,3.1],labelOffsetMm=[-1,2]),notes='Own visible white front / red rear mask appearance; source-hidden full outline, layer stack, protection geometry and routing unknown. Plate envelope estimated, not truePCB CAD.'))
    visible=pcb.buffer(-.06)
    visible=visible.difference(rectangle(15.3,-20.3,23.6,20.3))
    for x,y in heads:visible=visible.difference(Point(x,y).buffer(1.9,resolution=24))
    assert visible.geom_type=='Polygon';a.surface('pcb-own-front-print','own-photo-0-rectified.webp',visible,[0,0,.21],refs)
    rear=pcb.intersection(rectangle(-24.2,-5.4,-15.6,20.4)).buffer(-.04)
    assert rear.geom_type=='Polygon';a.surface('pcb-own-rear-proto','own-photo-1-rectified.webp',rear,[0,0,-.61],['photo-1','dimensions'],back=True)
    # PCB-ring appearances come from the photo, the actual holes are solid voids.
    for i,(x,y)in enumerate(heads):
        a.add('front-visible-head-'+str(i),cyl(1.5,.85,z=.2,x=x,y=y),'fastener','#bec1b8',['photo-0']);name='front-visible-head-photo-'+str(i);reg=Point(x,y).buffer(1.32,resolution=24);a.surface(name,'own-photo-0-rectified.webp',reg,[0,0,1.06],['photo-0','dimensions'],role='fastener');frame_ids.extend(['front-visible-head-'+str(i),name])
    # Actual thirty exposed posts and thirty independent rear mouth cavities.
    pin_names=[]
    for row,x in enumerate([18.43,20.97]):
        for i in range(15):
            y=17.78-i*2.54;name=f'upper-male-pin-{row}-{i}';a.add(name,box(.58,.58,4.8,z=2.2,x=x,y=y),'contact','#baa264',['photo-0','dimensions'],notes='Photo-bounded30visiblemale posts; pin1/view/depth and host mapping unverified.');pin_names.append(name)
    a.add('upper-header-insulator',box(5.15,38.2,2,z=.2,x=19.7,r=.25),'connector','#1c2322',['photo-0'])
    socket=box(5.3,38.3,4.8,z=-5.4,x=19.87,r=.25)
    for x in[18.6,21.14]:
        for i in range(15):socket=socket.cut(box(1.0,1.0,4.3,z=-5.41,x=x,y=17.78-i*2.54,r=.08))
    a.add('rear-female-header',socket,'connector','#1d2522',['photo-1','dimensions'],notes='Thirty source-visible independent wells, exact contacts hidden. Photo height parallax retained, no approved stack mating.')
    rear_print=rectangle(23.05,-20.0,24.15,20.0);a.surface('rear-own-header-net-print','own-photo-1-rectified.webp',rear_print,[0,0,-.61],['photo-1'],back=True)
    # Source cell 503048/3.7V/750mAh markings are unchanged pixels, not fonts.
    cell=box(30,47.3,5.8,z=-6.4,x=1,y=.2,r=1.8);a.add('cell-visible-envelope',cell,'battery','#c1c4be',['photo-1'],notes='Visible cell envelope about30×47.3×5.8mm estimate±1/1.5/1.5; hidden protection/jaws/electrochemistry unknown. M002 source24g is complete module mass, not cell mass.')
    cell_region=rounded_region(29.3,46.6,1.5);cell_region=__import__('shapely').affinity.translate(cell_region,xoff=1,yoff=.2)
    a.surface('cell-own-visible-foil','own-photo-1-rectified.webp',cell_region,[0,0,-6.41],['photo-1'],back=True,role='battery');cell_ids=['cell-visible-envelope','cell-own-visible-foil']
    # Only the observed white plug exterior. Hidden contact paths stay unknown.
    lead_x,lead_y=-18.3,-16.6
    body=box(5.2,5.2,2.4,z=-4.2,x=lead_x,y=lead_y,r=.25)
    body=body.union(box(5.7,1,1.5,z=-4.65,x=lead_x,y=lead_y-2.5,r=.1))
    for dx in[-1.1,1.1]:body=body.union(box(.7,3.5,.8,z=-5.0,x=lead_x+dx,y=lead_y+.8,r=.1))
    a.add('battery-white-two-pin-visible-plug',body,'connector','#d8d3b9',['photo-1'],notes='Own source white2P visiblebody and two webs/side latches, not a certified JST part or hidden clamp/contact model.');cell_ids.append('battery-white-two-pin-visible-plug')
    def wire(name,points,color):
        vertices=[];faces=[]
        for i,p in enumerate(points):
            t=np.array(points[min(i+1,len(points)-1)])-np.array(points[max(i-1,0)]);t/=np.linalg.norm(t);u=np.cross(t,[0,0,1]);u/=np.linalg.norm(u);v=np.cross(t,u)
            for j in range(12):vertices.append(np.array(p)+.4*(math.cos(j*math.pi/6)*u+math.sin(j*math.pi/6)*v))
        for i in range(len(points)-1):
            for j in range(12):k=i*12+j;l=i*12+(j+1)%12;faces.extend([[k,l,l+12],[k,l+12,k+12]])
        vertices.extend([points[0],points[-1]]);start=len(vertices)-2;end=start+1
        for j in range(12):faces.extend([[start,(j+1)%12,j],[end,(len(points)-1)*12+j,(len(points)-1)*12+(j+1)%12]])
        mesh=trimesh.Trimesh(vertices,faces,process=True);mesh.fix_normals();a.add(name,mesh,'wire',color,['photo-1'],notes='Source-visible short lead path estimate only; hidden endpoint/signal order and mechanical compliance unknown.');cell_ids.append(name)
    for dx,color,n in[(0,'#bb2924','red'),(.85,'#1c211f','black')]:
        points=[]
        for t in np.linspace(0,1,30):
            p=np.array([lead_x+dx,-15.7,-3.2])*(1-t)**3+3*np.array([-15.2+dx,-3.0,-4.8])*(1-t)**2*t+3*np.array([-11+dx,-7,-4.9])*(1-t)*t*t+np.array([-12.6+dx,-22.2,-5.8])*t**3;points.append(p.tolist())
        wire('cell-short-lead-'+n,points,color)
    groups=[dict(id='frame-inspection',parts=frame_ids,offsetMm=[-35,0,-10],sourceIds=refs,basis='image-measurement',notes='Frame and visible fastening heads remain a group; inspection displacement, not certified disassembly.'),dict(id='cell-inspection',parts=cell_ids,offsetMm=[0,0,-24],sourceIds=['photo-1'],basis='image-measurement',notes='Cell and shortlead exterior move together to reveal UNKNOWN board. No physical lead-flex/connector mating simulation.')]
    a.finish([54,54,14],[('front',0),('back',1)],groups=groups,extra=dict(connectorAnchors=[dict(id='upper-mbus',type='MBUS-30P',centerMm=[19.7,0,7],allowConnections=False,pinOrderStatus='Own30posts only, localpin1 and host matrix unverified',sourceIds=['photo-0','dimensions']),dict(id='rear-mbus',type='MBUS-30P',centerMm=[19.87,0,-5.4],allowConnections=False,pinOrderStatus='Own30female cavities only; hidden contacts and mirroredview unverified',sourceIds=['photo-1','dimensions'])]))
    path=a.out/'model.json';m=json.loads(path.read_text());m['provenance']['reproducer']=dict(file='tools/rebuild-stack051-m002.py',sha256=sha(__file__),helperFile='tools/resume-k116-common-v1.py',helperSha256=sha(R/'tools/resume-k116-common-v1.py'));m['sourceReconstruction']=dict(manufacturerCAD=False,sourceBoundedOnly=True,hiddenPCB='UNKNOWN source-envelope, not layout CAD',physicalMating=False,guestExecution=False);m['modelCompleteness']=dict(status='partial',fullIncludedProductModeled=False,includedFunctionalResources=[dict(item='M002 module with750mAh cell/white2Plead',packageQuantity=1,modeledQuantity=1,scope='visible exterior only; hidden protection and clamp/contact paths unknown')],noBehaviorImplemented=True);m['presentation']['focusTargets']=[dict(id='unknown',label='PCB UNKNOWN · 展开翻转查看',partId='pcb-main-unknown-back')];write(path,m);v=json.loads((a.out/'verification.json').read_text());v['modelSha256']=sha(path);v['sourceBoundedOnly']=True;write(a.out/'verification.json',v);return {'modelSha256':sha(path),'meshes':len(m['parts']),'derivedParts':len(m['derivedParts'])}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();assert not args.output.exists()or not list(args.output.iterdir()),'Use empty output';print(json.dumps(build(args.output)))
