#!/usr/bin/env python3
"""Headless visible-model review using read-only production source and optional asset payload."""
import argparse,http.server,json,pathlib,subprocess,threading,uuid
from urllib.parse import urlsplit
p=argparse.ArgumentParser();p.add_argument('--source-web',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--overlay-web',type=pathlib.Path);p.add_argument('--ids',nargs='+',default=['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154','cloudzao-claw4']);a=p.parse_args();assert not a.output.exists(),'Use a new evidence directory';a.output.mkdir(parents=True);root=a.source_web.resolve();overlay=a.overlay_web.resolve() if a.overlay_web else None;tools=pathlib.Path(__file__).resolve().parent;session='cloudzao-visible-'+uuid.uuid4().hex[:12];wrapper=pathlib.Path.home()/'.codex/skills/playwright/scripts/playwright_cli.sh'
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(root),**kwargs)
 def log_message(self,*args):pass
 def end_headers(self):self.send_header('Cache-Control','no-store');super().end_headers()
 def do_GET(self):
  name=urlsplit(self.path).path;file=None
  if name=='/review.html':file=tools/'cloudzao-visible-review-20261202.html'
  elif overlay and name.startswith('/platform/assets/'):
   candidate=(overlay/name.lstrip('/')).resolve()
   if candidate.is_relative_to(overlay) and candidate.is_file():file=candidate
  if file:
   raw=file.read_bytes();self.send_response(200);self.send_header('Content-Type',self.guess_type(str(file)));self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
  else:super().do_GET()
class Server(http.server.ThreadingHTTPServer):request_queue_size=128
server=Server(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();origin='http://127.0.0.1:'+str(server.server_address[1]);cli=lambda *v:subprocess.run([str(wrapper),'-s',session,*v],capture_output=True,text=True)
try:
 r=cli('open',origin+'/review.html');(a.output/'open.log').write_text(r.stdout+r.stderr);assert r.returncode==0
 code=(tools/'cloudzao-visible-review-20261202.js').read_text().replace('__ORIGIN__',json.dumps(origin)).replace('__OUT__',json.dumps(str(a.output.resolve()))).replace('__PRODUCT_IDS__',json.dumps(a.ids));r=cli('run-code',code);(a.output/'run.log').write_text(r.stdout+r.stderr);assert r.returncode==0 and '### Error' not in r.stdout,'Browser failed; inspect run.log';d=json.loads(r.stdout.split('### Result\n',1)[1].split('\n###',1)[0]);(a.output/'browser-results.json').write_text(json.dumps(d,indent=2)+'\n');print(json.dumps({'products':len(d['products']),'errors':d['errors'],'guestExecuted':False}))
finally:
 r=cli('close');(a.output/'close.log').write_text(r.stdout+r.stderr);q=cli('list');(a.output/'list.log').write_text(q.stdout+q.stderr);server.shutdown();server.server_close();thread.join(timeout=5);assert session+':' not in q.stdout;(a.output/'cleanup.json').write_text(json.dumps({'ownedSessionClosed':True,'ownedServerClosed':not thread.is_alive(),'otherSessionsPreserved':True})+'\n')
