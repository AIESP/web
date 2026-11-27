#!/usr/bin/env python3
"""Keep original HTTP receipts research-local, publish separately hashed excerpts.

Works on this lane's provenance.sources plans. Does not alter geometry, photos,
CAD, textures, source SHA/bytes/timestamp or runtime inputs. Rebuild metadata and
compare actual Three CPU exports before reusing historical render evidence.
"""
import argparse,datetime,hashlib,json,re
from pathlib import Path
import lxml.html
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--ids',required=True);p.add_argument('--source-cache',type=Path,required=True);p.add_argument('--report',type=Path,required=True);o=p.parse_args();rows=[]
 for id in o.ids.split(','):
  assert re.fullmatch('[a-z0-9-]+',id);d=ROOT/'web/platform/assets'/id;plan=json.load(open(d/'model-plan.json'));s=next(x for x in plan['provenance']['sources']if x['id']=='docs');raw=d/s['archiveName'];cache=o.source_cache/plan['sku']/'docs.html';receipt=Path(str(cache)+'.receipt.json');assert raw.suffix=='.html'and raw.exists()and cache.exists()and receipt.exists();assert sha(raw)==sha(cache)==s['sha256'];assert raw.stat().st_size==s['bytes'];http=json.load(open(receipt));assert all(http[k]==s[k]for k in['url','resolvedUrl','fetchedAt','bytes','sha256']);old=sha(d/'model.json')
  dom=lxml.html.fromstring(raw.read_bytes());article=dom.xpath('//h1')[0].getparent();method="lxml.html.fromstring(originalHTTPbytes); article=dom.xpath('//h1')[0].getparent(); extract complete product article text/tables/link+image URLs. Omit unrelated navigation/footer/scripts. Separate derived JSON, never relabel original HTTP bytes.";origin={k:s[k]for k in['id','url','resolvedUrl','fetchedAt','mediaType','bytes','sha256','archiveName']};text='\n'.join(q.strip()for q in article.text_content().splitlines()if q.strip());tables=[[[c.text_content().strip()for c in row.xpath('./th|./td')]for row in t.xpath('.//tr')]for t in article.xpath('.//table')];links=[dict(title=a.text_content().strip(),url=a.get('href'))for a in article.xpath('.//a[@href]')];images=[dict(title=a.get('alt',''),url=a.get('src')or a.get('data-src'))for a in article.xpath('.//img')]
  excerpt=dict(schemaVersion='1',id=id,sku=plan['sku'],originalAcquisition=origin,publicRawHtml='omitted; exact original HTTP bytes and receipt remain in caller-supplied research cache',derivation=dict(method=method,notOriginalHttpBytes=True),productArticleText=text,tables=tables,links=links,images=images);dest=d/'documentation-evidence.json';write(dest,excerpt);note='Raw HTML archive is research-local, not publicly mirrored or needed by frozen geometry rebuild. Original archiveName/URL/UTC/SHA/bytes identify unchanged acquired HTTP bytes, not a public local URL. documentation-evidence.json is an independently hashed derived complete-product-article excerpt, not HTTP bytes.';s['notes']=(s.get('notes','')+' '+note).strip();plan['retainedSources']=[x for x in plan['retainedSources']if x['file']!=raw.name]+[dict(file=dest.name,sha256=sha(dest))];plan['publicDocumentationEvidence']=dict(sourceId=s['id'],file=dest.name,sha256=sha(dest),bytes=dest.stat().st_size,kind='derived-local-product-excerpt',method=method,originalPublicHtmlOmitted=True);write(d/'model-plan.json',plan)
  kpath=ROOT/'web/platform/knowledge'/str(id+'.json');k=json.load(open(kpath));next(q for q in k['sources']if q['id']=='docs')['notes']=s['notes'];k['updatedAt']=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');write(kpath,k);raw.unlink();rows.append(dict(id=id,sku=plan['sku'],sourceId='docs',originalAcquisition=origin,originalResearchBytesAndHttpReceipt='verified identical',derivedArtifact=plan['publicDocumentationEvidence'],priorModelSha256=old,geometrySha256=sha(d/'geometry.bin'),unchangedScope='Source CAD/photos/derivedtextures, binary geometry and runtime descriptors unchanged; rebuildmetadata and compare actualThreeCPUinputs before historicalimage reuse.'))
 write(o.report,dict(schemaVersion='1',method=__doc__,results=rows));print('Original HTTP bytes/receipts preserved; public derived excerpts:',len(rows))
if __name__=='__main__':main()
