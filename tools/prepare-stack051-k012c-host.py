#!/usr/bin/env python3
"""Minimal exact official host resources; raw HTML, code and executable stay private."""
import argparse,datetime,hashlib,json,pathlib,re,struct
from lxml import html
p=argparse.ArgumentParser();p.add_argument('--private',type=pathlib.Path,required=True);a=p.parse_args();R=pathlib.Path(__file__).resolve().parents[1];A=R/'web/platform/assets/m5stack-base-lan-poe-v12-k012-c';plan=json.loads((A/'model-plan.json').read_text())
def sha(b):return hashlib.sha256(b).hexdigest()
def write(file,x):file.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def receipt(sid):return json.loads((a.private/(sid+'.receipt.json')).read_text())
def add(file,obj,sources):
 write(A/file,obj);data=(A/file).read_bytes();plan['retainedSources']=[s for s in plan['retainedSources']if s['file']!=file]+[dict(file=file,bytes=len(data),sha256=sha(data))]
 for sid,title,rec in sources:
  plan['provenance']['sources']=[s for s in plan['provenance']['sources']if s['id']!=sid];timestamp=rec['fetchedAt'];canonical=datetime.datetime.fromisoformat(timestamp.replace('Z','+00:00')).replace(microsecond=0).isoformat().replace('+00:00','Z');plan['provenance']['sources'].append(dict(id=sid,title=title,url=rec['url'],resolvedUrl=rec['resolvedUrl'],status='fetched',fetchedAt=canonical,acquisitionTimestampOriginal=timestamp,mediaType='application/json',bytes=len(data),sha256=sha(data),archiveName=file,kind='technical-resource',notes=json.dumps(dict(originalAcquisition=rec,retainedArtifactIsDerived=True,method='Independent minimum structured facts; source raw bytes private, never execute firmware or publish example addresses/identifiers.'),ensure_ascii=False)))
original=receipt('official-docs');article=html.fromstring((a.private/'official-docs.html').read_bytes()).xpath('//h1')[0].getparent().text_content()
for term in ['37-57V','9-24V','IEEE802.3','M5Core','soldering']:assert term in article,term
add('reference-interface-excerpt.json',dict(exactSKU='K012-C-V12',powerInputs=dict(poe=dict(standard='IEEE802.3AF',voltageV=[37,57]),externalDCVoltageV=[9,24],mbus5VSupplyWhenUsedWith='M5Core'),data=dict(ethernet='RJ45 10/100M',controller='W5500',hostTransport='SPI',reservedExpansionPads=['RS485','RS232','CAN','custom']),hostCompatibility=dict(sourceNamedHost='M5Core',otherExactHostRevisions='not established'),adapterInstallation='Expansion board soldering position; RS232 or RS485 alternatives shown, actual GPIO table retained separately; no simultaneous3-protocol claim.',powerModel='Multiple distinct domains, no routing/current/thermal implementation',originalAcquisition=original),[('docs-interface','Exact K012-C-V12 power and host structured facts',original)])
# Static .NET .resources inspection; no executable is launched or imported.
exe=(a.private/'host-easyloader.exe').read_bytes();exeRec=receipt('host-easyloader');assert sha(exe)==exeRec['sha256'];assert exe[:2]==b'MZ';assert 'LAN W5500 BASE'.encode('utf-16le')in exe;assert '--chip esp32 --port {0} --baud {1} --after hard_reset write_flash -z --flash_mode dio --flash_freq 80m --flash_size detect 0x1000'.encode('utf-16le')in exe
def vint(pos):
 value=0;shift=0
 while True:
  n=exe[pos];pos+=1;value|=(n&127)<<shift
  if n<128:return value,pos
  shift+=7
entries=[];firmware=None;pos=0
while(pos:=exe.find(b'\xce\xca\xef\xbe',pos))>=0:
 start=pos;pos+=4
 try:
  hv,skip=struct.unpack_from('<ii',exe,start+4);cursor=start+12+skip;version,n,types=struct.unpack_from('<iii',exe,cursor);cursor+=12
  if not(0<=n<=50 and 0<=types<=50):continue
  for _ in range(types):length,cursor=vint(cursor);cursor+=length
  cursor=(cursor+7)//8*8+n*4;names=struct.unpack_from('<'+'i'*n,exe,cursor);cursor+=n*4;dataoff=struct.unpack_from('<i',exe,cursor)[0];cursor+=4;namestart=cursor
  for no in names:
   length,q=vint(namestart+no);name=exe[q:q+length].decode('utf-16le');q+=length;dp=struct.unpack_from('<i',exe,q)[0];typ,q=vint(start+dataoff+dp)
   if typ not in[32,33]or name not in['firmware','esptool']:continue
   length=struct.unpack_from('<i',exe,q)[0];data=exe[q+4:q+4+length];assert len(data)==length;entries.append(dict(name=name,resourceType=typ,originalExeDataOffset=q+4,bytes=length,sha256=sha(data)))
   if name=='firmware':firmware=data
 except(ValueError,UnicodeError,struct.error,IndexError):continue
