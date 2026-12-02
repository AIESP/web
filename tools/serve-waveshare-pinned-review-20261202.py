#!/usr/bin/env python3
"""Serve owned overlays, a complete pinned core export, then readonly material assets."""
import argparse,http.server
from pathlib import Path
from urllib.parse import urlsplit,unquote
ap=argparse.ArgumentParser();ap.add_argument('--fixed-core',type=Path,required=True);ap.add_argument('--asset-source-root',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);ap.add_argument('--fallback-payload',type=Path,required=True);ap.add_argument('--port',type=int,required=True);a=ap.parse_args();E=a.evidence.resolve();roots=[E/'payload',a.fallback_payload.resolve(),a.fixed_core.resolve(),a.asset_source_root.resolve()]
class Handler(http.server.SimpleHTTPRequestHandler):
 def translate_path(self,path):
  name=unquote(urlsplit(path).path).lstrip('/')
  if name.startswith('review-data/'):
   p=(E/name.removeprefix('review-data/')).resolve()
   if p.is_relative_to(E)and p.is_file():return str(p)
  if name=='review.html':return str(E/'review.html')
  for root in roots:
   p=(root/name).resolve()
   if p.is_relative_to(root)and p.is_file():return str(p)
  return str(E/'not-found')
 def log_message(self,*args):pass
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()
