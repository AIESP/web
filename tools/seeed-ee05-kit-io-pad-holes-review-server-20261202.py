#!/usr/bin/env python3
"""Owned local comparison server; source snapshot stays read-only."""
import argparse,base64,hashlib,http.server,json,pathlib,urllib.parse
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);pid=json.loads((e/'ee05-kit-io-change-plan.json').read_text())['productId'];read=lambda p:json.loads(p.read_text());old=read(e/'baseline/web/platform/assets'/pid/'model.json');afterpath=e/'payload/web/platform/assets'/pid;after=read(afterpath/'model.json')if(afterpath/'model.json').exists()else read(root/'web/platform/assets'/pid/'model.json');afterbin=(afterpath/'geometry.bin').read_bytes()if(afterpath/'geometry.bin').exists()else(root/'web/platform/assets'/pid/'geometry.bin').read_bytes();fixture=read(e/'ee05-kit-io-negative-cap-fixture.json');indices=set(fixture['removedTriangleIndices']);caps=base64.b64decode(fixture['removedTriangleBytesBase64']);restoredAll=bytearray(fixture['beforeGeometryBytes'])
for p in old['parts']:
 q=next(q for q in after['parts']if q['name']==p['name']);raw=afterbin[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]
 if p['name']=='pcb-front-pads':
  restored=bytearray();ci=ki=0
  for i in range(fixture['oldFrontPartTriangleCount']):
   if i in indices:restored.extend(caps[ci*72:(ci+1)*72]);ci+=1
   else:restored.extend(raw[ki*72:(ki+1)*72]);ki+=1
  assert ci*72==len(caps)and ki*72==len(raw);raw=bytes(restored)
 restoredAll[p['byteOffset']:p['byteOffset']+len(raw)]=raw
for gap in fixture.get('unreferencedGeometryRanges',[]):
 raw=base64.b64decode(gap['bytesBase64']);restoredAll[gap['byteOffset']:gap['byteOffset']+len(raw)]=raw
beforebin=bytes(restoredAll);assert hashlib.sha256(beforebin).hexdigest()==old['artifacts']['geometry.bin'];assert hashlib.sha256(afterbin).hexdigest()==after['artifacts']['geometry.bin'];bins={old['artifacts']['geometry.bin']:beforebin,after['artifacts']['geometry.bin']:afterbin};fixtures=pathlib.Path(__file__).parent/'fixtures'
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
  rel=p.split('?')[0].lstrip('/');special={'review.html':fixtures/'seeed-ee05-kit-io-pad-review-20261202.html','checker.js':fixtures/'seeed-ee05-kit-io-pad-check-20261202.js','registration.json':e/'ee05-kit-io-source-registration.json','plan.json':e/'ee05-kit-io-change-plan.json'}
  if rel in special:return str(special[rel])
  for state in['before','after']:
   if rel=='platform/assets/'+pid+'/model-'+state+'.json':return str(e/('baseline'if state=='before'else'payload')/'web/platform/assets'/pid/'model.json')
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(root/'web'/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  b=self.rfile.read(int(self.headers['Content-Length']));d=json.loads(b);assert d['productId']==pid;(out/'ee05-kit-io-browser.json').write_bytes(b);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
