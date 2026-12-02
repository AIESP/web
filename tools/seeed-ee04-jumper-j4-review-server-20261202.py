#!/usr/bin/env python3
"""Task-owned local before/after server; never writes source snapshot or user preview."""
import argparse,base64,hashlib,http.server,json,pathlib,urllib.parse
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);read=lambda p:json.loads(p.read_text());pid=read(e/'change-plan.json')['productId'];old=read(e/'baseline/web/platform/assets'/pid/'model.json');afterpath=e/'payload/web/platform/assets'/pid;after=read(afterpath/'model.json');afterbin=(afterpath/'geometry.bin').read_bytes();f=read(e/'negative-fixture.json');indices=set(f['removedTriangleIndices']);caps=base64.b64decode(f['removedCapBytesBase64']);pieces=[]
for p in old['parts']:
 if p['name']in f['removedPartBytesBase64']:raw=base64.b64decode(f['removedPartBytesBase64'][p['name']])
 else:
  q=next(q for q in after['parts']if q['name']==p['name']);raw=afterbin[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]
  if p['name']=='pcb-front-pads':
   restored=bytearray();ci=ki=0
   for i in range(f['oldFrontTriangleCount']):
    if i in indices:restored.extend(caps[ci*72:(ci+1)*72]);ci+=1
    else:restored.extend(raw[ki*72:(ki+1)*72]);ki+=1
   assert ci*72==len(caps)and ki*72==len(raw);raw=bytes(restored)
 pieces.append(raw)
beforebin=b''.join(pieces);assert hashlib.sha256(beforebin).hexdigest()==old['artifacts']['geometry.bin'];assert hashlib.sha256(afterbin).hexdigest()==after['artifacts']['geometry.bin'];bins={old['artifacts']['geometry.bin']:beforebin,after['artifacts']['geometry.bin']:afterbin};fixtures=pathlib.Path(__file__).parent/'fixtures'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  url=urllib.parse.urlsplit(self.path)
  if url.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  if url.path=='/platform/assets/'+pid+'/geometry.bin':
   key=urllib.parse.parse_qs(url.query).get('sha256',[''])[0]
   if key not in bins:self.send_error(404);return
   b=bins[key];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');special={'review.html':fixtures/'seeed-ee04-jumper-j4-review-20261202.html','checker.js':fixtures/'seeed-ee04-jumper-j4-check-20261202.js','registration.json':e/'source-registration.json','plan.json':e/'change-plan.json'}
  if rel in special:return str(special[rel])
  for state in ['before','after']:
   if rel=='platform/assets/'+pid+'/model-'+state+'.json':return str(e/('baseline'if state=='before'else'payload')/'web/platform/assets'/pid/'model.json')
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(root/'web'/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  b=self.rfile.read(int(self.headers['Content-Length']));assert json.loads(b)['productId']==pid;(out/'ee04-browser.json').write_bytes(b);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
