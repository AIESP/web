#!/usr/bin/env python3
"""Actual raw connected housing and alpha-only correction against retained failure."""
from pathlib import Path
import json,hashlib,tarfile,io
import numpy as np,trimesh
from PIL import Image
from accessory_expansion_asset import write,sha
R=Path(__file__).resolve().parents[1];A=R/'web/platform/assets/m5stack-psu-uk-a024-d';D=R/'docs/platform/evidence/psu-display047/a024-d';m=json.loads((A/'model.json').read_text());negative=D/'rejected-v1-nameplate-and-connector/complete-rejected-inputs.tar.gz'
def housing_components(meta,binary):
 p=next(p for p in meta['parts']if p['name']=='own-xt30uf-two-mouth-housing');v=np.frombuffer(binary,dtype='<f4',offset=p['byteOffset'],count=p['vertexCount']*6).reshape(-1,6);vertices,index=np.unique(v[:,:3],axis=0,return_inverse=True);mesh=trimesh.Trimesh(vertices=vertices,faces=index.reshape(-1,3),process=False);assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>0;return len(mesh.split(only_watertight=False))
with tarfile.open(negative)as t:
 old_bytes=t.extractfile('assets/model.json').read();old=json.loads(old_bytes);old_raw=t.extractfile('assets/geometry.bin').read();old_image=np.array(Image.open(io.BytesIO(t.extractfile('assets/own-visible-black-nameplate.webp').read())).convert('RGBA'))
current=np.array(Image.open(A/'own-visible-black-nameplate.webp').convert('RGBA'));assert np.array_equal(old_image[:,:,:3],current[:,:,:3]);changed=np.any(old_image[:,:,3:]!=current[:,:,3:],axis=2);assert changed.sum()>0;bright=old_image[:,:,:3].mean(axis=2)>180;removed=(old_image[:,:,3]>200)&(current[:,:,3]<20);assert (bright&removed).sum()>0
before=housing_components(old,old_raw);after=housing_components(m,(A/'geometry.bin').read_bytes());assert (before,after)==(2,1)
assert all('historical-photo'not in p.get('sourceIds',[])for p in [*m['parts'],*m['derivedParts']]);assert m['scaleCalibration']['physicalDimensionsMm']is None and m['scaleCalibration']['leadLengthMm']is None
write(D/'final/source-feature-corrections.json',dict(modelSha256=sha(A/'model.json'),unit='displayUnits',negativeModelSha256=hashlib.sha256(old_bytes).hexdigest(),negativeArchiveSha256=sha(negative),oldHousingConnectedComponents=before,currentHousingConnectedComponents=after,visibleSourceBridgeRestored=True,everyRectifiedNameplateRgbByteUnchanged=True,alphaPixelsChanged=int(changed.sum()),occludedBrightPixelsRemoved=int((bright&removed).sum()),wholeTextureNotResized=True,currentAppearanceUsesOnlyOwnRetailerPhotos=True,physicalScaleVerified=False,guest=False,scope='Actualsourcefeaturecorrection only; no physicalplugstandard/mating/safety or1:1fitacceptance.'))
print(json.dumps(dict(modelSha256=sha(A/'model.json'),housingComponents=[before,after],nameplateRgbLiteralEqual=True,occludedBrightPixelsRemoved=int((bright&removed).sum()))))
