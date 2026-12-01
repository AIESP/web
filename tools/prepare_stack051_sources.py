#!/usr/bin/env python3
"""Create minimal technical inputs from actual private HTTP acquisitions.

Metadata removal preserves decoded pixels; package/user photos and entire HTML
are never copied. Receipts identify original bytes separately from derivatives.
"""
import argparse, copy, hashlib, io, json, pathlib, re, struct
from PIL import Image
from lxml import html

P=argparse.ArgumentParser();P.add_argument('--input',type=pathlib.Path,required=True);P.add_argument('--output',type=pathlib.Path,required=True);args=P.parse_args()
ROOT=args.input
def sha(b):return hashlib.sha256(b).hexdigest()
def write(p,data):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def strip_jpeg(b):
    assert b[:2]==b'\xff\xd8';out=bytearray(b[:2]);i=2
    while i<len(b):
        start=i;assert b[i]==255
        while b[i]==255:i+=1
        marker=b[i];i+=1
        if marker in [0xDA,0xD9]:out+=b[start:];break
        if marker in [0x01,*range(0xD0,0xD8)]:out+=b[start:i];continue
        length=int.from_bytes(b[i:i+2],'big');end=i+length;assert end<=len(b)
        if marker not in [0xE1,0xED,0xFE]:out+=b[start:end]
        i=end
    return bytes(out)
def strip_webp(b):
    assert b[:4]==b'RIFF'and b[8:12]==b'WEBP';chunks=[];i=12
    while i<len(b):
        tag=b[i:i+4];length=int.from_bytes(b[i+4:i+8],'little');end=i+8+length+(length%2);chunk=bytearray(b[i:end]);assert end<=len(b)
        if tag==b'VP8X':chunk[8]&=~(0x08|0x04)
        if tag not in [b'EXIF',b'XMP ']:chunks.append(bytes(chunk))
        i=end
    body=b'WEBP'+b''.join(chunks);return b'RIFF'+len(body).to_bytes(4,'little')+body

selection={
 'M002':[
   ('photo-0','shop-photo-0','reference-photo-0.jpg'),
   ('photo-1','shop-photo-2','reference-photo-1.jpg'),
   ('dimensions','doc-resource-0','reference-dimensions.pdf')],
 'K012-C-V12':[
   ('photo-0','shop-photo-0','reference-photo-0.jpg'),
   ('photo-1','shop-photo-4','reference-photo-1.jpg'),
   ('photo-2','shop-photo-5','reference-photo-2.jpg'),
   ('photo-3','shop-photo-6','reference-photo-3.jpg'),
   ('photo-4','shop-photo-2','reference-photo-4.jpg'),
   ('photo-5','shop-photo-3','reference-photo-5.jpg'),
   ('photo-6','shop-photo-7','reference-photo-6.jpg'),
   ('photo-7','shop-photo-1','reference-photo-7.jpg'),
   ('schematic-main','doc-image-18','reference-schematic-main.webp'),
   ('schematic-can','doc-image-19','reference-schematic-can.webp'),
   ('schematic-rs232','doc-image-20','reference-schematic-rs232.webp'),
   ('schematic-rs485','doc-image-21','reference-schematic-rs485.webp'),
   ('dimensions','doc-image-26','reference-dimensions.jpg')]
}
for sku,selected in selection.items():
    out=args.output/sku;out.mkdir(parents=True,exist_ok=True);records=[];derivatives=[]
    def retain(sid,origin,name,body,note):
        (out/name).write_bytes(body);rec=copy.deepcopy(origin);rec.update(id=sid,title=sku+' '+sid,archiveName=name,bytes=len(body),sha256=sha(body));rec.pop('httpStatus',None)
        original=copy.deepcopy(origin);rec['notes']=json.dumps({'originalAcquisition':original,'retainedArtifactIsDerived':body!=((ROOT/'private'/sku/origin['archiveName']).read_bytes()if origin.get('archiveName')and(ROOT/'private'/sku/origin['archiveName']).exists()else b''),'method':note},ensure_ascii=False)
        if name.endswith('.json'):rec['mediaType']='application/json'
        records.append(rec);return rec
    private=ROOT/'private'/sku
    doc_receipt=json.loads((private/'official-docs.receipt.json').read_text());node=html.fromstring((private/'official-docs.html').read_bytes()).xpath('//h1')[0].getparent()
    tables=[[[' '.join(c.text_content().split())for c in row.xpath('./th|./td')]for row in t.xpath('.//tr')]for t in node.xpath('.//table')]
    # Includes and exact numeric tables only; paraphrase identity separately.
    include=[]
    for heading in node.xpath('./h2|./h3'):
        if 'Includes' in heading.text_content():
            current=heading.getnext()
            while current is not None and current.tag not in ['h2','h3']:
                include.extend(' '.join(x.text_content().split())for x in current.xpath('.//li'));current=current.getnext()
    parsed=json.loads((ROOT/'safe'/sku/'official-docs-excerpt.json').read_text())
    facts={'exactSKU':sku,'title':node.xpath('./h1')[0].text_content(),'specificationAndPinTables':tables,'includedResources':include,'resourceLinks':parsed['article']['links'],'sourceImageLinks':parsed['article']['images'],'scope':'Minimal technical fields. Original rawHTML acquisition identity below; no footer/navigation or full article reproduction.','originalAcquisition':doc_receipt}
    retain('official-docs',doc_receipt,'official-docs-excerpt.json',(json.dumps(facts,ensure_ascii=False,indent=2)+'\n').encode(),'Independent minimal technical excerpt; original rawHTML private only.')
    shop_receipt=json.loads((private/'official-shop.receipt.json').read_text());assignment=json.loads((ROOT/'safe'/sku/'shop-image-assignment.json').read_text())
    retain('official-shop',shop_receipt,'shop-image-assignment.json',(json.dumps(assignment,ensure_ascii=False,indent=2)+'\n').encode(),'Minimal exact SKU/variant/photo assignment; complete storeJSON private only.')
    for sid,rawid,name in selected:
        origin=json.loads((private/(rawid+'.receipt.json')).read_text());body=(private/origin['archiveName']).read_bytes();assert len(body)==origin['bytes']and sha(body)==origin['sha256']
        clean=strip_jpeg(body)if body[:2]==b'\xff\xd8'else strip_webp(body)if body[:4]==b'RIFF'else body
        if name.endswith(('.jpg','.webp')):
            a=Image.open(io.BytesIO(body)).convert('RGBA');b=Image.open(io.BytesIO(clean)).convert('RGBA');assert a.size==b.size and a.tobytes()==b.tobytes()
            derivatives.append({'sourceId':sid,'method':'Remove EXIF/XMP/Photoshop/COM metadata segments only, without pixel re-encoding. ICC image profile retained.','sourceSha256':sha(body),'retainedSha256':sha(clean),'width':a.width,'height':a.height,'decodedRgbaSha256':sha(a.tobytes()),'decodedPixelsExactlyEqual':True,'changedPixels':0})
        retain(sid,origin,name,clean,'Original image pixels or PDF; image metadata minimized losslessly, decodedRGBA identity checked. Package photos excluded.')
    write(out/'source-inputs.json',{'schemaVersion':'1','sku':sku,'sources':records,'metadataDerivatives':derivatives,'fullRawHTMLPrivate':True,'excludedImages':'Package, duplicateposter, unrelated application photos, and source gallery thumbnails are not retained.'})
    print(json.dumps({'sku':sku,'sourceCount':len(records),'pixelDerivatives':len(derivatives),'bytes':sum((out/s['archiveName']).stat().st_size for s in records)}))
