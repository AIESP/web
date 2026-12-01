#!/usr/bin/env python3
"""Create reviewable CloudZao-only model payloads from an explicit assembled source root.
No central files, catalog, locks or renderer are changed. Coordinates remain estimates
where photos/CAD do not establish connector internals or PCB mounting.
"""
import argparse,copy,gzip,hashlib,json,math,pathlib,shutil,struct
IDS=['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154','cloudzao-claw4']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def box_vertices(size,center):
 x,y,z=[q/2 for q in size];cx,cy,cz=center;points=[(cx+a*x,cy+b*y,cz+c*z) for a,b,c in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]];data=[]
 for face,n in [([0,3,2,1],[0,0,-1]),([4,5,6,7],[0,0,1]),([0,1,5,4],[0,-1,0]),([3,7,6,2],[0,1,0]),([0,4,7,3],[-1,0,0]),([1,2,6,5],[1,0,0])]:
  for i in [face[0],face[1],face[2],face[0],face[2],face[3]]:data.extend([*points[i],*n])
 return data
def replace_claw4_left(m,src,dest):
 raw=gzip.decompress((src/m['binary']).read_bytes());blobs=[];parts=[]
 def add(part,blob):
  part=copy.deepcopy(part);part['byteOffset']=sum(map(len,blobs));parts.append(part);blobs.append(blob)
 for p in m['parts']:
  if p['name']!='shell-left':add(p,raw[p['byteOffset']:p['byteOffset']+p['vertexCount']*24]);continue
  for suffix,size,center in [('lower',[1.5,39.8,10],[-39.25,-18.6,0]),('upper',[1.5,28.2,10],[-39.25,24.4,0]),('front-lip',[1.5,9,3.4],[-39.25,5.8,3.3]),('rear-lip',[1.5,9,3.4],[-39.25,5.8,-3.3])]:
   data=box_vertices(size,center);q={k:v for k,v in p.items() if k not in ['boundsMm','byteOffset','vertexCount']};q.update(name='shell-left-'+suffix,vertexCount=len(data)//6,boundsMm=[[center[i]-size[i]/2 for i in range(3)],[center[i]+size[i]/2 for i in range(3)]],sourceIds=['claw4-manual-01-20261201'],basis='official manual confirms left-side expansion recess; its 9x3.2 mm aperture and position are image estimates')
   add(q,struct.pack('<'+'f'*len(data),*data))
 m['parts']=parts;m['binary']='geometry.bin.gz';blob=gzip.compress(b''.join(blobs),compresslevel=9,mtime=0);(dest/'geometry.bin.gz').write_bytes(blob);m['artifacts']['geometry.bin.gz']=hashlib.sha256(blob).hexdigest()
def add_manual(m,out,pid,name,source_id,evidence):
 rec=next(r for r in json.load(open(evidence/'sources/receipts.json')) if r['id']==name);file=name+'.png';target=out/'payload/web/platform/assets'/pid;target.mkdir(parents=True,exist_ok=True);shutil.copyfile(evidence/'sources'/file,target/file);source={k:v for k,v in rec.items() if k not in ['file']};source['id']=source_id;source['archiveName']=file;source['kind']='manufacturer-product-illustration';m['provenance']['sources'].append(source);m['artifacts'][file]=rec['sha256'];return source
def build(source,out,evidence=None):
 evidence=evidence or out
 plan=[]
 for pid in IDS:
  src=source/'web/platform/assets'/pid;m=json.load(open(src/'model.json'));old=copy.deepcopy(m);photo=['burner-photo'] if pid.startswith('metalio') else ['claw154-product-photo'] if pid.endswith('154') else ['claw4-photo-oblique','claw4-photo-front-back']
  screen=m['presentation']['screen'];front=next(p for p in m['parts'] if p['name'] in ['front-cover','front-glass-frame']);top=front['boundsMm'][1][2]
  # Full-cover INK CAD has a continuous slab behind the optically active area.
  # A 5um offset only prevents coincident rendering, not a physical protrusion.
  if pid.startswith('metalio'):
   screen['positionMm'][2]=top+.005
   shell=next(p for p in m['parts'] if p['name']=='shell-rim');y=shell['boundsMm'][0][1]-.02
   m['derivedParts'].append({'id':'usb-c','kind':'connector-visual','connectorType':'USB-C','allowConnections':False,'housingVariant':'recessed','basis':'manufacturer CAD bottom-center aperture + official USB documentation; nominal connector visualization, exact SKU and mount unknown','sourceIds':['manufacturer-cad',*photo],'geometry':{'centerMm':[0,y,0],'rotation':[math.pi/2,0,0],'depthMm':3},'notes':'New visual socket uses the existing CAD opening; it does not establish mating tolerance, pin order or electrical support.'})
   # Viewer grouping only: the UNKNOWN board and nominal socket stay together.
   names=['front-cover','cover-print','live-display']+['cover-key:'+b['id'] for b in m['presentation'].get('buttons',[])]
   m['presentation']['inspectionGroups']=[{'id':'front-cover','parts':names,'offsetMm':[0,0,24],'sourceIds':['manufacturer-cad'],'notes':'Inspection arrangement, not a verified physical assembly; preserves original CAD coordinates at zero.'},{'id':'rear-cover','parts':['back-cover'],'offsetMm':[0,0,-20],'sourceIds':['manufacturer-cad'],'notes':'Manufacturer back closure separated for inspection; original assembly is restored exactly.'},{'id':'unknown-pcb','parts':['pcb-main','usb-c'],'offsetMm':[0,0,12],'sourceIds':['manufacturer-cad'],'notes':'Nominal USB visualization follows the UNKNOWN board; actual PCB mount and layout remain unverified.'}]
  else:
   # Keep native framebuffer dimensions. A separate opaque backing bridges the
   # exact aperture edge so an oblique ray cannot reveal a through-gap.
   screen['positionMm'][2]=top-.01
   sx,sy=screen['sizeMm'];x,y,z=screen['positionMm']
   m['derivedParts'].append({'id':'display-backing','kind':'box','basis':'rendering assembly estimate; independently constrained by retained photo aperture and nominal active window','sourceIds':photo,'color':'#111719','geometry':{'sizeMm':[sx+.4,sy+.4,.1],'centerMm':[x,y,z-.055]},'notes':'Four edges underlap the cover by 0.2 mm. Backing top is 0.005 mm below live framebuffer; not a measured panel/glass thickness.'})
   group=m['presentation']['inspectionGroups'][0];group['parts'].append('display-backing')
   if pid.endswith('154'):
    # Existing USB visual already owns a runtime anchor with this exact graph ID.
    next(g for g in m['presentation']['inspectionGroups'] if g['id']=='unknown-pcb')['parts'].append('usb-c')
   else:
    m['connectorAnchors']=[{'id':'usb-c','type':'USB-C','parentPart':'usb-port-rim','positionMm':[0,-40.1,0],'normal':[0,-1,0],'tangent':[1,0,0],'sourceIds':photo,'allowConnections':False,'basis':'photo-estimate; existing reconstructed USB rim mouth','notes':'Anchor follows the existing geometry. Exact receptacle/mating depth and pin order remain unverified; no cable permission.'}]
    m['presentation']['inspectionGroups'].append({'id':'unknown-pcb','parts':['pcb-main','usb-port-rim','usb-cavity-floor','usb-contact-tongue'],'offsetMm':[0,0,16],'sourceIds':photo,'notes':'Viewer group keeps USB reconstruction and UNKNOWN board rigidly related; actual mounting requires board CAD or teardown evidence.'})
  added_sources=[];new_ports=[]
  if pid=='cloudzao-claw4':
   evidence_id='claw4-manual-01-20261201';added_sources.append(add_manual(m,out,pid,'claw4-manual-01',evidence_id,evidence));folder=out/'payload/web/platform/assets'/pid
   replace_claw4_left(m,src,folder)
   # The manual identifies one SIM+TF tray. Separate card graph identities share
   # its entrance; no assertion is made about the hidden individual card sockets.
   for id_,kind,color,size,center in [('sim-tf-tray-seam','box','#646d71',[18,.08,2.35],[-25.7,-40.015,3.1]),('sim-tf-tray-face','box','#c8ccce',[17.65,.10,2.0],[-25.7,-40.035,3.1]),('expansion-cavity-back','box','#14191a',[.18,9,3.2],[-38.39,5.8,0])]:
    m['derivedParts'].append({'id':id_,'kind':kind,'color':color,'basis':'official manual image; depth and sizes estimated, no pin count invented','sourceIds':[evidence_id],'geometry':{'sizeMm':size,'centerMm':center}})
   for id_,type_,parent,pos,n,t in [('micro-sd','microSD','sim-tf-tray-face',[0,-.05,0],[0,-1,0],[1,0,0]),('external-sim','SIM','sim-tf-tray-face',[0,-.05,0],[0,-1,0],[1,0,0]),('expansion','expansion','expansion-cavity-back',[-1.62,0,0],[-1,0,0],[0,1,0])]:
    m['connectorAnchors'].append({'id':id_,'type':type_,'parentPart':parent,'positionMm':pos,'normal':n,'tangent':t,'sourceIds':[evidence_id],'allowConnections':False,'basis':'image estimate; source identifies physical access','notes':'Shared SIM+TF tray entrance; individual inner slot centers, contacts and mating remain unknown.' if id_!='expansion' else 'Official diagram identifies expansion interface. Pitch, pin count, pin1 and electrical assignment unknown.'})
   m['presentation']['inspectionGroups'][-1]['parts'].append('expansion-cavity-back')
   new_ports=[{'id':'expansion','name':'扩展接口（针数、节距、线序未知）','type':'expansion','external':True,'pins':[],'modelAnchorId':'expansion','sourceIds':[evidence_id],'notes':'官网布局图证实左侧外露口；图像估算定位，未授予物理插合或电气连接许可。'}]
  if pid=='cloudzao-claw-154':
   evidence_id='claw154-manual-04-20261201';added_sources.append(add_manual(m,out,pid,'claw154-manual-04',evidence_id,evidence))
   m['parts']=[p for p in m['parts'] if p['name']!='debug-power'];m['derivedParts']=[p for p in m['derivedParts'] if p['id']!='debug-label-power']
   m['derivedParts'].append({'id':'physical-power-key','kind':'box','color':'#b8bdbe','controlId':'power','sourceIds':[evidence_id],'basis':'official CLAW 1.54 manual identifies left low side power switch; position/size image estimates, hardware revision unspecified','geometry':{'sizeMm':[.7,5,1.6],'centerMm':[-17.9,-7,0]}})
   m['limitations']=[text.replace('BOOT/电源按键未确认实物位置，放在独立 DEBUG INPUT 控件区；盖板三个导航键位置按照片近似。','BOOT实物位置未确认，仍保留独立DEBUG输入；电源键按新取官网手册照片移至左侧低位，三颗盖板导航键按照片近似。') for text in m['limitations']]
   m['limitations'].append('官方网页手册提供左侧低位电源键照片；本轮移回该位置，仍缺实测坐标/硬件版次。BOOT仍为独立DEBUG输入，尚未完成实体按键布局。')
  m['presentation']['screen']['assemblyEvidence']={'sourceIds':photo,'basis':'retained source front plane and reconstructed/CAD cover; offset is rendering tolerance, not measured glass thickness','coverFrontZMm':top,'framebufferOffsetMm':screen['positionMm'][2]-top,'physicalStackVerified':False}
  dest=out/'payload/web/platform/assets'/pid/'model.json';write(dest,m)
  plan.append({'productId':pid,'destination':'web/platform/assets/'+pid+'/model.json','payload':str(dest.relative_to(out)),'baseSha256':sha(src/'model.json'),'payloadSha256':sha(dest),'geometryUnchanged':pid!='cloudzao-claw4','additionalPayloads':([{'destination':'web/platform/assets/'+pid+'/geometry.bin.gz','payload':'payload/web/platform/assets/'+pid+'/geometry.bin.gz','baseSha256':sha(src/old['binary']),'payloadSha256':sha(dest.parent/'geometry.bin.gz')}] if pid=='cloudzao-claw4' else []),'addProductSources':added_sources,'addInterfaces':new_ports,'graphPortMappings':([{'portId':x,'modelAnchorId':x,'sourceIds':['claw4-manual-01-20261201'],'notes':'Distinct card identities share one physical SIM+TF tray access; inner card contacts remain unknown.'} for x in ['micro-sd','external-sim','expansion']] if pid=='cloudzao-claw4' else [])+[{'portId':'usb-c','modelAnchorId':'usb-c','sourceIds':photo,'notes':'Stable graph ID preserved; generated visual or existing geometry anchor uses exact same ID. Mechanical calibration remains draft.'}],'screen':{'before':old['presentation']['screen'],'after':screen},'status':'draft mechanical evidence incomplete','unresolvedPorts':[{'id':p,'status':'position / exposure / carrier unverified; no guessed anchor'} for p in (['microsd'] if pid.startswith('metalio') else [])]})
 for entry in plan:
  folder=out/'payload/web/platform/assets'/entry['productId'];entry['files']=[{'destination':str(pathlib.PurePosixPath('web/platform/assets')/entry['productId']/f.name),'payload':str(f.relative_to(out)),'sha256':sha(f)} for f in sorted(folder.iterdir()) if f.is_file()]
 write(out/'integration-plan.json',{'schemaVersion':1,'brand':'CloudZao','sourceMustBeHashMatched':True,'sharedRuntimeRequired':'connectorAnchors support for cloudzao-claw4; generic connector-visual supports remaining USB anchors','items':plan})
 print(json.dumps({'products':len(plan),'modelPayloads':len(plan),'sharedFilesChanged':False}))
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--source-root',type=pathlib.Path,required=True);a.add_argument('--output',type=pathlib.Path,required=True);a.add_argument('--source-evidence',type=pathlib.Path);args=a.parse_args();build(args.source_root,args.output,args.source_evidence)
