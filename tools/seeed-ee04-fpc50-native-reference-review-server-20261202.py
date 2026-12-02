#!/usr/bin/env python3
"""Task-owned battery PH before/after; no newruntimecontrols."""
import argparse,pathlib,json,hashlib,http.server,urllib.parse,base64
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);W=pathlib.Path(__file__).resolve().parent.parent;fx=W/'tools/fixtures';readbytes=lambda p:p.read_bytes()if p.exists()else __import__('gzip').decompress(pathlib.Path(str(p)+'.gz').read_bytes());read=lambda p:json.loads(readbytes(p));r=read(e/'source-registration.json');batteryReg=read(W/r['existingBatteryRegistrationPath']);btbReg=read(W/batteryReg['existingBTBRegistrationPath']);shieldReg=read(W/btbReg['existingShieldRegistrationPath']);uReg=read(W/shieldReg['existingUFLRegistrationPath']);pid=r['productId'];rel=pathlib.Path('web/platform/assets')/pid;oldraw=readbytes(e/'baseline'/rel/'model.json');before=json.loads(oldraw);after=read(e/'payload'/rel/'model.json');fix=read(e/'negative-fixture.json');newbin=(e/'payload'/rel/'geometry.bin').read_bytes();oldbin=newbin[:fix['oldBodyByteOffset']]+base64.b64decode(fix['oldBodyBase64'])+newbin[fix['oldBodyByteOffset']+fix['newHousingBytes']:fix['oldBodyByteOffset']+fix['newHousingBytes']+fix['preservedSuffixBytes']];assert hashlib.sha256(oldbin).hexdigest()==before['artifacts']['geometry.bin'];assert hashlib.sha256(newbin).hexdigest()==after['artifacts']['geometry.bin'];bins={before['artifacts']['geometry.bin']:oldbin,after['artifacts']['geometry.bin']:newbin}
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  u=urllib.parse.urlsplit(self.path)
  if u.path==f'/platform/assets/{pid}/model-before.json':
   self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(oldraw)));self.end_headers();self.wfile.write(oldraw);return
  if u.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  if u.path==f'/platform/assets/{pid}/geometry.bin':
   h=urllib.parse.parse_qs(u.query).get('sha256',[''])[0]
   if h not in bins:self.send_error(404);return
   b=bins[h];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');parts=rel.split('/');special={'review.html':fx/'seeed-ee04-fpc50-native-reference-review-20261202.html','checker.js':fx/'seeed-ee04-fpc50-native-reference-check-20261202.js',f'case/{pid}/registration.json':e/'source-registration.json',f'case/{pid}/plan.json':e/'change-plan.json',f'case/{pid}/battery-registration.json':W/r['existingBatteryRegistrationPath'],f'case/{pid}/btb-registration.json':W/batteryReg['existingBTBRegistrationPath'],f'case/{pid}/btb-plan.json':W/batteryReg['existingBTBRegistrationPath'].replace('source-registration.json','change-plan.json'),f'case/{pid}/shield-registration.json':W/btbReg['existingShieldRegistrationPath'],f'case/{pid}/ufl-registration.json':W/shieldReg['existingUFLRegistrationPath'],f'case/{pid}/skta-registration.json':W/shieldReg['existingSKTARegistrationPath'],f'case/{pid}/usb-registration.json':W/uReg['existingUSBRegistrationPath'],f'case/{pid}/fpc-registration.json':W/uReg['existingFPCRegistrationPath'],f'case/{pid}/io-registration.json':W/uReg['existingIORegistrationPath']}
  if rel in special:return str(special[rel])
  if len(parts)==1 and(fx/rel).is_file()and rel.endswith('.js'):return str(fx/rel)
  if rel==f'platform/assets/{pid}/unknown-module.svg':return str(e/'payload/web/platform/assets'/pid/'unknown-module.svg')
  for state in['before','after']:
   if rel==f'platform/assets/{pid}/model-{state}.json':return str(e/('baseline'if state=='before'else'payload')/'web/platform/assets'/pid/'model.json')
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(root/'web'/rel)
 def do_POST(self):
  if self.path!=f'/case/{pid}/results':self.send_error(404);return
  b=self.rfile.read(int(self.headers['Content-Length']));assert json.loads(b)['productId']==pid;(out/'browser-validation.json').write_bytes(b);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
