#!/usr/bin/env python3
"""Reapply an explicit visual-only overlay while carrying verified immutable native buffers.
This does not re-tessellate STL or reinterpret component order. The separate global raw-STL
face proof establishes the retained native input's identity. Existing guest models stay catalog-owned.
"""
import argparse,copy,hashlib,json,pathlib,shutil
R=pathlib.Path(__file__).resolve().parents[1];sha=lambda b:hashlib.sha256(b).hexdigest()
def encoded(d):return(json.dumps(d,ensure_ascii=False,indent=2)+'\n').encode()
def build(src,out):
 p=json.loads((src/'legacy-a-visual-recipe.json').read_bytes());out.mkdir(parents=True,exist_ok=True);assert not list(out.iterdir()),'Use empty output'
 for file,h in p['immutableInputs'].items():
  b=(src/file).read_bytes();assert sha(b)==h,('Changed frozen native/source input',file);(out/file).write_bytes(b)
 shutil.copyfile(src/'legacy-a-visual-recipe.json',out/'legacy-a-visual-recipe.json');m=json.loads((src/'legacy-a-baseline-model.json').read_bytes());plan=json.loads((src/'legacy-a-baseline-plan.json').read_bytes());k=json.loads((src/'legacy-a-baseline-knowledge.json').read_bytes());assert sha((src/'geometry.bin').read_bytes())==p['geometrySha256'];assert sha((src/'source.stl').read_bytes())==p['sourceStlSha256']
 assert m['parts']==p['preservedParts'];assert m.get('connectorAnchors',[])==p['preservedConnectorAnchors'];assert p['catalogBehaviorModelId']==p['baselineCatalogBehavior']['id']
 for target in[m,plan]:
  target.setdefault('presentation',{})['inspectionGroups']=p['inspectionGroups']
  for board in target.get('derivedParts',[]):
   if board['id']=='pcb-main':board['geometry'].update(p.get('pcbLabelOverrides',{}))
 m['provenance']['sources'].extend(copy.deepcopy(p['newSources']));m['provenance']['legacyVisualReview']={'recipe':'legacy-a-visual-recipe.json','recipeSha256':sha((src/'legacy-a-visual-recipe.json').read_bytes()),'builder':'tools/rebuild-m5-legacy-visual-review.py','builderSha256':sha(pathlib.Path(__file__).read_bytes()),'retainedNativeInputSha256':p['geometrySha256'],'rawStlFacetProofSha256':p['rawStlFacetProofSha256'],'scope':'Source/visual metadata and explicitinspection arrangement only; sourceverifiednative buffers, interactionIDs, LEDzones/knob geometry and existing guest capability retained. No newpin1/guest/hardware/GPUcertification.'};plan['legacyVisualReview']={'recipe':'legacy-a-visual-recipe.json','sourceIds':[s['id']for s in p['newSources']],'nativeGeometryPreserved':True};m['artifacts']={f.name:sha(f.read_bytes())for f in sorted(out.iterdir())if f.is_file()and f.name not in['model.json','model-plan.json']};(out/'model-plan.json').write_bytes(encoded(plan));(out/'model.json').write_bytes(encoded(m));k['sources'].extend(copy.deepcopy(p['newSources']));k['facts'].append(copy.deepcopy(p['reviewFact']));k['updatedAt']=p['updatedAt'];return k
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('id');p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--knowledge-output',type=pathlib.Path);a=p.parse_args();k=build(R/'web/platform/assets'/a.id,a.output/a.id)
 if a.knowledge_output:a.knowledge_output.mkdir(parents=True,exist_ok=True);(a.knowledge_output/(a.id+'.json')).write_bytes(encoded(k))
 print(a.id,'verifiednative inputs carried unchanged; explicit visualoverlay rebuilt')
