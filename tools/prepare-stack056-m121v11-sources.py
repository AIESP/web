#!/usr/bin/env python3
"""Retain minimal exact M121-V11 technical sources and original HTTP identities."""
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
receipts=json.loads((a.private/'acquisitions.json').read_text())['receipts']+json.loads((a.private/'follow-up-acquisitions.json').read_text())['receipts']
def receipt(sid):
 r=next(x for x in reversed(receipts)if x.get('status')=='fetched'and(x.get('file','').split('.')[0]==sid or x.get('kind')==sid));r=copy.deepcopy(r);r['archiveName']=r.pop('file');r['id']=sid;return r

def retain(sid,rec,name,b,note):
 (a.output/name).write_bytes(b);original=copy.deepcopy(rec);r={k:copy.deepcopy(v)for k,v in rec.items()if k in['url','resolvedUrl','status','fetchedAt','mediaType']};r.update(id=sid,title='M121-V11 '+sid,archiveName=name,bytes=len(b),sha256=sha(b));r['url']=rec.get('requestUrl',rec['url']);r['notes']=json.dumps(dict(originalAcquisition=original,retainedArtifactIsDerived=sha(b)!=rec['sha256'],method=note),ensure_ascii=False)
 if name.endswith('.json'):r['mediaType']='application/json'
 records.append(r)
drec=receipt('official-docs');node=html.fromstring((a.private/'official-docs.html').read_bytes()).xpath('//h1')[0].getparent();text=' '.join(node.text_content().split());assert 'SKU:M121-V11'in text;tables=[[[' '.join(c.text_content().split())for c in row.xpath('./th|./td')]for row in table.xpath('.//tr')]for table in node.xpath('.//table')];includes=[]
for h in node.xpath('./h2|./h3'):
 if h.text_content()=='Includes':
  n=h.getnext()
  while n is not None and n.tag not in['h2','h3']:includes+=[' '.join(x.text_content().split())for x in n.xpath('.//li')];n=n.getnext()
assert len(includes)==4
links=[dict(url=n.get('href'),title=' '.join(n.text_content().split()))for n in node.xpath('.//a[@href]')];images=[dict(url=n.get('src'),title=n.get('alt',''))for n in node.xpath('.//img[@src]')];data=dict(exactSKU='M121-V11',title='Module13.2 4Relay v1.1',specificationAndPinTables=tables,includedResources=includes,resourceLinks=links,sourceImageLinks=images,originalAcquisition=drec,scope='Minimum technical fields only, raw HTML/footer/navigation not retained.');retain('docs',drec,'official-docs-excerpt.json',encoded(data),'Minimal technical data extraction, full HTML private only.')
shop=json.loads((a.private/'shop-product.json').read_text())['product'];assert 'M121-V11'in[v['sku']for v in shop['variants']];assignment=dict(exactSKU='M121-V11',title=shop['title'],variants=[dict(title=v['title'],sku=v['sku'])for v in shop['variants']],images=[dict(index=i,url=x['src'],width=x['width'],height=x['height'])for i,x in enumerate(shop['images'])]);retain('official-shop',receipt('official-shop'),'shop-image-assignment.json',encoded(assignment),'Minimum exact SKU/photo assignment, complete commerce JSON private only.')
selection=[('photo-'+str(i),'shop-photo-'+str(j),'reference-photo-'+str(i)+'.webp')for i,j in enumerate([8,9,0,3,4,5,6,7])]+[('schematic','docs-image-9','reference-schematic.png'),('dimensions','docs-image-10','reference-dimensions.jpg'),('protocol','docs-image-11','reference-protocol.png')]
for sid,raw,name in selection:
 rec=receipt(raw);original=(a.private/rec['archiveName']).read_bytes();assert len(original)==rec['bytes']and sha(original)==rec['sha256'];clean=strip(original);im=Image.open(io.BytesIO(original)).convert('RGBA');other=Image.open(io.BytesIO(clean)).convert('RGBA');assert im.size==other.size and im.tobytes()==other.tobytes();derivatives.append(dict(sourceId=sid,sourceSha256=sha(original),retainedSha256=sha(clean),width=im.width,height=im.height,decodedRGBASha256=sha(im.tobytes()),decodedPixelsExactlyEqual=True,changedPixels=0,method='Only JPEG APP1/APP13/COM, WebP EXIF/XMP, PNG text/EXIF chunks removed; original compressed image/ICC chunks retained.'));retain(sid,rec,name,clean,'Exact product technical image with no observedunitidentifier; metadata stripped with every decodedRGBA byte equal. Fullpackage/poster/duplicateviews excluded. Bluearrows in annotatedoblique are source reference, not physicalprinting.')
rec=receipt('shop-photo-1');body=(a.private/rec['archiveName']).read_bytes();assert sha(body)==rec['sha256'];source=Image.open(io.BytesIO(body)).convert('RGBA')
for sid,name,xyxy in[('photo-8','reference-photo-8.png',[208,466,570,700]),('photo-9','reference-photo-9.png',[277,77,615,274])]:
 crop=source.crop(xyxy);buffer=io.BytesIO();crop.save(buffer,format='PNG');retained=buffer.getvalue();assert Image.open(io.BytesIO(retained)).convert('RGBA').tobytes()==crop.tobytes();retain(sid,rec,name,retained,'Minimum exacttechnicalcrop: included5mates/10jumpcaps or3mode reference. AllcroppedRGBA unchanged, no fullmarketingposter, package or reconstructedprinting.');derivatives.append(dict(sourceId=sid,sourceSha256=sha(body),retainedSha256=sha(retained),cropXYXY=xyxy,croppedSourceRGBAIdentical=True,croppedRGBASha256=sha(crop.tobytes()),decodedWholeImageIdentical=False,method='Rectangulartechnicalminimumcrop, no resize, croppedRGBA exact.'))
