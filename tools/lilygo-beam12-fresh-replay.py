#!/usr/bin/env python3
"""Fresh replay from15 primary archived bodies and explicit old project metadata.

No qualified NPZ, extracted STEP, generated SVG or old final geometry is an input.
This is a source visual reconstruction, not manufacture/firmware certification.
"""
import argparse,hashlib,json,shutil,subprocess,sys
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--scratch',type=Path,required=True);ap.add_argument('--cad-python',type=Path,required=True);ap.add_argument('--image-python',type=Path,required=True);ap.add_argument('--sevenzip',type=Path,required=True);a=ap.parse_args();r=a.evidence_root.absolute();scratch=a.scratch.absolute();assert not scratch.exists(),'Use a new empty owned scratch path';s=scratch/'sources';s.mkdir(parents=True);sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();receipts=json.loads((r/'sources/receipts.json').read_text());assert len(receipts)==15;inputs=[]
for q in receipts:
 p=r/'sources'/q['file'];assert Path(q['file']).name==q['file']and sha(p)==q['sha256']and p.stat().st_size==q['bytes'];shutil.copy2(p,s/p.name);inputs.append({'id':q['id'],'file':p.name,'sha256':sha(p),'bytes':p.stat().st_size,'fetchedAt':q['fetchedAt']})
for name in['receipts.json','original-model.json','original-product.json','original-knowledge.json','original-build-check-absence.json']:
 shutil.copy2(r/'sources'/name,s/name)
assert sha(s/'original-model.json')=='1b9bd8fc365e80c9df77388aae87d8ebb280c18e1f03469fc3610230bf4c7041'
archive=s/'T-Beam-V1X.7z';assert sha(archive)=='1ecef0a98f5888059964a8993d7ff12685b1eafbf8d9394c1e87f87e02d9ab0d';members=json.loads((r/'source-archive-members.json').read_text());extracted=[]
for q in members:
 name=q['member'];assert Path(name).name==name and q['containerSha256']==sha(archive);body=subprocess.run([str(a.sevenzip.absolute()),'e','-so',str(archive),name],check=True,capture_output=True).stdout;assert len(body)==q['bytes']and hashlib.sha256(body).hexdigest()==q['sha256'];(s/name).write_bytes(body);extracted.append({'member':name,'bytes':len(body),'sha256':q['sha256'],'containerSha256':sha(archive)})
tools=Path(__file__).absolute().parent;cache=scratch/'fresh-native-cache';commands=[]
for name,env,args in[
 ('lilygo-beam12-native-inventory.py',a.cad_python,['--cache-dir',str(cache)]),
 ('lilygo-beam12-pcb-profile.py',a.cad_python,['--cache-dir',str(cache)]),
 ('lilygo-beam12-photo-registration.py',a.image_python,[]),
 ('lilygo-rebuild-beam12.py',a.image_python,[]),
 ('lilygo-beam12-pcb-ink.py',a.image_python,[]),
 ('lilygo-beam12-anchors.py',a.image_python,[]),
 ('lilygo-beam12-check.py',a.image_python,[])]:
 command=[str(env.absolute()),str(tools/name),'--evidence-root',str(scratch),*args];result=subprocess.run(command,text=True,capture_output=True);(scratch/(name+'.log')).write_text(result.stdout+result.stderr);assert result.returncode==0,(name,result.stdout[-2000:],result.stderr[-2000:]);commands.append({'tool':name,'sha256':sha(tools/name),'exitCode':result.returncode})
expected=r/'draft-payload/web/platform/assets/lilygo-t-beam-v1-2';actual=scratch/'draft-payload/web/platform/assets/lilygo-t-beam-v1-2';comparisons=[]
for p in sorted(expected.iterdir()):
 q=actual/p.name;comparison={'file':p.name,'expectedSha256':sha(p),'actualSha256':sha(q),'bytes':q.stat().st_size,'byteExact':p.read_bytes()==q.read_bytes()};comparisons.append(comparison)
assert all(q['byteExact']for q in comparisons),comparisons
out={'sourceArchivedBodies':inputs,'originalProjectMetadataOnlyInputs':['original-model.json','original-product.json','original-knowledge.json','original-build-check-absence.json'],'freshExtractedMembers':extracted,'tools':commands,'qualifiedNpzOrExtractedStepSvgFinalPayloadCopiedAsInput':False,'allFinalAssetsByteExact':True,'assets':comparisons,'sourceBrepBeforeAfterUnchanged':json.loads((scratch/'native-v1x-pcb-cross-section.json').read_text())['nativeOriginalBrepSha256Before']==json.loads((scratch/'native-v1x-pcb-cross-section.json').read_text())['nativeOriginalBrepSha256After'],'incompleteHiddenDimensionsRemainEstimates':True,'noHttpRefetchOrInventedTime':True};(scratch/'fresh-replay.json').write_text(json.dumps(out,indent=2)+'\n');(r/'fresh-replay.json').write_text(json.dumps(out,indent=2)+'\n');print('Beam fresh replay',len(comparisons),'assets byteexact,15raw archives; no NPZ/extractedSTEP/generatedimage/finalmesh copied')
