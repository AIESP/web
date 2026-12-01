#!/usr/bin/env python3
"""Retain byte-complete old M149 asset overlays without duplicating shared sources."""
import argparse,hashlib,json,pathlib,shutil
p=argparse.ArgumentParser()
p.add_argument('--stage',choices=['3','6'],required=True)
p.add_argument('--original',type=pathlib.Path,required=True)
a=p.parse_args()
R=pathlib.Path(__file__).resolve().parents[1];ID='m5stack-module-lora1262-m149'
E=R/'docs/platform/evidence'/ID/('negative-stage'+a.stage)
asset=R/'web/platform/assets'/ID
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
rows=[]
for old in sorted(a.original.iterdir()):
    assert old.is_file()
    current=asset/old.name
    if current.is_file() and current.read_bytes()==old.read_bytes():
        target=current
    elif (E/old.name).is_file() and (E/old.name).read_bytes()==old.read_bytes():
        target=E/old.name
    else:
        target=E/'overrides'/old.name;target.parent.mkdir(exist_ok=True)
        shutil.copyfile(old,target)
    assert target.read_bytes()==old.read_bytes()
    rows.append(dict(file=old.name,bytes=old.stat().st_size,sha256=sha(old),resolveFromRepository=str(target.relative_to(R))))
oldmeta=json.loads((a.original/'model.json').read_text())
for name,digest in oldmeta['artifacts'].items():
    assert next(r for r in rows if r['file']==name)['sha256']==digest
assert sha(E/'model.json')==sha(a.original/'model.json')
assert sha(E/'producer.py')==oldmeta['provenance']['reproducer']['sha256']
record=dict(stage=int(a.stage),modelSha256=sha(E/'model.json'),completeOriginalAssetFileCount=len(rows),
            allOriginalFilesByteEqual=True,allModelArtifactsClosed=True,files=rows,
            producerSha256=sha(E/'producer.py'),verifierSha256=sha(E/'verify.mjs'),
            helperBindings=oldmeta['provenance']['reproducer'],
            reconstruct='Copy each files[].resolveFromRepository to a fresh directory under files[].file, verify SHA256/bytes, then invoke the retained verifier/producer with original repository helpers. This is rejected input, not an accepted model.',accepted=False)
(E/'artifact-closure.json').write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps({k:record[k] for k in ['stage','modelSha256','completeOriginalAssetFileCount','allOriginalFilesByteEqual']}))
