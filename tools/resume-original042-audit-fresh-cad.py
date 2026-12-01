#!/usr/bin/env python3
"""Reacquire current official hardware tree metadata, never the whole CAD repo."""
import argparse,gzip,importlib.util,json,re,struct
from pathlib import Path
import os
ROOT=Path(os.environ['ESP_ACCESSORY_SOURCE_CACHE']).resolve()
spec=importlib.util.spec_from_file_location('materials',ROOT/'acquire-fresh-materials.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--session',required=True);a=p.parse_args();private=ROOT/'private-http'/a.session/'cad-audit';private.mkdir(parents=True,exist_ok=False)
 head=m.get(dict(id='official-hardware-head',title='Official M5_Hardware currentmaster metadata',url='https://api.github.com/repos/m5stack/M5_Hardware/commits/master',archiveName='head-private.json',kind='official-repository-metadata'),private);assert head['status']=='fetched',head
 commit=json.loads((private/'head-private.json').read_bytes())['sha'];tree=m.get(dict(id='official-hardware-tree',title='Complete official hardware tree at immutable current commit',url='https://api.github.com/repos/m5stack/M5_Hardware/git/trees/'+commit+'?recursive=1',archiveName='tree-original.json',kind='official-repository-tree'),private);assert tree['status']=='fetched',tree;data=json.loads((private/'tree-original.json').read_bytes());assert data.get('truncated')is False
 report=dict(status='Fresh complete tree audit, not product geometry/assembly acceptance',commit=commit,treeSha=data['sha'],entries=len(data['tree']),treeAcquisition=tree,currentHeadAcquisition={k:v for k,v in head.items()if k not in['archiveName']},products=[],licenseCandidates=[x['path']for x in data['tree']if any(t in x['path'].lower().split('/')[-1]for t in['license','licence','copying'])])
 for sku in['A091','A167','K116','M012','M124']:
  pattern=re.compile(r'(?:^|[/_ -])'+sku+r'(?:[/_ .-]|$)',re.I);paths=[x for x in data['tree']if pattern.search(x['path'])];cad=[dict(path=x['path'],gitBlobSha=x['sha'],bytes=x.get('size'))for x in paths if x['path'].lower().endswith(('.stl','.step','.stp','.3mf','.obj','.gltf','.glb','.kicad_mod','.kicad_pcb','.zip'))];report['products'].append(dict(sku=sku,matchingPaths=[x['path']for x in paths],cadCandidates=cad))
 public=ROOT/'public-source-packets'/'shared-cad-audit';public.mkdir(parents=True,exist_ok=True);raw=(private/'tree-original.json').read_bytes();compressed=gzip.compress(raw,mtime=0);(public/'official-hardware-tree.json.gz').write_bytes(compressed);m.write(public/'fresh-cad-audit.json',report);print(json.dumps(dict(commit=commit,entries=report['entries'],products=report['products'],licenses=report['licenseCandidates']),ensure_ascii=False),flush=True)
 file=ROOT/'private-http'/a.session/'K116/materials/native-bottom-shell.stl';raw=file.read_bytes();count=struct.unpack_from('<I',raw,80)[0];assert len(raw)==84+50*count;low=[float('inf')]*3;high=[float('-inf')]*3;parent=[];vertices={}
 def find(x):
  while parent[x]!=x:parent[x]=parent[parent[x]];x=parent[x]
  return x
 for tri in struct.iter_unpack('<12fH',raw[84:]):
  ids=[]
  for i in[3,6,9]:
   point=tuple(tri[i:i+3]);index=vertices.get(point)
   if index is None:index=len(parent);vertices[point]=index;parent.append(index)
   ids.append(index)
   for k,v in enumerate(point):low[k]=min(low[k],v);high[k]=max(high[k],v)
  for index in ids[1:]:parent[find(index)]=find(ids[0])
 components=len({find(i)for i in range(len(parent))});receipt=json.loads(Path(str(file)+'.receipt.json').read_bytes());m.write(ROOT/'public-source-packets'/'K116'/'native-source-geometry-audit.json',dict(sourceId='manufacturer-cad',sourceSha256=receipt['sha256'],sourceCommit=receipt['commit'],sourceRepoPath=receipt['repoPath'],triangles=count,vertexConnectedComponents=components,boundsSourceUnits=[low,high],sizeSourceUnits=[high[i]-low[i]for i in range(3)],unit='STL has no intrinsic unit; mm agreement must be confirmed independently by fresh own54mm drawing.',sourceTransform=dict(matrixRows=[[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],scaled=False),scope='Complete original mesh audit, not whole-product assembly. Nativecomponent is bottomfloor/cornerposts; drawing/photographs must identify missing sidepanels/PCB/connector.',license='Pending actual applicable license inspection; no projectMIT relicensing.'));print('K116 native',count,components,low,high,flush=True)
if __name__=='__main__':main()
