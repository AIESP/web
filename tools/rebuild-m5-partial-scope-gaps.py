#!/usr/bin/env python3
"""Offline metadata-only overlay. Retain baseline geometry/textures byte-for-byte.
This is not a new native-CAD tessellation or claim of new geometry acceptance.
"""
import argparse,copy,hashlib,json,pathlib,shutil
R=pathlib.Path(__file__).resolve().parents[1];IDS=['m5stack-joyc-u079','m5stack-unit-gps-sma-u190'];sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def build(id,src,out):
 p=json.loads((src/'model-plan.json').read_bytes());o=p['scopeMetadataOverlay'];base=json.loads((src/o['baselineModelFile']).read_bytes());assert sha(src/o['baselineModelFile'])==o['baselineModelSha256'];expected=set(base['artifacts'])|set(o.get('retainedNonManifestFiles',{}))|set(o['addedSourceFiles'])|{o['baselineModelFile'],'model.json','model-plan.json'};out.mkdir(parents=True,exist_ok=True);assert not({f.name for f in out.iterdir()if f.is_file()}-expected)
 for f,h in{**{f:h for f,h in base['artifacts'].items()if f not in['model.json','model-plan.json']},**o.get('retainedNonManifestFiles',{}),**o['addedSourceFiles'],o['baselineModelFile']:o['baselineModelSha256']}.items():
  assert sha(src/f)==h,f
  if src.resolve()!=out.resolve():shutil.copyfile(src/f,out/f)
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 m=copy.deepcopy(base);m['limitations']=p['limitations'];m['completeness']=p['completeness'];prov=m.setdefault('provenance',{});prov['scopeMetadataOverlay']={k:v for k,v in o.items()if k not in['addedSourceFiles']};prov.setdefault('sources',[]).extend(o['newOfficialSources']);m['artifacts']={f.name:sha(f)for f in sorted(out.iterdir(),key=lambda f:f.name)if f.is_file()and f.name not in(['model.json']if 'model-plan.json'in base['artifacts']else['model.json','model-plan.json'])};write(out/'model.json',m);return m
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('id',choices=IDS+['all']);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
 for id in IDS if a.id=='all'else[a.id]:m=build(id,R/'web/platform/assets'/id,a.output/id);print(id,'metadata overlay; geometry unchanged',m['artifacts'][m['binary']])
