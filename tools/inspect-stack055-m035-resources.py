#!/usr/bin/env python3
"""Static M035 managed resource/ESP image inspection with resource-relative8byte alignment, no executable or guest execution."""
import argparse,hashlib,json,pathlib,struct
def inspect(exe):
 sha=lambda b:hashlib.sha256(b).hexdigest()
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
   cursor=start+((cursor-start+7)//8*8)+n*4;names=struct.unpack_from('<'+'i'*n,exe,cursor);cursor+=n*4;dataoff=struct.unpack_from('<i',exe,cursor)[0];cursor+=4;namestart=cursor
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

 return dict(format='WindowsPE .NET byte resources statically parsed; never executed',embeddedByteResources=entries,mergedHostFlash=dict(bytes=len(firmware),sha256=sha(firmware),images=images,partitions=partitions),espImageChipId=int.from_bytes(firmware[12:14],'little'),exeExplicitESP32FlashArgument='--chip esp32'.encode('utf-16le')in exe,containsGcodeToken=(b'G91'in firmware or b'G90'in firmware),containsGRBLToken=(b'Grbl'in firmware or b'GRBL'in firmware),executed=False,flashed=False,guestExecuted=False)
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--input',type=pathlib.Path,required=True);parser.add_argument('--receipt',type=pathlib.Path,required=True);parser.add_argument('--output',type=pathlib.Path,required=True);args=parser.parse_args();exe=args.input.read_bytes();rec=json.loads(args.receipt.read_text());assert len(exe)==rec['bytes']and hashlib.sha256(exe).hexdigest()==rec['sha256'];assert exe[:2]==b'MZ';result=inspect(exe);result['source']=rec;result['reproducer']=dict(file=pathlib.Path(__file__).name,sha256=hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest());args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(dict(exeSha256=rec['sha256'],firmwareBytes=result['mergedHostFlash']['bytes'],firmwareSha256=result['mergedHostFlash']['sha256'],imagesVerified=len(result['mergedHostFlash']['images']))))
