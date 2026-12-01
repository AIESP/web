#!/usr/bin/env python3
"""Retain minimal exact M035 technical sources and original HTTP identities."""
import argparse,copy,hashlib,io,json,pathlib
from PIL import Image
from lxml import html
p=argparse.ArgumentParser();p.add_argument('--private',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
def sha(b):return hashlib.sha256(b).hexdigest()
def encoded(x):return(json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode()
def strip(body):
 if body[:4]==b'RIFF':
  chunks=[];i=12
  while i<len(body):
   tag=body[i:i+4];n=int.from_bytes(body[i+4:i+8],'little');end=i+8+n+n%2;x=bytearray(body[i:end]);assert end<=len(body)
   if tag==b'VP8X':x[8]&=~(8|4)
   if tag not in[b'EXIF',b'XMP ']:chunks.append(bytes(x))
   i=end
  content=b'WEBP'+b''.join(chunks);return b'RIFF'+len(content).to_bytes(4,'little')+content
 if body[:8]==b'\x89PNG\r\n\x1a\n':
  chunks=[];i=8
  while i<len(body):
   n=int.from_bytes(body[i:i+4],'big');tag=body[i+4:i+8];end=i+n+12;assert end<=len(body)
   if tag not in[b'tEXt',b'zTXt',b'iTXt',b'eXIf']:chunks.append(body[i:end])
   i=end
  return body[:8]+b''.join(chunks)
 if body[:2]==b'\xff\xd8':
  out=bytearray(body[:2]);i=2
  while i<len(body):
   start=i;assert body[i]==255
   while body[i]==255:i+=1
   tag=body[i];i+=1
   if tag in[0xda,0xd9]:out+=body[start:];break
   if tag in[1,*range(0xd0,0xd8)]:out+=body[start:i];continue
   end=i+int.from_bytes(body[i:i+2],'big')
   if tag not in[0xe1,0xed,0xfe]:out+=body[start:end]
   i=end
  return bytes(out)
 return body
records=[];derivatives=[]
receipts=json.loads((a.private/'acquisitions.json').read_text())['receipts']
def receipt(sid):
 r=next(x for x in receipts if x['file'].split('.')[0]==sid or x['kind']==sid);r=copy.deepcopy(r);r['archiveName']=r.pop('file');r['id']=sid;return r
def retain(sid,rec,name,b,note):
 (a.output/name).write_bytes(b);original=copy.deepcopy(rec);r={k:copy.deepcopy(v)for k,v in rec.items()if k!='httpStatus'};r.update(id=sid,title='M035 '+sid,archiveName=name,bytes=len(b),sha256=sha(b));r['notes']=json.dumps(dict(originalAcquisition=original,retainedArtifactIsDerived=sha(b)!=rec['sha256'],method=note),ensure_ascii=False)
 if name.endswith('.json'):r['mediaType']='application/json'
 records.append(r)
drec=receipt('official-docs');node=html.fromstring((a.private/'official-docs.html').read_bytes()).xpath('//h1')[0].getparent();text=' '.join(node.text_content().split());assert 'SKU:M035'in text;tables=[[[' '.join(c.text_content().split())for c in row.xpath('./th|./td')]for row in table.xpath('.//tr')]for table in node.xpath('.//table')];includes=[]
for h in node.xpath('./h2|./h3'):
 if h.text_content()=='Includes':
  n=h.getnext()
  while n is not None and n.tag not in['h2','h3']:includes+=[' '.join(x.text_content().split())for x in n.xpath('.//li')];n=n.getnext()
assert len(includes)==1
links=[dict(url=n.get('href'),title=' '.join(n.text_content().split()))for n in node.xpath('.//a[@href]')];images=[dict(url=n.get('src'),title=n.get('alt',''))for n in node.xpath('.//img[@src]')];data=dict(exactSKU='M035',title='Module13.2 GRBL',specificationAndPinTables=tables,includedResources=includes,resourceLinks=links,sourceImageLinks=images,originalAcquisition=drec,scope='Minimum technical fields only, raw HTML/footer/navigation not retained.');retain('docs',drec,'official-docs-excerpt.json',encoded(data),'Minimal technical data extraction, full HTML private only.')
shop=json.loads((a.private/'shop-product.json').read_text())['product'];assert 'M035'in[v['sku']for v in shop['variants']];assignment=dict(exactSKU='M035',title=shop['title'],variants=[dict(title=v['title'],sku=v['sku'])for v in shop['variants']],images=[dict(index=i,url=x['src'],width=x['width'],height=x['height'])for i,x in enumerate(shop['images'])]);retain('official-shop',receipt('official-shop'),'shop-image-assignment.json',encoded(assignment),'Minimum exact SKU/photo assignment, complete commerce JSON private only.')
selection=[('photo-'+str(i),'shop-photo-'+str(j),'reference-photo-'+str(i)+'.jpg')for i,j in enumerate([4,3,0,2,5,6,7,8])]+[('schematic','docs-image-8','reference-schematic.png'),('dimensions','docs-image-9','reference-dimensions.png')]
for sid,raw,name in selection:
 rec=receipt(raw);original=(a.private/rec['archiveName']).read_bytes();assert len(original)==rec['bytes']and sha(original)==rec['sha256'];clean=strip(original);im=Image.open(io.BytesIO(original)).convert('RGBA');other=Image.open(io.BytesIO(clean)).convert('RGBA');assert im.size==other.size and im.tobytes()==other.tobytes();derivatives.append(dict(sourceId=sid,sourceSha256=sha(original),retainedSha256=sha(clean),width=im.width,height=im.height,decodedRGBASha256=sha(im.tobytes()),decodedPixelsExactlyEqual=True,changedPixels=0,method='Only JPEG APP1/APP13/COM, WebP EXIF/XMP, PNG text/EXIF chunks removed; original compressed image/ICC chunks retained.'));retain(sid,rec,name,clean,'Exact product technical image with no observedunitidentifier; metadata stripped with every decodedRGBA byte equal. Fullpackage/poster/duplicateviews excluded. Bluearrows in annotatedoblique are source reference, not physicalprinting.')
for phrase in['ATmega328P-AU','DRV8825PWPR','0x70','0x71','DC35135']:assert phrase in text
review=dict(exactSKU='M035',controller='ATmega328P-AU',drivers=dict(chip='DRV8825PWPR',channels=3,bipolarStepper=True,maximumPerChannelA=1.5,microstepsMax=32),power=dict(externalInputV=[9,24],connector='DC35135 3.5x1.35mm centerpositive',schematicJackLabel='DC5.5',schematicChip='SY8205FCC',schematicRails=['VIN','SYS_P050','MCU_5V','CORE_3V3','GND'],schematicProtection='FU1 1A PTC before SYS_P050; D1 1N5819WS to MCU_5V',currentThermalAndArbitrationImplemented=False),interfaces=dict(MBusPositions=30,upperMalePosts=30,rearFemaleWells=30,ISPUnpopulatedPads=6,motorSockets=3,motorContactsPerPort=4,motorSourceFamily='XH2.54-4P',limitSocket=1,limitContacts=4,limitSignals=['END_X','END_Y','END_Z','GND'],limitsActiveLow=True,sourceISPHeaderLogicalPins=['GND','MCU_MOSI','MCU_MISO','MCU_SCK','MCU_RST','MCU_5V'],localPin1PhysicalMappingVerified=False),sourceSwitch=dict(positions=4,functions=['M0','M1','M2','ADDR'],sharedMicrostepLinesAcrossThreeDrivers=True,addressOptionsHex=['0x70','0x71'],stateBehaviorImplemented=False),schematicLogicalMotorMap=dict(pin1='AOUT1',pin2='AOUT2',pin3='BOUT1',pin4='BOUT2',sourceRef='J4/J5/J6',sourceOrderIsNotCertifiedFacePin1=True),schematicI2C=dict(levelTranslation='Q1/Q2 2N7002 between CORE_3V3 and MCU_5V',pullupsOhm=10000,hostSDA='CORE_SDA',hostSCL='CORE_SCL',schematicBusPins='M5_BUS13 CORE_SCL /14 CORE_SDA',articleMbusPinTableDisagrees='Article LEFT/RIGHT logicaltable putsSDA/SCL at17/18, includesTXD/RXD/RST differentpositions',physicalAndHostVariantMappingVerified=False),dimensions=dict(articleMm=[54.2,54.2,13.2],drawingBodyMm=[54,54,13.2],drawingWholeHeightMm=19.7,holePitchMm=44,holeDiameterMm=3.1,cornerRadiusMm=5,drawingVersusArticleConflictRetained=True),includes=includes,sourcePrivacy='Pure moduletechnicalphotos selected; stockpackage/poster and duplicategallery excluded. No observedunitcodes/QR; image metadata removed with decodedRGBA equality.',scope='Sourcefacts only, MBus logicaltable/schematic andDC3.5vsDC5.5source conflicts unresolved. No electricalsolver, driver/pulse/GRBL/AVR firmwareexecution, motor/limit/DIP/current/thermal or fit acceptance.');retain('interface-review',drec,'reference-interface-review.json',encoded(review),'Minimum own article and eye-read exactV1.1schematic/drawing/sourcephotos. Conflicts preserved; not electricalorcontact verification.')
(a.output/'source-inputs.json').write_bytes(encoded(dict(schemaVersion='1',sku='M035',sources=records,metadataDerivatives=derivatives,fullRawHTMLPrivate=True,excludedImages='Package/shop9, posters/shop1, docduplicateviews; includedproduct is onemodule, externalmotors/PSU/limitcables not listedasincluded.')));print(json.dumps(dict(sku='M035',retainedSources=len(records),imageDerivatives=len(derivatives),bytes=sum((a.output/s['archiveName']).stat().st_size for s in records))))
