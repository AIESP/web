#!/usr/bin/env python3
"""Pin current central renderer/catalog/model metadata for read-only runtime audit."""
import argparse,datetime,hashlib,json,shutil,subprocess
from pathlib import Path,PurePosixPath
from urllib.parse import urlsplit
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def model_path(url):
 path=urlsplit(url).path.removeprefix('./');p=PurePosixPath(path);assert not p.is_absolute()and'..'not in p.parts;return str(p)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--target-list',type=Path,required=True);ap.add_argument('--snapshot-root',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();platform=a.source_root/'web/platform';targets=json.loads(a.target_list.read_text());assert len(targets)==407 and len({p['id']for p in targets})==407;catalog=json.loads((platform/'catalog/products.json').read_text());products={p['id']:p for p in catalog['items']};source_files=list(platform.glob('*.js'))+list((platform/'vendor').glob('*.js'))+[platform/'catalog/products.json'];models={};rows=[]
 for t in targets:
  p=products[t['id']];url=p['model']['url'];path=model_path(url);rows.append({'id':p['id'],'modelUrl':url,'listedOriginalModelUrl':t.get('modelUrl'),'modelStatus':p['model'].get('status'),'catalogInterfaces':len(p.get('interfaces',[]))})
  if path in models:continue
  source=platform/path;metadata=json.loads(source.read_text());source_files.append(source);affected=[q['id']for q in catalog['items']if q.get('model',{}).get('url')and model_path(q['model']['url'])==path];models[path]={'modelUrl':url,'modelId':metadata.get('id'),'modelSha256':sha(source),'unit':metadata.get('unit'),'method':metadata.get('method'),'binary':metadata.get('binary'),'binaryCompression':metadata.get('binaryCompression'),'declaredGeometrySha256':metadata.get('artifacts',{}).get(metadata.get('binary')),'affectedCatalogIds':affected,'limitationCount':len(metadata.get('limitations',[])),'unrepresentedOrEstimatedPartLimits':[s for s in metadata.get('limitations',[])if any(token in s.lower()for token in ['missing','omitted','unmodeled','not represented','not rendered','unknown','estimated','not included','unverified','未知','省略','未呈现','未绘制','未校准','未验证','估算'])]}
 copied=[]
 for source in sorted(set(source_files)):
  relative=source.relative_to(a.source_root);destination=a.snapshot_root/relative;destination.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,destination);assert sha(destination)==sha(source);copied.append({'path':str(relative),'sha256':sha(source),'bytes':source.stat().st_size})
 git=lambda *args:subprocess.run(['git','-C',str(a.source_root),*args],check=True,stdout=subprocess.PIPE).stdout.decode().strip()
 write(a.output/'targets.json',rows);write(a.output/'snapshot-receipt.json',{'targetCount':407,'uniqueModelUrls':len(models),'capturedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'centralGitHead':git('rev-parse','HEAD'),'centralDirtyPlatformJsPaths':git('status','--porcelain','--','web/platform/*.js'),'catalogSha256':sha(platform/'catalog/products.json'),'copiedFiles':copied,'geometryTransportFilesCopied':False,'geometryGuard':'Actual runtime fetch hashes compressed geometry and compares the frozen metadata digest; source assets are served read-only from central.','scope':'Factory/render/binding inventory only, not port calibration, complete source reconstruction, firmware, mating or published release acceptance.'});write(a.output/'model-reference-impact.json',{'models':models,'everyAffectedCatalogIdIncluded':True,'limitsAreInheritedFromCurrentFrozenMetadata':True});print(json.dumps({'targets':407,'uniqueModelUrls':len(models),'snapshotFiles':len(copied),'bytes':sum(f['bytes']for f in copied)}))
if __name__=='__main__':main()
