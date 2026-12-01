#!/usr/bin/env python3
"""Package the complete actual A179 scene with preparedPNG; no render substitution."""
import argparse,pathlib,json,shutil,hashlib,io,tarfile,gzip
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-base-dual16340-a179';p=argparse.ArgumentParser();p.add_argument('--scene',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();assert not a.output.exists();d=a.output.parent/(a.output.name+'.contents');d.mkdir();s=d/'input';s.mkdir();j=json.loads((a.scene/(ID+'.json')).read_text());assert len(j['geometry'])==94 and len(j['textures'])==7
normalized=[]
def clean(v):
 if isinstance(v,dict):return{k:clean(x)for k,x in v.items()}
 if isinstance(v,list):return[clean(x)for x in v]
 if isinstance(v,str)and v.startswith('/workspace/'):
  normalized.append(v);return pathlib.Path(v).name
 return v
j=clean(j);(s/(ID+'.json')).write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n');(s/'textures').mkdir()
for t in j['textures']:shutil.copyfile(a.scene/'textures'/(t['id']+'.png'),s/'textures'/(t['id']+'.png'))
for n in['render-accessory-review.py','render-a179-dual16340-detail-20261130.py']:shutil.copyfile(R/'tools'/n,d/n)
files=[dict(file=str(f.relative_to(d)),bytes=f.stat().st_size,sha256=hashlib.sha256(f.read_bytes()).hexdigest())for f in sorted(d.rglob('*'))if f.is_file()];(d/'input-manifest.json').write_text(json.dumps(dict(modelSha256=j['modelSha256'],completeScene=True,meshes=94,preparedPng=7,informationalAbsolutePathsNormalized=len(normalized),geometryUvMaterialAndWorldMatricesUnchanged=True,files=files),indent=2)+'\n');b=io.BytesIO()
with tarfile.open(fileobj=b,mode='w')as tf:
 for f in sorted(d.rglob('*')):
  if f.is_file():q=tf.gettarinfo(str(f),str(f.relative_to(d)));q.uid=q.gid=0;q.uname=q.gname='';q.mtime=0;tf.addfile(q,io.BytesIO(f.read_bytes()))
stream=io.BytesIO()
with gzip.GzipFile(fileobj=stream,mode='wb',filename='',mtime=0,compresslevel=9)as f:f.write(b.getvalue())
z=stream.getvalue();a.output.write_bytes(z);print(json.dumps(dict(modelSha256=j['modelSha256'],archiveBytes=len(z),archiveSha256=hashlib.sha256(z).hexdigest(),inputFiles=len(files),completeSceneMeshes=94,preparedPng=7)))
