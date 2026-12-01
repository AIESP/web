#!/usr/bin/env python3
"""Exact M031-A minimum sources; unit-coded detached-card photos excluded."""
import argparse,copy,hashlib,io,json,pathlib
import cv2,numpy as np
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
def receipt(sid):return json.loads((a.private/(sid+'.receipt.json')).read_text())
def retain(sid,rec,name,b,method):
 (a.output/name).write_bytes(b);r={k:copy.deepcopy(v)for k,v in rec.items()if k!='httpStatus'};r.update(id=sid,title='M031-A '+sid,archiveName=name,bytes=len(b),sha256=sha(b));r['notes']=json.dumps(dict(originalAcquisition=rec,retainedArtifactIsDerived=sha(b)!=rec['sha256'],method=method),ensure_ascii=False)
 if name.endswith('.json'):r['mediaType']='application/json'
 elif name.endswith('.png'):r['mediaType']='image/png'
 records.append(r)
drec=receipt('official-docs');node=html.fromstring((a.private/'official-docs.html').read_bytes()).xpath('//h1')[0].getparent();text=' '.join(node.text_content().split());assert'SKU:M031-A'in text;tables=[[[' '.join(c.text_content().split())for c in row.xpath('./th|./td')]for row in t.xpath('.//tr')]for t in node.xpath('.//table')];includes=[]
for heading in node.xpath('./h2|./h3'):
 if heading.text_content()=='Includes':
  n=heading.getnext()
  while n is not None and n.tag not in['h2','h3']:includes+=[' '.join(x.text_content().split())for x in n.xpath('.//li')];n=n.getnext()
assert len(includes)==3
links=[dict(url=x.get('href'),title=' '.join(x.text_content().split()))for x in node.xpath('.//a[@href]')];images=[dict(url=x.get('src'),title=x.get('alt',''))for x in node.xpath('.//img[@src]')]
retain('docs',drec,'official-docs-excerpt.json',encoded(dict(exactSKU='M031-A',title='Module COMX LTE',specificationAndPinTables=tables,includedResources=includes,resourceLinks=links,sourceImageLinks=images,originalAcquisition=drec,scope='Minimum numeric tables/technical links only, no article/footer/navigation mirror.')),'Minimum exact technical fields; full HTML private only.')
shop=json.loads((a.private/'shop-product.json').read_text())['product'];assert'M031-A'in[v['sku']for v in shop['variants']];assignment=dict(exactSKU='M031-A',title=shop['title'],variants=[dict(title=v['title'],sku=v['sku'])for v in shop['variants']],images=[dict(index=i,url=x['src'],width=x['width'],height=x['height'])for i,x in enumerate(shop['images'])]);retain('official-shop',receipt('official-shop'),'shop-image-assignment.json',encoded(assignment),'Minimum SKU/photo assignment, commerce payload private.')
selection=[('photo-0','shop-photo-4','reference-photo-0.webp'),('photo-1','shop-photo-2','reference-photo-1.webp'),('photo-2','shop-photo-3','reference-photo-2.png'),('photo-3','shop-photo-5','reference-photo-3.webp'),('photo-4','shop-photo-6','reference-photo-4.webp'),('photo-5','doc-image-5','reference-photo-5.jpg'),('schematic','doc-image-21','reference-schematic.webp'),('dimensions','doc-image-22','reference-dimensions.png'),('connector-guide','doc-image-18','reference-connector-guide.webp')]
for sid,raw,name in selection:
 rec=receipt(raw);b=(a.private/rec['archiveName']).read_bytes();assert len(b)==rec['bytes']and sha(b)==rec['sha256'];clean=strip(b);im=Image.open(io.BytesIO(b)).convert('RGBA')
 if sid=='photo-2':
  source=np.array(im);out=source.copy();out[292:586,252:544]=0;buf=io.BytesIO();Image.fromarray(out).save(buf,format='PNG');clean=buf.getvalue();decoded=np.array(Image.open(io.BytesIO(clean)).convert('RGBA'));keep=np.ones(source.shape[:2],dtype=bool);keep[292:586,252:544]=False;assert np.array_equal(decoded[keep],source[keep]);assert not decoded[~keep].any();derivatives.append(dict(sourceId=sid,sourceSha256=sha(b),retainedSha256=sha(clean),originalImageSize=[im.width,im.height],excludedXYXY=[252,292,544,586],ordinaryModelNamePixelsRetained=False,excludedPixels=int((~keep).sum()),excludedRGBA=[0,0,0,0],keptRGBAIdentical=True,changedKeptPixels=0,keptRGBASha256=sha(source[keep].tobytes()),decodedPixelsExactlyEqual=False,reason='Nonessential stock unitQR/identity printing panel removed; Entire package face and surroundingpad rows removed including ordinarymodelname pixels; partdesignation retained only as structuredsourcefact, no concealed sourceRGB underalpha.'));retain(sid,rec,name,clean,'Privacy minimum derivative: identity panelRGBAzero, all other sourceRGBA unchanged. This is not a metadata-onlywholeimage equality claim.');continue
 other=Image.open(io.BytesIO(clean)).convert('RGBA');assert im.size==other.size and im.tobytes()==other.tobytes();derivatives.append(dict(sourceId=sid,sourceSha256=sha(b),retainedSha256=sha(clean),width=im.width,height=im.height,decodedRGBASha256=sha(im.tobytes()),decodedPixelsExactlyEqual=True,changedPixels=0,method='Metadata chunks only removed, original image and ICC payload retained.'));retain(sid,rec,name,clean,'Exact technical target image; metadata removed with everyRGBA byte identical. Barecarrier is annotated reference, bluearrows are not physicalprinting.')
