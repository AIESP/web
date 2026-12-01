#!/usr/bin/env python3
"""Separate T-QT native USB materials without moving geometry or port frames."""
import argparse,copy,hashlib,json,gzip,importlib.util,collections
from pathlib import Path
import numpy as np

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-model',type=Path,required=True);ap.add_argument('--source-model-sha256',default='c7bd8fda9d69e4d6021670960c46b697853cfd0b345a31c0ef989451bfaae7c7');ap.add_argument('--output',type=Path,required=True);args=ap.parse_args();assert sha(args.source_model)==args.source_model_sha256,'Use the source-bound stage01 model; re-review changed inputs before overriding its hash.';m=json.loads(args.source_model.read_text());assert m['id']=='lilygo-t-qt-pro';before=copy.deepcopy(m);assert sha(args.source_model.parent/m['binary'])==m['artifacts'][m['binary']];raw=(args.source_model.parent/m['binary']).read_bytes();raw=gzip.decompress(raw)if m.get('binaryCompression')=='gzip'else raw;a=np.frombuffer(raw,dtype='<f4').reshape(-1,6);spec=importlib.util.spec_from_file_location('embed_rebuild',Path(__file__).with_name('lilygo-rebuild-t-embed.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);buffers=[];parts=[];port=next(p for p in m['connectorAnchors']if p['id']=='usb-c');n=np.array(port['normal'],float);t=np.array(port['tangent'],float);up=np.cross(n,t);rot=np.column_stack([t,up,n]);mouth=np.array(port['positionMm']);old_usb=next(p for p in m['parts']if p['name']=='usb-c-native')
 def add(data,p):
  p=copy.deepcopy(p);p.update(byteOffset=sum(b.nbytes for b in buffers),vertexCount=len(data),boundsMm=[data[:,:3].min(0).tolist(),data[:,:3].max(0).tolist()]);buffers.append(data.astype('<f4'));parts.append(p)
 for p in m['parts']:
  if p['name']=='usb-c-native':continue
  add(a[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']].copy(),p)
 data=a[old_usb['byteOffset']//24:old_usb['byteOffset']//24+old_usb['vertexCount']].copy()
 for name,b,color in module.split_tqt_usb_materials(data):
  part={'name':name,'role':'connector','color':color,'basis':'native manufacturer cavity retained; shell/tongue/rear split by independent source face bounds','sourceFile':old_usb.get('sourceFile'),'sourceComponents':old_usb.get('sourceComponents'),'sourceIds':port['sourceIds'],'sourceCavity':{'sourceModelSha256':sha(args.source_model),'depthMm':4.0,'tongueRecessMm':.5,'sourceFaces':{'cavity':[26,27,28,29,30,31,32,33,34],'tongue':[35,36,37,38,39]},'geometryStatus':'exact source triangles unchanged'}}
  part['material']={'metalness':.8,'roughness':.32}if name=='usb-c-native'else{'metalness':0,'roughness':.7}
  add(b,part)
 m['parts']=parts;m['binary']='geometry.bin';m.pop('binaryCompression',None)
 for group in m['presentation']['inspectionGroups']:
  if'usb-c-native'in group['parts']:group['parts']+=['usb-c-tongue','usb-c-rear']
 m['limitations']+=['厂家USB原CAD已有4mm内腔和0.5mm退距舌片，原单色材质使内部难以分辨；本次保留全部原始三角面与19个锚点，仅分离金属套、舌片和后壁材质。实物插合与针序仍未验证。'];dest=args.output/'web/platform/assets/lilygo-t-qt-pro';dest.mkdir(parents=True,exist_ok=True);(dest/'geometry.bin').write_bytes(b''.join(b.tobytes()for b in buffers));m['artifacts'].pop(before['binary'],None);m['artifacts']['geometry.bin']=sha(dest/'geometry.bin');(dest/'model.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');e=args.output.parent;receipt={'id':m['id'],'status':'native-cavity-material-repair-draft','sourceModelSha256':sha(args.source_model),'modelSha256':sha(dest/'model.json'),'geometrySha256':sha(dest/'geometry.bin'),'all19PortFramesByteEquivalent':json.dumps(m['connectorAnchors'],sort_keys=True)==json.dumps(before['connectorAnchors'],sort_keys=True),'rejectedInitialInference':'A gray appearance was mistaken for a mouth-plane cap. Native source faces/rays establish a4mm cavity; the cap hypothesis and6.8mm replacement were rejected.','outerMouthMm':[8.95,3.26],'sourceCavityDepthMm':4.0,'sourceTongueRecessMm':.5,'allSourceTrianglesByteEquivalent':collections.Counter(a[i:i+3].tobytes()for i in range(0,len(a),3))==collections.Counter(b[i:i+3].tobytes()for b in buffers for i in range(0,len(b),3)),'innerGeometryBasis':'Native manufacturer CAD cavity, not inferred new dimensions','allFinite':all(np.isfinite(b).all()for b in buffers),'physicalMating':'not-tested'};(e/'tqt-usb-cavity-checks.json').write_text(json.dumps(receipt,indent=2)+'\n');print(receipt)
if __name__=='__main__':main()
