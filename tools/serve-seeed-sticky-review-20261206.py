#!/usr/bin/env python3
"""Task-owned local review server; caller supplies the frozen before tree."""
import argparse,http.server,json,pathlib,urllib.parse
ap=argparse.ArgumentParser();ap.add_argument('--before-root',type=pathlib.Path,required=True);ap.add_argument('--output',type=pathlib.Path,required=True);ap.add_argument('--port',type=int,default=19039);a=ap.parse_args();W=pathlib.Path(__file__).resolve().parents[1];a.output.mkdir(parents=True,exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
 def translate_path(self,path):
  p=urllib.parse.urlsplit(path).path
  if p=='/sticky-review.html':return str(W/'tools/fixtures/seeed-sticky-review-20261206.html')
  if p.startswith('/platform/assets/before-sticky/'):
   rel=pathlib.PurePosixPath(p[len('/platform/assets/before-sticky/'):]);assert '..'not in rel.parts
   return str(a.before_root/'web/platform/assets/seeed-reterminal-sticky'/rel)
  return super().translate_path(path)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  n=int(self.headers.get('Content-Length',0))
  if n>1000000:self.send_error(413);return
  data=json.loads(self.rfile.read(n));assert data['productId']=='seeed-reterminal-sticky';name='before'if data['before']else'after';(a.output/(name+'-browser.json')).write_text(json.dumps(data,indent=2)+'\n');self.send_response(204);self.end_headers()
 def log_message(self,*args):pass
factory=lambda *args,**kwargs:Handler(*args,directory=str(W/'web'),**kwargs)
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),factory).serve_forever()
