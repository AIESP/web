#!/usr/bin/env python3
import argparse,pathlib,json,hashlib,http.server,urllib.parse
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--raw-asset-root',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--output-dir',type=pathlib.Path,required=True);a=p.parse_args();W=pathlib.Path(__file__).resolve().parent.parent;root=a.source_root.resolve();raw=a.raw_asset_root.resolve();E=a.evidence.resolve();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True);read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();plan=read(E/'change-plan.json');t=read(E/'targets.json');pid=plan['productId'];rel=pathlib.Path('web/platform/assets')/pid;old=(raw/'geometry.bin').read_bytes();new=(E/'payload'/rel/'geometry.bin').read_bytes();bins={hashlib.sha256(b).hexdigest():b for b in[old,new]};fx=W/'tools/fixtures';prior=W/t['beforeEvidencePath']
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  u=urllib.parse.urlsplit(self.path)
  if u.path=='/upstream-plans.json':
   b=json.dumps([read(W/p)for p in t['upstreamCatalogPlans']]).encode();self.send_response(200);self.send_header('Content-Length',str(len(b)));self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(b);return
  if u.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  if u.path==f'/platform/assets/{pid}/geometry.bin':
   h=urllib.parse.parse_qs(u.query).get('sha256',[''])[0]
   if h not in bins:self.send_error(404);return
   b=bins[h];self.send_response(200);self.send_header('Content-Length',str(len(b)));self.send_header('Content-Type','application/octet-stream');self.end_headers();self.wfile.write(b);return
  super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');paths={'review.html':fx/'seeed-ips147-mic-carrier-review-20261202.html','checker.js':fx/'seeed-ips147-mic-carrier-check-20261202.js','plan.json':E/'change-plan.json','registration.json':E/'source-registration.json','targets.json':E/'targets.json','screen-registration.json':W/t['silkscreenRegistrationPath'],'screen-targets.json':W/t['screenTargetsPath'],'upstream-plan.json':prior/'change-plan.json',f'platform/assets/{pid}/model-before.json':E/'baseline/web/platform/assets'/pid/'model.json',f'platform/assets/{pid}/model-after.json':E/'payload/web/platform/assets'/pid/'model.json'}
  if rel in paths:return str(paths[rel])
  if len(pathlib.PurePosixPath(rel).parts)==1 and(fx/rel).is_file()and rel.endswith('.js'):return str(fx/rel)
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(root/'web'/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  b=self.rfile.read(int(self.headers['Content-Length']));assert json.loads(b)['productId']==pid;(out/'browser.json').write_bytes(b);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
