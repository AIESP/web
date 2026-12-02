#!/usr/bin/env python3
"""Read unquoted canonical non-touch resource href; do not infer hardware population from filename."""
import argparse,datetime,hashlib,html.parser,json,urllib.request
from pathlib import Path
URL='https://docs.waveshare.com/ESP32-S3-LCD-2.8/Resources-And-Documents'
EXPECTED_ARCHIVE='50121d632f656296f2050b171e6b794eef737117a9cd590f13272a7099baf3fa'
class Links(html.parser.HTMLParser):
 def __init__(self):super().__init__();self.links=[]
 def handle_starttag(self,tag,attrs):
  href=dict(attrs).get('href','')
  if tag=='a'and '3D.zip'in href:self.links.append(href)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--prior-refresh',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();priorraw=a.prior_refresh.read_bytes();prior=json.loads(priorraw);old=next(x for x in prior if x['id']=='current-nontouch-resources');touch=next(x for x in prior if x['id']=='cad-archive');start=datetime.datetime.now(datetime.timezone.utc).isoformat();r=urllib.request.urlopen(urllib.request.Request(URL,headers={'User-Agent':'Mozilla/5.0 Waveshare-source-review'}),timeout=50);raw=r.read();parser=Links();parser.feed(raw.decode());assert len(parser.links)==1;url=parser.links[0];ar=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 Waveshare-source-review'}),timeout=50);archive=ar.read();digest=hashlib.sha256(archive).hexdigest();row={'requestedAtUTC':start,'fetchedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'priorReceiptSha256':hashlib.sha256(priorraw).hexdigest(),'priorFalseLinkResultRetained':True,'oldQuotedHrefRegexCouldNotReadUnquotedHtmlAttributes':True,'newParser':'stdlib HTMLParser handles quoted/unquoted href; sourcebody not altered','currentResourceUrl':URL,'currentResourceBodySha256':hashlib.sha256(raw).hexdigest(),'sameBodyAsPriorReceipt':hashlib.sha256(raw).hexdigest()==old['sha256'],'mechanicalArchiveHref':url,'mechanicalArchiveHttpStatus':ar.status,'mechanicalArchiveBytes':len(archive),'mechanicalArchiveSha256':digest,'oldTouchArchiveUrl':touch['url'],'oldTouchArchiveSha256':touch['sha256'],'differentDirectoryUrlButIdenticalArchiveBytes':digest==touch['sha256'],'notProofNonTouchSensorPopulationOrProductionRevision':True,'originalBodyRepublished':False};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(row,indent=2)+'\n');assert digest==EXPECTED_ARCHIVE,'Currentarchivechanged; preserve newreceipt separately andinvestigate, do not overwritefrozen sources.';print(json.dumps({'archiveSha256':digest,'currentHref':url,'sameHistoricalHtmlBody':row['sameBodyAsPriorReceipt']},indent=2))
if __name__=='__main__':main()
