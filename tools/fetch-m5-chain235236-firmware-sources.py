#!/usr/bin/env python3
"""Fetch metadata and explicitly selected official Chain source text only.

Git refs are caller-supplied, freshly observed revisions. Do not mirror firmware
images or private captures. Receipts preserve failures and original HTTP bytes;
whole repository API responses stay in the caller's temporary cache.
"""
import argparse, concurrent.futures, datetime, hashlib, json, pathlib, urllib.error, urllib.request

def fetch(row, output):
    receipt = dict(row, attemptedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
    try:
        request = urllib.request.Request(row['url'], headers={'User-Agent': 'ESP-Online-Tester source audit'})
        with urllib.request.urlopen(request, timeout=45) as response:
            data = response.read()
            receipt.update(status='fetched', fetchedAt=receipt.pop('attemptedAt'),
                           resolvedUrl=response.url, mediaType=response.headers.get_content_type(),
                           bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
        path = output / row['file']
        assert path.resolve().is_relative_to(output.resolve())
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    except Exception as error:
        receipt.update(status='failed', errorType=type(error).__name__)
        if isinstance(error, urllib.error.HTTPError):
            receipt['httpStatus'] = error.code
    return receipt

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--queue', type=pathlib.Path, required=True)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    rows = json.loads(args.queue.read_text())
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        receipts = list(pool.map(lambda row: fetch(row, args.output), rows))
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    target = args.output / ('receipts-' + stamp + '.json')
    target.write_text(json.dumps(receipts, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'receipt': str(target), 'fetched': sum(x['status'] == 'fetched' for x in receipts),
                      'failed': [x['id'] for x in receipts if x['status'] != 'fetched']}))
