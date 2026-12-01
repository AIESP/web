#!/usr/bin/env python3
"""Actual empty-output reconstruction with Python TCP/HTTP denial and per-file byte comparison."""
import argparse,hashlib,json,pathlib,runpy,socket,sys,urllib.request
p=argparse.ArgumentParser();p.add_argument('--output',required=True,type=pathlib.Path);p.add_argument('--receipt',required=True,type=pathlib.Path);a=p.parse_args();assert not a.output.exists()or not list(a.output.iterdir());R=pathlib.Path(__file__).resolve().parents[1];A=R/'web/platform/assets/m5stack-module-lora1262-m149';calls=[]
def denied(*args,**kw):calls.append('blocked-HTTP-or-TCP');raise RuntimeError('Offline reconstruction denies HTTP/TCP')
orig=socket.socket
class OfflineSocket(orig):
 def connect(self,*args,**kw):
  if self.family in [socket.AF_INET,socket.AF_INET6]:return denied()
  return super().connect(*args,**kw)
 def connect_ex(self,*args,**kw):
  if self.family in [socket.AF_INET,socket.AF_INET6]:return denied()
  return super().connect_ex(*args,**kw)
socket.socket=OfflineSocket;socket.create_connection=denied;urllib.request.urlopen=denied;sys.argv=[str(R/'tools/rebuild-stack058-m149.py'),'--output',str(a.output)];runpy.run_path(sys.argv[0],run_name='__main__');assert not calls
sha=lambda b:hashlib.sha256(b).hexdigest();names=lambda x:{p.name for p in x.iterdir()if p.is_file()};assert names(a.output)==names(A);rows=[]
for n in sorted(names(A)):
 b=(A/n).read_bytes();other=(a.output/n).read_bytes();assert other==b,n;rows.append(dict(file=n,bytes=len(b),sha256=sha(b)))
x=dict(modelSha256=sha((A/'model.json').read_bytes()),files=rows,fileCount=len(rows),allBytesEqual=True,networkGuard='Python AF_INET/AF_INET6 connect/connect_ex/create_connection andurllib.urlopen denied; no blocked call attempted. Not an OS namespace/network isolation claim.',producerSha256=sha((R/'tools/rebuild-stack058-m149.py').read_bytes()),method='Fresh empty-output actual frozen producer; source artifact hashes verified by Builder; no output copied from a prior build.');a.receipt.parent.mkdir(parents=True,exist_ok=True);a.receipt.write_text(json.dumps(x,indent=2)+'\n');print(json.dumps(dict(modelSha256=x['modelSha256'],fileCount=len(rows),allBytesEqual=True)))
