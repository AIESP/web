#!/usr/bin/env python3
"""Rebuild visible V1.2 mechanics from its primary photo, never the complete V1.1 solid.

This is an intermediate physical draft. Checks and independent photo/port review must
bind its exact output before it can enter an immutable stage packet.
"""
import argparse,copy,gzip,hashlib,json,math
from pathlib import Path
import numpy as np,trimesh,manifold3d
from shapely.geometry import Polygon,Point,box,LineString
from shapely.ops import unary_union

ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root
original=json.loads((r/'sources/original-model.json').read_text());m=copy.deepcopy(original);pid=m['id'];dest=r/'draft-payload/web/platform/assets'/pid;dest.mkdir(parents=True,exist_ok=True)
profile=json.loads((r/'native-v1x-pcb-cross-section.json').read_text());reg=json.loads((r/'source-v12-photo-cad-registration.json').read_text());census=json.loads((r/'native-pcb-loop-census.json').read_text());H=np.array(reg['rawCadToPhotoHomography']);inv=np.linalg.inv(H);T=np.array([16.4465,-50.0634,0]);parts=[];buffers=[];offset=0;measurements=[]
photo=['photo-angle'];metal={'opacity':1,'metalness':.65,'roughness':.37};plastic={'opacity':1,'metalness':0,'roughness':.72};copper={**metal,'polygonOffset':{'factor':-1,'units':-2}}
def rows(mesh):return np.c_[mesh.vertices[mesh.faces].reshape(-1,3),np.repeat(mesh.face_normals,3,axis=0)]
def cube(lo,hi):
 lo=np.array(lo);hi=np.array(hi);q=trimesh.creation.box(extents=hi-lo);q.apply_translation((lo+hi)/2);return q
def extrusion(poly,lo,hi):
 if poly.geom_type=='MultiPolygon':return trimesh.util.concatenate([extrusion(p,lo,hi)for p in poly.geoms])
 cs=manifold3d.CrossSection([list(poly.exterior.coords)]+[list(p.coords)for p in poly.interiors],manifold3d.FillRule.EvenOdd);solid=cs.extrude(hi-lo);assert str(solid.status())=='Error.NoError';sm=solid.to_mesh();q=trimesh.Trimesh(sm.vert_properties[:,:3],sm.tri_verts,process=True);q.apply_translation([0,0,lo]);return q
