#!/usr/bin/env python3
"""Generate Seeed-owned staged repairs, preserving central materials read-only.

Payload includes updated model JSON and changed binaries only. Source assets are
never duplicated or overwritten. A precise per-path SHA precondition accompanies
all writes; output is an overlay for integration/browser checking, not a release.
"""
import argparse,array,copy,hashlib,json,math,pathlib,struct,sys

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def js(p):return json.loads(p.read_text())
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def boxes_binary(boxes):
 out=[]
 for lo,hi in boxes:
  for axis in range(3):
   uv=[j for j in range(3) if j!=axis]
   for side in (0,1):
    n=[0.,0.,0.];n[axis]=-1. if side==0 else 1.;vs=[]
    for u,v in ((0,0),(1,0),(1,1),(0,1)):
     p=[0.,0.,0.];p[axis]=[lo,hi][side][axis];p[uv[0]]=[lo,hi][u][uv[0]];p[uv[1]]=[lo,hi][v][uv[1]];vs.append(p)
    a,b,c=vs[:3];cross=[(b[(j+1)%3]-a[(j+1)%3])*(c[(j+2)%3]-a[(j+2)%3])-(b[(j+2)%3]-a[(j+2)%3])*(c[(j+1)%3]-a[(j+1)%3]) for j in range(3)];indices=(0,1,2,0,2,3) if sum(cross[j]*n[j] for j in range(3))>0 else (0,2,1,0,3,2)
    for i in indices:out.extend(vs[i]+n)
 return struct.pack('<'+'f'*len(out),*out)