for term in['STM32G030F6','STM32F030F4P6','0x26','24W','KF2EDGK-2.54-2P']:assert term in text
review=dict(exactSKU='M121-V11',controllerSourceConflict=dict(articleFeatures='STM32G030F6',articleSpecification='STM32F030F4P6',schematic='STM32F030F4P6',poster='STM32F030F4',physicalChipVersionCorrespondenceVerified=False),relay=dict(channels=4,exposedContacts=['COM','NO'],sourceMaximumDCV=24,sourceMaximumA=1,sourceMaximumW=24,DCOnly=True,coilSourceV=5,sourceConsumptionPerRelayMA=40,sourceActivationMs=6,sourceReleaseMs=4,schematicDriver='SS8050Y1 plus1N4148WSflyback',switchingAndTimingImplemented=False),interfaces=dict(MBusUpper=30,MBusRear=30,relayBoardSockets=4,powerInputBoardSocket=1,socketContactsEach=2,boardFamily='KF2EDGR-2.54-2P',looseMates='5xKF2EDGK-2.54-2P',includedJumpCaps=10,headerBlocks2x2=5,SWDHeaderLogicalPins=['VCC','SWCLK','SWDIO','RST','GND'],physicalPin1AndMirrorVerified=False),modeConflict=dict(article=['Active','Passive'],poster=['HPWR connecttoMBus','N.O.','LOAD powerdirectly'],sourceAllJumperPositionsVerified=False,simulatedStateRouting=False),power=dict(posterInputV=[5,24],maximumLoadDCV=24,schematicDomains=['VIN','HPWR','3.3V_VCC','+3.3V','+5V','GND'],schematicHPWRto3V3='AOZ1282CI',schematic3V3to5V='SY7088',MCUSupply='+3.3V',HPWRADCDividerOhm=[210000,30000],sourceADCNode='PA0',sourceSeriesOhm=1000,TVS='SMF30CA onVIN',inputCap='100uF16V sourceC15 whileposter5–24V, exactassembledrating/routeunresolved',noArbitrationCurrentThermalImplemented=True),jumperLogicalNets=dict(P3=['K1COM','VIN','K1','GND'],P5=['K2COM','VIN','K2','GND'],P7=['K3COM','VIN','K3','GND'],P9=['K4COM','VIN','K4','GND'],P10=['HPWR','VIN','GND','GND'],notes='Logicalschematicpin1,2,3,4 only; local3Dpin1/mirror/jumperconfiguration not verified, do not assume allcaps fitted or shortnamedrails.'),I2C=dict(defaultAddressHex='0x26',hostSource=dict(M5CoreSCL=22,M5CoreSDA=21),sourceHost3V3=True,protocolRelayControlRegHex='0x10',protocolADC8RegHex='0x20',protocolADC12RegHex=['0x30','0x31'],protocolVersionRegHex='0xfe',protocolAddressRegHex='0xff',protocolMutableAddressRange=[1,127],noRuntimeModel=True),dimensions=dict(bodyMm=[54,54,13.2],wholeWithPostsMm=[54,54,19.7],otherDrawingHeightsMm=[14.2,16.2],holePitchMm=44,mountHoleDiameterMm=3,headMarkDiameterMm=4,cornerRadiusMm=5),includedFunctionalResources=includes,sourcePrivacy='8puremodulephotos plus boundedincludedparts/3modecrops; fullpackage/poster/manuallog/rawdebug inventory excluded, no observedunitIDs. Metadata-only images retain everyRGBA byte; poster crops separatelyproved.',scope='Exactsourcefacts only; controller/mode/inputcapacitorrating discrepancies kept. HiddenPCB, jumperpower/relay/supply/ADC/I2Cbehavior, firmwareversion/fit and all3Dpinmap unknown.');retain('interface-review',drec,'reference-interface-review.json',encoded(review),'Minimum article/spec/schematic/protocol/drawing/photos crossreview, individualsourceIDs provideexactcontext; conflicts preserved, not acceptedroutingor electricalmodel.')
(a.output/'source-inputs.json').write_bytes(encoded(dict(schemaVersion='1',sku='M121-V11',sources=records,metadataDerivatives=derivatives,fullRawHTMLPrivate=True,originalFailedURLsPreservedPrivately=True,percentEncodedFollowUpRequestsUsed=True,excludedImages='Fullpackage/shop11/docs2, fullposter andduplicateobliques. Fivegreenmatesandtenjumpercapsfunctionalresources remaininscope; wiringmanual is technicalreference not a simulatedelectronicpart.')));print(json.dumps(dict(sku='M121-V11',retainedSources=len(records),imageDerivatives=len(derivatives),bytes=sum((a.output/s['archiveName']).stat().st_size for s in records))))