def boolop(op,meshes):return getattr(trimesh.boolean,op)(meshes,engine='manifold')
def add(name,mesh,color,role='component',basis='',sourceIds=None,material=None,**kw):
 global offset
 v=rows(mesh).astype('<f4') if isinstance(mesh,trimesh.Trimesh) else np.asarray(mesh,dtype='<f4');tri=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1);v=tri[area>1e-11].reshape(-1,6);assert len(v)and np.isfinite(v).all()
 p={'name':name,'role':role,'color':color,'material':material or plastic,'sourceIds':sourceIds or photo,'basis':basis,'byteOffset':offset,'vertexCount':len(v),'boundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],**kw};parts.append(p);buffers.append(v);offset+=v.nbytes;return p
def frompx(points):
 q=np.c_[np.array(points),np.ones(len(points))]@inv.T;return q[:,:2]/q[:,2,None]+T[:2]
def rectpx(rect):
 x0,y0,x1,y1=rect;return Polygon(frompx([[x0,y0],[x1,y0],[x1,y1],[x0,y1]]))
def package(name,rect,height,color='#151b18',base=0,basis='',role='component',sourceIds=None,cutouts=None,**kw):
 p=rectpx(rect);record={'name':name,'actualPhotoRectPx':rect,'sourceId':'photo-angle','assemblyOutlineXYMm':list(map(list,p.exterior.coords)),'heightMm':height,'heightUncertaintyMm':max(.25,height*.3),'notCurrentProductionDieOrVendorCertification':True};measurements.append(record)
 if cutouts:p=p.difference(unary_union(cutouts))
 return add(name,extrusion(p,base,base+height),color,role,basis='Same V1.2 primary front photo four-mount homography; actual visible XY footprint. Height/hidden profile estimated, not OEM solid. '+basis,sourceIds=sourceIds,**kw)
loops=[Polygon(np.array(q)+T[:2])for q in profile['loopPointXYRawMm']];gpio=[q for q in census if abs(q['areaMm2']-math.pi*.9**2)<.001];assert len(gpio)==26
holes=[q for i,q in enumerate(loops)if i and i not in {g['loop']for g in gpio}];holes += [Point(*(np.array(q['centreRawXY'])+T[:2])).buffer(.45,quad_segs=24)for q in gpio];pcb_source=loops[0].difference(unary_union(holes));pcb=pcb_source.simplify(.00005,preserve_topology=True);assert pcb.is_valid and pcb.hausdorff_distance(pcb_source)<=.000051
cs=manifold3d.CrossSection([list(pcb.exterior.coords)]+[list(q.coords)for q in pcb.interiors],manifold3d.FillRule.EvenOdd);solid=cs.extrude(1.5);assert str(solid.status())=='Error.NoError';sm=solid.to_mesh();pcbmesh=trimesh.Trimesh(sm.vert_properties[:,:3],sm.tri_verts,process=True);pcbmesh.apply_translation([0,0,-1.5]);assert pcbmesh.is_volume and abs(cs.area()-pcb.area)<.00001
add('pcb-v12-photo-qualified-outline',pcbmesh,'#1b211e','pcb',basis='Old V1X T22_GPS_V1-1 PCB mid-section only, source frame proper identity+T[16.4465,-50.0634,0]. Four independent actual V1.2 mount points fit;26 held-out GPIO centres max1.1392px. Only26 oldR.9 CAD voids replaced by actual-photo drillR.45±.1mm; fourmounts/wire aperture retained. Covered USB/SMA/switch through-holes conditional legacy mechanical reference, actual V1.2 hidden shapes unverified. Sampled profile simplified within.00005mm and Manifold EvenOdd extrusion area delta<.00001mm2 before float32; sourceBRep untouched. This removes zero-area aligned tangent triangulation seams without moving physical hole centres. Thickness1.5±.2mm remains estimate.',sourceIds=['photo-angle','cad-v1x'])
for side,z,n in [('front',0,1),('back',-1.5,-1)]:
 meshes=[]
 for q in gpio:
  c=np.array(q['centreRawXY'])+T[:2];angles=np.arange(96)*2*math.pi/96;unit=np.c_[np.cos(angles),np.sin(angles)];xy=np.vstack([c+.9*unit,c+.45*unit]);vv=np.c_[xy,np.full(192,z)];ff=[]
  for i in range(96):
   j=(i+1)%96;ff.extend([[i,j,96+j],[i,96+j,96+i]])
  faces=np.array(ff);faces=faces if n==1 else faces[:,::-1];meshes.append(trimesh.Trimesh(vv,faces,process=False))
 add('gpio-26-'+side+'-copper',trimesh.util.concatenate(meshes),'#c6ab57','connector',basis='Exactly26 independently counted source-photo annuli on actual PCB surfaces, outerR.9 reference/innerR.45±.1 photo estimate. Zero-thickness visual copper opt-in depth bias; no moved geometry, inner layers, ordinal or mating claim.',material=copper)
# Empty stock holder. Original fused CAD battery is intentionally excluded.
cross=box(-10.5,-9,10.5,-1.5).difference(Point(0,-11.8).buffer(9.05,quad_segs=64));cradle=extrusion(cross,-34.4634,35.4634)
rot=np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1]]);cradle.apply_transform(rot);cradle.apply_translation([0,1,0]) # localZ maps-Y: final[-34.4634,35.4634]
holder=boolop('union',[cradle,cube([-10.5,-38.0634,-16.5],[10.5,-34.4634,-1.5]),cube([-10.5,35.4634,-16.5],[10.5,39.0634,-1.5])]);leaves=[];rootfoils=[]
for side,wall in [(-1,-34.4634),(1,35.4634)]:
 yz=np.array([[wall+side*2.4,-1.5],[wall+side*2.4,-4.6],[wall+side*.25,-7.8],[wall-side*4.5,-8.4],[wall-side*4.8,-10.0]])
 leaf=extrusion(LineString(yz).buffer(.125,cap_style=2,join_style=2),-3.2,3.2);leaf.apply_transform(np.array([[0,0,1,0],[1,0,0,0],[0,1,0,0],[0,0,0,1]]));leaves.append(leaf);holder=boolop('difference',[holder,leaf]);yy=sorted([wall+side*2.525,wall+side*9.0]);foil=cube([-3.2,yy[0],-1.75],[3.2,yy[1],-1.5]);rootfoils.append(foil);holder=boolop('difference',[holder,foil])
