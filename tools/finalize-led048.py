#!/usr/bin/env python3
"""Curate fresh actual-input CPU evidence without regenerating model assets."""
import argparse,copy,datetime,gzip,hashlib,io,json,re,shutil,subprocess,tarfile
from pathlib import Path
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-rgb-led-strip-a093','m5stack-unit-rgb-led-strip-a093-b','m5stack-unit-rgb-led-strip-a093-c']
CODE=['tools/rebuild-led048.py','tools/knowledge-led048.py','tools/validate-led048.py','tools/verify-led048.mjs','tools/render-led048-review.py','tools/finalize-led048.py','tools/export-accessory-review.mjs','tools/render-accessory-review.py','web/platform/manufacturer-model.js','web/platform/model-focus.js','web/platform/viewer-camera.js','web/platform/model-inspection.js','web/platform/shell-appearance.js','web/platform/model-binary.js','web/platform/vendor/three.module.min.js','web/platform/vendor/three.core.min.js']
def digest(b):return hashlib.sha256(b).hexdigest()
def sha(p):return digest(p.read_bytes())
def encoded(x):return(json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode()
def main():
 ap=argparse.ArgumentParser()
 for key in ['inputs','standard','detail','output']:ap.add_argument('--'+key,type=Path,required=True)
 ap.add_argument('--reviewed',action='store_true');ap.add_argument('--node-log',type=Path,required=True);a=ap.parse_args();log=a.node_log.read_text();assert all(re.search(r'\b'+k+r'\s+'+str(n)+r'\b',log)for k,n in [('tests',21),('pass',21),('fail',0)]);a.output.mkdir(parents=True,exist_ok=True);packet={};input_rows=[];code={name:sha(ROOT/name)for name in CODE};expected=set();rows=[]
 for id in IDS:
  original=(a.inputs/(id+'.json')).read_bytes();scene=json.loads(original);assert scene['id']==id;model=ROOT/'web/platform/assets'/id/'model.json';assert scene['modelSha256']==sha(model);clean=copy.deepcopy(scene);mappings={}
  def normalize(node):
   if isinstance(node,list):
    for item in node:normalize(item)
   elif isinstance(node,dict):
    for key,value in node.items():
     if key in ['sourceFile','sourceModelFile']and isinstance(value,str):
      assert '/web/platform/assets/'in value;new='web/platform/assets/'+value.split('/web/platform/assets/',1)[1];assert new not in mappings or mappings[new]==value;mappings[new]=value;node[key]=new
     else:normalize(value)
  normalize(clean);restore=copy.deepcopy(clean)
  def reverse(node):
   if isinstance(node,list):
    for item in node:reverse(item)
   elif isinstance(node,dict):
    for key,value in node.items():
     if key in ['sourceFile','sourceModelFile']and isinstance(value,str):node[key]=mappings[value]
     else:reverse(value)
  reverse(restore);assert restore==scene;data=encoded(clean);packet[id+'.json']=data
  pixels=[]
  for texture in scene['textures']:
   name=texture['id']+'.png';f=a.inputs/'textures'/name;assert f.is_file();expected.add(name);packet['textures/'+name]=f.read_bytes();image=Image.open(f).convert('RGBA');pixels.append({'id':texture['id'],'fileSha256':sha(f),'rgbaSha256':digest(image.tobytes()),'size':list(image.size)})
  input_rows.append({'id':id,'originalSceneSha256':digest(original),'portableSceneSha256':digest(data),'modelSha256':scene['modelSha256'],'normalizations':[{'normalizedPath':k,'originalPathSha256':digest(v.encode())}for k,v in sorted(mappings.items())],'allOtherFields':'Complete recursive equality after reversing path substitutions; all geometry/normals/UV/index/full matrices/visibility/material/map/canvas fields unchanged.','preparedPixels':pixels})
  frames=[]
  for kind,folder,size,count in [('standard',a.standard,400,12),('detail',a.detail,800,1)]:
   receipt=json.load(open(folder/'render-receipt.json'));r=next(r for r in receipt['models']if r['id']==id);assert r['modelSha256']==scene['modelSha256']and len(r['renders'])==count
   for name in r['renders']:
    f=folder/name;assert Image.open(f).size==(size,size);dest=a.output/'frames'/kind/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(f,dest);frames.append({'file':'frames/'+kind+'/'+name,'size':[size,size],'bytes':f.stat().st_size,'sha256':sha(f),'renderSet':kind})
  # Include the genuine shared unlit source photo, never a generated reference.
  reference=ROOT/'web/platform/assets'/id/'shop-photo-6.jpg';images=[('Official shared unlit reference',reference)]+[(Path(f['file']).stem.replace(id+'-',''),a.output/f['file'])for f in frames];W,H=960,1032;contact=Image.new('RGB',(W,H),'#30383d');draw=ImageDraw.Draw(contact)
  for i,(title,path)in enumerate(images):
   image=Image.open(path).convert('RGB');image.thumbnail((236,232));x=(i%4)*240+(240-image.width)//2;y=(i//4)*258+22+(232-image.height)//2;contact.paste(image,(x,y));draw.text(((i%4)*240+3,(i//4)*258+4),title,fill='white')
  contactpath=a.output/(id+'-contact.jpg');contact.save(contactpath,quality=92)
  rows.append({'id':id,'modelSha256':sha(model),'planSha256':sha(model.with_name('model-plan.json')),'geometrySha256':sha(model.with_name('geometry.bin')),'knowledgeSha256':sha(ROOT/'web/platform/knowledge'/str(id+'.json')),'frames':frames,'contact':{'file':contactpath.name,'sha256':sha(contactpath)},'sourceReference':{'file':'shop-photo-6.jpg','sha256':sha(reference)},'manualReview':'reviewed all frames and source reference; no new visual blocker'if a.reviewed else'pending complete contact and UNKNOWN inspection','limitations':'Bounded estimated straight pose; partial coating/PCB/contact engineering. CPU only, no browserGPU/photo-fit/guest/hardware certification.'})
 assert expected=={f.name for f in(a.inputs/'textures').glob('*.png')}
 allframes=[f for row in rows for f in row['frames']];assert len(allframes)==len({f['file']for f in allframes})==39
 for f in allframes:assert sha(a.output/f['file'])==f['sha256']and list(Image.open(a.output/f['file']).size)==f['size']
 packet['export-receipt.json']=(a.inputs/'export-receipt.json').read_bytes();input_manifest={'schemaVersion':'1','scenes':input_rows,'files':[{'file':n,'sha256':digest(b),'bytes':len(b)}for n,b in sorted(packet.items())]};packet['input-manifest.json']=encoded(input_manifest);raw=io.BytesIO()
 with tarfile.open(fileobj=raw,mode='w',format=tarfile.USTAR_FORMAT)as tar:
  seen={}
  for name,b in sorted(packet.items()):
   info=tarfile.TarInfo(name);info.size=len(b);info.mtime=0;info.mode=0o644;info.uid=info.gid=0;key=digest(b)
   if key in seen:
    assert packet[seen[key]]==b;info.type=tarfile.LNKTYPE;info.linkname=seen[key];info.size=0;tar.addfile(info)
   else:seen[key]=name;tar.addfile(info,io.BytesIO(b))
 packed=gzip.compress(raw.getvalue(),compresslevel=9,mtime=0);(a.output/'actual-inputs.tar.gz').write_bytes(packed)
 with tarfile.open(fileobj=io.BytesIO(packed),mode='r:gz')as tar:
  assert{m.name for m in tar.getmembers()}==set(packet)
  for name,b in packet.items():assert tar.extractfile(name).read()==b
 for label,folder in [('standard',a.standard),('detail',a.detail)]:shutil.copyfile(folder/'render-receipt.json',a.output/(label+'-render-receipt.json'))
 report={'schemaVersion':'1','boundAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'baseCommit':'9110fbb3614594c79d23c9ab2c6dc45d699f2946','status':'ready visual-only partial'if a.reviewed else'CPU rendered; manual review pending','actualInputPacket':{'file':'actual-inputs.tar.gz','sha256':digest(packed),'bytes':len(packed),'manifest':input_manifest},'models':rows,'codeSha256':code,'renderSettings':{'engine':'Blender Cycles CPU','blenderVersion':subprocess.check_output(['blender','--version'],text=True).splitlines()[0],'threads':2,'samples':12,'denoising':False,'standardFrames':36,'standardPixels':400,'detailFrames':3,'detailPixels':800,'allGeometryPresent':True,'focus':'Camera frames same actual first30mm FPC mesh or endpoint; full scene retained, no hidden/relocated parts. Public focus actual APIs independently verified.','lighting':'Area lamp energy scales by8*(max whole model size in metres/.08)^2 to preserve lit-white board visibility for long strip. No baked rainbow/emission on white package bodies.'},'nodeChecks':{'tests':21,'passed':21,'failed':0,'sourceLogSha256':sha(a.node_log),'command':'node --test tools/platform-manufacturer-model-test.mjs tools/platform-model-focus-test.mjs tools/platform-model-inspection-test.mjs tools/platform-model-projection-test.mjs tools/platform-model-binary-test.mjs'},'reviewScope':'Qualitative actual-loader CPU geometry/material/UNKNOWN and genuine unlit reference; not browserWebGL, 1:1-photo fit, connector metrology, or guest output.'};(a.output/'cpu-review.json').write_bytes(encoded(report));print(json.dumps({'frames':39,'inputBytes':len(packed),'inputSha256':digest(packed),'status':report['status']}))
if __name__=='__main__':main()
