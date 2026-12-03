from pathlib import Path
import argparse,http.server,json,os,signal
p=argparse.ArgumentParser();p.add_argument('--output-dir',type=Path,required=True);a=p.parse_args();a.output_dir.mkdir(parents=True,exist_ok=True);W=Path(__file__).resolve().parents[2]
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(W),**kwargs)
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);(a.output_dir/'resource.json').write_text(json.dumps({'pid':os.getpid(),'port':server.server_port}));print(server.server_port,flush=True)
signal.signal(signal.SIGTERM,lambda *args:exit(0))
try:server.serve_forever()
finally:server.server_close()
