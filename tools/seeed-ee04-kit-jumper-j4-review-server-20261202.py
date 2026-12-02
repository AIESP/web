#!/usr/bin/env python3
"""Task-owned twelve-kit local comparison server; original source remains read-only."""
import argparse,base64,hashlib,http.server,json,pathlib,urllib.parse
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);read=lambda p:json.loads(p.read_text());cases={p.name:p for p in(e/'products').iterdir()if(p/'change-plan.json').exists()};bins={}
for pid,ev in cases.items():
 old=read(ev/'baseline/web/platform/assets'/pid/'model.json');afterpath=ev/'payload/web/platform/assets'/pid;after=read(afterpath/'model.json');afterbin=(afterpath/'geometry.bin').read_bytes();f=read(ev/'negative-fixture.json');indices=set(f['removedTriangleIndices']);caps=base64.b64decode(f['removedCapBytesBase64']);restored=bytearray(f['beforeGeometryBytes'])
 for p in old['parts']:
  if p['name']in f['removedPartBytesBase64']:raw=base64.b64decode(f['removedPartBytesBase64'][p['name']])
  else:
   q=next(q for q in after['parts']if q['name']==p['name']);raw=afterbin[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]
   if p['name']=='pcb-front-pads':
    front=bytearray();ci=ki=0
    for i in range(f['oldFrontTriangleCount']):
     if i in indices:front.extend(caps[ci*72:(ci+1)*72]);ci+=1
     else:front.extend(raw[ki*72:(ki+1)*72]);ki+=1
    assert ci*72==len(caps)and ki*72==len(raw);raw=bytes(front)
  restored[p['byteOffset']:p['byteOffset']+len(raw)]=raw
 for gap in f.get('unreferencedGeometryRanges',[]):
  raw=base64.b64decode(gap['bytesBase64']);restored[gap['byteOffset']:gap['byteOffset']+len(raw)]=raw
 beforebin=bytes(restored);assert hashlib.sha256(beforebin).hexdigest()==old['artifacts']['geometry.bin'];assert hashlib.sha256(afterbin).hexdigest()==after['artifacts']['geometry.bin'];bins[(pid,old['artifacts']['geometry.bin'])]=beforebin;bins[(pid,after['artifacts']['geometry.bin'])]=afterbin
fixtures=pathlib.Path(__file__).parent/'fixtures'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  url=urllib.parse.urlsplit(self.path);parts=url.path.strip('/').split('/')
  if url.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  if len(parts)==4 and parts[:2]==['platform','assets']and parts[3]=='geometry.bin':
   key=(parts[2],urllib.parse.parse_qs(url.query).get('sha256',[''])[0])
   if key not in bins:self.send_error(404);return
   b=bins[key];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');parts=rel.split('/')
  if rel=='review.html':return str(fixtures/'seeed-ee04-kit-jumper-j4-review-20261202.html')
  if rel=='checker.js':return str(fixtures/'seeed-ee04-jumper-j4-check-20261202.js')
  if len(parts)==3 and parts[0]=='case'and parts[1]in cases:
   mapping={'registration.json':'source-registration.json','plan.json':'change-plan.json'}
   if parts[2]in mapping:return str(cases[parts[1]]/mapping[parts[2]])
  if len(parts)==4 and parts[:2]==['platform','assets']and parts[2]in cases and parts[3]in['model-before.json','model-after.json']:return str(cases[parts[2]]/('baseline'if parts[3]=='model-before.json'else'payload')/'web/platform/assets'/parts[2]/'model.json')
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(root/'web'/rel)
 def do_POST(self):
  parts=self.path.strip('/').split('/')
  if len(parts)!=3 or parts[0]!='case'or parts[1]not in cases or parts[2]!='results':self.send_error(404);return
  b=self.rfile.read(int(self.headers['Content-Length']));assert json.loads(b)['productId']==parts[1];(out/(parts[1]+'-browser.json')).write_bytes(b);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
