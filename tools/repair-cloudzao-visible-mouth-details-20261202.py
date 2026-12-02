from pathlib import Path
import json,hashlib,copy,argparse
P=argparse.ArgumentParser();P.add_argument('--assets',type=Path,required=True);P.add_argument('--output',type=Path,required=True);P.add_argument('--product',choices=['metalio-ink4-plus','cloudzao-claw4']);a=P.parse_args()
sha=lambda b:hashlib.sha256(b).hexdigest()
expected={'metalio-ink4-plus':'e53b3bf64d7ed23a2ecb43948865aab08cc882821644f5292914f4f3825d4355','cloudzao-claw4':'11d7632ec9a5f4c5fa0444d67f69e6e08df2f7c3c026368a1c88c91966cbca8c'}
def box(id,size,center,sources,color='#101618',notes=''):
 return {'id':id,'kind':'box','color':color,'basis':'source-supported estimated visible appearance','sourceIds':sources,'geometry':{'sizeMm':size,'centerMm':center},'material':{'roughness':.95,'metalness':0},'notes':notes}
for id in expected:
 if a.product and id!=a.product:continue
 src=a.assets/id;raw=(src/'model.json').read_bytes();assert sha(raw)==expected[id],id;m=json.loads(raw);pr=(src/'model-plan.json').read_bytes();p=json.loads(pr)
 if id=='metalio-ink4-plus':
  notes='Recess shade only, 1.095mm behind the retained native outer mouth plane; depth is an author viewing estimate. No speaker/microphone/electronic body, contact, function or permission inferred. Native drilled mouths and wall triangles remain unchanged.'
  parts=[box('bottom-grille-recess-shade',[17.8,.05,1.8],[20.1,-60,0],['manufacturer-cad','plus-hands-on-0667'],notes=notes)]
  for i,x in enumerate([-15,15]):parts.append(box('top-aperture-recess-shade-'+str(i),[1.6,.05,1.6],[x,60,0],['manufacturer-cad','plus-hands-on-0669'],notes=notes))
  m['provenance']['sources'].append({'id':'plus-hands-on-0669','url':'https://genk.mediacdn.vn/139269124445442048/2026/11/23/metalio-4plusp1050669-17954092598861880410957.jpg','sha256':'ed1aa683d68258eefe322de4187e55d80fe62a613965d9dbd5798a86e437e8ce','bytes':339561,'fetchedAt':'2026-12-01T10:23:27.186623+00:00','status':'fetched','notes':'Fixed same-SKU top photo retained in original round2 source archive. No new fetch or function attribution.'})
  scope='Correct nine bright bottom grille holes and two top apertures to the dark recessed appearance in same-SKU hands-on photographs; retain native CAD and all existing anchors.'
 else:
  notes='Nominal visual web pattern from low-resolution own-SKU manufacturer manual; two rows with five estimated visible bays is an appearance approximation, NOT a measurement or claim of ten pins/contacts. Exact sub-division count, pitch, connector type and hidden contacts remain unknown. Webs are recessed 0.175mm behind existing mouth plane; all original anchors/samples and permission remain unchanged.'
  parts=[box('expansion-visible-row-web',[.35,8.7,.22],[-39.65,5.8,0],['claw4-manual-01-20261201'],'#737b79',notes)]
  for i,y in enumerate([3.1,4.9,6.7,8.5]):parts.append(box('expansion-visible-column-web-'+str(i),[.35,.25,2.9],[-39.65,y,0],['claw4-manual-01-20261201'],'#737b79',notes))
  group=next(g for g in m['presentation']['inspectionGroups'] if g['id']=='unknown-pcb');group['parts'] += [x['id'] for x in parts]
  scope='Replace undivided blank expansion cavity appearance with manufacturer-image-supported recessed two-row web pattern; exact pin count/type/pitch remains unresolved and no electrical semantics are added.'
 m['derivedParts']+=parts;m['limitations'].append(scope+' Nominal photo-supported visible appearance only; manufacturing, insertion, hidden BOM and guest execution remain independent and unverified.')
 p['visibleExteriorFollowup']={'baselineModelSha256':sha(raw),'baselinePlanSha256':sha(pr),'scope':scope,'addDerivedParts':parts,'replay':'Run build-visible-afters.py against exact baseline assets; preexisting plan fields describe historical producer stage and are preserved, not silently rewritten as current final values.','inspectionCarrier':('stationary native shell-rim' if id=='metalio-ink4-plus' else 'same existing unknown-pcb inspection group as expansion-cavity-back'),'preserve':['binary','parts','connectorAnchors','screen','sourceTransform','existing derived parts','catalog','runtime permissions']}
 out=a.output/id/'payload/web/platform/assets'/id;out.mkdir(parents=True,exist_ok=True)
 for name,obj in [('model-plan.json',p),('model.json',m)]: (out/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
 checks=[]
 for name,h in m['artifacts'].items():
  b=(src/name).read_bytes();assert sha(b)==h,(id,name);checks.append({'name':name,'sha256':h,'bytes':len(b),'unchanged':True})
 files=[{'path':'web/platform/assets/'+id+'/'+n,'beforeSha256':sha((src/n).read_bytes()),'afterSha256':sha((out/n).read_bytes()),'beforeBytes':(src/n).stat().st_size,'afterBytes':(out/n).stat().st_size,'payload':'payload/web/platform/assets/'+id+'/'+n} for n in ['model.json','model-plan.json']]
 baseline=json.loads(raw);rest=copy.deepcopy(m);rest['derivedParts']=rest['derivedParts'][:-len(parts)];rest['limitations'].pop()
 if id=='metalio-ink4-plus':rest['provenance']['sources'].pop()
 else:next(g for g in rest['presentation']['inspectionGroups'] if g['id']=='unknown-pcb')['parts']=next(g for g in baseline['presentation']['inspectionGroups'] if g['id']=='unknown-pcb')['parts']
 assert rest==baseline,id
 (out.parents[4]/'change-plan.json').write_text(json.dumps({'id':id,'baselineCore':'e6977a60a28c5e2273d4c8bd27ea0b618b6bb609','scope':scope,'files':files,'artifactClosure':checks,'inverseRestoreDeepEqual':True,'nativeBinaryUnchanged':True,'catalogChanges':[],'knowledgeChanges':[],'notApplied':True},indent=2)+'\n')
 print(id,[(f['path'],f['afterSha256'],f['afterBytes']) for f in files])
