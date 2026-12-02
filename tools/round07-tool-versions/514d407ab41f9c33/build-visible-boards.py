import pathlib,json,hashlib,copy,math,struct,sys
root,out=map(pathlib.Path,sys.argv[1:]);sha=lambda b:hashlib.sha256(b).hexdigest();load=lambda p:json.loads(p.read_text());enc=lambda x:json.dumps(x,ensure_ascii=False,indent=2)+'\n';asset='web/platform/assets/espressif-esp-mosaico';beforeRaw=(root/asset/'model.json').read_bytes();assert sha(beforeRaw)=='e8e10eae564b07068070fc5094e216776ebc4a8e3786bde03b8255c8a2201d47';m=load(root/asset/'model.json');before=copy.deepcopy(m);features=load(out/'source-visible-features.json');ledger=load(out/'source-component-ledger.json');sources=load(out/'new-primary-source-receipts.json');assert len(sources)==2;oldIDs={s['id'] for s in m['provenance']['sources']};assert not oldIDs&{s['id'] for s in sources};m['provenance']['sources'].extend(sources);dst=out/'payload'/asset;dst.mkdir(parents=True,exist_ok=True);parts={p['id']:p for p in m['derivedParts']};audit=[];newParts=[];baseIDs=[]
def gauss(a,b):
 a=[list(map(float,row))+[float(v)] for row,v in zip(a,b)];n=len(b)
 for c in range(n):
  pivot=max(range(c,n),key=lambda r:abs(a[r][c]));assert abs(a[pivot][c])>1e-12;a[c],a[pivot]=a[pivot],a[c];v=a[c][c];a[c]=[x/v for x in a[c]]
  for r in range(n):
   if r==c:continue
   v=a[r][c];a[r]=[x-v*y for x,y in zip(a[r],a[c])]
 return [a[i][-1] for i in range(n)]
def homography(src,dest):
 a=[];b=[]
 for (x,y),(u,v) in zip(src,dest):a.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);b.extend([u,v])
 return gauss(a,b)+[1]
def project(h,p):
 x,y=p;z=h[6]*x+h[7]*y+1;return [(h[0]*x+h[1]*y+h[2])/z,(h[3]*x+h[4]*y+h[5])/z]
def point(x):return [round(v,9) for v in x]
mounts=features['mountHoleCentresXYmm'];h={'base-back':features['photoToWorldXY']}
for face,pts in ledger['photoMountHoleCentres'].items():
 target=mounts if face=='core-back' else [mounts[1],mounts[0],mounts[3],mounts[2]];h[face]=homography(pts,target)
def mapped(face,p):return project(h[face],p)
def ring(x,y,r,n=24):return [[round(x+r*math.cos(2*math.pi*i/n),9),round(y+r*math.sin(2*math.pi*i/n),9)] for i in range(n)]
def rounded(w,h,r,n=8):
 result=[]
 for cx,cy,start in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
  for i in range(n+1):a=math.radians(start+i*90/n);result.append([cx+r*math.cos(a),cy+r*math.sin(a)])
 return result
# Every added body is a visual source estimate, with no GPIO or transport role.
def add(id,kind,g,color,face,notes='',material=None):
 assert id not in parts;p={'id':id,'kind':kind,'geometry':{k:point(v) if isinstance(v,list) and v and isinstance(v[0],(int,float)) else v for k,v in g.items()},'color':color,'basis':'source-photo-visible-reconstruction','sourceIds':[face,'guide-v12'],'notes':notes+' Visible photo-supported exterior only; anonymous where function uncertain. Heights/hidden details are nominal estimates, not manufacturer CAD or input/electrical permission.'};
 if material:p['material']=material
 parts[id]=p;newParts.append(p)
 if face.startswith('base-'):baseIDs.append(id)
 return p
