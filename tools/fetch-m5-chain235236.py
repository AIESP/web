#!/usr/bin/env python3
"""Fetch official, explicitly queued U235/U236 reference inputs.

Queue records are discovered from the exact official SKU documentation and a
fixed complete M5_Hardware tree. Outputs stay in a caller-supplied source cache.
No shared catalogs, firmware images or previous receipts are overwritten.
"""
import argparse, concurrent.futures, datetime, hashlib, json, pathlib, urllib.error, urllib.request

def fetch(record, output):
    current = {key: value for key, value in record.items() if key not in ['status', 'sha256', 'bytes', 'fetchedAt', 'resolvedUrl', 'mediaType']}
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    try:
        request = urllib.request.Request(record['url'], headers={'User-Agent': 'ESP-Online-Tester source audit'})
        with urllib.request.urlopen(request, timeout=45) as response:
            data = response.read()
            current.update(status='fetched', fetchedAt=now, resolvedUrl=response.url,
                           mediaType=response.headers.get_content_type(), bytes=len(data),
                           sha256=hashlib.sha256(data).hexdigest())
        if record.get('expectedSha256'):
            assert current['sha256'] == record['expectedSha256'], 'Fixed source bytes changed'
        destination = output / record['file']
        assert destination.resolve().is_relative_to(output.resolve()), 'Invalid cache destination'
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
    except Exception as error:
        current.update(status='failed', attemptedAt=now, errorType=type(error).__name__)
        if isinstance(error, urllib.error.HTTPError):
            current['httpStatus'] = error.code
    return current

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--queue', type=pathlib.Path, required=True)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    queue = json.loads(args.queue.read_text())
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        receipts = list(pool.map(lambda row: fetch(row, args.output), queue))
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    path = args.output / ('receipts-' + stamp + '.json')
    path.write_text(json.dumps(receipts, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'receipt': str(path), 'fetched': sum(row['status'] == 'fetched' for row in receipts),
                      'failed': [row['id'] for row in receipts if row['status'] != 'fetched']}))

if __name__ == '__main__':
    main()