add('battery-holder-empty-v12-photo',holder,'#111713',basis='SameSKU rear photo empty18650 cradle; V1X native outer21×77.1268, endwalls and R9.05 cradle are conditional mechanical starting dimensions, corroborated V1.2 photo. Source fused65×Ø18 cell excluded. Endwall slots receiving actual leaves simplified; ±.8mm visible plastic and hidden relief uncertainty. No battery cell/capacity/hidden structure claimed.',sourceIds=['photo-angle','cad-v1x'])
for i,q in enumerate(leaves):
 add('battery-leaf-photo-'+str(i),q,'#bba55d','connector',basis='Two actual rear-photo bent brass contact leaves, width6.4±.8/sheet.25±.1 and bend±1mm estimates. Actual empty holder surface, no polarity, insertion axis or mating certification.',material=metal)
 add('battery-leaf-photo-root-foil-'+str(i),rootfoils[i],'#bac0b5','connector',basis='Actual rearphoto silver rootfoil soldertab outside emptyholder, not flattenedPCBprinting. Width6.4±.8/visiblelength6.475±1/sheet.25±.1mm estimate on actual estimatedPCBbackplane; meets goldleaf exterior. Receiving.25mm shallowholderrelief explicitlyestimated, hidden solderjoint/electricalpolarity unknown.',material=metal)
# SameSKU front photo components, actual XY; hidden package heights explicit estimates.
package('wifi-antenna-observed-metal', [240,103,354,151],1.6,'#babfb0',basis='Visible top stamped antenna housing only; schematic page4 supports3D_ANT, actual internal feed not reconstructed.')
package('esp32-photo-qfn', [265,209,311,255],.85,basis='Schematic names ESP32-DOWDQ6; visible square package, die/currentproduction unverified.')
package('top-crystal-photo',[340,222,360,249],1.0,'#bcc0b4')
package('flash-photo-8lead-body',[243,305,282,336],1.0)
package('psram-photo-8lead-body',[290,306,329,336],1.0)
package('upper-regulator-photo',[353,270,368,286],.65)
package('upper-photo-qfn',[347,326,376,351],.8)
package('pmu-photo-axp-region',[311,457,359,498],.8,basis='ExactV1.2 AXP2101 source schematic/PCB printing; package only, inner routes/die unknown.')
package('power-inductor-photo',[302,512,329,535],1.5,'#8c9290')
package('lower-power-photo',[366,500,388,517],.8)
radio_pad_shapes=[rectpx([x-3,y-3,x+3,y+3])for y in[563,693]for x in np.linspace(211,326,8)]
gnss_pad_shapes=[rectpx([x-2,y-2,x+2,y+2])for x in[246,349]for y in np.linspace(717,829,12)]
package('radio-module-photo-pcb',[207,563,331,699],.8,'#3d6242',cutouts=radio_pad_shapes,basis='Mechanical outline from923MHz source photo, target868/915 RF selection unchanged. SameV1.2 common footprint reference, vendor/BOM exactidentity unverified. Visible castellated receiving edges explicitly simplified to contact silhouettes; hidden edge profile unknown.')
package('radio-module-photo-cover',[212,575,325,687],2.0,'#b6b9af',base=.8,basis='Unlabelled metal cover instead of copying923MHz sticker to868/915 target.')
package('gnss-photo-module-pcb',[249,708,348,836],.8,'#39694c',cutouts=gnss_pad_shapes,basis='Mechanical carrier from sourceV1.2 photo; GNSSbatchunspecified, NEO6/M8 labels not promoted to currenttarget identity. Simplified visible castellated receiving edges, not hidden manufacturing profile.')
package('gnss-photo-metal-cover',[255,716,341,829],1.8,'#c1c4b9',base=.8,basis='No copiedNEO-6M label/currentproduction claim.')
# Visible castellation contact strips: photo counts8each for radio. No manufactured lead paths or electrical pin ordinal.
radio_leads=[]
for y in [563,693]:
 for x in np.linspace(211,326,8):radio_leads.append(extrusion(rectpx([x-3,y-3,x+3,y+3]),0,.8))
