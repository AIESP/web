#!/usr/bin/env python3
"""Offline photo-bounded A016 charger dock; no exact CAD or electrical route."""
import argparse,hashlib,json,math,pathlib,shutil
import cv2,numpy as np,cadquery as cq,trimesh
from PIL import Image
from shapely.geometry import Point,box as polygon_box
from accessory_expansion_asset import Asset,box,cyl,circle,group,write,sha,mesh
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base-m5go-charger-a016'

class ChargerAsset(Asset):
    """Product-local crease normals; the published shared helper stays frozen."""
    def add(self,name,q,role,color,sourceIds,basis='image-measurement',**extra):
        m=q if isinstance(q,trimesh.Trimesh)else mesh(q)
        # Split shading across 35 degree creases without moving/adding faces.
        adjacent=m.vertex_faces[m.faces.reshape(-1)]
        valid=adjacent>=0;indices=np.maximum(adjacent,0)
        normals=m.face_normals;own=np.repeat(normals,3,axis=0)
        candidate=normals[indices];weight=m.area_faces[indices]
        valid&=np.einsum('nkj,nj->nk',candidate,own)>math.cos(math.radians(35))
        n=(candidate*(weight*valid)[...,None]).sum(axis=1)
        n/=np.linalg.norm(n,axis=1)[:,None]
        values=np.concatenate([m.vertices[m.faces].reshape(-1,3),n],axis=1).astype('<f4')
        assert np.array_equal(values[:,:3],m.vertices[m.faces].reshape(-1,3).astype('<f4'))
        self.buffers.append(values.tobytes());self.parts.append(dict(name=name,role=role,color=color,basis=basis,sourceIds=sourceIds,byteOffset=self.offset,vertexCount=len(values),boundsMm=m.bounds.tolist(),**extra));self.offset+=values.nbytes
        self.checks.append(dict(part=name,positionsUnchanged=True,normalMethod='area weighted face-corner normals within35deg; sharp creases split',finiteUnitNormals=bool(np.isfinite(n).all()and np.max(abs(np.linalg.norm(n,axis=1)-1))<1e-8)))
        return m,values

def rectify(a):
    # Landmark fits describe source projection only, not camera/manufacturing metrology.
    rearH=np.array([[.08955686100870204,-.09908627477938868,-.3751732536093713],[-.08142340307589048,-.10194332000888516,60.574109267595084],[-.000029002626037075005,.0003013525574354074,1]])
    frontPixels=np.float32([[507,206],[302,301],[437,492],[651,377]])
    frontMm=np.float32([[22,22],[-22,22],[-22,-22],[22,-22]])
    frontH=cv2.getPerspectiveTransform(frontPixels,frontMm)
    width=1000;extent=60.;P=np.array([[width/extent,0,width/2],[0,-width/extent,width/2],[0,0,1.]])
    records=[]
    for n,H,name in [(0,frontH,'front-visible-metal-rectified'),(1,rearH,'back-opening-face-rectified')]:
        source=a.source_photo(n);im=np.array(Image.open(source).convert('RGB'));out=cv2.warpPerspective(im,P@H,(width,width),flags=cv2.INTER_LINEAR)
        path=a.out/(name+'.webp');Image.fromarray(out).save(path,lossless=True)
        record=dict(file=path.name,sourceId='photo-'+str(n),sourceSha256=sha(source),matrixSourceToMm=H.tolist(),matrixMmToTexturePixels=P.tolist(),sizePx=[width,width],canonicalExtentMm=extent,sha256=sha(path),method='Own original photograph homography. Projection used only on bounded visible metal faces/known opening board regions; no whole-shell wrap, paper or generated printing.',uncertainty='Manual/photo landmark calibration and historical32/8mm spacing reference; not fit/manufacturing or independent1:1 verification.')
        records.append(record);a.textures.append(record)
    write(a.out/'photo-projection.json',dict(records=records,backReferencePixels=[[196.2061882,351.1591034],[245.6505623,397.9688835],[296.3547173,445.8466644],[402.1328773,190.8631401],[451.6543560,233.5918484],[501.8211994,277.2004089]],backReferenceMm=[[-16,8],[-16,0],[-16,-8],[16,8],[16,0],[16,-8]],backInternalFitResidualMm=.0170971,frontReferencePixels=frontPixels.tolist(),frontReferenceMm=frontMm.tolist(),magnetCenterChoiceMm=[14.1,18.1],magnetPhotoUncertaintyMm=.9,hiddenDepths='bounded interior estimates; not measured'))
    return 1/extent

