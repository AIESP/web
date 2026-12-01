#!/usr/bin/env python3
import argparse,http.server,json,pathlib
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();central=a.source_root.absolute()/'web';e=a.evidence.absolute();out=a.output_dir.absolute();assert out!=e and e not in out.parents;out.mkdir(parents=True,exist_ok=True);fixtures=pathlib.Path(__file__).parent/'fixtures'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/');special={'review.html':fixtures/'seeed-watcher-screen-depth-review-20261202.html','checker.js':fixtures/'seeed-watcher-screen-check-20261202.js','gpu-checker.js':fixtures/'seeed-watcher-gpu-depth-check-20261202.js','targets.json':e/'watcher-targets.json','registration.json':e/'watcher-source-registration.json','plan.json':e/'watcher-change-plan.json'}
  if rel in special:return str(special[rel])
  for state in['before','after']:
   if rel.startswith('platform/assets/seeed-sensecap-watcher')and rel.endswith('/model-'+state+'.json'):
    f='web/'+rel.rsplit('/',1)[0]+'/model.json';p=e/('baseline'if state=='before'else'payload')/f;return str(p if p.exists()else a.source_root/f)
  if'..'in pathlib.PurePosixPath(rel).parts:return str(out/'missing')
  return str(central/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  raw=self.rfile.read(int(self.headers['Content-Length']));d=json.loads(raw);assert len(d['rows'])==6;(out/'watcher-browser.json').write_bytes(raw);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(s.server_port));print(s.server_port,flush=True)
try:s.serve_forever()
finally:s.server_close()