add('radio-16-photo-castellations',trimesh.util.concatenate(radio_leads),'#bca65c','connector',basis='Photo independently shows8+8castellations, schematic16lead carrier. Visible pads only; no pin1/electrical mapping or plug axis.',material=metal)
gnss_leads=[]
for x in[246,349]:
 for y in np.linspace(717,829,12):gnss_leads.append(extrusion(rectpx([x-2,y-2,x+2,y+2]),0,.75))
add('gnss-photo-castellated-edges',trimesh.util.concatenate(gnss_leads),'#c0b57f','connector',basis='Source photo visible castellated side edges, schematic24-pinGNSS footprint; not currentGNSSpart identity, ordinal or electrical routing.',material=metal)
# Small passives independently selected from the same photo; no hidden pad/trace fabrication.
passives=[(229,157,240,179),(244,157,253,179),(256,162,263,178),(266,164,273,177),(279,159,285,177),(305,166,312,189),(306,193,313,209),(326,193,335,200),(341,194,357,201),(344,205,357,213),(344,214,358,220),(326,221,339,229),(241,229,254,236),(325,252,337,264),(344,255,359,263),(345,269,359,276),(374,264,382,278),(373,280,382,294),(374,296,384,305),(235,273,242,288),(244,273,252,288),(254,275,260,287),(265,275,274,287),(277,275,285,287),(288,275,295,287),(294,288,301,301),(305,288,312,301),(316,288,323,301),(327,288,333,301),(346,296,357,303),(344,307,358,315),(352,361,372,368),(349,373,373,380),(352,383,374,394),(326,388,339,401),(325,409,339,425),(270,393,287,401),(293,393,310,401),(273,383,286,388),(293,383,308,388),(285,438,302,445),(285,448,302,455),(286,458,302,465),(285,468,300,477),(285,483,300,490),(342,439,357,446),(369,446,385,453),(370,458,385,465),(370,470,385,477),(371,482,385,489),(230,454,243,460),(230,465,242,470),(230,477,243,483),(229,490,243,495),(230,502,242,509),(230,513,242,519),(230,525,243,533),(275,512,284,530),(333,512,342,531),(290,538,313,545),(343,520,350,532),(351,521,358,533),(344,580,353,593),(343,598,351,609),(215,706,222,715),(215,718,223,726),(216,729,223,737),(215,741,223,750),(217,754,224,762),(216,765,225,775),(209,773,226,783),(212,797,226,810)]
for i,rect in enumerate(passives):
 if i in[15,36,37,69]:continue # repeated regulator/LED body or photo-overlapping passive, retained in firstdraftnegative
 q=package('observed-smd-%03d'%i,list(rect),.45,'#777d6d',basis='Actual photo visible passive footprint; .45±.25mm height estimate, value/die/BOMunresolved.');
 # End metallization is an actual visible surface reference, no solid solder bulge into neighbours.
