#!/usr/bin/env python3
"""Patch only ESP-Mosaico metadata; never write the material checkout.

The original manufacturer shell/button binary and licensing remain byte-identical.
Use a fully assembled checkout as --source-root when this worktree lacks materials.
"""
import argparse,hashlib,json,math,pathlib,struct
P=argparse.ArgumentParser();P.add_argument('--source-root',type=pathlib.Path,required=True);P.add_argument('--output',type=pathlib.Path,required=True);a=P.parse_args()
src=a.source_root/'web/platform/assets/espressif-esp-mosaico/model.json';raw=src.read_bytes();m=json.loads(raw)
expected='ab765fac8b59ae66fe7c9a4727c73fc07ad44a47f38441bf4e17c9fc53c9b6df'
if hashlib.sha256(raw).hexdigest()!=expected:raise ValueError('Baseline model changed; review/rebase this brand patch explicitly')
m['provenance']['generator']='tools/build-mosaico-model.py followed by tools/build-espressif-ports-payload.py'
# Original cover floated 0.8mm above the CAD ledge. Rebuild only its final
# 624 vertices, using the original 43.3x43.3x0.7 datasheet dimensions.
# R5 is estimated from the datasheet drawing and CAD inner-corner envelope.
cover=next(p for p in m['parts'] if p['name']=='front-cover');binary=(src.parent/'geometry.bin').read_bytes();prefix=binary[:cover['byteOffset']];values=[]
def tri(a,b,c):
 u=[b[i]-a[i] for i in range(3)];v=[c[i]-a[i] for i in range(3)];n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];length=math.sqrt(sum(x*x for x in n))
 for p in [a,b,c]:values.extend([*p,*[x/length for x in n]])
ps=[]
for cx,cy,start in [(16.65,16.65,0),(-16.65,16.65,90),(-16.65,-16.65,180),(16.65,-16.65,270)]:
 for i in range(13):
  t=math.radians(start+i*90/12);ps.append([cx+5*math.cos(t),cy+5*math.sin(t)])
for p,q in zip(ps,ps[1:]+ps[:1]):
 tri([0,0,5.45],[*p,5.45],[*q,5.45]);tri([0,0,4.75],[*q,4.75],[*p,4.75]);tri([*p,4.75],[*q,4.75],[*q,5.45]);tri([*p,4.75],[*q,5.45],[*p,5.45])
assert len(values)//6==cover['vertexCount'];binary=prefix+struct.pack('<'+'f'*len(values),*values)
m['artifacts']['geometry.bin']=hashlib.sha256(binary).hexdigest();cover['boundsMm']=[[-21.65,-21.65,4.75],[21.65,21.65,5.45]]
cover['notes']='43.3mm square / 0.7mm thickness from H0216F002AMT004-1. Bottom seated on CAD ledge Z=4.74997 (numeric gap 0.00003mm). Top is 0.09997mm below CAD rim; R5 corner is an estimate constrained by datasheet outline and CAD opening, not a manufacturer radius dimension.'
cover['sourceIds']=['display','front','official-enclosure-3mf','official-assembly-guide'];m['presentation']['screen']['positionMm']=[0,0,5.46]
m['limitations']=[x.replace('cover corner radius, seated Z and all internal board dimensions are estimates.','cover corner radius and all internal board dimensions are estimates; cover Z is seated to the manufacturer CAD ledge, with whole-product assembly still unverified.') for x in m['limitations']]

parts={p['id']:p for p in m['derivedParts']}
usb=parts['usb-c'];usb['housingVariant']='recessed';usb['geometry'].update(centerMm=[.001,-21.95,-1.6310275],depthMm=3.2)
usb['sourceIds']=['guide-v12','back','official-enclosure-3mf'];usb['notes']='Recentered in manufacturer CAD capsule (X≈0.001, Z≈-1.63103). Mouth 0.498mm behind shell outside face, estimated from photograph; generic recessed USB-C sleeve/tongue, hidden depth 3.2mm is an estimate, not insertion acceptance. USB belongs to CoreBoard per guide-v12.'
for id,sign in [('module-left',-1),('module-right',1)]:
 m['derivedParts'].append(dict(id=id,kind='connector-visual',connectorType='2.54mm-female-header',geometry=dict(centerMm=[sign*21.95,.014,-2.0510275],rotation=[sign*math.pi/2,sign*math.pi/2,0],rows=2,cols=10,pitchMm=2.54,widthMm=25.8,heightMm=5.22,depthMm=4),housingColor='#202327',basis='manufacturer-cad-hole-grid-and-photo-estimated-housing',sourceIds=['guide-v12','back','base-back','schematic-base','official-enclosure-3mf'],allowConnections=False,connectionStatus='visual-only-unverified',notes='H2 left / H1 right by front-view identity in guide-v12. Twenty female cavities align to 2.54mm CAD shell hole grid; mouth recessed approximately 0.5mm. BaseBoard carrier confirmed in guide-v12. Schematic names B-2200R20P-B120, but manufacturer connector drawing/hidden depth and pin1 spatial mapping not obtained; generic housing dimensions remain estimates.'))
base=next(g for g in m['presentation']['inspectionGroups'] if g['id']=='base');base['parts'].remove('usb-c');base['parts']+=['module-left','module-right'];base['notes']='BaseBoard carrier for left H2/right H1 headers and rear pads confirmed by guide-v12. USB stays fixed with pcb-main, the CoreBoard reference; it must not move with BaseBoard.'
m['connectorAnchors']=[dict(id='back-pads',type='test-pads',parentPart='pcb-base',positionMm=[0,-12,-.58],normal=[0,0,-1],tangent=[-1,0,0],sourceIds=['back','base-back','guide-v12'],basis='photo-estimated-pad-row',allowConnections=False,notes='Anchor is exposed rear face center of seven existing pads, at assembled Z=-5.48. Pad pitch, shape and row placement remain photo estimates; no pogo mating part, stop or electrical ordering is inferred.')]
# USB/header connector-visual records already create same-ID mouth anchors.
# Do not declare duplicate connectorAnchors or reparent those anchors alone.
m['limitations'] += ['Left/right 2x10 female headers now have separate hollow visual bodies aligned to the official shell hole grid; exact connector drawing, recess depth, physical pin1 and mating stop remain unverified.','Four stable port IDs have carrier-local anchors; none grants firmware compatibility or connection permission. USB carrier corrected from BaseBoard to CoreBoard.']
a.output.mkdir(parents=True,exist_ok=True);(a.output/'geometry.bin').write_bytes(binary);target=a.output/'model.json';target.write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(dict(baselineSha256=expected,modelSha256=hashlib.sha256(target.read_bytes()).hexdigest(),geometrySha256=m['artifacts']['geometry.bin'],manufacturerTrianglesUnchanged=23732,changedFiles=['model.json','geometry.bin'])))