def box(id,size,center,color,face,angle=0,notes='',material=None):return add(id,'box',{'sizeMm':size,'centerMm':center,**({'rotation':[0,0,angle]} if angle else {})},color,face,notes,material)
def plate(id,outline,depth,center,color,face,holes=None,angle=0,notes='',material=None):return add(id,'plate',{'outlineMm':outline,**({'holesMm':holes} if holes else {}),'depthMm':depth,'centerMm':center,**({'rotation':[0,0,angle]} if angle else {})},color,face,notes,material)
def cyl(id,r,depth,center,color,face,notes=''):return add(id,'cylinder',{'radiusMm':r,'depthMm':depth,'centerMm':center,'radialSegments':24},color,face,notes,{'metalness':.5,'roughness':.4})
# Existing carrier positions and thickness stay explicit nominal values.
baseOutline=features['baseOutlineXYmm'];coreOutline=[mapped('core-back',p) for p in ledger['coreBackOutlinePixels']];mountHoles=[ring(x,y,.85) for x,y in mounts];grid=[]
for col in range(4):
 px=sum(p[0] for p in load(out/'base-photo-grid-diagnostic.json')['headerGridCentresPx'][col])/10;x=mapped('base-back',[px,275])[0]
 for row in range(10):grid.append([x,.014+(4.5-row)*2.54])
for id,outline,holes,offset,side,source in [('pcb-main',coreOutline,mountHoles,[6,-2],'back','core-back'),('pcb-base',baseOutline,mountHoles+[ring(x,y,.42,16) for x,y in grid],[0,-19],'front','base-back')]:
 p=parts[id];old=copy.deepcopy(p);xs=[v[0] for v in outline];ys=[v[1] for v in outline];p['geometry'].update({'sizeMm':[max(abs(x) for x in xs)*2,max(abs(y) for y in ys)*2,1],'shape':'polygon','outlineMm':outline,'holesMm':holes,'labelSizeMm':[10,1.9] if id=='pcb-main' else [8,1.8],'labelOffsetMm':offset,'labelSide':side});p['color']='#171b1b';p['sourceIds']=list(dict.fromkeys(p['sourceIds']+[source,'guide-v12']));p['notes']='Source-shaped visible blackPCB with explicit photographed openings. Stable carrier centre and original nominal1mm thickness retained. UNKNOWN refers to copper/layerstack/hiddenBOM and uncertain depths, not omission of photographed visible bodies. Photo registration uses conditional2.54mm grid and assumed common4mounting datums; no boardCAD/manufacturing calibration.';audit.append({'id':id,'before':old,'after':copy.deepcopy(p)})
# Source-backed correction of the seven actual pads; geometry IDs remain order IDs.
pads=sorted(features['pads'],key=lambda p:p['worldCentreXYmm'][0]);f32=lambda n:struct.unpack('f',struct.pack('f',n))[0];samples=[]
for i,f in enumerate(pads):
 p=parts['rear-pad-'+str(i)];old=copy.deepcopy(p);x,y=f['worldCentreXYmm'];w,t=f['sourceConditionalSizeXYmm'];p['geometry']['centerMm']=[x,y,-5.44];p['geometry']['sizeMm']=[w,t,.08];p['sourceIds']=list(dict.fromkeys(p['sourceIds']+['base-back','guide-v12']));p['notes']='Source-base-back gold-mask bbox registered with independently measured2.54mm soldergrid axes; image rear-view reverses X. Existing nominalZ/thickness retained. Stable geometry index is not a GPIO/pin1 mapping.'
 for dx in [-f32(w/2),f32(w/2)]:
  for dy in [-f32(t/2),f32(t/2)]:samples.append([x+dx,y+dy,-5.44-f32(.08/2)+4.9])
 audit.append({'id':p['id'],'before':old,'after':copy.deepcopy(p),'sourcePixelGoldBBox':f['sourceGoldBBoxPx']})