# Photographic backup cell and two actual statusLED packages; no batterycapacity/electricalcurrent claim.
backup=Point(*frompx([[400,769]])[0]).buffer(3.15,quad_segs=48);add('gnss-backup-photo-cell',extrusion(backup,0,1.9),'#bfc3b9',basis='Visible round backup package in sameV1.2 photo, approximate diameter6.3±.5/height1.9±.5mm; chemistry/capacity/pin polarity unverified.',material=metal)
for name,rect in [('charge-led-observed',[268,395,286,406]),('status-led-observed',[292,395,309,407])]:package(name,rect,.65,'#bcbba5',role='led',basis='Visible light package only; no fabricated current runtime electrical binding.')
# USB: actual Micro footprint from sameV1.2 photo+J1 MICRO_USB_SMT, not the 13.6mm legacy supplied plug.
usbxy=rectpx([159,451,212,516]);b=np.array(usbxy.bounds);x0,y0,x1,y1=b;z0=.08;z1=2.8
outer=cube([x0,y0,z0],[x1,y1,z1]);cavity=cube([x0-.2,y0+.35,z0+.3],[x1-.35,y1-.35,z1-.3]);shell=boolop('difference',[outer,cavity]);add('micro-usb-photo-hollow-shell',shell,'#b9bdb7','connector',basis='Actual sameSKU photo Micro shell footprint, sourceV1.2 latestschematic J1 MICRO_USB_SMT. Height2.72±.5/wall.3±.1/internaldepthestimated; actual hollow sleeve and tongue, not legacy unqualified13.6mm suppliedplug, not TypeC or matingcertificate.',sourceIds=['photo-angle','beam12-stage27-latest-schematic'],material=metal)
add('micro-usb-photo-tongue',cube([x0+.6,y0+.65,1.05],[x1-.35,y1-.65,1.55]),'#222822','connector',basis='Reference Micro5-contact black tongue physically inside source-observed metal sleeve; hidden crosssection±.25mm not manufacturerCAD.')
contacts=[]
for y in np.linspace(y0+1.0,y1-1.0,5):contacts.append(cube([x0+.65,y-.14,1.55],[x1-.5,y+.14,1.61]))
add('micro-usb-five-reference-contacts',trimesh.util.concatenate(contacts),'#bba75d','connector',basis='Fivecontacts from sameSKU J1 MICRO_USB_SMT source schematic; visual estimated pitch/layout only, no pinordinal/axis/mating grant.',material=metal)
# Actual three leftedge buttons; only existing power/user bindings, reset remains unbound.
for i,(name,rect)in enumerate([('power',[167,550,195,584]),('user',[167,625,195,657]),('reset',[167,700,195,730])]):
 p=package('button-'+name+'-photo-housing',rect,2.0,'#b7bcb5',material=metal,basis='Actual visible metal switchhousing, mechanical registration independently from sameV1.2 photo.');bb=np.array(p['boundsMm']);lo=bb[0].copy();hi=bb[1].copy();lo[0]-=.8;hi[0]=lo[0]+.8;lo[1]+=.8;hi[1]-=.8;lo[2]=.5;hi[2]=1.5;add('button-'+name,cube(lo,hi),'#d4d6c8','button',basis='Visible sideactuator estimate ±.3mm, existing runtime binding only. Reset visualonly, no inventedGPIO.',**({'controlId':name}if name in['power','user']else{}))
# Hollow SMA axis +X independently from exact source photo; no electrical SPI-to-RF conflation.
sma_c=[39.25516-50.0634,6.2];sma_xlo=13.5;sma_xhi=23.55
def xaxis(q,x,y,z):
 q.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[0,1,0]));q.apply_translation([x,y,z]);return q