def face(a,name,texture,outline,center,uvscale,back=False,holes=None,source='photo-1',role='visible-board-face',sourceCenter=None):
    # For back surfaces no local X mirror is applied: geometry remains worldXY.
    uvcenter=sourceCenter or center[:2]
    a.photo_surface(name,texture,outline,center,[uvscale,0,.5+uvcenter[0]*uvscale,0,uvscale,.5+uvcenter[1]*uvscale],[source,'dimensions'],holes=holes,side='back'if back else'front',notes='Finite own-photo face on its supporting solid; no paper/assumed drive pattern or hidden routing. Source image lighting retained; physical depths estimated.')
    a.derived[-1]['role']=role

def build(output):
    a=ChargerAsset(ID,output);p=a.plan;refs=['official-docs-current','dimensions','photo-0','photo-1','photo-2'];uvscale=rectify(a)
    holes=[(x,y)for x in[-16,16]for y in[-8,0,8]];corners=[(x,y)for x in[-22,22]for y in[-22,22]];heads=[(x,y)for x in[-22,22]for y in[-12,12]]
    magnets=[(x,y)for x in[-14.1,14.1]for y in[-18.1,18.1]]
    proto=[((i-1.5)*2.54+.7,-16.1)for i in range(4)]
    keypads=[(x,y)for x in[-.9,1.65]for y in[6.6,9.15,11.7]]
    # Explicit interior envelope, not a reconstructed hidden mold/PCB.
    front=box(54.5,54.5,5.4,z=-1.4,r=5).cut(box(51.5,51.5,4.0,z=-1.5,r=3.7))
    rear=box(54.5,54.5,4.18,z=-5.6,r=5).cut(box(51.5,51.5,3.0,z=-4.4,r=3.7))
    for x,y in holes:
        for target in['front','rear']:
            q=locals()[target].cut(cyl(2.4,15,x,y,-7))
            if target=='front':front=q.cut(cyl(3.0,.6,x,y,3.45))
            else:rear=q.cut(cyl(3.0,.6,x,y,-5.61))
    for x,y in corners:
        front=front.cut(cyl(1.65,15,x,y,-7));rear=rear.cut(cyl(1.65,15,x,y,-7))
    for x,y in heads:
        front=front.cut(cyl(2.4,.8,x,y,3.25))
        rear=rear.cut(cyl(1.8,.5,x,y,-5.61))
    # Front pogo opening; back proto row is a separate photographed opening.
    front=front.cut(box(11,3.5,8,y=-20,z=-2,r=.35))
    rear=rear.cut(box(11.3,2.1,4,x=.7,y=-16.1,z=-6,r=.9))
    keyhole=cyl(2.9,4,x=.55,y=8.5,z=-6).union(box(2.9,5.7,4,x=.55,y=12.7,z=-6,r=1.4))
    rear=rear.cut(keyhole)
    for x,y in magnets:rear=rear.cut(cyl(4.35,.48,x,y,-5.61))
    # Only source-visible side apertures; unknown clips are not repeated by symmetry.
    for x in[-16,0,16]:rear=rear.cut(box(2.6,5,1.2,x=x,y=-26.5,z=-3.1))
    front=front.cut(box(9.8,7,3.7,y=26,z=-.6,r=.5))
    # The molded M5 outline comes from the exact-SKU drawing, not a text font/decal.
    drawing=np.array(Image.open(a.src/'dimensions.png').convert('L'));cut=drawing[1740:2120,1950:2360];contours,hierarchy=cv2.findContours(np.uint8(cut<100)*255,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
    engraved=0
    for i,c in enumerate(contours):
        if hierarchy[0,i,3]!=-1 or cv2.contourArea(c)<1000:continue
        def polygon(q):
            pts=cv2.approxPolyDP(q,.45,True)[:,0,:]
            return [((float(x)+1950-2146)*54/1064,(1910-(float(y)+1740))*54/1064)for x,y in pts]
        q=cq.Workplane('XY').polyline(polygon(c)).close()
        for j,h in enumerate(hierarchy[0]):
            if h[3]==i:q=q.polyline(polygon(contours[j])).close()
        front=front.cut(q.extrude(.15).translate((0,0,3.88)));engraved+=1
    assert engraved==2,engraved
    a.add('case-front',front,'shell','#a8aeaa',refs);a.add('case-rear',rear,'shell','#a8aeaa',refs)
    frontIds=['case-front'];rearIds=['case-rear']
    for i,(x,y)in enumerate(magnets):
        # Visible black covers do not certify hidden magnet alloy/thickness.
        a.add('magnet-visible-back-'+str(i),cyl(4.2,.25,x,y,-5.58),'magnetic-visible-face','#151917',['photo-1']);rearIds.append('magnet-visible-back-'+str(i))
        # A shallow same-colour outline preserves the front molding appearance.
        ring=cyl(4.3,.04,x,y,4.0).cut(cyl(4.14,.1,x,y,3.98));name='magnet-front-mold-ring-'+str(i)
        a.add(name,ring,'shell','#9ea5a1',['photo-0','photo-2']);frontIds.append(name)
    headSourceCenters=[[-22.027605,-12.289274],[-22.164097,11.265977],[21.360956,-12.21332],[21.678484,11.771334]]
    for i,(x,y)in enumerate(heads):
        name='front-visible-head-'+str(i);a.add(name,cyl(2.1,.28,x,y,3.5),'fastener','#b9bcb7',['photo-0']);frontIds.append(name)
        name='front-visible-head-photo-'+str(i);face(a,name,'front-visible-metal-rectified.webp',circle(0,0,1.65),[x,y,3.79],uvscale,source='photo-0',role='fastener',sourceCenter=headSourceCenters[i]);a.derived[-1]['sourceFaceCenterRectifiedMm']=headSourceCenters[i];frontIds.append(name)
        name='rear-visible-insert-'+str(i);q=cyl(1.65,.24,x,y,-5.6).cut(cyl(.95,.4,x,y,-5.7));a.add(name,q,'fastener','#b49b50',['photo-1']);rearIds.append(name)
        name='rear-visible-center-'+str(i);a.add(name,cyl(.9,.22,x,y,-5.6),'fastener','#afb6ad',['photo-1']);rearIds.append(name)
    # Four distinct source contacts. Pitch is a photo estimate, not the back-proto label.
    a.add('pogo-dark-carrier',box(10.6,3.1,.65,y=-20,z=3.28,r=.25),'connector','#252a27',['photo-0','photo-3'])
    for i in range(4):
        x=(i-1.5)*2.54
        a.add('pogo-barrel-'+str(i),cyl(.63,1.2,x,-20,3.72),'contact','#bca354',['photo-0','photo-3'])
        a.add('pogo-tip-'+str(i),cyl(.38,.68,x,-20,4.92),'contact','#cfb66e',['photo-0','photo-3'])
    # Unknown carrier is mechanically cleared for the known through-hole paths.
    outline=[[-24,-24],[24,-24],[24,24],[-24,24]];boardholes=[circle(x,y,3.15)for x,y in holes]+[circle(x,y,.6)for x,y in proto+keypads]
    a.pcb([48,48,.8],[0,0,-3.85],outline=outline,holes=boardholes,labelSide='front',labelSize=[19,4],labelOffset=[0,0],color='#87938c',notes='Estimated interior carrier only. Actual outline/layers/circuit/routing unknown. Back-visible finite board patches and six partially visible keyhole pads plus fourPROTO wells follow own photo; holes/estimated depth not certified PCB layout.')
    # Finite known back regions on the actual placeholder back plane. Clipped
    # edge bores become notches, not invalid holes extending outside a face.
    knownkey=Point(.55,8.5).buffer(2.75,resolution=32).union(polygon_box(-.80,10,1.90,15.4))
    knownproto=polygon_box(-4.7,-16.95,6.1,-15.25)
    for name,region,points in [('keyhole-known-board-face',knownkey,keypads),('proto-known-board-face',knownproto,proto)]:
        for x,y in points:region=region.difference(Point(x,y).buffer(.63,resolution=24))
        assert region.geom_type=='Polygon'
        face(a,name,'back-opening-face-rectified.webp',list(region.exterior.coords)[:-1],[0,0,-4.26],uvscale,back=True,holes=[list(q.coords)[:-1]for q in region.interiors])
    # Source-visible board faces stop at aperture edges and keep true empty bores.
    for label,points in [('proto',proto),('keyhole',keypads)]:
        for i,(x,y)in enumerate(points):
            a.add(label+'-visible-pad-'+str(i),cyl(.94,.06,x,y,-4.31).cut(cyl(.6,.2,x,y,-4.4)),'contact','#b6bab1',['photo-1'])
            face(a,label+'-visible-pad-face-'+str(i),'back-opening-face-rectified.webp',circle(0,0,.91),[x,y,-4.32],uvscale,back=True,holes=[circle(0,0,.61)],source='photo-1',role='contact')
    # USB-C is a source-visible hollow visual connector, all connection permission disabled.
    a.derived.append({'id':'usb-c-input','kind':'connector-visual','connectorType':'USB-C','allowConnections':False,'geometry':{'centerMm':[0,27.15,1.15],'rotation':[-math.pi/2,0,0]},'basis':'image-measurement','sourceIds':['photo-0','photo-2','photo-3'],'notes':'Bounded visible USB-C mouth/sleeve. Vendor, hidden depth and electrical role/rating unverified; no PD, I2C or guest route inferred.'})
    a.anchors.append({'id':'usb-c-input','type':'USB-C','centerMm':[0,27.15,1.15],'rotation':[-math.pi/2,0,0],'allowConnections':False,'pinOrderStatus':'unknown exact connector and local wiring','sourceIds':['photo-0','photo-2','photo-3']})
    a.anchors.append({'id':'pogo-visible-row','type':'POGO-4P','centerMm':[0,-20,5.6],'rotation':[0,0,0],'allowConnections':False,'pinOrderStatus':'unknown physical ordering/mating view; MBus table is not pin1 proof','sourceIds':['photo-0','photo-3','official-docs-current']})
    groups=[group('front-case-inspection',frontIds,[35,0,16],refs,'Front shell and visible front fasteners move together; inspection only, not a certified disassembly path.'),group('rear-case-inspection',rearIds,[-35,0,-16],refs,'Rear shell/visible magnetic covers and inserts remain one inspection group. Unknown board and contacts stay fixed.')]
    verification=a.finish(groups);path=pathlib.Path(output)/'model.json';m=json.loads(path.read_text());m['provenance'].update(cadStatus='No exact A016 CAD/embeddedSTEP in pinned complete1002-entry tree. Photo/drawing bounded generated geometry only, no related Bottom3 borrowed.',sourceLicense='Generated geometry in project; manufacturer photos/drawing retain original rights, no independently verified open photo license.',reproducer={'file':'tools/rebuild-a016-charger.py','sha256':sha(__file__),'helperFile':'tools/accessory_expansion_asset.py','helperSha256':sha(R/'tools/accessory_expansion_asset.py')});m['limitations']=p['limitations']
    m['sourceReconstruction']={'manufacturerCAD':False,'sourceGeometry':'photo/drawing bounded; sharp crease normals do not modify vertex positions','hiddenPCB':'UNKNOWN placeholder with finite own-source visible rear regions only','guestExecution':False,'physicalMating':False}
    m['presentation']['focusTargets']=[{'id':'unknown','label':'PCB UNKNOWN · 展开后查看','partId':'pcb-main-unknown-front'},{'id':'usb-c','label':'USB-C · 禁连','partId':'usb-c-input'},{'id':'pogo','label':'Pogo触点 · 禁连','partId':'pogo-tip-0'}]
    write(path,m);verification.update(modelSha256=sha(path),sourceBoundedOnly=True);write(pathlib.Path(output)/'geometry-stage.json',verification);return verification

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir()),'Use empty output';print(json.dumps(build(a.output),ensure_ascii=False))