anchor=next(p for p in m['connectorAnchors'] if p['id']=='back-pads');oldAnchor=copy.deepcopy(anchor);anchor['positionMm']=[(min(p[0] for p in samples)+max(p[0] for p in samples))/2,pads[0]['worldCentreXYmm'][1],-.58];anchor['mouthViewSamplesMm']=samples;anchor['basis']='photo-grid-conditional-XY-and-existing-nominal-Z';anchor['notes']='Seven source-visible goldpad bboxes,28 exact rendered face corners in pcb-base-local frame; XY conditionally registered from guide2.54mm same-plane soldergrid, not manufacturerPCB CAD. Z/thickness inherited nominal geometry. Stablegroupport and logicalpin array unchanged; no individual pinorder/pogo mating/electrical permission.'
# Keep stable screw IDs; their old coordinate-like names are historical compatibility IDs.
for p in m['derivedParts']:
 if p['id'].startswith('rear-screw-'):
  old=copy.deepcopy(p);x,y,_=p['geometry']['centerMm'];target=min(mounts,key=lambda t:(t[0]-(18 if x>0 else -18))**2+(t[1]-(15 if y>0 else -15))**2);p['geometry']['centerMm']=[*target,-5.54];p['geometry']['depthMm']=.27;p['sourceIds']=list(dict.fromkeys(p['sourceIds']+['base-back','guide-v12']));p['notes']='Nominal visible fastener centre follows the source-photo four mounting-hole registration; historical ID retains oldcoordinate text for compatibility. Enclosure/rear-panel revision and actual hidden mounting coupling remain uncalibrated.';audit.append({'id':p['id'],'before':old,'after':copy.deepcopy(p)})
for i,target in enumerate(mounts):
 cross=[[-.65,-.18],[-.18,-.18],[-.18,-.65],[.18,-.65],[.18,-.18],[.65,-.18],[.65,.18],[.18,.18],[.18,.65],[-.18,.65],[-.18,.18],[-.65,.18]]
 plate('base-rear-screw-visible-head-'+str(i),ring(0,0,1.25,32),.08,[*target,-5.715],'#303630','base-back',[cross],notes='Source-visible cross recess, nominal0.08mm relief above shortened originalestimated headbody; original outerZextent retained. No screwlength/thread/mating certification.',material={'metalness':.6,'roughness':.45})