height=sma_xhi-sma_xlo;zz=np.linspace(-height/2,height/2,161);prof=np.vstack([[2.15,-height/2],np.c_[np.full(len(zz),3.175),zz],[2.15,height/2],[2.15,-height/2]]);shaft=trimesh.creation.revolve(prof,sections=96);sv=shaft.vertices.copy();rad=np.linalg.norm(sv[:,:2],axis=1);sel=rad>3.174;angle=np.arctan2(sv[:,1],sv[:,0]);wx=sv[:,2]+(sma_xhi+sma_xlo)/2;phase=np.mod((wx-sma_xlo)/.75-angle/(2*math.pi),1);depth=.18*(1-(1-2*np.abs(phase-.5)));blend=np.clip((wx-sma_xlo)/.8,0,1)*np.clip((sma_xhi-wx)/.35,0,1);sv[sel,:2]*=((3.175-depth[sel]*blend[sel])/rad[sel])[:,None];shaft.vertices=sv;shaft.fix_normals();shaft=xaxis(shaft,(sma_xhi+sma_xlo)/2,*sma_c)
sma_base=extrusion(rectpx([360,558,428,616]),0,2.4);sma_dome=trimesh.creation.cylinder(radius=3.75,height=6.6,sections=96);sma_dome.apply_translation([12.0,sma_c[0],5.7]);body=boolop('union',[sma_base,sma_dome,shaft]);bore=xaxis(trimesh.creation.cylinder(radius=2.15,height=11.0,sections=96),18.3,*sma_c);body=boolop('difference',[body,bore])
add('sma-photo-hollow-thread-reference',body,'#baa05b','connector',basis='Actual photo RF shaftoutward+X and6.35mm reference diameter, tipX23.55±.8mm from registeredphoto versus legacytip22.9465. Photo squarebase+roundedmetal body joined physically to hollowshaft. Bodyheight9±.8mm and hiddenbore backstop estimated; spiralreliefpitch.75±.1/depth.18±.1mm inferred only fromvisiblephoto, not nominalmanufacturer threadform/tolerance or matingprecision.',material=metal)
for name,rin,rout,length,colour in [('dielectric',.7,2.15,.6,'#ded9bc'),('centre-socket',.3,.7,.8,'#bba05a')]:add('sma-photo-'+name,xaxis(trimesh.creation.annulus(r_min=rin,r_max=rout,height=length,sections=96),sma_xhi-length/2,*sma_c),colour,'connector',basis='Visible coax mouth reference, hidden dimensions±.3mm; dielectric/socket lumen, no mating/contactgendercertification.',material=plastic if name=='dielectric'else metal)
# Upper empty microcoax and lower occupied GNSS microcoax, never fake empty plug at occupied source.
for name,c,occupied in [('upper',[8.869394,41.517739],False),('gnss',[-14.1785433,-39.734288],True)]:
 base=Point(*c).buffer(1.45,quad_segs=32);add(name+'-microcoax-base',extrusion(base,0,.35),'#b6ad86','connector',basis='Photo-confirmed legacy native mechanical microcoaxposition, actual V1.2 visible XY. Exactconnectorvendor/pin1/currentboardrole unverified.',material=metal)
 if not occupied:
  socket=trimesh.creation.annulus(r_min=.55,r_max=1.0,height=.85,sections=64);socket.apply_translation([*c,.775]);add(name+'-microcoax-ring',socket,'#bba25f','connector',basis='Visible reference microcoax annular surface, diameter2±.3/height.85±.3; no insertion/matingcertificate.',material=metal)
  dielectric=trimesh.creation.annulus(r_min=.23,r_max=.55,height=.55,sections=64);dielectric.apply_translation([*c,.625]);add(name+'-microcoax-photo-insulator',dielectric,'#d5d4bd','connector',basis='Photo visible pale centralinsulator, simplifiedannular reference, no exactvendor/pitch/mating claim.')
  pin=trimesh.creation.cylinder(radius=.2,height=.65,sections=64);pin.apply_translation([*c,.675]);add(name+'-microcoax-photo-centre-pin',pin,'#bfa95e','connector',basis='Photo visible centralgoldpoint, simplifiedreference diameter.4±.15/height.65±.2mm, no electricalroute/ordinal claim.',material=metal)
 if occupied:package('gnss-microcoax-photo-occupied-plug',[173,810,198,839],1.8,'#bba25c',base=.35,material=metal,basis='Source clearly contains actual goldrightangle plug+blackcoax; occupied identity retained, this topbodyisobserversurface notemptyinsertionaxis.')
