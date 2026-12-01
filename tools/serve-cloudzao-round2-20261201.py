#!/usr/bin/env python3
import argparse,http.server,pathlib,urllib.parse,json
p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,required=True);p.add_argument('--first-evidence',type=pathlib.Path,required=True);p.add_argument('--evidence-root',type=pathlib.Path,required=True);p.add_argument('--port',type=int,required=True);a=p.parse_args();catalog=json.load(open(a.source_root/'web/platform/catalog/products.json'))
for directory in [a.first_evidence,a.evidence_root]:
 for entry in json.load(open(directory/'integration-plan.json'))['items']:
  product=next(p for p in catalog['items'] if p['id']==entry['productId'])
  for source in entry.get('addProductSources',[]):
   if not any(p['id']==source['id'] for p in product['sources']):product['sources'].append(source)
  for port in entry.get('addInterfaces',[]):
   if not any(p['id']==port['id'] for p in product['interfaces']):product['interfaces'].append(port)
  for mapping in entry.get('graphPortMappings',[]):
   port=next(p for p in product['interfaces'] if p['id']==mapping['portId']);port['modelAnchorId']=mapping['modelAnchorId'];port['sourceIds']=list(dict.fromkeys(port.get('sourceIds',[])+mapping['sourceIds']))
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*args,**kw):super().__init__(*args,directory=str(a.source_root/'web'),**kw)
 def do_GET(self):
  if urllib.parse.urlparse(self.path).path=='/platform/catalog/products.json':
   b=(json.dumps(catalog,ensure_ascii=False)+'\n').encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  super().do_GET()
 def translate_path(self,path):
  clean=urllib.parse.urlparse(path).path.lstrip('/')
  if '..' not in pathlib.PurePosixPath(clean).parts:
   for evidence in [a.evidence_root,a.first_evidence]:
    f=evidence/'payload/web'/clean
    if f.is_file():return str(f)
  return super().translate_path(path)
 def log_message(self,*args):pass
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()