p=parts['rear-pad-labels'];old=copy.deepcopy(p);p['geometry']['centerMm']=[sum(x['worldCentreXYmm'][0] for x in pads)/7,mapped('base-back',[288,494])[1],-5.415];p['geometry']['sizeMm']=[20.4,1.6];p['sourceIds']=list(dict.fromkeys(p['sourceIds']+['base-back','guide-v12']));p['notes']='Same manufacturer labelwords/texture, re-registered to corrected source-photo sevenpadrow; no individualgeometry-ID/electrical-pin binding inferred.';audit.append({'id':p['id'],'before':old,'after':copy.deepcopy(p)})
# The explicitlyV1.2 goldPCB source is the default. Unmarkedassembled red/QR stays separatehistory.
variant={'schemaVersion':1,'status':'reference-variant-only-not-applied-to-V1.2-default','id':'assembled-rear-artwork-unmarked-revision','sourceIds':['back'],'beforeModelSha256':sha(beforeRaw),'revision':'Unmarked assembledphoto; cannot assert samebareBaseBoardrevision/finish.','parts':[copy.deepcopy(p) for p in before['derivedParts'] if p['id'] in ['rear-brand','rear-qr-sample','rear-pad-labels']],'artifactSha256':{name:before['artifacts'][name] for name in ['rear-brand-print.png','rear-qr-sample.png','rear-pad-labels.svg','PRINT-SOURCES.txt']},'notes':'Do not merge these duplicateIDs withthedefaultmodel. Oldsourcebytes andcurrent43model stayimmutable; no uniqueidentity/QRauthorization inferred.'}
(dst/'assembled-rear-reference-variant.json').write_text(enc(variant));m['artifacts']['assembled-rear-reference-variant.json']=sha((dst/'assembled-rear-reference-variant.json').read_bytes());m['derivedParts']=[p for p in m['derivedParts'] if p['id']!='rear-qr-sample'];next(g for g in m['presentation']['inspectionGroups'] if g['id']=='base')['parts']=[id for id in next(g for g in m['presentation']['inspectionGroups'] if g['id']=='base')['parts'] if id!='rear-qr-sample'];audit.append({'id':'rear-qr-sample','before':copy.deepcopy(parts['rear-qr-sample']),'after':None,'reason':'Unmarkedassembledreferencevariant, notdefaultV1.2PCBink. No nativegeometry hidden/removed.'})
ink=load(out/'v12-ink-extraction.json')
for region in ink['regions']:
 name=region['file'];x0,y0,x1,y1=region['sourcePixelRect'];x,y=mapped('base-back',[(x0+x1)/2,(y0+y1)/2]);size=[(x1-x0)*features['scaleXmmPerPx'],(y1-y0)*features['scaleYmmPerPx']];m['artifacts'][name]=region['sha256']
 if name=='v12-baseboard-brand-gold.png':
  p=parts['rear-brand'];old=copy.deepcopy(p);p['texture']=name;p['geometry']={'sizeMm':size,'centerMm':[x,y,-5.415],'rotation':[0,math.pi,0]};p['sourceIds']=['base-back','guide-v12'];p['notes']='ExplicitV1.2/Baseboard-A goldprint fromboundedsourceinkcrop. Unmarked red/QR artwork is preserved separately as referencevariant, notmixed into thisdefault.';audit.append({'id':p['id'],'before':old,'after':copy.deepcopy(p)})
 else:
  id=name.replace('.png','');p={'id':id,'kind':'label','texture':name,'geometry':{'sizeMm':size,'centerMm':[x,y,-5.415],'rotation':[0,math.pi,0]},'basis':'source-photo-visible-reconstruction','sourceIds':['base-back','guide-v12'],'notes':'BoundedV1.2 sourcegoldink only, transparentoutsideactualink; no board/metal/holecover. Printed260821 digits are source-sample appearance, not a production/releasedate or deviceidentity.'};newParts.append(p);parts[id]=p;baseIDs.append(id)
p=parts['rear-pad-labels'];p['texture']='v12-baseboard-pad-labels.svg';p['sourceIds']=['base-back','guide-v12'];W,H=p['geometry']['sizeMm'];cx=p['geometry']['centerMm'][0];texts=[]
for f,word in zip(features['pads'],['GND','BOOT','RST','RX','TX','5V','GND']):u=(cx-f['worldCentreXYmm'][0]+W/2)/W*1200;texts.append('<text x="'+str(u)+'" y="66" text-anchor="middle">'+word+'</text>')
svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="90" viewBox="0 0 1200 90"><g fill="#d9b761" font-family="sans-serif" font-size="48">'+''.join(texts)+'</g></svg>\n';(dst/'v12-baseboard-pad-labels.svg').write_text(svg);m['artifacts']['v12-baseboard-pad-labels.svg']=sha((dst/'v12-baseboard-pad-labels.svg').read_bytes());next(a for a in audit if a['id']=='rear-pad-labels')['after']=copy.deepcopy(p)
m['provenance']['visualRevision']={'coreBoard':'V1.2','baseBoard':'V1.2/Baseboard-A goldprint source','enclosureCAD':'Unmarked revision, original3MF unchanged','assembledRedQR':'Referencevariant only; notdefaultV1.2ink'}
# True plated holes and visible solder ends/legs; no abstract socket or new anchor.
for i,(x,y) in enumerate(mounts):
 for side in [-1,1]:
  for board,z,face in [('core',2.1,'core-back'),('base',-4.9,'base-back')]:plate(f'{board}-mount-ring-{i}-{side}',ring(0,0,1.45),.025,[x,y,z+side*.5125],'#bc9c54',face,[ring(0,0,.85)],notes='Visible mountingplating; dimensions inferred from photo, not a fastener clearance certification.',material={'metalness':.55,'roughness':.45})