assert firmware and len(entries)==2
images=[]
for offset,role in[(0,'bootloader'),(0xf000,'application')]:
 assert firmware[offset]==0xe9;segments=firmware[offset+1];assert segments in range(1,17);cursor=offset+24;descriptors=[]
 for _ in range(segments):
  address,length=struct.unpack_from('<II',firmware,cursor);cursor+=8;assert cursor+length<=len(firmware);descriptors.append(dict(loadAddressHex=hex(address),bytes=length,dataSha256=sha(firmware[cursor:cursor+length])));cursor+=length
 checksumOffset=(cursor//16)*16+15;appended=bool(firmware[offset+23]);end=checksumOffset+1+32*appended;assert end<=len(firmware)
 checksum=0xef
 q=offset+24
 for d in descriptors:
  q+=8
  for byte in firmware[q:q+d['bytes']]:checksum^=byte
  q+=d['bytes']
 assert firmware[checksumOffset]==checksum
 image=firmware[offset:end];digestVerified=(not appended or hashlib.sha256(firmware[offset:checksumOffset+1]).digest()==firmware[checksumOffset+1:end]);assert digestVerified
 images.append(dict(role=role,relativeOffsetHex=hex(offset),flashOffsetHex=hex(offset+0x1000),bytes=len(image),sha256=sha(image),segments=descriptors,entryAddressHex=hex(struct.unpack_from('<I',firmware,offset+4)[0]),imageXorChecksumVerified=True,appendedSha256Verified=digestVerified))
partitions=[]
for pos in range(0x7000,0x8000,32):
 magic,typ,subtype,offset,size,label,flags=struct.unpack_from('<HBBII16sI',firmware,pos)
 if magic==0xffff:break
 if magic==0xebeb:continue
 assert magic==0x50aa
 partitions.append(dict(type=typ,subtype=subtype,offsetHex=hex(offset),bytes=size,label=label.rstrip(b'\0').decode(),flags=flags))
web=(a.private/'host-web-example.ino').read_text();rs=(a.private/'host-rs485-example.ino').read_text();u=html.fromstring((a.private/'host-uiflow-docs.html').read_bytes());u=u.xpath('//h1')[0].getparent().text_content()
spi={k:int(re.search(r'#define\s+'+k+r'\s+(\d+)',web)[1])for k in['SCK','MISO','MOSI','CS']};assert 'Serial2.begin(115200, SERIAL_8N1, 5, 15)'in rs;assert 'module.get(module.LANBASE)'in u
records={sid:receipt(sid)for sid in['host-easyloader','host-web-example','host-rs485-example','host-uiflow-docs']}
add('reference-host-resource-excerpt.json',dict(exactSKUArticleLink='K012-C-V12',actualResources=records,easyLoader=dict(format='Windows PE32 .NET resource wrapper containing esptool and ESP32 host flash image',staticTitle='LAN W5500 BASE',targetChip='esp32',flashArguments=dict(writeOffsetHex='0x1000',mode='dio',frequencyMHz=80,size='detect'),embeddedByteResources=entries,mergedHostFlash=dict(bytes=len(firmware),sha256=sha(firmware),images=images,partitions=partitions),executed=False,flashed=False,guestExecuted=False,originScope='Exact SKU article links this host test utility; internal image has no independent K012 board MCU identity.'),hostWebExample=dict(spiPins=spi,usesM5StackHost=True,ethernetLibrary='M5_Ethernet',socketServer=True,exampleNetworkIdentifiersOmitted=True),hostRS485Example=dict(baud=115200,dataBits=8,parity='none',stopBits=1,hostRxGPIO=5,hostTxGPIO=15),uiFlow1=dict(module='module.LANBASE',observedAPIMethodNames=sorted(set(re.findall(r'\blan\.[A-Za-z_]+',u))),scope='Actual linked BaseLAN UIFlow1 page; reusable host API example, not a downloaded exact K012 UIFlow firmware.'),xiaozhi=dict(exactProductResourceFound=False,scope='Only exact product linked resources and this survey; no global absence claim'),behaviorImplementation=False),[(sid,sid.replace('-',' '),rec)for sid,rec in records.items()])
write(A/'model-plan.json',plan);print(json.dumps(dict(retainedInputs=len(plan['retainedSources']),sourceIds=len(plan['provenance']['sources']),embeddedHostImageSha256=sha(firmware))))
