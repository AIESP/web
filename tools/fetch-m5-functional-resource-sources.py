#!/usr/bin/env python3
"""Fetch an explicit official-source queue; retain identities without acceptance claims.

Raw HTML and original images are scratch-cache inputs. Public retention and
redaction are separate reviewed steps. Existing reports/cache bodies are never
overwritten. Failed requests cannot become successful source assets.
"""
import argparse
import concurrent.futures
import datetime
import hashlib
import json
from pathlib import Path
import urllib.error
import urllib.parse
import urllib.request


def fetch(entry, cache):
    url = entry['url']
    record = {key: entry[key] for key in ['id', 'sku', 'url', 'file', 'role']}
    try:
        with urllib.request.urlopen(url, timeout=35) as response:
            body = response.read()
            record.update(status=response.status, finalUrl=response.url,
                          fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                          mediaType=response.headers.get('Content-Type'),
                          bytes=len(body), sha256=hashlib.sha256(body).hexdigest())
        (cache / entry['file']).write_bytes(body)
        record['meaning'] = 'fetched original body; not model, voltage or mating acceptance'
    except urllib.error.HTTPError as error:
        body = error.read()
        record.update(status=error.code, finalUrl=error.url,
                      fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                      responseBytes=len(body), responseSha256=hashlib.sha256(body).hexdigest(),
                      meaning='HTTP error body excluded from source assets')
    except Exception as error:
        record.update(status='request-failed', errorType=type(error).__name__,
                      fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--queue', required=True, type=Path)
    parser.add_argument('--cache', required=True, type=Path)
    parser.add_argument('--report', required=True, type=Path)
    args = parser.parse_args()
    entries = json.loads(args.queue.read_text())
    if args.report.exists():
        parser.error('Refuse to replace historical report')
    ids, names = set(), set()
    for entry in entries:
        name = entry['file']
        if Path(name).name != name or name in names or entry['id'] in ids:
            parser.error('Queue needs unique IDs and safe single filenames')
        names.add(name); ids.add(entry['id'])
        if (args.cache / name).exists():
            parser.error('Choose a fresh cache: existing source body would be overwritten')
        host = urllib.parse.urlparse(entry['url']).hostname
        if host not in ['shop.m5stack.com', 'docs.m5stack.com', 'cdn.shopify.com',
                        'raw.githubusercontent.com', 'm5stack.oss-cn-shenzhen.aliyuncs.com',
                        'm5stack-doc.oss-cn-shenzhen.aliyuncs.com', 'static-cdn.m5stack.com']:
            parser.error('Queue URL is outside reviewed official source hosts')
    args.cache.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        rows = list(pool.map(lambda entry: fetch(entry, args.cache), entries))
    report = {'schemaVersion': '1', 'sourceOnly': True, 'processedCount': 0,
              'newCatalogCount': 0, 'producerSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              'queueSha256': hashlib.sha256(args.queue.read_bytes()).hexdigest(), 'requests': rows}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'requests': len(rows), 'fetched': sum(r.get('status') == 200 for r in rows),
                      'report': str(args.report), 'processed': 0}))


if __name__ == '__main__':
    main()