# Vertical side-mounted ceramicGPS patch, same side asSMA, actualrear andobliquephoto; rearviewmirrorsX.
add('gnss-patch-photo-backing',cube([10.6,-15.2,-18.7],[11.2,1.2,-2.3]),'#3d6140',basis='SameV1.2 orthorear andconditionaloblique bothshow ceramicpatchuprightonholder+X SAMEsideasSMA. Square16.4±1/PCB.6±.2, Ycentre−7±1 andZcentre−10.5±1.5mm estimates; exactpartunknown.')
add('gnss-patch-photo-ceramic',cube([11.2,-15.2,-18.7],[14.9,1.2,-2.3]),'#bba175',basis='Visible ceramicpatchnormal+X, thickness3.7±.7 estimate. Hiddenfeed/adhesive/RFproperties/standard18mmidentity notclaimed.')
# Thin observed foil on side face, centre bump only an approximate passive visible feature.
foil=box(-14.0,-17.5,0.,-3.5);q=extrusion(foil,14.9,14.91);q.apply_transform(np.array([[0,0,1,0],[1,0,0,0],[0,1,0,0],[0,0,0,1]]));add('gnss-patch-photo-foil',q,'#c9c9b6',basis='Photoobserved pale foil face, estimatedcontinuousshape14×14mm; not patchRF feedpattern or currentproduction antennaidentity.',material=metal)
# Only exposed lower wire segment to the actual 5mm wire aperture. Hidden route toverticalpatch omitted explicitly.
path=np.array([[-13.8,-40.0,1.2],[-12.3,-42.1,.9],[-10.2,-43.5,.4],[-9.0,-44.4,-.8],[-8.5,-43.6,-3.0]])
tubes=[]
for u,v in zip(path[:-1],path[1:]):
 d=v-u;q=trimesh.creation.cylinder(radius=.42,height=np.linalg.norm(d),sections=16);q.apply_transform(trimesh.geometry.align_vectors([0,0,1],d));q.apply_translation((u+v)/2);tubes.append(q)
