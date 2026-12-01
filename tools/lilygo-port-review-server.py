#!/usr/bin/env python3
"""Read-only assembled-source server with this brand's explicit payload overlay."""
import argparse
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote,urlsplit

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--payload',type=Path,required=True);ap.add_argument('--port',type=int,required=True);args=ap.parse_args()
 if args.port==8779:raise ValueError('8779 is the protected user preview; choose a task-owned port.')
 source=(args.source_root/'web/platform').resolve();overlay=(args.payload/'web/platform').resolve();references=(args.payload.parent/'references').resolve();tools=Path(__file__).resolve().parent
 class Handler(SimpleHTTPRequestHandler):
  def translate_path(self,url):
   path=unquote(urlsplit(url).path)
   if path=='/lilygo-review.html':return str(tools/'lilygo-port-review.html')
   if path.startswith('/evidence-reference/'):
    candidate=(references/path[len('/evidence-reference/'):]).resolve()
    try:candidate.relative_to(references)
    except ValueError:return str(tools/'__not_found__')
    return str(candidate)
   if path.startswith('/platform/'):
    relative=path[len('/platform/'):];candidate=(overlay/relative).resolve();fallback=(source/relative).resolve()
    try:candidate.relative_to(overlay);fallback.relative_to(source)
    except ValueError:return str(tools/'__not_found__')
    return str(candidate if candidate.is_file()else fallback)
   return str(tools/'__not_found__')
  def do_GET(self):
   if urlsplit(self.path).path=='/favicon.ico':self.send_response(204);self.end_headers();return
   super().do_GET()
 ThreadingHTTPServer(('127.0.0.1',args.port),Handler).serve_forever()
if __name__=='__main__':main()
