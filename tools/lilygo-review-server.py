#!/usr/bin/env python3
"""Serve a brand payload over read-only assembled platform sources on a task-owned loopback port."""
import argparse,posixpath
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote,urlsplit

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--payload-root',type=Path,required=True);ap.add_argument('--port',type=int,required=True);a=ap.parse_args();source=(a.source_root/'web/platform').resolve();payload=a.payload_root.resolve();cwd=Path.cwd().resolve()
 class Handler(SimpleHTTPRequestHandler):
  def translate_path(self,path):
   clean=posixpath.normpath(unquote(urlsplit(path).path))
   if clean.startswith('/platform/'):
    relative=clean[len('/platform/'):];p=(payload/relative).resolve();fallback=(source/relative).resolve()
    if p.is_relative_to(payload)and p.is_file():return str(p)
    if fallback.is_relative_to(source):return str(fallback)
   return super().translate_path(path)
 with ThreadingHTTPServer(('127.0.0.1',a.port),partial(Handler,directory=str(cwd)))as server:server.serve_forever()
if __name__=='__main__':main()