for i,(x,y) in enumerate(grid):
 for side in [-1,1]:plate(f'base-solder-ring-{i}-{side}',ring(0,0,.68,16),.025,[x,y,-4.9+side*.5125],'#bb9f5b','base-back',[ring(0,0,.42,16)],material={'metalness':.55,'roughness':.45})
 cyl(f'base-visible-pin-end-{i}',.31,1.14,[x,y,-4.9],'#b2b6b2','base-back','Photo solderend; anonymous pinshape, no electrical sequence.')
 rowZ=-2.0510275+(-1.27 if i//10 in [0,3] else 1.27);s=1 if x>0 else -1;end=s*18.05;box(f'base-pin-stem-{i}',[.38,.38,rowZ+4.4],[x,y,(-4.4+rowZ)/2],'#aeb4b1','base-front',material={'metalness':.65,'roughness':.4});box(f'base-pin-bend-{i}',[abs(end-x),.38,.38],[(x+end)/2,y,rowZ],'#aeb4b1','base-front',notes='Source-visible right-anglelead path reconstructed nominally to existing unchanged headerbody; exact package/mating remains unknown.',material={'metalness':.65,'roughness':.4})
# Manual sourcepixel footprints become independent3D bodies. No substituteCAD.
for f in ledger['features']:
 face=f['face'];x,y=mapped(face,f['centerPx']);wpx,hpx=f['sizePx'];a=math.radians(f.get('angleDeg',0));p0=mapped(face,[f['centerPx'][0]-wpx/2*math.cos(a),f['centerPx'][1]-wpx/2*math.sin(a)]);p1=mapped(face,[f['centerPx'][0]+wpx/2*math.cos(a),f['centerPx'][1]+wpx/2*math.sin(a)]);q0=mapped(face,[f['centerPx'][0]+hpx/2*math.sin(a),f['centerPx'][1]-hpx/2*math.cos(a)]);q1=mapped(face,[f['centerPx'][0]-hpx/2*math.sin(a),f['centerPx'][1]+hpx/2*math.cos(a)]);w=math.dist(p0,p1);t=math.dist(q0,q1);angle=math.atan2(p1[1]-p0[1],p1[0]-p0[0]);height=f['heightMm'];sign=-1 if face=='core-back' else 1;surface=1.6 if sign<0 else -4.4 if face=='base-front' else 2.6;z=surface+sign*height/2;id=f['id'];style=f['style'];note=f['name']+'. '+f.get('notes','')+f' Manualpixel footprint; height ±{f["heightUncertaintyMm"]}mm.';audit.append({'id':id,'sourceFace':face,'sourcePixelCentre':f['centerPx'],'worldCentreXYmm':[x,y],'footprintMm':[w,t],'rotationZ':angle,'heightMm':height,'heightUncertaintyMm':f['heightUncertaintyMm'],'identity':f['name']})
 def local(px,py,pz):return [x+px*math.cos(angle)-py*math.sin(angle),y+px*math.sin(angle)+py*math.cos(angle),pz]
 if style=='switch-visual':
  box(id,[w,t,height],[x,y,z],'#939a94',face,angle,note)
  box(id+'-visible-actuator',[w*.6,t*.65,.16],[x,y,surface+sign*(height+.08)],'#b38325',face,angle,'Visible source actuator only. Existing nativecap/input ownership is unchanged; exact mechanical linkage remains unknown.')
 elif style in ['ic','ceramic','inductor','metal','microphone','connector-cream']:
  colour={'ic':'#242827','ceramic':'#d1c7b2','inductor':'#515754','metal':'#b5b9b6','microphone':'#a9ada9','connector-cream':'#e8dfcc'}[style];box(id,[w,t,height],[x,y,z],colour,face,angle,note,{'metalness':.5,'roughness':.4} if style in ['metal','microphone'] else None)
  if style=='ic':box(id+'-solder-border',[w+.16,t+.16,.06],[x,y,surface+sign*.035],'#9ca39f',face,angle,'Source-visible packageedge metallization only; no guessed pin count.',{'metalness':.5,'roughness':.45})
  if style=='microphone':cyl(id+'-acoustic-port',min(w,t)*.12,.015,local(0,0,surface+sign*(height+.012)),'#232624',face,'Visible darkport only, no microphone input/firmware route.')
 elif style in ['btb','fpc']:
  wall=.35;plate(id,[[w/2,t/2],[-w/2,t/2],[-w/2,-t/2],[w/2,-t/2]],height,[x,y,z],'#272c29',face,[[[w/2-wall,t/2-wall],[w/2-wall,-t/2+wall],[-w/2+wall,-t/2+wall],[-w/2+wall,t/2-wall]]],angle,note);box(id+'-floor',[w-.15,t-.15,.12],[x,y,surface+sign*.07],'#202522',face,angle)
  cols=30 if style=='btb' else 12;pitch=.5 if style=='btb' else .4
  for row in range(2):
   for col in range(cols):box(f'{id}-contact-{row}-{col}',[.18,.55,.14],local((col-(cols-1)/2)*pitch,(row-.5)*(t-1.25),surface+sign*(height-.1)),'#b8a164',face,angle,'Visible contactcount from exact60/24partidentifier, nominal pitch fromguide/partfamily. No pin1/function routing.',{'metalness':.6,'roughness':.4})
 elif style=='speaker':
  plate(id,rounded(w,t,.6),height,[x,y,z],'#252a27',face,[rounded(w*.73,t*.6,min(w*.73,t*.6)/2-.02)],angle,note);plate(id+'-diaphragm',rounded(w*.65,t*.51,min(w*.65,t*.51)/2-.02),.18,[x,y,surface+height-.14],'#191e1c',face,angle=angle,notes='Source-visible ovaldiaphragm; no audio output behavior added.');plate(id+'-metal-rim',rounded(w*.70,t*.57,min(w*.70,t*.57)/2-.02),.06,[x,y,surface+height-.02],'#aeb3ae',face,[rounded(w*.65,t*.51,min(w*.65,t*.51)/2-.02)],angle,material={'metalness':.55,'roughness':.4})
 elif style=='battery':
  plate(id,rounded(w,t,.6),height,[x,y,z],'#d7aa32',face,angle=angle,notes=note,material={'metalness':.3,'roughness':.4});label={'id':id+'-capacity-label','kind':'label','texture':'battery-source-label.svg','geometry':{'sizeMm':[w*.63,t*.43],'centerMm':[x,y,surface+height+.015],'rotation':[0,0,angle]},'basis':'source-photo-visible-reconstruction','sourceIds':['base-front','guide-v12'],'notes':'Source-visible501220/65mAh/0.2405Wh3.7V printedwords, approximate typeface; not a device identity or safety certification.'};newParts.append(label);parts[label['id']]=label;baseIDs.append(label['id'])
for face,points in ledger['anonymousPassivePixels'].items():
 for i,pix in enumerate(points):
  x,y=mapped(face,pix);surface=-4.4 if face=='base-front' else 2.6;id=face.replace('-','')+'-anonymous-passive-'+str(i);box(id,[.9,.45,.3],[x,y,surface+.16],'#8f8b75',face,notes='Explicit visible sourcepixel body; exact identity/value unknown.')
  for s in [-1,1]:box(id+f'-end-{s}',[.16,.47,.32],[x+s*.37,y,surface+.17],'#aeb5b0',face,material={'metalness':.6,'roughness':.45})
# Only the source-visible goldcontacts and wire segments, no hidden circuit completion.
for i,pix in enumerate([[314,181],[330,181],[346,181],[362,181],[377,181],[393,181]]):
 x,y=mapped('core-back',pix);cyl('core-visible-testpad-'+str(i),.36,.03,[x,y,1.58],'#c8ab64','core-back','Photographed anonymous copperpad, no externalport/electricalbinding.')
for i,pix in enumerate([[166,489],[211,489],[360,489],[404,489]]):
 x,y=mapped('core-back',pix);plate('core-visible-power-pad-'+str(i),rounded(1.1,2.25,.25),.03,[x,y,1.58],'#c8ab64','core-back',notes='Photographed internal copperpad; sourcewordBAT/SPK doesnot add physicalrouting.')
for wire in ledger['visibleWirePixelPaths']:
 pts=[mapped('base-front',p) for p in wire['points']]
 for i,(a,b) in enumerate(zip(pts,pts[1:])):
  dx,dy=b[0]-a[0],b[1]-a[1];add(wire['id']+'-'+str(i),'cylinder',{'radiusMm':.18,'depthMm':math.hypot(dx,dy),'centerMm':[(a[0]+b[0])/2,(a[1]+b[1])/2,-.4],'rotation':[math.pi/2,0,math.atan2(dy,dx)+math.pi/2],'radialSegments':16},wire['colour'],'base-front','Only source-visible wire centreline segment. NominalZ=-0.4±0.8mm; portions occluded under pouch/plug are deliberately not completed; no electricalrouting.')
# Source-visible board name/revision only; no invented serial or hiddentrace image.
markCenter=mapped('core-front',[536,186]);mark={'id':'core-source-name-mark','kind':'label','texture':'coreboard-source-name.svg','geometry':{'sizeMm':[17.4,5.5],'centerMm':[*markCenter,2.615]},'basis':'source-photo-visible-reconstruction','sourceIds':['core-front','guide-v12'],'notes':'Source-visible ESP-Mosaico/Coreboard/V1.2 name words only; approximate font. No batchcode/uniqueidentity or copperlayout claim.'};newParts.append(mark);parts[mark['id']]=mark
markSVG='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 1200 400"><g font-family="sans-serif" fill="#d9dedb"><text x="12" y="140" font-size="150" font-weight="bold">ESP-Mosaico</text><rect x="12" y="165" width="640" height="125"/><text x="18" y="385" font-size="100">V1.2</text></g><text x="30" y="263" fill="#1b211d" font-family="sans-serif" font-size="112">Coreboard</text></svg>\n';(dst/'coreboard-source-name.svg').write_text(markSVG);m['artifacts']['coreboard-source-name.svg']=sha((dst/'coreboard-source-name.svg').read_bytes())
m['derivedParts'].extend(newParts)
m['presentation']['focusTargets']=[{'id':'coreboard','label':'CoreBoard','partId':'pcb-main'},{'id':'baseboard','label':'BaseBoard','partId':'pcb-base'}]
for i in range(0,len(baseIDs),128):m['presentation']['inspectionGroups'].append({'id':'base-visible-'+str(i//128+1),'parts':baseIDs[i:i+128],'offsetMm':[0,0,-38],'sourceIds':['base-front','base-back','guide-v12'],'notes':'Bounded visible-body members of the same BaseBoard carrier; identical existing base offset is a viewer convention, not an independent physical joint. No hideParts.'})
svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="480" viewBox="0 0 1200 480"><rect width="1200" height="480" fill="#dfd9b9"/><g fill="#252b27" font-family="monospace" font-size="130"><text x="30" y="190">501220 65mAh</text><text x="30" y="390">0.2405Wh 3.7V</text></g></svg>\n';(dst/'battery-source-label.svg').write_text(svg);m['artifacts']['battery-source-label.svg']=sha((dst/'battery-source-label.svg').read_bytes())
foot={'schemaVersion':1,'status':'source-conditional-rear-registration-corrective-not-adopted','beforeModelSha256':sha(beforeRaw),'supersedesPlanSha256':'bd5ee8039a7d76c97e26ca6290f335649ff2b6c21f7489ff08e5cf6de82f569c','sourcePhotoSha256':next(s['sha256'] for s in m['provenance']['sources'] if s['id']=='base-back'),'photoRegistration':features,'actualPadCount':7,'actualFaceCornerSamples':28,'carrier':'pcb-base','anchorBefore':oldAnchor,'anchorAfter':anchor,'padRegistration':[a for a in audit if a['id'].startswith('rear-pad-')],'limits':'Conditional same-plane2.54mm photo scale; not boardCAD. No stableID/pin1/electrical/input permission migration. NominalZ/thickness unchanged.'};(dst/'mouth-footprint-plan.json').write_text(enc(foot));m['artifacts']['mouth-footprint-plan.json']=sha((dst/'mouth-footprint-plan.json').read_bytes());plan={'schemaVersion':1,'status':'source-visible-PCB-and-rear-registration-nextcohort-candidate','beforeModelSha256':sha(beforeRaw),'photoRegistrationMatrices':h,'mountDatumAssumption':'FourCore/Basevisiblemounting holes treatedas commonassemblydatum; explicit source registration assumption, not CAD calibration.','sourceLedgerSha256':sha((out/'source-component-ledger.json').read_bytes()),'mutations':audit,'newPartCount':len(newParts),'newParts':[{k:v for k,v in p.items() if k in ['id','basis','sourceIds','notes']} for p in newParts],'unchanged':['nativeparts/binary/CG-AA-displayContact','usb/header geometry+anchors/sourceNormals','runtime/pins/portIDs/electrical/input'], 'historicalPlanScope':'Previous print-plan artwork/sidecarriers retained. Earlier rear-plane nominalregistration and source03footprint are historical; thisplan+newmouth-footprint supersede reargeometry assumptions only.','uncertainty':'Photo geometry and explicitheight estimates, unknownlayerstack/hiddenBOM/TP calibration and manufacturerfit remain. No CAD from otherproducts.'};(dst/'visible-pcb-plan.json').write_text(enc(plan));m['artifacts']['visible-pcb-plan.json']=sha((dst/'visible-pcb-plan.json').read_bytes());notice='Native3MF triangles and MakerWorldExclusiveLicense provenance remain unchanged. Added visible PCB/components are photo-derived nominal reconstructions, not manufacturerCAD. Manufacturer photo/mark rights are retained; no new open-photo license or deviceidentity claim. Rawphotos/PDF/CAD are not runtimeartifacts.\n'
for source in m['provenance']['sources']:
 if source['id'] in ['core-front','core-back','base-front','base-back','guide-v12','schematic-core','schematic-base']:notice+=source['id']+' | '+source['url']+' | '+source.get('sha256','')+' | '+str(source.get('bytes',''))+' | '+source.get('fetchedAt','')+'\n'
(dst/'VISIBLE-PCB-SOURCES.txt').write_text(notice);m['artifacts']['VISIBLE-PCB-SOURCES.txt']=sha((dst/'VISIBLE-PCB-SOURCES.txt').read_bytes());m['provenance']['photoDerivedNotice']='VisiblePCB/body estimates and source-specific markings are technical reconstructions with retained publisherphoto/markrights. No manufacturerPCB CAD, newphoto license, deviceidentity or electricalroute inferred.'
m['provenance']['generator']+='; build-visible-boards.py after04 source-photo board reconstruction and corrective rearregistration';(dst/'model.json').write_text(enc(m));(out/'model-build-report.json').write_text(enc({'beforeModelSha256':sha(beforeRaw),'afterModelSha256':sha((dst/'model.json').read_bytes()),'newDerivedParts':len(newParts),'newBaseInspectionMembers':len(baseIDs),'changedExistingParts':[a['id'] for a in audit if 'before' in a],'rearSamples':len(samples),'sourcePixelMatrices':h}));print(sha((dst/'model.json').read_bytes()))
