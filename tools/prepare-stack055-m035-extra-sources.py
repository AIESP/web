#!/usr/bin/env python3
"""Actual M035 linked AVR/host fixture minimum, no rawcode/PDF/EXE mirror."""
import argparse,copy,hashlib,json,pathlib,re,zipfile
from lxml import html
p=argparse.ArgumentParser();p.add_argument('--private',type=pathlib.Path,required=True);p.add_argument('--original-cache',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True);sources=[];sha=lambda b:hashlib.sha256(b).hexdigest()
def rec(sid):return json.loads((a.private/(sid+'.receipt.json')).read_text())
def save(name,obj,refs):
 b=(json.dumps(obj,ensure_ascii=False,indent=2)+'\n').encode();(a.output/name).write_bytes(b)
 for sid,r in refs:
  sources.append(dict(id=sid,title='M035 linked '+sid,url=r['url'],resolvedUrl=r.get('resolvedUrl',r['url']),status='fetched',fetchedAt=r['fetchedAt'],mediaType='application/json',bytes=len(b),sha256=sha(b),archiveName=name,notes=json.dumps(dict(originalAcquisition=r,retainedArtifactIsDerived=True,method='Minimum technical/firmware numeric fields; no fullarticle/footer/rawcode/exampleprivateIDs. No execution or device-image equivalence.'),ensure_ascii=False)))
def hexinfo(b):
 data={};upper=0;eof=False;records=0
 for line in b.decode('ascii').splitlines():
  assert line.startswith(':')and not eof;v=bytes.fromhex(line[1:]);assert len(v)==v[0]+5 and sum(v)%256==0;records+=1;n=v[0];base=int.from_bytes(v[1:3],'big');kind=v[3]
  if kind==0:
   for i,x in enumerate(v[4:4+n]):
    address=upper+base+i;assert address not in data or data[address]==x;data[address]=x
  elif kind==1:assert n==0;eof=True
  elif kind==2:upper=int.from_bytes(v[4:6],'big')<<4
  elif kind==4:upper=int.from_bytes(v[4:6],'big')<<16
  else:assert kind in[3,5]
 assert eof and data and min(data)>=0 and max(data)<32768;ordered=sorted(data);return dict(records=records,recordChecksumVerified=True,EOFVerified=True,payloadBytes=len(data),addressRangeHex=[hex(min(data)),hex(max(data))],addressValuePairsSha256=sha(b''.join(k.to_bytes(4,'little')+bytes([data[k]])for k in ordered)),intelHexBytes=len(b),intelHexSha256=sha(b),executed=False)
original=json.loads((a.original_cache/'acquisitions.json').read_text())['receipts'];zr=next(r for r in original if r['file']=='linked-resource-3.zip');z=zipfile.ZipFile(a.original_cache/zr['file']);checks=[]
for row in z.infolist():
 if row.filename.endswith('.hex'):checks.append(dict(path=row.filename,**hexinfo(z.read(row))))
code=z.read('GRBL-Arduino-Library/grblmain.cpp').decode();assert 'I2C_init(0x70)'in code and 'I2C_init(0x71)'in code and 'PINB & (0x01 << 1)'in code
avr=dict(exactSKU='M035',zipFiles=len(z.infolist()),hexFiles=checks,sourceConfiguration=dict(controller='ATmega328P-AU from exactarticle/schematic',addressSelect='PB1 high->0x70, low->0x71',addressFilesHex=['0x70','0x71','0x72','0x73'],UARTAlternativeFile='GRBL_UART_9600bps.hex',baudRateMacro=9600,sourceI2CLength=64,clockHzFromSchematic=12000000,compiledClockCorrespondenceVerified=False),notes='RawZIP privatelyretained; filenames0x72/73 exist but currentarticle/dip only0x70/71. HEXvalidity not exact factorydevice identity, ABI or clock validation. No AVR/GRBL/pulse/limit/driver/network guest execution, flashing or build.');save('reference-avr-firmware-excerpt.json',avr,[('avr-firmware-package',zr)])
fixture=json.loads((a.private/'host-fixture-survey.json').read_text());fixture['identityScope']='ExactlinkedESP32host test utility only, separate from ATmega328Pfirmware. Never executed/flashed.';save('reference-host-fixture-excerpt.json',fixture,[('host-easyloader',rec('host-easyloader'))])
cpp=(a.private/'host-library-13.cpp').read_text();header=(a.private/'host-library-14.h').read_text();assert '_Wire->write(0x0d)'in cpp and '_Wire->write(0x0a)'in cpp and 'addr = 0x70'in header
ui1=html.fromstring((a.private/'host-uiflow1-docs.html').read_bytes());ui2=html.fromstring((a.private/'host-uiflow2-docs.html').read_bytes());sigs=[' '.join(x.text_content().split()).replace('\uf0c1','')for x in ui2.xpath('//dt[contains(@class,"sig")]')];tree=json.loads((a.private/'host-library-tree-connector.json').read_text());imagechecks=[]
for row in sorted(a.private.glob('host-library-*.hex')):imagechecks.append(dict(sourceId=row.stem,**hexinfo(row.read_bytes())))
host=dict(exactSKU='M035',library=dict(treeSHA=tree['sha'],defaultAddressHex='0x70',hostTransport='TwoWire',endOfGcodeBytesHex=['0x0d','0x0a'],relativeCommand='G91',absoluteCommand='G90',hostConstructor='Module_GRBL(uint8_t addr=0x70)',initDefaultWire='Wire',statusProbe='@',idleInitial='I',alarmInitial='A'),repositoryFirmwareHEX=imagechecks,uiFlow1Methods=sorted(set(re.findall(r'\bgrbl\.[A-Za-z_]+', '\n'.join(x.text_content()for x in ui1.xpath('//pre'))))),uiFlow2Signatures=sigs,sourceVersionScope='Repositoryexamples include updatedGRBL_6060/ID images distinct from historicalZIP0x70–73. No exact source-to-HEX/devicefirmware version or compiledclock correlation accepted.',compiled=False,executed=False,flashed=False,guestExecuted=False)
refs=[(sid,rec(sid))for sid in['host-library-13','host-library-14','host-uiflow1-docs','host-uiflow2-docs']]+[(r.stem,rec(r.stem))for r in sorted(a.private.glob('host-library-*.hex'))];save('reference-host-api-excerpt.json',host,refs)
(a.output/'additional-source-inputs.json').write_text(json.dumps(dict(schemaVersion='1',sku='M035',sources=sources,fullRawPrivate=True,negativeResourceParser=dict(actualError='Legacy parser firmware assertion failed',cause='Third.NETresource starts at13652,mod8=4; resourcehash/name tablealignment is relative to resourcestart, not fileabsoluteoffset',currentFix='Resource-relative8bytealignment in tools/inspect-stack055-m035-resources.py',firmwareThenActuallyParsed=True),repositoryTreeFallback=dict(HTTPAttempt=rec('host-library-tree'),connectorReturnedTreeSHA=tree['sha'],connectorContentSha256=sha((a.private/'host-library-tree-connector.json').read_bytes()),scope='OriginalHTTP403receipt preserved; successful GitHubconnector contents used only to discover exactpinnedrawURLs. Rawcode/HEX each independently fetched with ownUTC/SHA.')),ensure_ascii=False,indent=2)+'\n');print(json.dumps(dict(sources=len(sources),zipHex=len(checks),repositoryHex=len(imagechecks))))