wire=boolop('union',tubes);wire=boolop('difference',[wire,extrusion(rectpx([173,810,198,839]),.35,2.15)])
add('gnss-photo-exposed-coax-to-aperture',wire,'#111613',basis='Only exposed blackwirefromoccupiedGNSSplug through actualPCBaperture, approximatepath±.8mm. Wire receiving face meets reconstructed plug exterior exactly; hiddenwireinsideplug notdoublemodeled. Hiddenroute fromaperturetoverticalpatch remainsunknown, notfabricated routing.')
allv=np.concatenate(buffers).astype('<f4');stored=gzip.compress(allv.tobytes(),mtime=0);(dest/'geometry.bin.gz').write_bytes(stored)
m.update(parts=parts,derivedParts=[],connectorAnchors=[],binary='geometry.bin.gz',binaryCompression='gzip',sourceTransform={'matrixRows':np.eye(4).tolist(),'unit':'mm','basis':'Finalphysicalframeproperidentity; oldPCBsourceonly uses identity+T[16.4465,-50.0634,0], independent mountedphoto qualification. No fullV1.1nativeassembly adopted.'});m['dimensions']={**dict(zip(['width','height','depth'],map(float,np.ptp(allv[:,:3],axis=0)))),'basis':'Finite visible reference assembly extent; photoestimated hidden depths, not manufacturing envelope certification.'};m['presentation']={'bodySizeMm':np.ptp(allv[:,:3],axis=0).tolist(),'inspectionGroups':[{'id':'main-pcb','parts':[p['name']for p in parts if not p['name'].startswith(('battery-','gnss-patch-'))],'offsetMm':[0,0,14],'sourceIds':['photo-angle'],'notes':'Rigid observation only, actual wire disconnect/deformation not modeled.'},{'id':'battery-holder','parts':[p['name']for p in parts if p['name'].startswith('battery-')],'offsetMm':[0,0,-14],'sourceIds':['photo-angle'],'notes':'Empty stock holder, no batterycell; rigid observation only.'},{'id':'gps-patch','parts':[p['name']for p in parts if p['name'].startswith('gnss-patch-')],'offsetMm':[10,0,0],'sourceIds':['photo-angle','photo-back'],'notes':'Actual sidepatch estimates, hiddencoaxroute unknown; rigid observation not certifieddisassembly.'}]}
m['artifacts']={'geometry.bin.gz':hashlib.sha256(stored).hexdigest(),**{q['file']:original['artifacts'][q['file']]for q in original['referencePhotos']}};m['provenance']['kind']='photo-qualified-legacy-pcb-outline-plus-v12-visible-photo-reconstruction';m['provenance']['sources']=json.loads((r/'sources/receipts.json').read_text());m['limitations']=['V1.2实拍确认轮廓/空电池座/三键/MicroUSB/SMA/两个同轴载体/竖置GPS；只有PCB轮廓借用经4孔+26点独立实拍检验的旧V1X机械截面，未冒用整套V1.1 CAD。','元件外形按同款照片；923MHz与433/470MHz参考照片不改变目录868/915MHz或GNSS批次未定身份。厚度、内孔、陶瓷尺寸和隐藏线路均估算，不认证制造、插合、电路或现售批次。','默认产品没有可选OLED或18650电芯；不新增运行显示，不把SPI/UART电气接口映成RF插口。','可见外形与端口载体属于来源重建草稿；数值、渲染和界面证据须绑定准确模型SHA，不等同制造、插合或完整校准认证。'];m['representationScope']='Source-backed V1.2 visible physical reconstruction draft. PCB outline qualified by actual fourmounts and26held-out holes; visible components and hollow reference ports reconstructed. Independent numerical/renderer/UI evidence must bind exactmodelSHA. Hidden dimensions/copperlayers/die/currentproduction/mating/firmware remainunknown.';m.pop('debugPreview',None);m.pop('photoDerivation',None)
(dest/'model.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');(r/'source-visible-footprint-measurements.json').write_text(json.dumps({'sourceId':'photo-angle','sourceSha256':reg['sourceSha256'],'registrationSha256':hashlib.sha256((r/'source-v12-photo-cad-registration.json').read_bytes()).hexdigest(),'parts':measurements,'noHeightDerivedFromPlanarPhotoAlone':True,'allHeightsExplicitEstimates':True},indent=2)+'\n');(r/'initial-physical-draft-build.json').write_text(json.dumps({'isAcceptedStage':False,'parts':len(parts),'triangles':len(allv)//3,'modelSha256':hashlib.sha256((dest/'model.json').read_bytes()).hexdigest(),'geometrySha256':hashlib.sha256(stored).hexdigest(),'allLegacyNativeBodiesExcludedExceptQualifiedPCBOutline':True,'stockOptionalOledAndInstalledCellExcluded':True,'remaining':['Independent newpart collisions/portmouths/sourcefootprints','PCB ink/copper sourceface rendering','All visual anchors andcatalogmapping','Source replay and actualWebGL/ordinaryUI','Hidden coax route intentionally unknown']},indent=2)+'\n');print('UNACCEPTED Beam V1.2 physicaldraft',len(parts),'parts',len(allv)//3,'triangles')
