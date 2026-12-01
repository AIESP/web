#!/usr/bin/env python3
"""Fresh original049 complete offline-byte comparator; no old receipt reused."""
import argparse,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('--entries',type=Path,required=True)
ap.add_argument('--rebuilt',type=Path,required=True)
ap.add_argument('--write',type=Path,required=True)
a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();results=[]
entries=json.loads(a.entries.read_text());assert 1<=len(entries)<=5
for entry in entries:
    source=ROOT/'web/platform/assets'/entry['id'];rebuilt=a.rebuilt/entry['id']
    names=sorted(p.name for p in source.iterdir() if p.is_file())
    assert names==sorted(p.name for p in rebuilt.iterdir() if p.is_file()),'Complete asset file set differs'
    files=[]
    for name in names:
        assert (source/name).read_bytes()==(rebuilt/name).read_bytes(),'Reconstruction differs: '+entry['id']+'/'+name
        files.append(dict(file=name,bytes=(source/name).stat().st_size,sha256=sha(source/name),byteIdentical=True))
    results.append(dict(id=entry['id'],modelSha256=sha(source/'model.json'),fileCount=len(files),files=files))
a.write.parent.mkdir(parents=True,exist_ok=True)
a.write.write_text(json.dumps(dict(schemaVersion='1',method='Separate-directory offline rebuild, complete per-SKU flat file set and every byte of every file. No source fetch, substituted geometry, browser or guest execution.',results=results),indent=2)+'\n')
print('All',sum(r['fileCount'] for r in results),'files across incremental independent offline reconstructions are byte-identical')
