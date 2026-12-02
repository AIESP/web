#!/usr/bin/env python3
"""Task-owned12 EE04 FPC50 reference opening comparisons; exact old binary inverse."""
import argparse,base64,gzip,hashlib,http.server,json,pathlib,urllib.parse
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();e=a.evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);brand=pathlib.Path(__file__).resolve().parent.parent;readbytes=lambda p:p.read_bytes()if p.exists()else gzip.decompress(pathlib.Path(str(p)+'.gz').read_bytes());read=lambda p:json.loads(readbytes(p));rows=read(e/'cases.json');cases={r['productId']:e/'products'/r['productId']for r in rows};bins={};oldmodels={};registrations={}
for pid,ev in cases.items():
 oldraw=readbytes(ev/'baseline/web/platform/assets'/pid/'model.json');old=json.loads(oldraw);oldmodels[pid]=oldraw;afterpath=ev/'payload/web/platform/assets'/pid;after=read(afterpath/'model.json');newbin=(afterpath/'geometry.bin').read_bytes();fix=read(ev/'negative-fixture.json');oldbin=newbin[:fix['oldBodyByteOffset']]+base64.b64decode(fix['oldBodyBase64'])+newbin[fix['oldBodyByteOffset']+fix['newHousingBytes']:fix['oldBodyByteOffset']+fix['newHousingBytes']+fix['preservedSuffixBytes']];assert hashlib.sha256(oldbin).hexdigest()==old['artifacts']['geometry.bin'];assert hashlib.sha256(newbin).hexdigest()==after['artifacts']['geometry.bin'];bins[(pid,old['artifacts']['geometry.bin'])]=oldbin;bins[(pid,after['artifacts']['geometry.bin'])]=newbin
for pid,ev in cases.items():
 r=read(ev/'source-registration.json');battery=read(brand/r['existingBatteryRegistrationPath']);btb=read(brand/battery['existingBTBRegistrationPath']);rf=read(brand/btb['existingShieldRegistrationPath']);uf=read(brand/rf['existingUFLRegistrationPath']);registrations[pid]={'battery-registration.json':r['existingBatteryRegistrationPath'],'btb-registration.json':battery['existingBTBRegistrationPath'],'btb-plan.json':battery['existingBTBRegistrationPath'].replace('source-registration.json','change-plan.json'),'shield-registration.json':btb['existingShieldRegistrationPath'],'skta-registration.json':rf['existingSKTARegistrationPath'],'ufl-registration.json':rf['existingUFLRegistrationPath'],'usb-registration.json':uf['existingUSBRegistrationPath'],'fpc-registration.json':uf['existingFPCRegistrationPath'],'io-registration.json':uf['existingIORegistrationPath'],'fpc40-registration.json':rf['fpc40RegistrationPath']}
fx=pathlib.Path(__file__).parent/'fixtures'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  u=urllib.parse.urlsplit(self.path);parts=u.path.strip('/').split('/')
  if len(parts)==4 and parts[:2]==['platform','assets']and parts[2]in oldmodels and parts[3]=='model-before.json':
   b=oldmodels[parts[2]];self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  if u.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  if len(parts)==4 and parts[:2]==['platform','assets']and parts[3]=='geometry.bin':
   key=(parts[2],urllib.parse.parse_qs(u.query).get('sha256',[''])[0])
   if key not in bins:self.send_error(404);return
   b=bins[key];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');parts=rel.split('/');special={'review.html':fx/'seeed-ee04-fpc50-native-reference-remaining-review-20261202.html','checker.js':fx/'seeed-ee04-fpc50-native-reference-check-20261202.js',**{f:fx/f for f in ['seeed-ee-plus-btb30-drawing-check-20261202.js','seeed-ee-plus-shield-photo-check-20261202.js','seeed-ee-plus-skta-drawing-check-20261202.js','seeed-ee03-fpc40-drawing-check-20261202.js','seeed-ee-plus-ufl-native-check-20261202.js','seeed-ee-plus-module-usb-check-20261202.js','seeed-ee04-fpc24-native-check-20261202.js','seeed-ee05-fpc24-native-check-20261202.js','seeed-ee04-jumper-j4-check-20261202.js','seeed-ee05-io-pad-check-20261202.js']}}
  if rel in special:return str(special[rel])
  if len(parts)==1 and(fx/rel).is_file()and rel.endswith('.js'):return str(fx/rel)
  if len(parts)==3 and parts[0]=='case'and parts[1]in cases:
   pid=parts[1]
   if parts[2]in registrations[pid]:
    p=registrations[pid][parts[2]];return str(brand/p)if p else str(e/'inapplicable-regression.json')
   if parts[2]in['registration.json','plan.json']:return str(cases[pid]/('source-registration.json'if parts[2]=='registration.json'else'change-plan.json'))
  if len(parts)==4 and parts[:2]==['platform','assets']and parts[2]in cases and parts[3]=='unknown-module.svg':return str(cases[parts[2]]/'payload/web/platform/assets'/parts[2]/'unknown-module.svg')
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
