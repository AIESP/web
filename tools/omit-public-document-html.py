#!/usr/bin/env python3
"""Omit redundant raw product HTML from public assets without altering its receipt.

Required source cache retains exact original HTTP bytes. Product headings/tables
are a separately hashed local excerpt, never mislabeled as an HTTP download.
No model geometry or source image is changed; rebuild metadata separately.
"""
import argparse,hashlib,json,re,datetime
from pathlib import Path
from html.parser import HTMLParser
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
class Text(HTMLParser):
 def __init__(self):super().__init__();self.buf=[];self.skip=0
 def handle_starttag(self,t,a):
  if t in ['script','style']:self.skip+=1
 def handle_endtag(self,t):
  if t in ['script','style']:self.skip-=1
  if t in ['p','li','tr','h1','h2','h3']:self.buf.append('\n')
  if t in ['td','th']:self.buf.append(' | ')
 def handle_data(self,x):
  if not self.skip:self.buf.append(x)
def plain(s):
 p=Text();p.feed(s);return re.sub(r'\n+','\n',re.sub('[ \t]+',' ',''.join(p.buf))).strip()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--ids',required=True);p.add_argument('--source-cache',type=Path,required=True);p.add_argument('--report',type=Path,required=True);a=p.parse_args();rows=[]
 for id in a.ids.split(','):
  assert re.fullmatch('[a-z0-9-]+',id);d=ROOT/'web/platform/assets'/id;plan=json.load(open(d/'model-plan.json'));s=next(x for x in plan['sources']if x['id']=='official-docs');raw=d/s['archiveName'];cache=a.source_cache/plan['sku']/'official-docs.html';assert raw.suffix=='.html'and raw.exists()and cache.exists();assert sha(raw)==sha(cache)==s['sha256'];assert raw.stat().st_size==s['bytes'];oldModelSha256=sha(d/'model.json');html=raw.read_text();headings=list(re.finditer(r'<h2\b[^>]*>.*?</h2>',html,re.S|re.I));keep={'description','note','features','includes','applications','specifications','pinmap'};sections=[]
  for i,h in enumerate(headings):
   label=plain(h.group());key=re.sub('[^a-z]','',label.lower())
   if key in keep:sections.append(dict(heading=label,text=plain(html[h.end():headings[i+1].start()if i+1<len(headings)else len(html)])))
  assert any(re.sub('[^a-z]','',q['heading'].lower())=='specifications'for q in sections);assert any(re.sub('[^a-z]','',q['heading'].lower())=='pinmap'for q in sections);title=plain(re.search(r'<h1\b[^>]*>.*?</h1>',html,re.S|re.I)[0]);sku=re.search(r'SKU:([^<\s]+)',html)[1];assert sku==plan['sku']
  origin={k:s[k]for k in ['id','url','resolvedUrl','fetchedAt','mediaType','bytes','sha256','archiveName']};method='Parse only target product H2 sections Description/Note/Features/Includes/Applications/Specifications/PinMap to text with table-cell separators. Omit navigation, carousel markup, scripts, contact/community footer and unrelated software/video links. Preserve literal product facts, including source conflicts. Derived local excerpt, not original HTTP bytes.';evidence=dict(schemaVersion='1',id=id,sku=sku,title=title,originalAcquisition=origin,publicRawHtml='omitted; exact original retained in caller-supplied research cache',derivation=dict(method=method,notOriginalHttpBytes=True),sections=sections);dest=d/'documentation-evidence.json';write(dest,evidence);docHash=sha(dest)
  note='Raw HTML acquisition is research-local and is not mirrored in public assets or required by frozen geometry rebuild. archiveName identifies the original acquired document, not a public local URL. Original URL/UTC/SHA/bytes remain unchanged. The separately hashed documentation-evidence.json is a derived product-section excerpt, not raw HTTP bytes.'
  s['notes']=(s.get('notes','')+' '+note).strip();plan['retainedSources']=[q for q in plan['retainedSources']if q['file']!=raw.name]+[dict(file=dest.name,sha256=docHash)];plan['publicDocumentationEvidence']=dict(sourceId=s['id'],file=dest.name,sha256=docHash,bytes=dest.stat().st_size,kind='derived-local-product-excerpt',method=method,originalPublicHtmlOmitted=True);write(d/'model-plan.json',plan)
  kpath=ROOT/'web/platform/knowledge'/str(id+'.json');k=json.load(open(kpath));next(x for x in k['sources']if x['id']=='official-docs')['notes']=s['notes'];k['updatedAt']=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');write(kpath,k);raw.unlink();rows.append(dict(id=id,sku=sku,sourceId=s['id'],originalAcquisition=origin,originalCacheBytesVerified=True,publicRawHtml='omitted unchanged, not sanitized/relabelled',derivedArtifact=dict(file=dest.name,sha256=docHash,bytes=dest.stat().st_size,method=method),priorModelSha256=oldModelSha256,geometrySha256=sha(d/'geometry.bin'),unchangedScope='Source CAD, photos, texture bytes, geometry binary and runtime shape descriptors are not modified. Rebuild metadata and independently compare actual Three.js CPU inputs before carrying forward prior image review.'))
 write(a.report,dict(schemaVersion='1',method=__doc__,results=rows));print('Omitted public raw HTML with separate derived excerpt:',len(rows))
if __name__=='__main__':main()
