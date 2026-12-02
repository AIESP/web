from pathlib import Path
import json,hashlib,collections
from PIL import Image,ImageChops
ROOT=Path(__file__).resolve().parents[2];P=ROOT/'output/playwright/derived-photo-occlusion';O=ROOT/'target/derived-photo-occlusion'
def load(p):return json.loads(p.read_text())
def diff(a,b):
 d=ImageChops.difference(Image.open(a).convert('RGB'),Image.open(b).convert('RGB'));return {'pixels':sum(any(c)for c in d.getdata()),'bbox':d.getbbox(),'maxChannel':max(max(c)for c in d.getdata())}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
before=load(P/'strict-causal-before.json');after=load(P/'strict-causal-after.json');assert len(before['rows'])==len(after['rows'])==115
assert all(p['geometrySignatureBefore']==p['geometrySignatureAfter']for p in [before,after]);assert before['geometrySignatureBefore']==after['geometrySignatureBefore']
strict=[]
for a,b in zip(before['rows'],after['rows']):
 assert (a['name'],a['pixel'],a['cameraMm'],a['targetMm'],a['progress'])==(b['name'],b['pixel'],b['cameraMm'],b['targetMm'],b['progress']);assert a['rays']==b['rays'];assert a['originalMaterial']['units']==b['originalMaterial']['units'];assert b['originalMaterial']['factor']==0
 variants={v['mode']:v for v in a['variants']};new=next(v for v in b['variants']if v['mode']=='original');assert variants['original']['deltaHidden']>25 and variants['photo-and-label']['deltaHidden']==0 and new['deltaHidden']==0
 assert all(x['first']!=a['name']and(x['ownBehindFirstMm']is None or x['ownBehindFirstMm']>0)for x in a['rays'])
 strict.append({'name':a['name'],'pixel':a['pixel'],'originalDelta':variants['original']['deltaHidden'],'photoOnlyDelta':variants['photo-only']['deltaHidden'],'candidateDelta':new['deltaHidden'],'ownIntersectionsOf16':sum(x['ownIntersection']for x in a['rays'])})
coverage=[];fullold=load(O/'raw/u235-observed-surfaces-full-gpu-draft.json')['rows'];bc=[r for i in range(6)for r in load(P/f'before-coverage-{i}.json')];ac=[r for i in range(6)for r in load(P/f'after-coverage-{i}.json')];assert len(bc)==len(ac)==len(fullold)==768
assert all(x['changedPixels']==y['changedPixels']for x,y in zip(bc,fullold))
for name in dict.fromkeys(r['name']for r in bc):
 for progress in [0,1]:
  aa=[r for r in ac if r['name']==name and r['progress']==progress];bb=[r for r in bc if r['name']==name and r['progress']==progress];assert len(aa)==len(bb)==16;assert max(r['changedPixels']for r in aa)>0
  coverage.append({'name':name,'progress':progress,'beforeMaxContributionPixels':max(r['changedPixels']for r in bb),'afterMaxContributionPixels':max(r['changedPixels']for r in aa),'beforeTotalAcross16Views':sum(r['changedPixels']for r in bb),'afterTotalAcross16Views':sum(r['changedPixels']for r in aa)})
scenes=[];bs=load(P/'before-scene.json');ass=load(P/'after-scene.json');assert len(bs)==len(ass)==38
models={r['id']:load(ROOT/'web/platform/assets'/r['id']/'model.json')for r in bs}
for a,b in zip(bs,ass):
 assert(a['id'],a.get('pose'),a.get('probe'))==(b['id'],b.get('pose'),b.get('probe'));same={k:a[k]==b[k]for k in ['camera','rootMatrix','pageView','inspection','appearance','events','geometrySignature']};assert all(same.values()),same
 kinds={p['id']:p['kind']for p in models[a['id']].get('derivedParts',[])};changes=[];assert len(a['meshes'])==len(b['meshes'])
 for x,y in zip(a['meshes'],b['meshes']):
  assert x['name']==y['name'];c={k:[x['flags'][k],y['flags'][k]]for k in x['flags']if x['flags'][k]!=y['flags'][k]}
  if c:assert kinds[x['name']]in ['photo-surface','label']and c=={'factor':[x['flags']['factor'],0]};changes.append({'name':x['name'],'kind':kinds[x['name']],'changes':c})
 r={'id':a['id'],'appearanceLabel':a.get('appearanceLabel'),'pose':a.get('pose'),'probe':a.get('probe'),'sameState':same,'materialChanges':changes}
 if a.get('pose'):
  stem=a['id']+'-'+a['pose']+'-'+a['appearanceLabel'];r['images']=['before-'+stem+'.png','after-'+stem+'.png'];r['difference']=diff(*(P/x for x in r['images']))
  if a['appearanceLabel']=='normal':
   aa=Image.open(P/r['images'][0]).convert('RGB');bb=Image.open(P/r['images'][1]).convert('RGB');points=[[i%900,i//900]for i,(x,y)in enumerate(zip(aa.getdata(),bb.getdata()))if x!=y];(O/(a['id']+'-'+a['pose']+'-changed-pixels.json')).write_text(json.dumps(points)+'\n')
 else:r.update({'inputPoint':a['point'],'events':a['events']})
 scenes.append(r)
direct=[]
for name in ['board-oblique','channel-grazing','window-expanded','bridge-front','bridge-back','bridge-oblique']:
 a=P/f'before-{name}-source.png';b=P/f'before-{name}-restored.png';mut=P/f'before-{name}-semantic-diagnostic.png';new=P/f'after-{name}-source.png';assert a.read_bytes()==b.read_bytes();assert mut.read_bytes()==new.read_bytes()
 direct.append({'name':name,'sourcePngSha256':sha(a),'candidatePngSha256':sha(new),'restoreByteEqual':True,'loadedCandidateEqualsSemanticMutation':True,'difference':diff(a,new)})
r={'strictPixelCount':115,'strictReplay':strict,'geometryPoseAndRaysUnchanged':True,'photoOnlyRemainingStrict':sum(x['photoOnlyDelta']>25 for x in strict),'candidateRemainingStrict':0,'sourceContributionContextsPerVersion':768,'baseline768CountsExactlyProducer':True,'all24SourceSurfacesContributeInDefaultAndExpandedAcross16Views':True,'sourceContributions':coverage,'scenePairs':scenes,'directPairs':direct}
(O/'analysis.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'strict':115,'candidateRemaining':0,'sceneRecords':len(scenes),'sceneChanged':[(x['id'],x['pose'],x['difference'])for x in scenes if x.get('difference',{}).get('pixels')],'direct':direct},indent=2))
