#!/usr/bin/env python3
"""Read-only followup overlay; baseline copies isolate all four model assets."""
import argparse,http.server,pathlib,urllib.parse
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--baseline',type=pathlib.Path,required=True);p.add_argument('--evidence-root',type=pathlib.Path,required=True);p.add_argument('--port',type=int,required=True);a=p.parse_args()
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*args,**kw):super().__init__(*args,directory=str(a.source_root/'web'),**kw)
 def translate_path(self,path):
  clean=urllib.parse.urlparse(path).path.lstrip('/')
  if '..' not in pathlib.PurePosixPath(clean).parts:
   f=a.evidence_root/'payload/web'/clean
   if f.is_file():return str(f)
   prefix='platform/assets/'
   if clean.startswith(prefix):
    f=a.baseline/clean[len(prefix):]
    if f.is_file():return str(f)
  return super().translate_path(path)
 def log_message(self,*args):pass
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()
