#!/usr/bin/env python3
"""Retain fresh CPU frames and a complete portable scene/texture input packet."""
import argparse, gzip, hashlib, io, json, pathlib, platform, shutil, subprocess, tarfile
from PIL import Image, ImageDraw, ImageOps

R=pathlib.Path(__file__).resolve().parents[1]
sha=lambda b:hashlib.sha256(b).hexdigest()
def encoded(value):return (json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
def pack(files):
    stream=io.BytesIO()
    with tarfile.open(fileobj=stream,mode='w',format=tarfile.PAX_FORMAT) as archive:
        for name,data in sorted(files.items()):
            info=tarfile.TarInfo(name);info.size=len(data);info.mode=0o644;info.mtime=0
            archive.addfile(info,io.BytesIO(data))
    return gzip.compress(stream.getvalue(),compresslevel=6,mtime=0)

def main():
    p=argparse.ArgumentParser();p.add_argument('--input',type=pathlib.Path,required=True);p.add_argument('--renders',type=pathlib.Path,required=True);a=p.parse_args()
    receipt=json.loads((a.renders/'render-receipt.json').read_bytes())
    for item in receipt['models']:
        id=item['id'];D=R/'docs/platform/evidence'/id/'head-visible-face-correction';A=R/'web/platform/assets'/id
        model=(A/'model.json').read_bytes();assert sha(model)==item['modelSha256']
        actual=(a.input/(id+'.json')).read_bytes();scene=json.loads(actual);assert scene['modelSha256']==sha(model)
        files={'render.py':(R/'tools/render-m5-visible-head-correction.py').read_bytes()}
        for texture in scene['textures']:
            filename='textures/'+texture['id']+'.png'
            textureBytes=(a.input/filename).read_bytes();files[filename]=textureBytes
            if 'sourceFile' in texture:
                original=pathlib.Path(texture.pop('sourceFile'))
                texture['originalSourceBasename']=original.name
                texture['originalSourceSha256']=sha(original.read_bytes())
            texture['preparedTextureFile']=filename
            texture['preparedTextureSha256']=sha(textureBytes)
        normalized=encoded(scene);files[id+'.json']=normalized
        packetManifest={'schemaVersion':'1','id':id,'originalActualExportSha256':sha(actual),'portableSceneSha256':sha(normalized),'normalization':'Only absolute texture source filenames replaced with basename and source hash. Mesh vertices, normals, UVs, indices, poses, visibility, materials, image mapping and prepared texture pixels unchanged. Renderer reads prepared PNG by texture id.','command':['blender','--background','--threads','2','--python','render.py','--','--input','.','--output','replayed','--size','512','--samples','12','--views','original-back,gold-back,purple-back,expanded-back,head-original-back,head-gold-back,head-purple-back'],'files':[{'file':name,'bytes':len(data),'sha256':sha(data)}for name,data in sorted(files.items())]}
        files['input-manifest.json']=encoded(packetManifest)
        packet=pack(files);(D/'cpu-input.tar.gz').write_bytes(packet)
        frames=[]
        contact=Image.new('RGB',(1440,720),'#242d32');draw=ImageDraw.Draw(contact)
        images=[('own-source',(D/'own-source-head-detail.png').read_bytes())]
        for filename in item['renders']:
            data=(a.renders/filename).read_bytes();short=filename.removeprefix(id+'-');(D/short).write_bytes(data)
            frames.append({'file':short,'bytes':len(data),'sha256':sha(data),'view':short.removesuffix('.png')});images.append((short,data))
        for i,(name,data) in enumerate(images):
            image=ImageOps.contain(Image.open(io.BytesIO(data)).convert('RGB'),(354,330));x=i%4*360;y=i//4*360
            contact.paste(image,(x+(360-image.width)//2,y+27));draw.text((x+5,y+5),name,fill='white')
        contact.save(D/'source-cpu-contact.jpg',quality=94)
        result={'schemaVersion':'1','id':id,'status':'fresh-cpu-visual-review','modelSha256':sha(model),'sourceHeadFitSha256':sha((D/'source-head-fit.json').read_bytes()),'rendererSha256':sha(files['render.py']),'actualSceneSha256':sha(actual),'portableSceneSha256':sha(normalized),'portableInputArchive':{'file':'cpu-input.tar.gz','bytes':len(packet),'sha256':sha(packet)},'frames':frames,'imagePixels':[512,512],'samples':12,'threads':2,'blender':subprocess.check_output(['blender','--version'],text=True).splitlines()[0],'preparedCanvasFont':'DejaVuSansMono-Bold; prepared pixels retained, no font dependency during replay.','contactSha256':sha((D/'source-cpu-contact.jpg').read_bytes()),'manualReview':'Own-source enlarged metal faces and all seven current rendered views reviewed. Source appearance retained across shell materials; cap support and inspection movement checked independently in actual production scene.','scope':'Affected rear/close/expanded views only. Independent Cycles CPU shading/transparency differs from WebGL. No new target credit, drive-standard/recess metrology, electrical, guest, hardware fit or GPU acceptance.'}
        (D/'cpu-review.json').write_bytes(encoded(result))
        print(id,len(frames),'fresh CPU frames; complete portable inputs',len(packet))

if __name__=='__main__':main()