# Mainbody only from oblique: detached unit-coded modem is excluded geometrically.
rec=receipt('shop-photo-0');b=(a.private/rec['archiveName']).read_bytes();assert sha(b)==rec['sha256'];im=np.array(Image.open(io.BytesIO(b)).convert('RGBA'));mask=(im[:,:,:3].min(axis=2)<210).astype('uint8');mask[:100]=0;contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE);outer=max(contours,key=cv2.contourArea);hull=cv2.convexHull(outer);x,y,w,h=cv2.boundingRect(hull);assert(x,y,w,h)==(153,204,346,319);alpha=np.zeros(im.shape[:2],np.uint8);cv2.fillPoly(alpha,[hull],255);out=im.copy();out[:,:,3]=alpha;out[alpha==0]=0;crop=out[y:y+h,x:x+w];inside=alpha[y:y+h,x:x+w]>0;assert np.array_equal(crop[inside],im[y:y+h,x:x+w][inside]);buffer=io.BytesIO();Image.fromarray(crop).save(buffer,format='PNG');body=buffer.getvalue();retain('photo-6',rec,'reference-photo-6.png',body,'Exact mainbody convex-silhouette crop; detached whitecoded modem, logo/footer/background outside mainbody excluded. Original keptRGB/RGBA unchanged, outsidehull transparent. No sourceprinting reconstructed.');derivatives.append(dict(sourceId='photo-6',sourceSha256=sha(b),retainedSha256=sha(body),cropXYXY=[x,y,x+w,y+h],originalHullPixels=hull.reshape(-1,2).tolist(),threshold=210,ignoreRowsBefore=100,keptPixelCount=int(inside.sum()),keptSourceRGBAIdentical=True,changedKeptPixels=0,keptRGBASha256=sha(crop[inside].tobytes()),outsideHullRGBA=[0,0,0,0],decodedPixelsExactlyEqual=False,method='Privacy minimum technicalbody crop, not metadata-only lossless wholeimage claim.'))
for term in ['SIM7600G','MicroSIM','G16/G17','G0/G13','G5/G15']:assert term in text
review=dict(exactSKU='M031-A',modem='SIM7600G',photoOrdinaryModemMark='SIM7600G-H',photoSuffixToDocsAndModemFirmwareVersionVerified=False,hostUARTBaud=115200,power=dict(sourceInputV=[5,12],sourceDCNominal='DC5521 5.5x2.1mm centerpositive',schematicRailNames=['+12V','+5.4V','+5V','+3.3V','GND'],schematicBuck='JW5033H',schematicPowerSelection='S1 selects +12V or +5.4V for P1 supply; carrier-to-host diode/current/arbitration not implemented.'),hostCompatibility=dict(FirePSRAMConflictGPIO=[16,17],sourceRecommendedAlternativeHostTXGPIO=[0,13],sourceRecommendedAlternativeHostRXGPIO=[5,15],physicalHostVariantMatrixVerified=False),interfaces=dict(MBusPositions=30,upperMalePosts=30,upperInsulatorLongBarEstablished=False,upperSourceProof='Own safe mainbody oblique crop clearly reveals silverposts; normalfront smallsilvercaps alone do not determine postheight.',daughterCustomContactGroups=[2,2,3,2,4],observedDaughterPinsByEdge=[9,4],daughterTotal=13,sourceDaughterNames=['P1','P2','P3','P4','P5'],notGenericMiniPCIe=True,SIMCard='MicroSIM; no subscriberSIM included/modelidentity',audio='3.5mm headset/mic source; schematicJ3 has5logicalpins incl switches, no CTIA/TRRSphysicalcontact mapping certified',RF='SMA stated; localgender/RPvariant/thread/mating unverified',onboardMic=True,UARTDIP='S2 sixpositions; sourcehostTXchoices17/0/13 andRX16/5/15, physicalpin1 not mapped',auxDIP='S3 sixpositions for EN/MIC/G25/G26/audio paths; no behavior'),dimensionScope=dict(manufacturerModuleBodyMm=[54,54,13.2],mountingPitchMm=44,mountingHoleDiameterMm=3.1,sourceSMAExtensionMm=9,sourceSMAHoleMark='M6',sourceSMAAxisOffsetXFromLeftMm=32,sourceSMAAxisHeightFromBottomMm=4.2,sourceHeadphoneHoleDiameterMm=5.4,sourceHeadphoneAxisOffsetXFromLeftMm=24,sourceHeadphoneAxisBelowTopMm=2.45,fullAntennaAndPostEnvelopeNotSpecified=True),radioSource=dict(LTE_TDD=[34,38,39,40,41],LTE_FDD=[1,2,3,4,5,7,8,12,13,18,19,20,25,26,28,66],WCDMA=[1,2,4,5,6,8,19],GSM_MHz=[850,900,1800,1900],regionalTableMentionsB71=True,B71NotInOwnListedSupportedBands=True,carrierCertificationNotEstablished=True),linkedCertificateScope='SIM7600E-PCIE certificate link is different model designation; not accepted as SIM7600G certification.',includedFunctionalResources=['CompleteModule with SIM7600G daughter','SMAantenna'],ordinaryMechanicalResourceExcluded='Hexwrench',sourcePrivacy='Raw unit-coded detached-card photos/poster and package/application images excluded. Own mainbody oblique kept by source-pixel crop; grayinstalledshield has identitypanelRGBAzero including all modelname pixels and adjacentpadrows; only outercontext/codefreegreenback remain.',scope='Primary-source technical facts only; no guest/3Dpinmap/voice/radio/carrier/power-current/thermal or physicalfit acceptance.');retain('interface-review',drec,'reference-interface-review.json',encoded(review),'Own minimum article/schematic/drawing/photo facts. Source IDs docs/schematic/dimensions/photo0-6 provide individual context; no fullarticle mirror.')
(a.output/'source-inputs.json').write_bytes(encoded(dict(schemaVersion='1',sku='M031-A',sources=records,metadataDerivatives=derivatives,fullRawHTMLPrivate=True,excludedImages='Detached whiteunitcode/QR card, poster containingit, package, duplicategallery and realbench application photos excluded. Cropped oblique retains only mainmodule silhouette; antenna remains functionalresource.')));print(json.dumps(dict(sku='M031-A',retainedSources=len(records),imageDerivatives=len(derivatives),bytes=sum((a.output/s['archiveName']).stat().st_size for s in records))))
