#!/usr/bin/env python3
from analyze import diff,sha,P,O
import json
before=json.loads((P/'before-scene.json').read_text());after=json.loads((P/'after-scene.json').read_text());assert len(before)==len(after)==47
for records,expected in [(before,-4),(after,-8)]:
 assert next(m['flags']['units']for m in records[0]['meshes']if m['name']=='shell-upper-photo-surface')==expected,'Stale factory capture'
rows=[]
for a,b in zip(before,after):
 assert (a['id'],a.get('pose'),a.get('probe'))==(b['id'],b.get('pose'),b.get('probe'))
 changed=[]
 for x,y in zip(a['meshes'],b['meshes']):
  assert x['name']==y['name'];changes={k:[x['flags'][k],y['flags'][k]]for k in x['flags']if x['flags'][k]!=y['flags'][k]}
  if changes:changed.append({'name':x['name'],'shellPhoto':x['shellPhoto'],'flags':changes})
 common={k:a[k]==b[k]for k in ['camera','rootMatrix','pageView','inspection','appearance','events','geometrySignature']};assert all(common.values()),common
 assert all(x['shellPhoto']and x['flags']=={'units':[-4,-8]}for x in changed),changed
 r={'id':a['id'],'pose':a.get('pose'),'probe':a.get('probe'),'appearance':a['appearance'],'commonEqual':common,'materialChanges':changed}
 if a.get('pose'):
  # Explicit row order preserves fixture appearance label, independent of normalized appearance shape.
  idx=before.index(a);appearance=['normal','gold','transparent'][idx%3] if a['id']=='m5stack-chain-env-u234' else 'normal'
  stem=a['id']+'-'+a['pose']+'-'+appearance;r['images']=['before-'+stem+'.png','after-'+stem+'.png'];r['difference']=diff(*(P/x for x in r['images']))
 else:r['inputPoint']=a.get('point');r['events']=a['events']
 rows.append(r)
loaded=json.loads((P/'candidate-loaded.json').read_text());r={'scenePairs':rows,'candidateDiagnostic':[]}
for j in [0,-.0005,.0005]:
 a=P/f'candidate-{j}-baseline.png';b=P/f'candidate-{j}-target_oracle.png';r['candidateDiagnostic'].append({'jitterMm':j,'oracleDifference':diff(a,b)})
r['loadedCandidateMatchesRuntimeTarget8']=(P/'candidate-0-baseline.png').read_bytes()==(P/'u234-target_-8.png').read_bytes();r['newlyReplayedOld4MatchesOriginal']=(P/'candidate-0-target_-4.png').read_bytes()==(P/'u234-baseline.png').read_bytes()
(O/'scene-analysis.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'scenePairs':len(rows),'pixelPairs':sum('images'in x for x in rows),'changed':[(x['id'],x['pose'],x.get('difference'))for x in rows if x.get('difference',{}).get('pixels')],'loadedExact':r['loadedCandidateMatchesRuntimeTarget8']},indent=2))
