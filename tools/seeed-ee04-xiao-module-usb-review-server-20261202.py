#!/usr/bin/env python3
"""Task-owned source-native-FPC comparison, independent of user preview."""
import argparse,base64,hashlib,http.server,json,pathlib,urllib.parse
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--base-evidence',type=pathlib.Path,required=True);ap.add_argument('--io-evidence',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();basee=a.base_evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);read=lambda p:json.loads(p.read_text());pid=read(e/'change-plan.json')['productId'];old=read(e/'baseline/web/platform/assets'/pid/'model.json');afterpath=e/'payload/web/platform/assets'/pid;after=read(afterpath/'model.json');newbin=(afterpath/'geometry.bin').read_bytes();fix=read(e/'negative-fixture.json');pieces=[]
for p in old['parts']:
 if p['name']=='xiao-usb-mouth-estimate':raw=base64.b64decode(fix['oldUSBbytesBase64'])
 else:
  q=next(q for q in after['parts']if q['name']==p['name']);raw=newbin[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]
 pieces.append(raw)
oldbin=b''.join(pieces);assert hashlib.sha256(oldbin).hexdigest()==old['artifacts']['geometry.bin'];assert hashlib.sha256(newbin).hexdigest()==after['artifacts']['geometry.bin'];bins={old['artifacts']['geometry.bin']:oldbin,after['artifacts']['geometry.bin']:newbin};fx=pathlib.Path(__file__).parent/'fixtures'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  u=urllib.parse.urlsplit(self.path)
  if u.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  if u.path=='/platform/assets/'+pid+'/geometry.bin':
   key=urllib.parse.parse_qs(u.query).get('sha256',[''])[0]
   if key not in bins:self.send_error(404);return
   b=bins[key];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');special={'review.html':fx/'seeed-ee04-xiao-module-usb-review-20261202.html','checker.js':fx/'seeed-ee04-xiao-module-usb-check-20261202.js','seeed-ee04-fpc24-native-check-20261202.js':fx/'seeed-ee04-fpc24-native-check-20261202.js','seeed-ee04-jumper-j4-check-20261202.js':fx/'seeed-ee04-jumper-j4-check-20261202.js','registration.json':e/'source-registration.json','plan.json':e/'change-plan.json','io-registration.json':a.io_evidence.resolve()/'source-registration.json','fpc-registration.json':basee/'source-registration.json'}
  if rel in special:return str(special[rel])
  if rel=='platform/assets/'+pid+'/unknown-module.svg':return str(afterpath/'unknown-module.svg')
  for state in ['before','after']:
   if rel=='platform/assets/'+pid+'/model-'+state+'.json':return str(e/('baseline'if state=='before'else'payload')/'web/platform/assets'/pid/'model.json')
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(root/'web'/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  b=self.rfile.read(int(self.headers['Content-Length']));assert json.loads(b)['productId']==pid;(out/'ee04-module-usb-browser.json').write_bytes(b);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
