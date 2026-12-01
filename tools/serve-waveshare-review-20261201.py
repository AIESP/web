#!/usr/bin/env python3
"""Read-only central asset server with task-owned payload overrides."""
import argparse,http.server,json
from pathlib import Path
from urllib.parse import urlsplit,unquote
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--evidence',type=Path,required=True);ap.add_argument('--fallback-payload',type=Path);ap.add_argument('--port',type=int,required=True);a=ap.parse_args();source=a.source_root.resolve();evidence=a.evidence.resolve();payload=evidence/'payload';fallback=a.fallback_payload.resolve() if a.fallback_payload else None
class Handler(http.server.SimpleHTTPRequestHandler):
 def translate_path(self,path):
  name=unquote(urlsplit(path).path).lstrip('/')
  if name.startswith('review-data/'):
   candidate=(evidence/name.removeprefix('review-data/')).resolve()
   if candidate.is_relative_to(evidence) and candidate.is_file():return str(candidate)
  if name=='review.html':return str(evidence/'review.html')
  if name=='review-catalog-plan.json':return str(evidence/'catalog-change-plan.json')
  if name=='review-lcd128b.html':return str(evidence/'lcd128b/review.html')
  if name=='review-catalog-plan-lcd128b.json':return str(evidence/'lcd128b/catalog-change-plan.json')
  if name=='review-s3zero.html':return str(evidence/'s3zero/review.html')
  if name=='review-catalog-plan-s3zero.json':return str(evidence/'s3zero/catalog-change-plan.json')
  if name=='review-s3zerom.html':return str(evidence/'s3zerom/review.html')
  if name=='review-catalog-plan-s3zerom.json':return str(evidence/'s3zerom/catalog-change-plan.json')
  if name=='review-c6zero.html':return str(evidence/'c6zero/review.html')
  if name=='review-catalog-plan-c6zero.json':return str(evidence/'c6zero/catalog-change-plan.json')
  for root in [payload,*([fallback] if fallback else []),source]:
   candidate=(root/name).resolve()
   if candidate.is_relative_to(root) and candidate.is_file():return str(candidate)
  return str(evidence/'not-found')
 def log_message(self,*args):pass
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()
