#!/usr/bin/env python3
"""Review independently frozen kit candidates through one owned local server."""
import argparse,base64,hashlib,http.server,json,pathlib,urllib.parse
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);read=lambda p:json.loads(p.read_text());cases={c['productId']:e/c['evidenceDirectory']for c in read(e/'cases.json')['cases']};bins={};fixtures=pathlib.Path(__file__).parent/'fixtures'
for pid,d in cases.items():
 old=read(d/'baseline/web/platform/assets'/pid/'model.json');afterpath=d/'payload/web/platform/assets'/pid;after=read(afterpath/'model.json')if(afterpath/'model.json').exists()else read(root/'web/platform/assets'/pid/'model.json');afterbin=(afterpath/'geometry.bin').read_bytes()if(afterpath/'geometry.bin').exists()else(root/'web/platform/assets'/pid/'geometry.bin').read_bytes();f=read(d/'ee05-kit-io-negative-cap-fixture.json');indices=set(f['removedTriangleIndices']);caps=base64.b64decode(f['removedTriangleBytesBase64']);original=bytearray(f['beforeGeometryBytes'])
 for p in old['parts']:
  q=next(q for q in after['parts']if q['name']==p['name']);raw=afterbin[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]
  if p['name']=='pcb-front-pads':
   restored=bytearray();ci=ki=0
   for i in range(f['oldFrontPartTriangleCount']):
    if i in indices:restored.extend(caps[ci*72:(ci+1)*72]);ci+=1
    else:restored.extend(raw[ki*72:(ki+1)*72]);ki+=1
   assert ci*72==len(caps)and ki*72==len(raw);raw=bytes(restored)
  original[p['byteOffset']:p['byteOffset']+len(raw)]=raw
 for gap in f.get('unreferencedGeometryRanges',[]):
  raw=base64.b64decode(gap['bytesBase64']);original[gap['byteOffset']:gap['byteOffset']+len(raw)]=raw
 beforebin=bytes(original)
 for metadata,binary in[(old,beforebin),(after,afterbin)]:
  key=metadata['artifacts']['geometry.bin'];assert hashlib.sha256(binary).hexdigest()==key
  if key in bins:assert bins[key]==binary
  bins[key]=binary
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  url=urllib.parse.urlsplit(self.path);parts=url.path.strip('/').split('/')
  if url.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  if len(parts)==4 and parts[:2]==['platform','assets']and parts[2]in cases and parts[3]=='geometry.bin':
   key=urllib.parse.parse_qs(url.query).get('sha256',[''])[0]
   if key not in bins:self.send_error(404);return
   b=bins[key];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');parts=rel.split('/');special={'review.html':fixtures/'seeed-ee05-kit-io-batch-review-20261202.html','checker.js':fixtures/'seeed-ee05-kit-io-pad-check-20261202.js'}
  if rel in special:return str(special[rel])
  if len(parts)==3 and parts[0]=='case'and parts[1]in cases and parts[2]in['plan.json','registration.json']:return str(cases[parts[1]]/('ee05-kit-io-change-plan.json'if parts[2]=='plan.json'else'ee05-kit-io-source-registration.json'))
  if len(parts)==4 and parts[:2]==['platform','assets']and parts[2]in cases:
   for state in['before','after']:
    if parts[3]=='model-'+state+'.json':return str(cases[parts[2]]/('baseline'if state=='before'else'payload')/'web/platform/assets'/parts[2]/'model.json')
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(root/'web'/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  b=self.rfile.read(int(self.headers['Content-Length']));d=json.loads(b);assert d['productId']in cases;(out/(d['productId']+'.json')).write_bytes(b);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
