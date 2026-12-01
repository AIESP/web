#!/usr/bin/env python3
"""Run an owned headless servo-carrier ordinary-app regression with a one-module HTTP override."""
import argparse,hashlib,http.server,json,pathlib,subprocess,threading,uuid
from urllib.parse import urlsplit
p=argparse.ArgumentParser();p.add_argument('--expect-stale',action='store_true');p.add_argument('--source-web',type=pathlib.Path,required=True);p.add_argument('--scene-view',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--session',default='servo-refresh-'+uuid.uuid4().hex[:12]);p.add_argument('--wrapper',type=pathlib.Path,default=pathlib.Path.home()/'.codex/skills/playwright/scripts/playwright_cli.sh');args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
exit_code=0
root=args.source_web.resolve();override=args.scene_view.resolve();lock=threading.Lock()
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(root),**kw)
 def log_message(self,*a):pass
 def end_headers(self):self.send_header('Cache-Control','no-store');super().end_headers()
 def do_GET(self):
  if urlsplit(self.path).path=='/platform/scene-view.js':
   data=override.read_bytes();self.send_response(200);self.send_header('Content-Type','text/javascript');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
  else:super().do_GET()
class Server(http.server.ThreadingHTTPServer):request_queue_size=128
server=Server(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();origin='http://127.0.0.1:'+str(server.server_address[1]);
def cli(*values):return subprocess.run([str(args.wrapper),'-s',args.session,*values],capture_output=True,text=True)
try:
 opened=cli('open',origin+'/platform/?lang=en');(args.output/'open.log').write_text(opened.stdout+opened.stderr)
 if opened.returncode:raise RuntimeError('wrapper open failed')
 script=(pathlib.Path(__file__).with_suffix('.js')).read_text().replace('__ORIGIN__',json.dumps(origin)).replace('__OUTPUT__',json.dumps(str(args.output.resolve())))
 result=cli('run-code',script);(args.output/'run.log').write_text(result.stdout+result.stderr)
 if result.returncode or '### Error' in result.stdout:raise RuntimeError('browser regression failed; see run.log')
 data=json.loads(result.stdout.split('### Result\n',1)[1].split('\n###',1)[0]);(args.output/'result.json').write_text(json.dumps(data,indent=2)+'\n')
 receipt={'sceneViewSha256':hashlib.sha256(override.read_bytes()).hexdigest(),'sourceReadOnly':True,'ordinarySliderRows':len(data['rows']),'servoRows':len(data.get('servoRows',[])),'failures':data['failures'],'errors':data['errors'],'guestExecuted':False};(args.output/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));exit_code=0 if (bool(data['failures'])==args.expect_stale and not data['errors']) else 1
finally:
 closed=cli('close');(args.output/'close.log').write_text(closed.stdout+closed.stderr);listed=cli('list');(args.output/'session-list.log').write_text(listed.stdout+listed.stderr);server.shutdown();server.server_close();thread.join(timeout=5)
 if args.session+':' in listed.stdout or closed.returncode:raise RuntimeError('task-owned browser session cleanup could not be verified')
 (args.output/'cleanup.json').write_text(json.dumps({'ownedSessionClosed':True,'serverClosed':not thread.is_alive(),'otherSessionsPreserved':True},indent=2)+'\n')
raise SystemExit(exit_code)
