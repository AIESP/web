#!/usr/bin/env python3
"""Read-only adopted-source browser check; write only caller-owned task output."""
import argparse,http.server,json,pathlib
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--output-dir',type=pathlib.Path,required=True);a=ap.parse_args();central=a.source_root.resolve()/'web';e=a.evidence.resolve();out=a.output_dir.resolve();assert out!=e and e not in out.parents,'Use task output outside frozen evidence';out.mkdir(parents=True,exist_ok=True);fixtures=pathlib.Path(__file__).parent/'fixtures'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  return super().do_GET()
 def translate_path(self,p):
  rel=p.split('?')[0].lstrip('/')
  special={'review.html':fixtures/'seeed-round02-review-20261201.html','checker.js':fixtures/'seeed-round02-check-20261201.js','round02-plan.json':e/'seeed-round02-after-plan.json'}
  if rel in special:return str(special[rel])
  target=(central/rel).resolve()
  if central not in target.parents:return str(out/'missing')
  return str(target)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  raw=self.rfile.read(int(self.headers['Content-Length']));data=json.loads(raw);assert data['afterPlanSha256'] and isinstance(data['rows'],list);(out/'browser.json').write_bytes(raw);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(out/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True)
try:server.serve_forever()
finally:server.server_close()
