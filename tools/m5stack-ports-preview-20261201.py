#!/usr/bin/env python3
"""Read-only central source, task payload overlay. Does not write/replace user preview."""
import argparse,http.server
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--payload',type=Path,required=True);p.add_argument('--port',type=int,default=18841);a=p.parse_args()
class Handler(http.server.SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path.split('?')[0]=='/brand-review':
   raw=(Path(__file__).parent/'m5stack-ports-review-20261201.html').read_bytes();self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw);return
  super().do_GET()
 def translate_path(self,path):
  rel=Path(super().translate_path(path)).relative_to(Path.cwd());candidate=a.payload/rel
  return str(candidate if candidate.is_file() else a.source_root/rel)
 def log_message(self,*args):pass
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()
