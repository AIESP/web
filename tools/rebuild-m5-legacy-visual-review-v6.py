#!/usr/bin/env python3
"""Version6: own source-visible metal faces, retained generated-paper translations and source-specific connector roofs; explicit visualoverlay, optional sourcebounded derived geometry/textures, immutable nativebuffers.
This does not re-tessellate STL or reinterpret component order. The separate global raw-STL
face proof establishes the retained native input's identity. Existing guest models stay catalog-owned.
"""
import argparse,copy,hashlib,json,pathlib,shutil,struct
R=pathlib.Path(__file__).resolve().parents[1];sha=lambda b:hashlib.sha256(b).hexdigest()
def encoded(d):return(json.dumps(d,ensure_ascii=False,indent=2)+'\n').encode()
def build(src,out):
 p=json.loads((src/'legacy-a-visual-recipe.json').read_bytes());out.mkdir(parents=True,exist_ok=True);assert not list(out.iterdir()),'Use empty output'
 for file,h in p['immutableInputs'].items():
  b=(src/file).read_bytes();assert sha(b)==h,('Changed frozen native/source input',file);(out/file).write_bytes(b)
 shutil.copyfile(src/'legacy-a-visual-recipe.json',out/'legacy-a-visual-recipe.json');m=json.loads((src/'legacy-a-baseline-model.json').read_bytes());plan=json.loads((src/'legacy-a-baseline-plan.json').read_bytes());k=json.loads((src/'legacy-a-baseline-knowledge.json').read_bytes());assert sha((src/p.get('nativeBufferInput','geometry.bin')).read_bytes())==p.get('baselineGeometrySha256',p['geometrySha256']);assert sha((src/'source.stl').read_bytes())==p['sourceStlSha256']
 assert m['parts']==p['preservedParts'];assert m.get('connectorAnchors',[])==p['preservedConnectorAnchors'];assert p['catalogBehaviorModelId']==p['baselineCatalogBehavior']['id']
 binary=bytearray((src/p.get('nativeBufferInput','geometry.bin')).read_bytes())
 for change in p.get('generatedPartTranslations',[]):
  part=next(q for q in m['parts']if q['name']==change['id']);assert part.get('sourceComponent')is None,'Nevertranslate manufacturerCADranges'
  for v in range(part['vertexCount']):
   for axis,delta in enumerate(change['translationMm']):
    at=part['byteOffset']+v*24+axis*4;struct.pack_into('<f',binary,at,struct.unpack_from('<f',binary,at)[0]+delta)
  for bound in part['boundsMm']:
   for axis,delta in enumerate(change['translationMm']):bound[axis]+=delta
  if part.get('texture',{}).get('projection')=='xy':part['texture']['boundsMm']=[v+change['translationMm'][i%2]for i,v in enumerate(part['texture']['boundsMm'])]
  for surface in plan.get('surfaces',[]):
   if surface['name']==part['name']:
    surface['positionMm']=[v+d for v,d in zip(surface['positionMm'],change['translationMm'])]
    if surface.get('texture',{}).get('projection')=='xy':surface['texture']['boundsMm']=[v+change['translationMm'][i%2]for i,v in enumerate(surface['texture']['boundsMm'])]
 assert sha(binary)==p['geometrySha256'];(out/'geometry.bin').write_bytes(binary)

 for target in[m,plan]:
  target.setdefault('presentation',{})['inspectionGroups']=p['inspectionGroups']
  for board in target.get('derivedParts',[]):
   if board['id']=='pcb-main':board['geometry'].update(p.get('pcbLabelOverrides',{}))

 for target in[m,plan]:
  for override in p.get('derivedOverrides',[]):
   assert set(override)<=set(['id','geometry','notes','sourceIds','color','material','housingVariant']),'Visualoverridekeys only'
   d=next(d for d in target['derivedParts']if d['id']==override['id'])
   if 'housingVariant'in override:assert d['kind']=='connector-visual'and d['connectorType']=='HY2.0-4P'and override['housingVariant']=='open-roof'
   for key,value in override.items():
    if key=='geometry':d['geometry'].update(copy.deepcopy(value))
    elif key!='id':d[key]=copy.deepcopy(value)
  target.setdefault('derivedParts',[]).extend(copy.deepcopy(p.get('additionalDerivedParts',[])))
 transforms=[]
 for t in p.get('generatedTextures',[]):
  import cv2,numpy as np
  from PIL import Image
  source=np.asarray(Image.open(src/t['sourceFile']).convert('RGBA'));width,height=t['outputPixels'];H=cv2.getPerspectiveTransform(np.asarray(t['quadPixels'],np.float32),np.asarray([[0,0],[width-1,0],[width-1,height-1],[0,height-1]],np.float32));output=cv2.warpPerspective(source,H,(width,height),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0));Image.fromarray(output).save(out/t['file'],lossless=True);transforms.append({**t,'sourceSha256':sha((src/t['sourceFile']).read_bytes()),'homographySourcePixelsToOutputPixels':H.tolist()})
 m['provenance']['sources'].extend(copy.deepcopy(p['newSources']));m['provenance']['legacyVisualReview']={'recipe':'legacy-a-visual-recipe.json','recipeSha256':sha((src/'legacy-a-visual-recipe.json').read_bytes()),'builder':'tools/rebuild-m5-legacy-visual-review-v6.py','builderSha256':sha(pathlib.Path(__file__).read_bytes()),'retainedNativeInputSha256':p.get('baselineGeometrySha256',p['geometrySha256']),'generatedPartTranslations':p.get('generatedPartTranslations',[]),'rawStlFacetProofSha256':p['rawStlFacetProofSha256'],'derivedOverrides':[d['id']for d in p.get('derivedOverrides',[])],'additionalDerivedParts':[d['id']for d in p.get('additionalDerivedParts',[])],'generatedTextures':transforms,'scope':'Source/visual metadata and explicitinspection arrangement only; sourceverifiednative buffers, interactionIDs, LEDzones/knob geometry and existing guest capability retained. No newpin1/guest/hardware/GPUcertification.'};plan['legacyVisualReview']={'recipe':'legacy-a-visual-recipe.json','sourceIds':[s['id']for s in p['newSources']],'nativeGeometryPreserved':True};m['artifacts']={f.name:sha(f.read_bytes())for f in sorted(out.iterdir())if f.is_file()and f.name not in['model.json','model-plan.json']};(out/'model-plan.json').write_bytes(encoded(plan));(out/'model.json').write_bytes(encoded(m));k['sources'].extend(copy.deepcopy(p['newSources']));k['facts'].append(copy.deepcopy(p['reviewFact']));k['updatedAt']=p['updatedAt'];return k
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('id');p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--knowledge-output',type=pathlib.Path);a=p.parse_args();k=build(R/'web/platform/assets'/a.id,a.output/a.id)
 if a.knowledge_output:a.knowledge_output.mkdir(parents=True,exist_ok=True);(a.knowledge_output/(a.id+'.json')).write_bytes(encoded(k))
 print(a.id,'verifiednative inputs carried unchanged; explicit visualoverlay rebuilt')
