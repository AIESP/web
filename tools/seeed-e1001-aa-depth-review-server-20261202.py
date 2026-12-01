#!/usr/bin/env python3
"""Read central source/baseline and owned one-product payload; never write central."""
import argparse,http.server,json,pathlib
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();central=a.source_root.absolute()/'web';e=a.evidence.absolute();out=a.output_dir.absolute();assert out!=e and e not in out.parents;out.mkdir(parents=True,exist_ok=True);fixtures=pathlib.Path(__file__).parent/'fixtures';pid='seeed-reterminal-e1001'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');special={'review.html':fixtures/'seeed-e1001-aa-depth-review-20261202.html','checker.js':fixtures/'seeed-e1001-source-check-20261202.js','targets.json':e/'e1001-targets.json','registration.json':e/'e1001-source-registration.json','plan.json':e/'e1001-change-plan.json','gpu-check.js':fixtures/'seeed-e1001-gpu-depth-check-20261202.js'}
  if rel in special:return str(special[rel])
  for state in ['before','after']:
   if rel=='platform/assets/'+pid+'/model-'+state+'.json':
    file='web/platform/assets/'+pid+'/model.json';staged=e/('baseline' if state=='before' else 'payload')/file;return str(staged if staged.exists() else a.source_root/file)
  if '..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(central/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  raw=self.rfile.read(int(self.headers['Content-Length']));data=json.loads(raw);assert data['productId']==pid;(out/'e1001-browser.json').write_bytes(raw);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
