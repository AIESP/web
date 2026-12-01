#!/usr/bin/env python3
"""Bind supplied fresh CPU frames to a portable complete actual-loader input packet.

No rendering, networking, geometry replacement, or historical-receipt mutation.
Review is an explicit caller assertion after inspecting the supplied contact sheet.
"""
import argparse, copy, datetime, gzip, hashlib, io, json, shutil, tarfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
IDS = ['m5stack-base26-proto-k026b', 'm5stack-module-rs232f-m130']
def digest(data): return hashlib.sha256(data).hexdigest()
def sha(path): return digest(path.read_bytes())
def encode(data): return (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode()
def main():
    ap = argparse.ArgumentParser()
    for key in ['inputs', 'standard', 'detail', 'hashes', 'contact', 'output']:
        ap.add_argument('--'+key, type=Path, required=True)
    ap.add_argument('--reviewed', action='store_true', required=True)
    a = ap.parse_args(); a.output.mkdir(parents=True, exist_ok=True)
    frozen = json.loads(a.hashes.read_text()); receipt = json.loads((a.inputs/'export-receipt.json').read_text())
    assert {r['id'] for r in frozen['rows']} == set(IDS)
    packet = {}; input_rows = []; texture_ids = set()
    for id in IDS:
        original = (a.inputs/(id+'.json')).read_bytes(); scene = json.loads(original); normal = copy.deepcopy(scene); changes = []
        assert scene['id'] == id and scene['modelSha256'] == sha(ROOT/'web/platform/assets'/id/'model.json')
        assert next(r for r in receipt['models'] if r['id']==id)['modelSha256'] == scene['modelSha256']
        def normalize(node, pointer=''):
            if isinstance(node, list):
                for i, item in enumerate(node): normalize(item, pointer+'/'+str(i))
            elif isinstance(node, dict):
                for key, value in node.items():
                    p = pointer+'/'+key
                    if key in ['sourceFile', 'sourceModelFile'] and isinstance(value, str):
                        assert '/web/platform/assets/' in value, value
                        replacement = 'web/platform/assets/'+value.split('/web/platform/assets/',1)[1]
                        changes.append({'pointer':p,'originalValueSha256':digest(value.encode()),'normalizedValue':replacement})
                        node[key] = replacement
                    else: normalize(value, p)
        normalize(normal)
        # Reverse only the declared path substitutions and prove every other field/array unchanged.
        restored = copy.deepcopy(normal)
        for change in changes:
            keys = change['pointer'].split('/')[1:]; old = scene; target = restored
            for key in keys[:-1]:
                old = old[int(key)] if isinstance(old,list) else old[key]
                target = target[int(key)] if isinstance(target,list) else target[key]
            key = keys[-1]; target[key] = old[key]
        assert restored == scene
        data = encode(normal); packet[id+'.json'] = data
        for texture in scene['textures']:
            texture_ids.add(texture['id'])
            png = a.inputs/'textures'/(texture['id']+'.png')
            assert png.is_file()
            packet['textures/'+png.name] = png.read_bytes()
        input_rows.append({'id':id,'originalActualSceneSha256':digest(original),'portableActualSceneSha256':digest(data),'originalBytes':len(original),'portableBytes':len(data),'modelSha256':scene['modelSha256'],'pathNormalizations':changes,'semanticComparison':'Full recursive equality after reversing only listed path substitutions; geometry, indices, normals, UVs, all variants/matrices/visibility/material/maps and canvas commands unchanged.'})
    actual_textures = {p.stem for p in (a.inputs/'textures').glob('*.png')}
    assert actual_textures == texture_ids
    packet['export-receipt.json'] = (a.inputs/'export-receipt.json').read_bytes()
    input_manifest = {'schemaVersion':'1','normalization':'Only sourceFile/sourceModelFile paths normalized to repository-relative asset references. Renderable prepared pixels retained byte for byte.','scenes':input_rows,'files':[{'file':name,'bytes':len(data),'sha256':digest(data)} for name,data in sorted(packet.items())]}
    packet['portable-input-manifest.json'] = encode(input_manifest)
    tar_bytes = io.BytesIO()
    with tarfile.open(fileobj=tar_bytes, mode='w', format=tarfile.USTAR_FORMAT) as archive:
        for name,data in sorted(packet.items()):
            info = tarfile.TarInfo(name); info.size=len(data); info.mtime=0; info.mode=0o644; info.uid=0; info.gid=0
            archive.addfile(info, io.BytesIO(data))
    packed = gzip.compress(tar_bytes.getvalue(), compresslevel=9, mtime=0)
    (a.output/'actual-inputs.tar.gz').write_bytes(packed)
    # Validate the archive as read by an independent consumer.
    with tarfile.open(fileobj=io.BytesIO(packed), mode='r:gz') as archive:
        assert {m.name for m in archive.getmembers()} == set(packet)
        for name,data in packet.items(): assert archive.extractfile(name).read() == data
    frames=[]; rows=[]
    for row in frozen['rows']:
        folder = a.standard if row['renderSet']=='source056-fresh-standard' else a.detail
        assert row['renderSet'] in ['source056-fresh-standard','source056-fresh-detail']
        render_receipt=json.loads((folder/'render-receipt.json').read_text()); rr=next(r for r in render_receipt['models'] if r['id']==row['id'])
        assert rr['modelSha256']==row['modelSha256']==sha(ROOT/'web/platform/assets'/row['id']/'model.json')
        assert set(rr['renders'])=={f['file'] for f in row['frames']}
        for frame in row['frames']:
            p=folder/frame['file']; assert p.stat().st_size==frame['bytes'] and sha(p)==frame['sha256']
            size=list(Image.open(p).size); assert size==([400,400] if folder==a.standard else [800,800])
            dest=a.output/'frames'/p.name; dest.parent.mkdir(exist_ok=True); shutil.copyfile(p,dest)
            frames.append({**frame,'size':size,'id':row['id'],'modelSha256':row['modelSha256']})
        (a.output/(row['renderSet']+'-receipt.json')).write_bytes((folder/'render-receipt.json').read_bytes())
    assert len(frames)==28 and len({f['file'] for f in frames})==28
    shutil.copyfile(a.hashes,a.output/'original-fresh-render-hashes.json')
    shutil.copyfile(a.contact,a.output/'contact.jpg')
    for id in IDS:
        old=ROOT/'docs/platform/evidence'/id/'cpu-review.json'; legacy=json.loads(old.read_text())
        code=[]
        for name,expected in legacy['codeSha256'].items():
            assert sha(ROOT/name)==expected
            code.append({'file':name,'sha256':expected})
        rows.append({'id':id,'modelSha256':legacy['modelSha256'],'historicalCpuReceiptSha256':sha(old),'historicalCpuPolicy':'Original CPU receipt and images remain immutable historical evidence; fresh frames in this namespace supersede historical-only acceptance for current047.','codeIdentity':code,'freshFrames':sum(f['id']==id for f in frames)})
    result={'schemaVersion':'1','boundAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'currentBaseCommit':'9110fbb3614594c79d23c9ab2c6dc45d699f2946','method':'Fresh Blender Cycles CPU rendering of complete actual current047 createManufacturerModel output; supplied 26 standard 400px + 2 detail 800px, 12 samples. No rendering performed by this binding script.','inputPacket':{'file':'actual-inputs.tar.gz','sha256':digest(packed),'bytes':len(packed),'manifest':input_manifest},'models':rows,'frames':frames,'contact':{'file':'contact.jpg','sha256':sha(a.output/'contact.jpg'),'bytes':(a.output/'contact.jpg').stat().st_size},'manualReview':{'completeContactInspected':True,'observations':'Both models: front/back/side/opposite ports, original/gold/purple, expansion and readable UNKNOWN inspected. Paper/PCB/connector materials remain distinct; detached resources stay detached. No new visual blocker observed. Existing partial geometry, unknown PCB and unverified physical pin1 remain limitations.','browserWebGL':'not tested','sameViewPhotoFit':'not tested','firmwareGuest':'not tested'},'currentCPUImagesRendered':28,'currentCPUAcceptance':'Fresh current047 actual-input CPU views reviewed; historical-only limitation resolved without claiming literal comparison against unavailable legacy scene packet.'}
    (a.output/'fresh-cpu-review.json').write_bytes(encode(result))
    print(json.dumps({'frames':len(frames),'inputBytes':len(packed),'inputSha256':digest(packed),'output':str(a.output)}))
if __name__=='__main__': main()
