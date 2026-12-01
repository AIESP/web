#!/usr/bin/env python3
"""Refresh exact A016 technical article; raw HTTP stays in caller private cache."""
import argparse,datetime,hashlib,importlib.util,json,pathlib,urllib.request
R=pathlib.Path(__file__).resolve().parents[1]
def main():
    p=argparse.ArgumentParser();p.add_argument('--private-cache',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
    a.private_cache.mkdir(parents=True,exist_ok=True);url='https://docs.m5stack.com/en/products/sku/A016'
    with urllib.request.urlopen(url,timeout=35) as response:
        body=response.read();receipt={'id':'official-docs-current','url':url,'resolvedUrl':response.url,'status':'fetched','fetchedAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'mediaType':response.headers.get_content_type(),'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}
    (a.private_cache/'official-docs.html').write_bytes(body);(a.private_cache/'official-docs.html.receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    modulePath=R/'tools/acquire-accessory-batch46.py';s=importlib.util.spec_from_file_location('article',modulePath);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);article=m.Article();article.feed(body.decode())
    data=article.record();assert 'SKU:A016'in ''.join(data['text']) or any('A016'in t for t in data['text'])
    value={'sku':'A016','rawAcquisition':receipt,'technicalArticle':data,'extractorFile':'tools/acquire-accessory-batch46.py','extractorSha256':hashlib.sha256(modulePath.read_bytes()).hexdigest(),'scope':'Exact technical article excluding unrelated site footer/nav/contact panels. No firmware/charging emulation or physical mating acceptance.'}
    a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'fetched':True,'rawBytes':len(body),'technicalSections':list(data['sections']),'imageReferences':len(data['images'])}))
if __name__=='__main__':main()
