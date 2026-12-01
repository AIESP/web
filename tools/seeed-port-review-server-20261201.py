import http.server,pathlib,json,sys
central=pathlib.Path(sys.argv[1])/'web';evidence=pathlib.Path(sys.argv[2]);local=pathlib.Path(sys.argv[3]);local.mkdir(parents=True,exist_ok=True);review=pathlib.Path(__file__).parent/'fixtures/seeed-port-review-20261201.html'
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path.split('?')[0]=='/change-plan.json' and (evidence/'incremental-change-plan.json').exists():
   base=json.loads((evidence/'change-plan.json').read_text());base['files']+=json.loads((evidence/'incremental-change-plan.json').read_text())['files'];raw=json.dumps(base).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(raw);return
  if self.path=='/favicon.ico':self.send_response(204);self.end_headers();return
  return super().do_GET()
 def translate_path(self,path):
  p=path.split('?')[0]
  if p=='/review.html':return str(review)
  if p=='/change-plan.json':return str(evidence/'change-plan.json')
  rel=p.lstrip('/');over=evidence/'payload/web'/rel
  return str(over if over.exists() else central/rel)
 def do_POST(self):
  if self.path!='/results':self.send_error(404);return
  raw=self.rfile.read(int(self.headers['Content-Length']));json.loads(raw);(evidence/('incremental-browser-checks.json' if (evidence/'incremental-change-plan.json').exists() else 'browser-checks.json')).write_bytes(raw);self.send_response(200);self.end_headers()
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(local/'port.txt').write_text(str(server.server_port));print(server.server_port,flush=True);server.serve_forever()