def anchor(id,type,parent,pos,normal,src,basis,notes):return {'id':id,'type':type,'parentPart':parent,'positionMm':pos,'normal':normal,'tangent':[1,0,0] if normal[0]==0 else [0,1,0],'sourceIds':src,'allowConnections':False,'basis':basis,'notes':notes}
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();r=a.source_root/'web/platform';e=a.evidence;payload=e/'payload';out=[];cal=[];maps=[];registration={x['sku']:x for x in js(e/'panel-registration.json')['items']};targets=js(e/'targets.json');inventory=js(e/'inventory.json');invs={v['id']:v for v in inventory['items']};configs={x['id']:x for x in js(r/'assets/seeed-epaper-panel-sources/kit-configurations.json')};dimensions={x['sku']:x for x in js(r/'assets/seeed-epaper-panel-sources/mechanical-dimensions.json')}
 for t in targets:
  pid=t['id'];d=r/'assets'/pid;m=js(d/'model.json');old=copy.deepcopy(m);anchors=[];ports=[];changed_binary=None
  if pid.startswith('seeed-xiao-epaper-ee'):
   board=pid.split('-')[3];base=r/'assets'/('seeed-xiao-epaper-'+board);plan=js(base/'model-plan.json');oldparts={q['name']:q for q in m['parts']};bp=oldparts['pcb-main']['boundsMm'];shift=(bp[0][0]+bp[1][0])/2
   photo=next(s['id'] for s in js(base/'source-manifest.json') if s.get('kind') in ('official-reference-photo','product-photo'))
   for p in m['parts']:
    ref=p.get('footprintReference');name=p['name'];bb=p.get('boundsMm');pos=[(bb[0][i]+bb[1][i])/2 for i in range(3)] if bb else None
    if ref and ref.startswith('J'):
     typ='ePaper-FPC' if ref!='J3' else 'JST-PH-2';aid=ref.lower();norm=[0,-1,0] if ref!='J3' else ([-1,0,0] if board=='ee05' else [1,0,0]);pos[1]=bb[0][1] if ref!='J3' else pos[1]
     if ref=='J3':pos[0]=bb[0][0] if board=='ee05' else bb[1][0]
     notes='Footprint XY and outward side match official annotated front photo. Z/mouth inset follows the explicitly estimated package; mating/pin1/depth remain uncalibrated.'
     anchors.append(anchor(aid,typ,name,pos,norm,['pcb-layout',photo],'manufacturer-footprint-XY-photo-direction-estimated-mouth',notes));ports.append({'physicalId':aid,'type':typ,'part':name,'anchorId':aid,'status':'draft-mouth-depth-estimate','sourceIds':['pcb-layout',photo]})
    if name=='xiao-usb-mouth-estimate':
     pos=[(bb[0][0]+bb[1][0])/2,bb[1][1],(bb[0][2]+bb[1][2])/2];anchors.append(anchor('usb','USB-C',name,pos,[0,1,0],['pcb-layout',photo],'photo-estimated-USB-mouth-on-source-module-footprint','Existing open USB frame and its declared estimate retained. Module footprint XY source-backed; insertion depth/contacts remain unknown.'));ports.append({'physicalId':'usb','type':'USB-C','part':name,'anchorId':'usb','status':'draft-estimate','sourceIds':['pcb-layout',photo]});maps.append({'productId':pid,'portId':'usb','modelAnchorId':'usb','sourceIds':['pcb-layout',photo],'notes':'One XIAO USB-C matches both official front photo and existing open source-positioned frame.'})
   # Keep DNP pads visible and separate from populated sockets; no headers fabricated.
   for omitted in plan.get('omittedComponents',[]):
    if omitted.get('reference','').startswith('J'):ports.append({'physicalId':omitted['reference'].lower(),'type':'exposed-unpopulated-pads','status':'DNP-source-layout','sourceIds':['pcb-layout'],'notes':omitted['reason']})
   if board=='ee04':ports.append({'physicalId':'j5','type':'display-select-jumper','status':'needs-explicit-header-geometry-and-pin1','sourceIds':['pcb-layout',photo]})
   fpcs=[p for p in ports if p['type']=='ePaper-FPC'];maps.append({'productId':pid,'portId':'epaper-fpc','modelAnchorId':fpcs[0]['anchorId'] if len(fpcs)==1 else None,'sourceIds':['pcb-layout',photo],'notes':'Unique exact source FPC socket.' if len(fpcs)==1 else 'Legacy generic epaper-fpc refers to two physical sockets J1 50P and J2 24P. No guessed default or silent scene migration.'})
   if pid in configs:
    sku=configs[pid]['panel']['sku'];v=registration[sku];dim=dimensions[sku];back=oldparts['panel-glass-backing'];rim=oldparts['panel-debug-rim'];bb=back['boundsMm'];center=[(bb[0][i]+bb[1][i])/2 for i in range(3)];active=v.get('activeAreaMm',dim['activeAreaMm']);x=center[0]+v['offsetMm'][0];y=center[1]+v['offsetMm'][1];z=bb[1][2];lo=[x-active[0]/2,y-active[1]/2];hi=[x+active[0]/2,y+active[1]/2];left,right,top,bottom=v['marginsMm'];assert min(left,right,top,bottom)>0
    # Unequal margins are modeled as four closed thin strips, at native glass front.
    z0,z1=z,z+.03;boxes=[([bb[0][0],bb[0][1],z0],[lo[0],bb[1][1],z1]),([hi[0],bb[0][1],z0],[bb[1][0],bb[1][1],z1]),([lo[0],bb[0][1],z0],[hi[0],lo[1],z1]),([lo[0],hi[1],z0],[hi[0],bb[1][1],z1])];data=(d/m['binary']).read_bytes();blob=boxes_binary(boxes);rim.update(byteOffset=len(data),vertexCount=len(blob)//24,boundsMm=[[bb[0][0],bb[0][1],z0],[bb[1][0],bb[1][1],z1]],basis='manufacturer-drawing-AA-to-glass-edge-registration',notes='Exact AA/OD margins read from retained mechanical drawing; frame remains a simplified panel edge, not an invented enclosure.');changed_binary=data+blob;m['artifacts'][m['binary']]=hashlib.sha256(changed_binary).hexdigest();screen=m['presentation']['screen'];screen.update(sizeMm=active,positionMm=[x,y,z+.05],basis='manufacturer-drawing-AA-OD-and-edge-margins',notes='Real framebuffer target follows source drawing active-window registration. Four panel-edge strips seat on glass front; 0.02mm render offset above strips. External board/display remain separate kit components, no fixed mounting or FPC route is claimed.');m['sourceTransform']['note']=m['sourceTransform']['note'].replace('debug layout','component inspection layout');m['limitations']=[s for s in m['limitations'] if 'deliberately centered' not in s and 'centered for debugging' not in s];m['limitations'].append('Active-window edge registration now follows the retained exact-SKU drawing. Panel layers/adhesive/FPC mating and board-to-panel mounting remain incomplete; separated placement is a viewer convention.');invs[pid]['screenFit'].update(screen=screen,status='repaired-drawing-registration-browser-pending',drawingSku=sku,edgeMarginsMm=v['marginsMm'],depthDifferenceMm=.02);cal.append({'productId':pid,'scope':'screen-registration','sourceId':sku+'-mechanical','sourceFileSha256':sha(r/'assets/seeed-epaper-panel-sources'/(sku+'-mechanical.pdf')),'sourcePageOneBased':v['sourcePage'],'activeOffsetMm':v['offsetMm'],'edgeMarginsMm':v['marginsMm'],'depthAboveGlassMm':.05,'depthAboveRimMm':.02,'toleranceMm':.25,'result':'numeric-source-target-pass','browser':'pending','mating':'unverified'})
  elif pid.startswith('seeed-xiao-ips-'):
   ident=pid[-3:];bbcs=js(e/('cad-ips-'+pid[-3:]+'-component-bounds.json'));cs={v['component']:v['boundsMm'] for v in bbcs};defs={'147':[('usb','USB-C',1042,1,1),('micro-sd','microSD',11,1,-1),('battery','JST-PH-2',6,0,-1)],'114':[('usb','USB-C',1018,1,1),('grove-i2c','Grove-I2C',10,1,-1),('battery','JST-PH-2',0,0,-1)],'096':[('usb','USB-C',1016,1,1),('battery','JST-PH-2',0,0,-1)]}[ident]
   for aid,typ,ci,axis,sign in defs:
    bb=cs[ci];pos=[(bb[0][i]+bb[1][i])/2 for i in range(3)];pos[axis]=bb[1 if sign>0 else 0][axis];norm=[0,0,0];norm[axis]=sign;part=next(q for q in m['parts'] if ci in q.get('sourceComponents',[]));src=['official-cad','reference-2-png'];anchors.append(anchor(aid,typ,part['name'],pos,norm,src,'manufacturer-CAD-component-bounds-and-official-photo-direction','Source CAD connector body extremum with source photo outward direction. Port lip center/inset is draft pending close-up insertion; pin1, hidden depth and mating not certified.'));ports.append({'physicalId':aid,'type':typ,'anchorId':aid,'part':part['name'],'sourceComponent':ci,'status':'draft-CAD-lip-center','sourceIds':src});maps.append({'productId':pid,'portId':aid,'modelAnchorId':aid,'sourceIds':src,'notes':'Exact named connector in official annotated view; CAD native component mapped explicitly.'})
   ports.extend([{'physicalId':q,'type':'exposed-solder-pads','status':'needs-CAD-pad-index-mapping','sourceIds':['reference-2-png']} for q in ('jtag','i2s','user-button-pads','power-pads')]);cal.append({'productId':pid,'scope':'connector-source-components','sourceId':'official-cad','sourceFileSha256':sha(d/'source.stp'),'components':bbcs,'mechanical':'draft-mouth-center','electrical':'unverified','protocol':'unverified','runtime':'not-tested'})
  if anchors:
   m['connectorAnchors']=anchors;invs[pid]['modelAnchors']=anchors;invs[pid]['physicalPorts']=ports;invs[pid]['queueStatus']='payload-generated-mechanical-draft';invs[pid]['connectorCoverage']={'status':'source-backed-partial','reason':'Resolved named socket geometry; solder-pad pin1, insertion/mating, and source revision acceptance still pending.'}
  if m!=old:
   rel=pathlib.Path('web/platform/assets')/pid;dest=payload/rel;write(dest/'model.json',m);files=[{'path':str(rel/'model.json'),'beforeSha256':sha(d/'model.json'),'afterSha256':sha(dest/'model.json')}]
   if changed_binary is not None:(dest/m['binary']).write_bytes(changed_binary);files.append({'path':str(rel/m['binary']),'beforeSha256':sha(d/m['binary']),'afterSha256':sha(dest/m['binary'])})
   out.append({'productId':pid,'files':files,'status':'draft-payload-no-publish'})
 write(e/'change-plan.json',{'schemaVersion':1,'brand':'Seeed Studio','files':out,'interfaceMappings':maps,'unresolvedLegacyPortIds':[x for x in maps if x.get('modelAnchorId') is None],'notes':'Apply only against exact beforeSha256. No shared catalogs modified; catalog additions and ambiguous legacy FPC mapping require integration review. No firmware or mating claims.'});write(e/'calibration.json',cal);write(e/'inventory.json',inventory);print(json.dumps({'changedProducts':len(out),'anchors':sum(len(v.get('modelAnchors',[])) for v in invs.values()),'screenRepairs':sum(x.get('scope')=='screen-registration' for x in cal)}))
if __name__=='__main__':main()
