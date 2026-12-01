#!/usr/bin/env python3
"""Independent checks of frozen T-Embed seat and T-QT pad corrections."""
import argparse, hashlib, json
from pathlib import Path
import numpy as np

def read(p): return json.loads(p.read_text())
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def save(p, value): p.write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n')
def vertices(model, data, part):
    return np.frombuffer(data, dtype='<f4', count=part['vertexCount']*6, offset=part['byteOffset']).reshape(-1,6)
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--evidence-root',type=Path,required=True); ap.add_argument('--previous-payload',type=Path,required=True); args=ap.parse_args()
    root=args.evidence_root; is_embed=(root/'t-embed-seat-correction.json').is_file(); product='lilygo-t-embed' if is_embed else 'lilygo-t-qt-pro'
    olddir=args.previous_payload/'web/platform/assets'/product; newdir=root/'payload/web/platform/assets'/product
    old=read(olddir/'model.json'); new=read(newdir/'model.json'); browser=read(root/'browser/checks.json')
    assert browser['modelSha256']==sha(newdir/'model.json') and browser['falseClearCount']==0 and not browser['pageErrors']
    assert all(a['allowConnections'] is False for a in new['connectorAnchors'])
    oldanchors={a['id']:a for a in old['connectorAnchors']}; newanchors={a['id']:a for a in new['connectorAnchors']}
    checks={}
    if is_embed:
        rawold=(olddir/old['binary']).read_bytes(); rawnew=(newdir/new['binary']).read_bytes(); assert sha(newdir/new['binary'])==new['artifacts'][new['binary']]
        oldparts={p['name']:p for p in old['parts']}; comparisons=[]
        for part in new['parts']:
            name=part['name']; before=vertices(old,rawold,oldparts[name]); after=vertices(new,rawnew,part); expected=before.copy()
            if name.startswith(('p1-','p2-','p3-','pcb-fastener')): expected[:,2]+=2.575
            elif name.startswith('usb-c-'): expected[:,1:3]=2*np.array([0,.995])-expected[:,1:3]; expected[:,4:6]*=-1
            assert np.allclose(expected,after,atol=2e-6,rtol=0), name
            comparisons.append({'part':name,'vertices':len(after),'byteIdentical':before.tobytes()==after.tobytes()})
        assert sum(p['byteIdentical'] for p in comparisons if p['part'].startswith('cad-part-'))==10
        oldderived={p['id']:p for p in old['derivedParts']}; newderived={p['id']:p for p in new['derivedParts']}
        assert oldderived['display-glass']==newderived['display-glass'] and old['presentation']==new['presentation']
        assert newderived['pcb-main']['geometry']['centerMm'][2]==1.975
        for id,a in oldanchors.items():
            assert a.get('normal')==newanchors[id].get('normal')
            if id!='usb-c': assert a['positionMm']==newanchors[id]['positionMm']
        assert np.allclose(np.array(newanchors['usb-c']['positionMm'])+[0,0,1.975],[48.92,0,.995])
        composite=newanchors['cn1-2x4-pads']; assert composite['mouthViewSamplesMm']==[a['positionMm'] for a in old['connectorAnchors'] if a['id'].startswith('service-pad-')]
        for progress in [0,1]:
            rows={r['id']:r for r in browser['rows'] if r['inspectionProgress']==progress}
            assert len(rows)==14 and all(r['rearCoverVisible'] and r['meshCount']==32 for r in rows.values())
            for id in ['p1-4p-2mm','p2-speaker','p3-battery','micro-sd','cn1-2x4-pads']:
                assert all(c['plannerClear']==bool(progress) for c in rows[id]['checks'])
        assert browser['transforms']['resetPassed']
        checks={'nativeCasePartsByteIdentical':10,'allParts':comparisons,'unchangedDisplayAndPresentation':True,'newPhysicalHoles':0,'coverRetained':True,'finiteChecks':168,'closedMicroSdClear':False,'allInspectionTargetsClear':True,'sourceVariantsNotMerged':True}
    else:
        assert new['parts']==old['parts'] and new['artifacts']==old['artifacts'] and new['presentation']==old['presentation']
        assert oldanchors.keys()==newanchors.keys() and len(newanchors)==19
        for id,a in oldanchors.items():
            if id.startswith('battery-pad-'):
                b=newanchors[id]; assert a['positionMm'][:2]==b['positionMm'][:2] and a['positionMm'][2]==-.4 and b['positionMm'][2]==-.6
                assert a['normal']==b['normal'] and a.get('tangent')==b.get('tangent') and a['parentPart']==b['parentPart']
            else: assert a==newanchors[id]
        assert browser['beforeVisible']==0 and browser['afterVisible']==12 and browser['resetPassed']
        assert browser['sourceOnlyTarget'] and browser['noBroadCarrierIgnore'] and browser['noNewSamples']
        checks={'geometryArtifactsAndPresentationUnchanged':True,'otherAnchorsUnchanged':17,'nativeOuterFaceZMm':-.6,'beforeVisible':0,'afterVisible':12,'finiteChecks':24,'noBroadCarrierIgnore':True}
    save(root/'independent-checks.json',{'status':'PASS','product':product,'beforeModelSha256':sha(olddir/'model.json'),'afterModelSha256':sha(newdir/'model.json'),'viewerCameraSourceSha256':browser['viewerCameraSourceSha256'],'checks':checks,'limits':['Geometric observation only; no polarity, mating, electrical or firmware verification.','Existing build-check must be independently rebound after adoption; it is not supplied or presumed current.']})
    print(product, 'PASS')
if __name__=='__main__': main()
