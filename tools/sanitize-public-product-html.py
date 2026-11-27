#!/usr/bin/env python3
"""Archive a public product page without unrelated contact/community footer strings.
Original acquisition bytes/receipts must remain separately retained. This is a
sanitized derivative, never a replacement for the original download SHA256.
The explicit two regular expressions and optional whitespace normalization are used; no product values,
image links, SKU dimensions or timestamps are rewritten. Output manifest reports
original/archive hashes, sizes and replacement counts without echoing contacts.
"""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('input',type=Path);p.add_argument('output',type=Path);p.add_argument('--expected-sha256',required=True);p.add_argument('--canonical-whitespace',action='store_true');a=p.parse_args();raw=a.input.read_bytes();digest=lambda b:hashlib.sha256(b).hexdigest();assert digest(raw)==a.expected_sha256;page=raw.decode('utf-8');counts={}
for name,pattern in [('public-contact',r'\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b'),('public-community-navigation',r'discord')]:page,n=re.subn(pattern,'[unrelated public footer omitted]',page,flags=re.I);counts[name]=n
if a.canonical_whitespace:page='\n'.join(line.rstrip(' \t')for line in page.replace('\r\n','\n').replace('\r','\n').split('\n')).rstrip('\n')+'\n'
archive=page.encode('utf-8');a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_bytes(archive);print(json.dumps(dict(originalArchiveSha256=digest(raw),originalArchiveBytes=len(raw),sanitizedArchiveSha256=digest(archive),bytes=len(archive),method='Unrelated public contact/community footer strings removed; optional LF/line-end-padding normalization. Product values/source receipts unchanged.',canonicalWhitespace=a.canonical_whitespace,replacementCounts=counts)))
